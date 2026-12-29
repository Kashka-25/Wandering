import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { computeChart } from '@wandering/celestial';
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

// A handful of world places keeps these tests quick (the app checks about 140).
jest.mock('@/features/celestial/worldPlaces', () => ({
  WORLD_PLACES: [
    { name: 'Tromsø, Norway', lat: 69.65, lng: 18.96 },
    { name: 'Reykjavík, Iceland', lat: 64.15, lng: -21.94 },
    { name: 'Ho Chi Minh City, Vietnam', lat: 10.82, lng: 106.63 },
    { name: 'Sydney, Australia', lat: -33.87, lng: 151.21 },
    { name: 'Lima, Peru', lat: -12.05, lng: -77.04 },
  ],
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

/** A point on Rowan's Venus setting line. */
function onVenusDc() {
  const chart = computeChart(new Date(rowanBirthInput().utcInstant ?? ''));
  const line = chart.lines.find((l) => l.body === 'venus' && l.angle === 'DC');
  const p = line?.segments.flat().find((q) => Math.abs(q.lat - 40) < 1e-9);
  if (!p) throw new Error('no point');
  return p;
}

async function openAsk() {
  const p = onVenusDc();
  await renderRouter('./src/app', {
    initialUrl: `/celestial/ask?lat=${p.lat}&lng=${p.lng}&name=Somewhere`,
  });
}

const askCalls = () => mockClient.calls.filter((c) => c.method === 'functions:ask-atlas');

async function savePlace(name: string, location: { lat: number; lng: number }) {
  const { DestinationsRepository } = jest.requireActual('@wandering/local-data');
  const { openLocalDatabase, randomBytes } = jest.requireMock('@/data/openLocalDatabase') as {
    openLocalDatabase: () => Promise<never>;
    randomBytes: (n: number) => Uint8Array;
  };
  await new DestinationsRepository({
    db: await openLocalDatabase(),
    ownerId: makeSession().user.id,
    randomBytes,
  }).create({ name, location, status: 'planned' });
}

describe('Ask your map', () => {
  it('asks across your places, sending their names and lines but no positions or birth details', async () => {
    await saveRowan();
    await savePlace('Somewhere on Venus', onVenusDc());
    await savePlace('Reykjavík', { lat: 64.15, lng: -21.94 });
    mockClient.setMember(true);
    await renderRouter('./src/app', { initialUrl: '/celestial/ask-map' });
    expect(await screen.findByText('Across 2 places, and the world')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Ask: Where might I feel most at home?' }),
    );
    await screen.findByLabelText("The atlas's answer");

    const [call] = askCalls();
    const body = call?.args as {
      mode: string;
      places: { name: string; lines: { body: string; angle: string }[] }[];
    };
    expect(body.mode).toBe('map');
    expect(body.places.map((p) => p.name).sort()).toEqual(['Reykjavík', 'Somewhere on Venus']);
    expect(body.places.find((p) => p.name === 'Somewhere on Venus')?.lines).toContainEqual(
      expect.objectContaining({ body: 'venus', angle: 'DC' }),
    );
    const sent = JSON.stringify(body);
    // No positions, no distances in kilometres, no birth details.
    expect(sent).not.toMatch(/"lat"|"lng"|"km"|64\.15|1991|Edinburgh|07:42/);
  });

  it('asks straight from the bar on the Atlas while the lines are drawn', async () => {
    await saveRowan();
    await savePlace('Somewhere on Venus', onVenusDc());
    mockClient.setMember(true);
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.changeText(
      await screen.findByLabelText('Ask your map'),
      'Where might love find me?',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ask' }));
    await waitFor(() => expect(screen).toHavePathname('/celestial/ask-map'));
    await screen.findByLabelText("The atlas's answer");
    const [call] = askCalls();
    expect((call?.args as { question: string; mode: string }).question).toBe(
      'Where might love find me?',
    );
    expect((call?.args as { mode: string }).mode).toBe('map');
  });

  it('asks about a place you have not saved, added with search, without saving it', async () => {
    await saveRowan();
    mockClient.setMember(true);
    await renderRouter('./src/app', { initialUrl: '/celestial/ask-map' });
    await fireEvent.changeText(await screen.findByLabelText('Search for a place'), 'Lisbon');
    await fireEvent.press(await screen.findByRole('button', { name: 'Lisbon, Portugal' }));
    expect(
      await screen.findByRole('button', { name: 'Remove Lisbon, Portugal from this question' }),
    ).toBeTruthy();
    await fireEvent.changeText(
      screen.getByLabelText('Your question'),
      'What might Portugal bring up for me?',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ask' }));
    await screen.findByLabelText("The atlas's answer");
    const body = askCalls()[0]?.args as { places: { name: string }[] };
    expect(body.places.map((p) => p.name)).toEqual(['Lisbon, Portugal']);
    expect(JSON.stringify(body)).not.toMatch(/38\.7|-9\.1|"lat"|"km"/);
  });

  it('answers "where in the world" questions by default, with no saved places', async () => {
    await saveRowan();
    mockClient.setMember(true);
    await renderRouter('./src/app', { initialUrl: '/celestial/ask-map' });
    // The whole world is the default.
    expect(await screen.findByText('Across the world')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByLabelText('Your question'),
      'What location in the world may I feel intimate love with another?',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ask' }));
    await screen.findByLabelText("The atlas's answer");
    const body = askCalls()[0]?.args as {
      places: unknown[];
      worldPlaces: { name: string; lines: { band: string }[] }[];
    };
    expect(body.places).toEqual([]);
    expect(body.worldPlaces.length).toBeGreaterThan(0);
    // Only places with a line within 250 km, and never positions, distances or birth details.
    for (const p of body.worldPlaces)
      expect(p.lines.some((l) => l.band === 'strong' || l.band === 'noticeable')).toBe(true);
    // (Edinburgh can appear as a world place; the birth date and time never do.)
    expect(JSON.stringify(body)).not.toMatch(/"lat"|"lng"|"km"|1991|07:42/);
  });

  it('narrows to only your places, and then asks for one when there are none', async () => {
    await saveRowan();
    mockClient.setMember(true);
    await renderRouter('./src/app', { initialUrl: '/celestial/ask-map' });
    await fireEvent.press(await screen.findByRole('switch', { name: 'Only my places' }));
    expect(await screen.findByText(/^Only your saved places and any you add below/)).toBeTruthy();
    expect(screen.getByText('Add a place above to ask about it.')).toBeTruthy();
    expect(askCalls()).toHaveLength(0);
  });
});

describe('Ask the atlas', () => {
  it('sends only the question and the facts for that place, and shows the answer', async () => {
    await saveRowan();
    mockClient.setMember(true);
    await openAsk();
    await fireEvent.changeText(
      await screen.findByLabelText('Your question'),
      'Would this be a good place to fall in love?',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ask' }));
    expect(
      await screen.findByText(
        'Lisbon may bring warmth and connection. What would you love to share there?',
      ),
    ).toBeTruthy();

    const [call] = askCalls();
    const body = call?.args as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      'crossings',
      'lines',
      'placeName',
      'question',
      'themes',
      'timeAccuracy',
    ]);
    expect(body.question).toBe('Would this be a good place to fall in love?');
    expect(body.lines).toContainEqual(
      expect.objectContaining({ body: 'venus', angle: 'DC', band: 'strong' }),
    );
    // Never the birth details.
    const sent = JSON.stringify(body);
    expect(sent).not.toContain('1991');
    expect(sent).not.toContain('Edinburgh');
    expect(sent).not.toContain('07:42');
  });

  it('asks a suggested question in one tap, and keeps the answer as a Moment', async () => {
    await saveRowan();
    mockClient.setMember(true);
    await openAsk();
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Ask: What might this place bring up for me?' }),
    );
    await screen.findByLabelText("The atlas's answer");
    await fireEvent.press(screen.getByRole('button', { name: 'Keep as a Moment' }));
    await waitFor(() => expect(screen).toHavePathname('/moment/new'));
    expect(screen.getByLabelText('Title').props.value).toBe('Somewhere: asking the atlas');
    expect(screen.getByLabelText('What happened?').props.value).toMatch(
      /^What might this place bring up for me\?\n\nLisbon may bring/,
    );
  });

  it('is part of the membership: others are taken to the membership screen', async () => {
    await saveRowan();
    mockClient.setMember(false);
    resetKnownAccess();
    await openAsk();
    await waitFor(() => expect(screen).toHavePathname('/celestial'));
    expect(screen.queryByLabelText('Your question')).toBeNull();
    expect(askCalls()).toHaveLength(0);
  });

  it('passes on what the server says, e.g. the daily limit', async () => {
    await saveRowan();
    mockClient.setMember(true);
    mockClient.setAskAtlas(() => ({
      status: 429,
      body: { error: 'You’ve asked 20 questions today. Ask again tomorrow.' },
    }));
    await openAsk();
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Ask: What might this place bring up for me?' }),
    );
    expect(
      await screen.findByText('You’ve asked 20 questions today. Ask again tomorrow.'),
    ).toBeTruthy();
  });

  it('opens from a reading', async () => {
    await saveRowan();
    mockClient.setMember(true);
    const p = onVenusDc();
    await renderRouter('./src/app', {
      initialUrl: `/celestial/report?lat=${p.lat}&lng=${p.lng}&name=Somewhere`,
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Ask the atlas' }));
    await waitFor(() => expect(screen).toHavePathname('/celestial/ask'));
    expect(await screen.findByText('About Somewhere')).toBeTruthy();
  });
});
