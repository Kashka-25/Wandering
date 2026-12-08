/**
 * Calendar maths for DateField. Dates are plain calendar days, 'YYYY-MM-DD', with no time zone:
 * a trip that starts on 1 May starts on 1 May wherever you are.
 */
import { intlLocale } from '@/i18n';

export interface Day {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
}

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
/** Weeks start on Monday. */
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** '2027-05-01' → { 2027, 5, 1 }, or null for anything that isn't a real day. */
export function parseDay(value: string | null | undefined): Day | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value ?? '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export const formatDay = (d: Day) => `${d.year}-${pad(d.month)}-${pad(d.day)}`;

export function today(now = new Date()): Day {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

export function compareDays(a: Day, b: Day): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

/** Other languages name days and months with Intl; English keeps the house style below. */
function intlDay(d: Day, options: Intl.DateTimeFormatOptions): string | null {
  const locale = intlLocale();
  if (!locale) return null;
  try {
    return new Date(Date.UTC(d.year, d.month - 1, d.day, 12)).toLocaleDateString(locale, {
      ...options,
      timeZone: 'UTC',
    });
  } catch {
    return null;
  }
}

/** "May 2027", the calendar's heading. */
export function monthTitle(year: number, month: number): string {
  return (
    intlDay({ year, month, day: 1 }, { month: 'long', year: 'numeric' }) ??
    `${MONTHS[month - 1]} ${year}`
  );
}

/** Column headings, Monday first. */
export function weekdayHeadings(): string[] {
  // 1 January 2024 was a Monday.
  return WEEKDAYS.map(
    (w, i) => intlDay({ year: 2024, month: 1, day: 1 + i }, { weekday: 'short' }) ?? w,
  );
}

/** "Saturday 1 May 2027", for the field and for screen readers. */
export function dayName(d: Day): string {
  const local = intlDay(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (local) return local;
  const weekday = WEEKDAY_NAMES[new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()];
  return `${weekday} ${d.day} ${MONTHS[d.month - 1]} ${d.year}`;
}

/** "1 May 2027": short, for the field. */
export function shortDayName(d: Day): string {
  const local = intlDay(d, { day: 'numeric', month: 'short', year: 'numeric' });
  if (local) return local;
  return `${d.day} ${MONTHS[d.month - 1]?.slice(0, 3)} ${d.year}`;
}

/** The month's grid, Monday first: leading blanks (null), then each day. */
export function monthGrid(year: number, month: number): (number | null)[] {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = Sunday
  const blanks = (first + 6) % 7;
  return [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1),
  ];
}

/** Moves a month forwards or backwards. */
export function addMonths(
  year: number,
  month: number,
  by: number,
): { year: number; month: number } {
  const i = year * 12 + (month - 1) + by;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

/** '07:30' → { 7, 30 }, or null. */
export function parseTime(
  value: string | null | undefined,
): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value ?? '').trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

export const formatTime = (hour: number, minute: number) => `${pad(hour)}:${pad(minute)}`;
