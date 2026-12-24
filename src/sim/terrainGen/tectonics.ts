/**
 * Stage 2: Planetary Tectonic Fields (2D Macro Skeleton)
 *
 * Completely independent of which biomes exist! Evaluates continuous domain-warped
 * planetary fields once per (x, z) column and routes them through monotonic Hermite
 * splines to establish massive geological structure BEFORE biome matching runs.
 */

import { evalMonotonicSpline, fbm2D, ridgedMultifractal2D, smoothstep, warp2D } from './noise';
import type { WorldGenConfig } from './config';

/**
 * Standardized multi-axis column sample shared across Stage 2, 3, 4, 5 & 6.
 * Supports optional future axes (`extraAxes`) such as weirdness, salinity, magic, etc.
 */
export interface ColumnSample {
  readonly x: number;
  readonly z: number;
  /** [-1, 1] deep ocean → shelf → coast → lowland → continental interior/plateau */
  readonly continentalness: number;
  /** [-1, 1] low = young sheer mountains/gorges, high = flat old floodplains/tablelands */
  readonly erosion: number;
  /** [0, 1] continuous folded ridged spine field for mountain arcs & valleys */
  readonly ridges: number;
  /** [-1, 1] large-scale temperature adjusted by elevation lapse rate */
  readonly temperature: number;
  /** [-1, 1] large-scale moisture/humidity field */
  readonly humidity: number;
  /** [0, 1] continuous domain-warped river centerline distance (→ 0 marks river center) */
  readonly riverField: number;
  /** True near coastlines where |continentalness| hugs the shoreline band */
  readonly isCoastal: boolean;
  /** True inside river channel influence */
  readonly isRiver: boolean;
  /** Baseline elevation Y produced purely by global tectonic splines */
  readonly macroHeight: number;
  /** Allowed local biome landform vertical exaggeration (prevents dunes dominating sheer peaks) */
  readonly reliefAmplitude: number;
  /** How tightly 3D density hugs macroHeight vs. breaking free into cliffs/overhangs */
  readonly squashingFactor: number;
  /** Intensity of 3D rock wall/overhang displacement */
  readonly jaggedness: number;
  /** Optional future climate/geology axes for modular biome packs */
  readonly extraAxes?: Readonly<Record<string, number>>;
}

const TECTONIC_CACHE_SIZE = 16384;
const TECTONIC_CACHE_MASK = TECTONIC_CACHE_SIZE - 1;
const tectonicCacheX = new Int32Array(TECTONIC_CACHE_SIZE);
const tectonicCacheZ = new Int32Array(TECTONIC_CACHE_SIZE);
const tectonicCacheSamples = new Array<ColumnSample | undefined>(TECTONIC_CACHE_SIZE);
let tectonicCacheSeed = Number.NaN;
let tectonicCachePreset = '';
let tectonicCacheSeaLevel = -1;

/**
 * Evaluates Stage 2 planetary tectonic fields for world coordinate `(x, z)` (in voxel units).
 * Strictly deterministic and independent of registered biomes or chunk load order.
 */
