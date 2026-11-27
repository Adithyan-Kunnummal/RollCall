import { config } from '../config.js';
import { clock, iso, ms } from '../clock.js';
import { adapters } from '../adapters/index.js';
import type { LvResponse } from '../adapters/locationVerification.js';
import { distanceM, pointInPolygon } from '../geo.js';
import { getPerson } from '../db/repo/people.js';
import { getEvent, zones } from '../db/repo/events.js';
import { insertVerification, verifications, type LvResult } from '../db/repo/signals.js';
import { audit } from './audit.js';
import { emitSignal, reachabilityCache } from './bus.js';
import { eligiblePeople } from './priorityEngine.js';

type Part = { result: LvResult; matchRate?: number | null; lastLocationTime?: string | null };

/** §5.1 — any TRUE → TRUE; else any PARTIAL (highest matchRate); else all FALSE → FALSE; else UNKNOWN (all ERROR → ERROR). */
export function combineResults(parts: Part[]): { result: LvResult; matchRate: number | null } {
  if (parts.some((p) => p.result === 'TRUE')) return { result: 'TRUE', matchRate: null };
  const partial = parts.filter((p) => p.result === 'PARTIAL');
  if (partial.length) return { result: 'PARTIAL', matchRate: Math.max(...partial.map((p) => p.matchRate ?? 0)) };
  if (parts.length && parts.every((p) => p.result === 'FALSE')) return { result: 'FALSE', matchRate: null };
  if (parts.length && parts.every((p) => p.result === 'ERROR')) return { result: 'ERROR', matchRate: null };
  return { result: 'UNKNOWN', matchRate: null };
}

// ---- Rate-limited queue: concurrency 5, ≤ LV_MAX_RPS calls per real second ----
const queue: { eventId: string; personId: string }[] = [];
const queued = new Set<string>();
const inFlight = new Set<string>();
const recentCalls: number[] = [];

async function acquire() {
  for (;;) {
    const t = Date.now();
    while (recentCalls.length && t - recentCalls[0] >= 1000) recentCalls.shift();
    if (recentCalls.length < config.lv.maxRps) { recentCalls.push(t); return; }
    await new Promise((r) => setTimeout(r, 1000 - (t - recentCalls[0]) + 5));
  }
}

export function enqueue(eventId: string, personIds: string[], front = false) {
  const items = personIds.filter((id) => !queued.has(id) && !inFlight.has(id)).map((personId) => ({ eventId, personId }));
  items.forEach((i) => queued.add(i.personId));
  if (front) queue.unshift(...items); else queue.push(...items);
  pump();
}

function pump() {
  while (inFlight.size < config.lv.concurrency && queue.length) {
    const { eventId, personId } = queue.shift()!;
    queued.delete(personId);
    inFlight.add(personId);
    checkPerson(eventId, personId)
      .catch((e) => console.error('LV check failed', e))
      .finally(() => { inFlight.delete(personId); pump(); });
  }
}

export function resetWorker() {
  queue.length = 0;
  queued.clear();
  reachabilityCache.clear();
}

/** One person's yes/no check against the current zone. Only during an ACTIVE event, only with consent. */
export async function checkPerson(eventId: string, personId: string) {
  const event = getEvent(eventId);
  const person = getPerson(personId);
  if (event?.status !== 'ACTIVE' || !person?.consent_location_check) return null;
  const zone = zones(eventId)[0];
  if (!zone) return null;

  // Nearest circle first: a phone at home usually answers TRUE on the first call.
  const circles = [...zone.circles].sort((a, b) => distanceM(person.home_lat, person.home_lng, a.lat, a.lng) - distanceM(person.home_lat, person.home_lng, b.lat, b.lng));
  const parts: Part[] = [];
  for (const c of circles) {
    await acquire();
    if (getEvent(eventId)?.status !== 'ACTIVE') return null;
    let r: LvResponse | { verificationResult: 'ERROR'; matchRate?: undefined; lastLocationTime?: undefined };
    try { r = await adapters.lv.verify(person.phone_e164, c); } catch { r = { verificationResult: 'ERROR' }; }
    if (r.verificationResult === 'UNKNOWN' || r.verificationResult === 'ERROR') {
      // One retry: a single transient UNKNOWN would otherwise turn a whole FALSE answer into UNKNOWN.
      await acquire();
      try { r = await adapters.lv.verify(person.phone_e164, c); } catch { r = { verificationResult: 'ERROR' }; }
    }
    parts.push({ result: r.verificationResult, matchRate: r.matchRate ?? null, lastLocationTime: r.lastLocationTime ?? null });
    if (r.verificationResult === 'TRUE') break;
  }
  const combined = combineResults(parts);
  const lastLocationTime = parts.map((p) => p.lastLocationTime).filter(Boolean).sort().at(-1) ?? null;
  const row = insertVerification({ event_id: eventId, person_id: personId, zone_version: zone.version, result: combined.result, match_rate: combined.matchRate, last_location_time: lastLocationTime, source: adapters.lv.source, checked_at: iso() });
  audit('system', 'LV_CHECK', { personId, eventId, detail: { result: combined.result, zoneVersion: zone.version, circlesChecked: parts.length } });

  if (adapters.reach.enabled) {
    try {
      const rr = await adapters.reach.retrieve(person.phone_e164);
      reachabilityCache.set(personId, { status: rr.reachabilityStatus, at: iso() });
    } catch { /* proposed API: absence is fine */ }
  }
  emitSignal('LV', { personId, result: combined.result });
  return row;
}

/** Queue anyone whose latest check is stale or for an older zone version. */
export function scheduleRechecks(eventId: string, now = clock.now()) {
  const zone = zones(eventId)[0];
  if (!zone || getEvent(eventId)?.status !== 'ACTIVE') return;
  const latest = new Map<string, { zone_version: number; checked_at: string }>();
  for (const v of verifications(eventId)) latest.set(v.person_id, v);
  const consented = eligiblePeople(eventId).filter((p) => p.consent_location_check);
  const never = consented.filter((p) => !latest.has(p.id));
  const stale = consented.filter((p) => { const l = latest.get(p.id); return l && (l.zone_version < zone.version || now - ms(l.checked_at) >= config.timing.recheckMs); });
  if (never.length) enqueue(eventId, never.map((p) => p.id), true);
  if (stale.length) enqueue(eventId, stale.map((p) => p.id));
}

/** Zone changed: drop the queue and check everyone now, people nearest the new area first. */
export function recheckAllNow(eventId: string) {
  const zone = zones(eventId)[0];
  const prev = zones(eventId)[1];
  queue.length = 0;
  queued.clear();
  const isNew = (p: { home_lat: number; home_lng: number }) => Number(!!prev && pointInPolygon(p.home_lat, p.home_lng, zone.polygon) && !pointInPolygon(p.home_lat, p.home_lng, prev.polygon));
  const people = eligiblePeople(eventId).filter((p) => p.consent_location_check);
  enqueue(eventId, people.sort((a, b) => isNew(b) - isNew(a)).map((p) => p.id));
}
