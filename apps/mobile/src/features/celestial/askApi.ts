import type { SupabaseClient } from '@supabase/supabase-js';
import { themeWord, type LocationReport } from '@wandering/celestial';

/**
 * Ask the atlas (proposal §9.1). What goes to Wandering's `ask-atlas` function: the question, the
 * place's name and the facts the phone worked out for that one place. Never the birth date, time or
 * place, and never the whole chart.
 */
export interface AskBody {
  question: string;
  placeName: string;
  timeAccuracy: 'exact' | 'window';
  lines: { body: string; angle: string; band: string; km: number }[];
  crossings: { a: [string, string]; b: [string, string]; km: number }[];
  themes: string[];
}

export class AskError extends Error {}

/** Only the facts the server accepts: nearby lines (not "distant"), up to five crossings, themes. */
export function askBody(
  question: string,
  placeName: string,
  report: LocationReport,
  timeAccuracy: 'exact' | 'window',
): AskBody {
  return {
    question: question.trim(),
    placeName,
    timeAccuracy,
    lines: report.lines
      .filter((l) => l.band !== 'distant')
      .map((l) => ({ body: l.body, angle: l.angle, band: l.band, km: Math.round(l.km) })),
    crossings: report.crossings.slice(0, 5).map((c) => ({
      a: [c.a.body, c.a.angle],
      b: [c.b.body, c.b.angle],
      km: Math.round(c.km),
    })),
    // The words people see in readings ("self-expression"), not the internal names.
    themes: report.themes.map(themeWord),
  };
}

/**
 * Ask your map: one question across your own places (atlas and expedition stops). Each place goes
 * with its name, its nearby lines as bands (strong, noticeable, subtle) and crossings, and themes.
 * No distances in kilometres (exact distances to many named places could be worked back to the
 * birth moment), and never coordinates or birth details.
 */
export interface MapAskBody {
  mode: 'map';
  question: string;
  timeAccuracy: 'exact' | 'window';
  places: {
    name: string;
    lines: { body: string; angle: string; band: string }[];
    crossings: { a: [string, string]; b: [string, string] }[];
    themes: string[];
  }[];
}

/** The server accepts at most this many places with one map question. */
export const MAP_MAX_PLACES = 30;

export function mapAskBody(
  question: string,
  places: { name: string; report: LocationReport }[],
  timeAccuracy: 'exact' | 'window',
): MapAskBody {
  return {
    mode: 'map',
    question: question.trim(),
    timeAccuracy,
    places: places.slice(0, MAP_MAX_PLACES).map(({ name, report }) => {
      const facts = askBody('x', name, report, timeAccuracy);
      // The nearest lines are enough to describe a place; the server takes up to 12.
      return {
        name: name.slice(0, 200),
        lines: facts.lines.slice(0, 12).map(({ body, angle, band }) => ({ body, angle, band })),
        crossings: facts.crossings.slice(0, 3).map(({ a, b }) => ({ a, b })),
        themes: facts.themes,
      };
    }),
  };
}

/** Starting points for a question across your places. */
export const MAP_QUESTIONS = [
  'Which of my places might suit a creative retreat?',
  'Where might I feel most at home?',
  'Which places lean towards love and connection?',
  'Where might I grow the most?',
  'Where could I rest and recover?',
  'Which place might stretch me in a good way?',
] as const;

export async function askAtlas(
  client: SupabaseClient,
  body: AskBody | MapAskBody,
): Promise<string> {
  const { data, error } = await client.functions.invoke<{ answer?: string }>('ask-atlas', { body });
  if (error) {
    let message = 'The atlas couldn’t answer just now. Check your connection and try again.';
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const j = (await ctx.json()) as { error?: unknown };
        if (typeof j.error === 'string') message = j.error;
      } catch {
        // keep the plain message
      }
    }
    throw new AskError(message);
  }
  if (typeof data?.answer !== 'string') throw new AskError('The atlas didn’t answer. Try again.');
  return data.answer;
}

/** Starting points, so a blank box isn't the first thing people see. */
export const SUGGESTED_QUESTIONS = [
  'What might this place bring up for me?',
  'What part of myself might come forward here?',
  'Is this a good place to rest and reflect?',
  'How might these lines colour a creative trip?',
  'What might this place teach me about love and connection?',
  'What could I gently pay attention to while I’m here?',
] as const;
