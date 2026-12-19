import {
  CheckInEntry,
  ContextualQueryResult,
  ContradictionCheckResult,
  EntityKind,
  EntityRef,
  IntentionRecord,
  MemoryCategory,
  MemoryRecord,
  WeeklyReviewSummary,
} from '../types/mindora';

const KEYWORD_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'what', 'have', 'from', 'want',
  'about', 'your', 'into', 'when', 'where', 'which', 'were', 'been', 'will',
  'most', 'some', 'make', 'more', 'than', 'they', 'their', 'should', 'could',
  'would', 'does', 'doing', 'done', 'my', 'me', 'how', 'why', 'are', 'was',
  'did', 'has', 'had', 'not', 'but', 'all', 'can', 'you', 'our', 'out',
]);

const NON_PERSON_CAPITALIZED = new Set([
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  'today', 'yesterday', 'tomorrow', 'morning', 'afternoon', 'evening', 'night',
  'weekly', 'monthly', 'daily', 'yearly', 'also', 'however', 'still', 'never',
  'maybe', 'first', 'second', 'third', 'next', 'last', 'after', 'before',
  'during', 'since', 'while', 'because', 'although', 'though', 'instead',
  'started', 'finished', 'decided', 'built', 'watched', 'spent', 'learned',
  'created', 'updated', 'reviewed', 'moved', 'protected', 'kept', 'met',
  'talked', 'worked', 'tried', 'need', 'want', 'trying', 'planning', 'learning',
  'building', 'reading', 'writing', 'working', 'paused', 'skipped', 'blocked',
  'note', 'goal', 'thought', 'decision', 'experience', 'project', 'plan',
  'update', 'meeting', 'review', 'summary', 'example', 'focus', 'context',
  'memory', 'memories', 'intention', 'check', 'test', 'user', 'beta', 'launch',
  'scope', 'feature', 'features', 'system', 'design', 'draft', 'week', 'phase',
  'python', 'mindora', 'react', 'typescript', 'javascript', 'postgres',
  'postgresql', 'supabase', 'vercel', 'node', 'docker', 'linux', 'windows',
  'chrome', 'safari', 'echotwin', 'mindmirror',
]);

const STEM_ALIASES: Record<string, string> = {
  decided: 'decid',
  decide: 'decid',
  deciding: 'decid',
  decision: 'decid',
  decisions: 'decid',
  scoped: 'scop',
  scope: 'scop',
  scopes: 'scop',
  scoping: 'scop',
  tutorials: 'tutori',
  tutorial: 'tutori',
  learning: 'learn',
  learned: 'learn',
  learn: 'learn',
  building: 'build',
  built: 'build',
  build: 'build',
  protected: 'protect',
  protecting: 'protect',
  protect: 'protect',
  shifted: 'shift',
  shifting: 'shift',
  shift: 'shift',
  stalled: 'stall',
  stalling: 'stall',
  stall: 'stall',
  meetings: 'meet',
  meeting: 'meet',
  met: 'meet',
  writing: 'write',
  wrote: 'write',
  write: 'write',
  applications: 'applic',
  application: 'applic',
  integrations: 'integrat',
  integration: 'integrat',
  priorities: 'priorit',
  priority: 'priorit',
  goals: 'goal',
  goal: 'goal',
  apps: 'app',
  app: 'app',
  blocks: 'block',
  block: 'block',
  scripts: 'script',
  script: 'script',
  prototypes: 'prototyp',
  prototype: 'prototyp',
};

let idCounter = 0;

/**
 * Generates a collision-free identifier even across rapid synchronous calls.
 */
