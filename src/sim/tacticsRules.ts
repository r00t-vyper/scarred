/**
 * Pure tactical math helpers: oriented crawler hitbox, slide slope physics,
 * jump/landing/slide pitch tilt, scope sway coupled to bullet direction,
 * and 3D directional audio attenuation/muffle parameters.
 */

export interface CrawlerHitResult {
  hit: boolean;
  dist: number;
  zone: 'head' | 'torso' | 'limbs';
  hx: number;
  hy: number;
  hz: number;
}

/**
 * Oriented horizontal hitbox test for crawling zombies aligned along `yaw`.
 * Head sits toward the front (+sin(yaw), +cos(yaw)), torso in center, legs behind.
 */
export function testCrawlerHitbox(
  ox: number,
  oy: number,
  oz: number,
  ndx: number,
  ndy: number,
  ndz: number,
  maxEntityDist: number,
  cx: number,
  cyBase: number,
  cz: number,
  yaw: number,
): CrawlerHitResult {
  const miss: CrawlerHitResult = { hit: false, dist: Infinity, zone: 'torso', hx: 0, hy: 0, hz: 0 };
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);

  // Exact anatomical spheres matching infectedRenderer crawler pose:
  // bodyGroup.rotation.x = Math.PI/2 - 0.10, position = (0, 0.28, -0.58)
  const parts: ReadonlyArray<{ offF: number; offY: number; r: number; zone: 'head' | 'torso' | 'limbs' }> = [
    { offF: 0.84, offY: 0.42, r: 0.24, zone: 'head' },
    { offF: 0.40, offY: 0.36, r: 0.29, zone: 'torso' },
    { offF: 0.06, offY: 0.31, r: 0.25, zone: 'torso' },
    { offF: -0.34, offY: 0.26, r: 0.23, zone: 'limbs' },
  ];

  let best: CrawlerHitResult | null = null;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const px = cx + fx * p.offF;
    const py = cyBase + p.offY;
    const pz = cz + fz * p.offF;

    const ex = px - ox;
    const ey = py - oy;
    const ez = pz - oz;
    const proj = ex * ndx + ey * ndy + ez * ndz;
    if (proj < -p.r || proj > maxEntityDist + p.r) continue;
    const clampedT = Math.max(0, Math.min(maxEntityDist, proj));
    const hx = ox + ndx * clampedT;
    const hy = oy + ndy * clampedT;
    const hz = oz + ndz * clampedT;
    const dSq = (hx - px) * (hx - px) + (hy - py) * (hy - py) + (hz - pz) * (hz - pz);
    if (dSq <= p.r * p.r) {
      if (!best || clampedT < best.dist || (Math.abs(clampedT - best.dist) < 0.08 && p.zone === 'head')) {
        best = { hit: true, dist: clampedT, zone: p.zone, hx, hy, hz };
      }
    }
  }
  return best ?? miss;
}

/**
 * Computes smooth slide speed step along `(dirX, dirZ)` accounting for terrain slope.
 * `slopeDot` = signed height drop per meter along slide direction (> 0 downhill, < 0 uphill).
 */
export function computeSlideSpeedStep(
  curSpeed: number,
  slopeDropPerM: number,
  dt: number,
): { nextSpeed: number; keepSliding: boolean } {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  if (slopeDropPerM < -0.09) {
    // Going uphill: sharply bleed momentum and exit slide cleanly without jolting
    const next = Math.max(0, curSpeed - (18.0 + Math.abs(slopeDropPerM) * 24.0) * clampedDt);
    return { nextSpeed: next, keepSliding: slopeDropPerM >= -0.22 && next > 3.2 };
  }
  if (slopeDropPerM > 0.08) {
    // Going downhill: gravity sustains and gently accelerates the slide up to a realistic cap
    const boost = Math.min(11.5, curSpeed + (slopeDropPerM * 9.2 - 1.35) * clampedDt);
    const next = Math.max(2.6, boost);
    return { nextSpeed: next, keepSliding: true };
  }
  // Flat terrain: smooth realistic kinetic friction deceleration
  const next = Math.max(0, curSpeed - 6.8 * clampedDt);
  return { nextSpeed: next, keepSliding: next > 2.35 };
}

/**
 * Deterministic subtle scope sway coupled identically to reticle visuals and bullet angles.
 */
export function computeScopeSway(
  timeSec: number,
  swayFactor: number,
  isZoomedOptic: boolean,
): { pxX: number; pxY: number; yawOffsetRad: number; pitchOffsetRad: number } {
  const baseAmp = isZoomedOptic ? 0.0042 : 0.0018;
  const clamped = Math.max(0.2, Math.min(2.8, swayFactor));
  const angX = Math.sin(timeSec * 1.27) * baseAmp * clamped + Math.sin(timeSec * 2.63) * baseAmp * 0.28 * clamped;
  const angY = Math.cos(timeSec * 1.07) * baseAmp * 0.82 * clamped + Math.sin(timeSec * 3.19) * baseAmp * 0.22 * clamped;
  const pxScale = isZoomedOptic ? 1150 : 950;
  return {
    pxX: angX * pxScale,
    pxY: -angY * pxScale,
    yawOffsetRad: -angX,
    pitchOffsetRad: angY,
  };
}

