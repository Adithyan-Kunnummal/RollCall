// Probe Telstra sandbox paths (reads .env). Prints status + body only, never the token.
import { config } from '../src/config.js';
import { telstraAuthHeader } from '../src/adapters/telstraAuth.js';
import { randomUUID } from 'node:crypto';

const base = config.telstra.sandboxUrl;
const auth = await telstraAuthHeader(base);
const tries = process.argv.slice(2); // e.g. "GET /network-availability/outages" 'POST /x {"a":1}'
for (const t of tries) {
  const [method, path, ...rest] = t.split(' ');
  const body = rest.join(' ') || undefined;
  const res = await fetch(base + path, { method, headers: { ...auth, accept: process.env.PROBE_ACCEPT ?? '*/*', 'content-type': 'application/json', 'x-correlator': randomUUID(), 'correlation-id': randomUUID(), 'content-language': 'en-au', 'accept-charset': 'utf-8' }, body });
  console.log(`${method} ${path} -> ${res.status} ${(await res.text()).slice(0, 500)}`);
}
