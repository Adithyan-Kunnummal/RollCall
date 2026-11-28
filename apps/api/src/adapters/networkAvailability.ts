import { config, sourceOf } from '../config.js';
import { fetchJson } from './http.js';
import { telstraHeaders } from './telstraAuth.js';

export interface Outage { externalId: string; kind: 'PLANNED' | 'UNPLANNED'; technology: string[]; postcodes: string[]; suburbs: string[]; startsAt: string | null; estRestoreAt: string | null; cause: string | null }
export interface Area { suburb: string; state: string; postcode: string }

export interface NetworkAvailabilityAdapter { source: 'SIMULATED' | 'LIVE'; outages(areas: Area[]): Promise<Outage[]> }

// Telstra Network Availability v1 (schema confirmed against the developer sandbox).
interface RawItem { state: string; suburb: string; postcode: string; start_timestamp: string; end_timestamp?: string | null; root_cause?: string | null; description?: string; is_planned: boolean; technology?: string }
interface Raw { current: RawItem[]; past: RawItem[]; near_future: RawItem[]; far_future: RawItem[] }

/** "2026-11-26 09:57:35 Australia/Perth" -> ISO UTC. Returns null when unparseable. */
export function zonedToIso(s: string | null | undefined): string | null {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\s+(\S+)$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, se, tz] = m;
  const asUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  try {
    // Offset of tz at that instant: format the UTC guess in tz and compare.
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(asUtc)).map((x) => [x.type, x.value]));
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return new Date(asUtc - (shown - asUtc)).toISOString();
  } catch {
    return null;
  }
}

const toOutage = (o: RawItem): Outage => ({
  externalId: `NA-${o.postcode}-${o.start_timestamp}`,
  kind: o.is_planned ? 'PLANNED' : 'UNPLANNED',
  technology: o.technology ? [o.technology] : [],
  postcodes: [o.postcode],
  suburbs: [o.suburb],
  startsAt: zonedToIso(o.start_timestamp),
  estRestoreAt: zonedToIso(o.end_timestamp),
  cause: o.root_cause ?? o.description ?? null,
});

export const makeNetworkAvailability = (source: 'SIMULATED' | 'LIVE', base: string): NetworkAvailabilityAdapter => ({
  source,
  async outages(areas) {
    const results = await Promise.all(areas.map(async (a) => {
      // encodeURIComponent, not URLSearchParams: Telstra rejects '+' for spaces ("Bellbird Flat").
      const q = `suburb=${encodeURIComponent(a.suburb)}&state=${encodeURIComponent(a.state)}&postcode=${encodeURIComponent(a.postcode)}`;
      const raw = await fetchJson<Raw>(`${base}/network-availability/v1/status?${q}`, { headers: await telstraHeaders(base, source === 'LIVE') }, 1);
      return raw.current ?? [];
    }));
    return results.flat().map(toOutage);
  },
});

export const networkAvailability = makeNetworkAvailability(sourceOf(config.na.mode), config.na.baseUrl);
