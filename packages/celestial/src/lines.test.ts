import { describe, expect, it } from 'vitest';
import { at } from './at';
import { gastHours, instants, positionAt } from './__fixtures__/horizons';
import { CELESTIAL_BODIES, LINE_VIEWS, type CelestialBody } from './bodies';
import type { Ephemeris } from './ephemeris';
import {
  computeChart,
  horizonLimitDeg,
  linePath,
  mcLongitude,
  normLng,
  splitAtAntimeridian,
} from './lines';

const RAD = Math.PI / 180;
const wrap = (d: number) => normLng(d);

/** The Horizons values as an ephemeris, so lines can be checked against NASA's positions directly. */
function horizonsAt(i: number): Ephemeris {
  return {
    name: 'horizons-fixture',
    position: (body: CelestialBody) => positionAt(body, i),
    siderealDeg: () => gastHours(i) * 15,
  };
}

/** The body's altitude at a place, by plain spherical astronomy (independent of the line code). */
function altitudeDeg(ra: number, dec: number, gast: number, lat: number, lng: number) {
  const h = (gast + lng - ra) * RAD;
  return (
    Math.asin(
      Math.sin(lat * RAD) * Math.sin(dec * RAD) +
        Math.cos(lat * RAD) * Math.cos(dec * RAD) * Math.cos(h),
    ) / RAD
  );
}

describe('lines from the engine match lines from NASA positions', () => {
  instants.forEach((iso, i) => {
    it(`all 40 lines at ${iso}`, () => {
      const ours = computeChart(new Date(iso));
      const ref = computeChart(new Date(iso), { ephemeris: horizonsAt(i) });
      expect(ours.lines).toHaveLength(40);
      for (const body of CELESTIAL_BODIES) {
        const a = mcLongitude(ours.positions[body], ours.siderealDeg);
        const b = mcLongitude(ref.positions[body], ref.siderealDeg);
        expect(Math.abs(wrap(a - b))).toBeLessThan(0.05);
      }
      // AC/DC: at each reference latitude, our longitude is within 0.1° of NASA's.
      for (const line of ours.lines.filter((l) => l.angle === 'AC' || l.angle === 'DC')) {
        const refLine = ref.lines.find((l) => l.body === line.body && l.angle === line.angle);
        const refPts = refLine?.segments.flat() ?? [];
        for (const lat of [-40, -20, 0, 20, 40, 55]) {
          const p = line.segments.flat().find((q) => Math.abs(q.lat - lat) < 1e-9);
          const r = refPts.find((q) => Math.abs(q.lat - lat) < 1e-9);
          if (p && r) expect(Math.abs(wrap(p.lng - r.lng))).toBeLessThan(0.1);
        }
      }
    });
  });
});

describe('what the lines mean', () => {
  const i = instants.indexOf('1969-07-20T20:17:00Z');
  const chart = computeChart(new Date(at(instants, i)), { ephemeris: horizonsAt(i) });
  const gast = gastHours(i) * 15;

  it.each(CELESTIAL_BODIES)('%s is on the horizon along its AC and DC lines', (body) => {
    const { raDeg, decDeg } = positionAt(body, i);
    for (const angle of ['AC', 'DC'] as const) {
      const line = chart.lines.find((l) => l.body === body && l.angle === angle);
      // Points where a curve is cut at ±180° are interpolated (within about 0.01°); skip them.
      for (const p of (line?.segments.flat() ?? []).filter((q) => Math.abs(q.lng) !== 180)) {
        expect(Math.abs(altitudeDeg(raDeg, decDeg, gast, p.lat, p.lng))).toBeLessThan(1e-6);
        // Rising means east of the meridian's hour angle: H between −180° and 0°.
        const h = wrap(gast + p.lng - raDeg);
        if (Math.abs(h) > 1e-6 && Math.abs(Math.abs(h) - 180) > 1e-6) {
          expect(angle === 'AC' ? h < 0 : h > 0).toBe(true);
        }
      }
    }
  });

  it.each(CELESTIAL_BODIES)('%s is overhead on its MC and underfoot on its IC', (body) => {
    const { raDeg, decDeg } = positionAt(body, i);
    const mc = chart.lines.find((l) => l.body === body && l.angle === 'MC');
    const p = mc && at(at(mc.segments, 0), 40);
    expect(p).toBeDefined();
    if (!p) return;
    // On the meridian, altitude is 90° − |φ − δ|.
    expect(altitudeDeg(raDeg, decDeg, gast, p.lat, p.lng)).toBeCloseTo(
      90 - Math.abs(p.lat - decDeg),
      6,
    );
    const ic = chart.lines.find((l) => l.body === body && l.angle === 'IC');
    expect(Math.abs(wrap((ic ? at(at(ic.segments, 0), 0).lng : 0) - p.lng))).toBeCloseTo(180, 9);
  });

  it('rising and setting curves stop at 90° − |δ|, and meet there', () => {
    const pos = { raDeg: 100, decDeg: 23 };
    const ac = linePath(pos, 0, 'AC', { maxLat: 90 }).flat();
    const dc = linePath(pos, 0, 'DC', { maxLat: 90 }).flat();
    const limit = horizonLimitDeg(23);
    expect(Math.max(...ac.map((p) => Math.abs(p.lat)))).toBeCloseTo(limit, 9);
    const acTop = ac.at(-1);
    const dcTop = dc.at(-1);
    expect(acTop?.lat).toBeCloseTo(limit, 9);
    expect(Math.abs(wrap((acTop?.lng ?? 0) - (dcTop?.lng ?? 0)))).toBeLessThan(1e-6);
  });

  it('draws a body on the celestial equator as straight north-south lines', () => {
    const ac = linePath({ raDeg: 40, decDeg: 0 }, 10, 'AC').flat();
    expect(new Set(ac.map((p) => p.lng.toFixed(9)))).toEqual(new Set([(30 - 90).toFixed(9)]));
  });
});

describe('the antimeridian', () => {
  it('splits a path where it crosses 180°, with the cut on both sides', () => {
    const parts = splitAtAntimeridian([
      { lat: 0, lng: 170 },
      { lat: 10, lng: 190 },
      { lat: 20, lng: 200 },
    ]);
    expect(parts).toHaveLength(2);
    expect(at(parts, 0).at(-1)).toEqual({ lat: 5, lng: 180 });
    expect(at(at(parts, 1), 0)).toEqual({ lat: 5, lng: -180 });
    expect(at(parts, 1).at(-1)).toEqual({ lat: 20, lng: -160 });
  });

  it('never leaves a piece that jumps across the map, for any chart', () => {
    for (const iso of instants) {
      for (const line of computeChart(new Date(iso)).lines) {
        for (const seg of line.segments) {
          for (let k = 1; k < seg.length; k++) {
            expect(Math.abs(at(seg, k).lng - at(seg, k - 1).lng)).toBeLessThan(180);
            expect(Math.abs(at(seg, k).lng)).toBeLessThanOrEqual(180);
          }
        }
      }
    }
  });
});

describe('Simple and All 40 views', () => {
  it('draws 20 lines for the Simple view and 40 for the full one', () => {
    const utc = new Date('1990-01-15T03:00:00Z');
    expect(computeChart(utc, { bodies: LINE_VIEWS.simple }).lines).toHaveLength(20);
    expect(computeChart(utc, { bodies: LINE_VIEWS.full }).lines).toHaveLength(40);
  });
});
