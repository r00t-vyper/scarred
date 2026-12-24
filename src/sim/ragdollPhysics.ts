/**
 * True multi-particle Verlet physics ragdoll solver for humanoids (including prone crawlers),
 * articulated quadrupeds, and serpentine wildlife (rattlesnakes).
 *
 * Zero Three.js or DOM dependencies so simulation and unit tests share one physics solver.
 * Every bone particle integrates under gravity, momentum, terrain height collision,
 * optional voxel solid-wall collision, distance constraints, torso cross-bracing,
 * and anatomical joint bend limits.
 */

export type RagdollZone = 'head' | 'torso' | 'limb';

export interface RagdollSeveredFlags {
  head?: boolean;
  leftArm?: boolean;
  rightArm?: boolean;
  leftLeg?: boolean;
  rightLeg?: boolean;
}

export interface VerletParticle {
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  /** Inverse mass (0 = pinned/disabled). */
  invMass: number;
  /** Collision sphere radius in meters. */
  radius: number;
  /** Disabled when its parent limb/head has been severed. */
  active: boolean;
  /** True while resting against terrain/floor this substep. */
  onGround: boolean;
}

export interface VerletConstraint {
  a: number;
  b: number;
  restLen: number;
  /** Stiffness multiplier (0..1). */
  stiffness: number;
  /** Structural cross-brace vs visible limb bone. */
  structural?: boolean;
}

export interface VerletHingeLimit {
  /** Parent/root particle. */
  a: number;
  /** Joint pivot particle (knee/elbow/neck). */
  b: number;
  /** Distal child particle (foot/hand/head). */
  c: number;
  /** Minimum allowed cosine of angle between (a->b) and (b->c). -1 = free, 0 = 90°, 0.2 = ~78°. */
  minCos: number;
  stiffness: number;
  /** Optional anatomical 1-way bend plane constraint (prevents hyperextension/inversion). */
  bendDir?: 'knee' | 'elbow' | 'neck';
}

export const HR = {
  PELVIS: 0,
  SPINE: 1,
  CHEST: 2,
  HEAD: 3,
  L_SHOULDER: 4,
  R_SHOULDER: 5,
  L_ELBOW: 6,
  R_ELBOW: 7,
  L_HAND: 8,
  R_HAND: 9,
  L_HIP: 10,
  R_HIP: 11,
  L_KNEE: 12,
  R_KNEE: 13,
  L_FOOT: 14,
  R_FOOT: 15,
} as const;

export const QR = {
  PELVIS: 0,
  SPINE: 1,
  CHEST: 2,
  NECK: 3,
  HEAD: 4,
  LEG0_BASE: 5,
  LEG0_TIP: 6,
  LEG1_BASE: 7,
  LEG1_TIP: 8,
  LEG2_BASE: 9,
  LEG2_TIP: 10,
  LEG3_BASE: 11,
  LEG3_TIP: 12,
} as const;

export interface HumanoidRigDimensions {
  /** +1 when +X is character's left (npc/raider HUMANOID_SPEC), -1 when -X is left (infectedRenderer). */
  leftSign: 1 | -1;
  pelvisY: number;
  spineY: number;
  chestY: number;
  headY: number;
  shoulderX: number;
  shoulderY: number;
  upperArmLen: number;
  foreArmLen: number;
  hipX: number;
  hipY: number;
  thighLen: number;
  shinLen: number;
}

export const HUMANOID_DIMS_STANDARD: HumanoidRigDimensions = {
  leftSign: 1,
  pelvisY: 0.78,
  spineY: 1.04,
  chestY: 1.30,
  headY: 1.54,
  shoulderX: 0.28,
  shoulderY: 1.28,
  upperArmLen: 0.22,
  foreArmLen: 0.24,
  hipX: 0.11,
  hipY: 0.78,
  thighLen: 0.30,
  shinLen: 0.37,
};

export const HUMANOID_DIMS_INFECTED: HumanoidRigDimensions = {
  leftSign: -1,
  pelvisY: 0.74,
  spineY: 1.04,
  chestY: 1.26,
  headY: 1.50,
  shoulderX: 0.27,
  shoulderY: 1.26,
  upperArmLen: 0.28,
  foreArmLen: 0.26,
  hipX: 0.11,
  hipY: 0.70,
  thighLen: 0.34,
  shinLen: 0.36,
};

export interface HumanoidRagdollState {
  settled: boolean;
  settleTime: number;
  isCrawler: boolean;
  /** World origin (entity spawn/death reference) for local delta reporting. */
  originX: number;
  originY: number;
  originZ: number;
  entityYaw: number;
  leftSign: 1 | -1;
  mass: number;
  /** Real world-space Verlet bone particles (16 nodes: HR.*). */
  particles: VerletParticle[];
  /** Distance constraints including torso cross-braces. */
  constraints: VerletConstraint[];
  /** Anatomical joint bend clamps. */
  hinges: VerletHingeLimit[];
  /** Severed limb mask synced each frame. */
  severed: RagdollSeveredFlags;
  /** Derived local-space center offset relative to origin (for shadow & distance checks). */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Derived approximate torso pitch/roll for legacy slope callers. */
  rx: number;
  rz: number;
  slopePitch: number;
  slopeRoll: number;
  restOffsetY: number;
  joltTimer: number;
  fallBack: number;
  dirSign: number;
  lastStepDt: number;
  /** Optional world-space bounding center for contact shadow placement. */
  pelvisWorldX: number;
  pelvisWorldY: number;
  pelvisWorldZ: number;
  chestWorldX: number;
  chestWorldY: number;
  chestWorldZ: number;
  /** Euphoria-style active neuromuscular collapse state (legs try to hold upright before buckling). */
  activeBalanceTimer: number;
  activeBalanceMax: number;
  balanceEnergy: number;
  isHeadshotKill: boolean;
  standPelvisHeight: number;
  standAnchorX: number;
  standAnchorZ: number;
  /** Brief neuromuscular stiffening timer triggered on non-instant kills and subsequent bullet impacts. */
  shotStiffenTimer: number;
  inWater?: boolean;
  waterSplashCooldown?: number;
}

export interface QuadrupedRagdollState {
  settled: boolean;
  settleTime: number;
  isSnake: boolean;
  originX: number;
  originY: number;
  originZ: number;
  entityYaw: number;
  mass: number;
  bodyRadius: number;
  bodyLength: number;
  restOffsetY: number;
  sideSign: number;
  /** Rest local anchor offsets (in entity-local space, +Z forward) copied from rig. */
  neckLocal: [number, number, number];
  legLocals: Array<[number, number, number]>;
  legLengths: number[];
  /** Real world-space Verlet particles (13 for quadrupeds, 6 for snakes). */
  particles: VerletParticle[];
  constraints: VerletConstraint[];
  hinges: VerletHingeLimit[];
  severed: RagdollSeveredFlags;
  /** Derived local-space center offset relative to origin. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rz: number;
  slopePitch: number;
  slopeRoll: number;
  joltTimer: number;
  lastStepDt: number;
  centerWorldX: number;
  centerWorldY: number;
  centerWorldZ: number;
  /** Brief neuromuscular stiffening timer triggered on fresh kills and bullet impacts. */
  shotStiffenTimer: number;
  inWater?: boolean;
  waterSplashCooldown?: number;
}

export interface SlopeSample {
  floorDeltaY: number;
  slopePitch: number;
  slopeRoll: number;
}

export type GroundSampleFn = (wx: number, wz: number) => number;
export type SolidVoxelFn = (wx: number, wy: number, wz: number) => boolean;

function clampFiniteDelta(gY: number, refY: number, fallback: number): number {
  if (!Number.isFinite(gY)) return fallback;
  const d = gY - refY;
  if (d < -2.6 || d > 1.35) return fallback;
  return d;
}

/**
 * Multi-point ground sampling helper (preserved for callers/tests inspecting terrain slope).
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
  sampleGroundY?: GroundSampleFn,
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

function localToWorld(
  ox: number,
  oy: number,
  oz: number,
  cosY: number,
  sinY: number,
  lx: number,
  ly: number,
  lz: number,
): [number, number, number] {
  return [
    ox + lx * cosY + lz * sinY,
    oy + ly,
    oz - lx * sinY + lz * cosY,
  ];
}

function mkParticle(x: number, y: number, z: number, mass: number, radius: number): VerletParticle {
  return {
    x,
    y,
    z,
    px: x,
    py: y,
    pz: z,
    invMass: mass > 0 ? 1 / mass : 0,
    radius,
    active: true,
    onGround: false,
  };
}

function dist3(a: VerletParticle, b: VerletParticle): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function addConstraint(
  list: VerletConstraint[],
  particles: VerletParticle[],
  a: number,
  b: number,
  stiffness = 1.0,
  structural = false,
): void {
  const restLen = Math.max(0.02, dist3(particles[a], particles[b]));
  list.push({ a, b, restLen, stiffness, structural });
}

function solveConstraints(
  particles: VerletParticle[],
  constraints: VerletConstraint[],
  iterations: number,
): void {
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < constraints.length; i++) {
      const c = constraints[i];
      const pa = particles[c.a];
      const pb = particles[c.b];
      if (!pa.active || !pb.active) continue;
      const wSum = pa.invMass + pb.invMass;
      if (wSum <= 0) continue;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const dz = pb.z - pa.z;
      const lenSq = dx * dx + dy * dy + dz * dz;
      if (lenSq < 1e-10) {
        pb.y += c.restLen * 0.5;
        continue;
      }
      const len = Math.sqrt(lenSq);
      const diff = ((len - c.restLen) / len) * c.stiffness;
      const wa = pa.invMass / wSum;
      const wb = pb.invMass / wSum;
      const corrX = dx * diff;
      const corrY = dy * diff;
      const corrZ = dz * diff;
      pa.x += corrX * wa;
      pa.y += corrY * wa;
      pa.z += corrZ * wa;
      pb.x -= corrX * wb;
      pb.y -= corrY * wb;
      pb.z -= corrZ * wb;
    }
  }
}

const _ARM_PART_INDICES = [HR.L_ELBOW, HR.R_ELBOW, HR.L_HAND, HR.R_HAND] as const;
const _LEG_PART_INDICES = [HR.L_KNEE, HR.R_KNEE, HR.L_FOOT, HR.R_FOOT] as const;
const _ESCAPE_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const _ESCAPE_RADII = [0.07, 0.14, 0.21, 0.28] as const;

interface TorsoBasis {
  ux: number; uy: number; uz: number;
  rx: number; ry: number; rz: number;
  fx: number; fy: number; fz: number;
}

const _torsoBasis: TorsoBasis = { ux: 0, uy: 1, uz: 0, rx: 1, ry: 0, rz: 0, fx: 0, fy: 0, fz: 1 };

function computeHumanoidTorsoBasis(
  particles: VerletParticle[],
  leftSign: 1 | -1,
): TorsoBasis | null {
  const pelvis = particles[HR.PELVIS];
  const chest = particles[HR.CHEST];
  const lSh = particles[HR.L_SHOULDER];
  const rSh = particles[HR.R_SHOULDER];
  if (!pelvis?.active || !chest?.active || !lSh?.active || !rSh?.active) return null;
  let ux = chest.x - pelvis.x;
  let uy = chest.y - pelvis.y;
  let uz = chest.z - pelvis.z;
  const uLen = Math.hypot(ux, uy, uz);
  if (uLen < 1e-4) return null;
  ux /= uLen; uy /= uLen; uz /= uLen;

  let rx = (rSh.x - lSh.x) * leftSign;
  let ry = (rSh.y - lSh.y) * leftSign;
  let rz = (rSh.z - lSh.z) * leftSign;
  const rLen = Math.hypot(rx, ry, rz);
  if (rLen < 1e-4) return null;
  rx /= rLen; ry /= rLen; rz /= rLen;

  let fx = uy * rz - uz * ry;
  let fy = uz * rx - ux * rz;
  let fz = ux * ry - uy * rx;
  const fLen = Math.hypot(fx, fy, fz);
  if (fLen < 1e-4) return null;
  fx /= fLen; fy /= fLen; fz /= fLen;

  _torsoBasis.ux = ux; _torsoBasis.uy = uy; _torsoBasis.uz = uz;
  _torsoBasis.rx = rx; _torsoBasis.ry = ry; _torsoBasis.rz = rz;
  _torsoBasis.fx = fx; _torsoBasis.fy = fy; _torsoBasis.fz = fz;
  return _torsoBasis;
}

/**
 * Position-only separation: moves both particles out of overlap AND shifts their
 * previous positions by the exact same delta so zero explosive Verlet energy is injected!
 */
