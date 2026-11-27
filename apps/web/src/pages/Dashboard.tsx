import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, duration, hhmm, useLive } from '../api';
import type { EventView, ListRow, Polygon, Tier, Town } from '../types';
import { ZoneMap } from '../components/ZoneMap';
import { PersonDrawer } from '../components/PersonDrawer';
import { Button, Panel, Signals, SourceBadge, StatusChip, TIERS, TierChip, fieldCls, needsList, tierBar, tierMarker } from '../components/ui';

const TEAMS = ['Team A', 'Team B', 'Team C'];

export function Dashboard() {
  const live = useLive();
  const qc = useQueryClient();
  const town = useQuery({ queryKey: ['town'], queryFn: () => api<Town>('/town') });
  const event = useQuery({ queryKey: ['event'], queryFn: () => api<EventView | null>('/events/current') });
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<{ adapters: Record<string, string> }>('/health') });
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<[number, number][] | null>(null);
  const [showCircles, setShowCircles] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const ev = event.data ?? null;
  const active = ev?.status === 'ACTIVE';
  const rows = live.eventId && live.eventId === ev?.id ? live.list : [];
  const outagePcs = useMemo(() => new Set(rows.flatMap((r) => (r.signals.outage ? [r.signals.outage.postcode] : []))), [rows]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); } }, [toast]);

  const decide = useMutation({
    mutationFn: (b: { personId: string; action: string; team?: string; note?: string }) => api<{ reminder?: string }>(`/events/${ev!.id}/decisions`, { body: b }),
    onSuccess: (r) => { if (r.reminder) setToast(r.reminder); qc.invalidateQueries({ queryKey: ['person'] }); },
    onError: (e) => setToast((e as Error).message),
  });

  const bulkAssign = async () => {
    const open = rows.filter((r) => r.tier !== 'Resolved' && r.status !== 'SAFE_STAYING');
    for (const [i, r] of open.slice(0, 10).entries()) await decide.mutateAsync({ personId: r.personId, action: 'ASSIGN_TEAM', team: i < 5 ? 'Team A' : 'Team B' });
    setToast('Assigned the top 5 to Team A and the next 5 to Team B. Their lists are on the Field team page.');
  };

  return (
    <div className="flex h-full flex-col">
      <Header ev={ev} live={live} badges={health.data?.adapters} onToast={setToast} />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-px bg-rule">
        <Panel
          className="flex min-h-0 flex-col border-0"
          title="Zone and registered homes"
          right={
            <label className="flex items-center gap-2 text-xs text-steel">
              <input type="checkbox" className="accent-black" checked={showCircles} onChange={(e) => setShowCircles(e.target.checked)} />
              {ev?.zone ? `Show the ${ev.zone.circles.length} circles used for network checks` : 'Show network-check circles'}
            </label>
          }
        >
          <ZoneControls ev={ev} town={town.data} draft={draft} setDraft={setDraft} onToast={setToast} />
          <div className="min-h-0 flex-1">
            {town.data && <ZoneMap town={town.data} event={ev} rows={rows} outagePostcodes={outagePcs} draft={draft ?? undefined} onMapClick={draft ? (lat, lng) => setDraft([...draft, [lat, lng]]) : undefined} onSelect={setSelected} selectedId={selected} showCircles={showCircles} />}
          </div>
          <Legend />
        </Panel>
        <Panel
          className="flex min-h-0 flex-col border-0"
          title={<>Priority list{rows.length > 0 && <span className="ml-2 font-normal text-steel">{rows.length} people near the zone. Ranked by fixed rules; you decide.</span>}</>}
          right={active && rows.length > 0 && <Button onClick={bulkAssign} disabled={decide.isPending}>Assign top 5 to Team A, next 5 to Team B</Button>}
        >
          <RankedList rows={rows} active={active} selected={selected} onSelect={setSelected} decide={(b) => decide.mutate(b)} />
        </Panel>
      </div>
      <MetricsStrip live={live} />
      {selected && ev && <PersonDrawer eventId={ev.id} personId={selected} onClose={() => setSelected(null)} />}
      {toast && <div role="status" className="fixed bottom-24 left-1/2 z-[2000] -translate-x-1/2 rounded-sm bg-ink px-4 py-3 text-paper shadow-[0_0_0_1px_#fff]">{toast}</div>}
    </div>
  );
}

