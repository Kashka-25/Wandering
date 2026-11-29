import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Linking } from 'react-native';
import { rowanBirthInput } from '@/demo/rowanBirth';
import { resetKnownAccess } from '@/features/celestial/membership';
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
        const db = new LocalDatabase(nodeDriver());
        await migrate(db);
        mockDb.current = db;
      }
      return mockDb.current;
    },
    removeLocalData: jest.fn(async () => undefined),
  };
});

const KOFI = 'https://ko-fi.com/wandering/tiers';

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockClient.setMember(false);
  mockDb.current = null;
  resetKnownAccess();
  process.env.EXPO_PUBLIC_KOFI_URL = KOFI;
});
afterEach(() => {
  delete process.env.EXPO_PUBLIC_KOFI_URL;
});

async function saveRowan() {
  const { BirthChartsRepository } = jest.requireActual('@wandering/local-data');
  const { openLocalDatabase, randomBytes } = jest.requireMock('@/data/openLocalDatabase') as {
    openLocalDatabase: () => Promise<never>;
    randomBytes: (n: number) => Uint8Array;
  };
  await new BirthChartsRepository({
    db: await openLocalDatabase(),
    ownerId: makeSession().user.id,
    randomBytes,
  }).save(rowanBirthInput());
}

describe('Celestial Atlas membership', () => {
  it('shows non-members what it includes, a sample, and the Ko-fi membership', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Celestial Atlas' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open the Celestial Atlas' }));
    expect(await screen.findByText('Membership')).toBeTruthy();
    expect(screen.getByText('✦ Ask the atlas questions about places')).toBeTruthy();
    expect(screen.getByText(/^For Rowan Avery, a fictional traveller, in Lisbon/)).toBeTruthy();
    expect(screen.getByText(/Use the email you use for Wandering/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Join on Ko-fi' }));
    expect(open).toHaveBeenCalledWith(KOFI);
  });

  it('redeems a gift code, and opens up', async () => {
    await renderRouter('./src/app', { initialUrl: '/celestial' });
    await fireEvent.changeText(await screen.findByLabelText('Gift code'), 'wander-abcd-efgh');
    await fireEvent.press(screen.getByRole('button', { name: 'Redeem' }));
    expect(
      await screen.findByText('Welcome to the Celestial Atlas! Your gift is active.'),
    ).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Birth details' })).toBeTruthy();
    const call = mockClient.calls.find((c) => c.args === 'redeem_gift_code');
    expect(call).toBeDefined();
  });

  it('says when a gift code does not work', async () => {
    mockClient.setGiftAnswer('used_up');
    await renderRouter('./src/app', { initialUrl: '/celestial' });
    await fireEvent.changeText(await screen.findByLabelText('Gift code'), 'WANDER-USED-CODE');
    await fireEvent.press(screen.getByRole('button', { name: 'Redeem' }));
    expect(await screen.findByText('That code has already been used.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Birth details' })).toBeNull();
  });

  it('claims a Ko-fi payment made with a different email', async () => {
    await renderRouter('./src/app', { initialUrl: '/celestial' });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Paid with a different email?' }),
    );
    await fireEvent.changeText(
      screen.getByLabelText('Ko-fi transaction id'),
      '00000000-1111-2222-3333-444444444444',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Claim my membership' }));
    expect(await screen.findByText('Found it. Welcome to the Celestial Atlas!')).toBeTruthy();
  });

  it('keeps the Celestial screens and map lines for members', async () => {
    await saveRowan();
    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    await waitFor(() => expect(screen).toHavePathname('/celestial'));

    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByRole('button', { name: 'What the map shows' }));
    expect(
      await screen.findByRole('button', { name: 'Discover the Celestial Atlas' }),
    ).toBeTruthy();
    expect(screen.queryByTestId('geojson-celestial-lines')).toBeNull();
  });

  it('shows members how long their access lasts', async () => {
    mockClient.setMember(true, '2026-12-27T00:00:00Z');
    await renderRouter('./src/app', { initialUrl: '/celestial' });
    expect(await screen.findByText('Member until 27 December 2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Join on Ko-fi' })).toBeNull();
  });

  it('links to the Ko-fi page by default', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    delete process.env.EXPO_PUBLIC_KOFI_URL;
    await renderRouter('./src/app', { initialUrl: '/celestial' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Join on Ko-fi' }));
    expect(open).toHaveBeenCalledWith('https://ko-fi.com/yourownuniverse');
  });

  it('says memberships open soon when a build turns the Ko-fi link off', async () => {
    process.env.EXPO_PUBLIC_KOFI_URL = '';
    await renderRouter('./src/app', { initialUrl: '/celestial' });
    expect(await screen.findByText('Memberships open soon.')).toBeTruthy();
  });
});
