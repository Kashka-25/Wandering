import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { Text } from './Text';
import { theme } from './theme';
import { t } from '@/i18n';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  /** A short field-note line, set in italic serif. */
  message: string;
  /** At most one clear action. Omit it when nothing actionable exists yet; never show a dead button. */
  action?: { label: string; onPress: () => void };
  footnote?: string;
}

export function EmptyState({ icon, title, message, action, footnote }: EmptyStateProps) {
  return (
    <View style={styles.container} accessibilityRole="summary">
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <Text variant="h3" style={styles.center}>
        {title}
      </Text>
      <Text variant="fieldNote" color={theme.color.textOnParchment} style={styles.center}>
        {message}
      </Text>
      {action ? <Button label={action.label} onPress={action.onPress} /> : null}
      {footnote ? (
        <Text variant="caption" color={theme.color.textSecondary} style={styles.center}>
          {footnote}
        </Text>
      ) : null}
    </View>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = t('Something went wrong'),
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <View style={styles.container} accessibilityRole="alert">
      <Text variant="h3" style={styles.center}>
        {title}
      </Text>
      <Text variant="body" color={theme.color.textSecondary} style={styles.center}>
        {message}
      </Text>
      {onRetry ? <Button label={t('Try again')} variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.md,
    paddingHorizontal: theme.space['2xl'],
    paddingVertical: theme.space['3xl'],
  },
  icon: { marginBottom: theme.space.sm },
  center: { textAlign: 'center' },
});
