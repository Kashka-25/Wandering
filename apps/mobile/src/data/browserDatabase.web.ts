import { LocalDatabase, migrate, type SqlDriver, type SqlValue } from '@wandering/local-data';
import initSqlJs from 'sql.js';
import { publicUrl } from '@/lib/publicUrl';

let sqlJs: ReturnType<typeof initSqlJs> | null = null;

/**
 * A fresh SQLite database held in memory in this browser tab (sql.js, WebAssembly), with the app's
 * real schema. Used by the laptop version (your atlas, downloaded by the normal sync) and by the
 * web demo (Rowan's example data). Nothing is written to the computer: closing the tab or signing
 * out discards it.
 */
export async function openBrowserDatabase(): Promise<LocalDatabase> {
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
  // Same rules as on the phone.
  await driver.exec('PRAGMA foreign_keys = ON;');
  const local = new LocalDatabase(driver);
  await migrate(local);
  return local;
}
