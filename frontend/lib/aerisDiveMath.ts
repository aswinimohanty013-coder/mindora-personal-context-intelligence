import {
  AERIS_CHAPTERS,
  AERIS_PICTURES,
  AerisChapter,
  AerisResolutionTier,
} from '../data/aerisDive';

export const AERIS_RING_COUNT = AERIS_PICTURES.length; // 33
export const AERIS_START_T = 4.1;
export const AERIS_DRIFT_SPEED = 0.085;
export const AERIS_MAX_SPEED = 3.2;

export function wrapAerisIndex(index: number): number {
  return ((index % AERIS_RING_COUNT) + AERIS_RING_COUNT) % AERIS_RING_COUNT;
}

export function decomposeAerisT(t: number): {
  k0: number;
  k1: number;
  k2: number;
  f: number;
} {
  const floorT = Math.floor(t);
  const f = t - floorT;
  const k0 = wrapAerisIndex(floorT);
  const k1 = wrapAerisIndex(floorT + 1);
  const k2 = wrapAerisIndex(floorT + 2);
  return { k0, k1, k2, f };
}

export function getAerisChapterForT(t: number): AerisChapter {
  const { k0 } = decomposeAerisT(t);
  const picNumber = k0 + 1;
  return (
    AERIS_CHAPTERS.find((c) => picNumber >= c.fromPic && picNumber <= c.toPic) ??
    AERIS_CHAPTERS[0]
  );
}

export function getAerisInterpolatedHeight(t: number): number {
  const { k0, k1, f } = decomposeAerisT(t);
  const h0 = AERIS_PICTURES[k0].height;
  const h1 = AERIS_PICTURES[k1].height;
  const smooth = f * f * (3 - 2 * f);
  return h0 + (h1 - h0) * smooth;
}

/**
 * Returns the target "next" card picture index (the picture after the one filling most of screen).
 */
export function getAerisNextCardIndex(t: number): number {
  const { k0, k1, k2, f } = decomposeAerisT(t);
  return f >= 0.5 ? k2 : k1;
}

export function getTargetSharpSize(
  canvasWidthDevicePx: number,
  isPhone: boolean
): AerisResolutionTier {
  if (canvasWidthDevicePx > 1100 && !isPhone) return 4096;
  if (canvasWidthDevicePx > 560) return 2048;
  return 1024;
}

export function computeCappedDpr(
  viewportW: number,
  viewportH: number,
  devicePixelRatio: number
): number {
  let dpr = Math.min(2, Math.max(1, devicePixelRatio || 1));
  while (dpr > 1 && viewportW * dpr * (viewportH * dpr) > 9_500_000) {
    dpr = Math.max(1, Number((dpr - 0.25).toFixed(2)));
  }
  return dpr;
}

export function stepAerisVelocity(
  speed: number,
  driftDirection: 1 | -1,
  dtSeconds: number,
  paused: boolean,
  reducedMotion: boolean
): number {
  const clampedSpeed = Math.max(-AERIS_MAX_SPEED, Math.min(AERIS_MAX_SPEED, speed));
  const target = paused || reducedMotion ? 0 : driftDirection * AERIS_DRIFT_SPEED;
  const dt = Math.max(0, Math.min(0.1, dtSeconds));
  const fasterThanDrift = Math.abs(clampedSpeed) > Math.abs(target);
  const rate = fasterThanDrift ? 1.6 : 0.8;
  const alpha = 1 - Math.exp(-dt * rate);
  const next = clampedSpeed + (target - clampedSpeed) * alpha;
  if (Math.abs(next - target) < 1e-4) return target;
  return next;
}

export function ringDistance(a: number, b: number): number {
  const diff = Math.abs(wrapAerisIndex(a) - wrapAerisIndex(b));
  return Math.min(diff, AERIS_RING_COUNT - diff);
}
