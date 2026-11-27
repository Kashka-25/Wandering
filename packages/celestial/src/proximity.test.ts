import { haversineDistanceM, type LatLng } from '@wandering/geo';
import { describe, expect, it } from 'vitest';
import { at } from './at';
import { computeChart, linePath } from './lines';
import {
  bandFor,
  distanceToLineKm,
  distanceToMeridianKm,
  distanceToPathKm,
  findCrossings,
  linesNear,
} from './proximity';

const chart = computeChart(new Date('1990-01-15T03:00:00Z'));

describe('bands', () => {
  it.each([
    [0, 'strong'],
    [99.9, 'strong'],
    [100, 'noticeable'],
    [249, 'noticeable'],
    [250, 'subtle'],
    [499, 'subtle'],
    [500, 'distant'],
    [3000, 'distant'],
  ])('%d km is %s', (km, band) => expect(bandFor(km)).toBe(band));
});

describe('distance to a meridian', () => {
  it('is a degree of arc along the equator', () => {
    expect(distanceToMeridianKm({ lat: 0, lng: 11 }, 10)).toBeCloseTo(111.19, 1);
  });
  it('shrinks towards the poles, as the meridians close in', () => {
    const km = distanceToMeridianKm({ lat: 60, lng: 11 }, 10);
    expect(km).toBeGreaterThan(55);
    expect(km).toBeLessThan(56);
  });
  it('works across the antimeridian', () => {
    expect(distanceToMeridianKm({ lat: 0, lng: -179.5 }, 179.5)).toBeCloseTo(111.19, 1);
  });
});

describe('distance to a rising or setting curve', () => {
  it('agrees with a brute-force search along a densely sampled curve, within a kilometre', () => {
    const pos = chart.positions.venus;
    const dense = linePath(pos, chart.siderealDeg, 'AC', { maxLat: 89, stepDeg: 0.01 }).flat();
    const places: LatLng[] = [
      { lat: -33.87, lng: 151.21 },
      { lat: 38.72, lng: -9.14 },
      { lat: 35.01, lng: 135.77 },
      { lat: 64.15, lng: -21.94 },
    ];
    for (const p of places) {
      const brute = Math.min(...dense.map((q) => haversineDistanceM(p, q))) / 1000;
      const km = distanceToLineKm(p, pos, chart.siderealDeg, 'AC');
      expect(km).toBeLessThanOrEqual(brute + 0.01);
      expect(brute - km).toBeLessThan(1);
    }
  });

  it('is zero for a point on the path', () => {
    const seg = [
      { lat: 0, lng: 0 },
      { lat: 1, lng: 1 },
    ];
    expect(distanceToPathKm({ lat: 0.5, lng: 0.5 }, [seg])).toBeLessThan(0.1);
  });
});

describe('lines near a place', () => {
  it('finds the line a place sits on, first, as strong', () => {
    const ac = chart.lines.find((l) => l.body === 'jupiter' && l.angle === 'AC');
    const onLine = ac?.segments.flat().find((p) => Math.abs(p.lat - 40) < 1e-9);
    expect(onLine).toBeDefined();
    if (!onLine) return;
    const near = linesNear(chart, onLine);
    expect(near[0]).toMatchObject({ body: 'jupiter', angle: 'AC', band: 'strong' });
    expect(at(near, 0).km).toBeLessThan(0.5);
    expect(near.every((n, k) => k === 0 || n.km >= at(near, k - 1).km)).toBe(true);
    expect(near.every((n) => n.km <= 500)).toBe(true);
  });
});

describe('crossings', () => {
  const crossings = findCrossings(chart);

  it('finds places where lines of two bodies meet', () => {
    expect(crossings.length).toBeGreaterThan(20);
    expect(crossings.every((c) => c.a.body !== c.b.body)).toBe(true);
  });

  it('puts each crossing on both lines', () => {
    for (const c of crossings) {
      for (const side of [c.a, c.b]) {
        const km = distanceToLineKm(c, chart.positions[side.body], chart.siderealDeg, side.angle);
        expect(km).toBeLessThan(2);
      }
    }
  });
});
