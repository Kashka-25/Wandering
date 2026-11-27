import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';
import {
  destinationStatus,
  lightTheme,
  mapPalette,
  markerOutline,
  palette,
  planet,
  route,
} from './tokens';

const AA_TEXT = 4.5;
const AA_GRAPHIC = 3;

describe('contrast helper', () => {
  it('matches known WCAG values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 1);
  });
});

describe('text contrast (WCAG 2.2 AA)', () => {
  const pairs: [string, string, string][] = [
    ['primary text on background', lightTheme.textPrimary, lightTheme.background],
    ['primary text on surface', lightTheme.textPrimary, lightTheme.surface],
    ['secondary text on background', lightTheme.textSecondary, lightTheme.background],
    ['secondary text on surface', lightTheme.textSecondary, lightTheme.surface],
    ['earth text on parchment', lightTheme.textOnParchment, lightTheme.surface],
    ['brand on surface', lightTheme.brand, lightTheme.surface],
    ['label on primary (brass) action', lightTheme.actionPrimaryText, lightTheme.actionPrimary],
  ];
  it.each(pairs)('%s ≥ 4.5:1', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('gold is never body text on parchment (documented rule holds)', () => {
    expect(contrastRatio(palette.gold[500], palette.parchment[50])).toBeLessThan(AA_TEXT);
  });
});

describe('status markers', () => {
  const statuses = Object.entries(destinationStatus);

  it.each(statuses)('%s fill stands out from its outline (≥ 3:1)', (_k, s) => {
    expect(contrastRatio(s.color, markerOutline)).toBeGreaterThanOrEqual(AA_GRAPHIC);
  });

  it('every status has a unique shape and label, so colour is never the only cue', () => {
    expect(new Set(statuses.map(([, s]) => s.shape)).size).toBe(statuses.length);
    expect(new Set(statuses.map(([, s]) => s.label)).size).toBe(statuses.length);
    expect(new Set(statuses.map(([, s]) => s.color)).size).toBe(statuses.length);
  });
});

describe('map labels', () => {
  it.each(['atlas', 'social'] as const)('%s labels are readable on land and on their halo', (k) => {
    const m = mapPalette[k];
    for (const text of [m.label, m.labelMajor]) {
      expect(contrastRatio(text, m.halo)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(text, m.land)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(m.waterLabel, m.water)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('route lines', () => {
  it('the ink reads as a graphic on every atlas surface it crosses', () => {
    const m = mapPalette.atlas;
    for (const bg of [m.land, m.landuse, m.park, m.wood, m.water, m.roadMajor, route.casing]) {
      expect(contrastRatio(route.ink, bg)).toBeGreaterThanOrEqual(AA_GRAPHIC);
    }
  });

  it('recorded journeys read on every atlas surface too', () => {
    const m = mapPalette.atlas;
    for (const bg of [m.land, m.landuse, m.park, m.wood, m.water, m.roadMajor, route.casing]) {
      expect(contrastRatio(route.journey, bg)).toBeGreaterThanOrEqual(AA_GRAPHIC);
    }
  });

  it('waypoint numbers are readable on brass', () => {
    expect(contrastRatio(route.waypointText, route.waypoint)).toBeGreaterThanOrEqual(AA_TEXT);
  });
});

describe('planet line colours', () => {
  const backgrounds = (['atlas', 'social'] as const).flatMap((style) =>
    (['land', 'landuse', 'park', 'wood', 'water'] as const).map(
      (key) => [`${style} ${key}`, mapPalette[style][key]] as const,
    ),
  );
  it.each(Object.entries(planet))('%s reaches 3:1 on every map background', (_name, colour) => {
    for (const [, bg] of backgrounds) expect(contrastRatio(colour, bg)).toBeGreaterThanOrEqual(3);
  });
  it('gives every planet its own colour', () => {
    expect(new Set(Object.values(planet)).size).toBe(10);
  });
});
