import { isValidLatLng, type LatLng } from '@wandering/geo';
import type { Tx } from './driver';
import { ValidationError, type RepositoryDeps, type SyncState } from './destinations';
import { uuidv7 } from './ids';
import { discardPending, enqueue } from './outbox';
import { parseServerTime, type SyncTableSpec } from './sync';

export const MOMENTS_TABLE = 'moments';

/**
 * A private memory (PRODUCT_SPEC M-1, ADR 0006). There is deliberately no visibility or audience
 * field: a Moment can never be shared. Sharing creates a separate Story (Phase 4).
 */
export interface Moment {
  id: string;
  ownerId: string;
  title: string | null;
  body: string | null;
  location: LatLng | null;
  placeName: string | null;
  /** When it happened (ISO 8601). */
  occurredAt: string;
  /** The IANA time zone it was written in (e.g. "Europe/Lisbon"), so its time reads as it did there. */
  tz: string | null;
  tags: string[];
  destinationId: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

export interface NewMoment {
  title?: string | null;
  body?: string | null;
  location?: LatLng | null;
  placeName?: string | null;
  occurredAt?: string;
  /** Defaults to the phone's current time zone. */
  tz?: string | null;
  tags?: string[];
  destinationId?: string | null;
}

export type MomentPatch = Partial<NewMoment>;

interface MomentRow {
  id: string;
  owner_id: string;
  title: string | null;
  body: string | null;
  lat: number | null;
  lng: number | null;
  place_name: string | null;
  occurred_at: string;
  tz: string | null;
  tags: string;
  destination_id: string | null;
  created_at: string;
  local_updated_at: string;
  server_updated_at: string | null;
  deleted_at: string | null;
  sync_state: SyncState;
}

const blank = (s: string | null | undefined) => !s || !s.trim();

const TIME_ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/;

/** The phone's current IANA time zone, or null when the platform can't tell. */
export function deviceTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && TIME_ZONE.test(tz) ? tz : null;
  } catch {
    return null;
  }
}
const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

/** Server timestamps arrive as e.g. 2027-05-01T06:30:00+00:00; store one ISO form so text sorting works. */
export const isoTime = (v: unknown): string => new Date(parseServerTime(String(v))).toISOString();

function validate(m: Moment): void {
  if (blank(m.title) && blank(m.body)) throw new ValidationError('Write a title or a few words.');
  if ((m.title ?? '').length > 200)
    throw new ValidationError('Keep the title under 200 characters.');
  if ((m.body ?? '').length > 20000)
    throw new ValidationError('That entry is too long (20,000 characters).');
  if ((m.placeName ?? '').length > 200) throw new ValidationError('That place name is too long.');
  if (m.location && !isValidLatLng(m.location))
    throw new ValidationError('That location is not on the map.');
  if (Number.isNaN(Date.parse(m.occurredAt)))
    throw new ValidationError('That date and time is not valid.');
  if (m.tags.length > 50) throw new ValidationError('A Moment can have up to 50 tags.');
  if (m.tz !== null && !TIME_ZONE.test(m.tz)) throw new ValidationError('Unknown time zone.');
}

function rowToMoment(r: MomentRow): Moment {
  return {
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    body: r.body,
    location: r.lat === null || r.lng === null ? null : { lat: r.lat, lng: r.lng },
    placeName: r.place_name,
    occurredAt: r.occurred_at,
    tz: r.tz ?? null,
    tags: JSON.parse(r.tags) as string[],
    destinationId: r.destination_id,
    createdAt: r.created_at,
    updatedAt: r.local_updated_at,
    syncState: r.sync_state,
  };
}

function toPayload(m: Moment) {
  return {
    id: m.id,
    title: m.title,
    body: m.body,
    lat: m.location?.lat ?? null,
    lng: m.location?.lng ?? null,
    place_name: m.placeName,
    occurred_at: m.occurredAt,
    tz: m.tz,
    tags: m.tags,
    destination_id: m.destinationId,
  };
}

const COLUMNS =
  'title = ?, body = ?, lat = ?, lng = ?, place_name = ?, occurred_at = ?, tz = ?, tags = ?, destination_id = ?';
const values = (m: Moment) => [
  m.title,
  m.body,
  m.location?.lat ?? null,
  m.location?.lng ?? null,
  m.placeName,
  m.occurredAt,
  m.tz,
  JSON.stringify(m.tags),
  m.destinationId,
];

export interface MomentFilter {
  /** Only Moments with this tag. */
  tag?: string;
  /** Case-insensitive text found in the title or body. */
  text?: string;
  destinationId?: string;
}

