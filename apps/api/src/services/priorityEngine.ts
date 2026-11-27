// Deterministic, explainable status + priority. Never an LLM.
import { config } from '../config.js';
import { clock, ms } from '../clock.js';
import { pointInPolygon, distanceToCirclesM, postcodeOf } from '../geo.js';
import { listPeople, listDevices, type Person, type Device } from '../db/repo/people.js';
import { getEvent, zones } from '../db/repo/events.js';
import { verifications, activeOutages, deviceEvents, outreachFor, repliesFor, decisionsFor, auditFor, type LvResult, type ReplyParsed } from '../db/repo/signals.js';
import { reachabilityCache } from './bus.js';

export type Status =
  | 'CLEARED' | 'NEEDS_HELP' | 'CONFIRMED_LEFT' | 'SAFE_STAYING' | 'DEVICE_SILENT_NO_OUTAGE'
  | 'IN_ZONE_UNREACHABLE_OUTAGE' | 'IN_ZONE_NO_RESPONSE' | 'IN_ZONE_CONTACTING' | 'LIKELY_LEFT' | 'UNKNOWN' | 'PENDING';
export type Tier = 'Act now' | 'Next' | 'Watch' | 'Low' | 'Resolved';

export interface Signals {
  consent: boolean;
  cleared?: { by: string; at: string };
  reply?: { parsed: ReplyParsed; raw: string; at: string };
  lv?: { result: LvResult; matchRate: number | null; at: string };
  device?: { kind: Device['kind']; label: string; since: string };
  outage?: { postcode: string; cause: string | null };
  outreach: { attempts: number; firstAt: string | null };
  homePostcode: string | null;
  homeInZone: boolean;
  homeInNewestPart: boolean;
}
export type Needs = Pick<Person, 'power_dependent' | 'mobility_limited' | 'lives_alone' | 'cognitive_or_communication_need'>;

const TZ = process.env.TZ_DISPLAY ?? 'Australia/Melbourne';
export const hhmm = (isoStr: string) => new Date(isoStr).toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const kindName = { MEDICAL_DEVICE: 'Medical device', ALARM_PENDANT: 'Alarm pendant', HOME_HUB: 'Home hub' } as const;

const inZoneLv = (r?: LvResult) => r === 'TRUE' || r === 'PARTIAL';
const unsureLv = (r?: LvResult) => r === 'UNKNOWN' || r === 'ERROR';

/** §6.2 — evaluated in order, first match wins. Only a coordinator decision can produce CLEARED. */
export function deriveStatus(s: Signals, now: number, noResponseMs = config.timing.noResponseMs): { status: Status; explanation: string } {
  const r = s.reply?.parsed;
  const replied = !!r && r !== 'UNCLEAR';
  const lv = s.lv?.result;
  const unclear = r === 'UNCLEAR' ? ` Unclear reply received: “${s.reply!.raw}”.` : '';

  if (s.cleared) return { status: 'CLEARED', explanation: `Cleared by ${s.cleared.by} at ${hhmm(s.cleared.at)}` };
  if (r === 'HELP') return { status: 'NEEDS_HELP', explanation: `Asked for help by reply at ${hhmm(s.reply!.at)}` };
  if (r === 'SAFE_LEFT' && lv === 'FALSE') return { status: 'CONFIRMED_LEFT', explanation: "Says they've left; network agrees phone is outside zone" };
  if (r === 'SAFE_STAYING') return { status: 'SAFE_STAYING', explanation: "In zone, says they're OK — recheck if zone worsens" };
  if (s.device && !s.outage)
    return { status: 'DEVICE_SILENT_NO_OUTAGE', explanation: `${s.device.label} went offline at ${hhmm(s.device.since)} with no network outage — possible power loss at home` };
  if ((inZoneLv(lv) || unsureLv(lv)) && s.outage && !replied)
    return { status: 'IN_ZONE_UNREACHABLE_OUTAGE', explanation: "Can't be reached — network outage in area. Phone contact won't work; consider a visit." + unclear };
  if (inZoneLv(lv) && !replied && s.outreach.attempts >= 1 && s.outreach.firstAt && now - ms(s.outreach.firstAt) >= noResponseMs)
    return { status: 'IN_ZONE_NO_RESPONSE', explanation: `Phone still in zone, no reply to ${s.outreach.attempts} attempt${s.outreach.attempts === 1 ? '' : 's'}` + unclear };
  if (inZoneLv(lv))
    return { status: 'IN_ZONE_CONTACTING', explanation: (r === 'SAFE_LEFT' ? "Says they've left, but network still sees phone in zone — contacting to check" : 'Phone in zone — contacting now') + unclear };
  if (lv === 'FALSE')
    return {
      status: 'LIKELY_LEFT',
      explanation: (s.homeInZone ? 'Phone outside zone — not confirmed safe. Awaiting reply.' : 'Phone outside zone; home address is also outside the current zone — not confirmed safe.') + unclear,
    };
  if (!s.lv && s.consent) return { status: 'PENDING', explanation: 'Awaiting first network check' };
  return { status: 'UNKNOWN', explanation: (s.consent ? "Network couldn't confirm — treat as possibly in zone" : 'No consent for network check — treat as possibly in zone') + unclear };
}

