import type { SupabaseClient } from '@supabase/supabase-js';
import { displayNameError, handleError, normalizeHandle } from '@/features/auth/validation';
import { t } from '@/i18n';

export interface Profile {
  id: string;
  handle: string;
  display_name: string;
  bio: string | null;
}

export interface ProfileEdit {
  handle: string;
  display_name: string;
  bio: string;
}

export function validateProfileEdit(p: ProfileEdit): Partial<Record<keyof ProfileEdit, string>> {
  const errors: Partial<Record<keyof ProfileEdit, string>> = {};
  const dn = displayNameError(p.display_name);
  const h = normalizeHandle(p.handle) === '' ? t('Choose a handle.') : handleError(p.handle);
  if (dn) errors.display_name = dn;
  if (h) errors.handle = h;
  if (p.bio.length > 500) errors.bio = t('Keep your bio under 500 characters.');
  return errors;
}

export async function loadProfile(client: SupabaseClient, userId: string): Promise<Profile> {
  const { data, error } = await client
    .from('profiles')
    .select('id, handle, display_name, bio')
    .eq('id', userId)
    .single();
  if (error) throw new Error(t('Your profile could not be loaded. Check your connection.'));
  return data as Profile;
}

export async function saveProfile(
  client: SupabaseClient,
  userId: string,
  edit: ProfileEdit,
): Promise<
  { ok: true; profile: Profile } | { ok: false; message: string; field?: keyof ProfileEdit }
> {
  const { data, error } = await client
    .from('profiles')
    .update({
      handle: normalizeHandle(edit.handle),
      display_name: edit.display_name.trim(),
      bio: edit.bio.trim() === '' ? null : edit.bio.trim(),
    })
    .eq('id', userId)
    .select('id, handle, display_name, bio')
    .single();
  if (error) {
    if (error.code === '23505')
      return { ok: false, message: t('That handle is taken.'), field: 'handle' };
    return {
      ok: false,
      message: t('Your changes could not be saved. Check your connection and try again.'),
    };
  }
  return { ok: true, profile: data as Profile };
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}
