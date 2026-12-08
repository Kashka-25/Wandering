import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, View } from 'react-native';
import { nearestCopy, viewportCenterLng } from '@/features/destinations/clusters';
import { mapConfig, mapStyleFor, WORLD_VIEW } from './mapConfig';
import { SHOW_NAMES_FROM_ZOOM, useMapItems, WORLD_BOUNDS, type Viewport } from './mapItems';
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
} from './routeLines';
import type { WanderingMapProps } from './WanderingMap';
import { publicUrl } from '@/lib/publicUrl';
import { t } from '@/i18n';

// Metro does not bundle web workers, so the worker is served from public/ (scripts/copy-web-assets.mjs).
// The URL must be absolute: MapLibre resolves relative ones against its own module URL, which Metro rewrites.
if (typeof window !== 'undefined') {
  maplibregl.setWorkerUrl(publicUrl('maplibre-gl-worker.mjs'));
}

function readViewport(map: maplibregl.Map): Viewport {
  const b = map.getBounds();
  return { bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], zoom: map.getZoom() };
}

/** Web map for the browser preview, using maplibre-gl with the same style and markers as the phone. */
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
  const items = useMapItems(pins, viewport);
  const drawn = useDrawnRoutes(routes);
  const ink = useInkFraction(inkKey);
  const lines = useMemo(() => routeFeatures(drawn, ink), [drawn, ink]);

  // Callbacks change on every render; the map listeners read the latest ones through a ref.
  const handlers = useRef({ onLongPress, onPress, onViewportChange, onGestureStart, onGestureEnd });
  useEffect(() => {
    handlers.current = { onLongPress, onPress, onViewportChange, onGestureStart, onGestureEnd };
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
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-left');
    // Zoom buttons sit under the profile photo, clear of the round map buttons on the right.
    const topLeft = container.current.querySelector<HTMLElement>('.maplibregl-ctrl-top-left');
    if (topLeft) topLeft.style.top = '72px';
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
    // A move with an originalEvent came from a finger or mouse, not from flyTo.
    let gesture = false;
    map.on('movestart', (e) => {
      if (!(e as { originalEvent?: unknown }).originalEvent || gesture) return;
      gesture = true;
      handlers.current.onGestureStart?.();
    });
    map.on('moveend', () => {
      if (!gesture) return;
      gesture = false;
      handlers.current.onGestureEnd?.();
    });
    // Right-click on a desktop, long-press on a touch screen (browsers send both as contextmenu).
    map.on('contextmenu', (e) =>
      handlers.current.onLongPress?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }),
    );
    // A tap on the map itself (markers are separate elements and don't reach here).
    map.on('click', (e) => {
      if ((e.originalEvent.target as HTMLElement | null)?.closest?.('button')) return;
      handlers.current.onPress?.();
    });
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

  useEffect(() => {
    if (fit)
      mapRef.current?.fitBounds(fit.bounds, {
        padding: fit.padding ?? { top: 64, right: 48, bottom: 64, left: 48 },
        duration: 800,
      });
  }, [fit, mapGeneration]);

  // Route lines: one GeoJSON source with a casing and two ink layers (solid, and dashed for flights).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData(lines);
        return;
      }
      map.addSource(ROUTE_SOURCE_ID, { type: 'geojson', data: lines });
      for (const layer of [routeLayers.casing, routeLayers.solid, routeLayers.dashed]) {
        map.addLayer({ ...layer, type: 'line', source: ROUTE_SOURCE_ID });
      }
    };
    if (map.isStyleLoaded()) apply();
    else map.once('load', apply);
  }, [lines, mapGeneration]);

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
    const keep = new Set([
      ...items.map((i) => i.key),
      ...(waypoints ?? []).map((w) => w.key),
      ...(people ?? []).map((p) => p.key),
    ]);
    markers.current.forEach(({ marker }, key) => {
      if (!keep.has(key)) {
        marker.remove();
        markers.current.delete(key);
      } else if (!marker.getElement().isConnected) {
        marker.addTo(map);
      }
    });
  }, [items, waypoints, people, mapGeneration]);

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
          item.kind === 'pin' ? (
            <button
              type="button"
              aria-label={pinLabel(item.pin)}
              onClick={() => onSelectPin?.(item.pin)}
              style={buttonReset}
            >
              <PinMarkerView pin={item.pin} showName={viewport.zoom >= SHOW_NAMES_FROM_ZOOM} />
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
      {(people ?? []).map((p) =>
        createPortal(
          <button
            type="button"
            aria-label={p.label}
            onClick={() => onSelectPerson?.(p)}
            style={buttonReset}
          >
            {p.marker}
          </button>,
          elementFor(p.key, [nearestCopy(p.lng, viewportCenterLng(viewport.bounds)), p.lat]),
          p.key,
        ),
      )}
      {(waypoints ?? []).map((w) =>
        createPortal(
          <button
            type="button"
            aria-label={waypointLabel(w.number, w.label)}
            onClick={() => onSelectWaypoint?.(w)}
            style={buttonReset}
          >
            <WaypointMarkerView number={w.number} />
          </button>,
          elementFor(w.key, [nearestCopy(w.lng, viewportCenterLng(viewport.bounds)), w.lat]),
          w.key,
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
