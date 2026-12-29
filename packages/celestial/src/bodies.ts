/** The ten bodies the Celestial Atlas draws, in traditional order. */
export const CELESTIAL_BODIES = [
  'sun',
  'moon',
  'mercury',
  'venus',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
] as const;
export type CelestialBody = (typeof CELESTIAL_BODIES)[number];

/** The four angles: overhead (MC), underfoot (IC), rising (AC) and setting (DC). */
export const ANGLES = ['MC', 'IC', 'AC', 'DC'] as const;
export type Angle = (typeof ANGLES)[number];

export const BODY_NAMES: Record<CelestialBody, string> = {
  sun: 'Sun',
  moon: 'Moon',
  mercury: 'Mercury',
  venus: 'Venus',
  mars: 'Mars',
  jupiter: 'Jupiter',
  saturn: 'Saturn',
  uranus: 'Uranus',
  neptune: 'Neptune',
  pluto: 'Pluto',
};

/** Astronomical symbols, so colour is never the only way to tell lines apart. */
export const BODY_GLYPHS: Record<CelestialBody, string> = {
  sun: '☉',
  moon: '☽',
  mercury: '☿',
  venus: '♀',
  mars: '♂',
  jupiter: '♃',
  saturn: '♄',
  uranus: '♅',
  neptune: '♆',
  pluto: '♇',
};

export const ANGLE_NAMES: Record<Angle, string> = {
  MC: 'Midheaven',
  IC: 'Imum Coeli',
  AC: 'Ascendant',
  DC: 'Descendant',
};

/**
 * Which lines the map shows. "Full" is all 40; "Simple" keeps the five lines most people start with
 * (identity, feelings, love, drive, growth), on all four angles: 20 lines.
 */
export const LINE_VIEWS = {
  simple: ['sun', 'moon', 'venus', 'mars', 'jupiter'],
  full: CELESTIAL_BODIES,
} as const satisfies Record<string, readonly CelestialBody[]>;
export type LineView = keyof typeof LINE_VIEWS;
