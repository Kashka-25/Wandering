import type { LatLng } from './distance';

/**
 * Provider-independent interfaces (ADR 0004). Concrete providers such as
 * MapTiler are implemented in the app and configured through environment
 * variables. API keys never live in this package.
 */

export interface MapProvider {
  readonly id: string;
  /** MapLibre style URL or inline style JSON for each Wandering experience. */
  styleFor(experience: 'atlas' | 'social'): string | object;
  /** Attribution text that must be visible on every map. */
  readonly attribution: string;
}

export interface GeocodeResult {
  providerId: string;
  /** Provider's own place id, kept in `destinations.place_ref`. */
  placeRef: string;
  name: string;
  /** For example "Lisbon, Portugal". */
  context: string;
  location: LatLng;
  bbox?: [west: number, south: number, east: number, north: number];
}

export interface GeocodingProvider {
  readonly id: string;
  search(
    query: string,
    options?: { near?: LatLng; limit?: number; signal?: AbortSignal },
  ): Promise<GeocodeResult[]>;
  reverse(location: LatLng, options?: { signal?: AbortSignal }): Promise<GeocodeResult | null>;
}

export type RoutingMode = 'walk' | 'cycle' | 'drive';

export interface RoutedPath {
  providerId: string;
  points: LatLng[];
  distanceM: number;
  durationS?: number;
}

export interface RoutingProvider {
  readonly id: string;
  readonly supportedModes: readonly RoutingMode[];
  route(
    waypoints: readonly LatLng[],
    mode: RoutingMode,
    options?: { signal?: AbortSignal },
  ): Promise<RoutedPath>;
}
