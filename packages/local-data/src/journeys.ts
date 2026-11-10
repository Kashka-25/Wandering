import { haversineDistanceM, simplifyPath, type LatLng } from '@wandering/geo';
import type { Tx } from './driver';
import { ValidationError, type RepositoryDeps, type SyncState } from './destinations';
import { uuidv7 } from './ids';
import { discardPending, enqueue } from './outbox';
import type { TravelMode } from './routes';
import { isoTime } from './moments';
import type { SyncTableSpec } from './sync';

export const JOURNEYS_TABLE = 'journeys';

/**
 * A recorded journey (PRODUCT_SPEC J-1, J-4; ADR 0008, ADR 0015).
 *
 * While it is being recorded it lives only on this phone, with its raw GPS points. When it is
 * finished it is saved: its path is simplified for drawing, and that one record syncs. The raw
 * points stay on the phone (their upload, with retention, arrives in Phase 3b).
 */
export type JourneyStatus = 'recording' | 'paused' | 'saved';

export interface Journey {
  id: string;
  ownerId: string;
  title: string;
  notes: string | null;
  travelMode: TravelMode;
  status: JourneyStatus;
  startedAt: string;
  /** Set when the journey is finished. */
  endedAt: string | null;
  distanceM: number;
  /** Time spent moving, in seconds (pauses and standing still don't count). */
  movingS: number;
  /** The simplified path of a saved journey. Empty while recording (read the points instead). */
  path: LatLng[];
  expeditionId: string | null;
  plannedRouteId: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

export interface TrackPoint {
  /** When the fix was taken (ISO 8601). */
  recordedAt: string;
  lat: number;
  lng: number;
  /** Horizontal accuracy in metres, when the device reports it. */
  accuracyM?: number | null;
  altitudeM?: number | null;
  speedMps?: number | null;
  heading?: number | null;
}

export interface StoredTrackPoint extends TrackPoint {
  /** Increases each time a paused journey resumes; distance never bridges a pause. */
  segment: number;
}

interface JourneyRow {
  id: string;
  owner_id: string;
  title: string;
  notes: string | null;
  travel_mode: TravelMode;
  status: JourneyStatus;
  started_at: string;
  ended_at: string | null;
  distance_m: number;
  moving_s: number;
  path: string;
  current_segment: number;
  expedition_id: string | null;
  planned_route_id: string | null;
  created_at: string;
  local_updated_at: string;
  server_updated_at: string | null;
  deleted_at: string | null;
  sync_state: SyncState;
}

/** Points per call to the server's upload_track_points. */
export const POINTS_PER_UPLOAD = 500;

/** One raw point as the server's upload_track_points takes it. */
export interface UploadTrackPoint {
  recorded_at: string;
  segment: number;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  altitude_m: number | null;
  speed_mps: number | null;
  heading: number | null;
}

interface PointRow {
  recorded_at: string;
  segment: number;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  altitude_m: number | null;
  speed_mps: number | null;
  heading: number | null;
}

// ---------------------------------------------------------------------------------------------
// Filtering (ADR 0008): runs before a point is kept.
// ---------------------------------------------------------------------------------------------

/** Fixes less accurate than this are dropped. */
export const MAX_ACCURACY_M = 50;
/** Moves shorter than this from the last kept point are stationary jitter. */
export const MIN_MOVE_M = 8;
/** Faster than this between two fixes is a GPS jump, not travel (m/s). */
export const MAX_SPEED_MPS: Record<TravelMode, number> = {
  walk: 7,
  cycle: 25,
  drive: 70,
  transit: 100,
  boat: 40,
  flight: 300,
};
/** Slower than this counts as standing still for moving time (m/s). */
const MOVING_MPS = 0.3;
/** Gaps longer than this (s) between fixes don't count as moving time. */
const MAX_MOVING_GAP_S = 120;
/** Simplification tolerance for the saved path (metres, ADR 0008). */
const SIMPLIFY_M = 5;
const MAX_PATH_POINTS = 5000;

export type PointVerdict = 'keep' | 'inaccurate' | 'jitter' | 'jump' | 'out-of-order';

/** Decides whether a new fix is kept, given the last kept fix in the same segment. Pure. */
export function judgePoint(prev: TrackPoint | null, p: TrackPoint, mode: TravelMode): PointVerdict {
  if (p.accuracyM != null && p.accuracyM > MAX_ACCURACY_M) return 'inaccurate';
  if (!prev) return 'keep';
  const dt = (Date.parse(p.recordedAt) - Date.parse(prev.recordedAt)) / 1000;
  if (!(dt > 0)) return 'out-of-order';
  const d = haversineDistanceM(prev, p);
  if (d < MIN_MOVE_M) return 'jitter';
  if (d / dt > MAX_SPEED_MPS[mode]) return 'jump';
  return 'keep';
}

/** Distance and moving time of kept points, never bridging a pause. Pure. */
export function trackTotals(points: readonly StoredTrackPoint[]): {
  distanceM: number;
  movingS: number;
} {
  let distanceM = 0;
  let movingS = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as StoredTrackPoint;
    const b = points[i] as StoredTrackPoint;
    if (a.segment !== b.segment) continue;
    const d = haversineDistanceM(a, b);
    const dt = (Date.parse(b.recordedAt) - Date.parse(a.recordedAt)) / 1000;
    distanceM += d;
    if (dt > 0 && dt <= MAX_MOVING_GAP_S && d / dt >= MOVING_MPS) movingS += dt;
  }
  return { distanceM, movingS: Math.round(movingS) };
}

