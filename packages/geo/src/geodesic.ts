import { haversineDistanceM, type LatLng } from './distance';

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Distance of each leg of an ordered path, in metres (one fewer than the points). */
export function legDistancesM(points: readonly LatLng[]): number[] {
  const legs: number[] = [];
  for (let i = 1; i < points.length; i++) {
    legs.push(haversineDistanceM(points[i - 1] as LatLng, points[i] as LatLng));
  }
  return legs;
}

/**
 * Point a fraction `t` (0..1) of the way along the great circle from `a` to `b`
 * (spherical linear interpolation).
 */
export function greatCirclePoint(a: LatLng, b: LatLng, t: number): LatLng {
  const φ1 = toRad(a.lat);
  const λ1 = toRad(a.lng);
  const φ2 = toRad(b.lat);
  const λ2 = toRad(b.lng);
  const x1 = Math.cos(φ1) * Math.cos(λ1);
  const y1 = Math.cos(φ1) * Math.sin(λ1);
  const z1 = Math.sin(φ1);
  const x2 = Math.cos(φ2) * Math.cos(λ2);
  const y2 = Math.cos(φ2) * Math.sin(λ2);
  const z2 = Math.sin(φ2);
  const dot = Math.min(1, Math.max(-1, x1 * x2 + y1 * y2 + z1 * z2));
  const ω = Math.acos(dot);
  if (ω < 1e-12) return { lat: a.lat, lng: a.lng };
  const s = Math.sin(ω);
  const k1 = Math.sin((1 - t) * ω) / s;
  const k2 = Math.sin(t * ω) / s;
  const x = k1 * x1 + k2 * x2;
  const y = k1 * y1 + k2 * y2;
  const z = k1 * z1 + k2 * z2;
  return { lat: toDeg(Math.atan2(z, Math.hypot(x, y))), lng: toDeg(Math.atan2(y, x)) };
}

/**
 * The path as it should be drawn on a flat map: each leg longer than `maxSegmentM`
 * is split along its great circle, so a flight curves the way it really flies.
 *
 * Longitudes are "unwrapped" (they may go past ±180) so a leg that crosses the
 * antimeridian is drawn the short way across the Pacific, not back around the world.
 * MapLibre draws such coordinates correctly.
 */
export function geodesicPath(points: readonly LatLng[], maxSegmentM = 100_000): LatLng[] {
  if (points.length === 0) return [];
  const out: LatLng[] = [{ ...(points[0] as LatLng) }];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as LatLng;
    const b = points[i] as LatLng;
    const steps = Math.max(1, Math.ceil(haversineDistanceM(a, b) / maxSegmentM));
    for (let s = 1; s <= steps; s++) {
      const p = s === steps ? { lat: b.lat, lng: b.lng } : greatCirclePoint(a, b, s / steps);
      const prev = out[out.length - 1] as LatLng;
      let lng = p.lng;
      while (lng - prev.lng > 180) lng -= 360;
      while (lng - prev.lng < -180) lng += 360;
      out.push({ lat: p.lat, lng });
    }
  }
  return out;
}

/** The first `fraction` (0..1) of a drawn path, by length. Used for the "ink-in" animation. */
export function partialPath(points: readonly LatLng[], fraction: number): LatLng[] {
  if (points.length < 2 || fraction >= 1) return [...points];
  if (fraction <= 0) return points.slice(0, 1);
  const legs = legDistancesM(points);
  const total = legs.reduce((s, d) => s + d, 0);
  let remaining = total * fraction;
  const out: LatLng[] = [points[0] as LatLng];
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i] as number;
    const a = points[i] as LatLng;
    const b = points[i + 1] as LatLng;
    if (remaining >= leg) {
      out.push(b);
      remaining -= leg;
      continue;
    }
    const t = leg === 0 ? 0 : remaining / leg;
    // Legs here are already short (see geodesicPath), so a straight blend is accurate enough.
    out.push({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t });
    break;
  }
  return out;
}

/** [west, south, east, north] around a drawn path, or null when it is empty. */
export function pathBounds(
  points: readonly LatLng[],
): [west: number, south: number, east: number, north: number] | null {
  if (points.length === 0) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const p of points) {
    w = Math.min(w, p.lng);
    e = Math.max(e, p.lng);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  return [w, s, e, n];
}
