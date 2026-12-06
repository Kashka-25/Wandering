import { t } from '@/i18n';

/**
 * Finds metadata blocks in a JPEG that could reveal where or how a photo was taken: EXIF (which
 * holds GPS), XMP and Photoshop/IPTC. Wandering re-encodes photos before upload, which should
 * remove all of these. This check makes sure of it, so a photo with location data is never sent.
 */
export type MetadataKind = 'exif' | 'xmp' | 'iptc';

const startsWith = (bytes: Uint8Array, at: number, text: string) => {
  for (let i = 0; i < text.length; i++) if (bytes[at + i] !== text.charCodeAt(i)) return false;
  return true;
};

export class NotAJpegError extends Error {}

export function findJpegMetadata(bytes: Uint8Array): MetadataKind[] {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8)
    throw new NotAJpegError(t('Not a JPEG file.'));
  const found = new Set<MetadataKind>();
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) break; // not at a marker: the header part is over (or the file is damaged)
    const marker = bytes[i + 1] ?? 0;
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break; // end of image, or start of image data
    if (marker >= 0xd0 && marker <= 0xd7) {
      i += 2;
      continue;
    }
    const length = ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    if (length < 2) break;
    const data = i + 4;
    if (marker === 0xe1) {
      if (startsWith(bytes, data, 'Exif\0')) found.add('exif');
      else if (
        startsWith(bytes, data, 'http://ns.adobe.com/xap/') ||
        startsWith(bytes, data, 'http://ns.adobe.com/xmp')
      )
        found.add('xmp');
    } else if (marker === 0xed && startsWith(bytes, data, t('Photoshop 3.0'))) {
      found.add('iptc');
    }
    i += 2 + length;
  }
  return [...found];
}
