import * as Location from 'expo-location';
import { usePathname, useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { readShareMarker, startLiveShare, stopLiveShare } from '@/location/liveShare';
import { ActivityPill } from '@/ui/ActivityPill';
import {
  mySharing,
  sendPosition,
  setSharingStatus,
  startSharing,
  stopSharing,
  type Audience,
  type Precision,
  type ShareDuration,
  type SharingSession,
} from './sharingApi';

interface LiveShareValue {
  session: SharingSession | null;
  /** 'background': also with the screen off. 'foreground': only while Wandering is open. */
  mode: 'background' | 'foreground' | null;
  start(choice: {
    audience: Audience;
    duration: ShareDuration;
    precision: Precision;
    members?: string[];
    groups?: string[];
    /** Keep sharing with the screen off (needs "Allow all the time"). */
    screenOff?: boolean;
    /** A short line friends see with your position (S-7). */
    status?: string;
  }): Promise<void>;
  /** Changes or clears the status line while sharing. */
  setStatus(text: string): Promise<void>;
  stop(): Promise<void>;
  refresh(): Promise<void>;
}

const LiveShareContext = createContext<LiveShareValue | null>(null);

/**
 * Live location sharing for the signed-in person (PRODUCT_SPEC S-1..S-4). Off until started.
 * With "Allow all the time" it keeps sharing with the screen off (its own service and
 * notification); without it, it shares only while Wandering is open.
 */
export function LiveShareProvider({ children }: { children: ReactNode }) {
  const { state, client } = useAuth();
  const userId = state.status === 'signedIn' ? state.userId : null;
  const [session, setSession] = useState<SharingSession | null>(null);
  const [mode, setMode] = useState<LiveShareValue['mode']>(null);
  const watcher = useRef<Location.LocationSubscription | null>(null);

  const stopWatching = () => {
    watcher.current?.remove();
    watcher.current = null;
  };

  const end = useCallback(async () => {
    stopWatching();
    await stopLiveShare().catch(() => undefined);
    setSession(null);
    setMode(null);
  }, []);

  // Shares while the app is open: send now, then as the phone moves.
  const watchForeground = useCallback(async () => {
    if (!client || Platform.OS === 'web') return;
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return;
    stopWatching();
    const send = (l: Location.LocationObject) =>
      sendPosition(client, {
        lat: l.coords.latitude,
        lng: l.coords.longitude,
        accuracyM: l.coords.accuracy ?? null,
        recordedAt: new Date(l.timestamp).toISOString(),
      }).then(
        (still) => (still ? undefined : end()),
        () => undefined,
      );
    watcher.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 30_000, distanceInterval: 25 },
      (l) => void send(l),
    );
  }, [client, end]);

  const begin = useCallback(
    async (s: SharingSession, screenOff: boolean) => {
      if (!userId) return;
      setSession(s);
      const background = await startLiveShare(userId, s, screenOff);
      setMode(background ? 'background' : 'foreground');
      if (!background) return watchForeground();
      // Friends see you straight away, rather than after the service's first fix.
      if (!client) return;
      const now = await Location.getLastKnownPositionAsync().catch(() => null);
      if (now)
        await sendPosition(client, {
          lat: now.coords.latitude,
          lng: now.coords.longitude,
          accuracyM: now.coords.accuracy ?? null,
          recordedAt: new Date(now.timestamp).toISOString(),
        }).catch(() => undefined);
    },
    [userId, client, watchForeground],
  );

  const refresh = useCallback(async () => {
    if (!client || !userId) return;
    try {
      const s = await mySharing(client);
      if (!s) await end();
      else if (s.id !== session?.id || !mode) {
        // Carry on the way it was chosen on this phone (screen off or only while open).
        const marker = await readShareMarker();
        await begin(s, marker?.sessionId === s.id ? marker.screenOff : false);
      }
    } catch {
      // Offline: keep what we have; the server ends expired sessions on its own.
    }
  }, [client, userId, session?.id, mode, begin, end]);

  // On sign-in and whenever the app comes back: pick up a session started earlier, or tidy one
  // that ended elsewhere. Signing out ends sharing on this phone.
  useEffect(() => {
    if (!userId) {
      void end();
      return;
    }
    void refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
      else if (mode === 'foreground') stopWatching();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // End on time, even with nothing moving.
  useEffect(() => {
    if (!session?.expires_at) return;
    const ms = Date.parse(session.expires_at) - Date.now();
    const t = setTimeout(() => void end(), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [session?.expires_at, end]);

  const value = useMemo<LiveShareValue>(
    () => ({
      session,
      mode,
      async start(choice) {
        if (!client) throw new Error('Sign in to share your location.');
        let s = await startSharing(client, choice);
        if (choice.status?.trim()) s = await setSharingStatus(client, choice.status);
        await begin(s, choice.screenOff ?? false);
      },
      async setStatus(text) {
        if (!client) return;
        const s = await setSharingStatus(client, text);
        setSession(s);
      },
      async stop() {
        if (client) await stopSharing(client);
        await end();
      },
      refresh,
    }),
    [session, mode, client, begin, end, refresh],
  );
  return <LiveShareContext.Provider value={value}>{children}</LiveShareContext.Provider>;
}

export function useLiveShare(): LiveShareValue {
  const ctx = useContext(LiveShareContext);
  if (!ctx) throw new Error('useLiveShare must be used inside LiveShareProvider');
  return ctx;
}

/**
 * "Sharing location", on every screen while sharing (DESIGN_SYSTEM §8), above the recording pill.
 * The two maps show theirs at the top middle instead, so this one steps aside there.
 */
export function SharingPill() {
  const { session } = useLiveShare();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  if (!session || path === '/share' || path === '/social' || path === '/atlas') return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: insets.bottom + 132 }]}
      accessibilityLiveRegion="polite"
    >
      <ActivityPill kind="sharing" onPress={() => router.push('/share')} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
