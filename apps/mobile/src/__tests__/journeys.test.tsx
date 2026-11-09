import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
import { defaultJourneyTitle, formatDuration } from '@/features/journeys/journeyCopy';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;

jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

jest.mock('@/data/openLocalDatabase', () => {
  const { LocalDatabase, migrate } = jest.requireActual('@wandering/local-data');
  const { nodeDriver, testRandomBytes } = jest.requireActual(
    '@wandering/local-data/src/testing/nodeDriver',
  );
  return {
    LocalStorageUnavailableError: class extends Error {},
    randomBytes: testRandomBytes,
    openLocalDatabase: async () => {
      const db = new LocalDatabase(nodeDriver());
      await migrate(db);
      return db;
    },
    removeLocalData: jest.fn(async () => undefined),
  };
});

/** The phone's GPS: tests push fixes through the callback the app registers. */
type Fix = { timestamp: number; coords: { latitude: number; longitude: number; accuracy: number } };
const mockGps: { emit: ((f: Fix) => void) | null; watching: boolean } = {
  emit: null,
  watching: false,
};
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    canAskAgain: true,
  })),
  watchPositionAsync: jest.fn(async (_opts: unknown, cb: (f: Fix) => void) => {
    mockGps.emit = cb;
    mockGps.watching = true;
    return {
      remove: () => {
        mockGps.watching = false;
      },
    };
  }),
}));

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockGps.emit = null;
  mockGps.watching = false;
});

/** Walks east from Praça do Comércio, 20 m every 15 s. */
async function walk(count: number) {
  const t0 = Date.now();
  for (let i = 0; i < count; i++) {
    await act(async () => {
      mockGps.emit?.({
        timestamp: t0 + i * 15_000,
        coords: { latitude: 38.7101, longitude: -9.1366 + (i * 20) / 87_000, accuracy: 6 },
      });
    });
  }
}

describe('journeys', () => {
  it('records a journey from the compass, then keeps it in the Journal', async () => {
    await renderRouter('./src/app', { initialUrl: '/capture' });
    await fireEvent.press(await screen.findByRole('button', { name: /^Start a journey/ }));
    expect(await screen.findByText('What’s recorded')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Alfama before breakfast');
    await fireEvent.press(screen.getByRole('button', { name: 'Start recording' }));

    expect(await screen.findByRole('button', { name: 'Finish and save' })).toBeTruthy();
    await waitFor(() => expect(mockGps.watching).toBe(true));
    await walk(8);

    await fireEvent.press(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(mockGps.watching).toBe(false));
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Finish and save' }));
    // The review: the journey is saved with its distance (7 legs of about 20 m).
    expect(await screen.findByRole('button', { name: 'Delete journey' })).toBeTruthy();
    expect(screen.getByLabelText(/^Distance: 1[34]\d m$/)).toBeTruthy();
    expect(screen.getByLabelText('Moving: 1 min')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(await screen.findByLabelText(/^Journal, tab/));
    expect(
      await screen.findByRole('button', {
        name: /^Journey: Alfama before breakfast, .*m · 1 min moving$/,
      }),
    ).toBeTruthy();
  });

  it('shows that a journey is recording on every screen', async () => {
    await renderRouter('./src/app', { initialUrl: '/journey/new' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Start recording' }));
    expect(await screen.findByRole('button', { name: 'Finish and save' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(await screen.findByLabelText(/^Plan, tab/));
    // Tapping the pill goes back to the journey.
    await fireEvent.press(await screen.findByRole('button', { name: 'Recording journey' }));
    expect(await screen.findByRole('button', { name: 'Finish and save' })).toBeTruthy();
  });

  it('discards a journey only after confirmation, leaving nothing behind', async () => {
    await renderRouter('./src/app', { initialUrl: '/journey/new' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Start recording' }));
    await waitFor(() => expect(mockGps.watching).toBe(true));
    await walk(3);
    jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
      buttons?.find((b) => b.text === 'Discard')?.onPress?.();
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Discard journey' }));
    await waitFor(() => expect(mockGps.watching).toBe(false));
    expect(screen.queryByRole('button', { name: 'Recording journey' })).toBeNull();
  });
});

describe('journey copy', () => {
  it('suggests a name from the time of day and how you travel', () => {
    expect(defaultJourneyTitle(new Date(2026, 3, 3, 7, 0), 'walk')).toBe('Morning walk');
    expect(defaultJourneyTitle(new Date(2026, 3, 3, 18, 30), 'cycle')).toBe('Evening ride');
    expect(defaultJourneyTitle(new Date(2026, 3, 3, 23, 0), 'transit')).toBe('Night train ride');
  });

  it('formats durations the way people say them', () => {
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(12 * 60)).toBe('12 min');
    expect(formatDuration(65 * 60)).toBe('1 h 05 min');
  });
});
