import type { FastifyInstance } from 'fastify';
import { requireUser, userOf } from '../auth.js';
import { config } from '../config.js';
import { makeLocationVerification } from '../adapters/locationVerification.js';
import { makeNetworkAvailability, type Area } from '../adapters/networkAvailability.js';
import { subscribeConnectivity } from '../adapters/lossOfConnectivity.js';
import { activeEvent, latestEvent, zones } from '../db/repo/events.js';
import { listDevices, listPeople } from '../db/repo/people.js';
import { postcodeOf, stateOf, suburbOf } from '../geo.js';
import { audit } from '../services/audit.js';

// Default circle: Wattle Creek town centre, used when no zone has been declared yet.
const DEFAULT_CIRCLE = { lat: -37.4, lng: 145.1, radiusM: 4000 };

type Check = { ok: true; ms: number; summary: string; detail: unknown } | { ok: false; ms: number; error: string };

async function timed(fn: () => Promise<{ summary: string; detail: unknown }>): Promise<Check> {
  const t = Date.now();
  try {
    const r = await fn();
    return { ok: true, ms: Date.now() - t, ...r };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, error: (e as Error).message.slice(0, 300) };
  }
}

/**
 * One real call to each featured Telstra API in the developer sandbox, shown on the dashboard as proof
 * of a live connection. Independent of LV_MODE/NA_MODE/LOC_MODE: the bushfire scenario stays on mocks.
 */
export default async function (app: FastifyInstance) {
  app.addHook('preHandler', requireUser);
  app.get('/api/live-check', async () => ({ enabled: !!config.telstra.clientId, phone: config.telstra.liveCheckPhone }));
  app.post('/api/live-check', async (req, reply) => {
    if (!config.telstra.clientId || !config.telstra.clientSecret) return reply.code(409).send({ error: 'Set TELSTRA_CLIENT_ID and TELSTRA_CLIENT_SECRET in .env to enable the live check.' });
    const base = config.telstra.sandboxUrl;
    const ev = activeEvent() ?? latestEvent();
    const zone = ev ? zones(ev.id)[0] : undefined;
    const circle = zone?.circles[0] ?? DEFAULT_CIRCLE;

    const areas = new Map<string, Area>();
    for (const p of listPeople()) {
      const postcode = postcodeOf(p.home_address), suburb = suburbOf(p.home_address), state = stateOf(p.home_address);
      if (postcode && suburb && state) areas.set(postcode, { suburb, state, postcode });
    }
    const devices = listDevices().map((d) => d.msisdn);

    const [lv, na, loc] = await Promise.all([
      timed(async () => {
        const r = await makeLocationVerification('LIVE', base).verify(config.telstra.liveCheckPhone, circle);
        const label = { TRUE: 'in zone', FALSE: 'outside zone', PARTIAL: `partly in zone (${r.matchRate ?? '?'}%)`, UNKNOWN: 'unable to locate' }[r.verificationResult];
        return { summary: `${config.telstra.liveCheckPhone}: ${r.verificationResult} (${label})${zone ? `, zone v${zone.version}` : ''}`, detail: r };
      }),
      timed(async () => {
        const list = [...areas.values()];
        const outages = await makeNetworkAvailability('LIVE', base).outages(list);
        return { summary: `${list.map((a) => a.suburb).join(', ')}: ${outages.length ? `${outages.length} current outage${outages.length > 1 ? 's' : ''}` : 'no current outages'}`, detail: outages };
      }),
      timed(async () => {
        // Telstra only accepts a public https callback; a localhost demo can't receive pushes, so say so.
        const isPublic = config.publicBaseUrl.startsWith('https://');
        const callback = isPublic ? `${config.publicBaseUrl}/api/webhooks/loss-of-connectivity` : 'https://example.com/rollcall/webhooks/loss-of-connectivity';
        const r = await subscribeConnectivity(base, true, devices, callback);
        return { summary: `${r.subscriptionIds.length} of ${devices.length} devices registered${r.failed.length ? `, ${r.failed.length} failed` : ''}${isPublic ? '' : ' (placeholder callback: this demo runs on localhost)'}`, detail: r };
      }),
    ]);

    const out = { at: new Date().toISOString(), lv, na, loc };
    audit(userOf(req), 'LIVE_CHECK', { eventId: ev?.id ?? null, detail: { lv: lv.ok, na: na.ok, loc: loc.ok } });
    return out;
  });
}
