/**
 * Realistic External, Acoustic & Terminal Ballistics Engine
 *
 * - Velocity-Verlet projectile solver with gravity drop, G1 drag, and Wyoming 3D wind drift
 * - True height-over-bore muzzle origin
 * - Dual-source acoustics: muzzle report (attenuated by suppressor) + supersonic N-wave crack
 *   when bullet speed > speed of sound c(T) = 331.3 + 0.606 * T_C
 * - 3D DDA voxel penetration & ricochet (e.g. .30-06 punches through 0.5m pine lumber, stops/ricochets off granite)
 * - Anatomical armor resolution against all 10 grounded infected types (Hard hat, IIIA Kevlar, Level IV ceramic plates)
 */

import { BLOCK_IDS, FirearmTrait, getBlockTrait } from './catalog';
import { InfectedEntity, applyInfectedBallisticHit } from './infected';
import { RaiderEntity, applyRaiderHit } from './raiders';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { testSegmentAgainstAnimalHitbox } from './worldPolish';
import { ANIMAL_SPECS, SkyBirdEntity, WildlifeEntity, applyAnimalHit, applyBirdHit } from './wildlife';
import { testCrawlerHitbox } from './tacticsRules';
import { evaluateLimbDismemberment, isGoreCapableWeapon } from './combatRules';
import { GoreLimbKind, resolveLocationalGoreLimb } from './polishRules';

export interface ExactRigHitResult {
  dist: number;
  zone: 'head' | 'torso' | 'limbs';
  goreLimb?: GoreLimbKind;
  hx: number;
  hy: number;
  hz: number;
  nx: number;
  ny: number;
  nz: number;
}

export interface ExactRigHitTester {
  raycastInfected?: (
    id: number,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ) => ExactRigHitResult | null;
  raycastRaider?: (
    id: number,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ) => ExactRigHitResult | null;
  raycastWildlife?: (
    id: number,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ) => ExactRigHitResult | null;
}

export interface ActiveProjectile {
  id: number;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  bulletMassKg: number;
  ballisticCoeff: number;
  armorPenClass: number;
  supersonic: boolean;
  age: number;
  alive: boolean;
  ricocheted: boolean;
  isArrow?: boolean;
  energyScale?: number;
  weaponCode?: string;
}

export interface BallisticImpactEvent {
  type:
    | 'voxel_hit'
    | 'voxel_penetrate'
    | 'glass_shatter'
    | 'ricochet'
    | 'infected_flesh'
    | 'infected_armor_stop'
    | 'infected_kill'
    | 'raider_hit'
    | 'raider_kill'
    | 'wildlife_hit'
    | 'wildlife_kill'
    | 'bird_kill'
    | 'water_splash';
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  blockId?: number;
  brokenVoxel?: { vx: number; vy: number; vz: number };
  infectedId?: number;
  raiderId?: number;
  wildlifeId?: number;
  birdId?: number;
  hitZone?: 'head' | 'torso' | 'limbs';
  goreLimb?: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
  goreCapable?: boolean;
  isCorpse?: boolean;
  isArrow?: boolean;
  isBolt?: boolean;
  dirX?: number;
  dirY?: number;
  dirZ?: number;
  remainingEnergyJ: number;
}

export interface ShotAcousticProfile {
  muzzleReportDb: number;
  hasSupersonicCrack: boolean;
  speedOfSoundMs: number;
}

let nextProjId = 1;

export function speedOfSoundAtTempC(tempC: number): number {
  return 331.3 + 0.606 * tempC;
}

export function computeShotAcoustics(
  firearm: FirearmTrait,
  ambientTempC: number,
  opts?: { suppressedOverride?: boolean; soundDbDelta?: number; velocityOverrideMs?: number },
): ShotAcousticProfile {
  const cSound = speedOfSoundAtTempC(ambientTempC);
  const effVel = opts?.velocityOverrideMs ?? firearm.muzzleVelocityMs;
  const suppressed = opts?.suppressedOverride ?? firearm.suppressed;
  const hasSupersonicCrack = effVel > cSound && !firearm.subsonic && !firearm.caliber.includes('Arrow') && !firearm.caliber.includes('Rock');
  const baseDb = firearm.caliber.includes('Rock')
    ? 38
    : firearm.caliber.includes('Arrow')
      ? 54
    : firearm.caliber.includes('12ga')
      ? 162
      : firearm.caliber.includes('20ga')
        ? 158
        : firearm.caliber.includes('.300 Mag') || firearm.caliber.includes('.45-70')
          ? 166
          : firearm.caliber.includes('.30-06') || firearm.caliber.includes('.308') || firearm.caliber.includes('7.62×51') || firearm.caliber.includes('.270')
            ? 164
            : firearm.caliber.includes('7.62') || firearm.caliber.includes('6.5mm')
              ? 161
              : firearm.caliber.includes('.30-30') || firearm.caliber.includes('.243')
                ? 160
                : firearm.caliber.includes('5.56') || firearm.caliber.includes('.223')
                  ? 159
                  : firearm.caliber.includes('.44')
                    ? 160
                    : firearm.caliber.includes('.357') || firearm.caliber.includes('.40') || firearm.caliber.includes('.45')
                      ? 158
                      : firearm.caliber.includes('9×19') || firearm.caliber.includes('9mm')
                        ? 154
                        : firearm.caliber.includes('.22')
                          ? 138
                          : 152;
  const suppressorReduction = firearm.caliber.includes('Arrow') || firearm.caliber.includes('Rock')
    ? 0
    : opts?.soundDbDelta !== undefined
      ? Math.max(-42, Math.min(12, opts.soundDbDelta)) + (firearm.suppressed && opts.soundDbDelta >= 0 ? -32 : 0)
      : suppressed
        ? -32
        : 0;
  return {
    muzzleReportDb: Math.max(36, Math.min(170, baseDb + suppressorReduction)),
    hasSupersonicCrack,
    speedOfSoundMs: cSound,
  };
}

