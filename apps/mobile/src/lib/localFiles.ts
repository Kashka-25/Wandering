import { File } from 'expo-file-system';
import { t } from '@/i18n';

/**
 * Files Wandering keeps on this device (photos, tickets), by URI. On a phone these are files in the
 * app's private folder; the web build keeps them in memory instead (localFiles.web.ts).
 */
export async function readLocalBytes(uri: string): Promise<Uint8Array> {
  return new File(uri).bytes();
}

export function localFileExists(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

/** Deletes a file in the app's folder if it is there. Never throws: a leftover file is harmless. */
export function removeLocalFile(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // ignore
  }
}

/** Web only (localFiles.web.ts): a phone keeps files in the app's folder instead. */
export function keepLocalBlob(blob: Blob): string {
  void blob;
  throw new Error(t('Only the web build keeps files in memory.'));
}

/** Web only: on a phone, files are removed with removeLocalData. */
export function forgetAllLocalBlobs(): void {}
