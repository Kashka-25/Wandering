import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { inviteMessage } from '@/features/beta/beta';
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

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
});

describe('testing with friends', () => {
  it('invites with the download link and your handle', () => {
    const withLink = inviteMessage('amelia_e', 'https://example.test/Wandering.apk');
    expect(withLink).toContain('Get the Android test app here: https://example.test/Wandering.apk');
    expect(withLink).toContain('allow installing it');
    expect(withLink).toMatch(/find me as @amelia_e\.$/);
    expect(inviteMessage('amelia_e', '')).toContain('Ask me for the test app.');
    expect(inviteMessage(null, '')).not.toMatch(/@/);
  });

  it('sends feedback with the app version and never a location', async () => {
    await renderRouter('./src/app', { initialUrl: '/feedback' });
    await fireEvent.changeText(
      await screen.findByLabelText('Your feedback'),
      'Ask to meet is brilliant',
    );
    await fireEvent.press(screen.getByRole('radio', { name: 'I love this' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByText('Thank you! Your feedback was sent.')).toBeTruthy();
    const sent = mockClient.social.feedback[0]!;
    expect(sent).toMatchObject({ body: 'Ask to meet is brilliant', kind: 'love' });
    expect(Object.keys(sent).sort()).toEqual(['app_version', 'body', 'kind', 'platform']);
    // Then the server files it in the Notion Build Notes.
    expect(mockClient.calls).toContainEqual({ method: 'functions:feedback-to-notion', args: {} });
  });
});
