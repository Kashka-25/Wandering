import type { Destination } from '@wandering/local-data';
import Supercluster, { type ClusterProperties } from 'supercluster';

export type MapItem =
  | { kind: 'place'; key: string; lngLat: [number, number]; destination: Destination }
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

/** Groups nearby places at low zoom (PRODUCT_SPEC D-7). Pure, so it is tested without a map. */
export function buildClusterIndex(destinations: readonly Destination[]) {
  const index = new Supercluster<Props, Record<string, never>>({ radius: 48, maxZoom: 16 });
  index.load(
    destinations.map((d) => ({
      type: 'Feature' as const,
      properties: { id: d.id },
      geometry: { type: 'Point' as const, coordinates: [d.location.lng, d.location.lat] },
    })),
  );
  const byId = new Map(destinations.map((d) => [d.id, d]));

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
    for (const box of boxes) {
      for (const f of index.getClusters(box, zoom)) {
        const [lng, lat] = f.geometry.coordinates as [number, number];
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
          const destination = byId.get(p.id);
          if (destination) out.push({ kind: 'place', key: p.id, lngLat: [lng, lat], destination });
        }
      }
    }
    return out;
  };
}