const statusPoints: Partial<Record<Status, number>> = {
  NEEDS_HELP: 60, DEVICE_SILENT_NO_OUTAGE: 45, IN_ZONE_UNREACHABLE_OUTAGE: 40, IN_ZONE_NO_RESPONSE: 35,
  UNKNOWN: 25, IN_ZONE_CONTACTING: 20, SAFE_STAYING: 5, LIKELY_LEFT: 5,
};

export const tierOf = (score: number, status: Status): Tier =>
  status === 'CLEARED' || status === 'CONFIRMED_LEFT' ? 'Resolved' : score >= 60 ? 'Act now' : score >= 35 ? 'Next' : score >= 15 ? 'Watch' : 'Low';

const fmtPts = (p: number) => `(${p > 0 ? '+' : '−'}${Math.abs(p)})`;

/** §6.4 — sum of components, capped at 100. Every contributing component adds a reason. */
export function score(status: Status, explanation: string, s: Signals, needs: Needs, declaredAt: string, now: number) {
  if (status === 'CLEARED' || status === 'CONFIRMED_LEFT') return { score: 0, tier: 'Resolved' as Tier, reasons: [explanation], explanation: `Resolved — ${explanation}.` };

  const parts: [string, number][] = [];
  const sp = statusPoints[status];
  if (sp) {
    const label =
      status === 'DEVICE_SILENT_NO_OUTAGE' ? `${kindName[s.device!.kind]} offline since ${hhmm(s.device!.since)} with no network outage in ${s.homePostcode}`
      : status === 'IN_ZONE_UNREACHABLE_OUTAGE' ? `Phone in zone but network outage in ${s.outage!.postcode} — can't be phoned`
      : status === 'LIKELY_LEFT' ? 'Phone outside zone, not confirmed safe'
      : explanation;
    parts.push([label, sp]);
  }
  if (s.lv?.result === 'PARTIAL' && ['IN_ZONE_UNREACHABLE_OUTAGE', 'IN_ZONE_NO_RESPONSE', 'IN_ZONE_CONTACTING'].includes(status))
    parts.push([`network match only partial${s.lv.matchRate ? ` (${s.lv.matchRate}%)` : ''}`, -5]);
  if (needs.power_dependent) parts.push(['power-dependent', 15]);
  if (needs.lives_alone) parts.push(['lives alone', 8]);
  if (needs.mobility_limited) parts.push(['mobility limited', 10]);
  if (needs.cognitive_or_communication_need) parts.push(['cognitive or communication need', 8]);
  if (s.homeInNewestPart) parts.push(['home is in the newly expanded part of the zone', 5]);
  const replied = s.reply && s.reply.parsed !== 'UNCLEAR';
  if (!replied) {
    const mins = Math.floor((now - ms(declaredAt)) / 60e3);
    const pts = Math.min(10, Math.floor(mins / 10) * 2);
    if (pts > 0) parts.push([`${mins} min without contact`, pts]);
  }

  const total = Math.max(0, Math.min(100, parts.reduce((a, [, p]) => a + p, 0)));
  const tier = tierOf(total, status);
  const reasons = parts.map(([t, p]) => `${t} ${fmtPts(p)}`);
  return { score: total, tier, reasons, explanation: `Score ${total} — ${tier}. ${reasons.join('; ')}.` };
}

// ---------- Assemble signals from the DB and build the ranked list ----------

export interface ListRow {
  personId: string; name: string; address: string; postcode: string | null; home: { lat: number; lng: number };
  needs: Needs; status: Status; statusExplanation: string; score: number; tier: Tier; reasons: string[]; explanation: string;
  team: string | null; visited: boolean; escalated: boolean; homeInZone: boolean; preferredChannel: string;
  signals: {
    lv: { result: LvResult; matchRate: number | null; at: string; source: string; zoneVersion: number; current: boolean } | null;
    device: { state: 'OFFLINE' | 'ONLINE'; label: string; kind: string; since: string | null; evidence: unknown; source: string } | null;
    outage: { postcode: string; cause: string | null; source: string } | null;
    reply: { parsed: ReplyParsed; raw: string; at: string } | null;
    reachability: { status: string; at: string; source: 'PROPOSED API' } | null;
    outreach: { attempts: number; firstAt: string | null; lastAt: string | null; lastChannel: string | null };
  };
}

export function eligiblePeople(eventId: string) {
  const zone = zones(eventId)[0];
  if (!zone) return [];
  return listPeople().filter((p) => distanceToCirclesM(p.home_lat, p.home_lng, zone.circles) <= config.boundingFilterM);
}

