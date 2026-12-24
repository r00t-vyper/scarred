/**
 * Stage 4: 3D Volumetric Density, Overhangs, Subterranean River Tunnels & Rare Tight Caves
 *
 * Converts blended macro + landform surface elevation into a true 3D scalar density
 * field `density(x, y, z)` (solid > 0, air/water <= 0).
 *
 * Supports:
 *  - Coarse cell sampling with trilinear interpolation (e.g., 4×8×4) for high throughput
 *  - Overhangs, ledges, arches & rock wall displacement weighted by `jaggedness`
 *  - Unified gorge carving AND subterranean river tunnels under mountain massifs
 *    whenever rock ceiling thickness exceeds `minTunnelCeilingThickness`
 *  - Realistic, RARE, tighter 3D cave networks (never neon soup or constant open voids),
 *    safely faded near ocean floors and thin roofs so oceans never drain
 */

import { fbm3D, simplex3D, smoothstep, warp3D } from './noise';
import type { ResolvedBiomeBlend } from './biomes';
import type { ColumnSample } from './tectonics';
import type { WorldGenConfig } from './config';

export interface DensityEvalResult {
  readonly density: number;
  readonly isRiverCarve: boolean;
  readonly isSubterraneanRiver: boolean;
  readonly isCaveCarve: boolean;
  readonly riverWaterY: number;
}

/**
 * Evaluates exact river channel carve info at `(x, z)` given the column's tectonic sample.
 */
export function evaluateRiverCarve(
  sample: ColumnSample,
  surfaceY: number,
  config: WorldGenConfig,
): {
  active: boolean;
  t: number;
  bedY: number;
  waterY: number;
  isTunnel: boolean;
  ceilingY: number;
} {
  if (sample.riverField >= config.riverWidth || sample.continentalness <= -0.06) {
    return { active: false, t: 0, bedY: 0, waterY: config.seaLevel, isTunnel: false, ceilingY: 0 };
  }
  const u = Math.max(0, 1 - sample.riverField / config.riverWidth);
  // Steepness governed by erosion: broad shallow sandy banks in plains, narrow V-gorges in peaks
  const power = 1.45 + (1 - smoothstep(-0.6, 0.5, sample.erosion)) * 1.45;
  const t = Math.pow(u, power);

  // Gently slope riverbed near sea level so rivers stay continuous & navigable
  const bedY = config.seaLevel - 4.2 * t;
  const waterY = config.seaLevel;
  const roofClearance = config.riverTunnelHeight * (0.65 + 0.35 * t);
  const ceilingY = waterY + roofClearance;
  const rockAbove = surfaceY - ceilingY;
  const isTunnel = rockAbove >= config.minTunnelCeilingThickness;

  return { active: true, t, bedY, waterY, isTunnel, ceilingY };
}

/**
 * Evaluates exact 3D scalar density at voxel `(x, y, z)`.
 * Positive = solid rock/soil; <= 0 = air/water.
 */
export function evaluateDensity3D(
  x: number,
  y: number,
  z: number,
  sample: ColumnSample,
  blend: ResolvedBiomeBlend,
  worldSeed: number,
  config: WorldGenConfig,
): DensityEvalResult {
  const targetSurfaceY = sample.macroHeight + blend.microOffset;
  let density = (targetSurfaceY - y) * sample.squashingFactor;

  // 3D warped overhang & rock-wall displacement weighted by local jaggedness
  if (sample.jaggedness > 0.01) {
    const [wx, wy, wz] = warp3D(x, y, z, worldSeed + 1201, config.overhangWarpFreq, config.overhangWarpAmp);
    const overhangNoise = fbm3D(
      wx * config.overhangFreq,
      wy * config.overhangFreq * 0.85,
      wz * config.overhangFreq,
      worldSeed + 1327,
      3,
      2.05,
      0.5,
    );
    density += overhangNoise * sample.jaggedness * 3.8;
  }

  // Optional modular biome CarvingModifier hooks blended strictly by weight
  for (const bw of blend.weights) {
    if (bw.biome.carvingModifier) {
      const modded = bw.biome.carvingModifier({
        x,
        y,
        z,
        sample,
        surfaceY: targetSurfaceY,
        biomeSeed: bw.seed,
        currentDensity: density,
      });
      density += (modded - density) * bw.weight;
    }
  }

  // Unified gorge & subterranean river tunnel carving
  let isRiverCarve = false;
  let isSubterraneanRiver = false;
  const river = evaluateRiverCarve(sample, targetSurfaceY, config);
  if (river.active) {
    if (river.isTunnel) {
      // Subterranean arched river tunnel beneath a mountain massif!
      if (y >= river.bedY && y <= river.ceilingY) {
        const archFrac = (y - river.bedY) / Math.max(1, river.ceilingY - river.bedY);
        const archProfile = Math.sin(archFrac * Math.PI);
        const carveStrength = river.t * archProfile * 6.5;
        if (carveStrength > 0.55) {
          density = Math.min(density, -carveStrength);
          isRiverCarve = true;
          isSubterraneanRiver = true;
        }
      }
    } else {
      // Open surface gorge / valley channel cutting cleanly toward river bed
      if (y >= river.bedY - 1) {
        const wallHeight = Math.max(0, y - river.bedY);
        const gorgeCut = river.t * (3.6 + wallHeight * 0.55 * (1 - smoothstep(-0.3, 0.4, sample.erosion)));
        if (y > river.bedY && gorgeCut > 0.4) {
          density -= gorgeCut * 1.45;
          isRiverCarve = true;
        }
      }
    }
  }

  // Rare, tight, realistic 3D cave networks (Cheese caverns + Noodle passages)
  // Faded near ocean floors and shallow surface roofs so oceans never drain & caves feel earned!
  let isCaveCarve = false;
  if (config.cavesEnabled && y > 3 && y < targetSurfaceY - config.caveMinRoofDepth) {
    const oceanFade = smoothstep(-0.18, 0.14, sample.continentalness);
    const roofFade = smoothstep(config.caveMinRoofDepth, config.caveMinRoofDepth + 14, targetSurfaceY - y);
    const floorFade = smoothstep(2, 9, y);
    const caveMask = oceanFade * roofFade * floorFade;

    if (caveMask > 0.12) {
      const [cwx, cwy, cwz] = warp3D(x, y, z, worldSeed + 2017, config.caveWarpFreq, config.caveWarpAmp);
      // Tight sinuous noodle passages (dual-ridge intersection = realistic winding rock tubes!)
      const nA = simplex3D(cwx * config.caveNoodleFreq, cwy * config.caveNoodleFreq * 1.25, cwz * config.caveNoodleFreq, worldSeed + 2141);
      const nB = simplex3D(cwx * config.caveNoodleFreq + 37.3, cwy * config.caveNoodleFreq * 1.25 - 19.1, cwz * config.caveNoodleFreq + 11.7, worldSeed + 2287);
      const noodleDist = Math.sqrt(nA * nA + nB * nB);
      const isNoodle = noodleDist < config.caveNoodleRadius * caveMask;

      // Rare small vaulted karst chambers deep underground (never giant cartoon cathedrals)
      const cheese = fbm3D(cwx * config.caveCheeseFreq, cwy * config.caveCheeseFreq * 1.4, cwz * config.caveCheeseFreq, worldSeed + 2411, 2);
      const isChamber = y < config.seaLevel - 8 && cheese > config.caveCheeseThreshold + (1 - caveMask) * 0.22;

      if (isNoodle || isChamber) {
        density = Math.min(density, -1.0);
        isCaveCarve = true;
      }
    }
  }

  // Smooth bottom bedrock fade-in and top world-height ceiling attenuation
  if (y < 6) {
    density += (6 - y) * 3.5;
  }
  const topFadeStart = config.maxHeight - 18;
  if (y > topFadeStart) {
    const t = smoothstep(topFadeStart, config.maxHeight - 2, y);
    density = density * (1 - t) - t * 8.0;
  }

  return {
    density,
    isRiverCarve,
    isSubterraneanRiver,
    isCaveCarve,
    riverWaterY: river.waterY,
  };
}

