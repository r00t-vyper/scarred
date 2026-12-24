/**
 * Infinite Unlimited Multi-Biome Procedural Frontier World Generator
 *
 * - 100% UNLIMITED streaming X/Z coordinates (-∞ to +∞), 32m vertical relief (64 half-voxels).
 * - Domain-warped FBM topography: rolling sage valleys, meandering snowmelt rivers,
 *   terraced Red Desert sandstone mesas, dense conifer slopes, and alpine granite ridges.
 * - Deterministic Infinite Macro-Grid Landmarks (every 112m × 112m sector generates unique
 *   grounded Watch Towers, Frontier Towns, Timber Ranches, Red Barn Farms, Ranger Cabins,
 *   or Badlands Uranium Mines with zero floating/hanging blocks!).
 * - Framed 2-voxel-wide Double Doors, stained/clear glass windows, 4 specialized crafting
 *   workbenches, and readable nailed wall notes/posters/paintings.
 * - On-demand streaming via `world.ensureColumn(cx, cz)` + dynamic POI & wall decal callbacks.
 */

import { BLOCK_IDS, getBlockTrait } from './catalog';
import { CAVE_BIOME_PALETTES, evaluateCaveColumn, resolveCaveRockSlab } from './caveOverhaul';
import {
  BALANCED_REALISTIC_CONFIG,
  createTerrainPipeline,
  type TerrainPipeline,
} from './terrainGen';
import { sealDoorTopGaps } from './doorMetrics';
import {
  WorldContainer,
  WorldPropPlacement,
  clearDoorApproach,
  makeContainer,
  makeProp,
  resetPrefabIds,
  stampBackyardShed,
} from './prefabs';
import { isVehiclePoseClearOfBuildings } from './truckSpawner';
import {
  StructureContext,
  stampCampsite,
  stampGrainSilo,
  stampPlaneCrashSite,
  stampRoadsideAmbulance,
  stampSuburbNeighborhood,
  stampTrailerPark,
  stampUraniumSludgeCave,
  stampVaultBunker,
  stampWeedFarm,
  stampWeatherStation,
  stampOutfitterLodge,
  stampMineAdit,
  stampPrairieChapel,
  stampRaiderCamp,
  stampWeighStation,
} from './structures';
import {
  computeFarmSideFlip,
  getRegionalTheme,
  isBridgeAllowedAt,
  sampleRoadAt,
  stampProceduralFarm,
  stampProceduralTown,
} from './americanBuildings';
import { TOWN_HALF_SPAN_X, TOWN_HALF_SPAN_Z, type TownMetadata } from './townLayout';
export { isBridgeAllowedAt, sampleRoadAt };
import {
  CHUNKS_Y,
  DEFAULT_TEMP_K,
  HalfVoxelWorld,
  SUBCHUNK_SIZE,
  VOXEL_SIZE,
  WORLD_VY,
  packEnvField,
} from './voxelWorld';
import {
  EXPANSION_BIOME_REGISTRY,
  EXPANSION_ITEM_REGISTRY,
  type ExpansionBiomeId,
} from './ironAshfallRegistry';
import {
  FIREARM_DISPLAY_LABELS,
  WorldLootItem,
  createWorldLootItem,
  rollExpansionLootForContainer,
} from './worldLoot';

export type WeatherPreset =
  | 'clear'
  | 'sunny'
  | 'cloudy'
  | 'rain'
  | 'thunder'
  | 'dawn'
  | 'noon'
  | 'fog'
  | 'chinook'
  | 'squall'
  | 'blizzard'
  | 'night'
  | 'full_moon';

export type PureWeatherPreset = 'clear' | 'sunny' | 'cloudy' | 'rain' | 'thunder' | 'fog' | 'chinook' | 'squall' | 'blizzard';
export type TimeOfDayPreset = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk' | 'night' | 'full_moon';
export type StartingWeatherChoice = 'random' | PureWeatherPreset;
export type StartingTimeChoice = 'random' | TimeOfDayPreset;
export type StartingBiomeChoice = 'random' | BiomeId;

export const PURE_WEATHER_PRESETS: readonly PureWeatherPreset[] = [
  'clear',
  'sunny',
  'cloudy',
  'rain',
  'thunder',
  'fog',
  'chinook',
  'squall',
  'blizzard',
];

export const TIME_OF_DAY_PRESETS: readonly TimeOfDayPreset[] = [
  'dawn',
  'morning',
  'noon',
  'afternoon',
  'dusk',
  'night',
  'full_moon',
];

export const ALL_BIOME_IDS: readonly BiomeId[] = [
  'conifer_forest',
  'sage_plains',
  'river_meadow',
  'red_badlands',
  'alpine_ridge',
  'frontier_town',
  'scorched_timber_burn',
  'alkali_salt_flats',
  'peat_bog_mire',
  'alpine_talus_ridge',
  'ashfall_exclusion_zone',
  'flooded_quarry_flats',
];

export function resolveStartingBiome(choice: StartingBiomeChoice | string | undefined, rng = Math.random): BiomeId {
  if (!choice || choice === 'random') {
    return ALL_BIOME_IDS[Math.floor(rng() * ALL_BIOME_IDS.length) % ALL_BIOME_IDS.length];
  }
  return (ALL_BIOME_IDS.includes(choice as BiomeId) ? choice : 'sage_plains') as BiomeId;
}

export function resolveStartingWeather(
  choice: StartingWeatherChoice | WeatherPreset | string | undefined,
  rng = Math.random,
): WeatherPreset {
  if (choice === 'random') {
    return PURE_WEATHER_PRESETS[Math.floor(rng() * PURE_WEATHER_PRESETS.length) % PURE_WEATHER_PRESETS.length];
  }
  if (!choice) return 'sunny';
  return choice as WeatherPreset;
}

export function resolveStartingTime(
  choice: StartingTimeChoice | string | undefined,
  rng = Math.random,
): TimeOfDayPreset {
  if (!choice || choice === 'random') {
    return TIME_OF_DAY_PRESETS[Math.floor(rng() * TIME_OF_DAY_PRESETS.length) % TIME_OF_DAY_PRESETS.length];
  }
  return (TIME_OF_DAY_PRESETS.includes(choice as TimeOfDayPreset) ? choice : 'afternoon') as TimeOfDayPreset;
}

export function timeOfDayPresetToHours(preset: TimeOfDayPreset): { hours: number; dayCount?: number } {
  switch (preset) {
    case 'dawn': return { hours: 6.2 };
    case 'morning': return { hours: 9.0 };
    case 'noon': return { hours: 12.6 };
    case 'afternoon': return { hours: 15.0 };
    case 'dusk': return { hours: 19.2 };
    case 'night': return { hours: 22.8 };
    case 'full_moon': return { hours: 23.4, dayCount: 4 };
  }
}

export function applyTimeOfDayPreset(climate: ClimateState, preset: TimeOfDayPreset): void {
  const res = timeOfDayPresetToHours(preset);
  climate.timeOfDayHours = res.hours;
  if (res.dayCount !== undefined) climate.dayCount = res.dayCount;
}

export type BiomeId =
  | 'conifer_forest'
  | 'sage_plains'
  | 'river_meadow'
  | 'red_badlands'
  | 'alpine_ridge'
  | 'frontier_town'
  | ExpansionBiomeId;

export const BIOME_LABELS: Record<BiomeId, string> = {
  conifer_forest: 'Timberline Conifer Forest',
  sage_plains: 'Sagebrush High Plains',
  river_meadow: 'Snowmelt River Meadow',
  red_badlands: 'Red Mesa Badlands',
  alpine_ridge: 'Alpine Ridge',
  frontier_town: 'Frontier Town',
  scorched_timber_burn: EXPANSION_BIOME_REGISTRY.scorched_timber_burn.name,
  alkali_salt_flats: EXPANSION_BIOME_REGISTRY.alkali_salt_flats.name,
  peat_bog_mire: EXPANSION_BIOME_REGISTRY.peat_bog_mire.name,
  alpine_talus_ridge: EXPANSION_BIOME_REGISTRY.alpine_talus_ridge.name,
  ashfall_exclusion_zone: EXPANSION_BIOME_REGISTRY.ashfall_exclusion_zone.name,
  flooded_quarry_flats: EXPANSION_BIOME_REGISTRY.flooded_quarry_flats.name,
};

export interface ClimateState {
  preset: WeatherPreset;
  timeOfDayHours: number; // 0..24
  dayCount: number; // 1-indexed survival day (drives 8-phase moon cycle!)
  ambientTempC: number;
  windSpeedMs: number;
  windDirRad: number;
  windX: number;
  windZ: number;
  rainIntensity: number; // 0..1
  snowIntensity: number; // 0..1
  visibilityM: number;
  surfaceWetness: number; // 0..1
  surfaceSnowDust: number; // 0..1
  weatherHoldTimer?: number; // seconds until next dynamic weather roll
  targetRain?: number;
  targetSnow?: number;
  targetWindMs?: number;
  targetVisibilityM?: number;
  targetTempC?: number;
}

export interface WorldPoiMetadata {
  name: string;
  x: number;
  y: number;
  z: number;
  role: string;
  kind:
    | 'ranch'
    | 'watchtower'
    | 'town'
    | 'mine'
    | 'farm'
    | 'checkpoint'
    | 'crash'
    | 'weed_farm'
    | 'campsite'
    | 'silo'
    | 'trailer_park'
    | 'suburb'
    | 'vault'
    | 'raider_camp'
    | 'ambulance';
}

export interface WallDecalPlacement {
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  kind: 'note' | 'poster' | 'painting' | 'map' | 'warning';
  title: string;
  body: string;
}

export interface GeneratedWyomingWorld {
  seed: number;
  world: HalfVoxelWorld;
  spawn: { x: number; y: number; z: number; yaw: number };
  crashBeacon: { x: number; y: number; z: number };
  pois: WorldPoiMetadata[];
  wallDecals: WallDecalPlacement[];
  worldLoot: WorldLootItem[];
  containers: WorldContainer[];
  props: WorldPropPlacement[];
  raiderCamps: Array<{ x: number; y: number; z: number; label: string }>;
  suburbZones: Array<{ x: number; y: number; z: number }>;
  ghoulCaves: Array<{ x: number; y: number; z: number }>;
  towns: TownMetadata[];
  climate: ClimateState;
  /** Samples deterministic terrain surface height (in half-voxels) at ANY (vx, vz) in the infinite world */
  sampleTerrainHeightVy: (vx: number, vz: number) => number;
  /** Samples deterministic biome at ANY (vx, vz) in the infinite world */
  sampleBiome: (vx: number, vz: number) => BiomeId;
  /** Streams chunks around (worldX, worldZ) prioritized along optional look direction (lookDirX, lookDirZ) */
  streamAround: (
    worldX: number,
    worldZ: number,
    loadRadiusChunks: number,
    unloadRadiusChunks: number,
    maxColsPerTick?: number,
    lookDirX?: number,
    lookDirZ?: number,
  ) => {
    generatedCols: number;
    newWallDecals: WallDecalPlacement[];
    newLoot: WorldLootItem[];
    newContainers: WorldContainer[];
    newProps: WorldPropPlacement[];
    newTowns: TownMetadata[];
    evictedChunkKeys: number[];
  };
}

export const WATER_LEVEL_VY = 96; // 48.0m sea/river plane (48m deep diggable underground + 80m alpine peaks & sky!)
const MACRO_CELL_VX = 256; // 128m × 128m vast frontier landmark grid cells

