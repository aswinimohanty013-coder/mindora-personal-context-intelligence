import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePieceLayout,
  getCurtainShiftFraction,
  getPieceProgress,
  getScrollState,
  HERO_SLICES,
  stepSpring,
} from './nocheMotion';

test('getCurtainShiftFraction stays closed at t=0 and exceeds half-width after opening', () => {
  assert.equal(getCurtainShiftFraction(0), 0);
  assert.ok(getCurtainShiftFraction(0.95) > 0.5);
});

test('getPieceProgress interpolates smoothly from 0 to 1', () => {
  assert.equal(getPieceProgress(0, 0), 0);
  const mid = getPieceProgress(0.6, 0);
  assert.ok(mid > 0.3 && mid < 0.8);
  assert.equal(getPieceProgress(2, 0), 1);
});

test('getScrollState maps scroll 0 to day and scroll 1 to full neon night, tilt, and ledge', () => {
  const start = getScrollState(0);
  assert.equal(start.nightAmount, 0);
  assert.equal(start.panAmount, 0);
  assert.equal(start.ledgeTopFraction, 1.02);

  const end = getScrollState(1);
  assert.equal(end.nightAmount, 1);
  assert.equal(end.panAmount, 1);
  assert.equal(end.ledgeTopFraction, 0.799);
});

test('stepSpring converges smoothly toward target without overshoot instability', () => {
  let val = 0;
  let vel = 0;
  let settled = false;
  for (let i = 0; i < 120; i++) {
    const res = stepSpring(val, vel, 1, 1 / 60);
    val = res.value;
    vel = res.velocity;
    settled = res.settled;
    assert.ok(val >= 0 && val <= 1.05);
  }
  assert.equal(settled, true);
  assert.equal(val, 1);
});

test('computePieceLayout anchors center slice E and fans outer slices inward', () => {
  const centerSlice = HERO_SLICES.find((s) => s.id === 'E')!;
  const leftSlice = HERO_SLICES.find((s) => s.id === 'A')!;
  const rightSlice = HERO_SLICES.find((s) => s.id === 'H')!;

  const ph = 1.26 * 900;
  const pw = 1.506 * ph;
  const px = (1440 - pw) * 0.5;

  const centerLayout = computePieceLayout(centerSlice, 1440, px, pw);
  const leftLayout = computePieceLayout(leftSlice, 1440, px, pw);
  const rightLayout = computePieceLayout(rightSlice, 1440, px, pw);

  assert.equal(centerLayout.travel, 0);
  assert.equal(centerLayout.direction, 0);
  assert.equal(leftLayout.direction, 1);
  assert.equal(rightLayout.direction, -1);
  assert.ok(leftLayout.travel > 400);
  assert.ok(rightLayout.travel > 400);
});
