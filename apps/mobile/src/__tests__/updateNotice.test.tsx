import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { newerRelease, UpdateNotice } from '@/features/beta/UpdateNotice';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));

const release = {
  version_code: 99,
  version: '0.9.0',
  url: 'https://example.test/Wandering.apk',
  notes: 'Folding Social panel',
};

beforeEach(() => {
  mockStore.clear();
  jest.replaceProperty(Platform, 'OS', 'android');
});
afterEach(() => jest.restoreAllMocks());

describe('the update notice', () => {
  it('knows when the server has something newer', async () => {
    const client = createFakeSupabase(makeSession());
    expect(await newerRelease(client as never, 2)).toBeNull(); // nothing published
    client.tables.app_releases = release;
    expect(await newerRelease(client as never, 2)).toMatchObject({ version: '0.9.0' });
    expect(await newerRelease(client as never, 99)).toBeNull(); // already up to date
    client.tables.app_releases = { ...release, url: 'http://insecure.test/x.apk' };
    expect(await newerRelease(client as never, 2)).toBeNull(); // only https links
  });

  it('offers the update, opens the download, and stays quiet after Later', async () => {
    const client = createFakeSupabase(makeSession());
    client.tables.app_releases = release;
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { unmount } = await render(<UpdateNotice client={client as never} />);
    expect(await screen.findByText('A new version of Wandering is ready')).toBeTruthy();
    expect(screen.getByText('Version 0.9.0: Folding Social panel')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Update' }));
    expect(open).toHaveBeenCalledWith('https://example.test/Wandering.apk');
    unmount();

    await render(<UpdateNotice client={client as never} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Later' }));
    await waitFor(() => expect(mockStore.get('wandering.update.dismissed')).toBe('99'));
    await render(<UpdateNotice client={client as never} />);
    await waitFor(() =>
      expect(screen.queryByText('A new version of Wandering is ready')).toBeNull(),
    );
  });
});
