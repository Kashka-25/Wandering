import type { Destination } from '@wandering/local-data';
import { useMemo } from 'react';
import { buildClusterIndex, type MapItem, type Viewport } from '@/features/destinations/clusters';

export type { Viewport };

export interface MapViewport extends Viewport {
  center: { lat: number; lng: number };
}

/** Names appear next to markers once the map is zoomed in far enough to have room for them. */
export const SHOW_NAMES_FROM_ZOOM = 5;

export const WORLD_BOUNDS: Viewport['bounds'] = [-180, -85, 180, 85];

export function useMapItems(
  places: readonly Destination[] | undefined,
  viewport: Viewport,
): MapItem[] {
  const itemsFor = useMemo(() => buildClusterIndex(places ?? []), [places]);
  return useMemo(() => itemsFor(viewport), [itemsFor, viewport]);
}
