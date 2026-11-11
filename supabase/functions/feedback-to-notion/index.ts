// Files a tester's feedback into Cassidy's Notion "Build Notes" (11 Nov 2026).
//
// Called by the app right after send_feedback, with the person's own session. It files that
// person's notes not yet in Notion (so a failure is retried next time) and records each page.
// The Notion key (NOTION_TOKEN) lives only in this function's secrets, never in the app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { NOTION_VERSION, notionPage, type FeedbackRow } from '../_shared/notionFeedback.ts';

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
  if (!authorization) return json(401, { error: 'Sign in first.' });

  const token = Deno.env.get('NOTION_TOKEN') ?? '';
  // Not set up yet: the feedback is safe in the database, and is filed once the key is added.
  if (!token) return json(200, { filed: 0, waiting: true });

  // Who is asking, from their own session.
  const asUser = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    },
  );
  const { data: who, error: whoError } = await asUser.auth.getUser();
  if (whoError || !who.user) return json(401, { error: 'Sign in first.' });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data: rows, error } = await admin.rpc('feedback_to_forward', { sender: who.user.id });
  if (error) return json(500, { error: 'Could not read the feedback.' });

  let filed = 0;
  for (const row of (rows ?? []) as FeedbackRow[]) {
    const res = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': NOTION_VERSION,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(notionPage(row)),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (!res?.ok) break; // try again with the next feedback
    const page = (await res.json()) as { id?: string };
    await admin.rpc('feedback_forwarded', { feedback_id: row.id, page_id: page.id ?? '' });
    filed += 1;
  }
  return json(200, { filed });
});
