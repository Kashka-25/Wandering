export type SqlValue = string | number | null;

/**
 * The minimal async SQLite surface the data layer needs. It mirrors
 * expo-sqlite's SQLiteDatabase, so the app adapter is a thin pass-through.
 * Tests use Node's built-in SQLite.
 */
export interface SqlDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlValue[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null>;
  close?(): Promise<void>;
}

/** Statement access inside a transaction. Calls run immediately, without queueing. */
export type Tx = SqlDriver;

/**
 * Serialises every database operation through one queue.
 *
 * expo-sqlite's withTransactionAsync is not isolated: any query issued while
 * it is open joins the transaction. A single queue makes BEGIN…COMMIT blocks
 * truly atomic with respect to the rest of the app, including the sync engine
 * and the background tracker.
 */
export class LocalDatabase {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly driver: SqlDriver) {}

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]> {
    return this.enqueue(() => this.driver.all<T>(sql, params));
  }

  first<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null> {
    return this.enqueue(() => this.driver.first<T>(sql, params));
  }

  /** Closes the database after any queued work finishes. */
  close(): Promise<void> {
    return this.enqueue(async () => {
      await this.driver.close?.();
    });
  }

  /** Runs `fn` atomically. Nothing else touches the database until it commits or rolls back. */
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      await this.driver.exec('BEGIN IMMEDIATE');
      try {
        const out = await fn(this.driver);
        await this.driver.exec('COMMIT');
        return out;
      } catch (error) {
        await this.driver.exec('ROLLBACK');
        throw error;
      }
    });
  }
}
