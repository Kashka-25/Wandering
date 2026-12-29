import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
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

const asset = (uri: string) => ({ uri, width: 4000, height: 3000, type: 'image' });

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockFiles.clear();
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false,
    assets: [asset('content://gallery/beach.jpg'), asset('content://gallery/sunset.jpg')],
  } as never);
});

async function newMomentWithPhotos(title: string) {
  await renderRouter('./src/app', { initialUrl: '/moment/new' });
  await fireEvent.changeText(await screen.findByLabelText('Title'), title);
  await fireEvent.press(screen.getByRole('button', { name: 'Add photos' }));
}

describe('photos on Moments', () => {
  it('adds photos, keeps them on the phone, then uploads them privately', async () => {
    await newMomentWithPhotos('Beach day');
    expect(await screen.findByLabelText('Photo 1')).toBeTruthy();
    expect(screen.getByLabelText('Photo 2')).toBeTruthy();
    // The gallery is asked for images only, at most the room left on this Moment.
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: 'images',
        selectionLimit: 10,
        allowsMultipleSelection: true,
      }),
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Save Moment' }));
    expect(await screen.findByRole('button', { name: /^Moment: .*, 2 photos$/ })).toBeTruthy();

    // After the next sync the files are in the owner's private folder, as JPEG.
    await waitFor(() => expect(mockClient.stored.size).toBe(2), { timeout: 5000 });
    const uploads = mockClient.calls.filter((c) => c.method === 'storage:upload:private-media');
    for (const u of uploads) {
      const { path, contentType } = u.args as { path: string; contentType: string };
      expect(path).toMatch(/^aaaaaaaa-0000-4000-8000-000000000001\/[0-9a-f-]{36}\.jpg$/);
      expect(contentType).toBe('image/jpeg');
    }
  });

  it('refuses a photo that still carries location data after processing', async () => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [asset('content://gallery/gps-photo.jpg'), asset('content://gallery/fine.jpg')],
    } as never);
    await newMomentWithPhotos('Careful');
    expect(await screen.findByText(/1 photo was skipped/)).toBeTruthy();
    expect(screen.getByLabelText('Photo 1')).toBeTruthy();
    expect(screen.queryByLabelText('Photo 2')).toBeNull();
    // The rejected file is not left behind.
    expect([...mockFiles.keys()].filter((k) => k.includes('/media/'))).toHaveLength(1);
  });

  it('removes a picked photo before saving, and its file with it', async () => {
    await newMomentWithPhotos('Change of mind');
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove photo 2' }));
    expect(screen.queryByLabelText('Photo 2')).toBeNull();
    expect([...mockFiles.keys()].filter((k) => k.includes('/media/'))).toHaveLength(1);
  });

  it('explains a refused camera permission', async () => {
    jest
      .mocked(ImagePicker.requestCameraPermissionsAsync)
      .mockResolvedValueOnce({ granted: false, canAskAgain: false } as never);
    await renderRouter('./src/app', { initialUrl: '/moment/new' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Take a photo' }));
    expect(await screen.findByText(/camera is turned off for Wandering/)).toBeTruthy();
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('shows saved photos when the Moment is opened again, and can remove one', async () => {
    await newMomentWithPhotos('Album');
    await screen.findByLabelText('Photo 2');
    await fireEvent.press(screen.getByRole('button', { name: 'Save Moment' }));
    await fireEvent.press(await screen.findByRole('button', { name: /^Moment: Album/ }));
    expect(await screen.findByLabelText('Photo 1')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove photo 1' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByRole('button', { name: /^Moment: Album, .*, 1 photo$/ }),
    ).toBeTruthy();
  });
});
