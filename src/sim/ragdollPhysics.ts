/**
 * Pure weighty, slope-conforming ragdoll physics for humanoids (including prone crawlers)
 * and quadruped/serpentine wildlife.
 *
 * Zero Three.js or DOM dependencies so simulation and unit tests share one physics solver.
 * Multi-point ground sampling keeps corpses resting flush on terrain slopes, stairs, and curbs
 * without sinking through the ground or hovering stiffly in midair.
 */

export type RagdollZone = 'head' | 'torso' | 'limb';

export interface HumanoidRagdollState {
  settled: boolean;
  settleTime: number;
  isCrawler: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
  vrx: number;
  vrz: number;
  /** Pitch correction (rad) conformed smoothly to terrain slope under torso. */
  slopePitch: number;
  /** Roll correction (rad) conformed smoothly to terrain slope laterally. */
  slopeRoll: number;
  /** Target rest height above ground surface so chest/pelvis sit flush without clipping. */
  restOffsetY: number;
  /** World-space impulse wake bounce scale (damps quickly after corpse shots/chops). */
  joltTimer: number;
  dirSign: number;
  fallBack: number;
  splayL: number;
  splayR: number;
  kneeL: number;
  kneeR: number;
  elbowL: number;
  elbowR: number;
  headYaw: number;
  headPitch: number;
  yawOffset: number;
  /** Mass factor (higher = heavier drop, less bounce, less corpse kick). */
  mass: number;
}

export interface SlopeSample {
  floorDeltaY: number;
  slopePitch: number;
  slopeRoll: number;
}

function clampFiniteDelta(gY: number, refY: number, fallback: number): number {
  if (!Number.isFinite(gY)) return fallback;
  const d = gY - refY;
  // Ignore roofs above or deep abyss drops below so corpses never teleport up/down
  if (d < -2.6 || d > 1.35) return fallback;
  return d;
}

/**
 * Multi-point ground sampling for a lying body. Computes the supporting plane height
 * plus clamped pitch & roll angles so the ragdoll conforms to hills and stairs without clipping.
 */
export function sampleBodySlope(
  entityX: number,
  entityY: number,
  entityZ: number,
  entityYaw: number,
  localX: number,
  localZ: number,
  dirLocalX: number,
  dirLocalZ: number,
  halfLen: number,
  halfWid: number,
  sampleGroundY?: (wx: number, wz: number) => number,
  out?: SlopeSample,
): SlopeSample {
  if (!sampleGroundY) {
    if (out) {
      out.floorDeltaY = 0;
      out.slopePitch = 0;
      out.slopeRoll = 0;
      return out;
    }
    return { floorDeltaY: 0, slopePitch: 0, slopeRoll: 0 };
  }
  const cosY = Math.cos(entityYaw);
  const sinY = Math.sin(entityYaw);

  const cx = entityX + localX * cosY + localZ * sinY;
  const cz = entityZ - localX * sinY + localZ * cosY;
  const centerD = clampFiniteDelta(sampleGroundY(cx, cz), entityY, 0);

  const dLenX = dirLocalX * halfLen;
  const dLenZ = dirLocalZ * halfLen;
  const flx = localX + dLenX;
  const flz = localZ + dLenZ;
  const blx = localX - dLenX;
  const blz = localZ - dLenZ;
  const frontD = clampFiniteDelta(sampleGroundY(entityX + flx * cosY + flz * sinY, entityZ - flx * sinY + flz * cosY), entityY, centerD);
  const backD = clampFiniteDelta(sampleGroundY(entityX + blx * cosY + blz * sinY, entityZ - blx * sinY + blz * cosY), entityY, centerD);

  const dWidX = -dirLocalZ * halfWid;
  const dWidZ = dirLocalX * halfWid;
  const rlx = localX + dWidX;
  const rlz = localZ + dWidZ;
  const llx = localX - dWidX;
  const llz = localZ - dWidZ;
  const rightD = clampFiniteDelta(sampleGroundY(entityX + rlx * cosY + rlz * sinY, entityZ - rlx * sinY + rlz * cosY), entityY, centerD);
  const leftD = clampFiniteDelta(sampleGroundY(entityX + llx * cosY + llz * sinY, entityZ - llx * sinY + llz * cosY), entityY, centerD);

  // Average supporting plane, lifted slightly if center crowns above ends so torso never clips through hilltops
  const endAvg = (frontD + backD) * 0.5;
  const sideAvg = (leftD + rightD) * 0.5;
  const floorDeltaY = Math.max(centerD, endAvg, sideAvg) * 0.65 + centerD * 0.35;

  const spanL = Math.max(0.25, halfLen * 2);
  const spanW = Math.max(0.25, halfWid * 2);
  const slopePitch = Math.max(-0.48, Math.min(0.48, -Math.atan2(frontD - backD, spanL)));
  const slopeRoll = Math.max(-0.42, Math.min(0.42, Math.atan2(rightD - leftD, spanW)));
  if (out) {
    out.floorDeltaY = floorDeltaY;
    out.slopePitch = slopePitch;
    out.slopeRoll = slopeRoll;
    return out;
  }
  return { floorDeltaY, slopePitch, slopeRoll };
}

