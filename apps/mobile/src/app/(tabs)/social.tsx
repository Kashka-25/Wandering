import { freshnessLabel, locationFreshness, type LocationFreshness } from '@wandering/domain';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { MapOfflineNote } from '@/features/map/MapStatus';
import { WanderingMap, type MapFocus, type MapPerson } from '@/features/map/WanderingMap';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { myFriends, type FriendsList } from '@/features/social/friendsApi';
import { useLiveShare } from '@/features/social/LiveShare';
import { PersonAvatar } from '@/features/social/PersonAvatar';
import { friendLocations, untilLabel, type FriendLocation } from '@/features/social/sharingApi';
import { storyFeed, type Story } from '@/features/social/storiesApi';
import { useUnreadCount } from '@/features/social/notificationsApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { MapScreen } from '@/ui/MapScreen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

/** Friends' positions refresh this often while the Social tab is open. */
const REFRESH_MS = 30_000;

const RING: Record<LocationFreshness, string> = {
  live: theme.social.freshLive,
  recent: theme.social.freshRecent,
  stale: theme.social.freshStale,
  unavailable: theme.social.freshStale,
};

/**
 * Social Wandering (PRODUCT_SPEC S-1..S-5): friends who share with you, on a clean map, each
 * ringed by how fresh their position is (never an old position shown as current, ADR 0007).
 */
export default function SocialScreen() {
  const router = useRouter();
  const offline = useIsOffline();
  const { client } = useSignedIn();
  const live = useLiveShare();
  const [list, setList] = useState<FriendsList | null>(null);
  const [located, setLocated] = useState<FriendLocation[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [focus, setFocus] = useState<MapFocus | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const load = () => {
        myFriends(client).then(
          (l) => alive && setList(l),
          () => undefined,
        );
        storyFeed(client).then(
          (s) => alive && setStories(s),
          () => undefined,
        );
        friendLocations(client).then(
          (l) => {
            if (!alive) return;
            setLocated(l);
            setNow(new Date());
          },
          () => undefined,
        );
      };
      load();
      const t = setInterval(load, REFRESH_MS);
      return () => {
        alive = false;
        clearInterval(t);
      };
    }, [client]),
  );

  const shown = useMemo(
    () =>
      located
        .map((f) => {
          const freshness = locationFreshness(
            {
              recordedAt: new Date(f.recorded_at),
              sessionExpiresAt: f.expires_at ? new Date(f.expires_at) : null,
              sessionStopped: false,
            },
            now,
          );
          return { f, freshness, label: freshnessLabel(freshness, new Date(f.recorded_at), now) };
        })
        // An old position is never shown as current: stale ones leave the map.
        .filter((x) => x.freshness === 'live' || x.freshness === 'recent'),
    [located, now],
  );
  const people = useMemo<MapPerson[]>(
    () =>
      shown.map(({ f, freshness, label }) => ({
        key: `friend-${f.friend_id}`,
        lat: f.lat,
        lng: f.lng,
        label: `${f.display_name}, ${label}${f.precision === 'approximate' ? ', approximate' : ''}`,
        marker: (
          <PersonAvatar
            id={f.friend_id}
            name={f.display_name}
            photoAt={f.avatar_updated_at}
            size={40}
            ring={RING[freshness]}
          />
        ),
      })),
    [shown],
  );

  const unread = useUnreadCount();
  const requests = list?.incoming.length ?? 0;
  const friends = list?.friends.length ?? 0;

  return (
    <MapScreen
      expression="social"
      eyebrow="Social Wandering"
      title="Social"
      accessory={<ProfileButton />}
      map={
        <WanderingMap
          experience="social"
          accessibilityLabel={
            people.length
              ? `Social map, ${people.length} ${people.length === 1 ? 'friend' : 'friends'} sharing`
              : 'Social map'
          }
          people={people}
          onSelectPerson={(p) =>
            router.push({ pathname: '/person/[id]', params: { id: p.key.replace('friend-', '') } })
          }
          focus={focus}
        />
      }
      overlay={offline ? <MapOfflineNote /> : null}
      footer={
        <View style={styles.footer}>
          {friends > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.stories}
              accessibilityLabel="Stories"
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New Story"
                onPress={() => router.push('/story/new')}
                style={styles.story}
              >
                <View style={styles.newStory}>
                  <Text variant="h3" color={theme.social.accent}>
                    +
                  </Text>
                </View>
                <Text variant="caption" numberOfLines={1}>
                  New Story
                </Text>
              </Pressable>
              {stories.map((s) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${s.mine ? 'Your Story' : `Story by ${s.author.display_name}`}${s.place_label ? `, ${s.place_label}` : ''}`}
                  onPress={() => router.push({ pathname: '/story/[id]', params: { id: s.id } })}
                  style={styles.story}
                >
                  <PersonAvatar
                    id={s.author.id}
                    name={s.author.display_name}
                    photoAt={s.author.avatar_updated_at}
                    size={52}
                    ring={s.my_reaction || s.mine ? theme.social.freshStale : theme.social.accent}
                  />
                  <Text variant="caption" numberOfLines={1}>
                    {s.mine ? 'You' : s.author.display_name.split(' ')[0]}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          {live.session ? (
            <>
              <Text variant="h3">You’re sharing your location</Text>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                {untilLabel(live.session.expires_at)}
                {live.mode === 'foreground' ? ' · only while Wandering is open' : ''}
              </Text>
              <Button
                label="Sharing options"
                variant="secondary"
                onPress={() => router.push('/share')}
              />
            </>
          ) : (
            <>
              <Text variant="h3">Your location is not shared</Text>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                Sharing is always off until you turn it on, choose who can see you, and set how
                long.
              </Text>
              {friends > 0 ? (
                <Button label="Share my location" onPress={() => router.push('/share')} />
              ) : null}
            </>
          )}
          {shown.length ? (
            <View style={styles.list}>
              {shown.map(({ f, label }) => (
                <Pressable
                  key={f.friend_id}
                  accessibilityRole="button"
                  accessibilityLabel={`${f.display_name}, ${label}. Show on the map`}
                  onPress={() =>
                    setFocus({
                      key: `${f.friend_id}-${Date.now()}`,
                      lat: f.lat,
                      lng: f.lng,
                      zoom: 14,
                    })
                  }
                  style={styles.friend}
                >
                  <Text variant="label">{f.display_name}</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    {label}
                    {f.precision === 'approximate' ? ' · about 1 km' : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : friends > 0 ? (
            <Text variant="caption" color={theme.color.textSecondary}>
              No friends are sharing with you right now.
            </Text>
          ) : null}
          {unread > 0 ? (
            <Button
              label={`Activity · ${unread} new`}
              variant="secondary"
              onPress={() => router.push('/activity')}
            />
          ) : null}
          <Button
            label={
              requests
                ? `Friends · ${requests} ${requests === 1 ? 'request' : 'requests'}`
                : friends
                  ? `Friends (${friends})`
                  : 'Find friends'
            }
            variant={requests || !friends ? 'primary' : 'ghost'}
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
  list: { gap: theme.space.xs },
  stories: { gap: theme.space.md, paddingBottom: theme.space.xs },
  story: { width: 64, alignItems: 'center', gap: 4 },
  newStory: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: theme.social.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  friend: { minHeight: 44, justifyContent: 'center' },
});
