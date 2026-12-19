import test from 'node:test';
import assert from 'node:assert/strict';
import { AERIS_PICTURES, getAerisImageUrl } from '../data/aerisDive';
import {
  AERIS_DRIFT_SPEED,
  AERIS_RING_COUNT,
  computeCappedDpr,
  decomposeAerisT,
  getAerisChapterForT,
  getAerisInterpolatedHeight,
  getTargetSharpSize,
  ringDistance,
  stepAerisVelocity,
  wrapAerisIndex,
} from './aerisDiveMath';

test('AERIS dataset contains all 33 pictures with valid proxy URLs', () => {
  assert.equal(AERIS_PICTURES.length, 33);
  const u1 = getAerisImageUrl(0, 512);
  const u4k = getAerisImageUrl(32, 4096);
  assert.ok(u1.includes('w=512&q=72'));
  assert.ok(u4k.includes('w=4096&q=74'));
});

test('wrapAerisIndex and decomposeAerisT wrap negative and large T cleanly across 33', () => {
  assert.equal(wrapAerisIndex(-1), 32);
  assert.equal(wrapAerisIndex(33), 0);

  const d = decomposeAerisT(32.75);
  assert.equal(d.k0, 32);
  assert.equal(d.k1, 0);
  assert.equal(d.k2, 1);
  assert.equal(d.f, 0.75);
});

test('getAerisChapterForT maps all 4 chapters across the 33-picture ring', () => {
  assert.equal(getAerisChapterForT(0).label, '01 · Perspective');
  assert.equal(getAerisChapterForT(16.5).label, '01 · Perspective');
  assert.equal(getAerisChapterForT(17.2).label, '02 · Connections');
  assert.equal(getAerisChapterForT(21.1).label, '03 · Grounding');
  assert.equal(getAerisChapterForT(28.5).label, '04 · Clarity');
});

test('getAerisInterpolatedHeight eases smoothly between picture heights', () => {
  assert.equal(getAerisInterpolatedHeight(4.0), 234);
  const mid = getAerisInterpolatedHeight(4.5);
  assert.equal(mid, 223);
  assert.equal(getAerisInterpolatedHeight(5.0), 212);
});

test('getTargetSharpSize and computeCappedDpr follow resolution & pixel budgets', () => {
  assert.equal(getTargetSharpSize(2560, false), 4096);
  assert.equal(getTargetSharpSize(2560, true), 2048);
  assert.equal(getTargetSharpSize(800, false), 2048);
  assert.equal(getTargetSharpSize(400, true), 1024);

  const dpr = computeCappedDpr(3840, 2160, 2);
  assert.ok(3840 * dpr * (2160 * dpr) <= 9_500_000);
});

test('stepAerisVelocity relaxes pushes back toward directional drift', () => {
  let v = 2.0;
  for (let i = 0; i < 120; i++) {
    v = stepAerisVelocity(v, 1, 1 / 30, false, false);
  }
  assert.ok(Math.abs(v - AERIS_DRIFT_SPEED) < 0.02);

  let paused = 1.5;
  for (let i = 0; i < 60; i++) {
    paused = stepAerisVelocity(paused, 1, 1 / 30, true, false);
  }
  assert.ok(paused < 0.2);
});

test('ringDistance computes shortest distance around 33-picture ring', () => {
  assert.equal(ringDistance(0, 32), 1);
  assert.equal(ringDistance(2, AERIS_RING_COUNT - 1), 3);
});
