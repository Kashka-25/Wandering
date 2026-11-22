import { demoSocial } from './socialDemo';
import type { SupabaseClient } from '@supabase/supabase-js';
import fixture from './rowanAvery.json';

/**
 * The web demo's stand-in for supabase-js (EXPO_PUBLIC_DEMO=1). It never touches the network:
 * the fictional traveller Rowan Avery is always signed in, sync uploads are acknowledged in the
 * browser, and the profile, settings and status history come from the bundled fixture. Map tiles
 * are the only thing the demo loads from the internet.
 */

type Row = Record<string, unknown>;
type Listener = (event: string, session: unknown) => void;

const session = {
  access_token: 'demo',
  user: {
    id: fixture.userId,
    email: fixture.email,
    user_metadata: { display_name: fixture.profile.display_name },
  },
};

/** Places the demo's search can find: Rowan's own, plus a few well-known cities. Offline. */
const GAZETTEER: { name: string; context: string; lat: number; lng: number; cc: string }[] = [
  { name: 'Lisbon', context: 'Portugal', lat: 38.7223, lng: -9.1393, cc: 'PT' },
  { name: 'Porto', context: 'Portugal', lat: 41.1579, lng: -8.6291, cc: 'PT' },
  { name: 'Coimbra', context: 'Portugal', lat: 40.2033, lng: -8.4103, cc: 'PT' },
  { name: 'Braga', context: 'Portugal', lat: 41.5454, lng: -8.4265, cc: 'PT' },
  { name: 'Sintra', context: 'Lisbon, Portugal', lat: 38.7978, lng: -9.3906, cc: 'PT' },
  { name: 'Edinburgh', context: 'Scotland, United Kingdom', lat: 55.9533, lng: -3.1883, cc: 'GB' },
  { name: 'Istanbul', context: 'Türkiye', lat: 41.0082, lng: 28.9784, cc: 'TR' },
  { name: 'Reykjavík', context: 'Iceland', lat: 64.1466, lng: -21.9426, cc: 'IS' },
  {
    name: 'Cape Town',
    context: 'Western Cape, South Africa',
    lat: -33.9249,
    lng: 18.4241,
    cc: 'ZA',
  },
  { name: 'Vienna', context: 'Austria', lat: 48.2082, lng: 16.3738, cc: 'AT' },
  { name: 'Kyoto', context: 'Japan', lat: 35.0116, lng: 135.7681, cc: 'JP' },
  { name: 'Banff', context: 'Alberta, Canada', lat: 51.1784, lng: -115.5708, cc: 'CA' },
  { name: 'Petra', context: 'Jordan', lat: 30.3285, lng: 35.4444, cc: 'JO' },
  { name: 'Marrakesh', context: 'Morocco', lat: 31.6295, lng: -7.9811, cc: 'MA' },
  { name: 'Hanoi', context: 'Vietnam', lat: 21.0278, lng: 105.8342, cc: 'VN' },
  { name: 'Paris', context: 'France', lat: 48.8566, lng: 2.3522, cc: 'FR' },
  { name: 'Rome', context: 'Italy', lat: 41.9028, lng: 12.4964, cc: 'IT' },
  { name: 'Barcelona', context: 'Spain', lat: 41.3874, lng: 2.1686, cc: 'ES' },
  { name: 'Copenhagen', context: 'Denmark', lat: 55.6761, lng: 12.5683, cc: 'DK' },
  { name: 'Prague', context: 'Czechia', lat: 50.0755, lng: 14.4378, cc: 'CZ' },
  { name: 'Buenos Aires', context: 'Argentina', lat: -34.6037, lng: -58.3816, cc: 'AR' },
  { name: 'Queenstown', context: 'New Zealand', lat: -45.0312, lng: 168.6626, cc: 'NZ' },
  { name: 'Sydney', context: 'New South Wales, Australia', lat: -33.8688, lng: 151.2093, cc: 'AU' },
  {
    name: 'Vancouver',
    context: 'British Columbia, Canada',
    lat: 49.2827,
    lng: -123.1207,
    cc: 'CA',
  },
  { name: 'Zanzibar', context: 'Tanzania', lat: -6.1659, lng: 39.2026, cc: 'TZ' },
];

