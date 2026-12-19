import crypto from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import {
  computeWeeklyReview,
  createUniqueId,
  detectContradiction,
  extractEntitiesFromText,
  extractStructuredCapture,
} from '../frontend/lib/contextEngine.ts';
import {
  buildDynamicHallFolios,
  buildHouseExpansionState,
} from '../frontend/lib/houseGrowth.ts';
import type {
  CheckInEntry,
  EntityRef,
  IntentionRecord,
  IntentionStatus,
  MemoryCategory,
  MemoryRecord,
} from '../frontend/types/mindora.ts';
import { isGeminiConfigured, runGroundedContextQuery } from './aiService.ts';
import { DatabaseConfigurationError, MindoraDatabase } from './db.ts';
import {
  generatePasskeyChallenge,
  parseAuthData,
  resolveRpIdAndOrigin,
  verifyClientDataAndRp,
  verifyPasskeySignature,
} from './passkey.ts';
import {
  clearSessionCookie,
  corsMiddleware,
  csrfOriginCheckMiddleware,
  generateOpaqueToken,
  hashPassword,
  hashSessionToken,
  parseCookies,
  requestMetricsMiddleware,
  securityHeadersMiddleware,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  SlidingWindowRateLimiter,
  verifyPassword,
} from './security.ts';
import {
  validateAiQueryInput,
  validateCheckInCreate,
  validateEmailInput,
  validateIntentionCreate,
  validateIntentionPatch,
  validateLedgerPinsInput,
  validateMemoryCreate,
  validateMemoryPatch,
  validateNameInput,
  validatePasswordInput,
  validateProfilePatch,
  validateWorkspaceSyncInput,
} from './validation.ts';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  passkeyCount: number;
}

interface AuthenticatedRequest extends Request {
  user?: PublicUser;
  sessionHash?: string;
}

interface DbUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  created_at: string;
}

interface DbMemoryRow {
  id: string;
  content: string;
  category: MemoryCategory;
  created_at: string;
  entities_json: string;
  linked_intention_id: string | null;
  corrected_by_user: number | string;
}

interface DbIntentionRow {
  id: string;
  title: string;
  target_window: string;
  created_at: string;
  status: IntentionStatus;
  what_actually_happened: string;
  what_changed: string;
}

interface DbCheckInRow {
  id: string;
  intention_id: string;
  note: string;
  date: string;
  outcome_type: CheckInEntry['outcomeType'];
}

interface DbLedgerPinRow {
  id: string;
  folio_id: string;
  lens: string;
  horizon: string;
  frame_style: string;
  quantity: number | string;
}

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
}

/**
 * Restores rewritten Vercel API paths (passed via ?__mindora_path=...) when a
 * serverless rewrite forwards `/api/(.*)` to `/api` without retaining the subpath.
 */
export function normalizeVercelApiUrl(rawUrl: string | undefined): string {
  const input = rawUrl || '/';
  try {
    const parsed = new URL(input, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__mindora_path');
    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__mindora_path');
      const qs = parsed.searchParams.toString();
      if (
        parsed.pathname === '/api' ||
        parsed.pathname === '/api/' ||
        parsed.pathname === '/api/index' ||
        parsed.pathname === '/'
      ) {
        const cleaned = rewrittenPath.replace(/^\/+/, '');
        return `/api${cleaned ? `/${cleaned}` : ''}${qs ? `?${qs}` : ''}`;
      }
      return `${parsed.pathname}${qs ? `?${qs}` : ''}`;
    }
    return input;
  } catch {
    return input;
  }
}

const PG_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ECONNRESET',
  'ETIMEDOUT',
  '28P01',
  '28000',
  '3D000',
  '57P03',
]);

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const message = (err as { message?: unknown }).message;
  if (code === '23505' || code === 'SQLITE_CONSTRAINT_UNIQUE') return true;
  if (typeof message === 'string' && /unique constraint|duplicate key/i.test(message)) {
    return true;
  }
  return false;
}

function mapMemoryRow(row: DbMemoryRow): MemoryRecord {
  let entities: EntityRef[] = [];
  try {
    entities = JSON.parse(row.entities_json) as EntityRef[];
  } catch {
    entities = [];
  }
  return {
    id: row.id,
    content: row.content,
    category: row.category,
    createdAt: row.created_at,
    entities,
    linkedIntentionId: row.linked_intention_id ?? undefined,
    correctedByUser: Number(row.corrected_by_user) === 1,
  };
}

function mapIntentionRow(row: DbIntentionRow): IntentionRecord {
  return {
    id: row.id,
    title: row.title,
    targetWindow: row.target_window,
    createdAt: row.created_at,
    status: row.status,
    whatActuallyHappened: row.what_actually_happened,
    whatChanged: row.what_changed,
  };
}

function mapCheckInRow(row: DbCheckInRow): CheckInEntry {
  return {
    id: row.id,
    intentionId: row.intention_id,
    note: row.note,
    date: row.date,
    outcomeType: row.outcome_type,
  };
}

