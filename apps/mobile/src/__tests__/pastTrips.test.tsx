import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { Moment } from '@wandering/local-data';
import { tripMoments } from '@/features/expeditions/TripPhotos';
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

const moment = (id: string, destinationId: string | null, occurredAt: string) =>
  ({ id, destinationId, occurredAt, title: id }) as unknown as Moment;

describe('past trips (tester feedback, 17 Nov 2026)', () => {
  it('gathers the Moments at a trip’s stops, within its dates give or take a day', () => {
    const trip = {
      itinerary: [{ destinationId: 'byron' }, { destinationId: 'nimbin' }],
      startDate: '2024-03-01',
      endDate: '2024-03-10',
    };
    const found = tripMoments(trip, [
      moment('before', 'byron', '2024-02-20T10:00:00Z'),
      moment('arrival-eve', 'byron', '2024-02-29T20:00:00Z'),
      moment('market', 'nimbin', '2024-03-05T09:00:00Z'),
      moment('elsewhere', 'sydney', '2024-03-05T09:00:00Z'),
      moment('last-night', 'byron', '2024-03-10T22:00:00Z'),
      moment('later', 'byron', '2024-06-01T10:00:00Z'),
      moment('no-place', null, '2024-03-05T09:00:00Z'),
    ]);
    expect(found.map((m) => m.id)).toEqual(['arrival-eve', 'market', 'last-night']);
    // Without dates, everything at the stops belongs to it.
    expect(
      tripMoments({ ...trip, startDate: null, endDate: null }, [
        moment('later', 'byron', '2024-06-01T10:00:00Z'),
      ]),
    ).toHaveLength(1);
  });

  it('records a past trip as completed, with its stamp, ready for places and photos', async () => {
    mockClient.setGeocode(() => ({
      status: 200,
      body: {
        results: [
          {
            providerId: 'geoapify',
            placeRef: 'osm:N1',
            name: 'Byron Bay',
            context: 'New South Wales, Australia',
            kind: 'town',
            countryCode: 'AU',
            location: { lat: -28.6474, lng: 153.602 },
          },
        ],
      },
    }));
    await renderRouter('./src/app', { initialUrl: '/plan' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Add a past trip' }));
    expect(await screen.findByText('Where have you been?')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Northern Rivers');
    await fireEvent.press(screen.getByRole('button', { name: 'Save this trip' }));

    // Completed straight away: its stamp, and a place for photos and memories.
    expect(await screen.findByLabelText('Stamp: expedition complete. Open')).toBeTruthy();
    expect(screen.getByText('Photos and memories')).toBeTruthy();
    expect(screen.getByText(/Add the places you went first/)).toBeTruthy();

    // Places added to a past trip are saved as visited, not wished for.
    await fireEvent.press(screen.getByRole('button', { name: 'All details' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add a place' }));
    await fireEvent.changeText(await screen.findByLabelText('Search for a place'), 'Byron');
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Byron Bay, New South Wales, Australia' }),
    );
    expect(await screen.findByLabelText('Stop 1: Byron Bay')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add photos and memories' }));
    await waitFor(() => expect(screen).toHavePathname('/moment/new'));
    expect(screen.getByLabelText('Title').props.value).toBe('Northern Rivers');
  });
});
