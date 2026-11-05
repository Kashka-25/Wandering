/**
 * Builds the two Wandering MapLibre styles (ADR 0004) from design-token colours.
 * Both providers serve the OpenMapTiles vector schema, so one style works with either:
 * only the tile, glyph and attribution settings change.
 *
 * The style is plain JSON (MapLibre style spec v8), so it is testable without a map.
 */

export type MapExperience = 'atlas' | 'social';

export interface MapColors {
  land: string;
  landuse: string;
  park: string;
  wood: string;
  water: string;
  waterLine: string;
  building: string;
  roadMajor: string;
  roadMinor: string;
  roadCasing: string;
  rail: string;
  boundary: string;
  label: string;
  labelMajor: string;
  waterLabel: string;
  halo: string;
}

export interface TileSource {
  /** TileJSON URL for an OpenMapTiles-schema vector source. */
  tileJsonUrl: string;
  /** Glyph URL template with {fontstack} and {range}. */
  glyphsUrl: string;
  /** Font names available on the glyph server. */
  fonts: { regular: string; bold: string; italic: string };
  /** HTML-free attribution that must be visible on every map. */
  attribution: string;
}

type Layer = Record<string, unknown> & { id: string; type: string };

export interface MapStyle {
  version: 8;
  name: string;
  sources: Record<string, unknown>;
  glyphs: string;
  layers: Layer[];
}

const SRC = 'openmaptiles';
// English first (the app's language), then a Latin-script name, then the local name.
const nameExpr = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];

