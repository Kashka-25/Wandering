import { describe, expect, it } from 'vitest';
import { comparePlan, distanceToSegmentM } from './compare';

// Alfama, Lisbon: a planned walk of three stops, about 1.3 km.
const plan = [
  { lat: 38.7101, lng: -9.1366 }, // Praça do Comércio
  { lat: 38.7098, lng: -9.1325 },
  { lat: 38.7139, lng: -9.1335 }, // the castle
];
/** n points evenly along a–b. */
const along = (a: { lat: number; lng: number }, b: typeof a, n: number) =>
  Array.from({ length: n }, (_, i) => ({
    lat: a.lat + ((b.lat - a.lat) * i) / (n - 1),
    lng: a.lng + ((b.lng - a.lng) * i) / (n - 1),
  }));

describe('distanceToSegmentM', () => {
  it('measures to the nearest point of a segment, ends included', () => {
    const a = { lat: 0, lng: 0 };
    const b = { lat: 0, lng: 0.01 }; // about 1.1 km east
    expect(distanceToSegmentM({ lat: 0.001, lng: 0.005 }, a, b)).toBeCloseTo(111, 0);
    expect(distanceToSegmentM({ lat: 0, lng: -0.001 }, a, b)).toBeCloseTo(111, 0);
  });

  it('works across the antimeridian', () => {
    const d = distanceToSegmentM(
      { lat: 0, lng: 180 },
      { lat: 0, lng: 179.9 },
      { lat: 0, lng: -179.9 },
    );
    expect(d).toBeLessThan(1);
  });
});

describe('comparePlan', () => {
  it('a journey that follows the plan reaches every stop and stays on it', () => {
    const walked = [...along(plan[0]!, plan[1]!, 20), ...along(plan[1]!, plan[2]!, 20)];
    const c = comparePlan(plan, walked, 'walk');
    expect(c.stops.every((s) => s.reached)).toBe(true);
    expect(c.onPlanShare).toBe(1);
    expect(Math.abs(c.differenceM)).toBeLessThan(5);
  });

  it('a detour misses the last stop, and shows how much was off the plan', () => {
    const detour = { lat: 38.706, lng: -9.13 }; // down to the river instead
    const walked = [...along(plan[0]!, plan[1]!, 20), ...along(plan[1]!, detour, 20)];
    const c = comparePlan(plan, walked, 'walk');
    expect(c.stops.map((s) => s.reached)).toEqual([true, true, false]);
    expect(c.onPlanShare).toBeGreaterThan(0.5);
    expect(c.onPlanShare).toBeLessThan(0.9);
    expect(c.nearM).toBe(150);
  });

  it('is generous by travel mode: a flight lands near enough', () => {
    const lisbon = { lat: 38.7223, lng: -9.1393 };
    const sydney = { lat: -33.8688, lng: 151.2093 };
    const landed = { lat: -33.9399, lng: 151.1753 }; // the airport, ~8 km away
    const c = comparePlan([lisbon, sydney], [lisbon, landed], 'flight');
    expect(c.stops[1]!.reached).toBe(true);
    expect(comparePlan([lisbon, sydney], [lisbon, landed], 'walk').stops[1]!.reached).toBe(false);
  });

  it('handles an empty recording', () => {
    const c = comparePlan(plan, [], 'walk');
    expect(c.onPlanShare).toBe(0);
    expect(c.stops.some((s) => s.reached)).toBe(false);
  });
});
