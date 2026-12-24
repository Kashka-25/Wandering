import * as Location from 'expo-location';
import { t } from '@/i18n';

export type Located = { lat: number; lng: number } | { error: string };

/**
 * Where the phone is, for centring a map. Location is asked for only now, on tap
 * (PRIVACY_MODEL: location on request), and the position never leaves the phone.
 */
export async function locateMe(): Promise<Located> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted')
      return {
        error: t('Location is off for Wandering. You can allow it in your phone’s settings.'),
      };
    const pos =
      (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ??
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return { error: t('Your position couldn’t be found just now.') };
  }
}
