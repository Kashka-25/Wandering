import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as Location from 'expo-location';
import { LIVE_TASK, handleLiveShareTask } from '@/location/liveShare';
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
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));

const mockLoc = { background: true, running: new Set<string>() };
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  ActivityType: { Fitness: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    canAskAgain: true,
  })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({
    status: mockLoc.background ? 'granted' : 'undetermined',
  })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    canAskAgain: true,
  })),
  startLocationUpdatesAsync: jest.fn(async (t: string) => void mockLoc.running.add(t)),
  hasStartedLocationUpdatesAsync: jest.fn(async (t: string) => mockLoc.running.has(t)),
  stopLocationUpdatesAsync: jest.fn(async (t: string) => void mockLoc.running.delete(t)),
  getLastKnownPositionAsync: jest.fn(async () => ({
    timestamp: Date.now(),
    coords: { latitude: 38.7101, longitude: -9.1366, accuracy: 8 },
  })),
  watchPositionAsync: jest.fn(async () => ({ remove: () => undefined })),
}));

const BEA = 'bbbbbbbb-0000-4000-8000-000000000002';
const CAL = 'cccccccc-0000-4000-8000-000000000003';

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockStore.clear();
  mockLoc.background = true;
  mockLoc.running.clear();
  jest.clearAllMocks();
});

