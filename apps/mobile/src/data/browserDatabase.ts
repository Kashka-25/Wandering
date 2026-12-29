import type { LocalDatabase } from '@wandering/local-data';

/** The in-browser database exists only in the web build (browserDatabase.web.ts). */
export async function openBrowserDatabase(): Promise<LocalDatabase> {
  throw new Error('The browser database is only available in the web build.');
}
