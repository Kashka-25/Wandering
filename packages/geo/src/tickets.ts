import { findAirport, type Airport } from './airports';

/**
 * Reads flight details out of the text of an e-ticket or booking confirmation (ADR 0020).
 * It runs on the phone, on text Wandering's server pulled out of the PDF, so the ticket's details
 * never go to anyone else. Airlines lay tickets out differently, so this is a best guess that
 * fills in a form: the traveller checks it before saving.
 */
export interface TicketFlight {
  /** e.g. "EY 22". */
  flightNumber: string;
  airline: string;
  from: Airport;
  to: Airport;
  /** Local wall-clock times as printed: "2026-12-11" or "2026-12-11T09:15". */
  departs?: string;
  arrives?: string;
}

export interface TicketDetails {
  flights: TicketFlight[];
  reference?: string;
  price?: { amount: number; currency: string };
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

/** Common designators, so a ticket says "Etihad Airways" rather than "EY". */
const AIRLINES: Record<string, string> = {
  AA: 'American Airlines',
  AC: 'Air Canada',
  AF: 'Air France',
  AI: 'Air India',
  AK: 'AirAsia',
  AY: 'Finnair',
  AZ: 'ITA Airways',
  BA: 'British Airways',
  CX: 'Cathay Pacific',
  D7: 'AirAsia X',
  DL: 'Delta',
  EK: 'Emirates',
  EY: 'Etihad Airways',
  FR: 'Ryanair',
  GA: 'Garuda Indonesia',
  IB: 'Iberia',
  ID: 'Batik Air',
  JL: 'Japan Airlines',
  JQ: 'Jetstar',
  KL: 'KLM',
  LH: 'Lufthansa',
  LX: 'Swiss',
  MH: 'Malaysia Airlines',
  NH: 'ANA',
  NZ: 'Air New Zealand',
  OD: 'Batik Air Malaysia',
  QF: 'Qantas',
  QR: 'Qatar Airways',
  SQ: 'Singapore Airlines',
  TG: 'Thai Airways',
  TK: 'Turkish Airlines',
  TP: 'TAP Air Portugal',
  TR: 'Scoot',
  U2: 'easyJet',
  UA: 'United',
  UK: 'Vistara',
  VA: 'Virgin Australia',
  VS: 'Virgin Atlantic',
  VY: 'Vueling',
  W6: 'Wizz Air',
  '6E': 'IndiGo',
  SV: 'Saudia',
  MS: 'EgyptAir',
  ET: 'Ethiopian Airlines',
  WY: 'Oman Air',
  GF: 'Gulf Air',
  FZ: 'flydubai',
  QZ: 'Indonesia AirAsia',
  JT: 'Lion Air',
  IX: 'Air India Express',
  SG: 'SpiceJet',
};

/** Capital-letter words on tickets that happen to be airport codes too. */
const NOT_AIRPORTS = new Set([
  'ADT',
  'AND',
  'ARR',
  'BAG',
  'CHD',
  'DEP',
  'ETA',
  'ETD',
  'FEE',
  'FOR',
  'INF',
  'MRS',
  'NON',
  'NOT',
  'ONE',
  'OUT',
  'PNR',
  'REF',
  'SEC',
  'SEQ',
  'TAX',
  'THE',
  'VIA',
  'YES',
  'ALL',
  'NEW',
  'END',
  'PER',
  'CAB',
  'FLT',
  'KGS',
  'PCS',
  'EUR',
  'USD',
  'AUD',
  'GBP',
  'INR',
  'IDR',
  'AED',
  'NZD',
  'SGD',
  'MYR',
  'TOT',
  'NET',
  'VAT',
  'GST',
  'OPS',
  'OFF',
  'DOC',
  'NUM',
  'AGE',
  'SSR',
  'CNX',
  'PAX',
  'DAY',
  'NOV',
  'DEC',
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
  'ECO',
  'BUS',
  'TKT',
]);

const pad = (n: number) => String(n).padStart(2, '0');

interface Found<T> {
  at: number;
  value: T;
}

/** Dates in the usual ticket forms. Without a year, the year printed elsewhere (or `year`) is used. */
function findDates(text: string, year: number): Found<string>[] {
  const out: Found<string>[] = [];
  const add = (at: number, y: number, m: number | undefined, d: number) => {
    if (!m || d < 1 || d > 31 || y < 2000 || y > 2100) return;
    out.push({ at, value: `${y}-${pad(m)}-${pad(d)}` });
  };
  const yy = (s: string | undefined) => (!s ? year : s.length === 2 ? 2000 + Number(s) : Number(s));
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g))
    add(m.index, Number(m[1]), Number(m[2]), Number(m[3]));
  // 11 Dec 2026, 11DEC26, 11 December, Thu 11 Dec
  for (const m of text.matchAll(/\b(\d{1,2})\s?([A-Za-z]{3,9})\.?,?\s?(\d{4}|\d{2}(?!:|\d))?/g))
    add(m.index, yy(m[3]), MONTHS[(m[2] ?? '').toLowerCase()], Number(m[1]));
  // Dec 11, 2026
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.?\s(\d{1,2}),?\s(\d{4})\b/g))
    add(m.index, Number(m[3]), MONTHS[(m[1] ?? '').toLowerCase()], Number(m[2]));
  // 11/12/2026 or 11.12.2026: day first, as on most tickets outside the US.
  for (const m of text.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g))
    add(m.index, Number(m[3]), Number(m[2]), Number(m[1]));
  return out.sort((a, b) => a.at - b.at);
}

