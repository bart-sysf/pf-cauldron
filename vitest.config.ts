import { defineConfig } from 'vitest/config';

// scripts/*.test.mjs run with node --test.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
