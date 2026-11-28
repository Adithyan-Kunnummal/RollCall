import { iso } from '../clock.js';
import { config } from '../config.js';
import { adapters } from '../adapters/index.js';
import type { ConnectivityEvent } from '../adapters/lossOfConnectivity.js';
import { deviceByMsisdn, getPerson, listDevices, listPeople } from '../db/repo/people.js';
import { activeEvent } from '../db/repo/events.js';
import { insertDeviceEvent } from '../db/repo/signals.js';
import { audit } from './audit.js';
import { emitSignal } from './bus.js';

/** Subscribe every consented device to Loss of Connectivity. Retries until the network answers. */
export async function subscribeDevices(retryMs = 3000): Promise<void> {
  const consented = new Set(listPeople().filter((p) => p.consent_device_watch).map((p) => p.id));
  const msisdns = listDevices().filter((d) => consented.has(d.person_id)).map((d) => d.msisdn);
  try {
    const r = await adapters.loc.subscribe(msisdns, `${config.publicBaseUrl}/api/webhooks/loss-of-connectivity`);
    audit('system', 'LOC_SUBSCRIBED', { detail: { subscriptions: r.subscriptionIds.length, failed: r.failed, devices: msisdns.length } });
  } catch (e) {
    console.warn(`Loss of Connectivity subscribe failed (${(e as Error).message}); retrying in ${retryMs} ms`);
    setTimeout(() => void subscribeDevices(retryMs), retryMs).unref();
  }
}

/** Inbound LoC event → device_event + Cisco Control Center evidence. */
export async function handleConnectivityEvent(ev: ConnectivityEvent) {
  const device = deviceByMsisdn(ev.msisdn);
  if (!device) return { ignored: 'unknown device' };
  const person = getPerson(device.person_id);
  if (!person?.consent_device_watch) return { ignored: 'no device-watch consent' };
  const eventId = activeEvent()?.id ?? null;

  insertDeviceEvent({ device_id: device.id, type: ev.type, reason_code: ev.reasonCode, event_time: ev.eventTime, source: adapters.loc.source, received_at: iso() });
  audit('system', ev.type, { personId: person.id, eventId, detail: { device: device.label, reasonCode: ev.reasonCode, eventTime: ev.eventTime } });
  emitSignal('DEVICE', { personId: person.id, type: ev.type });

  if (ev.type === 'LOST_CONNECTIVITY') {
    try {
      const [details, session] = await Promise.all([adapters.cc.device(device.iccid), adapters.cc.session(device.iccid)]);
      audit('system', 'CC_EVIDENCE', {
        personId: person.id, eventId,
        detail: { iccid: device.iccid, status: details.status, imei: details.imei, lastSessionStarted: session.dateSessionStarted, lastSessionEnded: session.dateSessionEnded, source: adapters.cc.source },
      });
      if (device.imei && details.imei !== device.imei) {
        // Possible replacement/tampering: recorded as a low-priority note, never an alarm.
        insertDeviceEvent({ device_id: device.id, type: 'IMEI_CHANGED', reason_code: `registered ${device.imei}, now ${details.imei}`, event_time: details.dateModified, source: adapters.cc.source, received_at: iso() });
      }
      // Ask the device for a status report in case it is only asleep.
      await adapters.cc.sendSms(device.iccid, 'PING');
      audit('system', 'CC_PING_SENT', { personId: person.id, eventId, detail: { iccid: device.iccid } });
    } catch (e) {
      audit('system', 'CC_EVIDENCE_FAILED', { personId: person.id, eventId, detail: { error: (e as Error).message } });
    }
    emitSignal('DEVICE', { personId: person.id, evidence: true });
  }
  return { ok: true };
}
