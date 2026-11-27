import { randomUUID } from 'node:crypto';
import { db } from '../migrate.js';

export type LvResult = 'TRUE' | 'FALSE' | 'PARTIAL' | 'UNKNOWN' | 'ERROR';
export interface Verification { id: string; event_id: string; person_id: string; zone_version: number; result: LvResult; match_rate: number | null; last_location_time: string | null; source: 'SIMULATED' | 'LIVE'; checked_at: string }
export interface OutageRow { id: string; external_id: string; kind: 'PLANNED' | 'UNPLANNED'; technology: string | null; postcodes: string; suburbs: string; starts_at: string | null; est_restore_at: string | null; cause: string | null; source: string; fetched_at: string }
export interface DeviceEvent { id: string; device_id: string; type: 'LOST_CONNECTIVITY' | 'RECONNECTED' | 'IMEI_CHANGED'; reason_code: string | null; event_time: string; source: string; received_at: string }
export interface Outreach { id: string; event_id: string; person_id: string; channel: 'SMS' | 'CALL' | 'TRUSTED_CONTACT_SMS'; body: string; status: 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED'; attempt: number; sent_at: string | null }
export type ReplyParsed = 'SAFE_LEFT' | 'SAFE_STAYING' | 'HELP' | 'UNCLEAR';
export interface Reply { id: string; event_id: string; person_id: string; raw: string; parsed: ReplyParsed; received_at: string }
export interface Decision { id: string; event_id: string; person_id: string; action: 'ASSIGN_TEAM' | 'MARK_CLEARED' | 'ESCALATE_000' | 'NOTE'; team: string | null; note: string | null; by_user: string; at: string }

const insert = (table: string, row: Record<string, unknown>) => {
  const cols = Object.keys(row);
  db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`).run(row);
  return row;
};
const id = () => randomUUID();

export const insertVerification = (v: Omit<Verification, 'id'>) => insert('verification', { id: id(), ...v }) as unknown as Verification;
export const verifications = (eventId: string) => db.prepare('SELECT * FROM verification WHERE event_id = ? ORDER BY checked_at').all(eventId) as Verification[];

export const activeOutages = () => db.prepare('SELECT * FROM outage').all() as OutageRow[];
export const replaceOutages = (rows: Omit<OutageRow, 'id'>[]) =>
  db.transaction(() => {
    db.prepare('DELETE FROM outage').run();
    for (const r of rows) insert('outage', { id: id(), ...r });
  })();

export const insertDeviceEvent = (e: Omit<DeviceEvent, 'id'>) => insert('device_event', { id: id(), ...e }) as unknown as DeviceEvent;
export const deviceEvents = () => db.prepare('SELECT * FROM device_event ORDER BY received_at').all() as DeviceEvent[];

export const insertOutreach = (o: Omit<Outreach, 'id'>) => insert('outreach', { id: id(), ...o }) as unknown as Outreach;
export const outreachFor = (eventId: string) => db.prepare('SELECT * FROM outreach WHERE event_id = ? ORDER BY sent_at').all(eventId) as Outreach[];

export const insertReply = (r: Omit<Reply, 'id'>) => insert('reply', { id: id(), ...r }) as unknown as Reply;
export const repliesFor = (eventId: string) => db.prepare('SELECT * FROM reply WHERE event_id = ? ORDER BY received_at').all(eventId) as Reply[];

export const insertDecision = (d: Omit<Decision, 'id'>) => insert('decision', { id: id(), ...d }) as unknown as Decision;
export const decisionsFor = (eventId: string) => db.prepare('SELECT * FROM decision WHERE event_id = ? ORDER BY at').all(eventId) as Decision[];

export const auditFor = (personId: string, eventId?: string) =>
  db.prepare('SELECT * FROM audit_log WHERE person_id = ? AND (? IS NULL OR event_id = ? OR event_id IS NULL) ORDER BY at').all(personId, eventId ?? null, eventId ?? null) as { id: string; at: string; actor: string; action: string; person_id: string; event_id: string | null; detail: string }[];
