import { assertTransition, isDestinationStatus, type DestinationStatus } from '@wandering/domain';
import { isValidLatLng, type LatLng } from '@wandering/geo';
import type { LocalDatabase, Tx } from './driver';
import { type RandomBytes, uuidv7 } from './ids';
import { discardPending, enqueue } from './outbox';

export const DESTINATIONS_TABLE = 'destinations';

export type SyncState = 'synced' | 'pending' | 'conflict';

export interface Destination {
  id: string;
  ownerId: string;
  name: string;
  location: LatLng;
  placeRef: Record<string, unknown> | null;
  description: string | null;
  intention: string | null;
  notes: string | null;
  status: DestinationStatus;
  tags: string[];
  estStart: string | null;
  estEnd: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

export interface DestinationRow {
  id: string;
  owner_id: string;
  name: string;
  lat: number;
  lng: number;
  place_ref: string | null;
  description: string | null;
  intention: string | null;
  notes: string | null;
  status: string;
  tags: string;
  est_start: string | null;
  est_end: string | null;
  created_at: string;
  local_updated_at: string;
  server_updated_at: string | null;
  deleted_at: string | null;
  sync_state: SyncState;
}

/**
 * The wire shape shared with the server's sync RPCs
 * (supabase/migrations/*_destinations.sql, private.destination_json).
 */
export interface DestinationPayload {
  id: string;
  name: string;
  lat: number;
  lng: number;
  place_ref: Record<string, unknown> | null;
  description: string | null;
  intention: string | null;
  notes: string | null;
  status: DestinationStatus;
  tags: string[];
  est_start: string | null;
  est_end: string | null;
}

export interface NewDestination {
  name: string;
  location: LatLng;
  status?: DestinationStatus;
  placeRef?: Record<string, unknown> | null;
  description?: string | null;
  intention?: string | null;
  notes?: string | null;
  tags?: string[];
  estStart?: string | null;
  estEnd?: string | null;
}

export type DestinationPatch = Partial<Omit<NewDestination, 'status'>>;

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function validate(d: {
  name: string;
  location: LatLng;
  tags: string[];
  estStart: string | null;
  estEnd: string | null;
}): void {
  const name = d.name.trim();
  if (name.length < 1 || name.length > 200)
    throw new ValidationError('Give the place a name (up to 200 characters).');
  if (!isValidLatLng(d.location)) throw new ValidationError('That location is not on the map.');
  if (d.tags.length > 50) throw new ValidationError('A place can have up to 50 tags.');
  for (const date of [d.estStart, d.estEnd]) {
    if (date !== null && !DATE.test(date))
      throw new ValidationError('Dates must look like 2027-05-01.');
  }
  if (d.estStart && d.estEnd && d.estEnd < d.estStart) {
    throw new ValidationError('The end date is before the start date.');
  }
}

export function rowToDestination(r: DestinationRow): Destination {
  if (!isDestinationStatus(r.status)) throw new Error(`Corrupt status "${r.status}" for ${r.id}`);
  return {
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    location: { lat: r.lat, lng: r.lng },
    placeRef: r.place_ref ? (JSON.parse(r.place_ref) as Record<string, unknown>) : null,
    description: r.description,
    intention: r.intention,
    notes: r.notes,
    status: r.status,
    tags: JSON.parse(r.tags) as string[],
    estStart: r.est_start,
    estEnd: r.est_end,
    createdAt: r.created_at,
    updatedAt: r.local_updated_at,
    syncState: r.sync_state,
  };
}

export function toPayload(d: Destination): DestinationPayload {
  return {
    id: d.id,
    name: d.name,
    lat: d.location.lat,
    lng: d.location.lng,
    place_ref: d.placeRef,
    description: d.description,
    intention: d.intention,
    notes: d.notes,
    status: d.status,
    tags: d.tags,
    est_start: d.estStart,
    est_end: d.estEnd,
  };
}

export interface RepositoryDeps {
  db: LocalDatabase;
  ownerId: string;
  randomBytes: RandomBytes;
  now?: () => Date;
}

/**
 * Personal destinations: wishlist, planned, in-progress, visited and saved
 * places. Every write is local first and queued for sync in the same
 * transaction, so nothing is lost when the connection drops.
 */
export class DestinationsRepository {
  private readonly now: () => Date;

