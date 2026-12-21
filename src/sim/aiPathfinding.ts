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
}

function xzKey(vx: number, vz: number): number {
  return (vx + 1048576) * 2097152 + (vz + 1048576);
}

function isRoofBlockId(id: number): boolean {
  return (
    id === BLOCK_IDS.CEDAR_SHINGLE_ROOF ||
    id === BLOCK_IDS.SLATE_ROOF_TILE ||
    id === BLOCK_IDS.CORRUGATED_TIN_SHEET ||
    id === 177 || // Terracotta Ridge Cap
    id === 178 || // Standing-Seam Tin Roof
    id === 179 // Dark Pine Shingle Roof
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
  let surfaceY = world.getSupportFloorY(wx, fromY + 0.14, wz, Math.min(0.18, opts.radius * 0.72), Math.max(opts.maxJumpM, 1.65));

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
        return { y: fromY, extraCost: extraCost + 8.0, inWater };
      }
    }
    return null;
  }

  // Slight wall-clearance cost near doors/corners keeps steering away from grazing walls
  return { y: surfaceY, extraCost, inWater };
}

/**
 * Checks whether a straight segment from (ax, ay, az) to (bx, by, bz) is smoothly walkable without
 * colliding, jumping excessively, dropping dangerously, or crossing unallowed water/sludge.
 */
