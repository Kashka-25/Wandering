import { isValidLatLng, pathLengthM, type LatLng } from './distance';
import type { RoutedPath, RoutingMode, RoutingProvider } from './providers';

/**
 * The default routing provider: straight lines between waypoints, with
 * geodesic distance. It needs no network access and works offline. It is a
 * real, honest result ("as the crow flies"), not a simulated road route.
 */
export const straightLineRouting: RoutingProvider = {
  id: 'straight',
  supportedModes: ['walk', 'cycle', 'drive'] satisfies RoutingMode[],
  async route(waypoints: readonly LatLng[]): Promise<RoutedPath> {
    if (waypoints.length < 2) throw new RangeError('A route needs at least two waypoints.');
    if (!waypoints.every(isValidLatLng))
      throw new RangeError('Waypoint coordinates are out of range.');
    return { providerId: 'straight', points: [...waypoints], distanceM: pathLengthM(waypoints) };
  },
};
