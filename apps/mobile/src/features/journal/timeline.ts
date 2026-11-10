import type { Destination, Journey, Moment, Visit } from '@wandering/local-data';
import { toLocalParts } from './momentTime';

export type JournalEntry =
  | { kind: 'moment'; id: string; at: string; tz: string | null; moment: Moment }
  | { kind: 'visit'; id: string; at: string; tz: null; visit: Visit; place: Destination | null }
  | { kind: 'journey'; id: string; at: string; tz: null; journey: Journey };

export interface JournalDay {
  /** Local date, e.g. 2027-05-01. */
  day: string;
  entries: JournalEntry[];
}

/**
 * Moments, visits and journeys in one timeline, newest first, grouped by the day they happened on.
 * Visits to a place you've since removed leave the Journal with it (the owner asked for a tidy
 * Journal, 2026-11-10); they stay in your data export.
 */
export function buildTimeline(
  moments: readonly Moment[],
  visits: readonly Visit[],
  places: readonly Destination[],
  journeys: readonly Journey[] = [],
): JournalDay[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const entries: JournalEntry[] = [
    ...moments.map((m) => ({
      kind: 'moment' as const,
      id: m.id,
      at: m.occurredAt,
      tz: m.tz,
      moment: m,
    })),
    ...visits
      .filter((v) => byId.has(v.destinationId))
      .map((v) => ({
        kind: 'visit' as const,
        id: v.id,
        at: v.arrivedAt,
        // Visits don't record a time zone; they read in the phone's own.
        tz: null,
        visit: v,
        place: byId.get(v.destinationId) ?? null,
      })),
    // Journeys sit on the day they started, like a visit.
    ...journeys.map((j) => ({
      kind: 'journey' as const,
      id: j.id,
      at: j.startedAt,
      tz: null,
      journey: j,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1));

  const days: JournalDay[] = [];
  for (const e of entries) {
    // Each entry falls on its day where it happened.
    const day = toLocalParts(e.at, e.tz).date;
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

/** The most-used tags come first; the rest wait behind "More tags" so they never crowd the timeline. */
export const TAGS_SHOWN = 6;

export function visibleTags(
  tags: readonly string[],
  selected: string | null,
  all: boolean,
): string[] {
  if (all || tags.length <= TAGS_SHOWN) return [...tags];
  const shown = tags.slice(0, TAGS_SHOWN);
  // A chosen tag stays visible even when it is one of the less-used ones.
  return selected && !shown.includes(selected) ? [...shown, selected] : shown;
}
