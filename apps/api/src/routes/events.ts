import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser, userOf } from '../auth.js';
import { iso } from '../clock.js';
import { activeEvent, getEvent, latestEvent, zones } from '../db/repo/events.js';
import { getPerson, devicesForPerson } from '../db/repo/people.js';
import { auditFor, decisionsFor, insertDecision, outreachFor, repliesFor, verifications } from '../db/repo/signals.js';
import { postcodeOf } from '../geo.js';
import { audit } from '../services/audit.js';
import { emitSignal } from '../services/bus.js';
import { closeEvent, declareEvent, purgeClosedEvents, updateZone } from '../services/eventService.js';
import { buildList, hhmm } from '../services/priorityEngine.js';
import { computeMetrics } from '../services/metrics.js';

const PolygonSchema = z.object({
  type: z.literal('Polygon'),
  coordinates: z.array(z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(4)).length(1),
});
const EventBody = z.object({ name: z.string().min(3).max(120), hazard: z.enum(['BUSHFIRE', 'FLOOD']), polygon: PolygonSchema });
const DecisionBody = z.object({
  personId: z.string().min(1),
  action: z.enum(['ASSIGN_TEAM', 'MARK_CLEARED', 'ESCALATE_000', 'NOTE']),
  team: z.string().max(40).optional(),
  note: z.string().max(500).optional(),
});

const eventView = (id: string) => {
  const e = getEvent(id);
  if (!e) return null;
  const [zone, prev] = zones(id);
  return { ...e, zone: zone && { version: zone.version, polygon: zone.polygon, circles: zone.circles, createdAt: zone.created_at }, previousZone: prev ? { version: prev.version, polygon: prev.polygon } : null };
};

export default async function (app: FastifyInstance) {
  app.addHook('preHandler', requireUser);

  app.get('/api/events/current', async () => { const e = activeEvent() ?? latestEvent(); return e ? eventView(e.id) : null; });

  app.post('/api/events', async (req, reply) => {
    const b = EventBody.parse(req.body);
    const e = declareEvent(b, userOf(req));
    return reply.code(201).send(eventView(e.id));
  });

  app.post('/api/events/:id/zone', async (req) => {
    const { id } = req.params as { id: string };
    const { polygon } = z.object({ polygon: PolygonSchema }).parse(req.body);
    updateZone(id, polygon, userOf(req));
    return eventView(id);
  });

  app.post('/api/events/:id/close', async (req) => {
    const { id } = req.params as { id: string };
    closeEvent(id, userOf(req));
    return eventView(id);
  });

  app.post('/api/events/purge', async () => purgeClosedEvents());

  app.get('/api/events/:id/list', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!getEvent(id)) return reply.code(404).send({ error: 'Not found' });
    return buildList(id);
  });

  app.get('/api/events/:id/metrics', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!getEvent(id)) return reply.code(404).send({ error: 'Not found' });
    return computeMetrics(id, buildList(id));
  });

  // Timeline of signals, outreach, replies and decisions. No coordinates anywhere.
  app.get('/api/events/:id/person/:pid', async (req, reply) => {
    const { id, pid } = req.params as { id: string; pid: string };
    const p = getPerson(pid);
    if (!getEvent(id) || !p) return reply.code(404).send({ error: 'Not found' });
    const row = buildList(id).find((r) => r.personId === pid) ?? null;
    const timeline = [
      ...verifications(id).filter((v) => v.person_id === pid).map((v) => ({ at: v.checked_at, kind: 'LV_CHECK', text: `Network check (zone v${v.zone_version}): ${v.result}${v.match_rate ? ` (${v.match_rate}% match)` : ''}`, source: v.source })),
      ...outreachFor(id).filter((o) => o.person_id === pid).map((o) => ({ at: o.sent_at!, kind: 'OUTREACH', text: `Attempt ${o.attempt} via ${o.channel} — ${o.status}: “${o.body}”`, source: 'SIMULATED' })),
      ...repliesFor(id).filter((r) => r.person_id === pid).map((r) => ({ at: r.received_at, kind: 'REPLY', text: `Reply “${r.raw}” → ${r.parsed}`, source: 'SIMULATED' })),
      ...decisionsFor(id).filter((d) => d.person_id === pid).map((d) => ({ at: d.at, kind: 'DECISION', text: `${d.action}${d.team ? ` → ${d.team}` : ''}${d.note ? ` (${d.note})` : ''} by ${d.by_user}`, source: 'COORDINATOR' })),
      ...auditFor(pid, id).filter((a) => ['LOST_CONNECTIVITY', 'RECONNECTED', 'CC_EVIDENCE', 'CC_PING_SENT', 'OUTREACH_PAUSED_OUTAGE', 'OUTREACH_RESUMED'].includes(a.action)).map((a) => ({ at: a.at, kind: a.action, text: describeAudit(a.action, JSON.parse(a.detail)), source: JSON.parse(a.detail).source ?? 'SIMULATED' })),
    ].sort((a, b) => a.at.localeCompare(b.at));
    return {
      person: {
        id: p.id, name: p.display_name, address: p.home_address, postcode: postcodeOf(p.home_address), preferredChannel: p.preferred_channel,
        trustedContact: p.trusted_contact_name, needs: { power_dependent: p.power_dependent, mobility_limited: p.mobility_limited, lives_alone: p.lives_alone, cognitive_or_communication_need: p.cognitive_or_communication_need },
        devices: devicesForPerson(pid).map((d) => ({ kind: d.kind, label: d.label })),
        consent: { locationCheck: !!p.consent_location_check, deviceWatch: !!p.consent_device_watch, recordedAt: p.consent_recorded_at },
      },
      row,
      timeline,
    };
  });

  app.post('/api/events/:id/decisions', async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = DecisionBody.parse(req.body);
    if (getEvent(id)?.status !== 'ACTIVE') return reply.code(409).send({ error: 'Event is not active' });
    if (!getPerson(b.personId)) return reply.code(404).send({ error: 'Unknown person' });
    if (b.action === 'ASSIGN_TEAM' && !b.team) return reply.code(400).send({ error: 'team required' });
    const d = insertDecision({ event_id: id, person_id: b.personId, action: b.action, team: b.team ?? null, note: b.note ?? null, by_user: userOf(req), at: iso() });
    audit(userOf(req), 'DECISION', { personId: b.personId, eventId: id, detail: { action: b.action, team: b.team, note: b.note } });
    emitSignal('DECISION', { personId: b.personId, action: b.action });
    return reply.code(201).send({ ...d, reminder: b.action === 'ESCALATE_000' ? 'Recorded only. RollCall does not contact emergency services — call 000 directly.' : undefined });
  });
}

function describeAudit(action: string, d: Record<string, string>) {
  switch (action) {
    case 'LOST_CONNECTIVITY': return `${d.device} lost connectivity (${d.reasonCode ?? 'no reason'}) at ${hhmm(d.eventTime)}`;
    case 'RECONNECTED': return `${d.device} reconnected at ${hhmm(d.eventTime)}`;
    case 'CC_EVIDENCE': return `Cisco Control Center: SIM ${d.status}, last session ended ${d.lastSessionEnded ? hhmm(d.lastSessionEnded) : '—'}, IMEI ${d.imei}`;
    case 'CC_PING_SENT': return 'Wake-up SMS sent to device via Control Center';
    case 'OUTREACH_PAUSED_OUTAGE': return `Outreach paused — network outage in ${d.postcode}; flagged for visit`;
    case 'OUTREACH_RESUMED': return 'Outage cleared — outreach resumed';
    default: return action;
  }
}
