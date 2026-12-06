import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { t } from '@/i18n';

export type AuthState =
  | { status: 'loading' }
  | { status: 'unconfigured'; message: string }
  | { status: 'signedOut' }
  | { status: 'signedIn'; session: Session; userId: string };

interface AuthContextValue {
  state: AuthState;
  client: SupabaseClient | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  client,
  configError,
  children,
}: {
  client: SupabaseClient | null;
  configError: string | null;
  children: ReactNode;
}) {
  const [state, setState] = useState<AuthState>(
    client
      ? { status: 'loading' }
      : { status: 'unconfigured', message: configError ?? t('Not configured.') },
  );

  useEffect(() => {
    if (!client) return;
    let active = true;
    const apply = (session: Session | null) => {
      if (!active) return;
      setState(
        session
          ? { status: 'signedIn', session, userId: session.user.id }
          : { status: 'signedOut' },
      );
    };
    client.auth
      .getSession()
      .then(({ data }) => apply(data.session))
      .catch(() => apply(null));
    const { data } = client.auth.onAuthStateChange((_event, session) => apply(session));
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  const value = useMemo(() => ({ state, client }), [state, client]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For screens that only render when signed in. */
export function useSignedIn(): { userId: string; session: Session; client: SupabaseClient } {
  const { state, client } = useAuth();
  if (state.status !== 'signedIn' || !client) throw new Error(t('Not signed in'));
  return { userId: state.userId, session: state.session, client };
}