export function createHumanoidRagdoll(
  id: number,
  yaw: number,
  impulseX = 0,
  impulseZ = 0,
  zone: RagdollZone = 'torso',
  alreadyLongDead = false,
  isCrawler = false,
  mass = 1.0,
): HumanoidRagdollState {
  const safeId = Math.abs(Math.round(id)) | 0;
  const h = ((safeId * 2654435761) >>> 0) / 4294967296;
  const h2 = (((safeId + 17) * 2246822519) >>> 0) / 4294967296;
  const dirSign = h > 0.5 ? 1 : -1;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const localImpX = impulseX * cosY - impulseZ * sinY;
  const localImpZ = impulseX * sinY + impulseZ * cosY;
  const impMag = Math.hypot(localImpX, localImpZ);
  const hasImp = impMag > 0.05;
  const invMass = 1 / Math.max(0.55, Math.min(2.6, mass));

  // Crawlers are already face-down prone — collapse straight onto the dirt instead of snapping upright!
  const fallBack = isCrawler
    ? 1
    : hasImp
      ? localImpZ >= 0 ? 1 : -1
      : zone === 'head' ? -1 : h2 > 0.44 ? -1 : 1;

  const pushScale = (zone === 'head' ? 1.25 : zone === 'limb' ? 0.85 : 1.05) * invMass;
  const clampedImpX = hasImp ? Math.max(-2.4, Math.min(2.4, localImpX * 0.62)) : dirSign * (0.14 + h * 0.24);
  const clampedImpZ = hasImp ? Math.max(-2.6, Math.min(2.6, localImpZ * 0.68)) : fallBack * (0.18 + h2 * 0.26);
  const restOffsetY = isCrawler ? 0.14 : 0.16;
  const targetRx = fallBack * (Math.PI * 0.5 - 0.04);
  const initRx = isCrawler ? Math.PI * 0.5 - 0.10 : alreadyLongDead ? targetRx : 0;
  const initRz = isCrawler ? dirSign * (0.04 + h * 0.08) : alreadyLongDead ? dirSign * (0.10 + h * 0.18) : 0;

  return {
    settled: alreadyLongDead,
    settleTime: alreadyLongDead ? 1 : 0,
    isCrawler,
    x: alreadyLongDead ? clampedImpX * 0.12 : 0,
    y: isCrawler ? 0.22 : alreadyLongDead ? restOffsetY : 0,
    z: isCrawler ? -0.58 : alreadyLongDead ? clampedImpZ * 0.1 : 0,
    vx: alreadyLongDead ? 0 : clampedImpX * pushScale * (isCrawler ? 0.55 : 1),
    vy: alreadyLongDead ? 0 : (isCrawler ? 0.35 : (zone === 'head' ? 1.25 : 0.82) + h * 0.28) * invMass,
    vz: alreadyLongDead ? 0 : clampedImpZ * pushScale * (isCrawler ? 0.55 : 1),
    rx: initRx,
    rz: initRz,
    vrx: alreadyLongDead ? 0 : (isCrawler ? 0.85 : fallBack * (3.6 + h2 * 1.9) * pushScale),
    vrz: alreadyLongDead ? 0 : dirSign * (isCrawler ? 0.45 : 0.48 + h * 0.62) * invMass,
    slopePitch: 0,
    slopeRoll: 0,
    restOffsetY,
    joltTimer: 0,
    dirSign,
    fallBack,
    splayL: 0.44 + h * 0.44,
    splayR: 0.38 + h2 * 0.48,
    kneeL: 0.22 + (safeId % 3) * 0.25,
    kneeR: 0.16 + ((safeId + 1) % 3) * 0.22,
    elbowL: -0.45 - h * 0.5,
    elbowR: -0.36 - h2 * 0.48,
    headYaw: dirSign * (0.24 + h * 0.42),
    headPitch: fallBack * -0.18,
    yawOffset: dirSign * (h2 - 0.5) * 0.22,
    mass: Math.max(0.55, Math.min(2.6, mass)),
  };
}

