import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
import { checklistProgress, parseAmount } from '@/features/expeditions/expeditionCopy';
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

/** Adds wishlist places through the real screens, in one render (one database). */
async function startWithPlaces(names: string[]) {
  await renderRouter('./src/app', { initialUrl: `/place/new?lat=10&lng=10&name=${names[0]}` });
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

describe('expeditions', () => {
  it('starts empty and points to the wishlist', async () => {
    await renderRouter('./src/app', { initialUrl: '/plan' });
    expect(await screen.findByText('No expeditions yet')).toBeTruthy();
    expect(screen.getByText(/Add places to your wishlist on the Atlas/)).toBeTruthy();
  });

  it('gathers wishlist places in the order ticked, and marks them planned', async () => {
    await startWithPlaces(['Lisbon', 'Porto', 'Sintra']);
    await fireEvent.press(await screen.findByRole('button', { name: 'Plan an expedition' }));
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'Portugal by train');
    await fireEvent.press(screen.getByRole('button', { name: 'Start planning' }));
    // The guided steps (ADR 0021): the dream, then places from the atlas, in order.
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add Porto' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add Lisbon' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'All details' }));

    expect(await screen.findByLabelText('Stop 1: Porto')).toBeTruthy();
    expect(screen.getByLabelText('Stop 2: Lisbon')).toBeTruthy();

    // Reorder: Lisbon first.
    const lisbon = screen.getByLabelText('Stop 2: Lisbon');
    await fireEvent.press(within(lisbon).getByRole('button', { name: 'Up' }));
    expect(await screen.findByLabelText('Stop 1: Lisbon')).toBeTruthy();

    // Both places are now planned on the Atlas; Sintra is still on the wishlist.
    // (Porto and Sintra share a map spot in this test, so the legend counts are checked.)
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(screen.getByLabelText(/^Atlas, tab/));
    expect(await screen.findByRole('button', { name: 'Lisbon, Planned' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'What the map shows' }));
    expect(screen.getByRole('checkbox', { name: 'Planned, 2 places' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Wishlist, 1 place' })).toBeTruthy();
  });

  it('keeps a checklist, companions, details and status', async () => {
    await renderRouter('./src/app', { initialUrl: '/expedition/new' });
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'Japan in spring');
    await fireEvent.press(screen.getByRole('button', { name: 'Start planning' }));
    // Straight to the trail, skipping the guided steps (ADR 0021).
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'All details' }));

    await fireEvent.changeText(await screen.findByLabelText('New item'), 'JR Pass');
    await fireEvent.press(screen.getByRole('button', { name: 'Add to checklist' }));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'JR Pass' }));
    expect(await screen.findByText('1 of 1 done')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Name'), 'Sam');
    await fireEvent.press(screen.getByRole('button', { name: 'Add companion' }));
    expect(await screen.findByText('Sam')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Budget'), '3500,75');
    await fireEvent.press(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText('A budget needs both an amount and a currency.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Currency'), 'aud');
    // Dates come from the calendar; the end can't be before the start.
    await fireEvent.press(screen.getByRole('button', { name: 'Start: not set' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Today' }));
    await fireEvent.press(screen.getByRole('button', { name: 'End: not set' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getAllByRole('button', { name: / 1 [A-Z][a-z]+ \d{4}$/ })[0]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText('Details saved.')).toBeTruthy();
    expect(screen.getByText(/3,500\.75 AUD|3500\.75 AUD/)).toBeTruthy();

    // Completing the trip presses its stamp into the passport (ADR 0021).
    await fireEvent.press(screen.getByRole('button', { name: 'Mark completed' }));
    expect(await screen.findByText('is complete.')).toBeTruthy();
    expect(screen.getByRole('image', { name: /^Stamp: expedition complete/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'See the trip' }));
    expect(await screen.findByRole('button', { name: 'Back to planning' })).toBeTruthy();
  });

  it('deletes an expedition only after confirmation', async () => {
    await renderRouter('./src/app', { initialUrl: '/expedition/new' });
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'Maybe');
    await fireEvent.press(screen.getByRole('button', { name: 'Start planning' }));
    // Straight to the trail, skipping the guided steps (ADR 0021).
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'All details' }));
    jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
      buttons?.find((b) => b.text === 'Delete')?.onPress?.();
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete expedition' }));
    await waitFor(() => expect(screen).toHavePathname('/plan'));
    expect(await screen.findByText('No expeditions yet')).toBeTruthy();
  });
});

