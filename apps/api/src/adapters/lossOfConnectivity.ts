import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { config, sourceOf } from '../config.js';
import { fetchJson } from './http.js';
import { telstraHeaders } from './telstraAuth.js';

export interface ConnectivityEvent { msisdn: string; type: 'LOST_CONNECTIVITY' | 'RECONNECTED'; reasonCode: string | null; eventTime: string }

// ASSUMED schema (spec §5.3).
const Payload = z.object({
  msisdn: z.string().min(5),
  eventType: z.enum(['LOSS_OF_CONNECTIVITY', 'CONNECTIVITY_RESTORED']),
  reasonCode: z.string().optional(),
  eventTime: z.string(),
});

// Telstra Loss of Connectivity v0 subscription (request/response confirmed against the developer sandbox).
// The notification payload pushed to the callback is not documented in the sandbox; parse() below keeps the assumed schema.
export async function subscribeConnectivity(baseUrl: string, live: boolean, msisdns: string[], callbackUrl: string) {
  const r = await fetchJson<{ subscriptions: { subscriptionId: string; msisdn: string; status: number }[] }>(`${baseUrl}/loss-of-connectivity/v0/subscriptions`, {
    method: 'POST',
    headers: await telstraHeaders(baseUrl, live),
    body: JSON.stringify({
      monitoringType: 'LOSS_OF_CONNECTIVITY',
      subscriptions: [{ msisdn: msisdns.map((m) => m.replace(/^\+/, '')), notificationDestination: callbackUrl }],
    }),
  });
  return { subscriptionIds: r.subscriptions.map((s) => s.subscriptionId), failed: r.subscriptions.filter((s) => s.status >= 300).map((s) => s.msisdn) };
}

export const lossOfConnectivity = {
  source: sourceOf(config.loc.mode),
  subscribe: (msisdns: string[], callbackUrl: string) => subscribeConnectivity(config.loc.baseUrl, config.loc.mode === 'live', msisdns, callbackUrl),

  /** HMAC-SHA256 of the raw body with WEBHOOK_SECRET, hex, in X-RollCall-Signature. */
  verifySignature(rawBody: string, signature: string | undefined, secret = config.webhookSecret) {
    if (!signature) return false;
    const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'));
    const given = Buffer.from(signature);
    return given.length === expected.length && timingSafeEqual(given, expected);
  },

  parse(body: unknown): ConnectivityEvent {
    const p = Payload.parse(body);
    return { msisdn: p.msisdn, type: p.eventType === 'LOSS_OF_CONNECTIVITY' ? 'LOST_CONNECTIVITY' : 'RECONNECTED', reasonCode: p.reasonCode ?? null, eventTime: p.eventTime };
  },
};