export function buildList(eventId: string, now = clock.now()): ListRow[] {
  const event = getEvent(eventId);
  if (!event) return [];
  const [zone, prevZone] = zones(eventId);
  const people = eligiblePeople(eventId);

  const latestBy = <T extends { person_id: string }>(rows: T[]) => { const m = new Map<string, T>(); for (const r of rows) m.set(r.person_id, r); return m; };
  const lv = latestBy(verifications(eventId));
  const replies = latestBy(repliesFor(eventId));
  const outreach = outreachFor(eventId);
  const decisions = decisionsFor(eventId);
  const outages = activeOutages().map((o) => ({ ...o, pcs: JSON.parse(o.postcodes) as string[] }));
  const devices = listDevices();
  const devState = new Map<string, { type: string; event_time: string; source: string }>();
  for (const e of deviceEvents()) if (e.type !== 'IMEI_CHANGED') devState.set(e.device_id, e);

  return people
    .map((p): ListRow => {
      const pc = postcodeOf(p.home_address);
      const mine = outreach.filter((o) => o.person_id === p.id && o.sent_at);
      const myDecisions = decisions.filter((d) => d.person_id === p.id);
      const cleared = [...myDecisions].reverse().find((d) => d.action === 'MARK_CLEARED');
      const team = [...myDecisions].reverse().find((d) => d.action === 'ASSIGN_TEAM')?.team ?? null;
      const visitNote = [...myDecisions].reverse().find((d) => d.action === 'NOTE' && (d.note === 'VISITED' || d.note === 'UNVISITED'));
      const outage = pc ? outages.find((o) => o.pcs.includes(pc)) : undefined;
      const myDevices = p.consent_device_watch ? devices.filter((d) => d.person_id === p.id) : [];
      const offline = myDevices.map((d) => ({ d, st: devState.get(d.id) })).find((x) => x.st?.type === 'LOST_CONNECTIVITY');
      const anyDevice = offline ?? (myDevices[0] ? { d: myDevices[0], st: devState.get(myDevices[0].id) } : undefined);
      const v = lv.get(p.id);
      const rep = replies.get(p.id);
      const reach = reachabilityCache.get(p.id);
      const homeInZone = pointInPolygon(p.home_lat, p.home_lng, zone.polygon);

      const s: Signals = {
        consent: !!p.consent_location_check,
        cleared: cleared ? { by: cleared.by_user, at: cleared.at } : undefined,
        reply: rep ? { parsed: rep.parsed, raw: rep.raw, at: rep.received_at } : undefined,
        lv: v ? { result: v.result, matchRate: v.match_rate, at: v.checked_at } : undefined,
        device: offline ? { kind: offline.d.kind, label: offline.d.label, since: offline.st!.event_time } : undefined,
        outage: outage && pc ? { postcode: pc, cause: outage.cause } : undefined,
        outreach: { attempts: mine.length, firstAt: mine[0]?.sent_at ?? null },
        homePostcode: pc,
        homeInZone,
        homeInNewestPart: !!prevZone && homeInZone && !pointInPolygon(p.home_lat, p.home_lng, prevZone.polygon),
      };
      const { status, explanation: statusExplanation } = deriveStatus(s, now);
      const sc = score(status, statusExplanation, s, p, event.declared_at, now);
      const evidence = anyDevice ? auditFor(p.id).reverse().find((a) => a.action === 'CC_EVIDENCE' && JSON.parse(a.detail).iccid === anyDevice.d.iccid) : undefined;

      return {
        personId: p.id, name: p.display_name, address: p.home_address, postcode: pc, home: { lat: p.home_lat, lng: p.home_lng },
        needs: { power_dependent: p.power_dependent, mobility_limited: p.mobility_limited, lives_alone: p.lives_alone, cognitive_or_communication_need: p.cognitive_or_communication_need },
        status, statusExplanation, ...sc, team, visited: visitNote?.note === 'VISITED', escalated: myDecisions.some((d) => d.action === 'ESCALATE_000'),
        homeInZone, preferredChannel: p.preferred_channel,
        signals: {
          lv: v ? { result: v.result, matchRate: v.match_rate, at: v.checked_at, source: v.source, zoneVersion: v.zone_version, current: v.zone_version === zone.version } : null,
          device: anyDevice ? { state: offline ? 'OFFLINE' : 'ONLINE', label: anyDevice.d.label, kind: anyDevice.d.kind, since: anyDevice.st?.event_time ?? null, evidence: evidence ? JSON.parse(evidence.detail) : null, source: anyDevice.st?.source ?? 'SIMULATED' } : null,
          outage: outage && pc ? { postcode: pc, cause: outage.cause, source: outage.source } : null,
          reply: rep ? { parsed: rep.parsed, raw: rep.raw, at: rep.received_at } : null,
          reachability: reach ? { status: reach.status, at: reach.at, source: 'PROPOSED API' } : null,
          outreach: { attempts: mine.length, firstAt: mine[0]?.sent_at ?? null, lastAt: mine.at(-1)?.sent_at ?? null, lastChannel: mine.at(-1)?.channel ?? null },
        },
      };
    })
    .sort((a, b) => Number(a.tier === 'Resolved') - Number(b.tier === 'Resolved') || b.score - a.score || a.name.localeCompare(b.name));
}