function pushPairPosOnly(
  a: VerletParticle,
  b: VerletParticle,
  minDist: number,
  strength: number,
): void {
  if (!a.active || !b.active) return;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq >= minDist * minDist) return;
  const wSum = a.invMass + b.invMass;
  if (wSum <= 0) return;
  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-4 ? dx / dist : 1;
  const ny = dist > 1e-4 ? dy / dist : 0;
  const nz = dist > 1e-4 ? dz / dist : 0;
  const corr = ((minDist - dist) * strength) / wSum;
  const ax = nx * corr * a.invMass;
  const ay = ny * corr * a.invMass;
  const az = nz * corr * a.invMass;
  const bx = nx * corr * b.invMass;
  const by = ny * corr * b.invMass;
  const bz = nz * corr * b.invMass;
  a.x -= ax; a.y -= ay; a.z -= az;
  a.px -= ax; a.py -= ay; a.pz -= az;
  b.x += bx; b.y += by; b.z += bz;
  b.px += bx; b.py += by; b.pz += bz;
}

/** Position-only point-vs-capsule exclusion (adds zero artificial rebound velocity). */
function pushParticleOutOfCapsulePosOnly(
  p: VerletParticle,
  a: VerletParticle,
  b: VerletParticle,
  minR: number,
  strength: number,
): void {
  if (!p.active || !a.active || !b.active || p.invMass <= 0) return;
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0.5;
  if (abLenSq > 1e-6) {
    t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / abLenSq));
  }
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const dz = p.z - cz;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq >= minR * minR) return;
  const dist = Math.sqrt(distSq);
  let nx = 0, ny = 0, nz = 1;
  if (dist > 1e-4) {
    nx = dx / dist; ny = dy / dist; nz = dz / dist;
  } else {
    nx = p.x >= cx ? 1 : -1; ny = 0.1; nz = 0;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
  }
  const pen = (minR - dist) * strength;
  const sx = nx * pen * 0.90;
  const sy = ny * pen * 0.90;
  const sz = nz * pen * 0.90;
  p.x += sx; p.y += sy; p.z += sz;
  p.px += sx; p.py += sy; p.pz += sz;
  const tShare = pen * 0.05;
  const ax = nx * tShare * (1 - t), ay = ny * tShare * (1 - t), az = nz * tShare * (1 - t);
  const bx = nx * tShare * t, by = ny * tShare * t, bz = nz * tShare * t;
  a.x -= ax; a.y -= ay; a.z -= az;
  a.px -= ax; a.py -= ay; a.pz -= az;
  b.x -= bx; b.y -= by; b.z -= bz;
  b.px -= bx; b.py -= by; b.pz -= bz;
}

/** Gently enforces shoulder & hip anatomical cone limits relative to torso basis. */
function solveHumanoidJointCones(
  particles: VerletParticle[],
  basis: TorsoBasis,
  stiffenBoost = 1.0,
): void {
  const { ux, uy, uz, rx, ry, rz, fx, fy, fz } = basis;
  const clampCone = (
    rootIdx: number,
    distalIdx: number,
    minFwdDot: number,
    maxBackDot: number,
    maxInwardSide: number,
    sideSign: number,
    strength: number,
  ) => {
    const root = particles[rootIdx];
    const distP = particles[distalIdx];
    if (!root?.active || !distP?.active || distP.invMass <= 0) return;
    const dx = distP.x - root.x;
    const dy = distP.y - root.y;
    const dz = distP.z - root.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const inv = 1 / len;
    const dnx = dx * inv, dny = dy * inv, dnz = dz * inv;
    let cx = 0, cy = 0, cz = 0;

    // Prevent extreme backward twisting behind ribcage/spine
    const fwdDot = dnx * fx + dny * fy + dnz * fz;
    if (fwdDot < maxBackDot) {
      const push = (maxBackDot - fwdDot) * len * strength;
      cx += fx * push; cy += fy * push; cz += fz * push;
    } else if (fwdDot > minFwdDot) {
      const push = (fwdDot - minFwdDot) * len * strength;
      cx -= fx * push; cy -= fy * push; cz -= fz * push;
    }

    // Prevent legs/arms folding straight across/into torso centerline
    const sideDot = (dnx * rx + dny * ry + dnz * rz) * sideSign;
    if (sideDot < -maxInwardSide) {
      const push = (-maxInwardSide - sideDot) * len * strength * sideSign;
      cx += rx * push; cy += ry * push; cz += rz * push;
    }

    // Prevent knees lifting straight upward through abdomen while standing/collapsing
    const upDot = dnx * ux + dny * uy + dnz * uz;
    if ((rootIdx === HR.L_HIP || rootIdx === HR.R_HIP) && upDot > 0.58) {
      const push = (upDot - 0.58) * len * strength;
      cx -= ux * push; cy -= uy * push; cz -= uz * push;
    }

    if (cx !== 0 || cy !== 0 || cz !== 0) {
      const s = Math.min(1.0, stiffenBoost);
      distP.x += cx * s; distP.y += cy * s; distP.z += cz * s;
      distP.px += cx * s; distP.py += cy * s; distP.pz += cz * s;
    }
  };

  // Shoulders: allow generous natural forward reach, prevent arms snapping straight behind back
  clampCone(HR.L_SHOULDER, HR.L_ELBOW, 0.96, -0.52, 0.24, -1, 0.48);
  clampCone(HR.R_SHOULDER, HR.R_ELBOW, 0.96, -0.52, 0.24, 1, 0.48);
  // Hips: prevent legs folding straight into chest or inverting behind spine
  clampCone(HR.L_HIP, HR.L_KNEE, 0.88, -0.56, 0.22, -1, 0.56);
  clampCone(HR.R_HIP, HR.R_KNEE, 0.88, -0.56, 0.22, 1, 0.56);
}

function solveHingeLimits(
  particles: VerletParticle[],
  hinges: VerletHingeLimit[],
  leftSign: 1 | -1 = 1,
  stiffenMult = 1.0,
): void {
  const hasTorso = particles.length >= 16;
  const basis = hasTorso ? computeHumanoidTorsoBasis(particles, leftSign) : null;
  for (let i = 0; i < hinges.length; i++) {
    const h = hinges[i];
    const pa = particles[h.a];
    const pb = particles[h.b];
    const pc = particles[h.c];
    if (!pa.active || !pb.active || !pc.active) continue;
    const u1x = pb.x - pa.x;
    const u1y = pb.y - pa.y;
    const u1z = pb.z - pa.z;
    const u2x = pc.x - pb.x;
    const u2y = pc.y - pb.y;
    const u2z = pc.z - pb.z;
    const l1 = Math.hypot(u1x, u1y, u1z);
    const l2 = Math.hypot(u2x, u2y, u2z);
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const d1x = u1x / l1;
    const d1y = u1y / l1;
    const d1z = u1z / l1;
    const d2x = u2x / l2;
    const d2y = u2y / l2;
    const d2z = u2z / l2;

    const effStiff = Math.min(0.92, h.stiffness * stiffenMult);

    // 1. One-way anatomical bend plane + lateral anti-cave clamp (zero flamingo/sideways-snapped joints)
    if (basis && (h.bendDir === 'knee' || h.bendDir === 'elbow')) {
      const { fx, fy, fz, rx, ry, rz } = basis;
      const dot1 = d2x * d1x + d2y * d1y + d2z * d1z;
      const px = d2x - d1x * dot1;
      const py = d2y - d1y * dot1;
      const pz = d2z - d1z * dot1;
      const fwdBend = px * fx + py * fy + pz * fz;
      const sideBend = px * rx + py * ry + pz * rz;

      // Knee bends BACK only; Elbow bends FORWARD only (tightened tolerance)
      const invalidKnee = h.bendDir === 'knee' && fwdBend > 0.02;
      const invalidElbow = h.bendDir === 'elbow' && fwdBend < -0.02;
      if (invalidKnee || invalidElbow) {
        const excess = invalidKnee ? fwdBend - 0.02 : fwdBend + 0.02;
        const corr = excess * l2 * Math.min(0.78, effStiff * 1.25);
        const cx = fx * corr, cy = fy * corr, cz = fz * corr;
        pc.x -= cx; pc.y -= cy; pc.z -= cz;
        pc.px -= cx; pc.py -= cy; pc.pz -= cz;
      }

      // Clamp sideways knee caving-in / elbow varus-valgus twisting (keeps hinge realistic!)
      const maxLat = h.bendDir === 'knee' ? 0.22 : 0.34;
      if (Math.abs(sideBend) > maxLat) {
        const excessSide = sideBend > 0 ? sideBend - maxLat : sideBend + maxLat;
        const corr = excessSide * l2 * Math.min(0.65, effStiff);
        const cx = rx * corr, cy = ry * corr, cz = rz * corr;
        pc.x -= cx; pc.y -= cy; pc.z -= cz;
        pc.px -= cx; pc.py -= cy; pc.pz -= cz;
      }
    }

    // 2. Maximum bend angle clamp (tightened slightly while shot-stiffening)
    const minCosEff = stiffenMult > 1.05 ? Math.min(0.85, h.minCos + 0.28 * (stiffenMult - 1)) : h.minCos;
    const cosAng = d1x * d2x + d1y * d2y + d1z * d2z;
    if (cosAng < minCosEff) {
      const blend = (minCosEff - cosAng) * effStiff;
      const tx = pb.x + d1x * l2;
      const ty = pb.y + d1y * l2;
      const tz = pb.z + d1z * l2;
      const wSum = pa.invMass + pc.invMass;
      if (wSum <= 0) continue;
      const pull = Math.min(0.55, blend);
      const dx = (tx - pc.x) * pull;
      const dy = (ty - pc.y) * pull;
      const dz = (tz - pc.z) * pull;
      pc.x += dx; pc.y += dy; pc.z += dz;
      pc.px += dx * 0.65; pc.py += dy * 0.65; pc.pz += dz * 0.65;
    }
  }
  if (basis) {
    solveHumanoidJointCones(particles, basis, stiffenMult);
  }
}

