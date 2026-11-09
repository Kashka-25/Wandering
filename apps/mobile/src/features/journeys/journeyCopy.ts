import type { TravelMode } from '@wandering/local-data';

const NOUN: Record<TravelMode, string> = {
  walk: 'walk',
  cycle: 'ride',
  drive: 'drive',
  transit: 'train ride',
  boat: 'crossing',
  flight: 'flight',
};

/** "Morning walk", "Evening ride": a name that needs no typing, and can be changed later. */
export function defaultJourneyTitle(at: Date, mode: TravelMode): string {
  const h = at.getHours();
  const part =
    h >= 5 && h < 12
      ? 'Morning'
      : h < 17 && h >= 12
        ? 'Afternoon'
        : h >= 17 && h < 21
          ? 'Evening'
          : 'Night';
  return `${part} ${NOUN[mode]}`;
}

/** "1 h 05 min", "12 min", "45 s". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}
