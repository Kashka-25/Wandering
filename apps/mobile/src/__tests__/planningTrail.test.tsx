import type { Expedition } from '@wandering/local-data';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { passportStamps } from '@/features/expeditions/passport';
import {
  planningTrail,
  stepAfter,
  tripDays,
  tripStats,
} from '@/features/expeditions/planningTrail';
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

const base: Expedition = {
  id: 'x1',
  ownerId: 'me',
  title: 'India, Bali, home',
  description: null,
  regionName: null,
  startDate: null,
  endDate: null,
  budget: null,
  intention: null,
  prepNotes: null,
  status: 'planning',
  itinerary: [],
  checklist: [],
  companions: [],
  bookings: [],
  chartedOn: null,
  completedOn: null,
  createdAt: '2026-11-18T00:00:00Z',
  updatedAt: '2026-11-18T00:00:00Z',
  syncState: 'synced',
};

describe('the planning trail (ADR 0021)', () => {
  it('ticks each step off from what the expedition holds', () => {
    expect(planningTrail(base)).toMatchObject({ doneCount: 0, next: 'dream', complete: false });
    const x: Expedition = {
      ...base,
      intention: 'Slow days in Bali, home for Christmas.',
      itinerary: [{ destinationId: 'p1' }],
      startDate: '2026-12-11',
      endDate: '2026-12-22',
      bookings: [
        { id: 'b1', kind: 'flight', status: 'booked', title: 'Out' },
        { id: 'b2', kind: 'flight', status: 'to_book', title: 'Home' },
        { id: 'b3', kind: 'stay', status: 'cancelled', title: 'Old' },
      ],
      checklist: [{ id: 'c1', label: 'Passport', done: true }],
    };
    const t = planningTrail(x);
    expect(t.doneCount).toBe(4);
    expect(t.next).toBe('bookings');
    expect(t.steps.find((s) => s.step === 'bookings')?.summary).toBe('1 of 2 booked');
    expect(t.steps.find((s) => s.step === 'dates')?.summary).toBe('12 days');

    const booked = {
      ...x,
      bookings: x.bookings.map((b) =>
        b.status === 'to_book' ? { ...b, status: 'booked' as const } : b,
      ),
    };
    expect(planningTrail(booked).complete).toBe(true);
  });

  it('counts days, distance and bookings for a stamp', () => {
    expect(tripDays({ startDate: '2026-12-11', endDate: '2026-12-11' })).toBe(1);
    expect(tripDays({ startDate: '2026-12-11', endDate: null })).toBeNull();
    expect(stepAfter('dates')).toBe('bookings');
    expect(stepAfter('ready')).toBeNull();
    const place = (id: string, lat: number, lng: number) =>
      ({ id, location: { lat, lng } }) as never;
    const stats = tripStats(
      {
        ...base,
        itinerary: [{ destinationId: 'lis' }, { destinationId: 'opo' }],
        startDate: '2027-05-01',
        endDate: '2027-05-14',
        bookings: [{ id: 'b', kind: 'train', status: 'booked', title: 'North' }],
      },
      [place('lis', 38.72, -9.14), place('opo', 41.15, -8.61)],
    );
    expect(stats).toMatchObject({ stops: 2, days: 14, booked: 1 });
    expect(stats.km).toBeGreaterThan(270);
    expect(stats.km).toBeLessThan(280);
  });

  it('keeps every stamp in the passport, newest first', () => {
    const stamps = passportStamps([
      { ...base, id: 'a', title: 'Portugal', chartedOn: '2027-03-01', completedOn: '2027-05-15' },
      { ...base, id: 'b', title: 'Bali', chartedOn: '2026-11-18' },
      { ...base, id: 'c', title: 'Someday' },
    ]);
    expect(stamps.map((s) => `${s.title} ${s.kind}`)).toEqual([
      'Portugal completed',
      'Portugal charted',
      'Bali charted',
    ]);
  });
});

describe('charting an expedition, step by step', () => {
  it('walks the five steps, presses the Charted stamp and keeps it in the passport', async () => {
    // A wishlist place to gather.
    await renderRouter('./src/app', { initialUrl: '/place/new?lat=-8.5&lng=115.26&name=Ubud' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Save place' }));
    await waitFor(() => expect(screen).toHavePathname('/atlas'));
    await fireEvent.press(screen.getByLabelText(/^Plan, tab/));

    await fireEvent.press(await screen.findByRole('button', { name: 'Plan an expedition' }));
    expect(await screen.findByText('Where to next?')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Bali, slowly');
    await fireEvent.press(screen.getByRole('button', { name: 'Start planning' }));

    // 1. The dream.
    expect(await screen.findByText('What is this trip about?')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByLabelText('Why are you going?'),
      'Rice fields and rest.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    // 2. Places, from the atlas.
    expect(await screen.findByText('Where will you go?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add Ubud' }));
    expect(await screen.findByLabelText('Stop 1: Ubud')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    // 3. Dates.
    expect(await screen.findByText('When are you going?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Leaving: not set' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Today' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Back: not set' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getAllByRole('button', { name: / 1 [A-Z][a-z]+ \d{4}$/ })[0]!);
    expect(await screen.findByText(/days of wandering$/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    // 4. Getting there: one booking, booked, added by hand.
    expect(await screen.findByText('How are you getting there?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add one by hand' }));
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Melbourne → Denpasar');
    await fireEvent.press(screen.getByRole('radio', { name: 'Booked' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(
      await screen.findByRole('button', { name: 'Melbourne → Denpasar, Booked. Open' }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    // 5. Ready to go: a suggestion, ticked.
    expect(await screen.findByText('What do you need before you leave?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add Passport to the list' }));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Passport' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));

    // Every step done: the stamp is pressed.
    expect(await screen.findByText('is charted and ready for the road.')).toBeTruthy();
    expect(
      screen.getByRole('image', { name: /^Stamp: expedition charted, Bali, slowly/ }),
    ).toBeTruthy();
    expect(screen.getByText('1 stop')).toBeTruthy();
    expect(screen.getByText('1 booked')).toBeTruthy();

    // It's kept in the passport.
    await fireEvent.press(screen.getByRole('button', { name: 'Open my passport' }));
    expect(
      await screen.findByRole('button', { name: 'Bali, slowly, expedition charted. Open' }),
    ).toBeTruthy();
    expect(screen.getByText(/^1 stamp:/)).toBeTruthy();
  });

  it('shows the next step on the trail, and lets a step be skipped', async () => {
    await renderRouter('./src/app', { initialUrl: '/expedition/new' });
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'Weekend away');
    await fireEvent.press(screen.getByRole('button', { name: 'Start planning' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByText('When are you going?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));

    expect(await screen.findByText('0 of 5 charted')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'The dream, next' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Next: say why you’re going' }));
    expect(await screen.findByText('What is this trip about?')).toBeTruthy();
  });
});
