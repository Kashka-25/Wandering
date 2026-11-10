import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { AUTO_TASK, handleAutomaticTask } from '@/location/automaticMode';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;
jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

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

const mockLoc = { allowed: false, running: new Set<string>() };
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  ActivityType: { Fitness: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    canAskAgain: true,
  })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({
    status: mockLoc.allowed ? 'granted' : 'undetermined',
  })),
  requestBackgroundPermissionsAsync: jest.fn(async () => {
    mockLoc.allowed = true;
    return { status: 'granted', canAskAgain: true };
  }),
  startLocationUpdatesAsync: jest.fn(async (task: string) => void mockLoc.running.add(task)),
  hasStartedLocationUpdatesAsync: jest.fn(async (task: string) => mockLoc.running.has(task)),
  stopLocationUpdatesAsync: jest.fn(async (task: string) => void mockLoc.running.delete(task)),
  watchPositionAsync: jest.fn(async () => ({ remove: () => undefined })),
}));

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockDb.current = null;
  mockStore.clear();
  mockLoc.allowed = false;
  mockLoc.running.clear();
  jest.clearAllMocks();
});

/** A morning: at home, a 2.4 km walk, then twenty minutes in a café (fixes once a minute). */
function morning() {
  const t0 = Date.now() - 3 * 3600_000;
  const fix = (min: number, m: number) => ({
    timestamp: t0 + min * 60_000,
    coords: {
      latitude: 38.7101,
      longitude: -9.1366 + m / 87_000,
      accuracy: 20,
      altitude: null,
      speed: null,
      heading: null,
    },
  });
  return [
    ...Array.from({ length: 4 }, (_, i) => fix(i * 10, 0)),
    ...Array.from({ length: 31 }, (_, i) => fix(40 + i, i * 80)),
    ...Array.from({ length: 21 }, (_, i) => fix(71 + i, 2400)),
  ];
}

describe('automatic journeys (J-2, J-5)', () => {
  it('explains first, notices a journey, and holds it for review until kept', async () => {
    await renderRouter('./src/app', { initialUrl: '/privacy' });
    const toggle = await screen.findByRole('switch', { name: 'Notice my journeys automatically' });
    expect(toggle.props.accessibilityState).toMatchObject({ checked: false }); // off by default

    await fireEvent.press(toggle);
    expect(await screen.findByText('Who sees it')).toBeTruthy();
    expect(Location.requestBackgroundPermissionsAsync).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() =>
      expect(Location.startLocationUpdatesAsync).toHaveBeenCalledWith(
        AUTO_TASK,
        expect.objectContaining({
          foregroundService: expect.objectContaining({
            notificationTitle: 'Wandering notices your journeys',
          }),
        }),
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('switch', { name: 'Notice my journeys automatically' }).props
          .accessibilityState,
      ).toMatchObject({ checked: true }),
    );

    // Android delivers the morning's fixes in a few batches.
    const fixes = morning();
    for (let i = 0; i < fixes.length; i += 10) {
      await act(async () => {
        await handleAutomaticTask({ data: { locations: fixes.slice(i, i + 10) } });
      });
    }

    await act(async () => router.navigate('/journal'));
    expect(await screen.findByText('To review')).toBeTruthy();
    // Nothing about it has been sent.
    expect(
      mockClient.calls.filter((c) => /sync_push_journeys|upload_track_points/.test(String(c.args))),
    ).toEqual([]);

    await fireEvent.press(screen.getByRole('button', { name: /^Review: On foot, / }));
    expect(await screen.findByText('Keep this journey?')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'To the café');
    await fireEvent.press(screen.getByRole('button', { name: 'Keep journey' }));
    expect(await screen.findByRole('button', { name: 'Delete journey' })).toBeTruthy();
    expect(screen.getByText('To the café')).toBeTruthy();
  });

  it('turning it off stops the service at once', async () => {
    mockLoc.allowed = true;
    mockStore.set('wandering.automatic', JSON.stringify({ userId: makeSession().user.id }));
    mockLoc.running.add(AUTO_TASK);
    await renderRouter('./src/app', { initialUrl: '/privacy' });
    const toggle = await screen.findByRole('switch', { name: 'Notice my journeys automatically' });
    await waitFor(() =>
      expect(
        screen.getByRole('switch', { name: 'Notice my journeys automatically' }).props
          .accessibilityState,
      ).toMatchObject({ checked: true }),
    );
    await fireEvent.press(toggle);
    await waitFor(() => expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledWith(AUTO_TASK));
    expect(mockStore.has('wandering.automatic')).toBe(false);
  });
});
