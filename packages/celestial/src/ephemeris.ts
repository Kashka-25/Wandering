import * as Astronomy from 'astronomy-engine';
import type { CelestialBody } from './bodies';

/** Where a body appeared from the centre of the Earth: apparent right ascension and declination of date. */
export interface EquatorialPosition {
  raDeg: number;
  decDeg: number;
}

/**
 * The one place planet positions come from. Everything else uses this interface, so the engine can
 * be swapped (e.g. for Swiss Ephemeris) without touching the lines, reports or app.
 */
export interface Ephemeris {
  readonly name: string;
  /** Apparent geocentric RA/Dec, equator and equinox of date (light-time, aberration, nutation). */
  position(body: CelestialBody, utc: Date): EquatorialPosition;
  /** Greenwich apparent sidereal time, in degrees. */
  siderealDeg(utc: Date): number;
}

/** Births the engine is checked for. Outside this range it refuses rather than guessing. */
export const EPHEMERIS_RANGE = {
  from: new Date(Date.UTC(1800, 0, 1)),
  to: new Date(Date.UTC(2100, 11, 31, 23, 59, 59)),
};

export class OutOfRangeError extends Error {
  constructor(utc: Date) {
    super(`The Celestial Atlas works for dates from 1800 to 2100, not ${utc.toISOString()}.`);
    this.name = 'OutOfRangeError';
  }
}

const AE_BODY: Record<CelestialBody, Astronomy.Body> = {
  sun: Astronomy.Body.Sun,
  moon: Astronomy.Body.Moon,
  mercury: Astronomy.Body.Mercury,
  venus: Astronomy.Body.Venus,
  mars: Astronomy.Body.Mars,
  jupiter: Astronomy.Body.Jupiter,
  saturn: Astronomy.Body.Saturn,
  uranus: Astronomy.Body.Uranus,
  neptune: Astronomy.Body.Neptune,
  pluto: Astronomy.Body.Pluto,
};

function checkRange(utc: Date) {
  const t = utc.getTime();
  if (
    !Number.isFinite(t) ||
    t < EPHEMERIS_RANGE.from.getTime() ||
    t > EPHEMERIS_RANGE.to.getTime()
  ) {
    throw new OutOfRangeError(utc);
  }
}

/** Astronomy Engine (MIT, Don Cross): VSOP87-based, about an arcminute, offline, pure TypeScript. */
export const astronomyEngine: Ephemeris = {
  name: `astronomy-engine`,
  position(body, utc) {
    checkRange(utc);
    const time = Astronomy.MakeTime(utc);
    // Geocentric vector, corrected for light-time and aberration, then rotated from J2000 to the
    // true equator and equinox of date (precession + nutation).
    const j2000 = Astronomy.GeoVector(AE_BODY[body], time, true);
    const ofDate = Astronomy.RotateVector(Astronomy.Rotation_EQJ_EQD(time), j2000);
    const eq = Astronomy.EquatorFromVector(ofDate);
    return { raDeg: eq.ra * 15, decDeg: eq.dec };
  },
  siderealDeg(utc) {
    checkRange(utc);
    return Astronomy.SiderealTime(Astronomy.MakeTime(utc)) * 15;
  },
};
