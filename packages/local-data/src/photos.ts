import type { Tx } from './driver';
import { ValidationError, type RepositoryDeps, type SyncState } from './destinations';
import { enqueue } from './outbox';
import type { SyncTableSpec } from './sync';

export const PHOTOS_TABLE = 'moment_photos';
export const PHOTO_BUCKET = 'private-media';
export const MAX_PHOTOS_PER_MOMENT = 10;

/**
 * A photo on a Moment. The file is re-encoded on the phone (no EXIF or GPS), kept in the app's
 * private folder, uploaded to the owner's private folder, and only then announced to the server.
 */
export interface Photo {
  id: string;
  ownerId: string;
  momentId: string;
  objectPath: string;
  width: number;
  height: number;
  bytes: number;
  position: number;
  /** The file on this phone, when there is one (taken here, or downloaded once). */
  localUri: string | null;
  uploaded: boolean;
  syncState: SyncState;
}

interface PhotoRow {
  id: string;
  owner_id: string;
  moment_id: string;
  object_path: string;
  width: number;
  height: number;
  bytes: number;
  position: number;
  local_uri: string | null;
  upload_state: 'local' | 'uploaded';
  created_at: string;
  local_updated_at: string;
  server_updated_at: string | null;
  deleted_at: string | null;
  sync_state: SyncState;
}

const rowToPhoto = (r: PhotoRow): Photo => ({
  id: r.id,
  ownerId: r.owner_id,
  momentId: r.moment_id,
  objectPath: r.object_path,
  width: r.width,
  height: r.height,
  bytes: r.bytes,
  position: r.position,
  localUri: r.local_uri,
  uploaded: r.upload_state === 'uploaded',
  syncState: r.sync_state,
});

const toPayload = (r: PhotoRow) => ({
  id: r.id,
  moment_id: r.moment_id,
  object_path: r.object_path,
  width: r.width,
  height: r.height,
  bytes: r.bytes,
  position: r.position,
});

/** Where the file lives in the owner's private folder. The server checks the same shape. */
export const photoObjectPath = (ownerId: string, id: string) => `${ownerId}/${id}.jpg`;

/** Network side of photo files (Supabase Storage in the app, a fake in tests). */
export interface PhotoFiles {
  /** Uploads the file. Treat "already there" as success (a retry after a lost reply). */
  upload(objectPath: string, localUri: string): Promise<void>;
  remove(objectPath: string): Promise<void>;
}

