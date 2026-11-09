import type { LocalDatabase } from '@wandering/local-data';
import * as Crypto from 'expo-crypto';
import { openDemoDatabase } from '@/demo/demoDatabase';
import { IS_DEMO } from '@/demo/demoMode';

/**
 * Web build. The browser preview stores no personal data, so it never loads expo-sqlite. The one
 * exception is the hosted demo, which keeps fictional example data in memory in the visitor's tab.
 */
export class LocalStorageUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocalStorageUnavailableError';
  }
}

export const randomBytes = (n: number) => Crypto.getRandomBytes(n);

export const databaseFileName = (userId: string) =>
  `wandering-${userId.replace(/[^a-zA-Z0-9-]/g, '')}.db`;

export async function openLocalDatabase(userId: string): Promise<LocalDatabase> {
  void userId; // The demo always opens the fictional traveller's data.
  if (IS_DEMO) return openDemoDatabase();
  throw new LocalStorageUnavailableError(
    'Offline storage is available in the Android and iOS apps. The web preview does not store personal data.',
  );
}

export async function removeLocalData(userId: string): Promise<void> {
  void userId; // Nothing is stored on the web.
}
