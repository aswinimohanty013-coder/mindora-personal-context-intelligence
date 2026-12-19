import crypto from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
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
import { MindoraDatabase } from './db.ts';
import {
  generatePasskeyChallenge,
  parseAuthData,
  resolveRpIdAndOrigin,
  verifyClientDataAndRp,
  verifyPasskeySignature,
} from './passkey.ts';
import {
  clearSessionCookie,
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
  corrected_by_user: number;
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
  quantity: number;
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
    correctedByUser: row.corrected_by_user === 1,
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

function readUserWorkspace(database: MindoraDatabase, userId: string) {
  const memRows = database.db
    .prepare(
      `SELECT id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user
       FROM memories WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC`
    )
    .all(userId) as unknown as DbMemoryRow[];

  const intRows = database.db
    .prepare(
      `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
       FROM intentions WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC`
    )
    .all(userId) as unknown as DbIntentionRow[];

  const chkRows = database.db
    .prepare(
      `SELECT id, intention_id, note, date, outcome_type
       FROM check_ins WHERE user_id = ? ORDER BY created_at DESC, date DESC`
    )
    .all(userId) as unknown as DbCheckInRow[];

  const pinRows = database.db
    .prepare(
      `SELECT id, folio_id, lens, horizon, frame_style, quantity
       FROM ledger_pins WHERE user_id = ? ORDER BY created_at DESC`
    )
    .all(userId) as unknown as DbLedgerPinRow[];

  const memories = memRows.map(mapMemoryRow);
  const intentions = intRows.map(mapIntentionRow);
  const checkIns = chkRows.map(mapCheckInRow);
  const ledgerPins = pinRows.map((p) => ({
    id: p.id,
    folioId: p.folio_id,
    lens: p.lens,
    horizon: p.horizon,
    frameStyle: p.frame_style,
    quantity: p.quantity,
  }));

  return {
    memories,
    intentions,
    checkIns,
    ledgerPins,
    houseExpansion: {
      totalRecords: memories.length + intentions.length + checkIns.length,
      ...(() => {
        const s = buildHouseExpansionState(memories, intentions, checkIns);
        return {
          userAddedCount: s.userAddedCount,
          litRooms: s.litRooms,
          wingLevel: s.wingLevel,
          stageName: s.stageName,
          growthFraction: s.growthFraction,
        };
      })(),
    },
  };
}

function createSessionForUser(
  database: MindoraDatabase,
  userId: string,
  rememberMe: boolean,
  req: Request,
  res: Response
): string {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const ttlMs = (rememberMe ? 30 : 1) * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 200) : '';

  database.db
    .prepare(
      `INSERT INTO sessions (id, user_id, remember_me, user_agent, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(tokenHash, userId, rememberMe ? 1 : 0, ua, expiresAt, now.toISOString());

  setSessionCookie(req, res, rawToken, rememberMe);
  return tokenHash;
}

export function createMindoraApp(database: MindoraDatabase): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(requestMetricsMiddleware);
  app.use(securityHeadersMiddleware);
  app.use(csrfOriginCheckMiddleware);
  app.use(express.json({ limit: '512kb' }));

  const authLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 30);
  const aiLimiter = new SlidingWindowRateLimiter(60 * 1000, 30);
  const apiLimiter = new SlidingWindowRateLimiter(60 * 1000, 240);

  app.use('/api', apiLimiter.middleware());

  // Attach authenticated user if a valid session cookie exists
  app.use('/api', (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawSid = cookies[SESSION_COOKIE_NAME];
    if (!rawSid) return next();

    const tokenHash = hashSessionToken(rawSid);
    const nowIso = new Date().toISOString();
    const row = database.db
      .prepare(
        `SELECT u.id, u.email, u.name, u.created_at,
                (SELECT COUNT(*) FROM passkeys p WHERE p.user_id = u.id) AS passkey_count
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ? AND s.expires_at > ?`
      )
      .get(tokenHash, nowIso) as
      | {
          id: string;
          email: string;
          name: string;
          created_at: string;
          passkey_count: number;
        }
      | undefined;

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
  });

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

  // --- Health ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      db: 'sqlite-wal',
      aiConfigured: isGeminiConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  // --- Auth: Register ---
  app.post('/api/auth/register', authLimiter.middleware(), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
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

      const existing = database.db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(emailCheck.value);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = await hashPassword(pwCheck.value);
      const userId = `usr_${crypto.randomUUID()}`;
      const nowIso = new Date().toISOString();
      const remember = Boolean(req.body?.remember);

      database.transaction(() => {
        database.db
          .prepare(
            `INSERT INTO users (id, email, name, password_hash, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(userId, emailCheck.value, nameCheck.value, passwordHash, nowIso, nowIso);
      });

      // New accounts start cleanly empty so thought boxes open empty;
      // optionally import guestWorkspace or explicit seedSamples only when requested.
      const guestSeed = validateWorkspaceSyncInput(req.body?.guestWorkspace);
      if (
        guestSeed.ok &&
        (guestSeed.value.memories.length > 0 || guestSeed.value.intentions.length > 0)
      ) {
        syncIntoUser(database, userId, guestSeed.value);
      } else if (req.body?.seedSamples === true) {
        database.seedDefaultWorkspace(userId);
      }

      createSessionForUser(database, userId, remember, req, res);

      res.status(201).json({
        user: {
          id: userId,
          email: emailCheck.value,
          name: nameCheck.value,
          createdAt: nowIso,
          passkeyCount: 0,
        },
        workspace: readUserWorkspace(database, userId),
      });
    } catch (err) {
      next(err);
    }
  });

  // --- Auth: Login ---
  app.post('/api/auth/login', authLimiter.middleware(), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const emailCheck = validateEmailInput(req.body?.identity ?? req.body?.email);
      if (!emailCheck.ok) {
        res.status(400).json({ error: emailCheck.error });
        return;
      }
      if (typeof req.body?.password !== 'string' || !req.body.password) {
        res.status(400).json({ error: 'Password is required.' });
        return;
      }

      const userRow = database.db
        .prepare(
          `SELECT id, email, name, password_hash, created_at
           FROM users WHERE email = ?`
        )
        .get(emailCheck.value) as DbUserRow | undefined;

      if (!userRow || !(await verifyPassword(req.body.password, userRow.password_hash))) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (req.sessionHash) {
        database.db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionHash);
      }

      const remember = Boolean(req.body?.remember);
      createSessionForUser(database, userRow.id, remember, req, res);

      const passkeyRow = database.db
        .prepare('SELECT COUNT(*) AS cnt FROM passkeys WHERE user_id = ?')
        .get(userRow.id) as { cnt: number };

      res.json({
        user: {
          id: userRow.id,
          email: userRow.email,
          name: userRow.name,
          createdAt: userRow.created_at,
          passkeyCount: Number(passkeyRow?.cnt || 0),
        },
        workspace: readUserWorkspace(database, userRow.id),
      });
    } catch (err) {
      next(err);
    }
  });

  // --- Auth: Logout ---
  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    if (req.sessionHash) {
      database.db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionHash);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // --- Auth: Me ---
  app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user: req.user });
  });

  // --- Auth: Profile & Password Update ---
  app.patch('/api/auth/profile', authLimiter.middleware(), requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const check = validateProfilePatch(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const uid = req.user!.id;
      const userRow = database.db
        .prepare('SELECT id, email, name, password_hash, created_at FROM users WHERE id = ?')
        .get(uid) as DbUserRow | undefined;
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

      database.db
        .prepare('UPDATE users SET name = ?, password_hash = ?, updated_at = ? WHERE id = ?')
        .run(nextName, nextPasswordHash, nowIso, uid);

      // Rotate session when password changes
      if (check.value.newPassword && req.sessionHash) {
        database.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(uid);
        createSessionForUser(database, uid, true, req, res);
      }

      const countRow = database.db
        .prepare('SELECT COUNT(*) AS cnt FROM passkeys WHERE user_id = ?')
        .get(uid) as { cnt: number };

      res.json({
        user: {
          id: uid,
          email: userRow.email,
          name: nextName,
          createdAt: userRow.created_at,
          passkeyCount: Number(countRow?.cnt || 0),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // --- Auth: Active Sessions & Revocation ---
  app.get('/api/auth/sessions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const nowIso = new Date().toISOString();
    const rows = database.db
      .prepare(
        `SELECT id, remember_me, user_agent, expires_at, created_at
         FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC`
      )
      .all(req.user!.id, nowIso) as Array<{
      id: string;
      remember_me: number;
      user_agent: string;
      expires_at: string;
      created_at: string;
    }>;

    res.json({
      sessions: rows.map((s) => ({
        id: s.id,
        current: s.id === req.sessionHash,
        rememberMe: s.remember_me === 1,
        userAgent: s.user_agent,
        expiresAt: s.expires_at,
        createdAt: s.created_at,
      })),
    });
  });

  app.delete('/api/auth/sessions/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const resDel = database.db
      .prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.user!.id);
    if (resDel.changes === 0) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (req.params.id === req.sessionHash) {
      clearSessionCookie(req, res);
    }
    res.json({ revoked: true, id: req.params.id });
  });

  // --- Auth: Enrolled Passkeys Management ---
  app.get('/api/auth/passkeys', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = database.db
      .prepare(
        `SELECT id, label, counter, transports_json, created_at
         FROM passkeys WHERE user_id = ? ORDER BY created_at DESC`
      )
      .all(req.user!.id) as Array<{
      id: string;
      label: string;
      counter: number;
      transports_json: string;
      created_at: string;
    }>;
    res.json({
      passkeys: rows.map((p) => ({
        id: p.id,
        label: p.label,
        counter: p.counter,
        transports: JSON.parse(p.transports_json) as string[],
        createdAt: p.created_at,
      })),
    });
  });

  app.delete('/api/auth/passkeys/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const resDel = database.db
      .prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.user!.id);
    if (resDel.changes === 0) {
      res.status(404).json({ error: 'Passkey not found.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // --- Auth: Delete Account (GDPR Right to Erasure) ---
  app.delete('/api/auth/account', authLimiter.middleware(), requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const uid = req.user!.id;
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const userRow = database.db
        .prepare('SELECT password_hash FROM users WHERE id = ?')
        .get(uid) as { password_hash: string } | undefined;
      if (!userRow || !password || !(await verifyPassword(password, userRow.password_hash))) {
        res.status(401).json({ error: 'Confirm your current password to delete your account.' });
        return;
      }

      database.db.prepare('DELETE FROM users WHERE id = ?').run(uid);
      clearSessionCookie(req, res);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // --- Passkey (WebAuthn) Registration ---
  app.post(
    '/api/auth/passkey/register/options',
    authLimiter.middleware(),
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const { rpId } = resolveRpIdAndOrigin(req);
      const challenge = generatePasskeyChallenge();
      const challengeId = `pkc_${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

      database.db
        .prepare(
          `INSERT INTO passkey_challenges (id, challenge, user_id, flow, expires_at)
           VALUES (?, ?, ?, 'register', ?)`
        )
        .run(challengeId, challenge, req.user!.id, expiresAt);

      const existingCreds = database.db
        .prepare('SELECT credential_id FROM passkeys WHERE user_id = ?')
        .all(req.user!.id) as Array<{ credential_id: string }>;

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
    }
  );

  app.post(
    '/api/auth/passkey/register/verify',
    authLimiter.middleware(),
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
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

      const row = database.db
        .prepare(
          `SELECT id, challenge, user_id, expires_at
           FROM passkey_challenges WHERE id = ? AND flow = 'register'`
        )
        .get(challengeId) as
        | { id: string; challenge: string; user_id: string; expires_at: string }
        | undefined;

      if (!row || row.user_id !== req.user!.id || row.expires_at <= new Date().toISOString()) {
        res.status(400).json({ error: 'Registration challenge expired or invalid.' });
        return;
      }

      // Single-use challenge consumption
      database.db.prepare('DELETE FROM passkey_challenges WHERE id = ?').run(row.id);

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

      database.db
        .prepare(
          `INSERT INTO passkeys (id, user_id, credential_id, public_key_spki, counter, transports_json, label, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `pk_${crypto.randomUUID()}`,
          req.user!.id,
          credentialId,
          publicKeySpki,
          authData.counter,
          JSON.stringify(safeTransports),
          safeLabel,
          nowIso
        );

      res.status(201).json({ verified: true, label: safeLabel });
    }
  );

  // --- Passkey (WebAuthn) Authentication ---
  app.post(
    '/api/auth/passkey/login/options',
    authLimiter.middleware(),
    (req: AuthenticatedRequest, res: Response) => {
      const { rpId } = resolveRpIdAndOrigin(req);
      const challenge = generatePasskeyChallenge();
      const challengeId = `pkc_${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

      let allowCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }> = [];
      let userId: string | null = null;

      if (typeof req.body?.email === 'string' && req.body.email.trim()) {
        const emailNorm = req.body.email.trim().toLowerCase();
        const user = database.db
          .prepare('SELECT id FROM users WHERE email = ?')
          .get(emailNorm) as { id: string } | undefined;
        if (user) {
          userId = user.id;
          const creds = database.db
            .prepare('SELECT credential_id, transports_json FROM passkeys WHERE user_id = ?')
            .all(user.id) as Array<{ credential_id: string; transports_json: string }>;
          allowCredentials = creds.map((c) => ({
            id: c.credential_id,
            type: 'public-key',
            transports: JSON.parse(c.transports_json) as string[],
          }));
        }
      }

      database.db
        .prepare(
          `INSERT INTO passkey_challenges (id, challenge, user_id, flow, expires_at)
           VALUES (?, ?, ?, 'login', ?)`
        )
        .run(challengeId, challenge, userId, expiresAt);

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
    }
  );

  app.post(
    '/api/auth/passkey/login/verify',
    authLimiter.middleware(),
    (req: AuthenticatedRequest, res: Response) => {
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

      const challRow = database.db
        .prepare(
          `SELECT id, challenge, expires_at FROM passkey_challenges WHERE id = ? AND flow = 'login'`
        )
        .get(challengeId) as { id: string; challenge: string; expires_at: string } | undefined;

      if (!challRow || challRow.expires_at <= new Date().toISOString()) {
        res.status(400).json({ error: 'Passkey sign-in challenge expired or invalid.' });
        return;
      }
      database.db.prepare('DELETE FROM passkey_challenges WHERE id = ?').run(challRow.id);

      const cred = database.db
        .prepare(
          `SELECT p.id, p.user_id, p.public_key_spki, p.counter, u.email, u.name, u.created_at
           FROM passkeys p JOIN users u ON u.id = p.user_id
           WHERE p.credential_id = ?`
        )
        .get(credentialId) as
        | {
            id: string;
            user_id: string;
            public_key_spki: string;
            counter: number;
            email: string;
            name: string;
            created_at: string;
          }
        | undefined;

      if (!cred) {
        res.status(401).json({ error: 'Passkey not recognized for any Mindora space.' });
        return;
      }

      const authData = parseAuthData(authenticatorData);
      if (!authData || !authData.userPresent) {
        res.status(400).json({ error: 'Passkey user presence check failed.' });
        return;
      }

      if (cred.counter > 0 && authData.counter <= cred.counter) {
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

      database.db
        .prepare('UPDATE passkeys SET counter = ? WHERE id = ?')
        .run(authData.counter, cred.id);

      if (req.sessionHash) {
        database.db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionHash);
      }

      createSessionForUser(database, cred.user_id, Boolean(remember), req, res);

      const countRow = database.db
        .prepare('SELECT COUNT(*) AS cnt FROM passkeys WHERE user_id = ?')
        .get(cred.user_id) as { cnt: number };

      res.json({
        user: {
          id: cred.user_id,
          email: cred.email,
          name: cred.name,
          createdAt: cred.created_at,
          passkeyCount: Number(countRow?.cnt || 1),
        },
        workspace: readUserWorkspace(database, cred.user_id),
      });
    }
  );

  // --- Workspace Read & Guest Sync ---
  app.get('/api/workspace', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json(readUserWorkspace(database, req.user!.id));
  });

  app.post('/api/workspace/sync', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const check = validateWorkspaceSyncInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    syncIntoUser(database, req.user!.id, check.value);
    res.json(readUserWorkspace(database, req.user!.id));
  });

  app.post('/api/workspace/reset', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    database.clearUserWorkspace(uid);
    if (req.body?.seedSamples === true) {
      database.seedDefaultWorkspace(uid);
    }
    res.json(readUserWorkspace(database, uid));
  });

  app.get('/api/house', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const ws = readUserWorkspace(database, req.user!.id);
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
  });

  app.get('/api/workspace/export', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const ws = readUserWorkspace(database, req.user!.id);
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
  });

  // --- Memories CRUD & Search ---
  app.get('/api/memories', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const rows = database.db
      .prepare(
        `SELECT id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user
         FROM memories WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC`
      )
      .all(uid) as unknown as DbMemoryRow[];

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
  });

  app.post('/api/memories', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const check = validateMemoryCreate(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const uid = req.user!.id;
    const currentWs = readUserWorkspace(database, uid);
    const today = new Date().toISOString().slice(0, 10);
    const created = extractStructuredCapture(
      check.value.content,
      check.value.category,
      currentWs.intentions,
      today
    );
    const nowIso = new Date().toISOString();

    database.db
      .prepare(
        `INSERT INTO memories
          (user_id, id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        uid,
        created.id,
        created.content,
        created.category,
        created.createdAt,
        JSON.stringify(created.entities),
        created.linkedIntentionId ?? null,
        nowIso
      );

    res.status(201).json({ memory: created });
  });

  app.patch('/api/memories/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const check = validateMemoryPatch(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const uid = req.user!.id;
    const memId = req.params.id;
    const existing = database.db
      .prepare('SELECT id FROM memories WHERE user_id = ? AND id = ?')
      .get(uid, memId);
    if (!existing) {
      res.status(404).json({ error: 'Memory record not found.' });
      return;
    }

    const updatedEntities = extractEntitiesFromText(check.value.content);
    const nowIso = new Date().toISOString();

    database.db
      .prepare(
        `UPDATE memories
         SET content = ?, entities_json = ?, corrected_by_user = 1, updated_at = ?
         WHERE user_id = ? AND id = ?`
      )
      .run(check.value.content, JSON.stringify(updatedEntities), nowIso, uid, memId);

    const updatedRow = database.db
      .prepare(
        `SELECT id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user
         FROM memories WHERE user_id = ? AND id = ?`
      )
      .get(uid, memId) as unknown as DbMemoryRow;

    res.json({ memory: mapMemoryRow(updatedRow) });
  });

  app.delete('/api/memories/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const memId = req.params.id;
    const result = database.db
      .prepare('DELETE FROM memories WHERE user_id = ? AND id = ?')
      .run(uid, memId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Memory record not found.' });
      return;
    }
    res.json({ deleted: true, id: memId });
  });

  // --- Intentions & Check-ins ---
  app.post('/api/intentions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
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

    database.db
      .prepare(
        `INSERT INTO intentions
          (user_id, id, title, target_window, created_at, status, what_actually_happened, what_changed, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        uid,
        created.id,
        created.title,
        created.targetWindow,
        created.createdAt,
        created.status,
        created.whatActuallyHappened,
        created.whatChanged,
        nowIso
      );

    res.status(201).json({ intention: created });
  });

  app.patch('/api/intentions/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const check = validateIntentionPatch(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const uid = req.user!.id;
    const intId = req.params.id;
    const existingRow = database.db
      .prepare(
        `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
         FROM intentions WHERE user_id = ? AND id = ?`
      )
      .get(uid, intId) as unknown as DbIntentionRow | undefined;
    if (!existingRow) {
      res.status(404).json({ error: 'Intention not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const nextStatus = check.value.status ?? existingRow.status;
    const nextTitle = check.value.title ?? existingRow.title;
    const nextTargetWindow = check.value.targetWindow ?? existingRow.target_window;

    database.db
      .prepare(
        'UPDATE intentions SET status = ?, title = ?, target_window = ?, updated_at = ? WHERE user_id = ? AND id = ?'
      )
      .run(nextStatus, nextTitle, nextTargetWindow, nowIso, uid, intId);

    const row = database.db
      .prepare(
        `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
         FROM intentions WHERE user_id = ? AND id = ?`
      )
      .get(uid, intId) as unknown as DbIntentionRow;
    res.json({ intention: mapIntentionRow(row) });
  });

  app.delete('/api/intentions/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const intId = req.params.id;
    let deletedChanges = 0;
    database.transaction(() => {
      database.db
        .prepare('UPDATE memories SET linked_intention_id = NULL WHERE user_id = ? AND linked_intention_id = ?')
        .run(uid, intId);
      database.db
        .prepare('DELETE FROM check_ins WHERE user_id = ? AND intention_id = ?')
        .run(uid, intId);
      const resDel = database.db
        .prepare('DELETE FROM intentions WHERE user_id = ? AND id = ?')
        .run(uid, intId);
      deletedChanges = Number(resDel.changes);
    });
    if (deletedChanges === 0) {
      res.status(404).json({ error: 'Intention not found.' });
      return;
    }
    res.json({ deleted: true, id: intId });
  });

  app.post('/api/checkins', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const check = validateCheckInCreate(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const uid = req.user!.id;
    const intRow = database.db
      .prepare(
        `SELECT id, title, target_window, created_at, status, what_actually_happened, what_changed
         FROM intentions WHERE user_id = ? AND id = ?`
      )
      .get(uid, check.value.intentionId) as unknown as DbIntentionRow | undefined;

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

    database.transaction(() => {
      database.db
        .prepare(
          `INSERT INTO check_ins (user_id, id, intention_id, note, date, outcome_type, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(uid, entry.id, entry.intentionId, entry.note, entry.date, entry.outcomeType, nowIso);

      database.db
        .prepare(
          `UPDATE intentions
           SET status = ?, what_actually_happened = ?, what_changed = ?, updated_at = ?
           WHERE user_id = ? AND id = ?`
        )
        .run(tension.suggestedStatus, entry.note, tension.summary, nowIso, uid, parent.id);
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
  });

  // --- Weekly Review ---
  app.get('/api/review/weekly', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const ws = readUserWorkspace(database, req.user!.id);
    res.json(computeWeeklyReview(ws.memories, ws.intentions, ws.checkIns));
  });

  // --- Ledger Pins ---
  app.put('/api/ledger', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const check = validateLedgerPinsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const uid = req.user!.id;
    const nowIso = new Date().toISOString();

    database.transaction(() => {
      database.db.prepare('DELETE FROM ledger_pins WHERE user_id = ?').run(uid);
      const ins = database.db.prepare(
        `INSERT INTO ledger_pins (user_id, id, folio_id, lens, horizon, frame_style, quantity, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const item of check.value) {
        ins.run(
          uid,
          item.id,
          item.folioId,
          item.lens,
          item.horizon,
          item.frameStyle,
          item.quantity,
          nowIso
        );
      }
    });

    res.json({ saved: check.value.length });
  });

  // --- Grounded Contextual AI ---
  app.post('/api/ai/query', aiLimiter.middleware(), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const check = validateAiQueryInput(req.body);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }

      let memories: MemoryRecord[] = check.value.memories ?? [];
      let intentions: IntentionRecord[] = check.value.intentions ?? [];

      if (req.user) {
        const ws = readUserWorkspace(database, req.user.id);
        memories = ws.memories;
        intentions = ws.intentions;
      }

      const result = await runGroundedContextQuery(
        check.value.question,
        memories,
        intentions
      );

      if (req.user) {
        database.db
          .prepare(
            `INSERT INTO ai_audit_logs (id, user_id, question, provider, cited_ids_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(
            `ai_${crypto.randomUUID()}`,
            req.user.id,
            check.value.question,
            result.provider,
            JSON.stringify(result.citations.map((c) => c.id)),
            new Date().toISOString()
          );
      }

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/ai/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = database.db
      .prepare(
        `SELECT id, question, provider, cited_ids_json, created_at
         FROM ai_audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`
      )
      .all(req.user!.id) as Array<{
      id: string;
      question: string;
      provider: string;
      cited_ids_json: string;
      created_at: string;
    }>;
    res.json({
      history: rows.map((r) => ({
        id: r.id,
        question: r.question,
        provider: r.provider,
        citedIds: JSON.parse(r.cited_ids_json) as string[],
        createdAt: r.created_at,
      })),
    });
  });

  // --- Waitlist ---
  app.post('/api/waitlist', authLimiter.middleware(), (req: Request, res: Response) => {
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

    database.db
      .prepare(
        `INSERT INTO waitlist_entries (id, email, primary_use, submitted_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(email) DO UPDATE SET primary_use = excluded.primary_use, submitted_at = excluded.submitted_at`
      )
      .run(`wl_${crypto.randomUUID()}`, emailCheck.value, primaryUse, submittedAt);

    res.status(201).json({
      reserved: true,
      email: emailCheck.value,
      primaryUse,
      submittedAt,
    });
  });

  // Catch-all for unknown /api routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Central error handler (never leaks raw stack traces to clients)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[Mindora API Error]', err);
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}

function syncIntoUser(
  database: MindoraDatabase,
  userId: string,
  payload: {
    memories: MemoryRecord[];
    intentions: IntentionRecord[];
    checkIns: CheckInEntry[];
  }
): void {
  const nowIso = new Date().toISOString();
  const insertInt = database.db.prepare(`
    INSERT OR IGNORE INTO intentions
      (user_id, id, title, target_window, created_at, status, what_actually_happened, what_changed, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertMem = database.db.prepare(`
    INSERT OR IGNORE INTO memories
      (user_id, id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertChk = database.db.prepare(`
    INSERT OR IGNORE INTO check_ins
      (user_id, id, intention_id, note, date, outcome_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  database.transaction(() => {
    for (const i of payload.intentions) {
      insertInt.run(
        userId,
        i.id,
        i.title,
        i.targetWindow || 'Ongoing',
        i.createdAt || nowIso.slice(0, 10),
        i.status || 'active',
        i.whatActuallyHappened || '',
        i.whatChanged || '',
        nowIso
      );
    }
    for (const m of payload.memories) {
      insertMem.run(
        userId,
        m.id,
        m.content,
        m.category || 'thought',
        m.createdAt || nowIso.slice(0, 10),
        JSON.stringify(Array.isArray(m.entities) ? m.entities : []),
        m.linkedIntentionId ?? null,
        m.correctedByUser ? 1 : 0,
        nowIso
      );
    }
    for (const c of payload.checkIns) {
      // Only insert check-ins whose intention exists for this user
      const hasParent = database.db
        .prepare('SELECT 1 FROM intentions WHERE user_id = ? AND id = ?')
        .get(userId, c.intentionId);
      if (hasParent) {
        insertChk.run(
          userId,
          c.id,
          c.intentionId,
          c.note,
          c.date || nowIso.slice(0, 10),
          c.outcomeType || 'progress',
          nowIso
        );
      }
    }
  });
}
