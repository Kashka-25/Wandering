import type { Tx } from './driver';
import { ValidationError, type RepositoryDeps, type SyncState } from './destinations';
import { uuidv7 } from './ids';
import { discardPending, enqueue } from './outbox';
import type { SyncTableSpec } from './sync';

export const ROUTES_TABLE = 'routes';

export type TravelMode = 'walk' | 'cycle' | 'drive' | 'transit' | 'boat' | 'flight';
export const TRAVEL_MODES: readonly TravelMode[] = [
  'walk',
  'cycle',
  'drive',
  'transit',
  'boat',
  'flight',
];

/** A point on a route: either one of your places (`destinationId`) or a spot picked on the map. */
export interface RouteWaypoint {
  lat: number;
  lng: number;
  label?: string;
  /** Your place this waypoint stands for. Its position is kept here too, so the line survives the place being removed. */
  destinationId?: string;
}

export interface Route {
  id: string;
  ownerId: string;
  expeditionId: string | null;
  name: string;
  travelMode: TravelMode;
  notes: string | null;
  waypoints: RouteWaypoint[];
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

export type RouteInput = Partial<
  Omit<Route, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'syncState'>
> & { name: string };

interface RouteRow {
  id: string;
  owner_id: string;
  expedition_id: string | null;
  name: string;
  travel_mode: TravelMode;
  notes: string | null;
  waypoints: string;
  created_at: string;
  local_updated_at: string;
  server_updated_at: string | null;
  deleted_at: string | null;
  sync_state: SyncState;
}

export const MAX_WAYPOINTS = 100;

/** Wire form of a waypoint: only set keys are sent, matching the server's shape check. */
const toWire = (w: RouteWaypoint) => ({
  lat: w.lat,
  lng: w.lng,
  ...(w.label?.trim() ? { label: w.label.trim() } : {}),
  ...(w.destinationId ? { destination_id: w.destinationId } : {}),
});
const fromWire = (w: Record<string, unknown>): RouteWaypoint => ({
  lat: Number(w.lat),
  lng: Number(w.lng),
  ...(typeof w.label === 'string' ? { label: w.label } : {}),
  ...(typeof w.destination_id === 'string' ? { destinationId: w.destination_id } : {}),
});

function validate(r: Route): void {
  if (!r.name.trim() || r.name.length > 200)
    throw new ValidationError('Give the route a name (up to 200 characters).');
  if (!TRAVEL_MODES.includes(r.travelMode)) throw new ValidationError('Unknown travel mode.');
  if ((r.notes ?? '').length > 5000)
    throw new ValidationError('Keep route notes under 5,000 characters.');
  if (r.waypoints.length > MAX_WAYPOINTS)
    throw new ValidationError(`A route can have up to ${MAX_WAYPOINTS} waypoints.`);
  for (const w of r.waypoints) {
    if (
      !Number.isFinite(w.lat) ||
      !Number.isFinite(w.lng) ||
      Math.abs(w.lat) > 90 ||
      Math.abs(w.lng) > 180
    )
      throw new ValidationError('A waypoint is off the map.');
    if (w.label !== undefined && w.label.trim().length > 120)
      throw new ValidationError('Keep waypoint names under 120 characters.');
  }
}

const blankToNull = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

function rowToRoute(r: RouteRow): Route {
  return {
    id: r.id,
    ownerId: r.owner_id,
    expeditionId: r.expedition_id,
    name: r.name,
    travelMode: r.travel_mode,
    notes: r.notes,
    waypoints: (JSON.parse(r.waypoints) as Record<string, unknown>[]).map(fromWire),
    createdAt: r.created_at,
    updatedAt: r.local_updated_at,
    syncState: r.sync_state,
  };
}

const toPayload = (r: Route) => ({
  id: r.id,
  expedition_id: r.expeditionId,
  name: r.name,
  travel_mode: r.travelMode,
  notes: r.notes,
  waypoints: r.waypoints.map(toWire),
});

export class RoutesRepository {
  constructor(private readonly deps: RepositoryDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Newest first. */
  async list(): Promise<Route[]> {
    const rows = await this.deps.db.all<RouteRow>(
      'SELECT * FROM routes WHERE owner_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC',
      [this.deps.ownerId],
    );
    return rows.map(rowToRoute);
  }

  async listForExpedition(expeditionId: string): Promise<Route[]> {
    const rows = await this.deps.db.all<RouteRow>(
      `SELECT * FROM routes WHERE owner_id = ? AND expedition_id = ? AND deleted_at IS NULL
        ORDER BY created_at, id`,
      [this.deps.ownerId, expeditionId],
    );
    return rows.map(rowToRoute);
  }

  async get(id: string): Promise<Route | null> {
    const row = await this.deps.db.first<RouteRow>(
      'SELECT * FROM routes WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    return row ? rowToRoute(row) : null;
  }

  async create(input: RouteInput): Promise<Route> {
    const now = this.now();
    const ts = now.toISOString();
    const r: Route = {
      id: uuidv7(this.deps.randomBytes, now.getTime()),
      ownerId: this.deps.ownerId,
      expeditionId: input.expeditionId ?? null,
      name: input.name.trim(),
      travelMode: input.travelMode ?? 'walk',
      notes: blankToNull(input.notes),
      waypoints: input.waypoints ?? [],
      createdAt: ts,
      updatedAt: ts,
      syncState: 'pending',
    };
    validate(r);
    const p = toPayload(r);
    await this.deps.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO routes (id, owner_id, expedition_id, name, travel_mode, notes, waypoints, created_at,
           local_updated_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [
          r.id,
          r.ownerId,
          p.expedition_id,
          p.name,
          p.travel_mode,
          p.notes,
          JSON.stringify(p.waypoints),
          ts,
          ts,
        ],
      );
      await enqueue(tx, { table: ROUTES_TABLE, rowId: r.id, op: 'upsert', payload: p, now: ts });
    });
    return r;
  }

