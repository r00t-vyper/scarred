/**
 * Sparse multi-tier LOD mip pyramid (LOD0..LOD5) with:
 * - Importance-weighted 2x2x2 downsampling:
 *     EMISSIVE > SOLID_STRUCTURAL > ROOF_TRIM > GLASS > DECOR_FOLIAGE > WATER > AIR
 * - Thin-wall / vertical-spire silhouette preservation bias
 * - Emissive max-preservation (lanterns & spire beacons stay visible at LOD4/LOD5!)
 * - Separate water occupancy channel so oceans/lakes never swallow thin piers/bridges
 * - Incremental bottom-up dirty propagation with early stop when parent mip is unchanged
 * - Far-horizon analytical fallback when finer tile is absent
 */

import {
  BLOCK_EMISSIVE,
  BLOCK_LIGHT,
  BLOCK_MAT_CLASS,
  BlockId,
  CHUNK_SIZE,
  CHUNK_VOLUME,
  LOD_COUNT,
  MaterialClass,
} from '../world-contract.ts';
import { SEA_LEVEL_Y, sampleBiome, sampleRawHeight, BiomeId } from '../world/terrainGen.ts';

/** Priority weight LUT per MaterialClass for 2x2x2 voxel reduction. */
const CLASS_PRIORITY = new Uint8Array([
  0,  // Air
  10, // Water
  20, // DecorFoliage
  32, // Glass
  48, // RoofTrim
  60, // SolidStructural
  96, // Emissive
]);

export interface MipTile {
  readonly lod: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly voxels: Uint16Array; // 32x32x32
  /** Separate water occupancy bit per voxel (0 or 1). */
  readonly waterMask: Uint8Array;
  /** Emissive max-light per voxel (0..15). */
  readonly emissiveLight: Uint8Array;
  dirty: boolean;
  version: number;
}

/** Integer-key helper for 3D chunk coordinates within a single LOD tier. */
function makeCoordKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

/** Pre-allocated scratch buffers for zero-allocation 2x2x2 reduction. */
const SCRATCH_CANDIDATES = new Uint16Array(8);
const SCRATCH_COUNTS = new Uint8Array(8);

/**
 * Downsample one 2x2x2 voxel cell into a single representative block ID,
 * water occupancy bit, and max emissive light.
 * Preserves thin spires, roofs, and emissive beacons even when 1/8 occupied!
 */
export function reduceCell2x2x2(
  b0: number, b1: number, b2: number, b3: number,
  b4: number, b5: number, b6: number, b7: number,
  outWaterEmissive: Uint8Array,
): number {
  const c = SCRATCH_CANDIDATES;
  c[0] = b0; c[1] = b1; c[2] = b2; c[3] = b3;
  c[4] = b4; c[5] = b5; c[6] = b6; c[7] = b7;

  let waterCount = 0;
  let maxEmissive = 0;
  let solidCount = 0;
  let uniqueCount = 0;
  let bestBlock = BlockId.Air;
  let bestScore = -1;

  for (let i = 0; i < 8; i++) {
    const b = c[i]!;
    if (b === BlockId.Air) continue;
    if (b === BlockId.Water) {
      waterCount++;
      continue;
    }
    solidCount++;
    const em = BLOCK_EMISSIVE[b] === 1 ? BLOCK_LIGHT[b]! : 0;
    if (em > maxEmissive) maxEmissive = em;

    // Count occurrences inside this 2x2x2 cell without allocating a Map
    let found = -1;
    for (let u = 0; u < uniqueCount; u++) {
      if (SCRATCH_CANDIDATES[u] === b) {
        found = u;
        break;
      }
    }
    if (found < 0) {
      SCRATCH_CANDIDATES[uniqueCount] = b;
      SCRATCH_COUNTS[uniqueCount] = 1;
      uniqueCount++;
    } else {
      SCRATCH_COUNTS[found] = SCRATCH_COUNTS[found]! + 1;
    }
  }

  // Score unique non-air, non-water materials
  for (let u = 0; u < uniqueCount; u++) {
    const b = SCRATCH_CANDIDATES[u]!;
    const count = SCRATCH_COUNTS[u]!;
    const mc = BLOCK_MAT_CLASS[b]!;
    let prio = CLASS_PRIORITY[mc]!;

    // Thin-wall / spire / roof / canopy preservation bias
    if (mc === MaterialClass.Emissive) {
      prio += 64; // Always preserve glowing beacon/lantern at far distance
    } else if (mc === MaterialClass.RoofTrim || mc === MaterialClass.SolidStructural) {
      prio += 18;
    } else if (mc === MaterialClass.DecorFoliage && count >= 2) {
      // Preserve forest canopies across LOD2..LOD5 without letting single stray leaves eat terrain
      prio += 14;
    }
    // Slight preference for dominant material among equal priority
    const score = prio * 16 + count * 4;
    if (score > bestScore) {
      bestScore = score;
      bestBlock = b;
    }
  }

  outWaterEmissive[0] = waterCount > 0 ? 1 : 0;
  outWaterEmissive[1] = maxEmissive;

  // If no solid/emissive/trim voxel survived, return Water when water >= 3/8, else Air
  if (solidCount === 0) {
    return waterCount >= 3 ? BlockId.Water : BlockId.Air;
  }
  return bestBlock;
}

