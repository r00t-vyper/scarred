/**
 * High-performance deterministic terrain generator with:
 * - 2D column memoization in flat SoA scratch arrays (zero heap allocations)
 * - 4x4x4 3D cave/overhang density lattice + trilinear interpolation
 * - Fused TerrainPadField blending (fast short-circuit when no pads overlap)
 * - Homogeneous EmptyUniformAir / UniformSolid chunk early-out
 */

import {
  BlockId,
  CHUNK_AREA,
  CHUNK_SIZE,
  CHUNK_VOLUME,
  ChunkKind,
  TerrainAdaptation,
  WORLD_MIN_Y,
  type TerrainPadField,
} from '../world-contract.ts';
import { fbm2D, ridged2D, valueNoise2D, valueNoise3D } from '../math/rng.ts';

export const SEA_LEVEL_Y = 12;

export const enum BiomeId {
  Plains = 0,
  Forest = 1,
  Mountain = 2,
  Desert = 3,
  Snow = 4,
  Coast = 5,
}

/**
 * Thread-local pre-allocated scratch arena for terrain generation.
 * Zero allocations per chunk.
 */
export class TerrainScratch {
  /** 2D column memoized height (in world blocks) for 32x32 chunk columns. */
  public readonly heightCol = new Float32Array(CHUNK_AREA);
  /** 2D column memoized biome ID (0..5). */
  public readonly biomeCol = new Uint8Array(CHUNK_AREA);
  /** 2D column base height before pad blending (for foundation skirt checks). */
  public readonly rawHeightCol = new Float32Array(CHUNK_AREA);
  /** 3D density lattice: 9 x 9 x 9 samples (spacing = 4 blocks for 32^3 chunk). */
  public readonly densityLattice = new Float32Array(9 * 9 * 9);
  /** Fast flag indicating whether any 3D cave sample went negative. */
  public hasAnyAirInLattice = false;
  public hasAnySolidInLattice = false;
}

/** Pure deterministic biome sampler (0..5). */
export function sampleBiome(seed: number, wx: number, wz: number): number {
  const temp = fbm2D(seed + 4109, wx * 0.0011, wz * 0.0011, 2);
  const humid = fbm2D(seed + 7919, wx * 0.0013, wz * 0.0013, 2);
  const cont = fbm2D(seed + 1307, wx * 0.00055, wz * 0.00055, 3);
  if (cont < -0.26) return BiomeId.Coast;
  if (cont > 0.36) return temp < -0.05 ? BiomeId.Snow : BiomeId.Mountain;
  if (temp > 0.25 && humid < -0.05) return BiomeId.Desert;
  if (temp < -0.28) return BiomeId.Snow;
  if (humid > 0.08) return BiomeId.Forest;
  return BiomeId.Plains;
}

/** Pure deterministic raw terrain surface height (meters/blocks, Y-up). */
export function sampleRawHeight(seed: number, wx: number, wz: number): number {
  const cont = fbm2D(seed + 1307, wx * 0.00055, wz * 0.00055, 3);
  const hills = fbm2D(seed + 2503, wx * 0.0038, wz * 0.0038, 3);
  const detail = valueNoise2D(seed + 5801, wx * 0.015, wz * 0.015);
  const ridge = ridged2D(seed + 8821, wx * 0.0016, wz * 0.0016, 3);

  let h = 18.0 + cont * 28.0 + hills * 14.0 + detail * 2.5;
  // Dramatic alpine peaks when continentalness is high
  if (cont > 0.12) {
    const mask = Math.min(1.0, (cont - 0.12) * 2.4);
    h += ridge * ridge * 92.0 * mask;
  }
  // Smooth canyon carving for river valleys / coastal basins
  if (cont < -0.18) {
    const coastMask = Math.min(1.0, (-0.18 - cont) * 3.0);
    h = h * (1.0 - coastMask) + (SEA_LEVEL_Y - 12.0 + detail * 3.0) * coastMask;
  }
  return Math.max(WORLD_MIN_Y + 6, Math.min(240, h));
}

