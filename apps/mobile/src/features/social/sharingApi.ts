import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Live location sharing (Phase 4b; PRODUCT_SPEC S-1..S-6; ADR 0007). The server decides who may
 * see a position each time it is read, keeps one current position per person (never history),
 * and snaps approximate ones before storing them.
 */
export type Audience = 'all_friends' | 'groups' | 'individuals';
export type ShareDuration = '15m' | '1h' | '8h' | 'until_stopped';
export type Precision = 'precise' | 'approximate';

export interface SharingSession {
  id: string;
  audience: Audience;
  precision: Precision;
  started_at: string;
  expires_at: string | null;
  members: string[];
  groups: string[];
}

export interface FriendLocation {
  friend_id: string;
  handle: string;
  display_name: string;
  avatar_updated_at: string | null;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  recorded_at: string;
  precision: Precision;
  expires_at: string | null;
}

export const DURATION_LABEL: Record<ShareDuration, string> = {
  '15m': '15 min',
  '1h': '1 hour',
  '8h': '8 hours',
  until_stopped: 'Until I stop',
};

function words(error: { message?: string; code?: string }, fallback: string): Error {
  // The server's own messages are written for people (and the web demo explains itself).
  if (['22023', '42501', 'P0001', 'demo'].includes(error.code ?? ''))
    return new Error(error.message);
  return new Error(
    /fetch|network/i.test(error.message ?? '')
      ? 'You’re offline. Connect and try again.'
      : fallback,
  );
}

export async function startSharing(
  client: SupabaseClient,
  choice: {
    audience: Audience;
    duration: ShareDuration;
    precision: Precision;
    members?: string[];
    groups?: string[];
  },
): Promise<SharingSession> {
  const { data, error } = await client.rpc('start_sharing', {
    audience: choice.audience,
    duration: choice.duration,
    exactness: choice.precision,
    members: choice.members ?? [],
    groups: choice.groups ?? [],
  });
  if (error) throw words(error, 'Sharing couldn’t start.');
  return data as SharingSession;
}

export async function stopSharing(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('stop_sharing');
  if (error) throw words(error, 'Sharing couldn’t be stopped. Try again.');
}

export async function mySharing(client: SupabaseClient): Promise<SharingSession | null> {
  const { data, error } = await client.rpc('my_sharing');
  if (error) throw words(error, 'Your sharing couldn’t be checked.');
  const s = data as SharingSession | null;
  return s && typeof s === 'object' && 'id' in s && s.id ? s : null;
}

/** Sends your one current position. False means you're no longer sharing (stopped or expired). */
export async function sendPosition(
  client: SupabaseClient,
  fix: { lat: number; lng: number; accuracyM: number | null; recordedAt: string },
): Promise<boolean> {
  const { data, error } = await client.rpc('update_live_location', {
    lat: fix.lat,
    lng: fix.lng,
    accuracy_m: fix.accuracyM,
    recorded_at: fix.recordedAt,
  });
  if (error) throw words(error, 'Your position couldn’t be sent.');
  return data === true;
}

export async function friendLocations(client: SupabaseClient): Promise<FriendLocation[]> {
  const { data, error } = await client.rpc('get_friend_locations');
  if (error) throw words(error, 'Friends’ positions couldn’t be loaded.');
  return Array.isArray(data) ? (data as FriendLocation[]) : [];
}

/** "Until 15:30", "Until tomorrow 09:10", or "Until you stop". */
export function untilLabel(expiresAt: string | null, now = new Date()): string {
  if (!expiresAt) return 'Until you stop';
  const end = new Date(expiresAt);
  const time = end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return end.toDateString() === now.toDateString() ? `Until ${time}` : `Until tomorrow ${time}`;
}
