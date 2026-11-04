import { Redirect } from 'expo-router';

/**
 * The Compass tab slot is a button, not a destination. Its custom tab button
 * opens /capture. If this route is reached any other way (a deep link, for
 * example), send the user to the capture sheet.
 */
export default function CompassRoute() {
  return <Redirect href="/capture" />;
}
