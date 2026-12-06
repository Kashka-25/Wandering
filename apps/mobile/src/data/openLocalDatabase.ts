import { LocalDatabase, migrate } from '@wandering/local-data';
import * as Crypto from 'expo-crypto';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import { forgetDatabaseKey, getOrCreateDatabaseKey } from './databaseKey';
import { expoSqliteDriver } from './expoSqliteDriver';
import { t } from '@/i18n';

export class LocalStorageUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocalStorageUnavailableError';
  }
}

/** False on a phone: the encrypted database survives the app closing. True on the web (ADR 0019). */
export const LOCAL_DATA_IS_EPHEMERAL = false;

export const randomBytes = (n: number) => Crypto.getRandomBytes(n);

export const databaseFileName = (userId: string) =>
  `wandering-${userId.replace(/[^a-zA-Z0-9-]/g, '')}.db`;

/**
 * Opens (creating if needed) the signed-in user's encrypted database.
 *
 * - One file per user, so a second account on the same phone never sees the first one's data.
 * - SQLCipher with a raw 256-bit key from secure storage (ADR 0005).
 * - Fails closed: if the build lacks SQLCipher, PRAGMA key is silently
 *   ignored, so we check PRAGMA cipher_version and refuse to store personal
 *   data unencrypted.
 */
export async function openLocalDatabase(userId: string): Promise<LocalDatabase> {
  if (Platform.OS === 'web') {
    throw new LocalStorageUnavailableError(
      t(
        'Offline storage is available in the Android and iOS apps. The web preview does not store personal data.',
      ),
    );
  }
  const key = await getOrCreateDatabaseKey(userId);
  const native = await SQLite.openDatabaseAsync(databaseFileName(userId));
  try {
    await native.execAsync(t('PRAGMA key = "x\'{key}\'"', { key }));
    const cipher = await native.getFirstAsync<{ cipher_version: string }>(
      t('PRAGMA cipher_version'),
    );
    if (!cipher?.cipher_version) {
      throw new LocalStorageUnavailableError(
        t('This build cannot encrypt local data, so it will not store any.'),
      );
    }
    await native.execAsync(t('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;'));
    const db = new LocalDatabase(expoSqliteDriver(native));
    await migrate(db);
    return db;
  } catch (error) {
    await native.closeAsync().catch(() => undefined);
    throw error;
  }
}

/**
 * Removes this user's data from this phone: the database file and its key.
 * The server copy is untouched. The caller must close the database first,
 * and must warn the user about changes that have not synced yet.
 */
export async function removeLocalData(userId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  await SQLite.deleteDatabaseAsync(databaseFileName(userId)).catch((error: unknown) => {
    // Missing file means there is nothing to remove.
    if (!String(error).toLowerCase().includes('not found')) throw error;
  });
  await forgetDatabaseKey(userId);
}
