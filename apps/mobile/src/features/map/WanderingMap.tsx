import { Camera, Map, ViewAnnotation, type CameraRef } from '@maplibre/maplibre-react-native';
import type { MapExperience } from '@wandering/geo';
import type { Destination } from '@wandering/local-data';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { theme } from '@/ui/theme';
import { mapConfig, mapStyleFor, WORLD_VIEW } from './mapConfig';
import {
  SHOW_NAMES_FROM_ZOOM,
  useMapItems,
  WORLD_BOUNDS,
  type MapViewport,
  type Viewport,
} from './mapItems';
import { MapUnavailable } from './MapStatus';
import { ClusterMarkerView, clusterLabel, PlaceMarkerView, placeLabel } from './MarkerViews';

export interface WanderingMapProps {
  experience: MapExperience;
  accessibilityLabel: string;
  /** Places to mark. Nearby places are grouped at low zoom. */
  places?: readonly Destination[];
  onSelectPlace?: (id: string) => void;
  /** Long-press on the map (used to add a place there). */
  onLongPress?: (at: { lat: number; lng: number }) => void;
  onViewportChange?: (viewport: MapViewport) => void;
  /** Move the camera here. A new `key` moves it again, even to the same spot. */
  focus?: MapFocus;
}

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
  places,
  onSelectPlace,
  onLongPress,
  onViewportChange,
  focus,
}: WanderingMapProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [viewport, setViewport] = useState<Viewport>({
    bounds: WORLD_BOUNDS,
    zoom: WORLD_VIEW.zoom,
  });
  const camera = useRef<CameraRef>(null);
  const style = mapStyleFor(experience);
  const items = useMapItems(places, viewport);

  useEffect(() => {
    if (focus)
      camera.current?.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom, duration: 1200 });
  }, [focus]);

  if (!mapConfig.ok || !style) {
    return (
      <MapUnavailable message={mapConfig.ok ? 'The map style is missing.' : mapConfig.message} />
    );
  }
  if (failed) {
    return (
      <MapUnavailable
        message="The map tiles couldn’t be reached. Check your connection."
        onRetry={() => {
          setFailed(false);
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
        tintColor={experience === 'atlas' ? theme.color.brand : theme.social.accent}
        onDidFailLoadingMap={() => setFailed(true)}
        onLongPress={(e) => {
          const [lng, lat] = e.nativeEvent.lngLat;
          onLongPress?.({ lat, lng });
        }}
        onRegionDidChange={(e) => {
          const v = e.nativeEvent;
          setViewport({ bounds: v.bounds, zoom: v.zoom });
          onViewportChange?.({
            bounds: v.bounds,
            zoom: v.zoom,
            center: { lng: v.center[0], lat: v.center[1] },
          });
        }}
      >
        <Camera ref={camera} initialViewState={WORLD_VIEW} />
        {items.map((item) =>
          item.kind === 'place' ? (
            <ViewAnnotation
              key={item.key}
              id={item.key}
              lngLat={item.lngLat}
              anchor="top"
              onPress={() => onSelectPlace?.(item.destination.id)}
            >
              <View
                accessible
                accessibilityRole="button"
                accessibilityLabel={placeLabel(item.destination)}
              >
                <PlaceMarkerView
                  destination={item.destination}
                  showName={viewport.zoom >= SHOW_NAMES_FROM_ZOOM}
                />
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
