import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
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

/** SecureStore, remembered within a test (the backup switch is kept there). */
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockDb.current = null;
  mockStore.clear();
});

function answerAlert(label: string) {
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === label)?.onPress?.();
  });
}

async function deps() {
  const { openLocalDatabase, randomBytes } = jest.requireMock('@/data/openLocalDatabase') as {
    openLocalDatabase: () => Promise<never>;
    randomBytes: (n: number) => Uint8Array;
  };
  return { db: await openLocalDatabase(), ownerId: makeSession().user.id, randomBytes };
}
const localChart = async () =>
  new (jest.requireActual('@wandering/local-data').BirthChartsRepository)(await deps()).mine();

async function saveRowanLocally() {
  const { BirthChartsRepository } = jest.requireActual('@wandering/local-data');
  await new BirthChartsRepository(await deps()).save(rowanBirthInput());
}

const backupCalls = () =>
  mockClient.calls.filter((c) => c.method.endsWith(':birth_charts')).map((c) => c.method);

describe('Back up privately', () => {
  it('is off unless switched on: saving sends nothing', async () => {
    await saveRowanLocally();
    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    expect(await screen.findByText('Edinburgh, Scotland')).toBeTruthy();
    expect(
      screen.getByRole('switch', { name: 'Back up privately' }).props.accessibilityState,
    ).toMatchObject({ checked: false });
    await fireEvent.press(screen.getByRole('button', { name: 'Save birth details' }));
    expect(await screen.findByText('Saved on this phone.')).toBeTruthy();
    expect(backupCalls()).toEqual([]);
    expect(mockClient.tables.birth_charts).toBeNull();
  });

  it('switched on, keeps an owner-only copy and updates it on save; switched off, deletes it', async () => {
    await saveRowanLocally();
    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    await fireEvent.press(await screen.findByRole('switch', { name: 'Back up privately' }));
    expect(await screen.findByText('Backed up privately. Only you can read it.')).toBeTruthy();
    expect(mockClient.tables.birth_charts).toMatchObject({
      birth_date: '1991-03-12',
      birth_time: '07:42',
      place_name: 'Edinburgh, Scotland',
      utc_instant: '1991-03-12T07:42:00.000Z',
    });
    // The row never names its owner: the server fills that in from the signed-in user.
    expect(mockClient.tables.birth_charts).not.toHaveProperty('owner_id');

    await fireEvent.press(screen.getByRole('button', { name: 'Save birth details' }));
    expect(await screen.findByText('Saved on this phone and in your private backup.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('switch', { name: 'Back up privately' }));
    expect(
      await screen.findByText('Your private backup was deleted. Your details stay on this phone.'),
    ).toBeTruthy();
    expect(mockClient.tables.birth_charts).toBeNull();
    expect(backupCalls()).toEqual([
      'upsert:birth_charts',
      'upsert:birth_charts',
      'delete:birth_charts',
    ]);
    expect(await localChart()).not.toBeNull();
  });

  it('offers to restore the backup on a new phone', async () => {
    mockClient.tables.birth_charts = {
      birth_date: '1991-03-12',
      birth_time: '07:42',
      time_accuracy: 'exact',
      window_start: null,
      window_end: null,
      place_name: 'Edinburgh, Scotland',
      lat: 55.9533,
      lng: -3.1883,
      tz_name: 'Europe/London',
      utc_offset_seconds: 0,
      offset_overridden: false,
      utc_instant: '1991-03-12T07:42:00+00:00',
      engine_version: 'astronomy-engine, tz 2026f',
    };
    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    expect(
      await screen.findByText('A private backup of your birth details was found.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Restore my birth details' }));
    expect(await screen.findByText('Restored from your private backup.')).toBeTruthy();
    expect(screen.getByText('Edinburgh, Scotland')).toBeTruthy();
    expect(await localChart()).toMatchObject({
      placeName: 'Edinburgh, Scotland',
      utcInstant: '1991-03-12T07:42:00.000Z',
    });
    expect(
      screen.getByRole('switch', { name: 'Back up privately' }).props.accessibilityState,
    ).toMatchObject({ checked: true });
  });

  it('deleting the birth details deletes the backup too', async () => {
    await saveRowanLocally();
    await renderRouter('./src/app', { initialUrl: '/celestial/birth' });
    await fireEvent.press(await screen.findByRole('switch', { name: 'Back up privately' }));
    await screen.findByText('Backed up privately. Only you can read it.');
    answerAlert('Delete');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my birth details' }));
    expect(await screen.findByText('Your birth details were deleted.')).toBeTruthy();
    expect(mockClient.tables.birth_charts).toBeNull();
    expect(await localChart()).toBeNull();
  });
});
