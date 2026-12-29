import { describe, expect, it } from 'vitest';
import { ANGLES, CELESTIAL_BODIES } from './bodies';
import { DISCLAIMER, INTERPRETATIONS, THEMES } from './interpretations';
import { computeChart } from './lines';
import { comparePlaces, locationReport, themeList } from './report';

const chart = computeChart(new Date('1991-03-12T07:42:00Z'));

describe('the 40 interpretations', () => {
  it('has every planet on every angle, each complete and distinct', () => {
    const summaries = new Set<string>();
    for (const b of CELESTIAL_BODIES) {
      for (const a of ANGLES) {
        const i = INTERPRETATIONS[b][a];
        expect(i.summary.length).toBeGreaterThan(20);
        expect(i.reflection.length).toBeGreaterThan(120);
        expect(i.invitation).toMatch(/\?$/);
        expect(i.themes.length).toBeGreaterThanOrEqual(2);
        for (const t of i.themes) expect(THEMES).toContain(t);
        summaries.add(i.summary);
      }
    }
    expect(summaries.size).toBe(40);
  });

  it('never promises or condemns', () => {
    const all = JSON.stringify(INTERPRETATIONS).toLowerCase();
    for (const word of [
      'will definitely',
      'guarantees you',
      'cursed',
      'doomed',
      'avoid at all costs',
      'bad luck',
    ])
      expect(all).not.toContain(word);
  });

  it('says what astrocartography is', () => {
    expect(DISCLAIMER).toMatch(/not a science/);
  });
});

describe('a location report', () => {
  const jupiterAc = chart.lines.find((l) => l.body === 'jupiter' && l.angle === 'AC');
  const onLine = jupiterAc?.segments.flat().find((p) => Math.abs(p.lat - 30) < 1e-9);

  it('lists the lines nearby, nearest first, with what they may mean', () => {
    expect(onLine).toBeDefined();
    if (!onLine) return;
    const r = locationReport(chart, onLine);
    expect(r.lines[0]).toMatchObject({ body: 'jupiter', angle: 'AC', band: 'strong' });
    expect(r.lines[0]?.interpretation).toBe(INTERPRETATIONS.jupiter.AC);
    expect(r.themes).toContain('growth');
    expect(r.themes.length).toBeLessThanOrEqual(4);
  });

  it('finds nearby crossings', () => {
    const r0 = locationReport(chart, { lat: 0, lng: 0 });
    // Every crossing a report lists is within 300 km and nearest first.
    for (const r of [r0, locationReport(chart, { lat: 40, lng: 100 })]) {
      expect(r.crossings.every((x) => x.km <= 300)).toBe(true);
      expect(r.crossings.every((x, k) => k === 0 || x.km >= (r.crossings[k - 1]?.km ?? 0))).toBe(
        true,
      );
    }
  });

  it('says little where no lines pass', () => {
    // Somewhere far from every line of a one-planet chart.
    const sunOnly = computeChart(new Date('1991-03-12T07:42:00Z'), { bodies: ['sun'] });
    const mc = sunOnly.lines.find((l) => l.angle === 'MC')?.segments[0]?.[0]?.lng ?? 0;
    const far = { lat: 0, lng: ((mc + 45 + 180) % 360) - 180 };
    const r = locationReport(sunOnly, far);
    expect(r.lines).toEqual([]);
    expect(r.themes).toEqual([]);
  });
});

describe('comparing places', () => {
  it('keeps the places in order, with words and lines, and no scores', () => {
    const places = [
      { name: 'Lisbon', lat: 38.72, lng: -9.14 },
      { name: 'Kyoto', lat: 35.01, lng: 135.77 },
    ];
    const c = comparePlaces(chart, places);
    expect(c.map((x) => x.place.name)).toEqual(['Lisbon', 'Kyoto']);
    for (const x of c) {
      expect(x.themes.length).toBeLessThanOrEqual(3);
      expect(JSON.stringify(x.themes)).not.toMatch(/\d/);
    }
  });

  it('lists themes in words', () => {
    expect(themeList(['creativity', 'love', 'home'])).toBe('creativity, love and home and roots');
    expect(themeList(['rest'])).toBe('rest');
    expect(themeList([])).toBe('');
  });
});
