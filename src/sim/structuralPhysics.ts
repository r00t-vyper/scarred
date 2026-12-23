/**
 * Incremental Two-Pass Structural Load, Shear & Compound Rigid-Body Collapse Solver
 *
 * No fake flood-fill: computes real voxel mass (0.125 * rho * g), lateral cantilever shear
 * limits weighted by material tensileTransferRatio, and compressive support paths down to
 * terrain/bedrock anchors. Unsupported or over-cantilevered sections detach cleanly into
 * falling Voxel Compound Rigid Bodies that rotate and fracture into rubble on ground impact.
 */

import { BLOCK_IDS, getBlockTrait } from './catalog';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';

export interface CompoundVoxelCell {
  rx: number; // local offset from center of mass (meters)
  ry: number;
  rz: number;
  blockId: number;
}

export interface DetachedCompoundBody {
  id: number;
  cx: number; // world center of mass (meters)
  cy: number;
  cz: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  angVx: number;
  angVy: number;
  angVz: number;
  totalMassKg: number;
  cells: CompoundVoxelCell[];
  age: number;
  impacted: boolean;
  contactOffset?: number;
}

export interface CollapseResult {
  detachedBodies: DetachedCompoundBody[];
  fracturedVoxels: number;
}

const GRAVITY = 9.81;
const DIRS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

let nextBodyId = 1;

export function resetStructuralBodyIds(): void {
  nextBodyId = 1;
}

// 53-bit safe packed integer key eliminating heap string churn
function key3(x: number, y: number, z: number): number {
  const ix = Math.max(0, Math.min(131071, x + 65536));
  const iz = Math.max(0, Math.min(131071, z + 65536));
  const iy = Math.max(0, Math.min(511, y + 64));
  return (ix * 131072 + iz) * 512 + iy;
}

function deterministicFloat(seed: number): number {
  let h = seed | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}

function isAnchorBlock(world: HalfVoxelWorld, vx: number, vy: number, vz: number): boolean {
  if (vy <= 1) return true;
  const id = world.getBlock(vx, vy, vz);
  if (id === BLOCK_IDS.AIR) return false;
  const trait = getBlockTrait(id);
  return Boolean(trait?.isBedrockAnchor);
}

/**
 * Evaluates structural connectivity, lateral cantilever shear budget, and compressive load
 * across non-bedrock architectural islands adjacent to modified/destroyed voxels.
 */
const _visitedGlobal = new Set<number>();
const _islandSet = new Set<number>();
const _keyToIdx = new Map<number, number>();
const _startCandidates: Array<[number, number, number]> = [];
const _islandNodes: Array<{ vx: number; vy: number; vz: number; blockId: number; trait: ReturnType<typeof getBlockTrait> }> = [];
const _queue: Array<[number, number, number]> = [];
const _anchoredNodes: number[] = [];
const _relaxQueue: number[] = [];
const _detachedIndices: number[] = [];
const _sortIdx: number[] = [];
const _vyBucketCounts: number[] = [];
const _vyBucketOffsets: number[] = [];
let _supportBuf = new Float32Array(768);
let _loadBuf = new Float32Array(768);
let _inQueueBuf = new Uint8Array(768);

