import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { zoomFor } from '@/features/search/searchApi';
import { Linking } from 'react-native';
import { createFakeSupabase, geocodeFixture, makeSession } from '@/testing/fakeSupabase';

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

const searchCalls = () => mockClient.calls.filter((c) => c.method === 'functions:geocode');

describe('place search', () => {
  it('finds a place, shows it, and adds it to the atlas with its name', async () => {
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Search places' }));
    await fireEvent.changeText(await screen.findByLabelText('Search for a place'), 'Lisbon');
    await fireEvent.press(await screen.findByRole('button', { name: 'Lisbon, Portugal' }));

    // The query and a position bias are all that is sent.
    const body = searchCalls().at(-1)!.args as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['limit', 'mode', 'near', 'q']);
    expect(body.q).toBe('Lisbon');

    await fireEvent.press(await screen.findByRole('button', { name: 'Add to my atlas' }));
    await waitFor(() => expect(screen).toHavePathname('/place/new'));
    expect(screen.getByLabelText('Name').props.value).toBe('Lisbon');
    // No reverse lookup when the name came from search.
    expect(searchCalls().some((c) => (c.args as { mode: string }).mode === 'reverse')).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: 'Save place' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
    expect(await screen.findByRole('button', { name: 'Lisbon, Wishlist' })).toBeTruthy();
  });

  it('credits the provider under its results, with the link Geoapify asks for', async () => {
    mockClient.setGeocode(() => ({
      status: 200,
      body: { results: geocodeFixture.map((r) => ({ ...r, providerId: 'geoapify' })) },
    }));
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Search places' }));
    await fireEvent.changeText(await screen.findByLabelText('Search for a place'), 'Lisbon');
    await fireEvent.press(
      await screen.findByRole('link', {
        name: 'Powered by Geoapify · © OpenStreetMap contributors',
      }),
    );
    expect(open).toHaveBeenCalledWith('https://www.geoapify.com/');
  });

  it('waits for two characters and says when nothing is found', async () => {
    mockClient.setGeocode(() => ({ status: 200, body: { results: [] } }));
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Search places' }));
    const input = await screen.findByLabelText('Search for a place');
    await fireEvent.changeText(input, 'L');
    await fireEvent.changeText(input, 'Lqzx');
    expect(await screen.findByText(/^Nothing found for/)).toBeTruthy();
    // A one-letter query never reached the server.
    expect(searchCalls().map((c) => (c.args as { q: string }).q)).toEqual(['Lqzx']);
  });

  it('passes on the server message, e.g. when searching too fast', async () => {
    mockClient.setGeocode(() => ({
      status: 429,
      body: { error: 'Too many searches. Wait a minute and try again.' },
    }));
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Search places' }));
    await fireEvent.changeText(await screen.findByLabelText('Search for a place'), 'Lisbon');
    expect(await screen.findByText('Too many searches. Wait a minute and try again.')).toBeTruthy();
  });

  it('suggests a name for a point chosen on the map, without overwriting typing', async () => {
    await renderRouter('./src/app', { initialUrl: '/place/new?lat=38.7139&lng=-9.1334' });
    await waitFor(() => expect(screen.getByLabelText('Name').props.value).toBe('São Jorge Castle'));
    expect(screen.getByText('Suggested from the map. You can change it.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Name'), 'The castle');
    expect(screen.queryByText('Suggested from the map. You can change it.')).toBeNull();
  });

  it('still saves when the name suggestion fails', async () => {
    mockClient.setGeocode(() => ({ status: 504, body: { error: 'Place search took too long.' } }));
    await renderRouter('./src/app', { initialUrl: '/place/new?lat=1&lng=2' });
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Somewhere');
    await fireEvent.press(screen.getByRole('button', { name: 'Save place' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
  });

  it('ignores a forged place reference in the link', async () => {
    await renderRouter('./src/app', {
      initialUrl: `/place/new?lat=1&lng=2&name=X&ref=${encodeURIComponent('{"evil":true}')}`,
    });
    expect((await screen.findByLabelText('Name')).props.value).toBe('X');
  });
});

describe('legend filters', () => {
  it('hides and shows places by status', async () => {
    await renderRouter('./src/app', { initialUrl: '/place/new?lat=10&lng=10&name=Alpha' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Save place' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
    expect(await screen.findByRole('button', { name: 'Alpha, Wishlist' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'What the map shows' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Wishlist, 1 place' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Alpha, Wishlist' })).toBeNull(),
    );

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Wishlist, 1 place' }));
    expect(await screen.findByRole('button', { name: 'Alpha, Wishlist' })).toBeTruthy();
  });
});

describe('zoom for a result', () => {
  it('fits a city and goes close for a point', () => {
    expect(zoomFor({ bbox: [-9.23, 38.69, -9.09, 38.8] })).toBeGreaterThan(9);
    expect(zoomFor({ bbox: [-9.23, 38.69, -9.09, 38.8] })).toBeLessThan(12);
    expect(zoomFor({})).toBe(14);
    expect(zoomFor({ bbox: [-180, -85, 180, 85] })).toBe(2);
  });
});
