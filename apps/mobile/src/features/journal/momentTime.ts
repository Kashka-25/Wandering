import { intlLocale } from '@/i18n';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Times are shown where they happened: a Moment written in Lisbon at 07:40 reads 07:40 wherever it
 * is opened later. `tz` is the IANA zone the Moment was written in; without one (or on a platform
 * that doesn't know the zone) the phone's own zone is used.
 */
function zoned(iso: string, tz: string | null | undefined) {
  const d = new Date(iso);
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(d);
      const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
      return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour'), mi: get('minute') };
    } catch {
      // Unknown zone on this device: fall through to the phone's own.
    }
  }
  return {
    y: d.getFullYear(),
    mo: d.getMonth() + 1,
    d: d.getDate(),
    h: d.getHours(),
    mi: d.getMinutes(),
  };
}

/** A moment's time split into date and time fields where it happened, e.g. { date: '2027-05-01', time: '07:30' }. */
export function toLocalParts(iso: string, tz?: string | null): { date: string; time: string } {
  const z = zoned(iso, tz);
  return { date: `${z.y}-${pad(z.mo)}-${pad(z.d)}`, time: `${pad(z.h)}:${pad(z.mi)}` };
}

/** Minutes the zone is ahead of UTC at an instant (e.g. 60 for Lisbon in summer). */
function offsetMinutes(tz: string, at: number): number {
  const z = zoned(new Date(at).toISOString(), tz);
  return Math.round(
    (Date.UTC(z.y, z.mo - 1, z.d, z.h, z.mi) - Math.floor(at / 60000) * 60000) / 60000,
  );
}

/** Date + time fields (read in `tz`, or the phone's zone) back to an ISO instant; null when not a real date and time. */
export function fromLocalParts(date: string, time: string, tz?: string | null): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!dm || !tm) return null;
  const [y, mo, d] = [Number(dm[1]), Number(dm[2]), Number(dm[3])];
  const [h, mi] = [Number(tm[1]), Number(tm[2])];
  if (h > 23 || mi > 59) return null;
  // Rejects dates that roll over, such as 2027-02-30.
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d)
    return null;
  if (!tz) return new Date(y, mo - 1, d, h, mi).toISOString();
  try {
    // The wall time as if it were UTC, then shifted by the zone's offset (twice, for daylight saving).
    const wall = Date.UTC(y, mo - 1, d, h, mi);
    const first = wall - offsetMinutes(tz, wall) * 60000;
    return new Date(wall - offsetMinutes(tz, first) * 60000).toISOString();
  } catch {
    return new Date(y, mo - 1, d, h, mi).toISOString();
  }
}

function withZone(tz: string | null | undefined): { timeZone?: string } {
  if (!tz) return {};
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz });
    return { timeZone: tz };
  } catch {
    return {};
  }
}

/** "Saturday 1 May 2027" in the reader's language, on the day it was where it happened. */
export function dayLabel(iso: string, tz?: string | null): string {
  return new Date(iso).toLocaleDateString(intlLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...withZone(tz),
  });
}

/** "12 Nov 2026": a short date for one-line lists, as the calendar read where it happened. */
export function shortDayLabel(iso: string, tz?: string | null): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...withZone(tz),
  });
}

/** "07:30" in the reader's language, as the clock read where it happened. */
export function timeLabel(iso: string, tz?: string | null): string {
  return new Date(iso).toLocaleTimeString(intlLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    ...withZone(tz),
  });
}
