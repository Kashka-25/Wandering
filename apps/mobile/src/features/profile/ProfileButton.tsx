import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { useMyAvatar } from './AvatarProvider';
import { initials } from './profileApi';
import { t } from '@/i18n';

/** Header avatar. Opens Profile & Settings (DESIGN_SYSTEM §8). */
export function ProfileButton() {
  const router = useRouter();
  const { state } = useAuth();
  const { url } = useMyAvatar();
  if (state.status !== 'signedIn') return null;
  const name = String(
    state.session.user.user_metadata?.display_name ?? state.session.user.email ?? '',
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Profile and settings')}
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
});
