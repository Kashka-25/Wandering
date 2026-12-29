import type { LatLng } from '@wandering/geo';
import { ANGLES, CELESTIAL_BODIES, type Angle, type CelestialBody } from './bodies';
import { astronomyEngine, type Ephemeris, type EquatorialPosition } from './ephemeris';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** Wraps a longitude into −180…180. */
export function normLng(lng: number): number {
  const x = (((lng + 180) % 360) + 360) % 360;
  return x - 180;
}

/** One astrocartography line: where a body sat on an angle at the birth moment. */
export interface CelestialLine {
  body: CelestialBody;
  angle: Angle;
  /** The path, south to north, cut where it crosses the antimeridian so no piece wraps the map. */
  segments: LatLng[][];
}

export interface Chart {
  utc: Date;
  /** Greenwich apparent sidereal time, degrees. */
  siderealDeg: number;
  positions: Record<CelestialBody, EquatorialPosition>;
  lines: CelestialLine[];
  engine: string;
}

export interface ChartOptions {
  ephemeris?: Ephemeris;
  bodies?: readonly CelestialBody[];
  /** How far towards the poles to draw. Web maps stop at about 85°; distances use the full curve. */
  maxLat?: number;
  /** Latitude step for the curves, degrees. */
  stepDeg?: number;
}

/** Longitude of the meridian (MC) line: where the body's right ascension equals local sidereal time. */
export function mcLongitude(pos: EquatorialPosition, siderealDeg: number): number {
  return normLng(pos.raDeg - siderealDeg);
}

/**
 * The semi-diurnal arc H₀ at a latitude: how far from the meridian the body rises and sets, from
 * cos H₀ = −tan φ · tan δ (geometric horizon, no refraction). Null where it never rises or sets.
 */
export function semiDiurnalArcDeg(latDeg: number, decDeg: number): number | null {
  const c = -Math.tan(latDeg * RAD) * Math.tan(decDeg * RAD);
  if (c < -1 - 1e-12 || c > 1 + 1e-12) return null;
  return Math.acos(Math.max(-1, Math.min(1, c))) * DEG;
}

/** The latitude where the rising and setting curves stop: 90° − |δ|. */
export function horizonLimitDeg(decDeg: number): number {
  return 90 - Math.abs(decDeg);
}

/** Splits a south-to-north path with unwrapped longitudes at ±180°, so each piece stays on the map. */
export function splitAtAntimeridian(points: readonly LatLng[]): LatLng[][] {
  const out: LatLng[][] = [];
  let current: LatLng[] = [];
  let prev: LatLng | null = null;
  for (const raw of points) {
    if (prev) {
      // Find each multiple of 360 offset by 180 between prev and raw, and cut there.
      const lo = Math.min(prev.lng, raw.lng);
      const hi = Math.max(prev.lng, raw.lng);
      const cuts: number[] = [];
      for (let k = Math.ceil((lo - 180) / 360); 180 + 360 * k <= hi; k++) {
        const x = 180 + 360 * k;
        if (x > lo && x < hi) cuts.push(x);
      }
      if (raw.lng < prev.lng) cuts.reverse();
      for (const x of cuts) {
        const t = (x - prev.lng) / (raw.lng - prev.lng);
        const lat = prev.lat + t * (raw.lat - prev.lat);
        const east = raw.lng > prev.lng;
        current.push({ lat, lng: east ? 180 : -180 });
        out.push(current);
        current = [{ lat, lng: east ? -180 : 180 }];
      }
    }
    current.push({ lat: raw.lat, lng: normLng(raw.lng) === -180 ? 180 : normLng(raw.lng) });
    prev = raw;
  }
  if (current.length > 1) out.push(current);
  return out;
}

function meridian(lng: number, maxLat: number, stepDeg: number): LatLng[][] {
  const pts: LatLng[] = [];
  for (let lat = -maxLat; lat < maxLat; lat += stepDeg) pts.push({ lat, lng });
  pts.push({ lat: maxLat, lng });
  return [pts];
}

/**
 * A rising (AC) or setting (DC) curve. It is sampled both on a latitude grid and evenly in hour angle,
 * so it stays smooth where it bends sharply near its polar limit.
 */
function horizonCurve(
  pos: EquatorialPosition,
  siderealDeg: number,
  angle: 'AC' | 'DC',
  maxLat: number,
  stepDeg: number,
): LatLng[][] {
  const limit = Math.min(maxLat, horizonLimitDeg(pos.decDeg));
  const lats = new Set<number>();
  // Whole multiples of the step, so every chart is sampled at the same latitudes.
  for (let k = Math.ceil(-limit / stepDeg); k * stepDeg < limit; k++) lats.add(k * stepDeg);
  lats.add(-limit);
  lats.add(limit);
  const tanDec = Math.tan(pos.decDeg * RAD);
  if (Math.abs(tanDec) > 1e-9) {
    for (let h = 0; h <= 180; h += 1) {
      const lat = Math.atan(-Math.cos(h * RAD) / tanDec) * DEG;
      if (Math.abs(lat) <= limit) lats.add(lat);
    }
  }
  const mc = pos.raDeg - siderealDeg;
  const sign = angle === 'AC' ? -1 : 1;
  const pts: LatLng[] = [];
  let prevLng: number | null = null;
  for (const lat of [...lats].sort((a, b) => a - b)) {
    const h0 = semiDiurnalArcDeg(lat, pos.decDeg);
    if (h0 === null) continue;
    let lng = mc + sign * h0;
    // Keep longitudes continuous (unwrapped) so the split can find the antimeridian.
    if (prevLng !== null) lng += 360 * Math.round((prevLng - lng) / 360);
    else lng = normLng(lng);
    pts.push({ lat, lng });
    prevLng = lng;
  }
  return splitAtAntimeridian(pts);
}

/** The path of one line, for a body at a position. */
export function linePath(
  pos: EquatorialPosition,
  siderealDeg: number,
  angle: Angle,
  { maxLat = 85, stepDeg = 1 }: Pick<ChartOptions, 'maxLat' | 'stepDeg'> = {},
): LatLng[][] {
  const mc = mcLongitude(pos, siderealDeg);
  if (angle === 'MC') return meridian(mc, maxLat, stepDeg);
  if (angle === 'IC') return meridian(normLng(mc + 180), maxLat, stepDeg);
  return horizonCurve(pos, siderealDeg, angle, maxLat, stepDeg);
}

/** Works out a chart: the ten positions and their 40 lines, for a birth moment in UTC. */
export function computeChart(utc: Date, options: ChartOptions = {}): Chart {
  const ephemeris = options.ephemeris ?? astronomyEngine;
  const bodies = options.bodies ?? CELESTIAL_BODIES;
  const siderealDeg = ephemeris.siderealDeg(utc);
  const positions = {} as Record<CelestialBody, EquatorialPosition>;
  const lines: CelestialLine[] = [];
  for (const body of bodies) {
    const pos = ephemeris.position(body, utc);
    positions[body] = pos;
    for (const angle of ANGLES) {
      lines.push({ body, angle, segments: linePath(pos, siderealDeg, angle, options) });
    }
  }
  return { utc, siderealDeg, positions, lines, engine: ephemeris.name };
}
