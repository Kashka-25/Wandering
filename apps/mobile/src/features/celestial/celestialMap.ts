import type {
  LineLayerSpecification,
  SymbolLayerSpecification,
} from '@maplibre/maplibre-react-native';
import {
  CELESTIAL_BODIES,
  chartToGeoJson,
  computeChart,
  LINE_VIEWS,
  resolveBirthWindow,
  windowBandsGeoJson,
  type CelestialBody,
  type CelestialFeatureCollection,
  type LineView,
} from '@wandering/celestial';
import type { BirthChart } from '@wandering/local-data';
import { theme } from '@/ui/theme';

/** What the Atlas draws for the Celestial Atlas: crisp lines, and soft bands for a time window. */
export interface CelestialOverlay {
  lines: CelestialFeatureCollection;
  bands?: CelestialFeatureCollection;
}

export type CelestialView = 'off' | LineView;

export const CELESTIAL_LINES_SOURCE = 'celestial-lines';
export const CELESTIAL_BANDS_SOURCE = 'celestial-bands';

/** The fonts both map providers serve (packages/geo mapProviders). */
const LABEL_FONT = ['Noto Sans Regular'];

/** Each line's colour, from its body. */
const planetColour = [
  'match',
  ['get', 'body'],
  ...CELESTIAL_BODIES.flatMap((b) => [b, theme.planet[b]]),
  theme.color.textPrimary,
] as unknown as string;

type LineLayer = Omit<LineLayerSpecification, 'source' | 'type'>;
type SymbolLayer = Omit<SymbolLayerSpecification, 'source' | 'type'>;

/**
 * Line styles follow astrocartography convention, so people who know it can read the map: MC solid
 * and strongest, IC solid and thinner, AC long dashes, DC short dashes. A parchment casing keeps
 * each line clear over roads and water. Labels sit along the lines.
 */
export const celestialLayers: {
  casing: LineLayer;
  angles: LineLayer[];
  labels: SymbolLayer;
  bands: LineLayer;
} = {
  casing: {
    id: 'celestial-casing',
    paint: { 'line-color': theme.route.casing, 'line-width': 5, 'line-opacity': 0.8 },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  },
  angles: [
    {
      id: 'celestial-mc',
      filter: ['==', ['get', 'angle'], 'MC'],
      paint: { 'line-color': planetColour, 'line-width': 2.6 },
    },
    {
      id: 'celestial-ic',
      filter: ['==', ['get', 'angle'], 'IC'],
      paint: { 'line-color': planetColour, 'line-width': 1.6 },
    },
    {
      id: 'celestial-ac',
      filter: ['==', ['get', 'angle'], 'AC'],
      paint: { 'line-color': planetColour, 'line-width': 2, 'line-dasharray': [4, 2] },
    },
    {
      id: 'celestial-dc',
      filter: ['==', ['get', 'angle'], 'DC'],
      paint: { 'line-color': planetColour, 'line-width': 2, 'line-dasharray': [1.2, 1.6] },
    },
  ],
  labels: {
    id: 'celestial-labels',
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 320,
      'text-field': ['get', 'label'],
      'text-font': LABEL_FONT,
      'text-size': 11,
      'text-keep-upright': true,
    },
    paint: {
      'text-color': planetColour,
      'text-halo-color': theme.route.casing,
      'text-halo-width': 1.5,
    },
  },
  bands: {
    id: 'celestial-bands',
    paint: { 'line-color': planetColour, 'line-width': 3, 'line-opacity': 0.16 },
    layout: { 'line-cap': 'round' },
  },
};

/** Which planets a view shows, less any the person switched off. */
export function visibleBodies(
  view: CelestialView,
  hidden: ReadonlySet<CelestialBody>,
): CelestialBody[] {
  if (view === 'off') return [];
  return LINE_VIEWS[view].filter((b) => !hidden.has(b));
}

/**
 * The overlay for a saved birth chart, or null when there is nothing to draw: no time yet, or no
 * planets chosen. A time window draws its middle line plus the band either side.
 */
export function overlayFor(
  chart: BirthChart | null,
  view: CelestialView,
  hidden: ReadonlySet<CelestialBody>,
): CelestialOverlay | null {
  const bodies = visibleBodies(view, hidden);
  if (!chart?.utcInstant || bodies.length === 0) return null;
  const lines = chartToGeoJson(computeChart(new Date(chart.utcInstant), { bodies }));
  if (chart.timeAccuracy !== 'window' || !chart.windowStart || !chart.windowEnd) return { lines };
  const w = resolveBirthWindow(
    {
      date: chart.birthDate,
      lat: chart.lat,
      lng: chart.lng,
      zone: chart.tzName,
      overrideOffsetSeconds: chart.offsetOverridden ? (chart.utcOffsetSeconds ?? 0) : undefined,
    },
    chart.windowStart,
    chart.windowEnd,
  );
  return { lines, bands: windowBandsGeoJson(w.start, w.end, { bodies }) };
}

export const EMPTY_COLLECTION: CelestialFeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};
