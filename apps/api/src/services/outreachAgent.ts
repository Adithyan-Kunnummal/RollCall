import Anthropic from '@anthropic-ai/sdk';
import { clock, iso, ms } from '../clock.js';
import { config } from '../config.js';
import { adapters } from '../adapters/index.js';
import { suburbOf } from '../geo.js';
import { getPerson, personByPhone, type Person } from '../db/repo/people.js';
import { activeEvent, getEvent, type Event } from '../db/repo/events.js';
import { insertOutreach, insertReply, outreachFor, type Outreach, type ReplyParsed } from '../db/repo/signals.js';
import { audit } from './audit.js';
import { emitSignal } from './bus.js';
import { buildList, type ListRow, type Status } from './priorityEngine.js';
import { ConflictError } from './eventService.js';

// ---------- Replies ----------

/** Case-insensitive rules: HELP → HELP; LEFT/GONE/OUT → SAFE_LEFT; SAFE/OK/FINE → SAFE_STAYING; else UNCLEAR. */
export function parseReply(raw: string): ReplyParsed {
  const t = raw.toUpperCase();
  if (t.includes('HELP')) return 'HELP';
  // Word boundaries so "without" or "about" don't read as OUT.
  if (/\b(LEFT|GONE|OUT)\b/.test(t)) return 'SAFE_LEFT';
  if (/\b(SAFE|OK|OKAY|FINE)\b/.test(t)) return 'SAFE_STAYING';
  return 'UNCLEAR';
}

export function recordReply(input: { phone?: string; personId?: string; raw: string }, via = 'simulator') {
  const event = activeEvent();
  if (!event) throw new ConflictError('No active event');
  const person = input.personId ? getPerson(input.personId) : input.phone ? personByPhone(input.phone) : undefined;
  if (!person) return null;
  const fromContact = !!input.phone && input.phone !== person.phone_e164;
  const raw = (fromContact ? '[via trusted contact] ' : '') + input.raw.slice(0, 480);
  const parsed = parseReply(input.raw);
  const reply = insertReply({ event_id: event.id, person_id: person.id, raw, parsed, received_at: iso() });
  audit(fromContact ? 'trusted-contact' : 'resident', 'REPLY_RECEIVED', { personId: person.id, eventId: event.id, detail: { parsed, via } });
  emitSignal('REPLY', { personId: person.id, parsed });
  return reply;
}

// ---------- Messages ----------

const hazardWord = (e: Pick<Event, 'hazard'>) => (e.hazard === 'BUSHFIRE' ? 'Bushfire' : 'Flood');
const SCAM = 'Never share passwords — we will never ask for money or personal details.';

export function buildMessage(person: Pick<Person, 'home_address' | 'agreed_message_phrase'>, event: Pick<Event, 'hazard' | 'name'>, lowUrgency = false) {
  const area = suburbOf(person.home_address) ?? event.name;
  const lead = lowUrgency ? ' Our check suggests you may have left the area — please confirm.' : '';
  return `RollCall for ${area}: ${hazardWord(event)} warning.${lead} Your code word is '${person.agreed_message_phrase}'. Reply SAFE if you're OK, LEFT if you've left the area, HELP if you need help. ${SCAM}`;
}

export function buildTrustedContactMessage(person: Pick<Person, 'display_name' | 'home_address' | 'agreed_message_phrase'>, event: Pick<Event, 'hazard' | 'name'>) {
  const area = suburbOf(person.home_address) ?? event.name;
  return `RollCall for ${area}: ${hazardWord(event)} warning. We couldn't reach ${person.display_name} (code word '${person.agreed_message_phrase}'). If you know they're OK reply SAFE, LEFT if they've left the area, HELP if they need help. ${SCAM}`;
}

/** An LLM rewrite must keep the code word, the three reply options and the scam warning. */
export function validateMessage(text: string, codeWord: string) {
  return (
    text.toLowerCase().includes(codeWord.toLowerCase()) &&
    /\bSAFE\b/.test(text) && /\bLEFT\b/.test(text) && /\bHELP\b/.test(text) &&
    /never\b[^.]*\b(money|password|personal details)/i.test(text)
  );
}

const llm = config.llmApiKey ? new Anthropic({ apiKey: config.llmApiKey, timeout: 15000, maxRetries: 1 }) : null;
export const llmMode = llm ? 'LIVE' : 'TEMPLATE';

/** Optional plain-language rewrite. Falls back to the template on any failure or failed validation. */
export async function maybeRephrase(template: string, codeWord: string, rewrite = llmRewrite): Promise<{ body: string; rephrased: boolean }> {
  if (!llm && rewrite === llmRewrite) return { body: template, rephrased: false };
  try {
    const out = (await rewrite(template))?.trim();
    if (out && out.length <= 480 && validateMessage(out, codeWord)) return { body: out, rephrased: true };
  } catch (e) {
    console.warn('LLM rephrase failed, using template:', (e as Error).message);
  }
  return { body: template, rephrased: false };
}

