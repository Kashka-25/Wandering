import { describe, expect, it } from 'vitest';
import { gastHours, instants, positionAt } from './__fixtures__/horizons';
import { CELESTIAL_BODIES } from './bodies';
import { astronomyEngine, OutOfRangeError } from './ephemeris';

const RAD = Math.PI / 180;
const arcmin = (deg: number) => deg * 60;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

describe('planet positions against NASA JPL Horizons', () => {
  instants.forEach((iso, i) => {
    const utc = new Date(iso);
    it.each(CELESTIAL_BODIES)(`%s at ${iso}`, (body) => {
      const ref = positionAt(body, i);
      const got = astronomyEngine.position(body, utc);
      // Separation on the sky, so RA near the poles isn't over-weighted.
      const dRa = arcmin(wrap(got.raDeg - ref.raDeg)) * Math.cos(ref.decDeg * RAD);
      const dDec = arcmin(got.decDeg - ref.decDeg);
      expect(Math.hypot(dRa, dDec)).toBeLessThan(1.5);
    });
  });

  it.each(instants.map((iso, i) => [iso, gastHours(i)] as const))(
    'Greenwich apparent sidereal time at %s',
    (iso, hours) => {
      const seconds = wrap(astronomyEngine.siderealDeg(new Date(iso)) - hours * 15) * 240;
      // Horizons applies UT1 − UTC (always under 0.9 s); the engine treats the time as UT1. A second
      // of sidereal time is 15″ of longitude: about half a kilometre on the map.
      expect(Math.abs(seconds)).toBeLessThan(1);
    },
  );
});

describe('range', () => {
  it('refuses dates the engine is not checked for', () => {
    expect(() => astronomyEngine.position('sun', new Date('1750-01-01T00:00:00Z'))).toThrow(
      OutOfRangeError,
    );
    expect(() => astronomyEngine.siderealDeg(new Date('2150-01-01T00:00:00Z'))).toThrow(
      /1800 to 2100/,
    );
  });
});
