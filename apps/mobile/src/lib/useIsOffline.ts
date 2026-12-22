import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';
import './webReachability';

/**
 * True only when the device is known to be offline. An unknown state (null)
 * counts as online, so a slow first network check never shows a false
 * "you're offline" warning.
 */
export function useIsOffline(): boolean {
  const [offline, setOffline] = useState(false);
  useEffect(
    () =>
      NetInfo.addEventListener((state) => {
        setOffline(state.isConnected === false || state.isInternetReachable === false);
      }),
    [],
  );
  return offline;
}
