import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const Fastify = (await import('fastify')).default;
const { world, resetWorld, setClock, emitConnectivity, iso, now } = await import('./world.js');

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'warn' } });

await app.register((await import('./routes/locationVerification.js')).default);
await app.register((await import('./routes/networkAvailability.js')).default);
await app.register((await import('./routes/lossOfConnectivity.js')).default);
await app.register((await import('./routes/controlCenter.js')).default);
await app.register((await import('./routes/reachability.js')).default);

// ---- Simulation control (mock-only; a real network has no such endpoints) ----
app.get('/health', async () => ({ ok: true, mock: true }));
app.get('/_control/state', async () => ({ now: iso(), phones: world.phones.size, devices: Object.fromEntries(world.devices), outages: world.outages, subscriptions: world.subscriptions.length }));
app.post('/_control/reset', async () => { resetWorld(); return { ok: true }; });
app.post('/_control/clock', async (req) => { setClock(req.body as { simNow: number; speed: number; paused: boolean }); return { ok: true, now: iso() }; });

app.post('/_control/outages', async (req) => {
  const o = req.body as { id: string; type: 'PLANNED' | 'UNPLANNED'; technology: string[]; postcodes: string[]; suburbs: string[]; likelyCause: string };
  world.outages = world.outages.filter((x) => x.id !== o.id);
  world.outages.push({ ...o, startTime: iso(), estimatedRestoreTime: iso(now() + 3 * 3600e3) });
  return { ok: true };
});
app.delete('/_control/outages/:id', async (req) => {
  const { id } = req.params as { id: string };
  world.outages = world.outages.filter((x) => x.id !== id);
  return { ok: true };
});

app.post('/_control/devices/:iccid/:state', async (req, reply) => {
  const { iccid, state } = req.params as { iccid: string; state: string };
  const d = world.devices.get(iccid);
  if (!d || !['offline', 'online'].includes(state)) return reply.code(404).send({ error: 'unknown device or state' });
  d.online = state === 'online';
  if (d.online) { d.sessionStarted = iso(); d.sessionEnded = null; } else d.sessionEnded = iso();
  await emitConnectivity(d.msisdn, d.online ? 'CONNECTIVITY_RESTORED' : 'LOSS_OF_CONNECTIVITY', d.online ? undefined : ((req.body as { reasonCode?: string })?.reasonCode ?? 'NO_SIGNAL'));
  return { ok: true };
});

app.post('/_control/phones/:phone/move', async (req, reply) => {
  const { phone } = req.params as { phone: string };
  const p = world.phones.get(phone);
  if (!p) return reply.code(404).send({ error: 'unknown phone' });
  Object.assign(p, req.body);
  return { ok: true };
});

const port = Number(process.env.PORT_MOCKS ?? 4100);
await app.listen({ port, host: '127.0.0.1' });
console.log(`Mock Telstra/Cisco APIs on http://localhost:${port}`);
