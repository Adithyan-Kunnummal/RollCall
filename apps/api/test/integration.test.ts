import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fakeLv, settle, zoneV1 } from './helpers.js';
import { ROOT } from '../src/config.js';
import { seed } from '../src/db/seed.js';
import { db } from '../src/db/migrate.js';
import { listPeople } from '../src/db/repo/people.js';
import { activeEvent } from '../src/db/repo/events.js';
import { replaceOutages, outreachFor } from '../src/db/repo/signals.js';
import { declareEvent, closeEvent } from '../src/services/eventService.js';
import { checkPerson, resetWorker } from '../src/services/verificationWorker.js';
import { buildList } from '../src/services/priorityEngine.js';
import { outreachStep, resetOutreach } from '../src/services/outreachAgent.js';
import { postcodeOf } from '../src/geo.js';
import { buildApp } from '../src/app.js';
import { adapters } from '../src/adapters/index.js';

const declare = () => declareEvent({ name: 'Test fire', hazard: 'BUSHFIRE', polygon: zoneV1 }, 'tester');
const outage3778 = { external_id: 'OUT-1', kind: 'UNPLANNED' as const, technology: '4G', postcodes: '["3778"]', suburbs: '["Bellbird Flat"]', starts_at: null, est_restore_at: null, cause: 'Power loss at site', source: 'SIMULATED', fetched_at: new Date().toISOString() };

beforeEach(() => {
  const e = activeEvent();
  if (e) closeEvent(e.id, 'tester');
  resetWorker();
  resetOutreach();
  seed();
});

describe('privacy: LV only during an ACTIVE event and only with consent', () => {
  it('never calls LV with no active event', async () => {
    const verify = fakeLv();
    const p = listPeople()[0];
    expect(await checkPerson('no-such-event', p.id)).toBeNull();
    expect(verify).not.toHaveBeenCalled();
  });

  it('never calls LV after the event closes', async () => {
    const verify = fakeLv();
    const e = declare();
    closeEvent(e.id, 'tester');
    await settle();
    verify.mockClear();
    expect(await checkPerson(e.id, listPeople()[0].id)).toBeNull();
    expect(verify).not.toHaveBeenCalled();
  });

  it('never calls LV for a person without consent', async () => {
    const p = listPeople()[0];
    db.prepare('UPDATE person SET consent_location_check = 0 WHERE id = ?').run(p.id);
    const verify = fakeLv();
    declare();
    await settle(400);
    expect(verify.mock.calls.some(([phone]) => phone === p.phone_e164)).toBe(false);
    expect(verify).toHaveBeenCalled(); // others were checked
  });

  it('no table stores phone coordinates: only person.home_lat/home_lng exist', () => {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    const geoCols = tables.flatMap(({ name }) => (db.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]).filter((c) => /(^|_)(lat|lng|lon|latitude|longitude)($|_)|coord|position/i.test(c.name)).map((c) => `${name}.${c.name}`));
    expect(geoCols.sort()).toEqual(['person.home_lat', 'person.home_lng']);
    const schema = readFileSync(path.join(ROOT, 'apps/api/src/db/schema.sql'), 'utf8');
    expect(schema).not.toMatch(/phone_lat|phone_lng|device_lat|device_lng/i);
  });

  it('no API response carries phone/device coordinates', async () => {
    fakeLv();
    const app = await buildApp();
    const { token } = (await app.inject({ method: 'POST', url: '/api/login', payload: { name: 'Sam', password: 'rollcall' } })).json();
    const h = { authorization: `Bearer ${token}` };
    const ev = (await app.inject({ method: 'POST', url: '/api/events', headers: h, payload: { name: 'Test fire', hazard: 'BUSHFIRE', polygon: zoneV1 } })).json();
    await settle(400);
    const pid = listPeople()[0].id;
    const bad: string[] = [];
    // Allowed: registered home address (`home`) and zone geometry (`zone`/`circles`/`polygon`), never anything else.
    const walk = (v: unknown, p: string[]) => {
      if (Array.isArray(v)) return v.forEach((x, i) => walk(x, [...p, String(i)]));
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
        if (/^(lat|lng|lon|latitude|longitude|coordinates)$/i.test(k) && !p.some((s) => ['home', 'zone', 'previousZone', 'circles', 'polygon', 'zonePresets', 'postcodes'].includes(s))) bad.push([...p, k].join('.'));
        walk(x, [...p, k]);
      }
    };
    for (const url of [`/api/events/${ev.id}/list`, `/api/events/${ev.id}/metrics`, `/api/events/${ev.id}/person/${pid}`, '/api/people', '/api/outbox', '/api/events/current', '/api/health']) {
      const res = await app.inject({ method: 'GET', url, headers: h });
      expect(res.statusCode, url).toBe(200);
      walk(res.json(), [url]);
    }
    expect(bad).toEqual([]);
    await app.close();
  });
});

describe('outreach and outages', () => {
  it('skips people in an outage area and resumes when the outage clears', async () => {
    fakeLv(() => 'TRUE');
    const e = declare();
    await settle(500);
    const target = listPeople().find((p) => postcodeOf(p.home_address) === '3778')!;
    replaceOutages([outage3778]);
    resetOutreach();
    await outreachStep(e.id);
    await settle();
    const row = buildList(e.id).find((r) => r.personId === target.id)!;
    expect(row.status).toBe('IN_ZONE_UNREACHABLE_OUTAGE');
    expect(outreachFor(e.id).filter((o) => o.person_id === target.id)).toHaveLength(0);
    // someone in 3777 was contacted
    expect(outreachFor(e.id).some((o) => postcodeOf(listPeople().find((p) => p.id === o.person_id)!.home_address) === '3777')).toBe(true);

    replaceOutages([]);
    await outreachStep(e.id);
    await settle();
    const msgs = outreachFor(e.id).filter((o) => o.person_id === target.id);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toContain(target.agreed_message_phrase);
  });

  it('LIKELY_LEFT people stay in the active list', async () => {
    fakeLv(() => 'FALSE');
    const e = declare();
    await settle(800);
    const list = buildList(e.id);
    const left = list.filter((r) => r.status === 'LIKELY_LEFT');
    expect(left.length).toBeGreaterThan(0);
    for (const r of left) expect(r.tier).not.toBe('Resolved');
  });
});

describe('webhook HMAC', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  beforeAll(async () => { app = await buildApp(); adapters.cc.device = async () => { throw new Error('offline in test'); }; });
  const body = JSON.stringify({ msisdn: '+61470000101', eventType: 'LOSS_OF_CONNECTIVITY', reasonCode: 'NO_SIGNAL', eventTime: '2026-11-30T03:05:00Z' });
  const post = (sig?: string) => app.inject({ method: 'POST', url: '/api/webhooks/loss-of-connectivity', headers: { 'content-type': 'application/json', ...(sig ? { 'x-rollcall-signature': sig } : {}) }, payload: body });

  it('rejects a missing signature', async () => expect((await post()).statusCode).toBe(401));
  it('rejects a bad signature', async () => expect((await post(createHmac('sha256', 'wrong').update(body).digest('hex'))).statusCode).toBe(401));
  it('rejects a signature over a different body', async () => expect((await post(createHmac('sha256', 'test-secret').update(body + ' ').digest('hex'))).statusCode).toBe(401));
  it('accepts a valid signature', async () => {
    const res = await post(createHmac('sha256', 'test-secret').update(body).digest('hex'));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });
});