export function solveStructuralCollapse(
  world: HalfVoxelWorld,
  dirtySeeds: Array<{ vx: number; vy: number; vz: number }>,
  maxIslandNodes = 700,
): CollapseResult {
  _visitedGlobal.clear();
  const visitedGlobal = _visitedGlobal;
  const detachedBodies: DetachedCompoundBody[] = [];
  let fracturedVoxels = 0;

  // Gather candidate non-anchor solid neighbors around each dirty seed
  _startCandidates.length = 0;
  const startCandidates = _startCandidates;
  for (const s of dirtySeeds) {
    for (const [dx, dy, dz] of DIRS) {
      const nx = s.vx + dx;
      const ny = s.vy + dy;
      const nz = s.vz + dz;
      if (!world.inBounds(nx, ny, nz)) continue;
      const bId = world.getBlock(nx, ny, nz);
      if (bId === BLOCK_IDS.AIR) continue;
      const tr = getBlockTrait(bId);
      if (!tr || !tr.isSolid || tr.isBedrockAnchor || tr.isFoliage) continue;
      startCandidates.push([nx, ny, nz]);
    }
  }

  for (const [sx, sy, sz] of startCandidates) {
    const sk = key3(sx, sy, sz);
    if (visitedGlobal.has(sk)) continue;

    // Collect local structural island bounded by terrain/bedrock anchors
    _islandNodes.length = 0;
    const islandNodes = _islandNodes;
    _islandSet.clear();
    const islandSet = _islandSet;
    _queue.length = 0;
    const queue = _queue;
    queue.push([sx, sy, sz]);
    islandSet.add(sk);

    // Track anchor-contact nodes (blocks resting directly on bedrock/terrain or side-anchored)
    _anchoredNodes.length = 0;
    const anchoredNodes = _anchoredNodes;

    let qHead = 0;
    let capped = false;
    while (qHead < queue.length) {
      if (islandNodes.length >= maxIslandNodes) {
        capped = true;
        break;
      }
      const [x, y, z] = queue[qHead++];
      const blockId = world.getBlock(x, y, z);
      const nodeIdx = islandNodes.length;
      islandNodes.push({ vx: x, vy: y, vz: z, blockId, trait: getBlockTrait(blockId) });

      // Check direct anchor contact below (or solid terrain embedding)
      if (isAnchorBlock(world, x, y - 1, z)) {
        anchoredNodes.push(nodeIdx);
      }

      for (const [dx, dy, dz] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        if (!world.inBounds(nx, ny, nz)) continue;
        const nk = key3(nx, ny, nz);
        if (islandSet.has(nk)) continue;
        const nb = world.getBlock(nx, ny, nz);
        if (nb === BLOCK_IDS.AIR) continue;
        const tr = getBlockTrait(nb);
        if (!tr || !tr.isSolid || tr.isFoliage) continue;
        if (tr.isBedrockAnchor) {
          if (dy === -1) anchoredNodes.push(nodeIdx);
          continue;
        }
        islandSet.add(nk);
        queue.push([nx, ny, nz]);
      }
    }

    if (capped || islandNodes.length === 0) continue;
    for (const k of islandSet) visitedGlobal.add(k);

    // Map coordinate key -> node index
    _keyToIdx.clear();
    const keyToIdx = _keyToIdx;
    for (let i = 0; i < islandNodes.length; i++) {
      const n = islandNodes[i];
      keyToIdx.set(key3(n.vx, n.vy, n.vz), i);
    }

    // Pass 1 & 2: Compute structural support integrity (vertical + cantilever lateral decay)
    if (_supportBuf.length < islandNodes.length) {
      _supportBuf = new Float32Array(islandNodes.length * 2);
      _loadBuf = new Float32Array(islandNodes.length * 2);
      _inQueueBuf = new Uint8Array(islandNodes.length * 2);
    }
    const support = _supportBuf.subarray(0, islandNodes.length);
    const inQueue = _inQueueBuf.subarray(0, islandNodes.length);
    support.fill(0);
    inQueue.fill(0);
    _relaxQueue.length = 0;
    const relaxQueue = _relaxQueue;
    for (const aIdx of anchoredNodes) {
      if (support[aIdx] < 1.0) {
        support[aIdx] = 1.0;
        if (!inQueue[aIdx]) {
          inQueue[aIdx] = 1;
          relaxQueue.push(aIdx);
        }
      }
    }

    let rHead = 0;
    const maxRelaxIters = islandNodes.length * 8;
    while (rHead < relaxQueue.length && rHead < maxRelaxIters) {
      const curIdx = relaxQueue[rHead++];
      inQueue[curIdx] = 0;
      const curNode = islandNodes[curIdx];
      const curSup = support[curIdx];
      if (curSup <= 0.08) continue;

      const curTrait = curNode.trait;
      // Max cantilever transfer per 0.5m horizontal step
      const latDecay = curTrait ? 0.14 + (1 - curTrait.tensileTransferRatio) * 0.24 : 0.25;

      for (const [dx, dy, dz] of DIRS) {
        const nIdx = keyToIdx.get(key3(curNode.vx + dx, curNode.vy + dy, curNode.vz + dz));
        if (nIdx === undefined) continue;
        const nextSup = dy === 1 ? curSup - 0.015 : dy === -1 ? curSup - 0.18 : curSup - latDecay;
        if (nextSup > support[nIdx] + 0.005) {
          support[nIdx] = nextSup;
          if (!inQueue[nIdx]) {
            inQueue[nIdx] = 1;
            relaxQueue.push(nIdx);
          }
        }
      }
    }

    // Pass 2b: Top-down gravitational axial load accumulation & compressive stress check (O(n+range) bucket sort)
    const nodeCount = islandNodes.length;
    let minVy = islandNodes[0].vy;
    let maxVy = minVy;
    for (let i = 1; i < nodeCount; i++) {
      const y = islandNodes[i].vy;
      if (y < minVy) minVy = y;
      if (y > maxVy) maxVy = y;
    }
    const vySpan = maxVy - minVy + 1;
    _sortIdx.length = nodeCount;
    if (vySpan <= 512) {
      if (_vyBucketCounts.length < vySpan) _vyBucketCounts.length = vySpan;
      if (_vyBucketOffsets.length < vySpan) _vyBucketOffsets.length = vySpan;
      for (let b = 0; b < vySpan; b++) _vyBucketCounts[b] = 0;
      for (let i = 0; i < nodeCount; i++) _vyBucketCounts[maxVy - islandNodes[i].vy]++;
      let runOff = 0;
      for (let b = 0; b < vySpan; b++) {
        _vyBucketOffsets[b] = runOff;
        runOff += _vyBucketCounts[b];
      }
      for (let i = 0; i < nodeCount; i++) {
        const b = maxVy - islandNodes[i].vy;
        _sortIdx[_vyBucketOffsets[b]++] = i;
      }
    } else {
      for (let i = 0; i < nodeCount; i++) _sortIdx[i] = i;
      _sortIdx.sort((a, b) => islandNodes[b].vy - islandNodes[a].vy);
    }
    const loadN = _loadBuf.subarray(0, nodeCount);
    loadN.fill(0);
    for (let s = 0; s < nodeCount; s++) {
      const i = _sortIdx[s];
      const n = islandNodes[i];
      const tr = n.trait;
      const selfWeightN = (tr ? tr.densityKgM3 : 500) * 0.125 * GRAVITY;
      loadN[i] += selfWeightN;
      const belowIdx = keyToIdx.get(key3(n.vx, n.vy - 1, n.vz));
      if (belowIdx !== undefined && support[belowIdx] >= 0.09) {
        loadN[belowIdx] += loadN[i];
      }
    }

    // Pass 3: Collect unsupported or compressively crushed nodes into detached compound rigid body
    _detachedIndices.length = 0;
    const detachedIndices = _detachedIndices;
    const areaM2 = VOXEL_SIZE * VOXEL_SIZE; // 0.25 m²
    for (let i = 0; i < nodeCount; i++) {
      const tr = islandNodes[i].trait;
      const stressKpa = (loadN[i] / areaM2) / 1000;
      const crushed = tr ? stressKpa > tr.compressiveLimitKpa : false;
      if (support[i] < 0.09 || crushed) {
        detachedIndices.push(i);
      }
    }

    if (detachedIndices.length === 0) continue;

    // Compute true Center of Mass for the detached compound rigid body
    let totalMass = 0;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    for (const i of detachedIndices) {
      const n = islandNodes[i];
      const tr = n.trait;
      const m = (tr ? tr.densityKgM3 : 500) * 0.125;
      totalMass += m;
      sumX += (n.vx + 0.5) * VOXEL_SIZE * m;
      sumY += (n.vy + 0.5) * VOXEL_SIZE * m;
      sumZ += (n.vz + 0.5) * VOXEL_SIZE * m;
    }
    const cx = sumX / Math.max(1, totalMass);
    const cy = sumY / Math.max(1, totalMass);
    const cz = sumZ / Math.max(1, totalMass);

    const cells: CompoundVoxelCell[] = [];
    for (const i of detachedIndices) {
      const n = islandNodes[i];
      world.setBlock(n.vx, n.vy, n.vz, BLOCK_IDS.AIR, true);
      cells.push({
        rx: (n.vx + 0.5) * VOXEL_SIZE - cx,
        ry: (n.vy + 0.5) * VOXEL_SIZE - cy,
        rz: (n.vz + 0.5) * VOXEL_SIZE - cz,
        blockId: n.blockId,
      });
      fracturedVoxels++;
    }

    // Deterministic torque from collapse origin so SP, server, and clients match identically
    const baseSeed =
      (Math.round(cx * 2) * 73856093) ^
      (Math.round(cy * 2) * 19349663) ^
      (Math.round(cz * 2) * 83492791) ^
      (detachedBodies.length * 49979687);
    let maxExt = 0.25;
    for (let c = 0; c < cells.length; c++) {
      const ext = Math.abs(cells[c].ry) + VOXEL_SIZE * 0.5;
      if (ext > maxExt) maxExt = ext;
    }
    const contactOffset = Math.min(2.0, maxExt * 0.65 + 0.12);
    detachedBodies.push({
      id: nextBodyId++,
      cx,
      cy,
      cz,
      vx: deterministicFloat(baseSeed + 1) * 0.35,
      vy: -0.25,
      vz: deterministicFloat(baseSeed + 2) * 0.35,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      angVx: deterministicFloat(baseSeed + 3) * 0.7,
      angVy: deterministicFloat(baseSeed + 4) * 0.3,
      angVz: deterministicFloat(baseSeed + 5) * 0.7,
      totalMassKg: totalMass,
      cells,
      age: 0,
      impacted: false,
      contactOffset,
    });
  }

  return { detachedBodies, fracturedVoxels };
}

