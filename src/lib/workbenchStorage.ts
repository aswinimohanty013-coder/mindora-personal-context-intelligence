import {
  INITIAL_CHECKINS,
  INITIAL_INTENTIONS,
  INITIAL_MEMORIES,
} from '../data/mindoraBlueprint';
import {
  CheckInEntry,
  IntentionRecord,
  IntentionStatus,
  MemoryCategory,
  MemoryRecord,
} from '../types/mindora';

export const WORKBENCH_STORAGE_KEY = 'mindora_preview_state_v1';

const VALID_CATEGORIES = new Set<MemoryCategory>(['thought', 'goal', 'decision', 'experience']);
const VALID_INTENTION_STATUSES = new Set<IntentionStatus>([
  'active',
  'stalled',
  'shifted',
  'completed',
]);
const VALID_OUTCOME_TYPES = new Set<CheckInEntry['outcomeType']>([
  'progress',
  'blocker',
  'pivot',
]);

function isValidMemoryRecord(item: unknown): item is MemoryRecord {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.content === 'string' &&
    typeof r.createdAt === 'string' &&
    VALID_CATEGORIES.has(r.category as MemoryCategory) &&
    Array.isArray(r.entities)
  );
}

function isValidIntentionRecord(item: unknown): item is IntentionRecord {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.title === 'string' &&
    typeof r.targetWindow === 'string' &&
    typeof r.createdAt === 'string' &&
    typeof r.whatActuallyHappened === 'string' &&
    typeof r.whatChanged === 'string' &&
    VALID_INTENTION_STATUSES.has(r.status as IntentionStatus)
  );
}

function isValidCheckInEntry(item: unknown): item is CheckInEntry {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.intentionId === 'string' &&
    typeof r.note === 'string' &&
    typeof r.date === 'string' &&
    VALID_OUTCOME_TYPES.has(r.outcomeType as CheckInEntry['outcomeType'])
  );
}

export function loadInitialWorkbenchState(): {
  memories: MemoryRecord[];
  intentions: IntentionRecord[];
  checkIns: CheckInEntry[];
} {
  try {
    const saved = localStorage.getItem(WORKBENCH_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Record<string, unknown>;
      return {
        memories: Array.isArray(parsed.memories)
          ? parsed.memories.filter(isValidMemoryRecord)
          : INITIAL_MEMORIES,
        intentions: Array.isArray(parsed.intentions)
          ? parsed.intentions.filter(isValidIntentionRecord)
          : INITIAL_INTENTIONS,
        checkIns: Array.isArray(parsed.checkIns)
          ? parsed.checkIns.filter(isValidCheckInEntry)
          : INITIAL_CHECKINS,
      };
    }
  } catch {
    // Fallback to initial seed data
  }
  return {
    memories: INITIAL_MEMORIES,
    intentions: INITIAL_INTENTIONS,
    checkIns: INITIAL_CHECKINS,
  };
}

export function saveWorkbenchState(
  memories: MemoryRecord[],
  intentions: IntentionRecord[],
  checkIns: CheckInEntry[]
): void {
  try {
    localStorage.setItem(
      WORKBENCH_STORAGE_KEY,
      JSON.stringify({ memories, intentions, checkIns })
    );
  } catch {
    // Ignore quota errors
  }
}

export function clearWorkbenchState(): void {
  try {
    localStorage.removeItem(WORKBENCH_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}
