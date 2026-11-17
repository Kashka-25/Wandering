import type { PullCursor, PushItem, PushResult, ServerRow, SyncTransport } from './sync';

/**
 * Calls a Postgres function through the API and returns its JSON result.
 * In the app this wraps `supabase.rpc(name, args)`. It must throw on any
 * error, so the sync run is retried later.
 */
export type RpcCaller = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

const SYNCED_TABLES = new Set([
  'destinations',
  'destination_visits',
  'moments',
  'moment_photos',
  'expeditions',
  'expedition_documents',
  'routes',
  'journeys',
]);

function assertTable(table: string): void {
  // Function names are built from the table name, so only known tables are accepted.
  if (!SYNCED_TABLES.has(table)) throw new Error(`Table "${table}" is not synced`);
}

/** SyncTransport over the server's sync_push_<table> / sync_pull_<table> RPCs (RLS-enforced). */
export function rpcSyncTransport(rpc: RpcCaller): SyncTransport {
  return {
    async push(table: string, items: PushItem[]): Promise<PushResult[]> {
      assertTable(table);
      const out = await rpc(`sync_push_${table}`, { items });
      if (!Array.isArray(out)) throw new Error(`sync_push_${table} returned an unexpected result`);
      return out as PushResult[];
    },
    async pull(table: string, since: PullCursor | null, limit: number): Promise<ServerRow[]> {
      assertTable(table);
      const out = await rpc(`sync_pull_${table}`, {
        since_updated_at: since?.updated_at ?? null,
        since_id: since?.id ?? null,
        max_rows: limit,
      });
      if (!Array.isArray(out)) throw new Error(`sync_pull_${table} returned an unexpected result`);
      return out as ServerRow[];
    },
  };
}
