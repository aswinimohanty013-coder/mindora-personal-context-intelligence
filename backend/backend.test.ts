import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { createMindoraApp, normalizeVercelApiUrl } from './app.ts';
import {
  convertPlaceholdersToPg,
  DatabaseConfigurationError,
  MindoraDatabase,
  resolvePostgresConnectionString,
  resolveProjectRoot,
} from './db.ts';

interface StartedServer {
  baseUrl: string;
  db: MindoraDatabase;
  close: () => Promise<void>;
}

async function startTestServer(): Promise<StartedServer> {
  const db = new MindoraDatabase(':memory:');
  await db.ready();
  const app = createMindoraApp(db);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral port.');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    db,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.close();
    },
  };
}

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  const firstSegment = setCookieHeader.split(';')[0]?.trim() || '';
  return firstSegment;
}

test('health check, auth guards, registration, login, and logout lifecycle', async () => {
  const srv = await startTestServer();
  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; db: string };
    assert.equal(health.ok, true);
    assert.equal(health.db, 'sqlite-wal');
    assert.ok(healthRes.headers.get('x-response-time'));

    // 2. Protected routes reject unauthenticated calls
    for (const guardPath of [
      '/api/workspace',
      '/api/memories',
      '/api/house',
      '/api/ai/history',
      '/api/auth/sessions',
      '/api/auth/passkeys',
    ]) {
      const r = await fetch(`${srv.baseUrl}${guardPath}`);
      assert.equal(r.status, 401, `${guardPath} must require auth`);
    }

    const unauthSave = await fetch(`${srv.baseUrl}/api/memories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Unsaved guest thought', category: 'thought' }),
    });
    assert.equal(unauthSave.status, 401);

    const unauthMe = await fetch(`${srv.baseUrl}/api/auth/me`);
    assert.equal(unauthMe.status, 200);
    const unauthMeJson = (await unauthMe.json()) as { authenticated: boolean; user: unknown };
    assert.equal(unauthMeJson.authenticated, false);
    assert.equal(unauthMeJson.user, null);

    // 3. Reject short password
    const badReg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'clara@mindora.app', password: 'short', name: 'Clara' }),
    });
    assert.equal(badReg.status, 400);

    // 4. Register valid user
    const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'clara@mindora.app',
        password: 'CorrectHorseBattery99!',
        name: 'Clara Vance',
        remember: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie1 = extractCookie(regRes.headers.get('set-cookie'));
    assert.ok(cookie1.startsWith('mindora_sid='));
    const regBody = (await regRes.json()) as {
      user: { email: string; name: string };
      workspace: {
        memories: unknown[];
        intentions: unknown[];
        checkIns: unknown[];
        ledgerPins: unknown[];
      };
    };
    assert.equal(regBody.user.email, 'clara@mindora.app');
    assert.equal(regBody.user.name, 'Clara Vance');
    assert.equal(regBody.workspace.memories.length, 0);
    assert.equal(regBody.workspace.intentions.length, 0);
    assert.equal(regBody.workspace.checkIns.length, 0);
    assert.equal(regBody.workspace.ledgerPins.length, 0);

    // 5. Duplicate registration returns 409
    const dupRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'CLARA@mindora.app',
        password: 'CorrectHorseBattery99!',
      }),
    });
    assert.equal(dupRes.status, 409);

    // 6. Wrong password rejected
    const badLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identity: 'clara@mindora.app',
        password: 'WrongPassword123',
      }),
    });
    assert.equal(badLogin.status, 401);

    // 7. Valid login issues a fresh session cookie
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identity: 'clara@mindora.app',
        password: 'CorrectHorseBattery99!',
        remember: false,
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie2 = extractCookie(loginRes.headers.get('set-cookie'));
    assert.ok(cookie2.startsWith('mindora_sid='));
    assert.notEqual(cookie2, cookie1);

    // 8. /api/auth/me returns active user
    const meRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie2 },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { authenticated: boolean; user: { email: string } };
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.user.email, 'clara@mindora.app');

    // 9. Logout revokes session
    const logoutRes = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie2 },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutWs = await fetch(`${srv.baseUrl}/api/workspace`, {
      headers: { Cookie: cookie2 },
    });
    assert.equal(afterLogoutWs.status, 401);
  } finally {
    await srv.close();
  }
});

test('CRUD workspace persistence, atomic check-in updates, cross-user isolation, export, and AI query', async () => {
  const srv = await startTestServer();
  try {
    // Register User A with custom guest workspace seed
    const regA = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'usera@mindora.app',
        password: 'UserAPass1234!',
        name: 'User A',
        guestWorkspace: {
          memories: [
            {
              id: 'guest-mem-1',
              content: 'Exploring deep focus blocks for architecture design in Kyoto',
              category: 'thought',
              createdAt: '2026-04-01',
              entities: [{ id: 'ent-kyoto', label: 'Kyoto', kind: 'event' }],
              correctedByUser: false,
            },
          ],
          intentions: [
            {
              id: 'guest-int-1',
              title: 'Ship two focused milestones every morning',
              targetWindow: 'This quarter',
              createdAt: '2026-04-01',
              status: 'active',
              whatActuallyHappened: 'Off to a strong start.',
              whatChanged: 'Kept calendar clear until noon.',
            },
          ],
          checkIns: [],
        },
      }),
    });
    assert.equal(regA.status, 201);
    const cookieA = extractCookie(regA.headers.get('set-cookie'));
    const bodyA = (await regA.json()) as {
      workspace: { memories: Array<{ id: string }>; intentions: Array<{ id: string }> };
    };
    assert.equal(bodyA.workspace.memories[0]?.id, 'guest-mem-1');
    assert.equal(bodyA.workspace.intentions[0]?.id, 'guest-int-1');

    // Register User B
    const regB = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'userb@mindora.app',
        password: 'UserBPass1234!',
        name: 'User B',
      }),
    });
    assert.equal(regB.status, 201);
    const cookieB = extractCookie(regB.headers.get('set-cookie'));

    // User A creates a new memory
    const createMem = await fetch(`${srv.baseUrl}/api/memories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        content: 'Decision: keep Client Portal latency under 40ms with SQLite WAL.',
        category: 'decision',
      }),
    });
    assert.equal(createMem.status, 201);
    const createdMem = (await createMem.json()) as {
      memory: { id: string; category: string; content: string };
    };
    assert.equal(createdMem.memory.category, 'decision');

    // User B CANNOT edit or delete User A's memory
    const crossPatch = await fetch(`${srv.baseUrl}/api/memories/${createdMem.memory.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({ content: 'Tampered content attempt' }),
    });
    assert.equal(crossPatch.status, 404);

    const crossDelete = await fetch(`${srv.baseUrl}/api/memories/${createdMem.memory.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookieB },
    });
    assert.equal(crossDelete.status, 404);

    // User A edits their own memory
    const patchMem = await fetch(`${srv.baseUrl}/api/memories/${createdMem.memory.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ content: 'Decision updated: keep SQLite WAL latency below 25ms.' }),
    });
    assert.equal(patchMem.status, 200);
    const patched = (await patchMem.json()) as {
      memory: { correctedByUser: boolean; content: string };
    };
    assert.equal(patched.memory.correctedByUser, true);
    assert.match(patched.memory.content, /25ms/);

    // Atomic check-in contradiction tracking
    const chkRes = await fetch(`${srv.baseUrl}/api/checkins`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        intentionId: 'guest-int-1',
        note: 'Blocked and stalled on morning milestones because urgent reviews intervened.',
      }),
    });
    assert.equal(chkRes.status, 201);
    const chkBody = (await chkRes.json()) as {
      checkIn: { outcomeType: string };
      updatedIntention: { status: string; whatActuallyHappened: string };
    };
    assert.equal(chkBody.updatedIntention.status, 'stalled');
    assert.match(chkBody.updatedIntention.whatActuallyHappened, /Blocked and stalled/);

    // Ledger pin persistence
    const ledgerRes = await fetch(`${srv.baseUrl}/api/ledger`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        items: [
          {
            id: 'pin-1',
            folioId: 'folio-01',
            lens: 'Decisions',
            horizon: 'Quarter',
            frameStyle: 'Archival Linen',
            quantity: 2,
          },
        ],
      }),
    });
    assert.equal(ledgerRes.status, 200);

    // Weekly review & workspace export reflect DB state
    const reviewRes = await fetch(`${srv.baseUrl}/api/review/weekly`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(reviewRes.status, 200);
    const review = (await reviewRes.json()) as {
      unfinishedIntentions: unknown[];
      changingPriorities: string[];
      decisionsToReview: unknown[];
    };
    assert.ok(review.unfinishedIntentions.length >= 1);
    assert.ok(review.changingPriorities.length >= 1);
    assert.equal(review.decisionsToReview.length, 1);

    const exportRes = await fetch(`${srv.baseUrl}/api/workspace/export`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(exportRes.status, 200);
    const exported = JSON.parse(await exportRes.text()) as {
      ledgerPins: Array<{ folioId: string; quantity: number }>;
    };
    assert.equal(exported.ledgerPins[0]?.folioId, 'folio-01');
    assert.equal(exported.ledgerPins[0]?.quantity, 2);

    // Grounded AI query
    const aiRes = await fetch(`${srv.baseUrl}/api/ai/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ question: 'What did we decide about SQLite WAL latency?' }),
    });
    assert.equal(aiRes.status, 200);
    const aiJson = (await aiRes.json()) as {
      inferredObservation: string;
      rememberedFacts: string[];
      citations: Array<{ id: string }>;
      provider: string;
    };
    assert.ok(aiJson.inferredObservation.length > 0);
    assert.ok(aiJson.rememberedFacts.length > 0);
    assert.ok(aiJson.citations.some((c) => c.id === createdMem.memory.id));
    assert.ok(['local-context-engine', 'gemini-2.5-flash'].includes(aiJson.provider));

    // Delete memory
    const delMem = await fetch(`${srv.baseUrl}/api/memories/${createdMem.memory.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookieA },
    });
    assert.equal(delMem.status, 200);

    // Waitlist endpoint
    const wlRes = await fetch(`${srv.baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'early@mindora.app', primaryUse: 'Creative direction' }),
    });
    assert.equal(wlRes.status, 201);

    // Unknown /api route -> 404
    const notFoundRes = await fetch(`${srv.baseUrl}/api/unknown-route`);
    assert.equal(notFoundRes.status, 404);
  } finally {
    await srv.close();
  }
});

