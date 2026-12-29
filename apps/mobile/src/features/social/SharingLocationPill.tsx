import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { useLiveShare } from './LiveShare';
import { untilLabel } from './sharingApi';
import { t } from '@/i18n';

/**
 * The small "Sharing location" pill at the top middle of the maps (Cassidy's feedback, 27 Nov 2026):
 * out of the way, never a card over the map. `whenOff` shows "Share location" while not sharing (the
 * Social map); otherwise the pill appears only while sharing (the Atlas).
 */
export function SharingLocationPill({ whenOff = false }: { whenOff?: boolean }) {
  const router = useRouter();
  const live = useLiveShare();
  const on = Boolean(live.session);
  if (!on && !whenOff) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={on ? t('Sharing location') : t('Share location')}
      accessibilityHint={
        live.session
          ? `${untilLabel(live.session.expires_at)}. ${t('Change or stop sharing')}`
          : t('Off. Choose who sees you, and for how long')
      }
      onPress={() => router.push('/share')}
      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      style={({ pressed }) => [styles.pill, on && styles.pillOn, pressed && styles.pressed]}
      testID="sharing-pill"
    >
      <View
        style={[
          styles.dot,
          { backgroundColor: on ? theme.social.freshLive : theme.social.freshStale },
        ]}
      />
      <Text
        variant="caption"
        color={on ? theme.palette.parchment[50] : theme.social.accent}
        style={styles.text}
      >
        {on ? t('Sharing location') : t('Share location')}
      </Text>
    </Pressable>
  );
}

// Small and quiet (Cassidy, 30 Nov 2026); hitSlop keeps the tap target at 44 pt.
const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center',
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.social.accent,
    backgroundColor: theme.palette.parchment[50],
  },
  pillOn: { backgroundColor: theme.social.accent },
  pressed: { opacity: 0.8 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  text: { fontSize: 11, lineHeight: 14 },
});