const SCRATCH_WE = new Uint8Array(2);

/**
 * Downsample one octant (16x16x16) of a child tile into its corresponding
 * 16x16x16 octant inside the parent tile (LOD + 1).
 * Returns true if at least one voxel in the parent octant changed.
 */
export function downsampleChildOctantIntoParent(
  child: MipTile,
  parent: MipTile,
  octX: number, // 0 or 1
  octY: number, // 0 or 1
  octZ: number, // 0 or 1
): boolean {
  const cv = child.voxels;
  const pv = parent.voxels;
  const pw = parent.waterMask;
  const pe = parent.emissiveLight;
  const offX = octX * 16;
  const offY = octY * 16;
  const offZ = octZ * 16;
  let changed = false;

  for (let py = 0; py < 16; py++) {
    const cy0 = py << 1;
    const cy1 = cy0 + 1;
    const pYBase = (offY + py) * CHUNK_SIZE;
    const cY0Base = cy0 * CHUNK_SIZE;
    const cY1Base = cy1 * CHUNK_SIZE;

    for (let pz = 0; pz < 16; pz++) {
      const cz0 = pz << 1;
      const cz1 = cz0 + 1;
      const pZBase = (pYBase + offZ + pz) * CHUNK_SIZE;
      const c00 = (cY0Base + cz0) * CHUNK_SIZE;
      const c01 = (cY0Base + cz1) * CHUNK_SIZE;
      const c10 = (cY1Base + cz0) * CHUNK_SIZE;
      const c11 = (cY1Base + cz1) * CHUNK_SIZE;

      for (let px = 0; px < 16; px++) {
        const cx0 = px << 1;
        const cx1 = cx0 + 1;
        const nextBlock = reduceCell2x2x2(
          cv[c00 + cx0]!, cv[c00 + cx1]!, cv[c01 + cx0]!, cv[c01 + cx1]!,
          cv[c10 + cx0]!, cv[c10 + cx1]!, cv[c11 + cx0]!, cv[c11 + cx1]!,
          SCRATCH_WE,
        );
        const pIdx = pZBase + offX + px;
        if (pv[pIdx] !== nextBlock || pw[pIdx] !== SCRATCH_WE[0] || pe[pIdx] !== SCRATCH_WE[1]) {
          pv[pIdx] = nextBlock;
          pw[pIdx] = SCRATCH_WE[0]!;
          pe[pIdx] = SCRATCH_WE[1]!;
          changed = true;
        }
      }
    }
  }

  if (changed) {
    parent.dirty = true;
    parent.version++;
  }
  return changed;
}

/**
 * Sparse LOD0..LOD5 mip pyramid manager supporting incremental single-voxel edits
 * with bottom-up early-stop propagation.
 */
export class MipPyramid {
  private readonly tiers: Array<Map<string, MipTile>>;
  public readonly seed: number;

  constructor(seed: number) {
    this.seed = seed | 0;
    this.tiers = [];
    for (let l = 0; l < LOD_COUNT; l++) {
      this.tiers.push(new Map<string, MipTile>());
    }
  }

  getTile(lod: number, cx: number, cy: number, cz: number): MipTile | undefined {
    if (lod < 0 || lod >= LOD_COUNT) return undefined;
    return this.tiers[lod]!.get(makeCoordKey(cx, cy, cz));
  }

  getOrCreateTile(lod: number, cx: number, cy: number, cz: number): MipTile {
    const map = this.tiers[lod]!;
    const key = makeCoordKey(cx, cy, cz);
    let tile = map.get(key);
    if (!tile) {
      tile = {
        lod,
        cx,
        cy,
        cz,
        voxels: new Uint16Array(CHUNK_VOLUME),
        waterMask: new Uint8Array(CHUNK_VOLUME),
        emissiveLight: new Uint8Array(CHUNK_VOLUME),
        dirty: false,
        version: 0,
      };
      map.set(key, tile);
    }
    return tile;
  }

  /** Set a full LOD0 tile and propagate upward through LOD1..LOD5 with early stop. */
  setLod0Tile(cx: number, cy: number, cz: number, voxels: Uint16Array): number {
    const t0 = this.getOrCreateTile(0, cx, cy, cz);
    t0.voxels.set(voxels);
    for (let i = 0; i < CHUNK_VOLUME; i++) {
      const b = voxels[i]!;
      t0.waterMask[i] = b === BlockId.Water ? 1 : 0;
      t0.emissiveLight[i] = BLOCK_EMISSIVE[b] === 1 ? BLOCK_LIGHT[b]! : 0;
    }
    t0.dirty = true;
    t0.version++;
    return this.propagateUpward(cx, cy, cz);
  }

