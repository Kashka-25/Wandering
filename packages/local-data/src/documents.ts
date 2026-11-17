import type { Tx } from './driver';
import { ValidationError, type RepositoryDeps, type SyncState } from './destinations';
import { enqueue } from './outbox';
import type { SyncTableSpec } from './sync';

export const DOCUMENTS_TABLE = 'expedition_documents';
export const DOCUMENT_BUCKET = 'private-documents';
export const MAX_DOCUMENTS_PER_EXPEDITION = 60;
/** The bucket's limit. Bigger files are refused on the phone before any upload. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export type DocumentMimeType = 'application/pdf' | 'image/jpeg';

/**
 * A ticket or confirmation attached to an expedition, or to one booking in it (ADR 0018).
 * A PDF is kept as it is; a photo of a ticket is re-encoded as JPEG first (no EXIF or GPS).
 * The file is kept in the app's private folder, uploaded to the owner's private folder,
 * and only then announced to the server, exactly like Moment photos.
 */
export interface ExpeditionDocument {
  id: string;
  ownerId: string;
  expeditionId: string;
  /** The booking this ticket belongs to, or null for the expedition as a whole. */
  bookingId: string | null;
  fileName: string;
  mimeType: DocumentMimeType;
  objectPath: string;
  bytes: number;
  position: number;
  /** The file on this phone, when there is one (added here, or downloaded once). */
  localUri: string | null;
  uploaded: boolean;
  createdAt: string;
  syncState: SyncState;
}