/** Fast surface + water height query for structure planner. */
export function sampleTerrainColumnInfo(
  seed: number,
  wx: number,
  wz: number,
  outHeightBiomeWater: Float32Array,
): void {
  const h = sampleRawHeight(seed, wx, wz);
  const b = sampleBiome(seed, wx, wz);
  outHeightBiomeWater[0] = h;
  outHeightBiomeWater[1] = b;
  outHeightBiomeWater[2] = h < SEA_LEVEL_Y ? 1.0 : 0.0;
}

/** Blend a column height against overlapping TerrainPadFields (allocation-free). */
function applyPadsToHeight(
  wx: number,
  wz: number,
  baseH: number,
  pads: readonly TerrainPadField[],
  padCount: number,
): number {
  let h = baseH;
  for (let i = 0; i < padCount; i++) {
    const p = pads[i]!;
    const r = p.blendRadius;
    if (wx < p.minX - r || wx > p.maxX + r || wz < p.minZ - r || wz > p.maxZ + r) {
      continue;
    }
    const dx = wx < p.minX ? p.minX - wx : wx > p.maxX ? wx - p.maxX : 0;
    const dz = wz < p.minZ ? p.minZ - wz : wz > p.maxZ ? wz - p.maxZ : 0;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist >= r) continue;
    const t = r > 0 ? Math.max(0, Math.min(1, 1.0 - dist / r)) : 1.0;
    const w = t * t * (3.0 - 2.0 * t);

    if (p.adaptation === TerrainAdaptation.BeardBox || p.adaptation === TerrainAdaptation.BeardThin) {
      const target = p.targetY - 1.0;
      const blended = baseH + (target - baseH) * w;
      if (blended > h || dist === 0) h = blended;
    } else if (p.adaptation === TerrainAdaptation.Bury) {
      if (h < p.targetY + 4.0) {
        h = Math.max(h, p.targetY + 4.0 * w);
      }
    } else if (p.adaptation === TerrainAdaptation.Encapsulate) {
      h = h + (p.targetY - h) * (w * 0.5);
    }
  }
  return h;
}

export interface TerrainFillResult {
  kind: ChunkKind;
  uniformBlockId: number;
  minHeight: number;
  maxHeight: number;
}

/**
 * Fill a 32x32x32 chunk voxel buffer at a given LOD scale (`step = 1 << lod`).
 * Returns ChunkKind for instant homogeneous skip in meshing & GPU upload.
 */
