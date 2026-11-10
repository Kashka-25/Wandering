import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { avatarUrl } from '@/features/profile/avatarApi';
import { initials } from '@/features/profile/profileApi';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

/**
 * Signed links last an hour; reuse one for 50 minutes so lists, the map and Stories don't ask the
 * server again for the same face. A new photo (`photoAt`) gets a new link.
 */
const links = new Map<string, { url: string | null; until: number }>();
async function cachedAvatarUrl(
  client: Parameters<typeof avatarUrl>[0],
  id: string,
  photoAt: string,
): Promise<string | null> {
  const key = `${id}:${photoAt}`;
  const hit = links.get(key);
  if (hit && hit.until > Date.now()) return hit.url;
  const url = await avatarUrl(client, id);
  links.set(key, { url, until: Date.now() + (url ? 50 : 2) * 60_000 });
  return url;
}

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
  const cached = photoAt ? links.get(`${id}:${photoAt}`) : undefined;
  const [url, setUrl] = useState<string | null>(
    cached && cached.until > Date.now() ? cached.url : null,
  );
  useEffect(() => {
    let alive = true;
    if (!photoAt) {
      setUrl(null);
      return;
    }
    void cachedAvatarUrl(client, id, photoAt).then((u) => {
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
