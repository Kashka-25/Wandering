import type { LocalDatabase, Tx } from './driver';
import { DESTINATIONS_TABLE, type DestinationRow } from './destinations';
import { enqueue, type OutboxEntry } from './outbox';

/** A row as returned by the server's sync RPCs. Timestamps are opaque server strings. */
export interface ServerRow {
  id: string;
  updated_at: string;
  deleted_at: string | null;
  [key: string]: unknown;
}

export interface PushItem {
  op: 'upsert' | 'delete';
  id: string;
  /** The server `updated_at` this device last saw for the row, or null if it never reached the server. */
  base_updated_at: string | null;
  payload: Record<string, unknown>;
}

export type PushResult =
  | { id: string; status: 'ok'; row: ServerRow | null }
  | { id: string; status: 'conflict'; row: ServerRow }
  | { id: string; status: 'rejected'; reason: string };

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

/**
 * Parses a Postgres timestamptz rendered as JSON, e.g. 2026-11-04T22:30:51.123456+00:00.
 * Digits past milliseconds are dropped first, because not every JS engine
 * accepts microsecond precision.
 */
export function parseServerTime(value: string): number {
  const ms = Date.parse(value.replace(/(\.\d{3})\d+/, '$1'));
  if (Number.isNaN(ms)) throw new Error(`Unreadable server timestamp: ${value}`);
  return ms;
}

export interface PullCursor {
  updated_at: string;
  id: string;
}

/**
 * Network side of sync. The production implementation calls Supabase RPCs
 * (sync_push_<table>, sync_pull_<table>), and RLS is enforced on every call.
 * Any thrown error is treated as transient: nothing local changes, and the
 * run retries later.
 */
export interface SyncTransport {
  push(table: string, items: PushItem[]): Promise<PushResult[]>;
  pull(table: string, since: PullCursor | null, limit: number): Promise<ServerRow[]>;
}

/** How one synced table maps server rows onto local rows. */
export interface SyncTableSpec {
  table: string;
  applyServerRow(tx: Tx, row: ServerRow, ownerId: string): Promise<void>;
}

export const destinationsSpec: SyncTableSpec = {
  table: DESTINATIONS_TABLE,
  async applyServerRow(tx, r, ownerId) {
    await tx.run(
      `INSERT INTO destinations (id, owner_id, name, lat, lng, place_ref, description, intention, notes, status,
         tags, est_start, est_end, created_at, local_updated_at, server_updated_at, deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT (id) DO UPDATE SET
         name = excluded.name, lat = excluded.lat, lng = excluded.lng, place_ref = excluded.place_ref,
         description = excluded.description, intention = excluded.intention, notes = excluded.notes,
         status = excluded.status, tags = excluded.tags, est_start = excluded.est_start, est_end = excluded.est_end,
         local_updated_at = excluded.local_updated_at, server_updated_at = excluded.server_updated_at,
         deleted_at = excluded.deleted_at, sync_state = 'synced'`,
      [
        r.id,
        ownerId,
        String(r.name),
        Number(r.lat),
        Number(r.lng),
        r.place_ref == null ? null : JSON.stringify(r.place_ref),
        (r.description as string | null) ?? null,
        (r.intention as string | null) ?? null,
        (r.notes as string | null) ?? null,
        String(r.status),
        JSON.stringify(r.tags ?? []),
        (r.est_start as string | null) ?? null,
        (r.est_end as string | null) ?? null,
        String(r.created_at ?? r.updated_at),
        r.updated_at,
        r.updated_at,
        r.deleted_at,
      ],
    );
  },
};

export interface SyncStatus {
  pending: number;
  conflicts: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface SyncRunResult {
  pushed: number;
  conflicts: number;
  rejected: number;
  pulled: number;
}

export interface SyncEngineOptions {
  db: LocalDatabase;
  transport: SyncTransport;
  ownerId: string;
  tables?: SyncTableSpec[];
  now?: () => Date;
  pushBatchSize?: number;
  pullPageSize?: number;
  /** Re-read this far behind the cursor, so rows committed late with earlier timestamps are not missed. */
  pullOverlapMs?: number;
}

/**
 * Outbox push + cursor pull (ADR 0005, ADR 0012).
 *
 * Conflict rule: if the server row changed since this device last saw it,
 * the server version wins locally. The local version is kept in
 * conflict_log so the user can review and restore it. Nothing is silently
 * lost.
 */
export class SyncEngine {
  private readonly tables: SyncTableSpec[];
  private readonly now: () => Date;
  private running: Promise<SyncRunResult> | null = null;

  constructor(private readonly o: SyncEngineOptions) {
    this.tables = o.tables ?? [destinationsSpec];
    this.now = o.now ?? (() => new Date());
  }

