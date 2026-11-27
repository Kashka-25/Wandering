import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { useLiveShare } from './LiveShare';
import { untilLabel } from './sharingApi';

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
      accessibilityLabel={on ? 'Sharing location' : 'Share location'}
      accessibilityHint={
        live.session
          ? `${untilLabel(live.session.expires_at)}. Change or stop sharing`
          : 'Off. Choose who sees you, and for how long'
      }
      onPress={() => router.push('/share')}
      style={({ pressed }) => [styles.pill, on && styles.pillOn, pressed && styles.pressed]}
      testID="sharing-pill"
    >
      <View
        style={[
          styles.dot,
          { backgroundColor: on ? theme.social.freshLive : theme.social.freshStale },
        ]}
      />
      <Text variant="label" color={on ? theme.palette.parchment[50] : theme.social.accent}>
        {on ? 'Sharing location' : 'Share location'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center',
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.social.accent,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  pillOn: { backgroundColor: theme.social.accent },
  pressed: { opacity: 0.8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