const result = (g: (typeof GAZETTEER)[number]) => ({
  providerId: 'demo',
  placeRef: `demo:${g.name.toLowerCase().replace(/[^a-z]+/g, '-')}`,
  name: g.name,
  context: g.context,
  kind: 'city',
  countryCode: g.cc,
  location: { lat: g.lat, lng: g.lng },
});

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function search(body: Row) {
  if (body.mode === 'reverse') {
    const at = body.at as { lat: number; lng: number };
    const near = GAZETTEER.map((g) => ({ g, d: Math.hypot(g.lat - at.lat, g.lng - at.lng) }))
      .filter((x) => x.d < 0.5)
      .sort((a, b) => a.d - b.d);
    return near.slice(0, 1).map((x) => result(x.g));
  }
  const q = fold(String(body.q ?? '').trim());
  if (!q) return [];
  return GAZETTEER.filter((g) => fold(g.name).includes(q) || fold(g.context).includes(q))
    .slice(0, Number(body.limit ?? 6))
    .map(result);
}

const PLANETS: Record<string, string> = {
  sun: 'Sun',
  moon: 'Moon',
  mercury: 'Mercury',
  venus: 'Venus',
  mars: 'Mars',
  jupiter: 'Jupiter',
  saturn: 'Saturn',
  uranus: 'Uranus',
  neptune: 'Neptune',
  pluto: 'Pluto',
};

/**
 * The web demo never contacts the atlas: it answers with a sample, built from the same facts the
 * real app would send, and says so.
 */
function sampleAnswer(body: Row): string {
  const place = String(body.placeName ?? 'This place');
  const lines = (body.lines ?? []) as { body: string; angle: string; band: string }[];
  const themes = (body.themes ?? []) as string[];
  const first = lines[0];
  const near = first
    ? `${place} sits on your ${PLANETS[first.body] ?? first.body} ${first.angle} line, a ${first.band} connection`
    : `${place} is open ground for you: none of your lines pass close by`;
  const leaning = themes.length ? ` It leans towards ${themes.slice(0, 3).join(', ')}.` : '';
  return `(A sample answer: the web demo doesn’t contact the atlas.) ${near}.${leaning} Places like this are often a gentle invitation to notice what wakes up in you when you arrive. What would you love to discover about yourself there?`;
}

