/**
 * Pure, deterministic realistic subterranean cave generator.
 *
 * Tuned for grounded Wyoming geological realism:
 *  - Rare, genuinely hard-to-find cliff/hillside cave entrances
 *  - Tight, winding rock passages & occasional vaulted chambers (never hollow Swiss cheese)
 *  - Cohesive realistic rock palettes (karst limestone, cave slate, deep basalt, banded calcite,
 *    damp mossy limestone, and abandoned frontier mine drifts) — zero neon/cartoon glow spam
 *  - Deep vertical stratification scaling automatically with `waterLevelVy`
 *  - Matching rock slab resolver for natural bottom-half floor slabs & top-half ceiling slabs
 */

import { BLOCK_IDS } from './catalog';

export type CaveBiomeId =
  | 'karst_limestone'
  | 'deep_slate_rift'
  | 'basalt_magma'
  | 'crystal_geode'
  | 'fungal_biolume'
  | 'abandoned_mine';

export interface CaveColumnSegment {
  floorY: number;
  ceilY: number;
  caveBiome: CaveBiomeId;
  isWetPool: boolean;
  isEntrance: boolean;
  isRavine: boolean;
  isChamber: boolean;
  hasMineSupport: boolean;
  drippingCeiling: boolean;
}

export interface CaveBiomePalette {
  id: CaveBiomeId;
  label: string;
  fogHex: number;
  ambientTintHex: number;
  fogDensity: number;
  wallBlocks: readonly number[];
  floorBlocks: readonly number[];
  dripRateMult: number;
}

export const CAVE_BIOME_PALETTES: Record<CaveBiomeId, CaveBiomePalette> = {
  karst_limestone: {
    id: 'karst_limestone',
    label: 'Karst Limestone Passage',
    fogHex: 0x050608,
    ambientTintHex: 0x111518,
    fogDensity: 0.055,
    wallBlocks: [BLOCK_IDS.CAVE_STONE, BLOCK_IDS.WET_LIMESTONE, BLOCK_IDS.MADISON_LIMESTONE],
    floorBlocks: [BLOCK_IDS.CAVE_STONE, BLOCK_IDS.CREEK_GRAVEL, BLOCK_IDS.WET_LIMESTONE],
    dripRateMult: 1.25,
  },
  deep_slate_rift: {
    id: 'deep_slate_rift',
    label: 'Deep Slate Fracture',
    fogHex: 0x030406,
    ambientTintHex: 0x0d1014,
    fogDensity: 0.064,
    wallBlocks: [BLOCK_IDS.CAVE_SLATE, BLOCK_IDS.DEEP_BASALT, BLOCK_IDS.CAVE_STONE],
    floorBlocks: [BLOCK_IDS.CAVE_SLATE, BLOCK_IDS.CREEK_GRAVEL, BLOCK_IDS.DEEP_BASALT],
    dripRateMult: 0.7,
  },
  basalt_magma: {
    id: 'basalt_magma',
    label: 'Deep Basalt Fault',
    fogHex: 0x060404,
    ambientTintHex: 0x17100c,
    fogDensity: 0.068,
    wallBlocks: [BLOCK_IDS.DEEP_BASALT, BLOCK_IDS.COLUMBIA_BASALT, BLOCK_IDS.POWDER_RIVER_SCORIA],
    floorBlocks: [BLOCK_IDS.DEEP_BASALT, BLOCK_IDS.COLUMBIA_BASALT, BLOCK_IDS.CAVE_SLATE],
    dripRateMult: 0.35,
  },
  crystal_geode: {
    id: 'crystal_geode',
    label: 'Calcite Quartz Seam',
    fogHex: 0x050507,
    ambientTintHex: 0x141418,
    fogDensity: 0.054,
    wallBlocks: [BLOCK_IDS.CALCITE_BLOCK, BLOCK_IDS.WET_LIMESTONE, BLOCK_IDS.CAVE_SLATE],
    floorBlocks: [BLOCK_IDS.CALCITE_BLOCK, BLOCK_IDS.CAVE_STONE, BLOCK_IDS.CAVE_SLATE],
    dripRateMult: 0.85,
  },
  fungal_biolume: {
    id: 'fungal_biolume',
    label: 'Damp Mossy Grotto',
    fogHex: 0x040706,
    ambientTintHex: 0x101713,
    fogDensity: 0.056,
    wallBlocks: [BLOCK_IDS.MOSSY_CAVE_STONE, BLOCK_IDS.WET_LIMESTONE, BLOCK_IDS.CAVE_STONE],
    floorBlocks: [BLOCK_IDS.MOSSY_CAVE_STONE, BLOCK_IDS.CREEK_GRAVEL, BLOCK_IDS.CAVE_STONE],
    dripRateMult: 1.4,
  },
  abandoned_mine: {
    id: 'abandoned_mine',
    label: 'Abandoned Mine Drift',
    fogHex: 0x050504,
    ambientTintHex: 0x14110d,
    fogDensity: 0.058,
    wallBlocks: [BLOCK_IDS.CAVE_SLATE, BLOCK_IDS.WIND_RIVER_GRANITE, BLOCK_IDS.CAVE_STONE],
    floorBlocks: [BLOCK_IDS.CREEK_GRAVEL, BLOCK_IDS.CAVE_SLATE, BLOCK_IDS.DRY_BENTONITE_CLAY],
    dripRateMult: 0.55,
  },
};

