import type { SqlDriver, SqlValue } from '@wandering/local-data';
import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Adapts expo-sqlite to the data layer's SqlDriver. All access is
 * serialised by LocalDatabase, so plain BEGIN/COMMIT is safe here and
 * withTransactionAsync (which is not isolated) is never used.
 */
export function expoSqliteDriver(db: SQLiteDatabase): SqlDriver {
  const p = (params?: readonly SqlValue[]) => (params ?? []) as SqlValue[];
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params) => {
      const r = await db.runAsync(sql, p(params));
      return { changes: r.changes };
    },
    all: <T>(sql: string, params?: readonly SqlValue[]) => db.getAllAsync<T>(sql, p(params)),
    first: <T>(sql: string, params?: readonly SqlValue[]) => db.getFirstAsync<T>(sql, p(params)),
    close: () => db.closeAsync(),
  };
}
