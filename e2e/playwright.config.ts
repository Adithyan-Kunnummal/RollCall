import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 120_000,
  use: { baseURL: 'http://localhost:5173', viewport: { width: 1920, height: 1080 } },
  // Reuses `pnpm dev` if it's already running; otherwise starts it.
  webServer: { command: 'pnpm dev', url: 'http://localhost:5173', reuseExistingServer: true, cwd: '..', timeout: 120_000 },
});
