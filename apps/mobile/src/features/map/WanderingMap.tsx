import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  ViewAnnotation,
  type CameraRef,
} from '@maplibre/maplibre-react-native';
import type { MapExperience } from '@wandering/geo';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nearestCopy, viewportCenterLng } from '@/features/destinations/clusters';
import {
  CELESTIAL_BANDS_SOURCE,
  CELESTIAL_LINES_SOURCE,
  celestialLayers,
  celestialLineOf,
  type CelestialOverlay,
} from '@/features/celestial/celestialMap';
import type { Angle, CelestialBody } from '@wandering/celestial';
import { theme } from '@/ui/theme';
import { mapConfig, mapStyleFor, WORLD_VIEW } from './mapConfig';
import {
  SHOW_NAMES_FROM_ZOOM,
  useMapItems,
  WORLD_BOUNDS,
  type MapPin,
  type MapViewport,
  type Viewport,
} from './mapItems';
import { MapUnavailable } from './MapStatus';
import {
  ClusterMarkerView,
  clusterLabel,
  PinMarkerView,
  pinLabel,
  WaypointMarkerView,
  waypointLabel,
} from './MarkerViews';
import {
  ROUTE_SOURCE_ID,
  routeFeatures,
  routeLayers,
  useDrawnRoutes,
  useInkFraction,
  type MapRoute,
  type MapWaypoint,
} from './routeLines';
import { t } from '@/i18n';

export interface WanderingMapProps {
  experience: MapExperience;
  accessibilityLabel: string;
  /** Places and Moments to mark. Nearby ones are grouped at low zoom. */
  pins?: readonly MapPin[];
  onSelectPin?: (pin: MapPin) => void;
  /** Long-press on the map (used to add a place there). */
  onLongPress?: (at: { lat: number; lng: number }) => void;
  /** A plain tap on the map (not on a marker): used to go full screen. */
  onPress?: () => void;
  onViewportChange?: (viewport: MapViewport) => void;
  /** A finger started moving the map (not an animated camera move). */
  onGestureStart?: () => void;
  /** The map settled after a finger moved it. */
  onGestureEnd?: () => void;
  /** Move the camera here. A new `key` moves it again, even to the same spot. */
  focus?: MapFocus;
  /** Planned routes to draw as ink lines. */
  routes?: readonly MapRoute[];
  /** Numbered waypoints of the route being edited. */
  waypoints?: readonly MapWaypoint[];
  onSelectWaypoint?: (waypoint: MapWaypoint) => void;
  /** A new value draws the active routes again with the ink-in animation. */
  inkKey?: string;
  /** Fit the camera around these bounds. A new `key` fits again. */
  fit?: MapFit;
  /** Friends sharing their location with you (social map). */
  people?: readonly MapPerson[];
  onSelectPerson?: (person: MapPerson) => void;
  /** Celestial Atlas lines (and bands for a time window), drawn under routes. */
  celestial?: CelestialOverlay | null;
  /** A celestial line was tapped (or clicked, on the web): say what it means. */
  onSelectCelestialLine?: (
    line: { body: CelestialBody; angle: Angle },
    at: { lat: number; lng: number },
  ) => void;
}

/** A friend on the social map: their avatar, ringed by how fresh their position is. */
export interface MapPerson {
  key: string;
  lat: number;
  lng: number;
  /** What a screen reader says, e.g. "Bea, 2 minutes ago". */
  label: string;
  marker: ReactNode;
}

export interface MapFit {
  key: string;
  bounds: [west: number, south: number, east: number, north: number];
  /** Room to keep clear around the fitted area, e.g. above a card at the bottom. */
  padding?: { top: number; right: number; bottom: number; left: number };
}

export const DEFAULT_FIT_PADDING = { top: 64, right: 48, bottom: 64, left: 48 };

export interface MapFocus {
  key: string;
  lat: number;
  lng: number;
  zoom: number;
}

/**
 * Native map (MapLibre). Tiles the user has viewed are kept in MapLibre's on-device cache,
 * so places already opened still draw offline. Attribution stays visible, as the tile
 * licences require.
 */