// Fast deterministic integer hash (works cleanly for negative & positive coords!)
export function hashInt(x: number, z: number, seed: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hashInt(xi, zi, seed);
  const b = hashInt(xi + 1, zi, seed);
  const c = hashInt(xi, zi + 1, seed);
  const d = hashInt(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += smoothNoise(x * freq, z * freq, seed + i * 131) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function ridgedNoise2D(x: number, z: number, seed: number): number {
  const n = fbm2D(x, z, seed, 3);
  return 1 - Math.abs(n * 2 - 1);
}

// Active world seed for stateless helper `getBiomeAt(vx, vz)`
let activeWorldSeed = 430720;

export function createInitialClimate(preset: WeatherPreset = 'sunny'): ClimateState {
  const state: ClimateState = {
    preset,
    timeOfDayHours: 13.8, // Bright vibrant sunny day on start!
    dayCount: preset === 'full_moon' ? 4 : 1,
    ambientTempC: 21.0,
    windSpeedMs: 3.2,
    windDirRad: 0.42,
    windX: 2.9,
    windZ: 1.3,
    rainIntensity: 0,
    snowIntensity: 0,
    visibilityM: 480,
    surfaceWetness: 0.0,
    surfaceSnowDust: 0.0,
  };
  applyWeatherPreset(state, preset, true);
  return state;
}

export function applyWeatherPreset(
  climate: ClimateState,
  preset: WeatherPreset,
  immediate = false,
  preserveTime = false,
): void {
  climate.preset = preset;
  let targetRain = 0;
  let targetSnow = 0;
  let targetWindMs = 4.6;
  let targetVis = 240;
  let targetTemp = 15.5;
  if (preset === 'clear') {
    if (!preserveTime) climate.timeOfDayHours = 14.5;
    targetTemp = 15.5;
    targetWindMs = 4.6;
    targetRain = 0;
    targetSnow = 0;
    targetVis = 195;
    if (immediate) {
      climate.surfaceWetness = 0.04;
      climate.surfaceSnowDust = 0;
    }
  } else if (preset === 'sunny') {
    if (!preserveTime) climate.timeOfDayHours = 13.8;
    targetTemp = 21.0;
    targetWindMs = 3.2;
    targetRain = 0;
    targetSnow = 0;
    targetVis = 480;
    if (immediate) {
      climate.surfaceWetness = 0.0;
      climate.surfaceSnowDust = 0;
    }
  } else if (preset === 'cloudy') {
    if (!preserveTime) climate.timeOfDayHours = 14.0;
    targetTemp = 11.5;
    targetWindMs = 6.2;
    targetRain = 0;
    targetSnow = 0;
    targetVis = 185;
    if (immediate) {
      climate.surfaceWetness = 0.14;
      climate.surfaceSnowDust = 0;
    }
  } else if (preset === 'rain') {
    if (!preserveTime) climate.timeOfDayHours = 14.8;
    targetTemp = 7.5;
    targetWindMs = 8.4;
    targetRain = 0.72;
    targetSnow = 0;
    targetVis = 112;
    if (immediate) {
      climate.surfaceWetness = 0.88;
      climate.surfaceSnowDust = 0;
    }
  } else if (preset === 'thunder') {
    if (!preserveTime) climate.timeOfDayHours = 15.6;
    targetTemp = 5.5;
    targetWindMs = 15.2;
    targetRain = 1.0;
    targetSnow = 0;
    targetVis = 78;
    if (immediate) {
      climate.surfaceWetness = 0.98;
      climate.surfaceSnowDust = 0;
    }
  } else if (preset === 'dawn') {
    if (!preserveTime) climate.timeOfDayHours = 6.2;
    targetTemp = 3.5;
    targetWindMs = 3.8;
    targetRain = 0;
    targetSnow = 0;
    targetVis = 165;
    if (immediate) {
      climate.surfaceWetness = 0.12;
      climate.surfaceSnowDust = 0.04;
    }
  } else if (preset === 'noon') {
    if (!preserveTime) climate.timeOfDayHours = 12.6;
    targetTemp = 17.5;
    targetWindMs = 4.2;
    targetRain = 0;
    targetSnow = 0;
    targetVis = 240;
    if (immediate) {
      climate.surfaceWetness = 0.02;
      climate.surfaceSnowDust = 0;
    }
  } else if (preset === 'fog') {
    if (!preserveTime) climate.timeOfDayHours = 7.4;
    targetTemp = 5.0;
    targetWindMs = 2.4;
    targetRain = 0.08;
    targetSnow = 0;
    targetVis = 62;
    if (immediate) {
      climate.surfaceWetness = 0.34;
      climate.surfaceSnowDust = 0;
    }
  } else if (preset === 'chinook') {
    if (!preserveTime) climate.timeOfDayHours = 15.2;
    targetTemp = 8.5;
    targetWindMs = 15.8;
    targetRain = 0.06;
    targetSnow = 0;
    targetVis = 150;
    if (immediate) {
      climate.surfaceWetness = 0.14;
      climate.surfaceSnowDust = 0.02;
    }
  } else if (preset === 'squall') {
    if (!preserveTime) climate.timeOfDayHours = 14.2;
    targetTemp = 4.5;
    targetWindMs = 11.4;
    targetRain = 0.88;
    targetSnow = 0;
    targetVis = 90;
    if (immediate) {
      climate.surfaceWetness = 0.86;
      climate.surfaceSnowDust = 0;
    }
  } else if (preset === 'blizzard') {
    if (!preserveTime) climate.timeOfDayHours = 13.5;
    targetTemp = -14.5;
    targetWindMs = 19.6;
    targetRain = 0;
    targetSnow = 0.96;
    targetVis = 58;
    if (immediate) {
      climate.surfaceWetness = 0.25;
      climate.surfaceSnowDust = 0.88;
    }
  } else if (preset === 'night') {
    if (!preserveTime) climate.timeOfDayHours = 22.8;
    targetTemp = -1.5;
    targetWindMs = 4.2;
    targetRain = 0;
    targetSnow = 0;
    targetVis = 115;
    if (immediate) {
      climate.surfaceWetness = 0.08;
      climate.surfaceSnowDust = 0.04;
    }
  } else if (preset === 'full_moon') {
    if (!preserveTime) {
      climate.timeOfDayHours = 23.4;
      climate.dayCount = 4; // Index 4 = Full Moon in 8-phase cycle!
    }
    targetTemp = -3.0;
    targetWindMs = 5.6;
    targetRain = 0;
    targetSnow = 0;
    targetVis = 145;
    if (immediate) {
      climate.surfaceWetness = 0.08;
      climate.surfaceSnowDust = 0.06;
    }
  }
  climate.targetRain = targetRain;
  climate.targetSnow = targetSnow;
  climate.targetWindMs = targetWindMs;
  climate.targetVisibilityM = targetVis;
  climate.targetTempC = targetTemp;
  if (immediate) {
    climate.ambientTempC = targetTemp;
    climate.windSpeedMs = targetWindMs;
    climate.rainIntensity = targetRain;
    climate.snowIntensity = targetSnow;
    climate.visibilityM = targetVis;
  }
  climate.weatherHoldTimer =
    preset === 'rain' || preset === 'thunder' || preset === 'squall'
      ? 240 + Math.random() * 190
      : 220 + Math.random() * 200;
  climate.windX = Math.cos(climate.windDirRad) * climate.windSpeedMs;
  climate.windZ = Math.sin(climate.windDirRad) * climate.windSpeedMs;
}

/**
 * Realistic frontier weather odds: mostly sunny/clear/cloudy (~76%),
 * with occasional windy chinook, fog, rain, squall, thunder, and blizzard.
 */
export function pickNextWeatherPreset(roll: number): PureWeatherPreset {
  const r = Math.max(0, Math.min(0.999999, roll));
  if (r < 0.28) return 'sunny';
  if (r < 0.56) return 'clear';
  if (r < 0.76) return 'cloudy';
  if (r < 0.84) return 'chinook';
  if (r < 0.89) return 'fog';
  if (r < 0.945) return 'rain';
  if (r < 0.97) return 'squall';
  if (r < 0.988) return 'thunder';
  return 'blizzard';
}

export function stepClimate(climate: ClimateState, dt: number): void {
  const prevHour = climate.timeOfDayHours;
  // ~100 real-world minutes per full 24h Frontier day/night cycle (3x longer atmospheric pacing)
  climate.timeOfDayHours = (climate.timeOfDayHours + dt * 0.004) % 24;
  if (climate.timeOfDayHours < prevHour) {
    climate.dayCount += 1;
  }

  // Dynamic weather evolution: periodically roll a new weather state without touching time of day
  if (climate.weatherHoldTimer === undefined) {
    climate.weatherHoldTimer = 220 + Math.random() * 180;
  }
  climate.weatherHoldTimer -= dt;
  if (climate.weatherHoldTimer <= 0) {
    const nextWeather = pickNextWeatherPreset(Math.random());
    applyWeatherPreset(climate, nextWeather, false, true);
    climate.weatherHoldTimer =
      nextWeather === 'rain' || nextWeather === 'thunder' || nextWeather === 'squall'
        ? 240 + Math.random() * 190
        : 220 + Math.random() * 200;
  }

  // Smoothly fade active weather parameters in & out (gradual rain build-up and calm fade-out)
  const lerpK = Math.min(1, dt * 0.06);
  const rainLerpK = Math.min(1, dt * 0.028);
  if (climate.targetRain !== undefined) climate.rainIntensity += (climate.targetRain - climate.rainIntensity) * rainLerpK;
  if (climate.targetSnow !== undefined) climate.snowIntensity += (climate.targetSnow - climate.snowIntensity) * lerpK;
  if (climate.targetWindMs !== undefined) climate.windSpeedMs += (climate.targetWindMs - climate.windSpeedMs) * lerpK;
  if (climate.targetVisibilityM !== undefined) climate.visibilityM += (climate.targetVisibilityM - climate.visibilityM) * lerpK;
  if (climate.targetTempC !== undefined) climate.ambientTempC += (climate.targetTempC - climate.ambientTempC) * lerpK;

  // Organic slow wind gust with natural calm lulls (replaces linear oscillation)
  const windTimeSec = (climate.dayCount * 86400 + climate.timeOfDayHours * 3600) * 0.01;
  const gustEnv = sampleWindGustEnvelope(windTimeSec, DEFAULT_BIOME_WIND_PROFILE);
  const dirDrift = Math.sin(windTimeSec * 0.14) * 0.22 + Math.sin(windTimeSec * 0.061 + 1.4) * 0.14;
  const effWind = Math.max(0.45, climate.windSpeedMs * (0.48 + 0.68 * gustEnv));
  climate.windX = Math.cos(climate.windDirRad + dirDrift) * effWind;
  climate.windZ = Math.sin(climate.windDirRad + dirDrift) * effWind;

  const targetWet = climate.rainIntensity > 0.08 ? 0.92 : climate.snowIntensity > 0.1 ? 0.25 : 0;
  const wetRate = targetWet > climate.surfaceWetness ? 0.045 : 0.014;
  climate.surfaceWetness += (targetWet - climate.surfaceWetness) * Math.min(1, dt * wetRate);

  const targetSnow = climate.snowIntensity > 0.1 ? 0.9 : climate.ambientTempC < -2 ? 0.45 : 0;
  climate.surfaceSnowDust += (targetSnow - climate.surfaceSnowDust) * Math.min(1, dt * 0.06);
}

export interface BiomeWindProfile {
  /** Baseline wind speed multiplier for foliage/water modulation. */
  speedScale: number;
  /** Gust envelope cycle rate (lower = slower rolling gusts). */
  gustRate: number;
  /** Calm lull factor (0..1): higher means longer calm pauses between gusts. */
  lullStrength: number;
  /** Subtle wave/foliage amplitude scalar. */
  swayAmp: number;
  /** Ambient wave chop scalar on water surfaces. */
  waterChop: number;
  /** Dominant direction bias in radians. */
  dirBiasRad: number;
  /** Soft fog density hint for smooth biome blending. */
  fogDensityScale: number;
}

export const DEFAULT_BIOME_WIND_PROFILE: BiomeWindProfile = {
  speedScale: 0.72,
  gustRate: 0.36,
  lullStrength: 0.52,
  swayAmp: 0.045,
  waterChop: 0.65,
  dirBiasRad: 0.35,
  fogDensityScale: 1.0,
};

export const BIOME_WIND_PROFILES: Record<BiomeId, BiomeWindProfile> = {
  conifer_forest: { speedScale: 0.52, gustRate: 0.26, lullStrength: 0.66, swayAmp: 0.036, waterChop: 0.48, dirBiasRad: 0.55, fogDensityScale: 1.08 },
  sage_plains: { speedScale: 0.92, gustRate: 0.38, lullStrength: 0.46, swayAmp: 0.055, waterChop: 0.78, dirBiasRad: 0.25, fogDensityScale: 0.92 },
  river_meadow: { speedScale: 0.68, gustRate: 0.30, lullStrength: 0.58, swayAmp: 0.044, waterChop: 0.66, dirBiasRad: 0.15, fogDensityScale: 1.08 },
  red_badlands: { speedScale: 0.96, gustRate: 0.42, lullStrength: 0.48, swayAmp: 0.048, waterChop: 0.74, dirBiasRad: 1.15, fogDensityScale: 0.90 },
  alpine_ridge: { speedScale: 1.25, gustRate: 0.50, lullStrength: 0.32, swayAmp: 0.066, waterChop: 0.94, dirBiasRad: -0.50, fogDensityScale: 1.14 },
  frontier_town: { speedScale: 0.64, gustRate: 0.32, lullStrength: 0.56, swayAmp: 0.040, waterChop: 0.54, dirBiasRad: 0.30, fogDensityScale: 0.96 },
  scorched_timber_burn: { speedScale: 0.78, gustRate: 0.32, lullStrength: 0.58, swayAmp: 0.040, waterChop: 0.52, dirBiasRad: -0.95, fogDensityScale: 1.28 },
  alkali_salt_flats: { speedScale: 1.12, gustRate: 0.44, lullStrength: 0.40, swayAmp: 0.050, waterChop: 0.86, dirBiasRad: 1.32, fogDensityScale: 0.92 },
  peat_bog_mire: { speedScale: 0.46, gustRate: 0.22, lullStrength: 0.72, swayAmp: 0.034, waterChop: 0.36, dirBiasRad: 0.80, fogDensityScale: 1.35 },
  alpine_talus_ridge: { speedScale: 1.30, gustRate: 0.52, lullStrength: 0.30, swayAmp: 0.070, waterChop: 0.88, dirBiasRad: -0.65, fogDensityScale: 1.20 },
  ashfall_exclusion_zone: { speedScale: 0.84, gustRate: 0.34, lullStrength: 0.54, swayAmp: 0.042, waterChop: 0.58, dirBiasRad: -1.10, fogDensityScale: 1.48 },
  flooded_quarry_flats: { speedScale: 0.74, gustRate: 0.31, lullStrength: 0.52, swayAmp: 0.042, waterChop: 0.72, dirBiasRad: 0.05, fogDensityScale: 1.12 },
};

export function getBiomeWindProfile(biomeId: BiomeId): BiomeWindProfile {
  return BIOME_WIND_PROFILES[biomeId] ?? DEFAULT_BIOME_WIND_PROFILE;
}

/**
 * Produces a realistic organic wind gust envelope in [0.06, 1.0]:
 * drops smoothly into a calm pause ("wind off for a sec") then swells back on.
 */
export function sampleWindGustEnvelope(timeSec: number, profile: BiomeWindProfile = DEFAULT_BIOME_WIND_PROFILE): number {
  const t = timeSec * profile.gustRate;
  // Multi-harmonic non-linear wave so gusts never look periodic or mechanical
  const raw =
    Math.sin(t * 0.73) * 0.48 +
    Math.sin(t * 1.41 + 1.7) * 0.34 +
    Math.sin(t * 2.57 + 4.1) * 0.18;
  // Shift and power-shape so wind lingers calmly during troughs and swells briefly at peaks
  const norm = Math.max(0, Math.min(1, raw * 0.5 + 0.5));
  const lullThresh = 0.22 + profile.lullStrength * 0.28;
  const shaped = Math.max(0, (norm - lullThresh) / Math.max(0.15, 1 - lullThresh));
  const smooth = shaped * shaped * (3 - 2 * shaped);
  return 0.06 + smooth * 0.94;
}

export function blendBiomeWindProfiles(a: BiomeWindProfile, b: BiomeWindProfile, tRaw: number): BiomeWindProfile {
  const t = Math.max(0, Math.min(1, tRaw));
  const lerp = (x: number, y: number) => x + (y - x) * t;
  // Shortest-angle interpolation for wind direction bias
  let dAng = b.dirBiasRad - a.dirBiasRad;
  while (dAng > Math.PI) dAng -= Math.PI * 2;
  while (dAng < -Math.PI) dAng += Math.PI * 2;
  return {
    speedScale: lerp(a.speedScale, b.speedScale),
    gustRate: lerp(a.gustRate, b.gustRate),
    lullStrength: lerp(a.lullStrength, b.lullStrength),
    swayAmp: lerp(a.swayAmp, b.swayAmp),
    waterChop: lerp(a.waterChop, b.waterChop),
    dirBiasRad: a.dirBiasRad + dAng * t,
    fogDensityScale: lerp(a.fogDensityScale, b.fogDensityScale),
  };
}

const HYDRO_CACHE_SIZE = 16384;
const HYDRO_CACHE_MASK = HYDRO_CACHE_SIZE - 1;
let hydroCacheSeed = Number.NaN;
const riverCacheX = new Int32Array(HYDRO_CACHE_SIZE);
const riverCacheZ = new Int32Array(HYDRO_CACHE_SIZE);
const riverCacheV = new Float32Array(HYDRO_CACHE_SIZE);
const creekCacheX = new Int32Array(HYDRO_CACHE_SIZE);
const creekCacheZ = new Int32Array(HYDRO_CACHE_SIZE);
const creekCacheV = new Float32Array(HYDRO_CACHE_SIZE);

function ensureHydroCacheSeed(seed: number): void {
  if (hydroCacheSeed !== seed) {
    hydroCacheSeed = seed;
    riverCacheV.fill(-1);
    creekCacheV.fill(-1);
  }
}

/**
 * Computes continuous infinite meandering river factor (0 = river center, 1 = far from river).
 */
export function sampleRiverFactor(vx: number, vz: number, seed = activeWorldSeed): number {
  ensureHydroCacheSeed(seed);
  const qx = Math.floor(vx);
  const qz = Math.floor(vz);
  const slot = (Math.imul(qx, 73856093) ^ Math.imul(qz, 19349663)) & HYDRO_CACHE_MASK;
  const cached = riverCacheV[slot];
  if (cached >= 0 && riverCacheX[slot] === qx && riverCacheZ[slot] === qz) {
    return cached;
  }
  const warpX = (fbm2D(qx * 0.0042, qz * 0.0042, seed + 51, 3) - 0.5) * 58;
  const warpZ = (fbm2D(qx * 0.0042 + 19.2, qz * 0.0042 - 7.4, seed + 89, 3) - 0.5) * 58;
  const r = fbm2D((qx + warpX) * 0.0034, (qz + warpZ) * 0.0034, seed + 211, 3);
  const out = Math.abs(r - 0.5) * 2; // 0 along meandering broad riverbeds
  riverCacheX[slot] = qx;
  riverCacheZ[slot] = qz;
  riverCacheV[slot] = out;
  return out;
}

/**
 * Computes secondary woodland & meadow creek factor (0 = creek center, 1 = far from creek).
 */
export function sampleCreekFactor(vx: number, vz: number, seed = activeWorldSeed): number {
  ensureHydroCacheSeed(seed);
  const qx = Math.floor(vx);
  const qz = Math.floor(vz);
  const slot = (Math.imul(qx, 73856093) ^ Math.imul(qz, 19349663)) & HYDRO_CACHE_MASK;
  const cached = creekCacheV[slot];
  if (cached >= 0 && creekCacheX[slot] === qx && creekCacheZ[slot] === qz) {
    return cached;
  }
  const warpX = (fbm2D(qx * 0.0078, qz * 0.0078, seed + 163, 2) - 0.5) * 32;
  const warpZ = (fbm2D(qx * 0.0078 - 11.4, qz * 0.0078 + 23.1, seed + 199, 2) - 0.5) * 32;
  const c = fbm2D((qx + warpX) * 0.0068, (qz + warpZ) * 0.0068, seed + 349, 3);
  const out = Math.abs(c - 0.5) * 2;
  creekCacheX[slot] = qx;
  creekCacheZ[slot] = qz;
  creekCacheV[slot] = out;
  return out;
}

/**
 * Legacy helper retained for audio river proximity: returns approximate river proximity in meters.
 */
export function riverCenterVx(vz: number): number {
  return 162 + Math.sin(vz * 0.028) * 14 + Math.cos(vz * 0.013) * 6;
}

/**
 * Classifies ANY infinite voxel coordinate (vx, vz) into one of 6 organic Frontier biomes
 * using continuous domain-warped temperature, moisture, elevation, and river fields.
 */
// Fast zero-allocation direct-mapped caches for terrain height & biome (keyed by seed + integer vx,vz)
const TERRAIN_CACHE_SIZE = 16384;
const TERRAIN_CACHE_MASK = TERRAIN_CACHE_SIZE - 1;
const BIOME_LIST: readonly BiomeId[] = [
  'sage_plains',
  'conifer_forest',
  'red_badlands',
  'alpine_ridge',
  'river_meadow',
  'frontier_town',
  'scorched_timber_burn',
  'alkali_salt_flats',
  'peat_bog_mire',
  'alpine_talus_ridge',
  'ashfall_exclusion_zone',
  'flooded_quarry_flats',
];
const BIOME_TO_IDX: Record<BiomeId, number> = {
  sage_plains: 0,
  conifer_forest: 1,
  red_badlands: 2,
  alpine_ridge: 3,
  river_meadow: 4,
  frontier_town: 5,
  scorched_timber_burn: 6,
  alkali_salt_flats: 7,
  peat_bog_mire: 8,
  alpine_talus_ridge: 9,
  ashfall_exclusion_zone: 10,
  flooded_quarry_flats: 11,
};

let terrainCacheSeed = -1;
const heightCacheX = new Int32Array(TERRAIN_CACHE_SIZE);
const heightCacheZ = new Int32Array(TERRAIN_CACHE_SIZE);
const heightCacheV = new Int16Array(TERRAIN_CACHE_SIZE);
const biomeCacheX = new Int32Array(TERRAIN_CACHE_SIZE);
const biomeCacheZ = new Int32Array(TERRAIN_CACHE_SIZE);
const biomeCacheV = new Uint8Array(TERRAIN_CACHE_SIZE);

function ensureTerrainCacheSeed(seed: number): void {
  if (terrainCacheSeed !== seed) {
    terrainCacheSeed = seed;
    heightCacheV.fill(-1);
    biomeCacheV.fill(255);
  }
}

export function getBiomeAt(vx: number, vz: number, seed = activeWorldSeed): BiomeId {
  const ivx = Math.floor(vx);
  const ivz = Math.floor(vz);
  ensureTerrainCacheSeed(seed);
  const slot = (Math.imul(ivx, 73856093) ^ Math.imul(ivz, 19349663)) & TERRAIN_CACHE_MASK;
  if (biomeCacheV[slot] !== 255 && biomeCacheX[slot] === ivx && biomeCacheZ[slot] === ivz) {
    return BIOME_LIST[biomeCacheV[slot]];
  }

  let res: BiomeId = 'sage_plains';
  let foundTown = false;
  // Keep town plaza biome label crisp around frontier town macro-cells
  const cellX = Math.floor(vx / MACRO_CELL_VX);
  const cellZ = Math.floor(vz / MACRO_CELL_VX);
  if (cellX === 0 && cellZ === 0) {
    const jx = (hashInt(0, 0, seed + 17) - 0.5) * 18;
    const jz = (hashInt(0, 0, seed + 29) - 0.5) * 18;
    const dx0 = vx - (128 + jx);
    const dz0 = vz - (176 + jz);
    if (dx0 * dx0 + dz0 * dz0 < 1156) {
      res = 'frontier_town';
      foundTown = true;
    }
  } else {
    const roll = hashInt(cellX, cellZ, seed + 701);
    if (roll > 0.86) {
      const halfCell = Math.floor(MACRO_CELL_VX * 0.5);
      const cx = cellX * MACRO_CELL_VX + halfCell + Math.floor((hashInt(cellX, cellZ, seed + 709) - 0.5) * 96);
      const cz = cellZ * MACRO_CELL_VX + halfCell + Math.floor((hashInt(cellX, cellZ, seed + 719) - 0.5) * 96);
      const dxc = vx - cx;
      const dzc = vz - cz;
      if (dxc * dxc + dzc * dzc < 1024) {
        res = 'frontier_town';
        foundTown = true;
      }
    }
  }

  if (!foundTown) {
    const riverDist = sampleRiverFactor(vx, vz, seed);
    const creekDist = sampleCreekFactor(vx, vz, seed);
    if (riverDist < 0.105 || creekDist < 0.044) {
      res = 'river_meadow';
    } else {
      const warpX = (fbm2D(vx * 0.0032, vz * 0.0032, seed + 307, 2) - 0.5) * 42;
      const warpZ = (fbm2D(vx * 0.0032 + 11.7, vz * 0.0032 + 3.1, seed + 331, 2) - 0.5) * 42;
      const wx = vx + warpX;
      const wz = vz + warpZ;

      const elevField = fbm2D(wx * 0.0034, wz * 0.0034, seed + 401, 3);
      const tempField = fbm2D(wx * 0.0029 + 41.3, wz * 0.0029 - 22.1, seed + 467, 3);
      const moistField = fbm2D(wx * 0.0036 - 17.4, wz * 0.0036 + 53.8, seed + 521, 3);
      const anomField = fbm2D(wx * 0.0027 - 83.2, wz * 0.0027 + 29.7, seed + 613, 3);

      const distFromOrigin = Math.hypot(vx - 120, vz - 120);
      if (distFromOrigin > 140) {
        if (anomField > 0.72 && tempField > 0.50) res = 'ashfall_exclusion_zone';
        else if (anomField > 0.63 && elevField > 0.54) res = 'alpine_talus_ridge';
        else if (anomField > 0.61 && moistField < 0.42 && tempField > 0.52) res = 'scorched_timber_burn';
        else if (anomField < 0.30 && moistField > 0.58) res = 'peat_bog_mire';
        else if (anomField < 0.33 && tempField > 0.54 && moistField < 0.43) res = 'alkali_salt_flats';
        else if (anomField < 0.34 && elevField < 0.45 && moistField > 0.46) res = 'flooded_quarry_flats';
        else if (elevField > 0.67) res = 'alpine_ridge';
        else if (tempField > 0.59 && moistField < 0.45) res = 'red_badlands';
        else if (moistField > 0.49) res = 'conifer_forest';
      } else {
        if (elevField > 0.67) res = 'alpine_ridge';
        else if (tempField > 0.59 && moistField < 0.45) res = 'red_badlands';
        else if (moistField > 0.49) res = 'conifer_forest';
      }
    }
  }

  biomeCacheX[slot] = ivx;
  biomeCacheZ[slot] = ivz;
  biomeCacheV[slot] = BIOME_TO_IDX[res];
  return res;
}

/**
 * Continuous infinite terrain height sampler (in 0.5m voxels) at ANY (vx, vz) ∈ (-∞, +∞).
 * Creates realistic gently rolling Frontier basins, terraced red-desert mesas, carved riverbeds,
 * forested hillsides, and dramatic snowline alpine peaks up to 24m!
 */
let activeTerrainPipelineSeed = Number.NaN;
let activeTerrainPipeline: TerrainPipeline | null = null;

export function getActiveTerrainPipeline(seed = activeWorldSeed): TerrainPipeline {
  if (!activeTerrainPipeline || activeTerrainPipelineSeed !== seed) {
    activeTerrainPipelineSeed = seed;
    activeTerrainPipeline = createTerrainPipeline(seed, {
      ...BALANCED_REALISTIC_CONFIG,
      seaLevel: WATER_LEVEL_VY,
      maxHeight: WORLD_VY,
    });
  }
  return activeTerrainPipeline;
}

export function sampleInfiniteTerrainHeightVy(vx: number, vz: number, seed = activeWorldSeed): number {
  const ivx = Math.floor(vx);
  const ivz = Math.floor(vz);
  ensureTerrainCacheSeed(seed);
  const slot = (Math.imul(ivx, 73856093) ^ Math.imul(ivz, 19349663)) & TERRAIN_CACHE_MASK;
  if (heightCacheV[slot] >= 0 && heightCacheX[slot] === ivx && heightCacheZ[slot] === ivz) {
    return heightCacheV[slot];
  }

  // Unified 7-Stage Modular Geological Realism Pipeline (Tectonic Splines + Radial Kernel Biome Blending)
  const pipeline = getActiveTerrainPipeline(seed);
  const { sample, surfaceY } = pipeline.sampleBlendedColumn(vx, vz);
  // Keep continental land elevated around the frontier starter zone while allowing towering ranges & valleys
  let h = surfaceY;
  if (sample.continentalness < -0.05) {
    h = Math.max(WATER_LEVEL_VY - 18, Math.min(WATER_LEVEL_VY + 4, h));
  }

  // Gentle valley clearing around starting crash & ranch plaza (vx ~95..140, vz ~95..145)
  const startDist = Math.hypot(vx - 118, vz - 122);
  if (startDist < 42) {
    const flatT = 1 - Math.max(0, (startDist - 18) / 24);
    const smoothFlat = flatT * flatT * (3 - 2 * flatT);
    h = h * (1 - smoothFlat * 0.88) + (WATER_LEVEL_VY + 4.0) * (smoothFlat * 0.88);
  }

  // Carve broad meandering snowmelt river channel & deeper water beds
  const riverFactor = sampleRiverFactor(vx, vz, seed);
  if (riverFactor < 0.125) {
    const t = Math.max(0, 1 - riverFactor / 0.125);
    const smoothT = t * t * (3 - 2 * t);
    const bedY = WATER_LEVEL_VY - 5.6;
    h = h * (1 - smoothT) + bedY * smoothT;
  }

  // Carve connected tributary creeks flowing organically into the main river network
  const creekFactor = sampleCreekFactor(vx, vz, seed);
  const nearRiverConfluence = riverFactor < 0.44;
  const creekWidth = nearRiverConfluence ? 0.068 : 0.052;
  const maxCreekElev = nearRiverConfluence ? WATER_LEVEL_VY + 18 : WATER_LEVEL_VY + 12.5;
  if (creekFactor < creekWidth && startDist > 26 && h < maxCreekElev) {
    const ct = Math.max(0, 1 - creekFactor / creekWidth);
    const smoothCt = ct * ct * (3 - 2 * ct);
    const confluenceBoost = nearRiverConfluence ? Math.max(0, 1 - (riverFactor - 0.125) / 0.315) : 0;
    const creekBedY = WATER_LEVEL_VY - (2.6 + confluenceBoost * 2.2);
    h = h * (1 - smoothCt * 0.94) + creekBedY * (smoothCt * 0.94);
  }

  const outVy = Math.max(12, Math.min(WORLD_VY - 24, Math.round(h)));
  heightCacheX[slot] = ivx;
  heightCacheZ[slot] = ivz;
  heightCacheV[slot] = outVy;
  return outVy;
}

/**
 * Deterministic LOD tree canopy hint matching exact ecological grove distribution so distant LOD rings
 * render conifers & aspens seamlessly aligned with real LOD0 trees!
 */
export function sampleLodTreeHint(
  vx: number,
  vz: number,
  seed = activeWorldSeed,
): {
  kind: 'conifer' | 'lodgepole' | 'ponderosa' | 'pine' | 'blue_spruce' | 'cedar' | 'aspen' | 'birch' | 'cottonwood' | 'snag';
  heightVox: number;
  crownR: number;
} | null {
  const gy = sampleInfiniteTerrainHeightVy(vx, vz, seed);
  if (gy <= WATER_LEVEL_VY || gy >= WATER_LEVEL_VY + 20) return null;
  const spDx = vx - 120;
  const spDz = vz - 120;
  if (spDx * spDx + spDz * spDz < 784) return null;
  const biome = getBiomeAt(vx, vz, seed);
  if (biome === 'red_badlands' || biome === 'alkali_salt_flats' || biome === 'flooded_quarry_flats') return null;
  const groveField =
    smoothNoise(vx * 0.032, vz * 0.032, seed + 6203) * 0.65 +
    smoothNoise(vx * 0.095, vz * 0.095, seed + 6217) * 0.35;
  const r = hashInt(vx, vz, seed + 911);
  if (biome === 'scorched_timber_burn' || biome === 'ashfall_exclusion_zone') {
    if (r > 0.72) {
      return { kind: 'snag', heightVox: 9 + Math.round(r * 6), crownR: 1.4 };
    }
    return null;
  }
  if (biome === 'conifer_forest' && groveField > 0.32 && r > 0.26) {
    if (r > 0.91 && groveField > 0.50) return { kind: 'pine', heightVox: 17, crownR: 3.1 };
    if (r > 0.80) return { kind: 'cedar', heightVox: 14, crownR: 2.6 };
    if (r > 0.70) return { kind: 'birch', heightVox: 11, crownR: 2.2 };
    if (r > 0.52) return { kind: 'ponderosa', heightVox: 14, crownR: 2.5 };
    return { kind: 'lodgepole', heightVox: 12, crownR: 2.2 };
  }
  if (biome === 'river_meadow' && groveField > 0.43 && r > 0.52) {
    if (r > 0.82) return { kind: 'cottonwood', heightVox: 13, crownR: 2.8 };
    if (r > 0.70) return { kind: 'birch', heightVox: 11, crownR: 2.2 };
    return { kind: 'aspen', heightVox: 10, crownR: 2.2 };
  }
  if (biome === 'peat_bog_mire' && groveField > 0.40 && r > 0.58) {
    return r > 0.80
      ? { kind: 'snag', heightVox: 10, crownR: 1.5 }
      : { kind: 'cedar', heightVox: 11, crownR: 2.3 };
  }
  if (biome === 'sage_plains' && groveField > 0.50 && r > 0.70) {
    if (r > 0.91) return { kind: 'pine', heightVox: 14, crownR: 2.6 };
    if (r > 0.84) return { kind: 'aspen', heightVox: 10, crownR: 2.1 };
    return { kind: 'ponderosa', heightVox: 11, crownR: 2.1 };
  }
  if ((biome === 'alpine_ridge' || biome === 'alpine_talus_ridge') && gy < WATER_LEVEL_VY + 15 && groveField > 0.38 && r > 0.55) {
    if (r > 0.86) return { kind: 'snag', heightVox: 10, crownR: 1.4 };
    if (r > 0.68) return { kind: 'blue_spruce', heightVox: 12, crownR: 2.2 };
    return { kind: 'lodgepole', heightVox: 11, crownR: 2.0 };
  }
  return null;
}

export interface LodStructureHint {
  key: string;
  kind: LandmarkPlacement['kind'];
  vx: number;
  vy: number;
  vz: number;
  radiusVx: number;
}

/**
 * Returns deterministic distant landmark sites around (centerVx, centerVz) for LOD building silhouettes.
 */
export function sampleLandmarksForLod(
  centerVx: number,
  centerVz: number,
  maxRadiusVx: number,
  seed = activeWorldSeed,
): LodStructureHint[] {
  const minCellX = Math.floor((centerVx - maxRadiusVx) / MACRO_CELL_VX);
  const maxCellX = Math.floor((centerVx + maxRadiusVx) / MACRO_CELL_VX);
  const minCellZ = Math.floor((centerVz - maxRadiusVx) / MACRO_CELL_VX);
  const maxCellZ = Math.floor((centerVz + maxRadiusVx) / MACRO_CELL_VX);
  const out: LodStructureHint[] = [];
  const seenKeys = new Set<string>();
  const pushIfInRange = (lm: LandmarkPlacement): void => {
    if (seenKeys.has(lm.key)) return;
    const d = Math.hypot(lm.vx - centerVx, lm.vz - centerVz);
    if (d <= maxRadiusVx + lm.radiusVx) {
      seenKeys.add(lm.key);
      out.push({
        key: lm.key,
        kind: lm.kind,
        vx: lm.vx,
        vy: sampleInfiniteTerrainHeightVy(lm.vx, lm.vz, seed),
        vz: lm.vz,
        radiusVx: lm.radiusVx,
      });
    }
  };
  for (let cz = minCellZ; cz <= maxCellZ; cz++) {
    for (let cx = minCellX; cx <= maxCellX; cx++) {
      for (const lm of computeCellLandmarks(cx, cz, seed)) {
        pushIfInRange(lm);
      }
    }
  }
  // Cell (0,0)'s guaranteed lived-in town can sit up to 1500 half-voxels away in a random compass direction
  const cell0InGrid = minCellX <= 0 && maxCellX >= 0 && minCellZ <= 0 && maxCellZ >= 0;
  if (!cell0InGrid && Math.hypot(centerVx - 120, centerVz - 120) <= maxRadiusVx + 1500) {
    for (const lm of getCachedCoreLandmarks(seed)) {
      pushIfInRange(lm);
    }
  }
  return out;
}

interface LandmarkPlacement {
  key: string;
  kind:
    | 'ranch_farm'
    | 'frontier_town'
    | 'watchtower'
    | 'uranium_mine'
    | 'ranger_cabin'
    | 'weed_farm'
    | 'campsite'
    | 'grain_silo'
    | 'trailer_park'
    | 'suburb'
    | 'vault_bunker'
    | 'ambulance'
    | 'weather_station'
    | 'outfitter_lodge'
    | 'mine_adit'
    | 'prairie_chapel'
    | 'raider_camp'
    | 'weigh_station';
  vx: number;
  vz: number;
  radiusVx: number;
  cellX: number;
  cellZ: number;
  title: string;
  variant?: number;
  forceAbandoned?: boolean;
}

const TOWN_NAMES = [
  'Ashwood',
  'Dry Creek',
  'Timber Crossing',
  'Redrock Flats',
  'Cinder Ridge',
  'Red Butte',
  'Pine Hollow',
  'Windfall',
];
const TOWER_NAMES = [
  'Ironwood Lookout',
  'Timberline Watchtower',
  'Red Canyon Tower',
  'Eagle Vista Lookout',
  'Crowsnest Fire Tower',
  'Rattlesnake Ridge Tower',
  'Greyback Lookout',
];
const RANCH_NAMES = [
  'Basin Ranch',
  'Lazy Spur Homestead',
  'Broken Wheel Farm',
  'Cottonwood Ranch',
  'Elkhorn Outfitters',
  'Split Rail Barn',
];

export type StructureSiteKind = LandmarkPlacement['kind'] | 'crash';

export const STRUCTURE_SHORE_BUFFER_VX = 12; // 6.0m dry shoreline bank beyond every pad + 4-voxel apron
export const DRY_RIVER_FACTOR_MIN = 0.145; // generous bank outside carved river channel (0.115)
export const DRY_CREEK_FACTOR_MIN = 0.062; // generous bank outside carved creek channel (0.048)
export const DRY_HEIGHT_MIN_VY = WATER_LEVEL_VY + 2; // >= 1.0m dry elevation above WATER_LEVEL_VY

/**
 * Authoritative voxel footprint bounds relative to (vx, vz) for every structure spawner,
 * INCLUDING leveled pads, side sheds, underground reactor halls, and the 4-voxel feathered apron.
 */
export function getStructureFootprintBounds(kind: StructureSiteKind): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  switch (kind) {
    case 'crash':
      return { minX: -24, maxX: 18, minZ: -16, maxZ: 16 };
    case 'watchtower':
      return { minX: -9, maxX: 9, minZ: -9, maxZ: 9 };
    case 'ranch_farm':
      // Red barn pad, ranch house, center yard corral/silo, and wide slope apron
      return { minX: -48, maxX: 36, minZ: -24, maxZ: 24 };
    case 'frontier_town':
      return {
        minX: -(TOWN_HALF_SPAN_X + 6),
        maxX: TOWN_HALF_SPAN_X + 6,
        minZ: -(TOWN_HALF_SPAN_Z + 6),
        maxZ: TOWN_HALF_SPAN_Z + 6,
      };
    case 'ranger_cabin':
      return { minX: -11, maxX: 11, minZ: -11, maxZ: 14 };
    case 'uranium_mine':
      // Adit pad + armored descending stairwell + subterranean Continuity Vault Reactor Hall + apron
      return { minX: -14, maxX: 14, minZ: -30, maxZ: 10 };
    case 'weed_farm':
      return { minX: -16, maxX: 16, minZ: -14, maxZ: 14 };
    case 'campsite':
      return { minX: -11, maxX: 11, minZ: -11, maxZ: 11 };
    case 'grain_silo':
      return { minX: -11, maxX: 11, minZ: -11, maxZ: 11 };
    case 'trailer_park':
      return { minX: -46, maxX: 46, minZ: -38, maxZ: 38 };
    case 'suburb':
      return { minX: -40, maxX: 40, minZ: -34, maxZ: 34 };
    case 'raider_camp':
      return { minX: -14, maxX: 14, minZ: -14, maxZ: 14 };
    case 'vault_bunker':
      // Deep multi-room procedural underground vault + descending staircase + south & lateral wings + outer shell
      return { minX: -34, maxX: 34, minZ: -14, maxZ: 60 };
    case 'ambulance':
      return { minX: -9, maxX: 9, minZ: -9, maxZ: 9 };
    case 'weather_station':
      return { minX: -16, maxX: 16, minZ: -14, maxZ: 14 };
    case 'outfitter_lodge':
      return { minX: -12, maxX: 12, minZ: -11, maxZ: 11 };
    case 'mine_adit':
      return { minX: -12, maxX: 12, minZ: -12, maxZ: 12 };
    case 'prairie_chapel':
      return { minX: -12, maxX: 14, minZ: -11, maxZ: 11 };
    case 'weigh_station':
      return { minX: -12, maxX: 12, minZ: -10, maxZ: 12 };
  }
}

export function isDryTerrainPoint(px: number, pz: number, seed = activeWorldSeed): boolean {
  if (sampleRiverFactor(px, pz, seed) < DRY_RIVER_FACTOR_MIN) return false;
  const h = sampleInfiniteTerrainHeightVy(px, pz, seed);
  if (h < DRY_HEIGHT_MIN_VY) return false;
  // Creeks carve only when h < WATER_LEVEL_VY + 9.5; guard generously below WATER_LEVEL_VY + 10.5
  if (h < WATER_LEVEL_VY + 10.5 && sampleCreekFactor(px, pz, seed) < DRY_CREEK_FACTOR_MIN) return false;
  return true;
}

/**
 * Densely checks a structure's true padded footprint plus a generous shoreline buffer against
 * WATER_LEVEL_VY, lakes/low basins, rivers, and carved creeks.
 */
export function isStructureFootprintDry(
  vx: number,
  vz: number,
  kind: StructureSiteKind,
  seed = activeWorldSeed,
  shoreBufferVx = STRUCTURE_SHORE_BUFFER_VX,
): boolean {
  const b = getStructureFootprintBounds(kind);
  const minX = vx + b.minX - shoreBufferVx;
  const maxX = vx + b.maxX + shoreBufferVx;
  const minZ = vz + b.minZ - shoreBufferVx;
  const maxZ = vz + b.maxZ + shoreBufferVx;
  const step = 4;
  if (!isDryTerrainPoint(vx, vz, seed)) return false;
  // Fast corner + edge midpoint reject before scanning the dense footprint grid
  const midX = (minX + maxX) >> 1;
  const midZ = (minZ + maxZ) >> 1;
  if (
    !isDryTerrainPoint(minX, minZ, seed) ||
    !isDryTerrainPoint(maxX, minZ, seed) ||
    !isDryTerrainPoint(minX, maxZ, seed) ||
    !isDryTerrainPoint(maxX, maxZ, seed) ||
    !isDryTerrainPoint(midX, minZ, seed) ||
    !isDryTerrainPoint(midX, maxZ, seed) ||
    !isDryTerrainPoint(minX, midZ, seed) ||
    !isDryTerrainPoint(maxX, midZ, seed)
  ) {
    return false;
  }
  for (let z = minZ; z <= maxZ; z += step) {
    for (let x = minX; x <= maxX; x += step) {
      if (!isDryTerrainPoint(x, z, seed)) return false;
    }
    if (!isDryTerrainPoint(maxX, z, seed)) return false;
  }
  for (let x = minX; x <= maxX; x += step) {
    if (!isDryTerrainPoint(x, maxZ, seed)) return false;
  }
  if (!isDryTerrainPoint(maxX, maxZ, seed)) return false;
  return true;
}

const cell0LandmarkCache = new Map<number, LandmarkPlacement[]>();
function getCachedCoreLandmarks(seed: number): LandmarkPlacement[] {
  let cached = cell0LandmarkCache.get(seed);
  if (!cached) {
    if (cell0LandmarkCache.size > 16) cell0LandmarkCache.clear();
    cached = computeCellLandmarks(0, 0, seed);
    cell0LandmarkCache.set(seed, cached);
  }
  return cached;
}

function computeCellLandmarks(cellX: number, cellZ: number, seed: number): LandmarkPlacement[] {
  const out: LandmarkPlacement[] = [];

  const isDrySite = (vx: number, vz: number, kind: LandmarkPlacement['kind']): boolean =>
    isStructureFootprintDry(vx, vz, kind, seed, STRUCTURE_SHORE_BUFFER_VX);

  // Fixed isolated wilderness anchor for the opening Plane Crash clearing
  const CRASH_BASE_VX = 120;
  const CRASH_BASE_VZ = 120;
  const MIN_CRASH_SEPARATION_VX = 196; // >= 98m from anchor (>= 82m even after dry-clearing shift) around the Plane Crash!

  if (cellX === 0 && cellZ === 0) {
    // Seed dynamic procedural names per world so every town/landmark feels distinct!
    const pickName = (arr: readonly string[], salt: number) => arr[Math.floor(hashInt(cellX + 3, cellZ + 7, seed + salt) * arr.length)];
    const townName0 = pickName(TOWN_NAMES, 1009);
    const ranchName0 = pickName(RANCH_NAMES, 1013);
    const towerName0 = pickName(TOWER_NAMES, 1019);
    const campPrefix = ['Elk Creek', 'Cedar Bend', 'Wolf Pass', 'Cottonwood', 'Beaver Run'][Math.floor(hashInt(1, 7, seed + 1021) * 5)];
    const suburbPrefix = ['Pineview', 'Oak Hollow', 'Aspen Ridge', 'Mesa Crest', 'Redrock'][Math.floor(hashInt(2, 5, seed + 1031) * 5)];
    const parkPrefix = ['Sagebrush', 'Coyote Flats', 'Badlands', 'Prairie Wind', 'Sunburst'][Math.floor(hashInt(4, 3, seed + 1033) * 5)];
    const vaultNum = 7 + Math.floor(hashInt(9, 2, seed + 1039) * 32);

    // Guarantee the primary lived-in NPC town within 1500 half-voxels of spawn in a seed-randomized direction!
    const townAngle = hashInt(7, 13, seed + 2029) * Math.PI * 2;
    const townDist = 320 + hashInt(17, 19, seed + 2039) * 860; // 320..1180 half-voxels (160m..590m, well inside 1500!)
    const townTargetVx = Math.round(CRASH_BASE_VX + Math.cos(townAngle) * townDist);
    const townTargetVz = Math.round(CRASH_BASE_VZ + Math.sin(townAngle) * townDist);

    // Place the guaranteed lived-in town FIRST so other landmarks never crowd it out,
    // followed by the remaining iconic Frontier landmarks with strict water avoidance & spacing.
    const candidates: Array<{
      key: string;
      kind: LandmarkPlacement['kind'];
      vx: number;
      vz: number;
      radiusVx: number;
      title: string;
      variant?: number;
      forceAbandoned?: boolean;
    }> = [
      {
        key: '0,0:town',
        kind: 'frontier_town',
        vx: townTargetVx,
        vz: townTargetVz,
        radiusVx: 66,
        title: `${townName0} Town`,
        forceAbandoned: false,
      },
      {
        key: '0,0:ranch',
        kind: 'ranch_farm',
        vx: CRASH_BASE_VX - 216 + Math.round((hashInt(1, 0, seed) - 0.5) * 14),
        vz: CRASH_BASE_VZ - 58 + Math.round((hashInt(0, 1, seed) - 0.5) * 14),
        radiusVx: 38,
        title: ranchName0,
      },
      {
        key: '0,0:tower_nw',
        kind: 'watchtower',
        vx: CRASH_BASE_VX - 166 + Math.round((hashInt(2, 1, seed) - 0.5) * 14),
        vz: CRASH_BASE_VZ - 182 + Math.round((hashInt(1, 2, seed) - 0.5) * 14),
        radiusVx: 12,
        title: towerName0,
      },
      {
        key: '0,0:ambulance',
        kind: 'ambulance',
        vx: CRASH_BASE_VX - 88,
        vz: CRASH_BASE_VZ + 206,
        radiusVx: 10,
        title: `Wrecked County Ambulance #${2 + (seed % 9)}`,
      },
      {
        key: '0,0:weed_farm',
        kind: 'weed_farm',
        vx: CRASH_BASE_VX - 218,
        vz: CRASH_BASE_VZ + 124,
        radiusVx: 16,
        title: `${campPrefix} Hemp & Grow Farm`,
      },
      {
        key: '0,0:campsite',
        kind: 'campsite',
        vx: CRASH_BASE_VX + 204,
        vz: CRASH_BASE_VZ - 102,
        radiusVx: 10,
        title: `${campPrefix} Abandoned Campsite`,
      },
      {
        key: '0,0:silo',
        kind: 'grain_silo',
        vx: CRASH_BASE_VX + 216,
        vz: CRASH_BASE_VZ + 96,
        radiusVx: 12,
        title: `${townName0} Grain Silo`,
      },
      {
        key: '0,0:trailer_park',
        kind: 'trailer_park',
        vx: CRASH_BASE_VX - 208,
        vz: CRASH_BASE_VZ + 226,
        radiusVx: 44,
        title: `${parkPrefix} Trailer Park`,
      },
      {
        key: '0,0:suburb',
        kind: 'suburb',
        vx: CRASH_BASE_VX + 224,
        vz: CRASH_BASE_VZ + 220,
        radiusVx: 36,
        title: `${suburbPrefix} Suburbs`,
      },
      {
        key: '0,0:vault',
        kind: 'vault_bunker',
        vx: CRASH_BASE_VX + 22,
        vz: CRASH_BASE_VZ - 224,
        radiusVx: 14,
        title: `Site-${vaultNum} Doomsday Vault`,
        variant: seed % 2,
      },
      {
        key: '0,0:mine',
        kind: 'uranium_mine',
        vx: CRASH_BASE_VX + 232 + Math.round((hashInt(5, 3, seed) - 0.5) * 10),
        vz: CRASH_BASE_VZ - 10 + Math.round((hashInt(3, 5, seed) - 0.5) * 10),
        radiusVx: 18,
        title: 'Continuity Vault Reactor Shelter',
      },
    ];

    const fitsCleanly = (
      vx: number,
      vz: number,
      radiusVx: number,
      kind: LandmarkPlacement['kind'],
      maxCrashDist = Infinity,
    ): boolean => {
      const dCrash = Math.hypot(vx - CRASH_BASE_VX, vz - CRASH_BASE_VZ);
      if (dCrash < MIN_CRASH_SEPARATION_VX || dCrash > maxCrashDist) return false;
      for (const prev of out) {
        if (Math.hypot(vx - prev.vx, vz - prev.vz) < radiusVx + prev.radiusVx + 28) return false;
      }
      return isDrySite(vx, vz, kind);
    };

    for (const c of candidates) {
      const isGuaranteedTown = c.key === '0,0:town';
      const maxCrashDist = isGuaranteedTown ? 1450 : Infinity;
      let chosenVx = c.vx;
      let chosenVz = c.vz;
      let found = fitsCleanly(chosenVx, chosenVz, c.radiusVx, c.kind, maxCrashDist);
      if (!found) {
        // Spiral search outward for a strictly dry, non-overlapping site (capped <= 1450 for guaranteed town)
        const maxRing = isGuaranteedTown ? 620 : 520;
        for (let ring = 14; ring <= maxRing && !found; ring += 14) {
          for (let a = 0; a < 24; a++) {
            const ang = (a / 24) * Math.PI * 2;
            const tx = Math.round(c.vx + Math.cos(ang) * ring);
            const tz = Math.round(c.vz + Math.sin(ang) * ring);
            if (fitsCleanly(tx, tz, c.radiusVx, c.kind, maxCrashDist)) {
              chosenVx = tx;
              chosenVz = tz;
              found = true;
              break;
            }
          }
        }
      }
      // Last-resort guaranteed-town radial sweep strictly within 1450 half-voxels of spawn
      if (!found && isGuaranteedTown) {
        for (let d = 260; d <= 1420 && !found; d += 36) {
          for (let a = 0; a < 32; a++) {
            const ang = townAngle + (a / 32) * Math.PI * 2;
            const tx = Math.round(CRASH_BASE_VX + Math.cos(ang) * d);
            const tz = Math.round(CRASH_BASE_VZ + Math.sin(ang) * d);
            if (fitsCleanly(tx, tz, c.radiusVx, c.kind, 1450)) {
              chosenVx = tx;
              chosenVz = tz;
              found = true;
              break;
            }
          }
        }
        // If extreme ocean/river density blocks the full 12-voxel shore buffer, retry with a tighter 2-voxel dry margin
        if (!found) {
          for (let d = 260; d <= 1420 && !found; d += 28) {
            for (let a = 0; a < 36; a++) {
              const ang = townAngle + (a / 36) * Math.PI * 2;
              const tx = Math.round(CRASH_BASE_VX + Math.cos(ang) * d);
              const tz = Math.round(CRASH_BASE_VZ + Math.sin(ang) * d);
              const dCrash = Math.hypot(tx - CRASH_BASE_VX, tz - CRASH_BASE_VZ);
              if (dCrash < MIN_CRASH_SEPARATION_VX || dCrash > 1450) continue;
              if (isStructureFootprintDry(tx, tz, c.kind, seed, 2)) {
                chosenVx = tx;
                chosenVz = tz;
                found = true;
                break;
              }
            }
          }
        }
        // Final deterministic fallback: pick the highest dry spot within 1420 half-voxels so no seed loses its starter town
        if (!found) {
          let bestH = -Infinity;
          for (let d = 280; d <= 1420; d += 48) {
            for (let a = 0; a < 24; a++) {
              const ang = townAngle + (a / 24) * Math.PI * 2;
              const tx = Math.round(CRASH_BASE_VX + Math.cos(ang) * d);
              const tz = Math.round(CRASH_BASE_VZ + Math.sin(ang) * d);
              const h = sampleInfiniteTerrainHeightVy(tx, tz, seed);
              if (h > bestH && sampleRiverFactor(tx, tz, seed) >= DRY_RIVER_FACTOR_MIN) {
                bestH = h;
                chosenVx = tx;
                chosenVz = tz;
                found = true;
              }
            }
          }
        }
      }
      if (!found) continue; // Never fall back to placing a landmark on or over water!
      out.push({
        key: c.key,
        kind: c.kind,
        vx: chosenVx,
        vz: chosenVz,
        radiusVx: c.radiusVx,
        cellX,
        cellZ,
        title: c.title,
        variant: c.variant,
        forceAbandoned: c.forceAbandoned,
      });
    }
    return out;
  }

  // Infinite procedural sectors beyond (0, 0): sparser, vast, and dynamically matched to biome
  const roll = hashInt(cellX, cellZ, seed + 701);
  // Leave ~50% of vast outer sectors as untamed wilderness so structures feel rarer & farther apart
  if (roll < 0.50) return out;

  const halfCell = Math.floor(MACRO_CELL_VX * 0.5);
  const baseVx = cellX * MACRO_CELL_VX + halfCell + Math.floor((hashInt(cellX, cellZ, seed + 709) - 0.5) * 112);
  const baseVz = cellZ * MACRO_CELL_VX + halfCell + Math.floor((hashInt(cellX, cellZ, seed + 719) - 0.5) * 112);

  // Never let an outer-cell landmark encroach upon the opening Plane Crash clearing or any cell (0,0) landmark!
  if (Math.hypot(baseVx - CRASH_BASE_VX, baseVz - CRASH_BASE_VZ) < MIN_CRASH_SEPARATION_VX + 36) return out;
  const nearCore = Math.abs(cellX) <= 6 && Math.abs(cellZ) <= 6;
  const coreLandmarks = nearCore ? getCachedCoreLandmarks(seed) : [];
  const clearsCoreLandmarks = (vx: number, vz: number, radiusVx: number): boolean => {
    if (!nearCore) return true;
    for (const lm of coreLandmarks) {
      if (Math.hypot(vx - lm.vx, vz - lm.vz) < radiusVx + lm.radiusVx + 52) return false;
    }
    return true;
  };

  const findOuterDrySite = (
    startVx: number,
    startVz: number,
    radiusVx: number,
    kind: LandmarkPlacement['kind'],
  ): { vx: number; vz: number } | null => {
    if (
      Math.hypot(startVx - CRASH_BASE_VX, startVz - CRASH_BASE_VZ) >= MIN_CRASH_SEPARATION_VX + 24 &&
      clearsCoreLandmarks(startVx, startVz, radiusVx) &&
      isDrySite(startVx, startVz, kind)
    ) {
      return { vx: startVx, vz: startVz };
    }
    for (let ring = 18; ring <= 252; ring += 18) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const tx = Math.round(startVx + Math.cos(ang) * ring);
        const tz = Math.round(startVz + Math.sin(ang) * ring);
        if (
          Math.hypot(tx - CRASH_BASE_VX, tz - CRASH_BASE_VZ) >= MIN_CRASH_SEPARATION_VX + 24 &&
          clearsCoreLandmarks(tx, tz, radiusVx) &&
          isDrySite(tx, tz, kind)
        ) {
          return { vx: tx, vz: tz };
        }
      }
    }
    return null;
  };

  const biome = getBiomeAt(baseVx, baseVz, seed);
  const subRoll = hashInt(cellX, cellZ, seed + 743);

  let chosen: Omit<LandmarkPlacement, 'vx' | 'vz' | 'cellX' | 'cellZ'>;
  if (roll > 0.982) {
    chosen = {
      key: `${cellX},${cellZ}:vault`,
      kind: 'vault_bunker',
      radiusVx: 12,
      title: `Sector ${cellX},${cellZ} Doomsday Vault`,
      variant: Math.abs(cellX + cellZ) % 2,
    };
  } else if (roll > 0.86 && (biome === 'sage_plains' || biome === 'river_meadow' || biome === 'frontier_town')) {
    const idx = Math.floor(hashInt(cellX, cellZ, seed + 823) * TOWN_NAMES.length);
    chosen = {
      key: `${cellX},${cellZ}:town`,
      kind: 'frontier_town',
      radiusVx: 40,
      title: `${TOWN_NAMES[idx]} Settlement`,
    };
  } else if (biome === 'red_badlands') {
    if (subRoll > 0.62) {
      chosen = {
        key: `${cellX},${cellZ}:mine`,
        kind: 'uranium_mine',
        radiusVx: 18,
        title: `Sector ${cellX},${cellZ} Reactor Shelter`,
      };
    } else if (subRoll > 0.34) {
      chosen = {
        key: `${cellX},${cellZ}:trailer`,
        kind: 'trailer_park',
        radiusVx: 44,
        title: `Badlands Trailer Park #${Math.abs(cellX * 5 + cellZ) + 1}`,
      };
    } else if (subRoll > 0.10) {
      chosen = {
        key: `${cellX},${cellZ}:raider_camp`,
        kind: 'raider_camp',
        radiusVx: 13,
        title: `Red-Rock Raider Camp`,
      };
    } else {
      chosen = {
        key: `${cellX},${cellZ}:camp`,
        kind: 'campsite',
        radiusVx: 9,
        title: `Red Desert Campsite`,
      };
    }
  } else if (biome === 'alpine_ridge') {
    if (subRoll > 0.48) {
      const idx = Math.floor(hashInt(cellX, cellZ, seed + 829) * TOWER_NAMES.length);
      chosen = {
        key: `${cellX},${cellZ}:tower`,
        kind: 'watchtower',
        radiusVx: 10,
        title: `${TOWER_NAMES[idx]}`,
      };
    } else if (subRoll > 0.22) {
      chosen = {
        key: `${cellX},${cellZ}:cabin`,
        kind: 'ranger_cabin',
        radiusVx: 10,
        title: `Basin Timber Cabin`,
      };
    } else {
      chosen = {
        key: `${cellX},${cellZ}:camp`,
        kind: 'campsite',
        radiusVx: 9,
        title: `Alpine Ridge Basecamp`,
      };
    }
  } else if (biome === 'conifer_forest') {
    if (subRoll > 0.72) {
      chosen = {
        key: `${cellX},${cellZ}:cabin`,
        kind: 'ranger_cabin',
        radiusVx: 10,
        title: `Timberline Ranger Cabin`,
      };
    } else if (subRoll > 0.48) {
      chosen = {
        key: `${cellX},${cellZ}:weed`,
        kind: 'weed_farm',
        radiusVx: 14,
        title: `Hidden Valley Hemp Farm`,
      };
    } else if (subRoll > 0.42) {
      const idx = Math.floor(hashInt(cellX, cellZ, seed + 829) * TOWER_NAMES.length);
      chosen = {
        key: `${cellX},${cellZ}:tower`,
        kind: 'watchtower',
        radiusVx: 10,
        title: `${TOWER_NAMES[idx]}`,
      };
    } else if (subRoll > 0.28) {
      chosen = {
        key: `${cellX},${cellZ}:lodge`,
        kind: 'outfitter_lodge',
        radiusVx: 12,
        title: `Timberline Outfitter Lodge #${Math.abs(cellX * 3 + cellZ) + 1}`,
      };
    } else if (subRoll > 0.14) {
      chosen = {
        key: `${cellX},${cellZ}:mineadit`,
        kind: 'mine_adit',
        radiusVx: 12,
        title: `Iron Creek Mine Adit`,
      };
    } else if (subRoll > 0.10) {
      chosen = {
        key: `${cellX},${cellZ}:raider_camp`,
        kind: 'raider_camp',
        radiusVx: 13,
        title: `Timberline Raider Outpost`,
      };
    } else {
      chosen = {
        key: `${cellX},${cellZ}:camp`,
        kind: 'campsite',
        radiusVx: 9,
        title: `Pinewood Campsite`,
      };
    }
  } else {
    // sage_plains & river_meadow: sprawling ranches, suburbs, grain silos, chapels, weigh stations & weather stations
    if (subRoll > 0.84) {
      chosen = {
        key: `${cellX},${cellZ}:suburb`,
        kind: 'suburb',
        radiusVx: 34,
        title: `Abandoned Suburb Block ${Math.abs(cellX + cellZ * 3) + 1}`,
      };
    } else if (subRoll > 0.68) {
      const idx = Math.floor(hashInt(cellX, cellZ, seed + 839) * RANCH_NAMES.length);
      chosen = {
        key: `${cellX},${cellZ}:ranch`,
        kind: 'ranch_farm',
        radiusVx: 40,
        title: RANCH_NAMES[idx],
      };
    } else if (subRoll > 0.56) {
      chosen = {
        key: `${cellX},${cellZ}:weigh`,
        kind: 'weigh_station',
        radiusVx: 12,
        title: `Highway Weigh Station #${Math.abs(cellX * 2 + cellZ) + 1}`,
      };
    } else if (subRoll > 0.44) {
      chosen = {
        key: `${cellX},${cellZ}:chapel`,
        kind: 'prairie_chapel',
        radiusVx: 13,
        title: `Old Prairie Chapel`,
      };
    } else if (subRoll > 0.34) {
      chosen = {
        key: `${cellX},${cellZ}:weather`,
        kind: 'weather_station',
        radiusVx: 16,
        title: `Ridge Weather Station`,
      };
    } else if (subRoll > 0.24) {
      chosen = {
        key: `${cellX},${cellZ}:silo`,
        kind: 'grain_silo',
        radiusVx: 10,
        title: `Plains Grain Silo`,
      };
    } else if (subRoll > 0.12) {
      chosen = {
        key: `${cellX},${cellZ}:trailer`,
        kind: 'trailer_park',
        radiusVx: 44,
        title: `Basin Trailer Park #${Math.abs(cellX * 5 + cellZ) + 1}`,
      };
    } else if (subRoll > 0.06) {
      chosen = {
        key: `${cellX},${cellZ}:raider_camp`,
        kind: 'raider_camp',
        radiusVx: 13,
        title: `Plains Raider Camp`,
      };
    } else {
      chosen = {
        key: `${cellX},${cellZ}:camp`,
        kind: 'campsite',
        radiusVx: 9,
        title: `Prairie Campsite`,
      };
    }
  }

  // Validate using the chosen landmark's TRUE footprint + generous shoreline buffer against lakes, rivers, and creeks!
  const drySpot = findOuterDrySite(baseVx, baseVz, chosen.radiusVx, chosen.kind);
  if (drySpot) {
    out.push({
      ...chosen,
      vx: drySpot.vx,
      vz: drySpot.vz,
      cellX,
      cellZ,
    });
  } else if (chosen.kind !== 'campsite') {
    const campSpot = findOuterDrySite(baseVx + 44, baseVz + 30, 9, 'campsite');
    if (campSpot) {
      out.push({
        key: `${cellX},${cellZ}:camp`,
        kind: 'campsite',
        vx: campSpot.vx,
        vz: campSpot.vz,
        radiusVx: 9,
        cellX,
        cellZ,
        title: `Riverbank Backcountry Camp`,
      });
    }
  }

  return out;
}

