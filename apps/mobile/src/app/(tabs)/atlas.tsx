import { DESTINATION_STATUSES, type DestinationStatus } from '@wandering/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DeviceSyncStatus } from '@/data/DeviceSyncStatus';
import { useLocalQuery } from '@/data/useLocalQuery';
import { useDestinations } from '@/features/destinations/useDestinations';
import type { MapPin, MapViewport } from '@/features/map/mapItems';
import { WORLD_VIEW } from '@/features/map/mapConfig';
import { MapOfflineNote } from '@/features/map/MapStatus';
import type { MapRoute } from '@/features/map/routeLines';
import { useImmersive } from '@/features/map/immersive';
import { WanderingMap, type MapFocus } from '@/features/map/WanderingMap';
import { PlaceSearch } from '@/features/search/PlaceSearch';
import { placeRefFor, type PlaceResult, zoomFor } from '@/features/search/searchApi';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { MapLegend } from '@/ui/MapLegend';
import { MapScreen } from '@/ui/MapScreen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/** A fixed crosshair in the middle of the map, used to choose where a new place goes. */
function Crosshair() {
  return (
    <View style={styles.crosshairWrap} pointerEvents="none">
      <View style={styles.crosshairH} />
      <View style={styles.crosshairV} />
      <View style={styles.crosshairDot} />
    </View>
  );
}

