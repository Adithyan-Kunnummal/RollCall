import type { FastifyInstance, FastifyReply } from 'fastify';
import { requireUser } from '../auth.js';
import { activeEvent, latestEvent } from '../db/repo/events.js';
import { bus } from '../services/bus.js';
import { buildList } from '../services/priorityEngine.js';
import { computeMetrics } from '../services/metrics.js';
import { status as scenarioStatus } from '../services/scenarioRunner.js';

const clients = new Set<{ eventId: string | null; reply: FastifyReply }>();

const write = (reply: FastifyReply, event: string, data: unknown) => reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

/** Recompute the ranked list + metrics for the current event and push to every subscriber. */
export function publishUpdate() {
  if (!clients.size) return;
  const ev = activeEvent() ?? latestEvent();
  const list = ev ? buildList(ev.id) : [];
  const metrics = ev ? computeMetrics(ev.id, list) : null;
  const scenario = scenarioStatus();
  for (const c of clients) {
    if (c.eventId && c.eventId !== ev?.id) continue;
    write(c.reply, 'list.updated', { eventId: ev?.id ?? null, list });
    write(c.reply, 'metrics.updated', { eventId: ev?.id ?? null, metrics });
    write(c.reply, 'scenario.updated', scenario);
  }
}

bus.on('signal', (s) => { for (const c of clients) write(c.reply, 'signal.received', s); });

export default async function (app: FastifyInstance) {
  const handler = (eventId: string | null) => async (req: { raw: { on: (e: string, f: () => void) => void } }, reply: FastifyReply) => {
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'access-control-allow-origin': '*' });
    const client = { eventId, reply };
    clients.add(client);
    const ping = setInterval(() => reply.raw.write(': ping\n\n'), 15000);
    req.raw.on('close', () => { clearInterval(ping); clients.delete(client); });
    publishUpdate();
    return reply; // keep the connection open
  };
  app.get('/api/events/:id/stream', { preHandler: requireUser }, (req, reply) => handler((req.params as { id: string }).id)(req, reply));
  app.get('/api/stream', { preHandler: requireUser }, (req, reply) => handler(null)(req, reply));
}