  /** Changes any part of a route, including its waypoints, in one version-checked change. */
  async update(id: string, change: (cur: Route) => Partial<RouteInput>): Promise<Route> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const cur = rowToRoute(await this.readRow(tx, id));
      const patch = change(cur);
      const next: Route = {
        ...cur,
        ...patch,
        name: (patch.name ?? cur.name).trim(),
        notes: patch.notes !== undefined ? blankToNull(patch.notes) : cur.notes,
        updatedAt: ts,
        syncState: 'pending',
      };
      validate(next);
      const p = toPayload(next);
      await tx.run(
        `UPDATE routes SET expedition_id = ?, name = ?, travel_mode = ?, notes = ?, waypoints = ?,
           local_updated_at = ?, sync_state = 'pending' WHERE id = ?`,
        [p.expedition_id, p.name, p.travel_mode, p.notes, JSON.stringify(p.waypoints), ts, id],
      );
      await enqueue(tx, { table: ROUTES_TABLE, rowId: id, op: 'upsert', payload: p, now: ts });
      return next;
    });
  }

  async remove(id: string): Promise<void> {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      if (row.server_updated_at === null) {
        await discardPending(tx, ROUTES_TABLE, id);
        await tx.run('DELETE FROM routes WHERE id = ?', [id]);
      } else {
        await tx.run(
          "UPDATE routes SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
          [ts, ts, id],
        );
        await enqueue(tx, {
          table: ROUTES_TABLE,
          rowId: id,
          op: 'delete',
          payload: { id },
          now: ts,
        });
      }
    });
  }

  private async readRow(tx: Tx, id: string): Promise<RouteRow> {
    const row = await tx.first<RouteRow>(
      'SELECT * FROM routes WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    if (!row) throw new ValidationError('That route no longer exists.');
    return row;
  }
}

export const routesSpec: SyncTableSpec = {
  table: ROUTES_TABLE,
  async applyServerRow(tx, r, ownerId) {
    await tx.run(
      `INSERT INTO routes (id, owner_id, expedition_id, name, travel_mode, notes, waypoints, created_at,
         local_updated_at, server_updated_at, deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT (id) DO UPDATE SET
         expedition_id = excluded.expedition_id, name = excluded.name, travel_mode = excluded.travel_mode,
         notes = excluded.notes, waypoints = excluded.waypoints, local_updated_at = excluded.local_updated_at,
         server_updated_at = excluded.server_updated_at, deleted_at = excluded.deleted_at, sync_state = 'synced'`,
      [
        r.id,
        ownerId,
        (r.expedition_id as string | null) ?? null,
        String(r.name),
        String(r.travel_mode ?? 'walk'),
        (r.notes as string | null) ?? null,
        JSON.stringify(r.waypoints ?? []),
        String(r.created_at ?? r.updated_at),
        r.updated_at,
        r.updated_at,
        r.deleted_at,
      ],
    );
  },
};