/**
 * Filtered position-only limb-to-torso and limb-to-limb self-collision solver.
 * Uses zero-velocity-injection push-out so elbows, hands, knees, and feet never pass
 * through the torso or each other and NEVER cause physics collision explosions.
 */
function solveLimbTorsoExclusion(particles: VerletParticle[]): void {
  if (particles.length < 16) return;
  const pelvis = particles[HR.PELVIS];
  const spine = particles[HR.SPINE];
  const chest = particles[HR.CHEST];
  const head = particles[HR.HEAD];

  // Elbows & hands pushed strictly outside spine-chest & pelvis-spine capsules
  for (let i = 0; i < _ARM_PART_INDICES.length; i++) {
    const idx = _ARM_PART_INDICES[i];
    const p = particles[idx];
    const isHand = idx === HR.L_HAND || idx === HR.R_HAND;
    const ribR = isHand ? 0.24 : 0.23;
    const hipR = isHand ? 0.22 : 0.21;
    pushParticleOutOfCapsulePosOnly(p, spine, chest, ribR, 0.88);
    pushParticleOutOfCapsulePosOnly(p, pelvis, spine, hipR, 0.85);
    if (isHand) pushPairPosOnly(head, p, 0.22, 0.65);
  }

  // Knees & feet pushed outside torso capsules (prevents legs folding into abdomen/chest)
  for (let i = 0; i < _LEG_PART_INDICES.length; i++) {
    const idx = _LEG_PART_INDICES[i];
    const p = particles[idx];
    pushParticleOutOfCapsulePosOnly(p, spine, chest, 0.25, 0.90);
    if (idx === HR.L_FOOT || idx === HR.R_FOOT) {
      pushParticleOutOfCapsulePosOnly(p, pelvis, spine, 0.22, 0.84);
    }
  }

  // Non-adjacent limb-to-limb self-collision (skip parent-child bones)
  pushPairPosOnly(particles[HR.L_KNEE], particles[HR.R_KNEE], 0.19, 0.78);
  pushPairPosOnly(particles[HR.L_FOOT], particles[HR.R_FOOT], 0.17, 0.72);
  pushPairPosOnly(particles[HR.L_FOOT], particles[HR.R_KNEE], 0.17, 0.60);
  pushPairPosOnly(particles[HR.R_FOOT], particles[HR.L_KNEE], 0.17, 0.60);

  pushPairPosOnly(particles[HR.L_ELBOW], particles[HR.R_ELBOW], 0.24, 0.55);
  pushPairPosOnly(particles[HR.L_HAND], particles[HR.R_HAND], 0.15, 0.62);
  pushPairPosOnly(particles[HR.L_ELBOW], particles[HR.L_HIP], 0.18, 0.55);
  pushPairPosOnly(particles[HR.R_ELBOW], particles[HR.R_HIP], 0.18, 0.55);
  pushPairPosOnly(particles[HR.L_HAND], particles[HR.L_KNEE], 0.16, 0.50);
  pushPairPosOnly(particles[HR.L_HAND], particles[HR.R_KNEE], 0.16, 0.50);
  pushPairPosOnly(particles[HR.R_HAND], particles[HR.L_KNEE], 0.16, 0.50);
  pushPairPosOnly(particles[HR.R_HAND], particles[HR.R_KNEE], 0.16, 0.50);
  pushPairPosOnly(particles[HR.L_HAND], particles[HR.L_FOOT], 0.15, 0.45);
  pushPairPosOnly(particles[HR.R_HAND], particles[HR.R_FOOT], 0.15, 0.45);
}

/**
 * Quadruped self-collision & leg-to-spine anatomical guard:
 * prevents animal legs from clipping through each other or folding upside-down through the chest.
 */
function solveQuadrupedSelfCollision(particles: VerletParticle[], bodyRadius: number): void {
  if (particles.length < 13) return;
  const pelvis = particles[QR.PELVIS];
  const spine = particles[QR.SPINE];
  const chest = particles[QR.CHEST];
  const head = particles[QR.HEAD];
  const barrelR = Math.max(0.11, bodyRadius * 0.68);
  const legSep = Math.max(0.11, bodyRadius * 0.42);

  // Keep hooves outside torso barrel capsule
  for (let i = 0; i < 4; i++) {
    const tip = particles[QR.LEG0_TIP + i * 2];
    pushParticleOutOfCapsulePosOnly(tip, pelvis, chest, barrelR, 0.85);
    pushParticleOutOfCapsulePosOnly(tip, spine, chest, barrelR * 0.92, 0.78);
  }

  // Head clearance from front legs and pelvis
  pushPairPosOnly(head, particles[QR.LEG0_TIP], legSep * 1.15, 0.55);
  pushPairPosOnly(head, particles[QR.LEG1_TIP], legSep * 1.15, 0.55);

  // Opposing & same-side hoof separation (prevents scissors/pretzel legs on animal corpses)
  pushPairPosOnly(particles[QR.LEG0_TIP], particles[QR.LEG1_TIP], legSep, 0.72);
  pushPairPosOnly(particles[QR.LEG2_TIP], particles[QR.LEG3_TIP], legSep, 0.72);
  pushPairPosOnly(particles[QR.LEG0_TIP], particles[QR.LEG2_TIP], legSep * 0.9, 0.55);
  pushPairPosOnly(particles[QR.LEG1_TIP], particles[QR.LEG3_TIP], legSep * 0.9, 0.55);
}

/**
 * Euphoria-style decaying active neuromuscular collapse.
 * During the brief post-hit stumble window (~0.44–0.70s on torso/limb kills, ~0.08s on headshots),
 * the legs actively try to support the pelvis while spine/chest resist tipping via a damped PD spring
 * until the CoM drifts outside the support polygon or energy depletes and the knees buckle naturally.
 */
function solveActiveBalanceForces(
  rg: HumanoidRagdollState,
  dt: number,
  fallbackFloorY: number,
  sampleGroundY?: GroundSampleFn,
): void {
  if (rg.isCrawler || rg.activeBalanceTimer <= 0 || rg.balanceEnergy <= 0.01) return;
  const p = rg.particles;
  const pelvis = p[HR.PELVIS];
  const spine = p[HR.SPINE];
  const chest = p[HR.CHEST];
  if (!pelvis.active || !chest.active) return;

  const gY = sampleGroundY ? sampleGroundY(pelvis.x, pelvis.z) : fallbackFloorY;
  const floorY = Number.isFinite(gY) && gY <= pelvis.y + 0.8 && gY >= fallbackFloorY - 120.0 ? gY : fallbackFloorY;
  const pelvisHeight = pelvis.y - floorY;

  // Check if CoM has tipped or drifted past the support polygon -> trigger rapid knee buckle!
  const tx = chest.x - pelvis.x;
  const ty = chest.y - pelvis.y;
  const tz = chest.z - pelvis.z;
  const tLen = Math.hypot(tx, ty, tz) || 1;
  const uprightDot = ty / tLen;
  const driftXZ = Math.hypot(pelvis.x - rg.standAnchorX, pelvis.z - rg.standAnchorZ);
  const buckled =
    pelvisHeight < rg.standPelvisHeight * 0.62 ||
    uprightDot < 0.56 ||
    driftXZ > 0.62;

  rg.activeBalanceTimer = Math.max(0, rg.activeBalanceTimer - dt);
  if (buckled) {
    rg.balanceEnergy = Math.max(0, rg.balanceEnergy * Math.max(0, 1 - dt * 5.8));
  } else {
    rg.balanceEnergy = Math.max(0, rg.balanceEnergy * Math.max(0, 1 - dt * 1.45));
  }

  const timeFrac = rg.activeBalanceMax > 1e-4 ? rg.activeBalanceTimer / rg.activeBalanceMax : 0;
  const smooth = timeFrac * timeFrac * (3 - 2 * timeFrac);
  const tone = Math.max(0, Math.min(1, smooth * rg.balanceEnergy));
  if (tone < 0.02) return;

  const dtSq = dt * dt;

  // 1. Active leg support force (pelvis fights gravity briefly before buckling)
  const targetPelvisY = floorY + rg.standPelvisHeight * (0.72 + 0.28 * tone);
  const errY = targetPelvisY - pelvis.y;
  const velY = (pelvis.y - pelvis.py) / dt;
  const legLiftAccel = Math.max(-6, Math.min(24.0, (errY * 34.0 - velY * 4.8) * tone));
  if (legLiftAccel > 0) {
    pelvis.y += legLiftAccel * dtSq;
    if (spine.active) spine.y += legLiftAccel * 0.55 * dtSq;
  }

  // Grounded feet apply subtle sticky bracing so torso rotates around planted feet
  for (const footIdx of [HR.L_FOOT, HR.R_FOOT]) {
    const f = p[footIdx];
    if (!f.active) continue;
    if (f.y <= floorY + f.radius + 0.14) {
      f.px += (f.x - f.px) * 0.35 * tone;
      f.pz += (f.z - f.pz) * 0.35 * tone;
    }
  }

  // 2. Decaying upright torso PD torque (staggers organically with hit momentum rather than freezing straight)
  const uprightPull = 14.0 * tone * dtSq;
  chest.x += (pelvis.x - chest.x) * uprightPull * 0.45;
  chest.z += (pelvis.z - chest.z) * uprightPull * 0.45;
  chest.y += Math.max(0, (pelvis.y + 0.50) - chest.y) * uprightPull * 0.55;

  // 3. Protective slight arm raise/out-reach during brief stumble phase
  const lSh = p[HR.L_SHOULDER];
  const rSh = p[HR.R_SHOULDER];
  const lH = p[HR.L_HAND];
  const rH = p[HR.R_HAND];
  if (lSh.active && lH.active) {
    lH.y += 4.5 * tone * dtSq;
  }
  if (rSh.active && rH.active) {
    rH.y += 4.2 * tone * dtSq;
  }
}

