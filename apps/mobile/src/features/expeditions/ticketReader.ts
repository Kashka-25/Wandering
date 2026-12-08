import type { SupabaseClient } from '@supabase/supabase-js';
import { airportLabel, readTicket, type TicketDetails } from '@wandering/geo';
import type { Booking } from '@wandering/local-data';
import { File } from 'expo-file-system';
import { t } from '@/i18n';

export class TicketReadError extends Error {}

/**
 * Reads a PDF ticket (ADR 0023): Wandering's server returns the text printed in it, and the
 * flights are found here, on the phone. The server keeps nothing.
 */
export async function readPdfTicket(
  client: SupabaseClient,
  localUri: string,
): Promise<TicketDetails> {
  const bytes = await new File(localUri).bytes();
  // An ArrayBuffer body is sent as it is; a typed array would be turned into JSON.
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { data, error } = await client.functions.invoke<{ text?: string }>('ticket-text', {
    body,
    headers: { 'Content-Type': 'application/pdf' },
  });
  if (error) {
    let message = t('The ticket couldn’t be read just now. Check your connection.');
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const j = (await ctx.json()) as { error?: unknown };
        if (typeof j.error === 'string') message = j.error;
      } catch {
        // keep the plain message
      }
    }
    throw new TicketReadError(message);
  }
  return readTicket(typeof data?.text === 'string' ? data.text : '');
}

/**
 * Bookings for the flights on a ticket, ready to review: booked, with airports, times, the
 * booking reference and (on the first flight) the ticket's total.
 */
export function bookingsFromTicket(ticket: TicketDetails): Omit<Booking, 'id'>[] {
  return ticket.flights.map((f, i) => ({
    kind: 'flight',
    status: 'booked',
    title: `${f.from.town} → ${f.to.town}`,
    origin: airportLabel(f.from),
    destination: airportLabel(f.to),
    originAt: { lat: f.from.lat, lng: f.from.lng },
    destinationAt: { lat: f.to.lat, lng: f.to.lng },
    provider: `${f.airline} · ${f.flightNumber}`,
    ...(f.departs ? { startsAt: f.departs } : {}),
    ...(f.arrives ? { endsAt: f.arrives } : {}),
    ...(ticket.reference ? { reference: ticket.reference } : {}),
    ...(i === 0 && ticket.price ? { price: ticket.price } : {}),
    ...(i === 0 && ticket.price && ticket.flights.length > 1
      ? {
          notes: t('The price is for the whole ticket ({count} flights).', {
            count: ticket.flights.length,
          }),
        }
      : {}),
  }));
}