export type AudioOutputPreset = 'headphones' | 'tv';

export interface SpatialAudioParams {
  gain: number;
  pan: number;
  lowpassHz: number;
  reverbSend: number;
  audible: boolean;
}

/**
 * Calculates directional stereo pan, distance attenuation, muffle cutoff Hz, and reverb send
 * for any 3D sound source relative to the listener, tailored for Headphones vs TV presets.
 */
export function computeSpatialAudioParams(
  listenerX: number,
  listenerY: number,
  listenerZ: number,
  listenerYaw: number,
  srcX: number,
  srcY: number,
  srcZ: number,
  maxDistM: number,
  preset: AudioOutputPreset = 'headphones',
  spatialStrength = 1.0,
): SpatialAudioParams {
  const dx = srcX - listenerX;
  const dy = srcY - listenerY;
  const dz = srcZ - listenerZ;
  const dist = Math.hypot(dx, dy, dz);
  if (dist >= maxDistM) {
    return { gain: 0, pan: 0, lowpassHz: 450, reverbSend: 0.9, audible: false };
  }

  // Listener right vector matching character forward = (-sin(yaw), -cos(yaw))
  const rightX = Math.cos(listenerYaw);
  const rightZ = -Math.sin(listenerYaw);
  const horiz = Math.hypot(dx, dz);
  const rawPan = horiz > 0.05 ? (dx * rightX + dz * rightZ) / horiz : 0;
  const width = (preset === 'headphones' ? 1.0 : 0.62) * Math.max(0, Math.min(1.25, spatialStrength));
  const pan = Math.max(-1, Math.min(1, rawPan * width));

  const normD = Math.max(0, Math.min(1, dist / Math.max(1, maxDistM)));
  const invCurve = (1 - normD) * (1 - normD);
  const gain = preset === 'tv'
    ? Math.max(0.02, invCurve * 0.9 + (1 - normD) * 0.1)
    : Math.max(0.01, invCurve);

  // Distant sounds lose high frequencies naturally (air absorption / muffle)
  const topHz = preset === 'headphones' ? 14500 : 8800;
  const lowpassHz = Math.round(520 + (topHz - 520) * Math.pow(1 - normD, 1.8));
  const reverbSend = Math.min(0.95, 0.18 + normD * 0.72);
  return { gain, pan, lowpassHz, reverbSend, audible: gain > 0.012 };
}

/**
 * Computes subtle pitch bounce on jump takeoff, landing dip, and sliding blend.
 */
export function computeJumpLandSlidePitch(
  jumpBobVel: number,
  landingDip: number,
  slideAlpha: number,
  slideShakePhase: number,
): number {
  const takeoffPitch = Math.max(-0.026, Math.min(0.038, jumpBobVel * 0.0135));
  const landDipPitch = -Math.min(0.056, Math.max(0, landingDip) * 0.038);
  const slidePitch = slideAlpha * (0.028 + Math.sin(slideShakePhase) * 0.006);
  return takeoffPitch + landDipPitch + slidePitch;
}

/**
 * Classifies a melee hit into 'head' | 'torso' | 'limbs' based on hit elevation relative to target body height
 * and horizontal aim angle offset.
 */
export function resolveMeleeHitZone(
  aimWorldY: number,
  targetBaseY: number,
  targetHeight: number,
  isCrawler = false,
): 'head' | 'torso' | 'limbs' {
  const h = Math.max(0.45, targetHeight);
  const rel = (aimWorldY - targetBaseY) / h;
  if (isCrawler) {
    if (rel >= 0.62) return 'head';
    if (rel <= 0.28) return 'limbs';
    return 'torso';
  }
  if (rel >= 0.78) return 'head';
  if (rel <= 0.42) return 'limbs';
  return 'torso';
}

/**
 * Computes melee damage accounting for independent helmet vs body armor coverage:
 * - Unhelmeted armored zombie takes FULL normal damage to head.
 * - Helmeted zombie protects head; body armor protects torso independently.
 * - Limbs are unarmored.
 */
export function resolveMeleeArmorMitigation(
  zone: 'head' | 'torso' | 'limbs',
  headArmorClass: number,
  torsoArmorClass: number,
  bluntMitigation: number,
  rawDamage: number,
): { stoppedByArmor: boolean; damageMultiplier: number } {
  const mit = Math.max(0, Math.min(0.75, bluntMitigation));
  if (zone === 'head') {
    if (headArmorClass >= 2) {
      return { stoppedByArmor: true, damageMultiplier: Math.max(0.28, 1 - mit * 0.85) };
    }
    return { stoppedByArmor: false, damageMultiplier: 1.0 };
  }
  if (zone === 'torso') {
    if (torsoArmorClass >= 2) {
      return { stoppedByArmor: true, damageMultiplier: Math.max(0.25, 1 - mit * 0.9) };
    }
    if (torsoArmorClass === 1) {
      return { stoppedByArmor: false, damageMultiplier: Math.max(0.65, 1 - mit * 0.45) };
    }
    return { stoppedByArmor: false, damageMultiplier: 1.0 };
  }
  return { stoppedByArmor: false, damageMultiplier: rawDamage > 0 ? 1.0 : 1.0 };
}

