import { AERIS_PICTURES } from '../data/aerisDive';
import { MEMORY_HALL_FOLIOS, MemoryFolio } from '../data/memoryHall';
import {
  CheckInEntry,
  IntentionRecord,
  MemoryRecord,
  WorkbenchTab,
} from '../types/mindora';

const SEEDED_DEFAULT_IDS = new Set([
  'mem-1',
  'mem-2',
  'mem-3',
  'mem-4',
  'mem-5',
  'int-1',
  'int-2',
  'int-3',
  'chk-1',
  'chk-2',
  'chk-3',
]);

export interface UserContextEntry {
  id: string;
  kind: 'Memory' | 'Intention' | 'Check-in';
  category: string;
  date: string;
  status: string;
  text: string;
  entities: string[];
  isUserCreated: boolean;
  linkedTab: WorkbenchTab;
}

export interface HouseRoomBinding {
  pictureIndex: number; // 0..32
  roomNumber: number; // 1..33 in entry walk order
  roomTitle: string;
  roomSubtitle: string;
  isUserPopulated: boolean;
  isUserCreated: boolean;
  recordKind: 'Memory' | 'Intention' | 'Check-in' | 'Default';
  recordCategory: string;
  recordDate: string;
  recordStatus: string;
  recordText: string;
  entities: string[];
  extraCount: number;
  linkedTab: WorkbenchTab;
}

export interface HouseExpansionState {
  totalRecords: number;
  userAddedCount: number;
  litRooms: number;
  wingLevel: number;
  stageName: string;
  growthFraction: number;
  entries: UserContextEntry[];
  roomByPictureIndex: Map<number, HouseRoomBinding>;
}

const ENTRY_ORDER: number[] = [
  ...Array.from({ length: 28 }, (_, i) => i + 5), // 5..32 (entering crown -> lounge -> rooms -> villa -> water -> window)
  0,
  1,
  2,
  3,
  4,
];

function categoryToTab(cat: string): WorkbenchTab {
  if (cat === 'goal') return 'intentions';
  if (cat === 'decision') return 'control';
  if (cat === 'thought') return 'capture';
  return 'ai';
}

export function collectUserContextEntries(
  memories: MemoryRecord[],
  intentions: IntentionRecord[],
  checkIns: CheckInEntry[]
): UserContextEntry[] {
  const combined: UserContextEntry[] = [];

  for (const m of memories) {
    combined.push({
      id: m.id,
      kind: 'Memory',
      category: m.category,
      date: m.createdAt,
      status: m.correctedByUser ? 'Edited by you' : 'Saved',
      text: m.content,
      entities: m.entities.map((e) => e.label),
      isUserCreated: !SEEDED_DEFAULT_IDS.has(m.id) || Boolean(m.correctedByUser),
      linkedTab: categoryToTab(m.category),
    });
  }

  for (const intent of intentions) {
    combined.push({
      id: intent.id,
      kind: 'Intention',
      category: 'intention',
      date: intent.targetWindow,
      status: intent.status,
      text: `${intent.title} — ${intent.whatActuallyHappened}`,
      entities: [intent.status, intent.targetWindow],
      isUserCreated: !SEEDED_DEFAULT_IDS.has(intent.id),
      linkedTab: 'intentions',
    });
  }

  for (const chk of checkIns) {
    combined.push({
      id: chk.id,
      kind: 'Check-in',
      category: chk.outcomeType,
      date: chk.date,
      status: chk.outcomeType,
      text: chk.note,
      entities: [chk.outcomeType],
      isUserCreated: !SEEDED_DEFAULT_IDS.has(chk.id),
      linkedTab: 'review',
    });
  }

  // Prioritize newly added/edited user info right at the house entrance
  return combined.sort((a, b) => Number(b.isUserCreated) - Number(a.isUserCreated));
}

