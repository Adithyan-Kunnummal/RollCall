import { describe, it, expect } from 'vitest';
import { combineResults } from '../src/services/verificationWorker.js';
import { deriveStatus, score, type Signals, type Status } from '../src/services/priorityEngine.js';
import { parseReply, validateMessage, maybeRephrase, buildMessage } from '../src/services/outreachAgent.js';

const NOW = Date.parse('2026-11-30T03:25:00Z'); // 14:25 AEDT
const base = (o: Partial<Signals> = {}): Signals => ({ consent: true, outreach: { attempts: 0, firstAt: null }, homePostcode: '3777', homeInZone: true, homeInNewestPart: false, ...o });
const lv = (result: 'TRUE' | 'FALSE' | 'PARTIAL' | 'UNKNOWN' | 'ERROR', matchRate: number | null = null) => ({ lv: { result, matchRate, at: '2026-11-30T03:20:00Z' } });
const reply = (parsed: 'HELP' | 'SAFE_LEFT' | 'SAFE_STAYING' | 'UNCLEAR') => ({ reply: { parsed, raw: 'x', at: '2026-11-30T03:21:00Z' } });
const noNeeds = { power_dependent: 0, mobility_limited: 0, lives_alone: 0, cognitive_or_communication_need: 0 };

describe('LV combination (§5.1)', () => {
  it('any TRUE → TRUE', () => expect(combineResults([{ result: 'FALSE' }, { result: 'TRUE' }, { result: 'PARTIAL', matchRate: 50 }]).result).toBe('TRUE'));
  it('else any PARTIAL → PARTIAL with highest matchRate', () => expect(combineResults([{ result: 'FALSE' }, { result: 'PARTIAL', matchRate: 44 }, { result: 'PARTIAL', matchRate: 71 }])).toEqual({ result: 'PARTIAL', matchRate: 71 }));
  it('all FALSE → FALSE', () => expect(combineResults([{ result: 'FALSE' }, { result: 'FALSE' }]).result).toBe('FALSE'));
  it('FALSE + UNKNOWN → UNKNOWN', () => expect(combineResults([{ result: 'FALSE' }, { result: 'UNKNOWN' }]).result).toBe('UNKNOWN'));
  it('FALSE + ERROR → UNKNOWN; all ERROR → ERROR', () => {
    expect(combineResults([{ result: 'FALSE' }, { result: 'ERROR' }]).result).toBe('UNKNOWN');
    expect(combineResults([{ result: 'ERROR' }, { result: 'ERROR' }]).result).toBe('ERROR');
  });
});

