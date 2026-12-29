#!/usr/bin/env node
/**
 * Makes a Celestial Atlas gift code for a friend: free access for a set time.
 *
 *   npm run celestial:gift                        one person, 30 days, redeem within 90 days
 *   npm run celestial:gift -- --days 90 --note "For Bea"
 *   npm run celestial:gift -- --uses 5            one code for up to five friends
 *   npm run celestial:gift -- --code "Starry Friends 2026"   choose the code yourself
 *
 * Options: --days (access length, default 30), --uses (people, default 1), --valid (days to redeem
 * it, default 90), --note (for you; kept on the server with the code), --code (your own wording: at
 * least 10 letters or numbers). Codes ignore capitals, spaces and dashes when friends type them.
 *
 * Saves the code on staging with the staging secret key from the Supabase CLI (never printed or
 * stored). Only a hash of the code is kept, so copy it from here: it can't be looked up later.
 */
import { execSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { URL, fileURLToPath } from 'node:url';

const STAGING_REF = 'pbivqtcwutiuogpyimnj';
const root = fileURLToPath(new URL('..', import.meta.url));

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const int = (name, fallback, min, max) => {
  const n = Number(opt(name, fallback));
  if (!Number.isInteger(n) || n < min || n > max) {
    console.error(`--${name} must be a whole number from ${min} to ${max}.`);
    process.exit(1);
  }
  return n;
};

const days = int('days', 30, 1, 366);
const uses = int('uses', 1, 1, 100);
const valid = int('valid', 90, 1, 365);
const note = String(opt('note', '')).slice(0, 200) || null;

// Easy to read out and type: two words and a number, like MOON-HARBOUR-27. About 95,000
// combinations; each person gets only 10 wrong tries a day, so guessing one isn't practical.
const SKY = [
  'MOON',
  'STAR',
  'COMET',
  'ORBIT',
  'NOVA',
  'AURORA',
  'VENUS',
  'MARS',
  'LUNA',
  'SOLAR',
  'ZENITH',
  'DAWN',
  'DUSK',
  'NORTH',
  'SOUTH',
  'EAST',
  'WEST',
  'TIDE',
  'ATLAS',
  'COMPASS',
  'GALAXY',
  'NEBULA',
  'METEOR',
  'JUPITER',
  'SATURN',
  'NEPTUNE',
  'POLAR',
  'TWILIGHT',
  'GOLDEN',
  'SILVER',
];
const PLACE = [
  'HARBOUR',
  'VOYAGE',
  'JOURNEY',
  'MEADOW',
  'ISLAND',
  'RIVER',
  'FOREST',
  'CANYON',
  'VALLEY',
  'SUMMIT',
  'LAGOON',
  'GARDEN',
  'MARKET',
  'BRIDGE',
  'CASTLE',
  'COAST',
  'DESERT',
  'GLACIER',
  'HIGHWAY',
  'LANTERN',
  'MAPLE',
  'OASIS',
  'ORCHARD',
  'PASSAGE',
  'PIER',
  'PLAZA',
  'TRAIL',
  'VOLCANO',
  'WILLOW',
  'HORIZON',
  'ROAD',
  'CAMPFIRE',
  'CITY',
  'HAVEN',
  'ROUTE',
];
const pick = (list) => list[randomInt(list.length)];
const own = opt('code', null);
const code = own
  ? String(own).trim().toUpperCase()
  : `${pick(SKY)}-${pick(PLACE)}-${randomInt(10, 100)}`;
if (code.replace(/[^A-Za-z0-9]/g, '').length < 10) {
  console.error('A code needs at least 10 letters or numbers; spaces and dashes are ignored.');
  process.exit(1);
}

let secret;
try {
  const out = execSync(`supabase projects api-keys --project-ref ${STAGING_REF} -o json --reveal`, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const keys = JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1));
  secret = (keys.find((k) => k.type === 'secret') ?? keys.find((k) => k.name === 'service_role'))
    ?.api_key;
} catch {
  // handled below
}
if (!secret) {
  console.error('Could not read the staging secret key. Sign in with: supabase login');
  process.exit(1);
}

const res = await fetch(`https://${STAGING_REF}.supabase.co/rest/v1/rpc/create_gift_code`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${secret}`,
    apikey: secret,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    p_code: code,
    p_days: days,
    p_max_uses: uses,
    p_valid_days: valid,
    p_note: note,
  }),
});
if (!res.ok) {
  console.error(`The code could not be saved (${res.status}): ${await res.text()}`);
  process.exit(1);
}

console.log(`\nGift code: ${code}\n`);
console.log(
  `Gives ${uses === 1 ? 'one person' : `up to ${uses} people`} ${days} days of the Celestial Atlas.`,
);
console.log(`Redeem by: ${new Date(Date.now() + valid * 86_400_000).toDateString()}`);
console.log(
  'In Wandering: Profile → Open the Celestial Atlas → Have a gift code?  (Copy it now: only a hash is kept.)\n',
);
