import type { FastifyInstance } from 'fastify';
import { adapters } from '../adapters/index.js';
import { handleConnectivityEvent } from '../services/deviceWatchService.js';

export default async function (app: FastifyInstance) {
  // Keep the raw body in this plugin only: the HMAC must be computed over exact bytes.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    (req as unknown as { rawBody: string }).rawBody = body as string;
    try { done(null, JSON.parse(body as string)); } catch (e) { done(e as Error, undefined); }
  });

  app.post('/api/webhooks/loss-of-connectivity', async (req, reply) => {
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? '';
    const sig = req.headers['x-rollcall-signature'];
    if (!adapters.loc.verifySignature(raw, typeof sig === 'string' ? sig : undefined)) return reply.code(401).send({ error: 'Bad signature' });
    const ev = adapters.loc.parse(req.body);
    return handleConnectivityEvent(ev);
  });
}
