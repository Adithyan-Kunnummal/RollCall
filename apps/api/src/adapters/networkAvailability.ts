import { config, sourceOf } from '../config.js';
import { fetchJson } from './http.js';

export interface Outage { externalId: string; kind: 'PLANNED' | 'UNPLANNED'; technology: string[]; postcodes: string[]; suburbs: string[]; startsAt: string | null; estRestoreAt: string | null; cause: string | null }

export interface NetworkAvailabilityAdapter { source: 'SIMULATED' | 'LIVE'; outages(postcodes: string[]): Promise<Outage[]> }

// ASSUMED schema (spec §5.2). Swap the mapping below when the published Telstra spec is available.
interface Raw { outages: { id: string; type: 'PLANNED' | 'UNPLANNED'; technology?: string[]; postcodes: string[]; suburbs?: string[]; startTime?: string; estimatedRestoreTime?: string; likelyCause?: string }[] }

export const networkAvailability: NetworkAvailabilityAdapter = {
  source: sourceOf(config.na.mode),
  async outages(postcodes) {
    if (!postcodes.length) return [];
    const raw = await fetchJson<Raw>(`${config.na.baseUrl}/network-availability/v1/outages?postcode=${postcodes.map(encodeURIComponent).join(',')}&technology=4G,5G`, {}, 1);
    return raw.outages.map((o) => ({
      externalId: o.id, kind: o.type, technology: o.technology ?? [], postcodes: o.postcodes, suburbs: o.suburbs ?? [],
      startsAt: o.startTime ?? null, estRestoreAt: o.estimatedRestoreTime ?? null, cause: o.likelyCause ?? null,
    }));
  },
};