/**
 * Advances falling compound rigid bodies under gravity; fractures into rubble voxels on impact.
 */
export function stepDetachedBodies(
  world: HalfVoxelWorld,
  bodies: DetachedCompoundBody[],
  dt: number,
  onImpact?: (x: number, y: number, z: number, massKg: number) => void,
): void {
  for (let i = bodies.length - 1; i >= 0; i--) {
    const b = bodies[i];
    b.age += dt;
    b.vy -= GRAVITY * dt;
    b.cx += b.vx * dt;
    b.cy += b.vy * dt;
    b.cz += b.vz * dt;
    b.rotX += b.angVx * dt;
    b.rotY += b.angVy * dt;
    b.rotZ += b.angVz * dt;

    const groundY = world.getGroundHeightAt(b.cx, b.cz);
    let contactOffset = b.contactOffset;
    if (contactOffset === undefined) {
      let minExtent = 0.25;
      for (let c = 0; c < b.cells.length; c++) {
        const ext = Math.abs(b.cells[c].ry) + VOXEL_SIZE * 0.5;
        if (ext > minExtent) minExtent = ext;
      }
      contactOffset = Math.min(2.0, minExtent * 0.65 + 0.12);
      b.contactOffset = contactOffset;
    }
    if (b.cy <= groundY + contactOffset || b.age > 5.0) {
      b.impacted = true;
      onImpact?.(b.cx, groundY + 0.3, b.cz, b.totalMassKg);
      // Deposit realistic rubble debris voxels on the ground (subset so it doesn't over-stack)
      const depositCount = Math.min(8, Math.max(1, Math.ceil(b.cells.length / 4)));
      for (let d = 0; d < depositCount; d++) {
        const c = b.cells[Math.floor((d / depositCount) * b.cells.length)];
        const vx = Math.floor((b.cx + c.rx) / VOXEL_SIZE);
        const vz = Math.floor((b.cz + c.rz) / VOXEL_SIZE);
        const gy = Math.floor(world.getGroundHeightAt(b.cx + c.rx, b.cz + c.rz) / VOXEL_SIZE);
        if (world.inBounds(vx, gy, vz) && world.getBlock(vx, gy, vz) === BLOCK_IDS.AIR) {
          world.setBlock(vx, gy, vz, BLOCK_IDS.RUBBLE_DEBRIS, true);
        }
      }
      // O(1) swap-remove avoids shifting array elements every physics tick
      const last = bodies.length - 1;
      if (i !== last) bodies[i] = bodies[last];
      bodies.pop();
    }
  }
}
