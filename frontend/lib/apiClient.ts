import type { GroundedAiResponse } from '../../backend/aiService';
import type {
  CheckInEntry,
  IntentionRecord,
  IntentionStatus,
  MemoryCategory,
  MemoryRecord,
  WeeklyReviewSummary,
} from '../types/mindora';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  passkeyCount: number;
}

export interface SerializedLedgerPin {
  id: string;
  folioId: string;
  lens: string;
  horizon: string;
  frameStyle: string;
  quantity: number;
}

export interface EnrolledPasskey {
  id: string;
  label: string;
  counter: number;
  transports: string[];
  createdAt: string;
}

export interface ServerWorkspacePayload {
  memories: MemoryRecord[];
  intentions: IntentionRecord[];
  checkIns: CheckInEntry[];
  ledgerPins: SerializedLedgerPin[];
  houseExpansion?: {
    totalRecords: number;
    userAddedCount: number;
    litRooms: number;
    wingLevel: number;
    stageName: string;
    growthFraction: number;
  };
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

function getConfiguredApiBase(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const raw = env?.VITE_API_BASE_URL || env?.VITE_API_URL || '';
  return raw.trim().replace(/\/+$/, '');
}

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getConfiguredApiBase();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const targetUrl = buildApiUrl(url);
  try {
    const res = await fetch(targetUrl, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    const text = await res.text();
    let parsed: Record<string, unknown> | undefined;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
    } catch {
      parsed = undefined;
    }

    if (!res.ok) {
      const apiError = typeof parsed?.error === 'string' ? parsed.error : '';
      let fallbackError = `Request failed with status ${res.status}.`;
      if (res.status === 404 && !apiError) {
        fallbackError =
          'Backend API endpoint not found (404). Make sure the Mindora server is running and serving /api routes.';
      } else if (res.status >= 500 && !apiError) {
        fallbackError =
          'Backend service is unavailable. Please verify the API deployment and database connection, then try again.';
      }
      return {
        ok: false,
        status: res.status,
        error: apiError || fallbackError,
      };
    }

    if (res.status !== 204 && text && !parsed) {
      return {
        ok: false,
        status: res.status,
        error:
          'Backend API returned an unexpected non-JSON response. Ensure /api routes reach the Mindora backend.',
      };
    }

    return {
      ok: true,
      status: res.status,
      data: parsed as T,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error:
        err instanceof Error
          ? err.message
          : 'Backend unreachable. Using local offline state.',
    };
  }
}