export function computeFirearmRecoil(
  firearm: FirearmTrait,
  firearmMassKg: number,
  stance: 'stand' | 'crouch' | 'prone',
  ads: boolean,
  stamina01: number,
  recoilImpulseOverrideNs?: number,
): { pitchKickRad: number; yawKickRad: number; rearPush: number } {
  const stanceMult = stance === 'prone' ? 0.52 : stance === 'crouch' ? 0.76 : 1.0;
  const adsMult = ads ? 0.8 : 1.0;
  const fatigueMult = 1 + (1 - stamina01) * 0.42;
  const impulse = recoilImpulseOverrideNs ?? firearm.recoilImpulseNs;
  const impulseRatio = impulse / Math.max(1.0, firearmMassKg);
  const basePitch = impulseRatio * 0.0112 * stanceMult * adsMult * fatigueMult;
  return {
    pitchKickRad: basePitch,
    yawKickRad: (Math.random() - 0.5) * basePitch * 0.42,
    rearPush: impulseRatio * 0.018 * stanceMult,
  };
}

/**
 * Sample circular Gaussian offset using Box-Muller (realistic shot cone instead of square box).
 */
function sampleCircularCone(maxSpreadRad: number): [number, number] {
  const u1 = Math.max(1e-6, Math.random());
  const u2 = Math.random();
  const mag = Math.sqrt(-2 * Math.log(u1)) * maxSpreadRad * 0.52;
  const clamped = Math.min(maxSpreadRad * 1.45, mag);
  const ang = u2 * Math.PI * 2;
  return [Math.cos(ang) * clamped, Math.sin(ang) * clamped];
}

/**
 * Spawns one or more projectiles (single rifle bullet or buckshot pellets) from true muzzle socket
 * with circular Gaussian cone dispersion and attachment-modified stats.
 */
export function spawnFirearmProjectiles(
  firearm: FirearmTrait,
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  ambientTempC: number,
  swayRad = 0,
  opts?: { velocityOverrideMs?: number; spreadOverrideRad?: number; penBonus?: number; energyScale?: number; weaponCode?: string },
): ActiveProjectile[] {
  const pellets = firearm.pellets ?? 1;
  const cSound = speedOfSoundAtTempC(ambientTempC);
  const cal = firearm.caliber;
  const basePen =
    cal.includes('.300 Mag') || cal.includes('.30-06') || cal.includes('.308') || cal.includes('7.62×51') || cal.includes('.270')
      ? 4
      : cal.includes('5.56') || cal.includes('.223') || cal.includes('7.62') || cal.includes('6.5mm') || cal.includes('.243') || cal.includes('.30-30') || cal.includes('.45-70')
        ? 3
        : cal.includes('.300 BLK') || cal.includes('.357') || cal.includes('.44') || cal.includes('Arrow') || cal.includes('Slug')
          ? 2
          : 1;
  const armorPenClass = Math.min(5, basePen + (opts?.penBonus ?? 0));
  const ballisticCoeff =
    pellets > 1
      ? 0.08
      : cal.includes('.300 Mag') || cal.includes('6.5mm')
        ? 0.49
        : cal.includes('.30-06') || cal.includes('.308') || cal.includes('7.62×51') || cal.includes('.270')
          ? 0.44
          : cal.includes('.243') || cal.includes('5.56') || cal.includes('.223')
            ? 0.36
            : cal.includes('7.62') || cal.includes('.45-70')
              ? 0.31
              : cal.includes('.30-30')
                ? 0.25
                : cal.includes('Arrow')
                  ? 0.22
                  : cal.includes('.44') || cal.includes('.357')
                    ? 0.2
                    : cal.includes('.22')
                      ? 0.14
                      : 0.19;

  // Build orthonormal tangent basis perpendicular to aim ray
  const upX = Math.abs(dirY) > 0.92 ? 1 : 0;
  const upY = Math.abs(dirY) > 0.92 ? 0 : 1;
  const upZ = 0;
  let rX = upY * dirZ - upZ * dirY;
  let rY = upZ * dirX - upX * dirZ;
  let rZ = upX * dirY - upY * dirX;
  const rLen = Math.hypot(rX, rY, rZ) || 1;
  rX /= rLen; rY /= rLen; rZ /= rLen;
  const uX = dirY * rZ - dirZ * rY;
  const uY = dirZ * rX - dirX * rZ;
  const uZ = dirX * rY - dirY * rX;

  const originX = eyeX + dirX * 0.08;
  const originY = eyeY - 0.015 + dirY * 0.08;
  const originZ = eyeZ + dirZ * 0.08;
  const speed = opts?.velocityOverrideMs ?? firearm.muzzleVelocityMs;
  const totalSpread = (opts?.spreadOverrideRad ?? firearm.spreadRad) + swayRad;

  const out: ActiveProjectile[] = [];
  for (let i = 0; i < pellets; i++) {
    const [offR, offU] = sampleCircularCone(totalSpread);
    const sx = dirX + rX * offR + uX * offU;
    const sy = dirY + rY * offR + uY * offU;
    const sz = dirZ + rZ * offR + uZ * offU;
    const len = Math.hypot(sx, sy, sz) || 1;
    out.push({
      id: nextProjId++,
      x: originX,
      y: originY,
      z: originZ,
      prevX: originX,
      prevY: originY,
      prevZ: originZ,
      vx: (sx / len) * speed,
      vy: (sy / len) * speed,
      vz: (sz / len) * speed,
      bulletMassKg: firearm.bulletMassG / 1000,
      ballisticCoeff,
      armorPenClass,
      supersonic: speed > cSound && !firearm.subsonic && !cal.includes('Arrow') && !cal.includes('Bolt'),
      age: 0,
      alive: true,
      ricocheted: false,
      isArrow: cal.includes('Arrow') || cal.includes('Bolt') || opts?.weaponCode === 'wpn_crossbow_tactical',
      energyScale: opts?.energyScale ?? (cal.includes('Arrow') || cal.includes('Bolt') ? 8.2 : 1.0),
      weaponCode: opts?.weaponCode,
    });
  }
  return out;
}

