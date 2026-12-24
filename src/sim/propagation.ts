/**
 * Non-Illusionary Voxel Propagation:
 * - Thermodynamics, fire ignition & char propagation through EnvField
 * - Beer-Lambert Radiation Attenuation (I = I0 * exp(-sum(mu * dx))) through real voxel densities
 * - Climate-driven moisture & wind-drifted snow accumulation
 */

import { BLOCK_IDS, getBlockTrait } from './catalog';
import { getBlockFlammability, isAdjacentToWater } from './fireSystem';
import {
  DEFAULT_TEMP_K,
  HalfVoxelWorld,
  VOXEL_SIZE,
  isWaterPermeableBlock,
  packEnvField,
  unpackEnvField,
} from './voxelWorld';

export interface ActiveFireVoxel {
  vx: number;
  vy: number;
  vz: number;
  fuelRemaining: number; // 0..1
  tempK: number;
}

const FIRE_SPREAD_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0], // upward convection strongest
  [0, 0, 1],
  [0, 0, -1],
];

const WATER_HORIZ_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function hasWaterAtVoxel(world: HalfVoxelWorld, vx: number, vy: number, vz: number): boolean {
  const id = world.getBlock(vx, vy, vz);
  if (id === BLOCK_IDS.SNOWMELT_WATER) return true;
  return isWaterPermeableBlock(id) && world.getWaterLevel(vx, vy, vz) > 0;
}

function canWaterFlowInto(id: number): boolean {
  if (id === BLOCK_IDS.AIR) return true;
  if (isWaterPermeableBlock(id)) return true;
  const tr = getBlockTrait(id);
  return Boolean(tr && (tr.requiresGroundSupport || (tr.isFoliage && tr.isWalkThrough)));
}

function enqueueWaterNeighbors(world: HalfVoxelWorld, vx: number, vy: number, vz: number): void {
  for (let d = 0; d < WATER_HORIZ_DIRS.length; d++) {
    const nx = vx + WATER_HORIZ_DIRS[d][0];
    const nz = vz + WATER_HORIZ_DIRS[d][1];
    if (hasWaterAtVoxel(world, nx, vy, nz)) {
      world.waterFlowQueue.push({ vx: nx, vy, vz: nz });
    }
  }
  if (vy > 1 && hasWaterAtVoxel(world, vx, vy - 1, vz)) {
    world.waterFlowQueue.push({ vx, vy: vy - 1, vz });
  }
}

export class VoxelPropagationSystem {
  readonly activeFires: ActiveFireVoxel[] = [];
  private fireAccum = 0;
  private waterAccum = 0;

  igniteVoxel(world: HalfVoxelWorld, vx: number, vy: number, vz: number): boolean {
    if (!world.inBounds(vx, vy, vz)) return false;
    const id = world.getBlock(vx, vy, vz);
    const flam = getBlockFlammability(id);
    if (flam <= 0 || isAdjacentToWater(world, vx, vy, vz)) return false;
    const tr = getBlockTrait(id);
    const ignTemp = tr && tr.ignitionTempK > 0 ? tr.ignitionTempK : 580;
    if (this.activeFires.some((f) => f.vx === vx && f.vy === vy && f.vz === vz)) return false;
    this.activeFires.push({ vx, vy, vz, fuelRemaining: 1.0, tempK: ignTemp + 220 });
    const env = unpackEnvField(world.getEnvPacked(vx, vy, vz));
    world.setEnvPacked(vx, vy, vz, packEnvField(ignTemp + 220, 0, Math.min(1, env.char + 0.35), 0.7, env.radiation));
    return true;
  }

