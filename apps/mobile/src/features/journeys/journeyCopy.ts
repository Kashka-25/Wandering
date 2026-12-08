import type { TravelMode } from '@wandering/local-data';
import { t, tk } from '@/i18n';

type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

/** Whole phrases, so each language can order and inflect them its own way. */
const TITLES: Record<TravelMode, Record<DayPart, string>> = {
  walk: {
    morning: tk('Morning walk'),
    afternoon: tk('Afternoon walk'),
    evening: tk('Evening walk'),
    night: tk('Night walk'),
  },
  cycle: {
    morning: tk('Morning ride'),
    afternoon: tk('Afternoon ride'),
    evening: tk('Evening ride'),
    night: tk('Night ride'),
  },
  drive: {
    morning: tk('Morning drive'),
    afternoon: tk('Afternoon drive'),
    evening: tk('Evening drive'),
    night: tk('Night drive'),
  },
  transit: {
    morning: tk('Morning train ride'),
    afternoon: tk('Afternoon train ride'),
    evening: tk('Evening train ride'),
    night: tk('Night train ride'),
  },
  boat: {
    morning: tk('Morning crossing'),
    afternoon: tk('Afternoon crossing'),
    evening: tk('Evening crossing'),
    night: tk('Night crossing'),
  },
  flight: {
    morning: tk('Morning flight'),
    afternoon: tk('Afternoon flight'),
    evening: tk('Evening flight'),
    night: tk('Night flight'),
  },
};

/** "Morning walk", "Evening ride": a name that needs no typing, and can be changed later. */
export function defaultJourneyTitle(at: Date, mode: TravelMode): string {
  const h = at.getHours();
  const part: DayPart =
    h >= 5 && h < 12
      ? 'morning'
      : h < 17 && h >= 12
        ? 'afternoon'
        : h >= 17 && h < 21
          ? 'evening'
          : 'night';
  return t(TITLES[mode][part]);
}

/** "1 h 05 min", "12 min", "45 s". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}
