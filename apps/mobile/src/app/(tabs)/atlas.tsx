import { DESTINATION_STATUSES, type DestinationStatus } from '@wandering/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import {
  ANGLE_NAMES,
  BODY_NAMES,
  INTERPRETATIONS,
  type Angle,
  type CelestialBody,
} from '@wandering/celestial';
import { useLocalQuery } from '@/data/useLocalQuery';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import { AskBar } from '@/features/celestial/AskBar';
import { CelestialLayers } from '@/features/celestial/CelestialLayers';
import { useMembership } from '@/features/celestial/membership';
import { overlayFor, type CelestialView } from '@/features/celestial/celestialMap';
import { useDestinations } from '@/features/destinations/useDestinations';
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
import { SharingLocationPill } from '@/features/social/SharingLocationPill';
import { placeRefFor, type PlaceResult, zoomFor } from '@/features/search/searchApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { GlobeIcon, LayersIcon, LocateIcon, PlusIcon, SearchIcon, StarIcon } from '@/ui/icons';
import { MapButton } from '@/ui/MapButton';
import { MapCard } from '@/ui/MapCard';
import { MapScreen } from '@/ui/MapScreen';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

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
 * The immersive Atlas (ADR 0019): the map fills the screen. Four round buttons (search, layers,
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
  const [panel, setPanel] = useState<Panel>('none');
  const [adding, setAdding] = useState(false);
  const [found, setFound] = useState<PlaceResult | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // A celestial line tapped on the map: its brief meaning in a card (30 Nov 2026).
  const [lineInfo, setLineInfo] = useState<{ body: CelestialBody; angle: Angle } | null>(null);
  const [focus, setFocus] = useState<MapFocus | undefined>(undefined);
  const [hidden, setHidden] = useState<ReadonlySet<DestinationStatus>>(new Set());
  const [showLines, setShowLines] = useState(true);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [locateNote, setLocateNote] = useState<string | null>(null);
  const [holdHint, holdHintDone] = useOnceHint('atlas-hold');
  // Celestial Atlas (in development): the saved birth chart, which lines to draw, and planets hidden.
  const celestialAvailable = celestialEnabled();
  const { access: celestialAccess } = useMembership();
  const celestialOn = celestialAvailable && celestialAccess?.member === true;
  const birth = useLocalQuery(
    async (d) => (celestialOn ? await d.birthCharts.mine() : null),
    [celestialOn],
  );
  const [celestialView, setCelestialView] = useState<CelestialView>('simple');
  // The view to come back to when the star button turns the lines on again.
  const lastCelestialView = useRef<Exclude<CelestialView, 'off'>>('simple');
  useEffect(() => {
    if (celestialView !== 'off') lastCelestialView.current = celestialView;
  }, [celestialView]);
  const [hiddenBodies, setHiddenBodies] = useState<ReadonlySet<CelestialBody>>(new Set());
  const chart = birth.status === 'ready' ? birth.data : null;
  const celestialReady = celestialOn && !!chart?.utcInstant;
  const openReading = (name: string, at: { lat: number; lng: number }, placeId?: string) => {
    setSelected(null);
    setFound(null);
    router.push({
      pathname: '/celestial/report',
      params: { lat: String(at.lat), lng: String(at.lng), name, ...(placeId ? { placeId } : {}) },
    });
  };
  const celestial = useMemo(
    () => (celestialOn ? overlayFor(chart, celestialView, hiddenBodies) : null),
    [celestialOn, chart, celestialView, hiddenBodies],
  );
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
              label: 'You are here',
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
    setLineInfo(null);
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
    <MapCard title="Move the map so the crosshair is on the place.">
      <View style={styles.buttons}>
        <View style={styles.grow}>
          <Button label="Cancel" variant="secondary" onPress={() => setAdding(false)} />
        </View>
        <View style={styles.grow}>
          <Button label="Place it here" onPress={() => addAt(center.current)} />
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
        <Button label="Add to my atlas" onPress={() => addFound(found)} />
      ) : null}
      {celestialReady ? (
        <Button
          label="Celestial reading"
          variant="secondary"
          onPress={() => openReading(found.name, found.location)}
        />
      ) : null}
    </MapCard>
  ) : lineInfo ? (
    <MapCard
      title={`${BODY_NAMES[lineInfo.body]} ${lineInfo.angle} · ${ANGLE_NAMES[lineInfo.angle]}`}
      subtitle={INTERPRETATIONS[lineInfo.body][lineInfo.angle].summary}
      onClose={() => setLineInfo(null)}
      testID="line-card"
    >
      <Text variant="bodySm" color={theme.color.textSecondary} style={styles.invitation}>
        {INTERPRETATIONS[lineInfo.body][lineInfo.angle].invitation}
      </Text>
      <View style={styles.buttons}>
        <View style={styles.grow}>
          <Button
            label="What it means"
            variant="secondary"
            size="compact"
            onPress={() => {
              const body = lineInfo.body;
              setLineInfo(null);
              router.push({ pathname: '/celestial/lines', params: { planet: body } });
            }}
          />
        </View>
        <View style={styles.grow}>
          <Button
            label="Ask about it"
            variant="ghost"
            size="compact"
            onPress={() => {
              const name = `${BODY_NAMES[lineInfo.body]} ${lineInfo.angle}`;
              setLineInfo(null);
              router.push({
                pathname: '/celestial/ask-map',
                params: { q: `What might my ${name} line bring up for me?` },
              });
            }}
          />
        </View>
      </View>
    </MapCard>
  ) : place ? (
    <MapCard
      title={place.name}
      subtitle={
        <View style={styles.statusRow}>
          <StatusMarker status={place.status} size={16} />
          <Text variant="bodySm" color={theme.color.textSecondary} numberOfLines={1}>
            {[theme.status[place.status].label, place.intention].filter(Boolean).join(' · ')}
          </Text>
        </View>
      }
      onClose={() => setSelected(null)}
      testID="place-peek"
    >
      <Button
        label="Open place"
        variant="secondary"
        onPress={() => {
          setSelected(null);
          router.push({ pathname: '/place/[id]', params: { id: place.id } });
        }}
      />
      {celestialReady ? (
        <Button
          label="Celestial reading"
          variant="ghost"
          onPress={() => openReading(place.name, place.location, place.id)}
        />
      ) : null}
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
    >
      {celestialAvailable ? (
        <CelestialLayers
          status={
            !celestialOn
              ? 'not-member'
              : !chart
                ? 'no-chart'
                : chart.utcInstant
                  ? 'ready'
                  : 'no-time'
          }
          view={celestialView}
          onView={setCelestialView}
          hidden={hiddenBodies}
          onToggleBody={(b) =>
            setHiddenBodies((h) => {
              const next = new Set(h);
              if (!next.delete(b)) next.add(b);
              return next;
            })
          }
          onAddDetails={() => {
            setPanel('none');
            router.push(celestialOn ? '/celestial/birth' : '/celestial');
          }}
          onAsk={() => {
            setPanel('none');
            router.push('/celestial/ask-map');
          }}
          onGuide={() => {
            setPanel('none');
            router.push('/celestial/lines');
          }}
        />
      ) : null}
    </LayersCard>
  ) : locateNote ? (
    <MapCard title={locateNote} onClose={() => setLocateNote(null)} />
  ) : places.status === 'unavailable' ? (
    <MapCard title={places.message} />
  ) : celestialReady && celestialView !== 'off' ? (
    // While your lines are drawn, ask about them right here (Cassidy, 29 Nov 2026).
    <AskBar onAsk={(q) => router.push({ pathname: '/celestial/ask-map', params: { q } })} />
  ) : holdHint || empty ? (
    <View style={styles.hint} accessibilityRole="text">
      <Text variant="bodySm" color={theme.color.textOnParchment} style={styles.grow}>
        {empty
          ? 'Your atlas is waiting. Hold anywhere on the map to mark a place you dream of, plan or have been.'
          : 'Hold anywhere on the map to save a place.'}
      </Text>
      {!empty ? (
        <Button label="Got it" size="compact" variant="ghost" onPress={holdHintDone} />
      ) : null}
    </View>
  ) : null;

  return (
    <MapScreen
      title="Atlas"
      expression="atlas"
      inTabs
      corner={<ProfileCorner />}
      top={
        panel === 'search' ? (
          <PlaceSearch near={() => center.current} onChoose={showResult} autoFocus />
        ) : (
          // While sharing, the same small pill as on the Social map (27 Nov 2026).
          <SharingLocationPill />
        )
      }
      actions={
        <>
          <MapButton
            icon={SearchIcon}
            label={panel === 'search' ? 'Close search' : 'Search places'}
            active={panel === 'search'}
            onPress={() => {
              const open = panel !== 'search';
              closeAll();
              if (open) setPanel('search');
            }}
          />
          <MapButton
            icon={LayersIcon}
            label="What the map shows"
            hint="Show or hide places by status, and routes"
            active={panel === 'layers'}
            onPress={() => {
              const open = panel !== 'layers';
              closeAll();
              if (open) setPanel('layers');
            }}
          />
          <MapButton
            icon={LocateIcon}
            label="Show where I am"
            hint="Asks for your location once, to centre the map on you"
            onPress={() => void findMe()}
          />
          <MapButton
            icon={PlusIcon}
            label="Add a place"
            hint="Choose a spot by moving the map under a crosshair"
            active={adding}
            onPress={() => {
              closeAll();
              setAdding(true);
            }}
          />
          <MapButton
            icon={GlobeIcon}
            label="See the whole world"
            hint="Zooms out to show the whole map at once"
            onPress={() => {
              closeAll();
              flyTo(
                { lat: WORLD_VIEW.center[1], lng: WORLD_VIEW.center[0] },
                WORLD_VIEW.zoom,
                'world',
              );
            }}
          />
          {celestialOn ? (
            // One tap to show or hide your celestial lines (tester feedback, 30 Nov 2026).
            <MapButton
              icon={StarIcon}
              label={
                celestialReady && celestialView !== 'off'
                  ? 'Hide celestial lines'
                  : 'Show celestial lines'
              }
              active={celestialReady && celestialView !== 'off'}
              onPress={() => {
                if (!celestialReady) {
                  router.push('/celestial/birth');
                  return;
                }
                setCelestialView((v) => (v === 'off' ? lastCelestialView.current : 'off'));
              }}
              testID="celestial-toggle"
            />
          ) : null}
        </>
      }
      notice={offline ? <MapOfflineNote /> : null}
      map={
        <View style={styles.fill}>
          <WanderingMap
            experience="atlas"
            accessibilityLabel="Your atlas map"
            pins={pins}
            onSelectPin={(pin) => {
              closeAll();
              setSelected(pin.id);
              flyTo(pin.location, Math.max(zoom.current, 9), pin.id);
            }}
            onLongPress={addAt}
            onSelectCelestialLine={(line) => {
              closeAll();
              setLineInfo(line);
            }}
            onPress={() => (adding ? undefined : closeAll())}
            focus={focus}
            routes={showLines ? lines : undefined}
            celestial={celestial}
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
  invitation: { fontStyle: 'italic' },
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
