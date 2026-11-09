import type { DestinationStatus } from '@wandering/domain';
import Supercluster, { type ClusterProperties } from 'supercluster';

/** Something marked on a map: one of the user's places, or a Moment with a location. */
export type MapPin =
  | {
      kind: 'place';
      id: string;
      name: string;
      location: { lat: number; lng: number };
      status: DestinationStatus;
    }
  | { kind: 'moment'; id: string; name: string; location: { lat: number; lng: number } };

export type MapItem =
  | { kind: 'pin'; key: string; lngLat: [number, number]; pin: MapPin }
  | {
      kind: 'cluster';
      key: string;
      lngLat: [number, number];
      count: number;
      expansionZoom: number;
    };

export interface Viewport {
  /** [west, south, east, north] */
  bounds: [number, number, number, number];
  zoom: number;
}

type Props = { id: string };

/** Middle longitude of a viewport, also when it crosses the antimeridian (west > east). */
export function viewportCenterLng([west, , east]: Viewport['bounds']): number {
  return west <= east ? (west + east) / 2 : (west + east + 360) / 2;
}

/**
 * The same longitude moved onto the copy of the world nearest `centerLng`. The map repeats
 * the world as you scroll east or west; markers follow, so the atlas wraps all the way round.
 */
export function nearestCopy(lng: number, centerLng: number): number {
  return lng + 360 * Math.round((centerLng - lng) / 360);
}

/** Groups nearby pins at low zoom (PRODUCT_SPEC D-7). Pure, so it is tested without a map. */
export function buildClusterIndex(pins: readonly MapPin[]) {
  const index = new Supercluster<Props, Record<string, never>>({ radius: 48, maxZoom: 16 });
  index.load(
    pins.map((d) => ({
      type: 'Feature' as const,
      properties: { id: `${d.kind}:${d.id}` },
      geometry: { type: 'Point' as const, coordinates: [d.location.lng, d.location.lat] },
    })),
  );
  const byId = new Map(pins.map((d) => [`${d.kind}:${d.id}`, d]));

  return function itemsFor(viewport: Viewport): MapItem[] {
    const [west, south, east, north] = viewport.bounds;
    const zoom = Math.max(0, Math.min(20, Math.floor(viewport.zoom)));
    // A view that crosses the antimeridian arrives with west > east: query both halves.
    const boxes: [number, number, number, number][] =
      west <= east
        ? [[west, south, east, north]]
        : [
            [west, south, 180, north],
            [-180, south, east, north],
          ];
    const out: MapItem[] = [];
    const center = viewportCenterLng(viewport.bounds);
    for (const box of boxes) {
      for (const f of index.getClusters(box, zoom)) {
        const [rawLng, lat] = f.geometry.coordinates as [number, number];
        const lng = nearestCopy(rawLng, center);
        const p = f.properties as Partial<ClusterProperties> & Partial<Props>;
        if (p.cluster && p.cluster_id !== undefined) {
          out.push({
            kind: 'cluster',
            key: `c${p.cluster_id}`,
            lngLat: [lng, lat],
            count: p.point_count ?? 0,
            expansionZoom: index.getClusterExpansionZoom(p.cluster_id),
          });
        } else if (p.id) {
          const pin = byId.get(p.id);
          if (pin) out.push({ kind: 'pin', key: p.id, lngLat: [lng, lat], pin });
        }
      }
    }
    return out;
  };
}
