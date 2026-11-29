// Ask the atlas (Celestial Atlas proposal §9.1).
//
// A signed-in member asks a question about one place. The phone sends the question and the facts it
// worked out (the person's lines near that place, how close, the themes); never the birth date,
// time or place, and never the whole chart. This function checks the subscription and the daily
// limit, asks Claude to answer in Wandering's voice, and returns the answer. Nothing is stored: not
// the question, the facts or the answer (only that a question was asked, for the daily limit).
//
// Needs the ANTHROPIC_API_KEY secret:  npx supabase secrets set ANTHROPIC_API_KEY=...
import Anthropic from 'npm:@anthropic-ai/sdk@1.6.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  AskInputError,
  buildMapMessage,
  buildUserMessage,
  DECLINED,
  MAP_SYSTEM_PROMPT,
  readAskInput,
  readMapAskInput,
  SYSTEM_PROMPT,
} from '../_shared/askAtlas.ts';

const DAILY_LIMIT = 20;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json(401, { error: 'Sign in to ask the atlas.' });
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } },
  );
  const { data: user, error: userError } = await supabase.auth.getUser();
  if (userError || !user.user) return json(401, { error: 'Sign in to ask the atlas.' });

  // One place (the default), or "Ask your map": one question across the person's own places.
  let system: string;
  let message: string;
  try {
    const body = await req.json();
    if (body && typeof body === 'object' && (body as { mode?: unknown }).mode === 'map') {
      system = MAP_SYSTEM_PROMPT;
      message = buildMapMessage(readMapAskInput(body));
    } else {
      system = SYSTEM_PROMPT;
      message = buildUserMessage(readAskInput(body));
    }
  } catch (e) {
    return json(400, { error: e instanceof AskInputError ? e.message : 'Send a question.' });
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json(503, { error: 'Ask the atlas isn’t set up yet.' });

  // Membership and the daily limit, checked as the signed-in person.
  const { data: status, error: limitError } = await supabase.rpc('note_atlas_question', {
    p_limit: DAILY_LIMIT,
  });
  if (limitError) return json(503, { error: 'The atlas is resting. Try again in a moment.' });
  if (status === 'no_entitlement') {
    return json(402, { error: 'Ask the atlas is part of the Celestial Atlas membership.' });
  }
  if (status === 'limit') {
    return json(429, { error: `You’ve asked ${DAILY_LIMIT} questions today. Ask again tomorrow.` });
  }

  const client = new Anthropic({ apiKey });
  try {
    const response = await client.beta.messages.create({
      // Sonnet 5.5: careful with the voice rules at half Opus's cost (Cassidy, 21 November 2026).
      model: 'claude-sonnet-5-5',
      max_tokens: 16000,
      // A short, warm reply: low effort is plenty.
      output_config: { effort: 'low' },
      // If the model declines on a safety policy, the API retries on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: message }],
    });
    if (response.stop_reason === 'refusal') return json(200, { answer: DECLINED });
    const answer = response.content
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('\n')
      .trim();
    return json(200, { answer: answer || DECLINED });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      return json(503, { error: 'The atlas is busy. Try again in a minute.' });
    }
    if (e instanceof Anthropic.APIError) {
      return json(502, { error: 'The atlas couldn’t answer just now. Try again later.' });
    }
    return json(500, { error: 'The atlas couldn’t answer just now. Try again later.' });
  }
});
