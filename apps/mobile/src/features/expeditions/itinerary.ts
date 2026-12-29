import { canTransition } from '@wandering/domain';
import type {
  Destination,
  DestinationsRepository,
  Expedition,
  ExpeditionsRepository,
} from '@wandering/local-data';
import { placeRefFor, type PlaceResult } from '@/features/search/searchApi';
import { t } from '@/i18n';

interface Repos {
  destinations: DestinationsRepository;
  expeditions: ExpeditionsRepository;
}

/** The atlas place a search result already is: same search reference, or same name and spot. */
export function knownPlace(
  places: readonly Destination[],
  r: PlaceResult,
): Destination | undefined {
  return places.find(
    (p) =>
      (p.placeRef as { ref?: unknown } | null)?.ref === r.placeRef ||
      (p.name === r.name &&
        Math.abs(p.location.lat - r.location.lat) < 0.0005 &&
        Math.abs(p.location.lng - r.location.lng) < 0.0005),
  );
}

/**
 * Adds a place to the end of an itinerary and marks it Planned, as when an expedition gathers
 * places. Returns a sentence for the screen to show.
 */
export async function addToItinerary(
  repos: Repos,
  expedition: Expedition,
  place: Destination,
  savedToAtlas = false,
): Promise<string> {
  if (place.status !== 'planned' && canTransition(place.status, 'planned'))
    await repos.destinations.setStatus(place.id, 'planned');
  if (expedition.itinerary.some((s) => s.destinationId === place.id))
    return t('{name} is already in this itinerary.', { name: place.name });
  await repos.expeditions.update(expedition.id, (cur) => ({
    itinerary: [...cur.itinerary, { destinationId: place.id }],
  }));
  return savedToAtlas
    ? t('{name} added to the itinerary and saved to your atlas.', { name: place.name })
    : t('{name} added to the itinerary.', { name: place.name });
}

/**
 * Adds a searched place to the itinerary. A place already in the atlas is reused; otherwise it is
 * saved to the atlas first.
 */
export async function addSearchedToItinerary(
  repos: Repos,
  expedition: Expedition,
  places: readonly Destination[],
  r: PlaceResult,
): Promise<string> {
  const known = knownPlace(places, r);
  const place =
    known ??
    (await repos.destinations.create({
      name: r.name,
      location: r.location,
      placeRef: placeRefFor(r),
      // A past trip's places were visited; anything else is still a wish.
      status: expedition.status === 'completed' ? 'visited' : 'wishlist',
    }));
  return addToItinerary(repos, expedition, place, !known);
}

/** The stops of an itinerary that still exist in the atlas, in order. */
export function itineraryStops(expedition: Expedition, places: readonly Destination[]) {
  const byId = new Map(places.map((p) => [p.id, p]));
  return expedition.itinerary
    .map((s) => byId.get(s.destinationId))
    .filter((p): p is Destination => !!p);
}

/** The middle of an itinerary's stops (for ranking search results), or null with no stops. */
export function itineraryCentre(stops: readonly Destination[]) {
  if (stops.length === 0) return null;
  return {
    lat: stops.reduce((a, p) => a + p.location.lat, 0) / stops.length,
    lng: stops.reduce((a, p) => a + p.location.lng, 0) / stops.length,
  };
}

/** Map bounds around some stops, padded so a single stop still shows its surroundings. */
export function boundsAround(
  stops: readonly { location: { lat: number; lng: number } }[],
): [west: number, south: number, east: number, north: number] | null {
  if (stops.length === 0) return null;
  const lats = stops.map((p) => p.location.lat);
  const lngs = stops.map((p) => p.location.lng);
  const pad = stops.length === 1 ? 0.5 : 0.2;
  return [
    Math.min(...lngs) - pad,
    Math.min(...lats) - pad,
    Math.max(...lngs) + pad,
    Math.max(...lats) + pad,
  ];
}
