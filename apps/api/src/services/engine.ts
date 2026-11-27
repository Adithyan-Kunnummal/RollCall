// Background loop: scenario steps, outage polling, re-checks, outreach, and debounced SSE pushes.
import { activeEvent } from '../db/repo/events.js';
import { bus } from './bus.js';
import { scenarioTick } from './scenarioRunner.js';
import { pollOutages } from './outageService.js';
import { scheduleRechecks } from './verificationWorker.js';
import { outreachStep } from './outreachAgent.js';
import { publishUpdate } from '../routes/stream.js';

let timer: NodeJS.Timeout | null = null;
let pending: NodeJS.Timeout | null = null;

const schedulePublish = () => {
  if (pending) return;
  pending = setTimeout(() => { pending = null; publishUpdate(); }, 250);
};

export function startEngine(tickMs = 500) {
  bus.on('signal', schedulePublish);
  let n = 0;
  timer = setInterval(async () => {
    try {
      await scenarioTick();
      const ev = activeEvent();
      if (ev) {
        await pollOutages(ev.id);
        scheduleRechecks(ev.id);
        await outreachStep(ev.id);
      }
      // Time alone changes statuses (e.g. no reply after N seconds), so publish periodically too.
      if (++n % 4 === 0) schedulePublish();
    } catch (e) {
      console.error('engine tick failed', e);
    }
  }, tickMs);
}

export const stopEngine = () => { if (timer) clearInterval(timer); };
