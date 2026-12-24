/**
 * Stage 3: Modular BiomeDefinition Contract, LandformRegistry, Immutable BiomeRegistry
 * & Seamless Radial Kernel Blending.
 *
 * Core generator is 100% biome-agnostic: zero hardcoded biome names or giant switches.
 * Every built-in AND future biome registers identically via `BiomeRegistryBuilder`.
 */

import { billow2D, fbm2D, hashBiomeSeed, ridgedMultifractal2D, smoothstep, warp2D } from './noise';
import type { ColumnSample } from './tectonics';
import { BLOCK_IDS } from '../catalog';

export interface ClimateRange {
  readonly min: number;
  readonly max: number;
  readonly weight?: number;
}

export interface BiomeClimateTarget {
  readonly continentalness?: ClimateRange;
  readonly erosion?: ClimateRange;
  readonly ridges?: ClimateRange;
  readonly temperature?: ClimateRange;
  readonly humidity?: ClimateRange;
  readonly elevation?: ClimateRange;
  readonly coastal?: boolean;
  readonly river?: boolean;
  readonly underground?: boolean;
  /** Higher weight boosts matching priority for niche/rare biomes. */
  readonly rarityWeight?: number;
  /** Distance falloff softness (higher = broader gradual transitions). */
  readonly softness?: number;
}

export interface LandformContext {
  readonly x: number;
  readonly z: number;
  readonly sample: ColumnSample;
  readonly biomeSeed: number;
  readonly params: Readonly<Record<string, number>>;
}

export type LandformEvaluator = (ctx: LandformContext) => number;

export interface CarvingContext {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sample: ColumnSample;
  readonly surfaceY: number;
  readonly biomeSeed: number;
  readonly currentDensity: number;
}

export type CarvingModifier = (ctx: CarvingContext) => number;

export interface SurfacePalette {
  readonly topsoil: number;
  readonly subsoil: number;
  readonly moderateSlope: number;
  readonly cliffStrata: readonly number[];
  readonly talus: number;
  readonly riverbed: number;
  readonly shoreline: number;
  readonly snowBlock: number;
  readonly slabTopsoil?: number;
  readonly slabRock?: number;
  /** Local snowline shift in voxels (negative = snowier lower down). */
  readonly snowlineOffset?: number;
  /** Depth in voxels of topsoil+subsoil on gentle slopes. */
  readonly soilDepth?: number;
  /** Steepness threshold above which grass/snow fully shed to bare cliff strata. */
  readonly cliffSlopeThreshold?: number;
}

export interface DecoratorRef {
  readonly decoratorId: string;
  readonly density: number;
  readonly minSlope?: number;
  readonly maxSlope?: number;
  readonly minAltitude?: number;
  readonly maxAltitude?: number;
  readonly minHumidity?: number;
  readonly maxCurvature?: number;
  readonly minBlendWeight?: number;
}

export interface BiomeDefinition {
  /** Stable namespaced ID (e.g., "core:alpine_peaks", "future:volcanic_caldera"). */
  readonly id: string;
  readonly displayName: string;
  readonly debugColorHex: string;
  readonly climate: BiomeClimateTarget;
  /** Reference to a registered LandformModule name (e.g., "RidgedAlpine", "TerracedMesa"). */
  readonly landformId: string;
  readonly landformParams?: Readonly<Record<string, number>>;
  readonly palette: SurfacePalette;
  /** Optional carving modifier hook name or direct function for biome-specific canyons/caves. */
  readonly carvingModifier?: CarvingModifier;
  readonly decorators: readonly DecoratorRef[];
  /** Extensible metadata tags for future water tint, fog color, audio, spawn tables, etc. */
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface BiomeWeight {
  readonly biome: BiomeDefinition;
  readonly index: number;
  readonly weight: number;
  readonly seed: number;
}

export interface ResolvedBiomeBlend {
  readonly primary: BiomeWeight;
  readonly weights: readonly BiomeWeight[];
  readonly microOffset: number;
}

/**
 * Reusable built-in LandformModule library referenced by name in `BiomeDefinition`.
 * Future packs can register custom landform functions identically via `registerLandform`.
 */
export class LandformRegistry {
  private readonly modules = new Map<string, LandformEvaluator>();

