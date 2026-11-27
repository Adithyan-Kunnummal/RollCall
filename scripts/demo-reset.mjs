// Resets the demo: through the running API if it's up (also resets the mock network world),
// otherwise reseeds the database directly.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const env = existsSync('.env') ? Object.fromEntries(readFileSync('.env', 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {};
const base = `http://localhost:${env.PORT_API || 4000}/api`;
const password = env.DEMO_LOGIN_PASSWORD || 'rollcall';

try {
  const { token } = await (await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'demo-reset', password }) })).json();
  const res = await fetch(`${base}/scenario/reset`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}' });
  if (!res.ok) throw new Error(`reset failed: ${res.status}`);
  console.log('Demo reset via running API.');
} catch (e) {
  console.log(`API not reachable (${e.message}); reseeding the database directly.`);
  execSync('pnpm --filter @rollcall/api seed', { stdio: 'inherit' });
}
