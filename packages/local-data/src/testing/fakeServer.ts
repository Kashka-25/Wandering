import type { PullCursor, PushItem, PushResult, ServerRow, SyncTransport } from '../sync';

const PAYLOAD_KEYS = [
  'name',
  'lat',
  'lng',
  'place_ref',
  'description',
  'intention',
  'notes',
  'status',
  'tags',
  'est_start',
  'est_end',
] as const;

/**
 * Test double for the server's sync RPCs. It follows the same rules as
 * sync_push_destinations / sync_pull_destinations in supabase/migrations,
 * which pgTAP tests cover against real Postgres:
 * - every row written in one push shares one timestamp (Postgres now())
 * - a version check against base_updated_at
 * - a repeated upsert with identical content counts as success
 * - deletes leave tombstones
 * - pull pages by (updated_at, id)
 */
export class FakeSyncServer implements SyncTransport {
  rows = new Map<string, ServerRow>();
  private tick = 0;
  /** Set to make the next call fail like a dropped connection. */
  failNext: 'before' | 'after-apply' | null = null;
  /** Runs while a push is "in flight", to simulate the user editing during upload. */
  duringPush: (() => Promise<void>) | null = null;
  rejectIds = new Set<string>();

  private nextTimestamp(): string {
    this.tick++;
    const micros = String(this.tick).padStart(6, '0');
    return `2026-11-04T12:00:00.${micros}+00:00`;
  }

  /** Simulates another device writing directly on the server. */
  serverWrite(id: string, patch: Partial<ServerRow>): ServerRow {
    const cur = this.rows.get(id);
    if (!cur) throw new Error('no such row');
    const next = { ...cur, ...patch, updated_at: this.nextTimestamp() };
    this.rows.set(id, next);
    return next;
  }

  async push(_table: string, items: PushItem[]): Promise<PushResult[]> {
    if (this.failNext === 'before') {
      this.failNext = null;
      throw new Error('Network request failed');
    }
    if (this.duringPush) {
      const hook = this.duringPush;
      this.duringPush = null;
      await hook();
    }
    const ts = this.nextTimestamp();
    const results: PushResult[] = items.map((item) => this.apply(item, ts));
    if (this.failNext === 'after-apply') {
      this.failNext = null;
      throw new Error('Network request failed');
    }
    return results;
  }

  private apply(item: PushItem, ts: string): PushResult {
    if (this.rejectIds.has(item.id))
      return { id: item.id, status: 'rejected', reason: 'check violation' };
    const cur = this.rows.get(item.id);
    if (item.op === 'upsert') {
      if (!cur) {
        const row = {
          ...pick(item.payload),
          id: item.id,
          created_at: ts,
          updated_at: ts,
          deleted_at: null,
        } as ServerRow;
        this.rows.set(item.id, row);
        return { id: item.id, status: 'ok', row };
      }
      const sameContent = item.base_updated_at === null && sameAs(cur, item.payload);
      if (sameContent) return { id: item.id, status: 'ok', row: cur };
      if (cur.updated_at !== item.base_updated_at)
        return { id: item.id, status: 'conflict', row: cur };
      const row = { ...cur, ...pick(item.payload), updated_at: ts };
      this.rows.set(item.id, row);
      return { id: item.id, status: 'ok', row };
    }
    if (!cur) return { id: item.id, status: 'ok', row: null };
    if (cur.deleted_at) return { id: item.id, status: 'ok', row: cur };
    if (cur.updated_at !== item.base_updated_at)
      return { id: item.id, status: 'conflict', row: cur };
    const row = { ...cur, deleted_at: ts, updated_at: ts };
    this.rows.set(item.id, row);
    return { id: item.id, status: 'ok', row };
  }

  async pull(_table: string, since: PullCursor | null, limit: number): Promise<ServerRow[]> {
    if (this.failNext === 'before') {
      this.failNext = null;
      throw new Error('Network request failed');
    }
    // Compare as instants, like Postgres timestamptz: the cursor may arrive as "...Z" while rows use "+00:00".
    const key = (ts: string, id: string): [number, string] => [micros(ts), id];
    const after = (a: [number, string], b: [number, string]) =>
      a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
    return [...this.rows.values()]
      .filter((r) => !since || after(key(r.updated_at, r.id), key(since.updated_at, since.id)))
      .sort((a, b) => (after(key(a.updated_at, a.id), key(b.updated_at, b.id)) ? 1 : -1))
      .slice(0, limit);
  }
}

/** Microseconds since the epoch for an ISO timestamp with up to 6 fractional digits. */
function micros(ts: string): number {
  const frac = /\.(\d+)/.exec(ts)?.[1] ?? '';
  const ms = Date.parse(ts.replace(/(\.\d{3})\d+/, '$1'));
  return ms * 1000 + Number(frac.slice(3, 6).padEnd(3, '0'));
}

function pick(p: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(PAYLOAD_KEYS.map((k) => [k, p[k] ?? null]));
}

function sameAs(row: ServerRow, payload: Record<string, unknown>): boolean {
  return PAYLOAD_KEYS.every(
    (k) => JSON.stringify(row[k] ?? null) === JSON.stringify(payload[k] ?? null),
  );
}
