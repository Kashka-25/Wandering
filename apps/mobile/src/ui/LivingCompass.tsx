import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
} from 'react-native';

/**
 * The gold compass rose, alive the way a real compass card is: it drifts a few degrees, swings
 * gently back past north, settles, and rests a while before drifting again, breathing very
 * slightly. Slow and quiet on purpose ("calm, not compulsive", DESIGN_SYSTEM §1). With the OS
 * "reduce motion" setting on, it stays still (DESIGN_SYSTEM §5).
 */
export function LivingCompass({
  source,
  style,
}: {
  source: ImageSourcePropType;
  style?: StyleProp<ImageStyle>;
}) {
  const turn = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(true);

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (alive) setStill(reduce);
      });
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (reduce) =>
      setStill(reduce),
    );
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (still) {
      turn.setValue(0);
      breath.setValue(0);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    const swing = (to: number, ms: number) =>
      Animated.timing(turn, { toValue: to, duration: ms, easing: ease, useNativeDriver: true });
    // Degrees: a drift, a softer swing back past north, a small settle, then rest.
    const drift = Animated.loop(
      Animated.sequence([
        swing(7, 2600),
        swing(-4, 2400),
        swing(1.5, 1800),
        swing(0, 1600),
        Animated.delay(5600),
      ]),
    );
    const breathe = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, {
          toValue: 1,
          duration: 3200,
          easing: ease,
          useNativeDriver: true,
        }),
        Animated.timing(breath, {
          toValue: 0,
          duration: 3200,
          easing: ease,
          useNativeDriver: true,
        }),
      ]),
    );
    drift.start();
    breathe.start();
    return () => {
      drift.stop();
      breathe.stop();
    };
  }, [still, turn, breath]);

  const rotate = turn.interpolate({ inputRange: [-10, 10], outputRange: ['-10deg', '10deg'] });
  const scale = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });
  return (
    <Animated.Image
      source={source}
      style={[style, { transform: [{ rotate }, { scale }] }]}
      accessibilityIgnoresInvertColors
    />
  );
}