/**
 * Integrates one weighty ragdoll frame with gravity, angular momentum, slope-conformed
 * floor collision, single heavy damped thud, and sleep settlement without jitter.
 */
export function stepHumanoidRagdoll(
  rg: HumanoidRagdollState,
  dt: number,
  localFloorOffsetY = 0,
  targetSlopePitch = 0,
  targetSlopeRoll = 0,
): { poseE: number; passedFlat: boolean } {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const gravity = 16.5 * (0.85 + 0.15 * rg.mass);
  rg.vy -= gravity * clampedDt;
  rg.x += rg.vx * clampedDt;
  rg.y += rg.vy * clampedDt;
  rg.z += rg.vz * clampedDt;
  if (rg.joltTimer > 0) rg.joltTimer = Math.max(0, rg.joltTimer - clampedDt);

  // Smooth angular gravity pull toward the flat ground plane
  const targetRx = rg.fallBack * (Math.PI * 0.5 - 0.04) + targetSlopePitch * 0.85;
  const pullTorque = rg.isCrawler ? 10.5 : 14.8;
  rg.vrx += rg.fallBack * pullTorque * clampedDt;
  rg.rx += rg.vrx * clampedDt;
  rg.rz += rg.vrz * clampedDt;

  const passedFlat = rg.fallBack > 0 ? rg.rx >= targetRx : rg.rx <= targetRx;
  if (passedFlat) {
    rg.rx = targetRx;
    if (Math.abs(rg.vrx) > 1.55) {
      // Single heavy thud rebound — never rubbery or glitchy
      rg.vrx *= -0.12;
      rg.vy = Math.max(rg.vy, 0.22);
    } else {
      rg.vrx = 0;
    }
  }

  const maxRz = 0.30 + Math.abs(targetSlopeRoll);
  const clampRz = rg.rz;
  if (Math.abs(clampRz) > maxRz) {
    rg.rz = Math.sign(clampRz) * maxRz;
    rg.vrz *= -0.14;
  }

  // Smoothly align body slope angles once touching the ground
  const flatFrac = Math.min(1, Math.abs(rg.rx) / (Math.PI * 0.5));
  const slopeBlend = Math.min(1, clampedDt * (passedFlat ? 11.5 : 4.0));
  rg.slopePitch += (targetSlopePitch - rg.slopePitch) * slopeBlend;
  rg.slopeRoll += (targetSlopeRoll - rg.slopeRoll) * slopeBlend;

  const floorY = localFloorOffsetY + rg.restOffsetY * flatFrac;
  const onGround = rg.y <= floorY;
  if (onGround) {
    rg.y = floorY;
    if (rg.vy < -1.85) {
      rg.vy = Math.abs(rg.vy) * 0.12;
    } else {
      rg.vy = 0;
    }
    const groundDrag = Math.exp(-11.0 * clampedDt);
    rg.vx *= groundDrag;
    rg.vz *= groundDrag;
    rg.vrz *= groundDrag;
  } else {
    const airDrag = Math.exp(-1.8 * clampedDt);
    rg.vx *= airDrag;
    rg.vz *= airDrag;
  }

  const speedSq = rg.vx * rg.vx + rg.vy * rg.vy + rg.vz * rg.vz;
  if (
    passedFlat &&
    rg.y <= floorY + 0.015 &&
    speedSq < 0.012 &&
    Math.abs(rg.vrx) < 0.06 &&
    Math.abs(rg.vrz) < 0.06 &&
    rg.joltTimer <= 0
  ) {
    rg.settleTime += clampedDt;
    if (rg.settleTime >= 0.18) {
      rg.settled = true;
      rg.vx = 0;
      rg.vy = 0;
      rg.vz = 0;
      rg.vrx = 0;
      rg.vrz = 0;
      rg.slopePitch = targetSlopePitch;
      rg.slopeRoll = targetSlopeRoll;
      rg.rx = targetRx;
    }
  } else {
    rg.settleTime = 0;
  }

  const poseE = flatFrac * flatFrac * (3 - 2 * flatFrac);
  return { poseE, passedFlat };
}

/**
 * Wakes a resting or falling humanoid ragdoll with a weighty ballistic/melee impulse kick.
 */
