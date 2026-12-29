import type { CelestialBody } from '../bodies';
import type { EquatorialPosition } from '../ephemeris';
import data from './horizons.json';
import { at } from '../at';

/** NASA JPL Horizons reference values (scripts/fetch-horizons-fixtures.mjs), typed for the tests. */
const fixture = data as unknown as {
  instants: string[];
  gastHours: number[];
  bodies: Record<CelestialBody, EquatorialPosition[]>;
};

export const instants = fixture.instants;
export const gastHours = (i: number) => at(fixture.gastHours, i);
export const positionAt = (body: CelestialBody, i: number) => at(fixture.bodies[body], i);
