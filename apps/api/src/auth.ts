import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.js';

// Simple demo login (spec §1.4): one shared password, a signed name token.
const key = () => `rollcall-session:${config.demoPassword}:${config.webhookSecret}`;
const sign = (name: string) => createHmac('sha256', key()).update(name).digest('base64url');

export function login(name: string, password: string) {
  const a = Buffer.from(password), b = Buffer.from(config.demoPassword);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return `${Buffer.from(name).toString('base64url')}.${sign(name)}`;
}

export function userFromToken(token: string | undefined): string | null {
  if (!token) return null;
  const [n, sig] = token.split('.');
  if (!n || !sig) return null;
  const name = Buffer.from(n, 'base64url').toString();
  const expected = Buffer.from(sign(name)), given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? name : null;
}

/** preHandler: 401 unless a valid bearer token (or ?token= for EventSource) is present. */
export async function requireUser(req: FastifyRequest, reply: FastifyReply) {
  const header = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  const user = userFromToken(header ?? (req.query as { token?: string })?.token);
  if (!user) return reply.code(401).send({ error: 'Login required' });
  (req as FastifyRequest & { user: string }).user = user;
}
export const userOf = (req: FastifyRequest) => (req as FastifyRequest & { user?: string }).user ?? 'unknown';