describe('adding places by search', () => {
  it('searches for a place, saves it to the atlas as Planned and adds it to the itinerary', async () => {
    mockClient.setGeocode(() => ({
      status: 200,
      body: {
        results: [
          {
            providerId: 'photon',
            placeRef: 'N123',
            name: 'Ubud',
            context: 'Bali, Indonesia',
            kind: 'town',
            countryCode: 'ID',
            location: { lat: -8.5069, lng: 115.2625 },
          },
        ],
      },
    }));
    await renderRouter('./src/app', { initialUrl: '/expedition/new' });
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'India, Bali, home');
    await fireEvent.press(screen.getByRole('button', { name: 'Start planning' }));
    // Straight to the trail, skipping the guided steps (ADR 0021).
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'All details' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add a place' }));
    await fireEvent.changeText(await screen.findByLabelText('Search for a place'), 'Ubud');
    await fireEvent.press(await screen.findByRole('button', { name: 'Ubud, Bali, Indonesia' }));

    expect(await screen.findByLabelText('Stop 1: Ubud')).toBeTruthy();
    expect(screen.getByText('Ubud added to the itinerary and saved to your atlas.')).toBeTruthy();

    // Choosing the same result again reuses the saved place instead of adding a duplicate.
    await fireEvent.changeText(screen.getByLabelText('Search for a place'), 'Ubud');
    await fireEvent.press(await screen.findByRole('button', { name: 'Ubud, Bali, Indonesia' }));
    expect(await screen.findByText('Ubud is already in this itinerary.')).toBeTruthy();
    expect(screen.queryByLabelText('Stop 2: Ubud')).toBeNull();

    // The trip on a full-screen map: its stops, and search to add another (tester feedback,
    // 15 Nov 2026).
    await fireEvent.press(screen.getByRole('button', { name: 'See on map' }));
    expect(await screen.findByText('1 stop')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop 1: Ubud. Open' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Waypoint 1: Ubud' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Search for a stop to add' }));
    mockClient.setGeocode(() => ({
      status: 200,
      body: {
        results: [
          {
            providerId: 'photon',
            placeRef: 'N456',
            name: 'Canggu',
            context: 'Bali, Indonesia',
            kind: 'village',
            countryCode: 'ID',
            location: { lat: -8.6478, lng: 115.1385 },
          },
        ],
      },
    }));
    await fireEvent.changeText(await screen.findByLabelText('Search for a place'), 'Canggu');
    await fireEvent.press(await screen.findByRole('button', { name: 'Canggu, Bali, Indonesia' }));
    expect(
      await screen.findByText('Canggu added to the itinerary and saved to your atlas.'),
    ).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Stop 2: Canggu. Open' })).toBeTruthy();
  });
});

describe('expedition helpers', () => {
  it('reads budgets as people type them', () => {
    expect(parseAmount('1200')).toBe(1200);
    expect(parseAmount('1,200.50')).toBe(1200.5);
    expect(parseAmount('1200,50')).toBe(1200.5);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('twelve')).toBe('invalid');
    expect(parseAmount('-5')).toBe('invalid');
  });

  it('summarises checklist progress', () => {
    expect(checklistProgress({ checklist: [] })).toBeNull();
    expect(
      checklistProgress({
        checklist: [
          { id: 'a', label: 'x', done: true },
          { id: 'b', label: 'y', done: false },
        ],
      }),
    ).toBe('1 of 2 done');
  });
});
