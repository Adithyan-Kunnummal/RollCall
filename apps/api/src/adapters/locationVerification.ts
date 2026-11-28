import { config, sourceOf } from '../config.js';
import { randomUUID } from 'node:crypto';
import { fetchJson, HttpError } from './http.js';
import { telstraAuthHeader } from './telstraAuth.js';
import type { Circle } from '../geo.js';

export interface LvResponse { verificationResult: 'TRUE' | 'FALSE' | 'PARTIAL' | 'UNKNOWN'; matchRate?: number; lastLocationTime?: string }

export interface LocationVerificationAdapter {
  source: 'SIMULATED' | 'LIVE';
  /** Yes/no: is this phone inside this circle? Throws after retries (caller records ERROR). */
  verify(phoneNumber: string, circle: Circle, maxAgeS?: number): Promise<LvResponse>;
}

// CAMARA Location Verification. Mock and live differ only in base URL + credentials.
// Telstra sandbox: LV_BASE_URL=https://prod.okapi.ogw.evolve.okapi.telstra.com/telstradev/v1/sandbox
export const makeLocationVerification = (source: 'SIMULATED' | 'LIVE', baseUrl: string, token = ''): LocationVerificationAdapter => ({
  source,
  verify: async (phoneNumber, circle, maxAge = 120) => {
    try {
      return await fetchJson<LvResponse>(
        `${baseUrl}/location-verification/verify`,
        {
          method: 'POST',
          // Only live calls authenticate; the local mocks have no token endpoint.
          headers: { accept: '*/*', 'x-correlator': randomUUID(), ...(source === 'LIVE' ? await telstraAuthHeader(baseUrl, token) : {}) },
          body: JSON.stringify({ device: { phoneNumber }, area: { areaType: 'CIRCLE', center: { latitude: circle.lat, longitude: circle.lng }, radius: circle.radiusM }, maxAge }),
        },
        2, // retry twice with backoff on 503
      );
    } catch (e) {
      // Network could not locate the phone (or not with fresh enough data): an answer, not a failure.
      if (e instanceof HttpError && e.status === 422 && /UNABLE_TO_LOCATE|UNABLE_TO_FULFILL_MAX_AGE/.test(e.message)) return { verificationResult: 'UNKNOWN' };
      throw e;
    }
  },
});

export const locationVerification = makeLocationVerification(sourceOf(config.lv.mode), config.lv.baseUrl, config.lv.token);
