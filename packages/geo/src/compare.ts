import { haversineDistanceM, type LatLng } from './distance';
import { geodesicPath, legDistancesM } from './geodesic';

/**
 * Planned vs recorded (PRODUCT_SPEC R-3): how a recorded journey compares with the route it set
 * out to follow. Everything here is approximate on purpose: a planned route is a line between
 * stops, not a road network, so "on plan" means "near the planned line".
 */
export interface PlanComparison {
  plannedM: number;
  recordedM: number;
  /** recorded − planned, in metres. */
  differenceM: number;
  /** Which planned stops the journey came near, in plan order. */
  stops: { index: number; reached: boolean; closestM: number }[];
  /** Share of the recorded path within `nearM` of the planned line, 0–1. */
  onPlanShare: number;
  /** The distance counted as "near" for this travel mode. */
  nearM: number;
}

/** How close counts as reaching a stop, by how you travel. */
export const NEAR_M: Record<string, number> = {
  walk: 150,
  cycle: 250,
  drive: 600,
  transit: 600,
  boat: 1500,
  flight: 20_000,
};

/** Shortest distance from p to the segment a–b, on a local flat projection (fine at these scales). */
export function distanceToSegmentM(p: LatLng, a: LatLng, b: LatLng): number {
  const wrap = (d: number) => (((d % 360) + 540) % 360) - 180;
  const k = Math.cos((p.lat * Math.PI) / 180);
  const ax = wrap(a.lng - p.lng) * k;
  const ay = a.lat - p.lat;
  // Unwrap across the antimeridian so the segment stays short.
  const dLng = wrap(b.lng - a.lng);
  const bx = ax + dLng * k;
  const by = b.lat - p.lat;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.sqrt(cx * cx + cy * cy) * 111_195;
}

function distanceToLineM(p: LatLng, line: readonly LatLng[]): number {
  if (line.length === 0) return Infinity;
  if (line.length === 1) return haversineDistanceM(p, line[0] as LatLng);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    best = Math.min(best, distanceToSegmentM(p, line[i - 1] as LatLng, line[i] as LatLng));
  }
  return best;
}

export function comparePlan(
  planned: readonly LatLng[],
  recorded: readonly LatLng[],
  travelMode = 'walk',
  recordedM?: number,
): PlanComparison {
  const nearM = NEAR_M[travelMode] ?? 150;
  const plannedM = legDistancesM(planned).reduce((s, d) => s + d, 0);
  const recM = recordedM ?? legDistancesM(recorded).reduce((s, d) => s + d, 0);
  // Long legs follow the great circle, as the map draws them.
  const plannedLine = geodesicPath(planned, 50_000);
  const stops = planned.map((stop, index) => {
    const closestM = recorded.reduce((m, p) => Math.min(m, haversineDistanceM(stop, p)), Infinity);
    return { index, reached: closestM <= nearM, closestM };
  });
  const near = recorded.filter((p) => distanceToLineM(p, plannedLine) <= nearM).length;
  return {
    plannedM,
    recordedM: recM,
    differenceM: recM - plannedM,
    stops,
    onPlanShare: recorded.length ? near / recorded.length : 0,
    nearM,
  };
}
