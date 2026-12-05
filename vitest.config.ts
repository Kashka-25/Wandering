import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'supabase/functions/**/*.test.ts',
      'scripts/**/*.test.ts',
    ],
    // End-to-end tests need the local Supabase stack: run them with `npm run test:integration`.
    exclude: ['**/node_modules/**', '**/*.int.test.ts'],
  },
});
