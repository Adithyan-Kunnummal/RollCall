import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile) && !process.env.VITEST) process.loadEnvFile(envFile);

const env = (k: string, d = '') => process.env[k] ?? d;
const mode = (k: string): 'mock' | 'live' => ((process.env[k] ?? env('ADAPTER_MODE', 'mock')) === 'live' ? 'live' : 'mock');
const demo = env('DEMO_MODE', 'true') !== 'false';

const dbPath = env('DB_PATH', './data/rollcall.db');

export const config = {
  port: Number(env('PORT_API', '4000')),
  publicBaseUrl: env('PUBLIC_BASE_URL', 'http://localhost:4000'),
  dbPath: dbPath === ':memory:' ? dbPath : path.resolve(ROOT, dbPath),
  telstra: {
    clientId: env('TELSTRA_CLIENT_ID'),
    clientSecret: env('TELSTRA_CLIENT_SECRET'),
    // Dashboard "live check": one real sandbox call, independent of LV_MODE (the scenario stays on mocks).
    sandboxUrl: env('TELSTRA_SANDBOX_URL', 'https://prod.okapi.ogw.evolve.okapi.telstra.com/telstradev/v1/sandbox'),
    liveCheckPhone: env('LIVE_CHECK_PHONE', '+61400000001'),
  },
  lv: { mode: mode('LV_MODE'), baseUrl: env('LV_BASE_URL', 'http://localhost:4100'), token: env('LV_TOKEN'), maxRps: Number(env('LV_MAX_RPS', '5')), concurrency: 5 },
  na: { mode: mode('NA_MODE'), baseUrl: env('NA_BASE_URL', 'http://localhost:4100') },
  loc: { mode: mode('LOC_MODE'), baseUrl: env('LOC_BASE_URL', 'http://localhost:4100') },
  cc: {
    mode: mode('CC_MODE'),
    baseUrl: env('CC_BASE_URL', 'http://localhost:4100'),
    username: env('CC_USERNAME', 'demo'),
    apiKey: env('CC_API_KEY', 'demo'),
    // Best-known Control Center REST paths; kept together so they can be corrected quickly.
    paths: {
      device: (iccid: string) => `/rws/api/v1/devices/${iccid}`,
      sessionInfo: (iccid: string) => `/rws/api/v1/devices/${iccid}/sessionInfo`,
      sms: (iccid: string) => `/rws/api/v1/devices/${iccid}/smsMessages`,
    },
  },
  reachability: { enabled: env('ENABLE_PROPOSED_REACHABILITY', 'true') === 'true', baseUrl: env('REACH_BASE_URL', env('LV_BASE_URL', 'http://localhost:4100')) },
  webhookSecret: env('WEBHOOK_SECRET', 'change-me'),
  messaging: { mode: env('MESSAGING_MODE', 'simulated') as 'simulated' | 'twilio', sid: env('TWILIO_ACCOUNT_SID'), token: env('TWILIO_AUTH_TOKEN'), from: env('TWILIO_FROM') },
  llmApiKey: env('LLM_API_KEY'),
  demoPassword: env('DEMO_LOGIN_PASSWORD', 'rollcall'),
  mocksControlUrl: env('MOCKS_CONTROL_URL', `http://localhost:${env('PORT_MOCKS', '4100')}`),
  // Cadences in simulated milliseconds. Demo values per spec; production values otherwise.
  timing: {
    recheckMs: demo ? 30e3 : 10 * 60e3,
    noResponseMs: demo ? 60e3 : 10 * 60e3,
    retryMs: demo ? 20e3 : 5 * 60e3,
    outagePollMs: demo ? 5e3 : 60e3,
  },
  boundingFilterM: 20000,
  retentionDays: 7,
};

export const sourceOf = (m: 'mock' | 'live') => (m === 'mock' ? 'SIMULATED' : 'LIVE') as 'SIMULATED' | 'LIVE';
