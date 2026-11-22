// Ko-fi membership payments → Celestial Atlas access.
//
// Ko-fi calls this on every payment (set the URL in Ko-fi → Settings → API / Webhooks). Only
// monthly membership payments count; each one extends the payer's access by about a month. The
// payment is matched to the Wandering account with the same email; if there isn't one yet, it waits
// until that person signs up or claims it with the transaction id.
//
// Needs the KOFI_VERIFICATION_TOKEN secret (shown on Ko-fi's webhooks page):
//   npx supabase secrets set KOFI_VERIFICATION_TOKEN=...
// No sign-in: Ko-fi can't send one (verify_jwt = false). The verification token proves it's Ko-fi.
// Nothing is logged: payment details are only written to the private kofi_payments table.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { readKofi } from '../_shared/kofi.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });

  let dataField: string | null = null;
  try {
    const form = await req.formData();
    const value = form.get('data');
    dataField = typeof value === 'string' ? value : null;
  } catch {
    return json(400, { error: 'Expected form data with a data field.' });
  }

  const result = readKofi(dataField, Deno.env.get('KOFI_VERIFICATION_TOKEN') ?? '');
  if (result.kind === 'bad_token') return json(401, { error: 'Unknown sender.' });
  if (result.kind === 'malformed') return json(400, { error: 'Unexpected payload.' });
  // Tips and shop orders: thank you, but they don't unlock anything. 200 so Ko-fi doesn't retry.
  if (result.kind === 'ignored') return json(200, { ok: true, membership: false });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { persistSession: false } },
  );
  const p = result.payment;
  const { data, error } = await admin.rpc('record_kofi_payment', {
    p_message_id: p.messageId,
    p_transaction_id: p.transactionId,
    p_email: p.email,
    p_amount: p.amount,
    p_currency: p.currency,
    p_tier: p.tier,
    p_paid_at: p.paidAt,
  });
  // A failure returns 500 so Ko-fi retries later with the same message_id (recording is idempotent).
  if (error) return json(500, { error: 'Could not record the payment yet.' });
  return json(200, { ok: true, membership: true, status: data });
});
