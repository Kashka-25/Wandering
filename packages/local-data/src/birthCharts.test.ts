import { describe, expect, it } from 'vitest';
import { BirthChartsRepository, type BirthChartInput } from './birthCharts';
import { ValidationError } from './destinations';
import { LocalDatabase } from './driver';
import { migrate } from './schema';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';

async function setup(ownerId = OWNER) {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  return { db, repo: new BirthChartsRepository({ db, ownerId, randomBytes: testRandomBytes }) };
}

const sydney: BirthChartInput = {
  birthDate: '1990-01-15',
  birthTime: '14:00',
  timeAccuracy: 'exact',
  windowStart: null,
  windowEnd: null,
  placeName: 'Sydney, Australia',
  lat: -33.8688,
  lng: 151.2093,
  tzName: 'Australia/Sydney',
  utcOffsetSeconds: 39600,
  offsetOverridden: false,
  utcInstant: '1990-01-15T03:00:00.000Z',
  engineVersion: 'astronomy-engine, tz 2026f',
};

describe('birth charts on this phone', () => {
  it('saves, reads back and replaces the birth details', async () => {
    const { repo } = await setup();
    expect(await repo.mine()).toBeNull();
    const saved = await repo.save(sydney);
    expect(saved).toMatchObject({ ...sydney, label: 'Me' });

    const again = await repo.save({
      ...sydney,
      birthTime: '14:05',
      utcInstant: '1990-01-15T03:05:00.000Z',
    });
    expect(again.id).toBe(saved.id);
    expect(again.birthTime).toBe('14:05');
  });

  it('never queues birth details for sync', async () => {
    const { db, repo } = await setup();
    await repo.save(sydney);
    const queued = await db.all<{ table_name: string }>('SELECT * FROM outbox');
    expect(queued).toHaveLength(0);
  });

  it('deletes them for good', async () => {
    const { db, repo } = await setup();
    await repo.save(sydney);
    await repo.remove();
    expect(await repo.mine()).toBeNull();
    expect(await db.all('SELECT * FROM birth_charts')).toHaveLength(0);
  });

  it('keeps each account to its own details', async () => {
    const { db, repo } = await setup();
    await repo.save(sydney);
    const other = new BirthChartsRepository({ db, ownerId: OTHER, randomBytes: testRandomBytes });
    expect(await other.mine()).toBeNull();
  });

  it('keeps a time window and clears what does not apply', async () => {
    const { repo } = await setup();
    const saved = await repo.save({
      ...sydney,
      timeAccuracy: 'window',
      windowStart: '06:00',
      windowEnd: '09:00',
      utcInstant: '1990-01-14T20:30:00.000Z',
    });
    expect(saved).toMatchObject({ birthTime: null, windowStart: '06:00', windowEnd: '09:00' });
  });

  it('keeps no time, offset or UTC moment when the time is unknown', async () => {
    const { repo } = await setup();
    const saved = await repo.save({ ...sydney, timeAccuracy: 'unknown', offsetOverridden: true });
    expect(saved).toMatchObject({
      birthTime: null,
      utcOffsetSeconds: null,
      utcInstant: null,
      offsetOverridden: false,
    });
  });

  it.each([
    [{ birthDate: '' }, 'Choose the date of birth.'],
    [{ birthDate: '1750-06-01' }, 'The Celestial Atlas starts at 1800.'],
    [{ placeName: '  ' }, 'Choose where you were born.'],
    [{ lat: 95 }, 'That birthplace is not on the map.'],
    [{ birthTime: '25:00' }, 'Choose the time of birth.'],
    [{ utcInstant: null }, 'The birth time needs to be converted to UTC first.'],
    [
      { timeAccuracy: 'window', windowStart: '09:00', windowEnd: '06:00' },
      'The latest time must be after the earliest.',
    ],
  ] as const)('refuses %o', async (change, message) => {
    const { repo } = await setup();
    await expect(repo.save({ ...sydney, ...change })).rejects.toThrow(new ValidationError(message));
  });
});
