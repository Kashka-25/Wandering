import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { useSignedIn } from '@/features/auth/AuthProvider';

/**
 * Celestial Atlas membership. Members get the whole Celestial Atlas: their own lines, readings,
 * comparisons and Ask the atlas. Access comes from a monthly Ko-fi membership (matched by email, or
 * claimed with the Ko-fi transaction id), a gift code, or a tester grant. The server decides; the
 * app only asks.
 */
/** Cassidy's Ko-fi page, where members join. A public link, not a secret. */
export const KOFI_PAGE = 'https://ko-fi.com/yourownuniverse';
/**
 * The Ko-fi membership page. A build can point elsewhere with EXPO_PUBLIC_KOFI_URL, or set it to an
 * empty value to show "Memberships open soon" instead (a Google Play build must not link to Ko-fi).
 */
export const kofiUrl = () => process.env.EXPO_PUBLIC_KOFI_URL ?? KOFI_PAGE;

export interface Access {
  member: boolean;
  /** When access ends, or null when it doesn't (a tester) or there is none. */
  until: string | null;
}

/** The last answer, so screens opened later don't flash the locked state. */
let known: Access | null = null;

export async function loadAccess(client: SupabaseClient): Promise<Access> {
  // Someone who paid on Ko-fi before signing up, with the same email, is picked up here.
  await client.rpc('claim_my_kofi_payments').then(
    () => undefined,
    () => undefined,
  );
  const { data, error } = await client.rpc('celestial_access');
  if (error || !data) return known ?? { member: false, until: null };
  const d = data as { member?: boolean; until?: string | null; open_ended?: boolean };
  known = { member: d.member === true, until: d.open_ended ? null : (d.until ?? null) };
  return known;
}

export function useMembership(): {
  access: Access | null;
  /** True once this screen has heard from the server (the cached answer may be out of date). */
  fresh: boolean;
  refresh: () => Promise<Access>;
} {
  const { client } = useSignedIn();
  const [access, setAccess] = useState<Access | null>(known);
  const [fresh, setFresh] = useState(false);
  const refresh = useCallback(async () => {
    const a = await loadAccess(client);
    setAccess(a);
    setFresh(true);
    return a;
  }, [client]);
  useEffect(() => {
    let live = true;
    void loadAccess(client).then((a) => {
      if (!live) return;
      setAccess(a);
      setFresh(true);
    });
    return () => {
      live = false;
    };
  }, [client]);
  return { access, fresh, refresh };
}

/** For tests: forget the last answer. */
export function resetKnownAccess() {
  known = null;
}

const GIFT_INVALID = 'That code didn’t work. Check it and try again.';
const GIFT_WORDS: Record<string, string> = {
  ok: 'Welcome to the Celestial Atlas! Your gift is active.',
  invalid: 'That code didn’t work. Check it and try again.',
  used_up: 'That code has already been used.',
  expired: 'That code has expired.',
  already: 'You’ve already used that code.',
  slow_down: 'Too many tries today. Try again tomorrow.',
};

export async function redeemGiftCode(
  client: SupabaseClient,
  code: string,
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await client.rpc('redeem_gift_code', { p_code: code });
  if (error) return { ok: false, message: 'Redeeming needs a connection. Try again.' };
  const status = typeof data === 'string' ? data : 'invalid';
  return { ok: status === 'ok', message: GIFT_WORDS[status] ?? GIFT_INVALID };
}

const CLAIM_NOT_FOUND =
  'No recent Ko-fi membership payment has that transaction id. It can take a minute to arrive: try again shortly.';
const CLAIM_WORDS: Record<string, string> = {
  ok: 'Found it. Welcome to the Celestial Atlas!',
  not_found:
    'No recent Ko-fi membership payment has that transaction id. It can take a minute to arrive: try again shortly.',
  slow_down: 'Too many tries today. Try again tomorrow.',
};

/** Paid on Ko-fi with a different email: claim it with the transaction id from the receipt. */
export async function claimKofiPayment(
  client: SupabaseClient,
  transactionId: string,
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await client.rpc('claim_kofi_payment', {
    p_transaction_id: transactionId.trim(),
  });
  if (error) return { ok: false, message: 'Claiming needs a connection. Try again.' };
  const status = typeof data === 'string' ? data : 'not_found';
  return { ok: status === 'ok', message: CLAIM_WORDS[status] ?? CLAIM_NOT_FOUND };
}

/** "Member until 22 December 2026", or "Member" for open-ended access. */
export function accessWords(a: Access): string {
  if (!a.member) return 'Not a member';
  if (!a.until) return 'Member';
  const d = new Date(a.until);
  return `Member until ${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
