import type { FastifyInstance } from 'fastify';
import { world } from '../world.js';

// Schema is ASSUMED (see spec §5.2) until the published Telstra spec is available.
export default async function (app: FastifyInstance) {
  app.get('/network-availability/v1/outages', async (req) => {
    const q = req.query as { postcode?: string; technology?: string };
    const postcodes = q.postcode ? q.postcode.split(',').map((s) => s.trim()) : null;
    const tech = q.technology ? q.technology.split(',').map((s) => s.trim()) : null;
    return {
      outages: world.outages.filter(
        (o) => (!postcodes || o.postcodes.some((p) => postcodes.includes(p))) && (!tech || o.technology.some((t) => tech.includes(t))),
      ),
    };
  });
}