export function createUniqueId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function stemToken(token: string): string {
  if (STEM_ALIASES[token]) return STEM_ALIASES[token];
  if (token.length > 5 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 5 && token.endsWith('ing')) return token.slice(0, -3);
  if (token.length > 4 && token.endsWith('ed')) return token.slice(0, -2);
  if (token.length > 4 && token.endsWith('es')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s')) return token.slice(0, -1);
  return token;
}

function stemmedTokens(text: string): string[] {
  return tokenize(text).map(stemToken);
}

/**
 * Extracts structured entities (topics, projects, goals, decisions, people) from free-form capture text.
 */
export function extractEntitiesFromText(text: string): EntityRef[] {
  const entities: EntityRef[] = [];
  const seen = new Set<string>();
  const matchedTopicWords = new Set<string>();

  const addEntity = (label: string, kind: EntityKind) => {
    const clean = label.trim();
    if (!clean) return;
    const slug = slugify(clean) || `item-${entities.length + 1}`;
    const id = `ent-${slug}`;
    if (seen.has(id)) return;
    seen.add(id);
    entities.push({ id, label: clean, kind });
  };

  const lower = text.toLowerCase();

  const topicDictionary: Array<{
    match: RegExp;
    label: string;
    kind: EntityKind;
    aliases: string[];
  }> = [
    { match: /\bpython\b/i, label: 'Python', kind: 'project', aliases: ['python'] },
    { match: /\bmindora\b/i, label: 'Mindora 0.1', kind: 'project', aliases: ['mindora'] },
    {
      match: /\bprivacy|export|delete\b/i,
      label: 'Privacy Control',
      kind: 'decision',
      aliases: ['privacy', 'export', 'delete'],
    },
    {
      match: /\bdeep work|focus|morning\b/i,
      label: 'Morning Deep Work',
      kind: 'goal',
      aliases: ['deep', 'work', 'focus', 'morning'],
    },
    {
      match: /\bbeta|launch|prototype\b/i,
      label: 'Beta Launch',
      kind: 'goal',
      aliases: ['beta', 'launch', 'prototype'],
    },
    {
      match: /\btutorial|course|study\b/i,
      label: 'Tutorial Study',
      kind: 'event',
      aliases: ['tutorial', 'tutorials', 'course', 'courses', 'study'],
    },
    {
      match: /\bapp|application|build|project\b/i,
      label: 'First Application',
      kind: 'project',
      aliases: ['app', 'application', 'build', 'project'],
    },
  ];

  for (const entry of topicDictionary) {
    if (entry.match.test(lower)) {
      addEntity(entry.label, entry.kind);
      for (const alias of entry.aliases) {
        matchedTopicWords.add(alias);
      }
    }
  }

  // Detect capitalized proper names while avoiding sentence-initial words, tech terms, and already-matched topics
  const words = text.trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const token = words[i];
    const cleanWord = token
      .replace(/(?:'|’)s$/i, '')
      .replace(/[^a-zA-Z]/g, '');
    const lowerWord = cleanWord.toLowerCase();

    if (
      cleanWord.length >= 3 &&
      /^[A-Z][a-z]+$/.test(cleanWord) &&
      !KEYWORD_STOPWORDS.has(lowerWord) &&
      !NON_PERSON_CAPITALIZED.has(lowerWord) &&
      !matchedTopicWords.has(lowerWord)
    ) {
      addEntity(cleanWord, 'person');
    }
  }

  if (entities.length === 0) {
    addEntity('Personal Reflection', 'event');
  }

  return entities.slice(0, 5);
}

/**
 * Structures a raw capture into a typed MemoryRecord and links it to the best matching intention.
 */
export function extractStructuredCapture(
  rawText: string,
  category: MemoryCategory,
  intentions: IntentionRecord[],
  dateIso: string
): MemoryRecord {
  const trimmed = rawText.trim();
  const entities = extractEntitiesFromText(trimmed);

  const captureTokens = new Set([
    ...stemmedTokens(trimmed),
    ...entities.flatMap((e) => stemmedTokens(e.label)),
  ]);
  let bestIntentionId: string | undefined;
  let bestScore = 0;

  for (const intention of intentions) {
    const titleTokens = new Set(stemmedTokens(intention.title));
    const contextTokens = new Set([
      ...stemmedTokens(intention.whatActuallyHappened),
      ...stemmedTokens(intention.whatChanged),
    ]);
    let overlapScore = 0;
    for (const token of captureTokens) {
      if (titleTokens.has(token)) {
        overlapScore += 2;
      } else if (contextTokens.has(token)) {
        overlapScore += 1;
      }
    }
    if (overlapScore > bestScore) {
      bestScore = overlapScore;
      bestIntentionId = intention.id;
    }
  }

  return {
    id: createUniqueId('mem'),
    content: trimmed,
    category,
    createdAt: dateIso,
    entities,
    linkedIntentionId: bestScore >= 2 ? bestIntentionId : undefined,
  };
}

/**
 * Tokenizes text into normalized lowercase words of length >= 3 excluding common stopwords.
 */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !KEYWORD_STOPWORDS.has(w));
}

/**
 * Answers a user question strictly grounded in saved memories and linked intentions.
 */
