import { EARTH_RADIUS_M, type LatLng } from './distance';

/**
 * Douglas–Peucker simplification with a tolerance in metres.
 *
 * Points are projected onto a local equirectangular plane around the path's
 * mean latitude. That is accurate for journey-scale paths (tens of km) and
 * good enough for display. The first and last points are always kept.
 * Used for `journeys.path_simplified` on the device (ADR 0008).
 */
export function simplifyPath<T extends LatLng>(points: readonly T[], toleranceM: number): T[] {
  if (points.length <= 2 || toleranceM <= 0) return [...points];

  const meanLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const kx = (Math.PI / 180) * EARTH_RADIUS_M * Math.cos((meanLat * Math.PI) / 180);
  const ky = (Math.PI / 180) * EARTH_RADIUS_M;
  const xy = points.map((p) => [p.lng * kx, p.lat * ky] as const);

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  // Iterative stack, so very long tracks cannot overflow the call stack.
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop() as [number, number];
    const [ax, ay] = xy[start] as readonly [number, number];
    const [bx, by] = xy[end] as readonly [number, number];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;

    let maxDist = -1;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const [px, py] = xy[i] as readonly [number, number];
      let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const ex = px - (ax + t * dx);
      const ey = py - (ay + t * dy);
      const d = Math.hypot(ex, ey);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > toleranceM) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  return points.filter((_, i) => keep[i] === 1);
}
