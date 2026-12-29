import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import * as ImagePicker from 'expo-image-picker';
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

// --- A tiny in-memory file system standing in for expo-file-system -------------------------
const mockFiles = new Map<string, Uint8Array>();
jest.mock('expo-file-system', () => {
  const join = (...parts: unknown[]) =>
    parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(...parts);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    async bytes() {
      const b = mockFiles.get(this.uri);
      if (!b) throw new Error('no such file');
      return b;
    }
    delete() {
      mockFiles.delete(this.uri);
    }
    async move(dest: File) {
      mockFiles.set(dest.uri, mockFiles.get(this.uri)!);
      mockFiles.delete(this.uri);
      this.uri = dest.uri;
    }
    static async downloadFileAsync(_url: string, dest: File) {
      mockFiles.set(dest.uri, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
      return dest;
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(...parts);
    }
    exists = true;
    create() {}
  }
  return { File, Directory, Paths: { document: 'file:///doc', cache: 'file:///cache' } };
});

// Clean JPEG bytes, and bytes that still carry an EXIF block (as if re-encoding had failed to strip it).
const mockClean = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0, 4, 0x4a, 0x46, 0xff, 0xda, 0, 2, 0xff, 0xd9,
]);
const mockWithExif = new Uint8Array([
  0xff,
  0xd8,
  0xff,
  0xe1,
  0,
  8,
  ...Array.from('Exif\0\0', (c) => c.charCodeAt(0)),
  0xff,
  0xda,
  0,
  2,
  0xff,
  0xd9,
]);
let mockSaved = 0;
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => {
      const ctx: { resize: () => unknown; renderAsync: () => Promise<unknown> } = {
        resize: jest.fn(() => ctx),
        renderAsync: async () => ({
          saveAsync: async () => {
            const out = `file:///cache/manip-${++mockSaved}.jpg`;
            mockFiles.set(out, uri.includes('gps') ? mockWithExif : mockClean);
            return { uri: out, width: 2048, height: 1536 };
          },
        }),
      };
      return ctx;
    },
  },
}));

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
}));

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockFiles.clear();
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'content://gallery/me.jpg', width: 3000, height: 3000, type: 'image' }],
  } as never);
});

describe('profile photo', () => {
  it('adds a cropped photo, shows it, and keeps no copy on the phone', async () => {
    await renderRouter('./src/app', { initialUrl: '/profile' });
    expect(await screen.findByLabelText('No profile photo')).toBeTruthy();
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit profile' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add a photo' }));

    expect(await screen.findByText('Photo updated.')).toBeTruthy();
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [1, 1], mediaTypes: 'images' }),
    );
    const upload = mockClient.calls.find((c) => c.method === 'storage:upload:avatars');
    expect(upload?.args).toEqual({
      path: 'aaaaaaaa-0000-4000-8000-000000000001/avatar.jpg',
      contentType: 'image/jpeg',
    });
    expect(mockClient.tables.profiles.avatar_updated_at).not.toBeNull();
    expect(await screen.findByLabelText('Your profile photo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change photo' })).toBeTruthy();
    // The processed file was deleted once uploaded.
    expect([...mockFiles.keys()].filter((k) => k.includes('/media/'))).toEqual([]);
  });

  it('refuses a photo that still carries location data', async () => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'content://gallery/gps-me.jpg', width: 3000, height: 3000, type: 'image' }],
    } as never);
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit profile' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add a photo' }));
    expect(await screen.findByText(/could not be prepared safely/)).toBeTruthy();
    expect(mockClient.calls.some((c) => c.method === 'storage:upload:avatars')).toBe(false);
  });

  it('removes the photo', async () => {
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit profile' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add a photo' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove photo' }));
    expect(await screen.findByText('Photo removed.')).toBeTruthy();
    expect(mockClient.stored.size).toBe(0);
    expect(mockClient.tables.profiles.avatar_updated_at).toBeNull();
    expect(await screen.findByLabelText('No profile photo')).toBeTruthy();
  });
});