export function queryContextualAI(
  question: string,
  memories: MemoryRecord[],
  intentions: IntentionRecord[]
): ContextualQueryResult {
  const trimmed = question.trim();

  if (memories.length === 0) {
    return {
      question: trimmed,
      rememberedFacts: [],
      inferredObservation:
        'No personal memories are currently saved in this workspace, so Mindora cannot ground an answer yet.',
      suggestedNextStep:
        'Capture a thought in Thought Capture or restore the sample records in Memory Control to query your context.',
      citations: [],
      confidenceNote: '0 saved records available.',
    };
  }

  const qTokens = Array.from(new Set(stemmedTokens(trimmed)));

  const scored = memories
    .map((memory) => {
      const mTokens = new Set([
        ...stemmedTokens(memory.content),
        ...memory.entities.flatMap((e) => stemmedTokens(e.label)),
      ]);
      let tokenScore = 0;
      for (const qt of qTokens) {
        if (mTokens.has(qt)) tokenScore += 2;
      }
      // Only add category bonuses when at least one query token matched the record
      let bonusScore = 0;
      if (tokenScore > 0) {
        if (/goal|intend|plan|python|build/i.test(trimmed) && memory.category === 'goal') {
          bonusScore += 1;
        }
        if (/decision|why|choose|scope|privacy/i.test(trimmed) && memory.category === 'decision') {
          bonusScore += 1;
        }
      }
      return { memory, score: tokenScore + bonusScore, tokenScore };
    })
    .filter((item) => item.tokenScore > 0)
    .sort((a, b) => b.score - a.score);

  const citations =
    scored.length > 0 ? scored.slice(0, 3).map((s) => s.memory) : memories.slice(0, 2);

  const rememberedFacts = citations.map(
    (m) => `[${m.createdAt} · ${m.category}] ${m.content}`
  );

  // Order matching intentions by citation relevance (highest-scoring citation first)
  const orderedIntentionIds: string[] = [];
  for (const cit of citations) {
    if (cit.linkedIntentionId && !orderedIntentionIds.includes(cit.linkedIntentionId)) {
      orderedIntentionIds.push(cit.linkedIntentionId);
    }
  }
  const matchingIntentions = orderedIntentionIds
    .map((id) => intentions.find((i) => i.id === id))
    .filter((item): item is IntentionRecord => Boolean(item));

  const primaryIntention = matchingIntentions[0];

  let inferredObservation =
    'Your saved entries show active momentum across your recorded entities without an identified conflict.';
  let suggestedNextStep =
    'Review the cited records below and log a short check-in if your priority has changed.';

  if (scored.length === 0) {
    inferredObservation =
      'No direct keyword overlap was found for this question, so Mindora surfaced your most recent baseline records for inspection.';
    suggestedNextStep =
      'Add a thought capture related to this topic so future answers are directly grounded.';
  } else if (primaryIntention) {
    if (primaryIntention.status === 'stalled' || primaryIntention.status === 'shifted') {
      inferredObservation = `Your intention "${primaryIntention.title}" is currently marked "${primaryIntention.status}". ${primaryIntention.whatActuallyHappened}`;
      suggestedNextStep = primaryIntention.whatChanged;
    } else if (primaryIntention.status === 'completed') {
      inferredObservation = `Your intention "${primaryIntention.title}" is marked completed. ${primaryIntention.whatActuallyHappened}`;
      suggestedNextStep = primaryIntention.whatChanged;
    } else {
      inferredObservation = `Consistent progress recorded toward "${primaryIntention.title}". ${primaryIntention.whatActuallyHappened}`;
      suggestedNextStep = primaryIntention.whatChanged;
    }
  }

  return {
    question: trimmed,
    rememberedFacts,
    inferredObservation,
    suggestedNextStep,
    citations,
    confidenceNote:
      scored.length > 0
        ? `Grounded in ${citations.length} matching personal record${citations.length === 1 ? '' : 's'}.`
        : 'Low direct match — verify citations and correct context if needed.',
  };
}

/**
 * Computes weekly themes, unfinished intentions, priority shifts, and decisions worth revisiting.
 */
