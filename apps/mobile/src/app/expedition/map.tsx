import { ValidationError } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useLocalQuery } from '@/data/useLocalQuery';
import { bookingProgress } from '@/features/expeditions/bookingCopy';
import { bookingLegs } from '@/features/expeditions/bookingLegs';
import {
  addSearchedToItinerary,
  boundsAround,
  itineraryCentre,
  itineraryStops,
} from '@/features/expeditions/itinerary';
import type { MapViewport } from '@/features/map/mapItems';
import { MapOfflineNote } from '@/features/map/MapStatus';
import type { MapRoute, MapWaypoint } from '@/features/map/routeLines';
import { WanderingMap, type MapFit } from '@/features/map/WanderingMap';
import { PlaceSearch } from '@/features/search/PlaceSearch';
import type { PlaceResult } from '@/features/search/searchApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { BackIcon, SearchIcon } from '@/ui/icons';
import { MapButton } from '@/ui/MapButton';
import { MapCard } from '@/ui/MapCard';
import { MapScreen } from '@/ui/MapScreen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

/**
 * An expedition on a full-screen map (ADR 0022, tester feedback 15 Nov 2026): its stops numbered
 * in order, the legs you've booked drawn between them, and room to move anywhere and add a stop,
 * by search or by holding the map.
 */
export default function ExpeditionMapScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const offline = useIsOffline();
  const { state, notifyLocalChange } = useData();
  const q = useLocalQuery(
    async (d) => ({
      expedition: await d.expeditions.get(String(id)),
      places: await d.destinations.list(),
    }),
    [id],
  );
  const x = q.status === 'ready' ? q.data.expedition : null;
  const places = useMemo(() => (q.status === 'ready' ? q.data.places : []), [q]);
  const stops = useMemo(() => (x ? itineraryStops(x, places) : []), [x, places]);
  const legs = useMemo(() => (x ? bookingLegs(x.bookings) : []), [x]);

  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const center = useRef({ lat: 0, lng: 0 });

  // Frame the trip once, when it first loads: its stops and the ends of its booked legs.
  const [fit, setFit] = useState<MapFit | undefined>(undefined);
  const framed = useRef(false);
  useEffect(() => {
    if (framed.current || q.status !== 'ready') return;
    framed.current = true;
    const points = [...stops.map((p) => p.location), ...legs.flatMap((l) => [l.from, l.to])];
    const b = boundsAround(points.map((location) => ({ location })));
    // Keep the stops clear of the round buttons above and the card below.
    if (b)
      setFit({ key: 'trip', bounds: b, padding: { top: 120, right: 72, bottom: 260, left: 56 } });
  }, [q.status, stops, legs]);

  useEffect(() => {
    if (!searching && !note) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSearching(false);
      setNote(null);
      return true;
    });
    return () => sub.remove();
  }, [searching, note]);

  const waypoints = useMemo<MapWaypoint[]>(
    () =>
      stops.map((p, i) => ({
        key: `stop-${p.id}`,
        lat: p.location.lat,
        lng: p.location.lng,
        number: i + 1,
        label: p.name,
      })),
    [stops],
  );
  const routes = useMemo<MapRoute[]>(
    () => [
      // The planned order of stops, quiet behind the legs you've booked.
      ...(stops.length > 1
        ? [
            {
              id: 'itinerary',
              points: stops.map((p) => p.location),
              travelMode: 'drive' as const,
              emphasis: 'muted' as const,
            },
          ]
        : []),
      ...legs.map((l) => ({
        id: `leg-${l.id}`,
        points: [l.from, l.to],
        travelMode: l.travelMode,
        emphasis: 'active' as const,
      })),
    ],
    [stops, legs],
  );

  const close = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/expedition/[id]', params: { id: String(id) } });

  const addSearched = async (r: PlaceResult) => {
    if (state.status !== 'ready' || !x) return;
    setSearching(false);
    try {
      const text = await addSearchedToItinerary(state, x, places, r);
      notifyLocalChange();
      setNote({ text, tone: 'ok' });
    } catch (e) {
      setNote({
        text: e instanceof ValidationError ? e.message : t('That place could not be added.'),
        tone: 'error',
      });
    }
  };

  const addAt = (at: { lat: number; lng: number }) =>
    router.push({
      pathname: '/place/new',
      params: { lat: at.lat.toFixed(6), lng: at.lng.toFixed(6), expedition: String(id) },
    });

  const progress = x ? bookingProgress(x) : null;
  return (
    <MapScreen
      title={x ? t('{title} on the map', { title: x.title }) : t('Expedition map')}
      expression="atlas"
      corner={<MapButton icon={BackIcon} label={t('Back to the expedition')} onPress={close} />}
      top={
        searching ? (
          <PlaceSearch
            near={() =>
              stops.length ? (itineraryCentre(stops) ?? center.current) : center.current
            }
            onChoose={(r) => void addSearched(r)}
            autoFocus
          />
        ) : x ? (
          <View style={styles.titleChip}>
            <Text variant="label" numberOfLines={1} color={theme.color.brand}>
              {x.title}
            </Text>
          </View>
        ) : null
      }
      actions={
        <MapButton
          icon={SearchIcon}
          label={searching ? t('Close search') : t('Search for a stop to add')}
          active={searching}
          onPress={() => {
            setNote(null);
            setSearching((s) => !s);
          }}
        />
      }
      notice={offline ? <MapOfflineNote /> : null}
      map={
        <WanderingMap
          experience="atlas"
          accessibilityLabel={x ? t('Map of {title}', { title: x.title }) : t('Expedition map')}
          waypoints={waypoints}
          routes={routes}
          fit={fit}
          onLongPress={addAt}
          onPress={() => setSearching(false)}
          onSelectWaypoint={(w) =>
            router.push({ pathname: '/place/[id]', params: { id: w.key.replace('stop-', '') } })
          }
          onViewportChange={(v: MapViewport) => {
            center.current = v.center;
          }}
        />
      }
      footer={
        q.status !== 'ready' ? null : !x ? (
          <MapCard title={t('This expedition isn’t here')}>
            <Button label={t('Back')} variant="secondary" onPress={close} />
          </MapCard>
        ) : (
          <MapCard
            title={
              note?.text ??
              (stops.length ? tn(stops.length, '{count} stop', '{count} stops') : t('No stops yet'))
            }
            subtitle={[
              progress,
              legs.length
                ? tn(legs.length, '{count} booked leg drawn', '{count} booked legs drawn')
                : null,
              t('Hold the map, or search, to add a stop.'),
            ]
              .filter(Boolean)
              .join(' · ')}
            onClose={note ? () => setNote(null) : undefined}
          >
            {stops.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
                accessibilityLabel={t('Stops')}
              >
                {stops.map((p, i) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="button"
                    accessibilityLabel={t('Stop {number}: {name}. Open', {
                      number: i + 1,
                      name: p.name,
                    })}
                    onPress={() => router.push({ pathname: '/place/[id]', params: { id: p.id } })}
                    style={styles.chip}
                  >
                    <Text variant="caption">
                      {i + 1} {p.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </MapCard>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  titleChip: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  chips: { gap: theme.space.sm },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.palette.parchment[100],
  },
});
