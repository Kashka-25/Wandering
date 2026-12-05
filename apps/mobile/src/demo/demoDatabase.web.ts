import { LocalDatabase, migrate, SYNC_TABLES, type ServerRow } from '@wandering/local-data';
import { loadSqlJs, sqlJsDriver } from '@/data/sqlJsDriver.web';
import fixture from './rowanAvery.json';

/**
 * A fresh in-memory SQLite database in the visitor's browser (sql.js, WebAssembly), with the app's
 * real schema, filled with Rowan Avery's fictional data through each table's own sync code, just as
 * a phone fills its database when it downloads. Nothing is stored or sent: a reload or Reset starts
 * over.
 */
export async function openDemoDatabase(): Promise<LocalDatabase> {
  const SQL = await loadSqlJs();
  const local = new LocalDatabase(sqlJsDriver(new SQL.Database()));
  await migrate(local);
  const tables = fixture.tables as Record<string, ServerRow[] | undefined>;
  await local.transaction(async (tx) => {
    for (const spec of SYNC_TABLES) {
      for (const row of tables[spec.table] ?? [])
        await spec.applyServerRow(tx, row, fixture.userId);
    }
  });
  return local;
}