export function computeWeeklyReview(
  memories: MemoryRecord[],
  intentions: IntentionRecord[],
  checkIns: CheckInEntry[]
): WeeklyReviewSummary {
  const entityCounts = new Map<string, { label: string; count: number }>();
  for (const mem of memories) {
    for (const ent of mem.entities) {
      const clean = ent.label.trim();
      const key = clean.toLowerCase();
      if (!key) continue;
      const existing = entityCounts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        entityCounts.set(key, { label: clean, count: 1 });
      }
    }
  }

  const recurringThemes = Array.from(entityCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const unfinishedIntentions = intentions.filter((i) => i.status !== 'completed');

  const changingPriorities: string[] = [];

  for (const checkIn of checkIns) {
    if (checkIn.outcomeType === 'pivot' || checkIn.outcomeType === 'blocker') {
      const noteLine = `${checkIn.date} check-in: ${checkIn.note}`;
      if (!changingPriorities.includes(noteLine)) {
        changingPriorities.push(noteLine);
      }
    }
  }

  for (const intent of intentions) {
    if (intent.status === 'stalled' || intent.status === 'shifted') {
      const line = `${intent.title}: ${intent.whatChanged}`;
      if (!changingPriorities.includes(line)) {
        changingPriorities.push(line);
      }
    }
  }

  const decisionsToReview = memories.filter((m) => m.category === 'decision');

  return {
    recurringThemes,
    unfinishedIntentions,
    changingPriorities: changingPriorities.slice(0, 6),
    decisionsToReview,
  };
}

/**
 * Detects tension, scope drift, or blockers between a declared intention and a check-in note.
 */
export function detectContradiction(
  intention: IntentionRecord,
  recentNote: string
): ContradictionCheckResult {
  const noteLower = recentNote.toLowerCase();
  const titleLower = intention.title.toLowerCase();

  if (
    (titleLower.includes('build') ||
      titleLower.includes('ship') ||
      titleLower.includes('app') ||
      titleLower.includes('python')) &&
    (noteLower.includes('tutorial') ||
      noteLower.includes('video') ||
      noteLower.includes('reading') ||
      noteLower.includes('course'))
  ) {
    return {
      hasTension: true,
      outcomeType: 'pivot',
      suggestedStatus: 'shifted',
      summary: 'Passive study activity detected against an execution-focused build intention.',
    };
  }

  if (
    (titleLower.includes('morning') ||
      titleLower.includes('protect') ||
      titleLower.includes('deep work') ||
      titleLower.includes('08:30')) &&
    (noteLower.includes('meeting') ||
      noteLower.includes('sync') ||
      noteLower.includes('call') ||
      noteLower.includes('standup'))
  ) {
    return {
      hasTension: true,
      outcomeType: 'pivot',
      suggestedStatus: 'shifted',
      summary: 'Reactive meetings overlap your declared morning deep-work boundary.',
    };
  }

  if (
    (titleLower.includes('narrow') ||
      titleLower.includes('0.1') ||
      titleLower.includes('prototype') ||
      titleLower.includes('mvp') ||
      titleLower.includes('beta')) &&
    (noteLower.includes('integration') ||
      noteLower.includes('calendar') ||
      noteLower.includes('webhook') ||
      noteLower.includes('email sync') ||
      noteLower.includes('autonomous') ||
      noteLower.includes('avatar'))
  ) {
    return {
      hasTension: true,
      outcomeType: 'pivot',
      suggestedStatus: 'shifted',
      summary:
        'Scope expansion outside the narrow 0.1 MVP boundary detected against your prototype intention.',
    };
  }

  if (
    /\b(blocked|stuck|stalled|skipped|postponed|haven't started|havent started|behind schedule|zero progress|0 progress|nothing built)\b/.test(
      noteLower
    )
  ) {
    return {
      hasTension: true,
      outcomeType: 'blocker',
      suggestedStatus: 'stalled',
      summary: 'Blocker or stalled execution detected relative to your declared intention.',
    };
  }

  return {
    hasTension: false,
    outcomeType: 'progress',
    suggestedStatus: intention.status === 'completed' ? 'completed' : 'active',
    summary: 'Update aligns with the declared intention scope.',
  };
}

/**
 * Validates waitlist email format while rejecting malformed dots or empty domains.
 */
export function validateWaitlistEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254 || trimmed.includes('..')) return false;
  const parts = trimmed.split('@');
  if (parts.length !== 2) return false;
  const [local] = parts;
  if (!local || local.startsWith('.') || local.endsWith('.')) return false;
  return /^[^\s@]+@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/.test(
    trimmed
  );
}