export function applyHumanoidRagdollImpulse(
  rg: HumanoidRagdollState,
  entityYaw: number,
  worldIx: number,
  worldIy: number,
  worldIz: number,
  zone: RagdollZone = 'torso',
): void {
  const cosY = Math.cos(entityYaw);
  const sinY = Math.sin(entityYaw);
  const lx = worldIx * cosY - worldIz * sinY;
  const lz = worldIx * sinY + worldIz * cosY;
  const invMass = 1 / Math.max(0.55, rg.mass);
  const mult = zone === 'head' ? 0.95 : zone === 'limb' ? 0.85 : 0.72;
  rg.vx = Math.max(-2.6, Math.min(2.6, rg.vx + lx * invMass * mult));
  rg.vz = Math.max(-2.6, Math.min(2.6, rg.vz + lz * invMass * mult));
  rg.vy = Math.max(rg.vy, Math.min(1.35, Math.max(0.28, worldIy * invMass * 0.45)));
  // Subtle directional torque twitch when struck while dead
  const sign = lx >= 0 ? 1 : -1;
  rg.vrz = Math.max(-1.6, Math.min(1.6, rg.vrz + sign * 0.95 * invMass));
  if (zone === 'head') {
    rg.headYaw = Math.max(-0.9, Math.min(0.9, rg.headYaw + sign * 0.35));
    rg.headPitch = Math.max(-0.6, Math.min(0.6, rg.headPitch - 0.18));
  }
  rg.settled = false;
  rg.settleTime = 0;
  rg.joltTimer = 0.22;
}

// ── Quadruped & Serpentine Wildlife Ragdoll Physics ──────────────────────────

export interface QuadrupedRagdollState {
  settled: boolean;
  settleTime: number;
  isSnake: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Roll onto flank (0 -> sideSign * ~PI/2). */
  rz: number;
  vrz: number;
  /** Forward pitch conformed to ground slope. */
  slopePitch: number;
  slopeRoll: number;
  sideSign: number;
  restOffsetY: number;
  headDroop: number;
  headYaw: number;
  legSplay: number[];
  mass: number;
  joltTimer: number;
}

export function createQuadrupedRagdoll(
  id: number,
  yaw: number,
  bodyRadius: number,
  isSnake = false,
  impulseX = 0,
  impulseZ = 0,
  alreadyLongDead = false,
): QuadrupedRagdollState {
  const safeId = Math.abs(Math.round(id)) | 0;
  const h = ((safeId * 2654435761) >>> 0) / 4294967296;
  const h2 = (((safeId + 31) * 2246822519) >>> 0) / 4294967296;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const lx = impulseX * cosY - impulseZ * sinY;
  const lz = impulseX * sinY + impulseZ * cosY;
  const hasImp = Math.hypot(lx, lz) > 0.05;
  const sideSign = hasImp ? (lx >= 0 ? -1 : 1) : h > 0.5 ? 1 : -1;
  // Heavier animals (bear/elk/bison) fall with greater mass and less skidding
  const mass = isSnake ? 0.55 : Math.max(0.65, Math.min(2.8, 0.7 + bodyRadius * 2.6));
  const invMass = 1 / mass;
  const restOffsetY = isSnake ? 0.035 : Math.max(0.11, bodyRadius * 0.62);
  const targetRz = isSnake ? sideSign * 0.14 : sideSign * (Math.PI * 0.5 - 0.05);

  return {
    settled: alreadyLongDead,
    settleTime: alreadyLongDead ? 1 : 0,
    isSnake,
    x: alreadyLongDead && hasImp ? Math.max(-0.35, Math.min(0.35, lx * 0.08)) : 0,
    y: alreadyLongDead ? restOffsetY : 0,
    z: alreadyLongDead && hasImp ? Math.max(-0.35, Math.min(0.35, lz * 0.08)) : 0,
    vx: alreadyLongDead ? 0 : (hasImp ? Math.max(-2.0, Math.min(2.0, lx * 0.55)) : sideSign * 0.15) * invMass,
    vy: alreadyLongDead ? 0 : (isSnake ? 0.25 : 0.65 + h * 0.22) * invMass,
    vz: alreadyLongDead ? 0 : (hasImp ? Math.max(-2.0, Math.min(2.0, lz * 0.55)) : (h2 - 0.5) * 0.25) * invMass,
    rz: alreadyLongDead ? targetRz : 0,
    vrz: alreadyLongDead ? 0 : sideSign * (isSnake ? 1.4 : (3.4 + h * 1.4) * invMass),
    slopePitch: 0,
    slopeRoll: 0,
    sideSign,
    restOffsetY,
    headDroop: isSnake ? 0.02 : 0.28 + h * 0.24,
    headYaw: sideSign * (0.22 + h2 * 0.32),
    legSplay: [
      0.24 + h * 0.32,
      -0.18 - h2 * 0.28,
      -0.28 - h * 0.26,
      0.2 + h2 * 0.3,
    ],
    mass,
    joltTimer: 0,
  };
}

