import { describe, expect, it } from 'vitest';
import { ValidationError } from './destinations';
import { LocalDatabase } from './driver';
import {
  judgePoint,
  JourneysRepository,
  simplifiedPath,
  trackTotals,
  type StoredTrackPoint,
  type TrackPoint,
} from './journeys';
import { migrate } from './schema';
import { SYNC_TABLES } from './tables';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';

async function setup() {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  let t = Date.parse('2026-04-03T07:00:00Z');
  const repo = new JourneysRepository({
    db,
    ownerId: OWNER,
    randomBytes: testRandomBytes,
    now: () => new Date((t += 1000)),
  });
  const outbox = () =>
    db.all<{ op: string; payload: string }>(
      "SELECT op, payload FROM outbox WHERE table_name = 'journeys' ORDER BY seq",
    );
  return { db, repo, outbox };
}

/** A walk east along the equator: about 1.11 m per 0.00001° of longitude. */
const walk = (startS: number, count: number, stepM = 20, everyS = 15, lat = 0): TrackPoint[] =>
  Array.from({ length: count }, (_, i) => ({
    recordedAt: new Date(
      Date.parse('2026-04-03T07:00:00Z') + (startS + i * everyS) * 1000,
    ).toISOString(),
    lat,
    lng: (i * stepM) / 111_320,
    accuracyM: 8,
  }));

describe('track filtering', () => {
  const at = (s: number, lng: number, accuracyM = 8): TrackPoint => ({
    recordedAt: new Date(Date.parse('2026-04-03T07:00:00Z') + s * 1000).toISOString(),
    lat: 0,
    lng,
    accuracyM,
  });

  it('keeps good fixes and drops inaccurate ones, jitter and GPS jumps', () => {
    expect(judgePoint(null, at(0, 0), 'walk')).toBe('keep');
    expect(judgePoint(null, at(0, 0, 80), 'walk')).toBe('inaccurate');
    expect(judgePoint(at(0, 0), at(10, 3 / 111_320), 'walk')).toBe('jitter');
    expect(judgePoint(at(0, 0), at(10, 15 / 111_320), 'walk')).toBe('keep');
    // 500 m in 10 s is not walking, but it is a fine pace by car.
    expect(judgePoint(at(0, 0), at(10, 500 / 111_320), 'walk')).toBe('jump');
    expect(judgePoint(at(0, 0), at(10, 500 / 111_320), 'drive')).toBe('keep');
    expect(judgePoint(at(10, 0), at(5, 0.01), 'walk')).toBe('out-of-order');
  });

  it('counts distance and moving time within segments only', () => {
    const pts: StoredTrackPoint[] = [
      { ...walk(0, 1)[0]!, segment: 0 },
      { ...walk(0, 2)[1]!, segment: 0 },
      // Resumed after a pause, somewhere else: the gap is not distance travelled.
      { recordedAt: '2026-04-03T08:00:00Z', lat: 1, lng: 1, segment: 1 },
      { recordedAt: '2026-04-03T08:00:15Z', lat: 1, lng: 1 + 20 / 111_320, segment: 1 },
    ];
    const t = trackTotals(pts);
    expect(t.distanceM).toBeGreaterThan(39);
    expect(t.distanceM).toBeLessThan(41);
    expect(t.movingS).toBe(30);
  });

  it('simplifies a straight line down to its ends', () => {
    const line = walk(0, 50).map(({ lat, lng }) => ({ lat, lng }));
    expect(simplifiedPath(line)).toHaveLength(2);
  });
});

