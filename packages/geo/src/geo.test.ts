import { describe, expect, it } from 'vitest';
import { haversineDistanceM, isValidLatLng, pathLengthM } from './distance';
import { simplifyPath } from './simplify';
import { straightLineRouting } from './straightLineRouting';

const lisbon = { lat: 38.7223, lng: -9.1393 };
const porto = { lat: 41.1579, lng: -8.6291 };

describe('distance', () => {
  it('Lisbon → Porto is about 274 km as the crow flies', () => {
    expect(haversineDistanceM(lisbon, porto) / 1000).toBeCloseTo(274, 0);
  });

  it('is zero for the same point and symmetric', () => {
    expect(haversineDistanceM(lisbon, lisbon)).toBe(0);
    expect(haversineDistanceM(lisbon, porto)).toBeCloseTo(haversineDistanceM(porto, lisbon), 6);
  });

  it('handles the antimeridian', () => {
    const d = haversineDistanceM({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 });
    expect(d).toBeGreaterThan(22_000);
    expect(d).toBeLessThan(23_000);
  });

  it('sums path length', () => {
    expect(pathLengthM([lisbon, porto, lisbon])).toBeCloseTo(
      2 * haversineDistanceM(lisbon, porto),
      6,
    );
    expect(pathLengthM([lisbon])).toBe(0);
  });

  it('validates coordinates', () => {
    expect(isValidLatLng({ lat: 91, lng: 0 })).toBe(false);
    expect(isValidLatLng({ lat: NaN, lng: 0 })).toBe(false);
    expect(isValidLatLng(lisbon)).toBe(true);
  });
});

describe('simplifyPath', () => {
  // About 1 km walk north with ~1 m GPS jitter, plus one real 200 m detour east.
  const base = Array.from({ length: 101 }, (_, i) => ({
    lat: 38.7 + i * 0.00009,
    lng: i === 50 ? -9.14 + 0.0023 : -9.14 + (i % 2 ? 0.00001 : -0.00001),
  }));

  it('removes jitter but keeps the real detour and the endpoints', () => {
    const out = simplifyPath(base, 5);
    expect(out.length).toBeLessThan(10);
    expect(out[0]).toEqual(base[0]);
    expect(out.at(-1)).toEqual(base.at(-1));
    expect(out).toContainEqual(base[50]);
  });

  it('leaves tiny paths alone', () => {
    expect(simplifyPath([lisbon, porto], 5)).toEqual([lisbon, porto]);
  });
});

describe('straight-line routing', () => {
  it('returns honest geodesic distance', async () => {
    const r = await straightLineRouting.route([lisbon, porto], 'drive');
    expect(r.providerId).toBe('straight');
    expect(r.distanceM).toBeCloseTo(haversineDistanceM(lisbon, porto), 6);
  });

  it('rejects invalid input', async () => {
    await expect(straightLineRouting.route([lisbon], 'walk')).rejects.toThrow(RangeError);
    await expect(straightLineRouting.route([lisbon, { lat: 100, lng: 0 }], 'walk')).rejects.toThrow(
      RangeError,
    );
  });
});