interface DocumentRow {
  id: string;
  owner_id: string;
  expedition_id: string;
  booking_id: string | null;
  file_name: string;
  mime_type: DocumentMimeType;
  object_path: string;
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

const rowToDocument = (r: DocumentRow): ExpeditionDocument => ({
  id: r.id,
  ownerId: r.owner_id,
  expeditionId: r.expedition_id,
  bookingId: r.booking_id,
  fileName: r.file_name,
  mimeType: r.mime_type,
  objectPath: r.object_path,
  bytes: Number(r.bytes),
  position: Number(r.position),
  localUri: r.local_uri,
  uploaded: r.upload_state === 'uploaded',
  createdAt: r.created_at,
  syncState: r.sync_state,
});

const toPayload = (r: DocumentRow) => ({
  id: r.id,
  expedition_id: r.expedition_id,
  booking_id: r.booking_id,
  file_name: r.file_name,
  mime_type: r.mime_type,
  object_path: r.object_path,
  bytes: Number(r.bytes),
  position: Number(r.position),
});

export const documentExtension = (mime: DocumentMimeType) =>
  mime === 'application/pdf' ? 'pdf' : 'jpg';

/** Where the file lives in the owner's private folder. The server checks the same shape. */
export const documentObjectPath = (ownerId: string, id: string, mime: DocumentMimeType) =>
  `${ownerId}/${id}.${documentExtension(mime)}`;

/** A file name that is safe to show and keep: no folders, no control characters, a sensible length. */
export function cleanFileName(name: string, mime: DocumentMimeType): string {
  const base = (name.split(/[\\/]/).pop() ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 200);
  return base || `Ticket.${documentExtension(mime)}`;
}

/** Network side of ticket files (Supabase Storage in the app, a fake in tests). */
export interface DocumentFiles {
  /** Uploads the file. Treat "already there" as success (a retry after a lost reply). */
  upload(objectPath: string, localUri: string, mimeType: DocumentMimeType): Promise<void>;
  remove(objectPath: string): Promise<void>;
}

export class DocumentsRepository {
  constructor(private readonly deps: RepositoryDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Every live ticket file of one expedition, in order. */
  async listFor(expeditionId: string): Promise<ExpeditionDocument[]> {
    return (
      await this.deps.db.all<DocumentRow>(
        `SELECT * FROM expedition_documents WHERE expedition_id = ? AND owner_id = ? AND deleted_at IS NULL
          ORDER BY position, id`,
        [expeditionId, this.deps.ownerId],
      )
    ).map(rowToDocument);
  }

  /** How many live ticket files each expedition has (for lists). */
  async counts(): Promise<Map<string, number>> {
    const rows = await this.deps.db.all<{ expedition_id: string; n: number }>(
      `SELECT expedition_id, count(*) AS n FROM expedition_documents
        WHERE owner_id = ? AND deleted_at IS NULL GROUP BY expedition_id`,
      [this.deps.ownerId],
    );
    return new Map(rows.map((r) => [r.expedition_id, Number(r.n)]));
  }

  /**
   * Records a ticket file already saved in the app's folder. Nothing is sent yet: the file is
   * uploaded first (see uploadPending), and only then is it announced to the server.
   */
  async add(input: {
    id: string;
    expeditionId: string;
    bookingId?: string | null;
    fileName: string;
    mimeType: DocumentMimeType;
    localUri: string;
    bytes: number;
  }): Promise<ExpeditionDocument> {
    if (input.mimeType !== 'application/pdf' && input.mimeType !== 'image/jpeg')
      throw new ValidationError('Attach a PDF or a photo of the ticket.');
    if (!Number.isInteger(input.bytes) || input.bytes < 1)
      throw new ValidationError('That file is empty.');
    if (input.bytes > MAX_DOCUMENT_BYTES)
      throw new ValidationError(
        'That file is larger than 10 MB. Try a smaller copy of the ticket.',
      );
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const expedition = await tx.first<{ bookings: string }>(
        'SELECT bookings FROM expeditions WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
        [input.expeditionId, this.deps.ownerId],
      );
      if (!expedition) throw new ValidationError('That expedition no longer exists.');
      const bookingId = input.bookingId ?? null;
      if (
        bookingId !== null &&
        !(JSON.parse(expedition.bookings) as { id: string }[]).some((b) => b.id === bookingId)
      )
        throw new ValidationError('That booking no longer exists.');
      const existing = await tx.first<{ n: number; maxpos: number | null }>(
        `SELECT count(*) AS n, max(position) AS maxpos FROM expedition_documents
          WHERE expedition_id = ? AND deleted_at IS NULL`,
        [input.expeditionId],
      );
      if (Number(existing?.n ?? 0) >= MAX_DOCUMENTS_PER_EXPEDITION)
        throw new ValidationError(
          `An expedition can hold up to ${MAX_DOCUMENTS_PER_EXPEDITION} ticket files.`,
        );
      const position =
        existing?.maxpos === null || existing?.maxpos === undefined
          ? 0
          : Math.min(Number(existing.maxpos) + 1, 99);
      const row: DocumentRow = {
        id: input.id,
        owner_id: this.deps.ownerId,
        expedition_id: input.expeditionId,
        booking_id: bookingId,
        file_name: cleanFileName(input.fileName, input.mimeType),
        mime_type: input.mimeType,
        object_path: documentObjectPath(this.deps.ownerId, input.id, input.mimeType),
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
        `INSERT INTO expedition_documents (id, owner_id, expedition_id, booking_id, file_name, mime_type,
           object_path, bytes, position, local_uri, upload_state, created_at, local_updated_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'local', ?, ?, 'pending')`,
        [
          row.id,
          row.owner_id,
          row.expedition_id,
          row.booking_id,
          row.file_name,
          row.mime_type,
          row.object_path,
          row.bytes,
          row.position,
          row.local_uri,
          ts,
          ts,
        ],
      );
      return rowToDocument(row);
    });
  }

