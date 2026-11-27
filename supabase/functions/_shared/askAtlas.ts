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
