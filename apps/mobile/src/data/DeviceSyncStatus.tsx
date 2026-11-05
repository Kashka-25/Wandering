import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useIsOffline } from '@/lib/useIsOffline';
import { SyncBadge } from '@/ui/SyncBadge';
import { useData } from './DataProvider';

/** Live sync status for the signed-in user's on-device data. Renders nothing until the database is open. */
export function DeviceSyncStatus({ style }: { style?: StyleProp<ViewStyle> }) {
  const { state, syncStatus } = useData();
  const offline = useIsOffline();
  if (state.status !== 'ready' || !syncStatus) return null;
  return (
    <View style={style}>
      <SyncBadge status={syncStatus} offline={offline} />
    </View>
  );
}
