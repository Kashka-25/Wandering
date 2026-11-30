import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { BirthChartInput } from '@wandering/local-data';
import { overlayFor, visibleBodies } from '@/features/celestial/celestialMap';
import { rowanBirthInput } from '@/demo/rowanBirth';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;
jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

/** One database per test, so a test can save birth details before the app opens. */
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

async function saveBirth(input: BirthChartInput) {
  const { BirthChartsRepository } = jest.requireActual('@wandering/local-data');
  const { openLocalDatabase, randomBytes } = jest.requireMock('@/data/openLocalDatabase') as {
    openLocalDatabase: () => Promise<never>;
    randomBytes: (n: number) => Uint8Array;
  };
  const db = await openLocalDatabase();
  await new BirthChartsRepository({ db, ownerId: makeSession().user.id, randomBytes }).save(input);
}

type Source = { props: { data: { features: { id: string }[] } } };
const source = (id: string) =>
  (screen.queryByTestId(`geojson-${id}`) as Source | null) ?? undefined;
const lineIds = () => source('celestial-lines')?.props.data.features.map((f) => f.id) ?? [];

async function openLayers() {
  await renderRouter('./src/app', { initialUrl: '/atlas' });
  await fireEvent.press(await screen.findByRole('button', { name: 'What the map shows' }));
  expect(await screen.findByText('Celestial Atlas')).toBeTruthy();
}

describe('Celestial Atlas on the map', () => {
  it('draws the Simple view first, then All 40, a planet off, and Off', async () => {
    await saveBirth(rowanBirthInput());
    await openLayers();

    await waitFor(() => expect(lineIds()).toHaveLength(20));
    expect(screen.getByRole('radio', { name: /^Simple/ }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(lineIds()).toContain('venus-AC');
    expect(lineIds()).not.toContain('pluto-MC');

    await fireEvent.press(screen.getByRole('radio', { name: 'All 40 lines' }));
    await waitFor(() => expect(lineIds()).toHaveLength(40));

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Venus lines' }));
    await waitFor(() => expect(lineIds()).toHaveLength(36));
    expect(lineIds()).not.toContain('venus-AC');
    expect(screen.getByText('MC solid · IC thin · AC long dash · DC short dash')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Celestial lines off' }));
    await waitFor(() => expect(source('celestial-lines')).toBeUndefined());
  });

  it('turns the lines off and on with one tap of the star button', async () => {
    await saveBirth(rowanBirthInput());
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await waitFor(() => expect(lineIds()).toHaveLength(20));
    await fireEvent.press(screen.getByRole('button', { name: 'Hide celestial lines' }));
    await waitFor(() => expect(source('celestial-lines')).toBeUndefined());
    await fireEvent.press(screen.getByRole('button', { name: 'Show celestial lines' }));
    await waitFor(() => expect(lineIds()).toHaveLength(20));
  });

  it('opens the line guide from the layers card, with all ten planets', async () => {
    await saveBirth(rowanBirthInput());
    await openLayers();
    await fireEvent.press(await screen.findByRole('button', { name: 'What the lines mean' }));
    await waitFor(() => expect(screen).toHavePathname('/celestial/lines'));
    for (const b of ['sun', 'moon', 'venus', 'pluto'])
      expect(screen.getByTestId(`guide-${b}`)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '♀  Venus' }));
    expect(screen.getByText(/^Venus DC · Descendant/)).toBeTruthy();
  });

  it('says what a line means when it is tapped, and opens its planet in the guide', async () => {
    await saveBirth(rowanBirthInput());
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await waitFor(() => expect(lineIds()).toHaveLength(20));
    const lines = screen.getByTestId('geojson-celestial-lines') as unknown as {
      props: { onPress: (e: unknown) => void };
    };
    await act(async () =>
      lines.props.onPress({
        nativeEvent: { features: [{ properties: { body: 'venus', angle: 'DC' } }] },
        stopPropagation: () => undefined,
      }),
    );
    expect(await screen.findByText('Venus DC · Descendant')).toBeTruthy();
    expect(screen.getByTestId('line-card')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'What it means' }));
    await waitFor(() => expect(screen).toHavePathname('/celestial/lines'));
    // Venus starts open: its four lines are showing.
    expect(screen.getByText(/^Venus DC · Descendant/)).toBeTruthy();
  });

  it('invites birth details when there are none', async () => {
    await openLayers();
    expect(
      screen.getByText('Add your birth details to see where your planetary lines fall.'),
    ).toBeTruthy();
    expect(source('celestial-lines')).toBeUndefined();
    await fireEvent.press(screen.getByRole('button', { name: 'Add birth details' }));
    await waitFor(() => expect(screen).toHavePathname('/celestial/birth'));
  });

  it('draws nothing without a birth time, and says why', async () => {
    await saveBirth({
      ...rowanBirthInput(),
      timeAccuracy: 'unknown',
      birthTime: null,
      utcInstant: null,
      utcOffsetSeconds: null,
    });
    await openLayers();
    expect(
      screen.getByText('Add a birth time (even a rough one) to draw your lines.'),
    ).toBeTruthy();
    await act(async () => undefined);
    expect(source('celestial-lines')).toBeUndefined();
  });

  it('draws a time window as a band around the middle line', async () => {
    await saveBirth({
      ...rowanBirthInput(),
      timeAccuracy: 'window',
      birthTime: null,
      windowStart: '06:00',
      windowEnd: '09:00',
      utcInstant: '1991-03-12T07:30:00.000Z',
    });
    await openLayers();
    await waitFor(() => expect(lineIds()).toHaveLength(20));
    const bands = source('celestial-bands');
    expect(bands?.props.data.features).toHaveLength(20);
  });
});

describe('which lines to draw', () => {
  it('follows the view and the planets switched off', () => {
    expect(visibleBodies('off', new Set())).toEqual([]);
    expect(visibleBodies('simple', new Set(['moon']))).toEqual(['sun', 'venus', 'mars', 'jupiter']);
    expect(visibleBodies('full', new Set())).toHaveLength(10);
  });

  it('draws nothing for a chart without a time, or with every planet off', () => {
    const chart = {
      ...rowanBirthInput(),
      id: 'c',
      label: 'Me',
      createdAt: '',
      updatedAt: '',
    };
    expect(overlayFor(chart, 'simple', new Set())?.lines.features).toHaveLength(20);
    expect(overlayFor({ ...chart, utcInstant: null }, 'simple', new Set())).toBeNull();
    expect(
      overlayFor(chart, 'simple', new Set(['sun', 'moon', 'venus', 'mars', 'jupiter'])),
    ).toBeNull();
  });
});
