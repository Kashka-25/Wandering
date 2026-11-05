import { buildMapStyle, type MapColors, type MapExperience, type TileSource } from './mapStyle';
import type { MapProvider } from './providers';

const OSM = '© OpenStreetMap contributors';

/**
 * OpenFreeMap: free public vector tiles with no API key, no account, no cookies and no
 * request limits. It can also be self-hosted later, which suits growth (ADR 0004).
 */
export const openFreeMapSource: TileSource = {
  tileJsonUrl: 'https://tiles.openfreemap.org/planet',
  glyphsUrl: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  fonts: { regular: 'Noto Sans Regular', bold: 'Noto Sans Bold', italic: 'Noto Sans Italic' },
  attribution: `OpenFreeMap ${OSM}`,
};

/** MapTiler: commercial, needs an API key from the app's environment (never committed). */
export function mapTilerSource(apiKey: string): TileSource {
  const key = encodeURIComponent(apiKey);
  return {
    tileJsonUrl: `https://api.maptiler.com/tiles/v3/tiles.json?key=${key}`,
    glyphsUrl: `https://api.maptiler.com/fonts/{fontstack}/{range}.pbf?key=${key}`,
    fonts: { regular: 'Noto Sans Regular', bold: 'Noto Sans Bold', italic: 'Noto Sans Italic' },
    attribution: `© MapTiler ${OSM}`,
  };
}

export type MapProviderId = 'openfreemap' | 'maptiler';

export type MapProviderConfig =
  { ok: true; provider: MapProvider } | { ok: false; message: string };

/**
 * Chooses the tile provider from configuration. OpenFreeMap is the default because it needs
 * nothing. MapTiler is used only when asked for, and a missing key is reported, not hidden.
 */
export function resolveMapProvider(
  env: { provider?: string; mapTilerKey?: string },
  colors: Record<MapExperience, MapColors>,
): MapProviderConfig {
  const id = (env.provider ?? '').trim().toLowerCase() || 'openfreemap';
  let source: TileSource;
  if (id === 'openfreemap') {
    source = openFreeMapSource;
  } else if (id === 'maptiler') {
    const key = env.mapTilerKey?.trim();
    if (!key) return { ok: false, message: 'MapTiler is selected but no MapTiler key is set.' };
    source = mapTilerSource(key);
  } else {
    return { ok: false, message: `Unknown map provider "${id}".` };
  }
  return {
    ok: true,
    provider: {
      id,
      attribution: source.attribution,
      styleFor: (experience) => buildMapStyle(experience, colors[experience], source),
    },
  };
}
