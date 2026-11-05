import { describe, expect, it } from 'vitest';
import { DestinationsRepository, ValidationError } from './destinations';
import { LocalDatabase } from './driver';
import { MomentsRepository } from './moments';
import { migrate } from './schema';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';
import { VisitsRepository } from './visits';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';

async function setup() {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  let t = Date.parse('2027-05-01T10:00:00Z');
  const deps = {
    db,
    ownerId: OWNER,
    randomBytes: testRandomBytes,
    now: () => new Date((t += 1000)),
  };
  const outbox = () =>
    db.all<{ table_name: string; row_id: string; op: string }>('SELECT * FROM outbox ORDER BY seq');
  return {
    db,
    places: new DestinationsRepository(deps),
    moments: new MomentsRepository(deps),
    visits: new VisitsRepository(deps),
    outbox,
  };
}

describe('Moments on the device', () => {
  it('saves a Moment and queues it for upload in one step', async () => {
    const { moments, outbox } = await setup();
    const m = await moments.create({ title: ' Morning ', body: 'Sunrise.', tags: ['sunrise'] });
    expect(m).toMatchObject({ title: 'Morning', body: 'Sunrise.', syncState: 'pending' });
    expect(await outbox()).toEqual([
      expect.objectContaining({ table_name: 'moments', op: 'upsert' }),
    ]);
    expect(await moments.get(m.id)).toMatchObject({ title: 'Morning', tags: ['sunrise'] });
  });

  it('needs a title or some text, and a real date', async () => {
    const { moments } = await setup();
    await expect(moments.create({ title: '  ', body: '' })).rejects.toThrow(ValidationError);
    await expect(moments.create({ title: 'x', occurredAt: 'yesterday' })).rejects.toThrow(
      'That date and time is not valid.',
    );
    await expect(moments.create({ title: 'x', location: { lat: 95, lng: 0 } })).rejects.toThrow(
      'That location is not on the map.',
    );
  });

  it('lists newest first and filters by tag and by text, treating % and _ literally', async () => {
    const { moments } = await setup();
    await moments.create({ title: 'Old', occurredAt: '2027-01-01T08:00:00Z', tags: ['food'] });
    await moments.create({ title: 'New', occurredAt: '2027-06-01T08:00:00Z', body: '100% happy' });
    await moments.create({
      title: 'Middle',
      occurredAt: '2027-03-01T08:00:00Z',
      tags: ['food', 'sea'],
    });

    expect((await moments.list()).map((m) => m.title)).toEqual(['New', 'Middle', 'Old']);
    expect((await moments.list({ tag: 'food' })).map((m) => m.title)).toEqual(['Middle', 'Old']);
    expect((await moments.list({ text: '100%' })).map((m) => m.title)).toEqual(['New']);
    expect(await moments.list({ text: '_' })).toEqual([]);
  });

  it('a Moment the server never saw is simply forgotten when removed', async () => {
    const { moments, outbox } = await setup();
    const m = await moments.create({ title: 'Oops' });
    await moments.remove(m.id);
    expect(await moments.get(m.id)).toBeNull();
    expect(await outbox()).toEqual([]);
  });

  it('has no way to be shared', async () => {
    const { moments } = await setup();
    const m = await moments.create({ title: 'Private' });
    expect(Object.keys(m)).not.toEqual(expect.arrayContaining(['visibility']));
    expect(Object.keys(m).some((k) => /visib|audience|share/i.test(k))).toBe(false);
  });
});

describe('visits on the device', () => {
  it('records visits to an existing place, newest first', async () => {
    const { places, visits } = await setup();
    const p = await places.create({ name: 'Lisbon', location: { lat: 38.72, lng: -9.14 } });
    await visits.create({ destinationId: p.id, arrivedAt: '2027-05-01T09:00:00Z' });
    await visits.create({ destinationId: p.id, arrivedAt: '2028-05-01T09:00:00Z', notes: 'Again' });
    expect((await visits.list(p.id)).map((v) => v.notes)).toEqual(['Again', null]);
  });

  it('refuses a visit to a place that is not there, and a departure before arrival', async () => {
    const { places, visits } = await setup();
    await expect(visits.create({ destinationId: 'nope' })).rejects.toThrow(
      'That place no longer exists.',
    );
    const p = await places.create({ name: 'Porto', location: { lat: 41.15, lng: -8.62 } });
    const v = await visits.create({ destinationId: p.id, arrivedAt: '2027-05-01T09:00:00Z' });
    await expect(visits.update(v.id, { leftAt: '2027-05-01T08:00:00Z' })).rejects.toThrow(
      'You left before you arrived.',
    );
    expect((await visits.update(v.id, { leftAt: '2027-05-01T18:00:00Z' })).leftAt).toBe(
      '2027-05-01T18:00:00.000Z',
    );
  });
});
