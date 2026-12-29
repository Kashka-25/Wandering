import NetInfo from '@react-native-community/netinfo';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BirthChartsRepository,
  DestinationsRepository,
  DocumentsRepository,
  ExpeditionsRepository,
  JourneysRepository,
  MomentsRepository,
  PhotosRepository,
  RoutesRepository,
  SYNC_TABLES,
  SyncEngine,
  VisitsRepository,
  rpcSyncTransport,
  type LocalDatabase,
  type SyncStatus,
} from '@wandering/local-data';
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
import { AppState, Platform } from 'react-native';
import { ticketStorage } from '@/features/expeditions/ticketFiles';
import { removeLocalFile, storageFiles } from '@/features/photos/storageFiles';
import { readCachedSettings } from '@/features/privacy/privacyApi';
import { resumeAutomatic, setAutomaticListener } from '@/location/automaticMode';
import {
  LOCAL_DATA_IS_EPHEMERAL,
  LocalStorageUnavailableError,
  openLocalDatabase,
  randomBytes,
} from './openLocalDatabase';
import { t } from '@/i18n';

export type DataState =
  | { status: 'closed' }
  | { status: 'opening' }
  | { status: 'unavailable'; message: string }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      db: LocalDatabase;
      destinations: DestinationsRepository;
      moments: MomentsRepository;
      visits: VisitsRepository;
      photos: PhotosRepository;
      expeditions: ExpeditionsRepository;
      documents: DocumentsRepository;
      routes: RoutesRepository;
      journeys: JourneysRepository;
      /** Celestial Atlas birth details: on this phone only, never synced. */
      birthCharts: BirthChartsRepository;
      sync: SyncEngine;
    };

interface DataContextValue {
  state: DataState;
  syncStatus: SyncStatus | null;
  /** Ask for a sync soon. Calls are debounced, and failures are retried on the next trigger. */
  requestSync: () => void;
  /** Re-reads the sync counters, e.g. after a local write. */
  refreshStatus: () => Promise<void>;
  /** Increases whenever local data may have changed (a local write or a finished sync). Lists re-read on change. */
  dataVersion: number;
  /** Call after writing to the local database: lists refresh, the counters update and a sync is queued. */
  notifyLocalChange: () => void;
}

const DataContext = createContext<DataContextValue | null>(null);

const SYNC_DEBOUNCE_MS = 1500;
/** How often the laptop version fetches changes made on the phone. */
const WEB_PULL_MS = 60_000;

/** Wraps supabase.rpc so it throws on any error (the sync engine then retries later). */
export function supabaseRpc(client: SupabaseClient) {
  return async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as unknown;
  };
}

export type OpenDatabase = (userId: string) => Promise<LocalDatabase>;

/**
 * Opens the signed-in user's encrypted database and keeps it in sync.
 * Sync runs on open, when the app returns to the foreground, when the
 * connection comes back, and shortly after local changes.
 */
/** user_settings.raw_track_retention in days; null keeps full detail forever. */
const RETENTION_DAYS = { '30d': 30, '365d': 365, forever: null } as const;