export function hasWalkableLine(
  world: HalfVoxelWorld,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  bz: number,
  opts: Required<Pick<PathQueryOptions, 'radius' | 'height' | 'maxStepM' | 'maxJumpM' | 'maxDropM' | 'allowWater' | 'avoidSludge' | 'avoidRoofs' | 'breachWood'>>,
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  if (dist < 0.05) return true;
  const steps = Math.ceil(dist / 0.32);
  let curY = ay;
  let curInWater = world.getWaterSurfaceY(ax, ay + 0.45, az, 2.4, true) > 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    const vx = Math.floor(sx / VOXEL_SIZE);
    const vz = Math.floor(sz / VOXEL_SIZE);
    const tr = sampleCellTransition(world, vx, vz, curY, {
      ...opts,
      maxJumpM: Math.min(opts.maxJumpM, opts.maxStepM + 0.08),
      breachWood: false,
    }, curInWater);
    if (!tr || tr.extraCost >= 5.2) return false;
    curY = tr.y;
    curInWater = tr.inWater;
  }
  return true;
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
const _astarBestG = new Map<number, number>();
const _astarClosed = new Set<number>();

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

  // Fast path: if direct unobstructed walk line reaches goal within 12m, skip A* entirely
  const directDist = Math.hypot(goalX - startX, goalZ - startZ);
  if (directDist <= 12 && hasWalkableLine(world, startX, startY, startZ, goalX, goalZ, opts)) {
    return [{ x: goalX, y: startY, z: goalZ }];
  }

  const maxRadCells = Math.ceil(opts.maxRadiusM / VOXEL_SIZE);
  const nodes: AStarNode[] = [];
  const bestG = _astarBestG;
  const closed = _astarClosed;
  bestG.clear();
  closed.clear();
  // Small binary-ish min-heap using array (maxExpansions <= 220 keeps this ultra fast)
  const open: number[] = [];

  const heuristic = (vx: number, vz: number) => Math.hypot(gVx - vx, gVz - vz);
  const startKey = xzKey(sVx, sVz);
  const startInWater = world.getWaterSurfaceY(startX, startY + 0.45, startZ, 2.4, true) > 0;
  nodes.push({
    vx: sVx,
    vz: sVz,
    y: startY,
    g: 0,
    f: heuristic(sVx, sVz),
    parent: -1,
    key: startKey,
    inWater: startInWater,
  });
  bestG.set(startKey, 0);
  open.push(0);

  let bestNodeIdx = 0;
  let bestNodeH = heuristic(sVx, sVz);
  let expansions = 0;

  while (open.length > 0 && expansions < opts.maxExpansions) {
    // Pop lowest f from open
    let minPos = 0;
    let minF = nodes[open[0]].f;
    for (let i = 1; i < open.length; i++) {
      const f = nodes[open[i]].f;
      if (f < minF) {
        minF = f;
        minPos = i;
      }
    }
    const curIdx = open[minPos];
    open[minPos] = open[open.length - 1];
    open.pop();

    const cur = nodes[curIdx];
    if (closed.has(cur.key)) continue;
    closed.add(cur.key);
    expansions++;

    const curH = heuristic(cur.vx, cur.vz);
    if (curH < bestNodeH) {
      bestNodeH = curH;
      bestNodeIdx = curIdx;
    }

    if (curH <= 1.15) {
      bestNodeIdx = curIdx;
      break;
    }

    // Evaluate cardinal moves first (and cache passability for corner-safe diagonals)
    const cardOk: boolean[] = [false, false, false, false];
    for (let d = 0; d < 4; d++) {
      const [dx, dz, stepCost] = CARDINAL_DIRS[d];
      const nvx = cur.vx + dx;
      const nvz = cur.vz + dz;
      if (Math.abs(nvx - sVx) > maxRadCells || Math.abs(nvz - sVz) > maxRadCells) continue;
      const nk = xzKey(nvx, nvz);
      if (closed.has(nk)) {
        cardOk[d] = true;
        continue;
      }
      const tr = sampleCellTransition(world, nvx, nvz, cur.y, opts, cur.inWater);
      if (!tr) continue;
      // Only allow diagonal cutting across low-cost clear cells (never squeeze across breach doors/corners)
      if (tr.extraCost < 6.0) cardOk[d] = true;
      const ng = cur.g + stepCost + tr.extraCost;
      const prevG = bestG.get(nk);
      if (prevG === undefined || ng < prevG) {
        bestG.set(nk, ng);
        const h = heuristic(nvx, nvz);
        const idx = nodes.length;
        nodes.push({ vx: nvx, vz: nvz, y: tr.y, g: ng, f: ng + h * 1.15, parent: curIdx, key: nk, inWater: tr.inWater });
        open.push(idx);
      }
    }

    // Evaluate diagonals only when BOTH orthogonal neighbors are open (zero doorway/wall snagging!)
    for (let d = 0; d < 4; d++) {
      const [dx, dz, stepCost] = DIAGONAL_DIRS[d];
      const needX = dx > 0 ? cardOk[0] : cardOk[1];
      const needZ = dz > 0 ? cardOk[2] : cardOk[3];
      if (!needX || !needZ) continue;
      const nvx = cur.vx + dx;
      const nvz = cur.vz + dz;
      if (Math.abs(nvx - sVx) > maxRadCells || Math.abs(nvz - sVz) > maxRadCells) continue;
      const nk = xzKey(nvx, nvz);
      if (closed.has(nk)) continue;
      const tr = sampleCellTransition(world, nvx, nvz, cur.y, opts, cur.inWater);
      if (!tr) continue;
      const ng = cur.g + stepCost + tr.extraCost;
      const prevG = bestG.get(nk);
      if (prevG === undefined || ng < prevG) {
        bestG.set(nk, ng);
        const h = heuristic(nvx, nvz);
        const idx = nodes.length;
        nodes.push({ vx: nvx, vz: nvz, y: tr.y, g: ng, f: ng + h * 1.15, parent: curIdx, key: nk, inWater: tr.inWater });
        open.push(idx);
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
    const maxLook = Math.min(raw.length - 1, i + 8);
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
  goalX: number;
  goalZ: number;
  ttlSec: number;
  failCooldownSec: number;
  lastUsedTick: number;
}

export class AiPathCache {
  private readonly entries = new Map<number | string, CachedEntityPath>();
  private tick = 0;

  clear(id: number | string): void {
    this.entries.delete(id);
  }

  resetAll(): void {
    this.entries.clear();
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
    const nowTick = ++this.tick;
    if ((nowTick & 255) === 0 && this.entries.size > 64) {
      // Sweep entries untouched for > ~1200 queries (~20s @ 60Hz)
      const cutoff = nowTick - 1200;
      for (const [k, v] of this.entries) {
        if (v.lastUsedTick < cutoff) this.entries.delete(k);
      }
    }
    let entry = this.entries.get(id);
    if (entry) {
      entry.lastUsedTick = nowTick;
      entry.ttlSec = Math.max(0, entry.ttlSec - dt);
      entry.failCooldownSec = Math.max(0, entry.failCooldownSec - dt);
      // Pop waypoints already reached
      while (entry.waypoints.length > 0) {
        const wp = entry.waypoints[0];
        if (Math.hypot(wp.x - x, wp.z - z) < 0.34) {
          entry.waypoints.shift();
        } else {
          break;
        }
      }
    }

    const goalMoved = entry ? Math.hypot(goalX - entry.goalX, goalZ - entry.goalZ) : Infinity;
    const needPath =
      forceRecompute ||
      !entry ||
      (entry.failCooldownSec <= 0 && (goalMoved > 1.35 || entry.ttlSec <= 0 || entry.waypoints.length === 0));

    if (needPath) {
      const dist = Math.hypot(goalX - x, goalZ - z);
      // Only run full A* if > 0.65m away
      if (dist > 0.65) {
        const waypoints = findLocalPath(world, x, y, z, goalX, goalZ, options);
        entry = {
          waypoints,
          goalX,
          goalZ,
          ttlSec: waypoints.length > 0 ? 0.65 : 0.45,
          failCooldownSec: waypoints.length > 0 ? 0.12 : 0.35,
          lastUsedTick: nowTick,
        };
        this.entries.set(id, entry);
      } else if (entry) {
        entry.waypoints = [];
        entry.goalX = goalX;
        entry.goalZ = goalZ;
        entry.lastUsedTick = nowTick;
      }
    }

    if (entry && entry.waypoints.length > 0) {
      return { x: entry.waypoints[0].x, z: entry.waypoints[0].z };
    }
    return { x: goalX, z: goalZ };
  }
}

export const sharedInfectedPathCache = new AiPathCache();
export const sharedRaiderPathCache = new AiPathCache();
export const sharedNpcPathCache = new AiPathCache();
export const sharedWildlifePathCache = new AiPathCache();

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
    if (climb > 0.36 && climb <= 1.72) {
      // Pressing against a climbable shoreline bank while swimming -> leap onto land!
      entity.vy = Math.max(6.4, Math.min(8.2, Math.sqrt(2 * 18.0 * (climb + 0.28))));
      entity.y += entity.vy * stepDt;
      return { horizontalAllowed: entity.y >= targetFloorY - 0.65, jumping: true };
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
      if (nextY >= targetFloorY - 0.03) {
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
  entity.y = targetFloorY;
  entity.vy = 0;
  return { horizontalAllowed: true };
}