async function readUserWorkspace(database: MindoraDatabase, userId: string) {
  const [memRows, intRows, chkRows, pinRows] = await Promise.all([
    database.queryAll<DbMemoryRow>(
      `SELECT id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user
       FROM memories WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC`,
      [userId]
    ),
    database.queryAll<DbIntentionRow>(
      `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
       FROM intentions WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC`,
      [userId]
    ),
    database.queryAll<DbCheckInRow>(
      `SELECT id, intention_id, note, date, outcome_type
       FROM check_ins WHERE user_id = ? ORDER BY created_at DESC, date DESC`,
      [userId]
    ),
    database.queryAll<DbLedgerPinRow>(
      `SELECT id, folio_id, lens, horizon, frame_style, quantity
       FROM ledger_pins WHERE user_id = ? ORDER BY created_at DESC`,
      [userId]
    ),
  ]);

  const memories = memRows.map(mapMemoryRow);
  const intentions = intRows.map(mapIntentionRow);
  const checkIns = chkRows.map(mapCheckInRow);
  const ledgerPins = pinRows.map((p) => ({
    id: p.id,
    folioId: p.folio_id,
    lens: p.lens,
    horizon: p.horizon,
    frameStyle: p.frame_style,
    quantity: Number(p.quantity || 1),
  }));

  const expansion = buildHouseExpansionState(memories, intentions, checkIns);

  return {
    memories,
    intentions,
    checkIns,
    ledgerPins,
    houseExpansion: {
      totalRecords: memories.length + intentions.length + checkIns.length,
      userAddedCount: expansion.userAddedCount,
      litRooms: expansion.litRooms,
      wingLevel: expansion.wingLevel,
      stageName: expansion.stageName,
      growthFraction: expansion.growthFraction,
    },
  };
}