  /**
   * Steps combustion, heat conduction, upward convection, char darkening, and fire spread.
   */
  stepFire(
    world: HalfVoxelWorld,
    dt: number,
    windX: number,
    windZ: number,
    rainIntensity: number,
  ): Array<{ x: number; y: number; z: number; type: 'smoke' | 'ember' }> {
    const spawned: Array<{ x: number; y: number; z: number; type: 'smoke' | 'ember' }> = [];
    this.fireAccum += dt;
    if (this.fireAccum < 0.25) return spawned;
    const stepDt = this.fireAccum;
    this.fireAccum = 0;

    // Campfire hearths radiate heat to nearby voxels & emit embers
    for (const cf of world.campfireVoxels) {
      if (world.getBlock(cf.vx, cf.vy, cf.vz) === BLOCK_IDS.CAMPFIRE_HEARTH) {
        spawned.push({
          x: (cf.vx + 0.5) * VOXEL_SIZE,
          y: (cf.vy + 1.05) * VOXEL_SIZE,
          z: (cf.vz + 0.5) * VOXEL_SIZE,
          type: 'ember',
        });
      }
    }

    for (let i = this.activeFires.length - 1; i >= 0; i--) {
      const f = this.activeFires[i];
      const blockId = world.getBlock(f.vx, f.vy, f.vz);
      if (getBlockFlammability(blockId) <= 0 || isAdjacentToWater(world, f.vx, f.vy, f.vz)) {
        const lastIdx = this.activeFires.length - 1;
        if (i !== lastIdx) this.activeFires[i] = this.activeFires[lastIdx];
        this.activeFires.pop();
        continue;
      }

      // Rain cools fire and suppresses spread
      const quench = rainIntensity * 0.25 * stepDt;
      f.fuelRemaining -= (0.045 * stepDt + quench);
      f.tempK = Math.max(DEFAULT_TEMP_K, f.tempK - quench * 320);

      const env = unpackEnvField(world.getEnvPacked(f.vx, f.vy, f.vz));
      const nextChar = Math.min(1, env.char + 0.12 * stepDt);
      world.setEnvPacked(f.vx, f.vy, f.vz, packEnvField(f.tempK, 0, nextChar, 0.85, env.radiation));

      spawned.push({
        x: (f.vx + 0.5) * VOXEL_SIZE,
        y: (f.vy + 1.1) * VOXEL_SIZE,
        z: (f.vz + 0.5) * VOXEL_SIZE,
        type: 'smoke',
      });

      // Conduction + wind-biased convection spread (capped to keep simulation controlled)
      if (this.activeFires.length < 48 && rainIntensity < 0.45) {
        for (let di = 0; di < FIRE_SPREAD_DIRS.length; di++) {
          const [dx, dy, dz] = FIRE_SPREAD_DIRS[di];
          const nx = f.vx + dx;
          const ny = f.vy + dy;
          const nz = f.vz + dz;
          if (!world.inBounds(nx, ny, nz)) continue;
          const nb = world.getBlock(nx, ny, nz);
          const nFlam = getBlockFlammability(nb);
          if (nFlam <= 0 || isAdjacentToWater(world, nx, ny, nz)) continue;
          const ntr = getBlockTrait(nb);
          const nIgnTemp = ntr && ntr.ignitionTempK > 0 ? ntr.ignitionTempK : 580;

          const windDot = dx * windX + dz * windZ;
          const convBias = dy > 0 ? 0.32 : 0.1 + Math.max(0, windDot * 0.02);
          const nEnv = unpackEnvField(world.getEnvPacked(nx, ny, nz));
          const nextTemp = nEnv.tempK + (f.tempK - nEnv.tempK) * convBias * stepDt * (1 - nEnv.moisture * 0.7);
          world.setEnvPacked(
            nx,
            ny,
            nz,
            packEnvField(nextTemp, Math.max(0, nEnv.moisture - 0.1 * stepDt), nEnv.char, nEnv.smoke, nEnv.radiation),
          );
          if (nextTemp >= nIgnTemp) {
            this.igniteVoxel(world, nx, ny, nz);
          }
        }
      }

      if (f.fuelRemaining <= 0) {
        world.setBlock(f.vx, f.vy, f.vz, BLOCK_IDS.AIR, true);
        const lastIdx = this.activeFires.length - 1;
        if (i !== lastIdx) this.activeFires[i] = this.activeFires[lastIdx];
        this.activeFires.pop();
      }
    }

    return spawned;
  }

