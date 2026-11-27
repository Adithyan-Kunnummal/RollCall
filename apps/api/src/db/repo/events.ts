import { db } from '../migrate.js';
import type { Polygon, Circle } from '../../geo.js';

export interface Event { id: string; name: string; hazard: 'BUSHFIRE' | 'FLOOD'; status: 'ACTIVE' | 'CLOSED'; declared_at: string; closed_at: string | null }
export interface Zone { id: string; event_id: string; version: number; polygon: Polygon; circles: Circle[]; created_at: string }

export const getEvent = (id: string) => db.prepare('SELECT * FROM event WHERE id = ?').get(id) as Event | undefined;
export const activeEvent = () => db.prepare("SELECT * FROM event WHERE status = 'ACTIVE' ORDER BY declared_at DESC LIMIT 1").get() as Event | undefined;
export const latestEvent = () => db.prepare('SELECT * FROM event ORDER BY declared_at DESC LIMIT 1').get() as Event | undefined;
export const insertEvent = (e: Event) => db.prepare('INSERT INTO event (id, name, hazard, status, declared_at, closed_at) VALUES (@id, @name, @hazard, @status, @declared_at, @closed_at)').run(e);
export const closeEventRow = (id: string, at: string) => db.prepare("UPDATE event SET status = 'CLOSED', closed_at = ? WHERE id = ?").run(at, id);

export const insertZone = (z: Zone) =>
  db.prepare('INSERT INTO zone_version (id, event_id, version, geojson, lv_circles, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(z.id, z.event_id, z.version, JSON.stringify(z.polygon), JSON.stringify(z.circles), z.created_at);

/** All zone versions, newest first. */
export const zones = (eventId: string): Zone[] =>
  (db.prepare('SELECT * FROM zone_version WHERE event_id = ? ORDER BY version DESC').all(eventId) as { id: string; event_id: string; version: number; geojson: string; lv_circles: string; created_at: string }[]).map((r) => ({
    id: r.id, event_id: r.event_id, version: r.version, polygon: JSON.parse(r.geojson), circles: JSON.parse(r.lv_circles), created_at: r.created_at,
  }));
