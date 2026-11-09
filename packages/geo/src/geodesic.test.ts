import { describe, expect, it } from 'vitest';
import { haversineDistanceM, pathLengthM } from './distance';
import { geodesicPath, greatCirclePoint, legDistancesM, partialPath, pathBounds } from './geodesic';

const lisbon = { lat: 38.7223, lng: -9.1393 };
const porto = { lat: 41.1579, lng: -8.6291 };
const london = { lat: 51.5074, lng: -0.1278 };
const sydney = { lat: -33.8688, lng: 151.2093 };
const santiago = { lat: -33.4489, lng: -70.6693 };

describe('legDistancesM', () => {
  it('gives one distance per leg, summing to the path length', () => {
    const legs = legDistancesM([lisbon, porto, london]);
    expect(legs).toHaveLength(2);
    expect(legs[0]! / 1000).toBeCloseTo(274, 0);
    expect(legs[0]! + legs[1]!).toBeCloseTo(pathLengthM([lisbon, porto, london]), 6);
  });

  it('is empty for fewer than two points', () => {
    expect(legDistancesM([])).toEqual([]);
    expect(legDistancesM([lisbon])).toEqual([]);
  });
});

describe('greatCirclePoint', () => {
  it('starts and ends at the two points', () => {
    expect(greatCirclePoint(lisbon, london, 0).lat).toBeCloseTo(lisbon.lat, 9);
    expect(greatCirclePoint(lisbon, london, 1).lng).toBeCloseTo(london.lng, 9);
  });

  it('the midpoint is half the distance from each end', () => {
    const m = greatCirclePoint(lisbon, sydney, 0.5);
    expect(haversineDistanceM(lisbon, m)).toBeCloseTo(haversineDistanceM(m, sydney), -1);
  });
});

describe('geodesicPath', () => {
  it('leaves short legs as they are', () => {
    expect(geodesicPath([lisbon, porto], 500_000)).toEqual([lisbon, porto]);
  });

  it('splits long legs, and the drawn line is no longer than the true distance', () => {
    const drawn = geodesicPath([london, sydney]);
    expect(drawn.length).toBeGreaterThan(100);
    expect(pathLengthM(drawn)).toBeCloseTo(haversineDistanceM(london, sydney), -3);
  });

  it('crosses the Pacific the short way, with continuous longitudes', () => {
    const drawn = geodesicPath([sydney, santiago]);
    for (let i = 1; i < drawn.length; i++) {
      expect(Math.abs(drawn[i]!.lng - drawn[i - 1]!.lng)).toBeLessThan(180);
    }
    // Santiago is reached by going east past 180°, not west across Australia and Africa.
    expect(drawn.at(-1)!.lng).toBeCloseTo(santiago.lng + 360, 6);
  });
});

describe('partialPath', () => {
  it('draws the first part of the line by length', () => {
    const line = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 1 },
      { lat: 0, lng: 2 },
    ];
    expect(partialPath(line, 0)).toEqual([line[0]]);
    expect(partialPath(line, 1)).toEqual(line);
    const half = partialPath(line, 0.75);
    expect(half).toHaveLength(3);
    expect(half[2]!.lng).toBeCloseTo(1.5, 6);
  });
});

describe('pathBounds', () => {
  it('wraps the points', () => {
    expect(pathBounds([lisbon, london])).toEqual([lisbon.lng, lisbon.lat, london.lng, london.lat]);
    expect(pathBounds([])).toBeNull();
  });
});
