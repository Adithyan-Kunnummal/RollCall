import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.js';
import { db } from './migrate.js';
import { insertPerson, insertDevice, type Person, type Device } from './repo/people.js';
import { iso } from '../clock.js';

const seedFile = (f: string) => JSON.parse(readFileSync(path.join(ROOT, 'data/seed', f), 'utf8'));

/** Wipe everything and load the synthetic register. Used by `pnpm seed` and scenario reset. */
export function seed() {
  const people = seedFile('people.json') as Omit<Person, 'created_at'>[];
  const devices = seedFile('devices.json') as Device[];
  db.transaction(() => {
    for (const t of ['audit_log', 'decision', 'reply', 'outreach', 'device_event', 'outage', 'verification', 'zone_version', 'event', 'device', 'person']) db.prepare(`DELETE FROM ${t}`).run();
    for (const p of people) insertPerson({ ...p, created_at: iso() });
    for (const d of devices) insertDevice(d);
  })();
  return { people: people.length, devices: devices.length };
}

if (process.argv[1]?.endsWith('seed.ts')) console.log('Seeded', seed());