export default function AtlasScreen() {
  const offline = useIsOffline();
  const router = useRouter();
  const params = useLocalSearchParams<{ add?: string }>();
  const places = useDestinations();
  const savedRoutes = useLocalQuery(
    async (d) => ({ routes: await d.routes.list(), journeys: await d.journeys.list() }),
    [],
  );
  const [adding, setAdding] = useState(false);
  // Tap the map to go full screen; tap again (or Back) for the menus (build note, 9 Nov 2026).
  const { immersive, setImmersive } = useImmersive();
  const [found, setFound] = useState<PlaceResult | null>(null);
  const [focus, setFocus] = useState<MapFocus | undefined>(undefined);
  const [hidden, setHidden] = useState<ReadonlySet<DestinationStatus>>(new Set());
  const center = useRef({ lat: WORLD_VIEW.center[1], lng: WORLD_VIEW.center[0] });

  // "Save a place" from the Compass opens the Atlas ready to choose a spot.
  useEffect(() => {
    if (params.add === '1') {
      setAdding(true);
      router.setParams({ add: undefined });
    }
  }, [params.add, router]);

  const all = places.status === 'ready' ? places.destinations : undefined;
  // Planned routes in ink and recorded journeys in terracotta, under the markers (PRODUCT_SPEC D-1).
  const routes = useMemo<MapRoute[] | undefined>(
    () =>
      savedRoutes.status === 'ready'
        ? [
            ...savedRoutes.data.routes.map((r) => ({
              id: r.id,
              points: r.waypoints,
              travelMode: r.travelMode,
            })),
            // Journeys you recorded, in terracotta (PRODUCT_SPEC D-1).
            ...savedRoutes.data.journeys.map((j) => ({
              id: j.id,
              points: j.path,
              travelMode: j.travelMode,
              kind: 'journey' as const,
            })),
          ]
        : undefined,
    [savedRoutes],
  );
  const pins = useMemo<MapPin[] | undefined>(
    () =>
      all
        ?.filter((d) => !hidden.has(d.status))
        .map((d) => ({
          kind: 'place',
          id: d.id,
          name: d.name,
          location: d.location,
          status: d.status,
        })),
    [all, hidden],
  );
  const toggle = (s: DestinationStatus) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  const showResult = (r: PlaceResult) => {
    setAdding(false);
    setFound(r);
    setFocus({ key: `${r.placeRef}-${Date.now()}`, ...r.location, zoom: zoomFor(r) });
  };

  const addFound = (r: PlaceResult) => {
    setFound(null);
    router.push({
      pathname: '/place/new',
      params: {
        lat: r.location.lat.toFixed(6),
        lng: r.location.lng.toFixed(6),
        name: r.name,
        ref: JSON.stringify(placeRefFor(r)),
      },
    });
  };
  const counts = useMemo(() => {
    const c = Object.fromEntries(DESTINATION_STATUSES.map((s) => [s, 0])) as Record<
      DestinationStatus,
      number
    >;
    for (const d of all ?? []) c[d.status] += 1;
    return c;
  }, [all]);

  const addAt = (at: { lat: number; lng: number }) => {
    setAdding(false);
    router.push({
      pathname: '/place/new',
      params: { lat: at.lat.toFixed(6), lng: at.lng.toFixed(6) },
    });
  };

  const empty = places.status === 'ready' && places.destinations.length === 0;

  return (
    <MapScreen
      expression="atlas"
      eyebrow={t('My Wandering')}
      title={t('Atlas')}
      accessory={<ProfileButton />}
      map={
        <View style={styles.fill}>
          <WanderingMap
            experience="atlas"
            accessibilityLabel={t('Your atlas map')}
            pins={pins}
            onSelectPin={(pin) => router.push({ pathname: '/place/[id]', params: { id: pin.id } })}
            onLongPress={addAt}
            onPress={() => (adding ? undefined : setImmersive(!immersive))}
            focus={focus}
            routes={routes}
            onViewportChange={(v: MapViewport) => {
              center.current = v.center;
            }}
          />
          {adding ? <Crosshair /> : null}
        </View>
      }
      overlay={
        <>
          <PlaceSearch near={() => center.current} onChoose={showResult} />
          <DeviceSyncStatus style={styles.status} />
          {offline ? <MapOfflineNote /> : null}
          <MapLegend
            counts={all ? counts : undefined}
            hidden={hidden}
            onToggle={all ? toggle : undefined}
          />
        </>
      }
      footer={
        adding ? (
          <View style={styles.footer}>
            <Text variant="label">{t('Move the map so the crosshair is on the place.')}</Text>
            <View style={styles.buttons}>
              <View style={styles.grow}>
                <Button label={t('Cancel')} variant="secondary" onPress={() => setAdding(false)} />
              </View>
              <View style={styles.grow}>
                <Button label={t('Place it here')} onPress={() => addAt(center.current)} />
              </View>
            </View>
          </View>
        ) : found ? (
          <View style={styles.footer}>
            <Text variant="h3">{found.name}</Text>
            {found.context ? (
              <Text variant="bodySm" color={theme.color.textSecondary}>
                {found.context}
              </Text>
            ) : null}
            <View style={styles.buttons}>
              <View style={styles.grow}>
                <Button label={t('Close')} variant="secondary" onPress={() => setFound(null)} />
              </View>
              {places.status === 'ready' ? (
                <View style={styles.grow}>
                  <Button label={t('Add to my atlas')} onPress={() => addFound(found)} />
                </View>
              ) : null}
            </View>
          </View>
        ) : places.status === 'unavailable' ? (
          <View style={styles.footer}>
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {places.message}
            </Text>
          </View>
        ) : (
          <View style={styles.footer}>
            {empty ? (
              <Text variant="fieldNote" color={theme.color.textOnParchment}>
                {t(
                  'Your atlas is waiting. Long-press the map, or add a place, to mark somewhere you dream of, plan or have been.',
                )}
              </Text>
            ) : null}
            <Button
              label={t('Add a place')}
              variant={empty ? 'primary' : 'secondary'}
              onPress={() => setAdding(true)}
              accessibilityHint={t('Choose a spot by moving the map under a crosshair')}
            />
          </View>
        )
      }
    />
  );
}

const CROSS = 28;
const styles = StyleSheet.create({
  fill: { flex: 1 },
  status: {
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.palette.parchment[50],
  },
  footer: {
    gap: theme.space.sm,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  buttons: { flexDirection: 'row', gap: theme.space.sm },
  grow: { flex: 1 },
  crosshairWrap: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: CROSS,
    height: CROSS,
    marginLeft: -CROSS / 2,
    marginTop: -CROSS / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crosshairH: {
    position: 'absolute',
    width: CROSS,
    height: 2,
    backgroundColor: theme.palette.terracotta[600],
  },
  crosshairV: {
    position: 'absolute',
    width: 2,
    height: CROSS,
    backgroundColor: theme.palette.terracotta[600],
  },
  crosshairDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: theme.palette.terracotta[600],
    backgroundColor: theme.palette.parchment[50],
  },
});
