import type { TrackPoint } from '@wandering/local-data';
import * as Location from 'expo-location';
import { t } from '@/i18n';

/**
 * Where journey fixes come from (ADR 0008). Phase 3a records while Wandering is open, using the
 * same "while using the app" permission as check-ins. Background recording, with Android's
 * foreground-service notification and its own disclosure, replaces this in Phase 3b behind the
 * same interface.
 */
export interface LocationTracker {
  start(onFix: (p: TrackPoint) => void): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Ends the recording (and, in the background, Android's recording service). */
  stop(): void;
  /** Stops listening without ending a recording that should carry on (e.g. the app closing). */
  detach?(): void;
}

export function foregroundTracker(): LocationTracker {
  let sub: Location.LocationSubscription | null = null;
  return {
    async start(onFix) {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          return {
            ok: false,
            message: perm.canAskAgain
              ? t('Wandering needs your location to record a journey. Nothing is shared.')
              : t(
                  'Location is turned off for Wandering. You can allow it in your phone’s settings.',
                ),
          };
        }
        sub?.remove();
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 3000, distanceInterval: 5 },
          (loc) =>
            onFix({
              recordedAt: new Date(loc.timestamp).toISOString(),
              lat: loc.coords.latitude,
              lng: loc.coords.longitude,
              accuracyM: loc.coords.accuracy ?? null,
              altitudeM: loc.coords.altitude ?? null,
              speedMps: loc.coords.speed ?? null,
              heading: loc.coords.heading ?? null,
            }),
        );
        return { ok: true };
      } catch {
        return {
          ok: false,
          message: t(
            'Your position could not be found. Check that location is on, then try again.',
          ),
        };
      }
    },
    stop() {
      sub?.remove();
      sub = null;
    },
    // In the foreground, nothing records without the app, so detaching stops too.
    detach() {
      sub?.remove();
      sub = null;
    },
  };
}
