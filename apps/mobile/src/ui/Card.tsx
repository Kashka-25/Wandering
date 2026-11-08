import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { theme } from './theme';

export interface CardProps {
  children: ReactNode;
  /** Parchment cards carry the "inset rule" atlas-plate border (DESIGN_SYSTEM §4). */
  tone?: 'plain' | 'parchment';
  style?: ViewStyle;
}

export function Card({ children, tone = 'plain', style }: CardProps) {
  if (tone === 'parchment') {
    return (
      <View style={[styles.base, styles.parchment, style]}>
        <View style={styles.insetRule}>{children}</View>
      </View>
    );
  }
  return <View style={[styles.base, styles.plain, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  base: { borderRadius: theme.radius.md, ...theme.shadow },
  plain: {
    backgroundColor: theme.palette.parchment[50],
    padding: theme.space.lg,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  parchment: { backgroundColor: theme.color.surface, padding: 4 },
  insetRule: {
    borderWidth: 1,
    borderColor: theme.hairline,
    borderRadius: theme.radius.md - 4,
    padding: theme.space.lg,
  },
});
