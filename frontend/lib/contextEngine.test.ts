import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWeeklyReview,
  detectContradiction,
  extractEntitiesFromText,
  extractStructuredCapture,
  queryContextualAI,
  validateWaitlistEmail,
} from './contextEngine';
import {
  INITIAL_CHECKINS,
  INITIAL_INTENTIONS,
  INITIAL_MEMORIES,
} from '../data/mindoraBlueprint';

test('extractStructuredCapture detects entities and links matching intention', () => {
  const record = extractStructuredCapture(
    'Built a tiny Python script with Elena for my first app prototype',
    'experience',
    INITIAL_INTENTIONS,
    '2026-12-18'
  );

  assert.equal(record.category, 'experience');
  assert.equal(record.createdAt, '2026-12-18');
  assert.ok(record.entities.some((e) => e.label === 'Python'));
  assert.ok(record.entities.some((e) => e.label === 'Elena' && e.kind === 'person'));
  assert.equal(record.linkedIntentionId, 'int-1');
});

test('extractEntitiesFromText avoids false person tags for Mindora, possessives, and sentence starters', () => {
  const entities = extractEntitiesFromText(
    "Elena's notes on Mindora. Decided to pause tutorials."
  );

  assert.ok(entities.some((e) => e.label === 'Elena' && e.kind === 'person'));
  assert.ok(entities.some((e) => e.label === 'Mindora 0.1' && e.kind === 'project'));
  assert.ok(!entities.some((e) => e.label === 'Mindora' && e.kind === 'person'));
  assert.ok(!entities.some((e) => e.label === 'Decided'));
  assert.ok(!entities.some((e) => e.label === 'Elenas'));
});

test('queryContextualAI returns grounded facts separate from inferred observation', () => {
  const result = queryContextualAI(
    'How is my Python learning goal going?',
    INITIAL_MEMORIES,
    INITIAL_INTENTIONS
  );

  assert.ok(result.citations.length >= 1);
  assert.ok(result.rememberedFacts[0].includes('Python'));
  assert.ok(result.inferredObservation.includes('stalled'));
  assert.ok(result.suggestedNextStep.length > 10);
});

test('queryContextualAI does not let unrelated shifted intentions hijack scope questions', () => {
  const result = queryContextualAI(
    'What did I decide about Mindora 0.1 scope?',
    INITIAL_MEMORIES,
    INITIAL_INTENTIONS
  );

  assert.ok(result.citations.some((c) => c.id === 'mem-3'));
  assert.ok(!result.citations.some((c) => c.id === 'mem-5'));
  assert.ok(result.inferredObservation.includes('Mindora 0.1'));
  assert.ok(!result.inferredObservation.includes('08:30'));
});

test('queryContextualAI handles empty memories cleanly', () => {
  const result = queryContextualAI('What did I decide?', [], INITIAL_INTENTIONS);

  assert.equal(result.citations.length, 0);
  assert.equal(result.rememberedFacts.length, 0);
  assert.ok(result.inferredObservation.includes('No personal memories'));
});

test('computeWeeklyReview aggregates recurring themes case-insensitively and unfinished intentions', () => {
  const extra = extractStructuredCapture(
    'Practiced python functions today',
    'experience',
    INITIAL_INTENTIONS,
    '2026-12-18'
  );
  const review = computeWeeklyReview(
    [extra, ...INITIAL_MEMORIES],
    INITIAL_INTENTIONS,
    INITIAL_CHECKINS
  );

  assert.ok(review.recurringThemes.length > 0);
  assert.equal(review.recurringThemes[0].label, 'Python');
  assert.equal(review.recurringThemes[0].count, 3);
  assert.equal(review.unfinishedIntentions.length, 3);
  assert.ok(review.decisionsToReview.every((d) => d.category === 'decision'));
});

test('detectContradiction flags tutorial trap, scope creep, and blockers', () => {
  const pythonIntention = INITIAL_INTENTIONS[0];
  const tutorialRes = detectContradiction(
    pythonIntention,
    'Watched 3 more hours of video tutorials today'
  );
  assert.equal(tutorialRes.hasTension, true);
  assert.ok(tutorialRes.summary.includes('Passive study'));

  const mvpIntention = INITIAL_INTENTIONS[1];
  const scopeRes = detectContradiction(
    mvpIntention,
    'Spent three evenings designing calendar integrations and webhook sync.'
  );
  assert.equal(scopeRes.hasTension, true);
  assert.equal(scopeRes.outcomeType, 'pivot');

  const blockerRes = detectContradiction(
    pythonIntention,
    'Blocked and behind schedule with zero progress this week'
  );
  assert.equal(blockerRes.hasTension, true);
  assert.equal(blockerRes.outcomeType, 'blocker');
  assert.equal(blockerRes.suggestedStatus, 'stalled');
});

test('validateWaitlistEmail rejects invalid emails including consecutive dots and accepts valid ones', () => {
  assert.equal(validateWaitlistEmail(''), false);
  assert.equal(validateWaitlistEmail('not-an-email'), false);
  assert.equal(validateWaitlistEmail('maya@mindora..app'), false);
  assert.equal(validateWaitlistEmail('.maya@mindora.app'), false);
  assert.equal(validateWaitlistEmail('maya@mindora.app'), true);
});
