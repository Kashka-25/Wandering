import { renderRouter, screen } from 'expo-router/testing-library';
import { appVersion, feedbackPlatform, inviteMessage, versionLabel } from '@/features/beta/beta';
import { fitWithin } from '@/features/photos/processPhoto.web';
import { ANDROID_ONLY } from '@/lib/platformSupport';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

/**
 * The web app (iPhone testers, ADR 0019): features that need the Android app say so, and never
 * crash or vanish without a word.
 */
let mockClient: ReturnType<typeof createFakeSupabase>;

jest.mock('@/lib/platformSupport', () => ({
  ...jest.requireActual('@/lib/platformSupport'),
  IS_WEB: true,
}));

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
    LOCAL_DATA_IS_EPHEMERAL: true,
    randomBytes: testRandomBytes,
    openLocalDatabase: async () => {
      const db = new LocalDatabase(nodeDriver());
      await migrate(db);
      return db;
    },
    removeLocalData: jest.fn(async () => undefined),
  };
});

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
});

describe('Android-only features on the web', () => {
  it('replaces the screen-off disclosure with a note', async () => {
    await renderRouter('./src/app', { initialUrl: '/journey/background' });
    expect(await screen.findByText('Android app only')).toBeTruthy();
    expect(screen.getByText(ANDROID_ONLY.backgroundJourneys)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('replaces automatic journeys with a note', async () => {
    await renderRouter('./src/app', { initialUrl: '/journey/automatic' });
    expect(await screen.findByText(ANDROID_ONLY.automaticJourneys)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
  });

  it('records journeys while open, and explains screen-off recording', async () => {
    await renderRouter('./src/app', { initialUrl: '/journey/new' });
    expect(await screen.findByTestId('android-only-backgroundJourneys')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Keep recording with the screen off' })).toBeNull();
  });

  it('explains automatic journeys in privacy settings', async () => {
    await renderRouter('./src/app', { initialUrl: '/privacy' });
    expect(await screen.findByTestId('android-only-automaticJourneys')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Notice my journeys automatically' })).toBeNull();
  });

  it('shares location while open, and explains screen-off sharing', async () => {
    await renderRouter('./src/app', { initialUrl: '/share' });
    expect(await screen.findByTestId('android-only-liveShareScreenOff')).toBeTruthy();
  });
});

describe('web app details', () => {
  it('files feedback as web, with the web version', () => {
    expect(feedbackPlatform('web')).toBe('web');
    expect(feedbackPlatform('android')).toBe('android');
    expect(appVersion('web')).toMatch(/ \(web\)$/);
    expect(versionLabel('web')).toMatch(/· web test version$/);
  });

  it('invites iPhone friends to the web app when it has an address', () => {
    expect(inviteMessage('mira', '', 'https://example.test/app/')).toContain(
      'On an iPhone? Open https://example.test/app/ in Safari',
    );
    expect(inviteMessage('mira', '', '')).not.toContain('iPhone');
  });

  it('shrinks photos to the longest side without enlarging small ones', () => {
    expect(fitWithin(4032, 3024, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3024, 4032, 2048)).toEqual({ width: 1536, height: 2048 });
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});