/** The path to keep for a saved journey: simplified, and never more than 5,000 points. */
export function simplifiedPath(points: readonly LatLng[]): LatLng[] {
  let tolerance = SIMPLIFY_M;
  let path = simplifyPath(
    points.map((p) => ({ lat: p.lat, lng: p.lng })),
    tolerance,
  );
  while (path.length > MAX_PATH_POINTS) {
    tolerance *= 2;
    path = simplifyPath(path, tolerance);
  }
  return path;
}

// ---------------------------------------------------------------------------------------------

const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

function rowToJourney(r: JourneyRow): Journey {
  return {
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    notes: r.notes,
    travelMode: r.travel_mode,
    status: r.status,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    distanceM: Number(r.distance_m),
    movingS: Number(r.moving_s),
    path: (JSON.parse(r.path) as [number, number][]).map(([lng, lat]) => ({ lat, lng })),
    expeditionId: r.expedition_id,
    plannedRouteId: r.planned_route_id,
    createdAt: r.created_at,
    updatedAt: r.local_updated_at,
    syncState: r.sync_state,
  };
}

const pointFromRow = (r: PointRow): StoredTrackPoint => ({
  recordedAt: r.recorded_at,
  segment: r.segment,
  lat: r.lat,
  lng: r.lng,
  accuracyM: r.accuracy_m,
  altitudeM: r.altitude_m,
  speedMps: r.speed_mps,
  heading: r.heading,
});

const toPayload = (j: Journey) => ({
  id: j.id,
  title: j.title,
  notes: j.notes,
  travel_mode: j.travelMode,
  source: 'manual',
  status: 'saved',
  started_at: j.startedAt,
  ended_at: j.endedAt,
  distance_m: round(j.distanceM, 1),
  moving_s: j.movingS,
  path: j.path.map((p) => [round(p.lng, 6), round(p.lat, 6)]),
  expedition_id: j.expeditionId,
  planned_route_id: j.plannedRouteId,
});

export interface JourneyStart {
  title: string;
  travelMode?: TravelMode;
  plannedRouteId?: string | null;
  expeditionId?: string | null;
}

export type JourneyEdit = Partial<
  Pick<Journey, 'title' | 'notes' | 'travelMode' | 'expeditionId' | 'plannedRouteId'>
>;

