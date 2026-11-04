import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, type DimensionValue } from 'react-native';
import { theme } from './theme';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
}

/** Loading placeholder. It pulses gently, and stays still when the user prefers reduced motion. */
export function Skeleton({ width = '100%', height = 16, radius = theme.radius.sm }: SkeletonProps) {
  const opacity = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce || cancelled) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 0.6, duration: 700, useNativeDriver: true }),
          ]),
        );
        loop.start();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [opacity]);

  return (
    <Animated.View
      aria-hidden
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor: theme.palette.parchment[200],
        opacity,
      }}
    />
  );
}
