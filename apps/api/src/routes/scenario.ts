import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser, userOf } from '../auth.js';
import { pauseScenario, resetDemo, setSpeed, startScenario, status } from '../services/scenarioRunner.js';

const Speed = z.number().min(0.5).max(60);

export default async function (app: FastifyInstance) {
  app.addHook('preHandler', requireUser);
  app.get('/api/scenario', async () => status());
  app.post('/api/scenario/:name/start', async (req) => {
    const { name } = req.params as { name: string };
    const b = z.object({ speed: Speed.optional(), autoReplies: z.boolean().optional() }).parse(req.body ?? {});
    return startScenario(name, b, userOf(req));
  });
  app.post('/api/scenario/pause', async () => pauseScenario());
  app.post('/api/scenario/speed', async (req) => setSpeed(z.object({ speed: Speed }).parse(req.body).speed));
  app.post('/api/scenario/reset', async (req) => { await resetDemo(userOf(req)); return status(); });
}
