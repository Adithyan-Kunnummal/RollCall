import type { FastifyInstance } from 'fastify';
import { world, inOutage, iso } from '../world.js';

// PROPOSED: CAMARA Device Reachability Status (not a featured hackathon API).
export default async function (app: FastifyInstance) {
  app.post('/device-reachability-status/v1/retrieve', async (req, reply) => {
    const phoneNumber = (req.body as { device?: { phoneNumber?: string } })?.device?.phoneNumber;
    const phone = phoneNumber ? world.phones.get(phoneNumber) : undefined;
    if (!phone) return reply.code(404).send({ status: 404, code: 'IDENTIFIER_NOT_FOUND', message: 'Device identifier not found' });
    return { reachabilityStatus: inOutage(phone.lat, phone.lng) ? 'NOT_CONNECTED' : 'CONNECTED_DATA', lastStatusTime: iso() };
  });
}
