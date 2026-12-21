/**
 * Frontier Mountain Bicycle Simulation & Kinematics
 *
 * Blocky-tired all-terrain bicycle allowing rapid travel across valleys and trails.
 * Features realistic pedal cadence, left/right pedaling tilt roll, spoke spinning audio,
 * and ground tire track emission on natural dirt/gravel/snow terrain.
 */

import { CharacterState } from './character';
import { getEnduranceModifiers } from './progression';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { BLOCK_IDS } from './catalog';

export interface BicycleEntity {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  leanRoll: number;
  pedalPhase: number;
  spokePhase: number;
  mounted: boolean;
  health: number;
}

let nextBicycleId = 1;

export function createBicycle(x: number, y: number, z: number, yaw = 0): BicycleEntity {
  return {
    id: nextBicycleId++,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    yaw,
    speed: 0,
    leanRoll: 0,
    pedalPhase: 0,
    spokePhase: 0,
    mounted: false,
    health: 100,
  };
}

/** Verifies a world (x,z) sits on outdoor natural ground or road with open sky (NEVER a roof or water!) */
function isValidOutdoorBikeGround(world: HalfVoxelWorld, x: number, z: number): { ok: boolean; y: number } {
  world.ensureColumn(Math.floor(x / 8), Math.floor(z / 8));
  const gy = world.getGroundHeightAt(x, z);
  const vx = Math.floor(x / VOXEL_SIZE);
  const vy = Math.floor((gy - 0.12) / VOXEL_SIZE);
  const vz = Math.floor(z / VOXEL_SIZE);
  const surface = world.getBlock(vx, vy, vz);
  const validSurface =
    world.isNaturalTerrainBlock(surface) ||
    surface === BLOCK_IDS.ASPHALT_HIGHWAY ||
    surface === BLOCK_IDS.CRACKED_ASPHALT ||
    surface === BLOCK_IDS.PACKED_RANCH_DIRT;
  if (!validSurface) return { ok: false, y: gy };
  // Reject waterlogged spots or spots with solid roof/structure blocks overhead
  if (world.getBlock(vx, vy + 1, vz) === BLOCK_IDS.SNOWMELT_WATER) return { ok: false, y: gy };
  for (let checkY = vy + 1; checkY <= Math.min(world.sizeY - 1, vy + 18); checkY++) {
    if (world.isSolid(vx, checkY, vz)) return { ok: false, y: gy };
  }
  // Reject tight building roofs/ledges by ensuring surrounding 4 points are also non-roof outdoor ground
  for (const [ox, oz] of [
    [1.2, 0],
    [-1.2, 0],
    [0, 1.2],
    [0, -1.2],
  ]) {
    const nGy = world.getGroundHeightAt(x + ox, z + oz);
    if (Math.abs(nGy - gy) > 1.0) return { ok: false, y: gy };
  }
  return { ok: true, y: gy };
}

export function spawnWorldBicycles(
  world: HalfVoxelWorld,
  spots: Array<{ x: number; z: number }>,
): BicycleEntity[] {
  const bikes: BicycleEntity[] = [];
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    let placed = false;
    const direct = isValidOutdoorBikeGround(world, s.x, s.z);
    if (direct.ok) {
      bikes.push(createBicycle(s.x, direct.y, s.z, (i * 1.7 + 0.4) % (Math.PI * 2)));
      placed = true;
    } else {
      for (let r = 3; r <= 24 && !placed; r += 3) {
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          const tx = s.x + Math.cos(ang) * r;
          const tz = s.z + Math.sin(ang) * r;
          const check = isValidOutdoorBikeGround(world, tx, tz);
          if (check.ok) {
            bikes.push(createBicycle(tx, check.y, tz, ang));
            placed = true;
            break;
          }
        }
      }
    }
  }
  return bikes;
}

export interface BicycleStepResult {
  tireTrack: boolean;
  tickSpoke: boolean;
  staminaDrain: number;
  inDeepWater: boolean;
}

const MAX_BIKE_SPEED = 5.8; // ~21 km/h realistic mountain bike speed on rugged frontier terrain
const BIKE_ACCEL = 3.2;
const BIKE_FRICTION = 2.05;
const bikeLastChunkMap = new Map<number, { cx: number; cz: number }>();
const BIKE_BRAKE = 7.8;

