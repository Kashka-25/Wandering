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

export function createFakeSupabase(initial: FakeSession | null) {
  let session = initial;
  const listeners = new Set<Listener>();
  const emit = (event: string) => listeners.forEach((l) => l(event, session));
  const calls: { method: string; args: unknown }[] = [];
  let failSettingsWrites = false;
  const tables = {
    profiles: { handle: 'amelia_e', display_name: 'Amelia Earhart', bio: null as string | null },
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
