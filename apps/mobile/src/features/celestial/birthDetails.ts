import {
  astronomyEngine,
  formatOffset,
  parseOffset,
  resolveBirthTime,
  resolveBirthWindow,
  TZDATA_VERSION,
  zoneForPlace,
  type Reading,
} from '@wandering/celestial';
import type { BirthChart, BirthChartInput, TimeAccuracy } from '@wandering/local-data';
import { dayName, parseDay } from '@/ui/calendar';

/**
 * The Celestial Atlas is being built now and released later. It shows in development builds, or
 * when a build sets EXPO_PUBLIC_CELESTIAL=1; release builds for friends don't have it.
 */
export function celestialEnabled(): boolean {
  return (typeof __DEV__ !== 'undefined' && __DEV__) || process.env.EXPO_PUBLIC_CELESTIAL === '1';
}

export const ENGINE_VERSION = `${astronomyEngine.name}, tz ${TZDATA_VERSION}`;

export interface BirthPlace {
  name: string;
  lat: number;
  lng: number;
}

/** What the birth details screen holds while someone fills it in. */
export interface BirthForm {
  place: BirthPlace | null;
  date: string;
  accuracy: TimeAccuracy;
  time: string;
  windowStart: string;
  windowEnd: string;
  /** For a clock time that happened twice. */
  fold: 'earlier' | 'later' | null;
  /** The offset typed by the person, when they know better than the time zone history. */
  overrideText: string;
  overriding: boolean;
}

export const emptyForm: BirthForm = {
  place: null,
  date: '',
  accuracy: 'exact',
  time: '',
  windowStart: '',
  windowEnd: '',
  fold: null,
  overrideText: '',
  overriding: false,
};

export function formFromChart(c: BirthChart): BirthForm {
  return {
    place: { name: c.placeName, lat: c.lat, lng: c.lng },
    date: c.birthDate,
    accuracy: c.timeAccuracy,
    time: c.birthTime ?? '',
    windowStart: c.windowStart ?? '',
    windowEnd: c.windowEnd ?? '',
    fold: null,
    overrideText:
      c.offsetOverridden && c.utcOffsetSeconds !== null
        ? formatOffset(c.utcOffsetSeconds).replace('UTC', '')
        : '',
    overriding: c.offsetOverridden,
  };
}

export type BirthCheck =
  /** Something still needs filling in. */
  | { status: 'incomplete'; message: string }
  /** It can't be saved as it is. */
  | { status: 'problem'; message: string }
  /** The clock time happened twice: ask which. */
  | {
      status: 'ambiguous';
      message: string;
      options: { fold: 'earlier' | 'later'; label: string }[];
    }
  | { status: 'ready'; input: BirthChartInput; explanation: string };

const utcClock = (d: Date) => d.toISOString().slice(11, 16);
const utcDay = (d: Date) => {
  const day = parseDay(d.toISOString().slice(0, 10));
  return day ? dayName(day) : d.toISOString().slice(0, 10);
};

function zoneWords(r: Reading, overridden: boolean): string {
  if (overridden) return `your offset, ${formatOffset(r.offsetSeconds)}`;
  if (r.abbreviation === 'LMT') return `local mean time, ${formatOffset(r.offsetSeconds)}`;
  // Abbreviations like "+0545" are just the offset again.
  const name = /^[A-Z]{2,6}$/.test(r.abbreviation) ? `${r.abbreviation}, ` : '';
  return `${name}${formatOffset(r.offsetSeconds)}`;
}

/**
 * Checks the form and works out the birth moment in UTC, with an explanation people can check
 * against what they know. Never guesses a repeated or skipped clock time.
 */
export function checkBirth(form: BirthForm): BirthCheck {
  if (!form.place) return { status: 'incomplete', message: 'Choose where you were born.' };
  if (!form.date) return { status: 'incomplete', message: 'Choose the date of birth.' };
  const place = form.place;
  const zone = zoneForPlace(place.lat, place.lng);
  const base = {
    birthDate: form.date,
    timeAccuracy: form.accuracy,
    placeName: place.name,
    lat: place.lat,
    lng: place.lng,
    tzName: zone,
    engineVersion: ENGINE_VERSION,
  };

  if (form.accuracy === 'unknown') {
    return {
      status: 'ready',
      input: {
        ...base,
        birthTime: null,
        windowStart: null,
        windowEnd: null,
        utcOffsetSeconds: null,
        offsetOverridden: false,
        utcInstant: null,
      },
      explanation: `Born on ${dayName(parseDay(form.date) ?? { year: 0, month: 1, day: 1 })} in ${place.name} (${zone}). No time yet, so no lines can be drawn.`,
    };
  }

  let override: number | undefined;
  if (form.overriding) {
    const parsed = parseOffset(form.overrideText);
    if (parsed === null) {
      return {
        status: form.overrideText.trim() ? 'problem' : 'incomplete',
        message: 'Type the offset from UTC, like +10:00 or −05:30.',
      };
    }
    override = parsed;
  }

  if (form.accuracy === 'window') {
    if (!form.windowStart || !form.windowEnd) {
      return { status: 'incomplete', message: 'Choose the earliest and latest the time could be.' };
    }
    if (form.windowEnd <= form.windowStart) {
      return { status: 'problem', message: 'The latest time must be after the earliest.' };
    }
    const w = resolveBirthWindow(
      { date: form.date, lat: place.lat, lng: place.lng, zone, overrideOffsetSeconds: override },
      form.windowStart,
      form.windowEnd,
    );
    return {
      status: 'ready',
      input: {
        ...base,
        birthTime: null,
        windowStart: form.windowStart,
        windowEnd: form.windowEnd,
        utcOffsetSeconds: w.offsetSeconds,
        offsetOverridden: override !== undefined,
        utcInstant: w.utc.toISOString(),
      },
      explanation: `Between ${form.windowStart} and ${form.windowEnd} local time (${zoneWords(w, override !== undefined)}) is ${utcClock(w.start)}–${utcClock(w.end)} UTC on ${utcDay(w.start)}.`,
    };
  }

  if (!form.time) return { status: 'incomplete', message: 'Choose the time of birth.' };
  const r = resolveBirthTime({
    date: form.date,
    time: form.time,
    lat: place.lat,
    lng: place.lng,
    zone,
    fold: form.fold ?? undefined,
    overrideOffsetSeconds: override,
  });
  if (r.status === 'ambiguous') {
    const [a, b] = r.readings;
    return {
      status: 'ambiguous',
      message: `The clocks went back that night in ${place.name}, so ${form.time} happened twice.`,
      options: [
        { fold: 'earlier', label: `The first ${form.time} (${zoneWords(a, false)})` },
        { fold: 'later', label: `The second ${form.time} (${zoneWords(b, false)})` },
      ],
    };
  }
  if (r.status === 'skipped') {
    return {
      status: 'problem',
      message: `The clocks went forward that night in ${place.name}, so ${form.time} didn’t happen there. Check the time on the birth record, or set the offset yourself.`,
    };
  }
  return {
    status: 'ready',
    input: {
      ...base,
      birthTime: form.time,
      windowStart: null,
      windowEnd: null,
      utcOffsetSeconds: r.offsetSeconds,
      offsetOverridden: r.overridden,
      utcInstant: r.utc.toISOString(),
    },
    explanation: `${form.time} local time (${zoneWords(r, r.overridden)}) is ${utcClock(r.utc)} UTC on ${utcDay(r.utc)}.`,
  };
}
