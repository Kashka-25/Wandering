import {
  BirthChartsRepository,
  LocalDatabase,
  migrate,
  SYNC_TABLES,
  type ServerRow,
  type SqlDriver,
  type SqlValue,
} from '@wandering/local-data';
import initSqlJs from 'sql.js';
import { publicUrl } from '@/lib/publicUrl';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import fixture from './rowanAvery.json';
import { rowanBirthInput } from './rowanBirth';

let sqlJs: ReturnType<typeof initSqlJs> | null = null;

/**
 * A fresh in-memory SQLite database in the visitor's browser (sql.js, WebAssembly), with the app's
 * real schema, filled with Rowan Avery's fictional data through each table's own sync code, just as
 * a phone fills its database when it downloads. Nothing is stored or sent: a reload or Reset starts
 * over.
 */
export async function openDemoDatabase(): Promise<LocalDatabase> {
  sqlJs ??= initSqlJs({ locateFile: () => publicUrl('sql-wasm.wasm') });
  const SQL = await sqlJs;
  const db = new SQL.Database();
  const bind = (params: readonly SqlValue[] = []) => params as SqlValue[];
  const driver: SqlDriver = {
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params) {
      db.run(sql, bind(params));
      return { changes: db.getRowsModified() };
    },
    async all<T>(sql: string, params?: readonly SqlValue[]) {
      const st = db.prepare(sql);
      try {
        st.bind(bind(params));
        const rows: T[] = [];
        while (st.step()) rows.push(st.getAsObject() as T);
        return rows;
      } finally {
        st.free();
      }
    },
    async first<T>(sql: string, params?: readonly SqlValue[]) {
      const rows = await this.all<T>(sql, params);
      return rows[0] ?? null;
    },
    async close() {
      db.close();
    },
  };
  const local = new LocalDatabase(driver);
  await migrate(local);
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
