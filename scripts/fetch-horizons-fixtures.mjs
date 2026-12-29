#!/usr/bin/env node
/**
 * Downloads the reference positions the Celestial Atlas engine is tested against, from NASA JPL
 * Horizons (https://ssd.jpl.nasa.gov/horizons/): apparent geocentric right ascension and declination
 * of the ten bodies, and Greenwich apparent sidereal time, at a set of instants from 1850 to 2095.
 *
 *   node scripts/fetch-horizons-fixtures.mjs
 *
 * Writes packages/celestial/src/__fixtures__/horizons.json. Nothing personal is sent; the instants are
 * fixed below.
 */
import { writeFileSync } from 'node:fs';
import { URL, URLSearchParams, fileURLToPath } from 'node:url';

const BODIES = {
  sun: '10',
  moon: '301',
  mercury: '199',
  venus: '299',
  mars: '499',
  jupiter: '599',
  saturn: '699',
  uranus: '799',
  neptune: '899',
  pluto: '999',
};

/** UT instants, chosen to cover the engine's range and the time-zone test cases. */
const INSTANTS = [
  '1850-03-01T06:00:00Z',
  '1899-12-31T23:30:00Z',
  '1941-06-15T14:45:00Z',
  '1969-07-20T20:17:00Z',
  '1986-01-01T03:10:00Z',
  '2000-01-01T12:00:00Z',
  '2026-11-20T05:00:00Z',
  '2051-08-09T18:20:00Z',
  '2095-02-28T09:55:00Z',
];

const toJd = (iso) => Date.parse(iso) / 86_400_000 + 2_440_587.5;

async function horizons(params) {
  const q = new URLSearchParams({
    format: 'json',
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'OBSERVER'",
    TLIST_TYPE: "'JD'",
    TIME_TYPE: "'UT'",
    ANG_FORMAT: "'DEG'",
    EXTRA_PREC: "'YES'",
    OBJ_DATA: "'NO'",
    TLIST: INSTANTS.map((t) => `'${toJd(t).toFixed(9)}'`).join(' '),
    ...params,
  });
  const res = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${q}`);
  if (!res.ok) throw new Error(`Horizons ${res.status}`);
  const { result } = await res.json();
  const rows = result
    .slice(result.indexOf('$$SOE') + 5, result.indexOf('$$EOE'))
    .trim()
    .split('\n');
  if (rows.length !== INSTANTS.length)
    throw new Error(`Expected ${INSTANTS.length} rows:\n${result}`);
  // "2000-Jan-01 12:00:00.000 [flags] 222.452200851 -10.900653780": the numbers are at the end.
  return rows.map((r) => r.trim().split(/\s+/).slice(-2).map(Number));
}

const out = {
  source:
    'NASA JPL Horizons API, observer table, geocentric (500@399), airless apparent RA/Dec of date',
  fetched: new Date().toISOString().slice(0, 10),
  instants: INSTANTS,
  gastHours: (await horizons({ COMMAND: "'10'", CENTER: "'000@399'", QUANTITIES: "'7'" })).map(
    (r) => r[1],
  ),
  bodies: {},
};
for (const [name, id] of Object.entries(BODIES)) {
  const rows = await horizons({ COMMAND: `'${id}'`, CENTER: "'500@399'", QUANTITIES: "'2'" });
  out.bodies[name] = rows.map(([ra, dec]) => ({ raDeg: ra, decDeg: dec }));
  console.log(`${name}: ${rows.length} positions`);
}

const file = fileURLToPath(
  new URL('../packages/celestial/src/__fixtures__/horizons.json', import.meta.url),
);
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
console.log(`Wrote ${file}`);
