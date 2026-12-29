import { LocalDatabase, migrate } from '@wandering/local-data';
import { openMemoryDriver } from './sqlJsDriver.web';

/**
 * A fresh SQLite database held in memory in this browser tab (sql.js, WebAssembly), with the app's
 * real schema. Used by the web demo (Rowan's example data). Nothing is written to the computer:
 * closing the tab discards it.
 */
export async function openBrowserDatabase(): Promise<LocalDatabase> {
  const local = new LocalDatabase(await openMemoryDriver());
  await migrate(local);
  return local;
}