function solveWorldCollisions(
  particles: VerletParticle[],
  fallbackFloorY: number,
  sampleGroundY?: GroundSampleFn,
  isSolid?: SolidVoxelFn,
): void {
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!p.active || p.invMass <= 0) continue;
    p.onGround = false;

    // 1. Ground height collision (with sanity guard against snapping onto roofs above or abyss below)
    let gY = fallbackFloorY;
    if (sampleGroundY) {
      const sampled = sampleGroundY(p.x, p.z);
      if (Number.isFinite(sampled) && sampled <= p.y + 0.85 && sampled >= fallbackFloorY - 120.0) {
        gY = sampled;
      }
    }
    const minY = gY + p.radius;
    if (p.y < minY + 0.004) {
      const vx = p.x - p.px;
      const vy = p.y - p.py;
      const vz = p.z - p.pz;
      if (p.y < minY) {
        p.y = minY;
        // Heavy damped thud rebound on real impacts only (slop deadzone eliminates slope micro-bounce)
        if (vy < -0.065) {
          p.py = p.y + vy * 0.10;
        } else {
          p.py = p.y;
        }
      }
      // Strong resting friction + generous micro-velocity deadzone prevents multi-block/slope jitter
      const friction = p.y <= minY + 0.002 ? 0.42 : 0.72;
      const nvx = vx * friction;
      const nvz = vz * friction;
      p.px = p.x - (Math.abs(nvx) < 0.002 ? 0 : nvx);
      p.pz = p.z - (Math.abs(nvz) < 0.002 ? 0 : nvz);
      p.onGround = true;
    }

    // 2. Optional voxel solid wall push-out (progressive smallest-escape probe prevents snapping/teleporting on slopes)
    if (isSolid && isSolid(p.x, p.y, p.z)) {
      let escaped = false;
      for (let rIdx = 0; rIdx < _ESCAPE_RADII.length && !escaped; rIdx++) {
        const probeDist = Math.max(_ESCAPE_RADII[rIdx], p.radius * (0.75 + rIdx * 0.55));
        for (let d = 0; d < _ESCAPE_DIRS.length; d++) {
          const dir = _ESCAPE_DIRS[d];
          const tx = p.x + dir[0] * probeDist;
          const ty = p.y + dir[1] * probeDist;
          const tz = p.z + dir[2] * probeDist;
          if (!isSolid(tx, ty, tz)) {
            const vx = p.x - p.px;
            const vy = p.y - p.py;
            const vz = p.z - p.pz;
            p.x = tx;
            p.y = ty;
            p.z = tz;
            // Heavy damping on block escape stops repeated ping-pong jitter on corners & steps
            p.px = p.x - (Math.abs(vx) < 0.002 ? 0 : vx * 0.22);
            p.py = p.y - (Math.abs(vy) < 0.002 ? 0 : vy * 0.22);
            p.pz = p.z - (Math.abs(vz) < 0.002 ? 0 : vz * 0.22);
            if (dir[1] > 0) p.onGround = true;
            escaped = true;
            break;
          }
        }
      }
      if (!escaped) {
        // Fallback: gently arrest penetration without throwing the bone
        p.x = p.px;
        p.y = Math.max(minY, p.py);
        p.z = p.pz;
      }
    }
  }
}

function integrateParticles(
  particles: VerletParticle[],
  dt: number,
  gravity: number,
  airDrag: number,
): void {
  const dtSq = dt * dt;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!p.active || p.invMass <= 0) continue;
    const vx = (p.x - p.px) * airDrag;
    const vy = (p.y - p.py) * airDrag;
    const vz = (p.z - p.pz) * airDrag;
    // Clamp per-step displacement so extreme impulses never tunnel or explode constraints
    const maxDisp = 0.28;
    const dispSq = vx * vx + vy * vy + vz * vz;
    let dvx = vx;
    let dvy = vy;
    let dvz = vz;
    if (dispSq > maxDisp * maxDisp) {
      const s = maxDisp / Math.sqrt(dispSq);
      dvx *= s;
      dvy *= s;
      dvz *= s;
    }
    p.px = p.x;
    p.py = p.y;
    p.pz = p.z;
    p.x += dvx;
    p.y += dvy - gravity * dtSq;
    p.z += dvz;
  }
}

function maxParticleMoveSq(particles: VerletParticle[]): number {
  let maxSq = 0;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!p.active || p.invMass <= 0) continue;
    const dx = p.x - p.px;
    const dy = p.y - p.py;
    const dz = p.z - p.pz;
    const s = dx * dx + dy * dy + dz * dz;
    if (s > maxSq) maxSq = s;
  }
  return maxSq;
}

function freezeParticles(particles: VerletParticle[]): void {
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.px = p.x;
    p.py = p.y;
    p.pz = p.z;
  }
}

function sanitizeFiniteParticles(particles: VerletParticle[], originX: number, originY: number, originZ: number): void {
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
      p.x = originX;
      p.y = originY + 0.2;
      p.z = originZ;
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
    }
    if (!Number.isFinite(p.px) || !Number.isFinite(p.py) || !Number.isFinite(p.pz)) {
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
    }
  }
}

function applySeveredHumanoid(rg: HumanoidRagdollState, sev?: RagdollSeveredFlags): void {
  if (!sev) return;
  rg.severed = sev;
  const p = rg.particles;
  p[HR.HEAD].active = !sev.head;
  const lArmOff = !!sev.leftArm;
  p[HR.L_ELBOW].active = !lArmOff;
  p[HR.L_HAND].active = !lArmOff;
  const rArmOff = !!sev.rightArm;
  p[HR.R_ELBOW].active = !rArmOff;
  p[HR.R_HAND].active = !rArmOff;
  const lLegOff = !!sev.leftLeg;
  p[HR.L_KNEE].active = !lLegOff;
  p[HR.L_FOOT].active = !lLegOff;
  const rLegOff = !!sev.rightLeg;
  p[HR.R_KNEE].active = !rLegOff;
  p[HR.R_FOOT].active = !rLegOff;
}

