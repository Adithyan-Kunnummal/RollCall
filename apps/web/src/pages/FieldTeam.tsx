import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, useLive } from '../api';
import type { EventView } from '../types';
import { StatusChip, TierChip, needsList } from '../components/ui';

/** Read-only list for volunteers: assigned addresses, reason, needs. "Visited" records a decision note. */
export function FieldTeam() {
  const { team = 'Team A' } = useParams();
  const teamName = decodeURIComponent(team).replace(/-/g, ' ');
  const live = useLive();
  const ev = useQuery({ queryKey: ['event'], queryFn: () => api<EventView | null>('/events/current') });
  const rows = live.list.filter((r) => r.team?.toLowerCase() === teamName.toLowerCase());
  const toggle = (personId: string, visited: boolean) => api(`/events/${ev.data!.id}/decisions`, { body: { personId, action: 'NOTE', note: visited ? 'UNVISITED' : 'VISITED' } });

  return (
    <div className="mx-auto max-w-3xl p-4">
      <div className="mb-1 flex items-baseline gap-3">
        <h1 className="text-3xl font-bold">{teamName}</h1>
        {['Team A', 'Team B', 'Team C'].map((t) => <Link key={t} className="text-blue-800 underline" to={`/team/${t.replace(' ', '-')}`}>{t}</Link>)}
      </div>
      <p className="mb-4 text-lg text-slate-700">{ev.data?.name ?? 'No active event'} — visit in this order. A phone being somewhere is not proof the person is safe.</p>
      {!rows.length && <p className="text-lg">No addresses assigned yet.</p>}
      <ol className="space-y-3">
        {rows.map((r, i) => (
          <li key={r.personId} className={`rounded-lg border-2 bg-white p-4 ${r.visited ? 'border-green-700 opacity-75' : 'border-slate-400'}`}>
            <div className="flex items-start gap-4">
              <div className="text-3xl font-bold text-slate-500">{i + 1}</div>
              <div className="flex-1">
                <div className="text-xl font-bold">{r.address}</div>
                <div className="text-lg">{r.name}</div>
                <div className="my-1 flex flex-wrap gap-2"><TierChip tier={r.tier} /><StatusChip status={r.status} /></div>
                <p className="text-base">{r.statusExplanation}</p>
                {needsList(r.needs).length > 0 && <p className="mt-1 font-semibold">Needs: {needsList(r.needs).join(', ')}</p>}
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-lg font-bold">
                <input type="checkbox" className="h-6 w-6" checked={r.visited} onChange={() => toggle(r.personId, r.visited)} /> Visited
              </label>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-sm text-slate-600">Marking “Visited” only records a note. Only the coordinator can mark someone as cleared.</p>
    </div>
  );
}
