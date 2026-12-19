export interface CameraPose {
  th: number;
  r: number;
  yaw: number;
  y: number;
  pitch: number;
}

export interface HallFrameMeta {
  id: string;
  wall: 'outer' | 'inner';
  angle: number;
  radius: number;
  folioIndex: number;
}

export const OUTER_RADIUS = 18;
export const INNER_RADIUS = 12.2;
export const WALL_HEIGHT = 6.2;

export const PRINT_WIDTH = 1.36;
export const PRINT_HEIGHT = (1.36 * 763) / 567;
export const PRINT_Y = 1.95;

export const OUTER_COUNT = 36;
export const INNER_COUNT = 24;
export const SLOT_STEP = (Math.PI * 2) / OUTER_COUNT;

export const WALK_OFFSET_DESKTOP = 0.14;
export const WALK_OFFSET_PORTRAIT = 0.14 + 0.9 * SLOT_STEP;

export const FOCUS_GLIDE_SECONDS = 0.95;
export const WALK_SMOOTH_TAU = 0.36;

export function getWalkOffset(isPortraitSmall: boolean): number {
  return isPortraitSmall ? WALK_OFFSET_PORTRAIT : WALK_OFFSET_DESKTOP;
}

export function getWalkPose(th: number, isPortraitSmall: boolean): CameraPose {
  if (isPortraitSmall) {
    return { th, r: 15.4, yaw: -0.42, y: 1.9, pitch: -0.1 };
  }
  return { th, r: 15.6, yaw: -0.3, y: 1.92, pitch: -0.12 };
}

export function shortestAngleAround(angle: number, reference: number): number {
  let a = angle;
  while (a - reference > Math.PI) a -= Math.PI * 2;
  while (a - reference < -Math.PI) a += Math.PI * 2;
  return a;
}

export function getFocusPose(
  wall: 'outer' | 'inner',
  angle: number,
  currentTh: number,
  isPortraitSmall: boolean
): CameraPose {
  const targetTh = shortestAngleAround(angle, currentTh);
  if (isPortraitSmall) {
    return {
      th: targetTh,
      r: wall === 'outer' ? OUTER_RADIUS - 5.2 : INNER_RADIUS + 5.2,
      yaw: wall === 'outer' ? Math.PI / 2 : -Math.PI / 2,
      y: PRINT_Y - 1.05,
      pitch: 0,
    };
  }
  return {
    th: targetTh,
    r: wall === 'outer' ? OUTER_RADIUS - 4.26 : INNER_RADIUS + 4.26,
    yaw: wall === 'outer' ? Math.PI / 2 : -Math.PI / 2,
    y: PRINT_Y - 0.52,
    pitch: 0,
  };
}

/**
 * Multi-curve focus glide easing from Lanterns — Haunted Hall:
 * camera travel leads (quartic th, cubic r/y/pitch) while yaw turn lags smoothly (quadratic).
 */
export function interpolateFocusPose(
  from: CameraPose,
  to: CameraPose,
  t: number
): CameraPose {
  const clamped = Math.max(0, Math.min(1, t));
  const inv = 1 - clamped;
  const easeQuart = 1 - inv * inv * inv * inv;
  const easeQuad = 1 - inv * inv;
  const easeCubic = 1 - inv * inv * inv;

  return {
    th: from.th + (to.th - from.th) * easeQuart,
    r: from.r + (to.r - from.r) * easeCubic,
    yaw: from.yaw + (to.yaw - from.yaw) * easeQuad,
    y: from.y + (to.y - from.y) * easeCubic,
    pitch: from.pitch + (to.pitch - from.pitch) * easeCubic,
  };
}

export function stepWalkAngle(current: number, target: number, dtSeconds: number): number {
  const dt = Math.max(0, Math.min(0.1, dtSeconds));
  const alpha = 1 - Math.exp(-dt / WALK_SMOOTH_TAU);
  return current + (target - current) * alpha;
}

export function stepSlotTarget(
  currentTarget: number,
  walkOffset: number,
  deltaSlots: number
): number {
  return (Math.round((currentTarget - walkOffset) / SLOT_STEP) - deltaSlots) * SLOT_STEP + walkOffset;
}

/**
 * Maps clamped sticky hero scroll progress [0, 1] across one complete 360-degree corridor walk.
 */
export function getScrollWallAngle(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return clamped === 0 ? 0 : -clamped * Math.PI * 2;
}

export function buildHallFramesMeta(): HallFrameMeta[] {
  const frames: HallFrameMeta[] = [];

  for (let s = 0; s < OUTER_COUNT; s++) {
    frames.push({
      id: `outer-${s}`,
      wall: 'outer',
      angle: s * SLOT_STEP,
      radius: OUTER_RADIUS - 0.02,
      folioIndex: s % 9,
    });
  }

  const innerStep = (Math.PI * 2) / INNER_COUNT;
  for (let k = 0; k < INNER_COUNT; k++) {
    frames.push({
      id: `inner-${k}`,
      wall: 'inner',
      angle: (k + 0.5) * innerStep,
      radius: INNER_RADIUS + 0.02,
      folioIndex: (k + 4) % 9,
    });
  }

  return frames;
}

/**
 * Computes SVG minimap coordinates (viewBox 220x220 centered at 110,110) and active folio index.
 */
export function getMinimapRingState(
  th: number,
  yaw: number,
  r: number
): {
  cx: number;
  cy: number;
  coneDeg: number;
  activeFolioIndex: number;
} {
  const scale = 4.65;
  const cx = 110 + Math.cos(th) * r * scale;
  const cy = 110 + Math.sin(th) * r * scale;

  // Forward tangent is (sin th, -cos th), normal is (cos th, sin th)
  const dirX = Math.cos(yaw) * Math.sin(th) + Math.sin(yaw) * Math.cos(th);
  const dirZ = Math.cos(yaw) * -Math.cos(th) + Math.sin(yaw) * Math.sin(th);
  // In SVG where 0deg points UP (-Y): atan2(x, -y)
  const coneDeg = (Math.atan2(dirX, -dirZ) * 180) / Math.PI;

  const normalizedAngle = (((th - WALK_OFFSET_DESKTOP) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const slot = Math.round(normalizedAngle / SLOT_STEP) % 9;

  return {
    cx,
    cy,
    coneDeg,
    activeFolioIndex: (slot + 9) % 9,
  };
}
