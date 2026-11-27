import { useParams, NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, useLive } from '../api';
import type { EventView } from '../types';
import { StatusChip, TierChip, needsList } from '../components/ui';

/** Read-only list for volunteers: assigned addresses, reason, needs. "Visited" records a decision note. */
export function FieldTeam() {
  const { team = 'Team-A' } = useParams();
  const teamName = decodeURIComponent(team).replace(/-/g, ' ');
  const live = useLive();
  const ev = useQuery({ queryKey: ['event'], queryFn: () => api<EventView | null>('/events/current') });
  const rows = live.list.filter((r) => r.team?.toLowerCase() === teamName.toLowerCase());
  const toggle = (personId: string, visited: boolean) => api(`/events/${ev.data!.id}/decisions`, { body: { personId, action: 'NOTE', note: visited ? 'UNVISITED' : 'VISITED' } });
  const done = rows.filter((r) => r.visited).length;

  return (
    <div className="mx-auto max-w-3xl px-6 py-6">
      <nav className="mb-6 flex border-b border-rule" aria-label="Teams">
        {['Team A', 'Team B', 'Team C'].map((t) => <NavLink key={t} to={`/team/${t.replace(' ', '-')}`} className={({ isActive }) => `-mb-px border-b-[3px] px-4 py-2 ${isActive ? 'border-ink font-bold' : 'border-transparent text-steel hover:text-ink'}`}>{t}</NavLink>)}
      </nav>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">{teamName}</h1>
          <p className="mt-1 text-lg text-steel">{ev.data?.name ?? 'No active event'}</p>
        </div>
        {rows.length > 0 && <div className="text-right"><div className="text-4xl font-bold tabular-nums">{done}/{rows.length}</div><div className="text-sm text-steel">visited</div></div>}
      </div>
      <p className="mt-4 border-l-4 border-ink bg-paper px-3 py-2 text-lg">Visit in this order. A phone's location is not proof that the person is safe.</p>
      {!rows.length && <p className="mt-6 text-lg text-steel">No addresses are assigned to {teamName} yet. The coordinator assigns them from the priority list.</p>}
      <ol className="mt-6 space-y-3">
        {rows.map((r, i) => (
          <li key={r.personId} className={`flex items-start gap-5 border bg-paper p-5 ${r.visited ? 'border-dashed border-mist text-steel' : 'border-ink'}`}>
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center text-xl font-bold ${r.visited ? 'border border-mist' : 'bg-ink text-paper'}`}>{i + 1}</div>
            <div className="min-w-0 flex-1">
              <div className="text-xl font-bold">{r.address}</div>
              <div className="text-lg">{r.name}</div>
              <div className="my-2 flex flex-wrap gap-2"><TierChip tier={r.tier} /><StatusChip status={r.status} /></div>
              <p className="text-base">{r.statusExplanation}</p>
              {needsList(r.needs).length > 0 && <p className="mt-1 font-bold">Needs: {needsList(r.needs).join(', ')}</p>}
            </div>
            <label className="flex shrink-0 cursor-pointer items-center gap-2 text-lg font-bold">
              <input type="checkbox" className="h-6 w-6 accent-black" checked={r.visited} onChange={() => toggle(r.personId, r.visited)} /> Visited
            </label>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-sm text-steel">Ticking “Visited” records a note. Only the coordinator can mark someone as cleared.</p>
    </div>
  );
}
