import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { world } from '../world.js';

// Schema is ASSUMED (see spec §5.3). Events are pushed to callbackUrl, signed with WEBHOOK_SECRET.
export default async function (app: FastifyInstance) {
  app.post('/iot-loss-of-connectivity/v1/subscriptions', async (req, reply) => {
    const b = req.body as { msisdns?: string[]; callbackUrl?: string };
    if (!Array.isArray(b?.msisdns) || !b.callbackUrl) return reply.code(400).send({ code: 'INVALID_ARGUMENT', message: 'msisdns[] and callbackUrl required' });
    // Re-subscribing the same callback replaces the old subscription.
    world.subscriptions = world.subscriptions.filter((s) => s.callbackUrl !== b.callbackUrl);
    const sub = { id: randomUUID(), msisdns: b.msisdns, callbackUrl: b.callbackUrl };
    world.subscriptions.push(sub);
    return reply.code(201).send({ subscriptionId: sub.id, msisdns: sub.msisdns });
  });
}
