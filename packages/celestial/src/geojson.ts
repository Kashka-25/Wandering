import { ANGLES, BODY_NAMES, type Angle, type CelestialBody } from './bodies';
import { computeChart, type Chart, type ChartOptions } from './lines';

/** A line as the map draws it: plain GeoJSON, so it works with MapLibre on the phone and the web. */
export interface CelestialLineFeature {
  type: 'Feature';
  id: string;
  properties: { body: CelestialBody; angle: Angle; label: string };
  geometry: { type: 'MultiLineString'; coordinates: [number, number][][] };
}

export interface CelestialFeatureCollection {
  type: 'FeatureCollection';
  features: CelestialLineFeature[];
}

const label = (body: CelestialBody, angle: Angle) => `${BODY_NAMES[body]} ${angle}`;

/** The chart's lines, one feature per body and angle, filtered to what the map shows. */
export function chartToGeoJson(
  chart: Chart,
  show: { bodies?: readonly CelestialBody[]; angles?: readonly Angle[] } = {},
): CelestialFeatureCollection {
  const bodies = new Set(show.bodies ?? chart.lines.map((l) => l.body));
  const angles = new Set(show.angles ?? ANGLES);
  return {
    type: 'FeatureCollection',
    features: chart.lines
      .filter((l) => bodies.has(l.body) && angles.has(l.angle))
      .map((l) => ({
        type: 'Feature',
        id: `${l.body}-${l.angle}`,
        properties: { body: l.body, angle: l.angle, label: label(l.body, l.angle) },
        geometry: {
          type: 'MultiLineString',
          coordinates: l.segments.map((seg) => seg.map((p): [number, number] => [p.lng, p.lat])),
        },
      })),
  };
}

/**
 * For a birth time known only within a window: each line drawn at steps across the window, so the
 * map shows a soft band of everywhere the line could be. One feature per body and angle.
 */
export function windowBandsGeoJson(
  start: Date,
  end: Date,
  options: ChartOptions & { angles?: readonly Angle[]; stepMinutes?: number } = {},
): CelestialFeatureCollection {
  const span = end.getTime() - start.getTime();
  const stepMs = (options.stepMinutes ?? 15) * 60_000;
  const steps = Math.max(1, Math.min(48, Math.ceil(span / stepMs)));
  const byLine = new Map<string, CelestialLineFeature>();
  for (let k = 0; k <= steps; k++) {
    const chart = computeChart(new Date(start.getTime() + (span * k) / steps), {
      ...options,
      stepDeg: 2,
    });
    for (const f of chartToGeoJson(chart, options.angles ? { angles: options.angles } : {})
      .features) {
      const found = byLine.get(f.id);
      if (found) found.geometry.coordinates.push(...f.geometry.coordinates);
      else byLine.set(f.id, f);
    }
  }
  return { type: 'FeatureCollection', features: [...byLine.values()] };
}
