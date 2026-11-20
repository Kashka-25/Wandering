import { describe, expect, it } from 'vitest';
import { AskInputError, buildUserMessage, readAskInput, SYSTEM_PROMPT } from './askAtlas';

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