/**
 * Generates an unlimited infinite streaming Frontier world around a Plane Crash opening clearing.
 */
export function generateWyomingWorld(
  seed = 430720,
  weather: WeatherPreset = 'clear',
  startingBiome?: BiomeId,
  options?: { skipPlaneCrash?: boolean },
): GeneratedWyomingWorld {
  // Subtle biome seed offset when the player chooses a specific starting biome in Singleplayer
  const biomeSeedOffset =
    startingBiome === 'red_badlands'
      ? 1103
      : startingBiome === 'alpine_ridge'
        ? 2207
        : startingBiome === 'conifer_forest'
          ? 3313
          : startingBiome === 'river_meadow'
            ? 4421
            : startingBiome === 'scorched_timber_burn'
              ? 5527
              : startingBiome === 'alkali_salt_flats'
                ? 6637
                : startingBiome === 'peat_bog_mire'
                  ? 7741
                  : startingBiome === 'alpine_talus_ridge'
                    ? 8849
                    : startingBiome === 'ashfall_exclusion_zone'
                      ? 9967
                      : startingBiome === 'flooded_quarry_flats'
                        ? 11083
                        : 0;
  const effSeed = seed + biomeSeedOffset;
  activeWorldSeed = effSeed;
  resetPrefabIds();

  const world = new HalfVoxelWorld();
  const pois: WorldPoiMetadata[] = [];
  const wallDecals: WallDecalPlacement[] = [];
  const worldLoot: WorldLootItem[] = [];
  const containers: WorldContainer[] = [];
  const props: WorldPropPlacement[] = [];
  const raiderCamps: Array<{ x: number; y: number; z: number; label: string }> = [];
  const suburbZones: Array<{ x: number; y: number; z: number }> = [];
  const ghoulCaves: Array<{ x: number; y: number; z: number }> = [];
  const towns: TownMetadata[] = [];

  const placedLandmarks = new Set<string>();
  const reservedFootprints: Array<{ x0: number; z0: number; x1: number; z1: number; key: string }> = [];
  const pendingNewDecals: WallDecalPlacement[] = [];
  const pendingNewLoot: WorldLootItem[] = [];
  const pendingNewContainers: WorldContainer[] = [];
  const pendingNewProps: WorldPropPlacement[] = [];
  const pendingNewTowns: TownMetadata[] = [];
  const landmarkCache = new Map<number, LandmarkPlacement[]>();
  const spawnedRoadCars = new Set<number>();
  let activeColLandmarks: LandmarkPlacement[] | null = null;

  const registerPoiUnique = (poi: WorldPoiMetadata): void => {
    const idx = pois.findIndex((p) => p.name === poi.name && p.kind === poi.kind);
    if (idx >= 0) {
      pois[idx] = poi;
    } else {
      pois.push(poi);
    }
  };

  const registerLoot = (item: WorldLootItem): void => {
    worldLoot.push(item);
    pendingNewLoot.push(item);
  };

  const registerContainer = (c: WorldContainer): void => {
    const isBedroll = c.kind === 'bedroll';
    const isSolidAt = (tx: number, tz: number) =>
      world.isSolid(Math.floor(tx / VOXEL_SIZE), Math.floor((c.y + 0.2) / VOXEL_SIZE), Math.floor(tz / VOXEL_SIZE));
    const overlapsExisting = (tx: number, tz: number) =>
      isSolidAt(tx, tz) ||
      containers.some((o) => {
        if (Math.abs(o.y - c.y) >= 1.1) return false;
        const dx = o.x - tx;
        const dz = o.z - tz;
        return dx * dx + dz * dz < 0.8464;
      }) ||
      props.some((p) => {
        if (p.kind === 'skeleton' || p.kind.startsWith('corpse_')) return false;
        if (p.kind === 'canvas_tent' && isBedroll) return false;
        if (Math.abs(p.y - c.y) >= 1.4) return false;
        const minDist = p.kind.startsWith('broken_') ? 2.15 : 0.78;
        const dx = p.x - tx;
        const dz = p.z - tz;
        return dx * dx + dz * dz < minDist * minDist;
      });
    let placeX = c.x;
    let placeZ = c.z;
    if (overlapsExisting(placeX, placeZ)) {
      const nudges: ReadonlyArray<[number, number]> = [
        [0.65, 0], [-0.65, 0], [0, 0.65], [0, -0.65],
        [0.85, 0.85], [-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85],
        [1.25, 0], [-1.25, 0], [0, 1.25], [0, -1.25],
      ];
      let placed = false;
      for (const [ox, oz] of nudges) {
        const tx = c.x + ox;
        const tz = c.z + oz;
        if (!overlapsExisting(tx, tz)) {
          placeX = tx;
          placeZ = tz;
          placed = true;
          break;
        }
      }
      if (!placed) return;
    }
    const finalC: WorldContainer = placeX === c.x && placeZ === c.z ? c : { ...c, x: placeX, z: placeZ };
    containers.push(finalC);
    pendingNewContainers.push(finalC);
  };

  const registerProp = (p: WorldPropPlacement): void => {
    const isVehicle =
      p.kind === 'broken_pickup' ||
      p.kind === 'broken_sedan' ||
      p.kind === 'broken_ambulance' ||
      p.kind === 'moving_truck';
    if (isVehicle) {
      // Strictly reject any vehicle spawning inside a building, wall, door, or under a low roof
      if (!isVehiclePoseClearOfBuildings(world, p.x, p.y, p.z, p.yaw, p.kind as 'broken_pickup' | 'broken_sedan' | 'broken_ambulance' | 'moving_truck')) {
        return;
      }
      // Also prevent vehicles from spawning directly on top of another vehicle
      const overlapVeh = props.some((o) => {
        if (
          o.kind !== 'broken_pickup' &&
          o.kind !== 'broken_sedan' &&
          o.kind !== 'broken_ambulance' &&
          o.kind !== 'moving_truck'
        ) {
          return false;
        }
        const dx = o.x - p.x;
        const dz = o.z - p.z;
        return dx * dx + dz * dz < 19.36; // 4.4m center separation
      });
      if (overlapVeh) return;
    }
    const isExempt =
      p.kind === 'skeleton' ||
      p.kind === 'corpse_survivor' ||
      p.kind === 'corpse_worker' ||
      p.kind === 'crashed_plane' ||
      isVehicle ||
      p.kind === 'street_sign' ||
      p.kind === 'street_lamp';
    if (!isExempt) {
      const clashContainer = containers.some((c) => {
        if (Math.abs(c.y - p.y) >= 1.1) return false;
        const dx = c.x - p.x;
        const dz = c.z - p.z;
        return dx * dx + dz * dz < 0.6084;
      });
      const clashProp = props.some(
        (o) => {
          if (
            o.kind === 'skeleton' ||
            o.kind.startsWith('corpse_') ||
            o.kind.startsWith('broken_') ||
            o.kind === 'moving_truck' ||
            Math.abs(o.y - p.y) >= 1.1
          ) {
            return false;
          }
          const dx = o.x - p.x;
          const dz = o.z - p.z;
          return dx * dx + dz * dz < 0.7225;
        },
      );
      if (clashContainer || clashProp) return;
    }
    props.push(p);
    pendingNewProps.push(p);
  };

  const getLandmarksForCell = (cx: number, cz: number): LandmarkPlacement[] => {
    const k = (cx + 16384) * 32768 + (cz + 16384);
    let list = landmarkCache.get(k);
    if (!list) {
      if (landmarkCache.size >= 256) {
        const oldestKey = landmarkCache.keys().next().value;
        if (oldestKey !== undefined) landmarkCache.delete(oldestKey);
      }
      list = computeCellLandmarks(cx, cz, effSeed);
      landmarkCache.set(k, list);
    }
    return list;
  };

  const getNearbyLandmarks = (vx: number, vz: number): LandmarkPlacement[] => {
    const cX = Math.floor(vx / MACRO_CELL_VX);
    const cZ = Math.floor(vz / MACRO_CELL_VX);
    const res: LandmarkPlacement[] = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cell = getLandmarksForCell(cX + dx, cZ + dz);
        for (let i = 0; i < cell.length; i++) res.push(cell[i]);
      }
    }
    // Always include cell (0,0) when within reach so the randomized guaranteed lived-in town streams cleanly!
    const cell0InRange = Math.abs(cX) <= 1 && Math.abs(cZ) <= 1;
    if (!cell0InRange && Math.abs(cX) <= 6 && Math.abs(cZ) <= 6) {
      const core = getLandmarksForCell(0, 0);
      for (let i = 0; i < core.length; i++) res.push(core[i]);
    }
    return res;
  };

  // Plane Crash opening clearing sits isolated on guaranteed dry, FLAT high ground with full shoreline buffer!
  let crashClearVx = 120;
  let crashClearVz = 120;
  const scoreCrashFlatness = (vx: number, vz: number): number => {
    let minH = Infinity;
    let maxH = -Infinity;
    for (let dx = -12; dx <= 12; dx += 6) {
      for (let dz = -10; dz <= 10; dz += 5) {
        const h = sampleInfiniteTerrainHeightVy(vx + dx, vz + dz, effSeed);
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
    }
    return maxH - minH;
  };
  const isCrashDryAndFlat =
    isStructureFootprintDry(crashClearVx, crashClearVz, 'crash', effSeed, STRUCTURE_SHORE_BUFFER_VX) &&
    scoreCrashFlatness(crashClearVx, crashClearVz) <= 3;
  if (!isCrashDryAndFlat) {
    let bestSpread = Infinity;
    let bestX = crashClearVx;
    let bestZ = crashClearVz;
    let foundDry = false;
    for (let r = 8; r <= 440; r += 8) {
      for (let a = 0; a < 16; a++) {
        const tx = Math.round(120 + Math.cos((a / 16) * Math.PI * 2) * r);
        const tz = Math.round(120 + Math.sin((a / 16) * Math.PI * 2) * r);
        if (!isStructureFootprintDry(tx, tz, 'crash', effSeed, STRUCTURE_SHORE_BUFFER_VX)) continue;
        const spread = scoreCrashFlatness(tx, tz);
        if (!foundDry || spread < bestSpread) {
          bestSpread = spread;
          bestX = tx;
          bestZ = tz;
          foundDry = true;
        }
        if (spread <= 2) break;
      }
      if (foundDry && bestSpread <= 2) break;
    }
    if (!foundDry) {
      // Wide deterministic fallback grid search — NEVER place the plane crash on or near water!
      for (let ring = 460; ring <= 1200 && !foundDry; ring += 20) {
        for (let a = 0; a < 24; a++) {
          const tx = Math.round(120 + Math.cos((a / 24) * Math.PI * 2) * ring);
          const tz = Math.round(120 + Math.sin((a / 24) * Math.PI * 2) * ring);
          if (isStructureFootprintDry(tx, tz, 'crash', effSeed, STRUCTURE_SHORE_BUFFER_VX)) {
            bestX = tx;
            bestZ = tz;
            foundDry = true;
            break;
          }
        }
      }
    }
    crashClearVx = bestX;
    crashClearVz = bestZ;
  }
  reservedFootprints.push({
    x0: crashClearVx - 24,
    z0: crashClearVz - 16,
    x1: crashClearVx + 18,
    z1: crashClearVz + 16,
    key: 'crash_clearing',
  });

  // Exact padded exclusion footprints for EVERY landmark (+7 voxel buffer so ZERO tree trunks or canopies EVER touch a house or float!)
  const isInsideAnyLandmarkClearZone = (vx: number, vz: number, extraPad = 0): boolean => {
    if (
      vx >= crashClearVx - 26 - extraPad &&
      vx <= crashClearVx + 20 + extraPad &&
      vz >= crashClearVz - 18 - extraPad &&
      vz <= crashClearVz + 18 + extraPad
    ) {
      return true;
    }
    const list = activeColLandmarks ?? getNearbyLandmarks(vx, vz);
    for (let i = 0; i < list.length; i++) {
      const lm = list[i];
      if (lm.kind === 'ranch_farm') {
        const pad = 7 + extraPad;
        if (vx >= lm.vx - 48 - pad && vx <= lm.vx + 36 + pad && vz >= lm.vz - 24 - pad && vz <= lm.vz + 24 + pad) {
          return true;
        }
      } else if (lm.kind === 'frontier_town') {
        const pad = 8 + extraPad;
        if (
          Math.abs(vx - lm.vx) <= TOWN_HALF_SPAN_X + pad &&
          Math.abs(vz - lm.vz) <= TOWN_HALF_SPAN_Z + pad
        ) {
          return true;
        }
      } else if (lm.kind === 'uranium_mine') {
        if (vx >= lm.vx - 14 - extraPad && vx <= lm.vx + 14 + extraPad && vz >= lm.vz - 30 - extraPad && vz <= lm.vz + 10 + extraPad) {
          return true;
        }
      } else if (lm.kind === 'watchtower') {
        const pad = 12 + extraPad;
        if (Math.abs(vx - lm.vx) <= pad && Math.abs(vz - lm.vz) <= pad) return true;
      } else if (lm.kind === 'ranger_cabin') {
        const pad = 13 + extraPad;
        if (Math.abs(vx - lm.vx) <= pad && Math.abs(vz - lm.vz) <= pad) return true;
      } else {
        const pad = lm.radiusVx + 6 + extraPad;
        if (Math.abs(vx - lm.vx) <= pad && Math.abs(vz - lm.vz) <= pad) return true;
      }
    }
    return false;
  };

  // Solid-wall-validated decal placement: NEVER places a floating note/poster/map!
  const registerDecal = (d: WallDecalPlacement): void => {
    const backVx = Math.floor((d.x - d.nx * 0.35) / VOXEL_SIZE);
    const backVy = Math.floor(d.y / VOXEL_SIZE);
    const backVz = Math.floor((d.z - d.nz * 0.35) / VOXEL_SIZE);
    const backingId = world.getBlock(backVx, backVy, backVz);
    const backingTr = getBlockTrait(backingId);
    if (!backingTr || !backingTr.isSolid || backingTr.isGlass || backingTr.isDoor) {
      return; // Reject floating or glass-mounted decals cleanly!
    }
    wallDecals.push(d);
    pendingNewDecals.push(d);
  };

  // Samples an optimal level pad elevation across a building footprint so structures sit naturally on volatile hills and NEVER flood!
  const samplePadBaseY = (x0: number, z0: number, x1: number, z1: number): number => {
    const mx = Math.round((x0 + x1) * 0.5);
    const mz = Math.round((z0 + z1) * 0.5);
    const samples = [
      sampleInfiniteTerrainHeightVy(mx, mz, effSeed),
      sampleInfiniteTerrainHeightVy(x0, z0, effSeed),
      sampleInfiniteTerrainHeightVy(x1, z0, effSeed),
      sampleInfiniteTerrainHeightVy(x0, z1, effSeed),
      sampleInfiniteTerrainHeightVy(x1, z1, effSeed),
    ];
    const avg = (samples[0] * 2 + samples[1] + samples[2] + samples[3] + samples[4]) / 6;
    return Math.max(WATER_LEVEL_VY + 2, Math.min(WORLD_VY - 24, Math.round(avg) + 1));
  };

  // Biome-matched natural top cover for smooth foundation slope aprons (FIXED: relative to WATER_LEVEL_VY so ZERO snow in deserts!)
  const getApronTopBlock = (x: number, z: number, targetY: number): number => {
    const b = getBiomeAt(x, z, effSeed);
    if (targetY <= WATER_LEVEL_VY - 1) {
      return b === 'ashfall_exclusion_zone' ? BLOCK_IDS.NUCLEAR_SLUDGE : BLOCK_IDS.CREEK_GRAVEL;
    }
    if (targetY >= WATER_LEVEL_VY + 24) return BLOCK_IDS.SNOW_DRIFT;
    if (b === 'alpine_ridge' || b === 'alpine_talus_ridge') {
      return targetY >= WATER_LEVEL_VY + 24 ? BLOCK_IDS.SNOW_DRIFT : BLOCK_IDS.ALPINE_SCREE;
    }
    if (b === 'red_badlands') {
      return targetY > WATER_LEVEL_VY + 6 ? BLOCK_IDS.RED_DESERT_SANDSTONE : BLOCK_IDS.RED_DESERT_SAND;
    }
    if (b === 'conifer_forest') return BLOCK_IDS.PINE_DUFF;
    if (b === 'river_meadow') return BLOCK_IDS.MEADOW_SOD;
    if (b === 'scorched_timber_burn') return BLOCK_IDS.CHARRED_DUFF;
    if (b === 'alkali_salt_flats') return BLOCK_IDS.ALKALINE_CRUST;
    if (b === 'peat_bog_mire') return BLOCK_IDS.PEAT_MOSS;
    if (b === 'ashfall_exclusion_zone') return BLOCK_IDS.VOLCANIC_ASH;
    if (b === 'flooded_quarry_flats') return BLOCK_IDS.MADISON_LIMESTONE;
    return BLOCK_IDS.HIGH_PLAINS_LOAM;
  };

  // Solid grounded foundation pad: deep subsurface earth/stone fill + biome-natural yard surface
  // + smooth wide quintic-eased slope transition apron so surrounding hills ramp organically into flat pads!
  const levelFoundationPad = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    floorY: number,
    clearHeight = 22,
    surfaceBlock?: number,
    apronOverride?: number,
  ): void => {
    const subFillBlock =
      surfaceBlock === BLOCK_IDS.RED_DESERT_SANDSTONE || surfaceBlock === BLOCK_IDS.RED_DESERT_SAND
        ? BLOCK_IDS.RED_DESERT_SANDSTONE
        : BLOCK_IDS.DRY_BENTONITE_CLAY;
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const gy = sampleInfiniteTerrainHeightVy(x, z, effSeed);
        const startY = Math.max(2, Math.min(gy - 3, floorY - 16));
        const topYardBlock = surfaceBlock ?? getApronTopBlock(x, z, floorY - 1);
        for (let y = startY; y < floorY; y++) {
          world.setBlock(x, y, z, y === floorY - 1 ? topYardBlock : subFillBlock, false);
        }
        const maxClearY = Math.min(WORLD_VY - 2, Math.max(floorY + Math.max(clearHeight, 22), gy + 6));
        for (let y = floorY; y <= maxClearY; y++) {
          world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
        }
      }
    }
    // Smooth wide quintic slope apron blending flat pad cleanly into surrounding natural terrain
    const padSpan = Math.max(x1 - x0, z1 - z0);
    const apron = apronOverride ?? (padSpan >= 90 ? 18 : padSpan >= 40 ? 12 : 10);
    for (let z = z0 - apron; z <= z1 + apron; z++) {
      for (let x = x0 - apron; x <= x1 + apron; x++) {
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1) continue;
        const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
        const dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0;
        // Euclidean corner distance avoids harsh boxy diamond ridges around town corners
        const dist = Math.hypot(dx, dz);
        if (dist > apron + 0.5) continue;
        const gy = sampleInfiniteTerrainHeightVy(x, z, effSeed);
        const t = Math.max(0, Math.min(1, dist / (apron + 1)));
        // C2-continuous quintic smootherstep for silky terrain ramping
        const smoothT = t * t * t * (t * (t * 6 - 15) + 10);
        const targetY = Math.round(floorY - 1 + (gy - (floorY - 1)) * smoothT);
        const topBlock = getApronTopBlock(x, z, targetY);
        const apronClearTop = Math.min(WORLD_VY - 2, Math.max(floorY + clearHeight, gy + 26));
        if (targetY > gy) {
          for (let y = Math.max(2, gy - 1); y <= targetY; y++) {
            const existing = world.getBlock(x, y, z);
            if (existing !== BLOCK_IDS.AIR && !world.isNaturalTerrainBlock(existing) && existing !== BLOCK_IDS.SNOWMELT_WATER) continue;
            world.setBlock(x, y, z, y === targetY ? topBlock : subFillBlock, false);
          }
          for (let y = targetY + 1; y <= apronClearTop; y++) {
            const existing = world.getBlock(x, y, z);
            if (existing === BLOCK_IDS.AIR) continue;
            const tr = getBlockTrait(existing);
            // NEVER slice off walls, roofs, fences, doors, or roads of neighboring buildings inside the slope apron!
            if (!world.isNaturalTerrainBlock(existing) && existing !== BLOCK_IDS.SNOWMELT_WATER && !tr?.isFoliage) continue;
            world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
          }
        } else if (targetY < gy) {
          const existingTop = world.getBlock(x, targetY, z);
          if (existingTop === BLOCK_IDS.AIR || world.isNaturalTerrainBlock(existingTop) || existingTop === BLOCK_IDS.SNOWMELT_WATER) {
            world.setBlock(x, targetY, z, topBlock, false);
          }
          for (let y = targetY + 1; y <= apronClearTop; y++) {
            const existing = world.getBlock(x, y, z);
            if (existing === BLOCK_IDS.AIR) continue;
            const tr = getBlockTrait(existing);
            if (!world.isNaturalTerrainBlock(existing) && existing !== BLOCK_IDS.SNOWMELT_WATER && !tr?.isFoliage) continue;
            world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
          }
        }
      }
    }
  };

  // Pours structural concrete/stone footing strictly UNDER a building's walls & interior down to solid ground (ZERO floating hillside corners!)
  const pourBuildingFooting = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    floorY: number,
    footingBlock: number = BLOCK_IDS.POURED_CONCRETE,
  ): void => {
    const minY = Math.max(2, floorY - 18);
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const isEdge = x === x0 || x === x1 || z === z0 || z === z1;
        for (let y = floorY - 1; y >= minY; y--) {
          const cur = world.getBlock(x, y, z);
          if (!isEdge && y < floorY - 4 && cur !== BLOCK_IDS.AIR && cur !== BLOCK_IDS.SNOWMELT_WATER) {
            break;
          }
          if (y < floorY - 4 && cur !== BLOCK_IDS.AIR && cur !== BLOCK_IDS.SNOWMELT_WATER && !getBlockTrait(cur)?.isFoliage) {
            break;
          }
          world.setBlock(x, y, z, footingBlock, false);
        }
      }
    }
  };

  // Builds a realistic 2-voxel-wide × 4-voxel-tall (1.0m × 2.0m) Double Door framed cleanly!
  const buildDoubleDoor = (
    dx0: number,
    floorY: number,
    z: number,
    doorId: number,
    frameId: number = BLOCK_IDS.PINE_TIMBER_POST,
  ): void => {
    for (let y = 0; y <= 3; y++) {
      world.setBlock(dx0, floorY + y, z, doorId, false);
      world.setBlock(dx0 + 1, floorY + y, z, doorId, false);
      world.setBlock(dx0 - 1, floorY + y, z, frameId, false);
      world.setBlock(dx0 + 2, floorY + y, z, frameId, false);
    }
    // Solid lintel above double doorway
    for (let x = dx0 - 1; x <= dx0 + 2; x++) {
      world.setBlock(x, floorY + 4, z, frameId, false);
    }
  };

  // Helper: Builds a tall, grounded Frontier Fire Watch Tower with a WIDE 2-BLOCK CLIMBABLE LADDER + 2×2 HATCH!
  const stampWatchTower = (lm: LandmarkPlacement): void => {
    const cx = lm.vx;
    const cz = lm.vz;
    const baseY = samplePadBaseY(cx - 4, cz - 4, cx + 4, cz + 4);
    levelFoundationPad(cx - 5, cz - 5, cx + 5, cz + 5, baseY, 26);
    pourBuildingFooting(cx - 3, cz - 3, cx + 3, cz + 3, baseY, BLOCK_IDS.COBBLESTONE_WALL);

    const towerH = 14; // 7m tall timber lookout!
    const corners: Array<[number, number]> = [
      [cx - 3, cz - 3],
      [cx + 3, cz - 3],
      [cx - 3, cz + 3],
      [cx + 3, cz + 3],
    ];
    for (const [px, pz] of corners) {
      for (let y = 0; y <= towerH; y++) {
        world.setBlock(px, baseY + y, pz, BLOCK_IDS.PINE_TIMBER_POST, false);
      }
    }
    // Cross-bracing rings
    for (const braceY of [4, 9]) {
      for (let x = cx - 3; x <= cx + 3; x++) {
        world.setBlock(x, baseY + braceY, cz - 3, BLOCK_IDS.PINE_LUMBER_WALL, false);
        world.setBlock(x, baseY + braceY, cz + 3, BLOCK_IDS.PINE_LUMBER_WALL, false);
      }
      for (let z = cz - 3; z <= cz + 3; z++) {
        world.setBlock(cx - 3, baseY + braceY, z, BLOCK_IDS.PINE_LUMBER_WALL, false);
        world.setBlock(cx + 3, baseY + braceY, z, BLOCK_IDS.PINE_LUMBER_WALL, false);
      }
    }
    // Clean CENTRAL 2-WIDE VERTICAL LADDER shaft straight up into a spacious 2×2 deck hatch!
    const deckY = baseY + towerH;
    for (let y = 0; y < towerH; y++) {
      world.setBlock(cx, baseY + y, cz - 1, BLOCK_IDS.PINE_TIMBER_POST, false); // twin support spine
      world.setBlock(cx + 1, baseY + y, cz - 1, BLOCK_IDS.PINE_TIMBER_POST, false);
      world.setBlock(cx, baseY + y, cz, BLOCK_IDS.WOOD_LADDER, false);
      world.setBlockFacing(cx, baseY + y, cz, 0);
      world.setBlock(cx + 1, baseY + y, cz, BLOCK_IDS.WOOD_LADDER, false);
      world.setBlockFacing(cx + 1, baseY + y, cz, 0);
      // Guarantee unobstructed climbing shaft in front of the ladder
      world.setBlock(cx, baseY + y, cz + 1, BLOCK_IDS.AIR, false);
      world.setBlock(cx + 1, baseY + y, cz + 1, BLOCK_IDS.AIR, false);
    }

    // Lookout catwalk & panoramic clear glass cab with a full 2×2 (1m × 1m) climb-through hatch!
    for (let x = cx - 4; x <= cx + 4; x++) {
      for (let z = cz - 4; z <= cz + 4; z++) {
        const inHatch = (x === cx || x === cx + 1) && (z === cz || z === cz + 1);
        if (inHatch) {
          // 2×2 hinged wooden trapdoor opening directly atop the twin ladder!
          world.setBlock(x, deckY, z, BLOCK_IDS.WOOD_TRAPDOOR_CLOSED, false);
        } else {
          world.setBlock(x, deckY, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
        }
      }
    }
    for (let x = cx - 4; x <= cx + 4; x++) {
      world.setBlock(x, deckY + 1, cz - 4, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
      world.setBlock(x, deckY + 1, cz + 4, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    }
    for (let z = cz - 4; z <= cz + 4; z++) {
      world.setBlock(cx - 4, deckY + 1, z, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
      world.setBlock(cx + 4, deckY + 1, z, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    }
    for (let y = 1; y <= 4; y++) {
      for (let x = cx - 3; x <= cx + 3; x++) {
        for (let z = cz - 3; z <= cz + 3; z++) {
          const onEdge = x === cx - 3 || x === cx + 3 || z === cz - 3 || z === cz + 3;
          if (!onEdge) continue;
          const isCorner = (x === cx - 3 || x === cx + 3) && (z === cz - 3 || z === cz + 3);
          const isDoor = z === cz + 3 && (x === cx || x === cx + 1) && y <= 4;
          if (isDoor) {
            world.setBlock(x, deckY + y, z, BLOCK_IDS.PINE_DOOR_PANEL, false);
          } else if (isCorner) {
            world.setBlock(x, deckY + y, z, BLOCK_IDS.PINE_TIMBER_POST, false);
          } else if (y === 2 || y === 3) {
            world.setBlock(x, deckY + y, z, BLOCK_IDS.GLASS_CLEAR, false);
          } else {
            world.setBlock(x, deckY + y, z, BLOCK_IDS.WEATHERED_SHIPLAP, false);
          }
        }
      }
    }
    // Pitched slate roof with top-half & bottom-half SLATE_ROOF_SLAB eaves for realistic thin overhangs
    for (let ry = 0; ry < 3; ry++) {
      const r = 4 - ry;
      for (let x = cx - r; x <= cx + r; x++) {
        for (let z = cz - r; z <= cz + r; z++) {
          const onRim = Math.abs(x - cx) === r || Math.abs(z - cz) === r;
          const roofY = deckY + 5 + ry;
          if (onRim && ry < 2) {
            world.setBlock(x, roofY, z, BLOCK_IDS.SLATE_ROOF_SLAB, false);
            world.setSlabHalf(x, roofY, z, ry === 0 ? 'top' : 'bottom');
          } else {
            world.setBlock(x, roofY, z, BLOCK_IDS.SLATE_ROOF_TILE, false);
          }
        }
      }
    }
    world.setBlock(cx - 2, deckY + 1, cz + 1, BLOCK_IDS.BOOKSHELF_CABINET, false);

    // V10 Base Details: stacked timber woodpile, supply crate, torch post & split-rail perimeter corner posts
    world.setBlock(cx - 2, baseY, cz - 2, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
    world.setBlock(cx - 1, baseY, cz - 2, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
    world.setBlock(cx - 2, baseY + 1, cz - 2, BLOCK_IDS.PINE_TIMBER_POST, false);
    world.setBlock(cx + 2, baseY, cz - 2, BLOCK_IDS.MILITARY_SUPPLY_CRATE, false);
    world.setBlock(cx - 2, baseY, cz + 2, BLOCK_IDS.TORCH_POST, false);
    world.setBlock(cx - 4, baseY, cz - 4, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    world.setBlock(cx + 4, baseY, cz - 4, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    world.setBlock(cx - 4, baseY, cz + 4, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    world.setBlock(cx + 4, baseY, cz + 4, BLOCK_IDS.SPLIT_RAIL_FENCE, false);

    registerContainer(
      makeContainer('footlocker', 'USFS Lookout Locker', (cx + 2.3) * VOXEL_SIZE, (deckY + 1) * VOXEL_SIZE, (cz + 2.0) * VOXEL_SIZE, 0.3, 'military'),
    );
    registerContainer(
      makeContainer('crate', 'Lookout Reserve Crate', (cx - 2.4) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 0.3) * VOXEL_SIZE, 0, 'civilian'),
    );

    // Solidly backed onto the central timber support post at (cx, baseY+2, cz-1)!
    registerDecal({
      id: `tower_map_${lm.key}`,
      x: (cx + 0.5) * VOXEL_SIZE,
      y: (baseY + 2.5) * VOXEL_SIZE,
      z: (cz - 1.04) * VOXEL_SIZE,
      nx: 0,
      nz: -1,
      kind: 'map',
      title: `${lm.title} Survey`,
      body: 'USFS Lookout Log: Climb the central ladder to the observation deck. Check the footlocker for binoculars, watch & cold gear.',
    });
    registerDecal({
      id: `tower_log_${lm.key}`,
      x: (cx - 2.8) * VOXEL_SIZE,
      y: (deckY + 2.4) * VOXEL_SIZE,
      z: (cz - 1.96) * VOXEL_SIZE,
      nx: 1,
      nz: 0,
      kind: 'note',
      title: 'Day 14 Smoke Spotter Entry',
      body: 'Saw ash plume rising past the northern ridge before radios died. Left spare rounds by the reloading bench. Keep the hatch bolted at night.',
    });

    // Lookout tower ground loot: Suppressed .300 BLK or Bolt Rifle + Ammo Can + Medkit!
    const towerGun = lm.key.includes('ne') ? 'wpn_ar15_556' : 'wpn_300blk_suppressed';
    registerLoot(
      createWorldLootItem({
        kind: 'gun',
        x: (cx + 1.2) * VOXEL_SIZE,
        y: deckY * VOXEL_SIZE,
        z: (cz - 1.2) * VOXEL_SIZE,
        yaw: 0.7,
        label: FIREARM_DISPLAY_LABELS[towerGun],
        weaponCode: towerGun,
      }),
    );
    registerLoot(
      createWorldLootItem({
        kind: 'ammo',
        x: (cx - 1.4) * VOXEL_SIZE,
        y: deckY * VOXEL_SIZE,
        z: (cz + 1.2) * VOXEL_SIZE,
        yaw: 0.2,
        label: 'Military Ammo Can (+18)',
        ammoAmount: 18,
      }),
    );

    clearDoorApproach(world, cx, baseY, cz + 1, 0, 1, 2, 5);
    registerPoiUnique({
      name: lm.title,
      x: cx * VOXEL_SIZE,
      y: deckY * VOXEL_SIZE,
      z: cz * VOXEL_SIZE,
      role: 'Fire Lookout Watchtower & Ammo Bench',
      kind: 'watchtower',
    });
  };

  // Helper: Procedural Regional American Farm & Homestead (4 layouts, varied barns/silos/crops/houses, strict biome terrain!)
  const stampRanchAndBarn = (lm: LandmarkPlacement): void => {
    const farmBiome = getBiomeAt(lm.vx, lm.vz, effSeed);
    stampProceduralFarm(structCtx, lm.vx, lm.vz, lm.title, farmBiome, samplePadBaseY);
  };

  // Helper: Expanded Procedural American Town (turning/dead-end roads, civic/commercial buildings, water tower, abandoned variants)
  const stampFrontierTown = (lm: LandmarkPlacement): void => {
    const townBiome = getBiomeAt(lm.vx, lm.vz, effSeed);
    const townY = samplePadBaseY(
      lm.vx - TOWN_HALF_SPAN_X + 6,
      lm.vz - TOWN_HALF_SPAN_Z + 6,
      lm.vx + TOWN_HALF_SPAN_X - 6,
      lm.vz + TOWN_HALF_SPAN_Z - 6,
    );
    stampProceduralTown(structCtx, lm.vx, lm.vz, lm.title, townBiome, townY, lm.forceAbandoned);
  };

  // Helper: Backcountry Ranger Cabin (Regional Materials, Slanted Roof, Grounded Campfire & Oriented Steps)
  const stampRangerCabin = (lm: LandmarkPlacement): void => {
    const x0 = lm.vx - 5;
    const z0 = lm.vz - 5;
    const x1 = lm.vx + 5;
    const z1 = lm.vz + 5;
    const y0 = samplePadBaseY(x0, z0, x1, z1);
    const rBiome = getBiomeAt(lm.vx, lm.vz, effSeed);
    const rTheme = getRegionalTheme(rBiome);
    const rWall = rTheme.wallPrimary[Math.abs(lm.vx + lm.vz) % rTheme.wallPrimary.length];
    levelFoundationPad(x0 - 2, z0 - 2, x1 + 2, z1 + 5, y0, 16);
    pourBuildingFooting(x0, z0, x1, z1, y0, rTheme.foundation);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        world.setBlock(x, y0 - 1, z, rTheme.floorInterior, false);
      }
    }
    for (let y = 0; y <= 4; y++) {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const onWall = x === x0 || x === x1 || z === z0 || z === z1;
          if (!onWall) continue;
          if (z === z1 && (x === lm.vx || x === lm.vx + 1) && y <= 3) continue;
          const isWin = y === 2 && ((x === x0 || x === x1) && z === lm.vz);
          world.setBlock(x, y0 + y, z, isWin ? rTheme.glass : rWall, false);
        }
      }
    }
    buildDoubleDoor(lm.vx, y0, z1, BLOCK_IDS.PINE_DOOR_PANEL);
    world.setBlock(lm.vx, y0 - 1, z1 + 1, BLOCK_IDS.PINE_STAIRS, false);
    world.setBlockFacing(lm.vx, y0 - 1, z1 + 1, 0);
    world.setBlock(lm.vx + 1, y0 - 1, z1 + 1, BLOCK_IDS.PINE_STAIRS, false);
    world.setBlockFacing(lm.vx + 1, y0 - 1, z1 + 1, 0);
    clearDoorApproach(world, lm.vx, y0, z1, 0, 1, 2, 5, getApronTopBlock(lm.vx, z1 + 3, y0 - 1));

    const eaveSlabId = rTheme.roofStair === BLOCK_IDS.SLATE_ROOF_STAIRS ? BLOCK_IDS.SLATE_ROOF_SLAB : BLOCK_IDS.CEDAR_SHINGLE_SLAB;
    for (let ry = 0; ry < 3; ry++) {
      const xMin = x0 - 1 + ry;
      const xMax = x1 + 1 - ry;
      for (let x = xMin; x <= xMax; x++) {
        for (let z = z0 - 1; z <= z1 + 1; z++) {
          const roofY = y0 + 5 + ry;
          if ((x === xMin && x < lm.vx && ry < 2) || (x === xMax && x > lm.vx && ry < 2)) {
            world.setBlock(x, roofY, z, eaveSlabId, false);
            world.setSlabHalf(x, roofY, z, ry === 0 ? 'top' : 'bottom');
          } else {
            world.setBlock(x, roofY, z, rTheme.roofPitched, false);
          }
        }
      }
    }
    // Ranger cabin ceiling light + cooking bench + V10 chimney, firewood lean-to, porch torch & field diary
    world.setBlock(lm.vx, y0 + 4, lm.vz, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    world.setBlock(x1 + 2, y0, z0 + 4, BLOCK_IDS.COOKING_HERBAL_BENCH, false);
    world.setBlockFacing(x1 + 2, y0, z0 + 4, 2);
    world.setBlock(x0 + 2, y0, z1 + 2, BLOCK_IDS.CAMPFIRE_HEARTH, false);
    for (let cy = 0; cy <= 8; cy++) {
      world.setBlock(x0 + 1, y0 + cy, z0, BLOCK_IDS.COBBLESTONE_WALL, false);
    }
    world.setBlock(x0 - 1, y0, z0 + 2, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
    world.setBlock(x0 - 1, y0, z0 + 3, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
    world.setBlock(x0 - 1, y0 + 1, z0 + 2, BLOCK_IDS.PINE_TIMBER_POST, false);
    world.setBlock(lm.vx - 1, y0, z1 + 1, BLOCK_IDS.TORCH_POST, false);
    registerContainer(
      makeContainer('footlocker', 'Trailhead Gear Locker', (x1 - 1.5) * VOXEL_SIZE, y0 * VOXEL_SIZE, (z0 + 1.5) * VOXEL_SIZE, 0, 'civilian'),
    );
    registerDecal({
      id: `ranger_note_${lm.key}`,
      x: (lm.vx + 2.5) * VOXEL_SIZE,
      y: (y0 + 2.4) * VOXEL_SIZE,
      z: (z1 + 1.04) * VOXEL_SIZE,
      nx: 0,
      nz: 1,
      kind: 'note',
      title: 'Ranger Cabin — Trail Closure',
      body: 'West ridge caves are venting sulfur after the tremor. Stay on high timber until the ash clears. Dry firewood stacked on the north wall.',
    });

    registerLoot(
      createWorldLootItem({
        kind: 'gun',
        x: (lm.vx + 1.5) * VOXEL_SIZE,
        y: y0 * VOXEL_SIZE,
        z: (lm.vz - 1.5) * VOXEL_SIZE,
        yaw: 0.9,
        label: FIREARM_DISPLAY_LABELS.wpn_300blk_suppressed,
        weaponCode: 'wpn_300blk_suppressed',
      }),
    );
    registerLoot(
      createWorldLootItem({
        kind: 'bandage',
        x: (lm.vx - 1.5) * VOXEL_SIZE,
        y: y0 * VOXEL_SIZE,
        z: (lm.vz + 1.2) * VOXEL_SIZE,
        yaw: 0.1,
        label: 'Field Hemostatic Gauze',
      }),
    );

    registerPoiUnique({
      name: lm.title,
      x: lm.vx * VOXEL_SIZE,
      y: y0 * VOXEL_SIZE,
      z: lm.vz * VOXEL_SIZE,
      role: 'Backcountry Timber Cabin & Campfire',
      kind: 'ranch',
    });
  };

  const sampleNaturalSurfaceBlock = (vx: number, vz: number): number => {
    const gy = sampleInfiniteTerrainHeightVy(vx, vz, effSeed);
    const biome = getBiomeAt(vx, vz, effSeed);
    if (gy <= WATER_LEVEL_VY - 1) {
      return biome === 'ashfall_exclusion_zone' ? BLOCK_IDS.NUCLEAR_SLUDGE : BLOCK_IDS.CREEK_GRAVEL;
    }
    if (gy >= WATER_LEVEL_VY + 24) return BLOCK_IDS.SNOW_DRIFT;
    if (biome === 'alpine_ridge' || biome === 'alpine_talus_ridge') {
      return gy >= WATER_LEVEL_VY + 24 ? BLOCK_IDS.SNOW_DRIFT : BLOCK_IDS.ALPINE_SCREE;
    }
    if (biome === 'red_badlands') return gy > WATER_LEVEL_VY + 6 ? BLOCK_IDS.RED_DESERT_SANDSTONE : BLOCK_IDS.RED_DESERT_SAND;
    if (biome === 'conifer_forest') return BLOCK_IDS.PINE_DUFF;
    if (biome === 'river_meadow') return BLOCK_IDS.MEADOW_SOD;
    if (biome === 'scorched_timber_burn') return hashInt(vx, vz, effSeed + 303) > 0.35 ? BLOCK_IDS.CHARRED_DUFF : BLOCK_IDS.VOLCANIC_ASH;
    if (biome === 'alkali_salt_flats') return BLOCK_IDS.ALKALINE_CRUST;
    if (biome === 'peat_bog_mire') return hashInt(vx, vz, effSeed + 303) > 0.32 ? BLOCK_IDS.PEAT_MOSS : BLOCK_IDS.WET_BENTONITE_CLAY;
    if (biome === 'ashfall_exclusion_zone') return BLOCK_IDS.VOLCANIC_ASH;
    if (biome === 'flooded_quarry_flats') return hashInt(vx, vz, effSeed + 303) > 0.48 ? BLOCK_IDS.CREEK_GRAVEL : BLOCK_IDS.MADISON_LIMESTONE;
    return hashInt(vx, vz, effSeed + 303) > 0.45 ? BLOCK_IDS.HIGH_PLAINS_LOAM : BLOCK_IDS.SANDY_SAGE_SOIL;
  };

  const structCtx: StructureContext = {
    world,
    seed: effSeed,
    sampleHeight: (vx, vz) => Math.max(WATER_LEVEL_VY + 1, sampleInfiniteTerrainHeightVy(vx, vz, effSeed)),
    sampleSurfaceBlock: sampleNaturalSurfaceBlock,
    sampleBiome: (vx, vz) => getBiomeAt(vx, vz, effSeed),
    levelPad: levelFoundationPad,
    registerContainer,
    registerProp,
    registerLoot,
    registerPoi: registerPoiUnique,
    registerRaiderCamp: (x, y, z, label) => raiderCamps.push({ x, y, z, label }),
    registerSuburbZone: (x, y, z) => suburbZones.push({ x, y, z }),
    registerGhoulCave: (x, y, z) => ghoulCaves.push({ x, y, z }),
    registerTownMetadata: (town) => {
      const idx = towns.findIndex((t) => t.id === town.id);
      if (idx >= 0) {
        towns[idx] = town;
      } else {
        towns.push(town);
        pendingNewTowns.push(town);
      }
    },
  };

  // Helper: Red Desert Uranium Adit + Subterranean Continuity Vault Reactor Shelter!
  const stampUraniumMine = (lm: LandmarkPlacement): void => {
    const mX = lm.vx;
    const mZ = lm.vz;
    const mY = Math.max(WATER_LEVEL_VY + 2, sampleInfiniteTerrainHeightVy(mX, mZ, effSeed) + 1);
    levelFoundationPad(mX - 4, mZ - 5, mX + 4, mZ + 2, mY, 10, BLOCK_IDS.RED_DESERT_SANDSTONE);
    for (let y = 0; y <= 5; y++) {
      world.setBlock(mX - 2, mY + y, mZ, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
      world.setBlock(mX + 3, mY + y, mZ, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
      world.setBlock(mX - 2, mY + y, mZ - 3, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
      world.setBlock(mX + 3, mY + y, mZ - 3, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
    }
    for (let x = mX - 2; x <= mX + 3; x++) {
      for (let z = mZ - 4; z <= mZ; z++) {
        world.setBlock(x, mY + 6, z, BLOCK_IDS.RED_DESERT_SANDSTONE, false);
        world.setBlock(x, mY + 7, z, BLOCK_IDS.RED_DESERT_SANDSTONE, false);
      }
    }
    world.setBlock(mX + 2, mY, mZ - 3, BLOCK_IDS.URANIUM_WASTE_DRUM, false);
    world.setBlock(mX - 1, mY, mZ - 2, BLOCK_IDS.BITUMINOUS_COAL_SEAM, false);
    world.setBlock(mX + 2, mY, mZ - 1, BLOCK_IDS.GALENA_LEAD_ORE, false);

    // Carve the deep subterranean Continuity Vault Reactor Shelter where mutated Vault Security Ghouls dwell!
    stampUraniumSludgeCave(structCtx, mX, mZ, mY);

    registerDecal({
      id: `mine_warn_${lm.key}`,
      x: (mX - 1.5) * VOXEL_SIZE,
      y: (mY + 2.5) * VOXEL_SIZE,
      z: (mZ + 1.04) * VOXEL_SIZE,
      nx: 0,
      nz: 1,
      kind: 'warning',
      title: 'Continuity Vault Reactor Wing',
      body: 'Subterranean Continuity Reactor Shelter below. Equip an NBC Hazmat Suit before unsealing the coolant containment hall — mutated Vault Ghouls patrol the lower wing.',
    });

    clearDoorApproach(world, mX, mY, mZ + 1, 0, 1, 2, 5, BLOCK_IDS.RED_DESERT_SAND);
    registerPoiUnique({
      name: lm.title,
      x: mX * VOXEL_SIZE,
      y: mY * VOXEL_SIZE,
      z: mZ * VOXEL_SIZE,
      role: 'Subterranean Continuity Vault Reactor Shelter',
      kind: 'mine',
    });
  };

  let allowAsyncLandmarkQueue = false;
  let lastEvictCx = Number.NaN;
  let lastEvictCz = Number.NaN;
  const pendingLandmarkJobs: Array<{
    lm: ReturnType<typeof getNearbyLandmarks>[number];
    minCx: number;
    maxCx: number;
    minCz: number;
    maxCz: number;
    curCx: number;
    curCz: number;
  }> = [];

  const finalizeLandmarkStamp = (
    lm: ReturnType<typeof getNearbyLandmarks>[number],
    minCx: number,
    maxCx: number,
    minCz: number,
    maxCz: number,
  ): void => {
    if (lm.kind === 'watchtower') stampWatchTower(lm);
    else if (lm.kind === 'ranch_farm') stampRanchAndBarn(lm);
    else if (lm.kind === 'frontier_town') stampFrontierTown(lm);
    else if (lm.kind === 'ranger_cabin') stampRangerCabin(lm);
    else if (lm.kind === 'uranium_mine') stampUraniumMine(lm);
    else if (lm.kind === 'weed_farm') stampWeedFarm(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'campsite') stampCampsite(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'grain_silo') stampGrainSilo(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'trailer_park') stampTrailerPark(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'suburb') stampSuburbNeighborhood(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'ambulance') stampRoadsideAmbulance(structCtx, lm.vx, lm.vz);
    else if (lm.kind === 'weather_station') stampWeatherStation(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'outfitter_lodge') stampOutfitterLodge(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'mine_adit') stampMineAdit(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'prairie_chapel') stampPrairieChapel(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'raider_camp') stampRaiderCamp(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'weigh_station') stampWeighStation(structCtx, lm.vx, lm.vz, lm.title);
    else if (lm.kind === 'vault_bunker') {
      stampVaultBunker(structCtx, lm.vx, lm.vz, lm.title, (lm.variant ?? 0) === 0 ? 'hidden_shed' : 'surface_hatch');
    }

    // Universally seal any missing 1-block AIR gap directly above doors inside the stamped landmark bounds
    sealDoorTopGaps(
      world,
      minCx * SUBCHUNK_SIZE,
      0,
      minCz * SUBCHUNK_SIZE,
      (maxCx + 1) * SUBCHUNK_SIZE - 1,
      world.sizeY - 1,
      (maxCz + 1) * SUBCHUNK_SIZE - 1,
      {
        airId: BLOCK_IDS.AIR,
        isDoor: (id) => Boolean(getBlockTrait(id)?.isDoor),
        isSolidWall: (id) => {
          const tr = getBlockTrait(id);
          return Boolean(tr && tr.isSolid && !tr.isDoor && !tr.isFoliage && !tr.isLiquid && !tr.isGlass);
        },
        defaultLintelId: BLOCK_IDS.BARN_WOOD_WALL,
        vaultLintelId: BLOCK_IDS.REINFORCED_CONCRETE,
        isVaultDoor: (id) => id === BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED || id === BLOCK_IDS.VAULT_BLAST_DOOR_OPEN,
      },
    );

    // CRITICAL FIX: Pin every column overlapping the stamped landmark so distant chunk eviction
    // NEVER wipes buildings back to bare dirt while leaving furniture, NPCs & streetlamps behind!
    for (let tcz = minCz; tcz <= maxCz; tcz++) {
      for (let tcx = minCx; tcx <= maxCx; tcx++) {
        world.pinColumn(tcx, tcz);
      }
    }

    // Re-mark EVERY subchunk overlapping the newly stamped landmark (+1 border chunk)
    // dirty so already-meshed chunks rebuild immediately — eliminates half-loaded barns & missing cabin walls!
    for (let tcz = minCz - 1; tcz <= maxCz + 1; tcz++) {
      for (let tcx = minCx - 1; tcx <= maxCx + 1; tcx++) {
        for (let cy = 0; cy < CHUNKS_Y; cy++) {
          world.markDirtyIfLoaded(tcx, cy, tcz);
        }
      }
    }
  };

  const ensureLandmarksNearColumn = (cx: number, cz: number): void => {
    const centerVx = cx * SUBCHUNK_SIZE + 8;
    const centerVz = cz * SUBCHUNK_SIZE + 8;
    const nearby = getNearbyLandmarks(centerVx, centerVz);
    for (const lm of nearby) {
      if (placedLandmarks.has(lm.key)) continue;
      const lmDx = centerVx - lm.vx;
      const lmDz = centerVz - lm.vz;
      const lmMaxDist = lm.radiusVx + 28;
      if (lmDx * lmDx + lmDz * lmDz <= lmMaxDist * lmMaxDist) {
        const b = getStructureFootprintBounds(lm.kind);
        // Authoritative 2D Reserved Footprint Registry check — prevents ANY overlapping structures or ambulances inside buildings!
        const fpX0 = lm.vx + b.minX - 2;
        const fpZ0 = lm.vz + b.minZ - 2;
        const fpX1 = lm.vx + b.maxX + 2;
        const fpZ1 = lm.vz + b.maxZ + 2;
        let collides = false;
        for (const fp of reservedFootprints) {
          if (fpX0 <= fp.x1 && fpX1 >= fp.x0 && fpZ0 <= fp.z1 && fpZ1 >= fp.z0) {
            collides = true;
            break;
          }
        }
        if (placedLandmarks.size >= 2048) {
          const oldest = placedLandmarks.values().next().value;
          if (oldest !== undefined) placedLandmarks.delete(oldest);
        }
        placedLandmarks.add(lm.key);
        if (collides) continue;
        // Defense-in-depth stamp-time dry check: never stamp a structure onto or near water!
        if (!isStructureFootprintDry(lm.vx, lm.vz, lm.kind, effSeed, STRUCTURE_SHORE_BUFFER_VX)) continue;
        reservedFootprints.push({ x0: fpX0, z0: fpZ0, x1: fpX1, z1: fpZ1, key: lm.key });

        const apronMargin =
          lm.kind === 'frontier_town'
            ? 20
            : lm.kind === 'ranch_farm' || lm.kind === 'suburb' || lm.kind === 'trailer_park'
              ? 14
              : 12;
        const minCx = Math.floor((lm.vx + b.minX - apronMargin) / SUBCHUNK_SIZE);
        const maxCx = Math.floor((lm.vx + b.maxX + apronMargin) / SUBCHUNK_SIZE);
        const minCz = Math.floor((lm.vz + b.minZ - apronMargin) / SUBCHUNK_SIZE);
        const maxCz = Math.floor((lm.vz + b.maxZ + apronMargin) / SUBCHUNK_SIZE);
        if (allowAsyncLandmarkQueue) {
          pendingLandmarkJobs.push({ lm, minCx, maxCx, minCz, maxCz, curCx: minCx, curCz: minCz });
          continue;
        }

        // Pre-generate EVERY chunk column overlapping this landmark's true footprint + apron BEFORE stamping
        for (let tcz = minCz; tcz <= maxCz; tcz++) {
          for (let tcx = minCx; tcx <= maxCx; tcx++) {
            if (!world.isColumnGenerated(tcx, tcz)) {
              world.ensureColumn(tcx, tcz);
            }
          }
        }
        finalizeLandmarkStamp(lm, minCx, maxCx, minCz, maxCz);
      }
    }
  };

  // Dynamic-Trees-inspired recursive branching generator:
  // - Generous landmark clearance so limbs never clip/float at structure edges
  // - Flush ground-hugging tapered root flare slabs matching species bark
  // - 100% orthogonally step-connected limbs (ZERO diagonal floating logs!)
  // - Energy-driven apical dominance for conifers & forked recursive boughs for hardwoods
  // - Natural Lion's Mane, Reishi & Amanita mushroom symbiosis near shaded tree roots
  const placeTreeAt = (
    vx: number,
    vz: number,
    gy: number,
    species: 'lodgepole' | 'ponderosa' | 'giant_pine' | 'aspen' | 'cottonwood' | 'birch' | 'cedar' | 'blue_spruce',
  ): void => {
    if (gy <= WATER_LEVEL_VY || gy >= WORLD_VY - 26) return;
    if (isInsideAnyLandmarkClearZone(vx, vz, species === 'giant_pine' ? 8 : 6)) return;
    const baseSurface = world.getBlock(vx, gy, vz);
    if (!world.isNaturalTerrainBlock(baseSurface)) return;

    const placeLeafSafe = (lx: number, ly: number, lz: number, leafId: number): void => {
      if (ly <= 1 || ly >= WORLD_VY - 2) return;
      if (isInsideAnyLandmarkClearZone(lx, lz, 0)) return;
      if (world.getBlock(lx, ly, lz) === BLOCK_IDS.AIR) {
        world.setBlock(lx, ly, lz, leafId, false);
      }
    };
    const placeLogSafe = (lx: number, ly: number, lz: number, logId: number): void => {
      if (ly <= 1 || ly >= WORLD_VY - 2) return;
      if (isInsideAnyLandmarkClearZone(lx, lz, 0)) return;
      const cur = world.getBlock(lx, ly, lz);
      if (cur === BLOCK_IDS.AIR || getBlockTrait(cur)?.isTreeLeaf || getBlockTrait(cur)?.isFoliage) {
        world.setBlock(lx, ly, lz, logId, false);
      }
    };
    // Dynamic Trees orthogonal step connector: guarantees EVERY branch voxel shares a full face with its parent
    const connectBranch = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      logId: number,
    ): void => {
      let cx = x0;
      let cy = y0;
      let cz = z0;
      placeLogSafe(cx, cy, cz, logId);
      while (cx !== x1 || cy !== y1 || cz !== z1) {
        if (cx !== x1) cx += cx < x1 ? 1 : -1;
        else if (cz !== z1) cz += cz < z1 ? 1 : -1;
        else if (cy !== y1) cy += cy < y1 ? 1 : -1;
        placeLogSafe(cx, cy, cz, logId);
      }
    };
    const growCanopyCluster = (cx: number, cy: number, cz: number, radius: number, leafId: number, seedBias: number): void => {
      const ri = Math.ceil(radius);
      for (let dy = -1; dy <= 1; dy++) {
        const yScale = dy === 1 ? 0.68 : dy === -1 ? 0.78 : 1.0;
        const r = radius * yScale;
        for (let dx = -ri; dx <= ri; dx++) {
          for (let dz = -ri; dz <= ri; dz++) {
            const d = Math.hypot(dx, dz);
            const jitter = (hashInt(cx + dx, cz + dz, effSeed + (cy + dy) * 37 + seedBias) - 0.5) * 0.62;
            if (d <= r + jitter) {
              placeLeafSafe(cx + dx, cy + dy, cz + dz, leafId);
            }
          }
        }
      }
    };

    const sideDirs: readonly [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    if (species === 'giant_pine') {
      // Towering single-stem Dynamic Trees Redwood/Ponderosa (20..27 half-voxels tall!)
      // Smoothly tapers from flared base roots up through airy tiered whorls to a pointed spire!
      const h = Math.min(WORLD_VY - gy - 5, 20 + Math.floor(hashInt(vx, vz, effSeed + 2099) * 8));
      if (h < 16) return;
      for (let i = 0; i < 4; i++) {
        if (hashInt(vx + i * 11, vz - i * 7, effSeed + 2141) > 0.25) {
          const [rx, rz] = sideDirs[i];
          const rGy = sampleInfiniteTerrainHeightVy(vx + rx, vz + rz, effSeed);
          if (Math.abs(rGy - gy) <= 1 && rGy > WATER_LEVEL_VY) {
            placeLogSafe(vx + rx, rGy, vz + rz, BLOCK_IDS.PONDEROSA_LOG_SLAB);
          }
        }
      }
      // Straight continuous single-column tapering trunk (no clunky 2×2 cube tower!)
      for (let y = 1; y <= h; y++) {
        placeLogSafe(vx, gy + y, vz, BLOCK_IDS.PONDEROSA_LOG);
      }
      // Layered conifer umbrella skirts starting ~40% up, with slim horizontal boughs peeking beneath
      const crownStart = Math.max(7, Math.floor(h * 0.38));
      for (let ly = crownStart; ly <= h + 2; ly++) {
        const frac = (ly - crownStart) / Math.max(1, h + 1 - crownStart);
        const tierPhase = (ly - crownStart) % 3;
        const baseR = 3.55 * (1 - frac * 0.78);
        const r = ly >= h + 1 ? 0.55 : ly === h ? 1.15 : Math.max(0.85, baseR + (tierPhase === 0 ? 0.72 : tierPhase === 1 ? 0.15 : -0.58));
        // Slim hidden/peeking horizontal branch arms under every wide skirt tier
        if (tierPhase === 0 && ly < h - 1 && r >= 1.9) {
          const armLen = Math.min(3, Math.max(1, Math.floor(r * 0.72)));
          const rot = Math.floor(ly * 3 + hashInt(vx, vz, effSeed + 2213) * 4) % 4;
          for (let k = 0; k < 2; k++) {
            const [bdx, bdz] = sideDirs[(rot + k * 2) % 4];
            for (let s = 1; s <= armLen; s++) {
              placeLogSafe(vx + bdx * s, gy + ly - 1, vz + bdz * s, BLOCK_IDS.PONDEROSA_LOG);
            }
          }
        }
        const ri = Math.ceil(r);
        for (let dx = -ri; dx <= ri; dx++) {
          for (let dz = -ri; dz <= ri; dz++) {
            if (dx === 0 && dz === 0 && ly <= h) continue;
            const d = Math.hypot(dx, dz);
            const jitter = (hashInt(vx + dx, vz + dz, effSeed + ly * 41) - 0.5) * 0.45;
            if (d <= r + jitter) placeLeafSafe(vx + dx, gy + ly, vz + dz, BLOCK_IDS.PONDEROSA_NEEDLES);
          }
        }
      }
      placeLeafSafe(vx, gy + h + 3, vz, BLOCK_IDS.PONDEROSA_NEEDLES);
      return;
    }

    const logId =
      species === 'aspen'
        ? BLOCK_IDS.QUAKING_ASPEN_LOG
        : species === 'birch'
          ? BLOCK_IDS.SILVER_BIRCH_LOG
          : species === 'cedar'
            ? BLOCK_IDS.RED_CEDAR_LOG
            : species === 'cottonwood'
              ? BLOCK_IDS.PLAINS_COTTONWOOD_LOG
              : species === 'ponderosa'
                ? BLOCK_IDS.PONDEROSA_LOG
                : species === 'blue_spruce'
                  ? BLOCK_IDS.ENGELMANN_SPRUCE_LOG
                  : BLOCK_IDS.LODGEPOLE_LOG;
    const logSlabId =
      species === 'aspen'
        ? BLOCK_IDS.QUAKING_ASPEN_LOG_SLAB
        : species === 'birch'
          ? BLOCK_IDS.SILVER_BIRCH_LOG_SLAB
          : species === 'cedar'
            ? BLOCK_IDS.RED_CEDAR_LOG_SLAB
            : species === 'cottonwood'
              ? BLOCK_IDS.COTTONWOOD_LOG_SLAB
              : species === 'ponderosa'
                ? BLOCK_IDS.PONDEROSA_LOG_SLAB
                : species === 'blue_spruce'
                  ? BLOCK_IDS.ENGELMANN_SPRUCE_LOG_SLAB
                  : BLOCK_IDS.LODGEPOLE_LOG_SLAB;
    const leafId =
      species === 'aspen' || species === 'birch'
        ? BLOCK_IDS.QUAKING_ASPEN_LEAVES
        : species === 'cottonwood'
          ? BLOCK_IDS.PLAINS_COTTONWOOD_LEAVES
          : species === 'ponderosa'
            ? BLOCK_IDS.PONDEROSA_NEEDLES
            : species === 'cedar'
              ? BLOCK_IDS.DOUGLAS_FIR_NEEDLES
              : species === 'blue_spruce'
                ? BLOCK_IDS.BLUE_SPRUCE_NEEDLES
                : BLOCK_IDS.LODGEPOLE_NEEDLES;

    const treeHash = hashInt(vx, vz, effSeed + 2011);
    const jitterH = Math.floor(treeHash * 5);
    const h =
      (species === 'ponderosa' || species === 'cedar'
        ? 15
        : species === 'blue_spruce'
          ? 14
          : species === 'lodgepole'
            ? 12
            : 10) + jitterH;

    const isSnag = (species === 'lodgepole' || species === 'ponderosa') && hashInt(vx, vz, effSeed + 2909) > 0.94;

    // Ground-hugging matching-species root flare slabs around trunk base
    const rootThreshold = species === 'ponderosa' || species === 'cedar' || species === 'cottonwood' ? 0.34 : 0.56;
    for (let i = 0; i < 4; i++) {
      if (hashInt(vx + i * 13, vz, effSeed + 2917) > rootThreshold) {
        const [rdx, rdz] = sideDirs[i];
        const rx = vx + rdx;
        const rz = vz + rdz;
        const rGy = sampleInfiniteTerrainHeightVy(rx, rz, effSeed);
        if (Math.abs(rGy - gy) <= 1 && rGy > WATER_LEVEL_VY) {
          placeLogSafe(rx, rGy, rz, logSlabId);
        }
      }
    }

    // Tall straight tapering Dynamic Trees trunk (straight boles read WAY cleaner than zigzag steps!)
    const topX = vx;
    const topZ = vz;
    const leanDir: readonly [number, number] = [0, 0];
    const bendY = h + 10;
    for (let y = 1; y <= h; y++) {
      placeLogSafe(vx, gy + y, vz, logId);
    }

    // Minimal subtle lower deadwood stub on tall conifers only
    const branchRoll = hashInt(vx, vz, effSeed + 3191);
    if ((branchRoll > 0.62 || isSnag) && h >= 9) {
      const bCount = isSnag ? 2 : 1;
      for (let b = 0; b < bCount; b++) {
        const by = 4 + Math.floor(hashInt(vx + b * 7, vz, effSeed + 3307) * Math.max(2, Math.floor(h * 0.3)));
        const [bdx, bdz] = sideDirs[(Math.floor(branchRoll * 17) + b * 2) % 4];
        if (
          !isInsideAnyLandmarkClearZone(vx + bdx, vz + bdz, 0) &&
          world.getBlock(vx + bdx, gy + by, vz + bdz) === BLOCK_IDS.AIR
        ) {
          world.setBlock(vx + bdx, gy + by, vz + bdz, BLOCK_IDS.TREE_SIDE_BRANCH, false);
        }
      }
    }

    if (!isSnag) {
      const isConifer =
        species === 'lodgepole' || species === 'ponderosa' || species === 'cedar' || species === 'blue_spruce';
      if (isConifer) {
        // Authentic Dynamic Trees tiered conifer: clean tall lower bole + crisp wide-to-point layered needle skirts!
        const crownStart = Math.max(6, Math.floor(h * 0.40));
        const asymX = (hashInt(vx, vz, effSeed + 3407) - 0.5) * 0.35;
        const asymZ = (hashInt(vx, vz, effSeed + 3413) - 0.5) * 0.35;
        for (let ly = crownStart; ly <= h + 2; ly++) {
          const frac = (ly - crownStart) / Math.max(1, h + 1 - crownStart);
          const tierPhase = (ly - crownStart) % 3;
          const baseR = (species === 'cedar' || species === 'ponderosa' ? 3.1 : 2.65) * (1 - frac * 0.78);
          const r = ly >= h + 1 ? 0.52 : Math.max(0.75, baseR + (tierPhase === 0 ? 0.62 : tierPhase === 1 ? 0.1 : -0.48));
          // Slim branch arms tucked beneath wide skirts
          if (tierPhase === 0 && ly < h - 1 && r >= 1.75) {
            const armLen = Math.min(2, Math.max(1, Math.floor(r * 0.65)));
            const rotOff = Math.floor(ly + treeHash * 7) % 4;
            for (let k = 0; k < 2; k++) {
              const [bdx, bdz] = sideDirs[(rotOff + k * 2) % 4];
              for (let s = 1; s <= armLen; s++) {
                placeLogSafe(vx + bdx * s, gy + ly - 1, vz + bdz * s, logId);
              }
            }
          }
          const ri = Math.ceil(r);
          for (let dx = -ri; dx <= ri; dx++) {
            for (let dz = -ri; dz <= ri; dz++) {
              if (dx === 0 && dz === 0 && ly <= h) continue;
              const d = Math.hypot(dx - asymX, dz - asymZ);
              const jitter = (hashInt(vx + dx, vz + dz, effSeed + ly * 43) - 0.5) * 0.42;
              if (d <= r + jitter) placeLeafSafe(vx + dx, gy + ly, vz + dz, leafId);
            }
          }
        }
        placeLeafSafe(vx, gy + h + 2, vz, leafId);
        placeLeafSafe(vx, gy + h + 3, vz, leafId);
      } else {
        // Dynamic Trees rounded weeping hardwood crown (matches center cottonwoods/aspens in reference!)
        const crownR = species === 'cottonwood' ? 3.05 : 2.45;
        const domeY = gy + h;
        const ri = Math.ceil(crownR);
        // Internal radiating slim branch forks supporting the umbrella dome
        for (let f = 0; f < 4; f++) {
          const [fdx, fdz] = sideDirs[(Math.floor(treeHash * 13) + f) % 4];
          const bLen = species === 'cottonwood' ? 2 : 1;
          for (let s = 1; s <= bLen; s++) {
            placeLogSafe(vx + fdx * s, domeY - 2 + (s > 1 ? 1 : 0), vz + fdz * s, logId);
          }
        }
        for (let dy = -2; dy <= 2; dy++) {
          const r = crownR * (dy === 2 ? 0.52 : dy === 1 ? 0.85 : dy === 0 ? 1.0 : dy === -1 ? 0.94 : 0.72);
          for (let dx = -ri; dx <= ri; dx++) {
            for (let dz = -ri; dz <= ri; dz++) {
              const d = Math.hypot(dx, dz);
              const jitter = (hashInt(vx + dx, vz + dz, effSeed + (domeY + dy) * 31) - 0.5) * 0.4;
              if (d <= r + jitter) {
                placeLeafSafe(vx + dx, domeY + dy, vz + dz, leafId);
                // Soft drooping foliage wisps hanging off outer lower canopy rim
                if (dy === -1 && d > r * 0.65 && hashInt(vx + dx, vz + dz, effSeed + 3617) > 0.62) {
                  const hang = 1 + (hashInt(vx + dx * 3, vz + dz * 5, effSeed + 3623) > 0.5 ? 1 : 0);
                  for (let hy = 1; hy <= hang; hy++) {
                    placeLeafSafe(vx + dx, domeY - 1 - hy, vz + dz, leafId);
                  }
                }
              }
            }
          }
        }
      }
    }

    // Occasional shelf bracket fungus (TREE_FUNGUS) growing on shaded tree trunks (~14% of trees)
    const shelfRoll = hashInt(vx - 7, vz + 11, effSeed + 3701);
    if (shelfRoll > 0.86 && h >= 8) {
      const [sdx, sdz] = sideDirs[Math.floor(shelfRoll * 23) % 4];
      const sy = 2 + Math.floor(hashInt(vx + 5, vz - 3, effSeed + 3709) * Math.min(4, h - 5));
      const tx = (sy >= bendY ? vx + leanDir[0] : vx) + sdx;
      const tz = (sy >= bendY ? vz + leanDir[1] : vz) + sdz;
      if (!isInsideAnyLandmarkClearZone(tx, tz, 0) && world.getBlock(tx, gy + sy, tz) === BLOCK_IDS.AIR) {
        world.setBlock(tx, gy + sy, tz, BLOCK_IDS.TREE_FUNGUS, false);
      }
    }

    // Symbiotic tree-base foraging: rarer Lion's Mane, Reishi, Amanita (~6% of trees instead of 28%)
    const fungiRoll = hashInt(vx + 3, vz - 5, effSeed + 3719);
    if (fungiRoll > 0.94) {
      const [fdx, fdz] = sideDirs[Math.floor(fungiRoll * 29) % 4];
      const fx = vx + fdx * (1 + (fungiRoll > 0.97 ? 1 : 0));
      const fz = vz + fdz * (1 + (fungiRoll > 0.97 ? 1 : 0));
      const fGy = sampleInfiniteTerrainHeightVy(fx, fz, effSeed);
      if (fGy > WATER_LEVEL_VY && world.getBlock(fx, fGy + 1, fz) === BLOCK_IDS.AIR && world.isNaturalTerrainBlock(world.getBlock(fx, fGy, fz))) {
        const mushroomBlock =
          species === 'blue_spruce' || species === 'lodgepole'
            ? (fungiRoll > 0.975 ? BLOCK_IDS.AMANITA_MUSHROOM : BLOCK_IDS.LIONS_MANE_MUSHROOM)
            : (fungiRoll > 0.965 ? BLOCK_IDS.REISHI_MUSHROOM : BLOCK_IDS.LIONS_MANE_MUSHROOM);
        world.setBlock(fx, fGy + 1, fz, mushroomBlock, false);
      }
    }
    const stickCount = hashInt(vx, vz, effSeed + 3571) > 0.42 ? 2 : 1;
    for (let s = 0; s < stickCount; s++) {
      const sHash = hashInt(vx + s * 17, vz - s * 11, effSeed + 3593);
      if (sHash < 0.35) continue;
      const [sdx, sdz] = sideDirs[Math.floor(sHash * 19) % 4];
      const dist = 2 + (s % 2);
      const sx = vx + sdx * dist + (s === 1 ? sdz : 0);
      const sz = vz + sdz * dist - (s === 1 ? sdx : 0);
      if (isInsideAnyLandmarkClearZone(sx, sz, 1)) continue;
      const sGy = sampleInfiniteTerrainHeightVy(sx, sz, effSeed);
      if (sGy <= WATER_LEVEL_VY || sGy >= WATER_LEVEL_VY + 15) continue;
      if (
        world.isNaturalTerrainBlock(world.getBlock(sx, sGy, sz)) &&
        world.getBlock(sx, sGy + 1, sz) === BLOCK_IDS.AIR
      ) {
        world.setBlock(sx, sGy + 1, sz, BLOCK_IDS.FALLEN_BRANCH_NODE, false);
      }
    }
  };

  const expKeys = Object.keys(EXPANSION_ITEM_REGISTRY);
  // Bind the analytical height sampler and infinite on-demand column generator directly to HalfVoxelWorld!
  world.setAnalyticalHeightSampler((vx, vz) => sampleInfiniteTerrainHeightVy(vx, vz, effSeed));
  world.columnGenerator = (cx: number, cz: number) => {
    const startVx = cx * SUBCHUNK_SIZE;
    const startVz = cz * SUBCHUNK_SIZE;
    // Pre-collect nearby landmarks ONCE per column (eliminates thousands of array/string allocations per chunk!)
    const prevColLandmarks = activeColLandmarks;
    activeColLandmarks = getNearbyLandmarks(startVx + 8, startVz + 8);
    try {

    // 1. Stratified Geology, Rivers & Surface Soils (strictly using effSeed so biomes & landmarks match 100%!)
    const colGy = new Int16Array(256);
    const colBiome = new Array<BiomeId>(256);
    for (let lz = 0; lz < SUBCHUNK_SIZE; lz++) {
      const vz = startVz + lz;
      for (let lx = 0; lx < SUBCHUNK_SIZE; lx++) {
        const vx = startVx + lx;
        const colIdx = (lz << 4) | lx;
        const gy = sampleInfiniteTerrainHeightVy(vx, vz, effSeed);
        const biome = getBiomeAt(vx, vz, effSeed);
        colGy[colIdx] = gy;
        colBiome[colIdx] = biome;

        world.setBlock(vx, 0, vz, BLOCK_IDS.WIND_RIVER_GRANITE, false);
        world.setBlock(vx, 1, vz, BLOCK_IDS.WIND_RIVER_GRANITE, false);

        for (let y = 2; y <= gy; y++) {
          let bId: number;
          if (y < gy - 2) {
            if (biome === 'red_badlands') {
              const band = ((y + Math.floor(Math.sin(vx * 0.04 + vz * 0.03) * 1.6)) % 7 + 7) % 7;
              bId =
                band === 2 || band === 5
                  ? BLOCK_IDS.POWDER_RIVER_SCORIA
                  : band === 4
                    ? BLOCK_IDS.MADISON_LIMESTONE
                    : band === 0
                      ? BLOCK_IDS.MOWRY_SHALE
                      : BLOCK_IDS.RED_DESERT_SANDSTONE;
            } else if (biome === 'alkali_salt_flats') {
              bId = y % 5 === 0 ? BLOCK_IDS.MADISON_LIMESTONE : BLOCK_IDS.TRONA_SODA_ASH_ORE;
            } else if (biome === 'flooded_quarry_flats') {
              bId = (y & 3) === 0 ? BLOCK_IDS.COLUMBIA_BASALT : BLOCK_IDS.MADISON_LIMESTONE;
            } else if (biome === 'ashfall_exclusion_zone' || biome === 'scorched_timber_burn') {
              bId = (y % 6 === 0) ? BLOCK_IDS.POWDER_RIVER_SCORIA : BLOCK_IDS.COLUMBIA_BASALT;
            } else if (biome === 'alpine_ridge' || biome === 'alpine_talus_ridge') {
              bId = (y > WATER_LEVEL_VY + 4 && y % 5 === 0) ? BLOCK_IDS.COLUMBIA_BASALT : BLOCK_IDS.WIND_RIVER_GRANITE;
            } else {
              bId = (y < WATER_LEVEL_VY - 32 && (y % 4 === 0)) ? BLOCK_IDS.COLUMBIA_BASALT : BLOCK_IDS.WIND_RIVER_GRANITE;
            }
            // Realistic depth-layered mineral veins (coal near surface, iron/copper/tin mid, lead/sulfur/silver/gold/uranium deep)
            if (y >= 2 && y <= gy - 3) {
              const oreRoll = hashInt(vx + y * 17, vz - y * 13, effSeed + y * 97);
              const depth = gy - y;
              if (biome === 'ashfall_exclusion_zone' && depth >= 4 && oreRoll > 0.965) {
                bId = BLOCK_IDS.ROLL_FRONT_URANIUM_ORE;
              } else if (biome === 'alkali_salt_flats' && depth >= 3 && depth <= 7 && oreRoll > 0.945) {
                bId = BLOCK_IDS.TRONA_SODA_ASH_ORE;
              } else if (biome === 'scorched_timber_burn' && depth >= 2 && depth <= 9 && oreRoll > 0.945) {
                bId = BLOCK_IDS.BITUMINOUS_COAL_SEAM;
              } else if (oreRoll > 0.994 && y <= WATER_LEVEL_VY - 38) {
                bId = BLOCK_IDS.NATIVE_GOLD_QUARTZ;
              } else if (oreRoll > 0.989 && y <= WATER_LEVEL_VY - 24) {
                bId = BLOCK_IDS.NATIVE_SILVER_VEIN;
              } else if (oreRoll > 0.984 && depth >= 6) {
                bId = oreRoll > 0.9865 ? BLOCK_IDS.NATIVE_SULFUR_VENT : BLOCK_IDS.GALENA_LEAD_ORE;
              } else if (oreRoll > 0.977 && depth >= 4) {
                bId = oreRoll > 0.981 ? BLOCK_IDS.CASSITERITE_TIN_ORE : BLOCK_IDS.CHALCOPYRITE_COPPER_ORE;
              } else if (oreRoll > 0.970 && depth >= 4 && biome === 'alpine_talus_ridge') {
                bId = BLOCK_IDS.GALENA_LEAD_ORE;
              } else if (oreRoll > 0.965 && depth >= 3) {
                bId = (vx + vz + y) % 3 === 0 ? BLOCK_IDS.MAGNETITE_IRON_ORE : BLOCK_IDS.HEMATITE_IRON_ORE;
              } else if (oreRoll > 0.955 && depth >= 2 && depth <= 18) {
                bId = BLOCK_IDS.BITUMINOUS_COAL_SEAM;
              }
            }
          } else if (y < gy) {
            bId =
              biome === 'red_badlands'
                ? BLOCK_IDS.RED_DESERT_SAND
                : biome === 'scorched_timber_burn'
                  ? BLOCK_IDS.COAL_CLASTIC
                  : biome === 'ashfall_exclusion_zone'
                    ? BLOCK_IDS.VOLCANIC_ASH
                    : biome === 'alkali_salt_flats'
                      ? BLOCK_IDS.ALKALINE_CRUST
                      : biome === 'peat_bog_mire'
                        ? BLOCK_IDS.WET_BENTONITE_CLAY
                        : biome === 'flooded_quarry_flats'
                          ? BLOCK_IDS.MADISON_LIMESTONE
                          : BLOCK_IDS.DRY_BENTONITE_CLAY;
          } else {
            // Surface material matched to elevation & biome
            if (gy <= WATER_LEVEL_VY - 1) {
              bId = biome === 'ashfall_exclusion_zone' ? BLOCK_IDS.NUCLEAR_SLUDGE : BLOCK_IDS.CREEK_GRAVEL;
            } else if (gy === WATER_LEVEL_VY && (biome === 'river_meadow' || biome === 'peat_bog_mire')) {
              bId = biome === 'peat_bog_mire' ? BLOCK_IDS.PEAT_MOSS : BLOCK_IDS.WET_BENTONITE_CLAY;
            } else if (gy >= WATER_LEVEL_VY + 24) {
              bId = BLOCK_IDS.SNOW_DRIFT;
            } else if (biome === 'alpine_ridge' || biome === 'alpine_talus_ridge') {
              bId = gy >= WATER_LEVEL_VY + 18 ? BLOCK_IDS.SNOW_DRIFT : BLOCK_IDS.ALPINE_SCREE;
            } else if (biome === 'red_badlands') {
              bId = gy > WATER_LEVEL_VY + 6 ? BLOCK_IDS.RED_DESERT_SANDSTONE : BLOCK_IDS.RED_DESERT_SAND;
            } else if (biome === 'conifer_forest') {
              bId = BLOCK_IDS.PINE_DUFF;
            } else if (biome === 'river_meadow') {
              bId = BLOCK_IDS.MEADOW_SOD;
            } else if (biome === 'scorched_timber_burn') {
              bId = hashInt(vx, vz, effSeed + 303) > 0.35 ? BLOCK_IDS.CHARRED_DUFF : BLOCK_IDS.VOLCANIC_ASH;
            } else if (biome === 'alkali_salt_flats') {
              bId = BLOCK_IDS.ALKALINE_CRUST;
            } else if (biome === 'peat_bog_mire') {
              bId = hashInt(vx, vz, effSeed + 303) > 0.32 ? BLOCK_IDS.PEAT_MOSS : BLOCK_IDS.WET_BENTONITE_CLAY;
            } else if (biome === 'ashfall_exclusion_zone') {
              const ar = hashInt(vx, vz, effSeed + 303);
              bId = ar > 0.42 ? BLOCK_IDS.VOLCANIC_ASH : ar > 0.14 ? BLOCK_IDS.CHARRED_DUFF : BLOCK_IDS.COLUMBIA_BASALT;
            } else if (biome === 'flooded_quarry_flats') {
              bId = hashInt(vx, vz, effSeed + 303) > 0.48 ? BLOCK_IDS.CREEK_GRAVEL : BLOCK_IDS.MADISON_LIMESTONE;
            } else {
              bId = hashInt(vx, vz, effSeed + 303) > 0.45 ? BLOCK_IDS.HIGH_PLAINS_LOAM : BLOCK_IDS.SANDY_SAGE_SOIL;
            }
          }
          // Avoid overwriting already-stamped landmark foundation/blocks
          if (world.getBlock(vx, y, vz) === BLOCK_IDS.AIR) {
            world.setBlock(vx, y, vz, bId, false);
          }
        }

        // Fill meandering snowmelt river up to WATER_LEVEL_VY
        if (gy < WATER_LEVEL_VY) {
          for (let y = gy + 1; y <= WATER_LEVEL_VY; y++) {
            if (world.getBlock(vx, y, vz) === BLOCK_IDS.AIR) {
              world.setBlock(vx, y, vz, BLOCK_IDS.SNOWMELT_WATER, false);
              world.setEnvPacked(vx, y, vz, packEnvField(DEFAULT_TEMP_K - 3, 1.0, 0, 0, 0));
            }
          }
        }

        // Natural terrain rock slabs on stepped rocky slopes (alpine scree, sandstone, granite, limestone)
        if (
          gy > WATER_LEVEL_VY + 1 &&
          (biome === 'alpine_ridge' || biome === 'alpine_talus_ridge' || biome === 'red_badlands' || biome === 'flooded_quarry_flats') &&
          !isInsideAnyLandmarkClearZone(vx, vz, 6)
        ) {
          const hN = lz > 0 ? colGy[((lz - 1) << 4) | lx] : sampleInfiniteTerrainHeightVy(vx, vz - 1, effSeed);
          const hS = sampleInfiniteTerrainHeightVy(vx, vz + 1, effSeed);
          const hW = lx > 0 ? colGy[(lz << 4) | (lx - 1)] : sampleInfiniteTerrainHeightVy(vx - 1, vz, effSeed);
          const hE = sampleInfiniteTerrainHeightVy(vx + 1, vz, effSeed);
          const maxHigher = Math.max(hN, hS, hW, hE);
          const minLower = Math.min(hN, hS, hW, hE);
          if (maxHigher - gy === 1 && gy - minLower <= 1 && gy + 1 < WORLD_VY && world.getBlock(vx, gy + 1, vz) === BLOCK_IDS.AIR) {
            const topMat = world.getBlock(vx, gy, vz);
            if (
              topMat === BLOCK_IDS.ALPINE_SCREE ||
              topMat === BLOCK_IDS.WIND_RIVER_GRANITE ||
              topMat === BLOCK_IDS.RED_DESERT_SANDSTONE ||
              topMat === BLOCK_IDS.MADISON_LIMESTONE ||
              topMat === BLOCK_IDS.COLUMBIA_BASALT
            ) {
              const rockSlab = resolveCaveRockSlab(topMat);
              world.setBlock(vx, gy + 1, vz, rockSlab, false);
              world.setSlabHalf(vx, gy + 1, vz, 'bottom');
            }
          }
        }

        // Spacious Realistic Geological Caves (zero neon crystals/mushrooms/clutter!)
        if (gy >= 12 && !isInsideAnyLandmarkClearZone(vx, vz, 10)) {
          const dripSeed = hashInt(vx, vz, effSeed + 5113);
          const nearRoadMouth =
            gy >= WATER_LEVEL_VY + 8 &&
            (sampleRoadAt(vx, vz, effSeed) !== null ||
              sampleRoadAt(vx + 2, vz, effSeed) !== null ||
              sampleRoadAt(vx - 2, vz, effSeed) !== null ||
              sampleRoadAt(vx, vz + 2, effSeed) !== null ||
              sampleRoadAt(vx, vz - 2, effSeed) !== null);
          const ox = vx - 120;
          const oz = vz - 120;
          const carveColumnRanges = evaluateCaveColumn({
            vx,
            vz,
            gy,
            waterLevelVy: WATER_LEVEL_VY,
            seed: effSeed,
            nearRoad: nearRoadMouth,
            distSqFromCrash: ox * ox + oz * oz,
          });

          for (const seg of carveColumnRanges) {
            const palette = CAVE_BIOME_PALETTES[seg.caveBiome];
            const wallIdx = Math.min(palette.wallBlocks.length - 1, Math.floor(dripSeed * palette.wallBlocks.length));
            const floorIdx = Math.min(
              palette.floorBlocks.length - 1,
              Math.floor(hashInt(vx, vz, effSeed + 6173) * palette.floorBlocks.length),
            );
            const wallMat = palette.wallBlocks[wallIdx];
            const floorMat = palette.floorBlocks[floorIdx];

            for (let y = seg.floorY; y <= seg.ceilY; y++) {
              const cur = world.getBlock(vx, y, vz);
              if (cur === BLOCK_IDS.AIR) continue;
              if (y === seg.floorY && seg.isWetPool && !seg.isEntrance) {
                world.setBlock(vx, y, vz, BLOCK_IDS.SNOWMELT_WATER, false);
              } else if (cur !== BLOCK_IDS.SNOWMELT_WATER) {
                world.setBlock(vx, y, vz, BLOCK_IDS.AIR, false);
              }
            }

            // Cohesive natural rock ceilings, walls & floors
            if (seg.ceilY + 1 <= gy - 1) {
              const ceilBlock =
                seg.drippingCeiling && dripSeed > 0.78 ? BLOCK_IDS.WET_LIMESTONE : wallMat;
              world.setBlock(vx, seg.ceilY + 1, vz, ceilBlock, false);
            }
            if (seg.floorY - 1 >= 2) {
              world.setBlock(vx, seg.floorY - 1, vz, floorMat, false);
            }

            // Natural stepped rock slabs on cave floor (bottom half) and ceiling (top half)!
            const floorCur = world.getBlock(vx, seg.floorY, vz);
            if (
              !seg.isWetPool &&
              seg.ceilY - seg.floorY >= 4 &&
              floorCur === BLOCK_IDS.AIR &&
              dripSeed > 0.16 &&
              dripSeed < 0.34
            ) {
              world.setBlock(vx, seg.floorY, vz, resolveCaveRockSlab(floorMat), false);
              world.setSlabHalf(vx, seg.floorY, vz, 'bottom');
            }
            if (
              seg.ceilY < gy &&
              seg.ceilY - seg.floorY >= 4 &&
              world.getBlock(vx, seg.ceilY, vz) === BLOCK_IDS.AIR
            ) {
              if (dripSeed > 0.62 && dripSeed < 0.78) {
                // Top-half hanging rock ceiling slab for organic vaulted cave roofs
                world.setBlock(vx, seg.ceilY, vz, resolveCaveRockSlab(wallMat), false);
                world.setSlabHalf(vx, seg.ceilY, vz, 'top');
              } else if (dripSeed > 0.89 && (seg.caveBiome === 'karst_limestone' || seg.caveBiome === 'deep_slate_rift')) {
                // Sparse realistic limestone stalactites
                world.setBlock(vx, seg.ceilY, vz, BLOCK_IDS.STALACTITE, false);
                if (dripSeed > 0.978 && seg.ceilY - seg.floorY >= 6 && !seg.isEntrance) {
                  for (let py = seg.floorY; py <= seg.ceilY; py++) {
                    if (world.getBlock(vx, py, vz) === BLOCK_IDS.AIR) {
                      world.setBlock(vx, py, vz, BLOCK_IDS.DRIPSTONE_PILLAR, false);
                    }
                  }
                }
              }
            }

            // Sparse realistic stalagmites (zero neon crystals, zero glowing mushrooms!)
            if (
              !seg.isEntrance &&
              !seg.isWetPool &&
              floorCur === BLOCK_IDS.AIR &&
              world.getBlock(vx, seg.floorY, vz) === BLOCK_IDS.AIR &&
              dripSeed < 0.055
            ) {
              world.setBlock(vx, seg.floorY, vz, BLOCK_IDS.STALAGMITE, false);
            }

            // Occasional weathered timber support frame only in rare abandoned mine drifts
            if (seg.hasMineSupport && !seg.isEntrance && seg.ceilY - seg.floorY >= 4) {
              const spanZ = Math.abs(vz % 8);
              if (spanZ === 1 || spanZ === 5) {
                for (let py = seg.floorY; py <= Math.min(seg.ceilY, seg.floorY + 4); py++) {
                  if (world.getBlock(vx, py, vz) === BLOCK_IDS.AIR) {
                    world.setBlock(vx, py, vz, BLOCK_IDS.MINE_TIMBER_BRACE, false);
                  }
                }
              } else if (spanZ >= 2 && spanZ <= 4) {
                const beamY = Math.min(seg.ceilY, seg.floorY + 4);
                if (world.getBlock(vx, beamY, vz) === BLOCK_IDS.AIR) {
                  world.setBlock(vx, beamY, vz, BLOCK_IDS.MINE_TIMBER_BRACE, false);
                }
              }
            }
          }
        }
      }
    }

    // 2. Stamp any procedural Landmarks overlapping this column
    ensureLandmarksNearColumn(cx, cz);

    // 2b. Continuous American Highways, County Gravel Roads, Winding Dirt Trails & Roadside Derelict Vehicles!
    const colRoadCarFlag = (cx + 16384) * 32768 + (cz + 16384);
    let placedRoadCarThisCol = spawnedRoadCars.has(colRoadCarFlag);
    const isRoadMask = new Uint8Array(256);
    for (let lz = 0; lz < SUBCHUNK_SIZE; lz++) {
      const vz = startVz + lz;
      for (let lx = 0; lx < SUBCHUNK_SIZE; lx++) {
        const vx = startVx + lx;
        const colIdx = (lz << 4) | lx;
        const gy = colGy[colIdx];
        if (gy >= WORLD_VY - 14) continue;
        if (isInsideAnyLandmarkClearZone(vx, vz, 0)) continue;
        const road = sampleRoadAt(vx, vz, effSeed);
        if (!road) continue;
        const isWaterCrossing = gy <= WATER_LEVEL_VY + 1;
        // Helper: measure local water span along road tangent for bridge deck height & bank-only abutments
        const measureBridgeAt = (bx: number, bz: number, tx: number, tz: number) => {
          let negDist = 0;
          let posDist = 0;
          for (let s = 1; s <= 26; s++) {
            const hN = sampleInfiniteTerrainHeightVy(Math.round(bx - tx * s), Math.round(bz - tz * s), effSeed);
            if (hN <= WATER_LEVEL_VY + 1) negDist = s;
            else break;
          }
          for (let s = 1; s <= 26; s++) {
            const hP = sampleInfiniteTerrainHeightVy(Math.round(bx + tx * s), Math.round(bz + tz * s), effSeed);
            if (hP <= WATER_LEVEL_VY + 1) posDist = s;
            else break;
          }
          const span = negDist + posDist + 1;
          const isBig = span > 18;
          const isMed = span > 8 && span <= 18;
          // High deck clearance (>= 7..9 voxels = 3.5..4.5m above WATER_LEVEL_VY) guarantees effortless kayaking underneath!
          const deckY = Math.min(WORLD_VY - 10, WATER_LEVEL_VY + (isBig ? 9 : isMed ? 8 : 7));
          return { negDist, posDist, span, isBig, isMed, deckY };
        };

        if (isWaterCrossing) {
          // Bridges are rare and restricted to major highways — gravel roads & trails terminate cleanly at riverbanks!
          if (!isBridgeAllowedAt(vx, vz, road.kind, effSeed)) continue;
          const tx = road.tangentX;
          const tz = road.tangentZ;
          const { negDist, posDist, span, isBig, isMed, deckY } = measureBridgeAt(vx, vz, tx, tz);
          // Skip absurdly wide open-water crossings or tiny 1-voxel puddles
          if (span < 4 || span > 44) continue;
          const nxPerp = -tz;
          const nzPerp = tx;
          const edgeN = !sampleRoadAt(Math.round(vx + nxPerp * 1.2), Math.round(vz + nzPerp * 1.2), effSeed);
          const edgeS = !sampleRoadAt(Math.round(vx - nxPerp * 1.2), Math.round(vz - nzPerp * 1.2), effSeed);
          const isEdge = road.kind === 'highway_shoulder' || edgeN || edgeS;
          const isCenterLine = road.kind === 'highway_line';
          const deckBlock = isCenterLine
            ? BLOCK_IDS.POURED_CONCRETE
            : isBig || isMed
              ? (road.kind === 'highway' ? BLOCK_IDS.ASPHALT_HIGHWAY : BLOCK_IDS.POURED_CONCRETE)
              : BLOCK_IDS.WEATHERED_SHIPLAP;
          isRoadMask[colIdx] = 1;
          // Gentle arch profile: rise 1..2 voxels at span center for spacious kayak navigation
          const totalSpan = Math.max(1, negDist + posDist);
          const uArch = totalSpan > 3 ? (negDist / totalSpan) * 2 - 1 : 0;
          const archLift = isBig ? Math.round((1 - uArch * uArch) * 2) : isMed ? Math.round((1 - uArch * uArch) * 1.2) : 0;
          const localDeckY = Math.min(WORLD_VY - 8, deckY + archLift);

          world.setBlock(vx, localDeckY, vz, deckBlock, false);
          // Clear completely open air & kayak navigation headroom BENEATH arch soffit!
          for (let cyUnder = WATER_LEVEL_VY + 1; cyUnder < localDeckY - 1; cyUnder++) {
            const curUnder = world.getBlock(vx, cyUnder, vz);
            if (curUnder !== BLOCK_IDS.AIR && curUnder !== BLOCK_IDS.SNOWMELT_WATER) {
              world.setBlock(vx, cyUnder, vz, BLOCK_IDS.AIR, false);
            }
          }
          // Thin 1-voxel structural arch beam soffit directly under deck
          world.setBlock(
            vx,
            localDeckY - 1,
            vz,
            isBig || isMed ? BLOCK_IDS.REINFORCED_CONCRETE : BLOCK_IDS.MINE_CRIBBING_TIMBER,
            false,
          );
          // Generous headroom above deck
          for (let hy = 1; hy <= 6; hy++) {
            const curAbove = world.getBlock(vx, localDeckY + hy, vz);
            if (curAbove !== BLOCK_IDS.AIR && curAbove !== BLOCK_IDS.SPLIT_RAIL_FENCE && curAbove !== BLOCK_IDS.CHAINLINK_FENCE) {
              world.setBlock(vx, localDeckY + hy, vz, BLOCK_IDS.AIR, false);
            }
          }
          // Low guardrails & BANK-ONLY abutments (NO central piers blocking kayaks!)
          if (isEdge) {
            world.setBlock(
              vx,
              localDeckY + 1,
              vz,
              isBig || isMed ? BLOCK_IDS.POURED_CONCRETE : BLOCK_IDS.SPLIT_RAIL_FENCE,
              false,
            );
            if (isBig) {
              world.setBlock(vx, localDeckY + 2, vz, BLOCK_IDS.CHAINLINK_FENCE, false);
            }
            const isBankAbutment = negDist <= 1 || posDist <= 1;
            if (isBankAbutment) {
              const pierBlock = isBig || isMed ? BLOCK_IDS.REINFORCED_CONCRETE : BLOCK_IDS.PINE_TIMBER_POST;
              for (let py = localDeckY - 2; py >= Math.max(1, gy); py--) {
                world.setBlock(vx, py, vz, pierBlock, false);
              }
            }
          }
          continue;
        }
        if (gy >= WATER_LEVEL_VY + 18) continue;

        // Smooth bridge approach ramp: only connect smoothly to ALLOWED rare highway bridges
        let approachY = gy;
        let onBridgeRamp = false;
        const rtx = road.tangentX;
        const rtz = road.tangentZ;
        if (isBridgeAllowedAt(vx, vz, road.kind, effSeed)) {
          for (const dirSign of [-1, 1] as const) {
            for (let s = 1; s <= 14; s++) {
              const sx = Math.round(vx + rtx * s * dirSign);
              const sz = Math.round(vz + rtz * s * dirSign);
              const sh = sampleInfiniteTerrainHeightVy(sx, sz, effSeed);
              if (sh <= WATER_LEVEL_VY + 1) {
                const { span, deckY } = measureBridgeAt(sx, sz, rtx, rtz);
                if (span >= 4 && span <= 44 && isBridgeAllowedAt(sx, sz, road.kind, effSeed)) {
                  const tRamp = 1 - s / 15;
                  const smoothRamp = tRamp * tRamp * (3 - 2 * tRamp);
                  const rampTarget = Math.round(gy + (deckY - gy) * smoothRamp);
                  if (rampTarget > approachY) {
                    approachY = rampTarget;
                    onBridgeRamp = true;
                  }
                }
                break;
              }
            }
          }
        }

        // Strict terrain flatness & grade check so roads/paths NEVER drape over cliffs or shitty steep slopes!
        if (!onBridgeRamp) {
          const pxPerp = -road.tangentZ;
          const pzPerp = road.tangentX;
          const hLeft = sampleInfiniteTerrainHeightVy(Math.round(vx - pxPerp * 3), Math.round(vz - pzPerp * 3), effSeed);
          const hRight = sampleInfiniteTerrainHeightVy(Math.round(vx + pxPerp * 3), Math.round(vz + pzPerp * 3), effSeed);
          const hBack = sampleInfiniteTerrainHeightVy(Math.round(vx - rtx * 3), Math.round(vz - rtz * 3), effSeed);
          const hFwd = sampleInfiniteTerrainHeightVy(Math.round(vx + rtx * 3), Math.round(vz + rtz * 3), effSeed);
          const maxCross = road.kind === 'trail' ? 3 : 2;
          const maxGrade = road.kind === 'trail' ? 4 : 3;
          if (Math.abs(hLeft - hRight) > maxCross || Math.abs(hFwd - hBack) > maxGrade) continue;
          // Level roadbed slightly to match smooth local average height along perpendicular slice
          if (road.kind !== 'trail') {
            const avgH = Math.round((gy + hLeft + hRight) / 3);
            if (Math.abs(avgH - gy) <= 1) approachY = avgH;
          }
        }
        const curTop = world.getBlock(vx, gy, vz);
        if (!onBridgeRamp && !world.isNaturalTerrainBlock(curTop)) continue;
        isRoadMask[colIdx] = 1;
        const b = colBiome[colIdx];
        const targetRoadY = approachY;
        // Smooth elevation transitions: place a matching half-height road slab when stepping up/down next to a lower neighbor
        const gyN = sampleInfiniteTerrainHeightVy(vx, vz - 1, effSeed);
        const gyS = sampleInfiniteTerrainHeightVy(vx, vz + 1, effSeed);
        const gyW = sampleInfiniteTerrainHeightVy(vx - 1, vz, effSeed);
        const gyE = sampleInfiniteTerrainHeightVy(vx + 1, vz, effSeed);
        const hasLowerNeighbor = gyN < targetRoadY || gyS < targetRoadY || gyW < targetRoadY || gyE < targetRoadY;
        const isStepDown = !onBridgeRamp && hasLowerNeighbor && (targetRoadY - Math.min(gyN, gyS, gyW, gyE)) === 1;
        let rBlock: number;
        if (road.kind === 'highway_line') {
          rBlock = isStepDown ? BLOCK_IDS.POURED_CONCRETE_SLAB : BLOCK_IDS.POURED_CONCRETE;
        } else if (road.kind === 'highway') {
          const cracked = hashInt(vx, vz, effSeed + 9511) > 0.84;
          rBlock = isStepDown
            ? (cracked ? BLOCK_IDS.CRACKED_ASPHALT_SLAB : BLOCK_IDS.ASPHALT_HIGHWAY_SLAB)
            : (cracked ? BLOCK_IDS.CRACKED_ASPHALT : BLOCK_IDS.ASPHALT_HIGHWAY);
        } else if (road.kind === 'highway_shoulder') {
          rBlock = b === 'red_badlands'
            ? BLOCK_IDS.RED_DESERT_SAND
            : isStepDown ? BLOCK_IDS.CREEK_GRAVEL_SLAB : BLOCK_IDS.CREEK_GRAVEL;
        } else if (road.kind === 'gravel') {
          const isGravel = hashInt(vx, vz, effSeed + 9521) > 0.35;
          rBlock = isStepDown
            ? (isGravel ? BLOCK_IDS.CREEK_GRAVEL_SLAB : BLOCK_IDS.PACKED_RANCH_DIRT_SLAB)
            : (isGravel ? BLOCK_IDS.CREEK_GRAVEL : BLOCK_IDS.PACKED_RANCH_DIRT);
        } else {
          rBlock = isStepDown ? BLOCK_IDS.PACKED_RANCH_DIRT_SLAB : BLOCK_IDS.PACKED_RANCH_DIRT;
        }
        world.setBlock(vx, targetRoadY, vz, rBlock, false);
        // Backfill solid earthen/gravel embankment underneath bridge ramps & leveled road slopes (zero gaps!)
        for (let fy = targetRoadY - 1; fy >= Math.max(1, Math.min(gy, targetRoadY - 3)); fy--) {
          if (world.getBlock(vx, fy, vz) === BLOCK_IDS.AIR || fy > gy) {
            world.setBlock(vx, fy, vz, onBridgeRamp ? BLOCK_IDS.REINFORCED_CONCRETE : BLOCK_IDS.CREEK_GRAVEL, false);
          }
        }
        if (world.getBlock(vx, targetRoadY - 1, vz) === BLOCK_IDS.AIR) {
          world.setBlock(vx, targetRoadY - 1, vz, BLOCK_IDS.CREEK_GRAVEL, false);
        }
        // Clear overhanging rock/bushes right above the road/ramp surface
        for (let cy = 1; cy <= (onBridgeRamp ? 5 : 2); cy++) {
          const above = world.getBlock(vx, targetRoadY + cy, vz);
          if (above !== BLOCK_IDS.AIR && (onBridgeRamp || getBlockTrait(above)?.isFoliage)) {
            world.setBlock(vx, targetRoadY + cy, vz, BLOCK_IDS.AIR, false);
          }
        }
        // Occasional grounded abandoned vehicle parked along a highway shoulder outside landmarks
        if (
          !placedRoadCarThisCol &&
          road.kind === 'highway_shoulder' &&
          lx >= 4 && lx <= 11 && lz >= 4 && lz <= 11 &&
          hashInt(cx, cz, effSeed + 9601) > 0.90 &&
          !isInsideAnyLandmarkClearZone(vx, vz, 6)
        ) {
          placedRoadCarThisCol = true;
          if (spawnedRoadCars.size >= 2048) {
            const oldest = spawnedRoadCars.values().next().value;
            if (oldest !== undefined) spawnedRoadCars.delete(oldest);
          }
          spawnedRoadCars.add(colRoadCarFlag);
          const carRoll = hashInt(vx, vz, effSeed + 9613);
          const cKind = carRoll > 0.55 ? 'broken_sedan' : carRoll > 0.16 ? 'broken_pickup' : 'broken_ambulance';
          const cYaw = Math.atan2(-road.tangentZ, road.tangentX) + (carRoll - 0.5) * 0.14;
          const carWx = vx * VOXEL_SIZE;
          const carWz = vz * VOXEL_SIZE;
          const carWy = (isStepDown ? targetRoadY + 0.5 : targetRoadY + 1) * VOXEL_SIZE;
          registerProp(
            makeProp(
              cKind,
              carWx,
              carWy,
              carWz,
              cYaw,
              cKind === 'broken_pickup' ? 'Abandoned Highway Pickup' : cKind === 'broken_ambulance' ? 'Stranded Ambulance' : 'Evacuee Highway Sedan',
            ),
          );
          // Rare lootable corpse/skeleton beside an abandoned road car (~14% chance)
          if (hashInt(vx + 7, vz + 19, effSeed + 9649) > 0.86) {
            const perpX = -road.tangentZ;
            const perpZ = road.tangentX;
            const skSide = hashInt(vx, vz, effSeed + 9677) > 0.5 ? 1 : -1;
            const skVx = Math.round(vx + (perpX * 5.2 * skSide));
            const skVz = Math.round(vz + (perpZ * 5.2 * skSide));
            const skGy = sampleInfiniteTerrainHeightVy(skVx, skVz, effSeed);
            if (skGy > WATER_LEVEL_VY + 1) {
              const bodyRoll = hashInt(vx - 3, vz + 11, effSeed + 9689);
              const bodyKind = bodyRoll > 0.65 ? 'corpse_survivor' : bodyRoll > 0.34 ? 'corpse_worker' : 'skeleton';
              registerProp(
                makeProp(
                  bodyKind,
                  skVx * VOXEL_SIZE,
                  (skGy + 1) * VOXEL_SIZE,
                  skVz * VOXEL_SIZE,
                  cYaw + 1.1 * skSide,
                  bodyKind === 'skeleton' ? 'Roadside Remains' : bodyKind === 'corpse_worker' ? 'Fallen Road Worker' : 'Fallen Traveler',
                  'road_skeleton',
                ),
              );
            }
          }
        }
        // Very rare scattered roadside body away from wrecks (~3%)
        if (
          road.kind === 'highway_shoulder' &&
          lx === 8 && lz === 8 &&
          hashInt(cx + 13, cz - 7, effSeed + 9719) > 0.97 &&
          !isInsideAnyLandmarkClearZone(vx, vz, 8)
        ) {
          const bRoll = hashInt(vx + 5, vz - 9, effSeed + 9721);
          const bKind = bRoll > 0.55 ? 'corpse_survivor' : bRoll > 0.25 ? 'corpse_worker' : 'skeleton';
          registerProp(
            makeProp(
              bKind,
              vx * VOXEL_SIZE,
              (targetRoadY + 1) * VOXEL_SIZE,
              vz * VOXEL_SIZE,
              bRoll * Math.PI * 2,
              bKind === 'skeleton' ? 'Roadside Remains' : bKind === 'corpse_worker' ? 'Fallen Road Worker' : 'Fallen Survivor',
              'road_skeleton',
            ),
          );
        }
      }
    }

    // 2c. Very rare forest/backcountry corpses & weathered remains (~1.2% per chunk)
    if (
      hashInt(cx - 19, cz + 31, effSeed + 9803) > 0.988 &&
      !isInsideAnyLandmarkClearZone(startVx + 8, startVz + 8, 14)
    ) {
      const fVx = startVx + 4 + Math.floor(hashInt(cx, cz, effSeed + 9811) * 8);
      const fVz = startVz + 4 + Math.floor(hashInt(cx, cz, effSeed + 9817) * 8);
      const fGy = sampleInfiniteTerrainHeightVy(fVx, fVz, effSeed);
      if (fGy > WATER_LEVEL_VY + 2 && !sampleRoadAt(fVx, fVz, effSeed)) {
        const fRoll = hashInt(fVx, fVz, effSeed + 9829);
        const fKind = fRoll > 0.52 ? 'corpse_survivor' : fRoll > 0.22 ? 'skeleton' : 'corpse_worker';
        registerProp(
          makeProp(
            fKind,
            fVx * VOXEL_SIZE,
            (fGy + 1) * VOXEL_SIZE,
            fVz * VOXEL_SIZE,
            fRoll * Math.PI * 2,
            fKind === 'skeleton' ? 'Old Forest Remains' : 'Missing Hiker',
            'road_skeleton',
          ),
        );
      }
    }

    // 3. Organic Multi-Octave Ecological Groves, Fallen Logs & Rocky Outcrops (ZERO linear grids!)
    // Uses jittered 4x4 Poisson-like micro-cells modulated by macro grove density + creek moisture noise
    for (let cellZ = 0; cellZ < SUBCHUNK_SIZE; cellZ += 4) {
      for (let cellX = 0; cellX < SUBCHUNK_SIZE; cellX += 4) {
        const jx = Math.floor(hashInt(startVx + cellX, startVz + cellZ, effSeed + 6101) * 4);
        const jz = Math.floor(hashInt(startVx + cellX, startVz + cellZ, effSeed + 6113) * 4);
        const vx = startVx + cellX + jx;
        const vz = startVz + cellZ + jz;
        if (isInsideAnyLandmarkClearZone(vx, vz)) continue;
        const localLx = vx - startVx;
        const localLz = vz - startVz;
        const inCol = localLx >= 0 && localLx < SUBCHUNK_SIZE && localLz >= 0 && localLz < SUBCHUNK_SIZE;
        const colIdx = inCol ? (localLz << 4) | localLx : -1;
        if (inCol && isRoadMask[colIdx]) continue;
        const gy = inCol ? colGy[colIdx] : sampleInfiniteTerrainHeightVy(vx, vz, effSeed);
        if (gy <= WATER_LEVEL_VY || gy >= WATER_LEVEL_VY + 18) continue;
        if (world.getBlock(vx, gy + 1, vz) !== BLOCK_IDS.AIR) continue;
        // Never spawn a tree floating over a surface cave entrance!
        if (!world.isNaturalTerrainBlock(world.getBlock(vx, gy, vz))) continue;
        // Enforce natural trunk separation so adjacent trees never fuse together
        let tooCloseToTree = false;
        for (let tdz = -4; tdz <= 4 && !tooCloseToTree; tdz++) {
          for (let tdx = -4; tdx <= 4; tdx++) {
            if (tdx === 0 && tdz === 0) continue;
            if (tdx * tdx + tdz * tdz > 18) continue;
            for (let tdy = -1; tdy <= 3; tdy++) {
              if (getBlockTrait(world.getBlock(vx + tdx, gy + 1 + tdy, vz + tdz))?.isTreeLog) {
                tooCloseToTree = true;
                break;
              }
            }
          }
        }
        if (tooCloseToTree) continue;

        const biome = inCol ? colBiome[colIdx] : getBiomeAt(vx, vz, effSeed);
        // Macro ecological grove/clearing field creates organic wooded pockets & open sunny meadows!
        const groveField =
          smoothNoise(vx * 0.032, vz * 0.032, effSeed + 6203) * 0.65 +
          smoothNoise(vx * 0.095, vz * 0.095, effSeed + 6217) * 0.35;
        const moistureBoost =
          sampleCreekFactor(vx, vz, effSeed) < 0.16 || sampleRiverFactor(vx, vz, effSeed) < 0.28 ? 0.18 : 0;
        const r = hashInt(vx, vz, effSeed + 911);
        const density = groveField + moistureBoost;

        if (biome === 'conifer_forest' && density > 0.36 && r > 0.34 - (density - 0.45) * 0.4) {
          if (r > 0.91 && density > 0.56) placeTreeAt(vx, vz, gy, 'giant_pine');
          else if (r > 0.8) placeTreeAt(vx, vz, gy, 'cedar');
          else if (r > 0.69) placeTreeAt(vx, vz, gy, 'birch');
          else if (r > 0.52) placeTreeAt(vx, vz, gy, 'ponderosa');
          else placeTreeAt(vx, vz, gy, 'lodgepole');
        } else if (biome === 'river_meadow' && density > 0.48 && r > 0.58) {
          placeTreeAt(vx, vz, gy, r > 0.82 ? 'cottonwood' : r > 0.72 ? 'birch' : 'aspen');
        } else if (biome === 'sage_plains' && density > 0.54 && r > 0.76) {
          placeTreeAt(vx, vz, gy, r > 0.92 ? 'giant_pine' : r > 0.86 ? 'aspen' : 'lodgepole');
        } else if (biome === 'alpine_ridge' && gy < WATER_LEVEL_VY + 13 && density > 0.42 && r > 0.62) {
          placeTreeAt(vx, vz, gy, r > 0.78 ? 'blue_spruce' : 'lodgepole');
        } else if ((biome === 'alpine_ridge' || biome === 'red_badlands') && r < 0.065) {
          const rock = biome === 'red_badlands' ? BLOCK_IDS.RED_DESERT_SANDSTONE : BLOCK_IDS.WIND_RIVER_GRANITE;
          world.setBlock(vx, gy + 1, vz, rock, false);
          if (r < 0.045) world.setBlock(vx + 1, gy + 1, vz, rock, false);
          if (r < 0.028) world.setBlock(vx, gy + 2, vz, rock, false);
        } else if (biome === 'conifer_forest' && r < 0.032) {
          // Fallen mossy frontier log on the forest floor!
          const dirX = hashInt(vx, vz, effSeed + 6301) > 0.5 ? 1 : 0;
          const dirZ = dirX === 0 ? 1 : 0;
          for (let l = 0; l < 3; l++) {
            const lx = vx + dirX * l;
            const lz = vz + dirZ * l;
            const lGy = sampleInfiniteTerrainHeightVy(lx, lz, effSeed);
            if (Math.abs(lGy - gy) <= 1 && !isInsideAnyLandmarkClearZone(lx, lz, 1) && world.getBlock(lx, lGy + 1, lz) === BLOCK_IDS.AIR) {
              world.setBlock(lx, lGy + 1, lz, BLOCK_IDS.LODGEPOLE_LOG, false);
            }
          }
        }
      }
    }

    // 4. Organic Non-Linear Ground Flora, Meadows, Shrubs, Rocks & Fallen Branches (per-voxel ecological patch noise!)
    for (let lz = 0; lz < SUBCHUNK_SIZE; lz++) {
      const vz = startVz + lz;
      for (let lx = 0; lx < SUBCHUNK_SIZE; lx++) {
        const vx = startVx + lx;
        if (isInsideAnyLandmarkClearZone(vx, vz)) continue;
        const colIdx = (lz << 4) | lx;
        if (isRoadMask[colIdx]) continue;
        const gy = colGy[colIdx];
        if (gy <= WATER_LEVEL_VY || gy >= WATER_LEVEL_VY + 15) continue;
        if (!world.isNaturalTerrainBlock(world.getBlock(vx, gy, vz))) continue;
        if (world.getBlock(vx, gy + 1, vz) !== BLOCK_IDS.AIR) continue;

        const biome = colBiome[colIdx];
        // Organic patch waves create sweeping grass meadows, wildflower clusters, fern pockets & bare rocky glades!
        const patchMacro = smoothNoise(vx * 0.068, vz * 0.068, effSeed + 7103);
        const patchMicro = smoothNoise(vx * 0.21, vz * 0.21, effSeed + 7121);
        const lushness = patchMacro * 0.65 + patchMicro * 0.35;
        const r = hashInt(vx, vz, effSeed + 1337);
        const pRoll = hashInt(vx, vz, effSeed + 4127);

        if (pRoll > 0.986) {
          world.setBlock(vx, gy + 1, vz, BLOCK_IDS.GROUND_ROCK_NODE, false);
          continue;
        } else if (pRoll > 0.974 && (biome === 'conifer_forest' || biome === 'river_meadow')) {
          world.setBlock(vx, gy + 1, vz, BLOCK_IDS.FALLEN_BRANCH_NODE, false);
          continue;
        }

        // Skip sparse open dirt/rocky glades before expensive creek/river checks!
        if (lushness < 0.22) continue;
        const nearWater =
          sampleCreekFactor(vx, vz, effSeed) < 0.13 || sampleRiverFactor(vx, vz, effSeed) < 0.24;
        if (lushness < (nearWater ? 0.22 : 0.36)) continue;

        if (biome === 'river_meadow') {
          if (r > 0.982 && lushness > 0.56) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.HUCKLEBERRY_BUSH_RIPE, false);
          else if (r > 0.964 && lushness > 0.5) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BERRY_BUSH_RIPE, false);
          else if (r > 0.957 && patchMicro > 0.55) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.SILVER_SAGEBRUSH, false);
          else if (r > 0.954) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.COW_PATTY, false);
          else if (r > 0.950 && nearWater && hashInt(vx, vz, effSeed + 4129) > 0.72) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.PSILOCYBIN_MUSHROOM, false);
          else if (r > 0.946 && nearWater && hashInt(vx, vz, effSeed + 4133) > 0.76) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.LIONS_MANE_MUSHROOM, false);
          else if (r > 0.935 && patchMacro > 0.62) world.setBlock(vx, gy + 1, vz, hashInt(vx, vz, effSeed + 4169) > 0.55 ? BLOCK_IDS.TALL_RABBITBRUSH : BLOCK_IDS.RUBBER_RABBITBRUSH, false);
          else if (r > 0.86 && patchMicro > 0.58) world.setBlock(vx, gy + 1, vz, hashInt(vx, vz, effSeed + 4171) > 0.58 ? BLOCK_IDS.TALL_YARROW : BLOCK_IDS.YARROW, false);
          else if (r > 0.91 && nearWater && hashInt(vx, vz, effSeed + 4181) > 0.52) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.TALL_PRAIRIE_REED, false);
          else if (r > 0.82 && patchMacro > 0.58 && hashInt(vx, vz, effSeed + 4199) > 0.62) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.TALL_WILD_WHEAT, false);
          else if (r > 0.62 - lushness * 0.36) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BUFFALO_GRASS, false);
        } else if (biome === 'conifer_forest') {
          if (r > 0.98 && lushness > 0.55) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.HUCKLEBERRY_BUSH_RIPE, false);
          else if (r > 0.968) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BERRY_BUSH_RIPE, false);
          else if (r > 0.961 && patchMicro > 0.52) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.WESTERN_JUNIPER_SHRUB, false);
          else if (r > 0.955 && patchMacro > 0.54) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.MOUNTAIN_MAHOGANY, false);
          else if (r > 0.958 && patchMacro > 0.62 && hashInt(vx, vz, effSeed + 4139) > 0.76) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.AMANITA_MUSHROOM, false);
          else if (r > 0.952 && patchMacro > 0.60 && hashInt(vx, vz, effSeed + 4153) > 0.76) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.LIONS_MANE_MUSHROOM, false);
          else if (r > 0.948 && patchMicro > 0.64 && hashInt(vx, vz, effSeed + 4157) > 0.78) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.REISHI_MUSHROOM, false);
          else if (r > 0.91 - lushness * 0.08 && patchMacro > 0.62 && hashInt(vx, vz, effSeed + 4183) > 0.56) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.TALL_WOODLAND_FERN, false);
          else if (r > 0.91 - lushness * 0.08 && patchMacro > 0.62 && hashInt(vx, vz, effSeed + 4183) > 0.42) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BRACKEN_FERN, false);
          else if (r > 0.74 - lushness * 0.30) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BUFFALO_GRASS, false);
        } else if (biome === 'sage_plains') {
          if (r > 0.986) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BERRY_BUSH_RIPE, false);
          else if (r > 0.962 && patchMicro > 0.58) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.MOUNTAIN_MAHOGANY, false);
          else if (r > 0.935 && patchMacro > 0.55) world.setBlock(vx, gy + 1, vz, hashInt(vx, vz, effSeed + 4205) > 0.52 ? BLOCK_IDS.TALL_RABBITBRUSH : BLOCK_IDS.RUBBER_RABBITBRUSH, false);
          else if (r > 0.908 && patchMicro > 0.48) world.setBlock(vx, gy + 1, vz, hashInt(vx, vz, effSeed + 4207) > 0.55 ? BLOCK_IDS.TALL_SAGEBRUSH : BLOCK_IDS.SILVER_SAGEBRUSH, false);
          else if (r > 0.888 && patchMacro > 0.52) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.WESTERN_JUNIPER_SHRUB, false);
          else if (r > 0.85 && patchMacro > 0.50) world.setBlock(vx, gy + 1, vz, hashInt(vx, vz, effSeed + 4209) > 0.66 ? BLOCK_IDS.TALL_SAGEBRUSH : BLOCK_IDS.BIG_SAGEBRUSH, false);
          else if (r > 0.84 && patchMicro > 0.65) world.setBlock(vx, gy + 1, vz, hashInt(vx, vz, effSeed + 4213) > 0.55 ? BLOCK_IDS.TALL_YARROW : BLOCK_IDS.YARROW, false);
          else if (r > 0.80 && patchMacro > 0.62 && hashInt(vx, vz, effSeed + 4211) > 0.64) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.TALL_WILD_WHEAT, false);
          else if (r > 0.74 - lushness * 0.3) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BUFFALO_GRASS, false);
        } else if (biome === 'red_badlands') {
          if (r > 0.988 && lx >= 3 && lx <= 12 && lz >= 3 && lz <= 12 && gy + 8 < WORLD_VY) {
            // Compact realistic desert Saguaro cactus (height 3..5 half-voxels = 1.5..2.5m with 1..2 short arms)
            const ch = 3 + Math.floor(hashInt(vx, vz, effSeed + 8821) * 3);
            for (let cy = 1; cy <= ch; cy++) {
              world.setBlock(vx, gy + cy, vz, BLOCK_IDS.SAGUARO_CACTUS, false);
            }
            const armCount = hashInt(vx + 7, vz - 3, effSeed + 8831) > 0.45 ? 2 : 1;
            const dirs: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            const dirStart = Math.floor(hashInt(vx, vz, effSeed + 8837) * 4);
            for (let a = 0; a < armCount; a++) {
              const [adx, adz] = dirs[(dirStart + a * 2) % 4];
              const elbowY = Math.max(2, Math.min(ch - 1, 2 + (a % 2)));
              world.setBlock(vx + adx, gy + elbowY, vz + adz, BLOCK_IDS.SAGUARO_CACTUS, false);
              const armH = 1 + (hashInt(vx + a * 13, vz, effSeed + 8867) > 0.55 ? 1 : 0);
              for (let ay = 1; ay <= armH; ay++) {
                world.setBlock(vx + adx, gy + elbowY + ay, vz + adz, BLOCK_IDS.SAGUARO_CACTUS, false);
              }
            }
          } else if (r > 0.96 && patchMicro > 0.45) {
            world.setBlock(vx, gy + 1, vz, BLOCK_IDS.PRICKLY_PEAR, false);
          } else if (r > 0.94 && patchMacro > 0.55) {
            world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BIG_SAGEBRUSH, false);
          }
        } else if (biome === 'peat_bog_mire') {
          if (r > 0.962 && hashInt(vx, vz, effSeed + 4159) > 0.72) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.REISHI_MUSHROOM, false);
          else if (r > 0.950 && hashInt(vx, vz, effSeed + 4177) > 0.75) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.PSILOCYBIN_MUSHROOM, false);
          else if (r > 0.942 && hashInt(vx, vz, effSeed + 4201) > 0.78) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.AMANITA_MUSHROOM, false);
          else if (r > 0.90 && patchMacro > 0.52) world.setBlock(vx, gy + 1, vz, hashInt(vx, vz, effSeed + 4219) > 0.55 ? BLOCK_IDS.TALL_PRAIRIE_REED : BLOCK_IDS.BRACKEN_FERN, false);
          else if (r > 0.66) world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BUFFALO_GRASS, false);
        } else if (biome === 'scorched_timber_burn') {
          if (r > 0.968) {
            // Standing charred deadwood snag
            const snagH = 4 + Math.floor(hashInt(vx, vz, effSeed + 7723) * 5);
            for (let sy = 1; sy <= snagH; sy++) {
              if (world.getBlock(vx, gy + sy, vz) === BLOCK_IDS.AIR) {
                world.setBlock(vx, gy + sy, vz, BLOCK_IDS.LODGEPOLE_LOG, false);
              }
            }
          } else if (r > 0.952) {
            world.setBlock(vx, gy + 1, vz, BLOCK_IDS.LODGEPOLE_LOG, false);
          } else if (r > 0.96 && nearWater) {
            world.setBlock(vx, gy + 1, vz, BLOCK_IDS.BRACKEN_FERN, false);
          }
        } else if (biome === 'ashfall_exclusion_zone' && r > 0.986) {
          world.setBlock(vx, gy + 1, vz, r > 0.993 ? BLOCK_IDS.RUBBLE_DEBRIS : BLOCK_IDS.COLUMBIA_BASALT, false);
        } else if (biome === 'alkali_salt_flats' && r > 0.980) {
          world.setBlock(vx, gy + 1, vz, r > 0.990 ? BLOCK_IDS.GROUND_ROCK_NODE : BLOCK_IDS.BIG_SAGEBRUSH, false);
        } else if (biome === 'alpine_talus_ridge' && r > 0.974) {
          world.setBlock(vx, gy + 1, vz, r > 0.986 ? BLOCK_IDS.COLUMBIA_BASALT : BLOCK_IDS.WIND_RIVER_GRANITE, false);
        } else if (biome === 'flooded_quarry_flats' && r > 0.976) {
          world.setBlock(vx, gy + 1, vz, r > 0.989 ? BLOCK_IDS.RUBBLE_DEBRIS : BLOCK_IDS.MOSSY_COBBLESTONE, false);
        }
        // Mossy river/creek bank cobble boulders for natural shoreline framing
        if (nearWater && r < 0.018 && biome !== 'red_badlands' && biome !== 'alkali_salt_flats') {
          world.setBlock(vx, gy + 1, vz, BLOCK_IDS.MOSSY_COBBLESTONE, false);
        }
      }
    }

    // 5. Iron & Ashfall Biome Supply Crates & Ground Pickups (covers ALL new expansion items!)
    const colCenterVx = startVx + 8;
    const colCenterVz = startVz + 8;
    const centerBiome = colBiome[(8 << 4) | 8];
    const isExpBiome = centerBiome in EXPANSION_BIOME_REGISTRY;
    const spawnRoll = hashInt(cx, cz, effSeed + 8821);
    const centerGy = colGy[(8 << 4) | 8];
    if (
      centerGy > WATER_LEVEL_VY &&
      !isRoadMask[(8 << 4) | 8] &&
      !isInsideAnyLandmarkClearZone(colCenterVx, colCenterVz, 3) &&
      world.isNaturalTerrainBlock(world.getBlock(colCenterVx, centerGy, colCenterVz)) &&
      world.getBlock(colCenterVx, centerGy + 1, colCenterVz) === BLOCK_IDS.AIR
    ) {
      const worldX = colCenterVx * VOXEL_SIZE;
      const worldY = (centerGy + 1) * VOXEL_SIZE;
      const worldZ = colCenterVz * VOXEL_SIZE;
      if (isExpBiome && spawnRoll > 0.968) {
        const expBiomeId = centerBiome as ExpansionBiomeId;
        const expDef = EXPANSION_BIOME_REGISTRY[expBiomeId];
        const crate = makeContainer(
          'crate',
          `${expDef.name} Supply Crate`,
          worldX,
          worldY,
          worldZ,
          hashInt(cx, cz, effSeed + 8831) * Math.PI * 2,
          'military',
        );
        const rolled = rollExpansionLootForContainer(expBiomeId, Math.abs((cx * 73856093) ^ (cz * 19349663) ^ effSeed), 2);
        const slots: Array<import('./inventory').InventorySlotItem | null> = new Array(12).fill(null);
        for (let i = 0; i < rolled.length && i < slots.length; i++) {
          slots[i] = rolled[i];
        }
        crate.slots = slots;
        registerContainer(crate);
      } else if (spawnRoll > 0.976 && expKeys.length > 0) {
        // Scarce deterministic ground pickup cycling across expansion items
        const idx = Math.abs(Math.floor(hashInt(cx, cz, effSeed + 8863) * expKeys.length)) % expKeys.length;
        const expId = expKeys[idx];
        const def = EXPANSION_ITEM_REGISTRY[expId];
        // Rare firearms stay mostly in bunkers/crates, not lying randomly on grass
        if (def.category === 'firearm' && hashInt(cx, cz, effSeed + 9011) < 0.78) {
          // Skip excessive wild firearm spawns
        } else {
          registerLoot(
            createWorldLootItem({
              kind:
                def.category === 'firearm'
                  ? 'gun'
                  : def.category === 'ammo_variant'
                    ? 'ammo'
                    : def.category === 'medical'
                      ? 'medkit'
                      : def.category === 'food_water'
                        ? 'ration'
                        : 'scrap',
              x: worldX + 0.3,
              y: worldY + 0.04,
              z: worldZ + 0.3,
              yaw: hashInt(cx, cz, effSeed + 8891) * Math.PI * 2,
              label: def.name,
              expansionItemId: def.id,
              expansionQty: 1,
            }),
          );
        }
      }
    }
    } finally {
      activeColLandmarks = prevColLandmarks;
    }
  };

  // Pre-register cell (0,0) distant exploration POIs so map/compass & tests know where landmarks lie before streaming!
  for (const lm of getLandmarksForCell(0, 0)) {
    if (lm.kind === 'ranch_farm') {
      const flipX = computeFarmSideFlip(lm.vx, lm.vz, effSeed);
      const rx0 = flipX ? lm.vx - 32 : lm.vx + 2;
      const rz0 = lm.vz - 8;
      const rx1 = rx0 + 14;
      const rz1 = rz0 + 12;
      const rY = samplePadBaseY(rx0, rz0, rx1, rz1);
      registerPoiUnique({
        name: lm.title,
        x: ((rx0 + rx1) / 2) * VOXEL_SIZE,
        y: rY * VOXEL_SIZE,
        z: ((rz0 + rz1) / 2) * VOXEL_SIZE,
        role: 'Procedural American Homestead & Workbenches',
        kind: 'ranch',
      });
      const bx0 = flipX ? lm.vx + 4 : lm.vx - 34;
      const bz0 = lm.vz - 12;
      const bx1 = bx0 + 13;
      const bz1 = bz0 + 13;
      const bY = samplePadBaseY(bx0, bz0, bx1, bz1);
      registerPoiUnique({
        name: `${lm.title} Red Barn`,
        x: ((bx0 + bx1) / 2) * VOXEL_SIZE,
        y: bY * VOXEL_SIZE,
        z: ((bz0 + bz1) / 2) * VOXEL_SIZE,
        role: 'Hayloft Barn & Smithing Forge',
        kind: 'farm',
      });
    } else if (lm.kind === 'watchtower') {
      const baseY = samplePadBaseY(lm.vx - 4, lm.vz - 4, lm.vx + 4, lm.vz + 4);
      registerPoiUnique({
        name: lm.title,
        x: lm.vx * VOXEL_SIZE,
        y: (baseY + 14) * VOXEL_SIZE,
        z: lm.vz * VOXEL_SIZE,
        role: 'Fire Lookout Watchtower & Ammo Bench',
        kind: 'watchtower',
      });
    } else if (lm.kind === 'frontier_town') {
      const townY = samplePadBaseY(
        lm.vx - TOWN_HALF_SPAN_X + 6,
        lm.vz - TOWN_HALF_SPAN_Z + 6,
        lm.vx + TOWN_HALF_SPAN_X - 6,
        lm.vz + TOWN_HALF_SPAN_Z - 6,
      );
      registerPoiUnique({
        name: lm.title,
        x: lm.vx * VOXEL_SIZE,
        y: townY * VOXEL_SIZE,
        z: lm.vz * VOXEL_SIZE,
        role: 'Town: Police, Medical, Grocery, Essentials & Water Tower',
        kind: 'town',
      });
    } else if (lm.kind === 'uranium_mine') {
      const mY = sampleInfiniteTerrainHeightVy(lm.vx, lm.vz, effSeed) + 1;
      registerPoiUnique({
        name: lm.title,
        x: lm.vx * VOXEL_SIZE,
        y: mY * VOXEL_SIZE,
        z: lm.vz * VOXEL_SIZE,
        role: 'Subterranean Continuity Vault Reactor Shelter',
        kind: 'mine',
      });
    } else if (lm.kind === 'ambulance') {
      const aY = sampleInfiniteTerrainHeightVy(lm.vx, lm.vz, effSeed) + 1;
      registerPoiUnique({
        name: lm.title,
        x: lm.vx * VOXEL_SIZE,
        y: aY * VOXEL_SIZE,
        z: lm.vz * VOXEL_SIZE,
        role: 'Roadside Emergency Medical Supplies',
        kind: 'ambulance',
      });
    }
  }

  // Stream initial 13×13 chunk window around the isolated Plane Crash clearing (zero structures inside!)
  const crashVx = crashClearVx;
  const crashVz = crashClearVz;
  const spawnCx = Math.floor(crashVx / SUBCHUNK_SIZE);
  const spawnCz = Math.floor(crashVz / SUBCHUNK_SIZE);

  const initRadius = 6;
  for (let dz = -initRadius; dz <= initRadius; dz++) {
    for (let dx = -initRadius; dx <= initRadius; dx++) {
      world.ensureColumn(spawnCx + dx, spawnCz + dz);
    }
  }

  // Stamp the Smoking Plane Crash Site in Singleplayer ONLY — multiplayer uses parachute drop instead!
  const crashInfo = options?.skipPlaneCrash
    ? (() => {
        const wy = (sampleInfiniteTerrainHeightVy(crashVx, crashVz, effSeed) + 1) * VOXEL_SIZE;
        return {
          wakeX: crashVx * VOXEL_SIZE,
          wakeY: wy,
          wakeZ: crashVz * VOXEL_SIZE,
          beaconX: crashVx * VOXEL_SIZE,
          beaconY: wy,
          beaconZ: crashVz * VOXEL_SIZE,
        };
      })()
    : stampPlaneCrashSite(structCtx, crashVx, crashVz);
  // Pin spawn clearing columns so distant streaming never wipes the spawn site on revisit
  for (let dz = -4; dz <= 4; dz++) {
    for (let dx = -4; dx <= 4; dx++) {
      world.pinColumn(spawnCx + dx, spawnCz + dz);
    }
  }

  const spawnY = world.getGroundHeightAt(crashInfo.wakeX, crashInfo.wakeZ);
  world.markAllDirty();
  pendingNewDecals.length = 0;
  pendingNewLoot.length = 0;
  pendingNewContainers.length = 0;
  pendingNewProps.length = 0;
  pendingNewTowns.length = 0;

  allowAsyncLandmarkQueue = true;

  let _streamTopCx = new Int32Array(16);
  let _streamTopCz = new Int32Array(16);
  let _streamTopScore = new Float32Array(16);
  const streamAround = (
    worldX: number,
    worldZ: number,
    loadRadiusChunks: number,
    unloadRadiusChunks: number,
    maxColsPerTick = 3,
    lookDirX = 0,
    lookDirZ = 0,
  ) => {
    const centerCx = Math.floor(worldX / (SUBCHUNK_SIZE * VOXEL_SIZE));
    const centerCz = Math.floor(worldZ / (SUBCHUNK_SIZE * VOXEL_SIZE));
    const lookLenSq = lookDirX * lookDirX + lookDirZ * lookDirZ;
    const hasLook = lookLenSq > 0.01;
    const invLook = hasLook ? 1 / Math.sqrt(lookLenSq) : 0;
    const lx = lookDirX * invLook;
    const lz = lookDirZ * invLook;

    let generatedCols = 0;
    // Drain at most 1 queued landmark pre-generation column per tick, stamping when complete
    if (pendingLandmarkJobs.length > 0) {
      const job = pendingLandmarkJobs[0];
      let ensured = false;
      while (job.curCz <= job.maxCz) {
        if (job.curCx > job.maxCx) {
          job.curCx = job.minCx;
          job.curCz++;
          continue;
        }
        const tx = job.curCx++;
        const tz = job.curCz;
        if (!world.isColumnGenerated(tx, tz)) {
          world.ensureColumn(tx, tz);
          generatedCols++;
          ensured = true;
          break;
        }
      }
      if (!ensured && job.curCz > job.maxCz) {
        pendingLandmarkJobs.shift();
        finalizeLandmarkStamp(job.lm, job.minCx, job.maxCx, job.minCz, job.maxCz);
      }
    }

    // Select top-K missing chunk columns directly ahead of the camera using zero-allocation insertion scan
    const kMax = Math.max(0, maxColsPerTick);
    const topCx = _streamTopCx.length >= kMax ? _streamTopCx : (_streamTopCx = new Int32Array(Math.max(16, kMax)));
    const topCz = _streamTopCz.length >= kMax ? _streamTopCz : (_streamTopCz = new Int32Array(Math.max(16, kMax)));
    const topScore = _streamTopScore.length >= kMax ? _streamTopScore : (_streamTopScore = new Float32Array(Math.max(16, kMax)));
    let topCount = 0;
    const rSqMax = loadRadiusChunks * loadRadiusChunks + 2;
    if (kMax > 0) {
      for (let dz = -loadRadiusChunks; dz <= loadRadiusChunks; dz++) {
        for (let dx = -loadRadiusChunks; dx <= loadRadiusChunks; dx++) {
          const dSq = dx * dx + dz * dz;
          if (dSq > rSqMax) continue;
          const cx = centerCx + dx;
          const cz = centerCz + dz;
          if (world.isColumnGenerated(cx, cz)) continue;
          const dist = Math.sqrt(dSq);
          let score = dist;
          if (hasLook && dist > 0.5) {
            const dot = (dx * lx + dz * lz) / dist;
            // Strongly prioritize chunks ahead of camera view frustum!
            score -= dot * 2.6;
          }
          if (topCount < kMax || score < topScore[topCount - 1]) {
            let pos = topCount < kMax ? topCount++ : kMax - 1;
            while (pos > 0 && score < topScore[pos - 1]) {
              topCx[pos] = topCx[pos - 1];
              topCz[pos] = topCz[pos - 1];
              topScore[pos] = topScore[pos - 1];
              pos--;
            }
            topCx[pos] = cx;
            topCz[pos] = cz;
            topScore[pos] = score;
          }
        }
      }
      for (let i = 0; i < topCount; i++) {
        const tcx = topCx[i];
        const tcz = topCz[i];
        if (!world.isColumnGenerated(tcx, tcz)) {
          world.ensureColumn(tcx, tcz);
          generatedCols++;
        }
      }
    }

    let evictedChunkKeys: number[] = [];
    if (centerCx !== lastEvictCx || centerCz !== lastEvictCz) {
      lastEvictCx = centerCx;
      lastEvictCz = centerCz;
      evictedChunkKeys = world.evictDistantColumns(centerCx, centerCz, unloadRadiusChunks);
    }
    const newWallDecals = pendingNewDecals.splice(0, pendingNewDecals.length);
    const newLoot = pendingNewLoot.splice(0, pendingNewLoot.length);
    const newContainers = pendingNewContainers.splice(0, pendingNewContainers.length);
    const newProps = pendingNewProps.splice(0, pendingNewProps.length);
    const newTowns = pendingNewTowns.splice(0, pendingNewTowns.length);
    return { generatedCols, newWallDecals, newLoot, newContainers, newProps, newTowns, evictedChunkKeys };
  };

  return {
    seed: effSeed,
    world,
    spawn: { x: crashInfo.wakeX, y: spawnY, z: crashInfo.wakeZ, yaw: -0.65 },
    crashBeacon: { x: crashInfo.beaconX, y: crashInfo.beaconY, z: crashInfo.beaconZ },
    pois,
    wallDecals,
    worldLoot,
    containers,
    props,
    raiderCamps,
    suburbZones,
    ghoulCaves,
    towns,
    climate: createInitialClimate(weather),
    sampleTerrainHeightVy: (vx, vz) => sampleInfiniteTerrainHeightVy(vx, vz, effSeed),
    sampleBiome: (vx, vz) => getBiomeAt(vx, vz, effSeed),
    streamAround,
  };
}