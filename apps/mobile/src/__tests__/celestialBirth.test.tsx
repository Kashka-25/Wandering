import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
import {
  celestialEnabled,
  checkBirth,
  emptyForm,
  type BirthForm,
} from '@/features/celestial/birthDetails';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;
jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

/** One database per test, so it can be read after the screen saves. */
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

type Db = { all: <T>(sql: string) => Promise<T[]> };
const rows = () =>
  (mockDb.current as Db).all<Record<string, unknown>>('SELECT * FROM birth_charts');

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockDb.current = null;
});

function answerAlert(label: string) {
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === label)?.onPress?.();
  });
}

async function chooseLisbon() {
  await fireEvent.changeText(await screen.findByLabelText('Search for a place'), 'Lisbon');
  await fireEvent.press(await screen.findByRole('button', { name: 'Lisbon, Portugal' }));
}

/** 15 July 1990, from the calendar: the year chooser, then back through the months. */
async function chooseDate() {
  await fireEvent.press(screen.getByRole('button', { name: /^Date of birth/ }));
  await fireEvent.press(screen.getByRole('button', { name: /choose a year$/ }));
  for (let i = 0; i < 5 && !screen.queryByRole('button', { name: '1990' }); i++) {
    await fireEvent.press(screen.getByRole('button', { name: 'Earlier years' }));
  }
  await fireEvent.press(screen.getByRole('button', { name: '1990' }));
  // The calendar opens on this month, so July is ahead of it in the first half of the year.
  const toward = new Date().getMonth() < 6 ? 'Next month' : 'Previous month';
  for (let i = 0; i < 12 && !screen.queryByText('July 1990'); i++) {
    await fireEvent.press(screen.getByRole('button', { name: toward }));
  }
  await fireEvent.press(screen.getByRole('button', { name: 'Sunday 15 July 1990' }));
}

