import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;

jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

// The real data layer on Node's SQLite, so the signed-in shell opens a genuine (unencrypted, in-memory) database.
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

const tab = (name: string) => screen.getByLabelText(new RegExp(`^${name}, tab`));

describe('signed in', () => {
  beforeEach(() => {
    mockClient = createFakeSupabase(makeSession());
  });

  it('opens on the Atlas and reaches every destination', async () => {
    await renderRouter('./src/app', { initialUrl: '/' });
    expect(await screen.findByLabelText('Your atlas map')).toBeTruthy();
    expect(screen).toHavePathname('/atlas');
    // Exactly one tab bar: the redirect must not stack a second copy of the tabs.
    expect(screen.getAllByLabelText(/^Atlas, tab/)).toHaveLength(1);

    await fireEvent.press(tab('Social'));
    expect(await screen.findByRole('button', { name: 'Share location' })).toBeTruthy();

    await fireEvent.press(tab('Plan'));
    expect(await screen.findByText('No expeditions yet')).toBeTruthy();

    await fireEvent.press(tab('Journal'));
    expect(await screen.findByText('Your journal is empty')).toBeTruthy();
  });

  it('hides and shows the map menus with the button under the profile photo', async () => {
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    expect(await screen.findByRole('button', { name: 'Search places' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Hide menus' }));
    // The tab bar leaves the screen; the button stays, ready to bring everything back.
    await waitFor(() => expect(screen.queryByLabelText(/^Journal, tab/)).toBeNull());
    await fireEvent.press(screen.getByRole('button', { name: 'Show menus' }));
    expect(await screen.findByLabelText(/^Journal, tab/)).toBeTruthy();
  });

  it('opens the on-device database and shows its sync status', async () => {
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    // All synced: the Atlas shows no sync note at all, only the profile photo (ADR 0019).
    expect(await screen.findByTestId('profile-button')).toBeTruthy();
    await waitFor(() =>
      expect(
        mockClient.calls.some((c) => c.method === 'rpc' && c.args === 'sync_pull_destinations'),
      ).toBe(true),
    );
    expect(screen.queryByLabelText(/^Sync status/)).toBeNull();
    expect(
      mockClient.calls.some((c) => c.method === 'rpc' && c.args === 'sync_pull_destinations'),
    ).toBe(true);
  });

  it('the Compass opens the capture sheet with the privacy split, and Close returns', async () => {
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByTestId('compass-button'));
    expect(await screen.findByText('Private')).toBeTruthy();
    expect(screen.getByText('Share with friends')).toBeTruthy();
    expect(screen).toHavePathname('/capture');

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen).toHavePathname('/atlas');
  });

  it('a deep link straight to /capture can still be closed', async () => {
    await renderRouter('./src/app', { initialUrl: '/capture' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
    expect(screen).toHavePathname('/atlas');
  });

  it('the header avatar opens the profile, and signing out returns to sign-in', async () => {
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Profile and settings' }));
    expect(screen).toHavePathname('/profile');
    expect(await screen.findByText('@amelia_e')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'This device' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen).toHavePathname('/sign-in'));
    expect(screen.getByText('Welcome back')).toBeTruthy();
  });

  it('cannot open sign-in while already signed in', async () => {
    await renderRouter('./src/app', { initialUrl: '/sign-in' });
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
  });

  it('unknown routes show the not-found screen with a way back', async () => {
    await renderRouter('./src/app', { initialUrl: '/nowhere' });
    expect(await screen.findByText('This page doesn’t exist')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Back to your atlas' }));
    expect(screen).toHavePathname('/atlas');
  });
});

describe('signed out', () => {
  beforeEach(() => {
    mockClient = createFakeSupabase(null);
  });

  it('opens on sign-in', async () => {
    await renderRouter('./src/app', { initialUrl: '/' });
    expect(await screen.findByText('Welcome back')).toBeTruthy();
    expect(screen).toHavePathname('/sign-in');
  });

  it.each(['/atlas', '/social', '/journal', '/profile', '/capture'])(
    'cannot reach %s without signing in',
    async (url) => {
      await renderRouter('./src/app', { initialUrl: url });
      await waitFor(() => expect(screen).toHavePathname('/sign-in'));
      expect(screen.queryByLabelText('Your atlas map')).toBeNull();
    },
  );

  it('checks the form before contacting the server, then signs in', async () => {
    await renderRouter('./src/app', { initialUrl: '/sign-in' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(mockClient.calls).toHaveLength(0);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'Amelia@Test.local ');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong password');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('That email and password don’t match an account.')).toBeTruthy();
    expect(mockClient.calls[0]).toEqual({
      method: 'signInWithPassword',
      args: { email: 'amelia@test.local', password: 'wrong password' },
    });

    await fireEvent.changeText(screen.getByLabelText('Password'), 'correct horse battery');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
  });

  it('signs in with an emailed code, without revealing whether the email has an account', async () => {
    await renderRouter('./src/app', { initialUrl: '/sign-in' });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Email me a sign-in code instead' }),
    );
    await fireEvent.changeText(screen.getByLabelText('Email'), 'amelia@test.local');
    await fireEvent.press(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText(/If an account exists for amelia@test.local/)).toBeTruthy();
    expect(mockClient.calls[0]).toMatchObject({
      method: 'signInWithOtp',
      args: { email: 'amelia@test.local', options: { shouldCreateUser: false } },
    });

    await fireEvent.changeText(screen.getByLabelText('Sign-in code'), '123456');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
  });

  it('creates an account with privacy-first wording and validation', async () => {
    await renderRouter('./src/app', { initialUrl: '/sign-up' });
    expect(
      await screen.findByText(
        'Location sharing and journey tracking stay off until you turn them on.',
      ),
    ).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Amelia');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'amelia@test.local');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'short');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Use at least 10 characters.')).toBeTruthy();
    expect(mockClient.calls).toHaveLength(0);

    await fireEvent.changeText(screen.getByLabelText('Password'), 'a long enough pass');
    await fireEvent.changeText(screen.getByLabelText('Confirm password'), 'a long enough pass');
    await fireEvent.changeText(screen.getByLabelText('Handle (optional)'), '@Amelia_E');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
    expect(mockClient.calls[0]).toMatchObject({
      method: 'signUp',
      args: {
        email: 'amelia@test.local',
        options: { data: { display_name: 'Amelia', handle: 'amelia_e' } },
      },
    });
  });
});
