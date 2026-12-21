/**
 * Pure, decoupled rules for:
 * - Melee tap-vs-hold charge deadzone & animation-lock timing
 * - Modern stealth acoustic footprint & smooth FOV awareness buildup
 * - Radial offscreen compass/world-marker projection (no clamped axis distortion)
 * - AI swim-to-land shoreline exit jumping check
 */

export const MELEE_CHARGE_DEADZONE_SEC = 0.22;
export const MELEE_CHARGE_FULL_SEC = 0.62;

/** Returns 0..1 visual/damage charge factor. Strictly 0 during the tap deadzone. */
export function computeMeleeChargeAlpha(heldSec: number): number {
  if (!Number.isFinite(heldSec) || heldSec <= MELEE_CHARGE_DEADZONE_SEC) return 0;
  return Math.max(0, Math.min(1, (heldSec - MELEE_CHARGE_DEADZONE_SEC) / (MELEE_CHARGE_FULL_SEC - MELEE_CHARGE_DEADZONE_SEC)));
}

/** True only when the player genuinely held past the deadzone into heavy-charge territory. */
export function isHeavyMeleeCharge(heldSec: number): boolean {
  return Number.isFinite(heldSec) && heldSec >= MELEE_CHARGE_DEADZONE_SEC + 0.16;
}

/** Returns weapon noise rating in dB and effective AI alert radius in meters. */
export function computeWeaponStealthProfile(
  weaponCode: string,
  suppressed: boolean,
  baseMuzzleDb: number,
): { db: number; zombieAlertM: number; raiderAlertM: number; wildlifeSpookM: number; isQuiet: boolean } {
  if (weaponCode === 'wpn_slingshot') {
    return { db: 38, zombieAlertM: 4.5, raiderAlertM: 3.5, wildlifeSpookM: 7, isQuiet: true };
  }
  if (weaponCode === 'wpn_hunting_bow' || weaponCode === 'wpn_crossbow_tactical') {
    return { db: 44, zombieAlertM: 6.5, raiderAlertM: 5.5, wildlifeSpookM: 10, isQuiet: true };
  }
  if (suppressed) {
    const db = Math.max(58, Math.min(92, baseMuzzleDb * 0.62));
    return { db, zombieAlertM: 14, raiderAlertM: 12, wildlifeSpookM: 14, isQuiet: true };
  }
  const db = Math.max(115, baseMuzzleDb);
  const loudScale = Math.max(0.9, Math.min(1.8, db / 145));
  return {
    db,
    zombieAlertM: Math.round(52 * loudScale),
    raiderAlertM: Math.round(48 * loudScale),
    wildlifeSpookM: Math.round(62 * loudScale),
    isQuiet: false,
  };
}

export interface StealthAwarenessInput {
  distM: number;
  maxVisRangeM: number;
  cosFov: number; // dot(toPlayer, aiForward)
  stance: 'stand' | 'crouch' | 'prone';
  hasLos: boolean;
  isMoving: boolean;
  alreadyAlerted: boolean;
}

/**
 * Smooth detection meter delta (per second) — balances tense stealth sneaking
 * without blind AI or instant laser-vision snapping from peripheral edges.
 */
export function computeStealthDetectionRate(inp: StealthAwarenessInput): number {
  if (!inp.hasLos || inp.maxVisRangeM <= 0.1) return -0.32;
  const distNorm = inp.distM / inp.maxVisRangeM;
  if (distNorm >= 1.0) return -0.25;

  // Rear blind spot unless practically touching
  const minCos = inp.alreadyAlerted ? -0.55 : inp.stance === 'prone' ? 0.34 : inp.stance === 'crouch' ? 0.24 : 0.08;
  if (inp.cosFov < minCos && inp.distM > (inp.stance === 'stand' ? 3.2 : 1.75)) {
    return -0.28;
  }

  const distFactor = Math.max(0.25, 1.55 - distNorm * 1.25);
  const fovFactor = inp.cosFov >= 0.72 ? 1.25 : inp.cosFov >= 0.25 ? 0.85 : 0.45;
  const stanceFactor = inp.stance === 'prone' ? 0.42 : inp.stance === 'crouch' ? 0.62 : 1.05;
  const motionFactor = inp.isMoving ? 1.18 : 0.72;
  const closeInstant = inp.distM < (inp.stance === 'stand' ? 4.2 : 2.3) && inp.cosFov > -0.15 ? 2.4 : 1.0;

  return Math.max(0.18, distFactor * fovFactor * stanceFactor * motionFactor * closeInstant * 0.92);
}

/**
 * Projects a camera-local direction vector (localX right, localY up, localZ forward<0)
 * onto the viewport rectangle boundary along its TRUE radial angle.
 * Works cleanly for targets straight left, right, above, below, and directly behind!
 */
export function projectRadialViewportEdge(
  localX: number,
  localY: number,
  localZ: number,
  minPctX = 5,
  maxPctX = 95,
  minPctY = 8,
  maxPctY = 92,
): { screenX: number; screenY: number; angleRad: number } {
  const isBehind = localZ > 0;
  let dx = localX;
  let dy = isBehind ? -Math.max(localZ, Math.abs(localY)) : localY;
  // If dead behind and perfectly centered, gently bias slightly right so arrow stays crisp
  if (isBehind && Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) {
    dx = 0;
    dy = -1;
  }
  const mag = Math.hypot(dx, dy);
  const nx = mag > 1e-5 ? dx / mag : 0;
  const ny = mag > 1e-5 ? dy / mag : 1;

  const halfW = (maxPctX - minPctX) * 0.5;
  const halfH = (maxPctY - minPctY) * 0.5;
  const cx = (minPctX + maxPctX) * 0.5;
  const cy = (minPctY + maxPctY) * 0.5;

  const tx = Math.abs(nx) > 1e-5 ? halfW / Math.abs(nx) : Infinity;
  const ty = Math.abs(ny) > 1e-5 ? halfH / Math.abs(ny) : Infinity;
  const t = Math.min(tx, ty);

  return {
    screenX: Math.max(minPctX, Math.min(maxPctX, cx + nx * t)),
    screenY: Math.max(minPctY, Math.min(maxPctY, cy - ny * t)),
    angleRad: Math.atan2(-ny, nx),
  };
}

/**
 * Checks whether a swimming entity moving along (fwdX, fwdZ) is pressing against
 * a climbable solid shoreline bank so it can leap cleanly out of the water.
 */
export function shouldAiJumpOutOfWater(
  isSolidAt: (worldX: number, worldY: number, worldZ: number) => boolean,
  x: number,
  y: number,
  z: number,
  fwdX: number,
  fwdZ: number,
  reachM = 0.68,
): boolean {
  const len = Math.hypot(fwdX, fwdZ);
  if (len < 1e-4) return false;
  const nx = fwdX / len;
  const nz = fwdZ / len;
  const px = x + nx * reachM;
  const pz = z + nz * reachM;

  // Solid bank at shin/waist height ahead AND headroom clear above it
  const lowBlocked = isSolidAt(px, y + 0.15, pz) || isSolidAt(px, y + 0.62, pz);
  const headClear = !isSolidAt(px, y + 1.55, pz) && !isSolidAt(px, y + 2.05, pz);
  return lowBlocked && headClear;
}
