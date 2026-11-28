import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { world, now, type Outage } from '../world.js';

const TZ = 'Australia/Melbourne';
/** ISO -> "2026-11-26 09:57:35 Australia/Melbourne", the format Telstra's API returns. */
const zoned = (isoTs: string) => `${new Date(isoTs).toLocaleString('sv-SE', { timeZone: TZ, hourCycle: 'h23' })} ${TZ}`;

// Matches Telstra's Network Availability v1 status endpoint (confirmed against the developer sandbox).
export default async function (app: FastifyInstance) {
  app.get('/network-availability/v1/status', async (req, reply) => {
    const q = req.query as { suburb?: string; state?: string; postcode?: string };
    const missing = (['suburb', 'state', 'postcode'] as const).find((k) => !q[k]);
    if (missing) return reply.code(400).send({ errors: [{ code: 'FIELD_MISSING', issue: 'Required query parameter is missing.', field: missing, location: 'query' }] });
    const item = (o: Outage) => ({
      state: q.state, suburb: q.suburb, postcode: q.postcode,
      start_timestamp: zoned(o.startTime), end_timestamp: zoned(o.estimatedRestoreTime),
      root_cause: o.likelyCause, duration: Math.round((Date.parse(o.estimatedRestoreTime) - Date.parse(o.startTime)) / 1000),
      description: 'Mobile services are currently unavailable.', is_planned: o.type === 'PLANNED', technology: o.technology.join('/'),
    });
    return {
      'correlation-id': req.headers['correlation-id'] ?? randomUUID(), status: 200, timestamp: now(),
      current: world.outages.filter((o) => o.postcodes.includes(q.postcode!)).map(item),
      past: [], near_future: [], far_future: [],
    };
  });
}
