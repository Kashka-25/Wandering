import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

/**
 * Immersive maps (ADR 0019): the Atlas and Social maps fill the screen. While you move a map with
 * your finger, the tab bar and the map buttons fade out, and they come back when the map settles.
 * Animated moves (flying to a search result) don't count, so the menus never vanish by themselves.
 */
interface ImmersiveValue {
  /** True while a finger is moving the map. */
  moving: boolean;
  /** 1 when the menus show, 0 while the map is moving. Drives the fade. */
  chrome: Animated.Value;
  /** Call when a finger starts moving the map. */
  startMoving(): void;
  /** Call when the map settles. The menus return after a short pause. */
  stopMoving(): void;
  /** Bring the menus back at once (leaving the screen, opening a sheet). */
  reset(): void;
}

const fallback = new Animated.Value(1);
const ImmersiveContext = createContext<ImmersiveValue>({
  moving: false,
  chrome: fallback,
  startMoving: () => undefined,
  stopMoving: () => undefined,
  reset: () => undefined,
});

/** The menus wait this long after the map stops before coming back, so a second swipe doesn't flicker. */
export const RETURN_DELAY_MS = 700;
const FADE_MS = 250;

export function ImmersiveProvider({ children }: { children: ReactNode }) {
  const [moving, setMoving] = useState(false);
  const chrome = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduceMotion = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((on) => (reduceMotion.current = on))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (on: boolean) => {
      reduceMotion.current = on;
    });
    return () => sub?.remove();
  }, []);

  const fadeTo = useCallback(
    (to: number) => {
      chrome.stopAnimation();
      Animated.timing(chrome, {
        toValue: to,
        // Reduced motion: the menus still step out of the way, without the fade.
        duration: reduceMotion.current ? 0 : FADE_MS,
        easing: Easing.bezier(0.2, 0.8, 0.2, 1),
        useNativeDriver: true,
      }).start();
    },
    [chrome],
  );

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const startMoving = useCallback(() => {
    clear();
    setMoving(true);
    fadeTo(0);
  }, [fadeTo]);

  const reset = useCallback(() => {
    clear();
    setMoving(false);
    fadeTo(1);
  }, [fadeTo]);

  const stopMoving = useCallback(() => {
    clear();
    timer.current = setTimeout(reset, RETURN_DELAY_MS);
  }, [reset]);

  useEffect(() => clear, []);

  const value = useMemo(
    () => ({ moving, chrome, startMoving, stopMoving, reset }),
    [moving, chrome, startMoving, stopMoving, reset],
  );
  return <ImmersiveContext.Provider value={value}>{children}</ImmersiveContext.Provider>;
}

export const useImmersive = () => useContext(ImmersiveContext);
