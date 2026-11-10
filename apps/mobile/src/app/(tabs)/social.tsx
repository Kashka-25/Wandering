import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { MapOfflineNote } from '@/features/map/MapStatus';
import { WanderingMap } from '@/features/map/WanderingMap';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { myFriends, type FriendsList } from '@/features/social/friendsApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { MapScreen } from '@/ui/MapScreen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

export default function SocialScreen() {
  const router = useRouter();
  const offline = useIsOffline();
  const { client } = useSignedIn();
  const [list, setList] = useState<FriendsList | null>(null);
  useFocusEffect(
    useCallback(() => {
      myFriends(client).then(setList, () => undefined);
    }, [client]),
  );
  const requests = list?.incoming.length ?? 0;
  const friends = list?.friends.length ?? 0;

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
          <Button
            label={
              requests
                ? `Friends · ${requests} ${requests === 1 ? 'request' : 'requests'}`
                : friends
                  ? `Friends (${friends})`
                  : 'Find friends'
            }
            variant={requests ? 'primary' : 'secondary'}
            onPress={() => router.push('/friends')}
          />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  footer: {
    gap: theme.space.sm,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: '#D4D4CD',
    backgroundColor: '#FFFFFF',
    ...theme.shadow,
  },
});
