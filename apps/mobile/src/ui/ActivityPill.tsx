import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';
import { t } from '@/i18n';

export type ActivityKind = 'recording' | 'sharing';

const config: Record<ActivityKind, { label: string; color: string; hint: string }> = {
  recording: {
    get label() {
      return t('Recording journey');
    },
    color: theme.color.recording,
    get hint() {
      return t('Opens journey recording controls');
    },
  },
  sharing: {
    get label() {
      return t('Sharing location');
    },
    color: theme.color.sharing,
    get hint() {
      return t('Opens location sharing controls');
    },
  },
};

/**
 * Persistent indicator shown on every screen while personal recording or live
 * sharing is active (ARCHITECTURE §5). The two kinds look different on
 * purpose, because they are independent systems.
 */
export function ActivityPill({ kind, onPress }: { kind: ActivityKind; onPress: () => void }) {
  const c = config[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={c.label}
      accessibilityHint={c.hint}
      onPress={onPress}
      style={[styles.pill, { borderColor: c.color }]}
    >
      <View style={[styles.dot, { backgroundColor: c.color }]} />
      <Text variant="caption" color={c.color}>
        {c.label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    paddingHorizontal: theme.space.md,
    minHeight: 32,
    borderRadius: theme.radius.pill,
    borderWidth: 1.5,
    backgroundColor: theme.palette.parchment[50],
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
