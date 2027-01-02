import { haversineDistanceM, type LatLng } from '@wandering/geo';
import type { Expedition, Route } from '@wandering/local-data';

/** A waypoint picked on the map (not one of your places) counts as "at" a place within this. */
export const NEAR_PLACE_M = 2_000;

/**
 * The planned routes to draw on the Atlas while one place is open (Cassidy, 2 Jan 2027: planned
 * lines stay hidden until you tap that trip on the map). A route belongs to the place when one of
 * its waypoints is that place or sits close by, or when it is part of an expedition whose
 * itinerary stops there.
 */
export function plannedRoutesAt(
  place: { id: string; location: LatLng } | null,
  routes: readonly Route[],
  expeditions: readonly Pick<Expedition, 'id' | 'itinerary'>[],
): Route[] {
  if (!place) return [];
  const viaExpedition = new Set(
    expeditions
      .filter((x) => x.itinerary.some((s) => s.destinationId === place.id))
      .map((x) => x.id),
  );
  return routes.filter(
    (r) =>
      r.waypoints.length >= 2 &&
      ((r.expeditionId !== null && viaExpedition.has(r.expeditionId)) ||
        r.waypoints.some(
          (w) =>
            w.destinationId === place.id ||
            haversineDistanceM(w, place.location) <= NEAR_PLACE_M,
        )),
  );
}
