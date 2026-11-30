import { defineConfig } from 'vitest/config';

// scripts/*.test.mjs run with node --test. The 30 s timeout keeps the heavy catalog tests from flaking when the machine is busy.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 } });
