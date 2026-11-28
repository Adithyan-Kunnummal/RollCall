import { clock, iso } from '../clock.js';
import { config } from '../config.js';
import { adapters } from '../adapters/index.js';
import { postcodeOf, stateOf, suburbOf } from '../geo.js';
import type { Area } from '../adapters/networkAvailability.js';
import { activeOutages, replaceOutages } from '../db/repo/signals.js';
import { audit } from './audit.js';
import { emitSignal } from './bus.js';
import { eligiblePeople } from './priorityEngine.js';

let lastPoll = 0;
let polling = false;

export const resetOutagePoll = () => { lastPoll = 0; };

/** Poll Network Availability for every home postcode near the active zone. */
export async function pollOutages(eventId: string, force = false) {
  if (polling || (!force && clock.now() - lastPoll < config.timing.outagePollMs)) return;
  polling = true;
  lastPoll = clock.now();
  try {
    // Network Availability is queried per suburb + state + postcode.
    const areas = new Map<string, Area>();
    for (const p of eligiblePeople(eventId)) {
      const postcode = postcodeOf(p.home_address), suburb = suburbOf(p.home_address), state = stateOf(p.home_address);
      if (postcode && suburb && state) areas.set(`${suburb}|${state}|${postcode}`, { suburb, state, postcode });
    }
    const fresh = await adapters.na.outages([...areas.values()]);
    const before = new Set(activeOutages().map((o) => o.external_id));
    const after = new Set(fresh.map((o) => o.externalId));
    replaceOutages(fresh.map((o) => ({
      external_id: o.externalId, kind: o.kind, technology: o.technology.join(','), postcodes: JSON.stringify(o.postcodes), suburbs: JSON.stringify(o.suburbs),
      starts_at: o.startsAt, est_restore_at: o.estRestoreAt, cause: o.cause, source: adapters.na.source, fetched_at: iso(),
    })));
    for (const o of fresh.filter((o) => !before.has(o.externalId))) {
      audit('system', 'OUTAGE_STARTED', { eventId, detail: o });
      emitSignal('OUTAGE', { started: o.externalId, postcodes: o.postcodes });
    }
    for (const id of [...before].filter((id) => !after.has(id))) {
      audit('system', 'OUTAGE_CLEARED', { eventId, detail: { externalId: id } });
      emitSignal('OUTAGE', { cleared: id });
    }
  } catch (e) {
    console.error('Outage poll failed:', (e as Error).message);
  } finally {
    polling = false;
  }
}