  /** Runs one push+pull. Concurrent callers share the same run. */
  sync(): Promise<SyncRunResult> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Downloads changes without uploading, e.g. for a manual refresh. Pending local edits are never overwritten. */
  async pullOnly(): Promise<number> {
    let n = 0;
    for (const spec of this.tables) n += await this.pull(spec);
    return n;
  }

  async status(): Promise<SyncStatus> {
    const pending = await this.o.db.first<{ n: number }>('SELECT count(*) AS n FROM outbox');
    const conflicts = await this.o.db.first<{ n: number }>(
      'SELECT count(*) AS n FROM conflict_log WHERE resolved_at IS NULL',
    );
    const meta = await this.o.db.all<{ key: string; value: string }>(
      'SELECT key, value FROM sync_meta',
    );
    const get = (k: string) => meta.find((m) => m.key === k)?.value ?? null;
    return {
      pending: pending?.n ?? 0,
      conflicts: conflicts?.n ?? 0,
      lastSyncedAt: get('last_synced_at'),
      lastError: get('last_error'),
    };
  }

  private async run(): Promise<SyncRunResult> {
    const result: SyncRunResult = { pushed: 0, conflicts: 0, rejected: 0, pulled: 0 };
    try {
      for (const spec of this.tables) await this.push(spec, result);
      for (const spec of this.tables) result.pulled += await this.pull(spec);
      await this.setMeta({ last_synced_at: this.now().toISOString(), last_error: null });
    } catch (error) {
      await this.setMeta({ last_error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
    return result;
  }

  private async push(spec: SyncTableSpec, result: SyncRunResult): Promise<void> {
    const batch = this.o.pushBatchSize ?? 100;
    for (;;) {
      const entries = await this.o.db.all<OutboxEntry>(
        'SELECT * FROM outbox WHERE table_name = ? ORDER BY seq LIMIT ?',
        [spec.table, batch],
      );
      if (entries.length === 0) return;

      const items: PushItem[] = [];
      for (const e of entries) {
        const base = await this.o.db.first<{ server_updated_at: string | null }>(
          `SELECT server_updated_at FROM ${spec.table} WHERE id = ?`,
          [e.row_id],
        );
        items.push({
          op: e.op,
          id: e.row_id,
          base_updated_at: base?.server_updated_at ?? null,
          payload: JSON.parse(e.payload) as Record<string, unknown>,
        });
      }

      // Network call outside any transaction. Local edits may continue meanwhile.
      const results = await this.o.transport.push(spec.table, items);
      const byId = new Map(results.map((r) => [r.id, r]));

      await this.o.db.transaction(async (tx) => {
        for (const e of entries) {
          const r = byId.get(e.row_id);
          if (!r) throw new Error(`Server did not answer for ${spec.table}/${e.row_id}`);
          const stillQueued = await tx.first<{ seq: number }>(
            'SELECT seq FROM outbox WHERE seq = ?',
            [e.seq],
          );
          if (r.status === 'ok') {
            result.pushed++;
            await this.onPushed(tx, spec, e, r.row, !!stillQueued);
          } else if (r.status === 'conflict') {
            result.conflicts++;
            await this.onConflict(tx, spec, e, r.row);
          } else {
            result.rejected++;
            await this.onRejected(tx, spec, e, r.reason);
          }
        }
      });
      if (entries.length < batch) return;
    }
  }

  private async onPushed(
    tx: Tx,
    spec: SyncTableSpec,
    e: OutboxEntry,
    row: ServerRow | null,
    stillQueued: boolean,
  ) {
    await tx.run('DELETE FROM outbox WHERE seq = ?', [e.seq]);
    const local = await tx.first<{ deleted_at: string | null }>(
      `SELECT deleted_at FROM ${spec.table} WHERE id = ?`,
      [e.row_id],
    );
    if (!row) {
      // A delete the server had nothing to apply to. Forget the row locally.
      if (e.op === 'delete') await tx.run(`DELETE FROM ${spec.table} WHERE id = ?`, [e.row_id]);
      return;
    }
    if (!local && e.op === 'upsert') {
      // Created, pushed, then removed locally before the reply arrived:
      // the server now holds a row the user deleted, so delete it there too.
      await this.restoreForDelete(tx, spec, row);
      return;
    }
    if (stillQueued) {
      // Nothing newer was queued while the push was in flight. The local row now matches the server.
      await spec.applyServerRow(tx, row, this.o.ownerId);
    } else {
      // The user edited the row again during the push. Keep their newer edit and just advance the base.
      await tx.run(`UPDATE ${spec.table} SET server_updated_at = ? WHERE id = ?`, [
        row.updated_at,
        e.row_id,
      ]);
    }
  }

  private async restoreForDelete(tx: Tx, spec: SyncTableSpec, row: ServerRow) {
    await spec.applyServerRow(tx, row, this.o.ownerId);
    const ts = this.now().toISOString();
    await tx.run(`UPDATE ${spec.table} SET deleted_at = ?, sync_state = 'pending' WHERE id = ?`, [
      ts,
      row.id,
    ]);
    await enqueue(tx, {
      table: spec.table,
      rowId: row.id,
      op: 'delete',
      payload: { id: row.id },
      now: ts,
    });
  }

  private async onConflict(tx: Tx, spec: SyncTableSpec, e: OutboxEntry, row: ServerRow) {
    await this.log(tx, spec.table, e, 'server_changed', null, row);
    await tx.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ?', [spec.table, e.row_id]);
    await spec.applyServerRow(tx, row, this.o.ownerId);
    await tx.run(`UPDATE ${spec.table} SET sync_state = 'conflict' WHERE id = ?`, [e.row_id]);
  }

  private async onRejected(tx: Tx, spec: SyncTableSpec, e: OutboxEntry, reason: string) {
    // The server refused this change permanently (e.g. a validation rule).
    // Keep the local version and record why, so it can be fixed instead of retried forever.
    await this.log(tx, spec.table, e, 'rejected', reason, null);
    await tx.run('DELETE FROM outbox WHERE seq = ?', [e.seq]);
    await tx.run(`UPDATE ${spec.table} SET sync_state = 'conflict' WHERE id = ?`, [e.row_id]);
  }

  private async log(
    tx: Tx,
    table: string,
    e: OutboxEntry,
    reason: 'server_changed' | 'rejected',
    detail: string | null,
    server: ServerRow | null,
  ) {
    await tx.run(
      `INSERT INTO conflict_log (table_name, row_id, reason, detail, local_payload, server_payload, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        table,
        e.row_id,
        reason,
        detail,
        e.payload,
        server ? JSON.stringify(server) : null,
        this.now().toISOString(),
      ],
    );
  }

  private async pull(spec: SyncTableSpec): Promise<number> {
    const pageSize = this.o.pullPageSize ?? 200;
    const overlap = this.o.pullOverlapMs ?? 10_000;
    const saved = await this.o.db.first<PullCursor>(
      'SELECT updated_at, row_id AS id FROM sync_cursors WHERE table_name = ?',
      [spec.table],
    );

    let since: PullCursor | null = saved
      ? {
          updated_at: new Date(parseServerTime(saved.updated_at) - overlap).toISOString(),
          id: ZERO_UUID,
        }
      : null;
    let newest: PullCursor | null = saved;
    let applied = 0;

    for (;;) {
      const rows = await this.o.transport.pull(spec.table, since, pageSize);
      if (rows.length === 0) break;
      await this.o.db.transaction(async (tx) => {
        for (const row of rows) {
          // Local changes still waiting to upload win until they are pushed. The push
          // detects conflicts against the base this device last saw.
          const pending = await tx.first<{ n: number }>(
            'SELECT count(*) AS n FROM outbox WHERE table_name = ? AND row_id = ?',
            [spec.table, row.id],
          );
          const local = await tx.first<Pick<DestinationRow, 'server_updated_at' | 'sync_state'>>(
            `SELECT server_updated_at, sync_state FROM ${spec.table} WHERE id = ?`,
            [row.id],
          );
          if ((pending?.n ?? 0) > 0) continue;
          if (local?.server_updated_at === row.updated_at) continue; // already have this version
          await spec.applyServerRow(tx, row, this.o.ownerId);
          applied++;
        }
        const last = rows[rows.length - 1] as ServerRow;
        if (
          !newest ||
          last.updated_at > newest.updated_at ||
          (last.updated_at === newest.updated_at && last.id > newest.id)
        ) {
          newest = { updated_at: last.updated_at, id: last.id };
          await tx.run(
            `INSERT INTO sync_cursors (table_name, updated_at, row_id) VALUES (?, ?, ?)
             ON CONFLICT (table_name) DO UPDATE SET updated_at = excluded.updated_at, row_id = excluded.row_id`,
            [spec.table, newest.updated_at, newest.id],
          );
        }
      });
      if (rows.length < pageSize) break;
      const last = rows[rows.length - 1] as ServerRow;
      since = { updated_at: last.updated_at, id: last.id };
    }
    return applied;
  }

  private async setMeta(values: Record<string, string | null>) {
    await this.o.db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(values)) {
        if (value === null) await tx.run('DELETE FROM sync_meta WHERE key = ?', [key]);
        else
          await tx.run(
            'INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
            [key, value],
          );
      }
    });
  }
}
