import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton } from './IconButton';
import { RemoveIcon } from './icons';
import { Text } from './Text';
import { theme } from './theme';
import { t } from '@/i18n';

/**
 * A small card over a full-screen map (ADR 0022): a peek at a place, a search result, the layers.
 * It says one thing, offers one or two actions, and closes with the cross or Back.
 */
export function MapCard({
  title,
  subtitle,
  children,
  onClose,
  closeLabel,
  expression = 'atlas',
  testID,
}: {
  title: string;
  subtitle?: ReactNode;
  children?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  expression?: 'atlas' | 'social';
  testID?: string;
}) {
  return (
    <View
      style={[styles.card, expression === 'atlas' ? styles.atlas : styles.social]}
      testID={testID}
    >
      <View style={styles.head}>
        <View style={styles.grow}>
          <Text variant="h3" numberOfLines={2}>
            {title}
          </Text>
          {typeof subtitle === 'string' ? (
            <Text variant="bodySm" color={theme.color.textSecondary} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : (
            subtitle
          )}
        </View>
        {onClose ? (
          <IconButton icon={RemoveIcon} label={closeLabel ?? t('Close')} onPress={onClose} />
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: theme.space.sm,
    paddingVertical: theme.space.md,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    ...theme.shadow,
  },
  atlas: { backgroundColor: theme.palette.parchment[50], borderColor: theme.hairline },
  social: { backgroundColor: '#FFFFFF', borderColor: '#D4D4CD' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.sm },
  grow: { flex: 1, gap: 2 },
});
