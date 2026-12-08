import { StyleSheet, View } from 'react-native';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/** Shown in place of the map when it cannot be drawn. Says why, and offers a retry when that can help. */
export function MapUnavailable({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.unavailable} accessibilityRole="alert">
      <Text variant="h3" color={theme.color.brand}>
        {t('The map couldn’t load')}
      </Text>
      <Text variant="body" color={theme.color.textSecondary} style={styles.center}>
        {message}
      </Text>
      {onRetry ? <Button label={t('Try again')} variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

/** Small notice over the map while offline. Areas already viewed stay available from the map cache. */
export function MapOfflineNote() {
  return (
    <View style={styles.note} accessible accessibilityRole="text">
      <View style={styles.dot} />
      <Text variant="caption" color={theme.color.textSecondary}>
        {t('Offline · showing map areas you’ve already opened')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  unavailable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.md,
    padding: theme.space.xl,
    backgroundColor: theme.palette.parchment[100],
  },
  center: { textAlign: 'center' },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    alignSelf: 'flex-start',
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.palette.parchment[50],
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.palette.gold[500] },
});
