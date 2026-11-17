import type { Booking, BookingKind, BookingStatus, Expedition } from '@wandering/local-data';

export const KIND_LABEL: Record<BookingKind, string> = {
  flight: 'Flight',
  stay: 'Stay',
  train: 'Train',
  bus: 'Bus',
  ferry: 'Ferry',
  car: 'Car',
  activity: 'Activity',
  other: 'Other',
};

export const KIND_EMOJI: Record<BookingKind, string> = {
  flight: '✈️',
  stay: '🛏️',
  train: '🚆',
  bus: '🚌',
  ferry: '⛴️',
  car: '🚗',
  activity: '🎟️',
  other: '📌',
};

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  idea: 'Idea',
  to_book: 'To book',
  booked: 'Booked',
  cancelled: 'Cancelled',
};

/** What the start and end fields are called for each kind, e.g. a stay has check-in and check-out. */
export function timeLabels(kind: BookingKind): { start: string; end: string } {
  if (kind === 'stay') return { start: 'Check-in', end: 'Check-out' };
  if (kind === 'activity' || kind === 'other') return { start: 'Starts', end: 'Ends' };
  if (kind === 'car') return { start: 'Pick-up', end: 'Drop-off' };
  return { start: 'Departs', end: 'Arrives' };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "Fri 11 Dec, 08:15" or "Fri 11 Dec" (local time as printed on the ticket; no time-zone shifting). */
export function formatLocal(value: string | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value);
  if (!m) return value;
  const [, y, mo, d, h, mi] = m;
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), 12));
  const day = date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return h !== undefined
    ? `${day.replace(',', '')}, ${pad(Number(h))}:${mi}`
    : day.replace(',', '');
}

/** "Fri 11 Dec, 08:15 → Sat 12 Dec, 19:50", or as much of it as is known. */
export function bookingWhen(b: Pick<Booking, 'startsAt' | 'endsAt'>): string | null {
  const s = formatLocal(b.startsAt);
  const e = formatLocal(b.endsAt);
  if (s && e) {
    // Same day: "Fri 11 Dec, 08:15 → 19:50".
    if (b.startsAt?.slice(0, 10) === b.endsAt?.slice(0, 10) && b.endsAt?.includes('T'))
      return `${s} → ${b.endsAt.slice(11)}`;
    return `${s} → ${e}`;
  }
  return s ?? (e ? `Until ${e}` : null);
}

/** "LIS → BOM" */
export const bookingRoute = (b: Pick<Booking, 'origin' | 'destination'>) =>
  b.origin && b.destination
    ? `${b.origin} → ${b.destination}`
    : (b.origin ?? (b.destination ? `To ${b.destination}` : null));

/** "419 EUR" in the reader's number format. */
export const formatPrice = (p: NonNullable<Booking['price']>) =>
  `${p.amount.toLocaleString(undefined, { minimumFractionDigits: Number.isInteger(p.amount) ? 0 : 2, maximumFractionDigits: 2 })} ${p.currency}`;

/** Bookings in the order they happen; undated ones keep their order at the end. */
export function sortBookings(list: readonly Booking[]): Booking[] {
  return list
    .map((b, i) => ({ b, i }))
    .sort((x, y) => {
      const a = x.b.startsAt;
      const c = y.b.startsAt;
      if (a && c && a !== c) return a < c ? -1 : 1;
      if (a && !c) return -1;
      if (!a && c) return 1;
      return x.i - y.i;
    })
    .map(({ b }) => b);
}

/** "2 of 3 booked", ignoring cancelled ones, or null when there are none. */
export function bookingProgress(x: Pick<Expedition, 'bookings'>): string | null {
  const live = x.bookings.filter((b) => b.status !== 'cancelled');
  if (live.length === 0) return null;
  const booked = live.filter((b) => b.status === 'booked').length;
  return booked === live.length
    ? `All ${live.length} booked`
    : `${booked} of ${live.length} booked`;
}

/**
 * Totals of booked and still-to-book prices, per currency: "645 EUR booked · 199 EUR to go".
 * Cancelled bookings and ideas without a price are left out.
 */
export function bookingTotals(x: Pick<Expedition, 'bookings'>): string | null {
  const sum = (status: (s: BookingStatus) => boolean) => {
    const m = new Map<string, number>();
    for (const b of x.bookings)
      if (b.price && status(b.status))
        m.set(b.price.currency, (m.get(b.price.currency) ?? 0) + b.price.amount);
    return [...m].map(([currency, amount]) => formatPrice({ amount, currency })).join(' + ');
  };
  const booked = sum((s) => s === 'booked');
  const toGo = sum((s) => s === 'to_book' || s === 'idea');
  const parts = [booked ? `${booked} booked` : null, toGo ? `${toGo} to go` : null];
  return parts.some(Boolean) ? parts.filter(Boolean).join(' · ') : null;
}

/** Joins a date (2026-12-11) and an optional time (08:15) into the stored local form. */
export const joinDateTime = (date: string, time: string) =>
  date ? (time ? `${date}T${time}` : date) : '';

/** Splits the stored local form back into its date and time parts. */
export const splitDateTime = (value: string | undefined) => ({
  date: value?.slice(0, 10) ?? '',
  time: value && value.length > 10 ? value.slice(11, 16) : '',
});
