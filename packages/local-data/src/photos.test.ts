import { describe, expect, it } from 'vitest';
import { LocalDatabase } from './driver';
import { MomentsRepository } from './moments';
import { PhotosRepository, type PhotoFiles } from './photos';
import { migrate } from './schema';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';

class FakeFiles implements PhotoFiles {
  stored = new Set<string>();
  offline = false;
  async upload(path: string) {
    if (this.offline) throw new Error('Network request failed');
    this.stored.add(path);
  }
  async remove(path: string) {
    if (this.offline) throw new Error('Network request failed');
    this.stored.delete(path);
  }
}

async function setup() {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  let t = Date.parse('2027-05-01T10:00:00Z');
  const deps = {
    db,
    ownerId: OWNER,
    randomBytes: testRandomBytes,
    now: () => new Date((t += 1000)),
  };
  const moments = new MomentsRepository(deps);
  const photos = new PhotosRepository(deps);
  const moment = await moments.create({ title: 'Beach' });
  const outbox = () =>
    db.all<{ table_name: string; op: string; row_id: string }>(
      "SELECT table_name, op, row_id FROM outbox WHERE table_name = 'moment_photos' ORDER BY seq",
    );
  let n = 0;
  const add = (overrides: Partial<{ momentId: string }> = {}) =>
    photos.add({
      id: `00000000-0000-7000-8000-${String(++n).padStart(12, '0')}`,
      momentId: moment.id,
      localUri: `file:///app/media/${n}.jpg`,
      width: 1600,
      height: 1200,
      bytes: 200_000,
      ...overrides,
    });
  return { db, moments, photos, moment, outbox, add, files: new FakeFiles() };
}

describe('photos on the device', () => {
  it('uploads the file before telling the server about the photo', async () => {
    const { photos, moment, outbox, add, files } = await setup();
    const p = await add();
    expect(p.objectPath).toBe(`${OWNER}/${p.id}.jpg`);
    expect(await outbox()).toEqual([]); // nothing announced while the file is only on the phone

    files.offline = true;
    expect(await photos.uploadPending(files)).toEqual({ uploaded: 0, waiting: 1 });
    expect(await outbox()).toEqual([]);

    files.offline = false;
    expect(await photos.uploadPending(files)).toEqual({ uploaded: 1, waiting: 0 });
    expect(files.stored.has(p.objectPath)).toBe(true);
    expect(await outbox()).toEqual([{ table_name: 'moment_photos', op: 'upsert', row_id: p.id }]);
    expect((await photos.listFor(moment.id))[0]).toMatchObject({ uploaded: true, position: 0 });
  });

  it('keeps photos in the order they were added, up to ten', async () => {
    const { photos, moment, add } = await setup();
    for (let i = 0; i < 10; i++) await add();
    expect((await photos.listFor(moment.id)).map((p) => p.position)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    await expect(add()).rejects.toThrow('A Moment can have up to 10 photos.');
  });

  it('removes the uploaded file of a photo the server never heard of', async () => {
    const { photos, add, files, outbox, db } = await setup();
    const p = await add();
    // Upload succeeded, but the phone went offline before the metadata synced.
    await photos.uploadPending(files);
    await db.transaction((tx) => tx.run("DELETE FROM outbox WHERE table_name = 'moment_photos'"));
    await photos.remove(p.id);
    await photos.uploadPending(files);
    expect(files.stored.size).toBe(0);
    expect(await outbox()).toEqual([]);
  });

  it('deleting a Moment deletes its photos on the phone too', async () => {
    const { photos, moments, moment, add, files } = await setup();
    await add();
    await moments.remove(moment.id);
    expect(await photos.listFor(moment.id)).toEqual([]);
    // Never uploaded, so nothing is sent and nothing is left behind.
    expect(await photos.uploadPending(files)).toEqual({ uploaded: 0, waiting: 0 });
    expect(files.stored.size).toBe(0);
  });

  it('refuses a photo for a Moment that is not there', async () => {
    const { add } = await setup();
    await expect(add({ momentId: 'nope' })).rejects.toThrow('That Moment no longer exists.');
  });
});
