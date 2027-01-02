import type { LineLayerSpecification } from '@maplibre/maplibre-react-native';
import { geodesicPath, partialPath, type LatLng } from '@wandering/geo';
import type { TravelMode } from '@wandering/local-data';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { theme } from '@/ui/theme';

/** A planned route to draw: its waypoints in order. */
export interface MapRoute {
  id: string;
  points: readonly LatLng[];
  travelMode: TravelMode;
  /** "active" is the route being looked at; others are drawn quieter behind it. */
  emphasis?: 'active' | 'muted';
  /** A journey you recorded, drawn solid in terracotta; a planned route is drawn in ink. */
  kind?: 'route' | 'journey';
  /**
   * A fine line of small dots, for a planned route shown on the Atlas only while you look at one of
   * its places (Cassidy, 2 Jan 2027). No casing, so it stays out of the way of the map.
   */
  fine?: boolean;
}

/** A numbered brass waypoint marker. */
export interface MapWaypoint {
  key: string;
  lat: number;
  lng: number;
  number: number;
  label: string;
}

/** Flights and crossings are drawn dashed: the line shows the direction, not a road. */
export const isDashed = (mode: TravelMode) => mode === 'flight' || mode === 'boat';

export const ROUTE_SOURCE_ID = 'wandering-routes';

type RouteLayer = Omit<LineLayerSpecification, 'source' | 'type'>;

/** Line paint for MapLibre, shared by the phone and web maps. */
export const routeLayers: Record<'casing' | 'solid' | 'dashed' | 'fine', RouteLayer> = {
  casing: {
    id: 'route-casing',
    filter: ['!', ['get', 'fine']],
    paint: {
      'line-color': theme.route.casing,
      'line-width': 7,
      'line-opacity': ['case', ['get', 'muted'], 0.5, 0.9],
    },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  },
  solid: {
    id: 'route-ink',
    filter: ['all', ['!', ['get', 'dashed']], ['!', ['get', 'fine']]],
    paint: {
      'line-color': ['case', ['get', 'journey'], theme.route.journey, theme.route.ink],
      'line-width': ['case', ['get', 'journey'], 4, 3.5],
      'line-opacity': ['case', ['get', 'muted'], 0.55, 1],
    },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  },
  dashed: {
    id: 'route-ink-dashed',
    filter: ['all', ['get', 'dashed'], ['!', ['get', 'fine']]],
    paint: {
      'line-color': theme.route.ink,
      'line-width': 3,
      'line-dasharray': [2, 1.6],
      'line-opacity': ['case', ['get', 'muted'], 0.55, 1],
    },
    layout: { 'line-join': 'round' },
  },
  fine: {
    id: 'route-ink-fine',
    filter: ['get', 'fine'],
    paint: {
      'line-color': theme.route.ink,
      'line-width': 1.5,
      // Short dashes with round ends read as small dots.
      'line-dasharray': [0.5, 2.5],
      'line-opacity': 0.85,
    },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  },
};

/** GeoJSON for the routes, with the active ones drawn `fraction` (0..1) of the way along. */
export function routeFeatures(
  drawn: readonly { route: MapRoute; path: LatLng[] }[],
  fraction: number,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const { route, path } of drawn) {
    const muted = route.emphasis === 'muted';
    const points = muted ? path : partialPath(path, fraction);
    if (points.length < 2) continue;
    features.push({
      type: 'Feature',
      id: route.id,
      properties: {
        // A recorded journey is the path actually taken, so it is never dashed.
        dashed: route.kind !== 'journey' && isDashed(route.travelMode),
        muted,
        journey: route.kind === 'journey',
        fine: route.fine === true,
      },
      geometry: { type: 'LineString', coordinates: points.map((p) => [p.lng, p.lat]) },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Each route's line as it is drawn on a flat map (great-circle arcs for long legs). */
export function useDrawnRoutes(routes: readonly MapRoute[] | undefined) {
  return useMemo(
    () =>
      (routes ?? [])
        .filter((r) => r.points.length >= 2)
        .map((route) => ({ route, path: geodesicPath(route.points) })),
    [routes],
  );
}

/**
 * The "ink-in" animation (DESIGN_SYSTEM §5): active routes draw along their length over
 * 600–1200 ms whenever `key` changes. With the OS "reduce motion" setting on, they appear at once.
 */
export function useInkFraction(key: string | undefined): number {
  const [fraction, setFraction] = useState(1);
  const frame = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);

  useEffect(() => {
    if (!key) {
      setFraction(1);
      return;
    }
    let cancelled = false;
    const { routeDrawMax } = theme.motion.durationMs;
    const [x1, y1, x2, y2] = theme.motion.easing;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          setFraction(1);
          return;
        }
        const start = Date.now();
        setFraction(0);
        const tick = () => {
          if (cancelled) return;
          const t = Math.min(1, (Date.now() - start) / routeDrawMax);
          setFraction(cubicBezier(x1, y1, x2, y2, t));
          if (t < 1) frame.current = requestAnimationFrame(tick);
        };
        frame.current = requestAnimationFrame(tick);
      });
    return () => {
      cancelled = true;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [key]);

  return fraction;
}

/** CSS-style cubic-bezier easing, solved for y at time t. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const bez = (a: number, b: number, s: number) =>
    3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3;
  // Find s where x(s) = t by bisection (x is monotonic for valid easing curves).
  let lo = 0;
  let hi = 1;
  let s = t;
  for (let i = 0; i < 24; i++) {
    s = (lo + hi) / 2;
    if (bez(x1, x2, s) < t) lo = s;
    else hi = s;
  }
  return bez(y1, y2, s);
}
