import { createHash, createHmac, randomBytes, randomUUID, scrypt as nodeScrypt, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { query } from './database.js';
import { HttpError } from './errors.js';

const scrypt = (password: string, salt: Buffer, keyLength: number, options: { N: number; r: number; p: number; maxmem: number }) =>
  new Promise<Buffer>((resolve, reject) => nodeScrypt(password, salt, keyLength, options, (error, key) => error ? reject(error) : resolve(key)));
const SCRYPT_N = 32_768;
const SCRYPT_R = 8;
const SCRYPT_P = 3;
const SCRYPT_KEY_BYTES = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const FALLBACK_SALT = Buffer.from('portfolio-login-timing-salt', 'utf8');
const FALLBACK_HASH = Buffer.alloc(SCRYPT_KEY_BYTES);

export type AdminIdentity = { id: string; email: string };
export type AuthenticatedRequest = Request & { admin?: AdminIdentity };

export function getSessionCookieName(): string {
  return process.env.NODE_ENV === 'production' ? '__Host-portfolio_admin' : 'portfolio_admin';
}

function parseCookies(header = ''): Map<string, string> {
  const values = new Map<string, string>();
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator <= 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    try { values.set(name, decodeURIComponent(value)); } catch { /* Ignore malformed cookie values. */ }
  }
  return values;
}

export function readSessionToken(request: Request): string | undefined {
  return parseCookies(request.header('cookie'))
    .get(getSessionCookieName());
}

function setSessionCookie(response: Response, token: string): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  response.setHeader('Set-Cookie', `${getSessionCookieName()}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure}`);
}

export function clearSessionCookie(response: Response): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  response.setHeader('Set-Cookie', `${getSessionCookieName()}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
}

export async function createSession(admin: AdminIdentity, response: Response): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  await query('DELETE FROM admin_sessions WHERE expires_at <= now()');
  await query(
    `INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + ($4 * interval '1 second'))`,
    [randomUUID(), admin.id, tokenHash, SESSION_TTL_SECONDS],
  );
  setSessionCookie(response, token);
}

export async function destroySession(request: Request, response: Response): Promise<void> {
  const token = readSessionToken(request);
  if (token) {
    await query('DELETE FROM admin_sessions WHERE token_hash = $1', [createHash('sha256').update(token).digest('hex')]);
  }
  clearSessionCookie(response);
}

export async function requireAdmin(request: AuthenticatedRequest, _response: Response, next: NextFunction): Promise<void> {
  const token = readSessionToken(request);
  if (!token || token.length > 200) throw new HttpError(401, 'Authentication required.', 'unauthorized');

  const tokenHash = createHash('sha256').update(token).digest('hex');
  const result = await query<AdminIdentity>(
    `SELECT a.id, a.email
     FROM admin_sessions s
     JOIN admins a ON a.id = s.admin_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  const admin = result.rows[0];
  if (!admin) throw new HttpError(401, 'Authentication required.', 'unauthorized');

  request.admin = admin;
  next();
}

async function derivePasswordKey(password: string, salt: Buffer, N = SCRYPT_N, r = SCRYPT_R, p = SCRYPT_P): Promise<Buffer> {
  return scrypt(password, salt, SCRYPT_KEY_BYTES, { N, r, p, maxmem: SCRYPT_MAXMEM });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derivePasswordKey(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, encoded: string | null | undefined): Promise<boolean> {
  const [algorithm, nValue, rValue, pValue, saltValue, keyValue] = (encoded ?? '').split('$');
  const validFormat = algorithm === 'scrypt' && nValue === String(SCRYPT_N) && rValue === String(SCRYPT_R) && pValue === String(SCRYPT_P) && Boolean(saltValue && keyValue) && (encoded?.length ?? 0) < 300;

  if (!validFormat) {
    await derivePasswordKey(password, FALLBACK_SALT);
    return false;
  }

  const salt = Buffer.from(saltValue, 'base64url');
  const expectedKey = Buffer.from(keyValue, 'base64url');
  const derivedKey = await derivePasswordKey(password, salt, Number(nValue), Number(rValue), Number(pValue));
  return expectedKey.length === derivedKey.length && timingSafeEqual(expectedKey, derivedKey);
}

export async function checkRateLimit(scope: string, rawKey: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) throw new Error('RATE_LIMIT_SECRET must contain at least 32 characters.');

  const keyHash = fingerprintKey(scope, rawKey);
  const result = await query<{ request_count: number; window_started_at: Date }>(
    `INSERT INTO api_rate_limits (scope, key_hash, window_started_at, request_count)
     VALUES ($1, $2, now(), 1)
     ON CONFLICT (scope, key_hash) DO UPDATE SET
       window_started_at = CASE
         WHEN api_rate_limits.window_started_at <= now() - make_interval(secs => $3::double precision) THEN now()
         ELSE api_rate_limits.window_started_at
       END,
       request_count = CASE
         WHEN api_rate_limits.window_started_at <= now() - make_interval(secs => $3::double precision) THEN 1
         ELSE api_rate_limits.request_count + 1
       END
     RETURNING request_count, window_started_at`,
    [scope, keyHash, windowSeconds],
  );
  const bucket = result.rows[0];
  const remainingMs = windowSeconds * 1_000 - (Date.now() - new Date(bucket.window_started_at).getTime());
  return { allowed: bucket.request_count <= limit, retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1_000)) };
}

export function requireSameOrigin(request: Request, _response: Response, next: NextFunction): void {
  if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') {
    next();
    return;
  }
  const origin = request.get('origin');
  const configuredOrigin = process.env.APP_ORIGIN;
  const forwardedHost = request.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || request.get('host');
  const forwardedProtocol = request.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const protocol = forwardedProtocol || (process.env.NODE_ENV === 'production' ? 'https' : 'http');

  if (!origin || !host) throw new HttpError(403, 'Request origin is not allowed.', 'forbidden');

  let originUrl: URL;
  try { originUrl = new URL(origin); } catch { throw new HttpError(403, 'Request origin is not allowed.', 'forbidden'); }

  let configured: string | undefined;
  if (configuredOrigin) {
    try { configured = new URL(configuredOrigin).origin; } catch { throw new Error('APP_ORIGIN must be a valid origin URL.'); }
  }
  const allowed = configured
    ? originUrl.origin === configured
    : originUrl.host === host && originUrl.protocol === `${protocol}:`;
  if (!allowed) throw new HttpError(403, 'Request origin is not allowed.', 'forbidden');
  next();
}

export const SESSION_TTL_SECONDS_EXPORT = SESSION_TTL_SECONDS;

export function fingerprintKey(scope: string, key: string): string {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) throw new Error('RATE_LIMIT_SECRET must contain at least 32 characters.');
  return createHmac('sha256', secret).update(`${scope}:${key}`).digest('hex');
}