export function generateTerrainChunk(
  seed: number,
  lod: number,
  cx: number,
  cy: number,
  cz: number,
  outVoxels: Uint16Array,
  scratch: TerrainScratch,
  pads: readonly TerrainPadField[] | null,
  padCount: number,
  result: TerrainFillResult,
): void {
  const step = 1 << lod;
  const originX = cx * CHUNK_SIZE * step;
  const originY = cy * CHUNK_SIZE * step;
  const originZ = cz * CHUNK_SIZE * step;
  const maxWorldY = originY + CHUNK_SIZE * step;

  const heightCol = scratch.heightCol;
  const rawHeightCol = scratch.rawHeightCol;
  const biomeCol = scratch.biomeCol;
  const hasPads = pads !== null && padCount > 0;

  let minH = 99999.0;
  let maxH = -99999.0;

  // 1) 2D Column Memoization (1024 samples vs 32,768!)
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = originZ + lz * step;
    const rowOff = lz * CHUNK_SIZE;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = originX + lx * step;
      const rawH = sampleRawHeight(seed, wx, wz);
      const b = sampleBiome(seed, wx, wz);
      const finalH = hasPads ? applyPadsToHeight(wx, wz, rawH, pads!, padCount) : rawH;
      const idx = rowOff + lx;
      rawHeightCol[idx] = rawH;
      heightCol[idx] = finalH;
      biomeCol[idx] = b;
      if (finalH < minH) minH = finalH;
      if (finalH > maxH) maxH = finalH;
    }
  }

  result.minHeight = minH;
  result.maxHeight = maxH;

  // 2) Fast Homogeneous Air Early-Out (include +14 block headroom for tall trees on Forest/Plains columns)
  const topPossible = Math.max(maxH, SEA_LEVEL_Y);
  if (originY > topPossible + 14.0) {
    outVoxels.fill(BlockId.Air);
    result.kind = ChunkKind.EmptyUniformAir;
    result.uniformBlockId = BlockId.Air;
    return;
  }

  // 3) Check if 3D caves can exist in this chunk (only LOD0/LOD1 below surface, above bedrock)
  const wantCaves = lod <= 1 && originY < maxH - 6.0 && maxWorldY > WORLD_MIN_Y + 4;
  if (!wantCaves && maxWorldY < minH - 6.0 && originY > WORLD_MIN_Y + 3) {
    outVoxels.fill(BlockId.Stone);
    result.kind = ChunkKind.UniformSolid;
    result.uniformBlockId = BlockId.Stone;
    return;
  }

  // 4) Optional 4x4x4 lattice density sampling (9x9x9 points) for wide, smooth caves
  const lat = scratch.densityLattice;
  let anyCaveVoid = false;
  if (wantCaves) {
    for (let gz = 0; gz < 9; gz++) {
      const wz = originZ + gz * 4 * step;
      for (let gy = 0; gy < 9; gy++) {
        const wy = originY + gy * 4 * step;
        for (let gx = 0; gx < 9; gx++) {
          const wx = originX + gx * 4 * step;
          // Wide, smooth vaulted caverns (two intersecting 3D noises -> open chambers)
          const c1 = valueNoise3D(seed + 15013, wx * 0.022, wy * 0.032, wz * 0.022);
          const c2 = valueNoise3D(seed + 29017, wx * 0.018, wy * 0.026, wz * 0.018);
          const caveField = c1 * c1 + c2 * c2;
          // Keep shallow surface crust sealed unless deep enough
          const d = caveField - 0.145;
          lat[(gz * 9 + gy) * 9 + gx] = d;
          if (d < 0.0) anyCaveVoid = true;
        }
      }
    }
  }

  // 5) Fill voxel buffer with trilinear cave check + biome surface strata
  let hasAir = false;
  let hasSolid = false;
  let firstNonAir = -1;
  let allSameBlock = true;
  const doCaves = wantCaves && anyCaveVoid;

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const gz = lz >>> 2;
    const fz = (lz & 3) * 0.25;
    const zBase0 = gz * 81;
    const zBase1 = (gz + 1) * 81;
    const colRow = lz * CHUNK_SIZE;

    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const colIdx = colRow + lx;
      const surfaceH = heightCol[colIdx]!;
      const biome = biomeCol[colIdx]!;
      const gx = lx >>> 2;
      const fx = (lx & 3) * 0.25;

      // Top block by biome & elevation
      let topBlock: number = BlockId.Grass;
      let subBlock: number = BlockId.Dirt;
      if (biome === BiomeId.Desert) {
        topBlock = BlockId.Sand;
        subBlock = BlockId.Sand;
      } else if (biome === BiomeId.Snow || surfaceH > 96) {
        topBlock = BlockId.Snow;
        subBlock = surfaceH > 112 ? BlockId.Stone : BlockId.Dirt;
      } else if (biome === BiomeId.Mountain || surfaceH > 72) {
        topBlock = BlockId.Stone;
        subBlock = BlockId.Granite;
      } else if (biome === BiomeId.Coast || surfaceH < SEA_LEVEL_Y + 2) {
        topBlock = BlockId.Sand;
        subBlock = BlockId.Gravel;
      }

      for (let ly = 0; ly < CHUNK_SIZE; ly++) {
        const wy = originY + ly * step;
        const outIdx = (ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
        let bid: number = BlockId.Air;

        if (wy <= WORLD_MIN_Y + 1) {
          bid = BlockId.Bedrock;
        } else if (wy <= surfaceH) {
          const depth = surfaceH - wy;
          let carved = false;
          if (doCaves && depth > 4.0 && wy > WORLD_MIN_Y + 5) {
            const gy = ly >>> 2;
            const fy = (ly & 3) * 0.25;
            const y0 = gy * 9;
            const y1 = (gy + 1) * 9;
            const c000 = lat[zBase0 + y0 + gx]!;
            const c100 = lat[zBase0 + y0 + gx + 1]!;
            const c010 = lat[zBase0 + y1 + gx]!;
            const c110 = lat[zBase0 + y1 + gx + 1]!;
            const c001 = lat[zBase1 + y0 + gx]!;
            const c101 = lat[zBase1 + y0 + gx + 1]!;
            const c011 = lat[zBase1 + y1 + gx]!;
            const c111 = lat[zBase1 + y1 + gx + 1]!;
            const x00 = c000 + (c100 - c000) * fx;
            const x10 = c010 + (c110 - c010) * fx;
            const x01 = c001 + (c101 - c001) * fx;
            const x11 = c011 + (c111 - c011) * fx;
            const yd0 = x00 + (x10 - x00) * fy;
            const yd1 = x01 + (x11 - x01) * fy;
            if (yd0 + (yd1 - yd0) * fz < 0.0) {
              carved = true;
            }
          }
          if (carved) {
            bid = BlockId.Air;
          } else if (depth < step) {
            bid = topBlock;
          } else if (depth < 4.0 + step) {
            bid = subBlock;
          } else if (wy < -16) {
            bid = BlockId.Slate;
          } else {
            bid = BlockId.Stone;
          }
        } else if (wy <= SEA_LEVEL_Y) {
          bid = BlockId.Water;
        } else {
          bid = BlockId.Air;
        }

        outVoxels[outIdx] = bid;
        if (bid === BlockId.Air) {
          hasAir = true;
        } else {
          hasSolid = true;
          if (firstNonAir < 0) firstNonAir = bid;
          else if (bid !== firstNonAir) allSameBlock = false;
        }
      }
    }
  }

  // 6) Deterministic cross-chunk-safe procedural trees (TimberLog + Leaves)
  //    Stamps directly into LOD0..LOD2+ so distant mip pyramid retains forested hills seamlessly.
  if (maxWorldY >= minH && originY <= maxH + 14.0 && maxH > SEA_LEVEL_Y + 2.0) {
    const chunkMaxX = originX + CHUNK_SIZE * step;
    const chunkMaxZ = originZ + CHUNK_SIZE * step;
    const margin = 2 * step;
    // Grid-cell tree anchor spacing (6 blocks on LOD0, scaled smoothly on coarser LODs)
    const cellStep = Math.max(6, step * 2);
    const gxStart = Math.floor((originX - margin) / cellStep);
    const gxEnd = Math.floor((chunkMaxX + margin) / cellStep);
    const gzStart = Math.floor((originZ - margin) / cellStep);
    const gzEnd = Math.floor((chunkMaxZ + margin) / cellStep);

    for (let gz = gzStart; gz <= gzEnd; gz++) {
      for (let gx = gxStart; gx <= gxEnd; gx++) {
        // Zero-allocation integer hash for deterministic tree placement across chunk boundaries
        let h = (Math.imul(gx, 374761393) + Math.imul(gz, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
        h = (h ^ (h >>> 16)) >>> 0;

        const jx = h & 3;
        const jz = (h >>> 2) & 3;
        const tx = gx * cellStep + jx;
        const tz = gz * cellStep + jz;

        const biome = sampleBiome(seed, tx, tz);
        if (biome !== BiomeId.Forest && biome !== BiomeId.Plains) continue;
        // Dense canopy in Forest (~42%), scattered groves in Plains (~12%)
        const spawnRoll = (h >>> 8) & 255;
        if (biome === BiomeId.Forest ? spawnRoll > 108 : spawnRoll > 30) continue;

        const rawH = sampleRawHeight(seed, tx, tz);
        if (rawH < SEA_LEVEL_Y + 2.5 || rawH > 72.0) continue;

        // Skip trees on flattened structure pads
        if (hasPads) {
          let blockedByPad = false;
          for (let pIdx = 0; pIdx < padCount; pIdx++) {
            const pad = pads![pIdx]!;
            const clear = pad.blendRadius + 3;
            if (tx >= pad.minX - clear && tx <= pad.maxX + clear && tz >= pad.minZ - clear && tz <= pad.maxZ + clear) {
              blockedByPad = true;
              break;
            }
          }
          if (blockedByPad) continue;
        }

        const baseY = Math.floor(rawH) + 1;
        const trunkH = 5 + ((h >>> 16) % 5); // 5..9 blocks tall
        const crownBaseY = baseY + Math.max(2, trunkH - 3);
        const crownTopY = baseY + trunkH + 2;
        if (crownTopY < originY || baseY >= maxWorldY) continue;

        const isConifer = ((h >>> 20) & 3) !== 0;

        // Stamp trunk voxels overlapping this chunk
        if (tx >= originX && tx < chunkMaxX && tz >= originZ && tz < chunkMaxZ) {
          const lx = ((tx - originX) / step) | 0;
          const lz = ((tz - originZ) / step) | 0;
          if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
            for (let wy = baseY; wy < baseY + trunkH; wy += step) {
              if (wy < originY || wy >= maxWorldY) continue;
              const ly = ((wy - originY) / step) | 0;
              const idx = (ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
              if (outVoxels[idx] === BlockId.Air) {
                outVoxels[idx] = BlockId.TimberLog;
                hasSolid = true;
                if (firstNonAir < 0) firstNonAir = BlockId.TimberLog;
                else if (firstNonAir !== BlockId.TimberLog) allSameBlock = false;
              }
            }
          }
        }

        // Stamp canopy leaves overlapping this chunk
        for (let wy = crownBaseY; wy <= crownTopY; wy += step) {
          if (wy < originY || wy >= maxWorldY) continue;
          const ly = ((wy - originY) / step) | 0;
          const dy = wy - crownBaseY;
          const rad = isConifer
            ? (dy >= 4 ? 0 : dy >= 2 ? 1 : 2)
            : (dy >= 4 ? 1 : 2);
          for (let dz = -rad; dz <= rad; dz += step) {
            const wz = tz + dz;
            if (wz < originZ || wz >= chunkMaxZ) continue;
            const lz = ((wz - originZ) / step) | 0;
            for (let dx = -rad; dx <= rad; dx += step) {
              const wx = tx + dx;
              if (wx < originX || wx >= chunkMaxX) continue;
              if (!isConifer && Math.abs(dx) === rad && Math.abs(dz) === rad && dy >= 3) continue;
              const lx = ((wx - originX) / step) | 0;
              const idx = (ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
              if (outVoxels[idx] === BlockId.Air) {
                outVoxels[idx] = BlockId.Leaves;
                hasSolid = true;
                if (firstNonAir < 0) firstNonAir = BlockId.Leaves;
                else if (firstNonAir !== BlockId.Leaves) allSameBlock = false;
              }
            }
          }
        }
      }
    }
  }

  if (!hasSolid) {
    result.kind = ChunkKind.EmptyUniformAir;
    result.uniformBlockId = BlockId.Air;
  } else if (!hasAir && allSameBlock && firstNonAir > 0) {
    result.kind = ChunkKind.UniformSolid;
    result.uniformBlockId = firstNonAir;
  } else {
    result.kind = ChunkKind.Mixed;
    result.uniformBlockId = 0;
  }
}
