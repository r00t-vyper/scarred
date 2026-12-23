/**
 * 2-Person Tandem River Kayak Simulation & Buoyancy Kinematics
 *
 * Spawned along riverbanks and lakeshores next to navigable water.
 * Supports 2 seats (driver paddles & steers with realistic stamina drain,
 * rear passenger seat supports multiplayer/companion boarding).
 */

import { CharacterState } from './character';
import { getEnduranceModifiers } from './progression';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { WATER_LEVEL_VY } from './worldGen';

export interface KayakEntity {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  yawVel?: number;
  speed: number;
  paddlePhase: number;
  steerAngle: number;
  pitchBob: number;
  rollBob: number;
  mounted: boolean;
  passengerMounted: boolean;
  colorHex: number;
  health: number;
}

let nextKayakId = 1;

const KAYAK_COLORS = [0xc96228, 0x2c6e58, 0xd1a336, 0x3b6078, 0x8f342a];

export function createKayak(x: number, y: number, z: number, yaw = 0): KayakEntity {
  const id = nextKayakId++;
  return {
    id,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    yaw,
    yawVel: 0,
    speed: 0,
    paddlePhase: 0,
    steerAngle: 0,
    pitchBob: 0,
    rollBob: 0,
    mounted: false,
    passengerMounted: false,
    colorHex: KAYAK_COLORS[(id - 1) % KAYAK_COLORS.length],
    health: 100,
  };
}

/**
 * Checks whether a water coordinate sits inside a broad, navigable river or lake
 * rather than a narrow creek, puddle, or ravine trench.
 */
export function isNavigableOpenWaterForKayak(
  world: HalfVoxelWorld,
  x: number,
  wsY: number,
  z: number,
): boolean {
  const bedY = world.getGroundHeightAt(x, z);
  const depth = wsY - bedY;
  if (depth < 0.42 || depth > 4.5) return false;

  // Reject tight walls/banks right around the ~3.6m tandem kayak hull
  if (world.collidesBox(x, wsY + 0.35, z, 0.95, 1.1)) return false;

  // Require a broad span of open water (>= 7.5m wide across at least one cardinal/diagonal axis
  // AND generous water coverage within a 3.5m radius so narrow creeks are strictly excluded).
  let waterHits3 = 0;
  let waterHits5 = 0;
  const sampleRadius = 3.5;
  const sampleOuter = 5.5;
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707],
  ];
  const waterAxis = [false, false, false, false];
  for (let d = 0; d < 8; d++) {
    const [dx, dz] = dirs[d];
    const px = x + dx * sampleRadius;
    const pz = z + dz * sampleRadius;
    world.ensureColumn(Math.floor(px / 8), Math.floor(pz / 8));
    const nWs = world.getWaterSurfaceY(px, wsY, pz, 1.6);
    if (nWs > 0 && Math.abs(nWs - wsY) < 0.85) {
      const nDepth = nWs - world.getGroundHeightAt(px, pz);
      if (nDepth >= 0.25) {
        waterHits3++;
        if (d < 4) waterAxis[d] = true;
      }
    }
    const ox = x + dx * sampleOuter;
    const oz = z + dz * sampleOuter;
    world.ensureColumn(Math.floor(ox / 8), Math.floor(oz / 8));
    const oWs = world.getWaterSurfaceY(ox, wsY, oz, 1.6);
    if (oWs > 0 && Math.abs(oWs - wsY) < 0.85) {
      const oDepth = oWs - world.getGroundHeightAt(ox, oz);
      if (oDepth >= 0.25) waterHits5++;
    }
  }

  // Must have at least 5/8 open water neighbors at 3.5m AND 3/8 at 5.5m (broad river or lake)
  // AND at least one full 7m+ opposing water axis.
  const hasWideSpan = (waterAxis[0] && waterAxis[1]) || (waterAxis[2] && waterAxis[3]);
  return waterHits3 >= 5 && waterHits5 >= 3 && hasWideSpan;
}

/**
 * Finds realistic shoreline spots along wide rivers/lakes where kayaks rest
 * next to open navigable water. Never spawns in narrow creeks or small puddles.
 */
