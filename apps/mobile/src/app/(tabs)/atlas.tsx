import { StyleSheet, View } from 'react-native';
import { DeviceSyncStatus } from '@/data/DeviceSyncStatus';
import { MapOfflineNote } from '@/features/map/MapStatus';
import { WanderingMap } from '@/features/map/WanderingMap';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { useIsOffline } from '@/lib/useIsOffline';
import { MapLegend } from '@/ui/MapLegend';
import { MapScreen } from '@/ui/MapScreen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

export default function AtlasScreen() {
  const offline = useIsOffline();
  return (
    <MapScreen
      expression="atlas"
      eyebrow="My Wandering"
      title="Atlas"
      accessory={<ProfileButton />}
      map={<WanderingMap experience="atlas" accessibilityLabel="Your atlas map" />}
      overlay={
        <>
          <DeviceSyncStatus style={styles.status} />
          {offline ? <MapOfflineNote /> : null}
          <MapLegend />
        </>
      }
      footer={
        <View style={styles.footer}>
          <Text variant="fieldNote" color={theme.color.textOnParchment}>
            Your atlas is waiting. Places you dream of, plan and visit will be marked here.
          </Text>
          <Text variant="caption" color={theme.color.textSecondary}>
            Adding destinations arrives in Phase 2.
          </Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  status: {
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.palette.parchment[50],
  },
  footer: {
    gap: theme.space.xs,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
});