/** Private Moments, written to the encrypted local database first and synced through the outbox. */
export class MomentsRepository {
  constructor(private readonly deps: RepositoryDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  async list(filter: MomentFilter = {}): Promise<Moment[]> {
    let sql = 'SELECT * FROM moments WHERE owner_id = ? AND deleted_at IS NULL';
    const params: (string | number)[] = [this.deps.ownerId];
    if (filter.destinationId) {
      sql += ' AND destination_id = ?';
      params.push(filter.destinationId);
    }
    if (filter.tag) {
      sql += ' AND EXISTS (SELECT 1 FROM json_each(moments.tags) WHERE json_each.value = ?)';
      params.push(filter.tag);
    }
    if (filter.text?.trim()) {
      const like = `%${filter.text.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      sql +=
        " AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\' OR place_name LIKE ? ESCAPE '\\')";
      params.push(like, like, like);
    }
    sql += ' ORDER BY occurred_at DESC, id DESC';
    return (await this.deps.db.all<MomentRow>(sql, params)).map(rowToMoment);
  }

  async get(id: string): Promise<Moment | null> {
    const row = await this.deps.db.first<MomentRow>(
      'SELECT * FROM moments WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    return row ? rowToMoment(row) : null;
  }

  async create(input: NewMoment): Promise<Moment> {
    if (input.occurredAt !== undefined && Number.isNaN(Date.parse(input.occurredAt)))
      throw new ValidationError('That date and time is not valid.');
    const now = this.now();
    const ts = now.toISOString();
    const m: Moment = {
      id: uuidv7(this.deps.randomBytes, now.getTime()),
      ownerId: this.deps.ownerId,
      title: clean(input.title),
      body: clean(input.body),
      location: input.location ?? null,
      placeName: clean(input.placeName),
      occurredAt: input.occurredAt ? new Date(input.occurredAt).toISOString() : ts,
      tz: input.tz !== undefined ? input.tz : deviceTimeZone(),
      tags: input.tags ?? [],
      destinationId: input.destinationId ?? null,
      createdAt: ts,
      updatedAt: ts,
      syncState: 'pending',
    };
    validate(m);
    await this.deps.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO moments (id, owner_id, title, body, lat, lng, place_name, occurred_at, tz, tags, destination_id,
           created_at, local_updated_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [m.id, m.ownerId, ...values(m), ts, ts],
      );
      await enqueue(tx, {
        table: MOMENTS_TABLE,
        rowId: m.id,
        op: 'upsert',
        payload: toPayload(m),
        now: ts,
      });
    });
    return m;
  }

  async update(id: string, patch: MomentPatch): Promise<Moment> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const cur = rowToMoment(await this.readRow(tx, id));
      if (patch.occurredAt !== undefined && Number.isNaN(Date.parse(patch.occurredAt)))
        throw new ValidationError('That date and time is not valid.');
      const next: Moment = {
        ...cur,
        ...(patch.title !== undefined && { title: clean(patch.title) }),
        ...(patch.body !== undefined && { body: clean(patch.body) }),
        ...(patch.location !== undefined && { location: patch.location }),
        ...(patch.placeName !== undefined && { placeName: clean(patch.placeName) }),
        ...(patch.occurredAt !== undefined && {
          occurredAt: new Date(patch.occurredAt).toISOString(),
        }),
        ...(patch.tz !== undefined && { tz: patch.tz }),
        ...(patch.tags !== undefined && { tags: patch.tags }),
        ...(patch.destinationId !== undefined && { destinationId: patch.destinationId }),
        updatedAt: ts,
        syncState: 'pending',
      };
      validate(next);
      await tx.run(
        `UPDATE moments SET ${COLUMNS}, local_updated_at = ?, sync_state = 'pending' WHERE id = ?`,
        [...values(next), ts, id],
      );
      await enqueue(tx, {
        table: MOMENTS_TABLE,
        rowId: id,
        op: 'upsert',
        payload: toPayload(next),
        now: ts,
      });
      return next;
    });
  }

  /** Soft-deletes locally and queues the deletion. A Moment the server never saw is simply forgotten. */
  async remove(id: string): Promise<void> {
    const ts = this.now().toISOString();
    await this.deps.db.transaction(async (tx) => {
      const row = await this.readRow(tx, id);
      // Its photos go too. The server does the same for photos it knows; ones it never heard of are
      // tidied by PhotosRepository.uploadPending.
      await tx.run(
        "UPDATE moment_photos SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE moment_id = ? AND deleted_at IS NULL",
        [ts, ts, id],
      );
      if (row.server_updated_at === null) {
        await discardPending(tx, MOMENTS_TABLE, id);
        await tx.run('DELETE FROM moments WHERE id = ?', [id]);
      } else {
        await tx.run(
          "UPDATE moments SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
          [ts, ts, id],
        );
        await enqueue(tx, {
          table: MOMENTS_TABLE,
          rowId: id,
          op: 'delete',
          payload: { id },
          now: ts,
        });
      }
    });
  }

  private async readRow(tx: Tx, id: string): Promise<MomentRow> {
    const row = await tx.first<MomentRow>(
      'SELECT * FROM moments WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    if (!row) throw new ValidationError('That Moment no longer exists.');
    return row;
  }
}

export const momentsSpec: SyncTableSpec = {
  table: MOMENTS_TABLE,
  async applyServerRow(tx, r, ownerId) {
    const has = r.lat !== null && r.lat !== undefined && r.lng !== null && r.lng !== undefined;
    await tx.run(
      `INSERT INTO moments (id, owner_id, title, body, lat, lng, place_name, occurred_at, tz, tags, destination_id,
         created_at, local_updated_at, server_updated_at, deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT (id) DO UPDATE SET
         title = excluded.title, body = excluded.body, lat = excluded.lat, lng = excluded.lng,
         place_name = excluded.place_name, occurred_at = excluded.occurred_at, tz = excluded.tz, tags = excluded.tags,
         destination_id = excluded.destination_id, local_updated_at = excluded.local_updated_at,
         server_updated_at = excluded.server_updated_at, deleted_at = excluded.deleted_at, sync_state = 'synced'`,
      [
        r.id,
        ownerId,
        (r.title as string | null) ?? null,
        (r.body as string | null) ?? null,
        has ? Number(r.lat) : null,
        has ? Number(r.lng) : null,
        (r.place_name as string | null) ?? null,
        isoTime(r.occurred_at),
        (r.tz as string | null) ?? null,
        JSON.stringify(r.tags ?? []),
        (r.destination_id as string | null) ?? null,
        String(r.created_at ?? r.updated_at),
        r.updated_at,
        r.updated_at,
        r.deleted_at,
      ],
    );
  },
};