export function buildMapStyle(
  experience: MapExperience,
  colors: MapColors,
  source: TileSource,
): MapStyle {
  const atlas = experience === 'atlas';
  // The Atlas leans on italic "field-note" labels. Social uses upright, high-contrast text.
  const placeFont = atlas ? [source.fonts.italic] : [source.fonts.regular];
  const majorFont = [source.fonts.bold];
  const road = (minzoom: number, classes: string[], width: number[], color: string): Layer => ({
    id: `road-${classes.join('-')}`,
    type: 'line',
    source: SRC,
    'source-layer': 'transportation',
    minzoom,
    filter: ['in', ['get', 'class'], ['literal', classes]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': color,
      'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], ...width],
    },
  });
  const casing = (layer: Layer, extra: number): Layer => {
    const paint = layer.paint as Record<string, unknown>;
    const width = paint['line-width'] as unknown[];
    const stops = width.slice(3).map((v, i) => (i % 2 === 1 ? (v as number) + extra : v));
    return {
      ...layer,
      id: `${layer.id}-casing`,
      paint: { 'line-color': colors.roadCasing, 'line-width': [...width.slice(0, 3), ...stops] },
    };
  };

  const minor = road(12, ['minor', 'service', 'track'], [12, 0.5, 18, 10], colors.roadMinor);
  const secondary = road(8, ['secondary', 'tertiary'], [8, 0.5, 18, 14], colors.roadMajor);
  const primary = road(5, ['primary', 'trunk'], [5, 0.6, 18, 18], colors.roadMajor);
  const motorway = road(4, ['motorway'], [4, 0.8, 18, 22], colors.roadMajor);

  const layers: Layer[] = [
    { id: 'background', type: 'background', paint: { 'background-color': colors.land } },
    {
      id: 'landuse',
      type: 'fill',
      source: SRC,
      'source-layer': 'landuse',
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial']],
      ],
      paint: { 'fill-color': colors.landuse, 'fill-opacity': 0.7 },
    },
    {
      id: 'wood',
      type: 'fill',
      source: SRC,
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'forest']]],
      paint: { 'fill-color': colors.wood, 'fill-opacity': 0.8 },
    },
    {
      id: 'grass',
      type: 'fill',
      source: SRC,
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland', 'wetland']]],
      paint: { 'fill-color': colors.park, 'fill-opacity': 0.5 },
    },
    {
      id: 'park',
      type: 'fill',
      source: SRC,
      'source-layer': 'park',
      paint: { 'fill-color': colors.park, 'fill-opacity': 0.8 },
    },
    {
      id: 'water',
      type: 'fill',
      source: SRC,
      'source-layer': 'water',
      paint: { 'fill-color': colors.water },
    },
    {
      id: 'waterway',
      type: 'line',
      source: SRC,
      'source-layer': 'waterway',
      minzoom: 8,
      paint: {
        'line-color': colors.waterLine,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 16, 3],
      },
    },
    {
      id: 'building',
      type: 'fill',
      source: SRC,
      'source-layer': 'building',
      minzoom: 14,
      paint: { 'fill-color': colors.building, 'fill-opacity': atlas ? 0.6 : 0.9 },
    },
    {
      id: 'boundary-country',
      type: 'line',
      source: SRC,
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: {
        'line-color': colors.boundary,
        'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.6, 10, 1.6],
        ...(atlas ? { 'line-dasharray': [3, 2] } : {}),
      },
    },
    casing(minor, 1.5),
    casing(secondary, 2),
    casing(primary, 2),
    casing(motorway, 2.5),
    minor,
    secondary,
    primary,
    motorway,
    {
      id: 'rail',
      type: 'line',
      source: SRC,
      'source-layer': 'transportation',
      minzoom: 10,
      filter: ['==', ['get', 'class'], 'rail'],
      paint: { 'line-color': colors.rail, 'line-width': 1, 'line-dasharray': [3, 3] },
    },
    {
      id: 'label-water',
      type: 'symbol',
      source: SRC,
      'source-layer': 'water_name',
      layout: {
        'text-field': nameExpr,
        'text-font': [source.fonts.italic],
        'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 10, 14],
        'text-letter-spacing': 0.1,
        'text-max-width': 6,
      },
      paint: {
        'text-color': colors.waterLabel,
        'text-halo-color': colors.water,
        'text-halo-width': 0.8,
      },
    },
    {
      id: 'label-road',
      type: 'symbol',
      source: SRC,
      'source-layer': 'transportation_name',
      minzoom: 13,
      layout: {
        'symbol-placement': 'line',
        'text-field': nameExpr,
        'text-font': [source.fonts.regular],
        'text-size': 11,
      },
      paint: { 'text-color': colors.label, 'text-halo-color': colors.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'label-place-minor',
      type: 'symbol',
      source: SRC,
      'source-layer': 'place',
      minzoom: 10,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['village', 'suburb', 'neighbourhood', 'hamlet']],
      ],
      layout: {
        'text-field': nameExpr,
        'text-font': placeFont,
        'text-size': 12,
        'text-max-width': 8,
      },
      paint: { 'text-color': colors.label, 'text-halo-color': colors.halo, 'text-halo-width': 1.4 },
    },
    {
      id: 'label-place-town',
      type: 'symbol',
      source: SRC,
      'source-layer': 'place',
      minzoom: 6,
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]],
      layout: {
        'text-field': nameExpr,
        'text-font': placeFont,
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 12, 14, 18],
        'text-max-width': 8,
      },
      paint: {
        'text-color': colors.labelMajor,
        'text-halo-color': colors.halo,
        'text-halo-width': 1.6,
      },
    },
    {
      id: 'label-country',
      type: 'symbol',
      source: SRC,
      'source-layer': 'place',
      maxzoom: 8,
      filter: ['==', ['get', 'class'], 'country'],
      layout: {
        'text-field': nameExpr,
        'text-font': majorFont,
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 6, 15],
        'text-transform': 'uppercase',
        'text-letter-spacing': atlas ? 0.2 : 0.08,
        'text-max-width': 7,
      },
      paint: {
        'text-color': colors.labelMajor,
        'text-halo-color': colors.halo,
        'text-halo-width': 1.6,
      },
    },
  ];

  return {
    version: 8,
    name: `wandering-${experience}`,
    sources: {
      [SRC]: { type: 'vector', url: source.tileJsonUrl, attribution: source.attribution },
    },
    glyphs: source.glyphsUrl,
    layers,
  };
}
