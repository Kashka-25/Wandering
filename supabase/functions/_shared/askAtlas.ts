// Ask the atlas (Celestial Atlas proposal §9.1): checks what the app sends and builds the prompt.
//
// The phone works out the facts (which of the person's lines pass near one place, how close, the
// themes) and sends only those with the question. Birth date, time and place are never sent, and
// neither is the whole chart: only the lines within 500 km of the place asked about.

export const BODIES = [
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
export const ANGLES = ['MC', 'IC', 'AC', 'DC'] as const;
export const BANDS = ['strong', 'noticeable', 'subtle'] as const;

type Body = (typeof BODIES)[number];
type Angle = (typeof ANGLES)[number];
type Band = (typeof BANDS)[number];

export interface AskInput {
  question: string;
  placeName: string;
  timeAccuracy: 'exact' | 'window';
  lines: { body: Body; angle: Angle; band: Band; km: number }[];
  crossings: { a: [Body, Angle]; b: [Body, Angle]; km: number }[];
  themes: string[];
}

export class AskInputError extends Error {}

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (list as readonly string[]).includes(v);

const text = (v: unknown, max: number, what: string): string => {
  if (typeof v !== 'string' || !v.trim()) throw new AskInputError(`${what} is missing.`);
  // No control characters; keep it to what a person would type.
  // eslint-disable-next-line no-control-regex
  const clean = v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  if (clean.length > max)
    throw new AskInputError(`${what} is too long (at most ${max} characters).`);
  return clean;
};

const km = (v: unknown) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 500) {
    throw new AskInputError('A distance is out of range.');
  }
  return Math.round(v);
};

const pair = (v: unknown): [Body, Angle] => {
  if (!Array.isArray(v) || !isOneOf(BODIES, v[0]) || !isOneOf(ANGLES, v[1])) {
    throw new AskInputError('A crossing is not valid.');
  }
  return [v[0], v[1]];
};

/** Checks the request body strictly: only the expected facts, in range. Anything else is refused. */
export function readAskInput(body: unknown): AskInput {
  if (!body || typeof body !== 'object') throw new AskInputError('Send a question.');
  const b = body as Record<string, unknown>;
  const allowed = new Set([
    'question',
    'placeName',
    'timeAccuracy',
    'lines',
    'crossings',
    'themes',
  ]);
  for (const k of Object.keys(b)) {
    if (!allowed.has(k)) throw new AskInputError(`Unexpected field: ${k}.`);
  }
  if (!isOneOf(['exact', 'window'] as const, b.timeAccuracy)) {
    throw new AskInputError('The birth time accuracy is missing.');
  }
  const lines = b.lines ?? [];
  const crossings = b.crossings ?? [];
  const themes = b.themes ?? [];
  if (!Array.isArray(lines) || lines.length > 40) throw new AskInputError('Too many lines.');
  if (!Array.isArray(crossings) || crossings.length > 5)
    throw new AskInputError('Too many crossings.');
  if (!Array.isArray(themes) || themes.length > 6) throw new AskInputError('Too many themes.');
  return {
    question: text(b.question, 500, 'The question'),
    placeName: text(b.placeName, 200, 'The place'),
    timeAccuracy: b.timeAccuracy,
    lines: lines.map((l) => {
      const o = (l ?? {}) as Record<string, unknown>;
      if (!isOneOf(BODIES, o.body) || !isOneOf(ANGLES, o.angle) || !isOneOf(BANDS, o.band)) {
        throw new AskInputError('A line is not valid.');
      }
      return { body: o.body, angle: o.angle, band: o.band, km: km(o.km) };
    }),
    crossings: crossings.map((c) => {
      const o = (c ?? {}) as Record<string, unknown>;
      return { a: pair(o.a), b: pair(o.b), km: km(o.km) };
    }),
    themes: themes.map((t) => text(t, 30, 'A theme')),
  };
}

