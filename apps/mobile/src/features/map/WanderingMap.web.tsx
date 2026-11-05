import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, View } from 'react-native';
import { mapConfig, mapStyleFor, WORLD_VIEW } from './mapConfig';
import { SHOW_NAMES_FROM_ZOOM, useMapItems, WORLD_BOUNDS, type Viewport } from './mapItems';
import { MapUnavailable } from './MapStatus';
import { ClusterMarkerView, clusterLabel, PlaceMarkerView, placeLabel } from './MarkerViews';
import type { WanderingMapProps } from './WanderingMap';

// Metro does not bundle web workers, so the worker is served from public/ (scripts/copy-map-worker.mjs).
// The URL must be absolute: MapLibre resolves relative ones against its own module URL, which Metro rewrites.
if (typeof window !== 'undefined') {
  maplibregl.setWorkerUrl(new URL('/maplibre-gl-worker.mjs', window.location.origin).href);
}

function readViewport(map: maplibregl.Map): Viewport {
  const b = map.getBounds();
  return { bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], zoom: map.getZoom() };
}

/** Web map for the browser preview, using maplibre-gl with the same style and markers as the phone. */
export function WanderingMap({
  experience,
  accessibilityLabel,
  places,
  onSelectPlace,
  onLongPress,
  onViewportChange,
  focus,
}: WanderingMapProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLDivElement }>());
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [mapGeneration, setMapGeneration] = useState(0);
  const [viewport, setViewport] = useState<Viewport>({
    bounds: WORLD_BOUNDS,
    zoom: WORLD_VIEW.zoom,
  });
  const style = mapStyleFor(experience);
  const items = useMapItems(places, viewport);

  // Callbacks change on every render; the map listeners read the latest ones through a ref.
  const handlers = useRef({ onLongPress, onViewportChange });
  useEffect(() => {
    handlers.current = { onLongPress, onViewportChange };
  });

  useEffect(() => {
    if (!container.current || !style || failed) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: style as maplibregl.StyleSpecification,
      center: WORLD_VIEW.center,
      zoom: WORLD_VIEW.zoom,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    setMapGeneration((g) => g + 1);
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    // Keep the zoom buttons clear of the floating header.
    const topRight = container.current.querySelector<HTMLElement>('.maplibregl-ctrl-top-right');
    if (topRight) topRight.style.top = '140px';
    let loaded = false;
    const report = () => {
      const v = readViewport(map);
      setViewport(v);
      const c = map.getCenter();
      handlers.current.onViewportChange?.({ ...v, center: { lat: c.lat, lng: c.lng } });
    };
    map.on('load', () => {
      loaded = true;
      report();
    });
    map.on('moveend', report);
    // Right-click on a desktop, long-press on a touch screen (browsers send both as contextmenu).
    map.on('contextmenu', (e) =>
      handlers.current.onLongPress?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }),
    );
    // Only a failure before the first draw counts: later tile misses (e.g. offline) leave the map usable.
    map.on('error', () => {
      if (!loaded) setFailed(true);
    });
    const placed = markers.current;
    return () => {
      placed.forEach(({ marker }) => marker.remove());
      placed.clear();
      mapRef.current = null;
      map.remove();
    };
  }, [style, failed, attempt]);

  useEffect(() => {
    if (focus)
      mapRef.current?.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom, duration: 1200 });
  }, [focus, mapGeneration]);

  // One DOM element per marker. React renders into it through a portal below.
  const elementFor = (key: string, lngLat: [number, number]) => {
    let entry = markers.current.get(key);
    if (!entry) {
      const el = document.createElement('div');
      entry = {
        el,
        marker: new maplibregl.Marker({ element: el, anchor: 'top' }).setLngLat(lngLat),
      };
      markers.current.set(key, entry);
    } else {
      entry.marker.setLngLat(lngLat);
    }
    return entry.el;
  };

  // Add new markers to the map and remove ones that are no longer shown.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const keep = new Set(items.map((i) => i.key));
    markers.current.forEach(({ marker }, key) => {
      if (!keep.has(key)) {
        marker.remove();
        markers.current.delete(key);
      } else if (!marker.getElement().isConnected) {
        marker.addTo(map);
      }
    });
  }, [items, mapGeneration]);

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
    <View style={styles.fill} accessibilityLabel={accessibilityLabel} role="region">
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
      {items.map((item) =>
        createPortal(
          item.kind === 'place' ? (
            <button
              type="button"
              aria-label={placeLabel(item.destination)}
              onClick={() => onSelectPlace?.(item.destination.id)}
              style={buttonReset}
            >
              <PlaceMarkerView
                destination={item.destination}
                showName={viewport.zoom >= SHOW_NAMES_FROM_ZOOM}
              />
            </button>
          ) : (
            <button
              type="button"
              aria-label={clusterLabel(item.count)}
              onClick={() =>
                mapRef.current?.easeTo({
                  center: item.lngLat,
                  zoom: item.expansionZoom,
                  duration: 400,
                })
              }
              style={buttonReset}
            >
              <ClusterMarkerView count={item.count} />
            </button>
          ),
          elementFor(item.key, item.lngLat),
          item.key,
        ),
      )}
    </View>
  );
}

const buttonReset = {
  background: 'none',
  border: 'none',
  padding: 0,
  cursor: 'pointer',
  minWidth: 44,
  minHeight: 44,
  display: 'flex',
  justifyContent: 'center',
} as const;

const styles = StyleSheet.create({ fill: { flex: 1 } });