export function WanderingMap({
  experience,
  accessibilityLabel,
  pins,
  onSelectPin,
  onLongPress,
  onPress,
  onViewportChange,
  onGestureStart,
  onGestureEnd,
  focus,
  routes,
  waypoints,
  onSelectWaypoint,
  inkKey,
  fit,
  people,
  onSelectPerson,
  celestial,
  onSelectCelestialLine,
}: WanderingMapProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [viewport, setViewport] = useState<Viewport>({
    bounds: WORLD_BOUNDS,
    zoom: WORLD_VIEW.zoom,
  });
  const camera = useRef<CameraRef>(null);
  const gesture = useRef(false);
  const insets = useSafeAreaInsets();
  const style = mapStyleFor(experience);
  const items = useMapItems(pins, viewport);
  const drawn = useDrawnRoutes(routes);
  const ink = useInkFraction(inkKey);
  const lines = useMemo(() => routeFeatures(drawn, ink), [drawn, ink]);

  // Camera moves asked for before the map has loaded are ignored by MapLibre, so they wait for it.
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (focus && loaded)
      camera.current?.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom, duration: 1200 });
  }, [focus, loaded]);

  useEffect(() => {
    if (fit && loaded)
      camera.current?.fitBounds(fit.bounds, {
        padding: fit.padding ?? DEFAULT_FIT_PADDING,
        duration: 800,
      });
  }, [fit, loaded]);

  if (!mapConfig.ok || !style) {
    return (
      <MapUnavailable message={mapConfig.ok ? t('The map style is missing.') : mapConfig.message} />
    );
  }
  if (failed) {
    return (
      <MapUnavailable
        message={t('The map tiles couldn’t be reached. Check your connection.')}
        onRetry={() => {
          setFailed(false);
          setLoaded(false);
          setAttempt((a) => a + 1);
        }}
      />
    );
  }
  return (
    <View style={styles.fill} accessibilityLabel={accessibilityLabel}>
      <Map
        key={attempt}
        style={styles.fill}
        mapStyle={style as never}
        attribution
        attributionPosition={{ bottom: 8, right: 8 }}
        logo={false}
        compass
        // Under the profile photo: the right edge belongs to the round map buttons (ADR 0019).
        compassPosition={{ top: insets.top + 64, left: 16 }}
        tintColor={experience === 'atlas' ? theme.color.brand : theme.social.accent}
        onDidFailLoadingMap={() => setFailed(true)}
        onDidFinishLoadingMap={() => setLoaded(true)}
        onLongPress={(e) => {
          const [lng, lat] = e.nativeEvent.lngLat;
          onLongPress?.({ lat, lng });
        }}
        onPress={() => onPress?.()}
        onRegionWillChange={(e) => {
          if (!e.nativeEvent.userInteraction || gesture.current) return;
          gesture.current = true;
          onGestureStart?.();
        }}
        onRegionDidChange={(e) => {
          const v = e.nativeEvent;
          if (gesture.current) {
            gesture.current = false;
            onGestureEnd?.();
          }
          setViewport({ bounds: v.bounds, zoom: v.zoom });
          onViewportChange?.({
            bounds: v.bounds,
            zoom: v.zoom,
            center: { lng: v.center[0], lat: v.center[1] },
          });
        }}
      >
        <Camera ref={camera} initialViewState={WORLD_VIEW} />
        {celestial?.bands ? (
          <GeoJSONSource
            id={CELESTIAL_BANDS_SOURCE}
            data={celestial.bands as GeoJSON.FeatureCollection}
          >
            <Layer type="line" {...celestialLayers.bands} />
          </GeoJSONSource>
        ) : null}
        {celestial ? (
          <GeoJSONSource
            id={CELESTIAL_LINES_SOURCE}
            data={celestial.lines as GeoJSON.FeatureCollection}
            // A tap within the 44 pt hitbox of a line says what that line means.
            onPress={(e) => {
              const line = celestialLineOf(e.nativeEvent.features[0]?.properties);
              if (!line || !onSelectCelestialLine) return;
              e.stopPropagation();
              const [lng, lat] = e.nativeEvent.lngLat;
              onSelectCelestialLine(line, { lat, lng });
            }}
          >
            <Layer type="line" {...celestialLayers.casing} />
            {celestialLayers.angles.map((l) => (
              <Layer key={l.id} type="line" {...l} />
            ))}
            <Layer type="symbol" {...celestialLayers.labels} />
          </GeoJSONSource>
        ) : null}
        {drawn.length > 0 ? (
          <GeoJSONSource id={ROUTE_SOURCE_ID} data={lines}>
            <Layer type="line" {...routeLayers.casing} />
            <Layer type="line" {...routeLayers.solid} />
            <Layer type="line" {...routeLayers.dashed} />
            <Layer type="line" {...routeLayers.fine} />
          </GeoJSONSource>
        ) : null}
        {(waypoints ?? []).map((w) => (
          <ViewAnnotation
            key={w.key}
            id={w.key}
            lngLat={[nearestCopy(w.lng, viewportCenterLng(viewport.bounds)), w.lat]}
            onPress={() => onSelectWaypoint?.(w)}
          >
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel={waypointLabel(w.number, w.label)}
            >
              <WaypointMarkerView number={w.number} />
            </View>
          </ViewAnnotation>
        ))}
        {(people ?? []).map((p) => (
          <ViewAnnotation
            key={p.key}
            id={p.key}
            lngLat={[nearestCopy(p.lng, viewportCenterLng(viewport.bounds)), p.lat]}
            onPress={() => onSelectPerson?.(p)}
          >
            <View accessible accessibilityRole="button" accessibilityLabel={p.label}>
              {p.marker}
            </View>
          </ViewAnnotation>
        ))}
        {items.map((item) =>
          item.kind === 'pin' ? (
            <ViewAnnotation
              key={item.key}
              id={item.key}
              lngLat={item.lngLat}
              anchor="top"
              onPress={() => onSelectPin?.(item.pin)}
            >
              <View accessible accessibilityRole="button" accessibilityLabel={pinLabel(item.pin)}>
                <PinMarkerView pin={item.pin} showName={viewport.zoom >= SHOW_NAMES_FROM_ZOOM} />
              </View>
            </ViewAnnotation>
          ) : (
            <ViewAnnotation
              key={item.key}
              id={item.key}
              lngLat={item.lngLat}
              onPress={() =>
                camera.current?.easeTo({
                  center: item.lngLat,
                  zoom: item.expansionZoom,
                  duration: 400,
                })
              }
            >
              <View
                accessible
                accessibilityRole="button"
                accessibilityLabel={clusterLabel(item.count)}
              >
                <ClusterMarkerView count={item.count} />
              </View>
            </ViewAnnotation>
          ),
        )}
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
