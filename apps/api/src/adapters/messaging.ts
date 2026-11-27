import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

export interface SendResult { status: 'SENT' | 'DELIVERED' | 'FAILED'; externalId?: string }

/**
 * Simulated: the outreach table *is* the outbox (shown on the dashboard and Resident Simulator).
 * Twilio: real SMS. Voice calls are always simulated.
 */
export const messaging = {
  source: config.messaging.mode === 'twilio' ? ('LIVE' as const) : ('SIMULATED' as const),
  async send(to: string, body: string, channel: 'SMS' | 'CALL' | 'TRUSTED_CONTACT_SMS'): Promise<SendResult> {
    if (config.messaging.mode !== 'twilio' || channel === 'CALL') return { status: 'DELIVERED' };
    const { sid, token, from } = config.messaging;
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    });
    if (!res.ok) return { status: 'FAILED' };
    return { status: 'SENT', externalId: ((await res.json()) as { sid: string }).sid };
  },

  /** Twilio webhook signature: base64(HMAC-SHA1(authToken, url + sorted key/value pairs)). */
  verifyTwilio(url: string, params: Record<string, string>, signature: string | undefined) {
    if (!signature || !config.messaging.token) return false;
    const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
    const expected = Buffer.from(createHmac('sha1', config.messaging.token).update(data).digest('base64'));
    const given = Buffer.from(signature);
    return given.length === expected.length && timingSafeEqual(given, expected);
  },
};