function syncHumanoidDerived(rg: HumanoidRagdollState): void {
  const pel = rg.particles[HR.PELVIS];
  const che = rg.particles[HR.CHEST];
  rg.pelvisWorldX = pel.x;
  rg.pelvisWorldY = pel.y;
  rg.pelvisWorldZ = pel.z;
  rg.chestWorldX = che.x;
  rg.chestWorldY = che.y;
  rg.chestWorldZ = che.z;

  const cosY = Math.cos(rg.entityYaw);
  const sinY = Math.sin(rg.entityYaw);
  const dx = pel.x - rg.originX;
  const dz = pel.z - rg.originZ;
  rg.x = dx * cosY - dz * sinY;
  rg.y = pel.y - rg.originY;
  rg.z = dx * sinY + dz * cosY;

  const dt = Math.max(0.004, rg.lastStepDt);
  const wvx = (pel.x - pel.px) / dt;
  const wvy = (pel.y - pel.py) / dt;
  const wvz = (pel.z - pel.pz) / dt;
  rg.vx = wvx * cosY - wvz * sinY;
  rg.vy = wvy;
  rg.vz = wvx * sinY + wvz * cosY;

  // Approximate torso pitch/roll angle from pelvis->chest vector
  const ux = che.x - pel.x;
  const uy = che.y - pel.y;
  const uz = che.z - pel.z;
  const lFwd = ux * sinY + uz * cosY;
  const lSide = ux * cosY - uz * sinY;
  rg.rx = Math.atan2(lFwd, uy);
  rg.rz = Math.atan2(-lSide, Math.hypot(uy, lFwd));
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
  originX = 0,
  originY = 0,
  originZ = 0,
  dims: HumanoidRigDimensions = HUMANOID_DIMS_STANDARD,
  severed?: RagdollSeveredFlags,
  sampleGroundY?: GroundSampleFn,
): HumanoidRagdollState {
  const safeId = Math.abs(Math.round(id)) | 0;
  const h = ((safeId * 2654435761) >>> 0) / 4294967296;
  const h2 = (((safeId + 17) * 2246822519) >>> 0) / 4294967296;
  const dirSign = h > 0.5 ? 1 : -1;
  const safeMass = Math.max(0.55, Math.min(2.6, mass));
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const ls = dims.leftSign;

  const ox = Number.isFinite(originX) ? originX : 0;
  const oy = Number.isFinite(originY) ? originY : 0;
  const oz = Number.isFinite(originZ) ? originZ : 0;

  const impMag = Math.hypot(impulseX, impulseZ);
  const hasImp = impMag > 0.05;
  const localImpZ = impulseX * sinY + impulseZ * cosY;
  const fallBack = isCrawler
    ? 1
    : hasImp
      ? localImpZ >= 0 ? 1 : -1
      : zone === 'head' ? -1 : h2 > 0.44 ? -1 : 1;

  // Build exact rest bone positions in world space (standing, or prone low for crawlers)
  const makePt = (lx: number, ly: number, lz: number, pMass: number, radius: number): VerletParticle => {
    let px = lx;
    let py = ly;
    let pz = lz;
    if (isCrawler) {
      // Rotate rest skeleton forward onto belly close to ground
      const oldY = py;
      const oldZ = pz;
      py = 0.16 + Math.max(0, oldZ * 0.15) + Math.max(0, (oldY - 0.72) * 0.08);
      pz = (oldY - 0.75) * 0.92;
      px = lx * 1.05;
    }
    const [wx, wy, wz] = localToWorld(ox, oy, oz, cosY, sinY, px, py, pz);
    return mkParticle(wx, wy, wz, pMass * safeMass, radius);
  };

  // Subtle initial arm/leg splay so dead bodies never balance like pencils on their heels
  const armSplayX = 0.09 + h * 0.06;
  const elbowBendZ = -0.08 * fallBack;
  const kneeBendZ = 0.08 * fallBack;

  const particles: VerletParticle[] = new Array(16);
  particles[HR.PELVIS] = makePt(0, dims.pelvisY, 0, 2.4, 0.14);
  particles[HR.SPINE] = makePt(0, dims.spineY, 0, 2.0, 0.13);
  particles[HR.CHEST] = makePt(0, dims.chestY, 0, 2.3, 0.14);
  particles[HR.HEAD] = makePt(0, dims.headY, 0.02, 1.15, 0.135);

  particles[HR.L_SHOULDER] = makePt(ls * dims.shoulderX, dims.shoulderY, 0, 0.9, 0.10);
  particles[HR.R_SHOULDER] = makePt(-ls * dims.shoulderX, dims.shoulderY, 0, 0.9, 0.10);
  particles[HR.L_ELBOW] = makePt(ls * (dims.shoulderX + armSplayX), dims.shoulderY - dims.upperArmLen, elbowBendZ, 0.65, 0.085);
  particles[HR.R_ELBOW] = makePt(-ls * (dims.shoulderX + armSplayX * 0.9), dims.shoulderY - dims.upperArmLen, elbowBendZ * 0.8, 0.65, 0.085);
  particles[HR.L_HAND] = makePt(ls * (dims.shoulderX + armSplayX * 1.4), dims.shoulderY - dims.upperArmLen - dims.foreArmLen, elbowBendZ * 1.5, 0.45, 0.075);
  particles[HR.R_HAND] = makePt(-ls * (dims.shoulderX + armSplayX * 1.3), dims.shoulderY - dims.upperArmLen - dims.foreArmLen, elbowBendZ * 1.2, 0.45, 0.075);

  particles[HR.L_HIP] = makePt(ls * dims.hipX, dims.hipY, 0, 1.1, 0.105);
  particles[HR.R_HIP] = makePt(-ls * dims.hipX, dims.hipY, 0, 1.1, 0.105);
  particles[HR.L_KNEE] = makePt(ls * (dims.hipX + 0.03), dims.hipY - dims.thighLen, kneeBendZ, 0.85, 0.095);
  particles[HR.R_KNEE] = makePt(-ls * (dims.hipX + 0.03), dims.hipY - dims.thighLen, kneeBendZ * 0.7, 0.85, 0.095);
  particles[HR.L_FOOT] = makePt(ls * (dims.hipX + 0.06), dims.hipY - dims.thighLen - dims.shinLen, kneeBendZ * 0.5, 0.65, 0.085);
  particles[HR.R_FOOT] = makePt(-ls * (dims.hipX + 0.06), dims.hipY - dims.thighLen - dims.shinLen, -kneeBendZ * 0.4, 0.65, 0.085);

  // Primary bone constraints
  const constraints: VerletConstraint[] = [];
  addConstraint(constraints, particles, HR.PELVIS, HR.SPINE, 1.0);
  addConstraint(constraints, particles, HR.SPINE, HR.CHEST, 1.0);
  addConstraint(constraints, particles, HR.CHEST, HR.HEAD, 1.0);

  addConstraint(constraints, particles, HR.CHEST, HR.L_SHOULDER, 1.0);
  addConstraint(constraints, particles, HR.CHEST, HR.R_SHOULDER, 1.0);
  addConstraint(constraints, particles, HR.L_SHOULDER, HR.L_ELBOW, 1.0);
  addConstraint(constraints, particles, HR.L_ELBOW, HR.L_HAND, 1.0);
  addConstraint(constraints, particles, HR.R_SHOULDER, HR.R_ELBOW, 1.0);
  addConstraint(constraints, particles, HR.R_ELBOW, HR.R_HAND, 1.0);

  addConstraint(constraints, particles, HR.PELVIS, HR.L_HIP, 1.0);
  addConstraint(constraints, particles, HR.PELVIS, HR.R_HIP, 1.0);
  addConstraint(constraints, particles, HR.L_HIP, HR.L_KNEE, 1.0);
  addConstraint(constraints, particles, HR.L_KNEE, HR.L_FOOT, 1.0);
  addConstraint(constraints, particles, HR.R_HIP, HR.R_KNEE, 1.0);
  addConstraint(constraints, particles, HR.R_KNEE, HR.R_FOOT, 1.0);

  // Structural torso cross-braces keep the ribcage & pelvis rigid during tumbling
  addConstraint(constraints, particles, HR.PELVIS, HR.CHEST, 0.96, true);
  addConstraint(constraints, particles, HR.L_SHOULDER, HR.R_SHOULDER, 0.96, true);
  addConstraint(constraints, particles, HR.L_HIP, HR.R_HIP, 0.96, true);
  addConstraint(constraints, particles, HR.L_SHOULDER, HR.SPINE, 0.92, true);
  addConstraint(constraints, particles, HR.R_SHOULDER, HR.SPINE, 0.92, true);
  addConstraint(constraints, particles, HR.L_SHOULDER, HR.PELVIS, 0.85, true);
  addConstraint(constraints, particles, HR.R_SHOULDER, HR.PELVIS, 0.85, true);
  addConstraint(constraints, particles, HR.L_SHOULDER, HR.R_HIP, 0.80, true);
  addConstraint(constraints, particles, HR.R_SHOULDER, HR.L_HIP, 0.80, true);
  addConstraint(constraints, particles, HR.L_HIP, HR.SPINE, 0.86, true);
  addConstraint(constraints, particles, HR.R_HIP, HR.SPINE, 0.86, true);
  addConstraint(constraints, particles, HR.HEAD, HR.L_SHOULDER, 0.65, true);
  addConstraint(constraints, particles, HR.HEAD, HR.R_SHOULDER, 0.65, true);

  // Anatomical 1-way joint bend limits prevent grotesque pretzel inversion & flamingo knees
  const hinges: VerletHingeLimit[] = [
    { a: HR.PELVIS, b: HR.CHEST, c: HR.HEAD, minCos: 0.25, stiffness: 0.62, bendDir: 'neck' },
    { a: HR.L_SHOULDER, b: HR.L_ELBOW, c: HR.L_HAND, minCos: -0.42, stiffness: 0.60, bendDir: 'elbow' },
    { a: HR.R_SHOULDER, b: HR.R_ELBOW, c: HR.R_HAND, minCos: -0.42, stiffness: 0.60, bendDir: 'elbow' },
    { a: HR.L_HIP, b: HR.L_KNEE, c: HR.L_FOOT, minCos: -0.50, stiffness: 0.64, bendDir: 'knee' },
    { a: HR.R_HIP, b: HR.R_KNEE, c: HR.R_FOOT, minCos: -0.50, stiffness: 0.64, bendDir: 'knee' },
  ];

  // Active neuromuscular balance duration: brainstem/headshots collapse nearly instantly (~0.08s),
  // torso/limb kills stagger briefly (~0.44–0.70s) as legs try to hold upright before buckling.
  const isHeadshotKill = zone === 'head';
  const activeBalanceMax = alreadyLongDead || isCrawler
    ? 0
    : isHeadshotKill
      ? 0.08
      : 0.44 + h * 0.26;

  const rg: HumanoidRagdollState = {
    settled: false,
    settleTime: 0,
    isCrawler,
    originX: ox,
    originY: oy,
    originZ: oz,
    entityYaw: yaw,
    leftSign: ls,
    mass: safeMass,
    particles,
    constraints,
    hinges,
    severed: severed ?? {},
    x: 0,
    y: isCrawler ? 0.16 : dims.pelvisY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: isCrawler ? Math.PI * 0.47 : 0,
    rz: 0,
    slopePitch: 0,
    slopeRoll: 0,
    restOffsetY: 0.14,
    joltTimer: 0,
    fallBack,
    dirSign,
    lastStepDt: 1 / 60,
    pelvisWorldX: particles[HR.PELVIS].x,
    pelvisWorldY: particles[HR.PELVIS].y,
    pelvisWorldZ: particles[HR.PELVIS].z,
    chestWorldX: particles[HR.CHEST].x,
    chestWorldY: particles[HR.CHEST].y,
    chestWorldZ: particles[HR.CHEST].z,
    activeBalanceTimer: activeBalanceMax,
    activeBalanceMax,
    balanceEnergy: activeBalanceMax > 0 ? 1.0 : 0,
    isHeadshotKill,
    standPelvisHeight: dims.pelvisY,
    standAnchorX: ox,
    standAnchorZ: oz,
    shotStiffenTimer: alreadyLongDead ? 0 : isHeadshotKill ? 0.09 : 0.28 + h * 0.12,
  };
  applySeveredHumanoid(rg, severed);

  // Give the falling body natural directional angular momentum so it collapses convincingly
  const dt0 = 1 / 60;
  const invM = 1 / safeMass;
  const fallFwdX = sinY * fallBack;
  const fallFwdZ = cosY * fallBack;
  const sideX = cosY * dirSign;
  const sideZ = -sinY * dirSign;

  const baseIx = hasImp ? Math.max(-5.5, Math.min(5.5, impulseX)) : fallFwdX * (1.2 + h2 * 0.8) + sideX * 0.35;
  const baseIz = hasImp ? Math.max(-5.5, Math.min(5.5, impulseZ)) : fallFwdZ * (1.2 + h2 * 0.8) + sideZ * 0.35;

  const kick = (idx: number, vx: number, vy: number, vz: number) => {
    const pt = particles[idx];
    if (!pt.active) return;
    pt.px = pt.x - vx * dt0;
    pt.py = pt.y - vy * dt0;
    pt.pz = pt.z - vz * dt0;
  };

  if (isCrawler) {
    kick(HR.CHEST, baseIx * 0.35 * invM, -0.4, baseIz * 0.35 * invM);
    kick(HR.HEAD, baseIx * 0.4 * invM, -0.5, baseIz * 0.4 * invM);
    kick(HR.PELVIS, baseIx * 0.25 * invM, -0.2, baseIz * 0.25 * invM);
  } else {
    // Upper body tips in shot direction; legs drag/kick slightly counter for authentic crumple/tumble
    const headMult = zone === 'head' ? 1.85 : 1.1;
    const chestMult = zone === 'torso' ? 1.35 : 0.95;
    kick(HR.HEAD, baseIx * headMult * invM + sideX * 0.4, 0.35 * invM, baseIz * headMult * invM + sideZ * 0.4);
    kick(HR.CHEST, baseIx * chestMult * invM + sideX * 0.25, 0.25 * invM, baseIz * chestMult * invM + sideZ * 0.25);
    kick(HR.L_SHOULDER, baseIx * 1.05 * invM, 0.15 * invM, baseIz * 1.05 * invM);
    kick(HR.R_SHOULDER, baseIx * 0.92 * invM, 0.15 * invM, baseIz * 0.92 * invM);
    kick(HR.SPINE, baseIx * 0.72 * invM, 0.1, baseIz * 0.72 * invM);
    kick(HR.PELVIS, baseIx * 0.45 * invM, -0.15, baseIz * 0.45 * invM);
    kick(HR.L_HAND, baseIx * 1.4 * invM + sideX * 0.7, 0.5, baseIz * 1.4 * invM + sideZ * 0.7);
    kick(HR.R_HAND, baseIx * 1.3 * invM - sideX * 0.65, 0.45, baseIz * 1.3 * invM - sideZ * 0.65);
    // Feet stay planted briefly while torso collapses -> realistic ragdoll fold
    kick(HR.L_KNEE, baseIx * 0.18 * invM, 0, baseIz * 0.18 * invM);
    kick(HR.R_KNEE, baseIx * 0.14 * invM, 0, baseIz * 0.14 * invM);
  }

  if (alreadyLongDead) {
    // Fast offline physics pre-settle so long-dead corpses drape naturally on terrain/slopes
    for (let s = 0; s < 140; s++) {
      stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, sampleGroundY);
      if (rg.settled) break;
    }
    freezeParticles(rg.particles);
    rg.settled = true;
    rg.settleTime = 1;
  }

  syncHumanoidDerived(rg);
  return rg;
}

