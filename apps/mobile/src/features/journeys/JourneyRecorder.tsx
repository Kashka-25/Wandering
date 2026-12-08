import type { Journey, JourneyStart, StoredTrackPoint, TrackPoint } from '@wandering/local-data';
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
import { useData } from '@/data/DataProvider';
import { useAuth } from '@/features/auth/AuthProvider';
import { backgroundTracker, isBackgroundRecording } from '@/location/backgroundTracker';
import { foregroundTracker, type LocationTracker } from '@/location/foregroundTracker';
import { readRecordingMarker, setRecordingMarker } from '@/location/recordingSink';
import { t } from '@/i18n';

/** Fixes are saved in small batches: every few fixes, or every few seconds. */
const FLUSH_EVERY = 5;
const FLUSH_MS = 10_000;

interface RecorderValue {
  /** The journey being recorded or paused, if any. */
  active: Journey | null;
  /** True when it records with the screen off (Android's recording notification is showing). */
  background: boolean;
  /** Its kept points so far, for drawing the path as it grows. */
  points: StoredTrackPoint[];
  /** A problem with location, in words for people. */
  problem: string | null;
  start(
    input: JourneyStart,
    options?: { background?: boolean },
  ): Promise<{ ok: true; journey: Journey } | { ok: false; message: string }>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  finish(edit?: { title?: string; notes?: string | null }): Promise<Journey | null>;
  discard(): Promise<void>;
}

const RecorderContext = createContext<RecorderValue | null>(null);

/**
 * Records one journey at a time for the signed-in person (PRODUCT_SPEC J-1, J-3, J-4).
 *
 * Fixes go straight into the encrypted database on this phone. A journey records either while
 * Wandering is open, or (Phase 3b) with the screen off through Android's recording service. If
 * the app restarts mid-journey, recording carries on the same way; signing out stops it.
 */
export function JourneyRecorderProvider({
  children,
  tracker: trackerOverride,
}: {
  children: ReactNode;
  /** Tests replace both trackers with one stand-in. */
  tracker?: LocationTracker;
}) {
  const { state, notifyLocalChange } = useData();
  const auth = useAuth();
  const userId = auth.state.status === 'signedIn' ? auth.state.userId : null;
  const repo = state.status === 'ready' ? state.journeys : null;
  const trackers = useMemo(
    () => ({
      foreground: trackerOverride ?? foregroundTracker(),
      background: trackerOverride ?? backgroundTracker(),
    }),
    [trackerOverride],
  );
  const [active, setActive] = useState<Journey | null>(null);
  const [background, setBackground] = useState(false);
  const [points, setPoints] = useState<StoredTrackPoint[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const buffer = useRef<TrackPoint[]>([]);
  const activeId = useRef<string | null>(null);
  const mode = useRef<'foreground' | 'background'>('foreground');
  const tracker = () => trackers[mode.current];

  const reload = useCallback(async () => {
    if (!repo) return;
    const j = await repo.active();
    activeId.current = j?.id ?? null;
    setActive(j);
    setPoints(j ? await repo.points(j.id) : []);
  }, [repo]);

  const flush = useCallback(async () => {
    const id = activeId.current;
    if (!repo || !id || buffer.current.length === 0) return;
    const batch = buffer.current;
    buffer.current = [];
    const kept = await repo.addPoints(id, batch);
    if (kept) {
      await reload();
      notifyLocalChange();
    }
  }, [repo, reload, notifyLocalChange]);

  const listen = useCallback(async () => {
    const r = await trackers[mode.current].start((p) => {
      buffer.current.push(p);
      if (buffer.current.length >= FLUSH_EVERY) void flush();
    });
    setProblem(r.ok ? null : r.message);
    return r;
  }, [trackers, flush]);

  const setMode = (m: 'foreground' | 'background') => {
    mode.current = m;
    setBackground(m === 'background');
  };

  // On sign-in (or app start), find a journey left recording and carry on with it the same way.
  useEffect(() => {
    if (!repo) {
      trackers.foreground.detach?.();
      trackers.background.detach?.();
      activeId.current = null;
      setActive(null);
      setPoints([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      const j = await repo.active();
      if (cancelled) return;
      const marker = await readRecordingMarker();
      const wasBackground =
        marker?.journeyId === j?.id &&
        (marker?.background === true || (await isBackgroundRecording()));
      setMode(wasBackground ? 'background' : 'foreground');
      activeId.current = j?.id ?? null;
      setActive(j);
      setPoints(j ? await repo.points(j.id) : []);
      if (j?.status === 'recording') await listen();
    })();
    return () => {
      cancelled = true;
      // Leaving this screen tree stops listening, but never ends a background recording.
      trackers.foreground.detach?.();
      trackers.background.detach?.();
    };
  }, [repo, trackers, listen]);

  // Save fixes regularly while recording, even when few arrive.
  useEffect(() => {
    if (active?.status !== 'recording') return;
    const tmp = setInterval(() => void flush(), FLUSH_MS);
    return () => clearInterval(tmp);
  }, [active?.status, flush]);

  const value = useMemo<RecorderValue>(
    () => ({
      active,
      background,
      points,
      problem,
      async start(input, options) {
        if (!repo || !userId) return { ok: false, message: t('Your journeys live on your phone.') };
        const journey = await repo.start(input);
        activeId.current = journey.id;
        setMode(options?.background ? 'background' : 'foreground');
        await setRecordingMarker({
          userId,
          journeyId: journey.id,
          background: mode.current === 'background',
        });
        const r = await listen();
        if (!r.ok) {
          // No location, no journey: nothing is left half-started.
          await repo.discard(journey.id);
          await setRecordingMarker(null);
          activeId.current = null;
          setMode('foreground');
          return r;
        }
        await reload();
        notifyLocalChange();
        return { ok: true, journey };
      },
      async pause() {
        if (!repo || !active) return;
        await flush();
        tracker().stop();
        await repo.pause(active.id);
        await reload();
        notifyLocalChange();
      },
      async resume() {
        if (!repo || !active) return;
        await repo.resume(active.id);
        await listen();
        await reload();
        notifyLocalChange();
      },
      async finish(edit) {
        if (!repo || !active) return null;
        await flush();
        tracker().stop();
        await setRecordingMarker(null);
        const saved = await repo.finish(active.id, edit);
        setMode('foreground');
        await reload();
        notifyLocalChange();
        return saved;
      },
      async discard() {
        if (!repo || !active) return;
        tracker().stop();
        await setRecordingMarker(null);
        buffer.current = [];
        await repo.discard(active.id);
        setMode('foreground');
        await reload();
        notifyLocalChange();
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, background, points, problem, repo, userId, listen, reload, flush, notifyLocalChange],
  );

  return <RecorderContext.Provider value={value}>{children}</RecorderContext.Provider>;
}

export function useJourneyRecorder(): RecorderValue {
  const ctx = useContext(RecorderContext);
  if (!ctx) throw new Error('useJourneyRecorder must be used inside JourneyRecorderProvider');
  return ctx;
}
