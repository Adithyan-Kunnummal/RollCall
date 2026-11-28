// One live Location Verification call through the real adapter (reads .env). Never prints secrets.
import { config } from '../src/config.js';
import { locationVerification } from '../src/adapters/locationVerification.js';

const phone = process.argv[2] ?? '+61400004224';
console.log(`mode=${config.lv.mode} base=${config.lv.baseUrl} oauth=${config.telstra.clientId ? 'yes' : 'no'}`);
try {
  const r = await locationVerification.verify(phone, { lat: Number(process.argv[3] ?? -37.8136), lng: Number(process.argv[4] ?? 144.9631), radiusM: 2000 });
  console.log('result:', JSON.stringify(r));
} catch (e) {
  console.log('error:', (e as Error).message);
}