/** Maps a geological rock block ID to its matching rock half-slab block ID. */
export function resolveCaveRockSlab(blockId: number): number {
  switch (blockId) {
    case BLOCK_IDS.CAVE_SLATE:
    case BLOCK_IDS.MOWRY_SHALE:
      return BLOCK_IDS.CAVE_SLATE_SLAB;
    case BLOCK_IDS.DEEP_BASALT:
    case BLOCK_IDS.COLUMBIA_BASALT:
    case BLOCK_IDS.POWDER_RIVER_SCORIA:
      return BLOCK_IDS.DEEP_BASALT_SLAB;
    case BLOCK_IDS.WET_LIMESTONE:
    case BLOCK_IDS.MADISON_LIMESTONE:
    case BLOCK_IDS.CALCITE_BLOCK:
      return BLOCK_IDS.LIMESTONE_SLAB;
    case BLOCK_IDS.WIND_RIVER_GRANITE:
      return BLOCK_IDS.WIND_RIVER_GRANITE_SLAB;
    case BLOCK_IDS.RED_DESERT_SANDSTONE:
      return BLOCK_IDS.SANDSTONE_SLAB;
    case BLOCK_IDS.ALPINE_SCREE:
      return BLOCK_IDS.ALPINE_SCREE_SLAB;
    default:
      return BLOCK_IDS.CAVE_STONE_SLAB;
  }
}

