import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { config, sourceOf } from '../config.js';
import { fetchJson } from './http.js';

export interface ConnectivityEvent { msisdn: string; type: 'LOST_CONNECTIVITY' | 'RECONNECTED'; reasonCode: string | null; eventTime: string }

// ASSUMED schema (spec §5.3).
const Payload = z.object({
  msisdn: z.string().min(5),
  eventType: z.enum(['LOSS_OF_CONNECTIVITY', 'CONNECTIVITY_RESTORED']),
  reasonCode: z.string().optional(),
  eventTime: z.string(),
});

export const lossOfConnectivity = {
  source: sourceOf(config.loc.mode),
  subscribe: (msisdns: string[], callbackUrl: string) =>
    fetchJson<{ subscriptionId: string }>(`${config.loc.baseUrl}/iot-loss-of-connectivity/v1/subscriptions`, { method: 'POST', body: JSON.stringify({ msisdns, callbackUrl }) }),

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
