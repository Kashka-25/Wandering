import type { SqlDriver, SqlValue } from '@wandering/local-data';
import initSqlJs from 'sql.js';
import { publicUrl } from '@/lib/publicUrl';

let sqlJs: ReturnType<typeof initSqlJs> | null = null;

/** sql.js (SQLite compiled to WebAssembly), loaded once per tab from public/sql-wasm.wasm. */
export function loadSqlJs(): ReturnType<typeof initSqlJs> {
  sqlJs ??= initSqlJs({ locateFile: () => publicUrl('sql-wasm.wasm') });
  return sqlJs;
}

type SqlJsDatabase = InstanceType<Awaited<ReturnType<typeof initSqlJs>>['Database']>;

/** The SqlDriver the local-data package expects, over an in-memory sql.js database. */
export function sqlJsDriver(db: SqlJsDatabase): SqlDriver {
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
      const rows = await driver.all<T>(sql, params);
      return rows[0] ?? null;
    },
    async close() {
      db.close();
    },
  };
  return driver;
}

/** A new, empty in-memory database. Nothing is written to the browser's storage. */
export async function openMemoryDriver(): Promise<SqlDriver> {
  const SQL = await loadSqlJs();
  const db = new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON;');
  return sqlJsDriver(db);
}