async function createSessionForUser(
  database: MindoraDatabase,
  userId: string,
  rememberMe: boolean,
  req: Request,
  res: Response
): Promise<string> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const ttlMs = (rememberMe ? 30 : 1) * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 200) : '';

  await database.execute(
    `INSERT INTO sessions (id, user_id, remember_me, user_agent, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [tokenHash, userId, rememberMe ? 1 : 0, ua, expiresAt, now.toISOString()]
  );

  setSessionCookie(req, res, rawToken, rememberMe);
  return tokenHash;
}

export function createMindoraApp(database: MindoraDatabase): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(requestMetricsMiddleware);
  app.use(securityHeadersMiddleware);
  app.use('/api', corsMiddleware);
  app.use('/api', csrfOriginCheckMiddleware);
  app.use(express.json({ limit: '512kb' }));

  const authLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 30);
  const aiLimiter = new SlidingWindowRateLimiter(60 * 1000, 30);
  const apiLimiter = new SlidingWindowRateLimiter(60 * 1000, 240);

  app.use('/api', apiLimiter.middleware());

  // Ensure DB schema is initialized and attach authenticated user if a valid session cookie exists
  app.use(
    '/api',
    asyncHandler(async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
      if (req.path === '/health' || req.path === '/' || req.path === '') {
        next();
        return;
      }

      await database.ready();

      const cookies = parseCookies(req.headers.cookie);
      const rawSid = cookies[SESSION_COOKIE_NAME];
      if (!rawSid) {
        next();
        return;
      }

      const tokenHash = hashSessionToken(rawSid);
      const nowIso = new Date().toISOString();
      const row = await database.queryOne<{
        id: string;
        email: string;
        name: string;
        created_at: string;
        passkey_count: number | string;
      }>(
        `SELECT u.id, u.email, u.name, u.created_at,
                (SELECT COUNT(*) FROM passkeys p WHERE p.user_id = u.id) AS passkey_count
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ? AND s.expires_at > ?`,
        [tokenHash, nowIso]
      );

      if (row) {
        req.user = {
          id: row.id,
          email: row.email,
          name: row.name,
          createdAt: row.created_at,
          passkeyCount: Number(row.passkey_count || 0),
        };
        req.sessionHash = tokenHash;
      }
      next();
    })
  );

  const requireAuth = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    next();
  };

  // --- Health & API Index ---
  app.get('/api', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'mindora-api',
      health: '/api/health',
    });
  });

  app.get(
    '/api/health',
    asyncHandler(async (_req: Request, res: Response) => {
      const dbHealth = await database.healthCheck();
      res.status(dbHealth.ok ? 200 : 503).json({
        ok: dbHealth.ok,
        db: dbHealth.engine,
        persistent: dbHealth.persistent,
        aiConfigured: isGeminiConfigured(),
        timestamp: new Date().toISOString(),
        ...(dbHealth.error ? { error: dbHealth.error } : {}),
      });
    })
  );

  // --- Auth: Register ---
  app.post(
    '/api/auth/register',
    authLimiter.middleware(),
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const emailCheck = validateEmailInput(req.body?.email);
      if (!emailCheck.ok) {
        res.status(400).json({ error: emailCheck.error });
        return;
      }
      const pwCheck = validatePasswordInput(req.body?.password);
      if (!pwCheck.ok) {
        res.status(400).json({ error: pwCheck.error });
        return;
      }
      const nameCheck = validateNameInput(
        req.body?.name,
        emailCheck.value.split('@')[0] || 'Mindora Member'
      );
      if (!nameCheck.ok) {
        res.status(400).json({ error: nameCheck.error });
        return;
      }

      const existing = await database.queryOne<{ id: string }>(
        'SELECT id FROM users WHERE email = ?',
        [emailCheck.value]
      );
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = await hashPassword(pwCheck.value);
      const userId = `usr_${crypto.randomUUID()}`;
      const nowIso = new Date().toISOString();
      const remember = Boolean(req.body?.remember);

      try {
        await database.transaction(async (tx) => {
          await tx.execute(
            `INSERT INTO users (id, email, name, password_hash, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [userId, emailCheck.value, nameCheck.value, passwordHash, nowIso, nowIso]
          );
        });
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          res.status(409).json({ error: 'An account with this email already exists.' });
          return;
        }
        throw err;
      }

      // New accounts start cleanly empty so thought boxes open empty;
      // optionally import guestWorkspace or explicit seedSamples only when requested.
      const guestSeed = validateWorkspaceSyncInput(req.body?.guestWorkspace);
      if (
        guestSeed.ok &&
        (guestSeed.value.memories.length > 0 || guestSeed.value.intentions.length > 0)
      ) {
        await syncIntoUser(database, userId, guestSeed.value);
      } else if (req.body?.seedSamples === true) {
        await database.seedDefaultWorkspace(userId);
      }

      await createSessionForUser(database, userId, remember, req, res);

      res.status(201).json({
        user: {
          id: userId,
          email: emailCheck.value,
          name: nameCheck.value,
          createdAt: nowIso,
          passkeyCount: 0,
        },
        workspace: await readUserWorkspace(database, userId),
      });
    })
  );

  // --- Auth: Login ---
  app.post(
    '/api/auth/login',
    authLimiter.middleware(),
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const emailCheck = validateEmailInput(req.body?.identity ?? req.body?.email);
      if (!emailCheck.ok) {
        res.status(400).json({ error: emailCheck.error });
        return;
      }
      if (typeof req.body?.password !== 'string' || !req.body.password) {
        res.status(400).json({ error: 'Password is required.' });
        return;
      }

      const userRow = await database.queryOne<DbUserRow>(
        `SELECT id, email, name, password_hash, created_at
         FROM users WHERE email = ?`,
        [emailCheck.value]
      );

      if (!userRow || !(await verifyPassword(req.body.password, userRow.password_hash))) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (req.sessionHash) {
        await database.execute('DELETE FROM sessions WHERE id = ?', [req.sessionHash]);
      }

      const remember = Boolean(req.body?.remember);
      await createSessionForUser(database, userRow.id, remember, req, res);

      const passkeyRow = await database.queryOne<{ cnt: number | string }>(
        'SELECT COUNT(*) AS cnt FROM passkeys WHERE user_id = ?',
        [userRow.id]
      );

      res.json({
        user: {
          id: userRow.id,
          email: userRow.email,
          name: userRow.name,
          createdAt: userRow.created_at,
          passkeyCount: Number(passkeyRow?.cnt || 0),
        },
        workspace: await readUserWorkspace(database, userRow.id),
      });
    })
  );

  // --- Auth: Logout ---
  app.post(
    '/api/auth/logout',
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      if (req.sessionHash) {
        await database.execute('DELETE FROM sessions WHERE id = ?', [req.sessionHash]);
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    })
  );

  // --- Auth: Me ---
  app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user: req.user });
  });

  // --- Auth: Profile & Password Update ---
  app.patch(
    '/api/auth/profile',
    authLimiter.middleware(),
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateProfilePatch(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const uid = req.user!.id;
      const userRow = await database.queryOne<DbUserRow>(
        'SELECT id, email, name, password_hash, created_at FROM users WHERE id = ?',
        [uid]
      );
      if (!userRow) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const nowIso = new Date().toISOString();
      let nextPasswordHash = userRow.password_hash;
      const nextName = check.value.name ?? userRow.name;

      if (check.value.newPassword && check.value.currentPassword) {
        const validCurrent = await verifyPassword(check.value.currentPassword, userRow.password_hash);
        if (!validCurrent) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
        nextPasswordHash = await hashPassword(check.value.newPassword);
      }

      await database.execute(
        'UPDATE users SET name = ?, password_hash = ?, updated_at = ? WHERE id = ?',
        [nextName, nextPasswordHash, nowIso, uid]
      );

      // Rotate session when password changes
      if (check.value.newPassword && req.sessionHash) {
        await database.execute('DELETE FROM sessions WHERE user_id = ?', [uid]);
        await createSessionForUser(database, uid, true, req, res);
      }

      const countRow = await database.queryOne<{ cnt: number | string }>(
        'SELECT COUNT(*) AS cnt FROM passkeys WHERE user_id = ?',
        [uid]
      );

      res.json({
        user: {
          id: uid,
          email: userRow.email,
          name: nextName,
          createdAt: userRow.created_at,
          passkeyCount: Number(countRow?.cnt || 0),
        },
      });
    })
  );

  // --- Auth: Active Sessions & Revocation ---
  app.get(
    '/api/auth/sessions',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const nowIso = new Date().toISOString();
      const rows = await database.queryAll<{
        id: string;
        remember_me: number | string;
        user_agent: string;
        expires_at: string;
        created_at: string;
      }>(
        `SELECT id, remember_me, user_agent, expires_at, created_at
         FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC`,
        [req.user!.id, nowIso]
      );

      res.json({
        sessions: rows.map((s) => ({
          id: s.id,
          current: s.id === req.sessionHash,
          rememberMe: Number(s.remember_me) === 1,
          userAgent: s.user_agent,
          expiresAt: s.expires_at,
          createdAt: s.created_at,
        })),
      });
    })
  );

  app.delete(
    '/api/auth/sessions/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const sessionId = String(req.params.id);
      const resDel = await database.execute(
        'DELETE FROM sessions WHERE id = ? AND user_id = ?',
        [sessionId, req.user!.id]
      );
      if (resDel.changes === 0) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      if (sessionId === req.sessionHash) {
        clearSessionCookie(req, res);
      }
      res.json({ revoked: true, id: sessionId });
    })
  );

  // --- Auth: Enrolled Passkeys Management ---
  app.get(
    '/api/auth/passkeys',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const rows = await database.queryAll<{
        id: string;
        label: string;
        counter: number | string;
        transports_json: string;
        created_at: string;
      }>(
        `SELECT id, label, counter, transports_json, created_at
         FROM passkeys WHERE user_id = ? ORDER BY created_at DESC`,
        [req.user!.id]
      );
      res.json({
        passkeys: rows.map((p) => {
          let transports: string[] = [];
          try {
            transports = JSON.parse(p.transports_json) as string[];
          } catch {
            transports = [];
          }
          return {
            id: p.id,
            label: p.label,
            counter: Number(p.counter || 0),
            transports,
            createdAt: p.created_at,
          };
        }),
      });
    })
  );

  app.delete(
    '/api/auth/passkeys/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const passkeyId = String(req.params.id);
      const resDel = await database.execute(
        'DELETE FROM passkeys WHERE id = ? AND user_id = ?',
        [passkeyId, req.user!.id]
      );
      if (resDel.changes === 0) {
        res.status(404).json({ error: 'Passkey not found.' });
        return;
      }
      res.json({ deleted: true, id: passkeyId });
    })
  );

  // --- Auth: Delete Account (GDPR Right to Erasure) ---
  app.delete(
    '/api/auth/account',
    authLimiter.middleware(),
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.user!.id;
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const userRow = await database.queryOne<{ password_hash: string }>(
        'SELECT password_hash FROM users WHERE id = ?',
        [uid]
      );
      if (!userRow || !password || !(await verifyPassword(password, userRow.password_hash))) {
        res.status(401).json({ error: 'Confirm your current password to delete your account.' });
        return;
      }

      await database.execute('DELETE FROM users WHERE id = ?', [uid]);
      clearSessionCookie(req, res);
      res.json({ deleted: true });
    })
  );

  // --- Passkey (WebAuthn) Registration ---
  app.post(
    '/api/auth/passkey/register/options',
    authLimiter.middleware(),
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const { rpId } = resolveRpIdAndOrigin(req);
      const challenge = generatePasskeyChallenge();
      const challengeId = `pkc_${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

      await database.execute(
        `INSERT INTO passkey_challenges (id, challenge, user_id, flow, expires_at)
         VALUES (?, ?, ?, 'register', ?)`,
        [challengeId, challenge, req.user!.id, expiresAt]
      );

      const existingCreds = await database.queryAll<{ credential_id: string }>(
        'SELECT credential_id FROM passkeys WHERE user_id = ?',
        [req.user!.id]
      );

      res.json({
        challengeId,
        options: {
          challenge,
          rp: { name: 'Mindora', id: rpId },
          user: {
            id: Buffer.from(req.user!.id).toString('base64url'),
            name: req.user!.email,
            displayName: req.user!.name,
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },
            { alg: -257, type: 'public-key' },
          ],
          timeout: 60000,
          attestation: 'none',
          excludeCredentials: existingCreds.map((c) => ({
            id: c.credential_id,
            type: 'public-key',
          })),
          authenticatorSelection: {
            residentKey: 'preferred',
            userVerification: 'preferred',
          },
        },
      });
    })
  );

  app.post(
    '/api/auth/passkey/register/verify',
    authLimiter.middleware(),
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const { rpId, origin } = resolveRpIdAndOrigin(req);
      const { challengeId, credentialId, clientDataJSON, authenticatorData, publicKeySpki, transports, label } =
        req.body || {};

      if (
        typeof challengeId !== 'string' ||
        typeof credentialId !== 'string' ||
        typeof clientDataJSON !== 'string' ||
        typeof authenticatorData !== 'string' ||
        typeof publicKeySpki !== 'string'
      ) {
        res.status(400).json({ error: 'Incomplete WebAuthn registration payload.' });
        return;
      }

      const row = await database.queryOne<{
        id: string;
        challenge: string;
        user_id: string;
        expires_at: string;
      }>(
        `SELECT id, challenge, user_id, expires_at
         FROM passkey_challenges WHERE id = ? AND flow = 'register'`,
        [challengeId]
      );

      if (!row || row.user_id !== req.user!.id || row.expires_at <= new Date().toISOString()) {
        res.status(400).json({ error: 'Registration challenge expired or invalid.' });
        return;
      }

      // Single-use challenge consumption
      await database.execute('DELETE FROM passkey_challenges WHERE id = ?', [row.id]);

      const authData = parseAuthData(authenticatorData);
      if (!authData || !authData.userPresent) {
        res.status(400).json({ error: 'Authenticator did not confirm user presence.' });
        return;
      }

      const verifiedClient = verifyClientDataAndRp({
        clientDataJSONB64: clientDataJSON,
        expectedType: 'webauthn.create',
        expectedChallenge: row.challenge,
        expectedOrigin: origin,
        expectedRpId: rpId,
        rpIdHash: authData.rpIdHash,
      });
      if (!verifiedClient.ok) {
        res.status(400).json({ error: verifiedClient.error });
        return;
      }

      try {
        crypto.createPublicKey({
          key: Buffer.from(publicKeySpki, 'base64url'),
          format: 'der',
          type: 'spki',
        });
      } catch {
        res.status(400).json({ error: 'Invalid public key SPKI encoding.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const safeLabel =
        typeof label === 'string' && label.trim()
          ? label.trim().slice(0, 60)
          : 'Device Passkey';
      const safeTransports = Array.isArray(transports) ? transports.slice(0, 6) : [];

      await database.execute(
        `INSERT INTO passkeys (id, user_id, credential_id, public_key_spki, counter, transports_json, label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `pk_${crypto.randomUUID()}`,
          req.user!.id,
          credentialId,
          publicKeySpki,
          authData.counter,
          JSON.stringify(safeTransports),
          safeLabel,
          nowIso,
        ]
      );

      res.status(201).json({ verified: true, label: safeLabel });
    })
  );

  // --- Passkey (WebAuthn) Authentication ---
  app.post(
    '/api/auth/passkey/login/options',
    authLimiter.middleware(),
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const { rpId } = resolveRpIdAndOrigin(req);
      const challenge = generatePasskeyChallenge();
      const challengeId = `pkc_${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

      let allowCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }> = [];
      let userId: string | null = null;

      if (typeof req.body?.email === 'string' && req.body.email.trim()) {
        const emailNorm = req.body.email.trim().toLowerCase();
        const user = await database.queryOne<{ id: string }>(
          'SELECT id FROM users WHERE email = ?',
          [emailNorm]
        );
        if (user) {
          userId = user.id;
          const creds = await database.queryAll<{ credential_id: string; transports_json: string }>(
            'SELECT credential_id, transports_json FROM passkeys WHERE user_id = ?',
            [user.id]
          );
          allowCredentials = creds.map((c) => {
            let transports: string[] = [];
            try {
              transports = JSON.parse(c.transports_json) as string[];
            } catch {
              transports = [];
            }
            return {
              id: c.credential_id,
              type: 'public-key',
              transports,
            };
          });
        }
      }

      await database.execute(
        `INSERT INTO passkey_challenges (id, challenge, user_id, flow, expires_at)
         VALUES (?, ?, ?, 'login', ?)`,
        [challengeId, challenge, userId, expiresAt]
      );

      res.json({
        challengeId,
        options: {
          challenge,
          rpId,
          timeout: 60000,
          userVerification: 'preferred',
          allowCredentials,
        },
      });
    })
  );

  app.post(
    '/api/auth/passkey/login/verify',
    authLimiter.middleware(),
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const { rpId, origin } = resolveRpIdAndOrigin(req);
      const { challengeId, credentialId, clientDataJSON, authenticatorData, signature, remember } =
        req.body || {};

      if (
        typeof challengeId !== 'string' ||
        typeof credentialId !== 'string' ||
        typeof clientDataJSON !== 'string' ||
        typeof authenticatorData !== 'string' ||
        typeof signature !== 'string'
      ) {
        res.status(400).json({ error: 'Incomplete passkey assertion payload.' });
        return;
      }

      const challRow = await database.queryOne<{
        id: string;
        challenge: string;
        expires_at: string;
      }>(
        `SELECT id, challenge, expires_at FROM passkey_challenges WHERE id = ? AND flow = 'login'`,
        [challengeId]
      );

      if (!challRow || challRow.expires_at <= new Date().toISOString()) {
        res.status(400).json({ error: 'Passkey sign-in challenge expired or invalid.' });
        return;
      }
      await database.execute('DELETE FROM passkey_challenges WHERE id = ?', [challRow.id]);

      const cred = await database.queryOne<{
        id: string;
        user_id: string;
        public_key_spki: string;
        counter: number | string;
        email: string;
        name: string;
        created_at: string;
      }>(
        `SELECT p.id, p.user_id, p.public_key_spki, p.counter, u.email, u.name, u.created_at
         FROM passkeys p JOIN users u ON u.id = p.user_id
         WHERE p.credential_id = ?`,
        [credentialId]
      );

      if (!cred) {
        res.status(401).json({ error: 'Passkey not recognized for any Mindora space.' });
        return;
      }

      const authData = parseAuthData(authenticatorData);
      if (!authData || !authData.userPresent) {
        res.status(400).json({ error: 'Passkey user presence check failed.' });
        return;
      }

      const storedCounter = Number(cred.counter || 0);
      if (storedCounter > 0 && authData.counter <= storedCounter) {
        res.status(401).json({ error: 'Passkey counter replay detected.' });
        return;
      }

      const verifiedClient = verifyClientDataAndRp({
        clientDataJSONB64: clientDataJSON,
        expectedType: 'webauthn.get',
        expectedChallenge: challRow.challenge,
        expectedOrigin: origin,
        expectedRpId: rpId,
        rpIdHash: authData.rpIdHash,
      });
      if (!verifiedClient.ok) {
        res.status(400).json({ error: verifiedClient.error });
        return;
      }

      const sigValid = verifyPasskeySignature({
        publicKeySpkiB64: cred.public_key_spki,
        authenticatorDataRaw: authData.raw,
        clientDataHash: verifiedClient.clientDataHash,
        signatureB64: signature,
      });

      if (!sigValid) {
        res.status(401).json({ error: 'Invalid passkey cryptographic signature.' });
        return;
      }

      await database.execute('UPDATE passkeys SET counter = ? WHERE id = ?', [
        authData.counter,
        cred.id,
      ]);

      if (req.sessionHash) {
        await database.execute('DELETE FROM sessions WHERE id = ?', [req.sessionHash]);
      }

      await createSessionForUser(database, cred.user_id, Boolean(remember), req, res);

      const countRow = await database.queryOne<{ cnt: number | string }>(
        'SELECT COUNT(*) AS cnt FROM passkeys WHERE user_id = ?',
        [cred.user_id]
      );

      res.json({
        user: {
          id: cred.user_id,
          email: cred.email,
          name: cred.name,
          createdAt: cred.created_at,
          passkeyCount: Number(countRow?.cnt || 1),
        },
        workspace: await readUserWorkspace(database, cred.user_id),
      });
    })
  );

  // --- Workspace Read & Guest Sync ---
  app.get(
    '/api/workspace',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.json(await readUserWorkspace(database, req.user!.id));
    })
  );

  app.post(
    '/api/workspace/sync',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateWorkspaceSyncInput(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      await syncIntoUser(database, req.user!.id, check.value);
      res.json(await readUserWorkspace(database, req.user!.id));
    })
  );

  app.post(
    '/api/workspace/reset',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.user!.id;
      await database.clearUserWorkspace(uid);
      if (req.body?.seedSamples === true) {
        await database.seedDefaultWorkspace(uid);
      }
      res.json(await readUserWorkspace(database, uid));
    })
  );

  app.get(
    '/api/house',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const ws = await readUserWorkspace(database, req.user!.id);
      const expansion = buildHouseExpansionState(ws.memories, ws.intentions, ws.checkIns);
      const folios = buildDynamicHallFolios(ws.memories, ws.intentions, ws.checkIns);
      const rooms = Array.from(expansion.roomByPictureIndex.values()).sort(
        (a, b) => a.roomNumber - b.roomNumber
      );
      res.json({
        totalRecords: expansion.totalRecords,
        userAddedCount: expansion.userAddedCount,
        litRooms: expansion.litRooms,
        wingLevel: expansion.wingLevel,
        stageName: expansion.stageName,
        growthFraction: expansion.growthFraction,
        folioCount: folios.length,
        rooms,
      });
    })
  );

  app.get(
    '/api/workspace/export',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const ws = await readUserWorkspace(database, req.user!.id);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="mindora-context-export.json"'
      );
      res.send(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            user: { email: req.user!.email, name: req.user!.name },
            memories: ws.memories,
            intentions: ws.intentions,
            checkIns: ws.checkIns,
            ledgerPins: ws.ledgerPins,
          },
          null,
          2
        )
      );
    })
  );

  // --- Memories CRUD & Search ---
  app.get(
    '/api/memories',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.user!.id;
      const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
      const offset = Math.max(0, Number(req.query.offset) || 0);

      const rows = await database.queryAll<DbMemoryRow>(
        `SELECT id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user
         FROM memories WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC`,
        [uid]
      );

      const mapped = rows.map(mapMemoryRow).filter((m) => {
        if (category && category !== 'all' && m.category !== category) return false;
        if (q) {
          const hit =
            m.content.toLowerCase().includes(q) ||
            m.entities.some((e) => e.label.toLowerCase().includes(q));
          if (!hit) return false;
        }
        return true;
      });

      res.json({
        total: mapped.length,
        limit,
        offset,
        memories: mapped.slice(offset, offset + limit),
      });
    })
  );

  app.post(
    '/api/memories',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateMemoryCreate(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const uid = req.user!.id;
      const intRows = await database.queryAll<DbIntentionRow>(
        `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
         FROM intentions WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC`,
        [uid]
      );
      const intentions = intRows.map(mapIntentionRow);
      const today = new Date().toISOString().slice(0, 10);
      const created = extractStructuredCapture(
        check.value.content,
        check.value.category,
        intentions,
        today
      );
      const nowIso = new Date().toISOString();

      await database.execute(
        `INSERT INTO memories
          (user_id, id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          uid,
          created.id,
          created.content,
          created.category,
          created.createdAt,
          JSON.stringify(created.entities),
          created.linkedIntentionId ?? null,
          nowIso,
        ]
      );

      res.status(201).json({ memory: created });
    })
  );

  app.patch(
    '/api/memories/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateMemoryPatch(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const uid = req.user!.id;
      const memId = String(req.params.id);
      const existing = await database.queryOne<DbMemoryRow>(
        `SELECT id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user
         FROM memories WHERE user_id = ? AND id = ?`,
        [uid, memId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Memory record not found.' });
        return;
      }

      if (check.value.linkedIntentionId) {
        const targetInt = await database.queryOne<{ id: string }>(
          'SELECT id FROM intentions WHERE user_id = ? AND id = ?',
          [uid, check.value.linkedIntentionId]
        );
        if (!targetInt) {
          res.status(404).json({ error: 'Linked intention not found.' });
          return;
        }
      }

      const nextContent = check.value.content ?? existing.content;
      const nextEntitiesJson =
        check.value.content !== undefined
          ? JSON.stringify(extractEntitiesFromText(check.value.content))
          : existing.entities_json;
      const nextLinkedIntentionId =
        check.value.linkedIntentionId !== undefined
          ? check.value.linkedIntentionId
          : existing.linked_intention_id;
      const nextCorrected =
        check.value.content !== undefined ? 1 : Number(existing.corrected_by_user);
      const nowIso = new Date().toISOString();

      await database.execute(
        `UPDATE memories
         SET content = ?, entities_json = ?, linked_intention_id = ?, corrected_by_user = ?, updated_at = ?
         WHERE user_id = ? AND id = ?`,
        [
          nextContent,
          nextEntitiesJson,
          nextLinkedIntentionId ?? null,
          nextCorrected,
          nowIso,
          uid,
          memId,
        ]
      );

      const updatedRow = await database.queryOne<DbMemoryRow>(
        `SELECT id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user
         FROM memories WHERE user_id = ? AND id = ?`,
        [uid, memId]
      );

      res.json({ memory: mapMemoryRow(updatedRow!) });
    })
  );

  app.delete(
    '/api/memories/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.user!.id;
      const memId = String(req.params.id);
      const result = await database.execute(
        'DELETE FROM memories WHERE user_id = ? AND id = ?',
        [uid, memId]
      );
      if (result.changes === 0) {
        res.status(404).json({ error: 'Memory record not found.' });
        return;
      }
      res.json({ deleted: true, id: memId });
    })
  );

  // --- Intentions & Check-ins ---
  app.post(
    '/api/intentions',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateIntentionCreate(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const uid = req.user!.id;
      const today = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();
      const created: IntentionRecord = {
        id: createUniqueId('int'),
        title: check.value.title,
        targetWindow: check.value.targetWindow,
        createdAt: today,
        status: 'active',
        whatActuallyHappened: 'Intention declared; awaiting first progress check-in.',
        whatChanged: 'Log an update once work begins.',
      };

      await database.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO intentions
            (user_id, id, title, target_window, created_at, status, what_actually_happened, what_changed, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uid,
            created.id,
            created.title,
            created.targetWindow,
            created.createdAt,
            created.status,
            created.whatActuallyHappened,
            created.whatChanged,
            nowIso,
          ]
        );

        if (check.value.linkedMemoryId) {
          await tx.execute(
            `UPDATE memories
             SET linked_intention_id = ?, updated_at = ?
             WHERE user_id = ? AND id = ?`,
            [created.id, nowIso, uid, check.value.linkedMemoryId]
          );
        }
      });

      res.status(201).json({ intention: created });
    })
  );

  app.patch(
    '/api/intentions/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateIntentionPatch(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const uid = req.user!.id;
      const intId = String(req.params.id);
      const existingRow = await database.queryOne<DbIntentionRow>(
        `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
         FROM intentions WHERE user_id = ? AND id = ?`,
        [uid, intId]
      );
      if (!existingRow) {
        res.status(404).json({ error: 'Intention not found.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const nextStatus = check.value.status ?? existingRow.status;
      const nextTitle = check.value.title ?? existingRow.title;
      const nextTargetWindow = check.value.targetWindow ?? existingRow.target_window;

      await database.execute(
        'UPDATE intentions SET status = ?, title = ?, target_window = ?, updated_at = ? WHERE user_id = ? AND id = ?',
        [nextStatus, nextTitle, nextTargetWindow, nowIso, uid, intId]
      );

      const row = await database.queryOne<DbIntentionRow>(
        `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
         FROM intentions WHERE user_id = ? AND id = ?`,
        [uid, intId]
      );
      res.json({ intention: mapIntentionRow(row!) });
    })
  );

  app.delete(
    '/api/intentions/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.user!.id;
      const intId = String(req.params.id);
      let deletedChanges = 0;

      await database.transaction(async (tx) => {
        await tx.execute(
          'UPDATE memories SET linked_intention_id = NULL WHERE user_id = ? AND linked_intention_id = ?',
          [uid, intId]
        );
        await tx.execute(
          'DELETE FROM check_ins WHERE user_id = ? AND intention_id = ?',
          [uid, intId]
        );
        const resDel = await tx.execute(
          'DELETE FROM intentions WHERE user_id = ? AND id = ?',
          [uid, intId]
        );
        deletedChanges = resDel.changes;
      });

      if (deletedChanges === 0) {
        res.status(404).json({ error: 'Intention not found.' });
        return;
      }
      res.json({ deleted: true, id: intId });
    })
  );

  app.post(
    '/api/checkins',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateCheckInCreate(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const uid = req.user!.id;
      const intRow = await database.queryOne<DbIntentionRow>(
        `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
         FROM intentions WHERE user_id = ? AND id = ?`,
        [uid, check.value.intentionId]
      );

      if (!intRow) {
        res.status(404).json({ error: 'Target intention not found.' });
        return;
      }

      const parent = mapIntentionRow(intRow);
      const tension = detectContradiction(parent, check.value.note);
      const today = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();
      const entry: CheckInEntry = {
        id: createUniqueId('chk'),
        intentionId: parent.id,
        note: check.value.note,
        date: today,
        outcomeType: tension.outcomeType,
      };

      await database.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO check_ins (user_id, id, intention_id, note, date, outcome_type, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [uid, entry.id, entry.intentionId, entry.note, entry.date, entry.outcomeType, nowIso]
        );

        await tx.execute(
          `UPDATE intentions
           SET status = ?, what_actually_happened = ?, what_changed = ?, updated_at = ?
           WHERE user_id = ? AND id = ?`,
          [tension.suggestedStatus, entry.note, tension.summary, nowIso, uid, parent.id]
        );
      });

      res.status(201).json({
        checkIn: entry,
        tensionSummary: tension.summary,
        updatedIntention: {
          ...parent,
          status: tension.suggestedStatus,
          whatActuallyHappened: entry.note,
          whatChanged: tension.summary,
        },
      });
    })
  );

  // --- Weekly Review ---
  app.get(
    '/api/review/weekly',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const ws = await readUserWorkspace(database, req.user!.id);
      res.json(computeWeeklyReview(ws.memories, ws.intentions, ws.checkIns));
    })
  );

  // --- Ledger Pins ---
  app.put(
    '/api/ledger',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateLedgerPinsInput(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const uid = req.user!.id;
      const nowIso = new Date().toISOString();

      await database.transaction(async (tx) => {
        await tx.execute('DELETE FROM ledger_pins WHERE user_id = ?', [uid]);
        for (const item of check.value) {
          await tx.execute(
            `INSERT INTO ledger_pins (user_id, id, folio_id, lens, horizon, frame_style, quantity, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              uid,
              item.id,
              item.folioId,
              item.lens,
              item.horizon,
              item.frameStyle,
              item.quantity,
              nowIso,
            ]
          );
        }
      });

      res.json({ saved: check.value.length });
    })
  );

  // --- Grounded Contextual AI ---
  app.post(
    '/api/ai/query',
    aiLimiter.middleware(),
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const check = validateAiQueryInput(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }

      let memories: MemoryRecord[] = check.value.memories ?? [];
      let intentions: IntentionRecord[] = check.value.intentions ?? [];

      if (req.user) {
        const ws = await readUserWorkspace(database, req.user.id);
        memories = ws.memories;
        intentions = ws.intentions;
      }

      const result = await runGroundedContextQuery(
        check.value.question,
        memories,
        intentions
      );

      if (req.user) {
        await database.execute(
          `INSERT INTO ai_audit_logs (id, user_id, question, provider, cited_ids_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            `ai_${crypto.randomUUID()}`,
            req.user.id,
            check.value.question,
            result.provider,
            JSON.stringify(result.citations.map((c) => c.id)),
            new Date().toISOString(),
          ]
        );
      }

      res.json(result);
    })
  );

  app.get(
    '/api/ai/history',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const rows = await database.queryAll<{
        id: string;
        question: string;
        provider: string;
        cited_ids_json: string;
        created_at: string;
      }>(
        `SELECT id, question, provider, cited_ids_json, created_at
         FROM ai_audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
        [req.user!.id]
      );
      res.json({
        history: rows.map((r) => {
          let citedIds: string[] = [];
          try {
            citedIds = JSON.parse(r.cited_ids_json) as string[];
          } catch {
            citedIds = [];
          }
          return {
            id: r.id,
            question: r.question,
            provider: r.provider,
            citedIds,
            createdAt: r.created_at,
          };
        }),
      });
    })
  );

  // --- Waitlist ---
  app.post(
    '/api/waitlist',
    authLimiter.middleware(),
    asyncHandler(async (req: Request, res: Response) => {
      const emailCheck = validateEmailInput(req.body?.email);
      if (!emailCheck.ok) {
        res.status(400).json({ error: emailCheck.error });
        return;
      }
      const primaryUse =
        typeof req.body?.primaryUse === 'string' && req.body.primaryUse.trim()
          ? req.body.primaryUse.trim().slice(0, 120)
          : 'Goal & intention tracking';
      const submittedAt = new Date().toISOString().slice(0, 10);

      await database.execute(
        `INSERT INTO waitlist_entries (id, email, primary_use, submitted_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(email) DO UPDATE SET primary_use = excluded.primary_use, submitted_at = excluded.submitted_at`,
        [`wl_${crypto.randomUUID()}`, emailCheck.value, primaryUse, submittedAt]
      );

      res.status(201).json({
        reserved: true,
        email: emailCheck.value,
        primaryUse,
        submittedAt,
      });
    })
  );

  // Catch-all for unknown /api routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Central error handler (never leaks raw stack traces to clients)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[Mindora API Error]', err);
    }
    if (err instanceof DatabaseConfigurationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const errCode =
      err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : '';
    if (PG_UNAVAILABLE_CODES.has(errCode)) {
      res.status(503).json({
        error: 'Database service is unavailable. Verify DATABASE_URL and try again.',
      });
      return;
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}

async function syncIntoUser(
  database: MindoraDatabase,
  userId: string,
  payload: {
    memories: MemoryRecord[];
    intentions: IntentionRecord[];
    checkIns: CheckInEntry[];
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  const insertIntSql = `
    INSERT INTO intentions
      (user_id, id, title, target_window, created_at, status, what_actually_happened, what_changed, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, id) DO NOTHING
  `;
  const insertMemSql = `
    INSERT INTO memories
      (user_id, id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, id) DO NOTHING
  `;
  const insertChkSql = `
    INSERT INTO check_ins
      (user_id, id, intention_id, note, date, outcome_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, id) DO NOTHING
  `;

  await database.transaction(async (tx) => {
    for (const i of payload.intentions) {
      await tx.execute(insertIntSql, [
        userId,
        i.id,
        i.title,
        i.targetWindow || 'Ongoing',
        i.createdAt || nowIso.slice(0, 10),
        i.status || 'active',
        i.whatActuallyHappened || '',
        i.whatChanged || '',
        nowIso,
      ]);
    }
    for (const m of payload.memories) {
      await tx.execute(insertMemSql, [
        userId,
        m.id,
        m.content,
        m.category || 'thought',
        m.createdAt || nowIso.slice(0, 10),
        JSON.stringify(Array.isArray(m.entities) ? m.entities : []),
        m.linkedIntentionId ?? null,
        m.correctedByUser ? 1 : 0,
        nowIso,
      ]);
    }
    for (const c of payload.checkIns) {
      const hasParent = await tx.queryOne(
        'SELECT 1 FROM intentions WHERE user_id = ? AND id = ?',
        [userId, c.intentionId]
      );
      if (hasParent) {
        await tx.execute(insertChkSql, [
          userId,
          c.id,
          c.intentionId,
          c.note,
          c.date || nowIso.slice(0, 10),
          c.outcomeType || 'progress',
          nowIso,
        ]);
      }
    }
  });
}