function hashInt(x: number, y: number, seed: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hashInt(ix, iz, seed);
  const b = hashInt(ix + 1, iz, seed);
  const c = hashInt(ix, iz + 1, seed);
  const d = hashInt(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Smooth domain-warped FBM value in [0..1] that never shows grid/sine repetition. */
export function fbmWarp2D(vx: number, vz: number, scale: number, seed: number): number {
  const wx = vx * scale + (valueNoise2D(vx * scale * 0.6, vz * scale * 0.6, seed + 17) - 0.5) * 1.9;
  const wz = vz * scale + (valueNoise2D(vx * scale * 0.6, vz * scale * 0.6, seed + 43) - 0.5) * 1.9;
  const n1 = valueNoise2D(wx, wz, seed);
  const n2 = valueNoise2D(wx * 2.03 + 7.1, wz * 2.03 - 3.7, seed + 97) * 0.5;
  const n3 = valueNoise2D(wx * 4.1 - 2.3, wz * 4.1 + 5.9, seed + 181) * 0.25;
  return (n1 + n2 + n3) / 1.75;
}

/**
 * Classifies which geological subterranean zone owns `(vx, vy, vz)` using large-scale
 * warped geological zones plus realistic depth stratification.
 */
export function getCaveBiomeAt(vx: number, vy: number, vz: number, seed: number): CaveBiomeId {
  const macro = fbmWarp2D(vx, vz, 0.009, seed + 7703);
  const rare = fbmWarp2D(vx + 211, vz - 137, 0.018, seed + 8819);
  if (rare > 0.78 && vy >= 10 && vy <= 76) return 'abandoned_mine';
  if (vy <= 36 && macro < 0.36) return 'basalt_magma';
  if (rare > 0.71 && vy >= 8 && vy <= 68) return 'crystal_geode';
  if (macro > 0.66 && vy <= 82) return 'fungal_biolume';
  if (macro > 0.34 && macro <= 0.48) return 'deep_slate_rift';
  return 'karst_limestone';
}

export function isCaveRockBlock(blockId: number): boolean {
  return (
    blockId === BLOCK_IDS.CAVE_STONE ||
    blockId === BLOCK_IDS.WET_LIMESTONE ||
    blockId === BLOCK_IDS.MOSSY_CAVE_STONE ||
    blockId === BLOCK_IDS.STALACTITE ||
    blockId === BLOCK_IDS.STALAGMITE ||
    blockId === BLOCK_IDS.DRIPSTONE_PILLAR ||
    blockId === BLOCK_IDS.CAVE_SLATE ||
    blockId === BLOCK_IDS.DEEP_BASALT ||
    blockId === BLOCK_IDS.CALCITE_BLOCK ||
    blockId === BLOCK_IDS.CAVE_MOSS_BLOCK ||
    blockId === BLOCK_IDS.MAGMA_CRUST ||
    blockId === BLOCK_IDS.CAVE_MUSHROOM_CAP ||
    blockId === BLOCK_IDS.MINE_TIMBER_BRACE ||
    blockId === BLOCK_IDS.COLUMBIA_BASALT ||
    blockId === BLOCK_IDS.WIND_RIVER_GRANITE ||
    blockId === BLOCK_IDS.CAVE_STONE_SLAB ||
    blockId === BLOCK_IDS.CAVE_SLATE_SLAB ||
    blockId === BLOCK_IDS.DEEP_BASALT_SLAB ||
    blockId === BLOCK_IDS.LIMESTONE_SLAB ||
    blockId === BLOCK_IDS.WIND_RIVER_GRANITE_SLAB
  );
}

/**
 * Evaluates rare, tight, realistic subterranean cave segments for column `(vx, vz)`.
 * Entrances are intentionally uncommon so discovering a cave feels rewarding.
 * Vertical placement scales cleanly with `waterLevelVy` (supports deep 256-voxel worlds!).
 */
export function evaluateCaveColumn(params: {
  vx: number;
  vz: number;
  gy: number;
  waterLevelVy: number;
  seed: number;
  nearRoad: boolean;
  distSqFromCrash: number;
}): CaveColumnSegment[] {
  const { vx, vz, gy, waterLevelVy, seed, nearRoad, distSqFromCrash } = params;
  const segments: CaveColumnSegment[] = [];
  if (gy < 12) return segments;

  // Regional rarity gate — keeps large stretches of rock solid while clustering spacious cavern networks
  const regionGate = fbmWarp2D(vx + 73, vz - 91, 0.0085, seed + 2203);
  if (regionGate < 0.45) return segments;

  const wormFieldA = Math.abs(fbmWarp2D(vx, vz, 0.024, seed + 4409) - 0.5);
  const wormFieldB = Math.abs(fbmWarp2D(vx + 130, vz - 95, 0.026, seed + 5507) - 0.5);
  const hitA = wormFieldA < 0.042;
  const hitB = wormFieldB < 0.036 && gy >= 16;

  // Only sample secondary expensive cave fields when potentially active
  const ravineField = regionGate > 0.56 && gy >= 24 && !nearRoad
    ? Math.abs(fbmWarp2D(vx - 80, vz + 140, 0.013, seed + 6607) - 0.5)
    : 1;
  const chamberField = regionGate > 0.52 && gy >= 22
    ? fbmWarp2D(vx + 45, vz + 77, 0.020, seed + 7717)
    : 0;
  const mineField = regionGate > 0.60 && gy >= 24 && !nearRoad
    ? Math.abs(fbmWarp2D(vx * 1.0, vz * 0.42, 0.017, seed + 10111) - 0.5)
    : 1;

  const hitRavine = ravineField < 0.020;
  const hitChamber = chamberField > 0.74;
  const hitMine = mineField < 0.016;
  if (!hitA && !hitB && !hitRavine && !hitChamber && !hitMine) return segments;

  const sizeMod = 0.85 + fbmWarp2D(vx, vz, 0.022, seed + 3301) * 0.85;
  const mouthNoise = hitA ? fbmWarp2D(vx - 31, vz + 29, 0.014, seed + 9103) : 0;
  const poolNoise = fbmWarp2D(vx, vz, 0.055, seed + 9941);

  // Depth tiers scaled smoothly to world sea level (works at seaLevel=16 in tests OR seaLevel=96 in live world)
  const upperBase = Math.max(8, Math.round(waterLevelVy * 0.72));
  const deepBase = Math.max(5, Math.round(waterLevelVy * 0.36));

  // Walkable hillside/cliff cave entrances (still reasonably rare!)
  const isSurfaceMouth =
    hitA &&
    !nearRoad &&
    gy >= waterLevelVy + 8 &&
    distSqFromCrash > 2500 &&
    regionGate > 0.58 &&
    wormFieldA < 0.042 &&
    mouthNoise > 0.74;

  const mouthLift = mouthNoise > 0.64 ? Math.min(1, (mouthNoise - 0.64) / 0.16) : 0;
  const maxCarveTop = isSurfaceMouth ? gy + 1 : Math.min(gy - 9, waterLevelVy - 4);

  // 1. Spacious upper/mid arterial rock passages
  if (hitA && maxCarveTop >= 7) {
    const upperY = Math.round(
      (upperBase + (fbmWarp2D(vx, vz, 0.016, seed + 1231) - 0.5) * Math.min(26, waterLevelVy * 0.32)) * (1 - mouthLift) +
        (gy - 2) * mouthLift,
    );
    const tNorm = 1 - wormFieldA / 0.042;
    const rad = Math.max(2, Math.round((1.4 + tNorm * 3.8) * sizeMod));
    const floorY = Math.max(4, upperY - Math.max(2, Math.round(rad * 0.72)));
    const ceilY = Math.min(maxCarveTop, upperY + rad + 4);
    if (ceilY - floorY >= 4) {
      const caveBiome = getCaveBiomeAt(vx, Math.round((floorY + ceilY) * 0.5), vz, seed);
      segments.push({
        floorY,
        ceilY,
        caveBiome,
        isWetPool: !isSurfaceMouth && floorY <= Math.max(8, waterLevelVy * 0.35) && poolNoise > 0.80 && wormFieldA < 0.022,
        isEntrance: isSurfaceMouth,
        isRavine: false,
        isChamber: false,
        hasMineSupport: caveBiome === 'abandoned_mine' && !isSurfaceMouth && Math.abs(vx % 10) === 0,
        drippingCeiling: !isSurfaceMouth && caveBiome !== 'basalt_magma' && hashInt(vx, vz, seed + 313) > 0.78,
      });
    }
  }

  // 2. Deep sweeping basalt & slate cavern passages
  if (hitB) {
    const deepY = Math.round(deepBase + (fbmWarp2D(vx, vz, 0.018, seed + 2237) - 0.5) * Math.min(22, waterLevelVy * 0.28));
    const tNorm = 1 - wormFieldB / 0.036;
    const rad = Math.max(2, Math.round((1.5 + tNorm * 4.2) * sizeMod));
    const floorY = Math.max(4, deepY - Math.max(2, Math.round(rad * 0.72)));
    const ceilY = Math.min(Math.min(gy - 11, waterLevelVy - 7), deepY + rad + 4);
    if (ceilY - floorY >= 4) {
      const caveBiome = getCaveBiomeAt(vx, Math.round((floorY + ceilY) * 0.5), vz, seed);
      segments.push({
        floorY,
        ceilY,
        caveBiome,
        isWetPool: floorY <= Math.max(7, waterLevelVy * 0.25) && poolNoise > 0.82 && wormFieldB < 0.018,
        isEntrance: false,
        isRavine: false,
        isChamber: false,
        hasMineSupport: caveBiome === 'abandoned_mine' && Math.abs(vz % 10) === 0,
        drippingCeiling: caveBiome !== 'basalt_magma' && hashInt(vx, vz, seed + 619) > 0.76,
      });
    }
  }

  // 3. Expanded vertical fault fractures / subterranean gorges
  if (hitRavine) {
    const tNorm = 1 - ravineField / 0.020;
    const floorY = Math.max(5, Math.round(deepBase * 0.58 + (1 - tNorm) * 4));
    const ceilY = Math.min(gy - 11, Math.round(floorY + 12 + tNorm * 14));
    if (ceilY - floorY >= 8) {
      const caveBiome = getCaveBiomeAt(vx, Math.round((floorY + ceilY) * 0.5), vz, seed);
      segments.push({
        floorY,
        ceilY,
        caveBiome: caveBiome === 'karst_limestone' ? 'deep_slate_rift' : caveBiome,
        isWetPool: floorY <= Math.max(7, waterLevelVy * 0.25) && poolNoise > 0.76,
        isEntrance: false,
        isRavine: true,
        isChamber: false,
        hasMineSupport: false,
        drippingCeiling: caveBiome !== 'basalt_magma' && hashInt(vx, vz, seed + 823) > 0.72,
      });
    }
  }

  // 4. Vaulted karst chambers deep underground (roomy, dramatic halls)
  if (hitChamber) {
    const lift = (chamberField - 0.74) / 0.26;
    const floorY = Math.max(5, Math.round(deepBase + (1 - lift) * 3));
    const ceilY = Math.min(gy - 12, Math.min(waterLevelVy - 8, Math.round(floorY + 7 + lift * 10)));
    if (ceilY - floorY >= 6) {
      const caveBiome = getCaveBiomeAt(vx, Math.round((floorY + ceilY) * 0.5), vz, seed);
      segments.push({
        floorY,
        ceilY,
        caveBiome,
        isWetPool: lift > 0.55 && poolNoise > 0.78 && caveBiome !== 'basalt_magma',
        isEntrance: false,
        isRavine: false,
        isChamber: true,
        hasMineSupport: false,
        drippingCeiling: caveBiome !== 'basalt_magma' && hashInt(vx, vz, seed + 991) > 0.74,
      });
    }
  }

  // 5. Timbered abandoned mine drifts (generous walkable headings)
  if (hitMine) {
    const shaftFloor = Math.max(10, Math.round(waterLevelVy * 0.52));
    const shaftCeil = Math.min(gy - 11, shaftFloor + 7);
    if (shaftCeil - shaftFloor >= 5) {
      segments.push({
        floorY: shaftFloor,
        ceilY: shaftCeil,
        caveBiome: 'abandoned_mine',
        isWetPool: false,
        isEntrance: false,
        isRavine: false,
        isChamber: false,
        hasMineSupport: Math.abs(vx % 10) === 0,
        drippingCeiling: hashInt(vx, vz, seed + 1151) > 0.86,
      });
    }
  }

  return segments;
}

/**
 * Computes continuous subterranean darkness [0..1] based on solid stone overhead,
 * cavern depth, and lateral sky occlusion.
 * 0 = open surface sky, 1 = pitch-black deep cave requiring torch/flashlight/NVG.
 */
export function computeCaveDarknessFactor(params: {
  overheadSolidCount: number;
  overheadCaveRock: boolean;
  playerY: number;
  surfaceY: number;
  lateralOccludedCount: number;
}): number {
  if (!params.overheadCaveRock || params.overheadSolidCount <= 0) return 0;
  const depthBelowSurface = Math.max(0, params.surfaceY - params.playerY);
  const depthNorm = Math.min(1, depthBelowSurface / 9.5);
  const roofNorm = Math.min(1, params.overheadSolidCount / 5);
  const sideNorm = Math.min(1, params.lateralOccludedCount / 4);
  const raw = roofNorm * 0.48 + depthNorm * 0.34 + sideNorm * 0.24;
  return Math.max(0, Math.min(1, raw));
}

/**
 * Rare underground zombie spawn probability for a cave chamber voxel column.
 * Stays genuinely rare and atmospheric.
 */
export function shouldSpawnRareCaveZombie(params: {
  vx: number;
  vz: number;
  floorY: number;
  ceilY: number;
  seed: number;
  caveBiome: CaveBiomeId;
  existingCaveZombieCount: number;
  maxCaveZombies: number;
}): boolean {
  if (params.existingCaveZombieCount >= params.maxCaveZombies) return false;
  if (params.ceilY - params.floorY < 4) return false;
  if (params.caveBiome === 'basalt_magma') return false;
  if (Math.abs(params.vx % 22) !== 11 || Math.abs(params.vz % 22) !== 11) return false;
  const roll = hashInt(params.vx, params.vz, params.seed + 14477);
  const biomeBonus = params.caveBiome === 'abandoned_mine' ? 0.08 : 0.0;
  return roll < 0.12 + biomeBonus;
}
