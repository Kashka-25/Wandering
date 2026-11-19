import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { differenceWords } from '@/features/journeys/PlanComparisonCard';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;
jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

/** One database per test, so the test can plan a trip before the app opens. */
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

type Fix = { timestamp: number; coords: { latitude: number; longitude: number; accuracy: number } };
const mockGps: { emit: ((f: Fix) => void) | null } = { emit: null };
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    canAskAgain: true,
  })),
  watchPositionAsync: jest.fn(async (_o: unknown, cb: (f: Fix) => void) => {
    mockGps.emit = cb;
    return { remove: () => undefined };
  }),
}));

// Alfama: Praça do Comércio, east along the river, then up to the cathedral (which we skip).
const STOPS = [
  { lat: 38.7101, lng: -9.1366, label: 'Praça do Comércio' },
  { lat: 38.7101, lng: -9.1312, label: 'Casa dos Bicos' },
  { lat: 38.7144, lng: -9.1312, label: 'Miradouro' },
];

async function plan() {
  const {
    LocalDatabase: _L,
    ExpeditionsRepository,
    RoutesRepository,
  } = jest.requireActual('@wandering/local-data');
  void _L;
  const { openLocalDatabase, randomBytes } = jest.requireMock('@/data/openLocalDatabase') as {
    openLocalDatabase: () => Promise<never>;
    randomBytes: (n: number) => Uint8Array;
  };
  const db = await openLocalDatabase();
  const deps = { db, ownerId: makeSession().user.id, randomBytes };
  const x = await new ExpeditionsRepository(deps).create({ title: 'A week in Lisbon' });
  await new RoutesRepository(deps).create({
    name: 'Alfama loop',
    expeditionId: x.id,
    waypoints: STOPS,
  });
  return x.id as string;
}

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockDb.current = null;
  mockGps.emit = null;
});

describe('planned vs recorded (R-3, E-3)', () => {
  it('records a journey from an expedition, along its route, and compares the day with the plan', async () => {
    const id = await plan();
    await renderRouter('./src/app', { initialUrl: `/expedition/${id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'All details' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Record a journey' }));

    // The journey belongs to the expedition and follows its only route.
    expect(await screen.findByText('Part of A week in Lisbon')).toBeTruthy();
    expect(
      screen.getByRole('radio', { name: /^Alfama loop/ }).props.accessibilityState,
    ).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Start recording' }));
    expect(await screen.findByRole('button', { name: 'Finish and save' })).toBeTruthy();
    await waitFor(() => expect(mockGps.emit).not.toBeNull());

    // Walk the first leg only (about 470 m east), 20 m every 15 s.
    const t0 = Date.now();
    for (let i = 0; i <= 24; i++) {
      await act(async () => {
        mockGps.emit?.({
          timestamp: t0 + i * 15_000,
          coords: { latitude: 38.7101, longitude: -9.1366 + (i * 0.0054) / 24, accuracy: 6 },
        });
      });
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Finish and save' }));

    expect(await screen.findByText('Planned vs recorded')).toBeTruthy();
    expect(screen.getByText('Reached 2 of 3 stops')).toBeTruthy();
    expect(screen.getByLabelText('Praça do Comércio: reached')).toBeTruthy();
    expect(screen.getByLabelText(/^Miradouro: missed, closest \d+ m away$/)).toBeTruthy();
    expect(screen.getByText(/shorter\. 100% of your path followed the plan\.$/)).toBeTruthy();

    // Back on the expedition, the journey is listed.
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(
      await screen.findByRole('button', {
        name: /^(Morning|Afternoon|Evening|Night) walk, .*, 4\d\d m$/,
      }),
    ).toBeTruthy();
  });
});

describe('difference in words', () => {
  it('says longer, shorter, or about the same', () => {
    expect(differenceWords(700, 5000)).toBe('700 m longer');
    expect(differenceWords(-1200, 5000)).toBe('1.2 km shorter');
    expect(differenceWords(40, 5000)).toBe('About the same distance');
  });
});
