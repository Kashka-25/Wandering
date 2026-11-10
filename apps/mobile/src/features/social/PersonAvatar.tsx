import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { avatarUrl } from '@/features/profile/avatarApi';
import { initials } from '@/features/profile/profileApi';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

/**
 * Someone's profile photo, or their initials. The photo link comes from the server only if the
 * viewer may see their profile (never across a block), and lasts an hour.
 */
export function PersonAvatar({
  id,
  name,
  photoAt,
  size = 44,
  ring,
}: {
  id: string;
  name: string;
  /** profiles.avatar_updated_at: set when they have a photo; a change refreshes it. */
  photoAt: string | null;
  size?: number;
  /** A coloured ring, e.g. live-location freshness on the social map. */
  ring?: string;
}) {
  const { client } = useSignedIn();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!photoAt) {
      setUrl(null);
      return;
    }
    void avatarUrl(client, id).then((u) => {
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [client, id, photoAt]);

  const box = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderColor: ring ?? theme.palette.gold[300],
    borderWidth: ring ? 3 : 1.5,
  };
  return (
    <View style={[styles.avatar, box]} accessibilityElementsHidden importantForAccessibility="no">
      {url ? (
        <Image
          source={{ uri: url }}
          style={{ width: size, height: size }}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text variant={size >= 64 ? 'h3' : 'label'} color={theme.palette.parchment[50]}>
          {initials(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.social.accent,
    overflow: 'hidden',
  },
});
