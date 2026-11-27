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

export function PersonDrawer({ eventId, personId, onClose }: { eventId: string; personId: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['person', personId, eventId], queryFn: () => api<Detail>(`/events/${eventId}/person/${personId}`), refetchInterval: 3000 });
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  const d = q.data;
  const ev = d?.row?.signals.device?.evidence;
  return (
    <aside role="dialog" aria-label="Person detail" className="fixed inset-y-0 right-0 z-[1500] flex w-[560px] flex-col border-l-2 border-slate-400 bg-white shadow-2xl">
      <header className="flex items-start justify-between border-b border-slate-200 p-4">
        <div>
          <h2 className="text-xl font-bold">{d?.person.name ?? '…'}</h2>
          <div className="text-sm text-slate-700">{d?.person.address}</div>
          {d?.row && <div className="mt-1 flex items-center gap-2"><TierChip tier={d.row.tier} /><StatusChip status={d.row.status} /><span className="text-lg font-bold">{d.row.score}</span></div>}
        </div>
        <Button variant="ghost" onClick={onClose} aria-label="Close">✕</Button>
      </header>
      {d && (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
          {d.row && (
            <section>
              <h3 className="font-bold">Why this rank</h3>
              <p className="mt-1 rounded bg-slate-100 p-2">{d.row.explanation}</p>
              <p className="mt-1">{d.row.statusExplanation}</p>
            </section>
          )}
          <section className="grid grid-cols-2 gap-2">
            <div><h3 className="font-bold">Needs</h3><p>{needsList(d.person.needs).join(', ') || 'None recorded'}</p></div>
            <div><h3 className="font-bold">Contact</h3><p>Prefers {d.person.preferredChannel}{d.person.trustedContact ? ` · trusted contact: ${d.person.trustedContact}` : ''}</p></div>
            <div><h3 className="font-bold">Devices</h3><p>{d.person.devices.map((x) => x.label).join(', ') || 'None'}</p></div>
            <div><h3 className="font-bold">Consent</h3><p>Zone check {d.person.consent.locationCheck ? '✓' : '✗'} · device watch {d.person.consent.deviceWatch ? '✓' : '✗'}</p></div>
          </section>
          {ev && (
            <section className="rounded border border-slate-300 p-2">
              <h3 className="flex items-center gap-2 font-bold">Cisco Control Center evidence <SourceBadge source={(ev as { source?: string }).source ?? 'SIMULATED'} /></h3>
              <p>Last session ended <b>{hhmm(ev.lastSessionEnded)}</b> · SIM {ev.status} · IMEI {ev.imei}</p>
            </section>
          )}
          <section>
            <h3 className="font-bold">Timeline</h3>
            <p className="text-xs text-slate-600">Network checks are yes/no answers only. RollCall never receives or stores where a phone is.</p>
            <ol className="mt-2 space-y-1.5 border-l-2 border-slate-300 pl-3">
              {d.timeline.map((t, i) => (
                <li key={i}>
                  <div className="flex items-center gap-2 text-xs text-slate-600"><span className="tabular-nums">{hhmmss(t.at)}</span><span className="font-semibold">{t.kind.replace(/_/g, ' ')}</span>{t.source !== 'COORDINATOR' && <SourceBadge source={t.source} />}</div>
                  <div>{t.text}</div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </aside>
  );
}
