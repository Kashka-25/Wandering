import type { SupabaseClient } from '@supabase/supabase-js';
import { findAirport } from '@wandering/geo';
import type { BookingKind, LatLngPoint } from '@wandering/local-data';
import { searchPlaces } from '@/features/search/searchApi';

/**
 * Where a booking's From or To is, so the trip can be drawn (ADR 0020). Airports come from the
 * built-in table, offline. Anything else is looked up once with place search when the booking is
 * saved (only the text goes to the search provider, as with any search). Not found, or offline:
 * no point, and the leg simply isn't drawn.
 */
export async function locateBookingEnd(
  client: SupabaseClient,
  kind: BookingKind,
  text: string,
): Promise<LatLngPoint | null> {
  const t = text.trim();
  if (!t) return null;
  const airport = kind === 'flight' ? findAirport(t) : null;
  if (airport) return { lat: airport.lat, lng: airport.lng };
  try {
    const [first] = await searchPlaces(client, t, { lat: 0, lng: 0 });
    return first ? first.location : null;
  } catch {
    return null;
  }
}