async function llmRewrite(template: string): Promise<string | null> {
  const res = await llm!.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 2000,
    output_config: { effort: 'low' },
    system:
      'You rewrite emergency SMS messages for older people and people with disability into very plain, calm English (reading age 9). ' +
      "Keep the code word in quotes exactly as given, keep the reply words SAFE, LEFT and HELP in capitals, and keep a warning that we will never ask for money or passwords. Under 320 characters. Reply with the message text only.",
    messages: [{ role: 'user', content: template }],
  } as Anthropic.MessageCreateParamsNonStreaming);
  if (res.stop_reason === 'refusal') return null;
  return res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim() || null;
}

// ---------- Outreach loop ----------

const CONTACTABLE = new Set<Status>(['IN_ZONE_CONTACTING', 'IN_ZONE_NO_RESPONSE', 'UNKNOWN', 'LIKELY_LEFT', 'DEVICE_SILENT_NO_OUTAGE']);
const sending = new Set<string>();
const pausedForOutage = new Set<string>();
export const resetOutreach = () => { sending.clear(); pausedForOutage.clear(); };

type Channel = Outreach['channel'];
/** Attempt 1–2 preferred channel, 3 automated call, 4 SMS to trusted contact. Low urgency: 2 attempts. */
export function attemptPlan(p: Pick<Person, 'preferred_channel' | 'trusted_contact_phone'>, lowUrgency: boolean): Channel[] {
  const first: Channel = p.preferred_channel === 'CALL' ? 'CALL' : 'SMS';
  if (lowUrgency) return [first, first];
  return [first, first, 'CALL', ...(p.trusted_contact_phone ? (['TRUSTED_CONTACT_SMS'] as Channel[]) : [])];
}

export async function outreachStep(eventId: string, now = clock.now(), rows: ListRow[] = buildList(eventId, now)) {
  const event = getEvent(eventId);
  if (event?.status !== 'ACTIVE') return;
  const all = outreachFor(eventId);
  for (const row of rows) {
    if (row.status === 'IN_ZONE_UNREACHABLE_OUTAGE') {
      if (!pausedForOutage.has(row.personId)) {
        pausedForOutage.add(row.personId);
        audit('system', 'OUTREACH_PAUSED_OUTAGE', { personId: row.personId, eventId, detail: { postcode: row.postcode } });
      }
      continue; // a message won't arrive during an outage — flagged for a visit instead
    }
    if (pausedForOutage.delete(row.personId)) audit('system', 'OUTREACH_RESUMED', { personId: row.personId, eventId, detail: { status: row.status } });
    if (!CONTACTABLE.has(row.status) || sending.has(row.personId)) continue;
    if (row.signals.reply && row.signals.reply.parsed !== 'UNCLEAR') continue;
    // shortcut: people whose phone AND home are outside the zone aren't messaged; revisit if councils want wider alerts.
    if (row.status === 'LIKELY_LEFT' && !row.homeInZone) continue;
    // "You may have left" must rest on an answer for the current zone, not one from before an expansion.
    if (row.status === 'LIKELY_LEFT' && !row.signals.lv?.current) continue;

    const person = getPerson(row.personId)!;
    const mine = all.filter((o) => o.person_id === row.personId);
    const plan = attemptPlan(person, row.status === 'LIKELY_LEFT');
    if (mine.length >= plan.length) continue;
    const last = mine.at(-1);
    if (last?.sent_at && now - ms(last.sent_at) < config.timing.retryMs) continue;

    sending.add(row.personId);
    void send(event, person, plan[mine.length], mine.length + 1, row.status === 'LIKELY_LEFT').finally(() => sending.delete(row.personId));
  }
}

async function send(event: Event, person: Person, channel: Channel, attempt: number, lowUrgency: boolean) {
  const template = channel === 'TRUSTED_CONTACT_SMS' ? buildTrustedContactMessage(person, event) : buildMessage(person, event, lowUrgency);
  const { body, rephrased } = await maybeRephrase(template, person.agreed_message_phrase);
  const text = channel === 'CALL' ? `[Automated call] ${body}` : body;
  const to = channel === 'TRUSTED_CONTACT_SMS' ? person.trusted_contact_phone! : person.phone_e164;
  if (getEvent(event.id)?.status !== 'ACTIVE') return;
  const result = await adapters.messaging.send(to, text, channel).catch(() => ({ status: 'FAILED' as const }));
  insertOutreach({ event_id: event.id, person_id: person.id, channel, body: text, status: result.status, attempt, sent_at: iso() });
  audit('system', 'OUTREACH_SENT', { personId: person.id, eventId: event.id, detail: { channel, attempt, status: result.status, rephrased } });
  emitSignal('OUTREACH', { personId: person.id, attempt });
}