export function sampleTectonicColumn(
  x: number,
  z: number,
  worldSeed: number,
  config: WorldGenConfig,
): ColumnSample {
  if (
    tectonicCacheSeed !== worldSeed ||
    tectonicCachePreset !== config.presetName ||
    tectonicCacheSeaLevel !== config.seaLevel
  ) {
    tectonicCacheSeed = worldSeed;
    tectonicCachePreset = config.presetName;
    tectonicCacheSeaLevel = config.seaLevel;
    tectonicCacheSamples.fill(undefined);
  }
  const ix = Math.round(x);
  const iz = Math.round(z);
  const isInt = x === ix && z === iz;
  const qx = isInt ? ix : Math.floor(x);
  const qz = isInt ? iz : Math.floor(z);
  const slot = (Math.imul(qx, 73856093) ^ Math.imul(qz, 19349663)) & TECTONIC_CACHE_MASK;
  const cached = tectonicCacheSamples[slot];
  if (cached && tectonicCacheX[slot] === qx && tectonicCacheZ[slot] === qz) {
    return isInt ? cached : { ...cached, x, z };
  }

  const [wx, wz] = warp2D(qx, qz, worldSeed + 101, config.macroWarpFreq, config.macroWarpAmp, 2);

  // 1. Continentalness [-1, 1]
  const continentalness = Math.max(
    -1,
    Math.min(1, fbm2D(wx * config.continentalFreq, wz * config.continentalFreq, worldSeed + 211, 4, 2.02, 0.5)),
  );

  // 2. Erosion [-1, 1] (low = dramatic tectonic relief, high = broad weathered valleys)
  const erosion = Math.max(
    -1,
    Math.min(1, fbm2D(wx * config.erosionFreq + 41.3, wz * config.erosionFreq - 27.9, worldSeed + 349, 4, 2.05, 0.5)),
  );

  // 3. Folded Ridges [0, 1] (continuous tectonic arcs & intermontane valleys)
  const ridges = ridgedMultifractal2D(
    wx * config.ridgeFreq - 19.7,
    wz * config.ridgeFreq + 53.1,
    worldSeed + 491,
    4,
    2.12,
    0.52,
    2.0,
  );

  // 4. River Field: continuous ridged-zero channel running uninterrupted across plains & peaks
  const [rwx, rwz] = warp2D(qx, qz, worldSeed + 617, config.riverWarpFreq, config.riverWarpAmp, 2);
  const rawRiver = fbm2D(rwx * config.riverFreq, rwz * config.riverFreq, worldSeed + 733, 3, 2.0, 0.45);
  const riverField = Math.min(1, Math.abs(rawRiver));

  // Route tectonic fields through tuned monotonic Hermite splines
  const contHeight = evalMonotonicSpline(config.continentalSpline, continentalness);
  const erosionScale = evalMonotonicSpline(config.erosionReliefSpline, erosion);
  const ridgeLift = evalMonotonicSpline(config.ridgeSpline, ridges);
  const inlandMask = smoothstep(-0.18, 0.25, continentalness);

  // Combine macro height: vast shelves/plains separated by sudden escarpments & alpine belts
  const macroHeight = contHeight + ridgeLift * erosionScale * inlandMask;

  const reliefAmplitude = Math.max(
    1.5,
    evalMonotonicSpline(config.reliefAmpSpline, erosion) * (0.35 + 0.65 * inlandMask),
  );
  const squashingFactor = Math.max(
    0.04,
    evalMonotonicSpline(config.squashingSpline, erosion) * (1 - 0.35 * ridges * (1 - smoothstep(-0.5, 0.4, erosion))),
  );
  const jaggedness = Math.max(
    0,
    evalMonotonicSpline(config.jaggednessSpline, erosion) * (0.3 + 0.7 * ridges) * inlandMask,
  );

  // 5. Climate fields with realistic adiabatic elevation lapse rate
  const rawTemp = fbm2D(wx * config.temperatureFreq + 71.9, wz * config.temperatureFreq - 63.2, worldSeed + 857, 3);
  const elevAboveSea = Math.max(0, macroHeight - config.seaLevel);
  const tempLapse = elevAboveSea * config.temperatureLapsePerVoxel;
  const temperature = Math.max(-1, Math.min(1, rawTemp - tempLapse));

  const humidity = Math.max(
    -1,
    Math.min(1, fbm2D(wx * config.humidityFreq - 88.4, wz * config.humidityFreq + 34.7, worldSeed + 991, 3)),
  );

  const isCoastal = continentalness >= -0.14 && continentalness <= 0.14;
  const isRiver = riverField < config.riverWidth && continentalness > -0.05;

  const result: ColumnSample = {
    x: qx,
    z: qz,
    continentalness,
    erosion,
    ridges,
    temperature,
    humidity,
    riverField,
    isCoastal,
    isRiver,
    macroHeight,
    reliefAmplitude,
    squashingFactor,
    jaggedness,
  };
  tectonicCacheX[slot] = qx;
  tectonicCacheZ[slot] = qz;
  tectonicCacheSamples[slot] = result;
  return isInt ? result : { ...result, x, z };
}
