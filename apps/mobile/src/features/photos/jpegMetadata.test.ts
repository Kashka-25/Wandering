import { findJpegMetadata, NotAJpegError } from './jpegMetadata';

const seg = (marker: number, payload: number[]) => {
  const len = payload.length + 2;
  return [0xff, marker, len >> 8, len & 0xff, ...payload];
};
const text = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const jpeg = (...segments: number[][]) =>
  new Uint8Array([0xff, 0xd8, ...segments.flat(), 0xff, 0xda, 0, 2, 0x12, 0x34, 0xff, 0xd9]);

const jfif = seg(0xe0, text('JFIF\0\u0001\u0001'));

describe('JPEG metadata check', () => {
  it('passes a clean re-encoded JPEG', () => {
    expect(findJpegMetadata(jpeg(jfif, seg(0xdb, [0, 1, 2])))).toEqual([]);
  });

  it('finds EXIF (where GPS lives)', () => {
    expect(findJpegMetadata(jpeg(jfif, seg(0xe1, [...text('Exif\0\0'), 0x4d, 0x4d])))).toEqual([
      'exif',
    ]);
  });

  it('finds XMP and Photoshop/IPTC blocks', () => {
    expect(
      findJpegMetadata(
        jpeg(
          seg(0xe1, text('http://ns.adobe.com/xap/1.0/\0<x/>')),
          seg(0xed, text('Photoshop 3.0\0')),
        ),
      ).sort(),
    ).toEqual(['iptc', 'xmp']);
  });

  it('ignores the same words inside the image data', () => {
    const bytes = jpeg(jfif);
    const withData = new Uint8Array([...bytes.slice(0, -2), ...text('Exif\0\0'), 0xff, 0xd9]);
    expect(findJpegMetadata(withData)).toEqual([]);
  });

  it('refuses something that is not a JPEG', () => {
    expect(() => findJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow(NotAJpegError);
  });
});
