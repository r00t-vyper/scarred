/**
 * Modular AI mind state machine and shared head/body kinematics solver.
 * Intentionally decoupled from any character model, texture, outfit, or weapon visuals
 * so AI hostility and behavior can change on any human-like entity without swapping its mesh.
 */

export type AiMindArchetype =
  | 'passive'
  | 'neutral_guard'
  | 'defensive_survivor'
  | 'hostile_raider'
  | 'fleeing';

export type AiTactic =
  | 'idle'
  | 'patrol'
  | 'engage_ranged'
  | 'engage_melee'
  | 'retreat'
  | 'flee';

export type AiThreatTargetKind = 'none' | 'player' | 'infected' | 'raider';

export interface AiMindState {
  archetype: AiMindArchetype;
  hostileToPlayer: boolean;
  alertLevel: number;
  threatMemorySec: number;
  lastThreatX: number;
  lastThreatZ: number;
  targetKind: AiThreatTargetKind;
  preferredRangeM: number;
  aggression: number;
  fleeHpRatio: number;
  hasRangedWeapon: boolean;
  headYaw: number;
  bodyYaw: number;
}

export interface CreateAiMindOptions {
  hostileToPlayer?: boolean;
  preferredRangeM?: number;
  aggression?: number;
  fleeHpRatio?: number;
  hasRangedWeapon?: boolean;
  bodyYaw?: number;
}

const TWO_PI = Math.PI * 2;

