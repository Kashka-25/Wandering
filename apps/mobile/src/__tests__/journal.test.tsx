import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as Location from 'expo-location';
import { Alert, type AlertButton } from 'react-native';
import { fromLocalParts, toLocalParts } from '@/features/journal/momentTime';
import { formatDistance, placesNear } from '@/features/journal/checkIn';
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

// The phone's position: 80 m from the Lisbon place used below.
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    canAskAgain: true,
  })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 38.723, longitude: -9.1393, accuracy: 25 },
  })),
}));

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  jest.mocked(Location.requestForegroundPermissionsAsync).mockClear();
});

async function writeMoment(title: string, body: string, tags = '') {
  await fireEvent.changeText(await screen.findByLabelText('Title'), title);
  await fireEvent.changeText(screen.getByLabelText('What happened?'), body);
  if (tags) await fireEvent.changeText(screen.getByLabelText('Tags'), tags);
  await fireEvent.press(screen.getByRole('button', { name: 'Save Moment' }));
}

describe('Moments and the Journal', () => {
  it('starts empty, with one clear way to begin', async () => {
    await renderRouter('./src/app', { initialUrl: '/journal' });
    expect(await screen.findByText('Your journal is empty')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Write a Moment' }));
    await waitFor(() => expect(screen).toHavePathname('/moment/new'));
  });

  it('writes Moments, lists them by day, and filters by tag and by words', async () => {
    await renderRouter('./src/app', { initialUrl: '/moment/new' });
    await writeMoment('Pastel de nata', 'Still warm from the oven.', 'food');
    await waitFor(() => expect(screen).toHavePathname('/journal'));

    await fireEvent.press(await screen.findByRole('button', { name: 'New Moment' }));
    await writeMoment('Tram 28', 'Rattled up the hill.', 'transport');
    await waitFor(() => expect(screen).toHavePathname('/journal'));

    expect(await screen.findByRole('button', { name: /^Moment: Pastel de nata/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Moment: Tram 28/ })).toBeTruthy();

    // Search and tags sit in a drop-down (27 Nov 2026).
    await fireEvent.press(screen.getByRole('button', { name: 'Search and tags' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Tag food' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Moment: Tram 28/ })).toBeNull(),
    );
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Tag food' }));

    await fireEvent.changeText(screen.getByLabelText('Search your Moments'), 'hill');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Moment: Pastel de nata/ })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: /^Moment: Tram 28/ })).toBeTruthy();
  });

  it('refuses an empty Moment, and picks its date on a calendar', async () => {
    await renderRouter('./src/app', { initialUrl: '/moment/new' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Save Moment' }));
    expect(await screen.findByText('Write a title or a few words.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Title'), 'Leap day');
    await fireEvent.press(screen.getByRole('button', { name: /^Date: / }));
    await fireEvent.press(screen.getByRole('button', { name: 'Previous month' }));
    await fireEvent.press(screen.getAllByRole('button', { name: / 1 [A-Z][a-z]+ \d{4}$/ })[0]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Save Moment' }));
    expect(await screen.findByRole('button', { name: /^Moment: Leap day/ })).toBeTruthy();
  });

  it('edits and deletes a Moment', async () => {
    await renderRouter('./src/app', { initialUrl: '/moment/new' });
    await writeMoment('Draft', 'First words.');
    await fireEvent.press(await screen.findByRole('button', { name: /^Moment: Draft/ }));

    await fireEvent.changeText(await screen.findByLabelText('Title'), 'Final');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('button', { name: /^Moment: Final/ })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: /^Moment: Final/ }));
    jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
      buttons?.find((b) => b.text === 'Delete')?.onPress?.();
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete this Moment' }));
    expect(await screen.findByText('Your journal is empty')).toBeTruthy();
  });
});