  register(id: string, fn: LandformEvaluator): this {
    this.modules.set(id, fn);
    return this;
  }

  get(id: string): LandformEvaluator {
    return this.modules.get(id) ?? this.modules.get('RollingFbm')!;
  }

  has(id: string): boolean {
    return this.modules.has(id);
  }
}

export function createDefaultLandformRegistry(): LandformRegistry {
  return new LandformRegistry()
    .register('RidgedAlpine', ({ x, z, sample, biomeSeed, params }) => {
      const freq = params.freq ?? 0.012;
      const sharp = params.sharpness ?? 2.3;
      const [wx, wz] = warp2D(x, z, biomeSeed + 17, freq * 0.45, params.warp ?? 14, 2);
      const spine = ridgedMultifractal2D(wx * freq, wz * freq, biomeSeed + 31, 4, 2.15, 0.54, sharp);
      const spurs = ridgedMultifractal2D(x * freq * 2.1, z * freq * 2.1, biomeSeed + 73, 2, 2.0, 0.5, 1.8);
      return (spine * 1.18 + spurs * 0.24 - 0.16) * sample.reliefAmplitude * (params.scale ?? 1.25);
    })
    .register('RollingFbm', ({ x, z, sample, biomeSeed, params }) => {
      const freq = params.freq ?? 0.0085;
      const n = fbm2D(x * freq, z * freq, biomeSeed + 53, 3, 2.02, 0.48);
      return n * sample.reliefAmplitude * (params.scale ?? 0.35);
    })
    .register('TerracedMesa', ({ x, z, sample, biomeSeed, params }) => {
      const freq = params.freq ?? 0.010;
      const steps = params.steps ?? 5;
      const [wx, wz] = warp2D(x, z, biomeSeed + 97, freq * 0.55, 11, 2);
      const base = Math.max(0, Math.min(1, fbm2D(wx * freq, wz * freq, biomeSeed + 113, 3) * 0.5 + 0.5));
      const scaled = base * steps;
      const idx = Math.floor(scaled);
      const frac = scaled - idx;
      // Sharp bench rises separated by crisp flat mesa caps
      const terraced = idx + smoothstep(0.18, 0.42, frac);
      return ((terraced / steps) - 0.32) * sample.reliefAmplitude * (params.scale ?? 1.05);
    })
    .register('DirectionalDunes', ({ x, z, sample, biomeSeed, params }) => {
      const freq = params.freq ?? 0.022;
      const windAngle = params.windAngle ?? 0.55;
      const ca = Math.cos(windAngle);
      const sa = Math.sin(windAngle);
      const [wx, wz] = warp2D(x, z, biomeSeed + 131, freq * 0.35, 12, 2);
      const u = (wx * ca + wz * sa) * freq;
      const v = (-wx * sa + wz * ca) * freq * 0.28;
      const crest = Math.sin(u * Math.PI * 2 + fbm2D(v, u * 0.2, biomeSeed + 157, 2) * 1.4);
      // Asymmetric slip-face shaping (gentle windward ramp, steeper leeward face)
      const dune = Math.pow(0.5 + 0.5 * crest, 1.55) - 0.38;
      return dune * sample.reliefAmplitude * (params.scale ?? 0.48);
    })
    .register('FoothillsBillow', ({ x, z, sample, biomeSeed, params }) => {
      const freq = params.freq ?? 0.011;
      const b = billow2D(x * freq, z * freq, biomeSeed + 191, 3, 2.02, 0.5);
      const r = ridgedMultifractal2D(x * freq * 0.8, z * freq * 0.8, biomeSeed + 223, 2, 2.0, 0.48, 1.6);
      return (b * 0.55 + r * 0.45 - 0.28) * sample.reliefAmplitude * (params.scale ?? 0.72);
    })
    .register('CoastalShelf', ({ x, z, sample, biomeSeed, params }) => {
      const freq = params.freq ?? 0.012;
      const shelf = fbm2D(x * freq, z * freq, biomeSeed + 263, 3);
      // Smooth sandy slope when eroded, crisp coastal cliff notch when erosion is low
      const cliffBoost = (1 - smoothstep(-0.35, 0.35, sample.erosion)) * 0.42;
      return (shelf * (0.28 + cliffBoost)) * sample.reliefAmplitude * (params.scale ?? 0.55);
    })
    .register('AbyssalFloor', ({ x, z, sample, biomeSeed, params }) => {
      const freq = params.freq ?? 0.010;
      const trench = fbm2D(x * freq, z * freq, biomeSeed + 293, 3);
      const seamount = Math.pow(Math.max(0, ridgedMultifractal2D(x * 0.008, z * 0.008, biomeSeed + 311, 2) - 0.62) / 0.38, 2);
      return (trench * 0.45 + seamount * 1.4) * sample.reliefAmplitude * (params.scale ?? 0.6);
    });
}

/**
 * Immutable thread-safe snapshot of registered biomes + landform evaluators.
 * Built once before chunk generation starts. Safe for lock-free reads.
 */
export class BiomeRegistry {
  readonly biomes: readonly BiomeDefinition[];
  readonly fallbackBiomeId: string;
  readonly landforms: LandformRegistry;
  private readonly byId = new Map<string, number>();