export function buildHouseExpansionState(
  memories: MemoryRecord[],
  intentions: IntentionRecord[],
  checkIns: CheckInEntry[]
): HouseExpansionState {
  const entries = collectUserContextEntries(memories, intentions, checkIns);
  const totalRecords = entries.length;
  const userAddedCount = entries.filter((e) => e.isUserCreated).length;
  const litRooms = Math.min(33, totalRecords);
  const wingLevel = Math.max(1, Math.ceil(Math.max(1, totalRecords) / 8));
  const growthFraction = Math.min(1, totalRecords / 33);

  let stageName = 'Starter Cottage';
  if (totalRecords >= 33) stageName = 'Infinite Horizon Estate';
  else if (totalRecords >= 23) stageName = 'Grand Memory Estate';
  else if (totalRecords >= 13) stageName = 'Expanded Courtyard Villa';
  else if (totalRecords >= 6) stageName = 'Living Context Suite';

  const roomByPictureIndex = new Map<number, HouseRoomBinding>();

  ENTRY_ORDER.forEach((picIdx, roomOrderIdx) => {
    const pic = AERIS_PICTURES[picIdx];
    const primary = entries[roomOrderIdx];

    if (primary) {
      let extraCount = 0;
      for (let idx = roomOrderIdx + 33; idx < entries.length; idx += 33) {
        extraCount += 1;
      }

      roomByPictureIndex.set(picIdx, {
        pictureIndex: picIdx,
        roomNumber: roomOrderIdx + 1,
        roomTitle: pic.title,
        roomSubtitle: pic.line,
        isUserPopulated: true,
        isUserCreated: primary.isUserCreated,
        recordKind: primary.kind,
        recordCategory: primary.category,
        recordDate: primary.date,
        recordStatus: primary.status,
        recordText: primary.text,
        entities: primary.entities,
        extraCount,
        linkedTab: primary.linkedTab,
      });
    } else {
      roomByPictureIndex.set(picIdx, {
        pictureIndex: picIdx,
        roomNumber: roomOrderIdx + 1,
        roomTitle: pic.title,
        roomSubtitle: pic.line,
        isUserPopulated: false,
        isUserCreated: false,
        recordKind: 'Default',
        recordCategory: 'Room Default',
        recordDate: 'Unclaimed',
        recordStatus: 'Ready for your info',
        recordText: `Default room: ${pic.line}. Add a thought, goal, or decision to fill this room with your own story.`,
        entities: ['Default Space'],
        extraCount: 0,
        linkedTab: pic.linkedTab,
      });
    }
  });

  return {
    totalRecords,
    userAddedCount,
    litRooms,
    wingLevel,
    stageName,
    growthFraction,
    entries,
    roomByPictureIndex,
  };
}

/**
 * Generates live 3D Memory Hall folios reflecting all user records (growing beyond 9 as user adds info),
 * falling back cleanly to default Mindora folios when fewer entries exist.
 */
export function buildDynamicHallFolios(
  memories: MemoryRecord[],
  intentions: IntentionRecord[],
  checkIns: CheckInEntry[]
): MemoryFolio[] {
  const entries = collectUserContextEntries(memories, intentions, checkIns);
  const count = Math.max(MEMORY_HALL_FOLIOS.length, entries.length);
  const folios: MemoryFolio[] = [];

  for (let i = 0; i < count; i++) {
    const template = MEMORY_HALL_FOLIOS[i % MEMORY_HALL_FOLIOS.length];
    const entry = entries[i];

    if (!entry) {
      folios.push({
        ...template,
        index: i,
        code: `FOLIO ${String(i + 1).padStart(2, '0')}`,
      });
      continue;
    }

    const shortTitle =
      entry.entities[0] && entry.isUserCreated
        ? `${entry.entities[0]} · ${entry.category}`
        : entry.text.length > 28
          ? `${entry.text.slice(0, 26).trim()}…`
          : entry.text;

    folios.push({
      ...template,
      index: i,
      id: `hall-${entry.id}`,
      code: `FOLIO ${String(i + 1).padStart(2, '0')}`,
      title: entry.isUserCreated ? shortTitle : template.title,
      category: entry.isUserCreated
        ? entry.category.charAt(0).toUpperCase() + entry.category.slice(1)
        : template.category,
      date: entry.date,
      status: entry.isUserCreated ? entry.status : template.status,
      summary: entry.text,
      fullStory: entry.isUserCreated
        ? `${entry.text} — Recorded by you in Mindora (${entry.kind} · ${entry.date}). As you keep adding entries, your Memory Hall and Context House expand around you.`
        : template.fullStory,
      highlightMetric:
        entry.entities.length > 0
          ? entry.entities.slice(0, 3).join(' · ')
          : template.highlightMetric,
      entities: entry.entities.length > 0 ? entry.entities : template.entities,
      linkedIntention:
        entry.kind === 'Intention' ? entry.text : template.linkedIntention,
      linkedTab: entry.linkedTab,
      pinHint: {
        title: entry.isUserCreated ? shortTitle : template.pinHint.title,
        text: entry.text,
        badge: entry.isUserCreated ? 'Your Info' : template.pinHint.badge,
      },
    });
  }

  return folios;
}
