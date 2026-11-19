import { AIRPORT_TABLE } from './airports.data';

export interface Airport {
  code: string;
  lat: number;
  lng: number;
  town: string;
}

const get = (code: string): Airport | null => {
  const a = AIRPORT_TABLE[code];
  return a ? { code, lat: a[0], lng: a[1], town: a[2] } : null;
};

/** Towns served by exactly one airport in the table, for "Lisbon" without a code. */
let byTown: Map<string, string | null> | null = null;
function townIndex() {
  if (byTown) return byTown;
  byTown = new Map();
  for (const [code, a] of Object.entries(AIRPORT_TABLE)) {
    const t = a[2].toLowerCase();
    byTown.set(t, byTown.has(t) ? null : code); // null: more than one airport, ambiguous
  }
  return byTown;
}

/**
 * The airport a booking's "from" or "to" names (ADR 0020), from the built-in table and offline:
 * "LIS", "Lisbon (LIS)", "LIS · Lisbon T1", or a town with a single airport ("Melbourne").
 */
export function findAirport(text: string | null | undefined): Airport | null {
  const t = (text ?? '').trim();
  if (!t) return null;
  if (/^[A-Za-z]{3}$/.test(t)) return get(t.toUpperCase());
  const inBrackets = /\(([A-Z]{3})\)/.exec(t);
  if (inBrackets?.[1]) {
    const a = get(inBrackets[1]);
    if (a) return a;
  }
  for (const token of t.match(/\b[A-Z]{3}\b/g) ?? []) {
    const a = get(token);
    if (a) return a;
  }
  const code = townIndex().get(t.toLowerCase());
  return code ? get(code) : null;
}
