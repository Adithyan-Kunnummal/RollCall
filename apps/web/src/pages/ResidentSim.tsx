import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, hhmmss, useLive } from '../api';
import { SourceBadge } from '../components/ui';

interface Inbox { personId: string; name: string; phone: string; trustedContact: string | null; messages: { id: string; channel: string; body: string; status: string; attempt: number; at: string }[]; replies: { id: string; raw: string; parsed: string; at: string }[] }

const QUICK = [['SAFE – I\'ve left', 'bg-green-700'], ['SAFE – staying, OK', 'bg-blue-700'], ['HELP', 'bg-red-700']] as const;

/** Each synthetic resident's simulated phone. The presenter taps replies live. */
export function ResidentSim() {
  useLive(); // keeps the outbox fresh via SSE
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['outbox'], queryFn: () => api<{ eventId: string | null; source?: string; inboxes: Inbox[] }>('/outbox'), refetchInterval: 4000 });
  const [filter, setFilter] = useState<'messaged' | 'all'>('messaged');
  const [err, setErr] = useState<string | null>(null);
  const send = async (personId: string, raw: string) => {
    try { await api('/replies', { body: { personId, raw } }); qc.invalidateQueries({ queryKey: ['outbox'] }); } catch (e) { setErr((e as Error).message); }
  };
  const inboxes = (q.data?.inboxes ?? []).filter((i) => filter === 'all' || i.messages.length > 0)
    .sort((a, b) => (b.messages.at(-1)?.at ?? '').localeCompare(a.messages.at(-1)?.at ?? ''));

  return (
    <div className="p-3">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Resident Simulator</h1>
        <SourceBadge source={q.data?.source ?? 'SIMULATED'} />
        <p className="text-slate-700">Simulated phone inboxes of the synthetic residents. Tap a reply to send it back to RollCall.</p>
        <label className="ml-auto flex items-center gap-1 text-sm">Show <select className="rounded border border-slate-400 px-1" value={filter} onChange={(e) => setFilter(e.target.value as 'messaged' | 'all')}><option value="messaged">residents with messages</option><option value="all">everyone</option></select></label>
      </div>
      {err && <p role="alert" className="mb-2 rounded bg-red-50 p-2 text-red-900">{err}</p>}
      {!q.data?.eventId && <p className="text-slate-700">No event yet — messages appear here once outreach starts.</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
        {inboxes.map((i) => <Phone key={i.personId} inbox={i} onReply={(raw) => send(i.personId, raw)} canReply={!!q.data?.eventId} />)}
      </div>
    </div>
  );
}

function Phone({ inbox, onReply, canReply }: { inbox: Inbox; onReply: (raw: string) => void; canReply: boolean }) {
  const [text, setText] = useState('');
  const thread = [...inbox.messages.map((m) => ({ ...m, dir: 'in' as const })), ...inbox.replies.map((r) => ({ ...r, dir: 'out' as const }))].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <article className="flex flex-col rounded-2xl border-4 border-slate-800 bg-slate-50" aria-label={`Phone of ${inbox.name}`}>
      <header className="rounded-t-xl bg-slate-800 px-3 py-1.5 text-white"><b>{inbox.name}</b> <span className="text-xs text-slate-300">{inbox.phone}</span></header>
      <div className="max-h-72 min-h-24 flex-1 space-y-1.5 overflow-y-auto p-2 text-sm">
        {thread.length === 0 && <p className="text-slate-500">No messages</p>}
        {thread.map((m) => m.dir === 'in' ? (
          <div key={m.id} className="mr-6 rounded-lg bg-white p-2 shadow-sm">
            <div className="text-[11px] text-slate-500">{m.channel === 'CALL' ? '📞 Automated call' : m.channel === 'TRUSTED_CONTACT_SMS' ? `✉️ To trusted contact (${inbox.trustedContact})` : '✉️ SMS'} · attempt {m.attempt} · {hhmmss(m.at)} · {m.status}</div>
            {m.body}
          </div>
        ) : (
          <div key={m.id} className="ml-10 rounded-lg bg-blue-700 p-2 text-white"><div className="text-[11px] text-blue-100">{hhmmss(m.at)} · read as {m.parsed}</div>{m.raw}</div>
        ))}
      </div>
      {canReply && (
        <footer className="space-y-1.5 border-t border-slate-300 p-2">
          <div className="flex flex-wrap gap-1">{QUICK.map(([label, cls]) => <button key={label} onClick={() => onReply(label)} className={`rounded-full px-3 py-1 text-sm font-bold text-white ${cls}`}>{label}</button>)}</div>
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onReply(text.trim()); setText(''); } }}>
            <input aria-label={`Free-text reply from ${inbox.name}`} className="min-w-0 flex-1 rounded border border-slate-400 px-2 py-1 text-sm" placeholder="Type a reply…" value={text} onChange={(e) => setText(e.target.value)} />
            <button className="rounded border border-slate-500 px-2 text-sm font-semibold">Send</button>
          </form>
        </footer>
      )}
    </article>
  );
}