  constructor(private readonly deps: RepositoryDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async list(filter: { status?: DestinationStatus } = {}): Promise<Destination[]> {
    const params: string[] = [this.deps.ownerId];
    let sql = 'SELECT * FROM destinations WHERE owner_id = ? AND deleted_at IS NULL';
    if (filter.status) {
      sql += ' AND status = ?';
      params.push(filter.status);
    }
    sql += ' ORDER BY local_updated_at DESC, id';
    return (await this.deps.db.all<DestinationRow>(sql, params)).map(rowToDestination);
  }

  async get(id: string): Promise<Destination | null> {
    const row = await this.deps.db.first<DestinationRow>(
      'SELECT * FROM destinations WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    return row ? rowToDestination(row) : null;
  }

  async create(input: NewDestination): Promise<Destination> {
    const now = this.now();
    const ts = now.toISOString();
    const d: Destination = {
      id: uuidv7(this.deps.randomBytes, now.getTime()),
      ownerId: this.deps.ownerId,
      name: input.name.trim(),
      location: input.location,
      placeRef: input.placeRef ?? null,
      description: input.description ?? null,
      intention: input.intention ?? null,
      notes: input.notes ?? null,
      status: input.status ?? 'wishlist',
      tags: input.tags ?? [],
      estStart: input.estStart ?? null,
      estEnd: input.estEnd ?? null,
      createdAt: ts,
      updatedAt: ts,
      syncState: 'pending',
    };
    validate(d);
    await this.deps.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO destinations (id, owner_id, name, lat, lng, place_ref, description, intention, notes,
           status, tags, est_start, est_end, created_at, local_updated_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [
          d.id,
          d.ownerId,
          d.name,
          d.location.lat,
          d.location.lng,
          d.placeRef ? JSON.stringify(d.placeRef) : null,
          d.description,
          d.intention,
          d.notes,
          d.status,
          JSON.stringify(d.tags),
          d.estStart,
          d.estEnd,
          ts,
          ts,
        ],
      );
      await enqueue(tx, {
        table: DESTINATIONS_TABLE,
        rowId: d.id,
        op: 'upsert',
        payload: toPayload(d),
        now: ts,
      });
    });
    return d;
  }

  async update(id: string, patch: DestinationPatch): Promise<Destination> {
    return this.mutate(id, (cur) => {
      const next: Destination = {
        ...cur,
        ...(patch.name !== undefined && { name: patch.name.trim() }),
        ...(patch.location !== undefined && { location: patch.location }),
        ...(patch.placeRef !== undefined && { placeRef: patch.placeRef }),
        ...(patch.description !== undefined && { description: patch.description }),
        ...(patch.intention !== undefined && { intention: patch.intention }),
        ...(patch.notes !== undefined && { notes: patch.notes }),
        ...(patch.tags !== undefined && { tags: patch.tags }),
        ...(patch.estStart !== undefined && { estStart: patch.estStart }),
        ...(patch.estEnd !== undefined && { estEnd: patch.estEnd }),
      };
      validate(next);
      return next;
    });
  }

  /** Moves a destination along its lifecycle (ADR 0010). Invalid moves throw before anything is written. */
  async setStatus(id: string, to: DestinationStatus): Promise<Destination> {
    return this.mutate(id, (cur) => {
      assertTransition(cur.status, to);
      return { ...cur, status: to };
    });
  }

  /** Soft-deletes locally and queues the deletion. A row the server never saw is simply forgotten. */
  async remove(id: string): Promise<void> {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      await tx.run(
        "UPDATE destinations SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
        [ts, ts, id],
      );
      if (row.server_updated_at === null) {
        await discardPending(tx, DESTINATIONS_TABLE, id);
        await tx.run('DELETE FROM destinations WHERE id = ?', [id]);
      } else {
        await enqueue(tx, {
          table: DESTINATIONS_TABLE,
          rowId: id,
          op: 'delete',
          payload: { id },
          now: ts,
        });
      }
    });
  }

  private async readRow(tx: Tx, id: string): Promise<DestinationRow> {
    const row = await tx.first<DestinationRow>(
      'SELECT * FROM destinations WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    if (!row) throw new ValidationError('That place no longer exists.');
    return row;
  }

  private async mutate(
    id: string,
    change: (cur: Destination) => Destination,
  ): Promise<Destination> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const cur = rowToDestination(await this.readRow(tx, id));
      const next = { ...change(cur), updatedAt: ts, syncState: 'pending' as const };
      await tx.run(
        `UPDATE destinations SET name = ?, lat = ?, lng = ?, place_ref = ?, description = ?, intention = ?,
           notes = ?, status = ?, tags = ?, est_start = ?, est_end = ?, local_updated_at = ?, sync_state = 'pending'
         WHERE id = ?`,
        [
          next.name,
          next.location.lat,
          next.location.lng,
          next.placeRef ? JSON.stringify(next.placeRef) : null,
          next.description,
          next.intention,
          next.notes,
          next.status,
          JSON.stringify(next.tags),
          next.estStart,
          next.estEnd,
          ts,
          id,
        ],
      );
      await enqueue(tx, {
        table: DESTINATIONS_TABLE,
        rowId: id,
        op: 'upsert',
        payload: toPayload(next),
        now: ts,
      });
      return next;
    });
  }
}
