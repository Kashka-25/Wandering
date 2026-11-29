/**
 * Geoapify (OpenStreetMap data) request building and response parsing for the `geocode` Edge
 * Function. Used when the GEOAPIFY_KEY secret is set: the public Photon server refuses requests from
 * Supabase's shared cloud addresses (HTTP 403, Nov 2026). Pure TypeScript, tested with Vitest.
 *
 * Privacy (ADR 0004 + 0022): only the search text and a coarse position bias leave Wandering's
 * server, plus Wandering's own API key. No user id, IP address or exact location is sent.
 */
import {
  coarse,
  isNum,
  str,
  validLatLng,
  type GeocodeRequest,
  type GeocodeResult,
} from './photon.ts';

export const GEOAPIFY_BASE = 'https://api.geoapify.com/v1/geocode';

/** The provider URL for a request. Positions are made coarse before they leave the server. */
export function geoapifyUrl(req: GeocodeRequest, apiKey: string, base = GEOAPIFY_BASE): string {
  const params = new URLSearchParams({ lang: 'en', format: 'json' });
  if (req.mode === 'search') {
    params.set('text', req.q);
    params.set('limit', String(req.limit ?? 8));
    if (req.near) {
      const c = coarse(req.near);
      // Ranking only (never a filter), longitude first.
      params.set('bias', `proximity:${c.lng},${c.lat}`);
    }
    params.set('apiKey', apiKey);
    return `${base}/autocomplete?${params}`;
  }
  // Reverse lookups need the real point to name it, but it is still not linked to any person.
  params.set('lat', req.at.lat.toFixed(5));
  params.set('lon', req.at.lng.toFixed(5));
  params.set('limit', '1');
  params.set('apiKey', apiKey);
  return `${base}/reverse?${params}`;
}

const OSM_TYPES: Record<string, string> = {
  n: 'N',
  node: 'N',
  w: 'W',
  way: 'W',
  r: 'R',
  relation: 'R',
};

/**
 * A stable reference for a result. Same "osm:R123" form as Photon when Geoapify includes the
 * OpenStreetMap object (it is not in its documented schema, so it is read only when present).
 */
function refFor(r: Record<string, unknown>, location: { lat: number; lng: number }): string {
  const raw = (r.datasource as { raw?: Record<string, unknown> } | undefined)?.raw;
  const osmType = OSM_TYPES[str(raw?.osm_type)?.toLowerCase() ?? ''];
  const osmId = isNum(raw?.osm_id) ? Math.abs(raw.osm_id) : null;
  if (osmType && osmId !== null) return `osm:${osmType}${osmId}`;
  const placeId = str(r.place_id);
  return placeId ? `geoapify:${placeId}` : `pt:${location.lat},${location.lng}`;
}

/** "city", "country"…; for a point of interest the last part of its category, e.g. "museum". */
function kindFor(r: Record<string, unknown>): string | null {
  const type = str(r.result_type);
  const category = str(r.category);
  if ((type === 'amenity' || type === 'building' || !type) && category) {
    return category.split('.').pop() ?? category;
  }
  return type === 'unknown' ? null : type;
}

/** Turns Geoapify's JSON (format=json) into results. Malformed entries are skipped, never guessed at. */
export function parseGeoapify(json: unknown): GeocodeResult[] {
  const results = (json as { results?: unknown })?.results;
  if (!Array.isArray(results)) return [];
  const out: GeocodeResult[] = [];
  const seen = new Set<string>();
  for (const item of results) {
    if (typeof item !== 'object' || item === null) continue;
    const r = item as Record<string, unknown>;
    if (!isNum(r.lat) || !isNum(r.lon)) continue;
    const location = { lat: r.lat, lng: r.lon };
    if (!validLatLng(location)) continue;

    const street = str(r.street);
    const house = str(r.housenumber);
    const name =
      str(r.name) ??
      (street ? (house ? `${street} ${house}` : street) : null) ??
      str(r.address_line1);
    if (!name) continue;

    const placeRef = refFor(r, location);
    const context: string[] = [];
    for (const part of [r.city, r.state, r.country]) {
      const s = str(part);
      if (s && s !== name && !context.includes(s)) context.push(s);
    }
    // Two results a person cannot tell apart are one result.
    const label = `${name}|${context.join(', ')}`;
    if (seen.has(placeRef) || seen.has(label)) continue;
    seen.add(placeRef);
    seen.add(label);

    const result: GeocodeResult = {
      providerId: 'geoapify',
      placeRef,
      name,
      context: context.join(', '),
      kind: kindFor(r),
      countryCode: str(r.country_code)?.toUpperCase() ?? null,
      location,
    };
    const b = r.bbox as Record<string, unknown> | undefined;
    if (b && isNum(b.lon1) && isNum(b.lat1) && isNum(b.lon2) && isNum(b.lat2)) {
      result.bbox = [
        Math.min(b.lon1, b.lon2),
        Math.min(b.lat1, b.lat2),
        Math.max(b.lon1, b.lon2),
        Math.max(b.lat1, b.lat2),
      ];
    }
    out.push(result);
  }
  return out;
}
