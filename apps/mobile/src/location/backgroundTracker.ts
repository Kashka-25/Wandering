import type { TrackPoint } from '@wandering/local-data';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';
import { theme } from '@/ui/theme';
import type { LocationTracker } from './foregroundTracker';
import { deliverFixes, setRecordingListener } from './recordingSink';
import { t } from '@/i18n';

/**
 * Records a journey with the screen off or the app closed (Phase 3b, ADR 0016). Android runs a
 * foreground service with a persistent notification for as long as it records, so recording is
 * never hidden. It needs "Allow all the time", asked for only after the in-app explanation.
 */
export const JOURNEY_TASK = 'wandering-journey-recording';

const toFix = (l: Location.LocationObject): TrackPoint => ({
  recordedAt: new Date(l.timestamp).toISOString(),
  lat: l.coords.latitude,
  lng: l.coords.longitude,
  accuracyM: l.coords.accuracy ?? null,
  altitudeM: l.coords.altitude ?? null,
  speedMps: l.coords.speed ?? null,
  heading: l.coords.heading ?? null,
});

/** The background task. Defined when this module loads, which the root layout does at startup. */
export async function handleLocationTask({
  data,
  error,
}: {
  data?: unknown;
  error?: unknown;
}): Promise<void> {
  if (error) return;
  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
  if (locations?.length) await deliverFixes(locations.map(toFix));
}

if (Platform.OS !== 'web') TaskManager.defineTask(JOURNEY_TASK, handleLocationTask);

export type BackgroundPermission = 'granted' | 'denied' | 'blocked';

/** Foreground first, then "Allow all the time". Call only after the in-app explanation. */
export async function requestBackgroundLocation(): Promise<BackgroundPermission> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return fg.canAskAgain ? 'denied' : 'blocked';
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status === 'granted') {
    // Android 13+ shows the recording notification only if Wandering may post notifications.
    // Recording is never hidden, so this is asked for too (declining still records).
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33)
      await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(
        () => undefined,
      );
    return 'granted';
  }
  return bg.canAskAgain ? 'denied' : 'blocked';
}

export async function hasBackgroundLocation(): Promise<boolean> {
  try {
    return (await Location.getBackgroundPermissionsAsync()).status === 'granted';
  } catch {
    return false;
  }
}

/** Whether the recording service is already running (after the app was closed and reopened). */
export async function isBackgroundRecording(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(JOURNEY_TASK);
  } catch {
    return false;
  }
}

export function backgroundTracker(): LocationTracker {
  return {
    async start(onFix) {
      if (!(await hasBackgroundLocation())) {
        return {
          ok: false,
          message: t(
            'Recording with the screen off needs location “Allow all the time”. You can record with Wandering open instead.',
          ),
        };
      }
      setRecordingListener((fixes) => fixes.forEach(onFix));
      try {
        if (!(await isBackgroundRecording())) {
          await Location.startLocationUpdatesAsync(JOURNEY_TASK, {
            accuracy: Location.Accuracy.High,
            timeInterval: 5000,
            distanceInterval: 10,
            pausesUpdatesAutomatically: false,
            activityType: Location.ActivityType.Fitness,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: t('Wandering is recording your journey'),
              notificationBody: t('Only you can see it. Open Wandering to pause or finish.'),
              notificationColor: theme.route.journey,
              killServiceOnDestroy: false,
            },
          });
        }
        return { ok: true };
      } catch {
        setRecordingListener(null);
        return {
          ok: false,
          message: t(
            'Background recording could not start. You can record with Wandering open instead.',
          ),
        };
      }
    },
    // The service keeps recording; fixes then go straight to the database (recordingSink).
    detach() {
      setRecordingListener(null);
    },
    stop() {
      setRecordingListener(null);
      void isBackgroundRecording().then((on) =>
        on ? Location.stopLocationUpdatesAsync(JOURNEY_TASK) : undefined,
      );
    },
  };
}
