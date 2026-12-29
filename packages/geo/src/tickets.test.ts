import { describe, expect, it } from 'vitest';
import { airportLabel, readTicket } from './tickets';

const ETIHAD = `
ETIHAD AIRWAYS  E-TICKET RECEIPT
Booking reference: X7KQ2P
Passenger: MS TRAVELLER
Flight   From              To                 Departure            Arrival
EY 22    Lisbon (LIS)      Abu Dhabi (AUH)    11 Dec 2026 09:15    11 Dec 2026 19:40
EY 204   Abu Dhabi (AUH)   Mumbai (BOM)       12 Dec 2026 14:55    12 Dec 2026 19:45
Baggage: 1 PCS 23 KG   Class: ECONOMY
Total paid: EUR 412,60
`;

const QANTAS = `Your booking is confirmed. PNR: 5HJ8QZ
Flight QF44 Denpasar DPS 21DEC 22:10 Melbourne MEL 22DEC 06:55
Grand total A$ 389.00`;

describe('readTicket', () => {
  it('reads each flight of a multi-leg e-ticket', () => {
    const t = readTicket(ETIHAD);
    expect(t.flights).toHaveLength(2);
    expect(t.flights[0]).toMatchObject({
      flightNumber: 'EY 22',
      airline: 'Etihad Airways',
      departs: '2026-12-11T09:15',
      arrives: '2026-12-11T19:40',
    });
    expect(airportLabel(t.flights[0]!.from)).toBe('Lisbon (LIS)');
    expect(t.flights[0]!.to.code).toBe('AUH');
    expect(t.flights[1]).toMatchObject({
      flightNumber: 'EY 204',
      departs: '2026-12-12T14:55',
      arrives: '2026-12-12T19:45',
    });
    expect(t.flights[1]!.to.code).toBe('BOM');
  });

  it('finds the booking reference and the total', () => {
    const t = readTicket(ETIHAD);
    expect(t.reference).toBe('X7KQ2P');
    expect(t.price).toEqual({ amount: 412.6, currency: 'EUR' });
  });

  it('reads compact airline dates, with the year taken from today, and an overnight arrival', () => {
    const t = readTicket(QANTAS, new Date('2026-11-17'));
    expect(t.flights).toHaveLength(1);
    expect(t.flights[0]).toMatchObject({
      flightNumber: 'QF 44',
      airline: 'Qantas',
      departs: '2026-12-21T22:10',
      arrives: '2026-12-22T06:55',
    });
    expect(t.flights[0]!.from.code).toBe('DPS');
    expect(t.flights[0]!.to.code).toBe('MEL');
    expect(t.reference).toBe('5HJ8QZ');
    expect(t.price).toEqual({ amount: 389, currency: 'AUD' });
  });

  it('finds nothing in text that is not a ticket', () => {
    const t = readTicket('Dear guest, thank you for staying with us. Breakfast is from 7:00.');
    expect(t.flights).toEqual([]);
    expect(t.reference).toBeUndefined();
  });
});
