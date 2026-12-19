import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_CHECKINS,
  INITIAL_INTENTIONS,
  INITIAL_MEMORIES,
} from '../data/mindoraBlueprint';
import { MemoryRecord } from '../types/mindora';
import { buildDynamicHallFolios, buildHouseExpansionState } from './houseGrowth';

test('buildHouseExpansionState starts with default seed records and keeps remaining rooms as defaults', () => {
  const state = buildHouseExpansionState(
    INITIAL_MEMORIES,
    INITIAL_INTENTIONS,
    INITIAL_CHECKINS
  );

  assert.equal(state.totalRecords, 11);
  assert.equal(state.userAddedCount, 0);
  assert.equal(state.litRooms, 11);
  assert.equal(state.stageName, 'Living Context Suite');

  const firstRoom = state.roomByPictureIndex.get(5);
  assert.equal(firstRoom?.isUserPopulated, true);
  assert.ok(firstRoom?.recordText.includes('Python'));

  const unfilledRoom = state.roomByPictureIndex.get(25);
  assert.equal(unfilledRoom?.isUserPopulated, false);
  assert.equal(unfilledRoom?.recordKind, 'Default');
});

test('adding user records expands the house, prioritizes user info at entrance, and grows beyond 11', () => {
  const customMem: MemoryRecord = {
    id: 'mem-user-99',
    content: 'Designing a sunlit meditation courtyard for morning journaling.',
    category: 'thought',
    createdAt: '2026-12-19',
    entities: [{ id: 'ent-journal', label: 'Morning Journaling', kind: 'goal' }],
  };

  const extraMemories = [customMem, ...INITIAL_MEMORIES];
  const state = buildHouseExpansionState(
    extraMemories,
    INITIAL_INTENTIONS,
    INITIAL_CHECKINS
  );

  assert.equal(state.totalRecords, 12);
  assert.equal(state.userAddedCount, 1);
  assert.equal(state.litRooms, 12);

  // Newly added user entry moves straight to the first entry room (#5)
  const entryRoom = state.roomByPictureIndex.get(5);
  assert.equal(entryRoom?.isUserCreated, true);
  assert.ok(entryRoom?.recordText.includes('sunlit meditation courtyard'));
});

test('adding 25+ extra memories expands stageName and grows dynamic 3D hall folios beyond 9', () => {
  const manyMemories: MemoryRecord[] = Array.from({ length: 28 }, (_, i) => ({
    id: `custom-${i}`,
    content: `Custom user reflection number ${i + 1}`,
    category: 'thought',
    createdAt: '2026-12-19',
    entities: [{ id: `e-${i}`, label: `Theme ${i + 1}`, kind: 'project' }],
  }));

  const state = buildHouseExpansionState(
    manyMemories,
    INITIAL_INTENTIONS,
    INITIAL_CHECKINS
  );
  assert.equal(state.totalRecords, 34);
  assert.equal(state.litRooms, 33);
  assert.equal(state.stageName, 'Infinite Horizon Estate');
  assert.equal(state.roomByPictureIndex.get(5)?.extraCount, 1);

  const folios = buildDynamicHallFolios(
    manyMemories,
    INITIAL_INTENTIONS,
    INITIAL_CHECKINS
  );
  assert.equal(folios.length, 34);
  assert.ok(folios[0].summary.includes('Custom user reflection'));
});
