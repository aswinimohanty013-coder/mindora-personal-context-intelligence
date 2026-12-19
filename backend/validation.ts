import { validateWaitlistEmail } from '../frontend/lib/contextEngine.ts';
import type {
  CheckInEntry,
  IntentionRecord,
  IntentionStatus,
  MemoryCategory,
  MemoryRecord,
} from '../frontend/types/mindora.ts';

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const MEMORY_CATEGORIES = new Set<MemoryCategory>([
  'thought',
  'goal',
  'decision',
  'experience',
]);

const INTENTION_STATUSES = new Set<IntentionStatus>([
  'active',
  'stalled',
  'shifted',
  'completed',
]);

export function validateEmailInput(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Email address is required.' };
  }
  const normalized = raw.trim().toLowerCase();
  if (!validateWaitlistEmail(normalized)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  return { ok: true, value: normalized };
}

export function validatePasswordInput(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Password is required.' };
  }
  if (raw.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (raw.length > 128) {
    return { ok: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { ok: true, value: raw };
}

export function validateNameInput(raw: unknown, fallback = 'Mindora Member'): ValidationResult<string> {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: fallback };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Name must be a string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: fallback };
  if (trimmed.length > 80) {
    return { ok: false, error: 'Display name must be 80 characters or fewer.' };
  }
  return { ok: true, value: trimmed };
}

export function validateMemoryCreate(raw: unknown): ValidationResult<{
  content: string;
  category: MemoryCategory;
}> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.content !== 'string' || obj.content.trim().length < 5) {
    return {
      ok: false,
      error: 'Memory content must be at least 5 characters.',
    };
  }
  if (obj.content.trim().length > 2000) {
    return { ok: false, error: 'Memory content must be 2000 characters or fewer.' };
  }
  const cat = obj.category as MemoryCategory;
  if (!MEMORY_CATEGORIES.has(cat)) {
    return { ok: false, error: 'Invalid memory category.' };
  }
  return { ok: true, value: { content: obj.content.trim(), category: cat } };
}

export function validateMemoryPatch(raw: unknown): ValidationResult<{
  content?: string;
  linkedIntentionId?: string | null;
}> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const obj = raw as Record<string, unknown>;
  const out: { content?: string; linkedIntentionId?: string | null } = {};

  if (obj.content !== undefined) {
    if (typeof obj.content !== 'string' || obj.content.trim().length < 3) {
      return { ok: false, error: 'Memory content must be at least 3 characters.' };
    }
    if (obj.content.trim().length > 2000) {
      return { ok: false, error: 'Memory content must be 2000 characters or fewer.' };
    }
    out.content = obj.content.trim();
  }

  if (obj.linkedIntentionId !== undefined) {
    if (obj.linkedIntentionId === null || obj.linkedIntentionId === '') {
      out.linkedIntentionId = null;
    } else if (typeof obj.linkedIntentionId === 'string') {
      out.linkedIntentionId = obj.linkedIntentionId.trim().slice(0, 120);
    } else {
      return { ok: false, error: 'linkedIntentionId must be a string or null.' };
    }
  }

  if (out.content === undefined && out.linkedIntentionId === undefined) {
    return { ok: false, error: 'Provide content or linkedIntentionId to update.' };
  }

  return { ok: true, value: out };
}

export function validateIntentionCreate(raw: unknown): ValidationResult<{
  title: string;
  targetWindow: string;
  linkedMemoryId?: string;
}> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.title !== 'string' || obj.title.trim().length < 5) {
    return { ok: false, error: 'Intention title must be at least 5 characters.' };
  }
  if (obj.title.trim().length > 300) {
    return { ok: false, error: 'Intention title must be 300 characters or fewer.' };
  }
  const targetWindow =
    typeof obj.targetWindow === 'string' && obj.targetWindow.trim()
      ? obj.targetWindow.trim().slice(0, 80)
      : 'Ongoing';
  const linkedMemoryId =
    typeof obj.linkedMemoryId === 'string' && obj.linkedMemoryId.trim()
      ? obj.linkedMemoryId.trim().slice(0, 120)
      : undefined;
  return { ok: true, value: { title: obj.title.trim(), targetWindow, linkedMemoryId } };
}

export function validateIntentionPatch(raw: unknown): ValidationResult<{
  status?: IntentionStatus;
  title?: string;
  targetWindow?: string;
}> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const obj = raw as Record<string, unknown>;
  const out: {
    status?: IntentionStatus;
    title?: string;
    targetWindow?: string;
  } = {};

  if (obj.status !== undefined) {
    const status = obj.status as IntentionStatus;
    if (!INTENTION_STATUSES.has(status)) {
      return { ok: false, error: 'Invalid intention status.' };
    }
    out.status = status;
  }

  if (obj.title !== undefined) {
    if (typeof obj.title !== 'string' || obj.title.trim().length < 5 || obj.title.trim().length > 300) {
      return { ok: false, error: 'Intention title must be 5 to 300 characters.' };
    }
    out.title = obj.title.trim();
  }

  if (obj.targetWindow !== undefined) {
    if (typeof obj.targetWindow !== 'string' || !obj.targetWindow.trim()) {
      return { ok: false, error: 'Target window cannot be empty.' };
    }
    out.targetWindow = obj.targetWindow.trim().slice(0, 80);
  }

  if (!out.status && !out.title && !out.targetWindow) {
    return { ok: false, error: 'Provide status, title, or targetWindow to update.' };
  }

  return { ok: true, value: out };
}

