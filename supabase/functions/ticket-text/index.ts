// Wandering ticket reader (ADR 0020).
//
// Takes one PDF ticket from a signed-in user and returns the text printed in it, so the app can
// fill in a booking. The app reads the flights out of that text on the phone.
//   - Only PDFs, up to 10 MB. Photos and screenshots are not read.
//   - The file and its text are held in memory for this request only: nothing is stored,
//     logged or sent anywhere else.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { extractText, getDocumentProxy } from 'npm:unpdf@1.9.1';
import { checkPdf, TicketInputError, tidyText } from '../_shared/ticketText.ts';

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
  if (!authorization) return json(401, { error: 'Sign in to read a ticket.' });
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } },
  );
  const { data: user, error } = await supabase.auth.getUser();
  if (error || !user.user) return json(401, { error: 'Sign in to read a ticket.' });

  try {
    const bytes = new Uint8Array(await req.arrayBuffer());
    checkPdf(bytes);
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: false });
    return json(200, { text: tidyText(text) });
  } catch (e) {
    if (e instanceof TicketInputError) return json(400, { error: e.message });
    return json(422, { error: 'That PDF couldn’t be read. Fill in the booking by hand.' });
  }
});