export function stepQuadrupedRagdoll(
  rg: QuadrupedRagdollState,
  dt: number,
  localFloorOffsetY = 0,
  targetSlopePitch = 0,
  targetSlopeRoll = 0,
): { poseE: number; passedFlat: boolean } {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const gravity = 16.5 * (0.85 + 0.15 * rg.mass);
  rg.vy -= gravity * clampedDt;
  rg.x += rg.vx * clampedDt;
  rg.y += rg.vy * clampedDt;
  rg.z += rg.vz * clampedDt;
  if (rg.joltTimer > 0) rg.joltTimer = Math.max(0, rg.joltTimer - clampedDt);

  const targetRz = rg.isSnake
    ? rg.sideSign * 0.14
    : rg.sideSign * (Math.PI * 0.5 - 0.05);
  const torque = rg.isSnake ? 8.0 : 12.6 * (0.85 + 0.2 * rg.mass);
  rg.vrz += rg.sideSign * torque * clampedDt;
  rg.rz += rg.vrz * clampedDt;

  const passedFlat = rg.sideSign > 0 ? rg.rz >= targetRz : rg.rz <= targetRz;
  if (passedFlat) {
    rg.rz = targetRz;
    if (Math.abs(rg.vrz) > 1.35) {
      rg.vrz *= -0.10;
      rg.vy = Math.max(rg.vy, 0.18);
    } else {
      rg.vrz = 0;
    }
  }

  const maxAng = Math.max(0.2, Math.abs(targetRz));
  const flatFrac = Math.min(1, Math.abs(rg.rz) / maxAng);
  const slopeBlend = Math.min(1, clampedDt * (passedFlat ? 11.0 : 4.5));
  rg.slopePitch += (targetSlopePitch - rg.slopePitch) * slopeBlend;
  rg.slopeRoll += (targetSlopeRoll - rg.slopeRoll) * slopeBlend;

  const floorY = localFloorOffsetY + rg.restOffsetY * flatFrac;
  if (rg.y <= floorY) {
    rg.y = floorY;
    if (rg.vy < -1.7) {
      rg.vy = Math.abs(rg.vy) * 0.11;
    } else {
      rg.vy = 0;
    }
    const groundDrag = Math.exp(-11.5 * clampedDt);
    rg.vx *= groundDrag;
    rg.vz *= groundDrag;
  } else {
    const airDrag = Math.exp(-1.9 * clampedDt);
    rg.vx *= airDrag;
    rg.vz *= airDrag;
  }

  const speedSq = rg.vx * rg.vx + rg.vy * rg.vy + rg.vz * rg.vz;
  if (passedFlat && rg.y <= floorY + 0.015 && speedSq < 0.01 && Math.abs(rg.vrz) < 0.06 && rg.joltTimer <= 0) {
    rg.settleTime += clampedDt;
    if (rg.settleTime >= 0.18) {
      rg.settled = true;
      rg.vx = 0;
      rg.vy = 0;
      rg.vz = 0;
      rg.vrz = 0;
      rg.slopePitch = targetSlopePitch;
      rg.slopeRoll = targetSlopeRoll;
      rg.rz = targetRz;
    }
  } else {
    rg.settleTime = 0;
  }

  const poseE = flatFrac * flatFrac * (3 - 2 * flatFrac);
  return { poseE, passedFlat };
}

export function applyQuadrupedRagdollImpulse(
  rg: QuadrupedRagdollState,
  entityYaw: number,
  worldIx: number,
  worldIy: number,
  worldIz: number,
): void {
  const cosY = Math.cos(entityYaw);
  const sinY = Math.sin(entityYaw);
  const lx = worldIx * cosY - worldIz * sinY;
  const lz = worldIx * sinY + worldIz * cosY;
  const invMass = 1 / Math.max(0.55, rg.mass);
  rg.vx = Math.max(-2.2, Math.min(2.2, rg.vx + lx * invMass * 0.68));
  rg.vz = Math.max(-2.2, Math.min(2.2, rg.vz + lz * invMass * 0.68));
  rg.vy = Math.max(rg.vy, Math.min(1.1, Math.max(0.24, worldIy * invMass * 0.4)));
  rg.vrz = Math.max(-1.4, Math.min(1.4, rg.vrz + (lx >= 0 ? -1 : 1) * 0.7 * invMass));
  rg.settled = false;
  rg.settleTime = 0;
  rg.joltTimer = 0.22;
}
