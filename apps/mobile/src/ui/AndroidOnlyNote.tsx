import { StyleSheet, View } from 'react-native';
import { ANDROID_ONLY, type AndroidOnlyFeature } from '@/lib/platformSupport';
import { Text } from './Text';
import { theme } from './theme';
import { t } from '@/i18n';

/** A quiet note in place of a feature the web build cannot offer (ADR 0019). */
export function AndroidOnlyNote({ feature }: { feature: AndroidOnlyFeature }) {
  return (
    <View style={styles.note} accessibilityRole="text" testID={`android-only-${feature}`}>
      <Text variant="label" color={theme.color.textSecondary}>
        {t('Android app only')}
      </Text>
      <Text variant="bodySm" color={theme.color.textSecondary}>
        {ANDROID_ONLY[feature]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    gap: theme.space.xs,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.hairline,
  },
});
