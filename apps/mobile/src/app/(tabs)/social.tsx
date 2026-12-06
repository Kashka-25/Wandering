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
import { ProfileButton } from '@/features/profile/ProfileButton';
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
import { Button } from '@/ui/Button';
import { useImmersive } from '@/features/map/immersive';
import { MapScreen } from '@/ui/MapScreen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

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
      const tmp = setInterval(load, REFRESH_MS);
      return () => {
        alive = false;
        clearInterval(tmp);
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
  // The panel folds away so the map has room (build note, 11 Nov 2026).
  const [open, setOpen] = useState(false);
  const { immersive, setImmersive } = useImmersive();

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
      const tmp = setInterval(() => void locate(), REFRESH_MS);
      return () => {
        alive = false;
        clearInterval(tmp);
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
              label: t('You, sharing your location'),
              marker: (
                <View style={styles.meMarker}>
                  <Text variant="caption" color={theme.palette.parchment[50]}>
                    {t('You')}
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
      const tmp = setInterval(() => void check(), 3 * 60_000);
      return () => {
        alive = false;
        clearInterval(tmp);
      };
    }, [client, db]),
  );
  const requests = list?.incoming.length ?? 0;
  const friends = list?.friends.length ?? 0;

  return (
    <>
      <MapScreen
        expression="social"
        eyebrow={t('Social Wandering')}
        title={t('Social')}
        accessory={<ProfileButton />}
        map={
          <WanderingMap
            experience="social"
            accessibilityLabel={
              people.length
                ? tn(
                    people.length,
                    'Social map, {count} friend sharing',
                    'Social map, {count} friends sharing',
                  )
                : t('Social map')
            }
            people={mapPeople}
            onSelectPerson={(p) =>
              p.key === 'me' ? router.push('/share') : setSelected(p.key.replace('friend-', ''))
            }
            onPress={() => setImmersive(!immersive)}
            focus={focus}
            fit={fit}
          />
        }
        overlay={offline ? <MapOfflineNote /> : null}
        footer={
          <View style={styles.footer}>
            <View style={styles.statusRow}>
              <View style={styles.grow}>
                <Text variant="label" color={live.session ? theme.social.accent : undefined}>
                  {live.session
                    ? t('You’re sharing your location')
                    : t('Your location isn’t shared')}
                </Text>
                <Text variant="caption" color={theme.color.textSecondary}>
                  {live.session
                    ? live.mode === 'foreground'
                      ? t('{until} · while Wandering is open', {
                          until: untilLabel(live.session.expires_at),
                        })
                      : untilLabel(live.session.expires_at)
                    : t('Off until you choose who, and for how long.')}
                </Text>
              </View>
              {live.session || friends > 0 ? (
                <Button
                  label={live.session ? t('Options') : t('Share')}
                  size="compact"
                  variant={live.session ? 'secondary' : 'primary'}
                  onPress={() => router.push('/share')}
                  accessibilityHint={
                    live.session ? t('Change or stop sharing') : t('Share my location')
                  }
                />
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={open ? t('Show less') : t('Show more')}
                accessibilityState={{ expanded: open }}
                onPress={() => setOpen(!open)}
                style={styles.toggle}
              >
                <Text variant="h3" color={theme.social.accent}>
                  {open ? '⌄' : '⌃'}
                </Text>
                {!open && (unread > 0 || requests > 0) ? <View style={styles.toggleDot} /> : null}
              </Pressable>
            </View>
            {!open ? (
              <Text variant="caption" color={theme.color.textSecondary}>
                {[
                  shown.length ? t('{count} sharing with you', { count: shown.length }) : null,
                  stories.length ? tn(stories.length, '{count} Story', '{count} Stories') : null,
                  unread ? t('{count} new', { count: unread }) : null,
                  requests ? tn(requests, '{count} request', '{count} requests') : null,
                ]
                  .filter(Boolean)
                  .join(' · ') ||
                  (friends
                    ? t('Tap the map for a full-screen view.')
                    : t('Find friends to share with.'))}
              </Text>
            ) : null}
            {open ? (
              <>
                {friends > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.stories}
                    accessibilityLabel={t('Stories')}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('New Story')}
                      onPress={() => router.push('/story/new')}
                      style={styles.story}
                    >
                      <View style={styles.newStory}>
                        <Text variant="h3" color={theme.social.accent}>
                          +
                        </Text>
                      </View>
                      <Text variant="caption" numberOfLines={1}>
                        {t('New Story')}
                      </Text>
                    </Pressable>
                    {stories.map((s) => (
                      <Pressable
                        key={s.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${s.mine ? t('Your Story') : t('Story by {display_name}', { display_name: s.author.display_name })}${s.place_label ? `, ${s.place_label}` : ''}`}
                        onPress={() =>
                          router.push({ pathname: '/story/[id]', params: { id: s.id } })
                        }
                        style={styles.story}
                      >
                        <PersonAvatar
                          id={s.author.id}
                          name={s.author.display_name}
                          photoAt={s.author.avatar_updated_at}
                          size={52}
                          ring={
                            s.my_reaction || s.mine ? theme.social.freshStale : theme.social.accent
                          }
                        />
                        <Text variant="caption" numberOfLines={1}>
                          {s.mine ? t('You') : s.author.display_name.split(' ')[0]}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}

                {shown.length ? (
                  <View style={styles.list}>
                    {shown.slice(0, 3).map(({ f, label, freshness }) => (
                      <Pressable
                        key={f.friend_id}
                        accessibilityRole="button"
                        accessibilityLabel={
                          f.status_text
                            ? t('{name}, {label}, “{status}”. Open', {
                                name: f.display_name,
                                label,
                                status: f.status_text,
                              })
                            : t('{name}, {label}. Open', { name: f.display_name, label })
                        }
                        onPress={() => {
                          setFocus({
                            key: `${f.friend_id}-${Date.now()}`,
                            lat: f.lat,
                            lng: f.lng,
                            zoom: 14,
                          });
                          setSelected(f.friend_id);
                        }}
                        style={styles.friend}
                      >
                        <View style={[styles.fresh, { backgroundColor: RING[freshness] }]} />
                        <View style={styles.grow}>
                          <Text variant="label" numberOfLines={1}>
                            {f.display_name}
                          </Text>
                          {f.status_text ? (
                            <Text variant="caption" numberOfLines={1} style={styles.statusText}>
                              “{f.status_text}”
                            </Text>
                          ) : null}
                        </View>
                        <Text variant="caption" color={theme.color.textSecondary}>
                          {label}
                          {f.precision === 'approximate' ? t(' · ~1 km') : ''}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : friends > 0 ? (
                  <Text variant="caption" color={theme.color.textSecondary}>
                    {t('No friends are sharing with you right now.')}
                  </Text>
                ) : null}
                {nearby.length ? (
                  <Text
                    variant="caption"
                    color={theme.social.accent}
                    accessibilityLiveRegion="polite"
                  >
                    {t('Nearby: {people}', {
                      people: nearby
                        .map((n) => `${n.display_name.split(' ')[0]} (${n.distance})`)
                        .join(', '),
                    })}
                  </Text>
                ) : null}
                <View style={styles.actions}>
                  {unread > 0 ? (
                    <View style={styles.grow}>
                      <Button
                        label={t('Activity · {unread}', { unread })}
                        size="compact"
                        variant="secondary"
                        onPress={() => router.push('/activity')}
                        accessibilityHint={t('{unread} new', { unread })}
                      />
                    </View>
                  ) : null}
                  <View style={styles.grow}>
                    <Button
                      label={
                        requests
                          ? tn(requests, 'Friends · {count} request', 'Friends · {count} requests')
                          : friends
                            ? t('Friends ({friends})', { friends })
                            : t('Find friends')
                      }
                      size="compact"
                      variant={requests || !friends ? 'primary' : 'secondary'}
                      onPress={() => router.push('/friends')}
                    />
                  </View>
                </View>
              </>
            ) : null}
          </View>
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
  footer: {
    gap: theme.space.sm,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: '#D4D4CD',
    backgroundColor: '#FFFFFF',
    ...theme.shadow,
  },
  list: { gap: 0 },
  grow: { flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  actions: { flexDirection: 'row', gap: theme.space.sm },
  statusText: { fontStyle: 'italic', color: theme.color.textSecondary },
  fresh: { width: 10, height: 10, borderRadius: 5 },
  toggle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  toggleDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.social.accent,
  },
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
  friend: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
});
