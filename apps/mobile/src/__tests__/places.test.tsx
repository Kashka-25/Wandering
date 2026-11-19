import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
import {
  formatCoordinates,
  parseTags,
  transitionLabel,
} from '@/features/destinations/destinationCopy';
import { buildClusterIndex } from '@/features/destinations/clusters';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;

jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

// The real data layer on Node's SQLite: places are genuinely written and read back.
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

function answerAlert(label: string) {
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === label)?.onPress?.();
  });
}

/** Adds a place through the real screen and returns to the Atlas. */
async function addPlace(name: string, status: string, lat = 38.7223, lng = -9.1393) {
  await renderRouter('./src/app', { initialUrl: `/place/new?lat=${lat}&lng=${lng}` });
  await fireEvent.changeText(await screen.findByLabelText('Name'), name);
  await fireEvent.press(screen.getByRole('radio', { name: status }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save place' }));
  await waitFor(() => expect(screen).toHavePathname('/atlas'));
}

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
});

describe('places on the Atlas', () => {
  it('adds a place and marks it on the map with its status in words', async () => {
    await addPlace('Lisbon', 'Planned');
    expect(await screen.findByRole('button', { name: 'Lisbon, Planned' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'What the map shows' }));
    expect(screen.getByTestId('map-layers')).toHaveTextContent(/Planned\s*1/);
  });

  it('asks for a name before saving', async () => {
    mockClient.setGeocode(() => ({ status: 200, body: { results: [] } })); // nothing named here
    await renderRouter('./src/app', { initialUrl: '/place/new?lat=1&lng=2' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Save place' }));
    expect(await screen.findByText('Give the place a name.')).toBeTruthy();
    expect(screen).toHavePathname('/place/new');
  });

  it('refuses a missing or impossible location', async () => {
    await renderRouter('./src/app', { initialUrl: '/place/new?lat=123&lng=2' });
    expect(await screen.findByText('No location chosen')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save place' })).toBeNull();
  });

  it('opens the card from the marker, moves it along the lifecycle and records it', async () => {
    await addPlace('Kyoto', 'Wishlist', 35.0116, 135.7681);
    await fireEvent.press(await screen.findByRole('button', { name: 'Kyoto, Wishlist' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open place' }));
    // Only allowed next steps are offered (wishlist → planned / in progress / visited / saved).
    expect(await screen.findByRole('button', { name: 'Plan a trip' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Move to wishlist' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Mark as visited' }));
    expect(await screen.findByText('Now: Visited.')).toBeTruthy();
    // From visited, a revisit is offered rather than going backwards.
    expect(screen.getByRole('button', { name: 'Plan a revisit' })).toBeTruthy();
    expect(screen.getByText(/Saved on this phone · waiting to sync|Synced/)).toBeTruthy();
  });

  it('saves details, cleaning up tags, with dates from the calendar', async () => {
    await addPlace('Porto', 'Wishlist', 41.1579, -8.6291);
    await fireEvent.press(await screen.findByRole('button', { name: 'Porto, Wishlist' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open place' }));

    await fireEvent.changeText(await screen.findByLabelText('Tags'), 'Food, coast , food');
    await fireEvent.press(screen.getByRole('button', { name: 'From (approx.): not set' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Today' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save details' }));
    // Saved: back to the Atlas. Opening the place again shows what was kept.
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Porto, Wishlist' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open place' }));
    expect((await screen.findByLabelText('Tags')).props.value).toBe('food, coast');
    expect(
      screen.getByRole('button', { name: /^From \(approx\.\): \d+ [A-Z][a-z]{2} \d{4}$/ }),
    ).toBeTruthy();
  });

  it('saves a stay picked in either order: a later start clears an earlier end', async () => {
    await addPlace('Terra Sangha', 'Wishlist', -28.64, 153.56);
    await fireEvent.press(await screen.findByRole('button', { name: 'Terra Sangha, Wishlist' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open place' }));
    // To first: tomorrow-ish (next month's 1st), then From: a month later.
    await fireEvent.press(await screen.findByRole('button', { name: 'To (approx.): not set' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getAllByRole('button', { name: / 1 [A-Z][a-z]+ \d{4}$/ })[0]!);
    await fireEvent.press(screen.getByRole('button', { name: 'From (approx.): not set' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getAllByRole('button', { name: / 1 [A-Z][a-z]+ \d{4}$/ })[0]!);
    expect(screen.getByRole('button', { name: 'To (approx.): not set' })).toBeTruthy();
    // Pick the end again, after the start, and save.
    await fireEvent.press(screen.getByRole('button', { name: 'To (approx.): not set' }));
    await fireEvent.press(screen.getAllByRole('button', { name: / 15 [A-Z][a-z]+ \d{4}$/ })[0]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
  });

  it('removes a place only after confirmation', async () => {
    await addPlace('Oslo', 'Saved', 59.91, 10.75);
    await fireEvent.press(await screen.findByRole('button', { name: 'Oslo, Saved' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open place' }));

    answerAlert('Cancel');
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove from my atlas' }));
    expect(screen.getByRole('button', { name: 'Remove from my atlas' })).toBeTruthy();

    answerAlert('Remove');
    await fireEvent.press(screen.getByRole('button', { name: 'Remove from my atlas' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
    expect(screen.queryByRole('button', { name: 'Oslo, Saved' })).toBeNull();
  });

  it('“Save a place” from the Compass opens the Atlas ready to choose a spot', async () => {
    await renderRouter('./src/app', { initialUrl: '/capture' });
    await fireEvent.press(await screen.findByRole('button', { name: /^Save a place/ }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Place it here' }));
    await waitFor(() => expect(screen).toHavePathname('/place/new'));
    expect(await screen.findByLabelText('Name')).toBeTruthy();
  });
});

describe('the immersive Atlas (ADR 0019)', () => {
  it('peeks at a place on the map before opening it', async () => {
    await addPlace('Lisbon', 'Planned');
    await fireEvent.press(await screen.findByRole('button', { name: 'Lisbon, Planned' }));
    expect(await screen.findByTestId('place-peek')).toHaveTextContent(/Lisbon.*Planned/);
    expect(screen).toHavePathname('/atlas');
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('place-peek')).toBeNull();
  });

  it('keeps the map clear: a tip once, and layers only when asked for', async () => {
    await addPlace('Lisbon', 'Planned');
    expect(await screen.findByText('Hold anywhere on the map to save a place.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByText('Hold anywhere on the map to save a place.')).toBeNull();

    expect(screen.queryByTestId('map-layers')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'What the map shows' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Routes and journeys, 0' }));
    expect(screen.getByRole('checkbox', { name: 'Routes and journeys, 0' })).not.toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Close layers' }));
    expect(screen.queryByTestId('map-layers')).toBeNull();
  });
});

describe('place helpers', () => {
  it('formats coordinates with hemispheres', () => {
    expect(formatCoordinates(38.7223, -9.1393)).toBe('38.7223° N, 9.1393° W');
    expect(formatCoordinates(-33.8688, 151.2093)).toBe('33.8688° S, 151.2093° E');
  });

  it('cleans tags', () => {
    expect(parseTags(' Food, coast , food ,, ')).toEqual(['food', 'coast']);
  });

  it('words status changes as actions', () => {
    expect(transitionLabel('wishlist', 'planned')).toBe('Plan a trip');
    expect(transitionLabel('visited', 'planned')).toBe('Plan a revisit');
  });

  it('groups nearby places when zoomed out and separates them when zoomed in', () => {
    const at = (id: string, lat: number, lng: number) =>
      ({ kind: 'place', id, name: id, location: { lat, lng }, status: 'wishlist' }) as const;
    const items = buildClusterIndex([
      at('a', 38.72, -9.14),
      at('b', 38.73, -9.15),
      at('c', 35, 135),
    ]);
    const world = items({ bounds: [-180, -85, 180, 85], zoom: 1 });
    expect(world.filter((i) => i.kind === 'cluster')).toHaveLength(1);
    expect(world.find((i) => i.kind === 'cluster')).toMatchObject({ count: 2 });
    const close = items({ bounds: [-9.3, 38.6, -9.0, 38.9], zoom: 14 });
    expect(close.map((i) => i.key).sort()).toEqual(['place:a', 'place:b']);
  });

  it('finds places on both sides of the antimeridian', () => {
    const at = (id: string, lat: number, lng: number) =>
      ({ kind: 'place', id, name: id, location: { lat, lng }, status: 'wishlist' }) as const;
    const items = buildClusterIndex([at('fiji', -17.7, 178), at('samoa', -13.8, -172)]);
    const view = items({ bounds: [170, -30, -165, 0], zoom: 6 });
    expect(view.map((i) => i.key).sort()).toEqual(['place:fiji', 'place:samoa']);
  });
});
