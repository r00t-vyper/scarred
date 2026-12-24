/**
 * Local 2.5D Voxel-Grid A* Pathfinding & Smooth Steering Helper
 *
 * Shared across Infected, Raiders, Friendly Townsfolk NPCs, and Wildlife.
 * Evaluates exact surface heights at 0.5m voxel resolution:
 * - Slabs (0.25m step), stairs (0.25m tread / 0.5m riser), and full blocks (0.5m step)
 * - Jumpable ledges (up to maxJumpM with slight cost preference for stairs/slabs)
 * - 1-voxel open doors (with small humanoid radius <= 0.21m so they fit cleanly)
 * - Closed breachable wood doors (high cost when breachWood = true)
 * - Diagonal corner-cut prevention & water/sludge/roof preferences
 * - String-pulling waypoint smoothing for fluid, natural movement across all terrain
 * - Per-entity caching and global reset support
 */

import { BLOCK_IDS, getBlockTrait } from './catalog';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';

export interface PathWaypoint {
  x: number;
  y: number;
  z: number;
}

export interface PathQueryOptions {
  radius: number;
  height: number;
  maxStepM?: number;
  maxJumpM?: number;
  maxDropM?: number;
  allowWater?: boolean;
  avoidSludge?: boolean;
  avoidRoofs?: boolean;
  breachWood?: boolean;
  maxExpansions?: number;
  maxRadiusM?: number;
}

interface AStarNode {
  vx: number;
  vz: number;
  y: number;
  g: number;
  f: number;
  parent: number;
  key: number;
  inWater: boolean;
  passable: boolean;
}

const TERRACOTTA_RIDGE_CAP_ID = 177;
const STANDING_SEAM_TIN_ROOF_ID = 178;
const DARK_PINE_SHINGLE_ROOF_ID = 179;

// 53-bit safe key encoding (vx, vz, quantized floor bucket at 0.75m resolution) so mezzanines, stairs & caves never collide
function xyzKey(vx: number, vz: number, y: number): number {
  const yBucket = Math.max(0, Math.min(255, Math.floor(y / 0.75) + 32));
  const ix = Math.max(0, Math.min(131071, vx + 65536));
  const iz = Math.max(0, Math.min(131071, vz + 65536));
  return (ix * 131072 + iz) * 256 + yBucket;
}

function octileDist(dx: number, dz: number): number {
  const ax = Math.abs(dx);
  const az = Math.abs(dz);
  const mn = ax < az ? ax : az;
  const mx = ax < az ? az : ax;
  return mx + 0.41421356 * mn;
}

function isRoofBlockId(id: number): boolean {
  return (
    id === BLOCK_IDS.CEDAR_SHINGLE_ROOF ||
    id === BLOCK_IDS.SLATE_ROOF_TILE ||
    id === BLOCK_IDS.CORRUGATED_TIN_SHEET ||
    id === TERRACOTTA_RIDGE_CAP_ID ||
    id === STANDING_SEAM_TIN_ROOF_ID ||
    id === DARK_PINE_SHINGLE_ROOF_ID
  );
}

function isBreachableWoodDoor(id: number): boolean {
  const tr = getBlockTrait(id);
  return Boolean(tr?.isDoor && !tr.doorOpen && !tr.doorReinforced);
}

/**
 * Evaluates exact walkable surface Y and movement cost at voxel cell (vx, vz) coming from `fromY`.
 * Returns `null` if blocked, too high to climb/jump, too deep to drop, or lacking headroom.
 */
const _sampleTrOut = { y: 0, extraCost: 0, inWater: false };