describe('status derivation (§6.2)', () => {
  const cases: [string, Partial<Signals>, Status][] = [
    ['coordinator clear wins over everything', { cleared: { by: 'Sam', at: '2026-11-30T03:22:00Z' }, ...reply('HELP'), ...lv('TRUE') }, 'CLEARED'],
    ['HELP reply', { ...reply('HELP'), ...lv('FALSE') }, 'NEEDS_HELP'],
    ['LEFT reply + LV FALSE', { ...reply('SAFE_LEFT'), ...lv('FALSE') }, 'CONFIRMED_LEFT'],
    ['LEFT reply but LV TRUE is not confirmed', { ...reply('SAFE_LEFT'), ...lv('TRUE') }, 'IN_ZONE_CONTACTING'],
    ['SAFE reply', { ...reply('SAFE_STAYING'), ...lv('TRUE') }, 'SAFE_STAYING'],
    ['device offline, no outage', { device: { kind: 'MEDICAL_DEVICE', label: 'Oxygen concentrator', since: '2026-11-30T03:05:00Z' }, ...lv('TRUE') }, 'DEVICE_SILENT_NO_OUTAGE'],
    ['device offline during outage is explained by the outage', { device: { kind: 'MEDICAL_DEVICE', label: 'x', since: '2026-11-30T03:05:00Z' }, outage: { postcode: '3777', cause: null }, ...lv('TRUE') }, 'IN_ZONE_UNREACHABLE_OUTAGE'],
    ['in zone + outage', { outage: { postcode: '3777', cause: null }, ...lv('PARTIAL', 60) }, 'IN_ZONE_UNREACHABLE_OUTAGE'],
    ['unknown + outage', { outage: { postcode: '3777', cause: null }, ...lv('UNKNOWN') }, 'IN_ZONE_UNREACHABLE_OUTAGE'],
    ['in zone, contacted 2 min ago, no reply', { ...lv('TRUE'), outreach: { attempts: 2, firstAt: '2026-11-30T03:23:00Z' } }, 'IN_ZONE_NO_RESPONSE'],
    ['in zone, contacted 30 s ago', { ...lv('TRUE'), outreach: { attempts: 1, firstAt: '2026-11-30T03:24:30Z' } }, 'IN_ZONE_CONTACTING'],
    ['in zone, unclear reply still counts as no reply', { ...lv('TRUE'), ...reply('UNCLEAR'), outreach: { attempts: 1, firstAt: '2026-11-30T03:20:00Z' } }, 'IN_ZONE_NO_RESPONSE'],
    ['outside zone', lv('FALSE'), 'LIKELY_LEFT'],
    ['network unsure', lv('UNKNOWN'), 'UNKNOWN'],
    ['network error', lv('ERROR'), 'UNKNOWN'],
    ['no consent', { consent: false }, 'UNKNOWN'],
    ['not yet checked', {}, 'PENDING'],
  ];
  it.each(cases)('%s', (_n, s, expected) => expect(deriveStatus(base(s), NOW, 60e3).status).toBe(expected));

  it('no combination of signals produces CLEARED without a coordinator decision', () => {
    const lvs = [undefined, ...(['TRUE', 'FALSE', 'PARTIAL', 'UNKNOWN', 'ERROR'] as const).map((r) => lv(r).lv)];
    const reps = [undefined, ...(['HELP', 'SAFE_LEFT', 'SAFE_STAYING', 'UNCLEAR'] as const).map((r) => reply(r).reply)];
    const devs = [undefined, { kind: 'ALARM_PENDANT' as const, label: 'p', since: '2026-11-30T03:00:00Z' }];
    const outs = [undefined, { postcode: '3777', cause: null }];
    for (const l of lvs) for (const r of reps) for (const d of devs) for (const o of outs) for (const consent of [true, false]) for (const attempts of [0, 3]) {
      const st = deriveStatus(base({ lv: l, reply: r, device: d, outage: o, consent, outreach: { attempts, firstAt: attempts ? '2026-11-30T03:00:00Z' : null } }), NOW).status;
      expect(st).not.toBe('CLEARED');
    }
  });

  it('every status has a human-readable explanation', () => {
    for (const [, s] of cases) expect(deriveStatus(base(s), NOW).explanation.length).toBeGreaterThan(10);
  });

  it('LIKELY_LEFT is never resolved', () => {
    const s = base(lv('FALSE'));
    const { status, explanation } = deriveStatus(s, NOW);
    expect(status).toBe('LIKELY_LEFT');
    expect(explanation).toMatch(/not confirmed safe/);
    expect(score(status, explanation, s, noNeeds, '2026-11-30T03:00:00Z', NOW).tier).not.toBe('Resolved');
  });
});

