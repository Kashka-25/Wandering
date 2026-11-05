import { haversineDistanceM } from '@wandering/geo';
import type { Destination } from '@wandering/local-data';

/** How close counts as "at" one of your places when checking in. */
export const NEAR_M = 300;

/** Your places within NEAR_M of a point, nearest first, with their distances. */
export function placesNear(
  places: readonly Destination[],
  at: { lat: number; lng: number },
  withinM = NEAR_M,
): { place: Destination; distanceM: number }[] {
  return places
    .map((place) => ({ place, distanceM: haversineDistanceM(at, place.location) }))
    .filter((x) => x.distanceM <= withinM)
    .sort((a, b) => a.distanceM - b.distanceM);
}

/** "120 m" or "1.2 km". */
export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}