export function DataProvider({
  userId,
  client,
  open = openLocalDatabase,
  children,
}: {
  userId: string | null;
  client: SupabaseClient | null;
  open?: OpenDatabase;
  children: ReactNode;
}) {
  const [state, setState] = useState<DataState>({ status: 'closed' });
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ready = state.status === 'ready' ? state : null;

  useEffect(() => {
    if (!userId || !client) {
      setState({ status: 'closed' });
      setSyncStatus(null);
      return;
    }
    let cancelled = false;
    let opened: LocalDatabase | null = null;
    setState({ status: 'opening' });
    open(userId)
      .then((db) => {
        opened = db;
        if (cancelled) {
          void db.close();
          return;
        }
        const deps = { db, ownerId: userId, randomBytes };
        setState({
          status: 'ready',
          db,
          destinations: new DestinationsRepository(deps),
          moments: new MomentsRepository(deps),
          visits: new VisitsRepository(deps),
          photos: new PhotosRepository(deps),
          expeditions: new ExpeditionsRepository(deps),
          documents: new DocumentsRepository(deps),
          routes: new RoutesRepository(deps),
          journeys: new JourneysRepository(deps),
          birthCharts: new BirthChartsRepository(deps),
          sync: new SyncEngine({
            db,
            ownerId: userId,
            transport: rpcSyncTransport(supabaseRpc(client)),
            tables: SYNC_TABLES,
          }),
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState(
          error instanceof LocalStorageUnavailableError
            ? { status: 'unavailable', message: error.message }
            : {
                status: 'error',
                message: t('Your saved data could not be opened on this device.'),
              },
        );
      });
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      if (opened) void opened.close();
    };
  }, [userId, client, open]);

  const refreshStatus = useCallback(async () => {
    if (ready) setSyncStatus(await ready.sync.status());
  }, [ready]);

  const runSync = useCallback(async () => {
    if (!ready || !client) return;
    try {
      // Photo files go up first; their records are queued only once the file is safely stored.
      await ready.photos.uploadPending(storageFiles(client));
      // Ticket files likewise (ADR 0018).
      await ready.documents.uploadPending(ticketStorage(client));
      await ready.sync.sync();
      // Photos deleted and confirmed by the server: their files no longer need to be on this phone.
      for (const f of await ready.photos.forgettableFiles()) removeLocalFile(f.localUri);
      for (const f of await ready.documents.forgettableFiles()) removeLocalFile(f.localUri);
      // Saved journeys' full GPS detail is backed up privately, then kept only as long as chosen.
      await ready.journeys.backUpPoints(async (journey, points) => {
        const { error } = await client.rpc('upload_track_points', { journey, points });
        if (error) throw error;
      });
      const retention = (await readCachedSettings(ready.db))?.raw_track_retention ?? '365d';
      await ready.journeys.purgeOldPoints(RETENTION_DAYS[retention]);
    } catch {
      // Offline or the server is unreachable. Nothing is lost, and the status shows the pending count.
    } finally {
      await refreshStatus();
      setDataVersion((v) => v + 1); // a pull may have brought changes from another device
    }
  }, [ready, client, refreshStatus]);

  const requestSync = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void runSync(), SYNC_DEBOUNCE_MS);
  }, [runSync]);

  useEffect(() => {
    if (!ready) return;
    void runSync();
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') requestSync();
      // Web (ADR 0024): the tab's copy is lost if Safari discards it, so send changes the moment it
      // is hidden rather than after the debounce.
      else if (LOCAL_DATA_IS_EPHEMERAL) void runSync();
    });
    const netUnsub = NetInfo.addEventListener((n) => {
      if (n.isConnected && n.isInternetReachable !== false) requestSync();
    });
    return () => {
      appSub.remove();
      netUnsub();
    };
  }, [ready, runSync, requestSync]);

  // Web: fetch the phone's changes every minute while the tab is visible (ADR 0023).
  useEffect(() => {
    if (!ready || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') requestSync();
    }, WEB_PULL_MS);
    return () => clearInterval(timer);
  }, [ready, requestSync]);

  // Web (ADR 0024): closing the tab loses changes that have not reached the server yet, so the
  // browser asks first while any are waiting.
  const pending = syncStatus?.pending ?? 0;
  useEffect(() => {
    if (!LOCAL_DATA_IS_EPHEMERAL || pending === 0 || typeof window === 'undefined') return;
    const warn = (e: Event) => {
      e.preventDefault();
      (e as unknown as { returnValue: string }).returnValue = ''; // older Safari
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  const notifyLocalChange = useCallback(() => {
    setDataVersion((v) => v + 1);
    void refreshStatus();
    requestSync();
  }, [refreshStatus, requestSync]);

  // Automatic journeys (ADR 0017): while the app runs, detection uses this connection; on opening,
  // a journey that went quiet while Android had closed the app is ended and held for review.
  useEffect(() => {
    if (!ready || !userId) return;
    const journeys = ready.journeys;
    setAutomaticListener(async (fixes) => {
      const found = await journeys.detect(fixes);
      if (found.some((a) => a.type === 'end')) notifyLocalChange();
    });
    const wake = async () => {
      await resumeAutomatic(userId).catch(() => false);
      if (await journeys.detectStill()) notifyLocalChange();
    };
    void wake();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void wake();
    });
    return () => {
      setAutomaticListener(null);
      sub.remove();
    };
  }, [ready, userId, notifyLocalChange]);

  const value = useMemo(
    () => ({ state, syncStatus, requestSync, refreshStatus, dataVersion, notifyLocalChange }),
    [state, syncStatus, requestSync, refreshStatus, dataVersion, notifyLocalChange],
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside <DataProvider>');
  return ctx;
}
