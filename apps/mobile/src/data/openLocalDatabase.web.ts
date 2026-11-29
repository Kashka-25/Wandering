import type { LocalDatabase } from '@wandering/local-data';
import * as Crypto from 'expo-crypto';
import { openDemoDatabase } from '@/demo/demoDatabase';
import { openBrowserDatabase } from './browserDatabase';
import { IS_DEMO } from '@/demo/demoMode';

/**
 * Web build (the laptop version). Your atlas is downloaded by the normal sync into a database held
 * in memory in this tab, and every change goes straight back to the server, so the phone sees it.
 * Nothing is written to the computer: closing the tab or signing out discards it. The hosted demo
 * fills the same kind of database with Rowan Avery's fictional data instead.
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
  void userId; // One tab, one signed-in person; the database lives only as long as the tab.
  if (IS_DEMO) return openDemoDatabase();
  return openBrowserDatabase();
}

export async function removeLocalData(userId: string): Promise<void> {
  void userId; // Nothing is written to the computer on the web.
}
