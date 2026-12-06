import { keepLocalBlob } from '@/lib/localFiles';
import { findJpegMetadata } from './jpegMetadata';
import { t } from '@/i18n';

/** Longest side of a stored photo (same as the phone app). */
export const MAX_SIDE = 2048;
const QUALITY = 0.82;

export class PhotoProcessingError extends Error {}

/** Width and height after fitting the longest side within `maxSide`. Never enlarges. */
export function fitWithin(width: number, height: number, maxSide: number) {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest <= 0) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Web build: the photo chosen through the browser's file picker is drawn onto a canvas (which
 * applies its orientation), shrunk to `maxSide`, and saved as a brand-new JPEG. A canvas export
 * carries no EXIF, GPS, XMP or IPTC at all; the bytes are still checked, as on Android, and a
 * photo that somehow carries any is refused. The result is kept only in this tab's memory.
 */
export async function processPhoto(
  sourceUri: string,
  size: { width: number; height: number },
  id: string,
  maxSide: number = MAX_SIDE,
): Promise<{ localUri: string; width: number; height: number; bytes: number }> {
  void id;
  const source = await (await fetch(sourceUri)).blob();
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  try {
    const target = fitWithin(bitmap.width || size.width, bitmap.height || size.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PhotoProcessingError(t('This browser could not prepare the photo.'));
    ctx.drawImage(bitmap, 0, 0, target.width, target.height);
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', QUALITY),
    );
    if (!jpeg) throw new PhotoProcessingError(t('This browser could not prepare the photo.'));
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    if (findJpegMetadata(bytes).length > 0) {
      throw new PhotoProcessingError(
        t(
          'This photo still carried hidden details after processing, so it was not added. Try another photo.',
        ),
      );
    }
    return {
      localUri: keepLocalBlob(jpeg),
      width: target.width,
      height: target.height,
      bytes: bytes.length,
    };
  } finally {
    bitmap.close();
  }
}
