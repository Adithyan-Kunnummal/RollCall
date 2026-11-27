import { ms } from '../clock.js';
import { listPeople } from '../db/repo/people.js';
import { getEvent } from '../db/repo/events.js';
import { verifications, outreachFor, repliesFor } from '../db/repo/signals.js';
import type { ListRow } from './priorityEngine.js';

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** §6.5 — computed from the DB on every update. Times are simulated seconds. */
export function computeMetrics(eventId: string, rows: ListRow[]) {
  const event = getEvent(eventId);
  if (!event) return null;
  const declared = ms(event.declared_at);
  const firstCheck = new Map<string, number>();
  for (const v of verifications(eventId)) if (!firstCheck.has(v.person_id)) firstCheck.set(v.person_id, ms(v.checked_at));
  const firstContact = new Map<string, number>();
  for (const o of outreachFor(eventId)) if (o.sent_at && !firstContact.has(o.person_id)) firstContact.set(o.person_id, ms(o.sent_at));
  const repliedPeople = new Set(repliesFor(eventId).map((r) => r.person_id));

  const lvOf = (r: ListRow) => r.signals.lv?.result;
  const consented = rows.filter((r) => r.status !== 'UNKNOWN' || r.signals.lv);
  const allRanked = consented.length > 0 && consented.every((r) => firstCheck.has(r.personId));
  const contacted = [...firstContact.keys()];

  return {
    registered: listPeople().length,
    inScope: rows.length,
    checked: firstCheck.size,
    outsideZone: rows.filter((r) => lvOf(r) === 'FALSE').length,
    insideZone: rows.filter((r) => lvOf(r) === 'TRUE' || lvOf(r) === 'PARTIAL').length,
    unknown: rows.filter((r) => lvOf(r) === 'UNKNOWN' || lvOf(r) === 'ERROR').length,
    callsAvoided: rows.filter((r) => lvOf(r) === 'FALSE').length,
    doorKnocksPrioritised: rows.filter((r) => r.tier === 'Act now' || r.tier === 'Next').length,
    timeToFirstRankedListS: allRanked ? Math.round((Math.max(...consented.map((r) => firstCheck.get(r.personId)!)) - declared) / 1000) : null,
    medianTimeToContactS: (() => { const m = median(contacted.map((p) => firstContact.get(p)! - declared)); return m === null ? null : Math.round(m / 1000); })(),
    replyRate: contacted.length ? Math.round((contacted.filter((p) => repliedPeople.has(p)).length / contacted.length) * 100) : null,
    signalsExplainedByOutage: rows.filter((r) => r.status === 'IN_ZONE_UNREACHABLE_OUTAGE').length,
    tiers: Object.fromEntries(['Act now', 'Next', 'Watch', 'Low', 'Resolved'].map((t) => [t, rows.filter((r) => r.tier === t).length])),
  };
}
