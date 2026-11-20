import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { computeChart, DISCLAIMER, INTERPRETATIONS } from '@wandering/celestial';
import { rowanBirthInput } from '@/demo/rowanBirth';
import { aboutKm } from '@/features/celestial/ReportParts';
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

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockDb.current = null;
});

async function deps() {
  const { openLocalDatabase, randomBytes } = jest.requireMock('@/data/openLocalDatabase') as {
    openLocalDatabase: () => Promise<never>;
    randomBytes: (n: number) => Uint8Array;
  };
  return { db: await openLocalDatabase(), ownerId: makeSession().user.id, randomBytes };
}

async function saveRowan() {
  const { BirthChartsRepository } = jest.requireActual('@wandering/local-data');
  await new BirthChartsRepository(await deps()).save(rowanBirthInput());
}

async function savePlace(name: string, location: { lat: number; lng: number }) {
  const { DestinationsRepository } = jest.requireActual('@wandering/local-data');
  await new DestinationsRepository(await deps()).create({ name, location, status: 'wishlist' });
}

/** A point exactly on Rowan's Jupiter rising line. */
function onJupiterAc() {
  const chart = computeChart(new Date(rowanBirthInput().utcInstant ?? ''));
  const line = chart.lines.find((l) => l.body === 'jupiter' && l.angle === 'AC');
  const p = line?.segments.flat().find((q) => Math.abs(q.lat - 30) < 1e-9);
  if (!p) throw new Error('no point');
  return p;
}

describe('a Celestial Atlas reading for a place', () => {
  it('lists the lines nearby with what they may bring, the themes, and the disclaimer', async () => {
    await saveRowan();
    const p = onJupiterAc();
    await renderRouter('./src/app', {
      initialUrl: `/celestial/report?lat=${p.lat}&lng=${p.lng}&name=Somewhere`,
    });
    expect(await screen.findByText('Somewhere')).toBeTruthy();
    expect(await screen.findByText('Jupiter Ascendant')).toBeTruthy();
    expect(screen.getByLabelText('Jupiter Ascendant, Strong, right here')).toBeTruthy();
    expect(screen.getByText(INTERPRETATIONS.jupiter.AC.summary)).toBeTruthy();
    expect(screen.getByText(INTERPRETATIONS.jupiter.AC.invitation)).toBeTruthy();
    expect(screen.getByText('Leans towards')).toBeTruthy();
    expect(screen.getByText(DISCLAIMER)).toBeTruthy();
    // Worked out on the phone: no request carries the birth details or the place read.
    const sent = JSON.stringify(mockClient.calls);
    expect(sent).not.toContain('1991-03-12');
    expect(sent).not.toContain('Edinburgh');
    expect(sent).not.toContain(String(p.lat).slice(0, 6));
  });

  it('asks for birth details first', async () => {
    await renderRouter('./src/app', { initialUrl: '/celestial/report?lat=10&lng=10&name=Here' });
    expect(
      await screen.findByText('Add your birth details to read what places may hold for you.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add birth details' }));
    await waitFor(() => expect(screen).toHavePathname('/celestial/birth'));
  });

  it('compares places by theme, without scores', async () => {
    await saveRowan();
    await savePlace('Lisbon', { lat: 38.72, lng: -9.14 });
    const p = onJupiterAc();
    await renderRouter('./src/app', {
      initialUrl: `/celestial/report?lat=${p.lat}&lng=${p.lng}&name=Somewhere`,
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Compare with other places' }));
    expect(await screen.findByText('Compare places')).toBeTruthy();
    expect(await screen.findByText(/^Leans towards /)).toBeTruthy();
    expect(screen.getByText('Choose up to 4 places (1 chosen)')).toBeTruthy();

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Lisbon' }));
    expect(await screen.findByText('Choose up to 4 places (2 chosen)')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Lisbon' })).toBeTruthy();
    // Words, not numbers: no score or rank appears for any place.
    const sentences = screen.queryAllByText(/^(Leans towards|Open ground)/);
    expect(sentences).toHaveLength(2);
    for (const s of sentences) expect(String(s.props.children)).not.toMatch(/\d/);
  });

  it('opens from a place on the Atlas', async () => {
    await saveRowan();
    await savePlace('Lisbon', { lat: 38.72, lng: -9.14 });
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Lisbon, Wishlist' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Celestial reading' }));
    await waitFor(() => expect(screen).toHavePathname('/celestial/report'));
    expect(await screen.findByText('What this place may bring up for you')).toBeTruthy();
  });
});

describe('distances in words', () => {
  it.each([
    [3, 'right here'],
    [42, 'about 40 km away'],
    [138, 'about 140 km away'],
  ])('%d km is %s', (km, words) => expect(aboutKm(km)).toBe(words));
});
