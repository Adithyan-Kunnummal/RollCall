import { randomUUID } from 'node:crypto';
import { clock, iso } from '../clock.js';
import { config } from '../config.js';
import { db } from '../db/migrate.js';
import { coverCircles, type Polygon } from '../geo.js';
import { activeEvent, getEvent, insertEvent, insertZone, closeEventRow, zones } from '../db/repo/events.js';
import { audit } from './audit.js';
import { emitSignal } from './bus.js';
import { recheckAllNow, resetWorker } from './verificationWorker.js';

export class ConflictError extends Error {}

export function declareEvent(input: { name: string; hazard: 'BUSHFIRE' | 'FLOOD'; polygon: Polygon }, user: string) {
  if (activeEvent()) throw new ConflictError('An event is already active. Close it first.');
  const event = { id: randomUUID(), name: input.name, hazard: input.hazard, status: 'ACTIVE' as const, declared_at: iso(), closed_at: null };
  db.transaction(() => {
    insertEvent(event);
    addZone(event.id, input.polygon, 1);
  })();
  audit(user, 'EVENT_DECLARED', { eventId: event.id, detail: { name: event.name, hazard: event.hazard } });
  recheckAllNow(event.id);
  emitSignal('EVENT', { eventId: event.id });
  return event;
}

function addZone(eventId: string, polygon: Polygon, version: number) {
  const circles = coverCircles(polygon);
  insertZone({ id: randomUUID(), event_id: eventId, version, polygon, circles, created_at: iso() });
  return { version, circles };
}

export function updateZone(eventId: string, polygon: Polygon, user: string) {
  const event = getEvent(eventId);
  if (event?.status !== 'ACTIVE') throw new ConflictError('Event is not active');
  const version = (zones(eventId)[0]?.version ?? 0) + 1;
  const z = addZone(eventId, polygon, version);
  audit(user, 'ZONE_UPDATED', { eventId, detail: { version, circles: z.circles.length } });
  recheckAllNow(eventId);
  emitSignal('ZONE', { eventId, version });
  return z;
}

export function closeEvent(eventId: string, user: string) {
  const event = getEvent(eventId);
  if (event?.status !== 'ACTIVE') throw new ConflictError('Event is not active');
  closeEventRow(eventId, iso());
  resetWorker();
  audit(user, 'EVENT_CLOSED', { eventId });
  emitSignal('EVENT', { eventId, closed: true });
}

/** Retention: verification/outreach/reply rows of events closed > 7 days ago are purged. */
export function purgeClosedEvents(now = clock.now(), days = config.retentionDays) {
  const cutoff = new Date(now - days * 86400e3).toISOString();
  const old = db.prepare("SELECT id FROM event WHERE status = 'CLOSED' AND closed_at <= ?").all(cutoff) as { id: string }[];
  let purged = 0;
  db.transaction(() => {
    for (const { id } of old) for (const t of ['verification', 'outreach', 'reply']) purged += db.prepare(`DELETE FROM ${t} WHERE event_id = ?`).run(id).changes;
  })();
  if (old.length) audit('system', 'RETENTION_PURGE', { detail: { events: old.map((e) => e.id), rows: purged } });
  return { events: old.length, rows: purged };
}
