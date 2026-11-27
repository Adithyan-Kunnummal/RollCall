import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, hhmm, hhmmss } from '../api';
import type { ListRow } from '../types';
import { Button, SourceBadge, StatusChip, TierChip, needsList } from './ui';

interface Detail {
  person: { id: string; name: string; address: string; postcode: string; preferredChannel: string; trustedContact: string | null; needs: ListRow['needs']; devices: { kind: string; label: string }[]; consent: { locationCheck: boolean; deviceWatch: boolean; recordedAt: string } };
  row: ListRow | null;
  timeline: { at: string; kind: string; text: string; source: string }[];
}

const kindName: Record<string, string> = {
  LV_CHECK: 'Network check', OUTREACH: 'Message sent', REPLY: 'Reply', DECISION: 'Coordinator decision', LOST_CONNECTIVITY: 'Device offline', RECONNECTED: 'Device back online',
  CC_EVIDENCE: 'Control Center evidence', CC_PING_SENT: 'Wake-up sent', OUTREACH_PAUSED_OUTAGE: 'Outreach paused', OUTREACH_RESUMED: 'Outreach resumed',
};
const strongKinds = new Set(['REPLY', 'DECISION', 'LOST_CONNECTIVITY', 'OUTREACH_PAUSED_OUTAGE']);

export function PersonDrawer({ eventId, personId, onClose }: { eventId: string; personId: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['person', personId, eventId], queryFn: () => api<Detail>(`/events/${eventId}/person/${personId}`), refetchInterval: 3000 });
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  const d = q.data;
  const ev = d?.row?.signals.device?.evidence;
  return (
    <aside role="dialog" aria-label="Person detail" className="fixed inset-y-0 right-0 z-[1500] flex w-[560px] flex-col border-l-2 border-ink bg-paper shadow-[-24px_0_48px_rgba(0,0,0,0.18)]">
      <header className="flex items-start justify-between gap-4 bg-ink p-5 text-paper">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight">{d?.person.name ?? 'Loading'}</h2>
          <div className="text-sm text-mist">{d?.person.address}</div>
        </div>
        {d?.row && <div className="text-right"><div className="text-4xl font-bold leading-none tabular-nums">{d.row.score}</div><div className="text-xs text-mist">priority score</div></div>}
        <button onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 h-8 w-8 text-xl text-mist hover:text-paper">×</button>
      </header>
      {d && (
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 text-sm">
          {d.row && (
            <section>
              <div className="flex items-center gap-2"><TierChip tier={d.row.tier} /><StatusChip status={d.row.status} /></div>
              <p className="mt-3 text-base">{d.row.statusExplanation}</p>
              <h3 className="mt-4 font-bold">Why this score</h3>
              <ul className="mt-1 divide-y divide-rule border-y border-rule">
                {d.row.reasons.map((r) => { const m = r.match(/^(.*) \(([+−]\d+)\)$/); return <li key={r} className="flex justify-between gap-4 py-1"><span>{m ? m[1] : r}</span><span className="font-bold tabular-nums">{m?.[2]}</span></li>; })}
              </ul>
            </section>
          )}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
            <div><dt className="text-steel">Needs</dt><dd>{needsList(d.person.needs).join(', ') || 'None recorded'}</dd></div>
            <div><dt className="text-steel">Contact</dt><dd>Prefers {d.person.preferredChannel === 'SMS' ? 'text' : 'calls'}{d.person.trustedContact ? `. Trusted contact: ${d.person.trustedContact}` : ''}</dd></div>
            <div><dt className="text-steel">Devices</dt><dd>{d.person.devices.map((x) => x.label).join(', ') || 'None'}</dd></div>
            <div><dt className="text-steel">Consent</dt><dd>Zone check {d.person.consent.locationCheck ? 'yes' : 'no'}, device watch {d.person.consent.deviceWatch ? 'yes' : 'no'}</dd></div>
          </dl>
          {ev && (
            <section className="border-l-4 border-ink bg-wash p-3">
              <h3 className="flex items-center gap-2 font-bold">Cisco Control Center evidence <SourceBadge source={(ev as { source?: string }).source ?? 'SIMULATED'} /></h3>
              <p className="mt-1">Last session ended at <b>{hhmm(ev.lastSessionEnded)}</b>. SIM {ev.status?.toLowerCase()}, IMEI {ev.imei}.</p>
            </section>
          )}
          <section>
            <h3 className="font-bold">Timeline</h3>
            <p className="text-xs text-steel">Network checks return yes or no only. RollCall never receives or stores where a phone is.</p>
            <ol className="mt-3 border-l border-ink">
              {d.timeline.map((t, i) => (
                <li key={i} className="relative pb-3 pl-4">
                  <span className={`absolute -left-[5px] top-1.5 h-[9px] w-[9px] ${strongKinds.has(t.kind) ? 'bg-ink' : 'border border-ink bg-paper'}`} aria-hidden />
                  <div className="flex items-center gap-2 text-xs text-steel"><span className="tabular-nums">{hhmmss(t.at)}</span><span className="font-bold text-ink">{kindName[t.kind] ?? t.kind}</span>{t.source !== 'COORDINATOR' && <SourceBadge source={t.source} />}</div>
                  <div className="mt-0.5">{t.text}</div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
      <footer className="border-t border-rule p-3 text-right"><Button onClick={onClose}>Close</Button></footer>
    </aside>
  );
}
