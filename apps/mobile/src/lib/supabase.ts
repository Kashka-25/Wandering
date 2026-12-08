import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { createDemoSupabase } from '@/demo/demoSupabase';
import { IS_DEMO } from '@/demo/demoMode';
import { sessionStorage } from './secureSessionStorage';

/**
 * Backend connection. Values come from apps/mobile/.env.local (git-ignored).
 * Run `npm run env:local` to generate it for the local Supabase stack.
 * Only the public URL and the publishable (anon) key are ever in the app.
 * Privacy is enforced by RLS on the server.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

export const supabaseConfigError: string | null = IS_DEMO
  ? null
  : !url || !key
    ? 'The app is not connected to a Wandering server yet. Create apps/mobile/.env.local with npm run env:local.'
    : null;

// The web demo never talks to a server: a stand-in answers in the browser (src/demo).
export const supabase: SupabaseClient | null = IS_DEMO
  ? createDemoSupabase()
  : url && key
    ? createClient(url, key, {
        auth: {
          storage: sessionStorage,
          autoRefreshToken: true,
          persistSession: true,
          // Web only: a link from a Wandering email (e.g. confirming an address) lands back on the site
          // with the session in the URL. The phone app has no such links (sign-in uses 6-digit codes).
          detectSessionInUrl: Platform.OS === 'web',
        },
      })
    : null;

// Refresh tokens only while the app is in the foreground (supabase-js guidance for React Native).
if (supabase && Platform.OS !== 'web' && !IS_DEMO) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
