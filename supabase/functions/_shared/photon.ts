/**
 * Photon (komoot, OpenStreetMap data) request building and response parsing for the `geocode`
 * Edge Function. Pure TypeScript with no Deno or Node APIs, so Vitest tests it directly.
 *
 * Privacy (ADR 0004 + 2b notes): only the search text and a *coarse* position bias leave
 * Wandering's server. No user id, IP address or exact location is sent to the provider.
 */

export const PHOTON_BASE = 'https://photon.komoot.io';

export interface GeocodeResult {
  providerId: 'photon' | 'geoapify';
  /** Stable OpenStreetMap reference, e.g. "osm:R129082". Stored in destinations.place_ref. */
  placeRef: string;
  name: string;
  /** Where it is, e.g. "Lisbon, Portugal". Never repeats the name. */
  context: string;
  /** OpenStreetMap kind, e.g. "city", "museum", "peak". */
  kind: string | null;
  countryCode: string | null;
  location: { lat: number; lng: number };
  /** [west, south, east, north] when the place has an area. */
  bbox?: [number, number, number, number];
}

export type GeocodeRequest =
  | { mode: 'search'; q: string; near?: { lat: number; lng: number }; limit?: number }
  | { mode: 'reverse'; at: { lat: number; lng: number } };

export class GeocodeInputError extends Error {}

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const validLatLng = (p: unknown): p is { lat: number; lng: number } =>
  typeof p === 'object' &&
  p !== null &&
  isNum((p as { lat: unknown }).lat) &&
  isNum((p as { lng: unknown }).lng) &&
  Math.abs((p as { lat: number }).lat) <= 90 &&
  Math.abs((p as { lng: number }).lng) <= 180;

/** Rounds to one decimal place (about 10 km): enough to rank nearby results, too coarse to locate someone. */
export function coarse(p: { lat: number; lng: number }): { lat: number; lng: number } {
  return { lat: Math.round(p.lat * 10) / 10, lng: Math.round(p.lng * 10) / 10 };
}

/** Validates an untrusted request body from the app. */
export function parseGeocodeRequest(body: unknown): GeocodeRequest {
  if (typeof body !== 'object' || body === null) throw new GeocodeInputError('Send a JSON object.');
  const b = body as Record<string, unknown>;
  if (b.mode === 'search') {
    const q = typeof b.q === 'string' ? b.q.trim() : '';
    if (q.length < 2) throw new GeocodeInputError('Type at least two characters.');
    if (q.length > 200) throw new GeocodeInputError('That search is too long.');
    if (b.near !== undefined && !validLatLng(b.near))
      throw new GeocodeInputError('Invalid position.');
    const limit = isNum(b.limit) ? Math.max(1, Math.min(10, Math.floor(b.limit))) : 8;
    return { mode: 'search', q, near: b.near as { lat: number; lng: number } | undefined, limit };
  }
  if (b.mode === 'reverse') {
    if (!validLatLng(b.at)) throw new GeocodeInputError('Invalid position.');
    return { mode: 'reverse', at: b.at };
  }
  throw new GeocodeInputError('Unknown mode.');
}

/** The provider URL for a request. Positions are made coarse before they leave the server. */
export function photonUrl(req: GeocodeRequest, base = PHOTON_BASE): string {
  const params = new URLSearchParams({ lang: 'en' });
  if (req.mode === 'search') {
    params.set('q', req.q);
    params.set('limit', String(req.limit ?? 8));
    if (req.near) {
      const c = coarse(req.near);
      params.set('lat', String(c.lat));
      params.set('lon', String(c.lng));
    }
    return `${base}/api/?${params}`;
  }
  // Reverse lookups need the real point to name it, but it is still not linked to any person.
  params.set('lat', req.at.lat.toFixed(5));
  params.set('lon', req.at.lng.toFixed(5));
  params.set('limit', '1');
  return `${base}/reverse?${params}`;
}

interface PhotonFeature {
  geometry?: { type?: string; coordinates?: unknown };
  properties?: Record<string, unknown>;
}

export const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

/** Turns Photon's GeoJSON into results. Malformed features are skipped, never guessed at. */
export function parsePhoton(json: unknown): GeocodeResult[] {
  const features = (json as { features?: unknown })?.features;
  if (!Array.isArray(features)) return [];
  const out: GeocodeResult[] = [];
  const seen = new Set<string>();
  for (const f of features as PhotonFeature[]) {
    const p = f.properties ?? {};
    const coords = f.geometry?.coordinates;
    if (!Array.isArray(coords) || !isNum(coords[0]) || !isNum(coords[1])) continue;
    const location = { lng: coords[0], lat: coords[1] };
    if (!validLatLng(location)) continue;

    const street = str(p.street);
    const house = str(p.housenumber);
    const name = str(p.name) ?? (street ? (house ? `${street} ${house}` : street) : null);
    if (!name) continue;

    const osmType = str(p.osm_type);
    const osmId = isNum(p.osm_id) ? p.osm_id : null;
    const placeRef =
      osmType && osmId !== null ? `osm:${osmType}${osmId}` : `pt:${location.lat},${location.lng}`;
    const context: string[] = [];
    for (const part of [p.city, p.state, p.country]) {
      const s = str(part);
      if (s && s !== name && !context.includes(s)) context.push(s);
    }
    // OpenStreetMap often has several objects for one place (e.g. a city and its municipality).
    // Two results a person cannot tell apart are one result.
    const label = `${name}|${context.join(', ')}`;
    if (seen.has(placeRef) || seen.has(label)) continue;
    seen.add(placeRef);
    seen.add(label);

    const result: GeocodeResult = {
      providerId: 'photon',
      placeRef,
      name,
      context: context.join(', '),
      kind: str(p.osm_value),
      countryCode: str(p.countrycode)?.toUpperCase() ?? null,
      location,
    };
    // Photon's extent is [minLon, maxLat, maxLon, minLat].
    const e = p.extent;
    if (Array.isArray(e) && e.length === 4 && e.every(isNum)) {
      const [w, n, east, s] = e as number[];
      result.bbox = [w!, s!, east!, n!];
    }
    out.push(result);
  }
  return out;
}