export class JourneysRepository {
  constructor(private readonly deps: RepositoryDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Saved journeys, most recent first. */
  async list(): Promise<Journey[]> {
    const rows = await this.deps.db.all<JourneyRow>(
      `SELECT * FROM journeys WHERE owner_id = ? AND status = 'saved' AND deleted_at IS NULL
        ORDER BY started_at DESC, id DESC`,
      [this.deps.ownerId],
    );
    return rows.map(rowToJourney);
  }

  /** The journey being recorded (or paused), if any. There is only ever one. */
  async active(): Promise<Journey | null> {
    const row = await this.deps.db.first<JourneyRow>(
      `SELECT * FROM journeys WHERE owner_id = ? AND status IN ('recording','paused') AND deleted_at IS NULL`,
      [this.deps.ownerId],
    );
    return row ? rowToJourney(row) : null;
  }

  async get(id: string): Promise<Journey | null> {
    const row = await this.deps.db.first<JourneyRow>(
      'SELECT * FROM journeys WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    return row ? rowToJourney(row) : null;
  }

  /** The kept GPS points of a journey on this phone, in order. */
  async points(id: string): Promise<StoredTrackPoint[]> {
    const rows = await this.deps.db.all<PointRow>(
      'SELECT * FROM track_points WHERE journey_id = ? ORDER BY recorded_at',
      [id],
    );
    return rows.map(pointFromRow);
  }

  /** Starts recording. Nothing is uploaded until the journey is finished and saved. */
  async start(input: JourneyStart): Promise<Journey> {
    if (await this.active()) throw new ValidationError('A journey is already being recorded.');
    const now = this.now();
    const ts = now.toISOString();
    const title = input.title.trim();
    if (!title || title.length > 200)
      throw new ValidationError('Give the journey a name (up to 200 characters).');
    const j: Journey = {
      id: uuidv7(this.deps.randomBytes, now.getTime()),
      ownerId: this.deps.ownerId,
      title,
      notes: null,
      travelMode: input.travelMode ?? 'walk',
      status: 'recording',
      startedAt: ts,
      endedAt: null,
      distanceM: 0,
      movingS: 0,
      path: [],
      expeditionId: input.expeditionId ?? null,
      plannedRouteId: input.plannedRouteId ?? null,
      createdAt: ts,
      updatedAt: ts,
      syncState: 'pending',
    };
    await this.deps.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO journeys (id, owner_id, title, travel_mode, status, started_at, expedition_id, planned_route_id,
           created_at, local_updated_at, sync_state)
         VALUES (?, ?, ?, ?, 'recording', ?, ?, ?, ?, ?, 'pending')`,
        [j.id, j.ownerId, j.title, j.travelMode, ts, j.expeditionId, j.plannedRouteId, ts, ts],
      );
    });
    return j;
  }

  /**
   * Adds fixes to the journey being recorded, keeping only the ones that pass the filter.
   * Returns how many were kept. Points arriving while paused are ignored.
   */
  async addPoints(id: string, fixes: readonly TrackPoint[]): Promise<number> {
    return this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      if (row.status !== 'recording') return 0;
      const last = await tx.first<PointRow>(
        'SELECT * FROM track_points WHERE journey_id = ? AND segment = ? ORDER BY recorded_at DESC LIMIT 1',
        [id, row.current_segment],
      );
      let prev: StoredTrackPoint | null = last ? pointFromRow(last) : null;
      let { distance_m: distanceM, moving_s: movingS } = row;
      let kept = 0;
      for (const p of [...fixes].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))) {
        if (judgePoint(prev, p, row.travel_mode) !== 'keep') continue;
        const point: StoredTrackPoint = {
          ...p,
          recordedAt: new Date(p.recordedAt).toISOString(),
          segment: row.current_segment,
        };
        if (prev) {
          const t = trackTotals([prev, point]);
          distanceM += t.distanceM;
          movingS += t.movingS;
        }
        await tx.run(
          `INSERT OR IGNORE INTO track_points (journey_id, recorded_at, segment, lat, lng, accuracy_m, altitude_m,
             speed_mps, heading) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            point.recordedAt,
            point.segment,
            point.lat,
            point.lng,
            point.accuracyM ?? null,
            point.altitudeM ?? null,
            point.speedMps ?? null,
            point.heading ?? null,
          ],
        );
        prev = point;
        kept++;
      }
      if (kept)
        await tx.run('UPDATE journeys SET distance_m = ?, moving_s = ? WHERE id = ?', [
          distanceM,
          movingS,
          id,
        ]);
      return kept;
    });
  }

  async pause(id: string): Promise<void> {
    await this.setStatus(id, 'recording', 'paused', false);
  }

  /** Resumes recording in a new segment, so the distance never bridges the pause. */
  async resume(id: string): Promise<void> {
    await this.setStatus(id, 'paused', 'recording', true);
  }

  /**
   * Finishes the journey: works out the totals from the kept points, simplifies the path for
   * drawing, and saves it. Saving queues the one upload.
   */
  async finish(id: string, edit: { title?: string; notes?: string | null } = {}): Promise<Journey> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      if (row.status === 'saved') throw new ValidationError('That journey is already saved.');
      const points = (
        await tx.all<PointRow>(
          'SELECT * FROM track_points WHERE journey_id = ? ORDER BY recorded_at',
          [id],
        )
      ).map(pointFromRow);
      const totals = trackTotals(points);
      const lastAt = points.at(-1)?.recordedAt;
      const endedAt = lastAt && lastAt > row.started_at ? lastAt : ts;
      const journey: Journey = {
        ...rowToJourney(row),
        title: clean(edit.title) ?? row.title,
        notes: edit.notes !== undefined ? clean(edit.notes) : row.notes,
        status: 'saved',
        endedAt,
        distanceM: totals.distanceM,
        // Never more moving time than the journey lasted (from its first fix, if that came first).
        movingS: Math.min(
          totals.movingS,
          Math.floor(
            (Date.parse(endedAt) -
              Math.min(Date.parse(row.started_at), Date.parse(points[0]?.recordedAt ?? endedAt))) /
              1000,
          ),
        ),
        path: simplifiedPath(points),
        updatedAt: ts,
        syncState: 'pending',
      };
      if (journey.title.length > 200)
        throw new ValidationError('Give the journey a name (up to 200 characters).');
      await tx.run(
        `UPDATE journeys SET title = ?, notes = ?, status = 'saved', ended_at = ?, distance_m = ?, moving_s = ?,
           path = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?`,
        [
          journey.title,
          journey.notes,
          journey.endedAt,
          journey.distanceM,
          journey.movingS,
          JSON.stringify(journey.path.map((p) => [p.lng, p.lat])),
          ts,
          id,
        ],
      );
      await enqueue(tx, {
        table: JOURNEYS_TABLE,
        rowId: id,
        op: 'upsert',
        payload: toPayload(journey),
        now: ts,
      });
      return journey;
    });
  }

  /** Throws away a journey that is still being recorded, with its points. Nothing was ever sent. */
  async discard(id: string): Promise<void> {
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      if (row.status === 'saved')
        throw new ValidationError('A saved journey is removed, not discarded.');
      await tx.run('DELETE FROM track_points WHERE journey_id = ?', [id]);
      await tx.run('DELETE FROM journeys WHERE id = ?', [id]);
    });
  }

  /** Edits a saved journey's description and links. The recording itself is fixed. */
  async update(id: string, edit: JourneyEdit): Promise<Journey> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      const cur = rowToJourney(row);
      const next: Journey = {
        ...cur,
        ...(edit.title !== undefined && { title: edit.title.trim() }),
        ...(edit.notes !== undefined && { notes: clean(edit.notes) }),
        ...(edit.travelMode !== undefined && { travelMode: edit.travelMode }),
        ...(edit.expeditionId !== undefined && { expeditionId: edit.expeditionId }),
        ...(edit.plannedRouteId !== undefined && { plannedRouteId: edit.plannedRouteId }),
        updatedAt: ts,
      };
      if (!next.title || next.title.length > 200)
        throw new ValidationError('Give the journey a name (up to 200 characters).');
      if ((next.notes ?? '').length > 5000)
        throw new ValidationError('Keep journey notes under 5,000 characters.');
      const saved = row.status === 'saved';
      await tx.run(
        `UPDATE journeys SET title = ?, notes = ?, travel_mode = ?, expedition_id = ?, planned_route_id = ?,
           local_updated_at = ?${saved ? ", sync_state = 'pending'" : ''} WHERE id = ?`,
        [next.title, next.notes, next.travelMode, next.expeditionId, next.plannedRouteId, ts, id],
      );
      if (saved)
        await enqueue(tx, {
          table: JOURNEYS_TABLE,
          rowId: id,
          op: 'upsert',
          payload: toPayload({ ...next, syncState: 'pending' }),
          now: ts,
        });
      return { ...next, syncState: saved ? 'pending' : cur.syncState };
    });
  }

  /** Removes a saved journey from every device, and its points from this phone. */
  async remove(id: string): Promise<void> {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      await tx.run('DELETE FROM track_points WHERE journey_id = ?', [id]);
      if (row.server_updated_at === null) {
        await discardPending(tx, JOURNEYS_TABLE, id);
        await tx.run('DELETE FROM journeys WHERE id = ?', [id]);
      } else {
        await tx.run(
          "UPDATE journeys SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
          [ts, ts, id],
        );
        await enqueue(tx, {
          table: JOURNEYS_TABLE,
          rowId: id,
          op: 'delete',
          payload: { id },
          now: ts,
        });
      }
    });
  }

  /**
   * Backs up the raw points of saved journeys the server already has (DATABASE_SCHEMA §3), in
   * batches of up to 500. Retries are safe: the server ignores points it already holds. A journey
   * is marked done only once every batch is accepted, so an interrupted backup starts again.
   */
  async backUpPoints(
    upload: (journeyId: string, points: UploadTrackPoint[]) => Promise<void>,
  ): Promise<{ backedUp: number }> {
    const due = await this.deps.db.all<{ id: string }>(
      `SELECT id FROM journeys WHERE owner_id = ? AND status = 'saved' AND deleted_at IS NULL
         AND server_updated_at IS NOT NULL AND points_backed_up_at IS NULL ORDER BY started_at`,
      [this.deps.ownerId],
    );
    let backedUp = 0;
    for (const { id } of due) {
      const rows = await this.deps.db.all<PointRow>(
        'SELECT * FROM track_points WHERE journey_id = ? ORDER BY recorded_at',
        [id],
      );
      for (let i = 0; i < rows.length; i += POINTS_PER_UPLOAD) {
        await upload(
          id,
          rows.slice(i, i + POINTS_PER_UPLOAD).map((r) => ({
            recorded_at: r.recorded_at,
            segment: r.segment,
            lat: r.lat,
            lng: r.lng,
            accuracy_m: r.accuracy_m,
            altitude_m: r.altitude_m,
            speed_mps: r.speed_mps,
            heading: r.heading,
          })),
        );
      }
      const ts = this.now().toISOString();
      await this.deps.db.transaction((tx) =>
        tx.run('UPDATE journeys SET points_backed_up_at = ? WHERE id = ?', [ts, id]),
      );
      backedUp += 1;
    }
    return { backedUp };
  }

  /**
   * Applies the owner's retention choice on this phone too: raw points of journeys saved longer
   * ago than `days` are removed (the simplified path stays). `null` keeps them forever.
   */
  async purgeOldPoints(days: number | null): Promise<number> {
    if (days === null) return 0;
    const cutoff = new Date(this.now().getTime() - days * 86_400_000).toISOString();
    return this.deps.db.transaction(async (tx) => {
      const old = await tx.all<{ id: string }>(
        `SELECT id FROM journeys WHERE owner_id = ? AND status = 'saved' AND ended_at < ?
           AND points_backed_up_at IS NOT NULL`,
        [this.deps.ownerId, cutoff],
      );
      for (const { id } of old) await tx.run('DELETE FROM track_points WHERE journey_id = ?', [id]);
      return old.length;
    });
  }

  private async setStatus(id: string, from: JourneyStatus, to: JourneyStatus, newSegment: boolean) {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      if (row.status !== from) return;
      await tx.run(
        `UPDATE journeys SET status = ?, current_segment = current_segment + ?, local_updated_at = ? WHERE id = ?`,
        [to, newSegment ? 1 : 0, ts, id],
      );
    });
  }

  private async readRow(tx: Tx, id: string): Promise<JourneyRow> {
    const row = await tx.first<JourneyRow>(
      'SELECT * FROM journeys WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    if (!row) throw new ValidationError('That journey no longer exists.');
    return row;
  }
}

