import type { SupabaseClient } from '@supabase/supabase-js';
import type { BirthChart, BirthChartInput } from '@wandering/local-data';
import * as SecureStore from 'expo-secure-store';

/**
 * "Back up privately" (proposal §8, decision 3). Birth details stay on the phone unless the owner
 * switches this on; then one owner-only row (public.birth_charts, RLS) holds a copy so a new phone
 * can restore it. Switching it off, or deleting the birth details, deletes that copy.
 */
const PREF = 'wandering.celestial.backup';

export class BackupError extends Error {}

export async function backupEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(PREF)) === '1';
  } catch {
    return false;
  }
}

async function setPref(on: boolean) {
  try {
    if (on) await SecureStore.setItemAsync(PREF, '1');
    else await SecureStore.deleteItemAsync(PREF);
  } catch {
    // The preference is a convenience; the server row is what counts.
  }
}

const toRow = (c: BirthChartInput) => ({
  birth_date: c.birthDate,
  birth_time: c.birthTime,
  time_accuracy: c.timeAccuracy,
  window_start: c.windowStart,
  window_end: c.windowEnd,
  place_name: c.placeName,
  lat: c.lat,
  lng: c.lng,
  tz_name: c.tzName,
  utc_offset_seconds: c.utcOffsetSeconds,
  offset_overridden: c.offsetOverridden,
  utc_instant: c.utcInstant,
  engine_version: c.engineVersion,
});

interface BackupRow {
  birth_date: string;
  birth_time: string | null;
  time_accuracy: BirthChartInput['timeAccuracy'];
  window_start: string | null;
  window_end: string | null;
  place_name: string;
  lat: number;
  lng: number;
  tz_name: string;
  utc_offset_seconds: number | null;
  offset_overridden: boolean;
  utc_instant: string | null;
  engine_version: string;
}

const fromRow = (r: BackupRow): BirthChartInput => ({
  birthDate: r.birth_date,
  birthTime: r.birth_time,
  timeAccuracy: r.time_accuracy,
  windowStart: r.window_start,
  windowEnd: r.window_end,
  placeName: r.place_name,
  lat: Number(r.lat),
  lng: Number(r.lng),
  tzName: r.tz_name,
  utcOffsetSeconds: r.utc_offset_seconds,
  offsetOverridden: r.offset_overridden,
  // Postgres returns "1991-03-12T07:42:00+00:00"; the app keeps ISO with a Z.
  utcInstant: r.utc_instant ? new Date(r.utc_instant).toISOString() : null,
  engineVersion: r.engine_version,
});

const OFFLINE =
  'The private backup needs a connection. Your details are still saved on this phone.';

/** Writes (or replaces) the private copy. */
export async function backUp(client: SupabaseClient, chart: BirthChart | BirthChartInput) {
  const { error } = await client
    .from('birth_charts')
    .upsert(toRow(chart), { onConflict: 'owner_id' });
  if (error) throw new BackupError(OFFLINE);
}

/** Switches the backup on and writes the copy now. */
export async function turnBackupOn(client: SupabaseClient, chart: BirthChart | null) {
  if (chart) await backUp(client, chart);
  await setPref(true);
}

/** Deletes the private copy and switches the backup off. */
export async function turnBackupOff(client: SupabaseClient) {
  const { error } = await client
    .from('birth_charts')
    .delete()
    .eq('owner_id', (await ownerId(client)) ?? '');
  if (error)
    throw new BackupError(
      'The private copy couldn’t be deleted. Check your connection and try again.',
    );
  await setPref(false);
}

async function ownerId(client: SupabaseClient): Promise<string | null> {
  const { data } = await client.auth.getSession();
  return data.session?.user.id ?? null;
}

/** The private copy, if there is one (to restore on a new phone). */
export async function findBackup(client: SupabaseClient): Promise<BirthChartInput | null> {
  const { data, error } = await client.from('birth_charts').select('*').maybeSingle();
  if (error || !data) return null;
  return fromRow(data as BackupRow);
}

/** After a restore, the backup is on. */
export const markRestored = () => setPref(true);
