// End-to-end tests against production builds of the web app and admin portal, on a phone-sized
// screen, with a throwaway API and in-memory database (apps/api/src/dev/e2e-stack.ts).
// Run from the repo root: pnpm test:e2e
import { defineConfig, devices } from '@playwright/test';

const API = 'http://localhost:4100';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5273',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'mobile-chrome', use: { ...devices['Pixel 7'] } }],
  webServer: [
    {
      command: 'pnpm --filter @vargani/api e2e:stack',
      url: `${API}/api/health`,
      timeout: 180_000,
      reuseExistingServer: false,
    },
    {
      command: 'pnpm --filter @vargani/web build && pnpm --filter @vargani/web exec vite preview --port 5273 --strictPort',
      url: 'http://localhost:5273',
      timeout: 180_000,
      reuseExistingServer: false,
      env: { VITE_API_PROXY_TARGET: API },
    },
    {
      command:
        'pnpm --filter @vargani/admin exec vite build && pnpm --filter @vargani/admin exec vite preview --port 5274 --strictPort',
      url: 'http://localhost:5274',
      timeout: 180_000,
      reuseExistingServer: false,
      env: { VITE_API_PROXY_TARGET: API },
    },
  ],
});
