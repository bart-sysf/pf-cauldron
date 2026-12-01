import { defineConfig } from 'vitest/config';

// scripts/*.test.mjs run with node --test. The 30 s timeout keeps the heavy catalog tests from flaking when the machine is busy.
// Files that stub globals, mock modules, use fake timers or fake IndexedDB keep their own module state; the rest share workers.
const isolated = [
  'tests/alchemist.test.ts', 'tests/client-catalog.test.ts', 'tests/extension.test.ts', 'tests/flash.test.ts', 'tests/storage.test.ts',
  'tests/sync-service.test.ts', 'tests/um-magus.test.ts', 'tests/um.test.ts', 'tests/witch.test.ts',
];

export default defineConfig({
  test: {
    testTimeout: 30_000,
    projects: [
      { test: { name: 'shared', include: ['tests/**/*.test.ts'], exclude: isolated, isolate: false } },
      { test: { name: 'isolated', include: isolated } },
    ],
  },
});
