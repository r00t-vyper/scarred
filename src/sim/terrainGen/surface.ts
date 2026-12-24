/**
 * Stage 5: Physics-Informed Slope/Curvature Surface Painting,
 * Warped Cliff Strata, Snow Shedding, Talus Aprons & Terrain/Cave Half-Slabs.
 *
 * 100% biome-agnostic: reads strictly from the primary/blended `BiomeDefinition.palette`.
 */

import { BLOCK_IDS } from '../catalog';
import { fbm3D, smoothstep } from './noise';
import type { ResolvedBiomeBlend } from './biomes';
import type { ColumnSample } from './tectonics';
import type { WorldGenConfig } from './config';

export interface SurfacePaintInput {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** True surface elevation Y of this column. */
  readonly surfaceY: number;
  /** Depth below exposed surface in voxels (0 = topmost solid voxel). */
  readonly depth: number;
  /** Slope magnitude [0 = flat, 1+ = vertical cliff], derived from finite differences. */
  readonly slope: number;
  /** Approximate Laplacian curvature (< 0 convex ridge, > 0 concave valley/hollow). */
  readonly curvature: number;
  /** True if voxel sits directly above an air/water overhang cavity. */
  readonly isUnderside: boolean;
  /** True if voxel sits inside a river bed or shoreline zone. */
  readonly isRiverbed: boolean;
  readonly sample: ColumnSample;
  readonly blend: ResolvedBiomeBlend;
  readonly worldSeed: number;
  readonly config: WorldGenConfig;
}

export interface SurfacePaintResult {
  readonly blockId: number;
  /** Optional rock/soil half-slab variant suitable for gradual slopes & cave lips. */
  readonly slabBlockId?: number;
  readonly slabHalf?: 'bottom' | 'top';
  readonly isSnow: boolean;
  readonly isCliffExposed: boolean;
}

/**
 * Evaluates realistic warped geological rock strata band from a biome's cliffStrata list.
 */
export function sampleWarpedStrataBlock(
  x: number,
  y: number,
  z: number,
  strata: readonly number[],
  worldSeed: number,
  config: WorldGenConfig,
): number {
  if (strata.length === 0) return BLOCK_IDS.WIND_RIVER_GRANITE;
  if (strata.length === 1) return strata[0];
  const warp =
    fbm3D(
      x * config.strataWarpFreq,
      y * config.strataWarpFreq * 0.5,
      z * config.strataWarpFreq,
      worldSeed + 3313,
      2,
    ) * config.strataWarpAmp;
  const bandCoord = Math.floor((y + warp) / Math.max(1.5, config.strataBandHeight));
  const idx = ((bandCoord % strata.length) + strata.length) % strata.length;
  return strata[idx];
}

/**
 * Determines whether snow clings or sheds off a voxel given elevation, slope, and climate.
 */
export function evaluateSnowRetention(
  y: number,
  slope: number,
  sample: ColumnSample,
  snowlineOffset: number,
  config: WorldGenConfig,
): boolean {
  const effectiveSnowline = config.snowlineBase + snowlineOffset + sample.temperature * 26;
  if (y < effectiveSnowline) return false;
  // Snow clings to flats and gentle ridges, sheds aggressively on steep cliff faces
  const maxSnowSlope = 0.38 + smoothstep(effectiveSnowline, effectiveSnowline + 28, y) * 0.20;
  return slope <= maxSnowSlope;
}

/**
 * Paints a single solid voxel using physical slope, local curvature, elevation,
 * warped sedimentary/metamorphic strata, talus aprons, snow shedding & half-slabs.
 */
