import tzLookup from '@photostructure/tz-lookup';
import { at } from './at';
import { periodAt, zoneHistory, type ZoneHistory } from './timeZones';

/** A birth as people know it: a date and clock time where they were born. */
export interface LocalBirth {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, 24-hour */
  time: string;
  lat: number;
  lng: number;
  /** An IANA zone, if known; otherwise looked up from the place. */
  zone?: string;
  /** For a clock time that happened twice (clocks went back): the first or second time. */
  fold?: 'earlier' | 'later';
  /** A known offset that overrides the zone (wartime time, a family record), in seconds east of UTC. */
  overrideOffsetSeconds?: number;
}

/** One way the local time could map to UTC. */
export interface Reading {
  utc: Date;
  /** Seconds east of UTC (rounded to the second, as local mean time can have odd offsets). */
  offsetSeconds: number;
  /** e.g. "AEDT", "BDST", "LMT". Empty when overridden. */
  abbreviation: string;
}

export type BirthTimeResult =
  | ({ status: 'ok'; zone: string; overridden: boolean } & Reading)
  /** The clock time happened twice; `readings` has both, earlier first. Ask which one. */
  | { status: 'ambiguous'; zone: string; readings: [Reading, Reading] }
  /** The clock time never happened (clocks went forward over it). Ask the person to check it. */
  | { status: 'skipped'; zone: string; before: Reading; after: Reading };

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{2}):(\d{2})$/;

/** The local time read as if it were UTC, in milliseconds. */
function wallClockMs(date: string, time: string): number {
  const d = DATE.exec(date);
  const t = TIME.exec(time);
  if (!d || !t) throw new Error('Use a date like 1990-04-21 and a time like 14:05.');
  const [y, mo, da, h, mi] = [d[1], d[2], d[3], t[1], t[2]].map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const ms = Date.UTC(y, mo - 1, da, h, mi);
  const back = new Date(ms);
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== da || h > 23 || mi > 59) {
    throw new Error(`${date} ${time} isn't a real date and time.`);
  }
  // Date.UTC treats years 0-99 as 1900s; the engine's range starts in 1800, so that never applies.
  return ms;
}

/** The IANA zone for a place (offline lookup). */
export function zoneForPlace(lat: number, lng: number): string {
  return tzLookup(lat, lng);
}

function reading(zone: ZoneHistory, period: number, utcMs: number): Reading {
  return {
    utc: new Date(utcMs),
    offsetSeconds: Math.round(at(zone.offsetMinutes, period) * 60),
    abbreviation: at(zone.abbreviations, period),
  };
}

/**
 * Turns a local birth time into UTC using the full history of the birthplace's time zone, including
 * daylight saving and past changes. Never guesses: a repeated or skipped clock time comes back as
 * such, for the person to resolve.
 */
export function resolveBirthTime(birth: LocalBirth): BirthTimeResult {
  const wall = wallClockMs(birth.date, birth.time);
  const zoneName = birth.zone ?? zoneForPlace(birth.lat, birth.lng);

  if (birth.overrideOffsetSeconds !== undefined) {
    return {
      status: 'ok',
      zone: zoneName,
      overridden: true,
      utc: new Date(wall - birth.overrideOffsetSeconds * 1000),
      offsetSeconds: birth.overrideOffsetSeconds,
      abbreviation: '',
    };
  }

  const zone = zoneHistory(zoneName);
  if (!zone) throw new Error(`Unknown time zone ${zoneName}.`);

  // Every offset in use within a day and a half either side could apply; keep the ones that agree
  // with themselves (local - offset lands back in a period with that same offset).
  const day = 36 * 3_600_000;
  const first = periodAt(zone, wall - day);
  const last = periodAt(zone, wall + day);
  const found: Reading[] = [];
  for (let p = first; p <= last; p++) {
    const utcMs = Math.round(wall - at(zone.offsetMinutes, p) * 60_000);
    if (periodAt(zone, utcMs) === p && !found.some((r) => r.utc.getTime() === utcMs)) {
      found.push(reading(zone, p, utcMs));
    }
  }
  found.sort((a, b) => a.utc.getTime() - b.utc.getTime());

  if (found.length === 1)
    return { status: 'ok', zone: zoneName, overridden: false, ...at(found, 0) };
  if (found.length >= 2) {
    const pair: [Reading, Reading] = [at(found, 0), at(found, found.length - 1)];
    if (birth.fold) {
      const pick = birth.fold === 'earlier' ? pair[0] : pair[1];
      return { status: 'ok', zone: zoneName, overridden: false, ...pick };
    }
    return { status: 'ambiguous', zone: zoneName, readings: pair };
  }
  // A gap: find the change of offset that jumped over this clock time.
  let before = first;
  for (let p = first; p < last; p++) {
    if (wall - at(zone.offsetMinutes, p) * 60_000 >= at(zone.untilMs, p)) {
      before = p;
      break;
    }
  }
  const after = Math.min(before + 1, zone.offsetMinutes.length - 1);
  return {
    status: 'skipped',
    zone: zoneName,
    before: reading(zone, before, Math.round(wall - at(zone.offsetMinutes, before) * 60_000)),
    after: reading(zone, after, Math.round(wall - at(zone.offsetMinutes, after) * 60_000)),
  };
}

/** "UTC+10:00", "UTC−05:00", or "UTC+10:04:52" for local mean time. */
export function formatOffset(seconds: number): string {
  const sign = seconds < 0 ? '−' : '+';
  const s = Math.abs(seconds);
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = s % 60;
  return `UTC${sign}${hh}:${mm}${ss ? `:${String(ss).padStart(2, '0')}` : ''}`;
}

/**
 * Reads an offset a person typed: "+10", "+10:00", "-5:30", "UTC+10:04:52", "−05:00".
 * Returns seconds east of UTC, or null if it isn't one. Real offsets lie within −12 and +14 hours.
 */
export function parseOffset(text: string): number | null {
  const m = /^\s*(?:UTC|GMT)?\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?(?::(\d{2}))?\s*$/i.exec(text);
  if (!m) return null;
  const [, sign = '+', h = '0', mi = '0', se = '0'] = m;
  const hours = Number(h);
  const minutes = Number(mi);
  const seconds = Number(se);
  if (minutes > 59 || seconds > 59) return null;
  const total = (sign === '+' ? 1 : -1) * (hours * 3600 + minutes * 60 + seconds);
  if (total < -12 * 3600 || total > 14 * 3600) return null;
  return total;
}

/** A birth time known only within a window: both ends in UTC, and the middle as the chart moment. */
export interface WindowReading extends Reading {
  start: Date;
  end: Date;
}

/**
 * Resolves a time window (e.g. 06:00–09:00). A repeated hour takes its first reading and a skipped
 * one its later reading, since the window is approximate anyway.
 */
export function resolveBirthWindow(
  birth: Omit<LocalBirth, 'time' | 'fold'>,
  start: string,
  end: string,
): WindowReading {
  const one = (time: string): Reading => {
    const r = resolveBirthTime({ ...birth, time, fold: 'earlier' });
    if (r.status === 'ok') return r;
    if (r.status === 'skipped') return r.after;
    return r.readings[0];
  };
  const a = one(start);
  const b = one(end);
  if (b.utc.getTime() <= a.utc.getTime())
    throw new Error('The latest time must be after the earliest.');
  return {
    ...a,
    utc: new Date(Math.round((a.utc.getTime() + b.utc.getTime()) / 2)),
    start: a.utc,
    end: b.utc,
  };
}
