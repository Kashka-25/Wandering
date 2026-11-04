import type { Tx } from './driver';

export type OutboxOp = 'upsert' | 'delete';

export interface OutboxEntry {
  seq: number;
  table_name: string;
  row_id: string;
  op: OutboxOp;
  payload: string;
  created_at: string;
  attempts: number;
  last_error: string | null;
  next_attempt_at: string | null;
}

/**
 * Queues a change for upload in the same transaction as the local write.
 *
 * Payloads carry the full row, so older unsent entries for the same row are
 * superseded and removed. The newest state is all the server needs.
 */
export async function enqueue(
  tx: Tx,
  entry: { table: string; rowId: string; op: OutboxOp; payload: unknown; now: string },
): Promise<void> {
  await tx.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ?', [
    entry.table,
    entry.rowId,
  ]);
  await tx.run(
    'INSERT INTO outbox (table_name, row_id, op, payload, created_at) VALUES (?, ?, ?, ?, ?)',
    [entry.table, entry.rowId, entry.op, JSON.stringify(entry.payload), entry.now],
  );
}

/** Drops queued changes for a row that never reached the server (e.g. created then deleted offline). */
export async function discardPending(tx: Tx, table: string, rowId: string): Promise<void> {
  await tx.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ?', [table, rowId]);
}

export async function hasPending(tx: Tx, table: string, rowId: string): Promise<boolean> {
  const row = await tx.first<{ n: number }>(
    'SELECT count(*) AS n FROM outbox WHERE table_name = ? AND row_id = ?',
    [table, rowId],
  );
  return (row?.n ?? 0) > 0;
}
