import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';

/**
 * A tip shown until it has been used or dismissed once, then never again on this phone
 * (ADR 0019: the Atlas teaches by doing, not with permanent text).
 */
export function useOnceHint(key: string): [show: boolean, done: () => void] {
  const storeKey = `wandering.hint.${key}`;
  const [show, setShow] = useState(false);
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(storeKey)
      .then((v) => alive && setShow(v !== 'done'))
      .catch(() => alive && setShow(true));
    return () => {
      alive = false;
    };
  }, [storeKey]);
  const done = useCallback(() => {
    setShow(false);
    void SecureStore.setItemAsync(storeKey, 'done').catch(() => undefined);
  }, [storeKey]);
  return [show, done];
}
