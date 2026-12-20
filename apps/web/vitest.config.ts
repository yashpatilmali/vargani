// Unit tests only (src/**/*.test.ts). End-to-end tests in e2e/ run with Playwright: pnpm test:e2e
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
