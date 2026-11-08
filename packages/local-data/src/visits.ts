import type { Tx } from './driver';
import { ValidationError, type RepositoryDeps, type SyncState } from './destinations';
import { uuidv7 } from './ids';
import { isoTime } from './moments';
import { discardPending, enqueue } from './outbox';
import type { SyncTableSpec } from './sync';

export const VISITS_TABLE = 'destination_visits';

/** One time someone was at one of their places (ADR 0010). Revisits add visits; none is overwritten. */
export interface Visit {
  id: string;
  ownerId: string;
  destinationId: string;
  arrivedAt: string;
  leftAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

interface VisitRow {
  id: string;
  owner_id: string;
  destination_id: string;
  arrived_at: string;
  left_at: string | null;
  notes: string | null;
  created_at: string;
  local_updated_at: string;
  server_updated_at: string | null;
  deleted_at: string | null;
  sync_state: SyncState;
}

const rowToVisit = (r: VisitRow): Visit => ({
  id: r.id,
  ownerId: r.owner_id,
  destinationId: r.destination_id,
  arrivedAt: r.arrived_at,
  leftAt: r.left_at,
  notes: r.notes,
  createdAt: r.created_at,
  updatedAt: r.local_updated_at,
  syncState: r.sync_state,
});

const toPayload = (v: Visit) => ({
  id: v.id,
  destination_id: v.destinationId,
  arrived_at: v.arrivedAt,
  left_at: v.leftAt,
  notes: v.notes,
});

function validate(v: Visit): void {
  if (Number.isNaN(Date.parse(v.arrivedAt)))
    throw new ValidationError('That arrival time is not valid.');
  if (v.leftAt !== null) {
    if (Number.isNaN(Date.parse(v.leftAt)))
      throw new ValidationError('That departure time is not valid.');
    if (v.leftAt < v.arrivedAt) throw new ValidationError('You left before you arrived.');
  }
  if ((v.notes ?? '').length > 5000)
    throw new ValidationError('Keep visit notes under 5,000 characters.');
}

export class VisitsRepository {
  constructor(private readonly deps: RepositoryDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Every visit, newest first, or only those to one place. */
  async list(destinationId?: string): Promise<Visit[]> {
    const params: string[] = [this.deps.ownerId];
    let sql = 'SELECT * FROM destination_visits WHERE owner_id = ? AND deleted_at IS NULL';
    if (destinationId) {
      sql += ' AND destination_id = ?';
      params.push(destinationId);
    }
    sql += ' ORDER BY arrived_at DESC, id DESC';
    return (await this.deps.db.all<VisitRow>(sql, params)).map(rowToVisit);
  }

  /** Records arriving at a place. The place must be one of the owner's own, still on this device. */
  async create(input: {
    destinationId: string;
    arrivedAt?: string;
    notes?: string | null;
  }): Promise<Visit> {
    if (input.arrivedAt !== undefined && Number.isNaN(Date.parse(input.arrivedAt)))
      throw new ValidationError('That arrival time is not valid.');
    const now = this.now();
    const ts = now.toISOString();
    const v: Visit = {
      id: uuidv7(this.deps.randomBytes, now.getTime()),
      ownerId: this.deps.ownerId,
      destinationId: input.destinationId,
      arrivedAt: input.arrivedAt ? new Date(input.arrivedAt).toISOString() : ts,
      leftAt: null,
      notes: input.notes?.trim() || null,
      createdAt: ts,
      updatedAt: ts,
      syncState: 'pending',
    };
    validate(v);
    await this.deps.db.transaction(async (tx) => {
      const place = await tx.first<{ id: string }>(
        'SELECT id FROM destinations WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
        [v.destinationId, this.deps.ownerId],
      );
      if (!place) throw new ValidationError('That place no longer exists.');
      await tx.run(
        `INSERT INTO destination_visits (id, owner_id, destination_id, arrived_at, left_at, notes, created_at,
           local_updated_at, sync_state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [v.id, v.ownerId, v.destinationId, v.arrivedAt, v.leftAt, v.notes, ts, ts],
      );
      await enqueue(tx, {
        table: VISITS_TABLE,
        rowId: v.id,
        op: 'upsert',
        payload: toPayload(v),
        now: ts,
      });
    });
    return v;
  }

  async update(
    id: string,
    patch: { leftAt?: string | null; notes?: string | null },
  ): Promise<Visit> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const cur = rowToVisit(await this.readRow(tx, id));
      if (typeof patch.leftAt === 'string' && Number.isNaN(Date.parse(patch.leftAt)))
        throw new ValidationError('That departure time is not valid.');
      const next: Visit = {
        ...cur,
        ...(patch.leftAt !== undefined && {
          leftAt: patch.leftAt === null ? null : new Date(patch.leftAt).toISOString(),
        }),
        ...(patch.notes !== undefined && { notes: patch.notes?.trim() || null }),
        updatedAt: ts,
        syncState: 'pending',
      };
      validate(next);
      await tx.run(
        "UPDATE destination_visits SET left_at = ?, notes = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
        [next.leftAt, next.notes, ts, id],
      );
      await enqueue(tx, {
        table: VISITS_TABLE,
        rowId: id,
        op: 'upsert',
        payload: toPayload(next),
        now: ts,
      });
      return next;
    });
  }

  async remove(id: string): Promise<void> {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      if (row.server_updated_at === null) {
        await discardPending(tx, VISITS_TABLE, id);
        await tx.run('DELETE FROM destination_visits WHERE id = ?', [id]);
      } else {
        await tx.run(
          "UPDATE destination_visits SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
          [ts, ts, id],
        );
        await enqueue(tx, {
          table: VISITS_TABLE,
          rowId: id,
          op: 'delete',
          payload: { id },
          now: ts,
        });
      }
    });
  }

  private async readRow(tx: Tx, id: string): Promise<VisitRow> {
    const row = await tx.first<VisitRow>(
      'SELECT * FROM destination_visits WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    if (!row) throw new ValidationError('That visit no longer exists.');
    return row;
  }
}

export const visitsSpec: SyncTableSpec = {
  table: VISITS_TABLE,
  async applyServerRow(tx, r, ownerId) {
    await tx.run(
      `INSERT INTO destination_visits (id, owner_id, destination_id, arrived_at, left_at, notes, created_at,
         local_updated_at, server_updated_at, deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT (id) DO UPDATE SET
         arrived_at = excluded.arrived_at, left_at = excluded.left_at, notes = excluded.notes,
         local_updated_at = excluded.local_updated_at, server_updated_at = excluded.server_updated_at,
         deleted_at = excluded.deleted_at, sync_state = 'synced'`,
      [
        r.id,
        ownerId,
        String(r.destination_id),
        isoTime(r.arrived_at),
        r.left_at == null ? null : isoTime(r.left_at),
        (r.notes as string | null) ?? null,
        String(r.created_at ?? r.updated_at),
        r.updated_at,
        r.updated_at,
        r.deleted_at,
      ],
    );
  },
};
