import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  /** Compact: tighter padding for buttons that sit in a row of actions. Still a 44 pt target. */
  size?: 'regular' | 'compact';
}

const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  // Brass is earned: only the primary action uses gold (DESIGN_SYSTEM §1).
  primary: {
    bg: theme.color.actionPrimary,
    fg: theme.color.actionPrimaryText,
    border: theme.color.actionPrimary,
  },
  secondary: { bg: 'transparent', fg: theme.color.brand, border: theme.color.brand },
  ghost: { bg: 'transparent', fg: theme.color.brand, border: 'transparent' },
  destructive: {
    bg: theme.color.danger,
    fg: theme.palette.parchment[50],
    border: theme.color.danger,
  },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  accessibilityHint,
  size = 'regular',
}: ButtonProps) {
  const c = palette[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        size === 'compact' && styles.compact,
        {
          backgroundColor: c.bg,
          borderColor: c.border,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.row}>
        {loading ? <ActivityIndicator color={c.fg} /> : null}
        <Text variant="label" color={c.fg}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: theme.space.xl,
    borderRadius: theme.radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: { minHeight: 44, paddingHorizontal: theme.space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
});