/**
 * Steps a true 16-particle Verlet humanoid ragdoll with gravity, 7-iteration bone/cross-brace
 * constraint solving, anatomical hinge bend limits, per-particle ground height collision,
 * optional voxel solid-wall collision, and clean sleep settlement.
 */
export type WaterSampleFn = (x: number, y: number, z: number) => number;
export type WaterSplashCallback = (x: number, y: number, z: number, intensity: number) => void;

let _globalWaterSample: WaterSampleFn | null = null;
let _globalWaterSplash: WaterSplashCallback | null = null;
let _ragdollWaveTime = 0;

/** Registers world water height sampler and splash effect callback for all ragdoll solvers. */
export function setRagdollWaterHooks(
  sampleWaterY: WaterSampleFn | null,
  onWaterSplash: WaterSplashCallback | null,
): void {
  _globalWaterSample = sampleWaterY;
  _globalWaterSplash = onWaterSplash;
}

/**
 * Applies realistic per-particle Archimedes buoyancy, viscous water drag, gentle bobbing,
 * and triggers a one-shot splash event when a ragdoll plunges into water.
 */
function applyWaterBuoyancyAndSplash(
  rg: { inWater?: boolean; waterSplashCooldown?: number; settled: boolean; settleTime: number; mass: number; particles: VerletParticle[] },
  dt: number,
  sampleWaterY?: WaterSampleFn,
  buoyancyScale = 1.0,
): { anySubmerged: boolean; waterY: number } {
  const sampler = sampleWaterY ?? _globalWaterSample;
  if (!sampler) return { anySubmerged: false, waterY: -999 };
  if ((rg.waterSplashCooldown ?? 0) > 0) {
    rg.waterSplashCooldown = Math.max(0, (rg.waterSplashCooldown ?? 0) - dt);
  }
  _ragdollWaveTime += dt * 0.16;

  let submergedCount = 0;
  let maxImpactVy = 0;
  let splashX = 0;
  let splashZ = 0;
  let avgWaterY = 0;
  const parts = rg.particles;
  const gravity = 19.6 * (0.88 + 0.12 * rg.mass);

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p.active || p.invMass <= 0) continue;
    const wy = sampler(p.x, p.y, p.z);
    if (!Number.isFinite(wy) || wy <= -100) continue;
    const depth = wy - p.y;
    if (depth > -0.08) {
      submergedCount++;
      avgWaterY += wy;
      const vy = (p.y - p.py) / Math.max(0.004, dt);
      if (-vy >= maxImpactVy) {
        maxImpactVy = -vy;
        splashX = p.x;
        splashZ = p.z;
      }
      // Buoyancy keeps torso/head slightly proud of the waterline and limbs just below, gently bobbing
      const bob = Math.sin(_ragdollWaveTime * 2.4 + p.x * 0.85 + p.z * 0.65 + i * 0.25) * 0.024;
      const targetFloatOffset = i <= 4 ? 0.03 + bob : -0.08 + bob;
      const subDepth = Math.max(0, (wy + targetFloatOffset) - p.y);
      const submersionFrac = Math.min(1, subDepth / 0.18);
      // Counter gravity strongly when submerged plus proportional spring lift toward equilibrium waterline
      const liftAccel = Math.min(
        52.0,
        gravity * (0.96 * submersionFrac) * buoyancyScale + subDepth * 42.0 * buoyancyScale,
      );
      p.y += liftAccel * dt * dt;

      // Soft waterline ceiling prevents corpses from bouncing violently above the surface
      const maxSurfaceY = wy + targetFloatOffset + 0.08;
      if (p.y > maxSurfaceY && vy > 0.4) {
        p.py = p.y - vy * 0.35 * dt;
      }

      // Strong viscous water drag damps fall momentum and lets corpses drift gently
      const vx = p.x - p.px;
      const vyStep = p.y - p.py;
      const vz = p.z - p.pz;
      const dampH = 0.88;
      const dampV = 0.72;
      p.px = p.x - vx * dampH;
      p.py = p.y - vyStep * dampV;
      p.pz = p.z - vz * dampH;

      // Keep subtle floating bob alive
      if (subDepth > 0.001 && Math.abs(vyStep) < 0.003) {
        p.py -= Math.sin(_ragdollWaveTime * 2.6 + i * 0.9) * 0.0006;
      }
    }
  }

  const anySubmerged = submergedCount > 0;
  const meanWy = anySubmerged ? avgWaterY / submergedCount : -999;
  let maxCrossDepth = -999;
  if (anySubmerged) {
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p.active || p.invMass <= 0) continue;
      const wy = sampler(p.x, p.y, p.z);
      if (!Number.isFinite(wy) || wy <= -100) continue;
      const d = wy - p.y;
      if (d > maxCrossDepth) maxCrossDepth = d;
    }
  }

  if (anySubmerged && !rg.inWater && (rg.waterSplashCooldown ?? 0) <= 0) {
    // Only commit inWater & emit splash when a body part actually crosses below the water plane or slams into it
    if (maxImpactVy > 0.25 || maxCrossDepth > 0.015) {
      rg.inWater = true;
      rg.waterSplashCooldown = 0.4;
      rg.settled = false;
      rg.settleTime = 0;
      if (splashX === 0 && splashZ === 0 && parts[0]) {
        splashX = parts[0].x;
        splashZ = parts[0].z;
      }
      if (_globalWaterSplash) {
        const effVy = Math.max(0.45, maxImpactVy);
        const intensity = Math.max(0.38, Math.min(1.28, (effVy / 4.2) * (0.72 + 0.28 * Math.min(2, rg.mass))));
        _globalWaterSplash(splashX, meanWy, splashZ, intensity);
      }
    }
  } else if (!anySubmerged && rg.inWater) {
    rg.inWater = false;
  }

  return { anySubmerged, waterY: meanWy };
}

export function stepHumanoidRagdoll(
  rg: HumanoidRagdollState,
  dt: number,
  localFloorOffsetY = 0,
  targetSlopePitch = 0,
  targetSlopeRoll = 0,
  sampleGroundY?: GroundSampleFn,
  isSolid?: SolidVoxelFn,
  severed?: RagdollSeveredFlags,
  sampleWaterY?: WaterSampleFn,
): { poseE: number; passedFlat: boolean } {
  if (severed) {
    const prev = rg.severed;
    if (
      prev.head !== severed.head ||
      prev.leftArm !== severed.leftArm ||
      prev.rightArm !== severed.rightArm ||
      prev.leftLeg !== severed.leftLeg ||
      prev.rightLeg !== severed.rightLeg
    ) {
      applySeveredHumanoid(rg, severed);
      rg.settled = false;
      rg.settleTime = 0;
    }
  }

  const clampedDt = Math.min(0.033, Math.max(0.004, Number.isFinite(dt) ? dt : 1 / 60));
  rg.lastStepDt = clampedDt;
  if (rg.joltTimer > 0) rg.joltTimer = Math.max(0, rg.joltTimer - clampedDt);
  if (rg.shotStiffenTimer > 0) rg.shotStiffenTimer = Math.max(0, rg.shotStiffenTimer - clampedDt);

  if (rg.settled && !rg.inWater) {
    syncHumanoidDerived(rg);
    return { poseE: 1, passedFlat: true };
  }

  const stiffActive = rg.shotStiffenTimer > 0;
  const stiffFrac = stiffActive ? Math.min(1, rg.shotStiffenTimer / 0.36) : 0;
  const gravity = 19.6 * (0.88 + 0.12 * rg.mass);
  // Brief muscular stiffening while being shot (prevents instant limp noodle flopping)
  const airDrag = stiffActive ? 0.94 - stiffFrac * 0.035 : 0.982;
  const hingeStiffMult = stiffActive ? 1.0 + stiffFrac * 0.45 : 1.0;
  const fallbackFloorY = rg.originY + localFloorOffsetY;

  integrateParticles(rg.particles, clampedDt, gravity, airDrag);
  const waterInfo = applyWaterBuoyancyAndSplash(rg, clampedDt, sampleWaterY, 1.05);
  if (!waterInfo.anySubmerged) {
    solveActiveBalanceForces(rg, clampedDt, fallbackFloorY, sampleGroundY);
  } else {
    rg.activeBalanceTimer = 0;
    rg.balanceEnergy = 0;
  }
  for (let pass = 0; pass < 4; pass++) {
    solveConstraints(rg.particles, rg.constraints, pass === 0 ? 6 : 3);
    solveHingeLimits(rg.particles, rg.hinges, rg.leftSign, hingeStiffMult);
    solveLimbTorsoExclusion(rg.particles);
    solveWorldCollisions(rg.particles, fallbackFloorY, sampleGroundY, isSolid);
  }
  // Final constraint + limb-exclusion + hinge pass guarantees rigid bone lengths & realistic joints
  solveConstraints(rg.particles, rg.constraints, 4);
  solveHingeLimits(rg.particles, rg.hinges, rg.leftSign, hingeStiffMult);
  solveLimbTorsoExclusion(rg.particles);
  for (let i = 0; i < rg.particles.length; i++) {
    const p = rg.particles[i];
    if (!p.active || p.invMass <= 0) continue;
    const gY = sampleGroundY ? sampleGroundY(p.x, p.z) : fallbackFloorY;
    const safeGy = Number.isFinite(gY) && gY <= p.y + 0.85 && gY >= fallbackFloorY - 120.0 ? gY : fallbackFloorY;
    const minY = safeGy + p.radius;
    if (p.y <= minY + 0.008) {
      if (p.y < minY) {
        p.y = minY;
        p.py = Math.max(p.py, minY);
      }
      p.onGround = true;
    }
  }
  sanitizeFiniteParticles(rg.particles, rg.originX, fallbackFloorY, rg.originZ);

  rg.slopePitch += (targetSlopePitch - rg.slopePitch) * Math.min(1, clampedDt * 8);
  rg.slopeRoll += (targetSlopeRoll - rg.slopeRoll) * Math.min(1, clampedDt * 8);

  const maxMoveSq = maxParticleMoveSq(rg.particles);
  let groundedCount = 0;
  let activeCount = 0;
  for (let i = 0; i < rg.particles.length; i++) {
    if (!rg.particles[i].active) continue;
    activeCount++;
    if (rg.particles[i].onGround) groundedCount++;
  }

  if (maxMoveSq < 0.00004 && groundedCount >= Math.min(3, activeCount) && rg.joltTimer <= 0) {
    rg.settleTime += clampedDt;
    if (rg.settleTime >= 0.22) {
      freezeParticles(rg.particles);
      rg.settled = true;
    }
  } else {
    rg.settleTime = 0;
  }

  syncHumanoidDerived(rg);
  const flatFrac = Math.min(1, Math.abs(rg.rx) / (Math.PI * 0.5));
  return { poseE: flatFrac * flatFrac * (3 - 2 * flatFrac), passedFlat: Math.abs(rg.rx) > 1.15 };
}

