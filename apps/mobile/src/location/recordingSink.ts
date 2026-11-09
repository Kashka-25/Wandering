import { JourneysRepository, type TrackPoint } from '@wandering/local-data';
import * as SecureStore from 'expo-secure-store';
import { openLocalDatabase, randomBytes } from '@/data/openLocalDatabase';

/**
 * Where background fixes go (Phase 3b, ADR 0016).
 *
 * While Wandering's JavaScript is running, the journey recorder listens and saves fixes itself.
 * If Android has closed the app during a journey, the recording service keeps running and wakes
 * the app headlessly: there is no recorder then, so the fixes are written straight into the
 * person's encrypted database, using a small marker kept in secure storage.
 */
const MARKER = 'wandering.recording';

export interface RecordingMarker {
  userId: string;
  journeyId: string;
  /** Recording with the screen off (the background service), rather than only while open. */
  background: boolean;
}

let listener: ((fixes: TrackPoint[]) => void) | null = null;

export function setRecordingListener(fn: ((fixes: TrackPoint[]) => void) | null) {
  listener = fn;
}

export async function setRecordingMarker(marker: RecordingMarker | null): Promise<void> {
  if (marker) await SecureStore.setItemAsync(MARKER, JSON.stringify(marker));
  else await SecureStore.deleteItemAsync(MARKER).catch(() => undefined);
}

export async function readRecordingMarker(): Promise<RecordingMarker | null> {
  try {
    const raw = await SecureStore.getItemAsync(MARKER);
    const m = raw ? (JSON.parse(raw) as Partial<RecordingMarker>) : null;
    return m?.userId && m.journeyId
      ? { userId: m.userId, journeyId: m.journeyId, background: m.background === true }
      : null;
  } catch {
    return null;
  }
}

/** Hands fixes from the background task to the recorder, or saves them directly if it isn't running. */
export async function deliverFixes(
  fixes: TrackPoint[],
): Promise<'listener' | 'stored' | 'dropped'> {
  if (fixes.length === 0) return 'dropped';
  if (listener) {
    listener(fixes);
    return 'listener';
  }
  const marker = await readRecordingMarker();
  if (!marker) return 'dropped';
  const db = await openLocalDatabase(marker.userId);
  try {
    await new JourneysRepository({ db, ownerId: marker.userId, randomBytes }).addPoints(
      marker.journeyId,
      fixes,
    );
    return 'stored';
  } finally {
    await db.close();
  }
}
