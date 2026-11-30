import type { LocalDatabase } from '@wandering/local-data';
import { BirthChartsRepository, SYNC_TABLES, type ServerRow } from '@wandering/local-data';
import { openBrowserDatabase } from '@/data/browserDatabase';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import fixture from './rowanAvery.json';
import { rowanBirthInput } from './rowanBirth';

/**
 * A fresh in-memory SQLite database in the visitor's browser (sql.js, WebAssembly), with the app's
 * real schema, filled with Rowan Avery's fictional data through each table's own sync code, just as
 * a phone fills its database when it downloads. Nothing is stored or sent: a reload or Reset starts
 * over.
 */
export async function openDemoDatabase(): Promise<LocalDatabase> {
  const local = await openBrowserDatabase();
  const tables = fixture.tables as Record<string, ServerRow[] | undefined>;
  await local.transaction(async (tx) => {
    for (const spec of SYNC_TABLES) {
      for (const row of tables[spec.table] ?? [])
        await spec.applyServerRow(tx, row, fixture.userId);
    }
  });
  // The Celestial Atlas (while it's in development, only when switched on for the build).
  if (celestialEnabled()) {
    await new BirthChartsRepository({
      db: local,
      ownerId: fixture.userId,
      randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
    }).save(rowanBirthInput());
  }
  return local;
}
