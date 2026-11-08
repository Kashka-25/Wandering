import { InvalidStatusTransitionError } from '@wandering/domain';
import { describe, expect, it } from 'vitest';
import { DestinationsRepository, ValidationError } from './destinations';
import { LocalDatabase } from './driver';
import { uuidv7 } from './ids';
import { LOCAL_SCHEMA_VERSION, migrate } from './schema';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
const lisbon = { lat: 38.7223, lng: -9.1393 };

async function setup() {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  let t = Date.parse('2026-11-04T10:00:00Z');
  const repo = new DestinationsRepository({
    db,
    ownerId: OWNER,
    randomBytes: testRandomBytes,
    now: () => new Date((t += 1000)),
  });
  const outbox = () =>
    db.all<{ row_id: string; op: string; payload: string }>('SELECT * FROM outbox ORDER BY seq');
  return { db, repo, outbox };
}

describe('uuidv7', () => {
  it('produces RFC 9562 version-7 ids that sort by time', () => {
    const a = uuidv7(testRandomBytes, 1_700_000_000_000);
    const b = uuidv7(testRandomBytes, 1_700_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });
});

describe('migrations', () => {
  it('are idempotent', async () => {
    const db = new LocalDatabase(nodeDriver());
    expect(await migrate(db)).toBe(LOCAL_SCHEMA_VERSION);
    expect(await migrate(db)).toBe(LOCAL_SCHEMA_VERSION);
  });

  it('refuse a database written by a newer app version', async () => {
    const db = new LocalDatabase(nodeDriver());
    await db.transaction((tx) => tx.exec(`PRAGMA user_version = ${LOCAL_SCHEMA_VERSION + 1}`));
    await expect(migrate(db)).rejects.toThrow(/newer than this app/);
  });
});

describe('LocalDatabase transactions', () => {
  it('roll back completely on error', async () => {
    const { db } = await setup();
    await expect(
      db.transaction(async (tx) => {
        await tx.run("INSERT INTO sync_meta (key, value) VALUES ('k', 'v')");
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await db.all('SELECT * FROM sync_meta')).toEqual([]);
  });

  it('never interleave, even when started concurrently', async () => {
    const { db } = await setup();
    const tick = () => new Promise((r) => setTimeout(r, 1));
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        db.transaction(async (tx) => {
          await tick();
          await tx.run('INSERT INTO sync_meta (key, value) VALUES (?, ?)', [`k${i}`, String(i)]);
          await tick();
        }),
      ),
    );
    expect(await db.first<{ n: number }>('SELECT count(*) AS n FROM sync_meta')).toEqual({ n: 10 });
  });
});

describe('DestinationsRepository', () => {
  it('saves a wishlist place locally and queues it for sync in one step', async () => {
    const { repo, outbox } = await setup();
    const d = await repo.create({ name: '  Lisbon ', location: lisbon });
    expect(d.status).toBe('wishlist');
    expect(d.name).toBe('Lisbon');
    expect(d.syncState).toBe('pending');
    expect((await repo.list()).map((x) => x.id)).toEqual([d.id]);
    const queued = await outbox();
    expect(queued).toHaveLength(1);
    expect(JSON.parse(queued[0]!.payload)).toMatchObject({
      id: d.id,
      name: 'Lisbon',
      lat: lisbon.lat,
      status: 'wishlist',
    });
  });

  it('coalesces repeated edits into one queued upload carrying the latest state', async () => {
    const { repo, outbox } = await setup();
    const d = await repo.create({ name: 'Lisbon', location: lisbon });
    await repo.update(d.id, { notes: 'Tram 28' });
    await repo.update(d.id, { notes: 'Tram 28 at dawn', tags: ['city'] });
    const queued = await outbox();
    expect(queued).toHaveLength(1);
    expect(JSON.parse(queued[0]!.payload)).toMatchObject({
      notes: 'Tram 28 at dawn',
      tags: ['city'],
    });
  });

  it('follows the destination lifecycle and refuses invalid moves without writing anything', async () => {
    const { repo, outbox } = await setup();
    const d = await repo.create({ name: 'Porto', location: { lat: 41.15, lng: -8.63 } });
    await repo.setStatus(d.id, 'planned');
    await repo.setStatus(d.id, 'in_progress');
    const before = await outbox();
    await expect(repo.setStatus(d.id, 'wishlist')).rejects.toBeInstanceOf(
      InvalidStatusTransitionError,
    );
    expect((await repo.get(d.id))?.status).toBe('in_progress');
    expect(await outbox()).toEqual(before);
    await repo.setStatus(d.id, 'visited');
    expect((await repo.list({ status: 'visited' })).map((x) => x.id)).toEqual([d.id]);
  });

  it('validates input', async () => {
    const { repo } = await setup();
    await expect(repo.create({ name: ' ', location: lisbon })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(repo.create({ name: 'X', location: { lat: 95, lng: 0 } })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      repo.create({ name: 'X', location: lisbon, estStart: '2027-05-10', estEnd: '2027-05-01' }),
    ).rejects.toThrow(/end date/);
    expect(await repo.list()).toEqual([]);
  });

  it('forgets a place deleted before it ever reached the server', async () => {
    const { db, repo, outbox } = await setup();
    const d = await repo.create({ name: 'Lisbon', location: lisbon });
    await repo.remove(d.id);
    expect(await repo.list()).toEqual([]);
    expect(await outbox()).toEqual([]);
    expect(await db.all('SELECT * FROM destinations')).toEqual([]);
  });

  it('only ever reads the signed-in owner’s rows', async () => {
    const { db, repo } = await setup();
    await repo.create({ name: 'Mine', location: lisbon });
    const other = new DestinationsRepository({
      db,
      ownerId: 'bbbbbbbb-0000-4000-8000-000000000002',
      randomBytes: testRandomBytes,
    });
    expect(await other.list()).toEqual([]);
  });
});
