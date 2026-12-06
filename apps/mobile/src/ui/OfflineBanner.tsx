import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';
import { t } from '@/i18n';

/**
 * Shown while the device is offline. The copy reassures, because personal
 * data is saved on the device first (ADR 0005).
 */
export function OfflineBanner({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text variant="caption" color={theme.palette.parchment[50]}>
        {t('You’re offline. Anything you record is kept on this device.')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: theme.palette.forest[900],
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.sm,
    alignItems: 'center',
  },
});
