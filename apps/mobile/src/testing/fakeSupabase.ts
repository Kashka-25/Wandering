/**
 * Test double for the parts of supabase-js the app uses. It is used only
 * in Jest tests, through jest.mock('@/lib/supabase'). Real-server behaviour
 * is covered by the pgTAP suites and the integration tests in
 * packages/local-data.
 */
type Listener = (event: string, session: FakeSession | null) => void;

export interface FakeSession {
  user: { id: string; email: string; user_metadata: Record<string, unknown> };
  access_token: string;
}

export function makeSession(
  id = 'aaaaaaaa-0000-4000-8000-000000000001',
  name = 'Amelia Earhart',
): FakeSession {
  return {
    user: { id, email: 'amelia@test.local', user_metadata: { display_name: name } },
    access_token: 't',
  };
}

export const geocodeFixture = [
  {
    providerId: 'photon',
    placeRef: 'osm:R5400890',
    name: 'Lisbon',
    context: 'Portugal',
    kind: 'city',
    countryCode: 'PT',
    location: { lat: 38.7077507, lng: -9.1365919 },
    bbox: [-9.23, 38.69, -9.09, 38.8],
  },
  {
    providerId: 'photon',
    placeRef: 'osm:W50000',
    name: 'São Jorge Castle',
    context: 'Lisbon, Portugal',
    kind: 'attraction',
    countryCode: 'PT',
    location: { lat: 38.7139, lng: -9.1334 },
  },
];

export function createFakeSupabase(initial: FakeSession | null) {
  let session = initial;
  const listeners = new Set<Listener>();
  const emit = (event: string) => listeners.forEach((l) => l(event, session));
  const calls: { method: string; args: unknown }[] = [];
  let failSettingsWrites = false;
  /** What the `geocode` server function answers. Tests replace it to simulate errors. */
  let geocode: (body: Record<string, unknown>) => { status: number; body: unknown } = (body) =>
    body.mode === 'reverse'
      ? { status: 200, body: { results: [geocodeFixture[1]] } }
      : { status: 200, body: { results: geocodeFixture } };
  const tables = {
    profiles: {
      handle: 'amelia_e',
      display_name: 'Amelia Earhart',
      bio: null as string | null,
      avatar_updated_at: null as string | null,
    },
    user_settings: {
      tracking_mode: 'off',
      nearby_discovery_enabled: false,
      nearby_radius_m: 2000,
      default_story_audience: 'all_friends',
      default_share_duration: '1h',
      friend_requests_from: 'everyone',
      raw_track_retention: '365d',
      updated_at: '2026-11-05T12:00:00Z',
    } as Record<string, unknown>,
    account_deletion_requests: null as { requested_at: string; scheduled_for: string } | null,
    destination_status_events: [] as Record<string, unknown>[],
  };

  const client = {
    calls,
    tables,
    failSettingsWrites: (fail: boolean) => {
      failSettingsWrites = fail;
    },
    setGeocode: (fn: typeof geocode) => {
      geocode = fn;
    },
    /** Private photo storage: the paths of files "uploaded". */
    stored: new Set<string>(),
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _body: unknown, opts?: { contentType?: string }) => {
          calls.push({
            method: `storage:upload:${bucket}`,
            args: { path, contentType: opts?.contentType },
          });
          client.stored.add(path);
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) client.stored.delete(p);
          return { data: [], error: null };
        },
        createSignedUrl: async (path: string) =>
          client.stored.has(path)
            ? { data: { signedUrl: `https://storage.test/${path}?token=t` }, error: null }
            : { data: null, error: new Error('Object not found') },
      }),
    },
    functions: {
      invoke: async (name: string, opts: { body: Record<string, unknown> }) => {
        calls.push({ method: `functions:${name}`, args: opts.body });
        const res = geocode(opts.body);
        if (res.status === 200) return { data: res.body, error: null };
        return {
          data: null,
          error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
            context: new Response(JSON.stringify(res.body), { status: res.status }),
          }),
        };
      },
    },
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      onAuthStateChange: (cb: Listener) => {
        listeners.add(cb);
        return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
      },
      signInWithPassword: async (args: { email: string; password: string }) => {
        calls.push({ method: 'signInWithPassword', args });
        if (args.password !== 'correct horse battery') {
          return {
            data: { session: null },
            error: { code: 'invalid_credentials', message: 'Invalid login credentials' },
          };
        }
        session = makeSession();
        emit('SIGNED_IN');
        return { data: { session }, error: null };
      },
      signInWithOtp: async (args: unknown) => {
        calls.push({ method: 'signInWithOtp', args });
        return { data: {}, error: null };
      },
      verifyOtp: async (args: unknown) => {
        calls.push({ method: 'verifyOtp', args });
        session = makeSession();
        emit('SIGNED_IN');
        return { data: { session }, error: null };
      },
      signUp: async (args: unknown) => {
        calls.push({ method: 'signUp', args });
        session = makeSession();
        emit('SIGNED_IN');
        return { data: { session }, error: null };
      },
      signOut: async () => {
        calls.push({ method: 'signOut', args: null });
        session = null;
        emit('SIGNED_OUT');
        return { error: null };
      },
      startAutoRefresh: () => undefined,
      stopAutoRefresh: () => undefined,
    },
    rpc: async (fn: string) => {
      calls.push({ method: 'rpc', args: fn });
      if (fn === 'export_my_data') {
        return {
          data: {
            format: 'wandering-export',
            version: 1,
            exported_at: '2026-11-05T12:00:00Z',
            settings: tables.user_settings,
            destinations: [],
          },
          error: null,
        };
      }
      if (fn === 'request_account_deletion') {
        tables.account_deletion_requests ??= {
          requested_at: '2026-11-05T12:00:00Z',
          scheduled_for: '2026-11-12T12:00:00Z',
        };
        return { data: tables.account_deletion_requests, error: null };
      }
      if (fn === 'cancel_account_deletion') {
        const had = tables.account_deletion_requests !== null;
        tables.account_deletion_requests = null;
        return { data: had, error: null };
      }
      return { data: [], error: null };
    },
    /** Minimal query builder over one row per table (enough for the screens under test). */
    from: (table: keyof typeof tables) => {
      let patch: Record<string, unknown> | null = null;
      const row = () =>
        table === 'profiles' ? { ...tables.profiles, id: session?.user.id } : tables[table];
      const builder = {
        select: () => builder,
        eq: () => builder,
        is: () => builder,
        order: () => builder,
        /** Awaiting the query itself (no .single()) returns the table as a list. */
        then: (resolve: (v: { data: unknown; error: null }) => unknown) => {
          // An update awaited without .single(): only a profile photo stamp is accepted.
          if (patch) {
            calls.push({ method: `update:${table}`, args: patch });
            if (table === 'profiles' && Object.keys(patch).every((k) => k === 'avatar_updated_at'))
              Object.assign(tables.profiles, patch);
            return Promise.resolve(resolve({ data: null, error: null }));
          }
          const t = tables[table];
          return Promise.resolve(
            resolve({ data: Array.isArray(t) ? t : t ? [t] : [], error: null }),
          );
        },
        update: (p: Record<string, unknown>) => {
          patch = p;
          return builder;
        },
        single: async () => {
          if (patch) {
            calls.push({ method: `update:${table}`, args: patch });
            if (table !== 'user_settings' || failSettingsWrites)
              return { data: null, error: { code: 'x' } };
            tables.user_settings = { ...tables.user_settings, ...patch };
          }
          return { data: row(), error: null };
        },
        maybeSingle: async () => ({ data: row(), error: null }),
      };
      return builder;
    },
  };
  return client;
}
