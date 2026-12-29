import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { computeChart, INTERPRETATIONS } from '@wandering/celestial';
import { rowanBirthInput } from '@/demo/rowanBirth';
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
const repos = () => jest.requireActual('@wandering/local-data');

async function saveRowan() {
  await new (repos().BirthChartsRepository)(await deps()).save(rowanBirthInput());
}

/** A point exactly on Rowan's Jupiter rising line. */
function onJupiterAc() {
  const chart = computeChart(new Date(rowanBirthInput().utcInstant ?? ''));
  const line = chart.lines.find((l) => l.body === 'jupiter' && l.angle === 'AC');
  const p = line?.segments.flat().find((q) => Math.abs(q.lat - 30) < 1e-9);
  if (!p) throw new Error('no point');
  return { lat: p.lat, lng: p.lng };
}

async function openReading() {
  const p = onJupiterAc();
  await renderRouter('./src/app', {
    initialUrl: `/celestial/report?lat=${p.lat}&lng=${p.lng}&name=Somewhere`,
  });
  await screen.findByText('Jupiter Ascendant');
}

describe('Celestial Atlas and your travels', () => {
  it('saves a place from a reading, tagged and with its themes as the intention', async () => {
    await saveRowan();
    await openReading();
    await fireEvent.press(screen.getByRole('button', { name: 'Save to my places' }));
    await waitFor(() => expect(screen).toHavePathname('/place/new'));
    expect(screen.getByLabelText('Name').props.value).toBe('Somewhere');
    expect(screen.getByLabelText('Why this place? (optional)').props.value).toMatch(
      /^Celestial Atlas: leans towards /,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save place' }));
    // Saving returns to the reading.
    await waitFor(() => expect(screen).toHavePathname('/celestial/report'));
    const [place] = await new (repos().DestinationsRepository)(await deps()).list();
    expect(place).toMatchObject({ name: 'Somewhere', tags: ['celestial'] });
  });

  it('starts a reflection Moment with the line’s question', async () => {
    await saveRowan();
    await openReading();
    await fireEvent.press(screen.getByRole('button', { name: 'Write a reflection' }));
    await waitFor(() => expect(screen).toHavePathname('/moment/new'));
    expect(screen.getByLabelText('Title').props.value).toBe('Somewhere: a celestial reflection');
    expect(screen.getByLabelText('What happened?').props.value).toBe(
      `${INTERPRETATIONS.jupiter.AC.invitation}\n\n`,
    );
    expect(screen.getByLabelText('Tags').props.value).toBe('celestial');
  });

  it('shows the celestial connection on a place near a line', async () => {
    await saveRowan();
    const place = await new (repos().DestinationsRepository)(await deps()).create({
      name: 'On the line',
      location: onJupiterAc(),
      status: 'wishlist',
    });
    await renderRouter('./src/app', { initialUrl: `/place/${place.id}` });
    expect(await screen.findByText('Celestial connection')).toBeTruthy();
    expect(screen.getByText(/^Jupiter AC · Strong/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Celestial reading' }));
    await waitFor(() => expect(screen).toHavePathname('/celestial/report'));
    await screen.findByText('Jupiter Ascendant');
    // Already one of your places: no offer to save it again.
    expect(screen.queryByRole('button', { name: 'Save to my places' })).toBeNull();
  });

  it('shows your celestial connection on an expedition, and hides it for that trip', async () => {
    await saveRowan();
    const d = await deps();
    const place = await new (repos().DestinationsRepository)(d).create({
      name: 'On the line',
      location: onJupiterAc(),
      status: 'planned',
    });
    const xs = new (repos().ExpeditionsRepository)(d);
    const x = await xs.create({ title: 'Somewhere warm' });
    await xs.update(x.id, () => ({ itinerary: [{ destinationId: place.id }] }));

    await renderRouter('./src/app', { initialUrl: `/expedition/${x.id}` });
    expect(await screen.findByText('Your celestial connection')).toBeTruthy();
    expect(screen.getByText(/^Jupiter AC \(strong\)/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Hide for this expedition' }));
    expect(
      await screen.findByRole('button', { name: 'Show your celestial connection' }),
    ).toBeTruthy();
    expect(screen.queryByText('Your celestial connection')).toBeNull();
  });
});
