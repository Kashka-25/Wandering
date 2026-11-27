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
 * Immersive maps (ADR 0019): the Atlas and Social maps fill the screen. A button under the profile
 * photo hides the tab bar and the map buttons, and brings them back (Cassidy's feedback, 27 Nov
 * 2026: menus that vanished whenever the map moved were confusing). Nothing hides by itself.
 */
interface ImmersiveValue {
  /** True while the menus are hidden. */
  hidden: boolean;
  /** 1 when the menus show, 0 when hidden. Drives the fade. */
  chrome: Animated.Value;
  /** Hide or show the menus. */
  toggle(): void;
  /** Bring the menus back (leaving the screen). */
  reset(): void;
}

const fallback = new Animated.Value(1);
const ImmersiveContext = createContext<ImmersiveValue>({
  hidden: false,
  chrome: fallback,
  toggle: () => undefined,
  reset: () => undefined,
});

const FADE_MS = 200;

export function ImmersiveProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(false);
  const chrome = useRef(new Animated.Value(1)).current;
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
        duration: reduceMotion.current ? 0 : FADE_MS,
        easing: Easing.bezier(0.2, 0.8, 0.2, 1),
        useNativeDriver: true,
      }).start();
    },
    [chrome],
  );

  const toggle = useCallback(() => {
    fadeTo(hidden ? 1 : 0);
    setHidden(!hidden);
  }, [fadeTo, hidden]);

  const reset = useCallback(() => {
    setHidden(false);
    fadeTo(1);
  }, [fadeTo]);

  const value = useMemo(() => ({ hidden, chrome, toggle, reset }), [hidden, chrome, toggle, reset]);
  return <ImmersiveContext.Provider value={value}>{children}</ImmersiveContext.Provider>;
}

export const useImmersive = () => useContext(ImmersiveContext);
