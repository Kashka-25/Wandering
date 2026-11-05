import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { mapConfig, mapStyleFor, WORLD_VIEW } from './mapConfig';
import { MapUnavailable } from './MapStatus';
import type { WanderingMapProps } from './WanderingMap';

// Metro does not bundle web workers, so the worker is served from public/ (scripts/copy-map-worker.mjs).
// The URL must be absolute: MapLibre resolves relative ones against its own module URL, which Metro rewrites.
if (typeof window !== 'undefined') {
  maplibregl.setWorkerUrl(new URL('/maplibre-gl-worker.mjs', window.location.origin).href);
}

/** Web map for the browser preview, using maplibre-gl with the same style as the phone. */
export function WanderingMap({ experience, accessibilityLabel }: WanderingMapProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const style = mapStyleFor(experience);

  useEffect(() => {
    if (!container.current || !style || failed) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: style as maplibregl.StyleSpecification,
      center: WORLD_VIEW.center,
      zoom: WORLD_VIEW.zoom,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    // Keep the zoom buttons clear of the floating header.
    const topRight = container.current.querySelector<HTMLElement>('.maplibregl-ctrl-top-right');
    if (topRight) topRight.style.top = '140px';
    let loaded = false;
    map.on('load', () => {
      loaded = true;
    });
    // Only a failure before the first draw counts: later tile misses (e.g. offline) leave the map usable.
    map.on('error', () => {
      if (!loaded) setFailed(true);
    });
    return () => map.remove();
  }, [style, failed, attempt]);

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
    <View style={styles.fill} accessibilityLabel={accessibilityLabel} role="img">
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
