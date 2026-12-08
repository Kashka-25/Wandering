import { DESTINATION_STATUSES, type DestinationStatus } from '@wandering/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import { useDestinations } from '@/features/destinations/useDestinations';
import { useImmersive } from '@/features/map/immersive';
import { LayersCard } from '@/features/map/LayersCard';
import { locateMe } from '@/features/map/locateMe';
import type { MapPin, MapViewport } from '@/features/map/mapItems';
import { WORLD_VIEW } from '@/features/map/mapConfig';
import { MapOfflineNote } from '@/features/map/MapStatus';
import { ProfileCorner } from '@/features/map/ProfileCorner';
import type { MapRoute } from '@/features/map/routeLines';
import { useOnceHint } from '@/features/map/useOnceHint';
import { WanderingMap, type MapFocus, type MapPerson } from '@/features/map/WanderingMap';
import { PlaceSearch } from '@/features/search/PlaceSearch';
import { placeRefFor, type PlaceResult, zoomFor } from '@/features/search/searchApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { LayersIcon, LocateIcon, PlusIcon, SearchIcon } from '@/ui/icons';
import { MapButton } from '@/ui/MapButton';
import { MapCard } from '@/ui/MapCard';
import { MapScreen } from '@/ui/MapScreen';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { statusLabel } from '@/ui/statusLabel';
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

type Panel = 'none' | 'search' | 'layers';

/**
 * The immersive Atlas (ADR 0022): the map fills the screen. Four round buttons (search, layers,
 * find me, add) replace the header and panels; tapping a marker opens a small card instead of
 * leaving the map; holding the map saves a place there.
 */
