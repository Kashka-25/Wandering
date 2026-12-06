import { legDistancesM, pathBounds, geodesicPath, type LatLng } from '@wandering/geo';
import type { Route, RouteWaypoint, TravelMode } from '@wandering/local-data';
import { intlLocale, t, tk, translated, tn } from '@/i18n';

export const TRAVEL_MODE_LABEL: Record<TravelMode, string> = translated({
  walk: tk('On foot'),
  cycle: tk('By bike'),
  drive: tk('By car'),
  transit: tk('By train or bus'),
  boat: tk('By boat'),
  flight: tk('By air'),
});

export const TRAVEL_MODE_CHOICES = (Object.keys(TRAVEL_MODE_LABEL) as TravelMode[]).map(
  (value) => ({
    value,
    get label() {
      return TRAVEL_MODE_LABEL[value];
    },
  }),
);

/** "850 m", "12.4 km", "274 km", "17,016 km". Distances are as the crow flies. */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  const km = m / 1000;
  const locale = intlLocale(); // other languages write "12,4 km" and "17.016 km"
  if (km < 100)
    return locale
      ? `${km.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
      : `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString(locale ?? 'en')} km`;
}

/** A waypoint's name: its own label, or its place's name, or where it is. */
export function waypointName(w: RouteWaypoint, placeName?: string): string {
  if (w.label?.trim()) return w.label.trim();
  if (placeName) return placeName;
  const ns = w.lat >= 0 ? 'N' : 'S';
  const ew = w.lng >= 0 ? 'E' : 'W';
  return t('Point at {lat}° {ns}, {lng}° {ew}', {
    lat: Math.abs(w.lat).toFixed(3),
    ns,
    lng: Math.abs(w.lng).toFixed(3),
    ew,
  });
}

export function routeDistanceM(route: Pick<Route, 'waypoints'>): number {
  return legDistancesM(route.waypoints).reduce((s, d) => s + d, 0);
}

/** "By train or bus · 3 waypoints · 284 km" */
export function routeSummary(route: Pick<Route, 'waypoints' | 'travelMode'>): string {
  const n = route.waypoints.length;
  return [
    TRAVEL_MODE_LABEL[route.travelMode],
    tn(n, '{count} waypoint', '{count} waypoints'),
    n >= 2 ? formatDistance(routeDistanceM(route)) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Bounds to fit the camera around a route as drawn, or around a single waypoint. */
export function routeBounds(
  points: readonly LatLng[],
): [west: number, south: number, east: number, north: number] | null {
  const b = pathBounds(geodesicPath(points));
  if (!b) return null;
  const [w, s, e, n] = b;
  // A single point (or a very short route) gets a little room around it.
  const pad = 0.02;
  return e - w < pad && n - s < pad ? [w - pad, s - pad, e + pad, n + pad] : b;
}
