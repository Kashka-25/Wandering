import type { ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { IconProps } from './icons';
import { Text } from './Text';
import { theme } from './theme';
import { t } from '@/i18n';

/**
 * A round button floating over a full-screen map (ADR 0022). Icon only, with a spoken label, a
 * 44 pt target and an optional count badge. `active` marks a panel that is open, in brass.
 */
export function MapButton({
  icon: Icon,
  label,
  hint,
  onPress,
  active = false,
  badge,
  expression = 'atlas',
  testID,
}: {
  icon: ComponentType<IconProps>;
  label: string;
  hint?: string;
  onPress: () => void;
  active?: boolean;
  /** A number to show on the button (requests, unread). Nothing when 0 or missing. */
  badge?: number;
  expression?: 'atlas' | 'social';
  testID?: string;
}) {
  const atlas = expression === 'atlas';
  const ink = atlas ? theme.color.brand : theme.social.accent;
  const n = badge ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={n > 0 ? t('{label}, {count} new', { label, count: n }) : label}
      accessibilityHint={hint}
      accessibilityState={{ expanded: active }}
      onPress={onPress}
      hitSlop={4}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        atlas ? styles.atlas : styles.social,
        active && styles.active,
        pressed && styles.pressed,
      ]}
    >
      <Icon color={active ? theme.palette.charcoal[900] : ink} />
      {n > 0 ? (
        <View style={[styles.badge, { backgroundColor: ink }]}>
          <Text variant="caption" color={theme.palette.parchment[50]} style={styles.badgeText}>
            {n > 9 ? '9+' : n}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    ...theme.shadow,
  },
  atlas: { backgroundColor: theme.palette.parchment[50], borderColor: theme.hairline },
  social: { backgroundColor: '#FFFFFF', borderColor: '#D4D4CD' },
  active: { backgroundColor: theme.palette.gold[300], borderColor: theme.palette.gold[500] },
  pressed: { transform: [{ scale: 0.95 }] },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, lineHeight: 14 },
});