describe('recording a journey', () => {
  it('records on the phone only, then saves one record to upload', async () => {
    const { repo, outbox } = await setup();
    const j = await repo.start({ title: 'Morning walk', travelMode: 'walk' });
    expect(j.status).toBe('recording');
    expect(await repo.active()).toMatchObject({ id: j.id });

    const fixes = walk(0, 10);
    // A wild fix in the middle is filtered out.
    fixes.splice(5, 0, {
      ...fixes[5]!,
      recordedAt: fixes[4]!.recordedAt.replace(':00.000', ':07.000'),
      lng: 1,
    });
    expect(await repo.addPoints(j.id, fixes)).toBe(10);
    expect(await outbox()).toHaveLength(0); // nothing leaves the phone while recording

    const saved = await repo.finish(j.id);
    expect(saved.status).toBe('saved');
    expect(saved.distanceM).toBeGreaterThan(175);
    expect(saved.distanceM).toBeLessThan(185);
    expect(saved.movingS).toBe(135);
    expect(saved.path).toHaveLength(2); // a straight walk simplifies to its ends
    expect(await repo.active()).toBeNull();

    const [entry] = await outbox();
    const payload = JSON.parse(entry!.payload);
    expect(payload).toMatchObject({ status: 'saved', title: 'Morning walk', moving_s: 135 });
    expect(payload.path).toHaveLength(2);
    // The raw points stay on the phone.
    expect(await repo.points(j.id)).toHaveLength(10);
    expect(JSON.stringify(payload)).not.toContain('accuracy');
  });

  it('does not count time or distance across a pause', async () => {
    const { repo } = await setup();
    const j = await repo.start({ title: 'Two halves' });
    await repo.addPoints(j.id, walk(0, 3));
    await repo.pause(j.id);
    expect(await repo.addPoints(j.id, walk(100, 3))).toBe(0); // ignored while paused
    await repo.resume(j.id);
    await repo.addPoints(j.id, walk(600, 3, 20, 15, 0.5)); // resumed 55 km away
    const saved = await repo.finish(j.id);
    expect(saved.distanceM).toBeLessThan(85); // two 40 m stretches, not the jump between them
    expect(saved.movingS).toBe(60);
  });

  it('allows only one journey at a time, and discarding leaves nothing behind', async () => {
    const { repo, outbox } = await setup();
    const j = await repo.start({ title: 'Oops' });
    await expect(repo.start({ title: 'Another' })).rejects.toBeInstanceOf(ValidationError);
    await repo.addPoints(j.id, walk(0, 5));
    await repo.discard(j.id);
    expect(await repo.get(j.id)).toBeNull();
    expect(await repo.points(j.id)).toHaveLength(0);
    expect(await outbox()).toHaveLength(0);
  });

  it('edits a saved journey’s name and notes, and removes it with its points', async () => {
    const { repo, outbox } = await setup();
    const j = await repo.start({ title: 'Walk' });
    await repo.addPoints(j.id, walk(0, 4));
    await repo.finish(j.id);
    const edited = await repo.update(j.id, { title: 'Alfama before breakfast', notes: ' Cold. ' });
    expect(edited).toMatchObject({ title: 'Alfama before breakfast', notes: 'Cold.' });
    expect((await repo.list()).map((x) => x.title)).toEqual(['Alfama before breakfast']);
    await repo.remove(j.id);
    expect(await repo.list()).toEqual([]);
    expect(await repo.points(j.id)).toHaveLength(0);
    // Never synced, so nothing is left to upload.
    expect(await outbox()).toHaveLength(0);
  });

  it('journeys sync last, after the routes they may follow', () => {
    expect(SYNC_TABLES.at(-1)?.table).toBe('journeys');
  });
});

describe('backing up raw points (3b)', () => {
  it('uploads a saved, synced journey in batches of 500, once', async () => {
    const { db, repo } = await setup();
    const j = await repo.start({ title: 'Long walk' });
    await repo.addPoints(j.id, walk(0, 1200));
    await repo.finish(j.id);
    const calls: { id: string; n: number }[] = [];
    const upload = async (id: string, pts: { lat: number }[]) =>
      void calls.push({ id, n: pts.length });

    // Not yet on the server: nothing to back up into.
    expect(await repo.backUpPoints(upload)).toEqual({ backedUp: 0 });
    await db.transaction((tx) =>
      tx.run("UPDATE journeys SET server_updated_at = '2026-04-03T08:00:00Z' WHERE id = ?", [j.id]),
    );
    const kept = (await repo.points(j.id)).length;
    expect(await repo.backUpPoints(upload)).toEqual({ backedUp: 1 });
    expect(calls.map((c) => c.n)).toEqual(
      [500, 500, kept - 1000].filter((n) => n > 0).slice(0, Math.ceil(kept / 500)),
    );
    expect(calls.reduce((s, c) => s + c.n, 0)).toBe(kept);
    // Done once: the next sync sends nothing.
    expect(await repo.backUpPoints(upload)).toEqual({ backedUp: 0 });
  });

  it('starts again if a batch fails', async () => {
    const { db, repo } = await setup();
    const j = await repo.start({ title: 'Walk' });
    await repo.addPoints(j.id, walk(0, 20));
    await repo.finish(j.id);
    await db.transaction((tx) =>
      tx.run("UPDATE journeys SET server_updated_at = '2026-04-03T08:00:00Z' WHERE id = ?", [j.id]),
    );
    await expect(
      repo.backUpPoints(async () => {
        throw new Error('offline');
      }),
    ).rejects.toThrow('offline');
    expect(await repo.backUpPoints(async () => undefined)).toEqual({ backedUp: 1 });
  });

  it('applies the retention choice on the phone, only to backed-up detail', async () => {
    const { db, repo } = await setup();
    const j = await repo.start({ title: 'Walk' });
    await repo.addPoints(j.id, walk(0, 20));
    await repo.finish(j.id);
    expect(await repo.purgeOldPoints(-1)).toBe(0); // not backed up yet: kept
    await db.transaction((tx) =>
      tx.run("UPDATE journeys SET server_updated_at = '2026-04-03T08:00:00Z' WHERE id = ?", [j.id]),
    );
    await repo.backUpPoints(async () => undefined);
    expect(await repo.purgeOldPoints(30)).toBe(0); // saved moments ago
    await db.transaction((tx) =>
      tx.run("UPDATE journeys SET ended_at = '2026-01-10T08:00:00Z' WHERE id = ?", [j.id]),
    );
    expect(await repo.purgeOldPoints(null)).toBe(0); // forever
    expect(await repo.purgeOldPoints(30)).toBe(1); // ended months ago
    expect(await repo.points(j.id)).toHaveLength(0);
    expect((await repo.get(j.id))?.distanceM).toBeGreaterThan(0); // the journey itself stays
  });
});
