import { describe, expect, it } from 'vitest';
import { ValidationError } from './destinations';
import { LocalDatabase } from './driver';
import { ExpeditionsRepository, moveItem } from './expeditions';
import { migrate } from './schema';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
const A = '00000000-0000-7000-8000-0000000000a1';
const B = '00000000-0000-7000-8000-0000000000b1';

async function setup() {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  let t = Date.parse('2027-01-01T10:00:00Z');
  const repo = new ExpeditionsRepository({
    db,
    ownerId: OWNER,
    randomBytes: testRandomBytes,
    now: () => new Date((t += 1000)),
  });
  const outbox = () =>
    db.all<{ op: string; payload: string }>(
      "SELECT op, payload FROM outbox WHERE table_name = 'expeditions' ORDER BY seq",
    );
  return { repo, outbox };
}

describe('expeditions on the device', () => {
  it('creates an expedition with its lists and queues one upload', async () => {
    const { repo, outbox } = await setup();
    const x = await repo.create({
      title: ' Portugal by train ',
      startDate: '2027-05-01',
      endDate: '2027-05-14',
      budget: { amount: 1200.5, currency: 'EUR' },
      itinerary: [{ destinationId: A, arrive: '2027-05-01' }, { destinationId: B }],
      checklist: [{ id: 'c1', label: 'Rail pass', done: false }],
      companions: [{ name: 'Maya' }],
    });
    expect(x).toMatchObject({
      title: 'Portugal by train',
      status: 'planning',
      syncState: 'pending',
    });
    const [entry] = await outbox();
    const payload = JSON.parse(entry!.payload);
    // Only set keys travel, matching the server's shape check.
    expect(payload.itinerary).toEqual([
      { destination_id: A, arrive: '2027-05-01' },
      { destination_id: B },
    ]);
    expect(payload.budget_amount).toBe(1200.5);
    expect(await repo.get(x.id)).toMatchObject({ budget: { amount: 1200.5, currency: 'EUR' } });
  });

  it('changes lists in one step, e.g. reordering and ticking', async () => {
    const { repo, outbox } = await setup();
    const x = await repo.create({
      title: 'Japan',
      itinerary: [{ destinationId: A }, { destinationId: B }],
      checklist: [{ id: 'c1', label: 'Passport', done: false }],
    });
    const next = await repo.update(x.id, (cur) => ({
      itinerary: moveItem(cur.itinerary, 1, 0),
      checklist: cur.checklist.map((c) => ({ ...c, done: true })),
    }));
    expect(next.itinerary.map((s) => s.destinationId)).toEqual([B, A]);
    expect(next.checklist[0]!.done).toBe(true);
    expect(await outbox()).toHaveLength(1); // the newest state replaces the queued one
  });

  it('checks the same rules as the server', async () => {
    const { repo } = await setup();
    await expect(repo.create({ title: '  ' })).rejects.toThrow(ValidationError);
    await expect(
      repo.create({ title: 'x', startDate: '2027-05-10', endDate: '2027-05-01' }),
    ).rejects.toThrow('The expedition ends before it starts.');
    await expect(
      repo.create({ title: 'x', budget: { amount: 10, currency: 'euro' } }),
    ).rejects.toThrow('Use a three-letter currency code, like EUR or AUD.');
    await expect(
      repo.create({ title: 'x', itinerary: [{ destinationId: A }, { destinationId: A }] }),
    ).rejects.toThrow('A place can appear only once in an itinerary.');
    await expect(repo.create({ title: 'x', companions: [{ name: '' }] })).rejects.toThrow(
      'Companion names need 1 to 80 characters.',
    );
  });

  it('lists upcoming plans first, soonest first, then finished ones', async () => {
    const { repo } = await setup();
    const done = await repo.create({ title: 'Done', startDate: '2026-01-01' });
    await repo.update(done.id, () => ({ status: 'completed' }));
    await repo.create({ title: 'Later', startDate: '2028-01-01' });
    await repo.create({ title: 'Sooner', startDate: '2027-03-01' });
    await repo.create({ title: 'Someday' });
    expect((await repo.list()).map((x) => x.title)).toEqual(['Sooner', 'Later', 'Someday', 'Done']);
  });

  it('moveItem ignores impossible moves', () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2, 3], 5, 0)).toEqual([1, 2, 3]);
  });
});
