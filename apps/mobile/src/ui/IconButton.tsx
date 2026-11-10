import type { ComponentType } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { IconProps } from './icons';
import { theme } from './theme';

/**
 * A compact button that shows only an icon (DESIGN_SYSTEM §7). It is still a 44 pt touch target,
 * and its label is spoken by screen readers.
 */
export function IconButton({
  icon: Icon,
  label,
  hint,
  onPress,
  disabled,
  tone = 'brand',
}: {
  icon: ComponentType<IconProps>;
  label: string;
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'brand' | 'danger';
}) {
  const color = tone === 'danger' ? theme.color.danger : theme.color.brand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={2}
      style={({ pressed }) => [
        styles.button,
        { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 },
        pressed && styles.pressed,
      ]}
    >
      <Icon color={color} />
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
  },
  pressed: { backgroundColor: theme.hairline },
});
