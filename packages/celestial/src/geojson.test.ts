import { describe, expect, it } from 'vitest';
import { LINE_VIEWS } from './bodies';
import { chartToGeoJson, windowBandsGeoJson } from './geojson';
import { computeChart } from './lines';

const chart = computeChart(new Date('1990-07-15T13:07:00Z'));

describe('lines for the map', () => {
  it('makes one feature per line, labelled, with [lng, lat] coordinates', () => {
    const all = chartToGeoJson(chart);
    expect(all.features).toHaveLength(40);
    const venusAc = all.features.find((f) => f.id === 'venus-AC');
    expect(venusAc?.properties).toEqual({ body: 'venus', angle: 'AC', label: 'Venus AC' });
    const seg = venusAc?.geometry.coordinates[0];
    const p = chart.lines.find((l) => l.body === 'venus' && l.angle === 'AC')?.segments[0]?.[0];
    expect(seg?.[0]).toEqual([p?.lng, p?.lat]);
  });

  it('shows only the chosen planets and angles', () => {
    expect(chartToGeoJson(chart, { bodies: LINE_VIEWS.simple }).features).toHaveLength(20);
    const mcOnly = chartToGeoJson(chart, { bodies: ['sun'], angles: ['MC'] });
    expect(mcOnly.features.map((f) => f.id)).toEqual(['sun-MC']);
  });
});

describe('bands for a time window', () => {
  it('draws each line at steps across the window', () => {
    const bands = windowBandsGeoJson(
      new Date('1990-07-15T12:00:00Z'),
      new Date('1990-07-15T15:00:00Z'),
      { bodies: ['sun'], angles: ['MC'] },
    );
    expect(bands.features).toHaveLength(1);
    const lngs = bands.features[0]?.geometry.coordinates.map((s) => s[0]?.[0] ?? 0) ?? [];
    // 3 hours in 15-minute steps: 13 meridians, about 3.76° apart (sidereal time runs a little fast).
    expect(lngs).toHaveLength(13);
    const gaps = lngs.slice(1).map((x, i) => ((lngs[i] ?? 0) - x + 360) % 360);
    for (const g of gaps) expect(g).toBeCloseTo(3.76, 1);
  });
});