export default function AtlasScreen() {
  const offline = useIsOffline();
  const router = useRouter();
  const params = useLocalSearchParams<{ add?: string }>();
  const places = useDestinations();
  const savedRoutes = useLocalQuery(
    async (d) => ({ routes: await d.routes.list(), journeys: await d.journeys.list() }),
    [],
  );
  const { startMoving, stopMoving } = useImmersive();
  const [panel, setPanel] = useState<Panel>('none');
  const [adding, setAdding] = useState(false);
  const [found, setFound] = useState<PlaceResult | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<MapFocus | undefined>(undefined);
  const [hidden, setHidden] = useState<ReadonlySet<DestinationStatus>>(new Set());
  const [showLines, setShowLines] = useState(true);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [locateNote, setLocateNote] = useState<string | null>(null);
  const [holdHint, holdHintDone] = useOnceHint('atlas-hold');
  const center = useRef({ lat: WORLD_VIEW.center[1], lng: WORLD_VIEW.center[0] });
  const zoom = useRef(WORLD_VIEW.zoom);

  // "Save a place" from the Compass opens the Atlas ready to choose a spot.
  useEffect(() => {
    if (params.add === '1') {
      closeAll();
      setAdding(true);
      router.setParams({ add: undefined });
    }
  }, [params.add, router]);

  const all = places.status === 'ready' ? places.destinations : undefined;
  const lines = useMemo<MapRoute[]>(
    () =>
      savedRoutes.status === 'ready'
        ? [
            // Planned routes in ink and recorded journeys in terracotta (PRODUCT_SPEC D-1).
            ...savedRoutes.data.routes.map((r) => ({
              id: r.id,
              points: r.waypoints,
              travelMode: r.travelMode,
            })),
            ...savedRoutes.data.journeys.map((j) => ({
              id: j.id,
              points: j.path,
              travelMode: j.travelMode,
              kind: 'journey' as const,
            })),
          ]
        : [],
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
  const counts = useMemo(() => {
    const c = Object.fromEntries(DESTINATION_STATUSES.map((s) => [s, 0])) as Record<
      DestinationStatus,
      number
    >;
    for (const d of all ?? []) c[d.status] += 1;
    return c;
  }, [all]);
  const people = useMemo<MapPerson[]>(
    () =>
      me
        ? [
            {
              key: 'me',
              ...me,
              label: t('You are here'),
              marker: <View style={styles.meDot} />,
            },
          ]
        : [],
    [me],
  );
  const place = all?.find((d) => d.id === selected) ?? null;
  const empty = places.status === 'ready' && places.destinations.length === 0;

  function closeAll() {
    setPanel('none');
    setFound(null);
    setSelected(null);
    setLocateNote(null);
  }

  // Back closes whatever card is open before it leaves the Atlas.
  const somethingOpen = adding || panel !== 'none' || !!found || !!selected || !!locateNote;
  useEffect(() => {
    if (!somethingOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setAdding(false);
      closeAll();
      return true;
    });
    return () => sub.remove();
  }, [somethingOpen]);

  const toggle = (s: DestinationStatus) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  const flyTo = (at: { lat: number; lng: number }, z: number, key: string) =>
    setFocus({ key: `${key}-${Date.now()}`, ...at, zoom: z });

  const showResult = (r: PlaceResult) => {
    closeAll();
    setFound(r);
    flyTo(r.location, zoomFor(r), r.placeRef);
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

  const addAt = (at: { lat: number; lng: number }) => {
    setAdding(false);
    closeAll();
    holdHintDone();
    router.push({
      pathname: '/place/new',
      params: { lat: at.lat.toFixed(6), lng: at.lng.toFixed(6) },
    });
  };

  const findMe = async () => {
    closeAll();
    const r = await locateMe();
    if ('error' in r) return setLocateNote(r.error);
    setMe(r);
    flyTo(r, Math.max(zoom.current, 12), 'me');
  };

  const footer = adding ? (
    <MapCard title={t('Move the map so the crosshair is on the place.')}>
      <View style={styles.buttons}>
        <View style={styles.grow}>
          <Button label={t('Cancel')} variant="secondary" onPress={() => setAdding(false)} />
        </View>
        <View style={styles.grow}>
          <Button label={t('Place it here')} onPress={() => addAt(center.current)} />
        </View>
      </View>
    </MapCard>
  ) : found ? (
    <MapCard
      title={found.name}
      subtitle={found.context || undefined}
      onClose={() => setFound(null)}
    >
      {places.status === 'ready' ? (
        <Button label={t('Add to my atlas')} onPress={() => addFound(found)} />
      ) : null}
    </MapCard>
  ) : place ? (
    <MapCard
      title={place.name}
      subtitle={
        <View style={styles.statusRow}>
          <StatusMarker status={place.status} size={16} />
          <Text variant="bodySm" color={theme.color.textSecondary} numberOfLines={1}>
            {[statusLabel(place.status), place.intention].filter(Boolean).join(' · ')}
          </Text>
        </View>
      }
      onClose={() => setSelected(null)}
      testID="place-peek"
    >
      <Button
        label={t('Open place')}
        variant="secondary"
        onPress={() => {
          setSelected(null);
          router.push({ pathname: '/place/[id]', params: { id: place.id } });
        }}
      />
    </MapCard>
  ) : panel === 'layers' && all ? (
    <LayersCard
      counts={counts}
      hidden={hidden}
      onToggle={toggle}
      showLines={showLines}
      lineCount={lines.length}
      onToggleLines={() => setShowLines((v) => !v)}
      onClose={() => setPanel('none')}
    />
  ) : locateNote ? (
    <MapCard title={locateNote} onClose={() => setLocateNote(null)} />
  ) : places.status === 'unavailable' ? (
    <MapCard title={places.message} />
  ) : holdHint || empty ? (
    <View style={styles.hint} accessibilityRole="text">
      <Text variant="bodySm" color={theme.color.textOnParchment} style={styles.grow}>
        {empty
          ? t(
              'Your atlas is waiting. Hold anywhere on the map to mark a place you dream of, plan or have been.',
            )
          : t('Hold anywhere on the map to save a place.')}
      </Text>
      {!empty ? (
        <Button label={t('Got it')} size="compact" variant="ghost" onPress={holdHintDone} />
      ) : null}
    </View>
  ) : null;

  return (
    <MapScreen
      title={t('Atlas')}
      expression="atlas"
      inTabs
      corner={<ProfileCorner />}
      top={
        panel === 'search' ? (
          <PlaceSearch near={() => center.current} onChoose={showResult} autoFocus />
        ) : null
      }
      actions={
        <>
          <MapButton
            icon={SearchIcon}
            label={panel === 'search' ? t('Close search') : t('Search places')}
            active={panel === 'search'}
            onPress={() => {
              const open = panel !== 'search';
              closeAll();
              if (open) setPanel('search');
            }}
          />
          <MapButton
            icon={LayersIcon}
            label={t('What the map shows')}
            hint={t('Show or hide places by status, and routes')}
            active={panel === 'layers'}
            onPress={() => {
              const open = panel !== 'layers';
              closeAll();
              if (open) setPanel('layers');
            }}
          />
          <MapButton
            icon={LocateIcon}
            label={t('Show where I am')}
            hint={t('Asks for your location once, to centre the map on you')}
            onPress={() => void findMe()}
          />
          <MapButton
            icon={PlusIcon}
            label={t('Add a place')}
            hint={t('Choose a spot by moving the map under a crosshair')}
            active={adding}
            onPress={() => {
              closeAll();
              setAdding(true);
            }}
          />
        </>
      }
      notice={offline ? <MapOfflineNote /> : null}
      map={
        <View style={styles.fill}>
          <WanderingMap
            experience="atlas"
            accessibilityLabel={t('Your atlas map')}
            pins={pins}
            onSelectPin={(pin) => {
              closeAll();
              setSelected(pin.id);
              flyTo(pin.location, Math.max(zoom.current, 9), pin.id);
            }}
            onLongPress={addAt}
            onPress={() => (adding ? undefined : closeAll())}
            onGestureStart={startMoving}
            onGestureEnd={stopMoving}
            focus={focus}
            routes={showLines ? lines : undefined}
            people={people}
            onViewportChange={(v: MapViewport) => {
              center.current = v.center;
              zoom.current = v.zoom;
            }}
          />
          {adding ? <Crosshair /> : null}
        </View>
      }
      footer={footer}
    />
  );
}

const CROSS = 28;
const styles = StyleSheet.create({
  fill: { flex: 1 },
  buttons: { flexDirection: 'row', gap: theme.space.sm },
  grow: { flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.xs },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingVertical: theme.space.sm,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  meDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 3,
    borderColor: theme.palette.parchment[50],
    backgroundColor: theme.palette.terracotta[600],
  },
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
