import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { useIsSharing } from '@/features/social/LiveShare';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { useMyAvatar } from './AvatarProvider';
import { initials } from './profileApi';
import { t } from '@/i18n';

/**
 * Header avatar. Opens Profile & Settings (DESIGN_SYSTEM §8). While you share your location, a green
 * dot sits on its left side (the maps show a "Sharing location" pill instead, so they turn it off).
 */
export function ProfileButton({ sharingDot = true }: { sharingDot?: boolean }) {
  const router = useRouter();
  const { state } = useAuth();
  const { url } = useMyAvatar();
  const sharing = useIsSharing() && sharingDot;
  if (state.status !== 'signedIn') return null;
  const name = String(
    state.session.user.user_metadata?.display_name ?? state.session.user.email ?? '',
  );
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          sharing ? t('Profile and settings. Sharing your location') : t('Profile and settings')
        }
        onPress={() => router.push('/profile')}
        style={({ pressed }) => [styles.avatar, pressed && { opacity: 0.8 }]}
        testID="profile-button"
      >
        {url ? (
          <Image source={{ uri: url }} style={styles.image} accessibilityIgnoresInvertColors />
        ) : (
          <Text variant="label" color={theme.palette.parchment[50]}>
            {initials(name)}
          </Text>
        )}
      </Pressable>
      {sharing ? <View style={styles.sharing} testID="sharing-dot" pointerEvents="none" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.palette.olive[600],
    borderWidth: 1.5,
    borderColor: theme.palette.gold[300],
    overflow: 'hidden',
  },
  image: { width: 44, height: 44 },
  sharing: {
    position: 'absolute',
    left: -3,
    top: 15,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: theme.palette.parchment[50],
    backgroundColor: theme.social.freshLive,
  },
});