function sampleCellTransition(
  world: HalfVoxelWorld,
  vx: number,
  vz: number,
  fromY: number,
  opts: Required<Pick<PathQueryOptions, 'radius' | 'height' | 'maxStepM' | 'maxJumpM' | 'maxDropM' | 'allowWater' | 'avoidSludge' | 'avoidRoofs' | 'breachWood'>>,
  fromInWater = false,
): { y: number; extraCost: number; inWater: boolean } | null {
  const wx = (vx + 0.5) * VOXEL_SIZE;
  const wz = (vz + 0.5) * VOXEL_SIZE;

  const waterY = world.getWaterSurfaceY(wx, fromY + 0.45, wz, 2.6, true);
  let surfaceY = world.getSupportFloorY(wx, fromY + 0.14, wz, opts.radius, Math.max(opts.maxJumpM, 1.65));

  let extraCost = 0;
  let inWater = false;
  if (waterY > 0) {
    const wvx = Math.floor(wx / VOXEL_SIZE);
    const wvz = Math.floor(wz / VOXEL_SIZE);
    const wvy = Math.max(0, Math.min(world.sizeY - 1, Math.floor((waterY - 0.1) / VOXEL_SIZE)));
    const wId = world.getBlock(wvx, wvy, wvz);
    if (wId === BLOCK_IDS.NUCLEAR_SLUDGE && opts.avoidSludge) {
      return null;
    }
    if (wId === BLOCK_IDS.SNOWMELT_WATER) {
      if (!opts.allowWater) return null;
      inWater = true;
      const swimFloor = waterY - (opts.height < 0.7 ? 0.34 : 0.78);
      if (swimFloor > surfaceY) surfaceY = swimFloor;
      extraCost += 1.8;
    }
  }

  const climb = surfaceY - fromY;
  const drop = fromY - surfaceY;
  const exitingWater = !inWater && fromInWater;
  const allowedClimb = exitingWater ? Math.max(opts.maxJumpM, 1.65) : opts.maxJumpM;
  if (climb > allowedClimb + 0.04) return null;
  if (!inWater && drop > opts.maxDropM) return null;

  if (opts.avoidRoofs && !inWater) {
    const fvy = Math.floor((surfaceY - 0.08) / VOXEL_SIZE);
    const floorId = world.getBlock(vx, fvy, vz);
    if (isRoofBlockId(floorId)) return null;
  }

  // Slight preference for smooth slabs/stairs over jumping full ledges
  if (climb > opts.maxStepM) {
    extraCost += 1.8 + climb * 1.4;
  } else if (climb > 0.28) {
    extraCost += 0.2;
  }
  if (drop > 1.2) {
    extraCost += drop * 0.45;
  }

  // Slight penalty for hazards/traps so smart AI routes around barbed wire when possible
  const footVy = Math.floor((surfaceY + 0.06) / VOXEL_SIZE);
  const footId = world.getBlock(vx, footVy, vz);
  const footTr = getBlockTrait(footId);
  if (footTr?.isTrap) {
    extraCost += 3.5;
  }

  // Headroom / obstacle collision check at destination cell center
  const checkY = surfaceY + 0.03;
  const blocked = world.collidesBox(wx, checkY, wz, opts.radius, opts.height);
  if (blocked) {
    if (opts.breachWood) {
      const midId = world.getBlock(vx, Math.floor((fromY + 0.45) / VOXEL_SIZE), vz);
      const lowId = world.getBlock(vx, Math.floor((fromY + 0.1) / VOXEL_SIZE), vz);
      if (isBreachableWoodDoor(midId) || isBreachableWoodDoor(lowId)) {
        _sampleTrOut.y = fromY;
        _sampleTrOut.extraCost = extraCost + 8.0;
        _sampleTrOut.inWater = inWater;
        return _sampleTrOut;
      }
    }
    return null;
  }

  // Soft wall-clearance preference keeps AI centered in doorways, hallways, and alleys
  const wallVy = Math.max(0, Math.min(world.sizeY - 1, Math.floor((surfaceY + 0.65) / VOXEL_SIZE)));
  let wallAdj = 0;
  if (getBlockTrait(world.getBlock(vx + 1, wallVy, vz))?.isSolid) wallAdj++;
  if (getBlockTrait(world.getBlock(vx - 1, wallVy, vz))?.isSolid) wallAdj++;
  if (getBlockTrait(world.getBlock(vx, wallVy, vz + 1))?.isSolid) wallAdj++;
  if (getBlockTrait(world.getBlock(vx, wallVy, vz - 1))?.isSolid) wallAdj++;
  extraCost += wallAdj * 0.16;

  _sampleTrOut.y = surfaceY;
  _sampleTrOut.extraCost = extraCost;
  _sampleTrOut.inWater = inWater;
  return _sampleTrOut;
}

