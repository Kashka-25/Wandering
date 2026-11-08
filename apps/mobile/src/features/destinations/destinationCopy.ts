import type { DestinationStatus } from '@wandering/domain';

/** The button text for moving a place to `to`, in the traveller's words rather than status names. */
export function transitionLabel(from: DestinationStatus, to: DestinationStatus): string {
  switch (to) {
    case 'wishlist':
      return 'Move to wishlist';
    case 'planned':
      return from === 'visited' ? 'Plan a revisit' : 'Plan a trip';
    case 'in_progress':
      return from === 'visited' ? 'I’m back there now' : 'I’m there now';
    case 'visited':
      return 'Mark as visited';
    case 'saved':
      return 'Keep as a saved place';
  }
}

/**
 * Statuses offered when a place is first added, with the same words as the legend and markers.
 * "In progress" comes later, from the card.
 */
export const NEW_PLACE_STATUSES: readonly { value: DestinationStatus; label: string }[] = [
  { value: 'wishlist', label: 'Wishlist' },
  { value: 'planned', label: 'Planned' },
  { value: 'visited', label: 'Visited' },
  { value: 'saved', label: 'Saved' },
];

/** "38.7223° N, 9.1393° W" */
export function formatCoordinates(lat: number, lng: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

/** "city, food , city" → ["city", "food"]: trimmed, lower-cased, de-duplicated, empty ones dropped. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  for (const raw of text.split(',')) {
    const t = raw.trim().toLowerCase();
    if (t) seen.add(t.slice(0, 40));
  }
  return [...seen];
}
