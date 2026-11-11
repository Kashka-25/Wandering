import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { Platform, Share } from 'react-native';

/**
 * Testing Wandering with friends (friends beta, 10 Nov 2026): inviting people, sending feedback,
 * and knowing which version you're on.
 */

/** Where friends can get the test app, if one has been set for this build (EXPO_PUBLIC_BETA_URL). */
export const BETA_URL = process.env.EXPO_PUBLIC_BETA_URL ?? '';

/** "Wandering 0.2.0 (build 2) · test version" */
export function versionLabel(): string {
  const cfg = Constants.expoConfig;
  const build = cfg?.android?.versionCode;
  return `Wandering ${cfg?.version ?? ''}${build ? ` (build ${build})` : ''} · test version`;
}

export function inviteMessage(handle: string | null, url = BETA_URL): string {
  return [
    'Come wandering with me! 🧭 Wandering is a private travel atlas where friends can meet up, only when they choose.',
    url
      ? `Get the Android test app here: ${url}\n(When your phone asks, allow installing it.)`
      : 'Ask me for the test app.',
    handle ? `Then sign up and find me as @${handle}.` : 'Then sign up and find me in Friends.',
  ].join('\n\n');
}

export async function myHandle(client: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await client.from('profiles').select('handle').eq('id', userId).single();
  return (data as { handle?: string } | null)?.handle ?? null;
}

/** Opens the phone's share sheet with an invitation. */
export async function inviteFriend(client: SupabaseClient, userId: string): Promise<void> {
  const handle = await myHandle(client, userId).catch(() => null);
  await Share.share({ message: inviteMessage(handle) });
}

export type FeedbackKind = 'bug' | 'idea' | 'love' | 'other';
export const FEEDBACK_KINDS: { value: FeedbackKind; label: string }[] = [
  { value: 'bug', label: 'Something’s wrong' },
  { value: 'idea', label: 'An idea' },
  { value: 'love', label: 'I love this' },
  { value: 'other', label: 'Other' },
];

/**
 * Saves the feedback, then asks the server to file it in Cassidy's Notion Build Notes. Filing is
 * best-effort: the note is safe once saved, and anything not filed is retried next time.
 */
export async function sendFeedback(
  client: SupabaseClient,
  body: string,
  kind: FeedbackKind = 'other',
): Promise<void> {
  const cfg = Constants.expoConfig;
  const { error } = await client.rpc('send_feedback', {
    body,
    app_version: `${cfg?.version ?? '?'} (${cfg?.android?.versionCode ?? '?'})`,
    platform: Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : 'web',
    kind,
  });
  if (error)
    throw new Error(
      error.code === 'P0001' || error.code === 'demo'
        ? error.message
        : /fetch|network/i.test(error.message)
          ? 'You’re offline. Your words are still here; try again when you’re connected.'
          : 'Your feedback couldn’t be sent. Try again.',
    );
  await client.functions.invoke('feedback-to-notion', { body: {} }).catch(() => undefined);
}
