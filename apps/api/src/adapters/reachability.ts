import { config } from '../config.js';
import { fetchJson } from './http.js';

export type ReachabilityStatus = 'CONNECTED_DATA' | 'CONNECTED_SMS' | 'NOT_CONNECTED';

// PROPOSED API: CAMARA Device Reachability Status. Off when ENABLE_PROPOSED_REACHABILITY=false.
export const reachability = {
  source: 'PROPOSED API' as const,
  enabled: config.reachability.enabled,
  retrieve: (phoneNumber: string) =>
    fetchJson<{ reachabilityStatus: ReachabilityStatus; lastStatusTime: string }>(`${config.reachability.baseUrl}/device-reachability-status/v1/retrieve`, { method: 'POST', body: JSON.stringify({ device: { phoneNumber } }) }, 1),
};
