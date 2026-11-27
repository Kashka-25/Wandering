import { freshnessLabel, locationFreshness, type LocationFreshness } from '@wandering/domain';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { MapOfflineNote } from '@/features/map/MapStatus';
import {
  WanderingMap,
  type MapFit,
  type MapFocus,
  type MapPerson,
} from '@/features/map/WanderingMap';
import { ProfileCorner } from '@/features/map/ProfileCorner';
import { myFriends, type FriendsList } from '@/features/social/friendsApi';
import { useLiveShare } from '@/features/social/LiveShare';
import { PersonAvatar } from '@/features/social/PersonAvatar';
import {
  friendLocations,
  nearbyFriends,
  untilLabel,
  type FriendLocation,
  type NearbyFriend,
} from '@/features/social/sharingApi';
import { FriendCard } from '@/features/social/FriendCard';
import { useData } from '@/data/DataProvider';
import { readCachedSettings } from '@/features/privacy/privacyApi';
import * as Location from 'expo-location';
import { storyFeed, type Story } from '@/features/social/storiesApi';
import { useUnreadCount } from '@/features/social/notificationsApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { BellIcon, PeopleIcon, StoryIcon } from '@/ui/icons';
import { MapButton } from '@/ui/MapButton';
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

  // Frame the friends who share, the first time they appear. The bounds reach further south than
  // they are, so the friends sit in the open map above the panel.
  const [fit, setFit] = useState<MapFit | undefined>(undefined);
  const framed = useRef(false);
  useEffect(() => {
    if (framed.current || shown.length === 0) return;
    framed.current = true;
    const lats = shown.map((x) => x.f.lat);
    const lngs = shown.map((x) => x.f.lng);
    const pad = 0.02;
    const [south, north] = [Math.min(...lats) - pad, Math.max(...lats) + pad];
    const [west, east] = [Math.min(...lngs) - pad, Math.max(...lngs) + pad];
    setFit({ key: 'friends', bounds: [west, south - (north - south) * 1.4, east, north] });
  }, [shown]);

  const unread = useUnreadCount();
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<MapFocus | undefined>(undefined);

  // While you share, you see yourself on the map too (build note, 11 Nov 2026). This is your own
  // phone's position, shown only to you.
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const sharing = Boolean(live.session);
  useFocusEffect(
    useCallback(() => {
      if (!sharing || Platform.OS === 'web') {
        setMe(null);
        return;
      }
      let alive = true;
      const locate = async () => {
        const here = await Location.getLastKnownPositionAsync().catch(() => null);
        if (alive && here) setMe({ lat: here.coords.latitude, lng: here.coords.longitude });
      };
      void locate();
      const t = setInterval(() => void locate(), REFRESH_MS);
      return () => {
        alive = false;
        clearInterval(t);
      };
    }, [sharing]),
  );
  const mapPeople = useMemo<MapPerson[]>(
    () =>
      me
        ? [
            ...people,
            {
              key: 'me',
              lat: me.lat,
              lng: me.lng,
              label: 'You, sharing your location',
              marker: (
                <View style={styles.meMarker}>
                  <Text variant="caption" color={theme.palette.parchment[50]}>
                    You
                  </Text>
                </View>
              ),
            },
          ]
        : people,
    [people, me],
  );
  const selectedFriend = shown.find((x) => x.f.friend_id === selected);

  // Nearby friends (S-5): only when you've turned it on in Privacy, and only with location you've
  // already allowed. Your position is compared on the server and never stored.
  const [nearby, setNearby] = useState<NearbyFriend[]>([]);
  const { state: data } = useData();
  const db = data.status === 'ready' ? data.db : null;
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const check = async () => {
        const settings = await readCachedSettings(db);
        if (!settings?.nearby_discovery_enabled || Platform.OS === 'web') return setNearby([]);
        const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
        if (perm?.status !== 'granted') return;
        const here = await Location.getLastKnownPositionAsync().catch(() => null);
        if (!here) return;
        const found = await nearbyFriends(client, {
          lat: here.coords.latitude,
          lng: here.coords.longitude,
        }).catch(() => null);
        if (alive && found) setNearby(found);
      };
      void check();
      const t = setInterval(() => void check(), 3 * 60_000);
      return () => {
        alive = false;
        clearInterval(t);
      };
    }, [client, db]),
  );
  const requests = list?.incoming.length ?? 0;
  const friends = list?.friends.length ?? 0;

  const friendsLabel = friends ? `Friends (${friends})` : 'Find friends';
  return (
    <>
      <MapScreen
        title="Social"
        expression="social"
        inTabs
        corner={<ProfileCorner />}
        top={
          <View style={styles.topMiddle} pointerEvents="box-none">
            {/* Sharing is one small pill out of the way, not a card over the map (27 Nov 2026). */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={live.session ? 'Sharing location' : 'Share location'}
              accessibilityHint={
                live.session
                  ? `${untilLabel(live.session.expires_at)}. Change or stop sharing`
                  : 'Off. Choose who sees you, and for how long'
              }
              onPress={() => router.push('/share')}
              style={({ pressed }) => [
                styles.pill,
                live.session && styles.pillOn,
                pressed && styles.pressed,
              ]}
              testID="sharing-pill"
            >
              <View
                style={[
                  styles.fresh,
                  {
                    backgroundColor: live.session
                      ? theme.social.freshLive
                      : theme.social.freshStale,
                  },
                ]}
              />
              <Text
                variant="label"
                color={live.session ? theme.palette.parchment[50] : theme.social.accent}
              >
                {live.session ? 'Sharing location' : 'Share location'}
              </Text>
            </Pressable>
            {nearby.length ? (
              <Text
                variant="caption"
                color={theme.social.accent}
                accessibilityLiveRegion="polite"
                style={styles.nearby}
              >
                Nearby:{' '}
                {nearby.map((n) => `${n.display_name.split(' ')[0]} (${n.distance})`).join(', ')}
              </Text>
            ) : null}
            {stories.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.stories}
                accessibilityLabel="Stories"
              >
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
                      size={40}
                      ring={s.my_reaction || s.mine ? theme.social.freshStale : theme.social.accent}
                    />
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
        }
        actions={
          <>
            {friends > 0 ? (
              <MapButton
                expression="social"
                icon={StoryIcon}
                label="New Story"
                onPress={() => router.push('/story/new')}
              />
            ) : null}
            <MapButton
              expression="social"
              icon={PeopleIcon}
              label={friendsLabel}
              badge={requests}
              onPress={() => router.push('/friends')}
            />
            <MapButton
              expression="social"
              icon={BellIcon}
              label="Activity"
              badge={unread}
              onPress={() => router.push('/activity')}
            />
          </>
        }
        notice={offline ? <MapOfflineNote /> : null}
        map={
          <WanderingMap
            experience="social"
            accessibilityLabel={
              people.length
                ? `Social map, ${people.length} ${people.length === 1 ? 'friend' : 'friends'} sharing`
                : 'Social map'
            }
            people={mapPeople}
            onSelectPerson={(p) =>
              p.key === 'me' ? router.push('/share') : setSelected(p.key.replace('friend-', ''))
            }
            focus={focus}
            fit={fit}
          />
        }
        footer={
          // Friends who share with you, as small chips floating over the map (no card).
          shown.length && !selectedFriend ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              accessibilityLabel="Sharing with you"
            >
              {shown.map(({ f, label, freshness }) => (
                <Pressable
                  key={f.friend_id}
                  accessibilityRole="button"
                  accessibilityLabel={`${f.display_name}, ${label}${f.status_text ? `, “${f.status_text}”` : ''}. Open`}
                  onPress={() => {
                    setFocus({
                      key: `${f.friend_id}-${Date.now()}`,
                      lat: f.lat,
                      lng: f.lng,
                      zoom: 14,
                    });
                    setSelected(f.friend_id);
                  }}
                  style={styles.chip}
                >
                  <View style={[styles.fresh, { backgroundColor: RING[freshness] }]} />
                  <Text variant="caption" numberOfLines={1}>
                    {f.display_name.split(' ')[0]} · {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null
        }
      />
      <FriendCard
        friend={selectedFriend?.f ?? null}
        freshness={selectedFriend?.label ?? ''}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  fresh: { width: 10, height: 10, borderRadius: 5 },
  meMarker: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.brand,
    borderWidth: 3,
    borderColor: theme.social.accent,
  },
  topMiddle: { alignItems: 'center', gap: theme.space.xs },
  pill: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.social.accent,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  pillOn: { backgroundColor: theme.social.accent },
  pressed: { opacity: 0.8 },
  nearby: {
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.palette.parchment[50],
  },
  stories: { gap: theme.space.sm, paddingVertical: 2 },
  story: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: theme.space.sm },
  chip: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: '#D4D4CD',
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
});
