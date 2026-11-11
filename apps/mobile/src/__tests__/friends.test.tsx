import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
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

const BEA = 'bbbbbbbb-0000-4000-8000-000000000002';
const CAL = 'cccccccc-0000-4000-8000-000000000003';

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  jest.useRealTimers();
});

/** Confirms the next native dialog by pressing its named button. */
function answerAlert(button: string) {
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === button)?.onPress?.();
  });
}

describe('friends (Phase 4a)', () => {
  it('finds someone by handle and sends a request', async () => {
    await renderRouter('./src/app', { initialUrl: '/friends' });
    expect(await screen.findByText('No friends here yet')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Find people by name or handle'), '@bea');
    await fireEvent.press(
      await screen.findByRole('button', { name: /^Bea Lindqvist, @bea_sails/ }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Add friend' }));
    expect(await screen.findByText('Request sent.')).toBeTruthy();
    expect(mockClient.social.relation.get(BEA)).toBe('requested');
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeTruthy();
  });

  it('accepts a request from the Social tab', async () => {
    mockClient.social.relation.set(CAL, 'incoming');
    await renderRouter('./src/app', { initialUrl: '/social' });
    // The panel starts folded; open it.
    await fireEvent.press(await screen.findByRole('button', { name: 'Show more' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Friends · 1 request' }));
    expect(await screen.findByText('Requests')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(mockClient.social.relation.get(CAL)).toBe('friends'));
    expect(await screen.findByRole('button', { name: /^Cal Okafor, @cal_rides$/ })).toBeTruthy();
  });

  it('blocks someone after confirming, and reports privately', async () => {
    mockClient.social.relation.set(BEA, 'friends');
    await renderRouter('./src/app', { initialUrl: `/person/${BEA}` });
    expect(await screen.findByText(/You’re friends/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Report Bea Lindqvist' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Harassment or bullying' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText(/Your report was sent privately/)).toBeTruthy();
    expect(mockClient.social.reports[0]).toMatchObject({ subject: BEA, reason: 'harassment' });

    answerAlert('Block');
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Block Bea Lindqvist' }));
    });
    await waitFor(() => expect(mockClient.social.blocked.has(BEA)).toBe(true));
    expect(mockClient.social.relation.has(BEA)).toBe(false); // no longer friends
  });
});

describe('activity (Phase 4d)', () => {
  it('lists what happened, marks it read, and opens the person', async () => {
    mockClient.social.notifications = [
      {
        id: 'n1',
        type: 'friend_request',
        subject_type: 'user',
        subject_id: CAL,
        payload: {},
        read: false,
        created_at: new Date().toISOString(),
        actor: {
          id: CAL,
          handle: 'cal_rides',
          display_name: 'Cal Okafor',
          avatar_updated_at: null,
        },
      },
      {
        id: 'n2',
        type: 'story_reaction',
        subject_type: 'story',
        subject_id: 'story-1',
        payload: { emoji: '🧭' },
        read: true,
        created_at: new Date().toISOString(),
        actor: {
          id: BEA,
          handle: 'bea_sails',
          display_name: 'Bea Lindqvist',
          avatar_updated_at: null,
        },
      },
    ];
    mockClient.social.relation.set(CAL, 'incoming');
    await renderRouter('./src/app', { initialUrl: '/social' });
    // The panel starts folded; open it.
    await fireEvent.press(await screen.findByRole('button', { name: 'Show more' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Activity · 1' }));
    expect(await screen.findByText('Bea Lindqvist reacted 🧭 to your Story')).toBeTruthy();
    await waitFor(() => expect(mockClient.social.notifications.every((n) => n.read)).toBe(true));
    await fireEvent.press(
      screen.getByRole('button', { name: /^New: Cal Okafor would like to be friends/ }),
    );
    expect(await screen.findByRole('button', { name: 'Accept' })).toBeTruthy();
  });
});