function base64UrlToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buf = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) {
    view[i] = raw.charCodeAt(i);
  }
  return view;
}

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const mindoraApi = {
  getHealth() {
    return requestJson<{
      ok: boolean;
      db: string;
      persistent?: boolean;
      aiConfigured: boolean;
      timestamp: string;
      error?: string;
    }>('/api/health', { method: 'GET' });
  },

  getSessionMe() {
    return requestJson<{ authenticated: boolean; user: AuthUser | null }>('/api/auth/me', {
      method: 'GET',
    });
  },

  register(params: {
    email: string;
    password: string;
    name?: string;
    remember?: boolean;
    guestWorkspace?: {
      memories: MemoryRecord[];
      intentions: IntentionRecord[];
      checkIns: CheckInEntry[];
    };
  }) {
    return requestJson<{ user: AuthUser; workspace: ServerWorkspacePayload }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(params),
      }
    );
  },

  login(params: { identity: string; password: string; remember?: boolean }) {
    return requestJson<{ user: AuthUser; workspace: ServerWorkspacePayload }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(params),
      }
    );
  },

  logout() {
    return requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    });
  },

  getWorkspace() {
    return requestJson<ServerWorkspacePayload>('/api/workspace', { method: 'GET' });
  },

  syncWorkspace(payload: {
    memories: MemoryRecord[];
    intentions: IntentionRecord[];
    checkIns: CheckInEntry[];
  }) {
    return requestJson<ServerWorkspacePayload>('/api/workspace/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resetWorkspace(seedSamples = false) {
    return requestJson<ServerWorkspacePayload>('/api/workspace/reset', {
      method: 'POST',
      body: JSON.stringify({ seedSamples }),
    });
  },

  getMemories(params?: { category?: string; q?: string; limit?: number; offset?: number }) {
    const sp = new URLSearchParams();
    if (params?.category) sp.set('category', params.category);
    if (params?.q) sp.set('q', params.q);
    if (params?.limit !== undefined) sp.set('limit', String(params.limit));
    if (params?.offset !== undefined) sp.set('offset', String(params.offset));
    const qs = sp.toString();
    return requestJson<{
      total: number;
      limit: number;
      offset: number;
      memories: MemoryRecord[];
    }>(`/api/memories${qs ? `?${qs}` : ''}`, { method: 'GET' });
  },

  getPasskeys() {
    return requestJson<{ passkeys: EnrolledPasskey[] }>('/api/auth/passkeys', {
      method: 'GET',
    });
  },

  deletePasskey(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/auth/passkeys/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  },

  getHouseState() {
    return requestJson<Record<string, unknown>>('/api/house', { method: 'GET' });
  },

  getAiHistory() {
    return requestJson<{
      history: Array<{
        id: string;
        question: string;
        provider: string;
        citedIds: string[];
        createdAt: string;
      }>;
    }>('/api/ai/history', { method: 'GET' });
  },

  createMemory(content: string, category: MemoryCategory) {
    return requestJson<{ memory: MemoryRecord }>('/api/memories', {
      method: 'POST',
      body: JSON.stringify({ content, category }),
    });
  },

  updateMemory(id: string, update: string | { content?: string; linkedIntentionId?: string | null }) {
    const body = typeof update === 'string' ? { content: update } : update;
    return requestJson<{ memory: MemoryRecord }>(`/api/memories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  deleteMemory(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/memories/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  },

  createIntention(title: string, targetWindow: string, linkedMemoryId?: string) {
    return requestJson<{ intention: IntentionRecord }>('/api/intentions', {
      method: 'POST',
      body: JSON.stringify({ title, targetWindow, linkedMemoryId }),
    });
  },

  updateIntentionStatus(id: string, status: IntentionStatus) {
    return requestJson<{ intention: IntentionRecord }>(
      `/api/intentions/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  },

  deleteIntention(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/intentions/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  },

  createCheckIn(intentionId: string, note: string) {
    return requestJson<{
      checkIn: CheckInEntry;
      tensionSummary: string;
      updatedIntention: IntentionRecord;
    }>('/api/checkins', {
      method: 'POST',
      body: JSON.stringify({ intentionId, note }),
    });
  },

  getWeeklyReview() {
    return requestJson<WeeklyReviewSummary>('/api/review/weekly', { method: 'GET' });
  },

  saveLedger(items: SerializedLedgerPin[]) {
    return requestJson<{ saved: number }>('/api/ledger', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
  },

  queryAi(question: string, memories?: MemoryRecord[], intentions?: IntentionRecord[]) {
    return requestJson<GroundedAiResponse>('/api/ai/query', {
      method: 'POST',
      body: JSON.stringify({ question, memories, intentions }),
    });
  },

  submitWaitlist(email: string, primaryUse?: string) {
    return requestJson<{
      reserved: boolean;
      email: string;
      primaryUse: string;
      submittedAt: string;
    }>('/api/waitlist', {
      method: 'POST',
      body: JSON.stringify({ email, primaryUse }),
    });
  },

  async registerPasskey(label = 'Mindora Passkey'): Promise<ApiResult<{ verified: boolean; label: string }>> {
    if (typeof window === 'undefined' || !('PublicKeyCredential' in window) || !navigator.credentials) {
      return {
        ok: false,
        status: 0,
        error: 'WebAuthn passkeys are not supported in this browser context.',
      };
    }

    const optRes = await requestJson<{
      challengeId: string;
      options: {
        challenge: string;
        rp: { name: string; id: string };
        user: { id: string; name: string; displayName: string };
        pubKeyCredParams: PublicKeyCredentialParameters[];
        timeout: number;
        attestation: AttestationConveyancePreference;
        excludeCredentials: Array<{ id: string; type: 'public-key' }>;
        authenticatorSelection: AuthenticatorSelectionCriteria;
      };
    }>('/api/auth/passkey/register/options', { method: 'POST' });

    if (!optRes.ok || !optRes.data) {
      return { ok: false, status: optRes.status, error: optRes.error || 'Could not start passkey setup.' };
    }

    try {
      const { challengeId, options } = optRes.data;
      const publicKeyOptions: PublicKeyCredentialCreationOptions = {
        challenge: base64UrlToUint8Array(options.challenge),
        rp: options.rp,
        user: {
          ...options.user,
          id: base64UrlToUint8Array(options.user.id),
        },
        pubKeyCredParams: options.pubKeyCredParams,
        timeout: options.timeout,
        attestation: options.attestation,
        excludeCredentials: options.excludeCredentials.map((c) => ({
          id: base64UrlToUint8Array(c.id),
          type: 'public-key',
        })),
        authenticatorSelection: options.authenticatorSelection,
      };

      const credential = (await navigator.credentials.create({
        publicKey: publicKeyOptions,
      })) as PublicKeyCredential | null;

      if (!credential) {
        return { ok: false, status: 0, error: 'Passkey creation was cancelled.' };
      }

      const response = credential.response as AuthenticatorAttestationResponse;
      const spkiBuffer =
        typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
      const authData =
        typeof response.getAuthenticatorData === 'function'
          ? response.getAuthenticatorData()
          : null;

      if (!spkiBuffer || !authData) {
        return {
          ok: false,
          status: 0,
          error: 'Browser did not expose SPKI public key or authenticator data for verification.',
        };
      }

      const transports =
        typeof response.getTransports === 'function' ? response.getTransports() : ['internal'];

      return requestJson<{ verified: boolean; label: string }>(
        '/api/auth/passkey/register/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            challengeId,
            credentialId: credential.id,
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            authenticatorData: bufferToBase64Url(authData),
            publicKeySpki: bufferToBase64Url(spkiBuffer),
            transports,
            label,
          }),
        }
      );
    } catch (err) {
      return {
        ok: false,
        status: 0,
        error: err instanceof Error ? err.message : 'Passkey registration cancelled or failed.',
      };
    }
  },

  async loginWithPasskey(
    email?: string,
    remember = true
  ): Promise<ApiResult<{ user: AuthUser; workspace: ServerWorkspacePayload }>> {
    if (typeof window === 'undefined' || !('PublicKeyCredential' in window) || !navigator.credentials) {
      return {
        ok: false,
        status: 0,
        error: 'WebAuthn passkeys are not available on this device/origin.',
      };
    }

    const optRes = await requestJson<{
      challengeId: string;
      options: {
        challenge: string;
        rpId: string;
        timeout: number;
        userVerification: UserVerificationRequirement;
        allowCredentials: Array<{ id: string; type: 'public-key'; transports?: AuthenticatorTransport[] }>;
      };
    }>('/api/auth/passkey/login/options', {
      method: 'POST',
      body: JSON.stringify({ email: email?.trim() || undefined }),
    });

    if (!optRes.ok || !optRes.data) {
      return {
        ok: false,
        status: optRes.status,
        error: optRes.error || 'Could not initiate passkey challenge.',
      };
    }

    try {
      const { challengeId, options } = optRes.data;
      const publicKey: PublicKeyCredentialRequestOptions = {
        challenge: base64UrlToUint8Array(options.challenge),
        rpId: options.rpId,
        timeout: options.timeout,
        userVerification: options.userVerification,
        allowCredentials: options.allowCredentials.map((c) => ({
          id: base64UrlToUint8Array(c.id),
          type: 'public-key',
          transports: c.transports,
        })),
      };

      const assertion = (await navigator.credentials.get({
        publicKey,
      })) as PublicKeyCredential | null;

      if (!assertion) {
        return { ok: false, status: 0, error: 'Passkey sign-in cancelled.' };
      }

      const response = assertion.response as AuthenticatorAssertionResponse;

      return requestJson<{ user: AuthUser; workspace: ServerWorkspacePayload }>(
        '/api/auth/passkey/login/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            challengeId,
            credentialId: assertion.id,
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            authenticatorData: bufferToBase64Url(response.authenticatorData),
            signature: bufferToBase64Url(response.signature),
            remember,
          }),
        }
      );
    } catch (err) {
      return {
        ok: false,
        status: 0,
        error: err instanceof Error ? err.message : 'Passkey assertion failed or cancelled.',
      };
    }
  },
};
