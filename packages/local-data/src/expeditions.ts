import type { Tx } from './driver';
import { ValidationError, type RepositoryDeps, type SyncState } from './destinations';
import { uuidv7 } from './ids';
import { discardPending, enqueue } from './outbox';
import type { SyncTableSpec } from './sync';

export const EXPEDITIONS_TABLE = 'expeditions';

export type ExpeditionStatus = 'planning' | 'active' | 'completed' | 'abandoned';

export interface ItineraryStop {
  destinationId: string;
  notes?: string;
  /** Planned arrival and departure, e.g. 2027-05-01. */
  arrive?: string;
  depart?: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export type BookingKind =
  'flight' | 'stay' | 'train' | 'bus' | 'ferry' | 'car' | 'activity' | 'other';
export type BookingStatus = 'idea' | 'to_book' | 'booked' | 'cancelled';

/**
 * One leg or stay of a trip (ADR 0018): a flight, a hotel, a ferry. Times are local, as printed on
 * the ticket (2026-12-11T08:15), because each end of a flight is in its own time zone.
 */
export interface Booking {
  id: string;
  kind: BookingKind;
  status: BookingStatus;
  title: string;
  startsAt?: string;
  endsAt?: string;
  origin?: string;
  destination?: string;
  /** Airline, hotel or operator. */
  provider?: string;
  /** Booking reference or confirmation number. */
  reference?: string;
  price?: { amount: number; currency: string };
  notes?: string;
  /** Where "from" is on the map: an airport, or a place search done once on saving (ADR 0020). */
  originAt?: LatLngPoint;
  /** Where "to" is on the map. */
  destinationAt?: LatLngPoint;
}

export interface LatLngPoint {
  lat: number;
  lng: number;
}

/** Informational only: a name. It grants no access and is not linked to any account (ADR 0013). */
export interface Companion {
  name: string;
}

export interface Expedition {
  id: string;
  ownerId: string;
  title: string;
  description: string | null;
  regionName: string | null;
  startDate: string | null;
  endDate: string | null;
  budget: { amount: number; currency: string } | null;
  intention: string | null;
  prepNotes: string | null;
  status: ExpeditionStatus;
  itinerary: ItineraryStop[];
  checklist: ChecklistItem[];
  companions: Companion[];
  bookings: Booking[];
  /** The day planning was charted: all five planning steps done (ADR 0021). Earns a stamp. */
  chartedOn: string | null;
  /** The day the expedition was marked completed. Earns a second stamp. */
  completedOn: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

export type ExpeditionInput = Partial<
  Omit<Expedition, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'syncState'>
> & {
  title: string;
};

interface ExpeditionRow {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  region_name: string | null;
  start_date: string | null;
  end_date: string | null;
  budget_amount: number | null;
  budget_currency: string | null;
  intention: string | null;
  prep_notes: string | null;
  status: ExpeditionStatus;
  itinerary: string;
  checklist: string;
  companions: string;
  bookings: string;
  charted_on: string | null;
  completed_on: string | null;
  created_at: string;
  local_updated_at: string;
  server_updated_at: string | null;
  deleted_at: string | null;
  sync_state: SyncState;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
export const BOOKING_KINDS: readonly BookingKind[] = [
  'flight',
  'stay',
  'train',
  'bus',
  'ferry',
  'car',
  'activity',
  'other',
];
export const BOOKING_STATUSES: readonly BookingStatus[] = [
  'idea',
  'to_book',
  'booked',
  'cancelled',
];
export const MAX_BOOKINGS = 60;
const STATUSES: readonly ExpeditionStatus[] = ['planning', 'active', 'completed', 'abandoned'];

/** Wire form of a stop: only set keys are sent, matching the server's shape check. */
const stopToWire = (s: ItineraryStop) => ({
  destination_id: s.destinationId,
  ...(s.notes ? { notes: s.notes } : {}),
  ...(s.arrive ? { arrive: s.arrive } : {}),
  ...(s.depart ? { depart: s.depart } : {}),
});
const optText = (key: string, v: string | undefined) => {
  const t = v?.trim();
  return t ? { [key]: t } : {};
};

/** Wire form of a booking: only set keys are sent, matching the server's shape check. */
const bookingToWire = (b: Booking) => ({
  id: b.id,
  kind: b.kind,
  status: b.status,
  title: b.title.trim(),
  ...optText('starts_at', b.startsAt),
  ...optText('ends_at', b.endsAt),
  ...optText('origin', b.origin),
  ...optText('destination', b.destination),
  ...optText('provider', b.provider),
  ...optText('reference', b.reference),
  ...(b.price ? { price_amount: b.price.amount, price_currency: b.price.currency } : {}),
  ...optText('notes', b.notes),
  ...(b.originAt ? { origin_lat: b.originAt.lat, origin_lng: b.originAt.lng } : {}),
  ...(b.destinationAt
    ? { destination_lat: b.destinationAt.lat, destination_lng: b.destinationAt.lng }
    : {}),
});
const point = (lat: unknown, lng: unknown): LatLngPoint | undefined =>
  typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : undefined;
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
type BookingText =
  'startsAt' | 'endsAt' | 'origin' | 'destination' | 'provider' | 'reference' | 'notes';
const WIRE_TEXT: [BookingText, string][] = [
  ['startsAt', 'starts_at'],
  ['endsAt', 'ends_at'],
  ['origin', 'origin'],
  ['destination', 'destination'],
  ['provider', 'provider'],
  ['reference', 'reference'],
  ['notes', 'notes'],
];
const bookingFromWire = (w: Record<string, unknown>): Booking => {
  const b: Booking = {
    id: String(w.id),
    kind: (str(w.kind) ?? 'other') as BookingKind,
    status: (str(w.status) ?? 'idea') as BookingStatus,
    title: String(w.title ?? ''),
  };
  for (const [key, wire] of WIRE_TEXT) {
    const v = str(w[wire]);
    if (v) b[key] = v;
  }
  if (w.price_amount != null && typeof w.price_currency === 'string')
    b.price = { amount: Number(w.price_amount), currency: w.price_currency };
  const from = point(w.origin_lat, w.origin_lng);
  if (from) b.originAt = from;
  const to = point(w.destination_lat, w.destination_lng);
  if (to) b.destinationAt = to;
  return b;
};

const stopFromWire = (w: Record<string, unknown>): ItineraryStop => ({
  destinationId: String(w.destination_id),
  ...(typeof w.notes === 'string' ? { notes: w.notes } : {}),
  ...(typeof w.arrive === 'string' ? { arrive: w.arrive } : {}),
  ...(typeof w.depart === 'string' ? { depart: w.depart } : {}),
});

function validate(x: Expedition): void {
  if (!x.title.trim() || x.title.length > 200)
    throw new ValidationError('Give the expedition a title (up to 200 characters).');
  for (const d of [x.startDate, x.endDate])
    if (d !== null && !DATE.test(d)) throw new ValidationError('Dates must look like 2027-05-01.');
  for (const d of [x.chartedOn, x.completedOn])
    if (d !== null && !DATE.test(d))
      throw new ValidationError('Stamp dates must look like 2026-11-18.');
  if (x.startDate && x.endDate && x.endDate < x.startDate)
    throw new ValidationError('The expedition ends before it starts.');
  if (x.budget) {
    if (!Number.isFinite(x.budget.amount) || x.budget.amount < 0 || x.budget.amount >= 1e10)
      throw new ValidationError('The budget must be a positive amount.');
    if (!/^[A-Z]{3}$/.test(x.budget.currency))
      throw new ValidationError('Use a three-letter currency code, like EUR or AUD.');
  }
  if (!STATUSES.includes(x.status)) throw new ValidationError('Unknown expedition status.');
  if (x.itinerary.length > 100) throw new ValidationError('An itinerary can have up to 100 stops.');
  if (new Set(x.itinerary.map((s) => s.destinationId)).size !== x.itinerary.length)
    throw new ValidationError('A place can appear only once in an itinerary.');
  for (const s of x.itinerary) {
    for (const d of [s.arrive, s.depart])
      if (d !== undefined && !DATE.test(d))
        throw new ValidationError('Dates must look like 2027-05-01.');
    if ((s.notes ?? '').length > 2000)
      throw new ValidationError('Keep stop notes under 2,000 characters.');
  }
  if (x.checklist.length > 200) throw new ValidationError('A checklist can have up to 200 items.');
  for (const c of x.checklist)
    if (!c.label.trim() || c.label.length > 200)
      throw new ValidationError('Checklist items need a few words.');
  if (x.companions.length > 20) throw new ValidationError('Up to 20 companions.');
  for (const c of x.companions)
    if (!c.name.trim() || c.name.length > 80)
      throw new ValidationError('Companion names need 1 to 80 characters.');
  validateBookings(x.bookings);
}

function validateBookings(bookings: readonly Booking[]): void {
  if (bookings.length > MAX_BOOKINGS)
    throw new ValidationError(`An expedition can have up to ${MAX_BOOKINGS} bookings.`);
  if (new Set(bookings.map((b) => b.id)).size !== bookings.length)
    throw new ValidationError('Each booking needs its own id.');
  for (const b of bookings) {
    if (!b.id || b.id.length > 64) throw new ValidationError('Each booking needs its own id.');
    if (!BOOKING_KINDS.includes(b.kind)) throw new ValidationError('Unknown kind of booking.');
    if (!BOOKING_STATUSES.includes(b.status)) throw new ValidationError('Unknown booking status.');
    if (!b.title.trim() || b.title.length > 200)
      throw new ValidationError('Give the booking a name (up to 200 characters).');
    for (const t of [b.startsAt, b.endsAt])
      if (t !== undefined && t.trim() !== '' && !DATE_TIME.test(t.trim()))
        throw new ValidationError('Times must look like 2026-12-11 or 2026-12-11T08:15.');
    const limits: [string, string | undefined, number][] = [
      ['From', b.origin, 120],
      ['To', b.destination, 120],
      ['Airline or provider', b.provider, 120],
      ['Booking reference', b.reference, 64],
      ['Notes', b.notes, 2000],
    ];
    for (const [label, v, max] of limits)
      if ((v ?? '').trim().length > max)
        throw new ValidationError(`${label} can be up to ${max} characters.`);
    for (const p of [b.originAt, b.destinationAt])
      if (
        p &&
        !(
          Number.isFinite(p.lat) &&
          Math.abs(p.lat) <= 90 &&
          Number.isFinite(p.lng) &&
          Math.abs(p.lng) <= 180
        )
      )
        throw new ValidationError('A booking’s place on the map is out of range.');
    if (b.price) {
      if (!Number.isFinite(b.price.amount) || b.price.amount < 0 || b.price.amount >= 1e10)
        throw new ValidationError('The price must be a positive amount.');
      if (!/^[A-Z]{3}$/.test(b.price.currency))
        throw new ValidationError('Use a three-letter currency code, like EUR or AUD.');
    }
  }
}

const blankToNull = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

function rowToExpedition(r: ExpeditionRow): Expedition {
  return {
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    description: r.description,
    regionName: r.region_name,
    startDate: r.start_date,
    endDate: r.end_date,
    budget:
      r.budget_amount === null || r.budget_currency === null
        ? null
        : { amount: Number(r.budget_amount), currency: r.budget_currency },
    intention: r.intention,
    prepNotes: r.prep_notes,
    status: r.status,
    itinerary: (JSON.parse(r.itinerary) as Record<string, unknown>[]).map(stopFromWire),
    checklist: JSON.parse(r.checklist) as ChecklistItem[],
    companions: JSON.parse(r.companions) as Companion[],
    bookings: (JSON.parse(r.bookings ?? '[]') as Record<string, unknown>[]).map(bookingFromWire),
    chartedOn: r.charted_on ?? null,
    completedOn: r.completed_on ?? null,
    createdAt: r.created_at,
    updatedAt: r.local_updated_at,
    syncState: r.sync_state,
  };
}

const toPayload = (x: Expedition) => ({
  id: x.id,
  title: x.title,
  description: x.description,
  region_name: x.regionName,
  start_date: x.startDate,
  end_date: x.endDate,
  budget_amount: x.budget?.amount ?? null,
  budget_currency: x.budget?.currency ?? null,
  intention: x.intention,
  prep_notes: x.prepNotes,
  status: x.status,
  itinerary: x.itinerary.map(stopToWire),
  checklist: x.checklist.map((c) => ({ id: c.id, label: c.label.trim(), done: c.done })),
  companions: x.companions.map((c) => ({ name: c.name.trim() })),
  bookings: x.bookings.map(bookingToWire),
  charted_on: x.chartedOn,
  completed_on: x.completedOn,
});

const values = (x: Expedition) => {
  const p = toPayload(x);
  return [
    p.title,
    p.description,
    p.region_name,
    p.start_date,
    p.end_date,
    p.budget_amount,
    p.budget_currency,
    p.intention,
    p.prep_notes,
    p.status,
    JSON.stringify(p.itinerary),
    JSON.stringify(p.checklist),
    JSON.stringify(p.companions),
    JSON.stringify(p.bookings),
    p.charted_on,
    p.completed_on,
  ];
};

export class ExpeditionsRepository {
  constructor(private readonly deps: RepositoryDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Planning first (soonest start first), then the rest, most recent first. */
  async list(): Promise<Expedition[]> {
    const rows = await this.deps.db.all<ExpeditionRow>(
      `SELECT * FROM expeditions WHERE owner_id = ? AND deleted_at IS NULL
        ORDER BY CASE status WHEN 'planning' THEN 0 WHEN 'active' THEN 0 ELSE 1 END,
                 CASE WHEN status IN ('planning','active') THEN coalesce(start_date, '9999') END,
                 created_at DESC`,
      [this.deps.ownerId],
    );
    return rows.map(rowToExpedition);
  }

  async get(id: string): Promise<Expedition | null> {
    const row = await this.deps.db.first<ExpeditionRow>(
      'SELECT * FROM expeditions WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    return row ? rowToExpedition(row) : null;
  }

  async create(input: ExpeditionInput): Promise<Expedition> {
    const now = this.now();
    const ts = now.toISOString();
    const x: Expedition = {
      id: uuidv7(this.deps.randomBytes, now.getTime()),
      ownerId: this.deps.ownerId,
      title: input.title.trim(),
      description: blankToNull(input.description),
      regionName: blankToNull(input.regionName),
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      budget: input.budget ?? null,
      intention: blankToNull(input.intention),
      prepNotes: blankToNull(input.prepNotes),
      status: input.status ?? 'planning',
      itinerary: input.itinerary ?? [],
      checklist: input.checklist ?? [],
      companions: input.companions ?? [],
      bookings: input.bookings ?? [],
      chartedOn: input.chartedOn ?? null,
      completedOn: input.completedOn ?? null,
      createdAt: ts,
      updatedAt: ts,
      syncState: 'pending',
    };
    validate(x);
    await this.deps.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO expeditions (id, owner_id, title, description, region_name, start_date, end_date, budget_amount,
           budget_currency, intention, prep_notes, status, itinerary, checklist, companions, bookings,
           charted_on, completed_on, created_at, local_updated_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [x.id, x.ownerId, ...values(x), ts, ts],
      );
      await enqueue(tx, {
        table: EXPEDITIONS_TABLE,
        rowId: x.id,
        op: 'upsert',
        payload: toPayload(x),
        now: ts,
      });
    });
    return x;
  }

