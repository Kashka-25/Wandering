import type { SupabaseClient } from '@supabase/supabase-js';
import { PHOTO_BUCKET, type PhotoFiles } from '@wandering/local-data';
import { readLocalBytes, removeLocalFile } from '@/lib/localFiles';
import { t } from '@/i18n';

export { removeLocalFile };

/** Photo files in the owner's private Supabase Storage folder. */
export function storageFiles(client: SupabaseClient): PhotoFiles {
  return {
    async upload(objectPath, localUri) {
      const bytes = await readLocalBytes(localUri);
      const { error } = await client.storage
        .from(PHOTO_BUCKET)
        .upload(objectPath, bytes, { contentType: 'image/jpeg', upsert: false });
      // A retry after a lost reply finds the file already there: that is success.
      if (error && !/exists|duplicate/i.test(error.message)) throw new Error(error.message);
    },
    async remove(objectPath) {
      const { error } = await client.storage.from(PHOTO_BUCKET).remove([objectPath]);
      if (error) throw new Error(error.message);
    },
  };
}

/** A link to a photo that works for ten minutes, for downloading it onto another of the owner's devices. */
export async function signedPhotoUrl(client: SupabaseClient, objectPath: string): Promise<string> {
  const { data, error } = await client.storage.from(PHOTO_BUCKET).createSignedUrl(objectPath, 600);
  if (error || !data) throw new Error(t('The photo could not be fetched.'));
  return data.signedUrl;
}
