import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, hhmmss, useLive } from '../api';
import { SourceBadge } from '../components/ui';

interface Inbox { personId: string; name: string; phone: string; trustedContact: string | null; messages: { id: string; channel: string; body: string; status: string; attempt: number; at: string }[]; replies: { id: string; raw: string; parsed: string; at: string }[] }

const QUICK: [string, string][] = [
  ["SAFE – I've left", 'border border-ink bg-paper text-ink hover:bg-wash'],
  ['SAFE – staying, OK', 'border border-ink bg-paper text-ink hover:bg-wash'],
  ['HELP', 'border border-ink bg-ink text-paper hover:bg-graphite'],
];
const channelName = (c: string, contact: string | null) => (c === 'CALL' ? 'Automated call' : c === 'TRUSTED_CONTACT_SMS' ? `Text to trusted contact${contact ? ` (${contact})` : ''}` : 'Text message');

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
    <div className="px-6 py-5">
      <div className="mb-5 flex flex-wrap items-end gap-4 border-b border-rule pb-4">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">Resident simulator <SourceBadge source={q.data?.source ?? 'SIMULATED'} /></h1>
          <p className="mt-1 text-steel">Each card is a synthetic resident's phone. Tap a reply to send it to RollCall as that resident.</p>
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm">Show
          <select className="h-8 rounded-sm border border-steel bg-paper px-2" value={filter} onChange={(e) => setFilter(e.target.value as 'messaged' | 'all')}><option value="messaged">Residents with messages</option><option value="all">Everyone</option></select>
        </label>
      </div>
      {err && <p role="alert" className="mb-3 border-l-4 border-ink bg-paper p-2 font-bold">{err}</p>}
      {!q.data?.eventId && <p className="text-steel">Nothing here yet. Messages appear once a warning is declared and outreach starts.</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-4">
        {inboxes.map((i) => <Phone key={i.personId} inbox={i} onReply={(raw) => send(i.personId, raw)} canReply={!!q.data?.eventId} />)}
      </div>
    </div>
  );
}

function Phone({ inbox, onReply, canReply }: { inbox: Inbox; onReply: (raw: string) => void; canReply: boolean }) {
  const [text, setText] = useState('');
  const thread = [...inbox.messages.map((m) => ({ ...m, dir: 'in' as const })), ...inbox.replies.map((r) => ({ ...r, dir: 'out' as const }))].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <article className="flex flex-col overflow-hidden rounded-[18px] border-[3px] border-ink bg-wash" aria-label={`Phone of ${inbox.name}`}>
      <header className="flex items-baseline justify-between bg-ink px-4 py-2 text-paper"><b>{inbox.name}</b><span className="text-xs tabular-nums text-mist">{inbox.phone}</span></header>
      <div className="max-h-72 min-h-24 flex-1 space-y-2 overflow-y-auto p-3 text-sm">
        {thread.length === 0 && <p className="text-steel">No messages.</p>}
        {thread.map((m) => m.dir === 'in' ? (
          <div key={m.id} className="mr-8 rounded-[10px] rounded-tl-sm border border-rule bg-paper p-2.5">
            <div className="mb-1 text-[11px] text-steel">{channelName(m.channel, inbox.trustedContact)}, attempt {m.attempt}, {hhmmss(m.at)}</div>
            {m.body}
          </div>
        ) : (
          <div key={m.id} className="ml-12 rounded-[10px] rounded-tr-sm bg-ink p-2.5 text-paper"><div className="mb-1 text-[11px] text-mist">{hhmmss(m.at)}, read as {m.parsed.replace('_', ' ').toLowerCase()}</div>{m.raw}</div>
        ))}
      </div>
      {canReply && (
        <footer className="space-y-2 border-t border-rule bg-paper p-3">
          <div className="flex flex-wrap gap-1.5">{QUICK.map(([label, cls]) => <button key={label} onClick={() => onReply(label)} className={`h-8 rounded-full px-3 text-sm font-bold ${cls}`}>{label}</button>)}</div>
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onReply(text.trim()); setText(''); } }}>
            <input aria-label={`Free-text reply from ${inbox.name}`} className="h-8 min-w-0 flex-1 rounded-sm border border-steel px-2 text-sm" placeholder="Type a reply" value={text} onChange={(e) => setText(e.target.value)} />
            <button className="h-8 rounded-sm border border-ink px-3 text-sm font-bold hover:bg-wash">Send</button>
          </form>
        </footer>
      )}
    </article>
  );
}
