import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { findJpegMetadata } from './jpegMetadata';
import { t } from '@/i18n';

/** Longest side of a stored photo. Enough for a full-screen view, far smaller than a camera original. */
export const MAX_SIDE = 2048;
const QUALITY = 0.82;

export class PhotoProcessingError extends Error {}

/** The app's private folder for photo files (not shared with the gallery or other apps). */
export function mediaDirectory(): Directory {
  const dir = new Directory(Paths.document, 'media');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

export const mediaFile = (id: string) => new File(mediaDirectory(), `${id}.jpg`);

/**
 * Turns a picked photo into the file Wandering keeps and uploads:
 *   1. decode and, if larger, shrink to MAX_SIDE on the longest side,
 *   2. re-encode as a new JPEG (which writes no EXIF, GPS or other metadata),
 *   3. check the bytes really carry no metadata, and refuse the photo if they do,
 *   4. save it in the app's private folder as `{id}.jpg`.
 * The original in the gallery is never changed.
 */
export async function processPhoto(
  sourceUri: string,
  size: { width: number; height: number },
  id: string,
  maxSide: number = MAX_SIDE,
): Promise<{ localUri: string; width: number; height: number; bytes: number }> {
  const context = ImageManipulator.manipulate(sourceUri);
  const longest = Math.max(size.width, size.height);
  if (longest > maxSide) {
    context.resize(
      size.width >= size.height
        ? { width: maxSide, height: null }
        : { width: null, height: maxSide },
    );
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY });

  const temp = new File(saved.uri);
  const bytes = await temp.bytes();
  const metadata = findJpegMetadata(bytes);
  if (metadata.length > 0) {
    temp.delete();
    throw new PhotoProcessingError(
      t(
        'This photo still carried hidden details after processing, so it was not added. Try another photo.',
      ),
    );
  }

  const dest = mediaFile(id);
  if (dest.exists) dest.delete();
  await temp.move(dest);
  return { localUri: dest.uri, width: saved.width, height: saved.height, bytes: bytes.length };
}
