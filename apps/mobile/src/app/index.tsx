import { Redirect } from 'expo-router';
import { IS_DEMO } from '@/demo/demoMode';
import { useAuth } from '@/features/auth/AuthProvider';

/** Signed in: open on the personal Atlas. Otherwise: sign in. The web demo opens on its welcome page. */
export default function Index() {
  const { state } = useAuth();
  if (IS_DEMO && state.status === 'signedIn') return <Redirect href="/demo" />;
  return <Redirect href={state.status === 'signedIn' ? '/atlas' : '/sign-in'} />;
}
