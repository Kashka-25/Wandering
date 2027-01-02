import { haversineDistanceM, type LatLng } from '@wandering/geo';
import type { Expedition, Route } from '@wandering/local-data';

/** A waypoint picked on the map (not one of your places) counts as "at" a place within this. */
export const NEAR_PLACE_M = 2_000;

type AtlasPlace = { id: string; location: LatLng };
type ExpeditionStops = Pick<Expedition, 'id' | 'itinerary'>;

/** True when one of the route's waypoints is the place, or a spot close to it. */
function passesThrough(route: Route, place: AtlasPlace): boolean {
  return route.waypoints.some((w) => {
    if (w.destinationId === place.id) return true;
    return haversineDistanceM(w, place.location) <= NEAR_PLACE_M;
  });
}

/**
 * The planned routes to draw on the Atlas while one place is open (Cassidy, 2 Jan 2027: planned
 * lines stay hidden until you tap that trip on the map). A route belongs to the place when one of
 * its waypoints is that place or sits close by, or when it is part of an expedition whose
 * itinerary stops there.
 */
export function plannedRoutesAt(
  place: AtlasPlace | null,
  routes: readonly Route[],
  expeditions: readonly ExpeditionStops[],
): Route[] {
  if (!place) return [];
  const stopsHere = (x: ExpeditionStops) => x.itinerary.some((s) => s.destinationId === place.id);
  const viaExpedition = new Set(expeditions.filter(stopsHere).map((x) => x.id));
  return routes.filter((r) => {
    if (r.waypoints.length < 2) return false;
    if (r.expeditionId !== null && viaExpedition.has(r.expeditionId)) return true;
    return passesThrough(r, place);
  });
}