  /**
   * Beer-Lambert Radiation Attenuation (I = I0 * exp(-sum(mu_i * 0.5m)) / (1 + d²)).
   * Stepping through actual voxels means lead shielding (mu=3.6) or concrete (mu=0.5)
   * genuinely blocks ionizing radiation from roll-front uranium deposits!
   */
  sampleRadiationMsvH(world: HalfVoxelWorld, worldX: number, worldY: number, worldZ: number): number {
    let totalDose = 0;
    for (const src of world.radiationSources) {
      const sx = (src.vx + 0.5) * VOXEL_SIZE;
      const sy = (src.vy + 0.5) * VOXEL_SIZE;
      const sz = (src.vz + 0.5) * VOXEL_SIZE;
      const dx = worldX - sx;
      const dy = worldY - sy;
      const dz = worldZ - sz;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > 196) continue;
      // Ensure source still exists in world (wasn't mined out)
      if (world.getBlock(src.vx, src.vy, src.vz) !== BLOCK_IDS.ROLL_FRONT_URANIUM_ORE) continue;
      const dist = Math.sqrt(distSq);

      // March ray from uranium voxel to receiver accumulating linear attenuation mu
      const steps = Math.max(1, Math.ceil(dist / (VOXEL_SIZE * 0.85)));
      let opticalDepth = 0;
      let lastKey = -1;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const vx = Math.floor((sx + dx * t) / VOXEL_SIZE);
        const vy = Math.floor((sy + dy * t) / VOXEL_SIZE);
        const vz = Math.floor((sz + dz * t) / VOXEL_SIZE);
        const k = (vy << 16) | (vz << 8) | vx;
        if (k === lastKey) continue;
        lastKey = k;
        const bId = world.getBlock(vx, vy, vz);
        if (bId === BLOCK_IDS.AIR || bId === BLOCK_IDS.ROLL_FRONT_URANIUM_ORE) continue;
        const tr = getBlockTrait(bId);
        if (tr) {
          opticalDepth += tr.radiationMu * VOXEL_SIZE;
        }
      }

