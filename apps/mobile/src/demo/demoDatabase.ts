import type { LocalDatabase } from '@wandering/local-data';

/** The demo database exists only in the web build (demoDatabase.web.ts). */
export async function openDemoDatabase(): Promise<LocalDatabase> {
  throw new Error('The demo runs only in the web build.');
}
