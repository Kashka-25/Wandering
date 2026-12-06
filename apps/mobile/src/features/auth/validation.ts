import { t } from '@/i18n';

/** Client-side checks give quick feedback. The server re-validates everything (auth config, DB constraints). */

export const MIN_PASSWORD_LENGTH = 10; // matches supabase/config.toml [auth] minimum_password_length

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE = /^[a-z0-9_]{3,30}$/;

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeHandle(handle: string): string {
  return handle.trim().replace(/^@/, '').toLowerCase();
}

export function emailError(email: string): string | undefined {
  return EMAIL.test(normalizeEmail(email)) ? undefined : t('Enter a valid email address.');
}

export function passwordError(password: string): string | undefined {
  return password.length >= MIN_PASSWORD_LENGTH
    ? undefined
    : t('Use at least {MIN_PASSWORD_LENGTH} characters.', { MIN_PASSWORD_LENGTH });
}

export function handleError(handle: string): string | undefined {
  const h = normalizeHandle(handle);
  if (h === '') return undefined; // optional at sign-up: one is generated
  return HANDLE.test(h) ? undefined : t('3–30 characters: lowercase letters, numbers or _.');
}

export function displayNameError(name: string): string | undefined {
  const n = name.trim();
  return n.length >= 1 && n.length <= 80 ? undefined : t('Enter a name (up to 80 characters).');
}

export interface SignUpInput {
  displayName: string;
  handle: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export function validateSignUp(i: SignUpInput): FieldErrors<keyof SignUpInput> {
  const errors: FieldErrors<keyof SignUpInput> = {};
  const dn = displayNameError(i.displayName);
  const h = handleError(i.handle);
  const e = emailError(i.email);
  const p = passwordError(i.password);
  if (dn) errors.displayName = dn;
  if (h) errors.handle = h;
  if (e) errors.email = e;
  if (p) errors.password = p;
  if (!p && i.confirmPassword !== i.password)
    errors.confirmPassword = t('The passwords don’t match.');
  return errors;
}

export function codeError(code: string): string | undefined {
  return /^\d{6}$/.test(code.trim()) ? undefined : t('Enter the 6-digit code from the email.');
}

/**
 * Maps Supabase auth errors to calm, non-revealing messages. Sign-in never
 * says whether an email has an account.
 */
export function friendlyAuthError(
  error: { message?: string; code?: string; status?: number } | null,
): string {
  if (!error) return t('Something went wrong. Please try again.');
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return t('That email and password don’t match an account.');
  }
  if (
    code === 'otp_expired' ||
    msg.includes('expired') ||
    msg.includes('invalid otp') ||
    msg.includes('token has expired')
  ) {
    return t('That code is wrong or has expired. Request a new one.');
  }
  if (code === 'user_already_exists' || msg.includes('already registered')) {
    return t('An account with this email already exists. Sign in instead.');
  }
  if (code === 'weak_password' || msg.includes('password should')) {
    return t('Choose a stronger password (at least {MIN_PASSWORD_LENGTH} characters).', {
      MIN_PASSWORD_LENGTH,
    });
  }
  if (code.includes('rate_limit') || error.status === 429) {
    return t('Too many attempts. Please wait a moment and try again.');
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return t('Can’t reach the Wandering server. Check your connection.');
  }
  return t('Something went wrong. Please try again.');
}
