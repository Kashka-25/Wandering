import { DeviceMotion } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Platform,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
} from 'react-native';
import { followHeading, roseAngle } from './compassHeading';

/** About 16 readings a second: smooth enough to look alive, light on the battery. */
const READ_EVERY_MS = 60;

type Motion = 'still' | 'drift' | 'compass';

/**
 * The gold compass rose, alive the way a real compass card is.
 *
 * On a phone with a compass sensor it turns as the phone turns, so its north point keeps to
 * magnetic north, easing into place like a card floating in liquid. It reads the phone's motion
 * sensors, which need no permission and never touch location (PRIVACY_MODEL), and only while
 * Wandering is open and the tab bar shows (`listening`).
 *
 * Without a sensor (or on the web) it drifts a few degrees, swings gently back past north and
 * rests. Either way it breathes very slightly. With the OS "reduce motion" setting on, it stays
 * still (DESIGN_SYSTEM §5).
 */
export function LivingCompass({
  source,
  style,
  listening = true,
}: {
  source: ImageSourcePropType;
  style?: StyleProp<ImageStyle>;
  /** False while another screen covers the tab bar, so the sensor rests. */
  listening?: boolean;
}) {
  const turn = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0)).current;
  const angle = useRef<number | null>(null);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [hasSensor, setHasSensor] = useState<boolean | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (alive) setReduceMotion(reduce);
      });
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (reduce) =>
      setReduceMotion(reduce),
    );
    const app = AppState.addEventListener?.('change', (s) => setForeground(s === 'active'));
    if (Platform.OS === 'web') setHasSensor(false);
    else
      void DeviceMotion.isAvailableAsync()
        .catch(() => false)
        .then((ok) => {
          if (alive) setHasSensor(ok);
        });
    return () => {
      alive = false;
      sub?.remove?.();
      app?.remove?.();
    };
  }, []);

  const motion: Motion =
    reduceMotion || hasSensor === null ? 'still' : hasSensor ? 'compass' : 'drift';

  // Stillness, or the gentle drift for phones without a compass.
  useEffect(() => {
    if (motion === 'still') {
      turn.stopAnimation();
      turn.setValue(0);
      angle.current = null;
      return;
    }
    if (motion !== 'drift') return;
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
    drift.start();
    return () => drift.stop();
  }, [motion, turn]);

  // The compass: follow the phone's heading while Wandering is open and the tab bar shows.
  useEffect(() => {
    if (motion !== 'compass' || !listening || !foreground) return;
    DeviceMotion.setUpdateInterval(READ_EVERY_MS);
    const sub = DeviceMotion.addListener((m) => {
      const reading = roseAngle(m.rotation);
      if (reading === null) return; // held upright or no reading yet: the rose holds its place
      const from = angle.current ?? reading;
      const to = followHeading(from, reading);
      if (angle.current !== null && to === from) return;
      angle.current = to;
      // A soft spring that keeps its momentum between readings: a slight overshoot, then settle.
      Animated.spring(turn, {
        toValue: to,
        stiffness: 40,
        damping: 9,
        mass: 1,
        useNativeDriver: true,
      }).start();
    });
    return () => sub.remove();
  }, [motion, listening, foreground, turn]);

  // A very slight breath, in every mode but stillness.
  useEffect(() => {
    if (motion === 'still') {
      breath.setValue(0);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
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
    breathe.start();
    return () => breathe.stop();
  }, [motion, breath]);

  // The angle keeps counting past 360° (so it never spins back the long way); extend linearly.
  const rotate = turn.interpolate({
    inputRange: [-360, 360],
    outputRange: ['-360deg', '360deg'],
    extrapolate: 'extend',
  });
  const scale = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });
  return (
    <Animated.Image
      source={source}
      style={[style, { transform: [{ rotate }, { scale }] }]}
      accessibilityIgnoresInvertColors
    />
  );
}
