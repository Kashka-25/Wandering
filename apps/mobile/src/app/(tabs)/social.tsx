import { StyleSheet, View } from 'react-native';
import { MapOfflineNote } from '@/features/map/MapStatus';
import { WanderingMap } from '@/features/map/WanderingMap';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { useIsOffline } from '@/lib/useIsOffline';
import { MapScreen } from '@/ui/MapScreen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

export default function SocialScreen() {
  const offline = useIsOffline();
  return (
    <MapScreen
      expression="social"
      eyebrow="Social Wandering"
      title="Social"
      accessory={<ProfileButton />}
      map={<WanderingMap experience="social" accessibilityLabel="Social map" />}
      overlay={offline ? <MapOfflineNote /> : null}
      footer={
        <View style={styles.footer}>
          <Text variant="h3">Your location is not shared</Text>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            Sharing is always off until you turn it on, choose who can see you, and set how long.
          </Text>
          <Text variant="caption" color={theme.color.textSecondary}>
            Friends, live sharing and Stories arrive in Phase 4.
          </Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  footer: {
    gap: theme.space.xs,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: '#D4D4CD',
    backgroundColor: '#FFFFFF',
    ...theme.shadow,
  },
});