  constructor(
    biomes: readonly BiomeDefinition[],
    fallbackBiomeId: string,
    landforms: LandformRegistry = createDefaultLandformRegistry(),
  ) {
    this.biomes = Object.freeze([...biomes]);
    this.landforms = landforms;
    for (let i = 0; i < this.biomes.length; i++) {
      this.byId.set(this.biomes[i].id, i);
    }
    this.fallbackBiomeId = this.byId.has(fallbackBiomeId)
      ? fallbackBiomeId
      : this.biomes[0]?.id ?? 'core:rolling_plains';
  }

  getById(id: string): BiomeDefinition {
    const idx = this.byId.get(id);
    if (idx !== undefined) return this.biomes[idx];
    const fbIdx = this.byId.get(this.fallbackBiomeId);
    return this.biomes[fbIdx ?? 0];
  }

  getIndexOrFallback(id: string): number {
    return this.byId.get(id) ?? this.byId.get(this.fallbackBiomeId) ?? 0;
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }
}

export class BiomeRegistryBuilder {
  private readonly defs: BiomeDefinition[] = [];
  private readonly seenIds = new Set<string>();
  private fallbackId = 'core:rolling_plains';
  private landforms = createDefaultLandformRegistry();

  setFallbackBiome(id: string): this {
    this.fallbackId = id;
    return this;
  }

  registerLandform(id: string, fn: LandformEvaluator): this {
    this.landforms.register(id, fn);
    return this;
  }

  register(biome: BiomeDefinition): this {
    if (this.seenIds.has(biome.id)) {
      const idx = this.defs.findIndex((b) => b.id === biome.id);
      if (idx >= 0) this.defs[idx] = biome;
    } else {
      this.seenIds.add(biome.id);
      this.defs.push(biome);
    }
    return this;
  }

