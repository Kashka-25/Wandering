import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as Location from 'expo-location';
import { handleLocationTask, JOURNEY_TASK } from '@/location/backgroundTracker';
import { deliverFixes, setRecordingListener, setRecordingMarker } from '@/location/recordingSink';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;

jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

/** One database per test, shared by the app and by the headless task (as on the phone). */
const mockDb: { current: unknown } = { current: null };
jest.mock('@/data/openLocalDatabase', () => {
  const { LocalDatabase, migrate } = jest.requireActual('@wandering/local-data');
  const { nodeDriver, testRandomBytes } = jest.requireActual(
    '@wandering/local-data/src/testing/nodeDriver',
  );
  return {
    LocalStorageUnavailableError: class extends Error {},
    randomBytes: testRandomBytes,
    openLocalDatabase: async () => {
      if (!mockDb.current) {
        // Closing must not end the shared test database.
        const { close: _close, ...driver } = nodeDriver();
        void _close;
        const db = new LocalDatabase(driver);
        await migrate(db);
        mockDb.current = db;
      }
      return mockDb.current;
    },
    removeLocalData: jest.fn(async () => undefined),
  };
});

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));

const mockBg = { allowed: false, running: false, grant: true };
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  ActivityType: { Fitness: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    canAskAgain: true,
  })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({
    status: mockBg.allowed ? 'granted' : 'undetermined',
  })),
  requestBackgroundPermissionsAsync: jest.fn(async () => {
    mockBg.allowed = mockBg.grant;
    return { status: mockBg.grant ? 'granted' : 'denied', canAskAgain: true };
  }),
  startLocationUpdatesAsync: jest.fn(async () => {
    mockBg.running = true;
  }),
  hasStartedLocationUpdatesAsync: jest.fn(async () => mockBg.running),
  stopLocationUpdatesAsync: jest.fn(async () => {
    mockBg.running = false;
  }),
  watchPositionAsync: jest.fn(async () => ({ remove: () => undefined })),
}));

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockDb.current = null;
  mockStore.clear();
  Object.assign(mockBg, { allowed: false, running: false, grant: true });
  jest.clearAllMocks();
});

/** Locations from Android's recording service, walking east 20 m every 15 s. */
const locations = (count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => ({
    timestamp: Date.now() + (from + i) * 15_000,
    coords: {
      latitude: 38.7101,
      longitude: -9.1366 + ((from + i) * 20) / 87_000,
      accuracy: 6,
      altitude: null,
      speed: null,
      heading: null,
    },
  }));

describe('recording with the screen off', () => {
  it('explains first, then records through Android’s recording service with a notification', async () => {
    await renderRouter('./src/app', { initialUrl: '/journey/new' });
    const toggle = await screen.findByRole('switch', {
      name: 'Keep recording with the screen off',
    });
    expect(toggle.props.accessibilityState).toMatchObject({ checked: false }); // off by default

    await fireEvent.press(toggle);
    expect(await screen.findByText('Who sees it')).toBeTruthy();
    expect(Location.requestBackgroundPermissionsAsync).not.toHaveBeenCalled(); // nothing asked yet
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() =>
      expect(
        screen.getByRole('switch', { name: 'Keep recording with the screen off' }).props
          .accessibilityState,
      ).toMatchObject({ checked: true }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Start recording' }));
    expect(await screen.findByRole('button', { name: 'Finish and save' })).toBeTruthy();
    expect(Location.startLocationUpdatesAsync).toHaveBeenCalledWith(
      JOURNEY_TASK,
      expect.objectContaining({
        foregroundService: expect.objectContaining({
          notificationTitle: 'Wandering is recording your journey',
          killServiceOnDestroy: false,
        }),
      }),
    );
    expect(screen.getByText(/Recording with the screen off: a notification shows/)).toBeTruthy();

    // The service delivers locations while the screen is off.
    await act(async () => {
      await handleLocationTask({ data: { locations: locations(8) } });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Finish and save' }));
    expect(await screen.findByRole('button', { name: 'Delete journey' })).toBeTruthy();
    expect(screen.getByLabelText(/^Distance: 1[34]\d m$/)).toBeTruthy();
    expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledWith(JOURNEY_TASK);
    expect(mockStore.size).toBe(0); // the recording marker is gone
  });

  it('offers recording while open when background location is declined', async () => {
    mockBg.grant = false;
    await renderRouter('./src/app', { initialUrl: '/journey/background' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/Background location wasn’t allowed/)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Record only while Wandering is open' }),
    ).toBeTruthy();
  });

  it('saves fixes straight to the database when the app was closed mid-journey', async () => {
    const { openLocalDatabase, randomBytes } = jest.requireMock('@/data/openLocalDatabase') as {
      openLocalDatabase: (id: string) => Promise<never>;
      randomBytes: (n: number) => Uint8Array;
    };
    const { JourneysRepository } = jest.requireActual('@wandering/local-data');
    const userId = makeSession().user.id;
    const db = await openLocalDatabase(userId);
    const repo = new JourneysRepository({ db, ownerId: userId, randomBytes });
    const j = await repo.start({ title: 'Evening walk' });

    // No recorder is running (the app was closed); the service still has a journey to record.
    setRecordingListener(null);
    await setRecordingMarker({ userId, journeyId: j.id, background: true });
    const fixes = locations(5).map((l) => ({
      recordedAt: new Date(l.timestamp).toISOString(),
      lat: l.coords.latitude,
      lng: l.coords.longitude,
      accuracyM: l.coords.accuracy,
    }));
    expect(await deliverFixes(fixes)).toBe('stored');
    expect(await repo.points(j.id)).toHaveLength(5);

    // With no journey to record, stray fixes are dropped, not kept.
    await setRecordingMarker(null);
    expect(await deliverFixes(fixes)).toBe('dropped');
  });
});
