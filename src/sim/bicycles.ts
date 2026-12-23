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
import { computeTwoWheelLeanRoll } from './worldPolish';
import type { InventorySlotItem } from './inventory';

export type TwoWheelKind = 'bicycle' | 'moped';

export const MOPED_CRATE_SLOTS = 8;

export interface BicycleEntity {
  id: number;
  kind?: TwoWheelKind;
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
  passengerMounted?: boolean;
  steerInput?: number;
  slipTimer?: number;
  slipDir?: number;
  health: number;
  /** Optional cargo storage crate strapped onto the moped's 2nd seat. */
  hasCrate?: boolean;
  /** 8-slot cargo crate storage persisted while attached to this moped. */
  crateSlots?: Array<InventorySlotItem | null>;
}

let nextBicycleId = 1;

export function createBicycle(x: number, y: number, z: number, yaw = 0, kind: TwoWheelKind = 'bicycle'): BicycleEntity {
  return {
    id: nextBicycleId++,
    kind,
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
    passengerMounted: false,
    steerInput: 0,
    health: kind === 'moped' ? 160 : 100,
    hasCrate: false,
    crateSlots: kind === 'moped' ? new Array<InventorySlotItem | null>(MOPED_CRATE_SLOTS).fill(null) : undefined,
  };
}

export function ensureMopedCrateSlots(bike: BicycleEntity): Array<InventorySlotItem | null> {
  if (!bike.crateSlots || bike.crateSlots.length < MOPED_CRATE_SLOTS) {
    const next = new Array<InventorySlotItem | null>(MOPED_CRATE_SLOTS).fill(null);
    if (bike.crateSlots) {
      for (let i = 0; i < Math.min(bike.crateSlots.length, MOPED_CRATE_SLOTS); i++) {
        next[i] = bike.crateSlots[i] ?? null;
      }
    }
    bike.crateSlots = next;
  }
  return bike.crateSlots;
}

/** Pure seat resolver for 2-seater moped (crate blocks seat 1 until removed). */
export function resolveMopedMountSeat(
  bike: Pick<BicycleEntity, 'mounted' | 'passengerMounted' | 'hasCrate'>,
  preferPassenger: boolean,
): 0 | 1 | null {
  const passengerOpen = !bike.passengerMounted && !bike.hasCrate;
  if (preferPassenger) {
    if (passengerOpen) return 1;
    return !bike.mounted ? 0 : null;
  }
  if (!bike.mounted) return 0;
  return passengerOpen ? 1 : null;
}

