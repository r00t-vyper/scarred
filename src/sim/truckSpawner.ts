/**
 * Strict Flat-Ground Moving Truck Spawner (3x2x6 Cargo Van + Rear Door Clearance).
 *
 * Prevents moving trucks from spawning on slopes, hills, water, voids, cliffs,
 * inside buildings, fences, dynamic trees, rocks, or overlapping other vehicles.
 * Bounded deterministic retry attempts — never hangs chunk generation.
 */

import { BLOCK_IDS, getBlockTrait } from './catalog';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';

export interface TruckPlacementObstacle {
  x: number;
  z: number;
  radiusM: number;
  kind?: string;
}

export interface FlatTruckSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  attemptsUsed: number;
}

export interface FindTruckSpotOptions {
  /** Anchor X in world meters (e.g. town logistics yard / checkpoint). */
  anchorX: number;
  /** Anchor Z in world meters. */
  anchorZ: number;
  /** Max allowed ground height delta across the entire rotated 3x6 footprint (meters). Defaults to 0 (strictly flat). */
  maxHeightDeltaM?: number;
  /** Maximum deterministic candidate attempts before cleanly skipping spawn. */
  maxAttempts?: number;
  /** Existing vehicles / props / structures to avoid overlapping. */
  obstacles?: ReadonlyArray<TruckPlacementObstacle>;
  /** Optional debug callback when skipping/rejecting spots. */
  onDebug?: (msg: string) => void;
  /** Candidate yaw angles to test. */
  yawCandidates?: readonly number[];
  /** Number of stack slots persisted inside the moving truck's mobile base cargo bay. */
  cargoSlots?: number;
}

/**
 * Full rotated 3x6 block footprint (~1.5m x 3.0m? No: moving_truck model is ~6m long x 2.5m wide!)
 * We match propsRenderer.ts moving_truck extents: local X in [-3.1, +2.9], Z in [-1.35, +1.35],
 * plus rear roll-up door clearance buffer extending local X back to [-4.6, -3.1].
 */
export const MOVING_TRUCK_CARGO_SLOTS = 8;

const FOOTPRINT_LOCAL_X_MIN = -3.1;
const FOOTPRINT_LOCAL_X_MAX = 2.95;
const FOOTPRINT_LOCAL_Z_HALF = 1.45;
const REAR_DOOR_BUFFER_X_MIN = -4.6;
const TRUCK_BODY_HEIGHT_M = 2.8;

function isValidSolidSupportBlock(blockId: number): boolean {
  if (blockId === BLOCK_IDS.AIR) return false;
  const tr = getBlockTrait(blockId);
  if (!tr) return false;
  if (!tr.isSolid || tr.isLiquid || tr.isFoliage || tr.isTreeLog || tr.isFence || tr.isDoor) {
    return false;
  }
  return true;
}

function isClearVolumeBlock(blockId: number): boolean {
  if (blockId === BLOCK_IDS.AIR) return true;
  const tr = getBlockTrait(blockId);
  if (!tr) return true;
  if (tr.isLiquid) return false;
  // Allow grass/tiny understory? No — reject trees, walls, fences, solid structures, rocks.
  if (tr.isSolid || tr.isTreeLog || tr.isFence || tr.isDoor || tr.isStair) return false;
  return true;
}

function sampleStrictGroundY(world: HalfVoxelWorld, wx: number, wz: number): number | null {
  const vx = Math.floor(wx / VOXEL_SIZE);
  const vz = Math.floor(wz / VOXEL_SIZE);
  for (let vy = Math.min(world.sizeY - 4, 96); vy >= 2; vy--) {
    const id = world.getBlock(vx, vy, vz);
    if (id === BLOCK_IDS.AIR) continue;
    const tr = getBlockTrait(id);
    if (!tr) continue;
    if (tr.isLiquid) return null; // Reject water!
    if (tr.isFoliage) continue; // Ignore high leaf canopy? Wait: check clearance below!
    if (!isValidSolidSupportBlock(id)) return null;
    // Check vertical clearance directly above support up to truck roof height
    const minClearVy = vy + 1;
    const maxClearVy = Math.min(world.sizeY - 1, vy + Math.ceil(TRUCK_BODY_HEIGHT_M / VOXEL_SIZE));
    for (let cy = minClearVy; cy <= maxClearVy; cy++) {
      const aboveId = world.getBlock(vx, cy, vz);
      if (!isClearVolumeBlock(aboveId)) return null;
    }
    return (vy + 1) * VOXEL_SIZE;
  }
  return null; // Reject void / unloaded column
}