export function paintSurfaceVoxel(input: SurfacePaintInput): SurfacePaintResult {
  const { x, y, z, depth, slope, curvature, isUnderside, isRiverbed, sample, blend, worldSeed, config } = input;
  const palette = blend.primary.biome.palette;
  const soilDepth = palette.soilDepth ?? 3;
  const cliffThresh = palette.cliffSlopeThreshold ?? 0.52;

  // Exposed underside of overhangs/tunnels always reveals raw rock strata
  if (isUnderside) {
    const strataBlock = sampleWarpedStrataBlock(x, y, z, palette.cliffStrata, worldSeed, config);
    return {
      blockId: strataBlock,
      slabBlockId: palette.slabRock,
      slabHalf: 'top',
      isSnow: false,
      isCliffExposed: true,
    };
  }

  // Deep bedrock & mantle gradient
  if (y <= 3) {
    return { blockId: BLOCK_IDS.DEEP_BASALT, isSnow: false, isCliffExposed: true };
  }
  if (depth > soilDepth + 2) {
    const strataBlock = sampleWarpedStrataBlock(x, y, z, palette.cliffStrata, worldSeed, config);
    return { blockId: strataBlock, isSnow: false, isCliffExposed: slope >= cliffThresh };
  }

  // Underwater / shoreline / riverbed sediments
  if (isRiverbed) {
    const b = depth === 0 ? palette.riverbed : sampleWarpedStrataBlock(x, y, z, palette.cliffStrata, worldSeed, config);
    return { blockId: b, isSnow: false, isCliffExposed: false };
  }
  if (y <= config.seaLevel + 1) {
    return {
      blockId: depth === 0 ? palette.shoreline : palette.subsoil,
      isSnow: false,
      isCliffExposed: false,
    };
  }

  // Steep cliff faces expose warped sedimentary/metamorphic strata bands
  if (slope >= cliffThresh) {
    const strataBlock = sampleWarpedStrataBlock(x, y, z, palette.cliffStrata, worldSeed, config);
    return {
      blockId: strataBlock,
      isSnow: false,
      isCliffExposed: true,
    };
  }

  // Concave bases beneath cliffs gather talus / scree aprons
  const isTalusApron = slope >= cliffThresh * 0.62 && curvature > 0.08;
  if (isTalusApron) {
    const slabOk = depth === 0 && slope >= config.slabSlopeMin && slope <= config.slabSlopeMax;
    return {
      blockId: palette.talus,
      slabBlockId: slabOk ? palette.slabRock : undefined,
      slabHalf: slabOk ? 'bottom' : undefined,
      isSnow: false,
      isCliffExposed: false,
    };
  }

  // Top layer: snow shedding vs topsoil vs moderate slope rock-soil transition
  const hasSnow =
    depth === 0 &&
    evaluateSnowRetention(y, slope, sample, palette.snowlineOffset ?? 0, config);

  if (hasSnow) {
    return {
      blockId: palette.snowBlock,
      isSnow: true,
      isCliffExposed: false,
    };
  }

  if (depth === 0) {
    if (slope >= cliffThresh * 0.56) {
      const slabOk = slope >= config.slabSlopeMin && slope <= config.slabSlopeMax;
      return {
        blockId: palette.moderateSlope,
        slabBlockId: slabOk ? palette.slabRock : undefined,
        slabHalf: slabOk ? 'bottom' : undefined,
        isSnow: false,
        isCliffExposed: false,
      };
    }
    const slabOk = slope >= config.slabSlopeMin && slope <= config.slabSlopeMax && palette.slabTopsoil !== undefined;
    return {
      blockId: palette.topsoil,
      slabBlockId: slabOk ? palette.slabTopsoil : undefined,
      slabHalf: slabOk ? 'bottom' : undefined,
      isSnow: false,
      isCliffExposed: false,
    };
  }

  if (depth < soilDepth) {
    return { blockId: palette.subsoil, isSnow: false, isCliffExposed: false };
  }

  // Deeper transition band merges into warped bedrock strata
  const strataBlock = sampleWarpedStrataBlock(x, y, z, palette.cliffStrata, worldSeed, config);
  return { blockId: strataBlock, isSnow: false, isCliffExposed: false };
}
