import { defineConfig } from 'vitest/config';

/**
 * Integration tests against a running local Supabase stack (npm run db:start).
 * They create throwaway accounts on the LOCAL stack only.
 */
export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.int.test.ts'],
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
