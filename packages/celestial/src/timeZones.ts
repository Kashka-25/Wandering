import { at } from './at';
import { PACKED_LINKS, PACKED_ZONES } from './tzdata.generated';

/** One time zone's full history: offsetMinutes[i] applies to instants before untilMs[i]. */
export interface ZoneHistory {
  name: string;
  abbreviations: string[];
  /** Minutes east of UTC (UTC+10 is 600). Local mean time can have fractions. */
  offsetMinutes: number[];
  untilMs: number[];
}

// moment-timezone's packed format: base-60 numbers with digits 0-9, a-z, A-X.
function digit(code: number): number {
  if (code > 96) return code - 87;
  if (code > 64) return code - 29;
  return code - 48;
}

function base60(s: string): number {
  let i = 0;
  let sign = 1;
  if (s.charCodeAt(0) === 45) {
    i = 1;
    sign = -1;
  }
  const [whole = '', fraction = ''] = s.split('.');
  let out = 0;
  for (; i < whole.length; i++) out = out * 60 + digit(whole.charCodeAt(i));
  let m = 1;
  for (let j = 0; j < fraction.length; j++) {
    m /= 60;
    out += digit(fraction.charCodeAt(j)) * m;
  }
  return out * sign;
}

function unpack(packed: string): ZoneHistory {
  const [name = '', abbrs = '', offsets = '', indices = '', untils = ''] = packed.split('|');
  const abbrList = abbrs.split(' ');
  const offsetList = offsets.split(' ').map(base60);
  const idx = indices.split('').map(base60);
  const deltas = untils ? untils.split(' ').map(base60) : [];
  const untilMs: number[] = [];
  let acc = 0;
  for (let i = 0; i < idx.length; i++) {
    acc = Math.round(acc + (deltas[i] ?? 0) * 60_000);
    untilMs.push(i === idx.length - 1 ? Infinity : acc);
  }
  return {
    name,
    abbreviations: idx.map((k) => at(abbrList, k)),
    // The packed data counts minutes west of UTC; we use east, like ISO 8601.
    offsetMinutes: idx.map((k) => (at(offsetList, k) === 0 ? 0 : -at(offsetList, k))),
    untilMs,
  };
}

let index: Map<string, string> | null = null;
const cache = new Map<string, ZoneHistory>();

function zoneIndex(): Map<string, string> {
  if (!index) {
    index = new Map();
    for (const z of PACKED_ZONES) index.set(z.slice(0, z.indexOf('|')), z);
    for (const link of PACKED_LINKS) {
      const [target = '', alias = ''] = link.split('|');
      const packed = index.get(target);
      if (packed) index.set(alias, packed);
    }
  }
  return index;
}

/** The history of an IANA zone such as "Australia/Sydney", or null if it isn't known. */
export function zoneHistory(name: string): ZoneHistory | null {
  const hit = cache.get(name);
  if (hit) return hit;
  const packed = zoneIndex().get(name);
  if (!packed) return null;
  const zone = { ...unpack(packed), name };
  cache.set(name, zone);
  return zone;
}

/** Which period of a zone's history an instant falls in. */
export function periodAt(zone: ZoneHistory, utcMs: number): number {
  let i = 0;
  while (i < zone.untilMs.length - 1 && utcMs >= at(zone.untilMs, i)) i++;
  return i;
}
