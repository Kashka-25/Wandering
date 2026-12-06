import { t } from '@/i18n';

/**
 * Web build (ADR 0019): a photo picked in the browser is kept only in this tab's memory, as a
 * `blob:` URL, until it is uploaded. Nothing is written to browser storage, and closing the tab or
 * signing out releases every one.
 */
const blobs = new Map<string, Blob>();

/** Keeps `blob` in memory and returns a `blob:` URL that works as an <Image> source. */
export function keepLocalBlob(blob: Blob): string {
  const uri = URL.createObjectURL(blob);
  blobs.set(uri, blob);
  return uri;
}

export async function readLocalBytes(uri: string): Promise<Uint8Array> {
  const blob = blobs.get(uri);
  if (!blob) throw new Error(t('This file is no longer in this browser tab.'));
  return new Uint8Array(await blob.arrayBuffer());
}

export function localFileExists(uri: string): boolean {
  return blobs.has(uri);
}

export function removeLocalFile(uri: string): void {
  if (!blobs.delete(uri)) return;
  try {
    URL.revokeObjectURL(uri);
  } catch {
    // ignore
  }
}

/** Releases every file kept in this tab (on sign-out). */
export function forgetAllLocalBlobs(): void {
  for (const uri of [...blobs.keys()]) removeLocalFile(uri);
}