/**
 * Coarse cell-based density sampler with trilinear interpolation (e.g., 4×8×4 cells)
 * for high-speed lock-free chunk filling while keeping smooth rock overhangs and caves.
 */
export function sampleChunkDensityInterpolated(
  chunkOriginX: number,
  chunkOriginZ: number,
  sizeX: number,
  sizeY: number,
  sizeZ: number,
  cellXZ: number,
  cellY: number,
  sampleFn: (vx: number, vy: number, vz: number) => number,
): Float32Array {
  const gx = Math.ceil(sizeX / cellXZ) + 1;
  const gy = Math.ceil(sizeY / cellY) + 1;
  const gz = Math.ceil(sizeZ / cellXZ) + 1;
  const grid = new Float32Array(gx * gy * gz);
  const gIdx = (ix: number, iy: number, iz: number) => (iy * gz + iz) * gx + ix;

  for (let iy = 0; iy < gy; iy++) {
    const vy = Math.min(sizeY - 1, iy * cellY);
    for (let iz = 0; iz < gz; iz++) {
      const vz = chunkOriginZ + Math.min(sizeZ, iz * cellXZ);
      for (let ix = 0; ix < gx; ix++) {
        const vx = chunkOriginX + Math.min(sizeX, ix * cellXZ);
        grid[gIdx(ix, iy, iz)] = sampleFn(vx, vy, vz);
      }
    }
  }

  const out = new Float32Array(sizeX * sizeY * sizeZ);
  for (let ly = 0; ly < sizeY; ly++) {
    const fy = ly / cellY;
    const iy0 = Math.min(gy - 2, Math.floor(fy));
    const ty = fy - iy0;
    for (let lz = 0; lz < sizeZ; lz++) {
      const fz = lz / cellXZ;
      const iz0 = Math.min(gz - 2, Math.floor(fz));
      const tz = fz - iz0;
      for (let lx = 0; lx < sizeX; lx++) {
        const fx = lx / cellXZ;
        const ix0 = Math.min(gx - 2, Math.floor(fx));
        const tx = fx - ix0;

        const c000 = grid[gIdx(ix0, iy0, iz0)];
        const c100 = grid[gIdx(ix0 + 1, iy0, iz0)];
        const c010 = grid[gIdx(ix0, iy0 + 1, iz0)];
        const c110 = grid[gIdx(ix0 + 1, iy0 + 1, iz0)];
        const c001 = grid[gIdx(ix0, iy0, iz0 + 1)];
        const c101 = grid[gIdx(ix0 + 1, iy0, iz0 + 1)];
        const c011 = grid[gIdx(ix0, iy0 + 1, iz0 + 1)];
        const c111 = grid[gIdx(ix0 + 1, iy0 + 1, iz0 + 1)];

        const c00 = c000 + (c100 - c000) * tx;
        const c10 = c010 + (c110 - c010) * tx;
        const c01 = c001 + (c101 - c001) * tx;
        const c11 = c011 + (c111 - c011) * tx;
        const c0 = c00 + (c10 - c00) * ty;
        const c1 = c01 + (c11 - c01) * ty;
        out[(ly * sizeZ + lz) * sizeX + lx] = c0 + (c1 - c0) * tz;
      }
    }
  }
  return out;
}
