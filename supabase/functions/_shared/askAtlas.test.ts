import { describe, expect, it } from 'vitest';
import {
  AskInputError,
  buildMapMessage,
  buildUserMessage,
  MAP_SYSTEM_PROMPT,
  readAskInput,
  readMapAskInput,
  SYSTEM_PROMPT,
} from './askAtlas';

const good = {
  question: 'What might Lisbon bring up for me?',
  placeName: 'Lisbon, Portugal',
  timeAccuracy: 'exact',
  lines: [
    { body: 'venus', angle: 'DC', band: 'strong', km: 42.3 },
    { body: 'jupiter', angle: 'MC', band: 'subtle', km: 310 },
  ],
  crossings: [{ a: ['venus', 'DC'], b: ['jupiter', 'MC'], km: 120 }],
  themes: ['love', 'connection'],
};

describe('what the app may send', () => {
  it('accepts the facts and question, rounding distances', () => {
    const input = readAskInput(good);
    expect(input.lines[0]).toEqual({ body: 'venus', angle: 'DC', band: 'strong', km: 42 });
    expect(input.question).toBe('What might Lisbon bring up for me?');
  });

  it('refuses anything beyond the facts, such as birth details', () => {
    expect(() => readAskInput({ ...good, birthDate: '1991-03-12' })).toThrow(
      new AskInputError('Unexpected field: birthDate.'),
    );
    expect(() => readAskInput({ ...good, utcInstant: '1991-03-12T07:42:00Z' })).toThrow(
      AskInputError,
    );
  });

  it.each([
    [{ question: '' }, 'The question is missing.'],
    [{ question: 'x'.repeat(501) }, 'The question is too long (at most 500 characters).'],
    [{ timeAccuracy: 'unknown' }, 'The birth time accuracy is missing.'],
    [{ lines: [{ body: 'ceres', angle: 'DC', band: 'strong', km: 1 }] }, 'A line is not valid.'],
    [
      { lines: [{ body: 'venus', angle: 'DC', band: 'strong', km: 900 }] },
      'A distance is out of range.',
    ],
    [{ lines: Array.from({ length: 41 }, () => good.lines[0]) }, 'Too many lines.'],
    [{ crossings: [{ a: ['venus', 'XX'], b: ['sun', 'MC'], km: 1 }] }, 'A crossing is not valid.'],
  ])('refuses %o', (change, message) => {
    expect(() => readAskInput({ ...good, ...change })).toThrow(new AskInputError(message));
  });

  it('strips control characters from what people type', () => {
    expect(readAskInput({ ...good, question: 'Is it\u0000 calm?' }).question).toBe('Is it calm?');
  });
});

describe('the prompt', () => {
  it('lists the facts and the question, and nothing about the birth', () => {
    const msg = buildUserMessage(readAskInput(good));
    expect(msg).toContain('Place: Lisbon, Portugal');
    expect(msg).toContain('- Venus DC: strong, about 42 km away');
    expect(msg).toContain('- Venus DC meets Jupiter MC, about 120 km away');
    expect(msg).toContain('Themes this place leans towards: love, connection');
    expect(msg).toMatch(/Their question: What might Lisbon bring up for me\?$/);
    expect(msg).not.toMatch(/born|birthplace|19\d\d|20\d\d/i);
  });

  it('says when no lines are near, and when the time is approximate', () => {
    const msg = buildUserMessage(
      readAskInput({ ...good, lines: [], crossings: [], themes: [], timeAccuracy: 'window' }),
    );
    expect(msg).toContain('- None within 500 km (open ground)');
    expect(msg).toContain('Birth time: approximate');
  });

  it('keeps the voice rules: reflective, no scores, no advice on serious decisions, not science', () => {
    expect(SYSTEM_PROMPT).toMatch(/never as danger or misfortune/);
    expect(SYSTEM_PROMPT).toMatch(
      /Never predict events, promise outcomes, or give scores, rankings/,
    );
    expect(SYSTEM_PROMPT).toMatch(/health, money, safety/);
    expect(SYSTEM_PROMPT).toMatch(/not a science/);
  });
});