export function normalizeAngleRad(angle: number): number {
  let a = (angle + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
}

export function clampNum(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function createAiMind(archetype: AiMindArchetype, opts?: CreateAiMindOptions): AiMindState {
  const defaultAggression =
    archetype === 'hostile_raider'
      ? 0.92
      : archetype === 'neutral_guard'
        ? 0.65
        : archetype === 'defensive_survivor'
          ? 0.55
          : archetype === 'fleeing'
            ? 0.05
            : 0.2;

  const defaultFlee =
    archetype === 'fleeing'
      ? 1.0
      : archetype === 'passive'
        ? 0.55
        : archetype === 'defensive_survivor'
          ? 0.24
          : archetype === 'neutral_guard'
            ? 0.12
            : 0.08;

  const defaultRange = opts?.hasRangedWeapon === false ? 1.85 : archetype === 'hostile_raider' ? 16 : 13;

  return {
    archetype,
    hostileToPlayer: opts?.hostileToPlayer ?? archetype === 'hostile_raider',
    alertLevel: archetype === 'hostile_raider' ? 0.35 : 0,
    threatMemorySec: 0,
    lastThreatX: 0,
    lastThreatZ: 0,
    targetKind: 'none',
    preferredRangeM: opts?.preferredRangeM ?? defaultRange,
    aggression: clampNum(opts?.aggression ?? defaultAggression, 0, 1),
    fleeHpRatio: clampNum(opts?.fleeHpRatio ?? defaultFlee, 0, 1),
    hasRangedWeapon: opts?.hasRangedWeapon ?? true,
    headYaw: 0,
    bodyYaw: opts?.bodyYaw ?? 0,
  };
}

/**
 * Transitions an AI mind into hostile combat against the player (or alert state)
 * without mutating any visual appearance, texture, outfit, or weapon identity.
 */
export function provokeAiMind(
  mind: AiMindState,
  threatX: number,
  threatZ: number,
  opts?: { memorySec?: number; escalateToRaiderMind?: boolean },
): AiMindState {
  mind.hostileToPlayer = true;
  mind.alertLevel = 1.0;
  mind.threatMemorySec = Math.max(mind.threatMemorySec, opts?.memorySec ?? 28);
  mind.lastThreatX = threatX;
  mind.lastThreatZ = threatZ;
  mind.targetKind = 'player';
  if (mind.archetype === 'passive' || mind.archetype === 'fleeing') {
    mind.archetype = mind.hasRangedWeapon ? 'defensive_survivor' : 'neutral_guard';
  } else if (opts?.escalateToRaiderMind) {
    mind.archetype = 'hostile_raider';
  }
  mind.aggression = Math.max(mind.aggression, mind.hasRangedWeapon ? 0.72 : 0.58);
  return mind;
}

export function stepAiMindMemory(
  mind: AiMindState,
  dt: number,
  canSeeThreat: boolean,
  threatX?: number,
  threatZ?: number,
  calmsDownWhenExpired = false,
): void {
  const safeDt = Math.max(0, dt);
  if (canSeeThreat) {
    mind.alertLevel = clampNum(mind.alertLevel + safeDt * 3.2, 0, 1);
    mind.threatMemorySec = Math.max(mind.threatMemorySec, 12);
    if (threatX !== undefined) mind.lastThreatX = threatX;
    if (threatZ !== undefined) mind.lastThreatZ = threatZ;
    return;
  }

  if (mind.threatMemorySec > 0) {
    mind.threatMemorySec = Math.max(0, mind.threatMemorySec - safeDt);
  }
  const decayRate = mind.threatMemorySec > 0 ? 0.12 : 0.35;
  mind.alertLevel = clampNum(mind.alertLevel - safeDt * decayRate, 0, 1);

  if (calmsDownWhenExpired && mind.threatMemorySec <= 0 && mind.alertLevel <= 0.01) {
    mind.hostileToPlayer = false;
    mind.targetKind = 'none';
  }
}

export function selectAiTactic(
  mind: AiMindState,
  hpRatio: number,
  distToThreatM: number,
  hasThreat: boolean,
  hasAmmo = true,
): AiTactic {
  if (!hasThreat) {
    return mind.alertLevel > 0.25 ? 'patrol' : 'idle';
  }
  if (mind.archetype === 'fleeing' || hpRatio <= mind.fleeHpRatio) {
    return 'flee';
  }
  if (mind.hasRangedWeapon && hasAmmo) {
    if (distToThreatM < Math.max(2.6, mind.preferredRangeM * 0.36) && mind.aggression < 0.85) {
      return 'retreat';
    }
    return 'engage_ranged';
  }
  return 'engage_melee';
}

export interface HeadBodyAngleInput {
  aimYaw: number;
  aimPitch: number;
  currentBodyYaw: number;
  moving: boolean;
  dt: number;
  deadZoneRad?: number;
  maxHeadYawRad?: number;
  maxHeadPitchRad?: number;
  bodyFollowRate?: number;
  movingFollowRate?: number;
}

export interface HeadBodyAngleResult {
  bodyYaw: number;
  /** Relative head yaw in radians relative to bodyYaw, clamped to [-maxHeadYawRad, +maxHeadYawRad]. */
  headYaw: number;
  /** Clamped pitch in radians in [-maxHeadPitchRad, +maxHeadPitchRad]. */
  headPitch: number;
}

/**
 * Realistic head/body yaw solver with a central dead-zone:
 * - While standing still inside +/-deadZoneRad (~24 deg), ONLY the head rotates.
 * - Beyond the dead-zone, the body smoothly turns to catch up without snapping.
 * - Head yaw is strictly clamped to +/-maxHeadYawRad (~58 deg) so characters never owl-turn 180 deg.
 * - While moving, the torso aligns much more rapidly with the direction of travel/aim.
 */
export function computeHeadBodyAngles(
  input: HeadBodyAngleInput,
  out?: HeadBodyAngleResult,
): HeadBodyAngleResult {
  const deadZone = input.deadZoneRad ?? 0.42;
  const maxHeadYaw = input.maxHeadYawRad ?? 1.02;
  const maxHeadPitch = input.maxHeadPitchRad ?? 0.72;
  const followRate = input.bodyFollowRate ?? 7.8;
  const movingRate = input.movingFollowRate ?? 10.5;
  const dt = Math.max(0, Math.min(0.12, input.dt));

  let bodyYaw = input.currentBodyYaw;
  let diff = normalizeAngleRad(input.aimYaw - bodyYaw);

  if (input.moving) {
    const t = 1 - Math.exp(-movingRate * dt);
    bodyYaw = normalizeAngleRad(bodyYaw + diff * t);
  } else if (Math.abs(diff) > deadZone) {
    const excess = diff > 0 ? diff - deadZone : diff + deadZone;
    const t = 1 - Math.exp(-followRate * dt);
    bodyYaw = normalizeAngleRad(bodyYaw + excess * t);
    // Hard anatomical guard so rapid mouse flicks can't leave the head backwards even for a frame
    const postDiff = normalizeAngleRad(input.aimYaw - bodyYaw);
    if (Math.abs(postDiff) > maxHeadYaw) {
      bodyYaw = normalizeAngleRad(input.aimYaw - Math.sign(postDiff) * maxHeadYaw);
    }
  }

  diff = normalizeAngleRad(input.aimYaw - bodyYaw);
  const headYaw = clampNum(diff, -maxHeadYaw, maxHeadYaw);
  const headPitch = clampNum(input.aimPitch, -maxHeadPitch, maxHeadPitch);

  if (out) {
    out.bodyYaw = bodyYaw;
    out.headYaw = headYaw;
    out.headPitch = headPitch;
    return out;
  }
  return { bodyYaw, headYaw, headPitch };
}

/**
 * Pure helper for 3rd-person camera pull-in target distance.
 */
export function computeCameraClampTarget(
  hit: boolean,
  hitDistM: number,
  desiredDistM: number,
  marginM = 0.24,
  minDistM = 0.52,
): number {
  if (!hit) return desiredDistM;
  return clampNum(hitDistM - marginM, minDistM, desiredDistM);
}

/**
 * Asymmetric exponential damper with deadband hysteresis to eliminate 3rd-person camera vibration.
 * Pulls forward immediately/fast when occluded by a block or leaf, eases back out calmly when clear.
 */
export function smoothCameraDistance(
  currentDist: number,
  targetDist: number,
  dt: number,
  occluded: boolean,
): number {
  const delta = targetDist - currentDist;
  // Deadband eliminates 1-2px micro-jitter near edges or leaf borders
  if (Math.abs(delta) < 0.015) return currentDist;
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const rate = occluded || delta < 0 ? 22.0 : 6.2;
  const t = 1 - Math.exp(-rate * safeDt);
  const next = currentDist + delta * t;
  return Math.abs(targetDist - next) < 0.01 ? targetDist : next;
}

export type HumanTacticalMode = 'wander' | 'aggro' | 'stealth' | 'defend';

export interface HumanTacticalInput {
  hpRatio: number;
  hasThreat: boolean;
  canSeeThreat: boolean;
  alertLevel: number;
  threatMemorySec: number;
  distToThreatM: number;
  preferredRangeM: number;
  aggression: number;
  hasRangedWeapon: boolean;
  alliesNearby: number;
  enemiesNearby: number;
  nearDefendAnchor: boolean;
  isGuardRole?: boolean;
  hasSoundSuspicion?: boolean;
  inCover?: boolean;
  /** Optional deterministic personality bias in [0, 1] (<0.32 favors stealth flanking). */
  stealthTrait?: number;
}

export interface HumanTacticalPosture {
  crouch: boolean;
  speedMult: number;
  aimBias: number;
  coverSeekRadiusM: number;
  fireBurstMult: number;
  shouldFlank: boolean;
}

/**
 * Selects the smartest tactical mode for any human AI (raider or frontier NPC)
 * across four distinct behaviors: wander, aggro, stealth/hide, and defend.
 */
export function selectHumanTacticalMode(input: HumanTacticalInput): HumanTacticalMode {
  const hp = clampNum(input.hpRatio, 0, 1);
  const aggr = clampNum(input.aggression, 0, 1);

  if (!input.hasThreat && !input.hasSoundSuspicion) {
    if (input.isGuardRole && input.nearDefendAnchor && input.alertLevel > 0.25) {
      return 'defend';
    }
    if (input.threatMemorySec > 0.5 && input.alertLevel > 0.28) {
      return input.nearDefendAnchor ? 'defend' : 'stealth';
    }
    return 'wander';
  }

  // Heard gunshot/footstep or lost LOS with active threat memory: crouch-creep & flank/hide
  if (!input.canSeeThreat && (input.hasSoundSuspicion || input.threatMemorySec > 0.5)) {
    if (input.nearDefendAnchor && (input.isGuardRole || hp < 0.55)) {
      return 'defend';
    }
    return 'stealth';
  }

  // Wounded tactical self-preservation: fall back to defend cover or break LOS into stealth hide
  if (hp < 0.42) {
    return input.nearDefendAnchor || input.inCover ? 'defend' : 'stealth';
  }

  // Outnumbered: defend choke/anchor or go stealth to flank from cover
  const outnumbered = input.enemiesNearby > input.alliesNearby + 1;
  if (outnumbered && aggr < 0.86) {
    return input.nearDefendAnchor ? 'defend' : 'stealth';
  }

  // Guard/defender archetype holding territory against approaching threat
  if (input.isGuardRole && input.nearDefendAnchor && input.distToThreatM > 8 && aggr < 0.78) {
    return 'defend';
  }

  // Stealth-inclined ambusher when threat is still at mid/long range or unaware
  if (
    input.hasRangedWeapon &&
    (input.stealthTrait ?? 0) > 0.68 &&
    input.distToThreatM > Math.max(10, input.preferredRangeM * 0.75) &&
    !input.inCover
  ) {
    return 'stealth';
  }

  // Healthy + sightline + advantage/aggression -> full aggro push & flank
  if (input.hasThreat && (input.canSeeThreat || input.alertLevel > 0.65)) {
    return 'aggro';
  }

  return input.nearDefendAnchor ? 'defend' : 'wander';
}

export function getHumanTacticalPosture(
  mode: HumanTacticalMode,
  inCover: boolean,
): HumanTacticalPosture {
  switch (mode) {
    case 'aggro':
      return {
        crouch: false,
        speedMult: 1.12,
        aimBias: 1.0,
        coverSeekRadiusM: 6.5,
        fireBurstMult: 1.32,
        shouldFlank: true,
      };
    case 'stealth':
      return {
        crouch: true,
        speedMult: 0.62,
        aimBias: 0.75,
        coverSeekRadiusM: 12.0,
        fireBurstMult: 0.82,
        shouldFlank: true,
      };
    case 'defend':
      return {
        crouch: inCover,
        speedMult: 0.78,
        aimBias: 0.92,
        coverSeekRadiusM: 9.0,
        fireBurstMult: 1.15,
        shouldFlank: false,
      };
    case 'wander':
    default:
      return {
        crouch: false,
        speedMult: 0.68,
        aimBias: 0.15,
        coverSeekRadiusM: 4.0,
        fireBurstMult: 0.5,
        shouldFlank: false,
      };
  }
}

