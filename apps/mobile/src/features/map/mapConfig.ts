import { mapPalette } from '@wandering/design-tokens';
import { resolveMapProvider, type MapExperience, type MapStyle } from '@wandering/geo';

/**
 * Map provider chosen at build time (ADR 0004). OpenFreeMap needs nothing; to use MapTiler set
 * EXPO_PUBLIC_MAP_PROVIDER=maptiler and EXPO_PUBLIC_MAPTILER_KEY in .env.local.
 * Expo inlines EXPO_PUBLIC_* values, so they must be read by their full names.
 */
export const mapConfig = resolveMapProvider(
  {
    provider: process.env.EXPO_PUBLIC_MAP_PROVIDER,
    mapTilerKey: process.env.EXPO_PUBLIC_MAPTILER_KEY,
  },
  mapPalette,
);

const styles = new Map<MapExperience, MapStyle>();

/** The built style for one experience, created once and reused. */
export function mapStyleFor(experience: MapExperience): MapStyle | null {
  if (!mapConfig.ok) return null;
  let style = styles.get(experience);
  if (!style) {
    style = mapConfig.provider.styleFor(experience) as MapStyle;
    styles.set(experience, style);
  }
  return style;
}

/** A whole-world first view. The app never asks for location just to centre a map. */
export const WORLD_VIEW = { center: [12, 30] as [number, number], zoom: 1.3 };
