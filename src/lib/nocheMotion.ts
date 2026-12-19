export interface StreetPieceDef {
  id: string;
  u0: number;
  u1: number;
  signLabel: string;
  order: number; // lower drawn first (inner first, outer on top)
}

/**
 * Eight vertical slices matching Noche Viva's exact horizontal proportions,
 * ordered inner-to-outer so outer slices render on top during fan-out.
 */
export const HERO_SLICES: StreetPieceDef[] = [
  { id: 'A', u0: 0, u1: 0.2045, signLabel: 'CAPTURE', order: 7 },
  { id: 'B', u0: 0.2045, u1: 0.325, signLabel: 'MEMORY', order: 5 },
  { id: 'C', u0: 0.325, u1: 0.35, signLabel: 'LINKS', order: 3 },
  { id: 'D', u0: 0.35, u1: 0.372, signLabel: 'GRAPH', order: 1 },
  { id: 'E', u0: 0.372, u1: 0.628, signLabel: 'CONTEXT', order: 0 },
  { id: 'F', u0: 0.628, u1: 0.76, signLabel: 'INTENT', order: 2 },
  { id: 'G', u0: 0.76, u1: 0.805, signLabel: 'REVIEW', order: 4 },
  { id: 'H', u0: 0.805, u1: 1, signLabel: 'CLARITY', order: 6 },
];

export const HOLD_SECONDS = 0.4;
export const INTRO_DURATION = 1.17;
export const PLATE_ASPECT = 1.506;
export const CURTAIN_HALF_GAP_RATIO = 8.5 / 664;
export const WINDOW_MARGIN_RATIO = 8 / 664;

/** 30 fps outward curtain displacement (normalized by 664px reference width) */
const CURTAIN_S_CURVE = [
  0, 0, 1, 2, 3, 6, 10, 15, 22, 30, 40, 51, 64, 79, 95, 112, 129, 148,
  166.5, 185, 203.5, 222, 240.5, 259, 277.5, 296, 314.5, 333, 351.5,
].map((v) => v / 664);

/** 30 fps shared piece fan-out progress curve */
const PIECE_P_CURVE = [
  0, 0.005, 0.012, 0.019, 0.021, 0.03, 0.043, 0.061, 0.082, 0.109, 0.141, 0.176,
  0.216, 0.261, 0.308, 0.358, 0.41, 0.464, 0.518, 0.573, 0.626, 0.678, 0.727,
  0.773, 0.814, 0.852, 0.885, 0.915, 0.938, 0.958, 0.972, 0.983, 0.992, 0.996,
  0.999, 1,
];

/** 30 fps day-to-night crossfade starting from reel frame 113 */
const NIGHT_CURVE = [
  0, 0.02, 0.04, 0.05, 0.07, 0.09, 0.11, 0.14, 0.18, 0.21, 0.26, 0.3,
  0.36, 0.41, 0.48, 0.54, 0.6, 0.67, 0.74, 0.79, 0.85, 0.91, 0.98, 1,
];

/** 30 fps camera tilt pan curve starting from reel frame 116 (normalized by 139.75) */
const PAN_CURVE = [
  0, 0.25, 0.5, 1.25, 2.5, 4.25, 6.5, 9.5, 13.25, 17.5, 22.5, 28.25, 34.25,
  40.75, 47.75, 55.25, 62.75, 70.5, 78.5, 86.5, 94.25, 101.5, 108.5, 114.75,
  120.75, 125.75, 130.25, 133.75, 136.5, 138.5, 139.5, 139.75,
].map((v) => v / 139.75);

/** 30 fps rising ledge top (fraction of viewport height) starting from reel frame 137 */
const LEDGE_TOP_CURVE = [
  1.02, 0.978, 0.95, 0.921, 0.895, 0.871, 0.851, 0.834, 0.818, 0.807, 0.801, 0.799,
];

export function sampleCurve(table: readonly number[], indexFloat: number): number {
  if (table.length === 0) return 0;
  if (indexFloat <= 0) return table[0];
  const last = table.length - 1;
  if (indexFloat >= last) return table[last];
  const i0 = Math.floor(indexFloat);
  const frac = indexFloat - i0;
  return table[i0] * (1 - frac) + table[i0 + 1] * frac;
}

export function getCurtainShiftFraction(tAfterHold: number): number {
  return sampleCurve(CURTAIN_S_CURVE, tAfterHold * 30);
}

export function getPieceProgress(tAfterHold: number, leadSeconds: number): number {
  return sampleCurve(PIECE_P_CURVE, (tAfterHold + leadSeconds) * 30);
}

export function getScrollState(scrollProgress: number): {
  nightAmount: number;
  panAmount: number;
  ledgeTopFraction: number;
} {
  const clamped = Math.max(0, Math.min(1, scrollProgress));
  const k = 113 + clamped * 35;
  return {
    nightAmount: sampleCurve(NIGHT_CURVE, k - 113),
    panAmount: sampleCurve(PAN_CURVE, k - 116),
    ledgeTopFraction: sampleCurve(LEDGE_TOP_CURVE, k - 137),
  };
}

/**
 * Critically damped spring step matching Noche Viva's exact omega = 9 motion response.
 */
export function stepSpring(
  current: number,
  velocity: number,
  target: number,
  dtSeconds: number
): { value: number; velocity: number; settled: boolean } {
  const omega = 9;
  const dt = Math.min(0.05, Math.max(0, dtSeconds));
  const accel = omega * omega * (target - current) - 2 * omega * velocity;
  const nextVel = velocity + accel * dt;
  const nextVal = current + nextVel * dt;

  if (Math.abs(target - nextVal) < 1e-4 && Math.abs(nextVel) < 1e-4) {
    return { value: target, velocity: 0, settled: true };
  }
  return { value: nextVal, velocity: nextVel, settled: false };
}

/**
 * Computes column travel distance and direction toward screen center on resize.
 */
export function computePieceLayout(
  piece: StreetPieceDef,
  viewportWidth: number,
  plateLeft: number,
  plateWidth: number
): { travel: number; direction: -1 | 0 | 1; leadSeconds: number } {
  const xStart = Math.max(0, plateLeft + piece.u0 * plateWidth);
  const xEnd = Math.min(viewportWidth, plateLeft + piece.u1 * plateWidth);
  const visMid = xEnd > xStart ? (xStart + xEnd) * 0.5 : plateLeft + ((piece.u0 + piece.u1) * 0.5) * plateWidth;
  const c = visMid / Math.max(viewportWidth, 1);

  if (piece.u0 <= 0.5 && piece.u1 >= 0.5) {
    return { travel: 0, direction: 0, leadSeconds: Math.max(0, 0.25 * 0.41) };
  }

  const travel = 0.93 * Math.abs(c - 0.5) * viewportWidth;
  const direction: -1 | 1 = c < 0.5 ? 1 : -1; // left pieces start shifted +x (toward center), right pieces -x
  const leadSeconds = Math.max(0, 0.25 * (0.41 - travel / Math.max(viewportWidth, 1)));
  return { travel, direction, leadSeconds };
}
