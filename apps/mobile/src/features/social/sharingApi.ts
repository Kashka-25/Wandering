import type { SupabaseClient } from '@supabase/supabase-js';
import { t, tk, translated, intlLocale } from '@/i18n';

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
  /** A short line friends see with your position (S-7). */
  status_text?: string | null;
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
  status_text?: string | null;
}

export interface NearbyFriend {
  friend_id: string;
  display_name: string;
  handle: string;
  avatar_updated_at: string | null;
  /** Rough on purpose, e.g. "under 1 km" (PRIVACY_MODEL T4). */
  distance: string;
}

export type MeetAnswer = 'on_my_way' | 'later' | 'not_now';
export const MEET_ANSWER_LABEL: Record<MeetAnswer, string> = translated({
  on_my_way: tk('On my way'),
  later: tk('Later today'),
  not_now: tk('Not now'),
});

export const DURATION_LABEL: Record<ShareDuration, string> = translated({
  '15m': tk('15 min'),
  '1h': tk('1 hour'),
  '8h': tk('8 hours'),
  until_stopped: tk('Until I stop'),
});

function words(error: { message?: string; code?: string }, fallback: string): Error {
  // The server's own messages are written for people (and the web demo explains itself).
  if (['22023', '42501', 'P0001', 'demo'].includes(error.code ?? ''))
    return new Error(error.message);
  return new Error(
    /fetch|network/i.test(error.message ?? '')
      ? t('You’re offline. Connect and try again.')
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
  if (error) throw words(error, t('Sharing couldn’t start.'));
  return data as SharingSession;
}

export async function stopSharing(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('stop_sharing');
  if (error) throw words(error, t('Sharing couldn’t be stopped. Try again.'));
}

export async function mySharing(client: SupabaseClient): Promise<SharingSession | null> {
  const { data, error } = await client.rpc('my_sharing');
  if (error) throw words(error, t('Your sharing couldn’t be checked.'));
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
  if (error) throw words(error, t('Your position couldn’t be sent.'));
  return data === true;
}

export async function friendLocations(client: SupabaseClient): Promise<FriendLocation[]> {
  const { data, error } = await client.rpc('get_friend_locations');
  if (error) throw words(error, t('Friends’ positions couldn’t be loaded.'));
  return Array.isArray(data) ? (data as FriendLocation[]) : [];
}

/** Sets or clears the short status line on your sharing (S-7). */
export async function setSharingStatus(
  client: SupabaseClient,
  status: string,
): Promise<SharingSession> {
  const { data, error } = await client.rpc('set_sharing_status', { status_text: status });
  if (error) throw words(error, t('Your status couldn’t be saved.'));
  return data as SharingSession;
}

/** "Ask to meet" (S-8): a message, nothing more. No position is attached. */
export async function askToMeet(client: SupabaseClient, friend: string, message: string) {
  const { error } = await client.rpc('ask_to_meet', { friend, message });
  if (error) throw words(error, t('Your invitation couldn’t be sent.'));
}

export async function answerMeet(client: SupabaseClient, friend: string, answer: MeetAnswer) {
  const { error } = await client.rpc('answer_meet', { friend, answer });
  if (error) throw words(error, t('Your answer couldn’t be sent.'));
}

/** Friends near you who chose to be found (S-5). Your position is compared, never stored. */
export async function nearbyFriends(
  client: SupabaseClient,
  at: { lat: number; lng: number },
): Promise<NearbyFriend[]> {
  const { data, error } = await client.rpc('nearby_friends', { lat: at.lat, lng: at.lng });
  if (error) throw words(error, t('Nearby friends couldn’t be checked.'));
  return Array.isArray(data) ? (data as NearbyFriend[]) : [];
}

/** Opens the phone's own maps app at a friend's position (directions start there). */
export function directionsUrl(lat: number, lng: number, label: string, os: string): string {
  const q = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  return os === 'android'
    ? `geo:${q}?q=${q}(${encodeURIComponent(label)})`
    : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
}

/** "Until 15:30", "Until tomorrow 09:10", or "Until you stop". */
export function untilLabel(expiresAt: string | null, now = new Date()): string {
  if (!expiresAt) return t('Until you stop');
  const end = new Date(expiresAt);
  const time = end.toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' });
  return end.toDateString() === now.toDateString()
    ? `Until ${time}`
    : t('Until tomorrow {time}', { time });
}
