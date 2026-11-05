import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { initials } from './profileApi';

/** Header avatar. Opens Profile & Settings (DESIGN_SYSTEM §8). */
export function ProfileButton() {
  const router = useRouter();
  const { state } = useAuth();
  if (state.status !== 'signedIn') return null;
  const name = String(
    state.session.user.user_metadata?.display_name ?? state.session.user.email ?? '',
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Profile and settings"
      onPress={() => router.push('/profile')}
      style={({ pressed }) => [styles.avatar, pressed && { opacity: 0.8 }]}
      testID="profile-button"
    >
      <Text variant="label" color={theme.palette.parchment[50]}>
        {initials(name)}
      </Text>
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
  },
});
