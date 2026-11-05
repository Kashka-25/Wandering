import { Redirect } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';

/** Signed in: open on the personal Atlas. Otherwise: sign in. */
export default function Index() {
  const { state } = useAuth();
  return <Redirect href={state.status === 'signedIn' ? '/atlas' : '/sign-in'} />;
}
