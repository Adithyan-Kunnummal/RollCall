import { config } from './config.js';
import { buildApp } from './app.js';
import { listPeople } from './db/repo/people.js';
import { seed } from './db/seed.js';
import { startEngine } from './services/engine.js';
import { subscribeDevices } from './services/deviceWatchService.js';
import { adapterBadges } from './adapters/index.js';

if (!listPeople().length) console.log('Empty register — seeding synthetic demo data', seed());

const app = await buildApp({ logger: true });
await app.listen({ port: config.port, host: '127.0.0.1' });
console.log(`RollCall API on http://localhost:${config.port}`, adapterBadges());
void subscribeDevices();
startEngine();
