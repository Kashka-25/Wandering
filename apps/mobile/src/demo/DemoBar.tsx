import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/** Starts the demo over: signing out of the demo reopens a freshly seeded database. */
export function resetDemo() {
  void supabase?.auth.signOut();
}

/** Shown on every screen of the web demo. */
export function DemoBar() {
  const router = useRouter();
  return (
    <View style={styles.bar} accessibilityRole="banner">
      <Text variant="caption" color={theme.palette.parchment[50]} style={styles.label}>
        {t('Not yet released · example data')}
      </Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/demo')}
          style={styles.action}
        >
          <Text variant="caption" color={theme.palette.gold[300]}>
            {t('About')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Reset the demo')}
          accessibilityHint={t('Clears your changes and starts again with the example data')}
          onPress={() => {
            const ok = globalThis.confirm?.(
              t('Start the demo over? Anything you added or changed is cleared.'),
            );
            if (ok !== false) resetDemo();
          }}
          style={styles.action}
        >
          <Text variant="caption" color={theme.palette.gold[300]}>
            {t('Reset')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.lg,
    minHeight: 36,
    backgroundColor: theme.palette.forest[900],
  },
  label: { flex: 1, letterSpacing: 0.3 },
  actions: { flexDirection: 'row', gap: theme.space.xs },
  action: { minHeight: 36, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
});
