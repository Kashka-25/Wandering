import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { Platform, Share } from 'react-native';
import { t } from '@/i18n';

/**
 * Testing Wandering with friends (friends beta, 10 Nov 2026): inviting people, sending feedback,
 * and knowing which version you're on.
 */

/** Where friends can get the test app, if one has been set for this build (EXPO_PUBLIC_BETA_URL). */
export const BETA_URL = process.env.EXPO_PUBLIC_BETA_URL ?? '';

/**
 * The welcome page invites link to (EXPO_PUBLIC_WEB_APP_URL): install steps for iPhone and Android,
 * with the web app at app/. Defaults to the GitHub Pages site, so phone builds send it too.
 */
export const WEB_APP_URL =
  process.env.EXPO_PUBLIC_WEB_APP_URL ?? 'https://kashka-25.github.io/Wandering/';

/** "0.2.0 (2)" in the Android app, "0.2.0 (web)" in the browser. */
export function appVersion(os: string = Platform.OS): string {
  const cfg = Constants.expoConfig;
  return `${cfg?.version ?? '?'} (${os === 'web' ? 'web' : (cfg?.android?.versionCode ?? '?')})`;
}

/** "Wandering 0.2.0 (build 2) · test version", or "Wandering 0.2.0 · web test version". */
export function versionLabel(os: string = Platform.OS): string {
  const cfg = Constants.expoConfig;
  if (os === 'web')
    return t('Wandering {version} · web test version', { version: cfg?.version ?? '' });
  const build = cfg?.android?.versionCode;
  return build
    ? t('Wandering {version} (build {build}) · test version', {
        version: cfg?.version ?? '',
        build,
      })
    : t('Wandering {version} · test version', { version: cfg?.version ?? '' });
}

/**
 * The one link an invite sends: the welcome page (EXPO_PUBLIC_WEB_APP_URL), which shows how to
 * install Wandering on an iPhone or an Android phone. The Android download rides along after `#`
 * as `a=wandering-<hex>` (the test app's folder in staging's downloads bucket), so it never appears
 * on the public page itself and the page can only build a link into that bucket.
 */
export function inviteLink(url = BETA_URL, webUrl = WEB_APP_URL): string {
  if (!webUrl) return '';
  const folder = /\/downloads\/(wandering-[0-9a-f]{24})\/Wandering\.apk$/.exec(url)?.[1];
  return folder ? `${webUrl}#a=${folder}` : webUrl;
}

export function inviteMessage(handle: string | null, url = BETA_URL, webUrl = WEB_APP_URL): string {
  const link = inviteLink(url, webUrl);
  return [
    t(
      'Come wandering with me! 🧭 Wandering is a private travel atlas where friends can meet up, only when they choose.',
    ),
    link
      ? t('Open this on your phone to install it, on iPhone or Android: {link}', { link })
      : url
        ? t('Get the Android test app here: {url}\n(When your phone asks, allow installing it.)', {
            url,
          })
        : t('Ask me for the test app.'),
    handle
      ? t('Then sign up and find me as @{handle}.', { handle })
      : t('Then sign up and find me in Friends.'),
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

/** The platform recorded with feedback: the web app is always 'web', so Notion tags it (ADR 0019). */
export function feedbackPlatform(os: string = Platform.OS): 'android' | 'ios' | 'web' {
  return os === 'android' || os === 'ios' ? os : 'web';
}

export type FeedbackKind = 'bug' | 'idea' | 'love' | 'other';
export const FEEDBACK_KINDS: { value: FeedbackKind; label: string }[] = [
  {
    value: 'bug',
    get label() {
      return t('Something’s wrong');
    },
  },
  {
    value: 'idea',
    get label() {
      return t('An idea');
    },
  },
  {
    value: 'love',
    get label() {
      return t('I love this');
    },
  },
  {
    value: 'other',
    get label() {
      return t('Other');
    },
  },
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
  const { error } = await client.rpc('send_feedback', {
    body,
    app_version: appVersion(),
    platform: feedbackPlatform(),
    kind,
  });
  if (error)
    throw new Error(
      error.code === 'P0001' || error.code === 'demo'
        ? error.message
        : /fetch|network/i.test(error.message)
          ? t('You’re offline. Your words are still here; try again when you’re connected.')
          : t('Your feedback couldn’t be sent. Try again.'),
    );
  await client.functions.invoke('feedback-to-notion', { body: {} }).catch(() => undefined);
}
