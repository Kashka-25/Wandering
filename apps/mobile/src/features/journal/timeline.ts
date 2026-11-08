import type { Destination, Moment, Visit } from '@wandering/local-data';
import { toLocalParts } from './momentTime';

export type JournalEntry =
  | { kind: 'moment'; id: string; at: string; moment: Moment }
  | { kind: 'visit'; id: string; at: string; visit: Visit; place: Destination | null };

export interface JournalDay {
  /** Local date, e.g. 2027-05-01. */
  day: string;
  entries: JournalEntry[];
}

/**
 * Moments and visits in one timeline, newest first, grouped by local day.
 * A visit's place may have been removed since; it is then shown without a name rather than hidden,
 * because the visit itself still happened.
 */
export function buildTimeline(
  moments: readonly Moment[],
  visits: readonly Visit[],
  places: readonly Destination[],
): JournalDay[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const entries: JournalEntry[] = [
    ...moments.map((m) => ({ kind: 'moment' as const, id: m.id, at: m.occurredAt, moment: m })),
    ...visits.map((v) => ({
      kind: 'visit' as const,
      id: v.id,
      at: v.arrivedAt,
      visit: v,
      place: byId.get(v.destinationId) ?? null,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1));

  const days: JournalDay[] = [];
  for (const e of entries) {
    const day = toLocalParts(e.at).date;
    const last = days.at(-1);
    if (last && last.day === day) last.entries.push(e);
    else days.push({ day, entries: [e] });
  }
  return days;
}

/** Every tag used on Moments, most used first, then alphabetically. */
export function tagsInUse(moments: readonly Moment[]): string[] {
  const counts = new Map<string, number>();
  for (const m of moments) for (const t of m.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t]) => t);
}