export const journeysSpec: SyncTableSpec = {
  table: JOURNEYS_TABLE,
  async applyServerRow(tx, r, ownerId) {
    await tx.run(
      `INSERT INTO journeys (id, owner_id, title, notes, travel_mode, status, started_at, ended_at, distance_m,
         moving_s, path, expedition_id, planned_route_id, created_at, local_updated_at, server_updated_at,
         deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, 'saved', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT (id) DO UPDATE SET
         title = excluded.title, notes = excluded.notes, travel_mode = excluded.travel_mode, status = 'saved',
         started_at = excluded.started_at, ended_at = excluded.ended_at, distance_m = excluded.distance_m,
         moving_s = excluded.moving_s, path = excluded.path, expedition_id = excluded.expedition_id,
         planned_route_id = excluded.planned_route_id, local_updated_at = excluded.local_updated_at,
         server_updated_at = excluded.server_updated_at, deleted_at = excluded.deleted_at, sync_state = 'synced'`,
      [
        r.id,
        ownerId,
        String(r.title),
        (r.notes as string | null) ?? null,
        String(r.travel_mode ?? 'walk'),
        isoTime(r.started_at),
        isoTime(r.ended_at),
        Number(r.distance_m ?? 0),
        Number(r.moving_s ?? 0),
        JSON.stringify(r.path ?? []),
        (r.expedition_id as string | null) ?? null,
        (r.planned_route_id as string | null) ?? null,
        String(r.created_at ?? r.updated_at),
        r.updated_at,
        r.updated_at,
        r.deleted_at,
      ],
    );
  },
};
