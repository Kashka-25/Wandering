import type { SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { BASE_URL } from '@/lib/publicUrl';
import { friendlyAuthError, normalizeEmail, normalizeHandle, type SignUpInput } from './validation';

/** The web app’s own address (base path included), or undefined in the phone app. */
export function webRedirectUrl(): string | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
  return new URL(`${BASE_URL}/`, window.location.origin).href;
}

export type ActionResult =
  { ok: true; needsConfirmation?: boolean } | { ok: false; message: string };

export async function signInWithPassword(
  client: SupabaseClient,
  email: string,
  password: string,
): Promise<ActionResult> {
  try {
    const { error } = await client.auth.signInWithPassword({
      email: normalizeEmail(email),
      password,
    });
    return error ? { ok: false, message: friendlyAuthError(error) } : { ok: true };
  } catch (e) {
    return { ok: false, message: friendlyAuthError(e as Error) };
  }
}

/**
 * Sends a 6-digit sign-in code. New accounts are not created this way
 * (shouldCreateUser: false): sign-up needs a name and an explicit choice.
 * For privacy, the response is the same whether or not the email has an account.
 */
export async function sendSignInCode(client: SupabaseClient, email: string): Promise<ActionResult> {
  try {
    const { error } = await client.auth.signInWithOtp({
      email: normalizeEmail(email),
      options: { shouldCreateUser: false },
    });
    // "Signups not allowed for otp" means the email has no account. Answer as if the code was sent.
    if (error && !/signups not allowed|user not found/i.test(error.message)) {
      return { ok: false, message: friendlyAuthError(error) };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, message: friendlyAuthError(e as Error) };
  }
}

export async function verifySignInCode(
  client: SupabaseClient,
  email: string,
  code: string,
): Promise<ActionResult> {
  try {
    const { error } = await client.auth.verifyOtp({
      email: normalizeEmail(email),
      token: code.trim(),
      type: 'email',
    });
    return error ? { ok: false, message: friendlyAuthError(error) } : { ok: true };
  } catch (e) {
    return { ok: false, message: friendlyAuthError(e as Error) };
  }
}

export async function signUp(client: SupabaseClient, input: SignUpInput): Promise<ActionResult> {
  try {
    const handle = normalizeHandle(input.handle);
    const { data, error } = await client.auth.signUp({
      email: normalizeEmail(input.email),
      password: input.password,
      // Read by the server's sign-up trigger (private.handle_new_user). A taken handle falls back to a generated one.
      options: {
        data: { display_name: input.displayName.trim(), ...(handle ? { handle } : {}) },
        // On the web, any confirmation link returns to this site (it must be in the project's
        // allowed redirect URLs). The phone app keeps the project's default.
        emailRedirectTo: webRedirectUrl(),
      },
    });
    if (error) return { ok: false, message: friendlyAuthError(error) };
    // With email confirmation on (production), there is no session until the email is confirmed.
    return { ok: true, needsConfirmation: !data.session };
  } catch (e) {
    return { ok: false, message: friendlyAuthError(e as Error) };
  }
}
