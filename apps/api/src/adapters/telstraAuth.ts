import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { HttpError } from './http.js';

const cache = new Map<string, { token: string; expiresAt: number }>();

/**
 * Authorization header for a Telstra API base URL (e.g. .../telstradev/v1/sandbox).
 * Uses OAuth client credentials (TELSTRA_CLIENT_ID/SECRET) against `${baseUrl}/oauth/token`,
 * cached until a minute before expiry. Falls back to a static token, or none (local mocks).
 */
export async function telstraAuthHeader(baseUrl: string, staticToken = ''): Promise<Record<string, string>> {
  const { clientId, clientSecret } = config.telstra;
  if (!clientId || !clientSecret) return staticToken ? { authorization: `Bearer ${staticToken}` } : {};
  const hit = cache.get(baseUrl);
  if (hit && hit.expiresAt > Date.now()) return { authorization: `Bearer ${hit.token}` };
  const res = await fetch(`${baseUrl}/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new HttpError(res.status, `Telstra token request failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { access_token: string; expires_in?: number | string };
  const ttlS = Number(body.expires_in ?? 3600);
  cache.set(baseUrl, { token: body.access_token, expiresAt: Date.now() + Math.max(60, ttlS - 60) * 1000 });
  return { authorization: `Bearer ${body.access_token}` };
}

/** Headers the Telstra IoT APIs (Network Availability, Loss of Connectivity) require, plus auth. */
export const telstraHeaders = async (baseUrl: string, live: boolean): Promise<Record<string, string>> => ({
  accept: 'application/json',
  'accept-charset': 'utf-8',
  'content-language': 'en-au',
  'correlation-id': randomUUID(),
  ...(live ? await telstraAuthHeader(baseUrl) : {}),
});
