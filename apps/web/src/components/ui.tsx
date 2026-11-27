import type { ReactNode } from 'react';
import type { Badge, ListRow, Status, Tier } from '../types';

export const TIERS: Tier[] = ['Act now', 'Next', 'Watch', 'Low', 'Resolved'];
export const tierColor: Record<Tier, string> = { 'Act now': '#b91c1c', Next: '#c2410c', Watch: '#a16207', Low: '#475569', Resolved: '#15803d' };
const tierBg: Record<Tier, string> = { 'Act now': 'bg-red-50 border-red-700', Next: 'bg-orange-50 border-orange-700', Watch: 'bg-amber-50 border-amber-700', Low: 'bg-slate-50 border-slate-500', Resolved: 'bg-green-50 border-green-700' };

export const statusLabel: Record<Status, string> = {
  CLEARED: 'Cleared', NEEDS_HELP: 'Needs help', CONFIRMED_LEFT: 'Confirmed left', SAFE_STAYING: 'Safe, staying',
  DEVICE_SILENT_NO_OUTAGE: 'Device silent – no outage', IN_ZONE_UNREACHABLE_OUTAGE: 'Unreachable – outage', IN_ZONE_NO_RESPONSE: 'In zone – no response',
  IN_ZONE_CONTACTING: 'In zone – contacting', LIKELY_LEFT: 'Likely left – not confirmed', UNKNOWN: 'Unknown', PENDING: 'Checking…',
};

export function SourceBadge({ source, title }: { source: Badge | string; title?: string }) {
  const cls =
    source === 'LIVE' ? 'border-green-700 text-green-800 bg-green-50'
    : source === 'PROPOSED API' ? 'border-purple-700 text-purple-800 bg-purple-50'
    : source === 'OFF' ? 'border-slate-400 text-slate-600 bg-white'
    : 'border-amber-700 text-amber-900 bg-amber-50';
  return <span title={title} className={`inline-block rounded border px-1.5 py-px text-[11px] font-bold uppercase tracking-wide whitespace-nowrap ${cls}`}>{source}</span>;
}

export function TierChip({ tier }: { tier: Tier }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold text-white whitespace-nowrap" style={{ background: tierColor[tier] }}>{tier}</span>;
}

export function StatusChip({ status }: { status: Status }) {
  return <span className="inline-block rounded border border-slate-400 bg-white px-2 py-0.5 text-xs font-semibold text-slate-800 whitespace-nowrap">{statusLabel[status]}</span>;
}

/** Text-first signal summary (colour is never the only signal). */
export function Signals({ row }: { row: ListRow }) {
  const s = row.signals;
  const items: [string, string, string][] = [];
  if (s.lv) items.push(['📡', `Zone check: ${s.lv.result === 'TRUE' ? 'in zone' : s.lv.result === 'FALSE' ? 'outside' : s.lv.result === 'PARTIAL' ? `partial ${s.lv.matchRate ?? ''}%` : 'unsure'}`, s.lv.result === 'FALSE' ? 'text-slate-600' : s.lv.result === 'TRUE' || s.lv.result === 'PARTIAL' ? 'text-red-800' : 'text-amber-800']);
  if (s.device) items.push([s.device.state === 'OFFLINE' ? '🔌' : '🔋', `${s.device.label}: ${s.device.state === 'OFFLINE' ? 'offline' : 'online'}`, s.device.state === 'OFFLINE' ? 'text-red-800 font-bold' : 'text-slate-600']);
  if (s.outage) items.push(['🚫', `Outage ${s.outage.postcode}`, 'text-purple-800 font-bold']);
  if (s.reply) items.push(['💬', `Reply: ${s.reply.parsed.replace('_', ' ').toLowerCase()}`, s.reply.parsed === 'HELP' ? 'text-red-800 font-bold' : 'text-green-800']);
  else if (s.outreach.attempts) items.push(['✉️', `${s.outreach.attempts} attempt${s.outreach.attempts > 1 ? 's' : ''}`, 'text-slate-700']);
  if (s.reachability?.status === 'NOT_CONNECTED') items.push(['📵', 'Phone not connected', 'text-purple-800']);
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs" aria-label="Signals">
      {items.map(([icon, text, cls]) => <li key={text} className={cls}><span aria-hidden>{icon}</span> {text}</li>)}
    </ul>
  );
}

export function needsList(n: ListRow['needs']) {
  return [n.power_dependent && 'Power-dependent', n.mobility_limited && 'Mobility limited', n.lives_alone && 'Lives alone', n.cognitive_or_communication_need && 'Cognitive/communication need'].filter(Boolean) as string[];
}

export function Panel({ title, right, children, className = '' }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-300 bg-white ${className}`}>
      <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2"><h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">{title}</h2>{right}</header>
      {children}
    </section>
  );
}

export function Button({ variant = 'default', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' | 'ghost' }) {
  const v = { default: 'border-slate-400 bg-white hover:bg-slate-100 text-slate-900', primary: 'border-blue-800 bg-blue-700 hover:bg-blue-800 text-white', danger: 'border-red-800 bg-red-700 hover:bg-red-800 text-white', ghost: 'border-transparent hover:bg-slate-100 text-slate-800' }[variant];
  return <button {...p} className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-sm font-semibold disabled:opacity-50 ${v} ${className}`} />;
}

export { tierBg };
