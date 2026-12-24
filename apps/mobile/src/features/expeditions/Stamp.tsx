import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { CompassIcon } from '@/ui/icons';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { intlLocale, t, tk, translated } from '@/i18n';

export type StampKind = 'charted' | 'completed';

const WORD = translated<StampKind>({ charted: tk('Charted'), completed: tk('Complete') });

/** "18 NOV 2026", as a stamp prints it. */
export function stampDate(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? day
    : d
        .toLocaleDateString(intlLocale() ?? 'en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
        .toUpperCase();
}

/**
 * A passport stamp (ADR 0024): a double brass ring, the compass, "Expedition charted" or
 * "Expedition complete", and the day. Brass is earned (DESIGN_SYSTEM §1), so this is one of the
 * few places it appears. `arrive` presses it down onto the page.
 */
export function Stamp({
  kind,
  day,
  title,
  size = 180,
  arrive = false,
  tilt = -8,
}: {
  kind: StampKind;
  day: string;
  /** The expedition's name, for screen readers. */
  title?: string;
  size?: number;
  arrive?: boolean;
  tilt?: number;
}) {
  const scale = useRef(new Animated.Value(arrive ? 1.8 : 1)).current;
  const opacity = useRef(new Animated.Value(arrive ? 0 : 1)).current;
  useEffect(() => {
    if (!arrive) return;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        Animated.parallel([
          Animated.timing(opacity, {
            toValue: 1,
            duration: reduce ? 250 : 350,
            useNativeDriver: true,
          }),
          reduce
            ? Animated.timing(scale, { toValue: 1, duration: 0, useNativeDriver: true })
            : Animated.spring(scale, {
                toValue: 1,
                friction: 5,
                tension: 90,
                useNativeDriver: true,
              }),
        ]).start();
      });
    return () => {
      cancelled = true;
    };
  }, [arrive, opacity, scale]);

  const ink = kind === 'charted' ? theme.palette.gold[300] : theme.palette.gold[500];
  const small = size < 120;
  const inner = size - (small ? 10 : 18);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={[
        kind === 'charted' ? t('Stamp: expedition charted') : t('Stamp: expedition complete'),
        title,
        stampDate(day),
      ]
        .filter(Boolean)
        .join(', ')}
      style={styles.wrap}
    >
      <Animated.View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: ink,
            borderWidth: small ? 2 : 4,
            opacity,
            transform: [{ scale }, { rotate: `${tilt}deg` }],
          },
        ]}
      >
        <View
          style={[
            styles.inner,
            { width: inner, height: inner, borderRadius: inner / 2, borderColor: ink },
          ]}
        >
          <CompassIcon color={ink} size={Math.round(size * 0.17)} />
          <Text
            variant="caption"
            color={ink}
            style={[styles.word, small && styles.smallText]}
            numberOfLines={1}
          >
            {t('EXPEDITION')}
          </Text>
          <Text
            variant={small ? 'label' : 'h2'}
            color={ink}
            // The word scales with the stamp, so "Complete" fits from passport size up.
            style={[
              styles.serif,
              { fontSize: Math.round(size * 0.13), lineHeight: Math.round(size * 0.17) },
            ]}
            numberOfLines={1}
          >
            {WORD[kind]}
          </Text>
          <Text
            variant="caption"
            color={ink}
            style={[small && styles.smallText, { fontSize: Math.max(9, Math.round(size * 0.06)) }]}
          >
            {stampDate(day)}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  ring: { alignItems: 'center', justifyContent: 'center' },
  inner: { borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  word: { letterSpacing: 2 },
  serif: { fontFamily: theme.fonts.display },
  smallText: { fontSize: 9, lineHeight: 11, letterSpacing: 1 },
});
