import { StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { useIsOffline } from '@/lib/useIsOffline';
import { describeSync } from '@/ui/SyncBadge';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/**
 * The profile photo in a map's corner. Sync has no pill of its own any more (ADR 0022): a small dot
 * appears on the photo only when something is waiting, needs review, or the phone is offline.
 */
export function ProfileCorner() {
  const { state, syncStatus } = useData();
  const offline = useIsOffline();
  const sync = state.status === 'ready' && syncStatus ? describeSync(syncStatus, offline) : null;
  const flag = sync && (sync.tone !== 'ok' || offline) ? sync : null;
  return (
    <View>
      <ProfileButton />
      {flag ? (
        <View
          accessible
          accessibilityRole="text"
          accessibilityLabel={t('Sync status: {label}', { label: flag.label })}
          style={[
            styles.dot,
            {
              backgroundColor:
                flag.tone === 'attention' ? theme.color.danger : theme.palette.gold[500],
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: theme.palette.parchment[50],
  },
});
