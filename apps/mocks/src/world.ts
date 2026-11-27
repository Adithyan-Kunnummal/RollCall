// Simulated "ground truth": where each synthetic phone really is, IoT device state, network outages.
// Only the mock server reads this. The RollCall API sees it only through the network-style APIs.
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const seed = (f: string) => JSON.parse(readFileSync(path.join(root, 'data/seed', f), 'utf8'));

export interface Phone { lat: number; lng: number; place: string }
export interface Device { msisdn: string; imei: string; online: boolean; ratePlan: string; communicationPlan: string; sessionStarted: string; sessionEnded: string | null }
export interface Outage { id: string; type: 'PLANNED' | 'UNPLANNED'; technology: string[]; postcodes: string[]; suburbs: string[]; startTime: string; estimatedRestoreTime: string; likelyCause: string }
interface Subscription { id: string; msisdns: string[]; callbackUrl: string }

// Clock shared with the API's scenario runner so simulated timestamps line up.
const clock = { anchorReal: Date.now(), anchorSim: Date.now(), speed: 1, paused: false };
export function setClock(c: { simNow: number; speed: number; paused: boolean }) {
  Object.assign(clock, { anchorReal: Date.now(), anchorSim: c.simNow, speed: c.speed, paused: c.paused });
}
export const now = () => (clock.paused ? clock.anchorSim : clock.anchorSim + (Date.now() - clock.anchorReal) * clock.speed);
export const iso = (t = now()) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');

const town = seed('town.json') as { postcodes: { postcode: string; polygon: { coordinates: number[][][] } }[] };

export const world = {
  phones: new Map<string, Phone>(),
  devices: new Map<string, Device>(),
  outages: [] as Outage[],
  subscriptions: [] as Subscription[],
};

export function resetWorld() {
  const w = seed('world.json') as { phones: Record<string, Phone>; devices: Record<string, Omit<Device, 'sessionStarted' | 'sessionEnded'>> };
  world.phones = new Map(Object.entries(w.phones));
  world.devices = new Map(Object.entries(w.devices).map(([k, d]) => [k, { ...d, sessionStarted: iso(now() - 6 * 3600e3), sessionEnded: null }]));
  world.outages = [];
  // subscriptions survive a reset: the API subscribes once at startup, like a real integration.
}
resetWorld();

export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad, dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Postcode areas are rectangles in town.json, so a bounding-box test is exact.
export function postcodeAt(lat: number, lng: number): string | null {
  for (const p of town.postcodes) {
    const ring = p.polygon.coordinates[0];
    const lngs = ring.map((c) => c[0]), lats = ring.map((c) => c[1]);
    if (lng >= Math.min(...lngs) && lng <= Math.max(...lngs) && lat >= Math.min(...lats) && lat <= Math.max(...lats)) return p.postcode;
  }
  return null;
}

export const inOutage = (lat: number, lng: number) => {
  const pc = postcodeAt(lat, lng);
  return pc !== null && world.outages.some((o) => o.postcodes.includes(pc));
};

export const webhookSecret = process.env.WEBHOOK_SECRET ?? 'change-me';

export async function emitConnectivity(msisdn: string, eventType: 'LOSS_OF_CONNECTIVITY' | 'CONNECTIVITY_RESTORED', reasonCode?: string) {
  const body = JSON.stringify({ msisdn, eventType, reasonCode, eventTime: iso() });
  const signature = createHmac('sha256', webhookSecret).update(body).digest('hex');
  for (const sub of world.subscriptions.filter((s) => s.msisdns.includes(msisdn))) {
    try {
      await fetch(sub.callbackUrl, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rollcall-signature': signature }, body });
    } catch (e) {
      console.error(`webhook to ${sub.callbackUrl} failed`, (e as Error).message);
    }
  }
}
