import { EventEmitter } from 'node:events';

/** In-process signal bus: services emit, the SSE stream listens and re-ranks. */
export const bus = new EventEmitter();
export const emitSignal = (kind: string, detail: Record<string, unknown> = {}) => bus.emit('signal', { kind, ...detail });

// PROPOSED reachability results are display-only and ephemeral (no table in the data model).
export const reachabilityCache = new Map<string, { status: string; at: string }>();