export function createDemoSupabase(): SupabaseClient {
  const listeners = new Set<Listener>();
  const tables: Record<string, Row[]> = {
    profiles: [{ ...fixture.profile, avatar_updated_at: null }],
    user_settings: [{ ...fixture.settings }],
    destination_status_events: fixture.history.map((h, i) => ({ id: i + 1, ...h })),
    account_deletion_requests: [],
  };

  function query(table: string) {
    const filters: [string, unknown][] = [];
    const orders: [string, boolean][] = [];
    let patch: Row | null = null;
    const rows = () => {
      let r = (tables[table] ?? []).filter((row) => filters.every(([k, v]) => row[k] === v));
      for (const [col, asc] of [...orders].reverse()) {
        r = [...r].sort((a, b) => {
          const x = String(a[col] ?? '');
          const y = String(b[col] ?? '');
          return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1);
        });
      }
      return r;
    };
    const applyPatch = () => {
      if (!patch) return;
      for (const row of rows()) Object.assign(row, patch, { updated_at: new Date().toISOString() });
    };
    const builder = {
      select: () => builder,
      eq: (col: string, v: unknown) => {
        filters.push([col, v]);
        return builder;
      },
      is: (col: string, v: unknown) => {
        filters.push([col, v]);
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orders.push([col, opts?.ascending !== false]);
        return builder;
      },
      update: (p: Row) => {
        patch = p;
        return builder;
      },
      single: async () => {
        applyPatch();
        const r = rows()[0];
        return r ? { data: { ...r }, error: null } : { data: null, error: { code: 'PGRST116' } };
      },
      maybeSingle: async () => {
        applyPatch();
        const r = rows()[0];
        return { data: r ? { ...r } : null, error: null };
      },
      then: (resolve: (v: { data: unknown; error: null }) => unknown) => {
        applyPatch();
        return Promise.resolve(resolve({ data: rows().map((r) => ({ ...r })), error: null }));
      },
    };
    return builder;
  }

  const unavailable = (what: string) => ({
    data: null,
    error: Object.assign(new Error(`${what} is not part of the demo.`), { code: 'demo' }),
  });

  const client = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      onAuthStateChange: (cb: Listener) => {
        listeners.add(cb);
        return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
      },
      // Signing out of the demo starts it over: Rowan is signed straight back in with fresh data.
      signOut: async () => {
        for (const l of listeners) l('SIGNED_OUT', null);
        setTimeout(() => {
          for (const l of listeners) l('SIGNED_IN', session);
        }, 0);
        return { error: null };
      },
      signInWithPassword: async () => ({ data: { session }, error: null }),
      signInWithOtp: async () => unavailable('Email sign-in'),
      verifyOtp: async () => ({ data: { session }, error: null }),
      signUp: async () => unavailable('Creating an account'),
      startAutoRefresh: () => undefined,
      stopAutoRefresh: () => undefined,
    },
    rpc: async (fn: string, args: Row = {}) => {
      // Social Wandering: made-up friends, Stories and positions (socialDemo.ts).
      const social = demoSocial(fn, args);
      if (social) return { ...social, error: null };
      // Uploads are acknowledged in the browser: each change is echoed back as accepted.
      if (fn.startsWith('sync_push_')) {
        const now = new Date().toISOString();
        const items = (args.items ?? []) as { id: string; op: string; payload: Row }[];
        return {
          data: items.map((it) => ({
            id: it.id,
            status: 'ok',
            row:
              it.op === 'delete'
                ? { id: it.id, updated_at: now, deleted_at: now }
                : { ...it.payload, created_at: now, updated_at: now, deleted_at: null },
          })),
          error: null,
        };
      }
      // Everything Rowan has is already in the browser's database.
      if (fn.startsWith('sync_pull_')) return { data: [], error: null };
      if (fn === 'export_my_data')
        return {
          data: {
            format: 'wandering-export',
            version: 1,
            exported_at: new Date().toISOString(),
            note: 'Demo export: fictional example data. Wandering is not yet released.',
            profile: fixture.profile,
            settings: tables.user_settings?.[0],
            ...fixture.tables,
          },
          error: null,
        };

      // Celestial Atlas: Rowan is shown as a member, so the Ask the atlas screen can be seen.
      if (fn === 'has_entitlement') return { data: true, error: null };
      if (fn === 'celestial_access')
        return { data: { member: true, until: null, open_ended: true }, error: null };
      if (fn === 'claim_my_kofi_payments') return { data: 0, error: null };

      if (fn === 'post_story') return unavailable('Stories');

      if (fn === 'start_sharing') return unavailable('Location sharing');
      if (fn === 'send_feedback') return unavailable('Sending feedback');
      if (fn === 'find_people' || fn === 'send_friend_request')
        return unavailable('Finding friends');
      if (fn === 'request_account_deletion' || fn === 'cancel_account_deletion')
        return unavailable('Account deletion');
      return { data: [], error: null };
    },
    from: (table: string) => query(table),
    functions: {
      invoke: async (name: string, opts: { body: Row }) =>
        name === 'geocode'
          ? { data: { results: search(opts.body) }, error: null }
          : name === 'ask-atlas'
            ? { data: { answer: sampleAnswer(opts.body) }, error: null }
            : unavailable(`The ${name} service`),
    },
    storage: {
      from: () => ({
        upload: async () => unavailable('Photo upload'),
        remove: async () => ({ data: [], error: null }),
        createSignedUrl: async () => unavailable('Photo storage'),
      }),
    },
  };
  return client as unknown as SupabaseClient;
}
