import NetInfo, { type NetInfoConfiguration } from '@react-native-community/netinfo';
import { Platform } from 'react-native';
import { BASE_URL } from './publicUrl';

/**
 * In a browser, NetInfo decides whether the internet is reachable by asking for "/" and wanting a
 * 200. On GitHub Pages "/" is the root of kashka-25.github.io, which has no page (404), so every
 * visitor to the web app and demo was told "You're offline" and reconnect syncs were skipped.
 * Ask for the app's own address instead, and count any answer from the server as online.
 */
export const WEB_REACHABILITY: Partial<NetInfoConfiguration> = {
  reachabilityUrl: `${BASE_URL}/`,
  reachabilityTest: (response: Response) => Promise.resolve(response.status > 0),
};

if (Platform.OS === 'web') NetInfo.configure(WEB_REACHABILITY);