/**
 * Checks whether a straight segment from (ax, ay, az) to (bx, by, bz) is smoothly walkable without
 * colliding, jumping excessively, dropping dangerously, or crossing unallowed water/sludge.
 */
const _lineScratchOpts = {
  radius: 0.2,
  height: 1.7,
  maxStepM: 0.54,
  maxJumpM: 0.62,
  maxDropM: 3.2,
  allowWater: true,
  avoidSludge: true,
  avoidRoofs: false,
  breachWood: false,
};

function traceWalkableLineEndY(
  world: HalfVoxelWorld,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  bz: number,
  opts: Required<Pick<PathQueryOptions, 'radius' | 'height' | 'maxStepM' | 'maxJumpM' | 'maxDropM' | 'allowWater' | 'avoidSludge' | 'avoidRoofs' | 'breachWood'>>,
): number | null {
  const dist = Math.hypot(bx - ax, bz - az);
  if (dist < 0.05) return ay;
  const steps = Math.ceil(dist / 0.32);
  let curY = ay;
  let curInWater = world.getWaterSurfaceY(ax, ay + 0.45, az, 2.4, true) > 0;
  _lineScratchOpts.radius = opts.radius;
  _lineScratchOpts.height = opts.height;
  _lineScratchOpts.maxStepM = opts.maxStepM;
  _lineScratchOpts.maxJumpM = Math.min(opts.maxJumpM, opts.maxStepM + 0.08);
  _lineScratchOpts.maxDropM = opts.maxDropM;
  _lineScratchOpts.allowWater = opts.allowWater;
  _lineScratchOpts.avoidSludge = opts.avoidSludge;
  _lineScratchOpts.avoidRoofs = opts.avoidRoofs;
  _lineScratchOpts.breachWood = false;
  let prevVx = -0x7fffffff;
  let prevVz = -0x7fffffff;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    const vx = Math.floor(sx / VOXEL_SIZE);
    const vz = Math.floor(sz / VOXEL_SIZE);
    if (vx === prevVx && vz === prevVz) continue;
    prevVx = vx;
    prevVz = vz;
    const tr = sampleCellTransition(world, vx, vz, curY, _lineScratchOpts, curInWater);
    if (!tr || tr.extraCost >= 5.2) return null;
    curY = tr.y;
    curInWater = tr.inWater;
  }
  return curY;
}

export function hasWalkableLine(
  world: HalfVoxelWorld,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  bz: number,
  opts: Required<Pick<PathQueryOptions, 'radius' | 'height' | 'maxStepM' | 'maxJumpM' | 'maxDropM' | 'allowWater' | 'avoidSludge' | 'avoidRoofs' | 'breachWood'>>,
): boolean {
  return traceWalkableLineEndY(world, ax, ay, az, bx, bz, opts) !== null;
}

