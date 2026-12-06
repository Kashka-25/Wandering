import type { DestinationStatus } from '@wandering/domain';
import { t } from '@/i18n';

/** The button text for moving a place to `to`, in the traveller's words rather than status names. */
export function transitionLabel(from: DestinationStatus, to: DestinationStatus): string {
  switch (to) {
    case 'wishlist':
      return t('Move to wishlist');
    case 'planned':
      return from === 'visited' ? t('Plan a revisit') : t('Plan a trip');
    case 'in_progress':
      return from === 'visited' ? t('I’m back there now') : t('I’m there now');
    case 'visited':
      return t('Mark as visited');
    case 'saved':
      return t('Keep as a saved place');
  }
}

/**
 * Statuses offered when a place is first added, with the same words as the legend and markers.
 * "In progress" comes later, from the card.
 */
export const NEW_PLACE_STATUSES: readonly { value: DestinationStatus; label: string }[] = [
  {
    value: 'wishlist',
    get label() {
      return t('Wishlist');
    },
  },
  {
    value: 'planned',
    get label() {
      return t('Planned');
    },
  },
  {
    value: 'visited',
    get label() {
      return t('Visited');
    },
  },
  {
    value: 'saved',
    get label() {
      return t('Saved');
    },
  },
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
    const tmp = raw.trim().toLowerCase();
    if (tmp) seen.add(tmp.slice(0, 40));
  }
  return [...seen];
}
