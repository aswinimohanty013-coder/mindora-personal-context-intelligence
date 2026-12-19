export type MemoryCategory = 'thought' | 'goal' | 'decision' | 'experience';

export type EntityKind = 'person' | 'goal' | 'project' | 'decision' | 'event';

export interface EntityRef {
  id: string;
  label: string;
  kind: EntityKind;
}

export interface MemoryRecord {
  id: string;
  content: string;
  category: MemoryCategory;
  createdAt: string;
  entities: EntityRef[];
  linkedIntentionId?: string;
  correctedByUser?: boolean;
}

export type IntentionStatus = 'active' | 'stalled' | 'shifted' | 'completed';

export interface CheckInEntry {
  id: string;
  intentionId: string;
  note: string;
  date: string;
  outcomeType: 'progress' | 'blocker' | 'pivot';
}

export interface IntentionRecord {
  id: string;
  title: string;
  targetWindow: string;
  createdAt: string;
  status: IntentionStatus;
  whatActuallyHappened: string;
  whatChanged: string;
}

export interface ContextualQueryResult {
  question: string;
  rememberedFacts: string[];
  inferredObservation: string;
  suggestedNextStep: string;
  citations: MemoryRecord[];
  confidenceNote: string;
}

export interface WeeklyReviewSummary {
  recurringThemes: Array<{ label: string; count: number }>;
  unfinishedIntentions: IntentionRecord[];
  changingPriorities: string[];
  decisionsToReview: MemoryRecord[];
}

export interface ContextLoopScenario {
  id: string;
  label: string;
  earlierIntention: string;
  earlierDate: string;
  laterUpdate: string;
  laterDate: string;
  connection: string;
  observation: string;
  suggestedNextStep: string;
  supportingRecords: Array<{ id: string; date: string; excerpt: string; kind: string }>;
}

export interface ArchitectureNode {
  id: string;
  label: string;
  layer: string;
  summary: string;
  tables: string[];
  privacyRule: string;
}

export interface KnowledgeLayer {
  layerNumber: string;
  title: string;
  items: Array<{ name: string; detail: string }>;
}

export interface ContradictionCheckResult {
  hasTension: boolean;
  summary: string;
  outcomeType: CheckInEntry['outcomeType'];
  suggestedStatus: IntentionStatus;
}

export type WorkbenchTab =
  | 'capture'
  | 'graph'
  | 'ai'
  | 'intentions'
  | 'review'
  | 'control';