  /** Removes a ticket file. The server removes its stored copy; one it never heard of is removed here. */
  async remove(id: string): Promise<void> {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      await this.tombstone(tx, row, ts);
    });
  }

  /** Removes every ticket file of one booking (used when the booking itself is removed). */
  async removeForBooking(expeditionId: string, bookingId: string): Promise<number> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const rows = await tx.all<DocumentRow>(
        `SELECT * FROM expedition_documents
          WHERE expedition_id = ? AND booking_id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [expeditionId, bookingId, this.deps.ownerId],
      );
      for (const r of rows) await this.tombstone(tx, r, ts);
      return rows.length;
    });
  }

  /** Removes the ticket files of a removed expedition on this phone (the server does the same). */
  async removeForExpedition(expeditionId: string): Promise<void> {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const rows = await tx.all<DocumentRow>(
        `SELECT * FROM expedition_documents
          WHERE expedition_id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [expeditionId, this.deps.ownerId],
      );
      for (const r of rows) await this.tombstone(tx, r, ts);
    });
  }

  /** Remembers where a downloaded copy of the file is kept on this phone. */
  async setLocalUri(id: string, localUri: string): Promise<void> {
    await this.deps.db.transaction((tx) =>
      tx.run('UPDATE expedition_documents SET local_uri = ? WHERE id = ? AND owner_id = ?', [
        localUri,
        id,
        this.deps.ownerId,
      ]),
    );
  }

  /**
   * Uploads waiting files, then queues their metadata for sync. Runs before each sync.
   * Files removed before the server heard of them are tidied away here. Returns what still waits.
   */
  async uploadPending(files: DocumentFiles): Promise<{ uploaded: number; waiting: number }> {
    const rows = await this.deps.db.all<DocumentRow>(
      `SELECT * FROM expedition_documents WHERE owner_id = ? AND server_updated_at IS NULL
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
              DOCUMENTS_TABLE,
              r.id,
            ]);
            await tx.run('DELETE FROM expedition_documents WHERE id = ?', [r.id]);
          });
          continue;
        }
        // Expeditions push before ticket files in each sync run, so the server knows the parent first.
        const parent = await this.deps.db.first<{ server_updated_at: string | null }>(
          'SELECT server_updated_at FROM expeditions WHERE id = ?',
          [r.expedition_id],
        );
        if (!r.local_uri || !parent) {
          waiting++;
          continue;
        }
        await files.upload(r.object_path, r.local_uri, r.mime_type);
        const ts = this.now().toISOString();
        await this.deps.db.transaction(async (tx) => {
          const still = await tx.first<DocumentRow>(
            'SELECT * FROM expedition_documents WHERE id = ?',
            [r.id],
          );
          if (!still) return;
          await tx.run("UPDATE expedition_documents SET upload_state = 'uploaded' WHERE id = ?", [
            r.id,
          ]);
          if (still.deleted_at === null) {
            await enqueue(tx, {
              table: DOCUMENTS_TABLE,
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

  /** Files of this phone's tickets that are no longer needed (deleted, and known to the server). */
  async forgettableFiles(): Promise<{ id: string; localUri: string }[]> {
    return this.deps.db.all<{ id: string; localUri: string }>(
      `SELECT id, local_uri AS localUri FROM expedition_documents
        WHERE owner_id = ? AND deleted_at IS NOT NULL AND local_uri IS NOT NULL AND sync_state = 'synced'`,
      [this.deps.ownerId],
    );
  }

  private async tombstone(tx: Tx, row: DocumentRow, ts: string): Promise<void> {
    await tx.run(
      "UPDATE expedition_documents SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
      [ts, ts, row.id],
    );
    if (row.server_updated_at !== null) {
      await enqueue(tx, {
        table: DOCUMENTS_TABLE,
        rowId: row.id,
        op: 'delete',
        payload: { id: row.id },
        now: ts,
      });
    }
    // Otherwise uploadPending tidies up: it removes an uploaded file and then forgets the row.
  }

  private async readRow(tx: Tx, id: string): Promise<DocumentRow> {
    const row = await tx.first<DocumentRow>(
      'SELECT * FROM expedition_documents WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    if (!row) throw new ValidationError('That ticket file no longer exists.');
    return row;
  }
}

export const documentsSpec: SyncTableSpec = {
  table: DOCUMENTS_TABLE,
  async applyServerRow(tx, r, ownerId) {
    await tx.run(
      `INSERT INTO expedition_documents (id, owner_id, expedition_id, booking_id, file_name, mime_type,
         object_path, bytes, position, local_uri, upload_state, created_at, local_updated_at,
         server_updated_at, deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'uploaded', ?, ?, ?, ?, 'synced')
       ON CONFLICT (id) DO UPDATE SET
         position = excluded.position, upload_state = 'uploaded', local_updated_at = excluded.local_updated_at,
         server_updated_at = excluded.server_updated_at, deleted_at = excluded.deleted_at, sync_state = 'synced'`,
      [
        r.id,
        ownerId,
        String(r.expedition_id),
        (r.booking_id as string | null) ?? null,
        String(r.file_name),
        String(r.mime_type),
        String(r.object_path),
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