function findTimes(text: string): Found<string>[] {
  const out: Found<string>[] = [];
  for (const m of text.matchAll(/\b(\d{1,2})[:.h](\d{2})\s?([AaPp]\.?[Mm]\.?)?(?![\d/.-])/g)) {
    let h = Number(m[1]);
    const min = Number(m[2]);
    const half = m[3]?.[0]?.toLowerCase();
    if (half === 'p' && h < 12) h += 12;
    if (half === 'a' && h === 12) h = 0;
    if (h > 23 || min > 59) continue;
    out.push({ at: m.index, value: `${pad(h)}:${pad(min)}` });
  }
  return out;
}

function findAirports(text: string): Found<Airport>[] {
  const out: Found<Airport>[] = [];
  for (const m of text.matchAll(/\b[A-Z]{3}\b/g)) {
    if (NOT_AIRPORTS.has(m[0])) continue;
    const a = findAirport(m[0]);
    if (a) out.push({ at: m.index, value: a });
  }
  return out;
}

function findReference(text: string): string | undefined {
  const m =
    /(?:booking|reservation|confirmation)\s*(?:reference|ref\.?|code|number|no\.?)?\s*[:#]?\s*([A-Z0-9]{5,8})\b/i.exec(
      text,
    ) ?? /\b(?:PNR|record locator)\s*[:#]?\s*([A-Z0-9]{5,8})\b/i.exec(text);
  const ref = m?.[1]?.toUpperCase();
  // A reference mixes letters (and often digits); a plain word or number is something else.
  return ref && /[A-Z]/.test(ref) && !/^(NUMBER|REFERENCE|CODE)$/.test(ref) ? ref : undefined;
}

const SYMBOLS: Record<string, string> = { '€': 'EUR', '£': 'GBP', A$: 'AUD', $: 'USD', '₹': 'INR' };

function findPrice(text: string): { amount: number; currency: string } | undefined {
  const m =
    /(?:grand total|total price|total paid|amount paid|total amount|total)\b[^\d\n]{0,25}?(A\$|[€£$₹]|[A-Z]{3})?\s?([\d.,]+\d)\s?([A-Z]{3}|€)?/i.exec(
      text,
    );
  if (!m) return undefined;
  const raw = m[2] ?? '';
  // "1.234,50" and "1,234.50" both mean 1234.5: the last separator before two digits is decimal.
  const decimal = /[.,]\d{2}$/.test(raw) ? raw.slice(-3, -2) : null;
  const amount = Number(
    decimal
      ? raw.slice(0, -3).replace(/[.,]/g, '') + '.' + raw.slice(-2)
      : raw.replace(/[.,]/g, ''),
  );
  const cur = m[1] ?? m[3];
  const currency = cur ? (SYMBOLS[cur] ?? cur.toUpperCase()) : undefined;
  if (!currency || !/^[A-Z]{3}$/.test(currency) || !Number.isFinite(amount) || amount <= 0)
    return undefined;
  return { amount, currency };
}

const NEWLINE = String.fromCharCode(10);
const FLIGHT = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})\b/g;

