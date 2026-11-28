import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, duration, hhmm, useLive } from '../api';
import type { EventView, ListRow, Polygon, Tier, Town } from '../types';
import { ZoneMap } from '../components/ZoneMap';
import { PersonDrawer } from '../components/PersonDrawer';
import { Button, Panel, Signals, SourceBadge, StatusChip, TIERS, TierChip, needsList, tierBg } from '../components/ui';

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
    setToast('Team A: top 5 · Team B: next 5 — see the Field Team pages');
  };

  return (
    <div className="flex h-full flex-col gap-2 p-2">
      <Header ev={ev} live={live} badges={health.data?.adapters} onToast={setToast} />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-2">
        <Panel
          className="flex min-h-0 flex-col"
          title="Warning zone & registered homes"
          right={
            <div className="flex items-center gap-3 text-xs">
              {ev?.zone && <span className="text-slate-600">Zone approximated by {ev.zone.circles.length} circles for network check</span>}
              <label className="flex items-center gap-1"><input type="checkbox" checked={showCircles} onChange={(e) => setShowCircles(e.target.checked)} /> show circles</label>
            </div>
          }
        >
          <ZoneControls ev={ev} town={town.data} draft={draft} setDraft={setDraft} onToast={setToast} />
          <div className="min-h-0 flex-1">
            {town.data && <ZoneMap town={town.data} event={ev} rows={rows} outagePostcodes={outagePcs} draft={draft ?? undefined} onMapClick={draft ? (lat, lng) => setDraft([...draft, [lat, lng]]) : undefined} onSelect={setSelected} selectedId={selected} showCircles={showCircles} />}
          </div>
          <Legend />
        </Panel>
        <Panel
          className="flex min-h-0 flex-col"
          title={<>Priority list {rows.length > 0 && <span className="font-normal normal-case text-slate-500">· {rows.length} people near the zone · ranked by deterministic rules, decided by you</span>}</>}
          right={active && rows.length > 0 && <Button onClick={bulkAssign} disabled={decide.isPending}>Assign Team A → top 5, Team B → next 5</Button>}
        >
          <RankedList rows={rows} active={active} selected={selected} onSelect={setSelected} decide={(b) => decide.mutate(b)} />
        </Panel>
      </div>
      <MetricsStrip live={live} />
      {selected && ev && <PersonDrawer eventId={ev.id} personId={selected} onClose={() => setSelected(null)} />}
      {toast && <div role="status" className="fixed bottom-24 left-1/2 z-[2000] -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-3 text-white shadow-xl">{toast}</div>}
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

  return (
    <header className="rounded-lg border border-slate-300 bg-white px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div>
          <div className="flex items-center gap-2">
            <span className={`rounded px-2 py-0.5 text-xs font-bold text-white ${ev?.hazard === 'FLOOD' ? 'bg-blue-700' : 'bg-red-700'}`}>{ev ? (ev.hazard === 'BUSHFIRE' ? '🔥 BUSHFIRE' : '🌊 FLOOD') : 'NO EVENT'}</span>
            <h1 className="text-xl font-bold">{ev ? ev.name : 'No warning declared'}</h1>
            {ev && <span className={`rounded px-1.5 text-xs font-bold ${ev.status === 'ACTIVE' ? 'bg-red-100 text-red-800' : 'bg-slate-200 text-slate-700'}`}>{ev.status}</span>}
          </div>
          <div className="text-sm text-slate-700">
            {ev ? <>Declared {hhmm(ev.declared_at)} · <b>{sinceMin} min</b> ago · zone <b>v{ev.zone?.version}</b></> : 'Checks only run during a declared event.'}
            {' · '}<span className={live.connected ? 'text-green-800' : 'text-red-800'}>{live.connected ? '● live' : '○ reconnecting'}</span>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {badges && badgeNames.map(([k, label]) => <span key={k} className="flex items-center gap-1">{label} <SourceBadge source={badges[k]} /></span>)}
          </div>
          <LiveCheck />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 rounded-md bg-slate-100 px-2 py-1 text-sm" aria-label="Demo controls">
          <span className="font-bold">Demo</span>
          <label className="flex items-center gap-1">speed
            <select className="rounded border border-slate-400 bg-white px-1" value={sc?.name ? sc.speed : speed} onChange={(e) => { setSpeed(+e.target.value); if (sc?.name) run(api('/scenario/speed', { body: { speed: +e.target.value } })); }}>
              {[1, 2, 10, 30].map((s) => <option key={s} value={s}>{s}×</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1" title="Scripted residents reply automatically (otherwise use the Resident Simulator)"><input type="checkbox" checked={autoReplies} onChange={(e) => setAutoReplies(e.target.checked)} /> auto replies</label>
          {sc?.name && !sc.paused && sc.running ? (
            <Button onClick={() => run(api('/scenario/pause', { body: {} }))}>⏸ Pause</Button>
          ) : (
            <Button variant="primary" onClick={() => run(api('/scenario/bushfire/start', { body: { speed, autoReplies } }))}>▶ {sc?.name && sc.paused ? 'Resume' : 'Start bushfire'}</Button>
          )}
          <Button onClick={() => { if (confirm('Reset the demo? This wipes events and reloads the synthetic register.')) run(api('/scenario/reset', { body: {} })); }}>↺ Reset</Button>
          {sc?.name && <span className="tabular-nums text-slate-700">T+{Math.floor((sc.elapsedSimS ?? 0) / 60)}:{String((sc.elapsedSimS ?? 0) % 60).padStart(2, '0')}</span>}
        </div>
      </div>
      {sc?.prompt && sc.running && <div className="mt-2 rounded-md border-l-4 border-blue-700 bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-900">Presenter: {sc.prompt}</div>}
    </header>
  );
}

type Check = { ok: true; ms: number; summary: string } | { ok: false; ms: number; error: string };
type LiveCheckResult = { at: string; lv: Check; na: Check; loc: Check };

/** One real call to each featured Telstra API in the sandbox, independent of the (simulated) scenario. */
function LiveCheck() {
  const cfg = useQuery({ queryKey: ['live-check'], queryFn: () => api<{ enabled: boolean; phone: string }>('/live-check') });
  const m = useMutation({ mutationFn: () => api<LiveCheckResult>('/live-check', { body: {} }) });
  if (!cfg.data?.enabled) return null;
  const r = m.data;
  const rows: [keyof Omit<LiveCheckResult, 'at'>, string][] = [['lv', 'Location Verification'], ['na', 'Network Availability'], ['loc', 'Loss of Connectivity']];
  return (
    <div className="text-xs" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <Button className="!py-0.5 !text-xs" disabled={m.isPending} onClick={() => m.mutate()}>{m.isPending ? 'Calling Telstra…' : 'Verify with Telstra sandbox'}</Button>
        <SourceBadge source="LIVE" title="Real calls to Telstra's developer sandbox (the sandbox returns test data)" />
        {r && <span className="text-slate-600">3 real API calls at {hhmm(r.at)}</span>}
        {m.error && <span className="text-red-800">{(m.error as Error).message}</span>}
      </div>
      {r && (
        <ul className="mt-1 space-y-0.5">
          {rows.map(([k, label]) => {
            const c = r[k];
            return (
              <li key={k}>
                <span className={c.ok ? 'text-green-800' : 'text-red-800'} aria-hidden>{c.ok ? '✓' : '✗'}</span> <b>{label}</b>{' '}
                {c.ok ? c.summary : <span className="text-red-800">failed: {c.error}</span>} <span className="text-slate-500">({c.ms} ms)</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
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
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
      {!active && (
        <>
          <input aria-label="Event name" className="w-72 rounded border border-slate-400 px-2 py-1" value={name} onChange={(e) => setName(e.target.value)} />
          <select aria-label="Hazard" className="rounded border border-slate-400 px-1 py-1" value={hazard} onChange={(e) => setHazard(e.target.value as 'BUSHFIRE' | 'FLOOD')}><option value="BUSHFIRE">Bushfire</option><option value="FLOOD">Flood</option></select>
        </>
      )}
      {draft ? (
        <>
          <span className="font-semibold text-blue-900">Click the map to add corners ({draft.length})</span>
          <Button variant="primary" disabled={draft.length < 3} onClick={() => submit(fromDraft())}>{active ? 'Apply new zone' : 'Declare warning'}</Button>
          <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
        </>
      ) : (
        <>
          <select aria-label="Zone preset" className="rounded border border-slate-400 px-1 py-1" value={preset} onChange={(e) => setPreset(e.target.value)}>
            {presets.map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
          <Button variant={active ? 'default' : 'danger'} onClick={() => town && submit(town.zonePresets[preset].polygon)}>{active ? 'Expand / replace zone' : 'Declare warning'}</Button>
          <Button variant="ghost" onClick={() => setDraft([])}>✏️ Draw zone</Button>
          {active && <Button className="ml-auto" onClick={async () => { if (confirm('Close this event? All network checks stop.')) { await api(`/events/${ev!.id}/close`, { body: {} }).catch((e) => onToast(e.message)); qc.invalidateQueries({ queryKey: ['event'] }); } }}>Close event</Button>}
        </>
      )}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-3 py-1.5 text-xs text-slate-700">
      {TIERS.map((t) => <span key={t} className="flex items-center gap-1"><TierChip tier={t} /></span>)}
      <span>● = registered home address (never a phone position)</span>
      <span className="text-purple-800">▨ = network outage area</span>
    </div>
  );
}

function RankedList({ rows, active, selected, onSelect, decide }: { rows: ListRow[]; active: boolean; selected: string | null; onSelect: (id: string) => void; decide: (b: { personId: string; action: string; team?: string }) => void }) {
  const prevTier = useRef(new Map<string, Tier>());
  const changed = new Set(rows.filter((r) => prevTier.current.get(r.personId) && prevTier.current.get(r.personId) !== r.tier).map((r) => r.personId));
  useEffect(() => { prevTier.current = new Map(rows.map((r) => [r.personId, r.tier])); }, [rows]);

  if (!rows.length) return <p className="p-6 text-slate-600">No ranked list yet. Declare a warning (or press <b>Start bushfire</b>) — RollCall then asks the network one yes/no question per opted-in person.</p>;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {TIERS.map((tier) => {
        const group = rows.filter((r) => r.tier === tier);
        if (!group.length) return null;
        return (
          <section key={tier} aria-label={tier}>
            <h3 className={`sticky top-0 z-10 flex items-center gap-2 border-y-2 px-3 py-1 text-sm font-bold ${tierBg[tier]}`} style={{ borderColor: undefined }}>
              <TierChip tier={tier} /> {group.length} {tier === 'Low' && <span className="font-normal text-slate-600">— includes phones outside the zone: deprioritised, still awaiting confirmation</span>}
            </h3>
            <ul>
              {group.map((r) => (
                <li key={r.personId} className={`border-b border-slate-200 ${selected === r.personId ? 'bg-blue-50' : ''} ${changed.has(r.personId) ? 'flash' : ''}`}>
                  <div className="flex items-start gap-3 px-3 py-2">
                    <div className="w-11 shrink-0 text-center text-2xl font-bold tabular-nums" style={{ color: r.tier === 'Resolved' ? '#15803d' : undefined }} aria-label={`score ${r.score}`}>{r.score}</div>
                    <button className="min-w-0 flex-1 text-left" onClick={() => onSelect(r.personId)} aria-label={`Open details for ${r.name}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold">{r.name}</span>
                        <StatusChip status={r.status} />
                        {r.team && <span className="rounded bg-blue-700 px-1.5 text-xs font-bold text-white">{r.team}{r.visited ? ' ✓ visited' : ''}</span>}
                        {r.escalated && <span className="rounded bg-red-800 px-1.5 text-xs font-bold text-white">000 escalated</span>}
                        <span className="truncate text-xs text-slate-600">{r.address}</span>
                      </div>
                      <div className="text-sm text-slate-900">{r.statusExplanation}</div>
                      <div className="text-xs text-slate-600">{r.reasons.join(' · ')}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-3"><Signals row={r} />{needsList(r.needs).length > 0 && <span className="text-xs text-slate-700">Needs: {needsList(r.needs).join(', ')}</span>}</div>
                    </button>
                    {active && r.tier !== 'Resolved' && (
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <select aria-label={`Assign team for ${r.name}`} className="rounded border border-slate-400 bg-white px-1 text-sm" value="" onChange={(e) => e.target.value && decide({ personId: r.personId, action: 'ASSIGN_TEAM', team: e.target.value })}>
                          <option value="">Assign team…</option>
                          {TEAMS.map((t) => <option key={t}>{t}</option>)}
                        </select>
                        <div className="flex gap-1">
                          <button className="rounded border border-green-800 px-1.5 text-xs font-semibold text-green-900 hover:bg-green-50" onClick={() => confirm(`Mark ${r.name} as cleared? Only do this when you know they are safe.`) && decide({ personId: r.personId, action: 'MARK_CLEARED' })}>Mark cleared</button>
                          <button className="rounded border border-red-800 px-1.5 text-xs font-semibold text-red-900 hover:bg-red-50" onClick={() => confirm(`Record an escalation to 000 for ${r.name}? RollCall does not call 000 — you must call directly.`) && decide({ personId: r.personId, action: 'ESCALATE_000' })}>Escalate to 000</button>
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
  const cells: [string, string, string?][] = m
    ? [
        ['In register', `${m.registered}`, `${m.inScope} near zone`],
        ['Checked', `${m.checked}`],
        ['Phones in zone', `${m.insideZone}`],
        ['Outside zone', `${m.outsideZone}`, 'not confirmed safe'],
        ['Network unsure', `${m.unknown}`],
        ['Calls avoided', `${m.callsAvoided}`, 'deprioritised, still awaiting confirmation'],
        ['Door-knocks prioritised', `${m.doorKnocksPrioritised}`, 'Act now + Next'],
        ['Time to first ranked list', duration(m.timeToFirstRankedListS)],
        ['Median time to contact', duration(m.medianTimeToContactS)],
        ['Reply rate', m.replyRate == null ? '—' : `${m.replyRate}%`],
        ['Explained by outage', `${m.signalsExplainedByOutage}`, 'unreachable, send a visit'],
      ]
    : [];
  return (
    <footer className="grid grid-cols-11 gap-1 rounded-lg border border-slate-300 bg-white p-1" aria-label="Live metrics">
      {cells.length ? cells.map(([k, v, sub]) => (
        <div key={k} className="rounded bg-slate-50 px-2 py-1">
          <div className="text-[11px] font-semibold uppercase leading-tight text-slate-600">{k}</div>
          <div className="text-xl font-bold tabular-nums leading-tight">{v}</div>
          {sub && <div className="text-[10px] leading-tight text-slate-600">{sub}</div>}
        </div>
      )) : <div className="col-span-11 px-2 py-2 text-sm text-slate-600">Metrics appear once a warning is declared. Times shown in simulated time.</div>}
    </footer>
  );
}