/**
 * Applies a localized physical impulse directly to the hit bone particle (or nearest active
 * bone to optional world hit coordinates `hx, hy, hz`), waking settled corpses instantly!
 */
export function applyHumanoidRagdollImpulse(
  rg: HumanoidRagdollState,
  _entityYaw: number,
  worldIx: number,
  worldIy: number,
  worldIz: number,
  zone: RagdollZone = 'torso',
  hx?: number,
  hy?: number,
  hz?: number,
): void {
  const dt = Math.max(0.008, Math.min(0.025, rg.lastStepDt || 1 / 60));
  const invMass = 1 / Math.max(0.55, rg.mass);
  const ix = Math.max(-8.5, Math.min(8.5, Number.isFinite(worldIx) ? worldIx : 0)) * invMass;
  const iy = Math.max(-4.0, Math.min(5.5, Number.isFinite(worldIy) ? worldIy : 0)) * invMass;
  const iz = Math.max(-8.5, Math.min(8.5, Number.isFinite(worldIz) ? worldIz : 0)) * invMass;

  // Choose primary struck particle from exact hit point when provided, else by anatomical zone
  let targetIdx: number = zone === 'head' ? HR.HEAD : zone === 'limb' ? HR.L_HAND : HR.CHEST;
  if (hx !== undefined && hy !== undefined && hz !== undefined && Number.isFinite(hx) && Number.isFinite(hy) && Number.isFinite(hz)) {
    let bestD = Infinity;
    for (let i = 0; i < rg.particles.length; i++) {
      const pt = rg.particles[i];
      if (!pt.active) continue;
      const d = (pt.x - hx) * (pt.x - hx) + (pt.y - hy) * (pt.y - hy) + (pt.z - hz) * (pt.z - hz);
      if (d < bestD) {
        bestD = d;
        targetIdx = i;
      }
    }
  } else if (!rg.particles[targetIdx]?.active) {
    targetIdx = HR.CHEST;
  }

  // Wake ragdoll and kick target bone strongly + neighbors with falloff for realistic energy transfer
  const tgt = rg.particles[targetIdx];
  const kickFalloff = zone === 'head' ? 1.55 : zone === 'limb' ? 1.35 : 1.15;
  for (let i = 0; i < rg.particles.length; i++) {
    const pt = rg.particles[i];
    if (!pt.active) continue;
    const d = Math.hypot(pt.x - tgt.x, pt.y - tgt.y, pt.z - tgt.z);
    const w = i === targetIdx ? kickFalloff : Math.max(0.12, 0.72 * Math.exp(-d * 1.8));
    pt.px -= ix * w * dt;
    pt.py -= Math.max(0.0, iy * w) * dt;
    pt.pz -= iz * w * dt;
  }
  rg.settled = false;
  rg.settleTime = 0;
  rg.joltTimer = 0.25;
  rg.shotStiffenTimer = zone === 'head' ? 0.12 : 0.30;
}

// ── Articulated Quadruped & Serpentine Wildlife Verlet Ragdolls ──────────────

function syncQuadrupedDerived(rg: QuadrupedRagdollState): void {
  const cIdx = rg.isSnake ? 2 : QR.SPINE;
  const center = rg.particles[cIdx];
  rg.centerWorldX = center.x;
  rg.centerWorldY = center.y;
  rg.centerWorldZ = center.z;

  const cosY = Math.cos(rg.entityYaw);
  const sinY = Math.sin(rg.entityYaw);
  const dx = center.x - rg.originX;
  const dz = center.z - rg.originZ;
  rg.x = dx * cosY - dz * sinY;
  rg.y = center.y - rg.originY;
  rg.z = dx * sinY + dz * cosY;

  const dt = Math.max(0.004, rg.lastStepDt);
  const wvx = (center.x - center.px) / dt;
  const wvy = (center.y - center.py) / dt;
  const wvz = (center.z - center.pz) / dt;
  rg.vx = wvx * cosY - wvz * sinY;
  rg.vy = wvy;
  rg.vz = wvx * sinY + wvz * cosY;

  if (!rg.isSnake) {
    // Approximate roll from front-leg pair left/right height tilt
    const l0 = rg.particles[QR.LEG0_BASE];
    const l1 = rg.particles[QR.LEG1_BASE];
    const ldx = l1.x - l0.x;
    const ldy = l1.y - l0.y;
    const ldz = l1.z - l0.z;
    rg.rz = Math.atan2(ldy, Math.max(0.05, Math.hypot(ldx, ldz)));
  } else {
    rg.rz = 0.08 * rg.sideSign;
  }
}

function applySeveredQuadruped(rg: QuadrupedRagdollState, sev?: RagdollSeveredFlags): void {
  if (!sev || rg.isSnake) return;
  rg.severed = sev;
  const p = rg.particles;
  p[QR.HEAD].active = !sev.head;
  p[QR.LEG0_TIP].active = !sev.leftArm;
  p[QR.LEG1_TIP].active = !sev.rightArm;
  p[QR.LEG2_TIP].active = !sev.leftLeg;
  p[QR.LEG3_TIP].active = !sev.rightLeg;
}

export function createQuadrupedRagdoll(
  id: number,
  yaw: number,
  bodyRadius: number,
  isSnake = false,
  impulseX = 0,
  impulseZ = 0,
  alreadyLongDead = false,
  originX = 0,
  originY = 0,
  originZ = 0,
  bodyLength = 1.1,
  neckLocal?: [number, number, number],
  legLocals?: Array<[number, number, number]>,
  severed?: RagdollSeveredFlags,
  sampleGroundY?: GroundSampleFn,
): QuadrupedRagdollState {
  const safeId = Math.abs(Math.round(id)) | 0;
  const h = ((safeId * 2654435761) >>> 0) / 4294967296;
  const h2 = (((safeId + 31) * 2246822519) >>> 0) / 4294967296;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const ox = Number.isFinite(originX) ? originX : 0;
  const oy = Number.isFinite(originY) ? originY : 0;
  const oz = Number.isFinite(originZ) ? originZ : 0;
  const hasImp = Math.hypot(impulseX, impulseZ) > 0.05;
  const localImpX = impulseX * cosY - impulseZ * sinY;
  const sideSign = hasImp ? (localImpX >= 0 ? -1 : 1) : h > 0.5 ? 1 : -1;
  const safeRadius = Math.max(0.08, bodyRadius);
  const safeLength = Math.max(0.35, bodyLength);
  const mass = isSnake ? 0.55 : Math.max(0.65, Math.min(2.8, 0.7 + safeRadius * 2.6));
  const restOffsetY = isSnake ? 0.045 : Math.max(0.11, safeRadius * 0.62);

  const neckL: [number, number, number] = neckLocal
    ? [neckLocal[0], neckLocal[1], neckLocal[2]]
    : [0, safeRadius + 0.14, safeLength * 0.45];

  const defaultLegs: Array<[number, number, number]> = [
    [-safeRadius * 0.65, Math.max(0.24, safeRadius * 1.1), safeLength * 0.3],
    [safeRadius * 0.65, Math.max(0.24, safeRadius * 1.1), safeLength * 0.3],
    [-safeRadius * 0.65, Math.max(0.24, safeRadius * 1.1), -safeLength * 0.3],
    [safeRadius * 0.65, Math.max(0.24, safeRadius * 1.1), -safeLength * 0.3],
  ];
  const legsL: Array<[number, number, number]> = [];
  const legLengths: number[] = [];
  for (let i = 0; i < 4; i++) {
    const src = legLocals && legLocals[i] ? legLocals[i] : defaultLegs[i];
    legsL.push([src[0], src[1], src[2]]);
    legLengths.push(Math.max(0.14, src[1]));
  }

  const particles: VerletParticle[] = [];
  const constraints: VerletConstraint[] = [];
  const hinges: VerletHingeLimit[] = [];

  if (isSnake) {
    const segCount = 6;
    const stepZ = safeLength / (segCount - 1);
    for (let i = 0; i < segCount; i++) {
      const lx = Math.sin(i * 1.15 + h * 3) * 0.09;
      const lz = safeLength * 0.5 - i * stepZ;
      const [wx, wy, wz] = localToWorld(ox, oy, oz, cosY, sinY, lx, 0.08, lz);
      particles.push(mkParticle(wx, wy, wz, 0.45 * mass, 0.045));
      if (i > 0) addConstraint(constraints, particles, i - 1, i, 1.0);
    }
  } else {
    const spineY = Math.max(0.24, (legsL[0][1] + legsL[2][1]) * 0.5 + safeRadius * 0.35);
    const pW = (lx: number, ly: number, lz: number, m: number, r: number) => {
      const [wx, wy, wz] = localToWorld(ox, oy, oz, cosY, sinY, lx, ly, lz);
      return mkParticle(wx, wy, wz, m * mass, r);
    };
    const rCol = Math.max(0.08, safeRadius * 0.55);
    particles[QR.PELVIS] = pW(0, spineY, -safeLength * 0.34, 1.8, rCol);
    particles[QR.SPINE] = pW(0, spineY + 0.02, 0, 2.1, rCol);
    particles[QR.CHEST] = pW(0, spineY, safeLength * 0.32, 1.9, rCol);
    particles[QR.NECK] = pW(neckL[0], Math.max(0.18, neckL[1]), neckL[2], 0.9, Math.max(0.07, safeRadius * 0.36));
    particles[QR.HEAD] = pW(neckL[0], Math.max(0.18, neckL[1] + 0.04), neckL[2] + Math.max(0.16, safeRadius * 0.65), 0.75, Math.max(0.08, safeRadius * 0.38));

    for (let i = 0; i < 4; i++) {
      const lp = legsL[i];
      const baseIdx = QR.LEG0_BASE + i * 2;
      const tipIdx = baseIdx + 1;
      particles[baseIdx] = pW(lp[0], lp[1], lp[2], 0.75, Math.max(0.055, safeRadius * 0.24));
      particles[tipIdx] = pW(lp[0] + (i % 2 === 0 ? -0.02 : 0.02), Math.max(0.05, lp[1] - legLengths[i]), lp[2], 0.45, 0.055);
      addConstraint(constraints, particles, baseIdx, tipIdx, 1.0);
    }

    // Spine & body box constraints (keeps barrel chest & hips solid when tumbling onto flank)
    addConstraint(constraints, particles, QR.PELVIS, QR.SPINE, 1.0);
    addConstraint(constraints, particles, QR.SPINE, QR.CHEST, 1.0);
    addConstraint(constraints, particles, QR.PELVIS, QR.CHEST, 0.95, true);
    addConstraint(constraints, particles, QR.CHEST, QR.NECK, 1.0);
    addConstraint(constraints, particles, QR.NECK, QR.HEAD, 1.0);

    // Anchor legs rigidly to chest/pelvis + cross braces
    addConstraint(constraints, particles, QR.LEG0_BASE, QR.CHEST, 1.0);
    addConstraint(constraints, particles, QR.LEG1_BASE, QR.CHEST, 1.0);
    addConstraint(constraints, particles, QR.LEG0_BASE, QR.LEG1_BASE, 0.98, true);
    addConstraint(constraints, particles, QR.LEG0_BASE, QR.SPINE, 0.92, true);
    addConstraint(constraints, particles, QR.LEG1_BASE, QR.SPINE, 0.92, true);

    addConstraint(constraints, particles, QR.LEG2_BASE, QR.PELVIS, 1.0);
    addConstraint(constraints, particles, QR.LEG3_BASE, QR.PELVIS, 1.0);
    addConstraint(constraints, particles, QR.LEG2_BASE, QR.LEG3_BASE, 0.98, true);
    addConstraint(constraints, particles, QR.LEG2_BASE, QR.SPINE, 0.92, true);
    addConstraint(constraints, particles, QR.LEG3_BASE, QR.SPINE, 0.92, true);

    addConstraint(constraints, particles, QR.LEG0_BASE, QR.LEG2_BASE, 0.88, true);
    addConstraint(constraints, particles, QR.LEG1_BASE, QR.LEG3_BASE, 0.88, true);
    addConstraint(constraints, particles, QR.NECK, QR.SPINE, 0.72, true);

    hinges.push({ a: QR.CHEST, b: QR.NECK, c: QR.HEAD, minCos: 0.12, stiffness: 0.5 });
  }

  const rg: QuadrupedRagdollState = {
    settled: false,
    settleTime: 0,
    isSnake,
    originX: ox,
    originY: oy,
    originZ: oz,
    entityYaw: yaw,
    mass,
    bodyRadius: safeRadius,
    bodyLength: safeLength,
    restOffsetY,
    sideSign,
    neckLocal: neckL,
    legLocals: legsL,
    legLengths,
    particles,
    constraints,
    hinges,
    severed: severed ?? {},
    x: 0,
    y: restOffsetY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rz: 0,
    slopePitch: 0,
    slopeRoll: 0,
    joltTimer: 0,
    lastStepDt: 1 / 60,
    centerWorldX: ox,
    centerWorldY: oy + restOffsetY,
    centerWorldZ: oz,
    shotStiffenTimer: alreadyLongDead ? 0 : 0.26 + h * 0.10,
  };
  applySeveredQuadruped(rg, severed);

  const dt0 = 1 / 60;
  const invM = 1 / mass;
  const sideWorldX = cosY * sideSign;
  const sideWorldZ = -sinY * sideSign;
  const ix = hasImp ? Math.max(-4.8, Math.min(4.8, impulseX)) : sideWorldX * (1.2 + h * 0.6);
  const iz = hasImp ? Math.max(-4.8, Math.min(4.8, impulseZ)) : sideWorldZ * (1.2 + h2 * 0.6);

  if (isSnake) {
    for (let i = 0; i < particles.length; i++) {
      const w = 1 - i * 0.1;
      particles[i].px -= ix * 0.5 * w * invM * dt0;
      particles[i].pz -= iz * 0.5 * w * invM * dt0;
      particles[i].py -= 0.12 * dt0;
    }
  } else {
    // Tip upper torso sideways onto flank while hooves lag briefly -> dramatic quadruped side-fall
    for (const idx of [QR.PELVIS, QR.SPINE, QR.CHEST, QR.NECK, QR.HEAD]) {
      const pt = particles[idx];
      if (!pt.active) continue;
      pt.px -= (ix * 1.15 + sideWorldX * 3.1) * invM * dt0;
      pt.pz -= (iz * 1.15 + sideWorldZ * 3.1) * invM * dt0;
      pt.py -= 0.15 * invM * dt0;
    }
    for (let i = 0; i < 4; i++) {
      const tip = particles[QR.LEG0_TIP + i * 2];
      if (!tip.active) continue;
      tip.px -= (ix * 0.1 - sideWorldX * 0.8) * invM * dt0;
      tip.pz -= (iz * 0.1 - sideWorldZ * 0.8) * invM * dt0;
    }
  }

  if (alreadyLongDead) {
    for (let s = 0; s < 140; s++) {
      stepQuadrupedRagdoll(rg, 1 / 60, 0, 0, 0, sampleGroundY);
      if (rg.settled) break;
    }
    freezeParticles(rg.particles);
    rg.settled = true;
    rg.settleTime = 1;
  }

  syncQuadrupedDerived(rg);
  return rg;
}

