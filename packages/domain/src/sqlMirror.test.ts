import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESTINATION_STATUSES, canTransition } from './destinationStatus';

/**
 * The server enforces the same destination lifecycle as the app. This test
 * reads the allowed transitions from the SQL migration and fails if the
 * two ever drift apart.
 */
describe('SQL mirror of the destination lifecycle', () => {
  const dir = join(import.meta.dirname, '../../../supabase/migrations');
  const file = readdirSync(dir).find((f) => f.endsWith('_destinations.sql'));
  const sql = readFileSync(join(dir, file ?? 'missing'), 'utf8');
  const block = /-- transitions:begin([\s\S]*?)-- transitions:end/.exec(sql)?.[1] ?? '';
  const sqlPairs = new Set(
    [...block.matchAll(/\('(\w+)',\s*'(\w+)'\)/g)].map((m) => `${m[1]}->${m[2]}`),
  );

  it('finds the transitions block', () => {
    expect(sqlPairs.size).toBeGreaterThan(0);
  });

  it('matches packages/domain exactly', () => {
    const domainPairs = new Set<string>();
    for (const from of DESTINATION_STATUSES) {
      for (const to of DESTINATION_STATUSES)
        if (canTransition(from, to)) domainPairs.add(`${from}->${to}`);
    }
    expect([...sqlPairs].sort()).toEqual([...domainPairs].sort());
  });
});
