export type Tier = 'Act now' | 'Next' | 'Watch' | 'Low' | 'Resolved';
export type Status =
  | 'CLEARED' | 'NEEDS_HELP' | 'CONFIRMED_LEFT' | 'SAFE_STAYING' | 'DEVICE_SILENT_NO_OUTAGE'
  | 'IN_ZONE_UNREACHABLE_OUTAGE' | 'IN_ZONE_NO_RESPONSE' | 'IN_ZONE_CONTACTING' | 'LIKELY_LEFT' | 'UNKNOWN' | 'PENDING';
export interface Polygon { type: 'Polygon'; coordinates: number[][][] }
export interface Circle { lat: number; lng: number; radiusM: number }

export interface Needs { power_dependent: number; mobility_limited: number; lives_alone: number; cognitive_or_communication_need: number }
export interface ListRow {
  personId: string; name: string; address: string; postcode: string | null; home: { lat: number; lng: number };
  needs: Needs; status: Status; statusExplanation: string; score: number; tier: Tier; reasons: string[]; explanation: string;
  team: string | null; visited: boolean; escalated: boolean; homeInZone: boolean; preferredChannel: string;
  signals: {
    lv: { result: string; matchRate: number | null; at: string; source: string } | null;
    device: { state: 'OFFLINE' | 'ONLINE'; label: string; kind: string; since: string | null; evidence: { lastSessionEnded?: string; imei?: string; status?: string } | null; source: string } | null;
    outage: { postcode: string; cause: string | null; source: string } | null;
    reply: { parsed: string; raw: string; at: string } | null;
    reachability: { status: string; at: string; source: string } | null;
    outreach: { attempts: number; firstAt: string | null; lastAt: string | null; lastChannel: string | null };
  };
}
export interface Metrics {
  registered: number; inScope: number; checked: number; outsideZone: number; insideZone: number; unknown: number;
  callsAvoided: number; doorKnocksPrioritised: number; timeToFirstRankedListS: number | null; medianTimeToContactS: number | null;
  replyRate: number | null; signalsExplainedByOutage: number; tiers: Record<Tier, number>;
}
export interface EventView {
  id: string; name: string; hazard: 'BUSHFIRE' | 'FLOOD'; status: 'ACTIVE' | 'CLOSED'; declared_at: string; closed_at: string | null;
  zone: { version: number; polygon: Polygon; circles: Circle[]; createdAt: string } | null;
  previousZone: { version: number; polygon: Polygon } | null;
}
export interface ScenarioStatus {
  name: string | null; title: string | null; running: boolean; paused: boolean; speed: number; simNow: string;
  elapsedSimS: number | null; durationSimS: number | null; autoReplies: boolean; prompt: string | null;
  log: { at: number; label: string }[]; nextStep: { at: number; label: string } | null;
}
export interface Town {
  name: string; centre: { lat: number; lng: number };
  postcodes: { postcode: string; suburb: string; polygon: Polygon }[];
  zonePresets: Record<string, { label: string; polygon: Polygon }>;
}
export type Badge = 'SIMULATED' | 'LIVE' | 'PROPOSED API' | 'OFF' | 'TEMPLATE';
