import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { mapPalette } from '@wandering/design-tokens';
import { describe, expect, it } from 'vitest';
import { openFreeMapSource, resolveMapProvider } from './mapProviders';
import { buildMapStyle, type MapExperience } from './mapStyle';

const experiences: MapExperience[] = ['atlas', 'social'];

describe('map styles', () => {
  it.each(experiences)('%s is a valid MapLibre style', (e) => {
    const style = buildMapStyle(e, mapPalette[e], openFreeMapSource);
    expect(validateStyleMin(style as never)).toEqual([]);
  });

  it.each(experiences)('%s uses only fonts the glyph server has', (e) => {
    const style = buildMapStyle(e, mapPalette[e], openFreeMapSource);
    const available = new Set(Object.values(openFreeMapSource.fonts));
    for (const layer of style.layers) {
      const fonts = (layer.layout as { 'text-font'?: string[] } | undefined)?.['text-font'] ?? [];
      for (const f of fonts) expect(available).toContain(f);
    }
  });

  it('draws no points of interest, so the map stays calm', () => {
    for (const e of experiences) {
      const style = buildMapStyle(e, mapPalette[e], openFreeMapSource);
      expect(style.layers.some((l) => l['source-layer'] === 'poi')).toBe(false);
    }
  });

  it('the two experiences look different', () => {
    const atlas = buildMapStyle('atlas', mapPalette.atlas, openFreeMapSource);
    const social = buildMapStyle('social', mapPalette.social, openFreeMapSource);
    expect(atlas.layers[0]!.paint).not.toEqual(social.layers[0]!.paint);
  });

  it('carries attribution on the source', () => {
    const style = buildMapStyle('atlas', mapPalette.atlas, openFreeMapSource);
    expect(JSON.stringify(style.sources)).toContain('OpenStreetMap');
  });
});

describe('map provider selection', () => {
  it('defaults to OpenFreeMap, which needs no key', () => {
    const r = resolveMapProvider({}, mapPalette);
    expect(r.ok && r.provider.id).toBe('openfreemap');
  });

  it('reports a missing MapTiler key instead of showing a broken map', () => {
    const r = resolveMapProvider({ provider: 'maptiler' }, mapPalette);
    expect(r).toEqual({ ok: false, message: 'MapTiler is selected but no MapTiler key is set.' });
  });

  it('puts the MapTiler key only in request URLs', () => {
    const r = resolveMapProvider({ provider: 'MapTiler', mapTilerKey: 'k&y' }, mapPalette);
    if (!r.ok) throw new Error(r.message);
    const style = r.provider.styleFor('social') as ReturnType<typeof buildMapStyle>;
    expect(style.glyphs).toContain('key=k%26y');
    expect(r.provider.attribution).not.toContain('k&y');
  });

  it('rejects unknown providers', () => {
    expect(resolveMapProvider({ provider: 'osm' }, mapPalette).ok).toBe(false);
  });
});
