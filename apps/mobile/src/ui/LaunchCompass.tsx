import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from 'react-native';
// The splash rose at the size it's drawn (200 pt at 3x), so opening loads a small image.
import splashRose from '../../assets/launch-rose.png';

/** Matches the native splash in app.json (expo-splash-screen backgroundColor and imageWidth). */
const SPLASH_BACKGROUND = '#1F3A2C';
const SPLASH_IMAGE_WIDTH = 200;

/**
 * The opening moment: the native splash can only show a still image, so when it hides this takes
 * its place, pixel for pixel, and the compass rose comes alive. It swings past north, swings back
 * softer, settles, then the whole screen fades into the app. About two seconds; the app is
 * already there underneath, so nothing waits on it. With reduced motion it simply fades.
 */
export function LaunchCompass() {
  const [done, setDone] = useState(Platform.OS === 'web');
  const turn = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const lift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (done) return;
    let anim: Animated.CompositeAnimation | null = null;
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!alive) return;
        const ease = Easing.inOut(Easing.sin);
        const swing = (to: number, ms: number) =>
          Animated.timing(turn, { toValue: to, duration: ms, easing: ease, useNativeDriver: true });
        const out = Animated.parallel([
          Animated.timing(fade, {
            toValue: 0,
            duration: 380,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(lift, {
            toValue: 1,
            duration: 380,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]);
        anim = reduce
          ? Animated.sequence([Animated.delay(150), out])
          : Animated.sequence([
              // Degrees: a needle finding north.
              swing(-28, 380),
              swing(16, 420),
              swing(-7, 360),
              swing(2.5, 300),
              swing(0, 260),
              Animated.delay(120),
              out,
            ]);
        anim.start(({ finished }) => {
          if (finished && alive) setDone(true);
        });
      });
    return () => {
      alive = false;
      anim?.stop();
    };
  }, [done, turn, fade, lift]);

  if (done) return null;
  const rotate = turn.interpolate({ inputRange: [-30, 30], outputRange: ['-30deg', '30deg'] });
  const scale = lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  return (
    <Animated.View
      style={[styles.cover, { opacity: fade }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="launch-compass"
    >
      <Animated.Image
        source={splashRose}
        style={[styles.rose, { transform: [{ rotate }, { scale }] }]}
        resizeMode="contain"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: SPLASH_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  rose: { width: SPLASH_IMAGE_WIDTH, height: SPLASH_IMAGE_WIDTH },
});