  build(): BiomeRegistry {
    return new BiomeRegistry(this.defs, this.fallbackId, this.landforms);
  }
}

function rangePenalty(value: number, range: ClimateRange | undefined): number {
  if (!range) return 0;
  const w = range.weight ?? 1.0;
  if (value >= range.min && value <= range.max) return 0;
  const d = value < range.min ? range.min - value : value - range.max;
  return d * d * w;
}

/**
 * Computes soft N-dimensional climate/geology membership score for a biome at `sample`.
 * Supports both target intervals and optional context flags (coastal, river).
 */
export function scoreBiomeAt(biome: BiomeDefinition, sample: ColumnSample): number {
  const c = biome.climate;
  let distSq = 0;
  distSq += rangePenalty(sample.continentalness, c.continentalness);
  distSq += rangePenalty(sample.erosion, c.erosion);
  distSq += rangePenalty(sample.ridges, c.ridges);
  distSq += rangePenalty(sample.temperature, c.temperature);
  distSq += rangePenalty(sample.humidity, c.humidity);
  distSq += rangePenalty(sample.macroHeight, c.elevation);
  if (c.coastal !== undefined && c.coastal !== sample.isCoastal) distSq += 0.35;
  if (c.river !== undefined && c.river !== sample.isRiver) distSq += 0.25;

  const softness = Math.max(0.08, c.softness ?? 0.22);
  const rarity = c.rarityWeight ?? 1.0;
  return Math.exp(-distSq / softness) * rarity;
}

const biomeSeedCache = new Map<string, number>();
function getCachedBiomeSeed(worldSeed: number, biomeId: string): number {
  const key = `${worldSeed}|${biomeId}`;
  let s = biomeSeedCache.get(key);
  if (s === undefined) {
    s = hashBiomeSeed(worldSeed, biomeId);
    if (biomeSeedCache.size > 256) biomeSeedCache.clear();
    biomeSeedCache.set(key, s);
  }
  return s;
}

/**
 * Matches Top-K dominant biomes at `sample` with normalized weights (`sum = 1.0`).
 */
export function matchBiomesForColumn(
  registry: BiomeRegistry,
  sample: ColumnSample,
  worldSeed: number,
  topK = 3,
): readonly BiomeWeight[] {
  const k = Math.max(1, topK);
  const topIdx: number[] = [];
  const topScore: number[] = [];
  const biomes = registry.biomes;
  for (let i = 0; i < biomes.length; i++) {
    const score = scoreBiomeAt(biomes[i], sample);
    if (score <= 1e-5) continue;
    let insertAt = topScore.length;
    if (insertAt < k || score > topScore[insertAt - 1]) {
      while (insertAt > 0 && score > topScore[insertAt - 1]) {
        insertAt--;
      }
      topScore.splice(insertAt, 0, score);
      topIdx.splice(insertAt, 0, i);
      if (topScore.length > k) {
        topScore.pop();
        topIdx.pop();
      }
    }
  }
  if (topIdx.length === 0) {
    const fb = registry.getById(registry.fallbackBiomeId);
    const fbIdx = registry.getIndexOrFallback(fb.id);
    return [{ biome: fb, index: fbIdx, weight: 1, seed: getCachedBiomeSeed(worldSeed, fb.id) }];
  }
  let total = 0;
  for (let i = 0; i < topScore.length; i++) total += topScore[i];
  const invTotal = 1 / total;
  const out: BiomeWeight[] = new Array(topIdx.length);
  for (let i = 0; i < topIdx.length; i++) {
    const b = biomes[topIdx[i]];
    out[i] = {
      biome: b,
      index: topIdx[i],
      weight: topScore[i] * invTotal,
      seed: getCachedBiomeSeed(worldSeed, b.id),
    };
  }
  return out;
}

const _radialOffsets: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

/**
 * Evaluates blended micro-geomorphology offset using a 5-point radial distance-weighted kernel
 * so biome edges ALWAYS form organic foothills and ramps — never vertical walls.
 */
export function resolveBlendedBiomes(
  registry: BiomeRegistry,
  sample: ColumnSample,
  worldSeed: number,
  blendRadiusVoxels: number,
  sampleMacroFn: (x: number, z: number) => ColumnSample,
): ResolvedBiomeBlend {
  const weights = matchBiomesForColumn(registry, sample, worldSeed, 3);
  const primary = weights[0];
  const r = Math.max(0, blendRadiusVoxels);

  const evalOffsetAt = (s: ColumnSample, wList: readonly BiomeWeight[]): number => {
    let off = 0;
    for (let i = 0; i < wList.length; i++) {
      const bw = wList[i];
      const evaluator = registry.landforms.get(bw.biome.landformId);
      off += evaluator({
        x: s.x,
        z: s.z,
        sample: s,
        biomeSeed: bw.seed,
        params: bw.biome.landformParams ?? {},
      }) * bw.weight;
    }
    return off;
  };

  let accum = evalOffsetAt(sample, weights) * 2.0;
  let wSum = 2.0;

  if (r >= 2) {
    for (let i = 0; i < 4; i++) {
      const ox = _radialOffsets[i][0] * r;
      const oz = _radialOffsets[i][1] * r;
      const ns = sampleMacroFn(sample.x + ox, sample.z + oz);
      const nw = matchBiomesForColumn(registry, ns, worldSeed, 2);
      accum += evalOffsetAt(ns, nw);
      wSum += 1.0;
    }
  }

  return {
    primary,
    weights,
    microOffset: accum / wSum,
  };
}

/**
 * Registers the 7 starter biomes strictly through the public modular API.
 * Zero core generator code knows these names exist.
 */
export function registerCoreStarterBiomes(builder: BiomeRegistryBuilder): BiomeRegistryBuilder {
  return builder
    .register({
      id: 'core:deep_ocean',
      displayName: 'Deep Ocean Basin',
      debugColorHex: '#1b3d6e',
      climate: {
        continentalness: { min: -1.0, max: -0.22, weight: 2.2 },
        softness: 0.14,
      },
      landformId: 'AbyssalFloor',
      landformParams: { freq: 0.010, scale: 0.65 },
      palette: {
        topsoil: BLOCK_IDS.CREEK_GRAVEL,
        subsoil: BLOCK_IDS.DEEP_BASALT,
        moderateSlope: BLOCK_IDS.CAVE_SLATE,
        cliffStrata: [BLOCK_IDS.DEEP_BASALT, BLOCK_IDS.CAVE_SLATE, BLOCK_IDS.COLUMBIA_BASALT],
        talus: BLOCK_IDS.CREEK_GRAVEL,
        riverbed: BLOCK_IDS.CREEK_GRAVEL,
        shoreline: BLOCK_IDS.WET_LIMESTONE,
        snowBlock: BLOCK_IDS.SNOW_DRIFT,
        slabRock: BLOCK_IDS.DEEP_BASALT_SLAB,
        soilDepth: 2,
      },
      decorators: [],
      metadata: { fogHex: '#1a2f4d', waterTint: '#1d4a6e' },
    })
    .register({
      id: 'core:coastal_shore',
      displayName: 'Coastal Shore & Sea Cliffs',
      debugColorHex: '#c8b88a',
      climate: {
        continentalness: { min: -0.22, max: 0.10, weight: 2.0 },
        coastal: true,
        softness: 0.16,
      },
      landformId: 'CoastalShelf',
      landformParams: { freq: 0.012, scale: 0.55 },
      palette: {
        topsoil: BLOCK_IDS.RED_DESERT_SAND,
        subsoil: BLOCK_IDS.CREEK_GRAVEL,
        moderateSlope: BLOCK_IDS.WIND_RIVER_GRANITE,
        cliffStrata: [BLOCK_IDS.CAVE_STONE, BLOCK_IDS.WIND_RIVER_GRANITE, BLOCK_IDS.WET_LIMESTONE],
        talus: BLOCK_IDS.CREEK_GRAVEL,
        riverbed: BLOCK_IDS.CREEK_GRAVEL,
        shoreline: BLOCK_IDS.RED_DESERT_SAND,
        snowBlock: BLOCK_IDS.SNOW_DRIFT,
        slabRock: BLOCK_IDS.SANDSTONE_SLAB,
        soilDepth: 3,
      },
      decorators: [{ decoratorId: 'core:shore_pebbles', density: 0.04, maxSlope: 0.35 }],
    })
    .register({
      id: 'core:rolling_plains',
      displayName: 'Rolling Frontier Plains',
      debugColorHex: '#6c8f4b',
      climate: {
        continentalness: { min: 0.05, max: 0.85, weight: 1.0 },
        erosion: { min: 0.05, max: 1.0, weight: 1.3 },
        temperature: { min: -0.4, max: 0.6, weight: 0.6 },
        humidity: { min: -0.25, max: 0.85, weight: 0.6 },
        softness: 0.24,
      },
      landformId: 'RollingFbm',
      landformParams: { freq: 0.0085, scale: 0.38 },
      palette: {
        topsoil: BLOCK_IDS.MEADOW_SOD,
        subsoil: BLOCK_IDS.HIGH_PLAINS_LOAM,
        moderateSlope: BLOCK_IDS.HIGH_PLAINS_LOAM,
        cliffStrata: [BLOCK_IDS.WET_LIMESTONE, BLOCK_IDS.CAVE_STONE, BLOCK_IDS.WIND_RIVER_GRANITE],
        talus: BLOCK_IDS.ALPINE_SCREE,
        riverbed: BLOCK_IDS.CREEK_GRAVEL,
        shoreline: BLOCK_IDS.CREEK_GRAVEL,
        snowBlock: BLOCK_IDS.SNOW_DRIFT,
        slabRock: BLOCK_IDS.WIND_RIVER_GRANITE_SLAB,
        soilDepth: 4,
      },
      decorators: [
        { decoratorId: 'core:ground_grass', density: 0.14, maxSlope: 0.32, minHumidity: -0.3 },
        { decoratorId: 'core:broadleaf_tree', density: 0.014, maxSlope: 0.26, minHumidity: 0.0 },
        { decoratorId: 'core:talus_boulder', density: 0.025, minSlope: 0.28, maxSlope: 0.68 },
      ],
    })
    .register({
      id: 'core:highland_foothills',
      displayName: 'Highland Foothills',
      debugColorHex: '#5a7852',
      climate: {
        continentalness: { min: 0.10, max: 1.0, weight: 1.0 },
        erosion: { min: -0.55, max: 0.25, weight: 1.2 },
        ridges: { min: 0.25, max: 0.78, weight: 0.9 },
        softness: 0.22,
      },
      landformId: 'FoothillsBillow',
      landformParams: { freq: 0.011, scale: 0.72 },
      palette: {
        topsoil: BLOCK_IDS.MEADOW_SOD,
        subsoil: BLOCK_IDS.HIGH_PLAINS_LOAM,
        moderateSlope: BLOCK_IDS.ALPINE_SCREE,
        cliffStrata: [BLOCK_IDS.WIND_RIVER_GRANITE, BLOCK_IDS.CAVE_SLATE, BLOCK_IDS.CAVE_STONE],
        talus: BLOCK_IDS.ALPINE_SCREE,
        riverbed: BLOCK_IDS.CREEK_GRAVEL,
        shoreline: BLOCK_IDS.CREEK_GRAVEL,
        snowBlock: BLOCK_IDS.SNOW_DRIFT,
        slabRock: BLOCK_IDS.ALPINE_SCREE_SLAB,
        soilDepth: 3,
      },
      decorators: [
        { decoratorId: 'core:alpine_conifer', density: 0.024, maxSlope: 0.42 },
        { decoratorId: 'core:fallen_log', density: 0.008, maxSlope: 0.28 },
        { decoratorId: 'core:talus_boulder', density: 0.035, minSlope: 0.25, maxSlope: 0.72 },
      ],
    })
    .register({
      id: 'core:alpine_peaks',
      displayName: 'Alpine Tectonic Peaks',
      debugColorHex: '#cfd6dc',
      climate: {
        continentalness: { min: 0.15, max: 1.0, weight: 1.0 },
        erosion: { min: -1.0, max: -0.10, weight: 1.5 },
        ridges: { min: 0.48, max: 1.0, weight: 1.6 },
        temperature: { min: -1.0, max: 0.15, weight: 1.0 },
        softness: 0.20,
      },
      landformId: 'RidgedAlpine',
      landformParams: { freq: 0.013, sharpness: 2.35, scale: 1.32 },
      palette: {
        topsoil: BLOCK_IDS.ALPINE_SCREE,
        subsoil: BLOCK_IDS.WIND_RIVER_GRANITE,
        moderateSlope: BLOCK_IDS.ALPINE_SCREE,
        cliffStrata: [BLOCK_IDS.WIND_RIVER_GRANITE, BLOCK_IDS.CAVE_SLATE, BLOCK_IDS.COLUMBIA_BASALT, BLOCK_IDS.CALCITE_BLOCK],
        talus: BLOCK_IDS.ALPINE_SCREE,
        riverbed: BLOCK_IDS.CREEK_GRAVEL,
        shoreline: BLOCK_IDS.ALPINE_SCREE,
        snowBlock: BLOCK_IDS.SNOW_DRIFT,
        slabRock: BLOCK_IDS.WIND_RIVER_GRANITE_SLAB,
        snowlineOffset: -14,
        cliffSlopeThreshold: 0.48,
        soilDepth: 1,
      },
      decorators: [
        { decoratorId: 'core:stunted_treeline_pine', density: 0.010, maxSlope: 0.35, maxAltitude: 175 },
        { decoratorId: 'core:talus_boulder', density: 0.045, minSlope: 0.22, maxSlope: 0.72 },
      ],
    })
    .register({
      id: 'core:mesa_badlands',
      displayName: 'Mesa Badlands',
      debugColorHex: '#b86842',
      climate: {
        continentalness: { min: 0.08, max: 1.0, weight: 0.9 },
        temperature: { min: 0.22, max: 1.0, weight: 1.4 },
        humidity: { min: -0.75, max: 0.05, weight: 1.2 },
        erosion: { min: -0.35, max: 0.65, weight: 0.8 },
        softness: 0.19,
      },
      landformId: 'TerracedMesa',
      landformParams: { freq: 0.010, steps: 5, scale: 1.08 },
      palette: {
        topsoil: BLOCK_IDS.RED_DESERT_SANDSTONE,
        subsoil: BLOCK_IDS.RED_DESERT_SANDSTONE,
        moderateSlope: BLOCK_IDS.ALPINE_SCREE,
        cliffStrata: [
          BLOCK_IDS.RED_DESERT_SANDSTONE,
          BLOCK_IDS.CALCITE_BLOCK,
          BLOCK_IDS.POWDER_RIVER_SCORIA,
          BLOCK_IDS.RED_DESERT_SANDSTONE,
          BLOCK_IDS.CAVE_STONE,
        ],
        talus: BLOCK_IDS.RED_DESERT_SAND,
        riverbed: BLOCK_IDS.CREEK_GRAVEL,
        shoreline: BLOCK_IDS.RED_DESERT_SAND,
        snowBlock: BLOCK_IDS.SNOW_DRIFT,
        slabRock: BLOCK_IDS.SANDSTONE_SLAB,
        snowlineOffset: 30,
        soilDepth: 2,
      },
      decorators: [
        { decoratorId: 'core:talus_boulder', density: 0.032, minSlope: 0.25, maxSlope: 0.70 },
        { decoratorId: 'core:desert_shrub', density: 0.03, maxSlope: 0.30 },
      ],
    })
    .register({
      id: 'core:desert_erg',
      displayName: 'Desert Erg Dunes',
      debugColorHex: '#d4b475',
      climate: {
        continentalness: { min: 0.04, max: 1.0, weight: 0.9 },
        temperature: { min: 0.32, max: 1.0, weight: 1.4 },
        humidity: { min: -1.0, max: -0.20, weight: 1.5 },
        erosion: { min: 0.05, max: 1.0, weight: 0.9 },
        softness: 0.20,
      },
      landformId: 'DirectionalDunes',
      landformParams: { freq: 0.022, windAngle: 0.58, scale: 0.52 },
      palette: {
        topsoil: BLOCK_IDS.RED_DESERT_SAND,
        subsoil: BLOCK_IDS.RED_DESERT_SANDSTONE,
        moderateSlope: BLOCK_IDS.RED_DESERT_SANDSTONE,
        cliffStrata: [BLOCK_IDS.RED_DESERT_SANDSTONE, BLOCK_IDS.CALCITE_BLOCK, BLOCK_IDS.CAVE_STONE],
        talus: BLOCK_IDS.RED_DESERT_SAND,
        riverbed: BLOCK_IDS.RED_DESERT_SAND,
        shoreline: BLOCK_IDS.RED_DESERT_SAND,
        snowBlock: BLOCK_IDS.SNOW_DRIFT,
        slabRock: BLOCK_IDS.SANDSTONE_SLAB,
        snowlineOffset: 42,
        soilDepth: 4,
      },
      decorators: [{ decoratorId: 'core:desert_shrub', density: 0.018, maxSlope: 0.26 }],
    });
}
