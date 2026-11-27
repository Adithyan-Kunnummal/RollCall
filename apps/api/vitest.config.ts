import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: { DB_PATH: ':memory:', ENABLE_PROPOSED_REACHABILITY: 'false', LLM_API_KEY: '', MESSAGING_MODE: 'simulated', WEBHOOK_SECRET: 'test-secret', TZ_DISPLAY: 'Australia/Melbourne' },
    testTimeout: 20000,
  },
});
