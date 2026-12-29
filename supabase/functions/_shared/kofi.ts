// Ko-fi webhooks (Celestial Atlas membership). Ko-fi POSTs form data with one field, `data`, holding
// JSON: verification_token, message_id, timestamp, type, email, amount, currency,
// is_subscription_payment, kofi_transaction_id, tier_name and more
// (help.ko-fi.com, "Does Ko-fi have an API or webhook?"). It retries with the same message_id until
// it gets a 200.

export interface KofiMembershipPayment {
  messageId: string;
  transactionId: string;
  email: string;
  amount: number | null;
  currency: string | null;
  tier: string | null;
  paidAt: string;
}

export type KofiResult =
  | { kind: 'bad_token' }
  | { kind: 'malformed' }
  /** A real Ko-fi event that isn't a membership payment (a one-off tip, a shop order). */
  | { kind: 'ignored' }
  | { kind: 'membership'; payment: KofiMembershipPayment };

/** Compares in constant time, so the token can't be guessed a character at a time. */
export function sameToken(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null;

/** Reads Ko-fi's `data` field and checks it came from Ko-fi (the token in the Ko-fi dashboard). */
export function readKofi(dataField: string | null, expectedToken: string): KofiResult {
  if (!dataField) return { kind: 'malformed' };
  let d: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(dataField);
    if (!parsed || typeof parsed !== 'object') return { kind: 'malformed' };
    d = parsed as Record<string, unknown>;
  } catch {
    return { kind: 'malformed' };
  }
  if (!expectedToken || typeof d.verification_token !== 'string') return { kind: 'bad_token' };
  if (!sameToken(d.verification_token, expectedToken)) return { kind: 'bad_token' };

  // Monthly memberships arrive as subscription payments; anything else doesn't unlock the atlas.
  const membership = d.is_subscription_payment === true || d.type === 'Subscription';
  if (!membership) return { kind: 'ignored' };

  const messageId = str(d.message_id, 100);
  const transactionId = str(d.kofi_transaction_id, 100);
  const email = str(d.email, 320);
  const timestamp = str(d.timestamp, 40);
  const paidAt = timestamp && !Number.isNaN(Date.parse(timestamp)) ? new Date(timestamp) : null;
  if (!messageId || !transactionId || !email || !email.includes('@') || !paidAt) {
    return { kind: 'malformed' };
  }
  const amount = typeof d.amount === 'string' ? Number(d.amount) : null;
  return {
    kind: 'membership',
    payment: {
      messageId,
      transactionId,
      email: email.toLowerCase(),
      amount: amount !== null && Number.isFinite(amount) ? amount : null,
      currency: str(d.currency, 8),
      tier: str(d.tier_name, 200),
      paidAt: paidAt.toISOString(),
    },
  };
}
