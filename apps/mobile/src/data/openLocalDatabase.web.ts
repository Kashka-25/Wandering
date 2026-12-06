import { LocalDatabase, migrate, type SqlDriver } from '@wandering/local-data';
import * as Crypto from 'expo-crypto';
import { openDemoDatabase } from '@/demo/demoDatabase';
import { IS_DEMO } from '@/demo/demoMode';
import { forgetAllLocalBlobs } from '@/lib/localFiles';
import { openMemoryDriver } from './sqlJsDriver.web';
import { t } from '@/i18n';

/**
 * Web build (ADR 0019). Browsers cannot use SQLCipher, so the signed-in person's data lives in an
 * in-memory SQLite database (sql.js) inside their tab, and nothing personal is written to browser
 * storage. Each time the app opens, the sync engine downloads everything again from an empty
 * cursor; changes made here go up through the same outbox as on a phone. Closing the tab or signing
 * out throws the copy away. The hosted demo opens its fictional traveller instead.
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

/** True on the web: the database is gone when the tab closes, so unsynced changes need a warning. */
export const LOCAL_DATA_IS_EPHEMERAL = true;

export async function openLocalDatabase(
  userId: string,
  openDriver: () => Promise<SqlDriver> = openMemoryDriver,
): Promise<LocalDatabase> {
  if (IS_DEMO) return openDemoDatabase(); // The demo always opens the fictional traveller's data.
  if (!userId) throw new Error(t('No user.'));
  let driver: SqlDriver;
  try {
    driver = await openDriver();
  } catch {
    throw new LocalStorageUnavailableError(
      t(
        'This browser could not start Wandering’s database. Try an up-to-date Safari, Chrome or Firefox.',
      ),
    );
  }
  const db = new LocalDatabase(driver);
  try {
    await migrate(db);
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

/**
 * Nothing personal is kept in the browser: the in-memory database is closed by DataProvider on
 * sign-out, and with it every row. Photos picked in this tab are released here too.
 */
export async function removeLocalData(userId: string): Promise<void> {
  void userId;
  forgetAllLocalBlobs();
}
