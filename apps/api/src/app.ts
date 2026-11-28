import Fastify from 'fastify';
import cors from '@fastify/cors';
import formbody from '@fastify/formbody';
import { ZodError } from 'zod';
import { login } from './auth.js';
import { adapterBadges } from './adapters/index.js';
import { llmMode } from './services/outreachAgent.js';
import { ConflictError } from './services/eventService.js';
import { clock } from './clock.js';
import events from './routes/events.js';
import people from './routes/people.js';
import signup from './routes/signup.js';
import webhooks from './routes/webhooks.js';
import replies from './routes/replies.js';
import scenario from './routes/scenario.js';
import stream from './routes/stream.js';
import liveCheck from './routes/liveCheck.js';

export async function buildApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ? { level: process.env.LOG_LEVEL ?? 'info' } : false });
  await app.register(cors, { origin: true });
  await app.register(formbody);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) return reply.code(400).send({ error: 'Validation failed', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    if (err instanceof ConflictError) return reply.code(409).send({ error: err.message });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) app.log.error(err);
    return reply.code(status).send({ error: status >= 500 ? 'Internal error' : (err as Error).message });
  });

  app.get('/api/health', async () => ({ ok: true, adapters: { ...adapterBadges(), outreachDrafting: llmMode }, clock: clock.state() }));
  app.post('/api/login', async (req, reply) => {
    const { name, password } = (req.body ?? {}) as { name?: string; password?: string };
    const token = name?.trim() && password ? login(name.trim().slice(0, 60), password) : null;
    if (!token) return reply.code(401).send({ error: 'Wrong name or password' });
    return { token, name: name!.trim().slice(0, 60) };
  });

  for (const r of [events, people, signup, webhooks, replies, scenario, stream, liveCheck]) await app.register(r);
  return app;
}
