import { describe, expect, it } from 'vitest';
import {
  AUTO_STOP_MS,
  EMPTY_DETECTOR,
  guessTravelMode,
  stepDetector,
  type DetectorState,
} from './autoDetect';
import { LocalDatabase } from './driver';
import { JourneysRepository, type TrackPoint } from './journeys';
import { migrate } from './schema';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
const T0 = Date.parse('2026-04-03T07:00:00Z');

/** A fix `min` minutes after 07:00, `m` metres east of home (on the equator, 1° ≈ 111.32 km). */
const at = (min: number, m: number, accuracyM = 15): TrackPoint => ({
  recordedAt: new Date(T0 + min * 60_000).toISOString(),
  lat: 0,
  lng: m / 111_320,
  accuracyM,
});

/** A day: an hour at home, a 2.4 km walk over 30 min, then sitting in a café for 20 min. */
const day = (): TrackPoint[] => [
  ...Array.from({ length: 6 }, (_, i) => at(i * 10, i % 2 ? 12 : 0)), // home, a little jitter
  ...Array.from({ length: 31 }, (_, i) => at(60 + i, i * 80)), // walking, 80 m a minute
  ...Array.from({ length: 21 }, (_, i) => at(91 + i, 2400 + (i % 2) * 10)), // the café
];

function run(fixes: TrackPoint[], state: DetectorState = EMPTY_DETECTOR) {
  const actions: string[] = [];
  for (const f of fixes) {
    const step = stepDetector(state, f);
    actions.push(...step.actions.map((a) => a.type));
    state = step.state.journeyId === 'pending' ? { ...step.state, journeyId: 'j' } : step.state;
  }
  return { state, actions };
}

describe('the automatic-journey detector', () => {
  it('stays quiet at home, starts when you leave, ends when you come to rest', () => {
    const { actions, state } = run(day());
    expect(actions[0]).toBe('start');
    expect(actions.filter((a) => a === 'start')).toHaveLength(1);
    expect(actions.at(-1)).toBe('end');
    expect(state.journeyId).toBeNull();
    expect(state.rest).not.toBeNull(); // resting at the café now
  });

  it('ignores home jitter and vague fixes', () => {
    const { actions } = run([at(0, 0), at(5, 40), at(10, 900, 400), at(15, 60)]);
    expect(actions).toEqual([]);
  });

  it('does not end a journey after a short stop at the lights', () => {
    const { actions } = run([
      at(0, 0),
      at(1, 300),
      at(2, 380),
      at(2 + (AUTO_STOP_MS / 60_000 - 2), 385), // stopped, but not for long enough
      at(12, 900),
    ]);
    expect(actions).not.toContain('end');
  });

  it('guesses how you travelled from your moving speed', () => {
    expect(guessTravelMode(2400, 30 * 60)).toBe('walk');
    expect(guessTravelMode(9000, 30 * 60)).toBe('cycle');
    expect(guessTravelMode(30_000, 30 * 60)).toBe('drive');
  });
});

describe('detected journeys on the phone (J-5)', () => {
  async function setup() {
    const db = new LocalDatabase(nodeDriver());
    await migrate(db);
    const repo = new JourneysRepository({
      db,
      ownerId: OWNER,
      randomBytes: testRandomBytes,
      now: () => new Date(T0 + 3 * 3600_000),
    });
    const outbox = () =>
      db.all<{ op: string }>("SELECT op FROM outbox WHERE table_name = 'journeys'");
    return { db, repo, outbox };
  }

  it('holds a detected journey for review, sending nothing', async () => {
    const { repo, outbox } = await setup();
    // Android delivers fixes in batches; the detector's state survives between them.
    const fixes = day();
    await repo.detect(fixes.slice(0, 20));
    await repo.detect(fixes.slice(20));
    const pending = await repo.pendingReview();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      status: 'pending_review',
      source: 'automatic',
      travelMode: 'walk',
    });
    expect(pending[0]!.distanceM).toBeGreaterThan(2000);
    expect(await repo.list()).toEqual([]); // not among saved journeys
    expect(await outbox()).toEqual([]); // nothing queued to leave the phone
  });

  it('keeping it saves and syncs it as an automatic journey', async () => {
    const { db, repo } = await setup();
    await repo.detect(day());
    const [j] = await repo.pendingReview();
    const kept = await repo.keep(j!.id, { title: 'To the café' });
    expect(kept).toMatchObject({ status: 'saved', title: 'To the café', source: 'automatic' });
    const queued = await db.all<{ payload: string }>(
      "SELECT payload FROM outbox WHERE table_name = 'journeys'",
    );
    expect(JSON.parse(queued[0]!.payload)).toMatchObject({ source: 'automatic', status: 'saved' });
    await expect(repo.keep(j!.id)).rejects.toThrow(/no longer waiting/);
  });

  it('dismissing it leaves nothing behind', async () => {
    const { repo, outbox } = await setup();
    await repo.detect(day());
    const [j] = await repo.pendingReview();
    await repo.dismiss(j!.id);
    expect(await repo.pendingReview()).toEqual([]);
    expect(await repo.points(j!.id)).toEqual([]);
    expect(await outbox()).toEqual([]);
  });

  it('drops a short potter about, and ends a journey that went quiet', async () => {
    const { repo } = await setup();
    // 300 m out and back: a journey starts, but it is too short to keep.
    await repo.detect([at(0, 0), at(1, 300), at(2, 350), at(20, 350)]);
    expect(await repo.pendingReview()).toEqual([]);
    // A long walk, then the phone goes silent: on waking, the journey is ended.
    await repo.detect(Array.from({ length: 20 }, (_, i) => at(30 + i, 400 + i * 80)));
    expect(await repo.detectStill(new Date(T0 + 49 * 60_000).toISOString())).toBe(false);
    expect(await repo.detectStill(new Date(T0 + 70 * 60_000).toISOString())).toBe(true);
    expect(await repo.pendingReview()).toHaveLength(1);
  });

  it('stands aside while a journey is recorded by hand', async () => {
    const { repo } = await setup();
    await repo.start({ title: 'Walk on purpose' });
    await repo.detect(day());
    expect(await repo.pendingReview()).toEqual([]);
  });
});