export class PhotosRepository {
  constructor(private readonly deps: RepositoryDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  async listFor(momentId: string): Promise<Photo[]> {
    return (
      await this.deps.db.all<PhotoRow>(
        'SELECT * FROM moment_photos WHERE moment_id = ? AND owner_id = ? AND deleted_at IS NULL ORDER BY position, id',
        [momentId, this.deps.ownerId],
      )
    ).map(rowToPhoto);
  }

  /** How many live photos each Moment has (for lists). */
  async counts(): Promise<Map<string, number>> {
    const rows = await this.deps.db.all<{ moment_id: string; n: number }>(
      'SELECT moment_id, count(*) AS n FROM moment_photos WHERE owner_id = ? AND deleted_at IS NULL GROUP BY moment_id',
      [this.deps.ownerId],
    );
    return new Map(rows.map((r) => [r.moment_id, Number(r.n)]));
  }

  /**
   * Records a processed photo already saved in the app's folder. Nothing is sent yet: the file is
   * uploaded first (see uploadPending), and only then is the photo announced to the server.
   */
  async add(input: {
    id: string;
    momentId: string;
    localUri: string;
    width: number;
    height: number;
    bytes: number;
  }): Promise<Photo> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const moment = await tx.first<{ id: string }>(
        'SELECT id FROM moments WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
        [input.momentId, this.deps.ownerId],
      );
      if (!moment) throw new ValidationError('That Moment no longer exists.');
      const existing = await tx.first<{ n: number; maxpos: number | null }>(
        'SELECT count(*) AS n, max(position) AS maxpos FROM moment_photos WHERE moment_id = ? AND deleted_at IS NULL',
        [input.momentId],
      );
      if (Number(existing?.n ?? 0) >= MAX_PHOTOS_PER_MOMENT)
        throw new ValidationError(`A Moment can have up to ${MAX_PHOTOS_PER_MOMENT} photos.`);
      const position =
        existing?.maxpos === null || existing?.maxpos === undefined
          ? 0
          : Number(existing.maxpos) + 1;
      const row: PhotoRow = {
        id: input.id,
        owner_id: this.deps.ownerId,
        moment_id: input.momentId,
        object_path: photoObjectPath(this.deps.ownerId, input.id),
        width: input.width,
        height: input.height,
        bytes: input.bytes,
        position,
        local_uri: input.localUri,
        upload_state: 'local',
        created_at: ts,
        local_updated_at: ts,
        server_updated_at: null,
        deleted_at: null,
        sync_state: 'pending',
      };
      await tx.run(
        `INSERT INTO moment_photos (id, owner_id, moment_id, object_path, width, height, bytes, position, local_uri,
           upload_state, created_at, local_updated_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'local', ?, ?, 'pending')`,
        [
          row.id,
          row.owner_id,
          row.moment_id,
          row.object_path,
          row.width,
          row.height,
          row.bytes,
          row.position,
          row.local_uri,
          ts,
          ts,
        ],
      );
      return rowToPhoto(row);
    });
  }

  /** Removes a photo. The server removes its file; a file it never heard of is removed here. */
  async remove(id: string): Promise<void> {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      await tx.run(
        "UPDATE moment_photos SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
        [ts, ts, id],
      );
      if (row.server_updated_at !== null) {
        await enqueue(tx, {
          table: PHOTOS_TABLE,
          rowId: id,
          op: 'delete',
          payload: { id },
          now: ts,
        });
      }
      // Otherwise uploadPending tidies up: it removes an uploaded file and then forgets the row.
    });
  }

  /** Remembers where a downloaded copy of the file is kept on this phone. */
  async setLocalUri(id: string, localUri: string): Promise<void> {
    await this.deps.db.transaction((tx) =>
      tx.run('UPDATE moment_photos SET local_uri = ? WHERE id = ? AND owner_id = ?', [
        localUri,
        id,
        this.deps.ownerId,
      ]),
    );
  }

  /**
   * Uploads waiting files, then queues their metadata for sync. Runs before each sync.
   * Photos removed before the server heard of them are tidied away here. Returns what still waits.
   */
  async uploadPending(files: PhotoFiles): Promise<{ uploaded: number; waiting: number }> {
    const rows = await this.deps.db.all<PhotoRow>(
      `SELECT * FROM moment_photos WHERE owner_id = ? AND server_updated_at IS NULL
         AND (upload_state = 'local' OR deleted_at IS NOT NULL) ORDER BY created_at`,
      [this.deps.ownerId],
    );
    let uploaded = 0;
    let waiting = 0;
    for (const r of rows) {
      try {
        if (r.deleted_at !== null) {
          // Never announced to the server: remove any uploaded file, then forget it.
          if (r.upload_state === 'uploaded') await files.remove(r.object_path);
          await this.deps.db.transaction(async (tx) => {
            await tx.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ?', [
              PHOTOS_TABLE,
              r.id,
            ]);
            await tx.run('DELETE FROM moment_photos WHERE id = ?', [r.id]);
          });
          continue;
        }
        if (!r.local_uri) {
          waiting++;
          continue;
        }
        await files.upload(r.object_path, r.local_uri);
        const ts = this.now().toISOString();
        await this.deps.db.transaction(async (tx) => {
          const still = await tx.first<PhotoRow>('SELECT * FROM moment_photos WHERE id = ?', [
            r.id,
          ]);
          if (!still) return;
          await tx.run("UPDATE moment_photos SET upload_state = 'uploaded' WHERE id = ?", [r.id]);
          if (still.deleted_at === null) {
            await enqueue(tx, {
              table: PHOTOS_TABLE,
              rowId: r.id,
              op: 'upsert',
              payload: toPayload(still),
              now: ts,
            });
          }
        });
        uploaded++;
      } catch {
        waiting++; // offline or the server is busy: try again on the next sync
      }
    }
    return { uploaded, waiting };
  }

  /** Files of this phone's photos that are no longer needed (deleted, and known to the server). */
  async forgettableFiles(): Promise<{ id: string; localUri: string }[]> {
    return this.deps.db.all<{ id: string; localUri: string }>(
      `SELECT id, local_uri AS localUri FROM moment_photos
        WHERE owner_id = ? AND deleted_at IS NOT NULL AND local_uri IS NOT NULL AND sync_state = 'synced'`,
      [this.deps.ownerId],
    );
  }

  private async readRow(tx: Tx, id: string): Promise<PhotoRow> {
    const row = await tx.first<PhotoRow>(
      'SELECT * FROM moment_photos WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    if (!row) throw new ValidationError('That photo no longer exists.');
    return row;
  }
}

export const photosSpec: SyncTableSpec = {
  table: PHOTOS_TABLE,
  async applyServerRow(tx, r, ownerId) {
    await tx.run(
      `INSERT INTO moment_photos (id, owner_id, moment_id, object_path, width, height, bytes, position, local_uri,
         upload_state, created_at, local_updated_at, server_updated_at, deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'uploaded', ?, ?, ?, ?, 'synced')
       ON CONFLICT (id) DO UPDATE SET
         position = excluded.position, upload_state = 'uploaded', local_updated_at = excluded.local_updated_at,
         server_updated_at = excluded.server_updated_at, deleted_at = excluded.deleted_at, sync_state = 'synced'`,
      [
        r.id,
        ownerId,
        String(r.moment_id),
        String(r.object_path),
        Number(r.width),
        Number(r.height),
        Number(r.bytes),
        Number(r.position ?? 0),
        String(r.created_at ?? r.updated_at),
        r.updated_at,
        r.updated_at,
        r.deleted_at,
      ],
    );
  },
};
