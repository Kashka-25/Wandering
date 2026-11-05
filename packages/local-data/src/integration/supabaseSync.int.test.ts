import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { DestinationsRepository } from '../destinations';
import { LocalDatabase } from '../driver';
import { rpcSyncTransport } from '../rpcTransport';
import { migrate } from '../schema';
import { SyncEngine } from '../sync';
import { nodeDriver, testRandomBytes } from '../testing/nodeDriver';

/**
 * End-to-end: the real SyncEngine, the real supabase-js client and the real
 * sync RPCs + RLS on the local stack. Proves the in-memory fake used by the
 * unit tests behaves like the server.
 */
function localStack(): { url: string; key: string } {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY) {
    return { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY };
  }
  const out = execSync('supabase status -o json', { encoding: 'utf8' });
  const s = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)) as Record<
    string,
    string
  >;
  const url = s.API_URL;
  const key = s.PUBLISHABLE_KEY ?? s.ANON_KEY;
  if (!url || !key) throw new Error('Local Supabase is not running (npm run db:start).');
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url))
    throw new Error('Integration tests only run against a local stack.');
  return { url, key };
}

const { url, key } = localStack();

async function newUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const email = `it-${randomUUID()}@test.local`;
  const { data, error } = await client.auth.signUp({ email, password: `pw-${randomUUID()}` });
  if (error || !data.user || !data.session)
    throw new Error(`sign-up failed: ${error?.message ?? 'no session'}`);
  return { client, userId: data.user.id };
}

async function device(client: SupabaseClient, userId: string) {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  const transport = rpcSyncTransport(async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as unknown;
  });
  return {
    repo: new DestinationsRepository({ db, ownerId: userId, randomBytes: testRandomBytes }),
    engine: new SyncEngine({ db, transport, ownerId: userId }),
    db,
  };
}

describe('sync against the local Supabase stack', () => {
  let a: Awaited<ReturnType<typeof newUser>>;
  let b: Awaited<ReturnType<typeof newUser>>;

  beforeAll(async () => {
    a = await newUser();
    b = await newUser();
  });

  it('sign-up creates a private-by-default profile and settings', async () => {
    const { data: settings } = await a.client
      .from('user_settings')
      .select('tracking_mode, nearby_discovery_enabled')
      .single();
    expect(settings).toEqual({ tracking_mode: 'off', nearby_discovery_enabled: false });
  });

  it('round-trips a place between two devices of the same user, with a real conflict', async () => {
    const phone = await device(a.client, a.userId);
    const laptop = await device(a.client, a.userId);

    const d = await phone.repo.create({
      name: 'Lisbon',
      location: { lat: 38.7223, lng: -9.1393 },
      tags: ['city'],
    });
    expect(await phone.engine.sync()).toMatchObject({ pushed: 1, conflicts: 0, rejected: 0 });

    await laptop.engine.sync();
    expect(await laptop.repo.get(d.id)).toMatchObject({
      name: 'Lisbon',
      location: { lat: 38.7223, lng: -9.1393 },
      tags: ['city'],
      syncState: 'synced',
    });

    await phone.repo.update(d.id, { notes: 'phone' });
    await phone.engine.sync();
    await laptop.repo.update(d.id, { notes: 'laptop' });
    expect(await laptop.engine.sync()).toMatchObject({ conflicts: 1 });
    expect((await laptop.repo.get(d.id))?.notes).toBe('phone');

    await phone.repo.setStatus(d.id, 'planned');
    await phone.repo.remove(d.id);
    await phone.engine.sync();
    await laptop.engine.sync();
    expect(await laptop.repo.list()).toEqual([]);
  });

  it('never lets another account read or overwrite those places', async () => {
    const mine = await device(a.client, a.userId);
    const d = await mine.repo.create({ name: 'Secret cove', location: { lat: 37.1, lng: -8.6 } });
    await mine.engine.sync();

    const theirs = await device(b.client, b.userId);
    expect(await theirs.engine.sync()).toMatchObject({ pulled: 0 });
    const { data } = await b.client.from('destinations').select('id');
    expect(data).toEqual([]);

    const { data: res } = await b.client.rpc('sync_push_destinations', {
      items: [
        {
          op: 'upsert',
          id: d.id,
          base_updated_at: null,
          payload: { id: d.id, name: 'Hijacked', lat: 0, lng: 0, status: 'wishlist', tags: [] },
        },
      ],
    });
    expect((res as { status: string }[])[0]?.status).toBe('rejected');
    const { data: still } = await a.client
      .from('destinations')
      .select('name')
      .eq('id', d.id)
      .single();
    expect(still).toEqual({ name: 'Secret cove' });
  });
});