describe('Celestial Atlas birth details', () => {
  it('turns a local birth time into UTC, shows the working, and saves it on this phone only', async () => {
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Celestial Atlas' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open the Celestial Atlas' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Birth details' }));
    expect(await screen.findByText('Your birth details')).toBeTruthy();

    await chooseLisbon();
    await chooseDate();
    // Every minute can be chosen, as on a birth certificate.
    await fireEvent.press(screen.getByRole('button', { name: /^Time:/ }));
    await fireEvent.press(screen.getByRole('radio', { name: '14 hours' }));
    await fireEvent.press(screen.getByRole('radio', { name: '7 minutes' }));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Done' }).at(-1)!);

    // Lisbon was on summer time (WEST, UTC+1) in July 1990.
    expect(
      screen.getByText('14:07 local time (WEST, UTC+01:00) is 13:07 UTC on Sunday 15 July 1990.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save birth details' }));
    expect(await screen.findByText('Saved on this phone.')).toBeTruthy();

    const [row] = await rows();
    expect(row).toMatchObject({
      birth_date: '1990-07-15',
      birth_time: '14:07',
      time_accuracy: 'exact',
      place_name: 'Lisbon, Portugal',
      tz_name: 'Europe/Lisbon',
      utc_offset_seconds: 3600,
      utc_instant: '1990-07-15T13:07:00.000Z',
    });
    // Nothing about the birth went to the server: only the place search.
    expect(mockClient.calls.map((c) => c.method)).not.toContain('rpc:push_changes');
    expect(JSON.stringify(mockClient.calls)).not.toContain('1990-07-15');
    const outbox = await (mockDb.current as Db).all('SELECT * FROM outbox');
    expect(outbox).toHaveLength(0);
  });

  it('saves a date and place without a time, and draws no lines', async () => {
    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    await chooseLisbon();
    await chooseDate();
    await fireEvent.press(screen.getByRole('radio', { name: 'I don’t know it yet' }));
    expect(
      screen.getByText(/the lines could be anywhere on Earth, so none are drawn/),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved on this phone.');
    expect((await rows())[0]).toMatchObject({
      time_accuracy: 'unknown',
      birth_time: null,
      utc_instant: null,
    });
  });

  it('lets the person set the offset themselves', async () => {
    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    await chooseLisbon();
    await chooseDate();
    await fireEvent.press(screen.getByRole('button', { name: /^Time:/ }));
    await fireEvent.press(screen.getByRole('radio', { name: '14 hours' }));
    await fireEvent.press(screen.getByRole('radio', { name: '0 minutes' }));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Done' }).at(-1)!);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'The offset was different' }));
    await fireEvent.changeText(screen.getByLabelText('Offset from UTC'), 'twelve');
    expect(screen.getByText('Type the offset from UTC, like +10:00 or −05:30.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Offset from UTC'), '+2');
    expect(
      screen.getByText(
        '14:00 local time (your offset, UTC+02:00) is 12:00 UTC on Sunday 15 July 1990.',
      ),
    ).toBeTruthy();
  });

  it('reopens what was saved, and deletes it for good', async () => {
    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    await chooseLisbon();
    await chooseDate();
    await fireEvent.press(screen.getByRole('radio', { name: 'I don’t know it yet' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved on this phone.');

    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    expect(await screen.findByText('Lisbon, Portugal')).toBeTruthy();
    answerAlert('Delete');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my birth details' }));
    expect(await screen.findByText('Your birth details were deleted.')).toBeTruthy();
    expect(await rows()).toHaveLength(0);
  });
});

describe('checking a birth time', () => {
  const sydney: BirthForm = {
    ...emptyForm,
    place: { name: 'Sydney, Australia', lat: -33.8688, lng: 151.2093 },
  };

  it('asks which one when the clocks went back', () => {
    const c = checkBirth({ ...sydney, date: '2023-04-02', time: '02:30' });
    expect(c).toMatchObject({
      status: 'ambiguous',
      options: [
        { fold: 'earlier', label: 'The first 02:30 (AEDT, UTC+11:00)' },
        { fold: 'later', label: 'The second 02:30 (AEST, UTC+10:00)' },
      ],
    });
    const later = checkBirth({ ...sydney, date: '2023-04-02', time: '02:30', fold: 'later' });
    expect(later.status === 'ready' && later.input.utcInstant).toBe('2023-04-01T16:30:00.000Z');
  });

  it('says when the clock time never happened', () => {
    const c = checkBirth({ ...sydney, date: '2023-10-01', time: '02:30' });
    expect(c.status).toBe('problem');
    expect(c.status === 'problem' && c.message).toMatch(/didn’t happen there/);
  });

  it('names local mean time before standard time', () => {
    const c = checkBirth({ ...sydney, date: '1890-01-01', time: '12:00' });
    expect(c.status === 'ready' && c.explanation).toBe(
      '12:00 local time (local mean time, UTC+10:04:52) is 01:55 UTC on Wednesday 1 January 1890.',
    );
  });

  it('works out the middle of a time window', () => {
    const c = checkBirth({
      ...sydney,
      date: '1990-01-15',
      accuracy: 'window',
      windowStart: '06:00',
      windowEnd: '09:00',
    });
    expect(c.status === 'ready' && c.input.utcInstant).toBe('1990-01-14T20:30:00.000Z');
    expect(c.status === 'ready' && c.explanation).toBe(
      'Between 06:00 and 09:00 local time (AEDT, UTC+11:00) is 19:00–22:00 UTC on Sunday 14 January 1990.',
    );
  });

  it('is in every build unless a build leaves it out', () => {
    try {
      delete process.env.EXPO_PUBLIC_CELESTIAL;
      expect(celestialEnabled()).toBe(true);
      process.env.EXPO_PUBLIC_CELESTIAL = '0';
      expect(celestialEnabled()).toBe(false);
    } finally {
      delete process.env.EXPO_PUBLIC_CELESTIAL;
    }
  });
});
