import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { world } from '../world.js';

// Request/response match Telstra's Loss of Connectivity v0 sandbox. Events are pushed to the
// notificationDestination in RollCall's assumed payload, signed with WEBHOOK_SECRET.
export default async function (app: FastifyInstance) {
  app.post('/loss-of-connectivity/v0/subscriptions', async (req, reply) => {
    const b = req.body as { monitoringType?: string; subscriptions?: { msisdn?: string[]; notificationDestination?: string }[] };
    const subs = b?.subscriptions;
    if (b?.monitoringType !== 'LOSS_OF_CONNECTIVITY' || !Array.isArray(subs) || !subs.every((s) => Array.isArray(s.msisdn) && s.notificationDestination))
      return reply.code(400).send({ errors: [{ code: 'FIELD_INVALID', issue: 'monitoringType LOSS_OF_CONNECTIVITY and subscriptions[].msisdn[] + notificationDestination required', location: 'body' }] });
    const out: { subscriptionId: string; msisdn: string; status: number; notificationDestination: string }[] = [];
    for (const s of subs) {
      const callbackUrl = s.notificationDestination!;
      // Re-subscribing the same callback replaces the old subscription.
      world.subscriptions = world.subscriptions.filter((x) => x.callbackUrl !== callbackUrl);
      const msisdns = s.msisdn!.map((m) => (m.startsWith('+') ? m : `+${m}`));
      world.subscriptions.push({ id: randomUUID(), msisdns, callbackUrl });
      for (const m of s.msisdn!) out.push({ subscriptionId: randomUUID(), msisdn: m, status: 201, notificationDestination: callbackUrl });
    }
    return reply.code(201).send({ 'correlation-id': req.headers['correlation-id'] ?? randomUUID(), status: 201, timeStamp: Date.now(), message: 'successful', subscriptions: out });
  });
}
