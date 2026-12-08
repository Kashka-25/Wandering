import type { SupabaseClient } from '@supabase/supabase-js';
import { uuidv7 } from '@wandering/local-data';
import { randomBytes } from '@/data/openLocalDatabase';
import { processPhoto } from '@/features/photos/processPhoto';
import { readLocalBytes } from '@/lib/localFiles';
import { removeLocalFile } from '@/features/photos/storageFiles';
import type { Audience } from './sharingApi';
import { t, tn } from '@/i18n';

/**
 * Stories (Phase 4c; PRODUCT_SPEC ST-1..ST-5; ADR 0006). Made on purpose, separately from anything
 * private; seen by the audience you choose until they end. Photos are re-encoded on the phone (no
 * EXIF, no GPS) before upload, and viewers get links that last ten minutes.
 */
export const STORY_BUCKET = 'story-media';
export const STORY_REACTIONS = ['❤️', '😍', '😂', '😮', '🙌', '🧭'] as const;
export type StoryReaction = (typeof STORY_REACTIONS)[number];
export const STORY_LENGTHS = [
  {
    value: '24',
    get label() {
      return t('1 day');
    },
  },
  {
    value: '72',
    get label() {
      return t('3 days');
    },
  },
  {
    value: '168',
    get label() {
      return t('7 days');
    },
  },
] as const;

export interface Story {
  id: string;
  mine: boolean;
  author: { id: string; handle: string; display_name: string; avatar_updated_at: string | null };
  body: string | null;
  place_label: string | null;
  photo_path: string | null;
  created_at: string;
  expires_at: string;
  my_reaction: StoryReaction | null;
  /** Only for your own Stories. */
  reactions: number | null;
  replies: number | null;
}

export interface StoryActivity {
  reactions: { emoji: StoryReaction; who: { id: string; display_name: string } }[];
  replies: {
    id: string;
    body: string;
    created_at: string;
    who: { id: string; display_name: string };
  }[];
}

function words(error: { message?: string; code?: string }, fallback: string): Error {
  if (['22023', '42501', 'P0001', '23514', 'demo'].includes(error.code ?? ''))
    return new Error(error.code === '23514' ? fallback : error.message);
  return new Error(
    /fetch|network/i.test(error.message ?? '')
      ? t('You’re offline. Connect and try again.')
      : fallback,
  );
}

export async function storyFeed(client: SupabaseClient): Promise<Story[]> {
  const { data, error } = await client.rpc('story_feed');
  if (error) throw words(error, t('Stories couldn’t be loaded.'));
  return Array.isArray(data) ? (data as Story[]) : [];
}

export async function storyPhotoUrl(client: SupabaseClient, path: string): Promise<string | null> {
  const { data, error } = await client.storage.from(STORY_BUCKET).createSignedUrl(path, 600);
  return error || !data ? null : data.signedUrl;
}

/** Posts a Story. With a photo: post, upload the cleaned file, then mark it ready. */
export async function postStory(
  client: SupabaseClient,
  input: {
    body: string;
    placeLabel: string;
    audience: Audience;
    members: string[];
    groups: string[];
    hours: 24 | 72 | 168;
    photo: { uri: string; width: number; height: number } | null;
  },
): Promise<string> {
  // Prepare the photo first, so a photo that can't be cleaned never leaves a half-made Story.
  let localUri: string | null = null;
  try {
    if (input.photo) {
      const processed = await processPhoto(
        input.photo.uri,
        { width: input.photo.width, height: input.photo.height },
        `story-${uuidv7(randomBytes)}`,
      );
      localUri = processed.localUri;
    }
    const { data, error } = await client.rpc('post_story', {
      body: input.body,
      place_label: input.placeLabel,
      audience: input.audience,
      members: input.members,
      groups: input.groups,
      hours: input.hours,
      with_photo: Boolean(localUri),
    });
    if (error) throw words(error, t('Your Story couldn’t be shared.'));
    const posted = data as { id: string; photo_path: string | null };
    if (localUri && posted.photo_path) {
      const bytes = await readLocalBytes(localUri);
      const { error: up } = await client.storage
        .from(STORY_BUCKET)
        .upload(posted.photo_path, bytes, { contentType: 'image/jpeg' });
      if (up) {
        await client.rpc('delete_story', { story: posted.id });
        throw new Error(
          t('The photo couldn’t be uploaded, so the Story wasn’t shared. Try again.'),
        );
      }
      const { error: ready } = await client.rpc('story_photo_ready', { story: posted.id });
      if (ready) throw words(ready, t('The photo couldn’t be finished. Try again.'));
    }
    return posted.id;
  } finally {
    if (localUri) removeLocalFile(localUri); // the app keeps no copy of a Story's photo
  }
}

export async function deleteStory(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client.rpc('delete_story', { story: id });
  if (error) throw words(error, t('That Story couldn’t be deleted.'));
}

export async function reactToStory(
  client: SupabaseClient,
  id: string,
  emoji: StoryReaction | null,
): Promise<void> {
  const { error } = await client.rpc('react_to_story', { story: id, emoji });
  if (error) throw words(error, t('That reaction couldn’t be sent.'));
}

export async function replyToStory(
  client: SupabaseClient,
  id: string,
  body: string,
): Promise<void> {
  const { error } = await client.rpc('reply_to_story', { story: id, body });
  if (error) throw words(error, t('Your reply couldn’t be sent.'));
}

export async function storyActivity(client: SupabaseClient, id: string): Promise<StoryActivity> {
  const { data, error } = await client.rpc('story_activity', { story: id });
  if (error) throw words(error, t('Replies couldn’t be loaded.'));
  const a = (data ?? {}) as Partial<StoryActivity>;
  return { reactions: a.reactions ?? [], replies: a.replies ?? [] };
}

/** "Ends in 5 h", "Ends in 2 days", "Ended". */
export function endsLabel(expiresAt: string, now = Date.now()): string {
  const ms = Date.parse(expiresAt) - now;
  if (ms <= 0) return t('Ended');
  const h = Math.ceil(ms / 3_600_000);
  if (h < 24) return t('Ends in {h} h', { h });
  const d = Math.round(h / 24);
  return tn(d, 'Ends in {count} day', 'Ends in {count} days');
}