export function stepBicycle(
  bike: BicycleEntity,
  player: CharacterState,
  forwardInput: number, // -1 (back), 0, +1 (forward)
  steerInput: number,   // -1 (left), 0, +1 (right)
  world: HalfVoxelWorld,
  dt: number,
  sprint = false,
  enduranceLevel = 0,
): BicycleStepResult {
  let tireTrack = false;
  let tickSpoke = false;
  let staminaDrain = 0;

  const lastBikeChunks = bikeLastChunkMap;
  const curCx = Math.floor(bike.x / 8);
  const curCz = Math.floor(bike.z / 8);
  const prevBikeChunk = lastBikeChunks.get(bike.id);
  if (!prevBikeChunk || prevBikeChunk.cx !== curCx || prevBikeChunk.cz !== curCz) {
    world.ensureColumn(curCx, curCz);
    lastBikeChunks.set(bike.id, { cx: curCx, cz: curCz });
  }
  const bikeWaterY = world.getWaterSurfaceY(bike.x, bike.y + 0.35, bike.z, 1.8);
  const inDeepWater = bikeWaterY > bike.y + 0.38;
  const endMod = getEnduranceModifiers(enduranceLevel);

  if (bike.mounted) {
    // Steer yaw
    if (Math.abs(bike.speed) > 0.2) {
      const turnRate = 2.15 * (bike.speed >= 0 ? 1 : -1) * (1 - Math.min(0.6, Math.abs(bike.speed) / 10));
      bike.yaw -= steerInput * turnRate * dt;
    }

    const canPedal = player.bio.stamina > 2.0 && !inDeepWater;
    const effForward = forwardInput > 0 && !canPedal ? 0 : forwardInput;
    const waterSlow = inDeepWater ? 0.38 : bikeWaterY > bike.y + 0.12 ? 0.72 : 1.0;
    const sprintPedal = sprint && effForward > 0 && canPedal;
    const sprintMult = sprintPedal ? 1.18 + Math.max(0, endMod.runSpeedMult - 0.82) * 0.85 : 1.0;
    const targetMax = MAX_BIKE_SPEED * waterSlow * sprintMult;
    const effAccel = BIKE_ACCEL * waterSlow * (sprintPedal ? 1.32 : 1.0);

    // Accelerate / Brake / Reverse (with real pedaling stamina drain & Endurance shift boost!)
    if (effForward > 0) {
      bike.speed = Math.min(targetMax, bike.speed + effAccel * dt);
      const baseDrain = sprintPedal ? 10.2 : 6.0 * (bike.speed > 4.2 ? 1.25 : 1.0);
      staminaDrain = baseDrain * endMod.sprintDrainMult * dt;
    } else if (effForward < 0) {
      if (bike.speed > 0.5) {
        bike.speed = Math.max(0, bike.speed - BIKE_BRAKE * dt);
      } else {
        bike.speed = Math.max(-1.9, bike.speed - BIKE_ACCEL * 0.55 * dt);
        staminaDrain = 3.2 * dt;
      }
    } else {
      // Coasting friction (stronger drag in water!)
      const fric = inDeepWater ? BIKE_FRICTION * 2.8 : BIKE_FRICTION;
      if (bike.speed > 0) {
        bike.speed = Math.max(0, bike.speed - fric * dt);
      } else if (bike.speed < 0) {
        bike.speed = Math.min(0, bike.speed + fric * dt);
      }
    }

    // Kinematic lean roll: steer centrifugal lean + pedal rocking sway
    const targetRoll = -steerInput * Math.min(0.24, Math.abs(bike.speed) * 0.035) + Math.sin(bike.pedalPhase) * 0.055;
    bike.leanRoll += (targetRoll - bike.leanRoll) * Math.min(1, dt * 8);

    // Pedal & spoke cadence
    if (Math.abs(bike.speed) > 0.1) {
      const cadSpeed = bike.speed * 4.2;
      bike.pedalPhase += cadSpeed * dt;
      const prevSpoke = bike.spokePhase;
      bike.spokePhase += cadSpeed * 3.5 * dt;
      if (Math.floor(bike.spokePhase / Math.PI) !== Math.floor(prevSpoke / Math.PI)) {
        tickSpoke = true;
      }
    }

    // World movement with smooth 1-block (0.5m) step-up & 0.25m slab traversal
    const moveX = Math.sin(bike.yaw) * bike.speed;
    const moveZ = Math.cos(bike.yaw) * bike.speed;
    const dx = moveX * dt;
    const dz = moveZ * dt;

    // Max step-up = 1 full half-voxel block (VOXEL_SIZE = 0.5m) + small tolerance;
    // easily rolls over 0.25m dynamic slabs and 0.5m single-block ledges.
    const MAX_STEP_UP = VOXEL_SIZE + 0.06; // 0.56m
    const BIKE_COLLIDER_R = 0.24;
    const BIKE_COLLIDER_H = 1.18;

    const tryMoveTo = (tx: number, tz: number): { ok: boolean; floorY: number } => {
      const txCx = Math.floor(tx / 8);
      const txCz = Math.floor(tz / 8);
      if (txCx !== curCx || txCz !== curCz) {
        world.ensureColumn(txCx, txCz);
      }
      // Query support floor allowing up to 1 full block (0.56m) rise from current bike height
      const floorY = world.getSupportFloorY(tx, bike.y, tz, BIKE_COLLIDER_R, MAX_STEP_UP);
      const stepDelta = floorY - bike.y;
      if (stepDelta > MAX_STEP_UP) {
        return { ok: false, floorY };
      }
      // Test body clearance ABOVE the target step height (so slabs/0.5m ledges at feet never snag!)
      const clearanceY = Math.max(bike.y, floorY) + 0.14;
      if (world.collidesBox(tx, clearanceY, tz, BIKE_COLLIDER_R, BIKE_COLLIDER_H)) {
        return { ok: false, floorY };
      }
      return { ok: true, floorY };
    };

    const fullTry = tryMoveTo(bike.x + dx, bike.z + dz);
    let moved = false;
    let targetFloorY = bike.y;

    if (fullTry.ok) {
      bike.x += dx;
      bike.z += dz;
      targetFloorY = fullTry.floorY;
      bike.vx = moveX;
      bike.vz = moveZ;
      moved = true;
    } else {
      // Independent X/Z wall-slide fallback so grazing a ledge/slab doesn't dead-stop the bike
      const tryX = Math.abs(dx) > 1e-5 ? tryMoveTo(bike.x + dx, bike.z) : { ok: false, floorY: bike.y };
      const tryZ = Math.abs(dz) > 1e-5 ? tryMoveTo(bike.x, bike.z + dz) : { ok: false, floorY: bike.y };
      if (tryX.ok) {
        bike.x += dx;
        targetFloorY = tryX.floorY;
        bike.vx = moveX;
        bike.vz = 0;
        bike.speed *= 0.85;
        moved = true;
      } else if (tryZ.ok) {
        bike.z += dz;
        targetFloorY = tryZ.floorY;
        bike.vx = 0;
        bike.vz = moveZ;
        bike.speed *= 0.85;
        moved = true;
      } else {
        bike.speed *= 0.25;
        bike.vx = 0;
        bike.vz = 0;
      }
    }

    if (moved) {
      // Fast upward snap on slabs/blocks so tires ride cleanly over them, natural gravity settle downhill
      const yDiff = targetFloorY - bike.y;
      if (yDiff > 0) {
        bike.y += Math.min(yDiff, Math.max(yDiff * Math.min(1, dt * 22), dt * 4.5));
      } else {
        bike.y += yDiff * Math.min(1, dt * 16);
      }

      // Tire track emission on natural dirt/gravel/sand/snow blocks
      if (Math.abs(bike.speed) > 1.2 && Math.random() < dt * 6.5) {
        const blkUnder = world.getBlock(
          Math.floor(bike.x / VOXEL_SIZE),
          Math.floor((bike.y - 0.18) / VOXEL_SIZE),
          Math.floor(bike.z / VOXEL_SIZE),
        );
        if (
          (blkUnder >= BLOCK_IDS.HIGH_PLAINS_LOAM && blkUnder <= BLOCK_IDS.SHALE_TALUS) ||
          blkUnder === BLOCK_IDS.SANDBAG_BARRICADE ||
          blkUnder === BLOCK_IDS.ASPHALT_HIGHWAY ||
          blkUnder === BLOCK_IDS.CRACKED_ASPHALT
        ) {
          tireTrack = true;
        }
      }
    }

    // Player stays locked on bicycle seat
    player.x = bike.x;
    player.y = bike.y + 0.52;
    player.z = bike.z;
    player.vx = bike.vx;
    player.vz = bike.vz;
    player.yaw = bike.yaw;
    player.grounded = true;
    player.vy = 0;
  } else {
    // Unmounted resting bicycle gravity settle (chunk already ensured above if changed)
    const floorY = world.getSupportFloorY(bike.x, bike.y, bike.z, 0.24, 0.56);
    bike.y += (floorY - bike.y) * Math.min(1, dt * 10);
    bike.speed = 0;
    bike.leanRoll = 0.14; // Kickstand resting tilt
  }

  return { tireTrack, tickSpoke, staminaDrain, inDeepWater };
}
