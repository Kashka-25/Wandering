import { haversineDistanceM } from '@wandering/geo';
import type { TrackPoint } from './journeys';

/**
 * Automatic journeys (PRODUCT_SPEC J-2, J-5; ADR 0008 option A, ADR 0017).
 *
 * A small state machine over the occasional location fixes Android delivers while automatic mode
 * is on. It notices when you leave the place you were resting, records the way, and notices when
 * you come to rest again. A detected journey is held on the phone for review: it never syncs, and
 * never becomes anything social, until its owner keeps it.
 */
export interface DetectorState {
  /** Where you were last resting, and since when. */
  rest: { lat: number; lng: number; at: string } | null;
  /** The journey being detected, if you're on the move. */
  journeyId: string | null;
  /** The last fix that was a real move, to tell when you've stopped. */
  lastMove: { lat: number; lng: number; at: string } | null;
}

export const EMPTY_DETECTOR: DetectorState = { rest: null, journeyId: null, lastMove: null };

/** Leaving your resting place by this much starts a journey. */
export const AUTO_START_M = 250;
/** Moving this far from the last move counts as still moving. */
export const AUTO_MOVE_M = 60;
/** This long without moving ends the journey. */
export const AUTO_STOP_MS = 10 * 60_000;
/** How long a resting place lasts before it is taken afresh. */
export const AUTO_REST_REFRESH_MS = 30 * 60_000;
/** Fixes vaguer than this are ignored for detection. */
export const AUTO_MAX_ACCURACY_M = 100;
/** Detected journeys shorter than this were just pottering about, and are dropped. */
export const AUTO_MIN_JOURNEY_M = 400;

export type DetectorAction =
  | { type: 'start'; points: TrackPoint[] }
  | { type: 'add'; points: TrackPoint[] }
  | { type: 'end'; at: string };

const ms = (iso: string) => Date.parse(iso);

/** One fix through the detector: the next state, and what to do with the journey. */
export function stepDetector(
  state: DetectorState,
  fix: TrackPoint,
): { state: DetectorState; actions: DetectorAction[] } {
  if (fix.accuracyM != null && fix.accuracyM > AUTO_MAX_ACCURACY_M) {
    // Too vague to judge a move, but time still passes: a long silence can end a journey.
    return endIfStill(state, fix.recordedAt);
  }
  const here = { lat: fix.lat, lng: fix.lng, at: fix.recordedAt };

  if (!state.journeyId) {
    if (!state.rest) return { state: { ...state, rest: here }, actions: [] };
    const away = haversineDistanceM(state.rest, here);
    if (away >= AUTO_START_M) {
      // Off you go: the journey starts where you were resting.
      const from: TrackPoint = {
        recordedAt: new Date(
          Math.max(ms(state.rest.at), ms(fix.recordedAt) - 60_000),
        ).toISOString(),
        lat: state.rest.lat,
        lng: state.rest.lng,
        accuracyM: null,
      };
      return {
        state: { rest: null, journeyId: 'pending', lastMove: here },
        actions: [{ type: 'start', points: [from, fix] }],
      };
    }
    // Still near where you rest. The resting place holds, so a walk is measured from where it
    // began; after a long while it moves to here, so a slow drift never adds up to a journey.
    const stale = ms(fix.recordedAt) - ms(state.rest.at) > AUTO_REST_REFRESH_MS;
    return { state: { ...state, rest: stale ? here : state.rest }, actions: [] };
  }

  const last = state.lastMove ?? here;
  if (haversineDistanceM(last, here) >= AUTO_MOVE_M) {
    return { state: { ...state, lastMove: here }, actions: [{ type: 'add', points: [fix] }] };
  }
  const ended = endIfStill(state, fix.recordedAt);
  if (ended.actions.length) return ended;
  return { state, actions: [{ type: 'add', points: [fix] }] };
}

/** Ends the journey if nothing has moved for long enough (also used when the app wakes). */
export function endIfStill(
  state: DetectorState,
  now: string,
): { state: DetectorState; actions: DetectorAction[] } {
  if (!state.journeyId || !state.lastMove) return { state, actions: [] };
  if (ms(now) - ms(state.lastMove.at) < AUTO_STOP_MS) return { state, actions: [] };
  return {
    state: { rest: state.lastMove, journeyId: null, lastMove: null },
    actions: [{ type: 'end', at: state.lastMove.at }],
  };
}

/** A travel mode guessed from how fast the journey went while moving. */
export function guessTravelMode(distanceM: number, movingS: number): 'walk' | 'cycle' | 'drive' {
  const speed = movingS > 0 ? distanceM / movingS : 0;
  if (speed > 7) return 'drive';
  if (speed > 2.6) return 'cycle';
  return 'walk';
}