test('WebAuthn passkey registration, replay rejection, cryptographic login, and counter protection', async () => {
  const srv = await startTestServer();
  try {
    // Register user
    const reg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'passkey@mindora.app',
        password: 'StrongPassword987!',
        name: 'Keylight Holder',
      }),
    });
    assert.equal(reg.status, 201);
    const cookie = extractCookie(reg.headers.get('set-cookie'));

    // Generate P-256 EC keypair simulating hardware authenticator
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const spkiB64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
    const credentialId = crypto.randomBytes(24).toString('base64url');

    // Start registration ceremony
    const regOptRes = await fetch(`${srv.baseUrl}/api/auth/passkey/register/options`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: srv.baseUrl,
        Host: new URL(srv.baseUrl).host,
      },
    });
    assert.equal(regOptRes.status, 200);
    const regOpts = (await regOptRes.json()) as {
      challengeId: string;
      options: { challenge: string; rp: { id: string } };
    };

    const rpIdHash = crypto.createHash('sha256').update(regOpts.options.rp.id).digest();
    const makeAuthData = (counter: number): Buffer => {
      const buf = Buffer.alloc(37);
      rpIdHash.copy(buf, 0);
      buf[32] = 0x05; // UP | UV
      buf.writeUInt32BE(counter, 33);
      return buf;
    };

    const regClientDataB64 = Buffer.from(
      JSON.stringify({
        type: 'webauthn.create',
        challenge: regOpts.options.challenge,
        origin: srv.baseUrl,
      })
    ).toString('base64url');

    const regVerifyPayload = {
      challengeId: regOpts.challengeId,
      credentialId,
      clientDataJSON: regClientDataB64,
      authenticatorData: makeAuthData(1).toString('base64url'),
      publicKeySpki: spkiB64,
      transports: ['internal'],
      label: 'Test Security Key',
    };

    const regVerify = await fetch(`${srv.baseUrl}/api/auth/passkey/register/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: srv.baseUrl,
        Host: new URL(srv.baseUrl).host,
      },
      body: JSON.stringify(regVerifyPayload),
    });
    assert.equal(regVerify.status, 201);

    // Challenge replay must fail
    const replayReg = await fetch(`${srv.baseUrl}/api/auth/passkey/register/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: srv.baseUrl,
        Host: new URL(srv.baseUrl).host,
      },
      body: JSON.stringify(regVerifyPayload),
    });
    assert.equal(replayReg.status, 400);

    // Logout, then sign in cryptographically with passkey
    await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });

    const loginOptRes = await fetch(`${srv.baseUrl}/api/auth/passkey/login/options`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.baseUrl,
        Host: new URL(srv.baseUrl).host,
      },
      body: JSON.stringify({ email: 'passkey@mindora.app' }),
    });
    assert.equal(loginOptRes.status, 200);
    const loginOpts = (await loginOptRes.json()) as {
      challengeId: string;
      options: { challenge: string; allowCredentials: Array<{ id: string }> };
    };
    assert.equal(loginOpts.options.allowCredentials[0]?.id, credentialId);

    const assertClientDataRaw = Buffer.from(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: loginOpts.options.challenge,
        origin: srv.baseUrl,
      })
    );
    const assertAuthDataRaw = makeAuthData(2);
    const clientDataHash = crypto.createHash('sha256').update(assertClientDataRaw).digest();
    const signature = crypto
      .sign('sha256', Buffer.concat([assertAuthDataRaw, clientDataHash]), privateKey)
      .toString('base64url');

    const loginVerifyRes = await fetch(`${srv.baseUrl}/api/auth/passkey/login/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.baseUrl,
        Host: new URL(srv.baseUrl).host,
      },
      body: JSON.stringify({
        challengeId: loginOpts.challengeId,
        credentialId,
        clientDataJSON: assertClientDataRaw.toString('base64url'),
        authenticatorData: assertAuthDataRaw.toString('base64url'),
        signature,
        remember: true,
      }),
    });
    assert.equal(loginVerifyRes.status, 200);
    const loginJson = (await loginVerifyRes.json()) as {
      user: { email: string; passkeyCount: number };
    };
    assert.equal(loginJson.user.email, 'passkey@mindora.app');
    assert.equal(loginJson.user.passkeyCount, 1);

    // Cloned/replayed authenticator counter (counter <= 2) must be rejected
    const loginOptRes2 = await fetch(`${srv.baseUrl}/api/auth/passkey/login/options`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.baseUrl,
        Host: new URL(srv.baseUrl).host,
      },
      body: JSON.stringify({ email: 'passkey@mindora.app' }),
    });
    const loginOpts2 = (await loginOptRes2.json()) as {
      challengeId: string;
      options: { challenge: string };
    };
    const replayClientData = Buffer.from(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: loginOpts2.options.challenge,
        origin: srv.baseUrl,
      })
    );
    const staleCounterAuthData = makeAuthData(2);
    const staleSig = crypto
      .sign(
        'sha256',
        Buffer.concat([
          staleCounterAuthData,
          crypto.createHash('sha256').update(replayClientData).digest(),
        ]),
        privateKey
      )
      .toString('base64url');

    const replayVerify = await fetch(`${srv.baseUrl}/api/auth/passkey/login/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.baseUrl,
        Host: new URL(srv.baseUrl).host,
      },
      body: JSON.stringify({
        challengeId: loginOpts2.challengeId,
        credentialId,
        clientDataJSON: replayClientData.toString('base64url'),
        authenticatorData: staleCounterAuthData.toString('base64url'),
        signature: staleSig,
      }),
    });
    assert.equal(replayVerify.status, 401);

    // List and delete passkey
    const loginCookie = extractCookie(loginVerifyRes.headers.get('set-cookie'));
    const pkListRes = await fetch(`${srv.baseUrl}/api/auth/passkeys`, {
      headers: { Cookie: loginCookie },
    });
    assert.equal(pkListRes.status, 200);
    const pkList = (await pkListRes.json()) as { passkeys: Array<{ id: string; label: string }> };
    assert.equal(pkList.passkeys.length, 1);
    assert.equal(pkList.passkeys[0]?.label, 'Test Security Key');

    const delPk = await fetch(`${srv.baseUrl}/api/auth/passkeys/${pkList.passkeys[0]!.id}`, {
      method: 'DELETE',
      headers: { Cookie: loginCookie },
    });
    assert.equal(delPk.status, 200);
  } finally {
    await srv.close();
  }
});