describe('checking in', () => {
  async function addLisbon() {
    await renderRouter('./src/app', {
      initialUrl: '/place/new?lat=38.7223&lng=-9.1393&name=Lisbon',
    });
    await fireEvent.press(await screen.findByRole('radio', { name: 'Planned' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save place' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
  }

  it('finds your nearby place, records a visit and a note, and marks it visited', async () => {
    await addLisbon();
    await fireEvent.press(screen.getByTestId('compass-button'));
    await fireEvent.press(await screen.findByRole('button', { name: /^Check in here/ }));
    await waitFor(() => expect(screen).toHavePathname('/check-in'));
    // Nothing is asked until the person chooses to use their location.
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Use my location' }));
    const lisbon = await screen.findByRole('radio', { name: /^Lisbon, 80 m away/ });
    expect(lisbon.props.accessibilityState.checked).toBe(true);

    await fireEvent.changeText(screen.getByLabelText('A note (optional)'), 'Finally here.');
    await fireEvent.press(screen.getByRole('button', { name: 'Check in' }));

    // The check-in opens the place's card, now visited, with the visit and the note as a Moment.
    expect(await screen.findByText('Visited')).toBeTruthy();
    expect(await screen.findByText(/^1 visit, most recently/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'At Lisbon' })).toBeTruthy();
  });

  it('can create a new place where you are', async () => {
    mockClient.setGeocode(() => ({ status: 200, body: { results: [] } }));
    await renderRouter('./src/app', { initialUrl: '/check-in' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Use my location' }));
    const fresh = await screen.findByRole('radio', { name: 'A new place here' });
    expect(fresh.props.accessibilityState.checked).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Check in' }));
    expect(await screen.findByText('Give this place a name.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Name of this place'), 'Miradouro');
    await fireEvent.press(screen.getByRole('button', { name: 'Check in' }));
    expect(await screen.findByText(/^1 visit, most recently/)).toBeTruthy();
  });

  it('explains a refused permission and changes nothing', async () => {
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({ status: 'denied', canAskAgain: false } as never);
    await renderRouter('./src/app', { initialUrl: '/check-in' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Use my location' }));
    expect(await screen.findByText(/Location is turned off for Wandering/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Check in' })).toBeNull();
  });

  it('shows visits in the Journal timeline next to Moments', async () => {
    await addLisbon();
    await fireEvent.press(screen.getByTestId('compass-button'));
    await fireEvent.press(await screen.findByRole('button', { name: /^Check in here/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Use my location' }));
    await screen.findByRole('radio', { name: /^Lisbon/ });
    await fireEvent.press(screen.getByRole('button', { name: 'Check in' }));
    expect(await screen.findByText(/^1 visit, most recently/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'New Moment here' }));
    await writeMoment('Arrival', 'Landed.');
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
    await fireEvent.press(await screen.findByLabelText(/^Journal, tab/));
    // One line per entry: its title and date (27 Nov 2026).
    expect(await screen.findByRole('button', { name: /^Visit: Arrived at Lisbon/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Moment: Arrival, / })).toBeTruthy();
  });
});

describe('journal helpers', () => {
  it('round-trips local date and time, and rejects impossible ones', () => {
    const iso = fromLocalParts('2027-05-01', '07:30')!;
    expect(toLocalParts(iso)).toEqual({ date: '2027-05-01', time: '07:30' });
    expect(fromLocalParts('2027-02-30', '07:30')).toBeNull();
    expect(fromLocalParts('2027-05-01', '24:00')).toBeNull();
    expect(fromLocalParts('May 1', '07:30')).toBeNull();
  });

  it('reads and writes times where they happened, whatever zone the phone is in', () => {
    // 07:40 in Lisbon in summer (UTC+1) and in winter (UTC+0).
    expect(fromLocalParts('2026-04-02', '07:40', 'Europe/Lisbon')).toBe('2026-04-02T06:40:00.000Z');
    expect(fromLocalParts('2026-01-15', '07:40', 'Europe/Lisbon')).toBe('2026-01-15T07:40:00.000Z');
    expect(toLocalParts('2026-04-02T06:40:00.000Z', 'Europe/Lisbon')).toEqual({
      date: '2026-04-02',
      time: '07:40',
    });
    // An evening in Vienna is already the next morning in Sydney; the Moment keeps Vienna's day.
    expect(toLocalParts('2026-11-08T21:40:00.000Z', 'Europe/Vienna')).toEqual({
      date: '2026-11-08',
      time: '22:40',
    });
    expect(toLocalParts('2026-11-08T21:40:00.000Z', 'Australia/Sydney').date).toBe('2026-11-09');
    // A round trip in a zone far from UTC.
    const kyoto = fromLocalParts('2027-04-03', '06:15', 'Asia/Tokyo')!;
    expect(toLocalParts(kyoto, 'Asia/Tokyo')).toEqual({ date: '2027-04-03', time: '06:15' });
  });

  it('finds places within 300 m, nearest first', () => {
    const at = (id: string, lat: number, lng: number) =>
      ({ id, name: id, location: { lat, lng }, status: 'wishlist' }) as never;
    const near = placesNear([at('far', 38.73, -9.14), at('close', 38.7224, -9.1393)], {
      lat: 38.7223,
      lng: -9.1393,
    });
    expect(near.map((n) => (n.place as { id: string }).id)).toEqual(['close']);
    expect(formatDistance(84)).toBe('80 m');
    expect(formatDistance(1234)).toBe('1.2 km');
  });
});
