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

/** Is the signed-in person a Celestial Atlas member? */
export async function isMember(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc('has_entitlement', { p_product: 'celestial_atlas' });
  return !error && data === true;
}

export async function askAtlas(client: SupabaseClient, body: AskBody): Promise<string> {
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
  'Is this a good place to rest and reflect?',
  'How might these lines colour a creative trip?',
  'What could I learn about myself here?',
] as const;
