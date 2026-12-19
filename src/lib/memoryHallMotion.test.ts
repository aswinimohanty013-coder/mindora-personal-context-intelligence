import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHallFramesMeta,
  getFocusPose,
  getMinimapRingState,
  getScrollWallAngle,
  getWalkPose,
  interpolateFocusPose,
  shortestAngleAround,
  SLOT_STEP,
  stepSlotTarget,
  stepWalkAngle,
  WALK_OFFSET_DESKTOP,
} from './memoryHallMotion';

test('shortestAngleAround wraps angles within plus or minus pi of reference', () => {
  const wrapped = shortestAngleAround(Math.PI * 2 + 0.1, 0.05);
  assert.ok(Math.abs(wrapped - 0.1) < 1e-6);

  const wrappedNeg = shortestAngleAround(0.05, Math.PI * 2 - 0.1);
  assert.ok(Math.abs(wrappedNeg - (Math.PI * 2 + 0.05)) < 1e-6);
});

test('interpolateFocusPose hits endpoints cleanly and leads th over yaw', () => {
  const start = getWalkPose(0, false);
  const end = getFocusPose('outer', 0.4, 0, false);

  const atZero = interpolateFocusPose(start, end, 0);
  assert.equal(atZero.th, start.th);
  assert.equal(atZero.yaw, start.yaw);

  const atMid = interpolateFocusPose(start, end, 0.5);
  const thFraction = (atMid.th - start.th) / (end.th - start.th);
  const yawFraction = (atMid.yaw - start.yaw) / (end.yaw - start.yaw);
  // Quartic ease-out leads quadratic ease-out at t=0.5 (0.9375 vs 0.75)
  assert.ok(thFraction > yawFraction);

  const atEnd = interpolateFocusPose(start, end, 1);
  assert.equal(atEnd.th, end.th);
  assert.equal(atEnd.yaw, end.yaw);
  assert.equal(atEnd.r, end.r);
});

test('stepSlotTarget advances cleanly by SLOT_STEP forward and backward', () => {
  const next = stepSlotTarget(WALK_OFFSET_DESKTOP, WALK_OFFSET_DESKTOP, 1);
  assert.ok(Math.abs(next - (WALK_OFFSET_DESKTOP - SLOT_STEP)) < 1e-6);

  const prev = stepSlotTarget(WALK_OFFSET_DESKTOP, WALK_OFFSET_DESKTOP, -1);
  assert.ok(Math.abs(prev - (WALK_OFFSET_DESKTOP + SLOT_STEP)) < 1e-6);
});

test('stepWalkAngle converges toward target monotonically', () => {
  let th = 0;
  for (let i = 0; i < 60; i++) {
    th = stepWalkAngle(th, 1, 1 / 60);
    assert.ok(th >= 0 && th <= 1);
  }
  assert.ok(th > 0.9);
});

test('buildHallFramesMeta populates 36 outer and 24 inner frames', () => {
  const frames = buildHallFramesMeta();
  assert.equal(frames.length, 60);
  assert.equal(frames.filter((f) => f.wall === 'outer').length, 36);
  assert.equal(frames.filter((f) => f.wall === 'inner').length, 24);
});

test('getMinimapRingState keeps coordinates centered around 110,110', () => {
  const state = getMinimapRingState(0, 0, 15.6);
  assert.ok(state.cx > 110);
  assert.ok(Math.abs(state.cy - 110) < 1e-6);
  assert.ok(state.activeFolioIndex >= 0 && state.activeFolioIndex <= 8);
});

test('getScrollWallAngle sweeps a full 2*pi rotation cleanly across [0, 1]', () => {
  assert.equal(getScrollWallAngle(-0.5), 0);
  assert.ok(Math.abs(getScrollWallAngle(0.5) + Math.PI) < 1e-6);
  assert.ok(Math.abs(getScrollWallAngle(1) + Math.PI * 2) < 1e-6);
  assert.ok(Math.abs(getScrollWallAngle(1.5) + Math.PI * 2) < 1e-6);
});
