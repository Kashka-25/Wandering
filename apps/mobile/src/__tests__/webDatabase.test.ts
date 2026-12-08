import { DestinationsRepository, SyncEngine, type SqlDriver } from '@wandering/local-data';
import { FakeSyncServer } from '@wandering/local-data/src/testing/fakeServer';
import initSqlJs from 'sql.js';
import {
  LOCAL_DATA_IS_EPHEMERAL,
  LocalStorageUnavailableError,
  openLocalDatabase,
  removeLocalData,
} from '@/data/openLocalDatabase.web';
import { sqlJsDriver } from '@/data/sqlJsDriver.web';
import { keepLocalBlob, localFileExists, readLocalBytes } from '@/lib/localFiles.web';

// Jest resolves the phone versions of platform files; the web database uses the web ones.
jest.mock('@/lib/localFiles', () => jest.requireActual('@/lib/localFiles.web'));

/**
 * The web app's data layer (ADR 0019): the real migrations and sync engine on sql.js, the same
 * WebAssembly SQLite the browser runs, with nothing kept between page loads.
 */
const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
// Node-only test helper (kept out of the app's type check, as in the other tests).
const { testRandomBytes } = jest.requireActual('@wandering/local-data/src/testing/nodeDriver') as {
  testRandomBytes: (n: number) => Uint8Array;
};

// In the browser sql.js loads its .wasm from the site; in Node it reads it from node_modules.
const nodeSqlJs = async (): Promise<SqlDriver> => sqlJsDriver(new (await initSqlJs()).Database());

/** One page load: a fresh database and its sync engine, talking to the same server. */
async function pageLoad(server: FakeSyncServer) {
  const db = await openLocalDatabase(OWNER, nodeSqlJs);
  const places = new DestinationsRepository({ db, ownerId: OWNER, randomBytes: testRandomBytes });
  const sync = new SyncEngine({ db, transport: server, ownerId: OWNER, pullOverlapMs: 0 });
  return { db, places, sync };
}

describe('web database', () => {
  it('keeps nothing between page loads', () => {
    expect(LOCAL_DATA_IS_EPHEMERAL).toBe(true);
  });

  it('adds a place, sends it, and gets it back after a reload', async () => {
    const server = new FakeSyncServer();
    const first = await pageLoad(server);
    const lisbon = await first.places.create({
      name: 'Lisbon',
      location: { lat: 38.7223, lng: -9.1393 },
    });
    expect((await first.sync.status()).pending).toBe(1);
    await first.sync.sync();
    expect((await first.sync.status()).pending).toBe(0);
    expect(server.rows.get(lisbon.id)).toMatchObject({ name: 'Lisbon' });
    await first.db.close();

    // Reload: the tab's database starts empty and the first sync downloads everything again.
    const second = await pageLoad(server);
    expect(await second.places.list()).toEqual([]);
    await second.sync.sync();
    expect((await second.places.list()).map((p) => p.name)).toEqual(['Lisbon']);
    await second.db.close();
  });

  it('says plainly when the browser cannot run the database', async () => {
    const broken = () => Promise.reject(new Error('no WebAssembly'));
    await expect(openLocalDatabase(OWNER, broken)).rejects.toBeInstanceOf(
      LocalStorageUnavailableError,
    );
  });
});

describe('web files (photos picked in the tab)', () => {
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  let n = 0;
  beforeAll(() => {
    URL.createObjectURL = jest.fn(() => `blob:test/${++n}`);
    URL.revokeObjectURL = jest.fn();
  });
  afterAll(() => {
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
  });

  it('keeps photos in memory only, and releases them on sign-out', async () => {
    const uri = keepLocalBlob(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])]));
    expect(localFileExists(uri)).toBe(true);
    expect(Array.from(await readLocalBytes(uri))).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    await removeLocalData(OWNER);
    expect(localFileExists(uri)).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(uri);
    await expect(readLocalBytes(uri)).rejects.toThrow();
  });
});