test('CSRF origin guard, filtered memories, house growth API, profile rotation, session revocation, and account erasure', async () => {
  const srv = await startTestServer();
  try {
    // CSRF cross-origin block on unsafe POST
    const csrfBlocked = await fetch(`${srv.baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://malicious.example',
        Host: new URL(srv.baseUrl).host,
      },
      body: JSON.stringify({ email: 'victim@mindora.app' }),
    });
    assert.equal(csrfBlocked.status, 403);

    const reg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'architect@mindora.app',
        password: 'InitialPassword#1',
        name: 'Avery Architectural',
      }),
    });
    assert.equal(reg.status, 201);
    const cookie1 = extractCookie(reg.headers.get('set-cookie'));

    // Create sample memories & intention
    await fetch(`${srv.baseUrl}/api/memories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ content: 'Adopt SQLite WAL mode for local reliability.', category: 'decision' }),
    });
    await fetch(`${srv.baseUrl}/api/memories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ content: 'Sketch conservatory skylight before noon.', category: 'thought' }),
    });

    const filteredRes = await fetch(
      `${srv.baseUrl}/api/memories?category=decision&q=SQLite&limit=10`,
      { headers: { Cookie: cookie1 } }
    );
    assert.equal(filteredRes.status, 200);
    const filtered = (await filteredRes.json()) as { total: number; memories: Array<{ category: string }> };
    assert.equal(filtered.total, 1);
    assert.equal(filtered.memories[0]?.category, 'decision');

    const intRes = await fetch(`${srv.baseUrl}/api/intentions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ title: 'Publish Mindora Architecture Notes', targetWindow: 'May' }),
    });
    assert.equal(intRes.status, 201);
    const intObj = (await intRes.json()) as { intention: { id: string } };

    const patchInt = await fetch(`${srv.baseUrl}/api/intentions/${intObj.intention.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ title: 'Publish Final Mindora Notes', status: 'completed' }),
    });
    assert.equal(patchInt.status, 200);
    const patchedInt = (await patchInt.json()) as { intention: { title: string; status: string } };
    assert.equal(patchedInt.intention.title, 'Publish Final Mindora Notes');
    assert.equal(patchedInt.intention.status, 'completed');

    // House API + AI history
    const houseRes = await fetch(`${srv.baseUrl}/api/house`, { headers: { Cookie: cookie1 } });
    assert.equal(houseRes.status, 200);
    const house = (await houseRes.json()) as { litRooms: number; rooms: unknown[] };
    assert.equal(house.litRooms, 3);
    assert.equal(house.rooms.length, 33);

    await fetch(`${srv.baseUrl}/api/ai/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ question: 'Why SQLite WAL?' }),
    });
    const histRes = await fetch(`${srv.baseUrl}/api/ai/history`, { headers: { Cookie: cookie1 } });
    assert.equal(histRes.status, 200);
    const hist = (await histRes.json()) as { history: Array<{ question: string }> };
    assert.equal(hist.history[0]?.question, 'Why SQLite WAL?');

    // Delete intention atomically
    const delInt = await fetch(`${srv.baseUrl}/api/intentions/${intObj.intention.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie1 },
    });
    assert.equal(delInt.status, 200);

    // Seed samples then reset cleanly empty
    const seedRes = await fetch(`${srv.baseUrl}/api/workspace/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ seedSamples: true }),
    });
    assert.equal(seedRes.status, 200);
    const seeded = (await seedRes.json()) as { memories: unknown[] };
    assert.ok(seeded.memories.length >= 4);

    const clearRes = await fetch(`${srv.baseUrl}/api/workspace/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ seedSamples: false }),
    });
    const cleared = (await clearRes.json()) as { memories: unknown[] };
    assert.equal(cleared.memories.length, 0);

    // Update profile & password (rotates session)
    const profRes = await fetch(`${srv.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({
        name: 'Avery Updated',
        currentPassword: 'InitialPassword#1',
        newPassword: 'UpdatedPassword#2',
      }),
    });
    assert.equal(profRes.status, 200);
    const cookie2 = extractCookie(profRes.headers.get('set-cookie'));
    assert.ok(cookie2 && cookie2 !== cookie1);

    // Old session revoked
    const oldCheck = await fetch(`${srv.baseUrl}/api/workspace`, { headers: { Cookie: cookie1 } });
    assert.equal(oldCheck.status, 401);

    // Active sessions list & account erasure
    const sessRes = await fetch(`${srv.baseUrl}/api/auth/sessions`, { headers: { Cookie: cookie2 } });
    assert.equal(sessRes.status, 200);
    const sess = (await sessRes.json()) as { sessions: Array<{ current: boolean }> };
    assert.equal(sess.sessions.length, 1);
    assert.equal(sess.sessions[0]?.current, true);

    const delAcct = await fetch(`${srv.baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Cookie: cookie2 },
      body: JSON.stringify({ password: 'UpdatedPassword#2' }),
    });
    assert.equal(delAcct.status, 200);

    const afterErase = await fetch(`${srv.baseUrl}/api/workspace`, { headers: { Cookie: cookie2 } });
    assert.equal(afterErase.status, 401);
  } finally {
    await srv.close();
  }
});

test('convertPlaceholdersToPg translates SQLite placeholders safely and ignores literals', () => {
  const sql = `SELECT * FROM users WHERE email = ? AND note = 'why?' AND id = ?`;
  assert.equal(
    convertPlaceholdersToPg(sql),
    `SELECT * FROM users WHERE email = $1 AND note = 'why?' AND id = $2`
  );
});

test('promoting a goal memory to an intention persists linkedIntentionId in database', async () => {
  const srv = await startTestServer();
  try {
    const reg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'promote@mindora.app',
        password: 'PromotePassword123!',
        name: 'Goal Promoter',
      }),
    });
    assert.equal(reg.status, 201);
    const cookie = extractCookie(reg.headers.get('set-cookie'));

    const memRes = await fetch(`${srv.baseUrl}/api/memories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        content: 'Ship PostgreSQL dual-engine support before Friday.',
        category: 'goal',
      }),
    });
    assert.equal(memRes.status, 201);
    const memBody = (await memRes.json()) as { memory: { id: string } };

    const intRes = await fetch(`${srv.baseUrl}/api/intentions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Ship PostgreSQL dual-engine support before Friday.',
        targetWindow: 'Next 30 days',
        linkedMemoryId: memBody.memory.id,
      }),
    });
    assert.equal(intRes.status, 201);
    const intBody = (await intRes.json()) as { intention: { id: string } };

    const wsRes = await fetch(`${srv.baseUrl}/api/workspace`, {
      headers: { Cookie: cookie },
    });
    assert.equal(wsRes.status, 200);
    const ws = (await wsRes.json()) as {
      memories: Array<{ id: string; linkedIntentionId?: string }>;
    };
    const stored = ws.memories.find((m) => m.id === memBody.memory.id);
    assert.equal(stored?.linkedIntentionId, intBody.intention.id);
  } finally {
    await srv.close();
  }
});

test('serverless helpers: resolveProjectRoot, normalizeVercelApiUrl, and Postgres env resolution', () => {
  const root = resolveProjectRoot();
  assert.ok(typeof root === 'string' && root.length > 0);

  assert.equal(normalizeVercelApiUrl('/api/auth/login'), '/api/auth/login');
  assert.equal(normalizeVercelApiUrl('/api?__mindora_path=auth/login'), '/api/auth/login');
  assert.equal(
    normalizeVercelApiUrl('/api/index?__mindora_path=auth/register&remember=1'),
    '/api/auth/register?remember=1'
  );
  assert.equal(
    normalizeVercelApiUrl('/api/memories?__mindora_path=memories&category=goal&q=test'),
    '/api/memories?category=goal&q=test'
  );
  assert.equal(normalizeVercelApiUrl('/api'), '/api');

  const prevDbUrl = process.env.DATABASE_URL;
  const prevPgUrl = process.env.POSTGRES_URL;
  try {
    process.env.DATABASE_URL = 'MY_PLACEHOLDER_VALUE';
    process.env.POSTGRES_URL = 'postgresql://user:pass@db.example:5432/mindora?sslmode=require';
    assert.equal(
      resolvePostgresConnectionString(),
      'postgresql://user:pass@db.example:5432/mindora?sslmode=require'
    );
  } finally {
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevPgUrl === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = prevPgUrl;
  }
});

test('database failure degrades gracefully on /api/health (503) and surfaces clear 503 on auth instead of module crash', async () => {
  // Invalid postgresql connection string must NOT throw synchronously or crash process in constructor
  const brokenDb = new MindoraDatabase({ connectionString: 'invalid-pg-url' });
  const app = createMindoraApp(brokenDb);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const apiRoot = await fetch(`${baseUrl}/api`);
    assert.equal(apiRoot.status, 200);
    const rootJson = (await apiRoot.json()) as { ok: boolean; service: string };
    assert.equal(rootJson.ok, true);
    assert.equal(rootJson.service, 'mindora-api');

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 503);
    const healthJson = (await healthRes.json()) as { ok: boolean; error?: string };
    assert.equal(healthJson.ok, false);
    assert.ok(healthJson.error && healthJson.error.includes('postgresql://'));

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: 'clara@mindora.app', password: 'Password123!' }),
    });
    assert.equal(loginRes.status, 503);
    const loginJson = (await loginRes.json()) as { error: string };
    assert.ok(loginJson.error.includes('postgresql://'));
    assert.ok(new DatabaseConfigurationError('test').statusCode === 503);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await brokenDb.close();
  }
});