/**
 * Evaluates a single candidate pose (x, z, yaw) against strict flat ground,
 * water/void rejection, structural/tree/rock clearance, rear door buffer, and vehicle overlap.
 */
export function isMovingTruckSpotValid(
  world: HalfVoxelWorld,
  cx: number,
  cz: number,
  yaw: number,
  maxHeightDeltaM = 0,
  obstacles: ReadonlyArray<TruckPlacementObstacle> = [],
): number | null {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  // 1) Check bounding-circle obstacle clearance against existing props/vehicles/structures
  const truckCheckRadius = 3.6;
  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    const minSep = ob.radiusM + truckCheckRadius;
    const dx = cx - ob.x;
    const dz = cz - ob.z;
    if (dx * dx + dz * dz < minSep * minSep) return null;
  }

  // 2) Sample dense grid across the ENTIRE rotated 3x6 footprint + rear roll-up door buffer
  let minY = Infinity;
  let maxY = -Infinity;
  const xStep = 0.48;
  const zStep = 0.48;

  for (let lx = REAR_DOOR_BUFFER_X_MIN; lx <= FOOTPRINT_LOCAL_X_MAX + 0.01; lx += xStep) {
    const inRearBufferOnly = lx < FOOTPRINT_LOCAL_X_MIN;
    const zLimit = inRearBufferOnly ? 1.15 : FOOTPRINT_LOCAL_Z_HALF;
    for (let lz = -zLimit; lz <= zLimit + 0.01; lz += zStep) {
      // Three.js rotation.y = yaw: world = R(yaw) * local
      const wx = cx + lx * cosY + lz * sinY;
      const wz = cz - lx * sinY + lz * cosY;
      const gy = sampleStrictGroundY(world, wx, wz);
      if (gy === null) return null;
      if (gy < minY) minY = gy;
      if (gy > maxY) maxY = gy;
      if (maxY - minY > maxHeightDeltaM + 1e-4) return null;
    }
  }

  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return null;
  return minY;
}

/**
 * Finds a flat, solid, unobstructed world position for a Moving Truck using bounded
 * deterministic spiral retries around `(anchorX, anchorZ)`. Returns `null` if no valid
 * flat spot exists — callers must skip spawning cleanly.
 */
export function findFlatMovingTruckSpot(
  world: HalfVoxelWorld,
  opts: FindTruckSpotOptions,
): FlatTruckSpot | null {
  const maxHeightDeltaM = opts.maxHeightDeltaM ?? 0;
  const maxAttempts = Math.max(1, Math.min(96, opts.maxAttempts ?? 40));
  const obstacles = opts.obstacles ?? [];
  const yaws = opts.yawCandidates ?? [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5];

  let attempts = 0;
  // Deterministic expanding ring offsets around the requested anchor
  const rings: ReadonlyArray<[number, number]> = [
    [0, 0],
    [5, 0], [-5, 0], [0, 5], [0, -5],
    [6, 6], [-6, 6], [6, -6], [-6, -6],
    [10, 0], [-10, 0], [0, 10], [0, -10],
    [10, 8], [-10, 8], [10, -8], [-10, -8],
    [14, 0], [-14, 0], [0, 14], [0, -14],
    [14, 12], [-14, 12], [14, -12], [-14, -12],
    [18, 4], [-18, 4], [4, 18], [-4, -18],
  ];

  for (let r = 0; r < rings.length && attempts < maxAttempts; r++) {
    const cx = opts.anchorX + rings[r][0];
    const cz = opts.anchorZ + rings[r][1];
    for (let yIdx = 0; yIdx < yaws.length && attempts < maxAttempts; yIdx++) {
      attempts++;
      const yaw = yaws[yIdx];
      const groundY = isMovingTruckSpotValid(world, cx, cz, yaw, maxHeightDeltaM, obstacles);
      if (groundY !== null) {
        return { x: cx, y: groundY, z: cz, yaw, attemptsUsed: attempts };
      }
    }
  }

  opts.onDebug?.(
    `[truckSpawner] Skipped moving truck spawn near (${opts.anchorX.toFixed(1)}, ${opts.anchorZ.toFixed(1)}) after ${attempts} attempts: no flat clear spot.`,
  );
  return null;
}

