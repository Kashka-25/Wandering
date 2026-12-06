import * as Location from 'expo-location';
import { IS_WEB } from './platformSupport';
import { t, tk } from '@/i18n';

export type LocationResult =
  | { ok: true; lat: number; lng: number; accuracyM: number | null }
  | { ok: false; reason: 'denied' | 'unavailable'; message: string };

/**
 * Asks for the current position once, while the app is open. Wandering never tracks in the
 * background here (journeys arrive in Phase 3 with their own disclosure). The position is used
 * for the action the person just chose and stored only in their own private records.
 */
/** Safari asks per site, and remembers a refusal until it is changed in the address bar's menu. */
export const WEB_DENIED = tk(
  'Your browser didn’t share your location. On iPhone, tap “aA” in Safari’s address bar → Website Settings → Location → Allow, and check Settings → Privacy → Location Services → Safari Websites. You can still choose a place by hand.',
);

export async function currentLocation(): Promise<LocationResult> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      return {
        ok: false,
        reason: 'denied',
        message: IS_WEB
          ? t(WEB_DENIED)
          : perm.canAskAgain
            ? t('Location permission was not given. You can still choose a place by hand.')
            : t(
                'Location is turned off for Wandering. You can allow it in your phone’s settings, or choose a place by hand.',
              ),
      };
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return {
      ok: true,
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyM: pos.coords.accuracy ?? null,
    };
  } catch {
    return {
      ok: false,
      reason: 'unavailable',
      message: t(
        'Your position could not be found. Check that location is on, or try again outside.',
      ),
    };
  }
}
