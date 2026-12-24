/**
 * Unified 7-Stage Modular Geological Realism Terrain Generator
 *
 * Public entry point & pipeline facade.
 * 100% deterministic, stateless, lock-free, and biome-agnostic:
 * adding a new biome (e.g. DLC/mod pack) requires ZERO edits to core pipeline code.
 */

export * from './noise';
export * from './tectonics';
export * from './biomes';
export * from './density';
export * from './surface';
export * from './decorators';
export * from './config';
export * from './debugExport';

import {
  BiomeRegistry,
  BiomeRegistryBuilder,
  registerCoreStarterBiomes,
  resolveBlendedBiomes,
  type ResolvedBiomeBlend,
} from './biomes';
import { BALANCED_REALISTIC_CONFIG, type WorldGenConfig } from './config';
import { createDefaultDecoratorRegistry, DecoratorRegistry, evaluateDecoratorsAt } from './decorators';
import { evaluateDensity3D, type DensityEvalResult } from './density';
import { paintSurfaceVoxel, type SurfacePaintResult } from './surface';
import { sampleTectonicColumn, type ColumnSample } from './tectonics';

export interface TerrainPipeline {
  readonly worldSeed: number;
  readonly config: WorldGenConfig;
  readonly biomeRegistry: BiomeRegistry;
  readonly decoratorRegistry: DecoratorRegistry;
  sampleColumn(x: number, z: number): ColumnSample;
  sampleBlendedColumn(x: number, z: number): { sample: ColumnSample; blend: ResolvedBiomeBlend; surfaceY: number };
  evaluateDensity(x: number, y: number, z: number): DensityEvalResult;
  paintVoxel(x: number, y: number, z: number, surfaceY: number, depth: number, slope: number, curvature: number, isUnderside?: boolean, isRiverbed?: boolean): SurfacePaintResult;
  getDecoratorsAt(x: number, y: number, z: number, slope: number, curvature: number): ReturnType<typeof evaluateDecoratorsAt>;
}

/**
 * Constructs a complete immutable `TerrainPipeline` instance from config & registries.
 * Future biome packs pass an extended `BiomeRegistryBuilder` callback via `customizeBiomes`.
 */
export function createTerrainPipeline(
  worldSeed: number,
  config: WorldGenConfig = BALANCED_REALISTIC_CONFIG,
  customizeBiomes?: (builder: BiomeRegistryBuilder) => void,
  customizeDecorators?: (registry: DecoratorRegistry) => void,
): TerrainPipeline {
  const builder = registerCoreStarterBiomes(new BiomeRegistryBuilder());
  if (customizeBiomes) customizeBiomes(builder);
  const biomeRegistry = builder.build();

  const decoratorRegistry = createDefaultDecoratorRegistry();
  if (customizeDecorators) customizeDecorators(decoratorRegistry);

  const sampleColumn = (x: number, z: number): ColumnSample =>
    sampleTectonicColumn(x, z, worldSeed, config);

  const sampleBlendedColumn = (x: number, z: number) => {
    const sample = sampleColumn(x, z);
    const blend = resolveBlendedBiomes(biomeRegistry, sample, worldSeed, config.blendRadiusVoxels, sampleColumn);
    return {
      sample,
      blend,
      surfaceY: sample.macroHeight + blend.microOffset,
    };
  };

  return {
    worldSeed,
    config,
    biomeRegistry,
    decoratorRegistry,
    sampleColumn,
    sampleBlendedColumn,
    evaluateDensity: (x: number, y: number, z: number) => {
      const { sample, blend } = sampleBlendedColumn(x, z);
      return evaluateDensity3D(x, y, z, sample, blend, worldSeed, config);
    },
    paintVoxel: (
      x: number,
      y: number,
      z: number,
      surfaceY: number,
      depth: number,
      slope: number,
      curvature: number,
      isUnderside = false,
      isRiverbed = false,
    ) => {
      const { sample, blend } = sampleBlendedColumn(x, z);
      return paintSurfaceVoxel({
        x,
        y,
        z,
        surfaceY,
        depth,
        slope,
        curvature,
        isUnderside,
        isRiverbed,
        sample,
        blend,
        worldSeed,
        config,
      });
    },
    getDecoratorsAt: (x: number, y: number, z: number, slope: number, curvature: number) => {
      const { sample, blend } = sampleBlendedColumn(x, z);
      return evaluateDecoratorsAt(decoratorRegistry, worldSeed, blend, x, y, z, slope, curvature, sample);
    },
  };
}
