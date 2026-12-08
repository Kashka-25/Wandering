import { JourneysRepository, type TrackPoint } from '@wandering/local-data';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { openLocalDatabase, randomBytes } from '@/data/openLocalDatabase';
import { theme } from '@/ui/theme';
import { hasBackgroundLocation } from './backgroundTracker';
import { t } from '@/i18n';

/**
 * Automatic journeys (PRODUCT_SPEC J-2, J-5; ADR 0017).
 *
 * When its owner turns it on, Android's location service runs at low accuracy, about once a
 * minute, with a notification that always shows. Fixes go to the detector (autoDetect.ts) in the
 * person's encrypted database. A journey it notices is held on the phone for review; it never
 * syncs, and never becomes anything social, until it is kept.
 */
export const AUTO_TASK = 'wandering-automatic-journeys';
const MARKER = 'wandering.automatic';

const toFix = (l: Location.LocationObject): TrackPoint => ({
  recordedAt: new Date(l.timestamp).toISOString(),
  lat: l.coords.latitude,
  lng: l.coords.longitude,
  accuracyM: l.coords.accuracy ?? null,
  altitudeM: l.coords.altitude ?? null,
  speedMps: l.coords.speed ?? null,
  heading: l.coords.heading ?? null,
});

let listener: ((fixes: TrackPoint[]) => Promise<void>) | null = null;

/** While the app runs, the data layer takes the fixes itself (one database connection). */
export function setAutomaticListener(fn: ((fixes: TrackPoint[]) => Promise<void>) | null) {
  listener = fn;
}

async function readMarker(): Promise<{ userId: string } | null> {
  try {
    const raw = await SecureStore.getItemAsync(MARKER);
    const m = raw ? (JSON.parse(raw) as { userId?: string }) : null;
    return m?.userId ? { userId: m.userId } : null;
  } catch {
    return null;
  }
}

/** The background task: to the running app, or straight into the database if Android closed it. */
export async function handleAutomaticTask({
  data,
  error,
}: {
  data?: unknown;
  error?: unknown;
}): Promise<'listener' | 'stored' | 'dropped'> {
  if (error) return 'dropped';
  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
  if (!locations?.length) return 'dropped';
  const fixes = locations.map(toFix);
  if (listener) {
    await listener(fixes);
    return 'listener';
  }
  const marker = await readMarker();
  if (!marker) return 'dropped';
  const db = await openLocalDatabase(marker.userId);
  try {
    await new JourneysRepository({ db, ownerId: marker.userId, randomBytes }).detect(fixes);
    return 'stored';
  } finally {
    await db.close();
  }
}

if (Platform.OS !== 'web') TaskManager.defineTask(AUTO_TASK, handleAutomaticTask);

export async function isAutomaticRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(AUTO_TASK);
  } catch {
    return false;
  }
}

/** Whether automatic mode is on for this person on this phone. */
export async function isAutomaticOn(userId: string): Promise<boolean> {
  return (await readMarker())?.userId === userId;
}

/** Turns automatic mode on. Call only after the explanation and "Allow all the time". */
export async function startAutomatic(userId: string): Promise<boolean> {
  if (Platform.OS === 'web' || !(await hasBackgroundLocation())) return false;
  await SecureStore.setItemAsync(MARKER, JSON.stringify({ userId }));
  try {
    if (!(await isAutomaticRunning())) {
      await Location.startLocationUpdatesAsync(AUTO_TASK, {
        // Low accuracy, about once a minute: enough to notice a journey, light on the battery.
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 60_000,
        distanceInterval: 0,
        deferredUpdatesInterval: 60_000,
        pausesUpdatesAutomatically: true,
        foregroundService: {
          notificationTitle: t('Wandering notices your journeys'),
          notificationBody: t(
            'Only you see them, and nothing is kept until you review it. Turn off in Privacy.',
          ),
          notificationColor: theme.route.journey,
          killServiceOnDestroy: false,
        },
      });
    }
    return true;
  } catch {
    await SecureStore.deleteItemAsync(MARKER).catch(() => undefined);
    return false;
  }
}

/** Turns automatic mode off: the service and its notification stop at once. */
export async function stopAutomatic(): Promise<void> {
  await SecureStore.deleteItemAsync(MARKER).catch(() => undefined);
  if (await isAutomaticRunning()) await Location.stopLocationUpdatesAsync(AUTO_TASK);
}

/**
 * On opening the app: if automatic mode is on but Android stopped the service (a restart, or
 * permission taken away), start it again, or turn the mode off if it is no longer allowed.
 */
export async function resumeAutomatic(userId: string): Promise<boolean> {
  if (Platform.OS === 'web' || !(await isAutomaticOn(userId))) return false;
  if (await isAutomaticRunning()) return true;
  if (await startAutomatic(userId)) return true;
  await stopAutomatic();
  return false;
}