export function validateProfilePatch(raw: unknown): ValidationResult<{
  name?: string;
  currentPassword?: string;
  newPassword?: string;
}> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const obj = raw as Record<string, unknown>;
  const out: {
    name?: string;
    currentPassword?: string;
    newPassword?: string;
  } = {};

  if (obj.name !== undefined) {
    if (typeof obj.name !== 'string' || !obj.name.trim() || obj.name.trim().length > 80) {
      return { ok: false, error: 'Display name must be between 1 and 80 characters.' };
    }
    out.name = obj.name.trim();
  }

  if (obj.newPassword !== undefined) {
    const pw = validatePasswordInput(obj.newPassword);
    if (!pw.ok) return { ok: false, error: pw.error };
    if (typeof obj.currentPassword !== 'string' || !obj.currentPassword) {
      return { ok: false, error: 'Current password is required to set a new password.' };
    }
    out.currentPassword = obj.currentPassword;
    out.newPassword = pw.value;
  }

  if (!out.name && !out.newPassword) {
    return { ok: false, error: 'No profile fields provided to update.' };
  }

  return { ok: true, value: out };
}

export function validateCheckInCreate(raw: unknown): ValidationResult<{
  intentionId: string;
  note: string;
}> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.intentionId !== 'string' || !obj.intentionId.trim()) {
    return { ok: false, error: 'A valid intentionId is required.' };
  }
  if (typeof obj.note !== 'string' || obj.note.trim().length < 4) {
    return { ok: false, error: 'Check-in note must be at least 4 characters.' };
  }
  if (obj.note.trim().length > 2000) {
    return { ok: false, error: 'Check-in note must be 2000 characters or fewer.' };
  }
  return {
    ok: true,
    value: { intentionId: obj.intentionId.trim(), note: obj.note.trim() },
  };
}

export function validateAiQueryInput(raw: unknown): ValidationResult<{
  question: string;
  memories?: MemoryRecord[];
  intentions?: IntentionRecord[];
}> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.question !== 'string' || obj.question.trim().length < 3) {
    return { ok: false, error: 'Question must be at least 3 characters.' };
  }
  if (obj.question.trim().length > 600) {
    return { ok: false, error: 'Question must be 600 characters or fewer.' };
  }
  const memories = Array.isArray(obj.memories)
    ? (obj.memories.slice(0, 60) as MemoryRecord[])
    : undefined;
  const intentions = Array.isArray(obj.intentions)
    ? (obj.intentions.slice(0, 40) as IntentionRecord[])
    : undefined;
  return {
    ok: true,
    value: { question: obj.question.trim(), memories, intentions },
  };
}

export interface ValidLedgerPinInput {
  id: string;
  folioId: string;
  lens: string;
  horizon: string;
  frameStyle: string;
  quantity: number;
}

export function validateLedgerPinsInput(
  raw: unknown
): ValidationResult<ValidLedgerPinInput[]> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items)) {
    return { ok: false, error: 'items must be an array.' };
  }
  const clean: ValidLedgerPinInput[] = [];
  for (const rawItem of obj.items.slice(0, 50)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const r = rawItem as Record<string, unknown>;
    const folioId = typeof r.folioId === 'string' ? r.folioId.trim() : '';
    const lens = typeof r.lens === 'string' ? r.lens.trim() : 'Remembered Facts';
    const horizon = typeof r.horizon === 'string' ? r.horizon.trim() : '30 Days';
    const frameStyle = typeof r.frameStyle === 'string' ? r.frameStyle.trim() : 'Brass Mat';
    const qtyNum = typeof r.quantity === 'number' ? Math.round(r.quantity) : 1;
    if (!folioId) continue;
    clean.push({
      id: `${folioId}::${lens}::${horizon}`.slice(0, 140),
      folioId: folioId.slice(0, 80),
      lens: lens.slice(0, 60),
      horizon: horizon.slice(0, 60),
      frameStyle: frameStyle.slice(0, 60),
      quantity: Math.max(1, Math.min(9, qtyNum)),
    });
  }
  return { ok: true, value: clean };
}

export function validateWorkspaceSyncInput(raw: unknown): ValidationResult<{
  memories: MemoryRecord[];
  intentions: IntentionRecord[];
  checkIns: CheckInEntry[];
}> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid workspace payload.' };
  }
  const obj = raw as Record<string, unknown>;
  const memories = Array.isArray(obj.memories)
    ? (obj.memories.filter(
        (m) =>
          m &&
          typeof m === 'object' &&
          typeof (m as Record<string, unknown>).id === 'string' &&
          typeof (m as Record<string, unknown>).content === 'string'
      ).slice(0, 100) as MemoryRecord[])
    : [];
  const intentions = Array.isArray(obj.intentions)
    ? (obj.intentions.filter(
        (i) =>
          i &&
          typeof i === 'object' &&
          typeof (i as Record<string, unknown>).id === 'string' &&
          typeof (i as Record<string, unknown>).title === 'string'
      ).slice(0, 60) as IntentionRecord[])
    : [];
  const checkIns = Array.isArray(obj.checkIns)
    ? (obj.checkIns.filter(
        (c) =>
          c &&
          typeof c === 'object' &&
          typeof (c as Record<string, unknown>).id === 'string' &&
          typeof (c as Record<string, unknown>).note === 'string'
      ).slice(0, 100) as CheckInEntry[])
    : [];

  return { ok: true, value: { memories, intentions, checkIns } };
}
