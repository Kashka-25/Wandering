import { isValidLatLng } from '@wandering/geo';
import { ValidationError, type RepositoryDeps } from './destinations';
import { uuidv7 } from './ids';

/** How well the birth time is known (Celestial Atlas proposal §3.4). */
export type TimeAccuracy = 'exact' | 'window' | 'unknown';

/**
 * Birth details for the Celestial Atlas. Sensitive: they stay on this phone (no outbox, no sync),
 * and deleting them removes the row for good.
 */
export interface BirthChart {
  id: string;
  label: string;
  /** YYYY-MM-DD, local to the birthplace. */
  birthDate: string;
  /** HH:MM local, for an exact time. */
  birthTime: string | null;
  timeAccuracy: TimeAccuracy;
  /** HH:MM local, the earliest and latest it could have been, for a time window. */
  windowStart: string | null;
  windowEnd: string | null;
  placeName: string;
  lat: number;
  lng: number;
  /** IANA zone of the birthplace, e.g. "Australia/Sydney". */
  tzName: string;
  /** The offset used (seconds east of UTC), when there is a time. */
  utcOffsetSeconds: number | null;
  /** True when the person entered the offset themselves. */
  offsetOverridden: boolean;
  /** The birth moment in UTC (the middle of a window), or null when the time is unknown. */
  utcInstant: string | null;
  /** Which engine and time zone data worked out utcInstant, e.g. "astronomy-engine, tz 2026f". */
  engineVersion: string;
  createdAt: string;
  updatedAt: string;
}

export type BirthChartInput = Omit<BirthChart, 'id' | 'label' | 'createdAt' | 'updatedAt'>;

interface BirthChartRow {
  id: string;
  owner_id: string;
  label: string;
  birth_date: string;
  birth_time: string | null;
  time_accuracy: TimeAccuracy;
  window_start: string | null;
  window_end: string | null;
  place_name: string;
  lat: number;
  lng: number;
  tz_name: string;
  utc_offset_seconds: number | null;
  offset_overridden: number;
  utc_instant: string | null;
  engine_version: string;
  created_at: string;
  updated_at: string;
}

const rowToChart = (r: BirthChartRow): BirthChart => ({
  id: r.id,
  label: r.label,
  birthDate: r.birth_date,
  birthTime: r.birth_time,
  timeAccuracy: r.time_accuracy,
  windowStart: r.window_start,
  windowEnd: r.window_end,
  placeName: r.place_name,
  lat: Number(r.lat),
  lng: Number(r.lng),
  tzName: r.tz_name,
  utcOffsetSeconds: r.utc_offset_seconds === null ? null : Number(r.utc_offset_seconds),
  offsetOverridden: Number(r.offset_overridden) === 1,
  utcInstant: r.utc_instant,
  engineVersion: r.engine_version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Checks birth details before they are kept. Messages are written for people. */
export function validateBirthChart(c: BirthChartInput): void {
  if (!DATE.test(c.birthDate)) throw new ValidationError('Choose the date of birth.');
  if (c.birthDate < '1800-01-01') throw new ValidationError('The Celestial Atlas starts at 1800.');
  if (!c.placeName.trim()) throw new ValidationError('Choose where you were born.');
  if (!isValidLatLng({ lat: c.lat, lng: c.lng })) {
    throw new ValidationError('That birthplace is not on the map.');
  }
  if (!c.tzName) throw new ValidationError('The birthplace needs a time zone.');
  if (c.timeAccuracy === 'exact') {
    if (!c.birthTime || !TIME.test(c.birthTime)) {
      throw new ValidationError('Choose the time of birth.');
    }
  } else if (c.timeAccuracy === 'window') {
    if (!c.windowStart || !TIME.test(c.windowStart) || !c.windowEnd || !TIME.test(c.windowEnd)) {
      throw new ValidationError('Choose the earliest and latest the time could be.');
    }
    if (c.windowEnd <= c.windowStart) {
      throw new ValidationError('The latest time must be after the earliest.');
    }
  }
  if (c.timeAccuracy !== 'unknown' && (!c.utcInstant || c.utcOffsetSeconds === null)) {
    throw new ValidationError('The birth time needs to be converted to UTC first.');
  }
}

/** The person's own birth chart ("Me"). One per account on this phone. */
export class BirthChartsRepository {
  constructor(private readonly deps: RepositoryDeps) {}

  async mine(): Promise<BirthChart | null> {
    const row = await this.deps.db.first<BirthChartRow>(
      `SELECT * FROM birth_charts WHERE owner_id = ? AND label = 'Me'`,
      [this.deps.ownerId],
    );
    return row ? rowToChart(row) : null;
  }

  /** Saves the birth details, replacing any saved before. Fields that don't apply are cleared. */
  async save(input: BirthChartInput): Promise<BirthChart> {
    validateBirthChart(input);
    const now = (this.deps.now?.() ?? new Date()).toISOString();
    const existing = await this.mine();
    const hasTime = input.timeAccuracy !== 'unknown';
    const window = input.timeAccuracy === 'window';
    const values = [
      input.birthDate,
      input.timeAccuracy === 'exact' ? input.birthTime : null,
      input.timeAccuracy,
      window ? input.windowStart : null,
      window ? input.windowEnd : null,
      input.placeName.trim(),
      input.lat,
      input.lng,
      input.tzName,
      hasTime ? input.utcOffsetSeconds : null,
      hasTime && input.offsetOverridden ? 1 : 0,
      hasTime ? input.utcInstant : null,
      input.engineVersion,
    ];
    if (existing) {
      await this.deps.db.transaction((tx) =>
        tx.run(
          `UPDATE birth_charts SET birth_date = ?, birth_time = ?, time_accuracy = ?, window_start = ?,
           window_end = ?, place_name = ?, lat = ?, lng = ?, tz_name = ?, utc_offset_seconds = ?,
           offset_overridden = ?, utc_instant = ?, engine_version = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`,
          [...values, now, existing.id, this.deps.ownerId],
        ),
      );
    } else {
      await this.deps.db.transaction((tx) =>
        tx.run(
          `INSERT INTO birth_charts (birth_date, birth_time, time_accuracy, window_start, window_end,
           place_name, lat, lng, tz_name, utc_offset_seconds, offset_overridden, utc_instant,
           engine_version, created_at, updated_at, id, owner_id, label)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Me')`,
          [...values, now, now, uuidv7(this.deps.randomBytes), this.deps.ownerId],
        ),
      );
    }
    const saved = await this.mine();
    if (!saved) throw new Error('The birth details could not be saved.');
    return saved;
  }

  /** Deletes the birth details from this phone for good. */
  async remove(): Promise<void> {
    await this.deps.db.transaction((tx) =>
      tx.run(`DELETE FROM birth_charts WHERE owner_id = ?`, [this.deps.ownerId]),
    );
  }
}
