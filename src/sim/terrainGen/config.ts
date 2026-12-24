/**
 * Stage 7: Serializable WorldGenConfig & Curated Tectonic Presets
 *
 * Tuned for SCARRED's 0.5m³ half-voxel world (WORLD_VY = 256 → 128m vertical span):
 *  - Sea level at vy = 96 (48m) → 48m of deep diggable underground geology below sea level
 *    and 80m of soaring alpine ranges, plateaus, overhangs & sky above sea level.
 *  - Every field is JSON-serializable for deterministic replay, mods, and presets.
 */

import type { SplinePoint } from './noise';

export interface WorldGenConfig {
  readonly presetName: string;
  readonly seaLevel: number;
  readonly maxHeight: number;
  readonly snowlineBase: number;
  readonly blendRadiusVoxels: number;

  // Stage 2: Planetary Tectonic frequencies
  readonly macroWarpFreq: number;
  readonly macroWarpAmp: number;
  readonly continentalFreq: number;
  readonly erosionFreq: number;
  readonly ridgeFreq: number;
  readonly temperatureFreq: number;
  readonly temperatureLapsePerVoxel: number;
  readonly humidityFreq: number;

  // Stage 2: River centerline field
  readonly riverWarpFreq: number;
  readonly riverWarpAmp: number;
  readonly riverFreq: number;
  readonly riverWidth: number;
  readonly riverTunnelHeight: number;
  readonly minTunnelCeilingThickness: number;

  // Stage 2: Monotonic Hermite Splines
  readonly continentalSpline: ReadonlyArray<SplinePoint>;
  readonly erosionReliefSpline: ReadonlyArray<SplinePoint>;
  readonly ridgeSpline: ReadonlyArray<SplinePoint>;
  readonly reliefAmpSpline: ReadonlyArray<SplinePoint>;
  readonly squashingSpline: ReadonlyArray<SplinePoint>;
  readonly jaggednessSpline: ReadonlyArray<SplinePoint>;

  // Stage 4: 3D Volumetric Overhangs & Rare Realistic Caves
  readonly overhangWarpFreq: number;
  readonly overhangWarpAmp: number;
  readonly overhangFreq: number;
  readonly cavesEnabled: boolean;
  readonly caveMinRoofDepth: number;
  readonly caveWarpFreq: number;
  readonly caveWarpAmp: number;
  readonly caveNoodleFreq: number;
  readonly caveNoodleRadius: number;
  readonly caveCheeseFreq: number;
  readonly caveCheeseThreshold: number;

  // Stage 5: Geological strata & slope thresholds
  readonly strataWarpFreq: number;
  readonly strataWarpAmp: number;
  readonly strataBandHeight: number;
  readonly slabSlopeMin: number;
  readonly slabSlopeMax: number;
}

/**
 * BalancedRealistic — Default preset tuned for SCARRED's live 256-voxel-tall world.
 * Broad traversable lowlands, sweeping Wyoming-scale alpine ridges, crisp terraced mesas,
 * sculpted river gorges with subterranean mountain tunnels, and rare, tight realistic caves.
 */