  /** Changes any part of an expedition, including its lists, in one version-checked change. */
  async update(
    id: string,
    change: (cur: Expedition) => Partial<ExpeditionInput>,
  ): Promise<Expedition> {
    const ts = this.now().toISOString();
    return this.deps.db.transaction(async (tx) => {
      const cur = rowToExpedition(await this.readRow(tx, id));
      const patch = change(cur);
      const next: Expedition = {
        ...cur,
        ...patch,
        title: (patch.title ?? cur.title).trim(),
        description:
          patch.description !== undefined ? blankToNull(patch.description) : cur.description,
        regionName: patch.regionName !== undefined ? blankToNull(patch.regionName) : cur.regionName,
        intention: patch.intention !== undefined ? blankToNull(patch.intention) : cur.intention,
        prepNotes: patch.prepNotes !== undefined ? blankToNull(patch.prepNotes) : cur.prepNotes,
        updatedAt: ts,
        syncState: 'pending',
      };
      validate(next);
      await tx.run(
        `UPDATE expeditions SET title = ?, description = ?, region_name = ?, start_date = ?, end_date = ?,
           budget_amount = ?, budget_currency = ?, intention = ?, prep_notes = ?, status = ?, itinerary = ?,
           checklist = ?, companions = ?, bookings = ?, charted_on = ?, completed_on = ?,
           local_updated_at = ?, sync_state = 'pending'
         WHERE id = ?`,
        [...values(next), ts, id],
      );
      await enqueue(tx, {
        table: EXPEDITIONS_TABLE,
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
      // Its ticket files go with it. The server does the same for the ones it knows (ADR 0018);
      // files it never heard of are tidied away by DocumentsRepository.uploadPending.
      await tx.run(
        `UPDATE expedition_documents SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending'
          WHERE expedition_id = ? AND deleted_at IS NULL`,
        [ts, ts, id],
      );
      if (row.server_updated_at === null) {
        await discardPending(tx, EXPEDITIONS_TABLE, id);
        await tx.run('DELETE FROM expeditions WHERE id = ?', [id]);
      } else {
        await tx.run(
          "UPDATE expeditions SET deleted_at = ?, local_updated_at = ?, sync_state = 'pending' WHERE id = ?",
          [ts, ts, id],
        );
        await enqueue(tx, {
          table: EXPEDITIONS_TABLE,
          rowId: id,
          op: 'delete',
          payload: { id },
          now: ts,
        });
      }
    });
  }

  private async readRow(tx: Tx, id: string): Promise<ExpeditionRow> {
    const row = await tx.first<ExpeditionRow>(
      'SELECT * FROM expeditions WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [id, this.deps.ownerId],
    );
    if (!row) throw new ValidationError('That expedition no longer exists.');
    return row;
  }
}

/** Moves one item in a list to a new index (used for itinerary order). Pure. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

export const expeditionsSpec: SyncTableSpec = {
  table: EXPEDITIONS_TABLE,
  async applyServerRow(tx, r, ownerId) {
    await tx.run(
      `INSERT INTO expeditions (id, owner_id, title, description, region_name, start_date, end_date, budget_amount,
         budget_currency, intention, prep_notes, status, itinerary, checklist, companions, bookings,
         charted_on, completed_on, created_at, local_updated_at, server_updated_at, deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT (id) DO UPDATE SET
         title = excluded.title, description = excluded.description, region_name = excluded.region_name,
         start_date = excluded.start_date, end_date = excluded.end_date, budget_amount = excluded.budget_amount,
         budget_currency = excluded.budget_currency, intention = excluded.intention, prep_notes = excluded.prep_notes,
         status = excluded.status, itinerary = excluded.itinerary, checklist = excluded.checklist,
         companions = excluded.companions, bookings = excluded.bookings,
         charted_on = excluded.charted_on, completed_on = excluded.completed_on,
         local_updated_at = excluded.local_updated_at,
         server_updated_at = excluded.server_updated_at, deleted_at = excluded.deleted_at, sync_state = 'synced'`,
      [
        r.id,
        ownerId,
        String(r.title),
        (r.description as string | null) ?? null,
        (r.region_name as string | null) ?? null,
        (r.start_date as string | null) ?? null,
        (r.end_date as string | null) ?? null,
        r.budget_amount == null ? null : Number(r.budget_amount),
        (r.budget_currency as string | null) ?? null,
        (r.intention as string | null) ?? null,
        (r.prep_notes as string | null) ?? null,
        String(r.status ?? 'planning'),
        JSON.stringify(r.itinerary ?? []),
        JSON.stringify(r.checklist ?? []),
        JSON.stringify(r.companions ?? []),
        JSON.stringify(r.bookings ?? []),
        (r.charted_on as string | null) ?? null,
        (r.completed_on as string | null) ?? null,
        String(r.created_at ?? r.updated_at),
        r.updated_at,
        r.updated_at,
        r.deleted_at,
      ],
    );
  },
};
