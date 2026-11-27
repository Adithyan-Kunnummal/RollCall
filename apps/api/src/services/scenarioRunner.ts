import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, config } from '../config.js';
import { clock } from '../clock.js';
import { activeEvent } from '../db/repo/events.js';
import { seed } from '../db/seed.js';
import type { Polygon } from '../geo.js';
import { audit } from './audit.js';
import { emitSignal } from './bus.js';
import { declareEvent, updateZone, closeEvent } from './eventService.js';
import { recordReply, resetOutreach } from './outreachAgent.js';
import { resetWorker } from './verificationWorker.js';
import { resetOutagePoll } from './outageService.js';

interface Step { at: number; type: string; label?: string; zone?: string; phone?: string; raw?: string; auto?: boolean; outage?: Record<string, unknown>; outageId?: string; iccid?: string; reasonCode?: string }
interface Scenario { name: string; title: string; hazard: 'BUSHFIRE' | 'FLOOD'; durationSimSeconds: number; steps: Step[] }

const town = JSON.parse(readFileSync(path.join(ROOT, 'data/seed/town.json'), 'utf8')) as { zonePresets: Record<string, { label: string; polygon: Polygon }> };
export const zonePresets = town.zonePresets;

const state = {
  scenario: null as Scenario | null,
  startSim: 0,
  next: 0,
  autoReplies: false,
  running: false,
  prompt: null as string | null,
  log: [] as { at: number; label: string }[],
};

const mockControl = async (p: string, method = 'POST', body?: unknown) => {
  // The scenario drives the *simulated world*; meaningless against live networks.
  if (config.lv.mode === 'live' && config.na.mode === 'live' && config.loc.mode === 'live') return;
  try {
    await fetch(`${config.mocksControlUrl}/_control${p}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    console.error(`mock control ${p} failed`, (e as Error).message);
  }
};
const pushClock = () => mockControl('/clock', 'POST', clock.state());

function load(name: string): Scenario {
  const f = path.join(ROOT, 'data/seed', `scenario-${name.replace(/[^a-z0-9-]/gi, '')}.json`);
  if (!existsSync(f)) throw new Error(`Unknown scenario ${name}`);
  return JSON.parse(readFileSync(f, 'utf8'));
}

export async function startScenario(name: string, opts: { speed?: number; autoReplies?: boolean }, user: string) {
  if (state.scenario?.name === name && clock.state().paused) {
    clock.set({ paused: false, speed: opts.speed });
    await pushClock();
    return status();
  }
  await resetDemo(user);
  state.scenario = load(name);
  state.autoReplies = !!opts.autoReplies;
  clock.set({ speed: opts.speed ?? 1, paused: false });
  state.startSim = clock.now();
  state.next = 0;
  state.running = true;
  await pushClock();
  audit(user, 'SCENARIO_STARTED', { detail: { name, speed: opts.speed, autoReplies: state.autoReplies } });
  await scenarioTick();
  return status();
}

export async function pauseScenario() {
  clock.set({ paused: true });
  await pushClock();
  emitSignal('SCENARIO');
  return status();
}

export async function setSpeed(speed: number) {
  clock.set({ speed });
  await pushClock();
  emitSignal('SCENARIO');
  return status();
}

export async function resetDemo(user = 'system') {
  state.scenario = null;
  state.running = false;
  state.prompt = null;
  state.log = [];
  resetWorker();
  resetOutreach();
  resetOutagePoll();
  clock.set({ simNow: Date.now(), speed: 1, paused: false });
  seed();
  await mockControl('/reset');
  await pushClock();
  audit(user, 'DEMO_RESET');
  emitSignal('RESET');
}

let ticking = false;
export async function scenarioTick() {
  const sc = state.scenario;
  if (!sc || !state.running || ticking) return;
  ticking = true;
  try {
    const elapsedS = (clock.now() - state.startSim) / 1000;
    while (state.next < sc.steps.length && sc.steps[state.next].at <= elapsedS) {
      const step = sc.steps[state.next++];
      await runStep(sc, step);
    }
    if (state.next >= sc.steps.length && elapsedS >= sc.durationSimSeconds) state.running = false;
  } finally {
    ticking = false;
  }
}

async function runStep(sc: Scenario, step: Step) {
  if (step.label) { state.log.push({ at: step.at, label: step.label }); }
  const ev = activeEvent();
  switch (step.type) {
    case 'declare_event':
      if (ev) closeEvent(ev.id, 'scenario');
      declareEvent({ name: sc.title, hazard: sc.hazard, polygon: zonePresets[step.zone!].polygon }, 'Coordinator (scenario)');
      break;
    case 'expand_zone':
      if (ev) updateZone(ev.id, zonePresets[step.zone!].polygon, 'Coordinator (scenario)');
      break;
    case 'reply':
      if (state.autoReplies && ev) recordReply({ phone: step.phone, raw: step.raw! }, 'scenario-auto');
      break;
    case 'outage_start':
      await mockControl('/outages', 'POST', step.outage);
      break;
    case 'outage_clear':
      await mockControl(`/outages/${step.outageId}`, 'DELETE');
      break;
    case 'device_offline':
      await mockControl(`/devices/${step.iccid}/offline`, 'POST', { reasonCode: step.reasonCode });
      break;
    case 'prompt':
      state.prompt = step.label ?? null;
      break;
  }
  emitSignal('SCENARIO', { step: step.type });
}

export function status() {
  const c = clock.state();
  return {
    name: state.scenario?.name ?? null,
    title: state.scenario?.title ?? null,
    running: state.running,
    paused: c.paused,
    speed: c.speed,
    simNow: new Date(c.simNow).toISOString(),
    elapsedSimS: state.scenario ? Math.round((c.simNow - state.startSim) / 1000) : null,
    durationSimS: state.scenario?.durationSimSeconds ?? null,
    autoReplies: state.autoReplies,
    prompt: state.prompt,
    log: state.log,
    nextStep: state.scenario?.steps[state.next] ? { at: state.scenario.steps[state.next].at, label: state.scenario.steps[state.next].label ?? state.scenario.steps[state.next].type } : null,
  };
}
