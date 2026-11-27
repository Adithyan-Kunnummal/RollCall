import { randomUUID } from 'node:crypto';
import { db } from '../db/migrate.js';
import { iso } from '../clock.js';

const ins = db.prepare('INSERT INTO audit_log (id, at, actor, action, person_id, event_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?)');

/** Append-only action log. Never pass phone coordinates in `detail` — RollCall never has any. */
export function audit(actor: string, action: string, opts: { personId?: string | null; eventId?: string | null; detail?: unknown } = {}) {
  ins.run(randomUUID(), iso(), actor, action, opts.personId ?? null, opts.eventId ?? null, JSON.stringify(opts.detail ?? {}));
}
