import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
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

const mockSaveExport = jest.fn(async (...args: [name: string, json: string]) => void args);
jest.mock('@/features/privacy/saveExport', () => ({
  saveExport: (name: string, json: string) => mockSaveExport(name, json),
}));

/** Answers the next native confirmation dialog by pressing the button with this label. */
function answerAlert(label: string) {
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === label)?.onPress?.();
  });
}

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockSaveExport.mockClear();
});

describe('privacy & data', () => {
  it('is reached from the profile', async () => {
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Privacy & data' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open privacy & data' }));
    expect(screen).toHavePathname('/privacy');
  });

  it('shows the server’s privacy-first defaults, with location features fixed to off', async () => {
    await renderRouter('./src/app', { initialUrl: '/privacy' });
    // Automatic journeys are off until chosen (and explained) on this phone.
    expect(
      (await screen.findByRole('switch', { name: 'Notice my journeys automatically' })).props
        .accessibilityState,
    ).toMatchObject({ checked: false });
    // Nearby friends is off until chosen, and its radius appears only once it's on.
    expect(screen.getAllByRole('radio', { name: 'Off' })[0]!.props.accessibilityState.checked).toBe(
      true,
    );
    expect(screen.queryByText('Nearby means within')).toBeNull();
    expect(screen.getByRole('radio', { name: '1 year' }).props.accessibilityState.checked).toBe(
      true,
    );
    // The only location switch is automatic journeys, which explains itself before anything is asked.
    expect(screen.getAllByRole('switch')).toHaveLength(1);
  });

  it('saves a change on the server', async () => {
    await renderRouter('./src/app', { initialUrl: '/privacy' });
    await fireEvent.press(await screen.findByRole('radio', { name: 'Nobody' }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(mockClient.tables.user_settings.friend_requests_from).toBe('nobody');
    expect(screen.getByRole('radio', { name: 'Nobody' }).props.accessibilityState.checked).toBe(
      true,
    );
  });

  it('puts the old value back and says so when a save fails', async () => {
    mockClient.failSettingsWrites(true);
    await renderRouter('./src/app', { initialUrl: '/privacy' });
    await fireEvent.press(await screen.findByRole('radio', { name: '8 hours' }));
    expect(await screen.findByText(/could not be saved/)).toBeTruthy();
    expect(screen.getByRole('radio', { name: '1 hour' }).props.accessibilityState.checked).toBe(
      true,
    );
  });

  it('exports the account as a dated JSON file', async () => {
    await renderRouter('./src/app', { initialUrl: '/privacy' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Export my data' }));
    await waitFor(() => expect(mockSaveExport).toHaveBeenCalledTimes(1));
    const [name, json] = mockSaveExport.mock.calls[0]!;
    expect(name).toMatch(/^wandering-export-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(json)).toMatchObject({ format: 'wandering-export', version: 1 });
    expect(await screen.findByText(/^Export ready/)).toBeTruthy();
  });

  it('schedules deletion only after confirmation, and can cancel it', async () => {
    await renderRouter('./src/app', { initialUrl: '/privacy' });

    answerAlert('Cancel');
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete my account' }));
    expect(mockClient.calls.some((c) => c.args === 'request_account_deletion')).toBe(false);

    answerAlert('Schedule deletion');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
    expect(await screen.findByText(/Your account will be deleted on/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel deletion' }));
    expect(await screen.findByText('Deletion cancelled. Your account is staying.')).toBeTruthy();
    expect(mockClient.tables.account_deletion_requests).toBeNull();
  });
});
