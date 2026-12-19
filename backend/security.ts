import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'mindora_sid';
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function scryptPromise(
  password: string,
  saltHex: string,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, saltHex, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derived = await scryptPromise(password, saltHex, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${saltHex}$${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltHex = parts[4];
  const expectedHex = parts[5];

  if (!saltHex || !expectedHex || !Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p)) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derived = await scryptPromise(password, saltHex, expectedBuf.length, {
      N: n,
      r,
      p,
    });
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function getRequestHostname(req: Request): string {
  const rawForwarded = Array.isArray(req.headers['x-forwarded-host'])
    ? req.headers['x-forwarded-host'][0]
    : req.headers['x-forwarded-host'];
  const requestHostHeader =
    (typeof rawForwarded === 'string' && rawForwarded.split(',')[0].trim()) ||
    (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
  return requestHostHeader.split(':')[0].toLowerCase();
}

export function getConfiguredAllowedOrigins(): Set<string> {
  const rawList = [
    process.env.ALLOWED_ORIGINS || '',
    process.env.FRONTEND_URL || '',
    process.env.APP_URL || '',
  ]
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== 'MY_APP_URL');

  const origins = new Set<string>();
  for (const entry of rawList) {
    try {
      origins.add(new URL(entry).origin);
    } catch {
      // Ignore malformed origin config
    }
  }
  return origins;
}

function isSameOriginOrLoopback(originUrl: URL, req: Request): boolean {
  const originHost = originUrl.hostname.toLowerCase();
  const requestHostname = getRequestHostname(req);
  if (!requestHostname) return true;
  const isLoopback = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '::1';
  return originHost === requestHostname || (isLoopback(originHost) && isLoopback(requestHostname));
}

export function isAllowedOrigin(originHeader: string, req: Request): boolean {
  try {
    const parsed = new URL(originHeader);
    if (isSameOriginOrLoopback(parsed, req)) return true;
    return getConfiguredAllowedOrigins().has(parsed.origin);
  } catch {
    return false;
  }
}

export function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return false;
}

function shouldUseCrossSiteCookie(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string' || !isSecureRequest(req)) {
    return false;
  }
  try {
    const parsed = new URL(originHeader);
    return !isSameOriginOrLoopback(parsed, req) && getConfiguredAllowedOrigins().has(parsed.origin);
  } catch {
    return false;
  }
}

export function setSessionCookie(
  req: Request,
  res: Response,
  rawToken: string,
  rememberMe: boolean
): void {
  const maxAgeSec = rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60;
  const crossSite = shouldUseCrossSiteCookie(req);
  const flags = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    crossSite ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecureRequest(req) || crossSite) {
    flags.push('Secure');
  }
  res.setHeader('Set-Cookie', flags.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const crossSite = shouldUseCrossSiteCookie(req);
  const flags = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    crossSite ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(req) || crossSite) {
    flags.push('Secure');
  }
  res.setHeader('Set-Cookie', flags.join('; '));
}

export function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const originHeader = req.headers.origin;
  if (originHeader && typeof originHeader === 'string' && isAllowedOrigin(originHeader, req)) {
    try {
      const origin = new URL(originHeader).origin;
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    } catch {
      // Ignore invalid origin
    }
  }

  if (req.method.toUpperCase() === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}

export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
  next();
}

export function requestMetricsMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  const startNs = process.hrtime.bigint();
  const originalEnd = res.end.bind(res);
  res.end = ((...args: Parameters<Response['end']>) => {
    const elapsedMs = Math.max(0, Number(process.hrtime.bigint() - startNs) / 1_000_000);
    try {
      if (!res.headersSent && typeof res.setHeader === 'function') {
        res.setHeader('X-Response-Time', `${elapsedMs.toFixed(1)}ms`);
      }
    } catch {
      // Ignore header mutation errors if response stream was already finalized
    }
    return originalEnd(...args);
  }) as Response['end'];
  next();
}

export function csrfOriginCheckMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') {
    next();
    return;
  }
  try {
    const parsed = new URL(originHeader);
    if (!isSameOriginOrLoopback(parsed, req) && !getConfiguredAllowedOrigins().has(parsed.origin)) {
      res.status(403).json({ error: 'Cross-origin state-changing request rejected.' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Malformed Origin header.' });
    return;
  }
  next();
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxHits: number;

  constructor(windowMs: number, maxHits: number) {
    this.windowMs = windowMs;
    this.maxHits = maxHits;
  }

  public check(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const prev = this.hits.get(key) ?? [];
    const recent = prev.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxHits) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(key, recent);
      return { allowed: false, retryAfterSec };
    }

    recent.push(now);
    this.hits.set(key, recent);

    if (this.hits.size > 5000) {
      for (const [k, list] of this.hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) this.hits.delete(k);
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  }

  public middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      const key = req.ip || req.socket.remoteAddress || 'unknown';
      const result = this.check(key);
      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
        res.status(429).json({
          error: 'Too many requests. Please wait a moment and try again.',
          retryAfterSec: result.retryAfterSec,
        });
        return;
      }
      next();
    };
  }
}