export function stepQuadrupedRagdoll(
  rg: QuadrupedRagdollState,
  dt: number,
  localFloorOffsetY = 0,
  targetSlopePitch = 0,
  targetSlopeRoll = 0,
  sampleGroundY?: GroundSampleFn,
  isSolid?: SolidVoxelFn,
  severed?: RagdollSeveredFlags,
  sampleWaterY?: WaterSampleFn,
): { poseE: number; passedFlat: boolean } {
  if (severed) applySeveredQuadruped(rg, severed);
  const clampedDt = Math.min(0.033, Math.max(0.004, Number.isFinite(dt) ? dt : 1 / 60));
  rg.lastStepDt = clampedDt;
  if (rg.joltTimer > 0) rg.joltTimer = Math.max(0, rg.joltTimer - clampedDt);
  if (rg.shotStiffenTimer > 0) rg.shotStiffenTimer = Math.max(0, rg.shotStiffenTimer - clampedDt);

  if (rg.settled && !rg.inWater) {
    syncQuadrupedDerived(rg);
    return { poseE: 1, passedFlat: true };
  }

  const stiffActive = rg.shotStiffenTimer > 0;
  const stiffFrac = stiffActive ? Math.min(1, rg.shotStiffenTimer / 0.34) : 0;
  const gravity = 19.6 * (0.88 + 0.12 * rg.mass);
  const airDrag = stiffActive ? 0.94 - stiffFrac * 0.03 : 0.982;
  const hingeStiffMult = stiffActive ? 1.0 + stiffFrac * 0.40 : 1.0;
  const fallbackFloorY = rg.originY + localFloorOffsetY;

  integrateParticles(rg.particles, clampedDt, gravity, airDrag);
  applyWaterBuoyancyAndSplash(rg, clampedDt, sampleWaterY, rg.isSnake ? 1.15 : 1.0);
  for (let pass = 0; pass < 4; pass++) {
    solveConstraints(rg.particles, rg.constraints, pass === 0 ? 6 : 3);
    if (rg.hinges.length > 0) solveHingeLimits(rg.particles, rg.hinges, 1, hingeStiffMult);
    if (!rg.isSnake) solveQuadrupedSelfCollision(rg.particles, rg.bodyRadius);
    solveWorldCollisions(rg.particles, fallbackFloorY, sampleGroundY, isSolid);
  }
  solveConstraints(rg.particles, rg.constraints, 4);
  if (!rg.isSnake) solveQuadrupedSelfCollision(rg.particles, rg.bodyRadius);
  for (let i = 0; i < rg.particles.length; i++) {
    const p = rg.particles[i];
    if (!p.active || p.invMass <= 0) continue;
    const gY = sampleGroundY ? sampleGroundY(p.x, p.z) : fallbackFloorY;
    const safeGy = Number.isFinite(gY) && gY <= p.y + 0.85 && gY >= fallbackFloorY - 120.0 ? gY : fallbackFloorY;
    const minY = safeGy + p.radius;
    if (p.y <= minY + 0.008) {
      if (p.y < minY) {
        p.y = minY;
        p.py = Math.max(p.py, minY);
      }
      p.onGround = true;
    }
  }
  sanitizeFiniteParticles(rg.particles, rg.originX, fallbackFloorY, rg.originZ);

  rg.slopePitch += (targetSlopePitch - rg.slopePitch) * Math.min(1, clampedDt * 8);
  rg.slopeRoll += (targetSlopeRoll - rg.slopeRoll) * Math.min(1, clampedDt * 8);

  const maxMoveSq = maxParticleMoveSq(rg.particles);
  let groundedCount = 0;
  for (let i = 0; i < rg.particles.length; i++) {
    if (rg.particles[i].active && rg.particles[i].onGround) groundedCount++;
  }
  if (maxMoveSq < 0.000045 && groundedCount >= 2 && rg.joltTimer <= 0) {
    rg.settleTime += clampedDt;
    if (rg.settleTime >= 0.22) {
      freezeParticles(rg.particles);
      rg.settled = true;
    }
  } else {
    rg.settleTime = 0;
  }

  syncQuadrupedDerived(rg);
  const flatFrac = rg.isSnake ? 1 : Math.min(1, Math.abs(rg.rz) / 1.2);
  return { poseE: flatFrac * flatFrac * (3 - 2 * flatFrac), passedFlat: rg.isSnake || Math.abs(rg.rz) > 0.9 };
}

export function applyQuadrupedRagdollImpulse(
  rg: QuadrupedRagdollState,
  _entityYaw: number,
  worldIx: number,
  worldIy: number,
  worldIz: number,
  hx?: number,
  hy?: number,
  hz?: number,
): void {
  const dt = Math.max(0.008, Math.min(0.025, rg.lastStepDt || 1 / 60));
  const invMass = 1 / Math.max(0.55, rg.mass);
  const ix = Math.max(-7.5, Math.min(7.5, Number.isFinite(worldIx) ? worldIx : 0)) * invMass;
  const iy = Math.max(-3.5, Math.min(5.0, Number.isFinite(worldIy) ? worldIy : 0)) * invMass;
  const iz = Math.max(-7.5, Math.min(7.5, Number.isFinite(worldIz) ? worldIz : 0)) * invMass;

  let targetIdx = rg.isSnake ? 0 : QR.SPINE;
  if (hx !== undefined && hy !== undefined && hz !== undefined && Number.isFinite(hx) && Number.isFinite(hy) && Number.isFinite(hz)) {
    let bestD = Infinity;
    for (let i = 0; i < rg.particles.length; i++) {
      const pt = rg.particles[i];
      if (!pt.active) continue;
      const d = (pt.x - hx) * (pt.x - hx) + (pt.y - hy) * (pt.y - hy) + (pt.z - hz) * (pt.z - hz);
      if (d < bestD) {
        bestD = d;
        targetIdx = i;
      }
    }
  }
  const tgt = rg.particles[targetIdx];
  for (let i = 0; i < rg.particles.length; i++) {
    const pt = rg.particles[i];
    if (!pt.active) continue;
    const d = Math.hypot(pt.x - tgt.x, pt.y - tgt.y, pt.z - tgt.z);
    const w = i === targetIdx ? 1.35 : Math.max(0.14, 0.72 * Math.exp(-d * 1.6));
    pt.px -= ix * w * dt;
    pt.py -= Math.max(0.0, iy * w) * dt;
    pt.pz -= iz * w * dt;
  }
  rg.settled = false;
  rg.settleTime = 0;
  rg.joltTimer = 0.25;
  rg.shotStiffenTimer = 0.28;
}
