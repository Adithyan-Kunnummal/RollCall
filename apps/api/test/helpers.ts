import { vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, config } from '../src/config.js';
import { adapters } from '../src/adapters/index.js';
import type { LvResponse } from '../src/adapters/locationVerification.js';

export const town = JSON.parse(readFileSync(path.join(ROOT, 'data/seed/town.json'), 'utf8'));
export const zoneV1 = town.zonePresets['wattle-creek-v1'].polygon;
export const zoneV2 = town.zonePresets['wattle-creek-v2-east'].polygon;

/** Replace the LV transport with a fake; no network, no rate limit. */
export function fakeLv(fn: (phone: string) => LvResponse['verificationResult'] = () => 'TRUE') {
  config.lv.maxRps = 10000;
  const verify = vi.fn(async (phone: string) => ({ verificationResult: fn(phone), lastLocationTime: new Date().toISOString() }) as LvResponse);
  adapters.lv = { source: 'SIMULATED', verify };
  return verify;
}

export const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));
