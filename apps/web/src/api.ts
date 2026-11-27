import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ListRow, Metrics, ScenarioStatus } from './types';

const TOKEN_KEY = 'rollcall.token';
const NAME_KEY = 'rollcall.user';
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } },
};

export const auth = {
  token: () => store.get(TOKEN_KEY),
  user: () => store.get(NAME_KEY),
  set: (token: string | null, name: string | null) => { store.set(TOKEN_KEY, token); store.set(NAME_KEY, name); window.dispatchEvent(new Event('rollcall-auth')); },
};

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(auth.token() ? { authorization: `Bearer ${auth.token()}` } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 401 && path !== '/login') auth.set(null, null);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string; issues?: { message: string }[] }).issues?.map((i) => i.message).join('; ') || (data as { error?: string }).error || res.statusText);
  return data as T;
}

export function useAuth() {
  const [state, set] = useState({ token: auth.token(), user: auth.user() });
  useEffect(() => {
    const h = () => set({ token: auth.token(), user: auth.user() });
    window.addEventListener('rollcall-auth', h);
    return () => window.removeEventListener('rollcall-auth', h);
  }, []);
  return state;
}

export interface Live { list: ListRow[]; metrics: Metrics | null; scenario: ScenarioStatus | null; eventId: string | null; connected: boolean; lastSignal: { kind: string; personId?: string } | null }

/** SSE: list.updated, metrics.updated, scenario.updated, signal.received. */
export function useLive(): Live {
  const qc = useQueryClient();
  const [live, setLive] = useState<Live>({ list: [], metrics: null, scenario: null, eventId: null, connected: false, lastSignal: null });
  useEffect(() => {
    const token = auth.token();
    if (!token) return;
    const es = new EventSource(`/api/stream?token=${encodeURIComponent(token)}`);
    es.onopen = () => setLive((l) => ({ ...l, connected: true }));
    es.onerror = () => setLive((l) => ({ ...l, connected: false }));
    es.addEventListener('list.updated', (e) => { const d = JSON.parse((e as MessageEvent).data); setLive((l) => ({ ...l, list: d.list, eventId: d.eventId })); });
    es.addEventListener('metrics.updated', (e) => { const d = JSON.parse((e as MessageEvent).data); setLive((l) => ({ ...l, metrics: d.metrics })); });
    es.addEventListener('scenario.updated', (e) => { const d = JSON.parse((e as MessageEvent).data); setLive((l) => ({ ...l, scenario: d })); });
    es.addEventListener('signal.received', (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      setLive((l) => ({ ...l, lastSignal: d }));
      if (['EVENT', 'ZONE', 'RESET', 'OUTAGE'].includes(d.kind)) { qc.invalidateQueries({ queryKey: ['event'] }); qc.invalidateQueries({ queryKey: ['outages'] }); }
      if (['OUTREACH', 'REPLY', 'RESET'].includes(d.kind)) qc.invalidateQueries({ queryKey: ['outbox'] });
      if (d.personId) qc.invalidateQueries({ queryKey: ['person', d.personId] });
    });
    return () => es.close();
  }, [qc]);
  return live;
}

const TZ = 'Australia/Melbourne';
export const hhmm = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }) : '—');
export const hhmmss = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: TZ }) : '—');
export const duration = (s: number | null | undefined) => (s == null ? '—' : s < 90 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
