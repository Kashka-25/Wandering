import { Redirect } from 'expo-router';

/** The app opens on the personal Atlas. */
export default function Index() {
  return <Redirect href="/atlas" />;
}