describe('live location sharing (Phase 4b)', () => {
  it('shares with chosen friends, with its own notification, then stops and deletes', async () => {
    mockClient.social.relation.set(BEA, 'friends');
    mockClient.social.relation.set(CAL, 'friends');
    await renderRouter('./src/app', { initialUrl: '/share' });
    await fireEvent.press(await screen.findByRole('button', { name: 'How sharing works' }));
    expect(await screen.findByText(/never a history/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Chosen friends' }));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Bea Lindqvist' }));
    await fireEvent.press(screen.getByRole('radio', { name: '15 min' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'About 1 km' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Start sharing' }));

    expect(await screen.findByText('You’re sharing your location')).toBeTruthy();
    expect(mockClient.social.session).toMatchObject({
      audience: 'individuals',
      precision: 'approximate',
      members: [BEA],
    });
    await waitFor(() =>
      expect(Location.startLocationUpdatesAsync).toHaveBeenCalledWith(
        LIVE_TASK,
        expect.objectContaining({
          foregroundService: expect.objectContaining({
            notificationTitle: 'Wandering is sharing your location',
          }),
        }),
      ),
    );
    expect(mockClient.social.sent.length).toBeGreaterThan(0); // friends see you straight away

    // The service sends the newest fix with the screen off.
    expect(
      await handleLiveShareTask({
        data: {
          locations: [
            {
              timestamp: Date.now() - 5000,
              coords: { latitude: 38.71, longitude: -9.137, accuracy: 8 },
            },
            { timestamp: Date.now(), coords: { latitude: 38.712, longitude: -9.135, accuracy: 8 } },
          ],
        },
      }),
    ).toBe('sent');
    expect(mockClient.social.sent.at(-1)).toMatchObject({ lat: 38.712 });

    await fireEvent.press(screen.getByRole('button', { name: 'Stop sharing' }));
    await waitFor(() => expect(mockClient.social.session).toBeNull());
    expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledWith(LIVE_TASK);
    // Stopped elsewhere: the service stops itself on its next fix.
    expect(await handleLiveShareTask({ data: { locations: [] } })).toBe('stopped');
  });

  it('shows friends who share with you, never a stale position', async () => {
    mockClient.social.relation.set(BEA, 'friends');
    mockClient.social.relation.set(CAL, 'friends');
    mockClient.social.sharingWithMe = [
      {
        friend_id: BEA,
        handle: 'bea_sails',
        display_name: 'Bea Lindqvist',
        avatar_updated_at: null,
        lat: 38.71,
        lng: -9.13,
        accuracy_m: 8,
        recorded_at: new Date(Date.now() - 30_000).toISOString(),
        precision: 'precise',
        expires_at: null,
      },
      {
        friend_id: CAL,
        handle: 'cal_rides',
        display_name: 'Cal Okafor',
        avatar_updated_at: null,
        lat: 38.72,
        lng: -9.14,
        accuracy_m: 8,
        recorded_at: new Date(Date.now() - 60 * 60_000).toISOString(), // an hour old
        precision: 'precise',
        expires_at: null,
      },
    ];
    await renderRouter('./src/app', { initialUrl: '/social' });
    expect(
      await screen.findByRole('button', { name: /^Bea Lindqvist, Live\. Open$/ }),
    ).toBeTruthy();
    expect(screen.queryByText('Cal Okafor')).toBeNull();
    expect(screen.getByRole('button', { name: 'Share location' })).toBeTruthy();
  });
});

describe('meeting up (Phase 4e)', () => {
  const bea = () => ({
    friend_id: BEA,
    handle: 'bea_sails',
    display_name: 'Bea Lindqvist',
    avatar_updated_at: null,
    lat: 38.71,
    lng: -9.13,
    accuracy_m: 8,
    recorded_at: new Date(Date.now() - 30_000).toISOString(),
    precision: 'precise',
    expires_at: null,
    status_text: 'At the kiosk till 5',
  });

  it('shows a friend’s status, and asks them to meet with nothing but a message', async () => {
    mockClient.social.relation.set(BEA, 'friends');
    mockClient.social.sharingWithMe = [bea()];
    await renderRouter('./src/app', { initialUrl: '/social' });
    await fireEvent.press(
      await screen.findByRole('button', {
        name: /^Bea Lindqvist, Live, “At the kiosk till 5”\. Open$/,
      }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Ask to meet' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Coffee?' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send to Bea' }));
    expect(await screen.findByText(/Sent to Bea/)).toBeTruthy();
    expect(mockClient.social.meets[0]).toEqual({
      fn: 'ask_to_meet',
      friend: BEA,
      message: 'Coffee?',
    });
  });

  it('sets a status while sharing', async () => {
    mockClient.social.relation.set(BEA, 'friends');
    await renderRouter('./src/app', { initialUrl: '/share' });
    await fireEvent.changeText(await screen.findByLabelText('Status (optional)'), 'Beach till 5');
    await fireEvent.press(screen.getByRole('button', { name: 'Start sharing' }));
    expect(await screen.findByText('You’re sharing your location')).toBeTruthy();
    expect(mockClient.social.session).toMatchObject({ status_text: 'Beach till 5' });
  });

  it('answers an invitation from Activity', async () => {
    mockClient.social.relation.set(BEA, 'friends');
    mockClient.social.notifications = [
      {
        id: 'n1',
        type: 'meet_request',
        subject_type: 'user',
        subject_id: BEA,
        payload: { message: 'Coffee?' },
        read: false,
        created_at: new Date().toISOString(),
        actor: {
          id: BEA,
          handle: 'bea_sails',
          display_name: 'Bea Lindqvist',
          avatar_updated_at: null,
        },
      },
    ];
    await renderRouter('./src/app', { initialUrl: '/activity' });
    expect(await screen.findByText('Bea Lindqvist would like to meet: “Coffee?”')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'On my way' }));
    await waitFor(() =>
      expect(mockClient.social.meets[0]).toEqual({
        fn: 'answer_meet',
        friend: BEA,
        answer: 'on_my_way',
      }),
    );
  });
});

describe('build notes, 11 Nov 2026', () => {
  it('keeps the map clear: round buttons, a sharing card, and you on the map while you share', async () => {
    mockClient.social.relation.set(BEA, 'friends');
    mockClient.social.session = {
      id: 'session-1',
      audience: 'all_friends',
      precision: 'precise',
      started_at: new Date().toISOString(),
      expires_at: null,
      members: [],
      groups: [],
    };
    await renderRouter('./src/app', { initialUrl: '/social' });
    // Sharing is one small pill at the top, not a card over the map (27 Nov 2026).
    expect(await screen.findByRole('button', { name: 'Sharing location' })).toBeTruthy();
    expect(screen.queryByText('You’re sharing your location')).toBeNull();
    expect(screen.getByRole('button', { name: 'Friends (1)' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'You, sharing your location' })).toBeTruthy();
  });

  it('shows the same single sharing pill at the top of the Atlas while sharing', async () => {
    mockClient.social.session = {
      id: 'session-1',
      audience: 'all_friends',
      precision: 'precise',
      started_at: new Date().toISOString(),
      expires_at: null,
      members: [],
      groups: [],
    };
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await screen.findByLabelText('Your atlas map');
    // One pill (the map's own), not a second one from the app-wide banner.
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Sharing location' })).toHaveLength(1),
    );
  });

  it('elsewhere shows only a green dot on the profile photo while sharing', async () => {
    mockClient.social.session = {
      id: 'session-1',
      audience: 'all_friends',
      precision: 'precise',
      started_at: new Date().toISOString(),
      expires_at: null,
      members: [],
      groups: [],
    };
    await renderRouter('./src/app', { initialUrl: '/journal' });
    expect(
      await screen.findByRole('button', { name: 'Profile and settings. Sharing your location' }),
    ).toBeTruthy();
    expect(screen.getByTestId('sharing-dot')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sharing location' })).toBeNull();
  });
});
