// Live smoke test of Network Availability + Loss of Connectivity adapters (reads .env). Never prints secrets.
// Run with NA_BASE_URL / LOC_BASE_URL pointing at the sandbox (or the mocks) to test either.
import { config } from '../src/config.js';
import { networkAvailability } from '../src/adapters/networkAvailability.js';
import { lossOfConnectivity } from '../src/adapters/lossOfConnectivity.js';

console.log(`NA base=${config.na.baseUrl}  LOC base=${config.loc.baseUrl}  oauth=${config.telstra.clientId ? 'yes' : 'no'}`);
for (const a of [{ suburb: 'scarborough', state: 'WA', postcode: '6019' }, { suburb: 'Bellbird Flat', state: 'VIC', postcode: '3778' }]) {
  try { console.log(`NA ${a.suburb}:`, JSON.stringify(await networkAvailability.outages([a]))); } catch (e) { console.log(`NA ${a.suburb} error:`, (e as Error).message); }
}
try { console.log('LOC subscribe:', JSON.stringify(await lossOfConnectivity.subscribe(['+61470000100', '+61470000101'], 'https://example.com/rollcall-webhook'))); } catch (e) { console.log('LOC error:', (e as Error).message); }
