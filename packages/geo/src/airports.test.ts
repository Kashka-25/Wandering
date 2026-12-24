import { describe, expect, it } from 'vitest';
import { findAirport } from './airports';

describe('findAirport', () => {
  it('reads a bare code, in any case', () => {
    expect(findAirport('LIS')?.town).toBe('Lisbon');
    expect(findAirport('mel')?.code).toBe('MEL');
  });

  it('finds the code inside a longer name', () => {
    expect(findAirport('Mumbai (BOM)')?.code).toBe('BOM');
    expect(findAirport('DPS · Denpasar T1')?.code).toBe('DPS');
  });

  it('accepts a town with a single airport', () => {
    expect(findAirport('Abu Dhabi')?.code).toBe('AUH');
  });

  it('gives nothing for unknown or empty text', () => {
    expect(findAirport('ZZZ')).toBeNull();
    expect(findAirport('somewhere nice')).toBeNull();
    expect(findAirport(undefined)).toBeNull();
  });

  it('places airports where they are', () => {
    const lis = findAirport('LIS')!;
    expect(lis.lat).toBeCloseTo(38.78, 1);
    expect(lis.lng).toBeCloseTo(-9.14, 1);
  });
});
