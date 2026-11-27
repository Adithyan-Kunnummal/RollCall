import type { ReactNode } from 'react';
import type { Badge, ListRow, Status, Tier } from '../types';

export const TIERS: Tier[] = ['Act now', 'Next', 'Watch', 'Low', 'Resolved'];

/** Map marker styling per tier: fill weight + size + stroke style (monochrome). */
export const tierMarker: Record<Tier, { fill: string; stroke: string; radius: number; dash?: string }> = {
  'Act now': { fill: '#000000', stroke: '#ffffff', radius: 9 },
  Next: { fill: '#525252', stroke: '#ffffff', radius: 8 },
  Watch: { fill: '#a3a3a3', stroke: '#000000', radius: 7 },
  Low: { fill: '#ffffff', stroke: '#000000', radius: 6 },
  Resolved: { fill: '#ffffff', stroke: '#737373', radius: 6, dash: '2 2' },
};

/** Tier chip + section bar: inversion for urgency, outline for calm. */
const tierChip: Record<Tier, string> = {
  'Act now': 'bg-ink text-paper border-ink',
  Next: 'bg-steel text-paper border-steel',
  Watch: 'bg-rule text-ink border-mist',
  Low: 'bg-paper text-ink border-ink',
  Resolved: 'bg-paper text-steel border-mist border-dashed',
};
export const tierBar: Record<Tier, string> = {
  'Act now': 'bg-ink text-paper',
  Next: 'bg-steel text-paper',
  Watch: 'bg-rule text-ink',
  Low: 'bg-paper text-ink border-y border-ink',
  Resolved: 'bg-wash text-steel border-y border-dashed border-mist',
};

export const statusLabel: Record<Status, string> = {
  CLEARED: 'Cleared', NEEDS_HELP: 'Needs help', CONFIRMED_LEFT: 'Confirmed left', SAFE_STAYING: 'Safe, staying',
  DEVICE_SILENT_NO_OUTAGE: 'Device silent, no outage', IN_ZONE_UNREACHABLE_OUTAGE: 'Unreachable: outage', IN_ZONE_NO_RESPONSE: 'In zone, no response',
  IN_ZONE_CONTACTING: 'In zone, contacting', LIKELY_LEFT: 'Likely left, unconfirmed', UNKNOWN: 'Unknown', PENDING: 'Checking',
};

export function SourceBadge({ source, title }: { source: Badge | string; title?: string }) {
  const cls =
    source === 'LIVE' ? 'border-ink bg-ink text-paper'
    : source === 'PROPOSED API' ? 'border-dashed border-ink bg-paper text-ink'
    : source === 'OFF' ? 'border-rule bg-paper text-mist'
    : 'border-mist bg-wash text-steel';
  const text = { SIMULATED: 'Simulated', LIVE: 'Live', 'PROPOSED API': 'Proposed API', OFF: 'Off', TEMPLATE: 'Template' }[source] ?? source;
  return <span title={title} className={`inline-block rounded-sm border px-1.5 text-[11px] font-bold leading-[18px] whitespace-nowrap ${cls}`}>{text}</span>;
}

export function TierChip({ tier }: { tier: Tier }) {
  return <span className={`inline-block rounded-sm border px-2 text-xs font-bold leading-5 whitespace-nowrap ${tierChip[tier]}`}>{tier}</span>;
}

export function StatusChip({ status }: { status: Status }) {
  const strong = status === 'NEEDS_HELP' || status === 'DEVICE_SILENT_NO_OUTAGE' || status === 'IN_ZONE_UNREACHABLE_OUTAGE';
  return <span className={`inline-block rounded-sm border px-1.5 text-xs leading-5 whitespace-nowrap ${strong ? 'border-ink font-bold text-ink' : 'border-rule text-steel'}`}>{statusLabel[status]}</span>;
}

/** Text-first signal summary. Critical signals are bold black; the rest recede to grey. */
export function Signals({ row }: { row: ListRow }) {
  const s = row.signals;
  const items: [string, string, boolean][] = [];
  if (s.lv) items.push(['Zone check', s.lv.result === 'TRUE' ? 'in zone' : s.lv.result === 'FALSE' ? 'outside' : s.lv.result === 'PARTIAL' ? `partial ${s.lv.matchRate ?? ''}%` : 'unsure', false]);
  if (s.device) items.push([s.device.label, s.device.state === 'OFFLINE' ? 'offline' : 'online', s.device.state === 'OFFLINE']);
  if (s.outage) items.push(['Network', `outage in ${s.outage.postcode}`, true]);
  if (s.reply) items.push(['Reply', s.reply.parsed.replace('_', ' ').toLowerCase(), s.reply.parsed === 'HELP']);
  else if (s.outreach.attempts) items.push(['Contacted', `${s.outreach.attempts}×`, false]);
  if (s.reachability?.status === 'NOT_CONNECTED') items.push(['Phone', 'not connected', true]);
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs" aria-label="Signals">
      {items.map(([k, v, hot]) => <li key={k} className={hot ? 'font-bold text-ink' : 'text-steel'}><span className={hot ? '' : 'text-mist'}>{k}</span> {v}</li>)}
    </ul>
  );
}

export function needsList(n: ListRow['needs']) {
  return [n.power_dependent && 'Power-dependent', n.mobility_limited && 'Mobility limited', n.lives_alone && 'Lives alone', n.cognitive_or_communication_need && 'Cognitive/communication need'].filter(Boolean) as string[];
}

export function Panel({ title, right, children, className = '' }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`border border-rule bg-paper ${className}`}>
      <header className="flex min-h-11 items-center justify-between gap-2 border-b border-rule px-4 py-2"><h2 className="text-[15px] font-bold">{title}</h2>{right}</header>
      {children}
    </section>
  );
}

export function Button({ variant = 'default', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' | 'ghost' }) {
  const v = {
    default: 'border-ink bg-paper text-ink hover:bg-wash',
    primary: 'border-ink bg-ink text-paper hover:bg-graphite',
    danger: 'border-ink bg-ink text-paper hover:bg-graphite',
    ghost: 'border-transparent text-ink hover:bg-wash underline-offset-2 hover:underline',
  }[variant];
  return <button {...p} className={`inline-flex h-8 items-center gap-1 rounded-sm border px-3 text-sm font-bold disabled:opacity-40 ${v} ${className}`} />;
}

export const fieldCls = 'rounded-sm border border-steel bg-paper px-2 h-8 text-sm';