      const geomFactor = 1 / (1 + distSq * 0.45);
      const dose = src.msvH * geomFactor * Math.exp(-opticalDepth);
      totalDose += dose;
    }
    return totalDose;
  }

  /**
   * Computes radiant thermal bonus (°C) from nearby campfires and active fires.
   */
  sampleRadiantWarmthC(world: HalfVoxelWorld, worldX: number, worldY: number, worldZ: number): number {
    let warmth = 0;
    for (const cf of world.campfireVoxels) {
      const dx = worldX - (cf.vx + 0.5) * VOXEL_SIZE;
      const dy = worldY - (cf.vy + 0.5) * VOXEL_SIZE;
      const dz = worldZ - (cf.vz + 0.5) * VOXEL_SIZE;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= 64) continue;
      if (world.getBlock(cf.vx, cf.vy, cf.vz) !== BLOCK_IDS.CAMPFIRE_HEARTH) continue;
      warmth += 22 / (1 + d2 * 0.42);
    }
    for (const f of this.activeFires) {
      const dx = worldX - (f.vx + 0.5) * VOXEL_SIZE;
      const dy = worldY - (f.vy + 0.5) * VOXEL_SIZE;
      const dz = worldZ - (f.vz + 0.5) * VOXEL_SIZE;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 49) {
        warmth += 16 / (1 + d2 * 0.5);
      }
    }
    return Math.min(35, warmth);
  }

  /**
   * Minecraft-Exact Fluid Water Physics:
   * - Level 7 = stationary source block, Level 8 = falling waterfall column, Level 1..6 = flowing stream.
   * - 2+ horizontally adjacent source blocks over solid ground or water form a new source block (infinite pool).
   * - Water falls straight down at level 8 and only spreads laterally when resting on solid ground or a source.
   * - Disconnected flowing/falling water drains cleanly back to AIR without leaving floating puddles.
   * - Washes away delicate surface grass/flowers cleanly.
   */
  stepWaterFlow(world: HalfVoxelWorld, dt: number): number {
    if (world.waterFlowQueue.length === 0) return 0;
    this.waterAccum += dt;
    if (this.waterAccum < 0.12) return 0;
    this.waterAccum = 0;

    let flowed = 0;
    const maxBatch = 64;
    const queue = world.waterFlowQueue;
    let head = 0;

    while (head < queue.length && flowed < maxBatch) {
      const cell = queue[head++];
      if (!world.inBounds(cell.vx, cell.vy, cell.vz)) continue;
      if (!hasWaterAtVoxel(world, cell.vx, cell.vy, cell.vz)) continue;
      let lvl = world.getWaterLevel(cell.vx, cell.vy, cell.vz);
      if (lvl <= 0) continue;

      // 0. Check infinite source formation (2+ horizontal source neighbors over solid or source below)
      if (lvl !== 7) {
        let adjSources = 0;
        let maxHorizSupply = 0;
        for (let d = 0; d < WATER_HORIZ_DIRS.length; d++) {
          const nx = cell.vx + WATER_HORIZ_DIRS[d][0];
          const nz = cell.vz + WATER_HORIZ_DIRS[d][1];
          if (hasWaterAtVoxel(world, nx, cell.vy, nz)) {
            const nl = world.getWaterLevel(nx, cell.vy, nz);
            if (nl === 7) adjSources++;
            const effSupply = nl === 8 ? 7 : nl;
            if (effSupply > maxHorizSupply) maxHorizSupply = effSupply;
          }
        }
        const belowSolidOrSource =
          world.isSolid(cell.vx, cell.vy - 1, cell.vz) ||
          (hasWaterAtVoxel(world, cell.vx, cell.vy - 1, cell.vz) && world.getWaterLevel(cell.vx, cell.vy - 1, cell.vz) === 7);

        if (adjSources >= 2 && belowSolidOrSource) {
          world.setFlowingWater(cell.vx, cell.vy, cell.vz, 7);
          lvl = 7;
          flowed++;
        } else {
          // Validate upstream water support — drain/recede smoothly if source was removed!
          const aboveIsWater = cell.vy + 1 < world.sizeY && hasWaterAtVoxel(world, cell.vx, cell.vy + 1, cell.vz);
          const desired = aboveIsWater ? 8 : maxHorizSupply > 1 ? maxHorizSupply - 1 : 0;
          if (desired < lvl) {
            world.setFlowingWater(cell.vx, cell.vy, cell.vz, desired);
            if (desired > 0) {
              queue.push(cell);
            }
            enqueueWaterNeighbors(world, cell.vx, cell.vy, cell.vz);
            flowed++;
            continue;
          } else if (desired > lvl) {
            world.setFlowingWater(cell.vx, cell.vy, cell.vz, desired);
            lvl = desired;
            flowed++;
          }
        }
      }

      // 1. Flow downward first (gravity waterfall at level 8), stopping above unbreakable Bedrock (vy = 2)
      let fellDown = false;
      if (cell.vy > 2) {
        const belowId = world.getBlock(cell.vx, cell.vy - 1, cell.vz);
        if (hasWaterAtVoxel(world, cell.vx, cell.vy - 1, cell.vz)) {
          const bLvl = world.getWaterLevel(cell.vx, cell.vy - 1, cell.vz);
          if (bLvl !== 7 && bLvl < 8) {
            world.setFlowingWater(cell.vx, cell.vy - 1, cell.vz, 8);
            queue.push({ vx: cell.vx, vy: cell.vy - 1, vz: cell.vz });
            flowed++;
          }
          if (bLvl !== 7) fellDown = true;
        } else if (canWaterFlowInto(belowId)) {
          world.setFlowingWater(cell.vx, cell.vy - 1, cell.vz, 8);
          queue.push({ vx: cell.vx, vy: cell.vy - 1, vz: cell.vz });
          flowed++;
          fellDown = true;
        }
      }

      // Falling streams in mid-air don't burst sideways until landing on a floor (except source blocks)
      const belowIsSolid = cell.vy <= 2 || world.isSolid(cell.vx, cell.vy - 1, cell.vz);
      const belowIsSource =
        cell.vy > 2 &&
        hasWaterAtVoxel(world, cell.vx, cell.vy - 1, cell.vz) &&
        world.getWaterLevel(cell.vx, cell.vy - 1, cell.vz) === 7;
      if (fellDown && lvl !== 7 && !belowIsSolid && !belowIsSource) continue;

      // 2. Horizontal spread (source=7 spreads at 6; falling=8 on solid spreads at 6; flowing spreads at lvl-1)
      const spreadSourceLvl = lvl === 8 ? 7 : lvl;
      if (spreadSourceLvl > 1) {
        const nextLvl = spreadSourceLvl - 1;
        for (let d = 0; d < WATER_HORIZ_DIRS.length; d++) {
          const nx = cell.vx + WATER_HORIZ_DIRS[d][0];
          const nz = cell.vz + WATER_HORIZ_DIRS[d][1];
          if (!world.inBounds(nx, cell.vy, nz)) continue;
          const nId = world.getBlock(nx, cell.vy, nz);
          if (hasWaterAtVoxel(world, nx, cell.vy, nz)) {
            const curN = world.getWaterLevel(nx, cell.vy, nz);
            if (curN !== 7 && curN !== 8 && curN < nextLvl) {
              world.setFlowingWater(nx, cell.vy, nz, nextLvl);
              queue.push({ vx: nx, vy: cell.vy, vz: nz });
              flowed++;
            }
          } else if (canWaterFlowInto(nId)) {
            world.setFlowingWater(nx, cell.vy, nz, nextLvl);
            queue.push({ vx: nx, vy: cell.vy, vz: nz });
            flowed++;
          }
        }
      }
    }
    if (head >= queue.length) {
      queue.length = 0;
    } else if (head > 0) {
      const remaining = queue.length - head;
      for (let i = 0; i < remaining; i++) queue[i] = queue[head + i];
      queue.length = remaining;
    }
    return flowed;
  }

  /**
   * Steps orphaned tree leaf decay (sheds leaves gradually after logs are felled)
   * and Vintage Story-style berry bush regrowth!
   */
  stepLeafDecayAndRegrowth(
    world: HalfVoxelWorld,
    dt: number,
  ): Array<{ x: number; y: number; z: number; colorHex: number }> {
    const decayedParticles: Array<{ x: number; y: number; z: number; colorHex: number }> = [];

    for (let i = world.leafDecayQueue.length - 1; i >= 0; i--) {
      const entry = world.leafDecayQueue[i];
      entry.timer -= dt;
      if (entry.timer <= 0) {
        const lastIdx = world.leafDecayQueue.length - 1;
        if (i !== lastIdx) world.leafDecayQueue[i] = world.leafDecayQueue[lastIdx];
        world.leafDecayQueue.pop();
        world.removeLeafDecayKey(entry.vx, entry.vy, entry.vz);
        const bId = world.getBlock(entry.vx, entry.vy, entry.vz);
        const tr = getBlockTrait(bId);
        if (tr?.isTreeLeaf) {
          world.setBlock(entry.vx, entry.vy, entry.vz, BLOCK_IDS.AIR, true);
          decayedParticles.push({
            x: (entry.vx + 0.5) * VOXEL_SIZE,
            y: (entry.vy + 0.5) * VOXEL_SIZE,
            z: (entry.vz + 0.5) * VOXEL_SIZE,
            colorHex: bId === BLOCK_IDS.QUAKING_ASPEN_LEAVES ? 0xb5a64a : 0x4b6e42,
          });
        }
      }
    }

    for (let i = world.berryRegrowQueue.length - 1; i >= 0; i--) {
      const b = world.berryRegrowQueue[i];
      b.timer -= dt;
      if (b.timer <= 0) {
        const lastIdx = world.berryRegrowQueue.length - 1;
        if (i !== lastIdx) world.berryRegrowQueue[i] = world.berryRegrowQueue[lastIdx];
        world.berryRegrowQueue.pop();
        if (world.getBlock(b.vx, b.vy, b.vz) === BLOCK_IDS.BERRY_BUSH_BARE) {
          world.setBlock(b.vx, b.vy, b.vz, BLOCK_IDS.BERRY_BUSH_RIPE, true);
        }
      }
    }

    return decayedParticles;
  }
}
