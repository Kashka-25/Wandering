import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { avatarUrl } from './avatarApi';

interface AvatarContextValue {
  /** A short-lived link to the signed-in person's avatar, or null when there is none (or offline). */
  url: string | null;
  refresh: () => Promise<void>;
}

const AvatarContext = createContext<AvatarContextValue>({
  url: null,
  refresh: async () => undefined,
});

/** Loads the signed-in person's avatar once, and again after they change it. */
export function AvatarProvider({ children }: { children: ReactNode }) {
  const { state, client } = useAuth();
  const userId = state.status === 'signedIn' ? state.userId : null;
  const [url, setUrl] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId || !client) {
      setUrl(null);
      return;
    }
    const { data } = await client
      .from('profiles')
      .select('avatar_updated_at')
      .eq('id', userId)
      .single();
    const stamp = (data as { avatar_updated_at?: string | null } | null)?.avatar_updated_at;
    if (!stamp) {
      setUrl(null);
      return;
    }
    const link = await avatarUrl(client, userId);
    // The timestamp makes the image refresh when the photo changes.
    setUrl(link ? `${link}&v=${encodeURIComponent(stamp)}` : null);
  }, [client, userId]);

  useEffect(() => {
    void refresh().catch(() => setUrl(null));
  }, [refresh]);

  const value = useMemo(() => ({ url, refresh }), [url, refresh]);
  return <AvatarContext.Provider value={value}>{children}</AvatarContext.Provider>;
}

export const useMyAvatar = () => useContext(AvatarContext);