/**
 * Steps all active projectiles with Velocity-Verlet gravity, drag, Wyoming crosswind drift,
 * anatomical infected + raider + wildlife + bird hitboxes, and 0.5m voxel penetration/ricochet.
 */
export function stepBallistics(
  projectiles: ActiveProjectile[],
  world: HalfVoxelWorld,
  infectedList: InfectedEntity[],
  windX: number,
  windZ: number,
  dt: number,
  wildlifeList?: WildlifeEntity[],
  birdList?: SkyBirdEntity[],
  attackerX?: number,
  attackerZ?: number,
  raidersList?: RaiderEntity[],
  exactRigTester?: ExactRigHitTester,
): BallisticImpactEvent[] {
  const events: BallisticImpactEvent[] = [];
  const G = 9.81;

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    if (!p.alive) {
      projectiles.splice(i, 1);
      continue;
    }

    p.age += dt;
    if (p.age > 2.5) {
      p.alive = false;
      projectiles.splice(i, 1);
      continue;
    }

    p.prevX = p.x;
    p.prevY = p.y;
    p.prevZ = p.z;

    // Velocity-Verlet with relative airspeed drag & live Wyoming wind drift
    const relVx = p.vx - windX;
    const relVy = p.vy;
    const relVz = p.vz - windZ;
    const relSpeed = Math.hypot(relVx, relVy, relVz);
    const dragK = 0.00055 / Math.max(0.05, p.ballisticCoeff);
    const ax = -dragK * relSpeed * relVx;
    const ay = -G - dragK * relSpeed * relVy;
    const az = -dragK * relSpeed * relVz;

    const nextX = p.x + p.vx * dt + 0.5 * ax * dt * dt;
    const nextY = p.y + p.vy * dt + 0.5 * ay * dt * dt;
    const nextZ = p.z + p.vz * dt + 0.5 * az * dt * dt;
    p.vx += ax * dt;
    p.vy += ay * dt;
    p.vz += az * dt;

    const segDx = nextX - p.x;
    const segDy = nextY - p.y;
    const segDz = nextZ - p.z;
    const segLen = Math.hypot(segDx, segDy, segDz);
    if (segLen < 1e-5) continue;

    // 1. Check voxel intersection along segment (solid + glass blocks)
    const voxHit = world.raycast(p.x, p.y, p.z, segDx, segDy, segDz, segLen, false);
    const voxDist = voxHit ? voxHit.distanceM : segLen + 1;

    // 1b. Detect water surface crossing along the segment for splash feedback WITHOUT blocking/stopping bullets!
    const maxSplashDist = Math.min(segLen, voxDist);
    const splashSteps = Math.max(1, Math.min(24, Math.ceil(maxSplashDist / VOXEL_SIZE)));
    const prevBlock = world.getBlock(
      Math.floor(p.x / VOXEL_SIZE),
      Math.floor(p.y / VOXEL_SIZE),
      Math.floor(p.z / VOXEL_SIZE),
    );
    let wasWater = prevBlock === BLOCK_IDS.SNOWMELT_WATER || prevBlock === BLOCK_IDS.NUCLEAR_SLUDGE;
    for (let si = 1; si <= splashSteps; si++) {
      const f = si / splashSteps;
      const sx = p.x + segDx * f;
      const sy = p.y + segDy * f;
      const sz = p.z + segDz * f;
      if (f * segLen >= voxDist) break;
      const sb = world.getBlock(
        Math.floor(sx / VOXEL_SIZE),
        Math.floor(sy / VOXEL_SIZE),
        Math.floor(sz / VOXEL_SIZE),
      );
      const isWater = sb === BLOCK_IDS.SNOWMELT_WATER || sb === BLOCK_IDS.NUCLEAR_SLUDGE;
      if (!wasWater && isWater) {
        events.push({
          type: 'water_splash',
          x: sx,
          y: (Math.floor(sy / VOXEL_SIZE) + 1) * VOXEL_SIZE,
          z: sz,
          nx: 0,
          ny: 1,
          nz: 0,
          blockId: sb,
          remainingEnergyJ: 0.5 * p.bulletMassKg * (p.vx * p.vx + p.vy * p.vy + p.vz * p.vz),
        });
        break;
      }
      wasWater = isWater;
    }

    const ndx = segDx / segLen;
    const ndy = segDy / segLen;
    const ndz = segDz / segLen;
    const maxEntityDist = Math.min(segLen, voxDist);

    // 2. Check infected anatomical hitboxes (exact Three.js rig raycast when available, else calibrated sim fallback!)
    let closestInf: { ent: InfectedEntity; dist: number; zone: 'head' | 'torso' | 'limbs'; goreLimb?: GoreLimbKind; hx: number; hy: number; hz: number; nx?: number; ny?: number; nz?: number } | null = null;
    for (const inf of infectedList) {
      if (exactRigTester?.raycastInfected) {
        // Quick broad-phase distance cull before exact bone raycast
        const quickMidY = inf.y + (inf.alive && inf.archetype !== 'crawler' ? 0.95 : 0.35);
        const qProj = (inf.x - p.x) * ndx + (quickMidY - p.y) * ndy + (inf.z - p.z) * ndz;
        if (qProj < -1.8 || qProj > maxEntityDist + 1.8) continue;
        const qt = Math.max(0, Math.min(maxEntityDist, qProj));
        const qdx = p.x + ndx * qt - inf.x;
        const qdy = p.y + ndy * qt - quickMidY;
        const qdz = p.z + ndz * qt - inf.z;
        if (qdx * qdx + qdy * qdy + qdz * qdz > 3.6) continue;
        const rHit = exactRigTester.raycastInfected(inf.id, p.x, p.y, p.z, ndx, ndy, ndz, Math.min(maxEntityDist, closestInf ? closestInf.dist : maxEntityDist));
        if (rHit && (!closestInf || rHit.dist < closestInf.dist)) {
          closestInf = { ent: inf, dist: rHit.dist, zone: rHit.zone, goreLimb: rHit.goreLimb, hx: rHit.hx, hy: rHit.hy, hz: rHit.hz, nx: rHit.nx, ny: rHit.ny, nz: rHit.nz };
        }
        continue;
      }
      const isCrawler = inf.archetype === 'crawler';
      if (inf.alive && isCrawler) {
        const hit = testCrawlerHitbox(
          p.x,
          p.y,
          p.z,
          ndx,
          ndy,
          ndz,
          maxEntityDist,
          inf.x,
          inf.y,
          inf.z,
          inf.yaw,
        );
        if (hit.hit && (!closestInf || hit.dist < closestInf.dist)) {
          closestInf = { ent: inf, dist: hit.dist, zone: hit.zone, hx: hit.hx, hy: hit.hy, hz: hit.hz };
        }
        continue;
      }
      if (!inf.alive) {
        // Low downed-corpse oriented hitbox so players can shoot dead zombies & sever limbs!
        const fx = Math.sin(inf.yaw);
        const fz = Math.cos(inf.yaw);
        const corpseParts: ReadonlyArray<{ offF: number; offY: number; r: number; zone: 'head' | 'torso' | 'limbs'; limb: GoreLimbKind }> = [
          { offF: 0.68, offY: 0.24, r: 0.22, zone: 'head', limb: 'head' },
          { offF: 0.14, offY: 0.22, r: 0.28, zone: 'torso', limb: 'leftArm' },
          { offF: -0.46, offY: 0.18, r: 0.24, zone: 'limbs', limb: 'leftLeg' },
        ];
        const sev = inf.severedLimbs;
        for (const cp of corpseParts) {
          if (cp.limb === 'head' && sev?.head) continue;
          const px = inf.x + fx * cp.offF;
          const py = inf.y + cp.offY;
          const pz = inf.z + fz * cp.offF;
          const proj = (px - p.x) * ndx + (py - p.y) * ndy + (pz - p.z) * ndz;
          if (proj < -cp.r || proj > maxEntityDist + cp.r) continue;
          const clampedT = Math.max(0, Math.min(maxEntityDist, proj));
          const cx = p.x + ndx * clampedT;
          const cy = p.y + ndy * clampedT;
          const cz = p.z + ndz * clampedT;
          if ((cx - px) ** 2 + (cy - py) ** 2 + (cz - pz) ** 2 <= cp.r * cp.r) {
            if (!closestInf || clampedT < closestInf.dist) {
              closestInf = { ent: inf, dist: clampedT, zone: cp.zone, goreLimb: cp.limb, hx: cx, hy: cy, hz: cz };
            }
          }
        }
        continue;
      }
      const isSwim = Boolean(inf.isSwimming);
      const maxH = isSwim ? 1.56 : 1.82;
      const bodyRadius = 0.36;
      const midY = inf.y + maxH * 0.52;
      const proj = (inf.x - p.x) * ndx + (midY - p.y) * ndy + (inf.z - p.z) * ndz;
      if (proj < -0.35 || proj > maxEntityDist + bodyRadius) continue;
      const clampedT = Math.max(0, Math.min(maxEntityDist, proj));
      const cx = p.x + ndx * clampedT;
      const cy = p.y + ndy * clampedT;
      const cz = p.z + ndz * clampedT;
      const radDist = Math.hypot(cx - inf.x, cz - inf.z);
      if (radDist <= bodyRadius && cy >= inf.y && cy <= inf.y + maxH) {
        const relY = cy - inf.y;
        const zone: 'head' | 'torso' | 'limbs' = isSwim
          ? relY > 1.08 ? 'head' : relY > 0.55 ? 'torso' : 'limbs'
          : relY > 1.44 ? 'head' : relY > 0.78 ? 'torso' : 'limbs';
        if (!closestInf || clampedT < closestInf.dist) {
          closestInf = { ent: inf, dist: clampedT, zone, hx: cx, hy: cy, hz: cz };
        }
      }
    }

    // 2b. Check hostile raiders (plus downed corpses!) with exact rig raycast or calibrated fallback
    let closestRaider: { ent: RaiderEntity; dist: number; zone: 'head' | 'torso' | 'limbs'; goreLimb?: GoreLimbKind; hx: number; hy: number; hz: number; nx?: number; ny?: number; nz?: number } | null = null;
    if (raidersList) {
      for (const r of raidersList) {
        if (exactRigTester?.raycastRaider) {
          const quickMidY = r.y + (r.alive ? 0.96 : 0.32);
          const qProj = (r.x - p.x) * ndx + (quickMidY - p.y) * ndy + (r.z - p.z) * ndz;
          if (qProj < -1.8 || qProj > maxEntityDist + 1.8) continue;
          const qt = Math.max(0, Math.min(maxEntityDist, qProj));
          const qdx = p.x + ndx * qt - r.x;
          const qdy = p.y + ndy * qt - quickMidY;
          const qdz = p.z + ndz * qt - r.z;
          if (qdx * qdx + qdy * qdy + qdz * qdz > 3.6) continue;
          const rHit = exactRigTester.raycastRaider(r.id, p.x, p.y, p.z, ndx, ndy, ndz, Math.min(maxEntityDist, closestRaider ? closestRaider.dist : maxEntityDist));
          if (rHit && (!closestRaider || rHit.dist < closestRaider.dist)) {
            closestRaider = { ent: r, dist: rHit.dist, zone: rHit.zone, goreLimb: rHit.goreLimb, hx: rHit.hx, hy: rHit.hy, hz: rHit.hz, nx: rHit.nx, ny: rHit.ny, nz: rHit.nz };
          }
          continue;
        }
        if (!r.alive) {
          const fx = Math.sin(r.yaw);
          const fz = Math.cos(r.yaw);
          const midY = r.y + 0.24;
          const proj = (r.x - p.x) * ndx + (midY - p.y) * ndy + (r.z - p.z) * ndz;
          if (proj < -0.4 || proj > maxEntityDist + 0.85) continue;
          const clampedT = Math.max(0, Math.min(maxEntityDist, proj));
          const cx = p.x + ndx * clampedT;
          const cy = p.y + ndy * clampedT;
          const cz = p.z + ndz * clampedT;
          if (Math.hypot(cx - (r.x + fx * 0.1), cz - (r.z + fz * 0.1)) <= 0.72 && cy >= r.y - 0.08 && cy <= r.y + 0.52) {
            if (!closestRaider || clampedT < closestRaider.dist) {
              closestRaider = { ent: r, dist: clampedT, zone: 'torso', hx: cx, hy: cy, hz: cz };
            }
          }
          continue;
        }
        const midY = r.y + 0.96;
        const proj = (r.x - p.x) * ndx + (midY - p.y) * ndy + (r.z - p.z) * ndz;
        if (proj < -0.35 || proj > maxEntityDist + 0.36) continue;
        const clampedT = Math.max(0, Math.min(maxEntityDist, proj));
        const cx = p.x + ndx * clampedT;
        const cy = p.y + ndy * clampedT;
        const cz = p.z + ndz * clampedT;
        const radDist = Math.hypot(cx - r.x, cz - r.z);
        if (radDist <= 0.34 && cy >= r.y && cy <= r.y + 1.84) {
          const relY = cy - r.y;
          const zone: 'head' | 'torso' | 'limbs' = relY > 1.44 ? 'head' : relY > 0.78 ? 'torso' : 'limbs';
          if (!closestRaider || clampedT < closestRaider.dist) {
            closestRaider = { ent: r, dist: clampedT, zone, hx: cx, hy: cy, hz: cz };
          }
        }
      }
    }

    // 3. Check biome wildlife exact rig raycast or oriented 3D hitboxes (plus downed carcasses!)
    let closestAnimal: { ent: WildlifeEntity; dist: number; zone: 'head' | 'torso' | 'limbs'; goreLimb?: GoreLimbKind; hx: number; hy: number; hz: number; nx?: number; ny?: number; nz?: number } | null = null;
    if (wildlifeList) {
      const segEndX = p.x + ndx * maxEntityDist;
      const segEndY = p.y + ndy * maxEntityDist;
      const segEndZ = p.z + ndz * maxEntityDist;
      for (const a of wildlifeList) {
        if (exactRigTester?.raycastWildlife) {
          const spec = ANIMAL_SPECS[a.species];
          const quickMidY = a.y + (a.alive ? spec.bodyHeight * 0.5 : spec.bodyRadius * 0.65);
          const qProj = (a.x - p.x) * ndx + (quickMidY - p.y) * ndy + (a.z - p.z) * ndz;
          if (qProj < -2.4 || qProj > maxEntityDist + 2.4) continue;
          const qt = Math.max(0, Math.min(maxEntityDist, qProj));
          const qdx = p.x + ndx * qt - a.x;
          const qdy = p.y + ndy * qt - quickMidY;
          const qdz = p.z + ndz * qt - a.z;
          if (qdx * qdx + qdy * qdy + qdz * qdz > 5.8) continue;
          const rHit = exactRigTester.raycastWildlife(a.id, p.x, p.y, p.z, ndx, ndy, ndz, Math.min(maxEntityDist, closestAnimal ? closestAnimal.dist : maxEntityDist));
          if (rHit && (!closestAnimal || rHit.dist < closestAnimal.dist)) {
            closestAnimal = { ent: a, dist: rHit.dist, zone: rHit.zone, goreLimb: rHit.goreLimb, hx: rHit.hx, hy: rHit.hy, hz: rHit.hz, nx: rHit.nx, ny: rHit.ny, nz: rHit.nz };
          }
          continue;
        }
        if (!a.alive) {
          const midY = a.y + 0.25;
          const proj = (a.x - p.x) * ndx + (midY - p.y) * ndy + (a.z - p.z) * ndz;
          if (proj < -0.4 || proj > maxEntityDist + 1.0) continue;
          const clampedT = Math.max(0, Math.min(maxEntityDist, proj));
          const cx = p.x + ndx * clampedT;
          const cy = p.y + ndy * clampedT;
          const cz = p.z + ndz * clampedT;
          if (Math.hypot(cx - a.x, cz - a.z) <= 0.85 && cy >= a.y - 0.1 && cy <= a.y + 0.6) {
            if (!closestAnimal || clampedT < closestAnimal.dist) {
              closestAnimal = { ent: a, dist: clampedT, zone: 'torso', hx: cx, hy: cy, hz: cz };
            }
          }
          continue;
        }
        const spec = ANIMAL_SPECS[a.species];
        const hit = testSegmentAgainstAnimalHitbox(
          p.x, p.y, p.z,
          segEndX, segEndY, segEndZ,
          a.x, a.y, a.z,
          a.yaw,
          spec,
        );
        if (hit) {
          const hitDist = hit.t * maxEntityDist;
          if (!closestAnimal || hitDist < closestAnimal.dist) {
            closestAnimal = {
              ent: a,
              dist: hitDist,
              zone: hit.zone === 'head' ? 'head' : 'torso',
              hx: hit.hx,
              hy: hit.hy,
              hz: hit.hz,
            };
          }
        }
      }
    }

    // 4. Check soaring sky bird 3D sphere hitboxes
    let closestBird: { ent: SkyBirdEntity; dist: number; hx: number; hy: number; hz: number } | null = null;
    if (birdList) {
      for (const b of birdList) {
        if (!b.alive) continue;
        const proj = (b.x - p.x) * ndx + (b.y - p.y) * ndy + (b.z - p.z) * ndz;
        if (proj < -0.3 || proj > maxEntityDist + 0.65) continue;
        const clampedT = Math.max(0, Math.min(maxEntityDist, proj));
        const cx = p.x + ndx * clampedT;
        const cy = p.y + ndy * clampedT;
        const cz = p.z + ndz * clampedT;
        if (Math.hypot(cx - b.x, cy - b.y, cz - b.z) <= 0.65) {
          if (!closestBird || clampedT < closestBird.dist) {
            closestBird = { ent: b, dist: clampedT, hx: cx, hy: cy, hz: cz };
          }
        }
      }
    }

    const infDist = closestInf ? closestInf.dist : Infinity;
    const raiDist = closestRaider ? closestRaider.dist : Infinity;
    const aniDist = closestAnimal ? closestAnimal.dist : Infinity;
    const brdDist = closestBird ? closestBird.dist : Infinity;

    if (closestBird && brdDist <= infDist && brdDist <= raiDist && brdDist <= aniDist) {
      applyBirdHit(closestBird.ent);
      events.push({
        type: 'bird_kill',
        x: closestBird.hx, y: closestBird.hy, z: closestBird.hz,
        nx: -ndx, ny: 0.2, nz: -ndz,
        birdId: closestBird.ent.id,
        remainingEnergyJ: 0,
      });
      p.alive = false;
      const lastB = projectiles.length - 1;
      if (i !== lastB) projectiles[i] = projectiles[lastB];
      projectiles.pop();
      continue;
    }

    if (closestRaider && raiDist <= infDist && raiDist <= aniDist) {
      const speedNow = Math.hypot(p.vx, p.vy, p.vz);
      const eScale = p.energyScale ?? 1.0;
      const keJ = 0.5 * p.bulletMassKg * speedNow * speedNow * eScale;
      const wasDead = !closestRaider.ent.alive;
      const goreCapable = !p.isArrow && isGoreCapableWeapon({ weaponCode: p.weaponCode, kineticEnergyJ: keJ });
      const locLimb: GoreLimbKind = closestRaider.goreLimb ?? resolveLocationalGoreLimb(
        closestRaider.hx, closestRaider.hy, closestRaider.hz,
        closestRaider.ent.x, closestRaider.ent.y, closestRaider.ent.z,
        closestRaider.ent.yaw, 1.84, wasDead,
      );
      if (wasDead) {
        let severedNow: GoreLimbKind | undefined;
        if (goreCapable) {
          const sev = (closestRaider.ent.severedLimbs ??= {});
          if (!sev[locLimb]) {
            const hits = (closestRaider.ent.goreLimbHits ??= {});
            const evalRes = evaluateLimbDismemberment({
              targetKind: 'raider',
              weaponCode: p.weaponCode,
              kineticEnergyJ: keJ,
              isCorpse: true,
              priorLimbHits: hits[locLimb],
            });
            hits[locLimb] = evalRes.nextLimbHits;
            if (evalRes.severed) {
              sev[locLimb] = true;
              severedNow = locLimb;
            }
          }
        }
        events.push({
          type: 'raider_hit',
          x: closestRaider.hx, y: closestRaider.hy, z: closestRaider.hz,
          nx: closestRaider.nx ?? -ndx, ny: closestRaider.ny ?? 0.3, nz: closestRaider.nz ?? -ndz,
          raiderId: closestRaider.ent.id,
          hitZone: locLimb === 'head' ? 'head' : locLimb.includes('Leg') ? 'limbs' : 'torso',
          goreLimb: severedNow,
          goreCapable,
          isCorpse: true,
          isArrow: p.isArrow,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          dirX: ndx, dirY: ndy, dirZ: ndz,
          remainingEnergyJ: 0,
        });
      } else {
        // Armor mitigation on raiders unless defeated by rifle/high penClass
        const armorMit = closestRaider.zone === 'torso' && p.armorPenClass < 3 ? 0.62 : 1.0;
        const res = applyRaiderHit(closestRaider.ent, closestRaider.zone, keJ * armorMit, ndx, ndz, world, { goreLimb: locLimb });
        let severedNow: GoreLimbKind | undefined;
        if (goreCapable && (res.killed || closestRaider.zone === 'limbs' || closestRaider.zone === 'head')) {
          const sev = (closestRaider.ent.severedLimbs ??= {});
          if (!sev[locLimb]) {
            const hits = (closestRaider.ent.goreLimbHits ??= {});
            const evalRes = evaluateLimbDismemberment({
              targetKind: 'raider',
              weaponCode: p.weaponCode,
              kineticEnergyJ: keJ * armorMit,
              isCorpse: false,
              isKill: res.killed,
              priorLimbHits: hits[locLimb],
            });
            hits[locLimb] = evalRes.nextLimbHits;
            if (evalRes.severed) {
              sev[locLimb] = true;
              severedNow = locLimb;
            }
          }
        }
        events.push({
          type: res.killed ? 'raider_kill' : 'raider_hit',
          x: closestRaider.hx, y: closestRaider.hy, z: closestRaider.hz,
          nx: closestRaider.nx ?? -ndx, ny: closestRaider.ny ?? 0.2, nz: closestRaider.nz ?? -ndz,
          raiderId: closestRaider.ent.id,
          hitZone: closestRaider.zone,
          goreLimb: severedNow,
          goreCapable,
          isArrow: p.isArrow,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          dirX: ndx, dirY: ndy, dirZ: ndz,
          remainingEnergyJ: Math.max(0, keJ * (res.killed ? 0.25 : 0)),
        });
      }
      p.alive = false;
      const lastR = projectiles.length - 1;
      if (i !== lastR) projectiles[i] = projectiles[lastR];
      projectiles.pop();
      continue;
    }

    if (closestAnimal && aniDist <= infDist) {
      const speedNow = Math.hypot(p.vx, p.vy, p.vz);
      const eScale = p.energyScale ?? 1.0;
      const keJ = 0.5 * p.bulletMassKg * speedNow * speedNow * eScale;
      const wasDead = !closestAnimal.ent.alive;
      const goreCapable = !p.isArrow && isGoreCapableWeapon({ weaponCode: p.weaponCode, kineticEnergyJ: keJ });
      const locLimb: GoreLimbKind = closestAnimal.goreLimb ?? resolveLocationalGoreLimb(
        closestAnimal.hx, closestAnimal.hy, closestAnimal.hz,
        closestAnimal.ent.x, closestAnimal.ent.y, closestAnimal.ent.z,
        closestAnimal.ent.yaw, 1.35, wasDead,
      );
      const animalSpec = ANIMAL_SPECS[closestAnimal.ent.species];
      const animalToughness = Math.max(0.55, Math.min(1.75, 0.55 + animalSpec.bodyRadius * 1.4));
      if (wasDead) {
        let severedNow: GoreLimbKind | undefined;
        if (goreCapable) {
          const sev = (closestAnimal.ent.severedLimbs ??= {});
          if (!sev[locLimb]) {
            const hits = (closestAnimal.ent.goreLimbHits ??= {});
            const evalRes = evaluateLimbDismemberment({
              targetKind: 'wildlife',
              weaponCode: p.weaponCode,
              kineticEnergyJ: keJ,
              isCorpse: true,
              priorLimbHits: hits[locLimb],
              toughnessScale: animalToughness,
            });
            hits[locLimb] = evalRes.nextLimbHits;
            if (evalRes.severed) {
              sev[locLimb] = true;
              severedNow = locLimb;
            }
          }
        }
        events.push({
          type: 'wildlife_hit',
          x: closestAnimal.hx, y: closestAnimal.hy, z: closestAnimal.hz,
          nx: closestAnimal.nx ?? -ndx, ny: closestAnimal.ny ?? 0.3, nz: closestAnimal.nz ?? -ndz,
          wildlifeId: closestAnimal.ent.id,
          hitZone: closestAnimal.zone,
          goreLimb: severedNow,
          goreCapable,
          isCorpse: true,
          isArrow: p.isArrow,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          dirX: ndx, dirY: ndy, dirZ: ndz,
          remainingEnergyJ: 0,
        });
      } else {
        const zoneMult = closestAnimal.zone === 'head' ? 1.85 : 1.0;
        const res = applyAnimalHit(closestAnimal.ent, keJ, p.x, p.z, closestAnimal.zone, world);
        let severedNow: GoreLimbKind | undefined;
        if (goreCapable && (res.killed || closestAnimal.zone === 'head' || closestAnimal.zone === 'limbs')) {
          const sev = (closestAnimal.ent.severedLimbs ??= {});
          if (!sev[locLimb]) {
            const hits = (closestAnimal.ent.goreLimbHits ??= {});
            const evalRes = evaluateLimbDismemberment({
              targetKind: 'wildlife',
              weaponCode: p.weaponCode,
              kineticEnergyJ: keJ * zoneMult,
              isCorpse: false,
              isKill: res.killed,
              priorLimbHits: hits[locLimb],
              toughnessScale: animalToughness,
            });
            hits[locLimb] = evalRes.nextLimbHits;
            if (evalRes.severed) {
              sev[locLimb] = true;
              severedNow = locLimb;
            }
          }
        }
        events.push({
          type: res.killed ? 'wildlife_kill' : 'wildlife_hit',
          x: closestAnimal.hx, y: closestAnimal.hy, z: closestAnimal.hz,
          nx: closestAnimal.nx ?? -ndx, ny: closestAnimal.ny ?? 0.2, nz: closestAnimal.nz ?? -ndz,
          wildlifeId: closestAnimal.ent.id,
          hitZone: closestAnimal.zone,
          goreLimb: severedNow,
          goreCapable,
          isArrow: p.isArrow,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          dirX: ndx, dirY: ndy, dirZ: ndz,
          remainingEnergyJ: Math.max(0, keJ - 400),
        });
      }
      p.alive = false;
      const lastA = projectiles.length - 1;
      if (i !== lastA) projectiles[i] = projectiles[lastA];
      projectiles.pop();
      continue;
    }

    if (closestInf) {
      const speedNow = Math.hypot(p.vx, p.vy, p.vz);
      const eScale = p.energyScale ?? 1.0;
      const keJ = 0.5 * p.bulletMassKg * speedNow * speedNow * eScale;
      const wasDead = !closestInf.ent.alive;
      const goreCapable = !p.isArrow && isGoreCapableWeapon({ weaponCode: p.weaponCode, kineticEnergyJ: keJ });
      const locLimb: GoreLimbKind = closestInf.goreLimb ?? resolveLocationalGoreLimb(
        closestInf.hx, closestInf.hy, closestInf.hz,
        closestInf.ent.x, closestInf.ent.y, closestInf.ent.z,
        closestInf.ent.yaw, closestInf.ent.isSwimming ? 1.56 : 1.82, wasDead,
      );
      if (wasDead) {
        let severedNow: GoreLimbKind | undefined;
        if (goreCapable) {
          const sev = (closestInf.ent.severedLimbs ??= {});
          if (!sev[locLimb]) {
            sev[locLimb] = true;
            severedNow = locLimb;
          }
        }
        events.push({
          type: 'infected_flesh',
          x: closestInf.hx, y: closestInf.hy, z: closestInf.hz,
          nx: closestInf.nx ?? -ndx, ny: closestInf.ny ?? 0.3, nz: closestInf.nz ?? -ndz,
          infectedId: closestInf.ent.id,
          hitZone: locLimb === 'head' ? 'head' : locLimb.includes('Leg') ? 'limbs' : 'torso',
          goreLimb: severedNow,
          goreCapable,
          isCorpse: true,
          isArrow: p.isArrow,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          dirX: ndx, dirY: ndy, dirZ: ndz,
          remainingEnergyJ: 0,
        });
        p.alive = false;
        const lastI = projectiles.length - 1;
        if (i !== lastI) projectiles[i] = projectiles[lastI];
        projectiles.pop();
        continue;
      }
      const hitRes = applyInfectedBallisticHit(
        closestInf.ent,
        closestInf.zone,
        keJ,
        p.armorPenClass,
        ndx,
        ndz,
        attackerX,
        attackerZ,
        infectedList,
        goreCapable,
        locLimb,
      );
      events.push({
        type: hitRes.killed ? 'infected_kill' : hitRes.stoppedByArmor ? 'infected_armor_stop' : 'infected_flesh',
        x: closestInf.hx, y: closestInf.hy, z: closestInf.hz,
        nx: closestInf.nx ?? -ndx, ny: closestInf.ny ?? 0.2, nz: closestInf.nz ?? -ndz,
        infectedId: closestInf.ent.id,
        hitZone: closestInf.zone,
        goreLimb: goreCapable ? (hitRes.goreLimb ?? locLimb) : hitRes.goreLimb,
        goreCapable,
        isArrow: p.isArrow,
        isBolt: p.weaponCode === 'wpn_crossbow_tactical',
        dirX: ndx, dirY: ndy, dirZ: ndz,
        remainingEnergyJ: hitRes.remainingEnergyJ,
      });
      if (!hitRes.stoppedByArmor && hitRes.remainingEnergyJ > 350 && !p.isArrow) {
        const newSpeed = Math.sqrt((2 * (hitRes.remainingEnergyJ / eScale)) / p.bulletMassKg);
        const scale = newSpeed / Math.max(1, speedNow);
        p.vx *= scale; p.vy *= scale; p.vz *= scale;
        p.x = closestInf.hx + ndx * 0.42;
        p.y = closestInf.hy + ndy * 0.42;
        p.z = closestInf.hz + ndz * 0.42;
      } else {
        p.alive = false;
        const lastI = projectiles.length - 1;
        if (i !== lastI) projectiles[i] = projectiles[lastI];
        projectiles.pop();
      }
      continue;
    }

    if (voxHit) {
      const speedNow = Math.hypot(p.vx, p.vy, p.vz);
      const keJ = 0.5 * p.bulletMassKg * speedNow * speedNow;
      const trait = getBlockTrait(voxHit.blockId);
      const penResistJ = trait ? trait.penetrationResistanceJ : 1200;
      const ricochetFactor = trait ? trait.ricochetFactor : 0.1;

      const isGlass = Boolean(trait?.isGlass);
      const dmgRes = isGlass
        ? world.damageBlock(voxHit.vx, voxHit.vy, voxHit.vz, 150)
        : { broken: false, poppedFoliage: [] };
      const brokenVoxel = dmgRes.broken ? { vx: voxHit.vx, vy: voxHit.vy, vz: voxHit.vz } : undefined;

      if (isGlass && dmgRes.broken) {
        const remEnergy = Math.max(80, keJ - penResistJ);
        const exitSpeed = Math.sqrt((2 * remEnergy) / p.bulletMassKg);
        const scale = exitSpeed / Math.max(1, speedNow);
        p.vx *= scale;
        p.vy *= scale;
        p.vz *= scale;
        p.x = voxHit.hitX + ndx * (VOXEL_SIZE + 0.06);
        p.y = voxHit.hitY + ndy * (VOXEL_SIZE + 0.06);
        p.z = voxHit.hitZ + ndz * (VOXEL_SIZE + 0.06);
        events.push({
          type: 'glass_shatter',
          x: voxHit.hitX,
          y: voxHit.hitY,
          z: voxHit.hitZ,
          nx: voxHit.nx,
          ny: voxHit.ny,
          nz: voxHit.nz,
          blockId: voxHit.blockId,
          brokenVoxel,
          remainingEnergyJ: remEnergy,
        });
        continue;
      }

      const incidenceCos = Math.abs(ndx * voxHit.nx + ndy * voxHit.ny + ndz * voxHit.nz);
      if (!p.ricocheted && incidenceCos < 0.38 && ricochetFactor > 0.3 && keJ > 200) {
        const dot = ndx * voxHit.nx + ndy * voxHit.ny + ndz * voxHit.nz;
        const rx = ndx - 2 * dot * voxHit.nx;
        const ry = ndy - 2 * dot * voxHit.ny;
        const rz = ndz - 2 * dot * voxHit.nz;
        const newSpd = speedNow * 0.55;
        p.vx = rx * newSpd;
        p.vy = ry * newSpd;
        p.vz = rz * newSpd;
        p.x = voxHit.hitX + voxHit.nx * 0.06;
        p.y = voxHit.hitY + voxHit.ny * 0.06;
        p.z = voxHit.hitZ + voxHit.nz * 0.06;
        p.ricocheted = true;
        events.push({
          type: 'ricochet',
          x: voxHit.hitX,
          y: voxHit.hitY,
          z: voxHit.hitZ,
          nx: voxHit.nx,
          ny: voxHit.ny,
          nz: voxHit.nz,
          blockId: voxHit.blockId,
          brokenVoxel,
          isArrow: p.isArrow,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          dirX: ndx, dirY: ndy, dirZ: ndz,
          remainingEnergyJ: 0.5 * p.bulletMassKg * newSpd * newSpd,
        });
        continue;
      }

      const remEnergy = keJ - penResistJ;
      if (remEnergy > 140 && voxHit.blockId !== BLOCK_IDS.AIR) {
        const exitSpeed = Math.sqrt((2 * remEnergy) / p.bulletMassKg);
        const scale = exitSpeed / Math.max(1, speedNow);
        p.vx *= scale;
        p.vy *= scale;
        p.vz *= scale;
        p.x = voxHit.hitX + ndx * (VOXEL_SIZE + 0.08);
        p.y = voxHit.hitY + ndy * (VOXEL_SIZE + 0.08);
        p.z = voxHit.hitZ + ndz * (VOXEL_SIZE + 0.08);
        events.push({
          type: 'voxel_penetrate',
          x: voxHit.hitX,
          y: voxHit.hitY,
          z: voxHit.hitZ,
          nx: voxHit.nx,
          ny: voxHit.ny,
          nz: voxHit.nz,
          blockId: voxHit.blockId,
          brokenVoxel,
          isArrow: p.isArrow,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          dirX: ndx, dirY: ndy, dirZ: ndz,
          remainingEnergyJ: remEnergy,
        });
      } else {
        events.push({
          type: 'voxel_hit',
          x: voxHit.hitX,
          y: voxHit.hitY,
          z: voxHit.hitZ,
          nx: voxHit.nx,
          ny: voxHit.ny,
          nz: voxHit.nz,
          blockId: voxHit.blockId,
          brokenVoxel,
          isArrow: p.isArrow,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          dirX: ndx, dirY: ndy, dirZ: ndz,
          remainingEnergyJ: 0,
        });
        p.alive = false;
        const lastV = projectiles.length - 1;
        if (i !== lastV) projectiles[i] = projectiles[lastV];
        projectiles.pop();
      }
      continue;
    }

    p.x = nextX;
    p.y = nextY;
    p.z = nextZ;
  }

  return events;
}