describe('priority engine (§6.4)', () => {
  it('reproduces the spec example (the spec says 83, but its listed components sum to 82)', () => {
    const s = base({ device: { kind: 'MEDICAL_DEVICE', label: 'Oxygen concentrator', since: '2026-11-30T03:05:00Z' }, ...lv('TRUE') });
    const { status, explanation } = deriveStatus(s, NOW);
    const r = score(status, explanation, s, { power_dependent: 1, lives_alone: 1, mobility_limited: 1, cognitive_or_communication_need: 0 }, '2026-11-30T03:05:00Z', NOW);
    expect(r.score).toBe(82);
    expect(r.tier).toBe('Act now');
    expect(r.reasons).toEqual([
      'Medical device offline since 14:05 with no network outage in 3777 (+45)',
      'power-dependent (+15)',
      'lives alone (+8)',
      'mobility limited (+10)',
      '20 min without contact (+4)',
    ]);
    expect(r.explanation).toBe('Score 82 — Act now. Medical device offline since 14:05 with no network outage in 3777 (+45); power-dependent (+15); lives alone (+8); mobility limited (+10); 20 min without contact (+4).');
  });

  it('caps at 100', () => {
    const s = base({ ...reply('HELP'), homeInNewestPart: true });
    const { status, explanation } = deriveStatus(s, NOW);
    expect(score(status, explanation, s, { power_dependent: 1, lives_alone: 1, mobility_limited: 1, cognitive_or_communication_need: 1 }, '2026-11-30T00:00:00Z', NOW).score).toBe(100);
  });

  it('PARTIAL is 5 points less certain than TRUE', () => {
    const mk = (r: 'TRUE' | 'PARTIAL') => { const s = base(lv(r, r === 'PARTIAL' ? 60 : null)); const d = deriveStatus(s, NOW); return score(d.status, d.explanation, s, noNeeds, '2026-11-30T03:20:00Z', NOW).score; };
    expect(mk('TRUE') - mk('PARTIAL')).toBe(5);
  });

  it('time without contact adds +2 per 10 min, max +10', () => {
    const s = base(lv('TRUE'));
    const d = deriveStatus(s, NOW);
    expect(score(d.status, d.explanation, s, noNeeds, '2026-11-30T00:00:00Z', NOW).score).toBe(30);
  });

  it('CLEARED and CONFIRMED_LEFT score 0 and are Resolved', () => {
    for (const s of [base({ cleared: { by: 'Sam', at: '2026-11-30T03:22:00Z' } }), base({ ...reply('SAFE_LEFT'), ...lv('FALSE') })]) {
      const d = deriveStatus(s, NOW);
      expect(score(d.status, d.explanation, s, noNeeds, '2026-11-30T03:00:00Z', NOW)).toMatchObject({ score: 0, tier: 'Resolved' });
    }
  });
});

describe('reply parser', () => {
  it.each([
    ['HELP', 'HELP'], ['help me please', 'HELP'], ['Safe but need help', 'HELP'],
    ['LEFT', 'SAFE_LEFT'], ["SAFE – I've left", 'SAFE_LEFT'], ['gone to Melbourne', 'SAFE_LEFT'], ['we are out', 'SAFE_LEFT'],
    ['SAFE', 'SAFE_STAYING'], ['ok', 'SAFE_STAYING'], ['Fine thanks', 'SAFE_STAYING'], ['safe, staying put', 'SAFE_STAYING'],
    ['who is this?', 'UNCLEAR'], ['fine without power', 'SAFE_STAYING'],
  ])('%s → %s', (raw, expected) => expect(parseReply(raw)).toBe(expected));
});

describe('LLM message validator', () => {
  const tpl = buildMessage({ home_address: '1 Banksia Rd, Wattle Creek VIC 3777', agreed_message_phrase: 'blue wren' }, { hazard: 'BUSHFIRE', name: 'x' });
  it('template itself is valid', () => expect(validateMessage(tpl, 'blue wren')).toBe(true));
  it.each([
    ['missing code word', 'Fire warning. Reply SAFE, LEFT or HELP. We will never ask for money.'],
    ['missing an option', "Fire warning. Code word 'blue wren'. Reply SAFE or HELP. We will never ask for money."],
    ['missing scam warning', "Fire warning. Code word 'blue wren'. Reply SAFE, LEFT or HELP."],
  ])('falls back to the template when %s', async (_n, bad) => {
    expect(await maybeRephrase(tpl, 'blue wren', async () => bad)).toEqual({ body: tpl, rephrased: false });
  });
  it('accepts a compliant rewrite', async () => {
    const good = "Fire warning near you. Your code word: 'blue wren'. Text SAFE if OK, LEFT if you've gone, HELP if you need us. We will never ask for money or passwords.";
    expect(await maybeRephrase(tpl, 'blue wren', async () => good)).toEqual({ body: good, rephrased: true });
  });
  it('falls back when the LLM call throws', async () => {
    expect((await maybeRephrase(tpl, 'blue wren', async () => { throw new Error('down'); })).rephrased).toBe(false);
  });
});
