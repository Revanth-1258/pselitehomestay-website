import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

// Server-side sessions for the admin, owner, and PMS front-desk portals.
// Passkeys live ONLY in env vars (ADMIN_PASSKEY, OWNER_PASSKEY, PMS_PASSKEY); there are no defaults.
// The session is an HMAC-signed, httpOnly cookie, so it can't be forged or read by page scripts.

export type Role = 'admin' | 'owner' | 'pms';

export const SESSION_COOKIE = 'ps_session';
const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

function secret(): string | null {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) return null;
  // The signing secret must not be a passkey: anyone who knows the passkey could forge sessions.
  if (
    s === process.env.ADMIN_PASSKEY ||
    s === process.env.OWNER_PASSKEY ||
    s === process.env.PMS_PASSKEY
  ) {
    return null;
  }
  return s;
}

/** Human-readable reason login is disabled, for the 503 response and server logs. */
export function authConfigProblem(): string | null {
  const s = process.env.SESSION_SECRET;
  const admin = process.env.ADMIN_PASSKEY;
  const owner = process.env.OWNER_PASSKEY;
  const pms = process.env.PMS_PASSKEY;
  if (!admin && !owner && !pms) return 'ADMIN_PASSKEY / OWNER_PASSKEY / PMS_PASSKEY are not set.';
  if (!s) return 'SESSION_SECRET is not set.';
  if (s.length < 32) return 'SESSION_SECRET must be at least 32 characters.';
  if (s === admin || s === owner || (pms && s === pms)) {
    return 'SESSION_SECRET must be different from the passkeys.';
  }
  if (admin && owner && admin === owner) return 'ADMIN_PASSKEY and OWNER_PASSKEY must be different.';
  if (pms && ((admin && pms === admin) || (owner && pms === owner))) {
    return 'PMS_PASSKEY must be different from ADMIN_PASSKEY and OWNER_PASSKEY.';
  }
  return null;
}

/** Checks if the dedicated PMS front-desk passkey is configured. */
export function pmsAuthProblem(): string | null {
  const base = authConfigProblem();
  if (base) return base;
  if (!process.env.PMS_PASSKEY) return 'PMS_PASSKEY is not set in environment variables.';
  return null;
}

const sha256 = (v: string) => createHash('sha256').update(v).digest();

/** Constant-time passkey comparison against the env var for that role. */
export function passkeyMatches(role: Role, input: string): boolean {
  const expected =
    role === 'admin'
      ? process.env.ADMIN_PASSKEY
      : role === 'owner'
        ? process.env.OWNER_PASSKEY
        : process.env.PMS_PASSKEY;
  if (!expected || !input) return false;
  return timingSafeEqual(sha256(input), sha256(expected));
}

export function authConfigured(): boolean {
  return authConfigProblem() === null && secret() !== null;
}

function sign(payload: string, key: string) {
  return createHmac('sha256', key).update(payload).digest('base64url');
}

export function createSessionValue(role: Role): string | null {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify({ role, exp: Date.now() + SESSION_TTL_SECONDS * 1000 })).toString(
    'base64url'
  );
  return `${payload}.${sign(payload, key)}`;
}

function verifySessionValue(value: string | undefined): Role | null {
  const key = secret();
  if (!key || !value) return null;
  const [payload, sig] = value.split('.');
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { role, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { role: Role; exp: number };
    if ((role !== 'admin' && role !== 'owner' && role !== 'pms') || typeof exp !== 'number' || exp < Date.now()) {
      return null;
    }
    return role;
  } catch {
    return null;
  }
}

/** Role of the current request's session, or null. */
export async function currentRole(): Promise<Role | null> {
  const store = await cookies();
  return verifySessionValue(store.get(SESSION_COOKIE)?.value);
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge: SESSION_TTL_SECONDS,
};
