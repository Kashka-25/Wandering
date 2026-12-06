import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { sendPosition, untilLabel, type Precision } from '@/features/social/sharingApi';
import { supabase } from '@/lib/supabase';
import { theme } from '@/ui/theme';
import { hasBackgroundLocation } from './backgroundTracker';
import { t } from '@/i18n';

/**
 * Live location sharing's own background service (PRIVACY_MODEL §4: independent of journey
 * recording, with its own notification and pill). It sends only the newest position, and stops by
 * itself when the session is stopped elsewhere or expires.
 */
export const LIVE_TASK = 'wandering-live-share';
const MARKER = 'wandering.sharing';

interface ShareMarker {
  userId: string;
  sessionId: string;
  expiresAt: string | null;
  /** The person chose to keep sharing with the screen off. */
  screenOff: boolean;
}

export async function readShareMarker(): Promise<ShareMarker | null> {
  try {
    const raw = await SecureStore.getItemAsync(MARKER);
    const m = raw ? (JSON.parse(raw) as Partial<ShareMarker>) : null;
    return m?.userId && m.sessionId
      ? {
          userId: m.userId,
          sessionId: m.sessionId,
          expiresAt: m.expiresAt ?? null,
          screenOff: m.screenOff === true,
        }
      : null;
  } catch {
    return null;
  }
}

export async function isLiveShareRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(LIVE_TASK);
  } catch {
    return false;
  }
}

/** Ends the service and forgets the session on this phone (the server is told separately). */
export async function stopLiveShare(): Promise<void> {
  await SecureStore.deleteItemAsync(MARKER).catch(() => undefined);
  if (await isLiveShareRunning()) await Location.stopLocationUpdatesAsync(LIVE_TASK);
}

/** The background task: send the newest fix; stop when sharing has ended. */
export async function handleLiveShareTask({
  data,
  error,
}: {
  data?: unknown;
  error?: unknown;
}): Promise<'sent' | 'stopped' | 'skipped'> {
  if (error) return 'skipped';
  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
  const newest = locations?.reduce<Location.LocationObject | null>(
    (a, l) => (!a || l.timestamp > a.timestamp ? l : a),
    null,
  );
  const marker = await readShareMarker();
  if (!marker || !supabase) {
    await stopLiveShare();
    return 'stopped';
  }
  if (marker.expiresAt && Date.parse(marker.expiresAt) <= Date.now()) {
    await stopLiveShare();
    return 'stopped';
  }
  if (!newest) return 'skipped';
  try {
    const still = await sendPosition(supabase, {
      lat: newest.coords.latitude,
      lng: newest.coords.longitude,
      accuracyM: newest.coords.accuracy ?? null,
      recordedAt: new Date(newest.timestamp).toISOString(),
    });
    if (!still) {
      await stopLiveShare();
      return 'stopped';
    }
    return 'sent';
  } catch {
    return 'skipped'; // offline: the next fix tries again
  }
}

if (Platform.OS !== 'web') TaskManager.defineTask(LIVE_TASK, handleLiveShareTask);

/**
 * Starts sending positions with the screen off, if "Allow all the time" is granted. Returns false
 * otherwise; the app then shares only while it's open.
 */
export async function startLiveShare(
  userId: string,
  session: { id: string; expires_at: string | null; precision: Precision },
  screenOff: boolean,
): Promise<boolean> {
  await SecureStore.setItemAsync(
    MARKER,
    JSON.stringify({ userId, sessionId: session.id, expiresAt: session.expires_at, screenOff }),
  );
  if (!screenOff || Platform.OS === 'web' || !(await hasBackgroundLocation())) return false;
  try {
    if (await isLiveShareRunning()) await Location.stopLocationUpdatesAsync(LIVE_TASK);
    await Location.startLocationUpdatesAsync(LIVE_TASK, {
      accuracy:
        session.precision === 'precise' ? Location.Accuracy.High : Location.Accuracy.Balanced,
      timeInterval: 30_000,
      distanceInterval: session.precision === 'precise' ? 25 : 250,
      pausesUpdatesAutomatically: false,
      foregroundService: {
        notificationTitle: t('Wandering is sharing your location'),
        notificationBody: t('With the friends you chose. {untilLabel}. Open Wandering to stop.', {
          untilLabel: untilLabel(session.expires_at),
        }),
        notificationColor: theme.social.accent,
        killServiceOnDestroy: false,
      },
    });
    return true;
  } catch {
    return false;
  }
}
