import type { SupabaseClient } from '@supabase/supabase-js';
import { uuidv7 } from '@wandering/local-data';
import * as ImagePicker from 'expo-image-picker';
import { randomBytes } from '@/data/openLocalDatabase';
import { processPhoto } from '@/features/photos/processPhoto';
import { readLocalBytes } from '@/lib/localFiles';
import { removeLocalFile } from '@/features/photos/storageFiles';
import { t } from '@/i18n';

export const AVATAR_BUCKET = 'avatars';
/** Avatars are small: 512 px is sharp at every size the app shows them. */
const AVATAR_SIDE = 512;

export const avatarPath = (userId: string) => `${userId}/avatar.jpg`;

/** A link to someone's avatar, valid for an hour, if the viewer may see their profile. */
export async function avatarUrl(client: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await client.storage
    .from(AVATAR_BUCKET)
    .createSignedUrl(avatarPath(userId), 3600);
  return error || !data ? null : data.signedUrl;
}

export type AvatarResult = { ok: true } | { ok: false; message: string } | { ok: 'cancelled' };

/**
 * Lets the person pick and crop a square photo, then processes it like every photo (shrunk,
 * re-encoded, checked for hidden metadata) and replaces their avatar.
 */
export async function chooseAvatar(client: SupabaseClient, userId: string): Promise<AvatarResult> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: 'images',
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    exif: false,
  });
  if (picked.canceled) return { ok: 'cancelled' };
  const asset = picked.assets[0];
  if (!asset) return { ok: 'cancelled' };

  let localUri: string | null = null;
  try {
    const processed = await processPhoto(
      asset.uri,
      { width: asset.width, height: asset.height },
      `avatar-${uuidv7(randomBytes)}`,
      AVATAR_SIDE,
    );
    localUri = processed.localUri;
    const bytes = await readLocalBytes(localUri);
    const { error: upError } = await client.storage
      .from(AVATAR_BUCKET)
      .upload(avatarPath(userId), bytes, { contentType: 'image/jpeg', upsert: true });
    if (upError)
      return { ok: false, message: t('Your photo could not be uploaded. Check your connection.') };
    const { error } = await client
      .from('profiles')
      .update({ avatar_updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (error)
      return {
        ok: false,
        message: t('Your photo was uploaded but could not be saved. Try again.'),
      };
    return { ok: true };
  } catch {
    return { ok: false, message: t('That photo could not be prepared safely. Try another one.') };
  } finally {
    if (localUri) removeLocalFile(localUri); // the app keeps no copy: the avatar lives on the server
  }
}

export async function removeAvatar(client: SupabaseClient, userId: string): Promise<AvatarResult> {
  const { error } = await client.storage.from(AVATAR_BUCKET).remove([avatarPath(userId)]);
  if (error)
    return { ok: false, message: t('Your photo could not be removed. Check your connection.') };
  const { error: e2 } = await client
    .from('profiles')
    .update({ avatar_updated_at: null })
    .eq('id', userId);
  if (e2)
    return {
      ok: false,
      message: t('Your photo was removed but your profile was not updated. Try again.'),
    };
  return { ok: true };
}
