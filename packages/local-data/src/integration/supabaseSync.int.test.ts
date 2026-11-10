import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { DestinationsRepository } from '../destinations';
import { ExpeditionsRepository } from '../expeditions';
import { MomentsRepository } from '../moments';
import { PHOTO_BUCKET, PhotosRepository, type PhotoFiles } from '../photos';
import { RoutesRepository } from '../routes';
import { JourneysRepository } from '../journeys';
import { SYNC_TABLES } from '../tables';
import { VisitsRepository } from '../visits';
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
  const deps = { db, ownerId: userId, randomBytes: testRandomBytes };
  return {
    repo: new DestinationsRepository(deps),
    moments: new MomentsRepository(deps),
    visits: new VisitsRepository(deps),
    photos: new PhotosRepository(deps),
    expeditions: new ExpeditionsRepository(deps),
    routes: new RoutesRepository(deps),
    journeys: new JourneysRepository(deps),
    files: storageFiles(client),
    engine: new SyncEngine({ db, transport, ownerId: userId, tables: SYNC_TABLES }),
    db,
  };
}

// A 1x1 JPEG with no metadata, standing in for a photo the app has re-encoded.
const TINY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);

/** PhotoFiles over real Supabase Storage. In tests every "local file" holds TINY_JPEG. */
function storageFiles(client: SupabaseClient): PhotoFiles {
  return {
    async upload(path) {
      const { error } = await client.storage
        .from(PHOTO_BUCKET)
        .upload(path, TINY_JPEG, { contentType: 'image/jpeg' });
      if (error && !/exists|Duplicate/i.test(error.message)) throw new Error(error.message);
    },
    async remove(path) {
      const { error } = await client.storage.from(PHOTO_BUCKET).remove([path]);
      if (error) throw new Error(error.message);
    },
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

  it('syncs a place, a visit to it and a Moment about it, offline-first, in one run', async () => {
    const phone = await device(a.client, a.userId);
    const laptop = await device(a.client, a.userId);

    // All three are created before the server has seen any of them.
    const p = await phone.repo.create({ name: 'Porto', location: { lat: 41.1579, lng: -8.6291 } });
    await phone.visits.create({
      destinationId: p.id,
      arrivedAt: '2027-05-01T09:00:00Z',
      notes: 'Rainy',
    });
    const m = await phone.moments.create({
      title: 'Pastel de nata',
      body: 'Still warm.',
      occurredAt: '2027-05-01T10:15:00Z',
      location: { lat: 41.1579, lng: -8.6291 },
      tags: ['food'],
      destinationId: p.id,
    });
    expect(await phone.engine.sync()).toMatchObject({ pushed: 3, conflicts: 0, rejected: 0 });

    await laptop.engine.sync();
    expect(await laptop.moments.get(m.id)).toMatchObject({
      title: 'Pastel de nata',
      occurredAt: '2027-05-01T10:15:00.000Z',
      location: { lat: 41.1579, lng: -8.6291 },
      tags: ['food'],
      destinationId: p.id,
      syncState: 'synced',
    });
    expect((await laptop.visits.list(p.id)).map((v) => v.notes)).toEqual(['Rainy']);

    await laptop.moments.remove(m.id);
    await laptop.engine.sync();
    await phone.engine.sync();
    expect(await phone.moments.get(m.id)).toBeNull();
  });

  it('uploads a photo, syncs it to another device, and keeps it from other accounts', async () => {
    const phone = await device(a.client, a.userId);
    const laptop = await device(a.client, a.userId);
    const m = await phone.moments.create({ title: 'Harbour' });
    const photo = await phone.photos.add({
      id: randomUUID(),
      momentId: m.id,
      localUri: 'file:///test/harbour.jpg',
      width: 1,
      height: 1,
      bytes: TINY_JPEG.length,
    });
    await phone.engine.sync(); // the Moment
    await phone.photos.uploadPending(phone.files);
    expect(await phone.engine.sync()).toMatchObject({ pushed: 1, rejected: 0 });

    await laptop.engine.sync();
    const [seen] = await laptop.photos.listFor(m.id);
    expect(seen).toMatchObject({ id: photo.id, uploaded: true, localUri: null });
    const { data: signed } = await a.client.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(photo.objectPath, 60);
    expect((await fetch(signed!.signedUrl)).status).toBe(200);

    const { data: theirs } = await b.client.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(photo.objectPath, 60);
    expect(theirs).toBeNull();
  });

  it('syncs an expedition with its itinerary, checklist and budget, and a retry is not a conflict', async () => {
    const phone = await device(a.client, a.userId);
    const laptop = await device(a.client, a.userId);
    const place = await phone.repo.create({
      name: 'Kyoto',
      location: { lat: 35.0116, lng: 135.7681 },
    });
    const x = await phone.expeditions.create({
      title: 'Japan in spring',
      startDate: '2027-04-01',
      endDate: '2027-04-20',
      budget: { amount: 3500.75, currency: 'AUD' },
      itinerary: [{ destinationId: place.id, arrive: '2027-04-02', notes: 'Temples at dawn' }],
      checklist: [{ id: 'c1', label: 'JR Pass', done: false }],
      companions: [{ name: 'Sam' }],
    });
    expect(await phone.engine.sync()).toMatchObject({ pushed: 2, conflicts: 0, rejected: 0 });

    await laptop.engine.sync();
    expect(await laptop.expeditions.get(x.id)).toMatchObject({
      title: 'Japan in spring',
      budget: { amount: 3500.75, currency: 'AUD' },
      itinerary: [{ destinationId: place.id, arrive: '2027-04-02', notes: 'Temples at dawn' }],
      checklist: [{ id: 'c1', label: 'JR Pass', done: false }],
      companions: [{ name: 'Sam' }],
      syncState: 'synced',
    });

    await laptop.expeditions.update(x.id, (cur) => ({
      checklist: cur.checklist.map((c) => ({ ...c, done: true })),
    }));
    expect(await laptop.engine.sync()).toMatchObject({ pushed: 1, conflicts: 0 });
    await phone.engine.sync();
    expect((await phone.expeditions.get(x.id))?.checklist[0]?.done).toBe(true);
  });

  it('syncs a route through a place, made offline, and the server measures it', async () => {
    const phone = await device(a.client, a.userId);
    const laptop = await device(a.client, a.userId);
    const lisbon = await phone.repo.create({
      name: 'Lisbon',
      location: { lat: 38.7223, lng: -9.1393 },
    });
    const x = await phone.expeditions.create({ title: 'Portugal by train' });
    const r = await phone.routes.create({
      name: 'Down the coast',
      travelMode: 'transit',
      expeditionId: x.id,
      waypoints: [
        { lat: 38.7223, lng: -9.1393, label: 'Lisbon', destinationId: lisbon.id },
        { lat: 41.1579, lng: -8.6291, label: 'Porto' },
      ],
    });
    // Place, expedition and route all go up in one run, in that order.
    expect(await phone.engine.sync()).toMatchObject({ pushed: 3, conflicts: 0, rejected: 0 });

    const { data } = await a.client.from('routes').select('distance_m').eq('id', r.id).single();
    expect((data as { distance_m: number }).distance_m / 1000).toBeCloseTo(274, 0);

    await laptop.engine.sync();
    expect(await laptop.routes.listForExpedition(x.id)).toMatchObject([
      { id: r.id, travelMode: 'transit', waypoints: r.waypoints, syncState: 'synced' },
    ]);

    await laptop.routes.update(r.id, (cur) => ({ waypoints: [...cur.waypoints].reverse() }));
    expect(await laptop.engine.sync()).toMatchObject({ pushed: 1, conflicts: 0 });
    await phone.engine.sync();
    expect((await phone.routes.get(r.id))?.waypoints[0]?.label).toBe('Porto');
  });

  it('keeps a journey on the phone while recording, then syncs only its saved summary', async () => {
    const phone = await device(a.client, a.userId);
    const laptop = await device(a.client, a.userId);
    const j = await phone.journeys.start({ title: 'Morning walk', travelMode: 'walk' });
    const t0 = Date.now();
    await phone.journeys.addPoints(
      j.id,
      Array.from({ length: 8 }, (_, i) => ({
        recordedAt: new Date(t0 + i * 15_000).toISOString(),
        lat: 38.7101,
        lng: -9.1366 + (i * 20) / 87_000,
        accuracyM: 6,
      })),
    );
    // Nothing leaves the phone while recording.
    expect(await phone.engine.sync()).toMatchObject({ pushed: 0 });
    const { data: none } = await a.client.from('journeys').select('id');
    expect(none).toEqual([]);

    await phone.journeys.finish(j.id);
    expect(await phone.engine.sync()).toMatchObject({ pushed: 1, rejected: 0 });

    await laptop.engine.sync();
    const there = await laptop.journeys.get(j.id);
    expect(there).toMatchObject({ title: 'Morning walk', status: 'saved', syncState: 'synced' });
    expect(there!.path.length).toBeGreaterThanOrEqual(2);
    expect(there!.distanceM).toBeGreaterThan(130);
    // Raw GPS points are not synced to other devices.
    expect(await laptop.journeys.points(j.id)).toEqual([]);

    // 3b: the phone backs them up privately; only their owner can read them.
    const kept = (await phone.journeys.points(j.id)).length;
    expect(
      await phone.journeys.backUpPoints(async (journey, points) => {
        const { error } = await a.client.rpc('upload_track_points', { journey, points });
        if (error) throw error;
      }),
    ).toEqual({ backedUp: 1 });
    const { count } = await a.client
      .from('journey_track_points')
      .select('*', { count: 'exact', head: true })
      .eq('journey_id', j.id);
    expect(count).toBe(kept);
    const { data: theirs } = await b.client.from('journey_track_points').select('journey_id');
    expect(theirs).toEqual([]);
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