const CARDINAL_DIRS: readonly [number, number, number][] = [
  [1, 0, 1.0],
  [-1, 0, 1.0],
  [0, 1, 1.0],
  [0, -1, 1.0],
];
const DIAGONAL_DIRS: readonly [number, number, number][] = [
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * Finds a local 2.5D A* path across slabs, stairs, blocks, open doors, and uneven terrain.
 * Returns smoothed world-space waypoints starting AFTER the entity's current cell.
 * If the exact goal is unreachable (e.g., locked behind steel wall/cliff), returns the path to the
 * closest reachable node explored within the budget so the entity still approaches intelligently.
 */
const _astarNodes: AStarNode[] = [];
const _astarOpen: number[] = [];
const _astarBestG = new Map<number, number>();
const _astarClosed = new Map<number, boolean>(); // value = passable (false if breach door)
const _cardOk: [boolean, boolean, boolean, boolean] = [false, false, false, false];

function heapPush(heap: number[], nodes: AStarNode[], idx: number): void {
  let pos = heap.length;
  heap.push(idx);
  const f = nodes[idx].f;
  while (pos > 0) {
    const parentPos = (pos - 1) >> 1;
    const parentIdx = heap[parentPos];
    if (nodes[parentIdx].f <= f) break;
    heap[pos] = parentIdx;
    pos = parentPos;
  }
  heap[pos] = idx;
}

function heapPop(heap: number[], nodes: AStarNode[]): number {
  const top = heap[0];
  const last = heap.pop()!;
  const len = heap.length;
  if (len > 0) {
    let pos = 0;
    const f = nodes[last].f;
    while (true) {
      const left = (pos << 1) + 1;
      if (left >= len) break;
      const right = left + 1;
      let smallest = left;
      if (right < len && nodes[heap[right]].f < nodes[heap[left]].f) smallest = right;
      if (nodes[heap[smallest]].f >= f) break;
      heap[pos] = heap[smallest];
      pos = smallest;
    }
    heap[pos] = last;
  }
  return top;
}

export function findLocalPath(
  world: HalfVoxelWorld,
  startX: number,
  startY: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  options: PathQueryOptions,
): PathWaypoint[] {
  if (
    !Number.isFinite(startX) ||
    !Number.isFinite(startY) ||
    !Number.isFinite(startZ) ||
    !Number.isFinite(goalX) ||
    !Number.isFinite(goalZ)
  ) {
    return [];
  }
  const opts = {
    radius: Math.min(0.22, options.radius),
    height: options.height,
    maxStepM: options.maxStepM ?? 0.54,
    maxJumpM: options.maxJumpM ?? 1.08,
    maxDropM: options.maxDropM ?? 3.2,
    allowWater: options.allowWater ?? true,
    avoidSludge: options.avoidSludge ?? true,
    avoidRoofs: options.avoidRoofs ?? false,
    breachWood: options.breachWood ?? false,
    maxExpansions: options.maxExpansions ?? 140,
    maxRadiusM: options.maxRadiusM ?? 16,
  };

  const sVx = Math.floor(startX / VOXEL_SIZE);
  const sVz = Math.floor(startZ / VOXEL_SIZE);
  const gVx = Math.floor(goalX / VOXEL_SIZE);
  const gVz = Math.floor(goalZ / VOXEL_SIZE);

  if (sVx === gVx && sVz === gVz) return [];

  // Fast path: if direct unobstructed walk line reaches goal within 12m, return destination surface Y
  const directDist = Math.hypot(goalX - startX, goalZ - startZ);
  if (directDist <= 12) {
    const endY = traceWalkableLineEndY(world, startX, startY, startZ, goalX, goalZ, opts);
    if (endY !== null) return [{ x: goalX, y: endY, z: goalZ }];
  }

  const maxRadCells = Math.ceil(opts.maxRadiusM / VOXEL_SIZE);
  const nodes = _astarNodes;
  let nodeCount = 0;
  const allocNode = (
    vx: number,
    vz: number,
    y: number,
    g: number,
    f: number,
    parent: number,
    key: number,
    inWater: boolean,
    passable: boolean,
  ): number => {
    const idx = nodeCount++;
    let slot = nodes[idx];
    if (!slot) {
      slot = { vx, vz, y, g, f, parent, key, inWater, passable };
      nodes[idx] = slot;
    } else {
      slot.vx = vx;
      slot.vz = vz;
      slot.y = y;
      slot.g = g;
      slot.f = f;
      slot.parent = parent;
      slot.key = key;
      slot.inWater = inWater;
      slot.passable = passable;
    }
    return idx;
  };
  const bestG = _astarBestG;
  const closed = _astarClosed;
  bestG.clear();
  closed.clear();
  const open = _astarOpen;
  open.length = 0;

  const startKey = xyzKey(sVx, sVz, startY);
  const startInWater = world.getWaterSurfaceY(startX, startY + 0.45, startZ, 2.4, true) > 0;
  const startH = octileDist(gVx - sVx, gVz - sVz);
  allocNode(sVx, sVz, startY, 0, startH, -1, startKey, startInWater, true);
  bestG.set(startKey, 0);
  heapPush(open, nodes, 0);

  let bestNodeIdx = 0;
  let bestNodeH = startH;
  let expansions = 0;
  const cardOk = _cardOk;

  while (open.length > 0 && expansions < opts.maxExpansions) {
    const curIdx = heapPop(open, nodes);
    const cur = nodes[curIdx];
    if (closed.has(cur.key)) continue;
    closed.set(cur.key, cur.passable);
    expansions++;

    const curH = octileDist(gVx - cur.vx, gVz - cur.vz);
    if (curH < bestNodeH) {
      bestNodeH = curH;
      bestNodeIdx = curIdx;
    }

    if (curH <= 1.25) {
      bestNodeIdx = curIdx;
      break;
    }

    // Evaluate cardinal moves first (and cache passability for corner-safe diagonals)
    cardOk[0] = false;
    cardOk[1] = false;
    cardOk[2] = false;
    cardOk[3] = false;
    for (let d = 0; d < 4; d++) {
      const dir = CARDINAL_DIRS[d];
      const nvx = cur.vx + dir[0];
      const nvz = cur.vz + dir[1];
      if (Math.abs(nvx - sVx) > maxRadCells || Math.abs(nvz - sVz) > maxRadCells) continue;
      const curBucketKey = xyzKey(nvx, nvz, cur.y);
      const closedPass = closed.get(curBucketKey);
      if (closedPass !== undefined) {
        if (closedPass) cardOk[d] = true;
        continue;
      }
      const tr = sampleCellTransition(world, nvx, nvz, cur.y, opts, cur.inWater);
      if (!tr) continue;
      const passable = tr.extraCost < 6.0;
      if (passable) cardOk[d] = true;
      const nk = xyzKey(nvx, nvz, tr.y);
      if (closed.has(nk)) continue;
      const ng = cur.g + dir[2] + tr.extraCost;
      const prevG = bestG.get(nk);
      if (prevG === undefined || ng < prevG) {
        bestG.set(nk, ng);
        const h = octileDist(gVx - nvx, gVz - nvz);
        const idx = allocNode(nvx, nvz, tr.y, ng, ng + h * 1.12, curIdx, nk, tr.inWater, passable);
        heapPush(open, nodes, idx);
      }
    }

    // Evaluate diagonals only when BOTH orthogonal neighbors are open (zero doorway/wall snagging!)
    for (let d = 0; d < 4; d++) {
      const dir = DIAGONAL_DIRS[d];
      const dx = dir[0];
      const dz = dir[1];
      const needX = dx > 0 ? cardOk[0] : cardOk[1];
      const needZ = dz > 0 ? cardOk[2] : cardOk[3];
      if (!needX || !needZ) continue;
      const nvx = cur.vx + dx;
      const nvz = cur.vz + dz;
      if (Math.abs(nvx - sVx) > maxRadCells || Math.abs(nvz - sVz) > maxRadCells) continue;
      const tr = sampleCellTransition(world, nvx, nvz, cur.y, opts, cur.inWater);
      if (!tr) continue;
      const nk = xyzKey(nvx, nvz, tr.y);
      if (closed.has(nk)) continue;
      const ng = cur.g + dir[2] + tr.extraCost;
      const prevG = bestG.get(nk);
      if (prevG === undefined || ng < prevG) {
        bestG.set(nk, ng);
        const h = octileDist(gVx - nvx, gVz - nvz);
        const idx = allocNode(nvx, nvz, tr.y, ng, ng + h * 1.12, curIdx, nk, tr.inWater, tr.extraCost < 6.0);
        heapPush(open, nodes, idx);
      }
    }
  }

  if (bestNodeIdx === 0) return [];

  // Reconstruct raw path
  const raw: PathWaypoint[] = [];
  let trace = bestNodeIdx;
  while (trace > 0) {
    const n = nodes[trace];
    raw.push({ x: (n.vx + 0.5) * VOXEL_SIZE, y: n.y, z: (n.vz + 0.5) * VOXEL_SIZE });
    trace = n.parent;
  }
  raw.reverse();
  if (raw.length <= 1) return raw;

  // String-pull smoothing: drop redundant intermediate waypoints when direct line is walkable
  const smoothed: PathWaypoint[] = [];
  let curX = startX;
  let curY = startY;
  let curZ = startZ;
  let i = 0;
  while (i < raw.length) {
    let furthest = i;
    const maxLook = Math.min(raw.length - 1, i + 16);
    for (let j = maxLook; j > i; j--) {
      if (hasWalkableLine(world, curX, curY, curZ, raw[j].x, raw[j].z, opts)) {
        furthest = j;
        break;
      }
    }
    const wp = raw[furthest];
    smoothed.push(wp);
    curX = wp.x;
    curY = wp.y;
    curZ = wp.z;
    i = furthest + 1;
  }
  return smoothed;
}

interface CachedEntityPath {
  waypoints: PathWaypoint[];
  wpIndex: number;
  goalX: number;
  goalZ: number;
  ttlSec: number;
  failCooldownSec: number;
  lastUsedSec: number;
  lastProgressX: number;
  lastProgressZ: number;
  stuckTimerSec: number;
}

const allAiPathCaches = new Set<AiPathCache>();

export class AiPathCache {
  private readonly entries = new Map<number | string, CachedEntityPath>();
  private simTimeSec = 0;
  private lastSweepSec = 0;

  constructor() {
    allAiPathCaches.add(this);
  }

  advance(dt: number): void {
    this.simTimeSec += Math.max(0, Math.min(0.25, dt));
    if (this.entries.size > 64 && this.simTimeSec - this.lastSweepSec > 5.0) {
      this.lastSweepSec = this.simTimeSec;
      const cutoff = this.simTimeSec - 20.0;
      for (const [k, v] of this.entries) {
        if (v.lastUsedSec < cutoff) this.entries.delete(k);
      }
    }
  }

  clear(id: number | string): void {
    this.entries.delete(id);
  }

  resetAll(): void {
    this.entries.clear();
    this.simTimeSec = 0;
    this.lastSweepSec = 0;
  }

  /**
   * Returns the next smooth steering waypoint toward (goalX, goalZ), automatically reusing
   * cached A* routes until the goal shifts significantly, the entity stalls, or TTL expires.
   */
  getNextWaypoint(
    id: number | string,
    world: HalfVoxelWorld,
    x: number,
    y: number,
    z: number,
    goalX: number,
    goalZ: number,
    dt: number,
    options: PathQueryOptions,
    forceRecompute = false,
  ): { x: number; z: number } {
    let entry = this.entries.get(id);
    let stuckRecompute = false;
    if (entry) {
      entry.lastUsedSec = this.simTimeSec;
      entry.ttlSec = Math.max(0, entry.ttlSec - dt);
      entry.failCooldownSec = Math.max(0, entry.failCooldownSec - dt);
      // Automatic stall detection: force recompute if entity failed to move >0.14m in 0.6s
      const movedSq = (x - entry.lastProgressX) ** 2 + (z - entry.lastProgressZ) ** 2;
      if (movedSq > 0.14 * 0.14) {
        entry.lastProgressX = x;
        entry.lastProgressZ = z;
        entry.stuckTimerSec = 0;
      } else {
        entry.stuckTimerSec += dt;
        if (entry.stuckTimerSec >= 0.60 && entry.failCooldownSec <= 0) {
          stuckRecompute = true;
          entry.stuckTimerSec = 0;
          entry.lastProgressX = x;
          entry.lastProgressZ = z;
        }
      }
      // Smooth corner rounding: advance index cursor at 0.48m instead of snapping right onto cell center
      while (entry.wpIndex < entry.waypoints.length) {
        const wp = entry.waypoints[entry.wpIndex];
        const wdx = wp.x - x;
        const wdz = wp.z - z;
        if (wdx * wdx + wdz * wdz < 0.48 * 0.48) {
          entry.wpIndex++;
        } else {
          break;
        }
      }
    }

    const remaining = entry ? entry.waypoints.length - entry.wpIndex : 0;
    const gdx = entry ? goalX - entry.goalX : 0;
    const gdz = entry ? goalZ - entry.goalZ : 0;
    const goalMovedSq = entry ? gdx * gdx + gdz * gdz : Infinity;
    const needPath =
      forceRecompute ||
      stuckRecompute ||
      !entry ||
      (entry.failCooldownSec <= 0 && (goalMovedSq > 1.35 * 1.35 || entry.ttlSec <= 0 || remaining <= 0));

    if (needPath) {
      const dxGoal = goalX - x;
      const dzGoal = goalZ - z;
      // Only run full A* if > 0.65m away
      if (dxGoal * dxGoal + dzGoal * dzGoal > 0.65 * 0.65) {
        const waypoints = findLocalPath(world, x, y, z, goalX, goalZ, options);
        entry = {
          waypoints,
          wpIndex: 0,
          goalX,
          goalZ,
          ttlSec: waypoints.length > 0 ? 0.68 : 0.45,
          failCooldownSec: waypoints.length > 0 ? 0.12 : 0.35,
          lastUsedSec: this.simTimeSec,
          lastProgressX: x,
          lastProgressZ: z,
          stuckTimerSec: 0,
        };
        if (this.entries.size >= 256 && !this.entries.has(id)) {
          const firstKey = this.entries.keys().next().value;
          if (firstKey !== undefined) this.entries.delete(firstKey);
        }
        this.entries.set(id, entry);
      } else if (entry) {
        entry.waypoints = [];
        entry.wpIndex = 0;
        entry.goalX = goalX;
        entry.goalZ = goalZ;
        entry.lastUsedSec = this.simTimeSec;
        entry.lastProgressX = x;
        entry.lastProgressZ = z;
        entry.stuckTimerSec = 0;
      }
    }

    if (entry && entry.wpIndex < entry.waypoints.length) {
      const wp = entry.waypoints[entry.wpIndex];
      return { x: wp.x, z: wp.z };
    }
    // If A* returned no path for a distant goal, sidestep along tangent rather than walking into the wall
    if (entry && entry.waypoints.length === 0) {
      const gdx = goalX - x;
      const gdz = goalZ - z;
      const gLen = Math.hypot(gdx, gdz);
      if (gLen > 0.85) {
        const parity = typeof id === 'number' ? id : id.charCodeAt(id.length - 1) || 0;
        const sign = (parity & 1) === 0 ? 1 : -1;
        return { x: x - (gdz / gLen) * sign * 0.8, z: z + (gdx / gLen) * sign * 0.8 };
      }
    }
    return { x: goalX, z: goalZ };
  }
}

export const sharedInfectedPathCache = new AiPathCache();
export const sharedRaiderPathCache = new AiPathCache();
export const sharedNpcPathCache = new AiPathCache();
export const sharedWildlifePathCache = new AiPathCache();

export function advanceAiPathCaches(dt: number): void {
  for (const cache of allAiPathCaches) {
    cache.advance(dt);
  }
}

export function resetAllAiPathCaches(): void {
  sharedInfectedPathCache.resetAll();
  sharedRaiderPathCache.resetAll();
  sharedNpcPathCache.resetAll();
  sharedWildlifePathCache.resetAll();
}

/**
 * Shared smooth horizontal + vertical stepping helper preventing jump-inside-block clipping.
 * - Upward slabs (0.25m), stairs (0.25m), and 0.5m blocks glide up smoothly without stopping.
 * - Higher ledges (up to maxJumpM) trigger a single grounded vertical jump impulse FIRST; X/Z waits
 *   until feet clear within 0.24m of the ledge surface so entities NEVER teleport inside solid stone
 *   and NEVER chain infinite mid-air jumps up cliffs.
 */
export function resolveEntityVerticalMove(
  entity: { y: number; vy?: number },
  targetFloorY: number,
  maxStepM: number,
  inWater: boolean,
  dt: number,
): { horizontalAllowed: boolean; jumping?: boolean } {
  if (!Number.isFinite(entity.y) || !Number.isFinite(targetFloorY) || !Number.isFinite(dt)) {
    entity.vy = 0;
    return { horizontalAllowed: false };
  }
  const stepDt = Math.min(0.05, Math.max(0.001, dt));
  const climb = targetFloorY - entity.y;
  const curVy = entity.vy ?? 0;
  if (inWater && curVy <= 0.25) {
    if (climb > 0.25 && climb <= 1.72) {
      // Pressing against a climbable shoreline bank while swimming -> leap onto land!
      entity.vy = Math.max(6.8, Math.min(8.6, Math.sqrt(2 * 18.0 * (climb + 0.34))));
      entity.y += entity.vy * stepDt;
      return { horizontalAllowed: entity.y >= targetFloorY - 0.72, jumping: true };
    }
    entity.y += climb * (1 - Math.exp(-8.5 * stepDt));
    entity.vy = 0;
    return { horizontalAllowed: true };
  }
  // Treat tiny elevation ripples as grounded so AI never vibrates vertically on slabs/seams
  if (Math.abs(climb) <= 0.03 && Math.abs(curVy) < 0.3 && !inWater) {
    entity.y = targetFloorY;
    entity.vy = 0;
    return { horizontalAllowed: true };
  }
  const effectiveStep = Math.max(0.58, maxStepM + 0.06);
  const maxSingleJumpM = 1.72;
  if (climb > effectiveStep || (inWater && curVy > 0.25)) {
    // Allow initiating a jump when nearly stationary vertically (prevents -0.05 drift lock)
    if (Math.abs(curVy) < 0.35 && climb <= maxSingleJumpM) {
      entity.vy = Math.max(6.4, Math.min(8.2, Math.sqrt(2 * 18.0 * (climb + 0.26))));
    }
    if (entity.vy && entity.vy !== 0) {
      const nextVy = entity.vy - 18.0 * stepDt;
      const nextY = entity.y + entity.vy * stepDt;
      if (nextY >= targetFloorY - 0.03 && entity.vy <= 0.25) {
        entity.y = targetFloorY;
        entity.vy = 0;
      } else if (nextY >= targetFloorY - 0.03 && entity.y < targetFloorY - 0.12) {
        entity.y = targetFloorY;
        entity.vy = 0;
      } else {
        entity.y = nextY;
        entity.vy = Math.max(-14, nextVy);
      }
      // Allow horizontal entry sooner near apex so entities clear voxel ledges/banks instead of looping
      return { horizontalAllowed: entity.y >= targetFloorY - 0.65, jumping: true };
    }
    // If ledge is slightly over single jump while climbing out, step gently upward to prevent permanent stall
    if (climb <= maxSingleJumpM) {
      entity.y += Math.min(climb, 2.2 * stepDt);
      return { horizontalAllowed: entity.y >= targetFloorY - 0.65, jumping: true };
    }
    return { horizontalAllowed: false };
  }
  if (climb > 0.025) {
    // Smooth ramp/slab/0.5m-block auto-step glide with zero hitching
    entity.y += climb * (1 - Math.exp(-20.0 * stepDt));
    if (targetFloorY - entity.y < 0.02) entity.y = targetFloorY;
    entity.vy = 0;
    return { horizontalAllowed: true };
  }
  if (entity.y > targetFloorY + 0.04) {
    // Smooth gravity drop down ledges/hillsides
    entity.vy = Math.max(-14, (entity.vy ?? 0) - 18.0 * stepDt);
    entity.y = Math.max(targetFloorY, entity.y + entity.vy * stepDt);
    if (entity.y <= targetFloorY + 0.02) {
      entity.y = targetFloorY;
      entity.vy = 0;
    }
    return { horizontalAllowed: true };
  }
  if (curVy > 0.3 && !inWater) {
    const nextVy = curVy - 18.0 * stepDt;
    entity.y += curVy * stepDt;
    entity.vy = Math.max(-14, nextVy);
    return { horizontalAllowed: entity.y >= targetFloorY - 0.65, jumping: true };
  }
  entity.y = targetFloorY;
  entity.vy = 0;
  return { horizontalAllowed: true };
}
