import crypto from 'node:crypto';
import type { Request } from 'express';

export function resolveRpIdAndOrigin(req: Request): { rpId: string; origin: string } {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const hostHeader =
    forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host : 'localhost:3000');

  if (originHeader) {
    try {
      const parsedOrigin = new URL(originHeader);
      return {
        rpId: parsedOrigin.hostname || hostHeader.split(':')[0] || 'localhost',
        origin: parsedOrigin.origin,
      };
    } catch {
      // Fall through to host-derived origin
    }
  }

  const rpId = hostHeader.split(':')[0] || 'localhost';
  const proto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : req.secure
        ? 'https'
        : 'http';
  return { rpId, origin: `${proto}://${hostHeader}` };
}

export function generatePasskeyChallenge(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function decodeBase64Url(str: string): Buffer {
  return Buffer.from(str, 'base64url');
}

function timingSafeEqualsStr(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export function parseAuthData(authDataB64: string): {
  rpIdHash: Buffer;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  counter: number;
  raw: Buffer;
} | null {
  try {
    const raw = decodeBase64Url(authDataB64);
    if (raw.length < 37) return null;
    const rpIdHash = raw.subarray(0, 32);
    const flags = raw[32];
    const counter = raw.readUInt32BE(33);
    return {
      rpIdHash,
      flags,
      userPresent: (flags & 0x01) !== 0,
      userVerified: (flags & 0x04) !== 0,
      counter,
      raw,
    };
  } catch {
    return null;
  }
}

export function verifyClientDataAndRp(params: {
  clientDataJSONB64: string;
  expectedType: 'webauthn.create' | 'webauthn.get';
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
  rpIdHash: Buffer;
}): { ok: true; clientDataHash: Buffer } | { ok: false; error: string } {
  try {
    const clientDataRaw = decodeBase64Url(params.clientDataJSONB64);
    const clientData = JSON.parse(clientDataRaw.toString('utf8')) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };

    if (clientData.type !== params.expectedType) {
      return { ok: false, error: 'Invalid WebAuthn ceremony type.' };
    }
    if (!clientData.challenge || !timingSafeEqualsStr(clientData.challenge, params.expectedChallenge)) {
      return { ok: false, error: 'Passkey challenge mismatch or expired.' };
    }
    if (!clientData.origin) {
      return { ok: false, error: 'Missing clientData origin.' };
    }

    // Allow exact origin match or localhost alias alignment
    const parsedClientOrigin = new URL(clientData.origin);
    const parsedExpectedOrigin = new URL(params.expectedOrigin);
    if (parsedClientOrigin.origin !== parsedExpectedOrigin.origin) {
      return { ok: false, error: 'WebAuthn origin mismatch.' };
    }

    const expectedRpHash = crypto
      .createHash('sha256')
      .update(params.expectedRpId)
      .digest();
    if (!crypto.timingSafeEqual(params.rpIdHash, expectedRpHash)) {
      return { ok: false, error: 'WebAuthn RP ID mismatch.' };
    }

    const clientDataHash = crypto.createHash('sha256').update(clientDataRaw).digest();
    return { ok: true, clientDataHash };
  } catch {
    return { ok: false, error: 'Malformed WebAuthn clientDataJSON.' };
  }
}

export function verifyPasskeySignature(params: {
  publicKeySpkiB64: string;
  authenticatorDataRaw: Buffer;
  clientDataHash: Buffer;
  signatureB64: string;
}): boolean {
  try {
    const spkiBuf = decodeBase64Url(params.publicKeySpkiB64);
    const keyObj = crypto.createPublicKey({
      key: spkiBuf,
      format: 'der',
      type: 'spki',
    });
    const signedData = Buffer.concat([params.authenticatorDataRaw, params.clientDataHash]);
    const signature = decodeBase64Url(params.signatureB64);
    return crypto.verify('sha256', signedData, keyObj, signature);
  } catch {
    return false;
  }
}
