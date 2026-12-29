import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
import {
  formatDistance,
  routeBounds,
  routeSummary,
  waypointName,
} from '@/features/routes/routeCopy';
import { cubicBezier } from '@/features/map/routeLines';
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
  mockClient.setGeocode(() => ({ status: 200, body: { results: [] } }));
});

/** Adds wishlist places through the real screens (the second lands at the map's centre). */
async function startWithPlaces(names: string[]) {
  await renderRouter('./src/app', {
    initialUrl: `/place/new?lat=38.72&lng=-9.14&name=${names[0]}`,
  });
  await fireEvent.press(await screen.findByRole('button', { name: 'Save place' }));
  await waitFor(() => expect(screen).toHavePathname('/atlas'));
  for (const n of names.slice(1)) {
    await fireEvent.press(screen.getByRole('button', { name: 'Add a place' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Place it here' }));
    await fireEvent.changeText(await screen.findByLabelText('Name'), n);
    await fireEvent.press(screen.getByRole('button', { name: 'Save place' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
  }
  await fireEvent.press(screen.getByLabelText(/^Plan, tab/));
}

describe('routes', () => {
  it('draws a route through an expedition’s itinerary, reorders it and changes the mode', async () => {
    await startWithPlaces(['Lisbon', 'Rome']);
    await fireEvent.press(await screen.findByRole('button', { name: 'Plan an expedition' }));
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'South');
    await fireEvent.press(screen.getByRole('button', { name: 'Start planning' }));
    // The guided steps (ADR 0021): the dream, then places from the atlas, in order.
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add Lisbon' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add Rome' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'All details' }));

    await fireEvent.press(await screen.findByRole('button', { name: 'Draw a route' }));
    const start = await screen.findByRole('checkbox', {
      name: 'Start with the itinerary’s 2 places',
    });
    expect(start.props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'By air' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Create route' }));

    // The name defaults from the expedition; both stops are waypoints, in order, with a distance.
    expect(await screen.findByText('South route')).toBeTruthy();
    expect(screen.getByLabelText('Waypoint 1 of 2: Lisbon')).toBeTruthy();
    expect(screen.getByLabelText('Waypoint 2 of 2: Rome')).toBeTruthy();
    expect(screen.getByText(/km in all, as the crow flies/)).toBeTruthy();
    // The map shows numbered waypoints too.
    expect(screen.getByRole('button', { name: 'Waypoint 1: Lisbon' })).toBeTruthy();

    await fireEvent.press(
      within(screen.getByLabelText('Waypoint 2 of 2: Rome')).getByRole('button', { name: 'Up' }),
    );
    expect(await screen.findByLabelText('Waypoint 1 of 2: Rome')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'By train or bus' }));
    await waitFor(() => expect(screen.getByText(/By train or bus · 2 waypoints/)).toBeTruthy());

    // The expedition lists its route.
    await fireEvent.press(screen.getByRole('button', { name: 'Open South' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'All details' }));
    expect(
      await screen.findByRole('button', { name: /^South route, By train or bus · 2 waypoints/ }),
    ).toBeTruthy();
  });

  it('builds a route from your places, starting from the Plan tab', async () => {
    await startWithPlaces(['Lisbon', 'Rome']);
    await fireEvent.press(await screen.findByRole('button', { name: 'Draw a route' }));
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Grand tour');
    await fireEvent.press(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByText('No waypoints yet. A route needs at least two.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add one of your places' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add Rome' }));
    expect(await screen.findByText('Add one more waypoint to draw the route.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add one of your places' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add Lisbon' }));
    expect(await screen.findByLabelText('Waypoint 2 of 2: Lisbon')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(
      await screen.findByRole('button', {
        name: /^Grand tour, On foot · 2 waypoints · [\d,.]+ km$/,
      }),
    ).toBeTruthy();
  });

  it('deletes a route only after confirmation', async () => {
    await renderRouter('./src/app', { initialUrl: '/route/new' });
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Maybe');
    await fireEvent.press(screen.getByRole('button', { name: 'Create route' }));
    jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
      buttons?.find((b) => b.text === 'Delete')?.onPress?.();
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete route' }));
    await waitFor(() => expect(screen).toHavePathname('/plan'));
    expect(screen.queryByRole('button', { name: /^Maybe,/ })).toBeNull();
  });
});

describe('route helpers', () => {
  it('formats distances the way people say them', () => {
    expect(formatDistance(842)).toBe('840 m');
    expect(formatDistance(12_440)).toBe('12.4 km');
    expect(formatDistance(274_300)).toBe('274 km');
    expect(formatDistance(17_016_000)).toBe('17,016 km');
  });

  it('names waypoints by label, then place, then position', () => {
    expect(waypointName({ lat: 1, lng: 2, label: ' Ferry ' })).toBe('Ferry');
    expect(waypointName({ lat: 1, lng: 2 }, 'Lisbon')).toBe('Lisbon');
    expect(waypointName({ lat: -33.8688, lng: 151.2093 })).toBe('Point at 33.869° S, 151.209° E');
  });

  it('summarises a route', () => {
    expect(routeSummary({ travelMode: 'walk', waypoints: [{ lat: 0, lng: 0 }] })).toBe(
      'On foot · 1 waypoint',
    );
    expect(
      routeSummary({
        travelMode: 'transit',
        waypoints: [
          { lat: 38.7223, lng: -9.1393 },
          { lat: 41.1579, lng: -8.6291 },
        ],
      }),
    ).toBe('By train or bus · 2 waypoints · 274 km');
  });

  it('gives a single waypoint some room on the map', () => {
    const [w, s, e, n] = routeBounds([{ lat: 10, lng: 20 }])!;
    expect(e - w).toBeGreaterThan(0);
    expect(n - s).toBeGreaterThan(0);
    expect(routeBounds([])).toBeNull();
  });

  it('eases the ink-in like the design system curve', () => {
    expect(cubicBezier(0.2, 0.8, 0.2, 1, 0)).toBe(0);
    expect(cubicBezier(0.2, 0.8, 0.2, 1, 1)).toBe(1);
    // Fast start, gentle finish.
    expect(cubicBezier(0.2, 0.8, 0.2, 1, 0.5)).toBeGreaterThan(0.8);
  });
});