export function spawnWorldKayaks(
  world: HalfVoxelWorld,
  centerX: number,
  centerZ: number,
  maxKayaks = 2,
): KayakEntity[] {
  const kayaks: KayakEntity[] = [];
  const waterY = (WATER_LEVEL_VY + 0.88) * VOXEL_SIZE;

  for (let ring = 28; ring <= 196 && kayaks.length < maxKayaks; ring += 12) {
    const steps = 28;
    for (let i = 0; i < steps && kayaks.length < maxKayaks; i++) {
      const ang = (i / steps) * Math.PI * 2 + ring * 0.13;
      const x = centerX + Math.cos(ang) * ring;
      const z = centerZ + Math.sin(ang) * ring;
      // Ensure wide minimum spacing between kayaks
      let tooClose = false;
      for (let ki = 0; ki < kayaks.length; ki++) {
        const dx = kayaks[ki].x - x;
        const dz = kayaks[ki].z - z;
        if (dx * dx + dz * dz < 7744) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      world.ensureColumn(Math.floor(x / 8), Math.floor(z / 8));
      const wsY = world.getWaterSurfaceY(x, waterY, z, 2.2);
      if (wsY < 0) continue; // must be in water
      if (!isNavigableOpenWaterForKayak(world, x, wsY, z)) continue;

      // Require adjacent dry riverbank within 4.5..7.5m so it sits near a wide river/lakeshore
      let nearShore = false;
      let shoreYaw = ang;
      for (const [ox, oz] of [
        [5.0, 0], [-5.0, 0], [0, 5.0], [0, -5.0],
        [4.5, 4.5], [-4.5, 4.5], [4.5, -4.5], [-4.5, -4.5],
        [7.0, 0], [-7.0, 0], [0, 7.0], [0, -7.0],
      ]) {
        world.ensureColumn(Math.floor((x + ox) / 8), Math.floor((z + oz) / 8));
        const nWs = world.getWaterSurfaceY(x + ox, wsY, z + oz, 1.8);
        if (nWs < 0) {
          nearShore = true;
          shoreYaw = Math.atan2(-oz, ox) + Math.PI * 0.5;
          break;
        }
      }
      if (!nearShore) continue;

      kayaks.push(createKayak(x, wsY - 0.05, z, shoreYaw));
    }
  }
  return kayaks;
}

export interface KayakStepResult {
  staminaDrain: number;
  paddleSplash: boolean;
  inWater: boolean;
}

// Smooth 2-person touring kayak water speeds (~3.65 m/s baseline, scales with Endurance)
const BASE_MAX_KAYAK_SPEED = 3.65;
const KAYAK_WATER_ACCEL = 1.88;
const KAYAK_WATER_DRAG = 0.64; // Smooth exponential glide/coasting inertia on water
const kayakLastChunkMap = new Map<number, { cx: number; cz: number }>();
const KAYAK_LAND_DRAG = 5.4;

export function stepKayak(
  kayak: KayakEntity,
  player: CharacterState | null,
  forwardInput: number,
  steerInput: number,
  world: HalfVoxelWorld,
  timeSec: number,
  dt: number,
  enduranceLevel = 0,
): KayakStepResult {
  let staminaDrain = 0;
  let paddleSplash = false;

  const curCx = Math.floor(kayak.x / 8);
  const curCz = Math.floor(kayak.z / 8);
  const prevKayakChunk = kayakLastChunkMap.get(kayak.id);
  if (!prevKayakChunk || prevKayakChunk.cx !== curCx || prevKayakChunk.cz !== curCz) {
    world.ensureColumn(curCx, curCz);
    kayakLastChunkMap.set(kayak.id, { cx: curCx, cz: curCz });
  }
  const wsY = world.getWaterSurfaceY(kayak.x, Math.max(kayak.y, WATER_LEVEL_VY * VOXEL_SIZE), kayak.z, 2.6);
  const bedY = world.getGroundHeightAt(kayak.x, kayak.z);
  const inWater = wsY >= bedY - 0.12;
  const targetY = inWater ? wsY - 0.05 : bedY + 0.04;

  // Buoyancy & gentle wave bobbing
  const wavePitch = inWater ? Math.sin(timeSec * 1.9 + kayak.id * 1.3) * 0.025 : 0;
  const waveRoll = inWater ? Math.cos(timeSec * 1.5 + kayak.id * 2.1) * 0.032 : 0;
  kayak.y += (targetY - kayak.y) * Math.min(1, dt * 8.5);
  kayak.pitchBob += (wavePitch - kayak.pitchBob) * Math.min(1, dt * 6);
  kayak.rollBob += (waveRoll - kayak.rollBob) * Math.min(1, dt * 6);

  const endMod = getEnduranceModifiers(enduranceLevel);

  if (kayak.mounted && player) {
    const canPaddle = player.bio.stamina > 2.5;
    const staminaFactor = Math.max(0.45, Math.min(1, player.bio.stamina / 35));
    const speedMult = endMod.swimSpeedMult * (0.65 + 0.35 * staminaFactor);
    const effForward = canPaddle ? forwardInput : 0;

    // Interpolated angular momentum for realistic water steering lag & follow-through
    const maxTurnRate = inWater ? 1.55 : 0.42;
    const steerEff = canPaddle ? steerInput : steerInput * 0.4;
    const speedTurnBias = inWater ? 0.72 + Math.min(0.45, Math.abs(kayak.speed) * 0.15) : 1.0;
    const targetYawVel = -steerEff * maxTurnRate * speedTurnBias;
    const yawResp = inWater ? 2.8 : 4.5; // noticeable fluid inertia on turn start & stop
    kayak.yawVel = (kayak.yawVel ?? 0) + (targetYawVel - (kayak.yawVel ?? 0)) * Math.min(1, dt * yawResp);
    kayak.yaw += kayak.yawVel * dt;

    kayak.steerAngle += (steerInput - kayak.steerAngle) * Math.min(1, dt * 3.8);
    if (Math.abs(steerInput) > 0.05 && canPaddle) {
      staminaDrain += 0.7 * endMod.sprintDrainMult * dt;
    }

    // Water-based acceleration, drag & realistic stopping delay
    const dragRate = inWater ? KAYAK_WATER_DRAG : KAYAK_LAND_DRAG;
    const accel = inWater ? KAYAK_WATER_ACCEL * (0.75 + 0.3 * endMod.swimSpeedMult) : 0.65;
    const maxFwd = inWater ? BASE_MAX_KAYAK_SPEED * speedMult : 0.75;
    if (effForward > 0) {
      kayak.speed += (maxFwd - kayak.speed) * Math.min(1, dt * (accel / Math.max(0.8, maxFwd)));
      // Moderate steady paddling effort that lets you cruise long stretches of river
      staminaDrain += (inWater ? 2.2 : 4.8) * endMod.sprintDrainMult * dt;
    } else if (effForward < 0) {
      if (kayak.speed > 0.18) {
        // Back-paddling brakes smoothly through water inertia
        kayak.speed = Math.max(0, kayak.speed - accel * 1.45 * dt);
      } else {
        const maxRev = inWater ? -1.65 * endMod.swimSpeedMult : -0.4;
        kayak.speed += (maxRev - kayak.speed) * Math.min(1, dt * 1.9);
      }
      staminaDrain += 1.6 * endMod.sprintDrainMult * dt;
    } else {
      // Smooth exponential coasting deceleration in water (never snaps to stop!)
      kayak.speed *= Math.exp(-dragRate * dt);
      if (Math.abs(kayak.speed) < 0.025) kayak.speed = 0;
    }

    // Animated double-blade paddle phase & splash cadence
    if (Math.abs(effForward) > 0.05 || Math.abs(steerInput) > 0.1) {
      const prev = kayak.paddlePhase;
      const rate = (Math.abs(effForward) > 0.05 ? 3.5 : 2.3) * (0.85 + 0.25 * endMod.swimSpeedMult);
      kayak.paddlePhase += rate * dt;
      if (inWater && Math.floor(kayak.paddlePhase / Math.PI) !== Math.floor(prev / Math.PI)) {
        paddleSplash = true;
      }
    }

    // Blend heading drift subtly for slight water slip when turning
    const desiredVx = Math.sin(kayak.yaw) * kayak.speed;
    const desiredVz = Math.cos(kayak.yaw) * kayak.speed;
    const slipRate = inWater ? 3.6 : 10.0;
    const moveX = kayak.vx + (desiredVx - kayak.vx) * Math.min(1, dt * slipRate);
    const moveZ = kayak.vz + (desiredVz - kayak.vz) * Math.min(1, dt * slipRate);
    const nx = kayak.x + moveX * dt;
    const nz = kayak.z + moveZ * dt;

    const nCx = Math.floor(nx / 8);
    const nCz = Math.floor(nz / 8);
    if (nCx !== curCx || nCz !== curCz) {
      world.ensureColumn(nCx, nCz);
    }
    const nWs = world.getWaterSurfaceY(nx, Math.max(kayak.y, WATER_LEVEL_VY * VOXEL_SIZE), nz, 2.4);
    const nBed = world.getGroundHeightAt(nx, nz);
    const blockedWall = world.collidesBox(nx, kayak.y + 0.30, nz, 0.42, 0.85);
    const steepBank = nWs < 0 && nBed > kayak.y + 0.38;

    if (!blockedWall && !steepBank) {
      kayak.x = nx;
      kayak.z = nz;
      kayak.vx = moveX;
      kayak.vz = moveZ;
    } else {
      kayak.speed *= 0.25;
      kayak.vx *= 0.25;
      kayak.vz *= 0.25;
    }

    // Seat driver low & naturally inside the front cockpit of the 2-person kayak
    const frontOffset = 0.48;
    player.x = kayak.x + Math.sin(kayak.yaw) * frontOffset;
    player.y = kayak.y + 0.16;
    player.z = kayak.z + Math.cos(kayak.yaw) * frontOffset;
    player.vx = kayak.vx;
    player.vz = kayak.vz;
    player.yaw = kayak.yaw;
    player.grounded = true;
    player.vy = 0;
  } else {
    kayak.speed *= Math.exp(-1.1 * dt);
    if (Math.abs(kayak.speed) < 0.02) kayak.speed = 0;
    kayak.vx *= Math.exp(-1.6 * dt);
    kayak.vz *= Math.exp(-1.6 * dt);
    kayak.yawVel = (kayak.yawVel ?? 0) * Math.exp(-3.5 * dt);
    kayak.steerAngle *= Math.max(0, 1 - dt * 4);
  }

  return { staminaDrain, paddleSplash, inWater };
}

export function getKayakSeatWorldPos(kayak: KayakEntity, seat: 'driver' | 'passenger'): { x: number; y: number; z: number } {
  const offset = seat === 'driver' ? 0.48 : -0.62;
  return {
    x: kayak.x + Math.sin(kayak.yaw) * offset,
    y: kayak.y + 0.16,
    z: kayak.z + Math.cos(kayak.yaw) * offset,
  };
}