describe('Ask your map', () => {
  // Map questions carry bands, never kilometres.
  const place = (name: string) => ({
    name,
    lines: good.lines.map(({ body, angle, band }) => ({ body, angle, band })),
    crossings: good.crossings.map(({ a, b }) => ({ a, b })),
    themes: good.themes,
  });
  const map = {
    mode: 'map',
    question: 'Which of my places might suit a creative retreat?',
    timeAccuracy: 'exact',
    places: [
      place('Lisbon, Portugal'),
      { name: 'Reykjavík', lines: [], crossings: [], themes: [] },
    ],
  };

  it('accepts several places with their facts, and builds one message', () => {
    const input = readMapAskInput(map);
    expect(input.places).toHaveLength(2);
    expect(input.places[0]?.lines[0]).toEqual({ body: 'venus', angle: 'DC', band: 'strong' });
    const msg = buildMapMessage(input);
    expect(msg).toContain('Their places (2):');
    expect(msg).toContain(
      '- Lisbon, Portugal: Venus DC (strong); Jupiter MC (subtle). Crossings nearby: Venus DC with Jupiter MC.',
    );
    expect(msg).not.toMatch(/\d+ km/);
    expect(msg).toContain('- Reykjavík: no lines nearby.');
    expect(msg).toContain('Their question: Which of my places might suit a creative retreat?');
  });

  it('refuses birth details, coordinates, and too many or no places', () => {
    expect(() => readMapAskInput({ ...map, birthDate: '1991-03-12' })).toThrow(
      new AskInputError('Unexpected field: birthDate.'),
    );
    expect(() =>
      readMapAskInput({ ...map, places: [{ ...place('Lisbon'), lat: 38.7, lng: -9.1 }] }),
    ).toThrow(new AskInputError('Unexpected field: lat.'));
    // Distances in kilometres are refused for map questions.
    expect(() =>
      readMapAskInput({
        ...map,
        places: [
          { ...place('Lisbon'), lines: [{ body: 'venus', angle: 'DC', band: 'strong', km: 42 }] },
        ],
      }),
    ).toThrow(new AskInputError('Unexpected field: km.'));
    expect(() => readMapAskInput({ ...map, places: [] })).toThrow(
      new AskInputError('Save a place first, then ask about your map.'),
    );
    expect(() =>
      readMapAskInput({ ...map, places: Array.from({ length: 31 }, (_, i) => place(`P${i}`)) }),
    ).toThrow(new AskInputError('Too many places.'));
  });

  it('takes places around the world when asked, even with none of their own', () => {
    const input = readMapAskInput({
      mode: 'map',
      question: 'Where in the world might I feel intimate love?',
      timeAccuracy: 'exact',
      worldPlaces: [place('Kyoto, Japan'), place('Oaxaca, Mexico')],
    });
    expect(input.places).toEqual([]);
    expect(input.worldPlaces.map((p) => p.name)).toEqual(['Kyoto, Japan', 'Oaxaca, Mexico']);
    const msg = buildMapMessage(input);
    expect(msg).toContain('Their places: none chosen for this question.');
    expect(msg).toContain('Places around the world near their lines (2):');
    expect(msg).toContain('- Kyoto, Japan: Venus DC (strong)');
    expect(MAP_SYSTEM_PROMPT).toMatch(/you may suggest from those/);
    expect(() =>
      readMapAskInput({
        ...map,
        worldPlaces: Array.from({ length: 61 }, (_, i) => place(`W${i}`)),
      }),
    ).toThrow(new AskInputError('Too many places.'));
  });

  it('keeps the voice rules, and never suggests places outside the list', () => {
    expect(MAP_SYSTEM_PROMPT).toMatch(/never suggest places that aren't in the list/);
    expect(MAP_SYSTEM_PROMPT).toMatch(/Never give scores, rankings, a single "best place"/);
    expect(MAP_SYSTEM_PROMPT).toMatch(/health, money, safety/);
    expect(MAP_SYSTEM_PROMPT).toMatch(/not a science/);
  });

  it('lets both voices reflect on past experiences, without blame, causes or legal advice', () => {
    for (const prompt of [SYSTEM_PROMPT, MAP_SYSTEM_PROMPT]) {
      expect(prompt).toMatch(/something that already happened in a place/);
      expect(prompt).toMatch(/Never say the lines caused it/);
      expect(prompt).toMatch(/no legal or immigration advice/);
    }
  });
});
