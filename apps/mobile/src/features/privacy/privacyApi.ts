import type { SupabaseClient } from '@supabase/supabase-js';
import type { LocalDatabase } from '@wandering/local-data';
import { t, intlLocale } from '@/i18n';

/** The owner's privacy settings (DATABASE_SCHEMA §1, `user_settings`). Owner-only on the server. */
export interface UserSettings {
  tracking_mode: 'off' | 'active_journey' | 'automatic';
  nearby_discovery_enabled: boolean;
  nearby_radius_m: number;
  default_story_audience: 'all_friends' | 'groups' | 'individuals';
  default_share_duration: '15m' | '1h' | '8h' | 'until_stopped';
  friend_requests_from: 'everyone' | 'nobody';
  raw_track_retention: '30d' | '365d' | 'forever';
  updated_at: string;
}

/** Settings a user can change today. The rest change only with their feature and its disclosure. */
export type EditableSettings = Pick<
  UserSettings,
  | 'friend_requests_from'
  | 'default_share_duration'
  | 'raw_track_retention'
  | 'tracking_mode'
  | 'nearby_discovery_enabled'
  | 'nearby_radius_m'
>;

const COLUMNS =
  'tracking_mode, nearby_discovery_enabled, nearby_radius_m, default_story_audience, default_share_duration, friend_requests_from, raw_track_retention, updated_at';
const CACHE_KEY = 'cache.user_settings';

/** Last settings seen from the server, kept in the encrypted local database for offline viewing. */
export async function readCachedSettings(db: LocalDatabase | null): Promise<UserSettings | null> {
  if (!db) return null;
  const row = await db.first<{ value: string }>(t('SELECT value FROM sync_meta WHERE key = ?'), [
    CACHE_KEY,
  ]);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as UserSettings;
  } catch {
    return null;
  }
}

async function cacheSettings(db: LocalDatabase | null, s: UserSettings) {
  if (!db) return;
  await db.transaction((tx) =>
    tx.run(
      'INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      [CACHE_KEY, JSON.stringify(s)],
    ),
  );
}

export async function loadSettings(
  client: SupabaseClient,
  userId: string,
  db: LocalDatabase | null,
): Promise<UserSettings> {
  const { data, error } = await client
    .from('user_settings')
    .select(COLUMNS)
    .eq('user_id', userId)
    .single();
  if (error) throw new Error(t('Your settings could not be loaded. Check your connection.'));
  const s = data as UserSettings;
  await cacheSettings(db, s);
  return s;
}

/** Saves on the server first: privacy settings take effect only once the server has them. */
export async function saveSettings(
  client: SupabaseClient,
  userId: string,
  db: LocalDatabase | null,
  patch: Partial<EditableSettings>,
): Promise<{ ok: true; settings: UserSettings } | { ok: false; message: string }> {
  const { data, error } = await client
    .from('user_settings')
    .update(patch)
    .eq('user_id', userId)
    .select(COLUMNS)
    .single();
  if (error)
    return {
      ok: false,
      message: t('That change could not be saved. Check your connection and try again.'),
    };
  const s = data as UserSettings;
  await cacheSettings(db, s);
  return { ok: true, settings: s };
}

// ---------------------------------------------------------------------------------------------
// Data export (format v1, JSON)

export interface ExportDocument {
  format: 'wandering-export';
  version: 1;
  exported_at: string;
  destinations: unknown[];
  [key: string]: unknown;
}

export async function fetchExport(client: SupabaseClient): Promise<ExportDocument> {
  const { data, error } = await client.rpc('export_my_data');
  if (error || !data)
    throw new Error(t('Your export could not be prepared. Check your connection and try again.'));
  const doc = data as ExportDocument;
  if (doc.format !== 'wandering-export' || doc.version !== 1)
    throw new Error(t('The server sent an export this app does not recognise.'));
  return doc;
}

/** e.g. wandering-export-2026-11-05.json (no name or email in the file name). */
export function exportFileName(now: Date): string {
  return `wandering-export-${now.toISOString().slice(0, 10)}.json`;
}

// ---------------------------------------------------------------------------------------------
// Account deletion (7-day grace period)

export interface DeletionRequest {
  requested_at: string;
  scheduled_for: string;
}

export async function loadDeletionRequest(client: SupabaseClient): Promise<DeletionRequest | null> {
  const { data, error } = await client
    .from('account_deletion_requests')
    .select('requested_at, scheduled_for')
    .is('cancelled_at', null)
    .maybeSingle();
  if (error) throw new Error(t('Your account status could not be loaded. Check your connection.'));
  return (data as DeletionRequest | null) ?? null;
}

export async function requestDeletion(client: SupabaseClient): Promise<DeletionRequest> {
  const { data, error } = await client.rpc('request_account_deletion');
  if (error || !data)
    throw new Error(t('The deletion could not be scheduled. Check your connection and try again.'));
  return data as DeletionRequest;
}

export async function cancelDeletion(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('cancel_account_deletion');
  if (error)
    throw new Error(t('The deletion could not be cancelled. Check your connection and try again.'));
}

/** "Thursday 12 November 2026" in the reader's locale. */
export function formatDay(iso: string, locale: string | undefined = intlLocale()): string {
  return new Date(iso).toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
