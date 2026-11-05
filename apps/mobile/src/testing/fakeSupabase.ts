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

  const client = {
    calls,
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
      return { data: [], error: null };
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: session?.user.id,
              handle: 'amelia_e',
              display_name: 'Amelia Earhart',
              bio: null,
            },
            error: null,
          }),
        }),
      }),
      update: () => ({
        eq: () => ({
          select: () => ({ single: async () => ({ data: null, error: { code: 'x' } }) }),
        }),
      }),
    }),
  };
  return client;
}