/**
 * Tracks minimal displacement against a block or block/slab mix and triggers a jump in the movement direction.
 */
export function computeStuckBlockJump(
  movedDistM: number,
  wantMove: boolean,
  stuckTimerSec: number,
  dt: number,
  curVy: number,
): { nextStuckTimer: number; shouldJump: boolean } {
  if (!wantMove) {
    return { nextStuckTimer: 0, shouldJump: false };
  }
  const minExpected = Math.max(0.012, 0.55 * Math.min(0.05, Math.max(0.001, dt)));
  if (movedDistM < minExpected) {
    const next = stuckTimerSec + dt;
    if (next >= 0.28 && Math.abs(curVy) < 0.45) {
      return { nextStuckTimer: 0.0, shouldJump: true };
    }
    return { nextStuckTimer: Math.min(2.0, next), shouldJump: false };
  }
  return { nextStuckTimer: Math.max(0, stuckTimerSec - dt * 2.5), shouldJump: false };
}

/**
 * Smooth 1st-person death camera collapse animation: rolls sideways, drops to ground height, and fades gently.
 */
export function computeDeathCameraPose(deathTimerSec: number): {
  eyeDropM: number;
  rollRad: number;
  pitchRad: number;
  fadeAlpha: number;
} {
  const t = Math.max(0, Math.min(2.2, deathTimerSec));
  const p = Math.min(1, t / 0.85);
  const eased = 1 - Math.pow(1 - p, 3);
  const bounce = t > 0.72 && t < 1.05 ? Math.sin((t - 0.72) * Math.PI / 0.33) * 0.06 : 0;
  return {
    eyeDropM: Math.max(0, eased * 1.18 - bounce * 0.4),
    rollRad: eased * 0.72 + bounce * 0.14,
    pitchRad: -eased * 0.38 + Math.sin(Math.min(1, t / 0.35) * Math.PI) * 0.22,
    fadeAlpha: Math.min(0.88, Math.max(0, (t - 0.25) / 1.15) * 0.88),
  };
}

/**
 * Computes the true eye/barrel origin offset when leaning so bullets, arrows, and block interactions
 * originate from the leaned camera view rather than clipping the cover edge beside the player torso.
 */
export function computeLeanedEyeOrigin(
  playerX: number,
  playerY: number,
  playerZ: number,
  eyeHeight: number,
  leanOffsetX: number,
  leanOffsetZ: number,
): { x: number; y: number; z: number } {
  return {
    x: playerX + leanOffsetX,
    y: playerY + eyeHeight,
    z: playerZ + leanOffsetZ,
  };
}

export interface CarDamageOutcome {
  nextHp: number;
  triggeredAlarm: boolean;
  exploded: boolean;
}

/**
 * Pure vehicle damage state transition: shooting a car risks triggering a zombie-drawing alarm
 * and depleting HP causes it to explode into a permanent charred wreck.
 */
export function computeCarDamageOutcome(
  currentHp: number,
  damage: number,
  alreadyAlarmed: boolean,
  alreadyExploded: boolean,
  alarmRoll01: number,
  hitCount: number,
): CarDamageOutcome {
  if (alreadyExploded) {
    return { nextHp: 0, triggeredAlarm: false, exploded: false };
  }
  const dmg = Math.max(1, damage);
  const nextHp = Math.max(0, currentHp - dmg);
  if (nextHp <= 0) {
    return { nextHp: 0, triggeredAlarm: false, exploded: true };
  }
  const triggeredAlarm = !alreadyAlarmed && hitCount >= 2;
  return { nextHp, triggeredAlarm, exploded: false };
}

/**
 * Pure swimming cadence & splash sizing helper supporting Shift sprint-swimming.
 */
export function computeSwimStrokeProfile(
  isFastSwim: boolean,
  speedMs: number,
  rand01: number,
): { intervalSec: number; splashIntensity: number; bubbleCount: number; noiseDb: number } {
  const j = Math.max(0, Math.min(1, rand01));
  if (isFastSwim && speedMs > 1.2) {
    return {
      intervalSec: 0.28 + j * 0.14,
      splashIntensity: 0.56 + j * 0.24,
      bubbleCount: 6 + Math.floor(j * 4),
      noiseDb: 82 + j * 10,
    };
  }
  return {
    intervalSec: 0.52 + j * 0.28,
    splashIntensity: 0.26 + j * 0.14,
    bubbleCount: 3 + Math.floor(j * 2),
    noiseDb: 58 + j * 8,
  };
}