/** Creates an optional findable Moped Cargo Crate inventory item. */
export function createMopedCrateItem(uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 999)}`): InventorySlotItem {
  return {
    id: `moped_crate_${uniqueSuffix}`,
    code: 'moped_crate',
    name: 'Moped Cargo Crate',
    category: 'equipable',
    quantity: 1,
    maxStack: 1,
    iconColor: '#6f7e4e',
    iconGlyph: 'BOX',
    summary: 'Optional 8-slot cargo box. Shift+Right Click a moped to strap it onto the 2nd seat for extra storage.',
    weightKg: 2.2,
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
  // Keep bicycles rarer: spawn at most 1 bicycle and 1 two-seater moped across wide terrain spots
  const maxSpawn = Math.min(spots.length, 2);
  for (let i = 0; i < maxSpawn; i++) {
    const s = spots[i];
    const kind: TwoWheelKind = i === 1 ? 'moped' : 'bicycle';
    let placed = false;
    const direct = isValidOutdoorBikeGround(world, s.x, s.z);
    if (direct.ok) {
      bikes.push(createBicycle(s.x, direct.y, s.z, (i * 1.7 + 0.4) % (Math.PI * 2), kind));
      placed = true;
    } else {
      for (let r = 3; r <= 24 && !placed; r += 3) {
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          const tx = s.x + Math.cos(ang) * r;
          const tz = s.z + Math.sin(ang) * r;
          const check = isValidOutdoorBikeGround(world, tx, tz);
          if (check.ok) {
            bikes.push(createBicycle(tx, check.y, tz, ang, kind));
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
  hydroplaning?: boolean;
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
  wetness = 0,
  onPuddle = false,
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

  const isMoped = bike.kind === 'moped';
  bike.steerInput = steerInput;

  if (bike.mounted) {
    // Steer yaw (slightly smoother arc on fast mopeds)
    if (Math.abs(bike.speed) > 0.15) {
      const baseTurn = isMoped ? 1.85 : 2.15;
      const turnRate = baseTurn * (bike.speed >= 0 ? 1 : -1) * (1 - Math.min(0.55, Math.abs(bike.speed) / (isMoped ? 15 : 10)));
      bike.yaw -= steerInput * turnRate * dt;
    }

    const canPower = (isMoped || player.bio.stamina > 2.0) && !inDeepWater;
    const effForward = forwardInput > 0 && !canPower ? 0 : forwardInput;
    const waterSlow = inDeepWater ? 0.38 : bikeWaterY > bike.y + 0.12 ? 0.72 : 1.0;
    const sprintBoost = sprint && effForward > 0 && canPower;
    const maxBase = isMoped ? 8.4 : MAX_BIKE_SPEED;
    const sprintMult = isMoped
      ? sprintBoost ? 1.18 : 1.0
      : sprintBoost ? 1.18 + Math.max(0, endMod.runSpeedMult - 0.82) * 0.85 : 1.0;
    const targetMax = maxBase * waterSlow * sprintMult;
    const effAccel = (isMoped ? 4.8 : BIKE_ACCEL) * waterSlow * (sprintBoost ? 1.32 : 1.0);

    // Accelerate / Brake / Reverse (mopeds are motorized — zero pedaling stamina drain!)
    if (effForward > 0) {
      bike.speed = Math.min(targetMax, bike.speed + effAccel * dt);
      if (!isMoped) {
        const baseDrain = sprintBoost ? 10.2 : 6.0 * (bike.speed > 4.2 ? 1.25 : 1.0);
        staminaDrain = baseDrain * endMod.sprintDrainMult * dt;
      }
    } else if (effForward < 0) {
      if (bike.speed > 0.5) {
        bike.speed = Math.max(0, bike.speed - (isMoped ? 9.6 : BIKE_BRAKE) * dt);
      } else {
        bike.speed = Math.max(isMoped ? -2.4 : -1.9, bike.speed - effAccel * 0.55 * dt);
        if (!isMoped) staminaDrain = 3.2 * dt;
      }
    } else {
      const fric = inDeepWater ? BIKE_FRICTION * 2.8 : isMoped ? 1.55 : BIKE_FRICTION;
      if (bike.speed > 0) {
        bike.speed = Math.max(0, bike.speed - fric * dt);
      } else if (bike.speed < 0) {
        bike.speed = Math.min(0, bike.speed + fric * dt);
      }
    }

    // Wet weather & puddle hydroplaning / fishtail slip (stronger on faster mopeds)
    const wetClamped = Math.max(0, Math.min(1, Number.isFinite(wetness) ? wetness : 0));
    let hydroplaning = false;
    if ((bike.slipTimer ?? 0) > 0) {
      bike.slipTimer = Math.max(0, (bike.slipTimer ?? 0) - dt);
      hydroplaning = true;
    } else if (
      Math.abs(bike.speed) > (isMoped ? 3.2 : 2.8) &&
      (onPuddle || (wetClamped > 0.35 && Math.abs(steerInput) > 0.1))
    ) {
      const chancePerSec = onPuddle
        ? isMoped ? 2.4 : 1.5
        : wetClamped * (isMoped ? 0.42 : 0.24);
      if (Math.random() < chancePerSec * dt) {
        bike.slipTimer = (onPuddle ? 0.36 : 0.26) + Math.random() * 0.28;
        bike.slipDir = steerInput !== 0 ? Math.sign(steerInput) : (Math.random() < 0.5 ? -1 : 1);
        hydroplaning = true;
      }
    }
    const slipActive = (bike.slipTimer ?? 0) > 0;
    const slipDir = bike.slipDir ?? 1;
    if (slipActive) {
      // Subtle rear-tire fishtail kick & speed scrub
      const kickStrength = (onPuddle ? 0.92 : 0.58) * (isMoped ? 1.15 : 0.85);
      bike.yaw += slipDir * kickStrength * dt;
      bike.speed *= 1 - Math.min(0.45, dt * (onPuddle ? 1.15 : 0.55));
    }

    // Smooth dynamic leaning proportional to steering magnitude, speed & slip kick
    const baseTargetRoll = computeTwoWheelLeanRoll(steerInput, bike.speed, isMoped, bike.pedalPhase);
    const targetRoll = slipActive ? baseTargetRoll - slipDir * 0.085 : baseTargetRoll;
    const leanResp = isMoped ? 7.2 : 6.4;
    bike.leanRoll += (targetRoll - bike.leanRoll) * Math.min(1, dt * leanResp);

    // Pedal & spoke cadence
    if (Math.abs(bike.speed) > 0.1) {
      const cadSpeed = bike.speed * (isMoped ? 2.6 : 4.2);
      if (!isMoped) bike.pedalPhase += cadSpeed * dt;
      const prevSpoke = bike.spokePhase;
      bike.spokePhase += cadSpeed * 3.5 * dt;
      if (!isMoped && Math.floor(bike.spokePhase / Math.PI) !== Math.floor(prevSpoke / Math.PI)) {
        tickSpoke = true;
      }
    }

    // Blend lateral grip when wet or hitting puddles so tires visibly drift sideways
    const desiredVx = Math.sin(bike.yaw) * bike.speed;
    const desiredVz = Math.cos(bike.yaw) * bike.speed;
    const gripRate = slipActive
      ? 2.4
      : onPuddle
        ? 3.8
        : wetClamped > 0.25
          ? 7.5 - wetClamped * 3.2
          : 18.0;
    const blend = Math.min(1, dt * gripRate);
    const moveX = bike.vx + (desiredVx - bike.vx) * blend;
    const moveZ = bike.vz + (desiredVz - bike.vz) * blend;
    const dx = moveX * dt;
    const dz = moveZ * dt;

    // Max step-up = 1 full half-voxel block (VOXEL_SIZE = 0.5m) + small tolerance;
    // easily rolls over 0.25m dynamic slabs and 0.5m single-block ledges.
    const MAX_STEP_UP = VOXEL_SIZE + 0.06; // 0.56m
    const BIKE_COLLIDER_R = 0.24;
    const BIKE_COLLIDER_H = 1.18;

    let outFloorY = bike.y;
    const tryMoveTo = (tx: number, tz: number): boolean => {
      const txCx = Math.floor(tx / 8);
      const txCz = Math.floor(tz / 8);
      if ((txCx !== curCx || txCz !== curCz) && world.hasColumnGenerator && !world.isColumnGenerated(txCx, txCz)) {
        outFloorY = bike.y;
        return false;
      }
      // Query support floor allowing up to 1 full block (0.56m) rise from current bike height
      const floorY = world.getSupportFloorY(tx, bike.y, tz, BIKE_COLLIDER_R, MAX_STEP_UP);
      outFloorY = floorY;
      const stepDelta = floorY - bike.y;
      if (stepDelta > MAX_STEP_UP) {
        return false;
      }
      // Test body clearance ABOVE the target step height (so slabs/0.5m ledges at feet never snag!)
      const clearanceY = Math.max(bike.y, floorY) + 0.14;
      if (world.collidesBox(tx, clearanceY, tz, BIKE_COLLIDER_R, BIKE_COLLIDER_H)) {
        return false;
      }
      return true;
    };

    let moved = false;
    let targetFloorY = bike.y;

    if (tryMoveTo(bike.x + dx, bike.z + dz)) {
      bike.x += dx;
      bike.z += dz;
      targetFloorY = outFloorY;
      bike.vx = moveX;
      bike.vz = moveZ;
      moved = true;
    } else {
      // Independent X/Z wall-slide fallback so grazing a ledge/slab doesn't dead-stop the bike
      if (Math.abs(dx) > 1e-5 && tryMoveTo(bike.x + dx, bike.z)) {
        bike.x += dx;
        targetFloorY = outFloorY;
        bike.vx = moveX;
        bike.vz = 0;
        bike.speed *= 0.85;
        moved = true;
      } else if (Math.abs(dz) > 1e-5 && tryMoveTo(bike.x, bike.z + dz)) {
        bike.z += dz;
        targetFloorY = outFloorY;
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
    return { tireTrack, tickSpoke, staminaDrain, inDeepWater, hydroplaning };
  } else {
    // Unmounted resting bicycle gravity settle (chunk already ensured above if changed)
    const floorY = world.getSupportFloorY(bike.x, bike.y, bike.z, 0.24, 0.56);
    bike.y += (floorY - bike.y) * Math.min(1, dt * 10);
    bike.speed = 0;
    bike.slipTimer = 0;
    bike.leanRoll = 0.14; // Kickstand resting tilt
  }

  return { tireTrack, tickSpoke, staminaDrain, inDeepWater, hydroplaning: false };
}
