import { uuidv7 } from '@wandering/local-data';
import * as ImagePicker from 'expo-image-picker';
import { randomBytes } from '@/data/openLocalDatabase';
import { processPhoto } from './processPhoto';
import { t } from '@/i18n';

export interface ProcessedPhoto {
  id: string;
  localUri: string;
  width: number;
  height: number;
  bytes: number;
}

export type PickResult =
  | { ok: true; photos: ProcessedPhoto[]; skipped: number }
  | { ok: false; message: string }
  | { ok: 'cancelled' };

/**
 * Lets the person choose photos from their gallery, or take one, then processes each one
 * (shrunk, re-encoded, checked for hidden metadata) before Wandering keeps it.
 */
export async function pickPhotos(from: 'library' | 'camera', limit: number): Promise<PickResult> {
  if (limit <= 0)
    return { ok: false, message: t('This Moment already has the most photos it can hold.') };
  let result: ImagePicker.ImagePickerResult;
  if (from === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted)
      return {
        ok: false,
        message: perm.canAskAgain
          ? t('Camera permission was not given.')
          : t('The camera is turned off for Wandering. You can allow it in your phone’s settings.'),
      };
    result = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 1, exif: false });
  } else {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      allowsMultipleSelection: true,
      selectionLimit: limit,
      quality: 1,
      exif: false,
    });
  }
  if (result.canceled) return { ok: 'cancelled' };

  const photos: ProcessedPhoto[] = [];
  let skipped = 0;
  for (const asset of result.assets.slice(0, limit)) {
    const id = uuidv7(randomBytes);
    try {
      photos.push({
        id,
        ...(await processPhoto(asset.uri, { width: asset.width, height: asset.height }, id)),
      });
    } catch {
      // Unreadable, unsupported, or still carrying metadata: skip it and keep the others.
      skipped++;
    }
  }
  return { ok: true, photos, skipped };
}