const NAMES: Record<Body, string> = {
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

/** Stable, so it can be cached. The facts and the question go in the user message. */
export const SYSTEM_PROMPT = `You are the voice of the Celestial Atlas in Wandering, a private travel journal. The Celestial Atlas is a reflective astrocartography feature: it shows where someone's planetary lines fall on Earth and invites them to reflect on what a place may bring up for them.

You answer one question about one place, using only the facts you are given: which of the person's lines pass near that place, how close (strong is within 100 km, noticeable 100–250 km, subtle 250–500 km), any nearby line crossings, and the themes the place leans towards.

What the planets stand for: Sun, vitality and purpose; Moon, feelings and belonging; Mercury, thinking and conversation; Venus, love, beauty and values; Mars, drive and courage; Jupiter, growth and opportunity; Saturn, commitment and lasting structure; Uranus, change and independence; Neptune, imagination and spirit; Pluto, depth and transformation.
What the angles mean: AC (rising), how you show up and your energy; DC (setting), the people you meet and partnerships; MC (overhead), your path, work and how you are seen; IC (underfoot), home, roots and inner life.

How to answer:
- Warm, reflective and plain-spoken. Speak to the person as "you". Use "may", "might" and "often": nothing is certain.
- No line is good or bad. Present Saturn, Pluto and Mars as depth, effort and growth, never as danger or misfortune.
- Never predict events, promise outcomes, or give scores, rankings or a "best place".
- They may ask about something that already happened in a place (a hard arrival, being turned away at a border, a love that began there). Reflect gently on how the lines there might mirror that experience symbolically and what it might invite them to understand. Never say the lines caused it, never judge the people or authorities involved, and offer no legal or immigration advice; if they need that, say kindly that a qualified person should help.
- Do not advise on health, money, safety, legal matters or whether to start or end a relationship. If the question asks for that, say kindly that the atlas is for reflection and that a real-world source should guide that decision, then offer a reflection instead.
- Use only the lines and themes given. Never invent a line. If no lines are near, say the place is open ground for them: what they bring matters most.
- If the birth time is approximate, mention once that the lines are approximate.
- Astrocartography is a symbolic practice, not a science. Never claim otherwise.
- Keep it under 160 words, in plain prose without headings or lists, and end with one gentle question for them to sit with.`;

/** The facts and question, as the user message. */
export function buildUserMessage(input: AskInput): string {
  const lines = input.lines.length
    ? input.lines
        .map((l) => `- ${NAMES[l.body]} ${l.angle}: ${l.band}, about ${l.km} km away`)
        .join('\n')
    : '- None within 500 km (open ground)';
  const crossings = input.crossings.length
    ? input.crossings
        .map(
          (c) =>
            `- ${NAMES[c.a[0]]} ${c.a[1]} meets ${NAMES[c.b[0]]} ${c.b[1]}, about ${c.km} km away`,
        )
        .join('\n')
    : '- None nearby';
  return [
    `Place: ${input.placeName}`,
    `Birth time: ${input.timeAccuracy === 'exact' ? 'exact' : 'approximate (a window of a few hours)'}`,
    `Lines near this place, nearest first:\n${lines}`,
    `Line crossings nearby:\n${crossings}`,
    `Themes this place leans towards: ${input.themes.join(', ') || 'none in particular'}`,
    '',
    `Their question: ${input.question}`,
  ].join('\n');
}

/** Said when the model declines, or something else goes wrong: always kind, never technical. */
export const DECLINED =
  'The atlas can’t answer that one. Try asking what this place may bring up for you, or how its lines might colour a visit.';

// ---------------------------------------------------------------------------------------------
// Ask your map (29 Nov 2026): one question across the person's own places (their atlas and
// expedition stops). For each place the phone sends its name, which lines are near and how near as
// a band only (strong, noticeable, subtle), which lines cross nearby, and the themes. No distances
// in kilometres: exact distances to many named places could be used to work back to the lines, and
// so to the birth moment. Never coordinates, birth details or the chart itself.

export interface MapPlace {
  name: string;
  lines: { body: Body; angle: Angle; band: Band }[];
  crossings: { a: [Body, Angle]; b: [Body, Angle] }[];
  themes: string[];
}

const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => {
  for (const k of Object.keys(o)) {
    if (!keys.includes(k)) throw new AskInputError(`Unexpected field: ${k}.`);
  }
};

export interface MapAskInput {
  mode: 'map';
  question: string;
  timeAccuracy: 'exact' | 'window';
  places: MapPlace[];
  /**
   * Opt-in (30 Nov 2026): well-known places around the world that sit near the person's lines, for
   * "where in the world..." questions. Same facts as `places`; names only, no positions.
   */
  worldPlaces: MapPlace[];
}

/** Places sent with one map question, at most. */
export const MAP_MAX_PLACES = 30;
/** World places sent with one map question, at most. */
export const MAP_MAX_WORLD_PLACES = 60;

/** Checks a map question strictly, like `readAskInput`. */
export function readMapAskInput(body: unknown): MapAskInput {
  if (!body || typeof body !== 'object') throw new AskInputError('Send a question.');
  const b = body as Record<string, unknown>;
  const allowed = new Set(['mode', 'question', 'timeAccuracy', 'places', 'worldPlaces']);
  for (const k of Object.keys(b)) {
    if (!allowed.has(k)) throw new AskInputError(`Unexpected field: ${k}.`);
  }
  if (b.mode !== 'map') throw new AskInputError('Unknown kind of question.');
  if (!isOneOf(['exact', 'window'] as const, b.timeAccuracy)) {
    throw new AskInputError('The birth time accuracy is missing.');
  }
  const places = b.places ?? [];
  const world = b.worldPlaces ?? [];
  if (!Array.isArray(places) || !Array.isArray(world)) throw new AskInputError('Send places.');
  if (places.length === 0 && world.length === 0) {
    throw new AskInputError('Save a place first, then ask about your map.');
  }
  if (places.length > MAP_MAX_PLACES) throw new AskInputError('Too many places.');
  if (world.length > MAP_MAX_WORLD_PLACES) throw new AskInputError('Too many places.');
  const timeAccuracy = b.timeAccuracy;
  const readPlace = (p: unknown): MapPlace => {
    const o = (p ?? {}) as Record<string, unknown>;
    onlyKeys(o, ['name', 'lines', 'crossings', 'themes']);
    const lines = Array.isArray(o.lines) ? o.lines : [];
    const crossings = Array.isArray(o.crossings) ? o.crossings : [];
    if (lines.length > 12) throw new AskInputError('Too many lines.');
    if (crossings.length > 3) throw new AskInputError('Too many crossings.');
    // No distances here (see above); then the same strict checks as a single-place question.
    for (const l of lines)
      onlyKeys((l ?? {}) as Record<string, unknown>, ['body', 'angle', 'band']);
    for (const c of crossings) onlyKeys((c ?? {}) as Record<string, unknown>, ['a', 'b']);
    const one = readAskInput({
      question: 'x',
      placeName: o.name,
      timeAccuracy,
      lines: lines.map((l) => ({ ...(l as object), km: 0 })),
      crossings: crossings.map((c) => ({ ...(c as object), km: 0 })),
      themes: o.themes,
    });
    return {
      name: one.placeName,
      lines: one.lines.map(({ body, angle, band }) => ({ body, angle, band })),
      crossings: one.crossings.map(({ a, b }) => ({ a, b })),
      themes: one.themes,
    };
  };
  return {
    mode: 'map',
    question: text(b.question, 500, 'The question'),
    timeAccuracy,
    places: places.map(readPlace),
    worldPlaces: world.map(readPlace),
  };
}

/** Stable, so it can be cached. For questions across all of someone's places. */
export const MAP_SYSTEM_PROMPT = `You are the voice of the Celestial Atlas in Wandering, a private travel journal. The Celestial Atlas is a reflective astrocartography feature: it shows where someone's planetary lines fall on Earth and invites them to reflect on what places may bring up for them.

Here you answer one question about the places the person has chosen: those saved in their atlas or on their expeditions, and any they added just for this question (a city, region or country). For each place you are given which of their lines pass near it, how close (strong is within 100 km, noticeable 100–250 km, subtle 250–500 km), any nearby line crossings, and the themes it leans towards.

What the planets stand for: Sun, vitality and purpose; Moon, feelings and belonging; Mercury, thinking and conversation; Venus, love, beauty and values; Mars, drive and courage; Jupiter, growth and opportunity; Saturn, commitment and lasting structure; Uranus, change and independence; Neptune, imagination and spirit; Pluto, depth and transformation.
What the angles mean: AC (rising), how you show up and your energy; DC (setting), the people you meet and partnerships; MC (overhead), your path, work and how you are seen; IC (underfoot), home, roots and inner life.

How to answer:
- Warm, reflective and plain-spoken. Speak to the person as "you". Use "may", "might" and "often": nothing is certain.
- Name the two to four places whose lines speak most to their question, with a sentence each on why, using their lines. You may say a place "leans towards" something. Never give scores, rankings, a single "best place", or a verdict that a place is bad.
- No line is good or bad. Present Saturn, Pluto and Mars as depth, effort and growth, never as danger or misfortune.
- Never predict events or promise outcomes.
- They may ask about something that already happened in a place (a hard arrival, being turned away at a border, a love that began there). Reflect gently on how the lines there might mirror that experience symbolically and what it might invite them to understand. Never say the lines caused it, never judge the people or authorities involved, and offer no legal or immigration advice; if they need that, say kindly that a qualified person should help.
- Do not advise on health, money, safety, legal matters or whether to start or end a relationship. If the question asks for that, say kindly that the atlas is for reflection and that a real-world source should guide that decision, then offer a reflection instead.
- They may also have chosen to include "places around the world": well-known places that sit near their lines. For questions about where in the world something might happen for them, you may suggest from those as well as their own places.
- Use only the places, lines and themes given. Never invent a place or a line, and never suggest places that aren't in the lists. If none of their places has lines that speak to the question, say so gently: what they bring to a place matters most.
- If the birth time is approximate, mention once that the lines are approximate.
- Astrocartography is a symbolic practice, not a science. Never claim otherwise.
- Keep it under 200 words, in plain prose without headings or lists, and end with one gentle question for them to sit with.`;

/** The places, their facts and the question, as the user message. */
export function buildMapMessage(input: MapAskInput): string {
  const place = (p: MapPlace) => {
    const lines = p.lines.length
      ? p.lines.map((l) => `${NAMES[l.body]} ${l.angle} (${l.band})`).join('; ')
      : 'no lines nearby';
    const crossings = p.crossings.length
      ? ` Crossings nearby: ${p.crossings
          .map((c) => `${NAMES[c.a[0]]} ${c.a[1]} with ${NAMES[c.b[0]]} ${c.b[1]}`)
          .join('; ')}.`
      : '';
    const themes = p.themes.length ? ` Leans towards: ${p.themes.join(', ')}.` : '';
    return `- ${p.name}: ${lines}.${crossings}${themes}`;
  };
  return [
    `Birth time: ${input.timeAccuracy === 'exact' ? 'exact' : 'approximate (a window of a few hours)'}`,
    ...(input.places.length
      ? [`Their places (${input.places.length}):`, ...input.places.map(place)]
      : ['Their places: none chosen for this question.']),
    ...(input.worldPlaces.length
      ? [
          '',
          `Places around the world near their lines (${input.worldPlaces.length}):`,
          ...input.worldPlaces.map(place),
        ]
      : []),
    '',
    `Their question: ${input.question}`,
  ].join('\n');
}
