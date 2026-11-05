import { DatabaseSync } from 'node:sqlite';
import { randomBytes as nodeRandomBytes } from 'node:crypto';
import type { SqlDriver, SqlValue } from '../driver';

/** Test-only SqlDriver over Node's built-in SQLite (same SQL dialect as the device). */
export function nodeDriver(path = ':memory:'): SqlDriver & { close(): Promise<void> } {
  const db = new DatabaseSync(path);
  return {
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params: readonly SqlValue[] = []) {
      const r = db.prepare(sql).run(...params);
      return { changes: Number(r.changes) };
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    async first<T>(sql: string, params: readonly SqlValue[] = []) {
      return (db.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async close() {
      db.close();
    },
  };
}

export const testRandomBytes = (n: number) => new Uint8Array(nodeRandomBytes(n));
