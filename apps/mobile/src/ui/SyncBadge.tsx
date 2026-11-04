import type { SyncStatus } from '@wandering/local-data';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';

export type SyncTone = 'ok' | 'waiting' | 'attention';

/** Plain-language sync state (ADR 0005 §10). Never alarming when offline: data is safe on the device. */
export function describeSync(
  status: SyncStatus,
  offline: boolean,
): { label: string; tone: SyncTone } {
  if (status.conflicts > 0) {
    const n = status.conflicts;
    return {
      label: `${n} ${n === 1 ? 'change needs' : 'changes need'} your review`,
      tone: 'attention',
    };
  }
  if (status.pending > 0) {
    const n = status.pending;
    const what = `${n} ${n === 1 ? 'change' : 'changes'}`;
    return offline
      ? { label: `Offline · ${what} saved on this device`, tone: 'waiting' }
      : { label: `${what} waiting to sync`, tone: 'waiting' };
  }
  if (offline) return { label: 'Offline · everything is saved on this device', tone: 'ok' };
  return { label: status.lastSyncedAt ? 'All changes synced' : 'Saved on this device', tone: 'ok' };
}

const toneColor: Record<SyncTone, string> = {
  ok: theme.palette.olive[600],
  waiting: theme.palette.gold[500],
  attention: theme.color.danger,
};

export function SyncBadge({ status, offline }: { status: SyncStatus; offline: boolean }) {
  const { label, tone } = describeSync(status, offline);
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="text"
      accessibilityLabel={`Sync status: ${label}`}
    >
      <View style={[styles.dot, { backgroundColor: toneColor[tone] }]} />
      <Text variant="caption" color={theme.color.textSecondary}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