/**
 * Checks whether any vehicle prop (`broken_pickup`, `broken_sedan`, `broken_ambulance`, `moving_truck`)
 * sits cleanly outside buildings, walls, doors, and low roofs/interiors.
 */
export function isVehiclePoseClearOfBuildings(
  world: HalfVoxelWorld,
  cx: number,
  groundY: number,
  cz: number,
  yaw: number,
  kind: 'broken_pickup' | 'broken_sedan' | 'broken_ambulance' | 'moving_truck',
): boolean {
  const halfLen = kind === 'moving_truck' ? 2.95 : kind === 'broken_ambulance' ? 2.25 : kind === 'broken_pickup' ? 2.1 : 1.95;
  const halfWid = kind === 'moving_truck' ? 1.28 : kind === 'broken_ambulance' ? 1.05 : 0.98;
  const bodyH = kind === 'moving_truck' ? 2.65 : kind === 'broken_ambulance' ? 2.25 : 1.65;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const baseVy = Math.floor((groundY + 0.12) / VOXEL_SIZE);
  const maxBodyVy = Math.min(world.sizeY - 1, Math.floor((groundY + bodyH) / VOXEL_SIZE));
  const roofCheckMaxVy = Math.min(world.sizeY - 1, baseVy + 13); // ~6.5m low-roof building interior check

  const xSamples = [-halfLen, -halfLen * 0.45, 0, halfLen * 0.45, halfLen];
  const zSamples = [-halfWid, 0, halfWid];

  for (let xi = 0; xi < xSamples.length; xi++) {
    const lx = xSamples[xi];
    for (let zi = 0; zi < zSamples.length; zi++) {
      const lz = zSamples[zi];
      const wx = cx + lx * cosY + lz * sinY;
      const wz = cz - lx * sinY + lz * cosY;
      const vx = Math.floor(wx / VOXEL_SIZE);
      const vz = Math.floor(wz / VOXEL_SIZE);

      // 1) Reject any solid structural/wall/door/fence/tree block overlapping the vehicle body volume
      for (let vy = baseVy + 1; vy <= maxBodyVy; vy++) {
        const id = world.getBlock(vx, vy, vz);
        if (id === BLOCK_IDS.AIR) continue;
        const tr = getBlockTrait(id);
        if (!tr) continue;
        if (tr.isFoliage || tr.isLiquid) continue;
        if (tr.isSolid || tr.isDoor || tr.isFence || tr.isTreeLog) {
          return false;
        }
      }

      // 2) Reject indoor/under-roof spawning (ignore leaf canopies & high sky bridges >= 6.5m)
      if (xi >= 1 && xi <= 3 && zi === 1) {
        for (let vy = maxBodyVy + 1; vy <= roofCheckMaxVy; vy++) {
          const id = world.getBlock(vx, vy, vz);
          if (id === BLOCK_IDS.AIR) continue;
          const tr = getBlockTrait(id);
          if (!tr || tr.isFoliage || tr.isLiquid) continue;
          if (tr.isSolid) return false;
        }
      }
    }
  }
  return true;
}

