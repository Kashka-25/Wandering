import { findAirport } from '@wandering/geo';
import type { Booking, BookingKind, LatLngPoint, TravelMode } from '@wandering/local-data';

/** One booked leg drawn on an expedition's map (ADR 0020). */
export interface BookingLeg {
  id: string;
  from: LatLngPoint;
  to: LatLngPoint;
  travelMode: TravelMode;
  label: string;
}

const MODE: Partial<Record<BookingKind, TravelMode>> = {
  flight: 'flight',
  train: 'transit',
  bus: 'transit',
  ferry: 'boat',
  car: 'drive',
};

/** Where one end of a booking is: its saved point, or (for a flight) the airport it names. */
export function bookingEnd(b: Booking, end: 'origin' | 'destination'): LatLngPoint | null {
  const saved = end === 'origin' ? b.originAt : b.destinationAt;
  if (saved) return saved;
  if (b.kind !== 'flight') return null;
  const a = findAirport(end === 'origin' ? b.origin : b.destination);
  return a ? { lat: a.lat, lng: a.lng } : null;
}

/**
 * The legs of a trip to draw: bookings that go from one place to another and aren't cancelled,
 * in time order. Stays and activities have no line.
 */
export function bookingLegs(bookings: readonly Booking[]): BookingLeg[] {
  return [...bookings]
    .filter((b) => b.status !== 'cancelled' && MODE[b.kind])
    .sort((a, b) => (a.startsAt ?? '9999').localeCompare(b.startsAt ?? '9999'))
    .flatMap((b) => {
      const from = bookingEnd(b, 'origin');
      const to = bookingEnd(b, 'destination');
      const travelMode = MODE[b.kind];
      if (!from || !to || !travelMode) return [];
      return [{ id: b.id, from, to, travelMode, label: b.title }];
    });
}