function Header({ ev, live, badges, onToast }: { ev: EventView | null; live: ReturnType<typeof useLive>; badges?: Record<string, string>; onToast: (s: string) => void }) {
  const sc = live.scenario;
  const [speed, setSpeed] = useState(2);
  const [autoReplies, setAutoReplies] = useState(false);
  const simNow = sc ? Date.parse(sc.simNow) : Date.now();
  const sinceMin = ev ? Math.max(0, Math.floor((simNow - Date.parse(ev.declared_at)) / 60e3)) : null;
  const run = (p: Promise<unknown>) => p.catch((e) => onToast((e as Error).message));
  const badgeNames: [string, string][] = [['locationVerification', 'Location Verification'], ['networkAvailability', 'Network Availability'], ['lossOfConnectivity', 'IoT Loss of Connectivity'], ['controlCenter', 'Cisco Control Center'], ['deviceReachability', 'Device Reachability'], ['messaging', 'Messaging']];
  const t = sc?.elapsedSimS ?? 0;

  return (
    <header className="border-b border-rule bg-paper">
      <div className="flex items-stretch">
        <div className={`flex min-w-0 flex-1 items-center gap-5 px-5 py-3 ${ev?.status === 'ACTIVE' ? 'border-l-[6px] border-ink' : 'border-l-[6px] border-rule'}`}>
          <div className="min-w-0">
            <div className="flex items-baseline gap-3">
              <h1 className="truncate text-2xl font-bold tracking-tight">{ev ? ev.name : 'No warning declared'}</h1>
              {ev && <span className={`shrink-0 rounded-sm px-1.5 text-xs font-bold leading-5 ${ev.status === 'ACTIVE' ? 'bg-ink text-paper' : 'border border-mist text-steel'}`}>{ev.status === 'ACTIVE' ? 'Active' : 'Closed'}</span>}
            </div>
            <p className="text-sm text-steel">
              {ev ? <>{ev.hazard === 'BUSHFIRE' ? 'Bushfire' : 'Flood'} warning, declared {hhmm(ev.declared_at)} ({sinceMin} min ago). Zone version {ev.zone?.version}.</> : 'Network checks only run while a warning is active.'}
              <span className="ml-3 inline-flex items-center gap-1.5"><span className={`inline-block h-2 w-2 rounded-full ${live.connected ? 'bg-ink' : 'border border-ink'}`} aria-hidden />{live.connected ? 'Live' : 'Reconnecting'}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 border-l border-rule bg-wash px-4 text-sm" aria-label="Demo controls">
          <label className="flex items-center gap-1.5 text-steel">Speed
            <select className={fieldCls} value={sc?.name ? sc.speed : speed} onChange={(e) => { setSpeed(+e.target.value); if (sc?.name) run(api('/scenario/speed', { body: { speed: +e.target.value } })); }}>
              {[1, 2, 10, 30].map((s) => <option key={s} value={s}>{s}×</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-steel" title="Scripted residents reply automatically. Otherwise reply from the Resident simulator.">
            <input type="checkbox" className="accent-black" checked={autoReplies} onChange={(e) => setAutoReplies(e.target.checked)} /> Auto replies
          </label>
          {sc?.name && !sc.paused && sc.running ? (
            <Button onClick={() => run(api('/scenario/pause', { body: {} }))}>Pause</Button>
          ) : (
            <Button variant="primary" onClick={() => run(api('/scenario/bushfire/start', { body: { speed, autoReplies } }))}>{sc?.name && sc.paused ? 'Resume' : 'Start bushfire scenario'}</Button>
          )}
          <Button variant="ghost" onClick={() => { if (confirm('Reset the demo? This deletes events and reloads the synthetic register.')) run(api('/scenario/reset', { body: {} })); }}>Reset</Button>
          {sc?.name && <span className="w-16 text-right text-lg font-bold tabular-nums" aria-label="Scenario time">T+{Math.floor(t / 60)}:{String(t % 60).padStart(2, '0')}</span>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-rule px-5 py-1.5 text-xs text-steel">
        <span className="text-ink">Data sources</span>
        {badges && badgeNames.map(([k, label]) => <span key={k} className="flex items-center gap-1.5">{label} <SourceBadge source={badges[k]} /></span>)}
      </div>
      {sc?.prompt && sc.running && <div className="border-t border-ink bg-ink px-5 py-2 text-sm font-bold text-paper">Presenter: {sc.prompt}</div>}
    </header>
  );
}

function ZoneControls({ ev, town, draft, setDraft, onToast }: { ev: EventView | null; town?: Town; draft: [number, number][] | null; setDraft: (d: [number, number][] | null) => void; onToast: (s: string) => void }) {
  const qc = useQueryClient();
  const active = ev?.status === 'ACTIVE';
  const [name, setName] = useState('Wattle Creek Bushfire – Watch and Act');
  const [hazard, setHazard] = useState<'BUSHFIRE' | 'FLOOD'>('BUSHFIRE');
  const presets = town ? Object.entries(town.zonePresets) : [];
  const [preset, setPreset] = useState('wattle-creek-v1');
  const submit = async (polygon: Polygon) => {
    try {
      if (active) await api(`/events/${ev!.id}/zone`, { body: { polygon } });
      else await api('/events', { body: { name, hazard, polygon } });
      setDraft(null);
      qc.invalidateQueries({ queryKey: ['event'] });
    } catch (e) { onToast((e as Error).message); }
  };
  const fromDraft = (): Polygon => ({ type: 'Polygon', coordinates: [[...draft!.map(([lat, lng]) => [lng, lat]), [draft![0][1], draft![0][0]]]] });

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-rule bg-wash px-4 py-2 text-sm">
      {!active && (
        <>
          <input aria-label="Event name" className={`${fieldCls} w-72`} value={name} onChange={(e) => setName(e.target.value)} />
          <select aria-label="Hazard" className={fieldCls} value={hazard} onChange={(e) => setHazard(e.target.value as 'BUSHFIRE' | 'FLOOD')}><option value="BUSHFIRE">Bushfire</option><option value="FLOOD">Flood</option></select>
        </>
      )}
      {draft ? (
        <>
          <span className="font-bold">Click the map to place corners ({draft.length} so far)</span>
          <Button variant="primary" disabled={draft.length < 3} onClick={() => submit(fromDraft())}>{active ? 'Apply new zone' : 'Declare warning'}</Button>
          <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
        </>
      ) : (
        <>
          <select aria-label="Zone preset" className={fieldCls} value={preset} onChange={(e) => setPreset(e.target.value)}>
            {presets.map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
          <Button variant={active ? 'default' : 'primary'} onClick={() => town && submit(town.zonePresets[preset].polygon)}>{active ? 'Replace zone' : 'Declare warning'}</Button>
          <Button variant="ghost" onClick={() => setDraft([])}>Draw a zone</Button>
          {active && <Button variant="ghost" className="ml-auto" onClick={async () => { if (confirm('Close this event? All network checks stop.')) { await api(`/events/${ev!.id}/close`, { body: {} }).catch((e) => onToast(e.message)); qc.invalidateQueries({ queryKey: ['event'] }); } }}>Close event</Button>}
        </>
      )}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-rule px-4 py-2 text-xs text-steel">
      {TIERS.map((t) => {
        const m = tierMarker[t];
        return (
          <span key={t} className="flex items-center gap-1.5">
            <svg width="14" height="14" aria-hidden><circle cx="7" cy="7" r="5.5" fill={m.fill} stroke={m.stroke === '#ffffff' ? '#000' : m.stroke} strokeWidth="1.5" strokeDasharray={m.dash} /></svg>{t}
          </span>
        );
      })}
      <span className="flex items-center gap-1.5"><svg width="18" height="12" aria-hidden><rect x="1" y="1" width="16" height="10" fill="#262626" fillOpacity=".28" stroke="#000" strokeDasharray="2 2" /></svg>Network outage</span>
      <span className="ml-auto">Dots are registered home addresses, never phone positions.</span>
    </div>
  );
}

function RankedList({ rows, active, selected, onSelect, decide }: { rows: ListRow[]; active: boolean; selected: string | null; onSelect: (id: string) => void; decide: (b: { personId: string; action: string; team?: string }) => void }) {
  const prevTier = useRef(new Map<string, Tier>());
  const changed = new Set(rows.filter((r) => prevTier.current.get(r.personId) && prevTier.current.get(r.personId) !== r.tier).map((r) => r.personId));
  useEffect(() => { prevTier.current = new Map(rows.map((r) => [r.personId, r.tier])); }, [rows]);

  if (!rows.length) return (
    <div className="p-8 text-steel">
      <p className="text-lg text-ink">No one to rank yet.</p>
      <p className="mt-1 max-w-[60ch]">Declare a warning, or start the bushfire scenario. RollCall then asks the network one yes-or-no question for each person who opted in: is their phone inside the zone?</p>
    </div>
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {TIERS.map((tier) => {
        const group = rows.filter((r) => r.tier === tier);
        if (!group.length) return null;
        return (
          <section key={tier} aria-label={tier}>
            <h3 className={`sticky top-0 z-10 flex items-baseline gap-3 px-4 py-1.5 text-sm font-bold ${tierBar[tier]}`}>
              <span className="text-base">{tier}</span><span className="tabular-nums">{group.length}</span>
              {tier === 'Low' && <span className="font-normal text-steel">Includes phones outside the zone. Lower priority, still not confirmed safe.</span>}
            </h3>
            <ul>
              {group.map((r) => (
                <li key={r.personId} className={`border-b border-rule ${selected === r.personId ? 'bg-wash shadow-[inset_4px_0_0_#000]' : ''} ${changed.has(r.personId) ? 'flash' : ''}`}>
                  <div className="flex items-start gap-4 px-4 py-2.5">
                    <div className={`w-12 shrink-0 text-right text-[28px] font-bold leading-none tabular-nums ${r.tier === 'Resolved' ? 'text-mist' : ''}`} aria-label={`score ${r.score}`}>{r.score}</div>
                    <button className="min-w-0 flex-1 text-left" onClick={() => onSelect(r.personId)} aria-label={`Open details for ${r.name}`}>
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="text-[17px] font-bold">{r.name}</span>
                        <StatusChip status={r.status} />
                        {r.team && <span className="rounded-sm bg-ink px-1.5 text-xs font-bold leading-5 text-paper">{r.team}{r.visited ? ', visited' : ''}</span>}
                        {r.escalated && <span className="rounded-sm border-2 border-ink px-1.5 text-xs font-bold leading-4">000 escalated</span>}
                        <span className="truncate text-xs text-steel">{r.address}</span>
                      </div>
                      <div className="mt-0.5 text-[15px]">{r.statusExplanation}</div>
                      <div className="text-xs text-steel">{r.reasons.join('; ')}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4"><Signals row={r} />{needsList(r.needs).length > 0 && <span className="text-xs text-ink">{needsList(r.needs).join(', ')}</span>}</div>
                    </button>
                    {active && r.tier !== 'Resolved' && (
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <select aria-label={`Assign team for ${r.name}`} className={`${fieldCls} h-7`} value="" onChange={(e) => e.target.value && decide({ personId: r.personId, action: 'ASSIGN_TEAM', team: e.target.value })}>
                          <option value="">Assign team</option>
                          {TEAMS.map((t) => <option key={t}>{t}</option>)}
                        </select>
                        <div className="flex gap-1">
                          <button className="h-7 rounded-sm border border-steel px-2 text-xs font-bold hover:bg-wash" onClick={() => confirm(`Mark ${r.name} as cleared? Only do this when you know they are safe.`) && decide({ personId: r.personId, action: 'MARK_CLEARED' })}>Mark cleared</button>
                          <button className="h-7 rounded-sm border-2 border-ink px-2 text-xs font-bold hover:bg-ink hover:text-paper" onClick={() => confirm(`Record an escalation to 000 for ${r.name}? RollCall doesn't call 000. Call them directly.`) && decide({ personId: r.personId, action: 'ESCALATE_000' })}>Escalate to 000</button>
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function MetricsStrip({ live }: { live: ReturnType<typeof useLive> }) {
  const m = live.metrics;
  if (!m) return <footer aria-label="Live metrics" className="border-t border-rule bg-paper px-5 py-3 text-sm text-steel">Metrics appear once a warning is declared. Times are in simulated time.</footer>;
  const groups: { title: string; cells: [string, string, string?][] }[] = [
    { title: 'Register', cells: [['People near zone', `${m.inScope}`, `of ${m.registered}`], ['Checked', `${m.checked}`]] },
    { title: 'Network answers', cells: [['Phone in zone', `${m.insideZone}`], ['Outside zone', `${m.outsideZone}`, 'not confirmed safe'], ['Unsure', `${m.unknown}`]] },
    { title: 'Effort saved', cells: [['Calls avoided', `${m.callsAvoided}`, 'still awaiting confirmation'], ['Door-knocks prioritised', `${m.doorKnocksPrioritised}`, 'Act now and Next'], ['Explained by outage', `${m.signalsExplainedByOutage}`, 'send a visit']] },
    { title: 'Speed', cells: [['First full list', duration(m.timeToFirstRankedListS)], ['Median time to contact', duration(m.medianTimeToContactS)], ['Reply rate', m.replyRate == null ? '—' : `${m.replyRate}%`]] },
  ];
  return (
    <footer className="flex divide-x divide-rule border-t border-rule bg-paper" aria-label="Live metrics">
      {groups.map((g) => (
        <div key={g.title} className="flex-1 px-4 py-2">
          <div className="text-xs text-steel">{g.title}</div>
          <div className="mt-0.5 flex gap-6">
            {g.cells.map(([k, v, sub]) => (
              <div key={k}>
                <div className="text-[26px] font-bold leading-tight tabular-nums">{v}</div>
                <div className="text-xs leading-tight">{k}</div>
                {sub && <div className="text-[11px] leading-tight text-steel">{sub}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </footer>
  );
}
