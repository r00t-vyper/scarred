/**
 * Coarse superchunk (256x256) region site planner with bounded LRU cache.
 *
 * Guarantees:
 * - Pure deterministic planning from (seed, regionX, regionZ) — zero dependence
 *   on player arrival direction or chunk load order.
 * - Multi-point terrain/slope/water/biome suitability probing.
 * - O(1) spatial skip when a chunk AABB does not overlap any structure.
 */

import {
  REGION_SHIFT,
  REGION_SIZE,
  type StructureDef,
  type StructureInstance,
  type TerrainPadField,
} from '../world-contract.ts';
import { deriveStructureId, hash2, hashToUnit } from '../math/rng.ts';
import { SEA_LEVEL_Y, sampleBiome, sampleRawHeight } from './terrainGen.ts';
import { JigsawArena, solveJigsawStructure } from './jigsawSolver.ts';

export class RegionStructureCache {
  private readonly seed: number;
  private readonly defs: readonly StructureDef[];
  private readonly maxRadiusM: number;
  private readonly maxCachedRegions: number;
  private readonly lru = new Map<string, StructureInstance[]>();
  private readonly arena = new JigsawArena();
  public cacheHits = 0;
  public cacheMisses = 0;

  constructor(seed: number, defs: readonly StructureDef[], maxCachedRegions = 128) {
    this.seed = seed | 0;
    this.defs = defs;
    this.maxCachedRegions = maxCachedRegions;
    let maxR = 32;
    for (let i = 0; i < defs.length; i++) {
      if (defs[i]!.maxRadiusM > maxR) maxR = defs[i]!.maxRadiusM;
    }
    this.maxRadiusM = maxR;
  }

  getHitRatePct(): number {
    const total = this.cacheHits + this.cacheMisses;
    return total > 0 ? (this.cacheHits * 100) / total : 100;
  }

  private regionKey(rx: number, rz: number): string {
    return `${rx},${rz}`;
  }

  /** Retrieve (or deterministically compute + LRU cache) all structures rooted in region (rx, rz). */
  getRegion(rx: number, rz: number): readonly StructureInstance[] {
    const key = this.regionKey(rx, rz);
    const hit = this.lru.get(key);
    if (hit !== undefined) {
      this.cacheHits++;
      // Refresh LRU position
      this.lru.delete(key);
      this.lru.set(key, hit);
      return hit;
    }

    this.cacheMisses++;
    const list = this.planRegion(rx, rz);
    this.lru.set(key, list);
    if (this.lru.size > this.maxCachedRegions) {
      const oldest = this.lru.keys().next().value;
      if (oldest !== undefined) this.lru.delete(oldest);
    }
    return list;
  }

  /** Deterministic site selection & terrain suitability probing for one 256x256 superchunk. */
  private planRegion(rx: number, rz: number): StructureInstance[] {
    const out: StructureInstance[] = [];
    const baseX = rx << REGION_SHIFT;
    const baseZ = rz << REGION_SHIFT;

    const h = hash2(this.seed + 0x3f2a1, rx, rz);
    // Reserve ~10% of regions as quiet wilderness
    if (hashToUnit(h) < 0.08) return out;

    // Candidate site jitter inside inner safe margin so centers stay evenly spaced
    const siteX = baseX + 48 + (h % (REGION_SIZE - 96));
    const siteZ = baseZ + 48 + ((h >>> 8) % (REGION_SIZE - 96));
    const centerH = sampleRawHeight(this.seed, siteX, siteZ);
    const centerBiome = sampleBiome(this.seed, siteX, siteZ);
    const isWater = centerH < SEA_LEVEL_Y;

    // Multi-point slope probe (5-point cross at +-12m)
    const hN = sampleRawHeight(this.seed, siteX, siteZ - 12);
    const hS = sampleRawHeight(this.seed, siteX, siteZ + 12);
    const hE = sampleRawHeight(this.seed, siteX + 12, siteZ);
    const hW = sampleRawHeight(this.seed, siteX - 12, siteZ);
    const minH = Math.min(centerH, hN, hS, hE, hW);
    const maxH = Math.max(centerH, hN, hS, hE, hW);
    const slope = maxH - minH;

    // Filter eligible templates
    let totalWeight = 0;
    const eligible: StructureDef[] = [];
    for (let i = 0; i < this.defs.length; i++) {
      const d = this.defs[i]!;
      if (d.requireWater && !isWater) continue;
      if (!d.allowWater && isWater) continue;
      if (slope > d.maxSlopeY) continue;
      if (d.allowedBiomes.length > 0 && !d.allowedBiomes.includes(centerBiome)) continue;
      eligible.push(d);
      totalWeight += d.weight;
    }

    // Fallback: guarantee rich landmark variety using any matching water rule if slope probe was steep
    if (eligible.length === 0) {
      for (let i = 0; i < this.defs.length; i++) {
        const d = this.defs[i]!;
        if (d.archetype === 'cliffside_bridge_or_viaduct' || d.archetype === 'vertical_spire_or_sanctum') {
          eligible.push(d);
          totalWeight += d.weight;
        }
      }
    }
    if (eligible.length === 0 || totalWeight <= 0) return out;

    let pick = ((h >>> 16) % Math.max(1, totalWeight | 0));
    let chosen: StructureDef = eligible[0]!;
    for (let i = 0; i < eligible.length; i++) {
      pick -= eligible[i]!.weight;
      if (pick < 0) {
        chosen = eligible[i]!;
        break;
      }
    }

    const structureId = deriveStructureId(this.seed, rx, rz, 1);
    const anchorY = Math.round(centerH);
    const inst = solveJigsawStructure(
      structureId,
      chosen,
      rx,
      rz,
      siteX,
      anchorY,
      siteZ,
      this.arena,
    );
    out.push(inst);
    return out;
  }

  /**
   * Collect all StructureInstances overlapping the given world-space AABB.
   * Uses `maxRadiusM` halo margin so mega-structures (>4x4 chunks) never clip.
   * Writes into caller-supplied array (cleared via length = 0) for minimal GC.
   */
  queryOverlapping(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    outInstances: StructureInstance[],
    outPads: TerrainPadField[],
  ): void {
    outInstances.length = 0;
    outPads.length = 0;

    const rMinX = (minX - this.maxRadiusM) >> REGION_SHIFT;
    const rMaxX = (maxX + this.maxRadiusM) >> REGION_SHIFT;
    const rMinZ = (minZ - this.maxRadiusM) >> REGION_SHIFT;
    const rMaxZ = (maxZ + this.maxRadiusM) >> REGION_SHIFT;

    for (let rz = rMinZ; rz <= rMaxZ; rz++) {
      for (let rx = rMinX; rx <= rMaxX; rx++) {
        const list = this.getRegion(rx, rz);
        for (let i = 0; i < list.length; i++) {
          const s = list[i]!;
          if (
            s.maxX + 12 < minX ||
            s.minX - 12 > maxX ||
            s.maxZ + 12 < minZ ||
            s.minZ - 12 > maxZ
          ) {
            continue;
          }
          // Collect pads overlapping horizontally even if Y is slightly offset
          for (let pi = 0; pi < s.pads.length; pi++) {
            const p = s.pads[pi]!;
            const padR = p.blendRadius;
            if (
              p.maxX + padR >= minX &&
              p.minX - padR <= maxX &&
              p.maxZ + padR >= minZ &&
              p.minZ - padR <= maxZ
            ) {
              outPads.push(p);
            }
          }
          if (s.maxY >= minY - 4 && s.minY <= maxY + 32) {
            outInstances.push(s);
          }
        }
      }
    }
  }
}
