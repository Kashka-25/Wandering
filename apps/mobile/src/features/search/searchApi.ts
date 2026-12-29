import type { SupabaseClient } from '@supabase/supabase-js';
import { t } from '@/i18n';

/** One place-search result, as returned by Wandering's `geocode` server function. */
export interface PlaceResult {
  providerId: string;
  placeRef: string;
  name: string;
  context: string;
  kind: string | null;
  countryCode: string | null;
  location: { lat: number; lng: number };
  bbox?: [number, number, number, number];
}

export class SearchError extends Error {}

/** Server errors that are meant for people are passed on; anything else gets a plain message. */
async function invoke(
  client: SupabaseClient,
  body: Record<string, unknown>,
): Promise<PlaceResult[]> {
  const { data, error } = await client.functions.invoke<{ results?: PlaceResult[] }>('geocode', {
    body,
  });
  if (error) {
    let message = t('Place search is unavailable right now. Check your connection.');
    // The server's own message, when it sent one. (Checked by shape: on a phone the response may
    // not be an instance of this runtime's Response class.)
    const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
    if (typeof ctx?.json === 'function') {
      try {
        const j = (await ctx.json()) as { error?: unknown };
        if (typeof j.error === 'string') message = j.error;
      } catch {
        // keep the plain message
      }
    }
    throw new SearchError(message);
  }
  return Array.isArray(data?.results) ? data.results : [];
}

/** Search by name. `near` (the map centre) only ranks results; the server makes it coarse first. */
export function searchPlaces(
  client: SupabaseClient,
  q: string,
  near?: { lat: number; lng: number },
): Promise<PlaceResult[]> {
  return invoke(client, { mode: 'search', q, near, limit: 6 });
}

/** The name of whatever is at a point, if anything, for suggesting a name. */
export async function nameAt(
  client: SupabaseClient,
  at: { lat: number; lng: number },
): Promise<PlaceResult | null> {
  return (await invoke(client, { mode: 'reverse', at }))[0] ?? null;
}

/** A sensible zoom for a result: fit its area when it has one, otherwise street level. */
export function zoomFor(r: Pick<PlaceResult, 'bbox'>): number {
  if (!r.bbox) return 14;
  const [w, s, e, n] = r.bbox;
  const span = Math.max(Math.abs(e - w), Math.abs(n - s), 0.0005);
  return Math.max(2, Math.min(15, Math.log2(360 / span) - 0.5));
}

/** What `destinations.place_ref` stores for a chosen result. */
export function placeRefFor(
  r: Pick<PlaceResult, 'providerId' | 'placeRef' | 'countryCode' | 'kind'>,
) {
  return { provider: r.providerId, ref: r.placeRef, country: r.countryCode, kind: r.kind };
}
