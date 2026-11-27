import { haversineDistanceM, type LatLng } from '@wandering/geo';
import { INTERPRETATIONS, THEMES, type Interpretation, type Theme } from './interpretations';
import type { Chart } from './lines';
import { findCrossings, linesNear, type Band, type Crossing, type NearbyLine } from './proximity';

export interface ReportLine extends NearbyLine {
  interpretation: Interpretation;
}

export interface LocationReport {
  place: LatLng;
  /** Lines within 500 km, nearest first. */
  lines: ReportLine[];
  /** Where two lines cross within 300 km, nearest first. */
  crossings: (Crossing & { km: number })[];
  /** The themes the place leans towards, strongest first (at most four). Never scored. */
  themes: Theme[];
}

/** How much a line's distance colours the themes. Internal only: people see words, not numbers. */
const BAND_WEIGHT: Record<Band, number> = { strong: 3, noticeable: 2, subtle: 1, distant: 0 };

function leadingThemes(lines: readonly NearbyLine[], max = 4): Theme[] {
  const weight = new Map<Theme, number>();
  for (const l of lines) {
    for (const t of INTERPRETATIONS[l.body][l.angle].themes) {
      weight.set(t, (weight.get(t) ?? 0) + BAND_WEIGHT[l.band]);
    }
  }
  return [...weight.entries()]
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1] || THEMES.indexOf(a[0]) - THEMES.indexOf(b[0]))
    .slice(0, max)
    .map(([t]) => t);
}

/** What a place may hold for someone, from their chart. */
export function locationReport(
  chart: Chart,
  place: LatLng,
  crossings?: Crossing[],
): LocationReport {
  const lines = linesNear(chart, place).map((l) => ({
    ...l,
    interpretation: INTERPRETATIONS[l.body][l.angle],
  }));
  const nearCrossings = (crossings ?? findCrossings(chart))
    .map((c) => ({ ...c, km: haversineDistanceM(place, c) / 1000 }))
    .filter((c) => c.km <= 300)
    .sort((a, b) => a.km - b.km);
  return { place, lines, crossings: nearCrossings, themes: leadingThemes(lines) };
}

export interface PlaceComparison<P> {
  place: P;
  /** Leading themes, strongest first. */
  themes: Theme[];
  /** Lines touching the place (within 500 km), nearest first. */
  lines: NearbyLine[];
}

/**
 * Places side by side by theme (proposal §4.4): no scores, no ranking. The places stay in the order
 * given; each gets its own themes and lines.
 */
export function comparePlaces<P extends LatLng>(
  chart: Chart,
  places: readonly P[],
): PlaceComparison<P>[] {
  return places.map((place) => {
    const lines = linesNear(chart, place);
    return { place, themes: leadingThemes(lines, 3), lines };
  });
}

const THEME_WORDS: Record<Theme, string> = {
  identity: 'self-expression',
  home: 'home and roots',
  love: 'love',
  connection: 'connection',
  creativity: 'creativity',
  vocation: 'vocation',
  visibility: 'being seen',
  learning: 'learning',
  communication: 'conversation',
  courage: 'courage',
  growth: 'growth',
  adventure: 'adventure',
  rest: 'rest',
  healing: 'healing',
  structure: 'steadiness',
  challenge: 'challenge',
  change: 'change',
  freedom: 'freedom',
  spirit: 'spirit',
  depth: 'depth',
};

export const themeWord = (t: Theme) => THEME_WORDS[t];

/** "creativity, connection and love" */
export function themeList(themes: readonly Theme[]): string {
  const words = themes.map(themeWord);
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}
