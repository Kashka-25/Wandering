import { describe, expect, it } from 'vitest';
import { DestinationsRepository } from './destinations';
import { LocalDatabase } from './driver';
import { migrate } from './schema';
import { SyncEngine, parseServerTime } from './sync';
import { FakeSyncServer } from './testing/fakeServer';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
const lisbon = { lat: 38.7223, lng: -9.1393 };

/** One "device": its own local database, repository and sync engine, all talking to the same server. */
async function device(server: FakeSyncServer, opts: { pullPageSize?: number } = {}) {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  const repo = new DestinationsRepository({ db, ownerId: OWNER, randomBytes: testRandomBytes });
  const engine = new SyncEngine({
    db,
    transport: server,
    ownerId: OWNER,
    pullOverlapMs: 0,
    ...opts,
  });
  const row = (id: string) =>
    db.first<{
      sync_state: string;
      server_updated_at: string | null;
      notes: string | null;
      deleted_at: string | null;
    }>('SELECT sync_state, server_updated_at, notes, deleted_at FROM destinations WHERE id = ?', [
      id,
    ]);
  return { db, repo, engine, row };
}

describe('sync: offline first', () => {
  it('uploads places created offline and marks them synced', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });

    const r = await phone.engine.sync();
    expect(r.pushed).toBe(1);
    expect(server.rows.get(d.id)).toMatchObject({ name: 'Lisbon', status: 'wishlist' });
    expect(await phone.row(d.id)).toMatchObject({
      sync_state: 'synced',
      server_updated_at: server.rows.get(d.id)!.updated_at,
    });
    expect(await phone.engine.status()).toMatchObject({
      pending: 0,
      conflicts: 0,
      lastError: null,
    });
  });

  it('loses nothing when the connection drops, and catches up later', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });

    server.failNext = 'before';
    await expect(phone.engine.sync()).rejects.toThrow('Network request failed');
    expect(await phone.engine.status()).toMatchObject({
      pending: 1,
      lastError: 'Network request failed',
    });
    expect((await phone.repo.get(d.id))?.syncState).toBe('pending');

    await phone.engine.sync();
    expect(server.rows.has(d.id)).toBe(true);
    expect(await phone.engine.status()).toMatchObject({ pending: 0, lastError: null });
  });

  it('treats a retry after a lost reply as success, not a conflict', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });

    server.failNext = 'after-apply'; // the server saved it, but the reply never arrived
    await expect(phone.engine.sync()).rejects.toThrow();
    const r = await phone.engine.sync();
    expect(r).toMatchObject({ pushed: 1, conflicts: 0 });
    expect(await phone.row(d.id)).toMatchObject({ sync_state: 'synced' });
  });
});

describe('sync: two devices', () => {
  it('brings changes from another device, including deletions', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const laptop = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });
    await phone.engine.sync();

    await laptop.engine.sync();
    expect((await laptop.repo.get(d.id))?.name).toBe('Lisbon');

    await phone.repo.remove(d.id);
    await phone.engine.sync();
    expect(server.rows.get(d.id)?.deleted_at).not.toBeNull();

    await laptop.engine.sync();
    expect(await laptop.repo.list()).toEqual([]);
  });

  it('keeps the newer server version on conflict and preserves the local one for review', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const laptop = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });
    await phone.engine.sync();
    await laptop.engine.sync();

    await phone.repo.update(d.id, { notes: 'from the phone' });
    await phone.engine.sync();
    await laptop.repo.update(d.id, { notes: 'from the laptop, offline' }); // stale base
    const r = await laptop.engine.sync();

    expect(r.conflicts).toBe(1);
    expect(await laptop.row(d.id)).toMatchObject({
      notes: 'from the phone',
      sync_state: 'conflict',
    });
    const log = await laptop.db.all<{ reason: string; local_payload: string }>(
      'SELECT * FROM conflict_log',
    );
    expect(log).toHaveLength(1);
    expect(log[0]!.reason).toBe('server_changed');
    expect(JSON.parse(log[0]!.local_payload).notes).toBe('from the laptop, offline');
    expect(await laptop.engine.status()).toMatchObject({ conflicts: 1, pending: 0 });
  });

  it('never overwrites a local edit that is still waiting to upload', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });
    await phone.engine.sync();

    server.serverWrite(d.id, { notes: 'remote' });
    await phone.repo.update(d.id, { notes: 'local' });
    expect(await phone.engine.pullOnly()).toBe(0);
    expect((await phone.row(d.id))?.notes).toBe('local');

    // When it does upload, the remote change is detected rather than overwritten.
    const r = await phone.engine.sync();
    expect(r.conflicts).toBe(1);
  });
});

describe('sync: edits during upload', () => {
  it('keeps an edit made while its earlier version was uploading', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });
    server.duringPush = async () => {
      await phone.repo.update(d.id, { notes: 'typed during upload' });
    };
    await phone.engine.sync();
    expect(await phone.row(d.id)).toMatchObject({
      notes: 'typed during upload',
      sync_state: 'pending',
    });

    const r = await phone.engine.sync();
    expect(r).toMatchObject({ pushed: 1, conflicts: 0 });
    expect(server.rows.get(d.id)?.notes).toBe('typed during upload');
  });

  it('deletes on the server a place removed while its creation was uploading', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });
    server.duringPush = async () => {
      await phone.repo.remove(d.id);
    };
    await phone.engine.sync();
    await phone.engine.sync();
    expect(server.rows.get(d.id)?.deleted_at).not.toBeNull();
    expect(await phone.repo.list()).toEqual([]);
  });
});

describe('sync: rejection and paging', () => {
  it('records a permanently rejected change instead of retrying forever', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    const d = await phone.repo.create({ name: 'Lisbon', location: lisbon });
    server.rejectIds.add(d.id);
    const r = await phone.engine.sync();
    expect(r.rejected).toBe(1);
    expect(await phone.engine.status()).toMatchObject({ pending: 0, conflicts: 1 });
    expect((await phone.repo.get(d.id))?.syncState).toBe('conflict');
  });

  it('pages through many rows that share one server timestamp', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    for (let i = 0; i < 5; i++) await phone.repo.create({ name: `Place ${i}`, location: lisbon });
    await phone.engine.sync(); // one push → five rows with the same updated_at

    const laptop = await device(server, { pullPageSize: 2 });
    const r = await laptop.engine.sync();
    expect(r.pulled).toBe(5);
    expect(await laptop.repo.list()).toHaveLength(5);
  });

  it('shares one run between concurrent sync calls', async () => {
    const server = new FakeSyncServer();
    const phone = await device(server);
    await phone.repo.create({ name: 'Lisbon', location: lisbon });
    const [a, b] = await Promise.all([phone.engine.sync(), phone.engine.sync()]);
    expect(a).toBe(b);
    expect(server.rows.size).toBe(1);
  });
});

describe('parseServerTime', () => {
  it('reads Postgres microsecond timestamps', () => {
    expect(parseServerTime('2026-11-04T12:00:00.123456+00:00')).toBe(
      Date.parse('2026-11-04T12:00:00.123Z'),
    );
    expect(() => parseServerTime('nope')).toThrow();
  });
});
