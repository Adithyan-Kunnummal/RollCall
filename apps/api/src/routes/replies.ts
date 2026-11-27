import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { config } from '../config.js';
import { adapters } from '../adapters/index.js';
import { activeEvent, latestEvent } from '../db/repo/events.js';
import { listPeople } from '../db/repo/people.js';
import { outreachFor, repliesFor } from '../db/repo/signals.js';
import { recordReply } from '../services/outreachAgent.js';

const SimReply = z.object({ personId: z.string().optional(), phone: z.string().optional(), raw: z.string().trim().min(1).max(480) }).refine((b) => b.personId || b.phone, 'personId or phone required');

export default async function (app: FastifyInstance) {
  app.post('/api/replies', async (req, reply) => {
    // Twilio inbound webhook (form-encoded, signed)
    if (req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) {
      if (config.messaging.mode !== 'twilio') return reply.code(404).send({ error: 'Twilio not enabled' });
      const params = req.body as Record<string, string>;
      const sig = req.headers['x-twilio-signature'];
      if (!adapters.messaging.verifyTwilio(`${config.publicBaseUrl}/api/replies`, params, typeof sig === 'string' ? sig : undefined)) return reply.code(401).send({ error: 'Bad signature' });
      recordReply({ phone: params.From, raw: params.Body ?? '' }, 'twilio');
      return reply.type('text/xml').send('<Response/>');
    }
    // Resident Simulator (demo login required)
    await requireUser(req, reply);
    if (reply.sent) return;
    const b = SimReply.parse(req.body);
    const r = recordReply(b, 'simulator');
    if (!r) return reply.code(404).send({ error: 'Unknown person' });
    return reply.code(201).send(r);
  });

  // Simulated outbox: every message per person, for the dashboard and the Resident Simulator.
  app.get('/api/outbox', { preHandler: requireUser }, async () => {
    const ev = activeEvent() ?? latestEvent();
    const people = listPeople();
    if (!ev) return { eventId: null, inboxes: people.map((p) => ({ personId: p.id, name: p.display_name, phone: p.phone_e164, trustedContact: p.trusted_contact_name, messages: [], replies: [] })) };
    const out = outreachFor(ev.id), reps = repliesFor(ev.id);
    return {
      eventId: ev.id,
      source: adapters.messaging.source,
      inboxes: people.map((p) => ({
        personId: p.id, name: p.display_name, phone: p.phone_e164, trustedContact: p.trusted_contact_name,
        messages: out.filter((o) => o.person_id === p.id).map((o) => ({ id: o.id, channel: o.channel, body: o.body, status: o.status, attempt: o.attempt, at: o.sent_at })),
        replies: reps.filter((r) => r.person_id === p.id).map((r) => ({ id: r.id, raw: r.raw, parsed: r.parsed, at: r.received_at })),
      })),
    };
  });
}
