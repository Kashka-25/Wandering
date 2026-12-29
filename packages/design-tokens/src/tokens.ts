/** Wandering design tokens. Values are documented in docs/DESIGN_SYSTEM.md, so keep the two in step. */

export const palette = {
  forest: { 900: '#16291F', 700: '#1F3A2C', 500: '#2F5A43' },
  parchment: { 50: '#FBF7EE', 100: '#F4ECDB', 200: '#E9DCC0' },
  gold: { 500: '#B08A3E', 300: '#D6B872' },
  olive: { 600: '#5F6B3A' },
  terracotta: { 600: '#B4532F' },
  sandstone: { 300: '#D8C3A0' },
  earth: { 700: '#5B4332' },
  charcoal: { 900: '#1E1F1C', 600: '#4A4B45' },
} as const;

/** Destination status: colour + marker shape + label. Never colour alone. */
export const destinationStatus = {
  visited: { color: '#3E7A4F', shape: 'circle-check', label: 'Visited' },
  wishlist: { color: '#C4922A', shape: 'star', label: 'Wishlist' },
  planned: { color: '#4A6E8E', shape: 'pennant', label: 'Planned' },
  in_progress: { color: '#C2562C', shape: 'compass-pulse', label: 'In progress' },
  saved: { color: '#7A6E5C', shape: 'diamond', label: 'Saved' },
} as const;

/** Marker outline drawn around every status marker so it reads on any map background. */
export const markerOutline = palette.charcoal[900];

export const social = {
  accent: '#2F7F86',
  freshLive: '#3E7A4F',
  freshRecent: '#C4922A',
  freshStale: '#8A8578',
} as const;

/**
 * Planned routes (Phase 2f): drawn in ink, like a pen line on an atlas plate, with brass waypoints.
 * A casing in parchment keeps the line readable where it crosses roads and water.
 */
export const route = {
  ink: palette.earth[700],
  casing: palette.parchment[50],
  waypoint: palette.gold[500],
  waypointText: palette.charcoal[900],
  /**
   * A journey you recorded (Phase 3): a deeper terracotta, the colour of recording, so it never reads
   * as a plan. terracotta.600 itself falls just short of 3:1 on the atlas water.
   */
  journey: '#A84A29',
} as const;

/**
 * Celestial Atlas planet lines: gold for the Sun through to plum for Pluto. Each reaches 3:1 on every
 * map background (land, parks, woods, water) of both styles, as WCAG asks of graphics. Lines also
 * differ by dash pattern and label, so colour is never the only cue.
 */
export const planet = {
  sun: '#8A5E0E',
  moon: '#56626E',
  mercury: '#2F6658',
  venus: '#A63A62',
  mars: '#A8291F',
  jupiter: '#4F3F9E',
  saturn: '#4F4A3F',
  uranus: '#176575',
  neptune: '#284F8C',
  pluto: '#6B2E5F',
} as const;

export const semantic = {
  danger: '#A63D2F',
  success: '#3E7A4F',
} as const;

export const lightTheme = {
  background: palette.parchment[50],
  surface: palette.parchment[100],
  surfaceMuted: palette.sandstone[300],
  textPrimary: palette.charcoal[900],
  textSecondary: palette.charcoal[600],
  textOnParchment: palette.earth[700],
  brand: palette.forest[700],
  interactive: palette.forest[500],
  actionPrimary: palette.gold[500],
  actionPrimaryText: palette.charcoal[900],
  recording: palette.terracotta[600],
  sharing: social.accent,
  danger: semantic.danger,
} as const;

export const typography = {
  families: { display: 'Fraunces', body: 'Inter' },
  /** Sizes in points. */
  scale: { caption: 12, bodySm: 14, body: 16, lead: 18, h3: 22, h2: 28, h1: 34, display: 44 },
  lineHeight: { body: 1.4, display: 1.15 },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, '2xl': 32, '3xl': 48 } as const;
export const radius = { sm: 6, md: 12, lg: 20, pill: 999 } as const;

export const motion = {
  durationMs: { micro: 150, standard: 250, routeDrawMin: 600, routeDrawMax: 1200 },
  easing: [0.2, 0.8, 0.2, 1] as const,
} as const;

/**
 * Map colours for the two MapLibre styles (ADR 0004, DESIGN_SYSTEM §Map style).
 * `atlas` is atmospheric (parchment land, ink-blue water). `social` is clean and high-contrast
 * so friends' avatars stand out. Label text and halo pairs are contrast-tested.
 */
export const mapPalette = {
  atlas: {
    land: palette.parchment[100],
    landuse: '#EEE3CB',
    park: '#DCDDB8',
    wood: '#CFD3A8',
    water: '#B9CBCB',
    waterLine: '#8EAAAD',
    building: '#E3D3B4',
    roadMajor: palette.parchment[50],
    roadMinor: '#F7EFDF',
    roadCasing: palette.sandstone[300],
    rail: '#B9A88C',
    boundary: '#8A7560',
    label: palette.earth[700],
    labelMajor: palette.forest[700],
    waterLabel: '#2C4A4E',
    halo: palette.parchment[50],
  },
  social: {
    land: '#F4F4F1',
    landuse: '#ECECE7',
    park: '#DCE8D6',
    wood: '#D3E2CC',
    water: '#C7E0E4',
    waterLine: '#9CC5CC',
    building: '#E4E4DE',
    roadMajor: '#FFFFFF',
    roadMinor: '#FFFFFF',
    roadCasing: '#D4D4CD',
    rail: '#BDBDB5',
    boundary: '#8F8F86',
    label: palette.charcoal[900],
    labelMajor: palette.charcoal[900],
    waterLabel: '#2D5E66',
    halo: '#FFFFFF',
  },
} as const;

export type MapPalette = { readonly [K in keyof (typeof mapPalette)['atlas']]: string };
