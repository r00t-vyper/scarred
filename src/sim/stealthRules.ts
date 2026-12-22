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

export type StealthCoverKind = 'open' | 'foliage' | 'solid';

/**
 * Classifies stealth line of sight between an observer and a target using two raycast checks:
 * - If a solid opaque block intersects before target distance -> 'solid' (true hard cover).
 * - Else if tree leaves / bushes / foliage intersect before target distance -> 'foliage' (soft concealment; AI walks over to inspect).
 * - Else -> 'open'.
 */
export function classifyStealthLineOfSight(
  solidHitDist: number | null,
  foliageHitDist: number | null,
  targetDistM: number,
): StealthCoverKind {
  const limit = Math.max(0.15, targetDistM - 0.35);
  if (solidHitDist !== null && solidHitDist < limit) return 'solid';
  if (foliageHitDist !== null && foliageHitDist < limit) return 'foliage';
  return 'open';
}

export interface StealthWitnessSample {
  id: string;
  isSameTown: boolean;
  isSameGroup: boolean;
  distToVictimM: number;
  distToPlayerM: number;
  coverToVictim: StealthCoverKind;
  coverToPlayer: StealthCoverKind;
  seesVictim: boolean;
}

export interface StealthAttackResponse {
  stealthAssassination: boolean;
  townTurnedHostile: boolean;
  reputationDelta: number;
  immediateAggroIds: string[];
  investigators: Array<{ id: string; reason: 'witness_kill' | 'foliage_spot' | 'sound' }>;
}

/**
 * Evaluates how town NPCs & groupmates react when the player attacks/assassinates an NPC.
 * - Crouching/prone behind solid blocks with a quiet weapon = true stealth assassination (0 rep loss, no instant town aggro).
 * - Witness sees victim get shot + player in open LOS (or close by in town) = easily discovered -> whole town turns hostile & rep drops.
 * - Player behind trees/foliage = NPC walks over to investigate and discover you -> once discovered, rep drops & town turns hostile.
 */
export function evaluateStealthAttackResponse(input: {
  playerStance: 'stand' | 'crouch' | 'prone';
  isQuietWeapon: boolean;
  killedVictim: boolean;
  victimInTown: boolean;
  playerInTown: boolean;
  witnesses: ReadonlyArray<StealthWitnessSample>;
}): StealthAttackResponse {
  const isLowStance = input.playerStance === 'crouch' || input.playerStance === 'prone';
  const immediateAggroIds: string[] = [];
  const investigators: Array<{ id: string; reason: 'witness_kill' | 'foliage_spot' | 'sound' }> = [];
  let townTurnedHostile = false;

  for (let i = 0; i < input.witnesses.length; i++) {
    const w = input.witnesses[i];
    const ally = w.isSameTown || w.isSameGroup;
    if (!ally) continue;

    // 1. Direct open line of sight to the player
    if (w.coverToPlayer === 'open') {
      const easyFindDist = w.seesVictim || input.playerInTown || !input.isQuietWeapon
        ? (isLowStance ? 20 : 30)
        : (isLowStance ? 11 : 18);
      if (w.distToPlayerM <= easyFindDist) {
        immediateAggroIds.push(w.id);
        if (w.isSameTown && input.victimInTown) townTurnedHostile = true;
        continue;
      }
    }

    // 2. Player is hidden behind tree leaves / foliage
    if (w.coverToPlayer === 'foliage') {
      if (w.distToPlayerM <= (isLowStance ? 4.8 : 7.5) && (w.seesVictim || !input.isQuietWeapon)) {
        // Too close behind thin brush — spotted immediately!
        immediateAggroIds.push(w.id);
        if (w.isSameTown && input.victimInTown) townTurnedHostile = true;
        continue;
      }
      if (w.seesVictim || !input.isQuietWeapon || w.distToPlayerM <= 18) {
        investigators.push({ id: w.id, reason: 'foliage_spot' });
        continue;
      }
    }

    // 3. Player is behind solid blocks (wall/building/crate)
    if (w.coverToPlayer === 'solid') {
      // Loud gunshots or close witnesses who saw the victim drop will investigate cautiously
      if (!input.isQuietWeapon && w.distToPlayerM <= 34) {
        investigators.push({ id: w.id, reason: 'sound' });
      } else if (w.seesVictim && w.distToVictimM <= 18 && w.distToPlayerM <= 15) {
        investigators.push({ id: w.id, reason: 'witness_kill' });
      } else if (!isLowStance && w.distToPlayerM <= 6.5) {
        investigators.push({ id: w.id, reason: 'sound' });
      }
    }
  }

  // Loud standing unsuppressed attack in town always draws town alertness even if no one had direct LOS
  if (!input.isQuietWeapon && input.victimInTown && input.witnesses.length > 0 && immediateAggroIds.length === 0) {
    for (const w of input.witnesses) {
      if (w.isSameTown && w.distToVictimM <= 36 && !investigators.some((inv) => inv.id === w.id)) {
        investigators.push({ id: w.id, reason: 'sound' });
      }
    }
  }

  // If ANY town witness discovered the player, escalate the entire town!
  if (townTurnedHostile) {
    for (const w of input.witnesses) {
      if (w.isSameTown && !immediateAggroIds.includes(w.id)) {
        immediateAggroIds.push(w.id);
      }
    }
  }

  const caught = immediateAggroIds.length > 0;
  const stealthAssassination = !caught && isLowStance;
  const reputationDelta = caught && input.victimInTown
    ? (input.killedVictim ? -35 : -25)
    : 0;

  return {
    stealthAssassination,
    townTurnedHostile,
    reputationDelta,
    immediateAggroIds,
    investigators,
  };
}

/**
 * Checks whether an investigating NPC walking toward a suspected shooter's spot
 * has now discovered the player (revealing them & triggering town aggro + rep drop).
 */
export function shouldInvestigatorDiscoverPlayer(
  distToPlayerM: number,
  coverToPlayer: StealthCoverKind,
  playerStance: 'stand' | 'crouch' | 'prone',
): boolean {
  if (coverToPlayer === 'solid') return false;
  if (coverToPlayer === 'foliage') {
    const foliageRevealDist = playerStance === 'prone' ? 4.2 : playerStance === 'crouch' ? 5.8 : 8.2;
    return distToPlayerM <= foliageRevealDist;
  }
  const openRevealDist = playerStance === 'prone' ? 14 : playerStance === 'crouch' ? 19 : 26;
  return distToPlayerM <= openRevealDist;
}