/** Flight details from a ticket's text. Finds nothing, rather than guessing wildly. */
export function readTicket(text: string, today = new Date()): TicketDetails {
  const clean = text.replaceAll(String.fromCharCode(160), ' ').slice(0, 50_000);
  const printedYear = /\b(20\d{2})\b/.exec(clean)?.[1];
  const year = printedYear ? Number(printedYear) : today.getFullYear();

  const airports = findAirports(clean);
  const dates = findDates(clean, year);
  const times = findTimes(clean);
  // Short capital words sit before numbers too ("ON 11 DEC"): when known airline codes are
  // printed, only those count as flight numbers.
  const candidates = [...clean.matchAll(FLIGHT)];
  const known = candidates.filter((m) => AIRLINES[m[1] ?? '']);
  const numbers = known.length ? known : candidates;

  const flights: TicketFlight[] = [];
  const seen = new Set<string>();
  numbers.forEach((m, i) => {
    const code = m[1] ?? '';
    // A real flight has two airports between it and the next flight number. Its details sit on
    // its own line when the ticket is a table, otherwise after the previous flight.
    const end = numbers[i + 1]?.index ?? m.index + 400;
    const prev = numbers[i - 1];
    const wide = prev ? prev.index + prev[0].length : Math.max(0, m.index - 300);
    const line = Math.max(wide, clean.lastIndexOf(NEWLINE, m.index) + 1);
    const endsIn = (from: number) => {
      const out: Airport[] = [];
      for (const a of airports)
        if (a.at >= from && a.at < end && !out.some((e) => e.code === a.value.code))
          out.push(a.value);
      return out;
    };
    const start = endsIn(line).length >= 2 ? line : wide;
    const ends = endsIn(start);
    const [from, to] = ends;
    if (!from || !to) return;
    const flightNumber = `${code} ${Number(m[2])}`;
    const key = `${flightNumber}-${from.code}-${to.code}`;
    if (seen.has(key)) return;
    seen.add(key);
    const inBlock = <T>(xs: Found<T>[]) => xs.filter((x) => x.at >= start && x.at < end);
    const ds = inBlock(dates);
    const ts = inBlock(times);
    const at = (d: Found<string> | undefined, t: Found<string> | undefined) =>
      d ? (t ? `${d.value}T${t.value}` : d.value) : undefined;
    const departs = at(ds[0], ts[0]);
    // The arrival is on the departure date unless a second date is printed.
    const arrives = ts[1] ? at(ds[1] ?? ds[0], ts[1]) : ds[1] ? ds[1].value : undefined;
    flights.push({
      flightNumber,
      airline: AIRLINES[code] ?? code,
      from,
      to,
      ...(departs ? { departs } : {}),
      ...(arrives && arrives >= (departs ?? '') ? { arrives } : {}),
    });
  });

  const reference = findReference(clean);
  const price = findPrice(clean);
  return { flights, ...(reference ? { reference } : {}), ...(price ? { price } : {}) };
}

/** "Lisbon (LIS)": how a ticket's airport goes into a booking's From and To. */
export const airportLabel = (a: Airport) => `${a.town} (${a.code})`;
