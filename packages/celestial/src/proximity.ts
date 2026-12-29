import { EARTH_RADIUS_M, type LatLng } from '@wandering/geo';
import { at } from './at';
import type { Angle, CelestialBody } from './bodies';
import type { EquatorialPosition } from './ephemeris';
import { linePath, mcLongitude, normLng, type Chart, type CelestialLine } from './lines';

const RAD = Math.PI / 180;
const R_KM = EARTH_RADIUS_M / 1000;

/** How close a line passes, in words: never a score. */
export type Band = 'strong' | 'noticeable' | 'subtle' | 'distant';

export const BANDS: readonly { band: Band; label: string; upToKm: number }[] = [
  { band: 'strong', label: 'Strong', upToKm: 100 },
  { band: 'noticeable', label: 'Noticeable', upToKm: 250 },
  { band: 'subtle', label: 'Subtle', upToKm: 500 },
  { band: 'distant', label: 'Distant', upToKm: Infinity },
];

export function bandFor(km: number): Band {
  return BANDS.find((b) => km < b.upToKm)?.band ?? 'distant';
}

type Vec = [number, number, number];
const vec = ({ lat, lng }: LatLng): Vec => [
  Math.cos(lat * RAD) * Math.cos(lng * RAD),
  Math.cos(lat * RAD) * Math.sin(lng * RAD),
  Math.sin(lat * RAD),
];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const angleBetween = (a: Vec, b: Vec) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));

/** Great-circle distance from a point to a meridian (the whole half-circle from pole to pole), km. */
export function distanceToMeridianKm(p: LatLng, meridianLng: number): number {
  const dLng = normLng(p.lng - meridianLng) * RAD;
  const lat = p.lat * RAD;
  if (Math.abs(dLng) <= Math.PI / 2)
    return Math.asin(Math.abs(Math.sin(dLng)) * Math.cos(lat)) * R_KM;
  // The nearest point of the half-meridian is the nearer pole.
  return (Math.PI / 2 - Math.abs(lat)) * R_KM;
}

/** Shortest great-circle distance from a point to a path made of short segments, km. */
export function distanceToPathKm(p: LatLng, segments: readonly (readonly LatLng[])[]): number {
  const P = vec(p);
  let best = Infinity;
  for (const seg of segments) {
    for (let i = 0; i < seg.length; i++) {
      const A = vec(at(seg, i));
      best = Math.min(best, angleBetween(P, A));
      if (i === 0) continue;
      const B = vec(at(seg, i - 1));
      const n = cross(B, A);
      const len = Math.hypot(...n);
      if (len < 1e-15) continue;
      const N: Vec = [n[0] / len, n[1] / len, n[2] / len];
      // The foot of the perpendicular lies within the segment when P is "between" B and A.
      if (dot(cross(B, P), N) >= 0 && dot(cross(P, A), N) >= 0) {
        best = Math.min(best, Math.abs(Math.asin(Math.max(-1, Math.min(1, dot(P, N))))));
      }
    }
  }
  return best * R_KM;
}

export interface NearbyLine {
  body: CelestialBody;
  angle: Angle;
  km: number;
  band: Band;
}

/** Distance from a place to one line of a chart, using the full curve (not cut off for the map). */
export function distanceToLineKm(
  p: LatLng,
  pos: EquatorialPosition,
  siderealDeg: number,
  angle: Angle,
): number {
  const mc = mcLongitude(pos, siderealDeg);
  if (angle === 'MC') return distanceToMeridianKm(p, mc);
  if (angle === 'IC') return distanceToMeridianKm(p, normLng(mc + 180));
  // Fine sampling (0.25°) keeps the error well under a kilometre.
  return distanceToPathKm(p, linePath(pos, siderealDeg, angle, { maxLat: 90, stepDeg: 0.25 }));
}

/** Every line within `withinKm` of a place, nearest first. */
export function linesNear(chart: Chart, p: LatLng, withinKm = 500): NearbyLine[] {
  const out: NearbyLine[] = [];
  for (const line of chart.lines) {
    const km = distanceToLineKm(p, chart.positions[line.body], chart.siderealDeg, line.angle);
    if (km <= withinKm) out.push({ body: line.body, angle: line.angle, km, band: bandFor(km) });
  }
  return out.sort((a, b) => a.km - b.km);
}

export interface Crossing {
  lat: number;
  lng: number;
  a: { body: CelestialBody; angle: Angle };
  b: { body: CelestialBody; angle: Angle };
}

type Seg = { a: LatLng; b: LatLng; line: CelestialLine };

/**
 * Where two lines of different bodies cross on the map. Segments are short (about a degree), so they
 * are intersected as straight pieces in longitude/latitude, after a grid narrows down the pairs.
 */
export function findCrossings(chart: Chart): Crossing[] {
  const CELL = 5;
  const grid = new Map<string, Seg[]>();
  for (const line of chart.lines) {
    for (const seg of line.segments) {
      for (let i = 1; i < seg.length; i++) {
        const s: Seg = { a: at(seg, i - 1), b: at(seg, i), line };
        const x0 = Math.floor(Math.min(s.a.lng, s.b.lng) / CELL);
        const x1 = Math.floor(Math.max(s.a.lng, s.b.lng) / CELL);
        const y0 = Math.floor(Math.min(s.a.lat, s.b.lat) / CELL);
        const y1 = Math.floor(Math.max(s.a.lat, s.b.lat) / CELL);
        for (let x = x0; x <= x1; x++)
          for (let y = y0; y <= y1; y++) {
            const key = `${x},${y}`;
            const cell = grid.get(key);
            if (cell) cell.push(s);
            else grid.set(key, [s]);
          }
      }
    }
  }
  const seen = new Set<string>();
  const out: Crossing[] = [];
  for (const cell of grid.values()) {
    for (let i = 0; i < cell.length; i++) {
      for (let j = i + 1; j < cell.length; j++) {
        const s = at(cell, i);
        const t = at(cell, j);
        if (s.line.body === t.line.body) continue;
        const hit = intersect(s.a, s.b, t.a, t.b);
        if (!hit) continue;
        const [first, second]: [Seg, Seg] =
          `${s.line.body}${s.line.angle}` < `${t.line.body}${t.line.angle}` ? [s, t] : [t, s];
        const key = `${first.line.body}${first.line.angle}|${second.line.body}${second.line.angle}|${hit.lat.toFixed(2)},${hit.lng.toFixed(2)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          ...hit,
          a: { body: first.line.body, angle: first.line.angle },
          b: { body: second.line.body, angle: second.line.angle },
        });
      }
    }
  }
  return out.sort((x, y) => x.lat - y.lat || x.lng - y.lng);
}

function intersect(p1: LatLng, p2: LatLng, p3: LatLng, p4: LatLng): LatLng | null {
  const d = (p2.lng - p1.lng) * (p4.lat - p3.lat) - (p2.lat - p1.lat) * (p4.lng - p3.lng);
  if (Math.abs(d) < 1e-12) return null;
  const t = ((p3.lng - p1.lng) * (p4.lat - p3.lat) - (p3.lat - p1.lat) * (p4.lng - p3.lng)) / d;
  const u = ((p3.lng - p1.lng) * (p2.lat - p1.lat) - (p3.lat - p1.lat) * (p2.lng - p1.lng)) / d;
  // Half-open on the far end, so a crossing exactly at a shared vertex is counted once.
  if (t < 0 || t >= 1 || u < 0 || u >= 1) return null;
  return { lat: p1.lat + t * (p2.lat - p1.lat), lng: p1.lng + t * (p2.lng - p1.lng) };
}