export const BALANCED_REALISTIC_CONFIG: WorldGenConfig = {
  presetName: 'BalancedRealistic',
  seaLevel: 96,
  maxHeight: 256,
  snowlineBase: 162,
  blendRadiusVoxels: 10,

  macroWarpFreq: 0.0022,
  macroWarpAmp: 26,
  continentalFreq: 0.0014,
  erosionFreq: 0.0024,
  ridgeFreq: 0.0028,
  temperatureFreq: 0.0012,
  temperatureLapsePerVoxel: 0.0085,
  humidityFreq: 0.0015,

  riverWarpFreq: 0.0032,
  riverWarpAmp: 18,
  riverFreq: 0.0022,
  riverWidth: 0.048,
  riverTunnelHeight: 11,
  minTunnelCeilingThickness: 9,

  continentalSpline: [
    { x: -1.0, y: 66 },
    { x: -0.55, y: 76 },
    { x: -0.22, y: 92 },
    { x: -0.06, y: 95.5 },
    { x: 0.06, y: 99 },
    { x: 0.28, y: 106 },
    { x: 0.58, y: 122 },
    { x: 1.0, y: 142 },
  ],
  erosionReliefSpline: [
    { x: -1.0, y: 1.05 },
    { x: -0.45, y: 0.85 },
    { x: 0.0, y: 0.42 },
    { x: 0.45, y: 0.16 },
    { x: 1.0, y: 0.07 },
  ],
  ridgeSpline: [
    { x: 0.0, y: 0 },
    { x: 0.35, y: 8 },
    { x: 0.62, y: 28 },
    { x: 0.82, y: 54 },
    { x: 1.0, y: 78 },
  ],
  reliefAmpSpline: [
    { x: -1.0, y: 26 },
    { x: -0.4, y: 18 },
    { x: 0.1, y: 9 },
    { x: 0.6, y: 4.5 },
    { x: 1.0, y: 2.5 },
  ],
  squashingSpline: [
    { x: -1.0, y: 0.22 },
    { x: -0.35, y: 0.36 },
    { x: 0.25, y: 0.68 },
    { x: 1.0, y: 0.92 },
  ],
  jaggednessSpline: [
    { x: -1.0, y: 1.35 },
    { x: -0.45, y: 0.85 },
    { x: 0.05, y: 0.25 },
    { x: 0.55, y: 0.04 },
    { x: 1.0, y: 0.0 },
  ],

  overhangWarpFreq: 0.018,
  overhangWarpAmp: 5.5,
  overhangFreq: 0.042,

  // Spacious, realistic geological caves — wide enough to navigate comfortably while keeping solid roofs
  cavesEnabled: true,
  caveMinRoofDepth: 10,
  caveWarpFreq: 0.024,
  caveWarpAmp: 7.0,
  caveNoodleFreq: 0.036,
  caveNoodleRadius: 0.135,
  caveCheeseFreq: 0.022,
  caveCheeseThreshold: 0.58,

  strataWarpFreq: 0.010,
  strataWarpAmp: 4.5,
  strataBandHeight: 4.0,
  slabSlopeMin: 0.16,
  slabSlopeMax: 0.62,
};

/**
 * EpicTectonic — Dramatic cinematic preset with soaring alpine massifs,
 * deeper ocean basins, bolder overhangs, and longer subterranean river tunnels.
 */
export const EPIC_TECTONIC_CONFIG: WorldGenConfig = {
  ...BALANCED_REALISTIC_CONFIG,
  presetName: 'EpicTectonic',
  seaLevel: 94,
  maxHeight: 256,
  snowlineBase: 152,
  blendRadiusVoxels: 14,
  riverWidth: 0.056,
  riverTunnelHeight: 14,
  minTunnelCeilingThickness: 8,

  continentalSpline: [
    { x: -1.0, y: 52 },
    { x: -0.52, y: 68 },
    { x: -0.20, y: 90 },
    { x: -0.05, y: 94 },
    { x: 0.08, y: 100 },
    { x: 0.30, y: 112 },
    { x: 0.62, y: 132 },
    { x: 1.0, y: 156 },
  ],
  ridgeSpline: [
    { x: 0.0, y: 0 },
    { x: 0.30, y: 14 },
    { x: 0.56, y: 40 },
    { x: 0.78, y: 72 },
    { x: 1.0, y: 96 },
  ],
  reliefAmpSpline: [
    { x: -1.0, y: 34 },
    { x: -0.4, y: 24 },
    { x: 0.1, y: 12 },
    { x: 0.6, y: 5.5 },
    { x: 1.0, y: 3.0 },
  ],
  jaggednessSpline: [
    { x: -1.0, y: 1.9 },
    { x: -0.4, y: 1.2 },
    { x: 0.08, y: 0.35 },
    { x: 0.55, y: 0.06 },
    { x: 1.0, y: 0.0 },
  ],
};

export function serializeWorldGenConfig(config: WorldGenConfig): string {
  return JSON.stringify(config, null, 2);
}

export function deserializeWorldGenConfig(json: string): WorldGenConfig {
  const parsed = JSON.parse(json) as Partial<WorldGenConfig>;
  return { ...BALANCED_REALISTIC_CONFIG, ...parsed };
}
