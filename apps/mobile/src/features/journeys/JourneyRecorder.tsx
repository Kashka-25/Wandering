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
import { foregroundTracker, type LocationTracker } from '@/location/foregroundTracker';

/** Fixes are saved in small batches: every few fixes, or every few seconds. */
const FLUSH_EVERY = 5;
const FLUSH_MS = 10_000;

interface RecorderValue {
  /** The journey being recorded or paused, if any. */
  active: Journey | null;
  /** Its kept points so far, for drawing the path as it grows. */
  points: StoredTrackPoint[];
  /** A problem with location, in words for people. */
  problem: string | null;
  start(
    input: JourneyStart,
  ): Promise<{ ok: true; journey: Journey } | { ok: false; message: string }>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  finish(edit?: { title?: string; notes?: string | null }): Promise<Journey | null>;
  discard(): Promise<void>;
}

const RecorderContext = createContext<RecorderValue | null>(null);

/**
 * Records one journey at a time for the signed-in person (PRODUCT_SPEC J-1, J-4). Fixes go
 * straight into the encrypted database on this phone. If the app restarts mid-journey, recording
 * picks up again; signing out stops it.
 */
export function JourneyRecorderProvider({
  children,
  tracker: trackerOverride,
}: {
  children: ReactNode;
  tracker?: LocationTracker;
}) {
  const { state, notifyLocalChange } = useData();
  const repo = state.status === 'ready' ? state.journeys : null;
  const tracker = useMemo(() => trackerOverride ?? foregroundTracker(), [trackerOverride]);
  const [active, setActive] = useState<Journey | null>(null);
  const [points, setPoints] = useState<StoredTrackPoint[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const buffer = useRef<TrackPoint[]>([]);
  const activeId = useRef<string | null>(null);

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
    const r = await tracker.start((p) => {
      buffer.current.push(p);
      if (buffer.current.length >= FLUSH_EVERY) void flush();
    });
    setProblem(r.ok ? null : r.message);
    return r;
  }, [tracker, flush]);

  // On sign-in (or app start), find a journey left recording and carry on with it.
  useEffect(() => {
    if (!repo) {
      tracker.stop();
      activeId.current = null;
      setActive(null);
      setPoints([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      const j = await repo.active();
      if (cancelled) return;
      activeId.current = j?.id ?? null;
      setActive(j);
      setPoints(j ? await repo.points(j.id) : []);
      if (j?.status === 'recording') await listen();
    })();
    return () => {
      cancelled = true;
      tracker.stop();
    };
  }, [repo, tracker, listen]);

  // Save fixes regularly while recording, even when few arrive.
  useEffect(() => {
    if (active?.status !== 'recording') return;
    const t = setInterval(() => void flush(), FLUSH_MS);
    return () => clearInterval(t);
  }, [active?.status, flush]);

  const value = useMemo<RecorderValue>(
    () => ({
      active,
      points,
      problem,
      async start(input) {
        if (!repo) return { ok: false, message: 'Your journeys live on your phone.' };
        const journey = await repo.start(input);
        activeId.current = journey.id;
        const r = await listen();
        if (!r.ok) {
          // No location, no journey: nothing is left half-started.
          await repo.discard(journey.id);
          activeId.current = null;
          return r;
        }
        await reload();
        notifyLocalChange();
        return { ok: true, journey };
      },
      async pause() {
        if (!repo || !active) return;
        await flush();
        tracker.stop();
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
        tracker.stop();
        const saved = await repo.finish(active.id, edit);
        await reload();
        notifyLocalChange();
        return saved;
      },
      async discard() {
        if (!repo || !active) return;
        tracker.stop();
        buffer.current = [];
        await repo.discard(active.id);
        await reload();
        notifyLocalChange();
      },
    }),
    [active, points, problem, repo, listen, reload, flush, tracker, notifyLocalChange],
  );

  return <RecorderContext.Provider value={value}>{children}</RecorderContext.Provider>;
}

export function useJourneyRecorder(): RecorderValue {
  const ctx = useContext(RecorderContext);
  if (!ctx) throw new Error('useJourneyRecorder must be used inside JourneyRecorderProvider');
  return ctx;
}
