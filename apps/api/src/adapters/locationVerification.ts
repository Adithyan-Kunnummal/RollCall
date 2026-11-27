import { config, sourceOf } from '../config.js';
import { fetchJson } from './http.js';
import type { Circle } from '../geo.js';

export interface LvResponse { verificationResult: 'TRUE' | 'FALSE' | 'PARTIAL' | 'UNKNOWN'; matchRate?: number; lastLocationTime?: string }

export interface LocationVerificationAdapter {
  source: 'SIMULATED' | 'LIVE';
  /** Yes/no: is this phone inside this circle? Throws after retries (caller records ERROR). */
  verify(phoneNumber: string, circle: Circle, maxAgeS?: number): Promise<LvResponse>;
}

// CAMARA Location Verification. Mock and live differ only in base URL + credentials.
export const locationVerification: LocationVerificationAdapter = {
  source: sourceOf(config.lv.mode),
  verify: (phoneNumber, circle, maxAge = 120) =>
    fetchJson<LvResponse>(
      `${config.lv.baseUrl}/location-verification/v1/verify`,
      {
        method: 'POST',
        headers: config.lv.token ? { authorization: `Bearer ${config.lv.token}` } : {},
        body: JSON.stringify({ device: { phoneNumber }, area: { areaType: 'CIRCLE', center: { latitude: circle.lat, longitude: circle.lng }, radius: circle.radiusM }, maxAge }),
      },
      2, // retry twice with backoff on 503
    ),
};
