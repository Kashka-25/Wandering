import { describe, expect, it } from 'vitest';
import { ValidationError } from './destinations';
import { LocalDatabase } from './driver';
import { moveItem } from './expeditions';
import { RoutesRepository } from './routes';
import { migrate } from './schema';
import { SYNC_TABLES } from './tables';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
const PLACE = '00000000-0000-7000-8000-0000000000a1';
const EXPEDITION = '00000000-0000-7000-8000-0000000e0001';
const lisbon = { lat: 38.7223, lng: -9.1393, label: 'Lisbon', destinationId: PLACE };
const porto = { lat: 41.1579, lng: -8.6291 };

async function setup() {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  let t = Date.parse('2027-01-01T10:00:00Z');
  const repo = new RoutesRepository({
    db,
    ownerId: OWNER,
    randomBytes: testRandomBytes,
    now: () => new Date((t += 1000)),
  });
  const outbox = () =>
    db.all<{ op: string; payload: string }>(
      "SELECT op, payload FROM outbox WHERE table_name = 'routes' ORDER BY seq",
    );
  return { db, repo, outbox };
}

describe('routes on the device', () => {
  it('creates a route and queues one upload in the server’s shape', async () => {
    const { repo, outbox } = await setup();
    const r = await repo.create({
      name: ' Down the coast ',
      travelMode: 'transit',
      expeditionId: EXPEDITION,
      waypoints: [lisbon, { ...porto, label: '  ' }],
    });
    expect(r).toMatchObject({
      name: 'Down the coast',
      travelMode: 'transit',
      syncState: 'pending',
    });
    const [entry] = await outbox();
    const payload = JSON.parse(entry!.payload);
    // Only set keys travel; a blank label is left out.
    expect(payload.waypoints).toEqual([
      { lat: lisbon.lat, lng: lisbon.lng, label: 'Lisbon', destination_id: PLACE },
      { lat: porto.lat, lng: porto.lng },
    ]);
    expect(payload).toMatchObject({ expedition_id: EXPEDITION, travel_mode: 'transit' });
    expect(await repo.get(r.id)).toMatchObject({ waypoints: [lisbon, porto] });
  });

  it('defaults to walking with no waypoints, ready to draw', async () => {
    const { repo } = await setup();
    const r = await repo.create({ name: 'Morning loop' });
    expect(r).toMatchObject({ travelMode: 'walk', waypoints: [], expeditionId: null, notes: null });
  });

  it('reorders and edits waypoints in one queued change', async () => {
    const { repo, outbox } = await setup();
    const r = await repo.create({ name: 'Coast', waypoints: [lisbon, porto] });
    await repo.update(r.id, (cur) => ({
      waypoints: moveItem(cur.waypoints, 1, 0),
      notes: '  Take the slow train ',
    }));
    const got = await repo.get(r.id);
    expect(got?.waypoints.map((w) => w.lat)).toEqual([porto.lat, lisbon.lat]);
    expect(got?.notes).toBe('Take the slow train');
    // The outbox coalesces to the latest state of the row.
    const entries = await outbox();
    expect(JSON.parse(entries.at(-1)!.payload).waypoints[0].lat).toBe(porto.lat);
  });

  it('lists routes for an expedition', async () => {
    const { repo } = await setup();
    await repo.create({ name: 'A', expeditionId: EXPEDITION });
    await repo.create({ name: 'B' });
    expect((await repo.listForExpedition(EXPEDITION)).map((r) => r.name)).toEqual(['A']);
    expect((await repo.list()).map((r) => r.name)).toEqual(['B', 'A']);
  });

  it('refuses what the server would refuse', async () => {
    const { repo } = await setup();
    await expect(repo.create({ name: '  ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(
      repo.create({ name: 'Off the map', waypoints: [{ lat: 95, lng: 0 }] }),
    ).rejects.toThrow('off the map');
    await expect(
      repo.create({
        name: 'Too long',
        waypoints: Array.from({ length: 101 }, (_, i) => ({ lat: 0, lng: i })),
      }),
    ).rejects.toThrow('up to 100');
  });

  it('removing a route that never synced leaves nothing to upload', async () => {
    const { repo, outbox } = await setup();
    const r = await repo.create({ name: 'Draft' });
    await repo.remove(r.id);
    expect(await repo.get(r.id)).toBeNull();
    expect(await outbox()).toHaveLength(0);
  });

  it('routes sync after the places and expeditions they point at', () => {
    const order = SYNC_TABLES.map((t) => t.table);
    expect(order.indexOf('routes')).toBeGreaterThan(order.indexOf('destinations'));
    expect(order.indexOf('routes')).toBeGreaterThan(order.indexOf('expeditions'));
  });
});
