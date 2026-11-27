import type { FastifyInstance } from 'fastify';
import { randomInt } from 'node:crypto';
import { world, iso } from '../world.js';

// Cisco Control Center REST (best-known paths), HTTP Basic auth.
export default async function (app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/rws/') && !req.headers.authorization?.startsWith('Basic ')) {
      return reply.code(401).send({ errorMessage: 'Basic authentication required', errorCode: '10000001' });
    }
  });

  const find = (iccid: string) => world.devices.get(iccid);

  app.get('/rws/api/v1/devices/:iccid', async (req, reply) => {
    const { iccid } = req.params as { iccid: string };
    const d = find(iccid);
    if (!d) return reply.code(404).send({ errorMessage: 'Invalid ICCID', errorCode: '10000003' });
    return { iccid, imsi: `50501${iccid.slice(-10)}`, msisdn: d.msisdn, imei: d.imei, status: 'ACTIVATED', ratePlan: d.ratePlan, communicationPlan: d.communicationPlan, dateModified: d.sessionEnded ?? d.sessionStarted };
  });

  app.get('/rws/api/v1/devices/:iccid/sessionInfo', async (req, reply) => {
    const { iccid } = req.params as { iccid: string };
    const d = find(iccid);
    if (!d) return reply.code(404).send({ errorMessage: 'Invalid ICCID', errorCode: '10000003' });
    return { iccid, dateSessionStarted: d.sessionStarted, dateSessionEnded: d.sessionEnded, ipAddress: d.online ? `10.20.${randomInt(0, 255)}.${randomInt(1, 254)}` : null };
  });

  app.post('/rws/api/v1/devices/:iccid/smsMessages', async (req, reply) => {
    const { iccid } = req.params as { iccid: string };
    if (!find(iccid)) return reply.code(404).send({ errorMessage: 'Invalid ICCID', errorCode: '10000003' });
    return { smsMsgId: randomInt(1e8, 1e9), sentAt: iso() };
  });
}