  /**
   * Apply a single LOD0 voxel edit (e.g. mining/placing/explosion) and incrementally
   * propagate only the changed cell upward through LOD1..LOD5.
   * Stops immediately as soon as a parent mip cell produces the same value!
   */
  applyWorldEdit(wx: number, wy: number, wz: number, blockId: number): number {
    const cx = wx >> 5;
    const cy = wy >> 5;
    const cz = wz >> 5;
    const lx = wx & 31;
    const ly = wy & 31;
    const lz = wz & 31;

    const t0 = this.getOrCreateTile(0, cx, cy, cz);
    const idx = (ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
    if (t0.voxels[idx] === blockId) return 0;

    t0.voxels[idx] = blockId;
    t0.waterMask[idx] = blockId === BlockId.Water ? 1 : 0;
    t0.emissiveLight[idx] = BLOCK_EMISSIVE[blockId] === 1 ? BLOCK_LIGHT[blockId]! : 0;
    t0.dirty = true;
    t0.version++;

    let levelsUpdated = 1;
    let curX = wx;
    let curY = wy;
    let curZ = wz;
    let child = t0;

    for (let lod = 1; lod < LOD_COUNT; lod++) {
      const pWx = Math.floor(curX / 2);
      const pWy = Math.floor(curY / 2);
      const pWz = Math.floor(curZ / 2);
      const pcx = pWx >> 5;
      const pcy = pWy >> 5;
      const pcz = pWz >> 5;
      const plx = pWx & 31;
      const ply = pWy & 31;
      const plz = pWz & 31;

      const parent = this.getOrCreateTile(lod, pcx, pcy, pcz);

      // Base child coordinates (even aligned inside child chunk)
      const baseX = (child.cx === pcx * 2 ? 0 : -16);
      const bx = ((plx & 15) << 1);
      const by = ((ply & 15) << 1);
      const bz = ((plz & 15) << 1);
      void baseX;
      const cv = child.voxels;
      const c00 = (by * CHUNK_SIZE + bz) * CHUNK_SIZE + bx;
      const c01 = (by * CHUNK_SIZE + (bz + 1)) * CHUNK_SIZE + bx;
      const c10 = ((by + 1) * CHUNK_SIZE + bz) * CHUNK_SIZE + bx;
      const c11 = ((by + 1) * CHUNK_SIZE + (bz + 1)) * CHUNK_SIZE + bx;

      const nextBlock = reduceCell2x2x2(
        cv[c00]!, cv[c00 + 1]!, cv[c01]!, cv[c01 + 1]!,
        cv[c10]!, cv[c10 + 1]!, cv[c11]!, cv[c11 + 1]!,
        SCRATCH_WE,
      );

      const pIdx = (ply * CHUNK_SIZE + plz) * CHUNK_SIZE + plx;
      if (
        parent.voxels[pIdx] === nextBlock &&
        parent.waterMask[pIdx] === SCRATCH_WE[0] &&
        parent.emissiveLight[pIdx] === SCRATCH_WE[1]
      ) {
        // Early stop: parent mip unchanged!
        break;
      }

      parent.voxels[pIdx] = nextBlock;
      parent.waterMask[pIdx] = SCRATCH_WE[0]!;
      parent.emissiveLight[pIdx] = SCRATCH_WE[1]!;
      parent.dirty = true;
      parent.version++;
      levelsUpdated++;

      curX = pWx;
      curY = pWy;
      curZ = pWz;
      child = parent;
    }

    return levelsUpdated;
  }

  /** Propagate a full LOD0 tile upward through all parent tiers with early stop. */
  propagateUpward(cx: number, cy: number, cz: number): number {
    let curCx = cx;
    let curCy = cy;
    let curCz = cz;
    let levels = 0;

    for (let lod = 0; lod < LOD_COUNT - 1; lod++) {
      const child = this.getTile(lod, curCx, curCy, curCz);
      if (!child) break;
      const pCx = curCx >> 1;
      const pCy = curCy >> 1;
      const pCz = curCz >> 1;
      const octX = curCx & 1;
      const octY = curCy & 1;
      const octZ = curCz & 1;
      const parent = this.getOrCreateTile(lod + 1, pCx, pCy, pCz);
      const changed = downsampleChildOctantIntoParent(child, parent, octX, octY, octZ);
      if (!changed) break;
      levels++;
      curCx = pCx;
      curCy = pCy;
      curCz = pCz;
    }
    return levels;
  }

  /** Far-horizon analytical fallback when no mip tile is resident yet. */
  sampleAnalyticalFallback(wx: number, wy: number, wz: number): number {
    const h = sampleRawHeight(this.seed, wx, wz);
    if (wy > h) return wy <= SEA_LEVEL_Y ? BlockId.Water : BlockId.Air;
    const b = sampleBiome(this.seed, wx, wz);
    if (b === BiomeId.Desert) return BlockId.Sand;
    if (b === BiomeId.Snow || h > 96) return BlockId.Snow;
    if (b === BiomeId.Mountain || h > 72) return BlockId.Stone;
    if (b === BiomeId.Coast || h < SEA_LEVEL_Y + 2) return BlockId.Sand;
    return BlockId.Grass;
  }

  getTileCount(lod: number): number {
    return lod >= 0 && lod < LOD_COUNT ? this.tiers[lod]!.size : 0;
  }
}
