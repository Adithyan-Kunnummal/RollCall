import type { FastifyInstance } from 'fastify';
import { requireUser, userOf } from '../auth.js';
import { config } from '../config.js';
import { makeLocationVerification } from '../adapters/locationVerification.js';
import { activeEvent, latestEvent, zones } from '../db/repo/events.js';
import { audit } from '../services/audit.js';

// Default circle: Wattle Creek town centre, used when no zone has been declared yet.
const DEFAULT_CIRCLE = { lat: -37.4, lng: 145.1, radiusM: 4000 };

/** One real call to Telstra's sandbox Location Verification, shown on the dashboard as proof of a live connection. */
export default async function (app: FastifyInstance) {
  app.addHook('preHandler', requireUser);
  app.get('/api/live-check', async () => ({ enabled: !!config.telstra.clientId, phone: config.telstra.liveCheckPhone }));
  app.post('/api/live-check', async (req, reply) => {
    if (!config.telstra.clientId || !config.telstra.clientSecret) return reply.code(409).send({ error: 'Set TELSTRA_CLIENT_ID and TELSTRA_CLIENT_SECRET in .env to enable the live check.' });
    const ev = activeEvent() ?? latestEvent();
    const zone = ev ? zones(ev.id)[0] : undefined;
    const circle = zone?.circles[0] ?? DEFAULT_CIRCLE;
    const lv = makeLocationVerification('LIVE', config.telstra.sandboxUrl);
    const started = Date.now();
    try {
      const r = await lv.verify(config.telstra.liveCheckPhone, circle);
      const out = { ok: true, result: r.verificationResult, matchRate: r.matchRate ?? null, ms: Date.now() - started, at: new Date().toISOString(), phone: config.telstra.liveCheckPhone, radiusM: circle.radiusM, zoneVersion: zone?.version ?? null, endpoint: 'POST /location-verification/verify (Telstra sandbox)' };
      audit(userOf(req), 'LIVE_CHECK', { eventId: ev?.id ?? null, detail: { result: out.result, ms: out.ms } });
      return out;
    } catch (e) {
      return { ok: false, error: (e as Error).message.slice(0, 300), ms: Date.now() - started, at: new Date().toISOString(), phone: config.telstra.liveCheckPhone };
    }
  });
}
