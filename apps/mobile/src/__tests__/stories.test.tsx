import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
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

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockClient.social.relation.set(BEA, 'friends');
});

describe('Stories (Phase 4c)', () => {
  it('shares a Story with chosen friends, ending after three days', async () => {
    await renderRouter('./src/app', { initialUrl: '/story/new' });
    await fireEvent.changeText(
      await screen.findByLabelText('What’s happening?'),
      'First swim of the year',
    );
    await fireEvent.changeText(screen.getByLabelText('Where (optional)'), 'Cascais');
    await fireEvent.press(screen.getByRole('radio', { name: 'Chosen friends' }));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Bea Lindqvist' }));
    await fireEvent.press(screen.getByRole('radio', { name: '3 days' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Share Story' }));
    await waitFor(() =>
      expect(mockClient.social.posted[0]).toMatchObject({
        body: 'First swim of the year',
        place_label: 'Cascais',
        audience: 'individuals',
        members: [BEA],
        hours: 72,
        with_photo: false,
      }),
    );
  });

  it('reacts to and replies privately to a friend’s Story', async () => {
    mockClient.social.stories = [
      {
        id: 'story-bea',
        mine: false,
        author: {
          id: BEA,
          handle: 'bea_sails',
          display_name: 'Bea Lindqvist',
          avatar_updated_at: null,
        },
        body: 'Crossing to Porto Santo',
        place_label: 'Madeira',
        photo_path: null,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 5 * 3600_000).toISOString(),
        my_reaction: null,
        reactions: null,
        replies: null,
      },
    ];
    await renderRouter('./src/app', { initialUrl: '/social' });
    // The panel starts folded; open it.
    await fireEvent.press(await screen.findByRole('button', { name: 'Show more' }));
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Story by Bea Lindqvist, Madeira' }),
    );
    expect(await screen.findByText('Crossing to Porto Santo')).toBeTruthy();
    expect(screen.getByText('Madeira · Ends in 5 h')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'React 🧭' }));
    await waitFor(() =>
      expect(mockClient.social.reactions[0]).toMatchObject({ story: 'story-bea', emoji: '🧭' }),
    );
    await fireEvent.changeText(screen.getByLabelText('Reply to Bea Lindqvist'), 'Fair winds!');
    await fireEvent.press(screen.getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByText('Sent privately to Bea Lindqvist.')).toBeTruthy();
    expect(mockClient.social.replies[0]).toMatchObject({ story: 'story-bea', body: 'Fair winds!' });
  });
});
