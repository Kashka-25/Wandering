import type { SyncStatus } from '@wandering/local-data';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';
import { t, tn } from '@/i18n';

export type SyncTone = 'ok' | 'waiting' | 'attention';

/** Plain-language sync state (ADR 0005 §10). Never alarming when offline: data is safe on the device. */
export function describeSync(
  status: SyncStatus,
  offline: boolean,
): { label: string; tone: SyncTone } {
  if (status.conflicts > 0) {
    const n = status.conflicts;
    return {
      label: tn(n, '{count} change needs your review', '{count} changes need your review'),
      tone: 'attention',
    };
  }
  if (status.pending > 0) {
    const n = status.pending;
    return offline
      ? {
          label: tn(
            n,
            'Offline · {count} change saved on this device',
            'Offline · {count} changes saved on this device',
          ),
          tone: 'waiting',
        }
      : {
          label: tn(n, '{count} change waiting to sync', '{count} changes waiting to sync'),
          tone: 'waiting',
        };
  }
  if (offline) return { label: t('Offline · everything is saved on this device'), tone: 'ok' };
  return {
    label: status.lastSyncedAt ? t('All changes synced') : t('Saved on this device'),
    tone: 'ok',
  };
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
      accessibilityLabel={t('Sync status: {label}', { label })}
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
