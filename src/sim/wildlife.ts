/**
 * Wyoming Biome Wildlife & Sky Bird Ecosystem
 *
 * - 6 Biome-Matched Huntable Land Animals:
 *   - Rocky Mountain Elk (conifer_forest, river_meadow)
 *   - Mule Deer (conifer_forest, sage_plains, river_meadow)
 *   - Pronghorn Antelope (sage_plains, red_badlands)
 *   - Bighorn Sheep (alpine_ridge, red_badlands)
 *   - Snowshoe Hare (conifer_forest, alpine_ridge, river_meadow)
 *   - Prairie Coyote (sage_plains, red_badlands, frontier_town outskirts — stalks hares, flees loud gunshots)
 * - 3 Huntable Sky Birds (soaring/flocking overhead, shootable mid-air, tumble to ground to gather!):
 *   - Red-Tailed Hawk (soaring high thermals)
 *   - Mountain Raven (patrolling forests & towns, circles infected/corpses)
 *   - River Mallard (flocking over Wind River corridor)
 * - Ecosystem Blending:
 *   - Stealth concealment lets players stalk within close bow/rifle range
 *   - Gunshots & sprinting spook nearby herds & scatter low birds
 *   - Infected chase/spook wildlife; harvested venison/poultry/hide/feathers feed Cooking & Crafting benches
 */

import { BLOCK_IDS } from './catalog';
import { applyPlayerTrauma, CharacterState, HitZoneId } from './character';
import { InfectedEntity } from './infected';
import { InventorySlotItem } from './inventory';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { computePreyFleeTarget } from './worldPolish';
import { sharedWildlifePathCache, resolveEntityVerticalMove } from './aiPathfinding';
import { AiTrappedRegister } from './aiTrappedRegister';
import { BiomeId, getBiomeAt } from './worldGen';

export type AnimalSpecies =
  | 'elk'
  | 'mule_deer'
  | 'deer'
  | 'pronghorn'
  | 'bighorn_sheep'
  | 'snowshoe_hare'
  | 'rabbit'
  | 'squirrel'
  | 'fox'
  | 'coyote'
  | 'cow'
  | 'timber_wolf'
  | 'black_bear'
  | 'giant_spider'
  | 'bark_scorpion'
  | 'darkling_beetle'
  | 'dragonfly'
  | 'rattlesnake'
  | 'cave_bat'
  | 'blind_cave_salamander'
  | 'crystal_cave_beetle';

export type BirdSpecies = 'hawk' | 'raven' | 'mallard';

export interface AnimalSpec {
  species: AnimalSpecies;
  label: string;
  biomes: BiomeId[];
  maxHp: number;
  walkSpeedMs: number;
  fleeSpeedMs: number;
  bodyRadius: number;
  bodyHeight: number;
  bodyLength: number;
  hasAntlers: boolean;
  hasCurvedHorns: boolean;
  coatColor: number;
  accentColor: number;
  yieldVenison: number;
  yieldHide: number;
  spookRangeM: number;
}

export const ANIMAL_SPECS: Record<AnimalSpecies, AnimalSpec> = {
  elk: {
    species: 'elk',
    label: 'Rocky Mountain Elk',
    biomes: ['conifer_forest', 'river_meadow'],
    maxHp: 170,
    walkSpeedMs: 1.08,
    fleeSpeedMs: 6.4,
    bodyRadius: 0.52,
    bodyHeight: 1.55,
    bodyLength: 1.75,
    hasAntlers: true,
    hasCurvedHorns: false,
    coatColor: 0x8f7354,
    accentColor: 0x4b3828,
    yieldVenison: 4,
    yieldHide: 3,
    spookRangeM: 28,
  },
  mule_deer: {
    species: 'mule_deer',
    label: 'Mule Deer',
    biomes: ['conifer_forest', 'sage_plains', 'river_meadow'],
    maxHp: 110,
    walkSpeedMs: 0.96,
    fleeSpeedMs: 6.9,
    bodyRadius: 0.38,
    bodyHeight: 1.18,
    bodyLength: 1.25,
    hasAntlers: true,
    hasCurvedHorns: false,
    coatColor: 0x8a755e,
    accentColor: 0xd8d0c0,
    yieldVenison: 3,
    yieldHide: 2,
    spookRangeM: 26,
  },
  deer: {
    species: 'deer',
    label: 'Whitetail Deer',
    biomes: ['conifer_forest', 'river_meadow', 'sage_plains'],
    maxHp: 105,
    walkSpeedMs: 1.02,
    fleeSpeedMs: 7.2,
    bodyRadius: 0.36,
    bodyHeight: 1.14,
    bodyLength: 1.24,
    hasAntlers: true,
    hasCurvedHorns: false,
    coatColor: 0x9c7b57,
    accentColor: 0xe6e0d2,
    yieldVenison: 3,
    yieldHide: 2,
    spookRangeM: 27,
  },
  pronghorn: {
    species: 'pronghorn',
    label: 'Basin Pronghorn',
    biomes: ['sage_plains', 'red_badlands'],
    maxHp: 95,
    walkSpeedMs: 1.12,
    fleeSpeedMs: 7.9,
    bodyRadius: 0.35,
    bodyHeight: 1.1,
    bodyLength: 1.18,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0xb68150,
    accentColor: 0xebe4d6,
    yieldVenison: 2,
    yieldHide: 2,
    spookRangeM: 32,
  },
  bighorn_sheep: {
    species: 'bighorn_sheep',
    label: 'Cragback Ram',
    biomes: ['alpine_ridge', 'red_badlands'],
    maxHp: 135,
    walkSpeedMs: 0.88,
    fleeSpeedMs: 5.7,
    bodyRadius: 0.4,
    bodyHeight: 1.12,
    bodyLength: 1.2,
    hasAntlers: false,
    hasCurvedHorns: true,
    coatColor: 0x9b8c7c,
    accentColor: 0xd6cfc2,
    yieldVenison: 3,
    yieldHide: 2,
    spookRangeM: 24,
  },
  snowshoe_hare: {
    species: 'snowshoe_hare',
    label: 'Snowshoe Hare',
    biomes: ['conifer_forest', 'alpine_ridge', 'river_meadow'],
    maxHp: 28,
    walkSpeedMs: 0.84,
    fleeSpeedMs: 5.9,
    bodyRadius: 0.22,
    bodyHeight: 0.38,
    bodyLength: 0.46,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0xb5aaa0,
    accentColor: 0xe6e3dc,
    yieldVenison: 1,
    yieldHide: 1,
    spookRangeM: 18,
  },
  rabbit: {
    species: 'rabbit',
    label: 'Cottontail Rabbit',
    biomes: ['conifer_forest', 'river_meadow', 'sage_plains'],
    maxHp: 24,
    walkSpeedMs: 0.88,
    fleeSpeedMs: 6.1,
    bodyRadius: 0.18,
    bodyHeight: 0.34,
    bodyLength: 0.42,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x9b8369,
    accentColor: 0xe8e2d5,
    yieldVenison: 1,
    yieldHide: 1,
    spookRangeM: 19,
  },
  squirrel: {
    species: 'squirrel',
    label: 'Pine Squirrel',
    biomes: ['conifer_forest', 'river_meadow', 'alpine_ridge'],
    maxHp: 16,
    walkSpeedMs: 0.98,
    fleeSpeedMs: 5.6,
    bodyRadius: 0.14,
    bodyHeight: 0.24,
    bodyLength: 0.34,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x9e5d30,
    accentColor: 0x5c3318,
    yieldVenison: 1,
    yieldHide: 1,
    spookRangeM: 16,
  },
  fox: {
    species: 'fox',
    label: 'Red Fox',
    biomes: ['conifer_forest', 'river_meadow', 'sage_plains', 'alpine_ridge'],
    maxHp: 52,
    walkSpeedMs: 1.32,
    fleeSpeedMs: 5.8,
    bodyRadius: 0.26,
    bodyHeight: 0.58,
    bodyLength: 0.88,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0xc25422,
    accentColor: 0x26211e,
    yieldVenison: 1,
    yieldHide: 2,
    spookRangeM: 18,
  },
  coyote: {
    species: 'coyote',
    label: 'Prairie Coyote',
    biomes: ['sage_plains', 'red_badlands', 'frontier_town'],
    maxHp: 80,
    walkSpeedMs: 1.22,
    fleeSpeedMs: 5.6,
    bodyRadius: 0.32,
    bodyHeight: 0.78,
    bodyLength: 1.05,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x8d7d67,
    accentColor: 0x4e4338,
    yieldVenison: 1,
    yieldHide: 2,
    spookRangeM: 19,
  },
  cow: {
    species: 'cow',
    label: 'Pasture Cow',
    biomes: ['river_meadow', 'sage_plains'],
    maxHp: 185,
    walkSpeedMs: 0.72,
    fleeSpeedMs: 2.8,
    bodyRadius: 0.56,
    bodyHeight: 1.42,
    bodyLength: 1.85,
    hasAntlers: false,
    hasCurvedHorns: true,
    coatColor: 0xded9ce,
    accentColor: 0x2b2824,
    yieldVenison: 4,
    yieldHide: 3,
    spookRangeM: 9,
  },
  timber_wolf: {
    species: 'timber_wolf',
    label: 'Timberline Wolf',
    biomes: ['conifer_forest', 'alpine_ridge', 'river_meadow'],
    maxHp: 115,
    walkSpeedMs: 1.42,
    fleeSpeedMs: 4.5,
    bodyRadius: 0.36,
    bodyHeight: 0.88,
    bodyLength: 1.24,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x5c6066,
    accentColor: 0x2a2d32,
    yieldVenison: 2,
    yieldHide: 2,
    spookRangeM: 14,
  },
  black_bear: {
    species: 'black_bear',
    label: 'Black Bear',
    biomes: ['conifer_forest', 'alpine_ridge', 'peat_bog_mire', 'river_meadow'],
    maxHp: 240,
    walkSpeedMs: 1.25,
    fleeSpeedMs: 4.15,
    bodyRadius: 0.52,
    bodyHeight: 1.22,
    bodyLength: 1.72,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x1b1a19,
    accentColor: 0x5c4734,
    yieldVenison: 5,
    yieldHide: 4,
    spookRangeM: 12,
  },
  giant_spider: {
    species: 'giant_spider',
    label: 'Timber Wolf Spider',
    biomes: ['conifer_forest', 'alpine_ridge'],
    maxHp: 24,
    walkSpeedMs: 1.55,
    fleeSpeedMs: 3.2,
    bodyRadius: 0.16,
    bodyHeight: 0.14,
    bodyLength: 0.28,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x2f2823,
    accentColor: 0x5a2b22,
    yieldVenison: 0,
    yieldHide: 0,
    spookRangeM: 6,
  },
  bark_scorpion: {
    species: 'bark_scorpion',
    label: 'Mesa Bark Scorpion',
    biomes: ['red_badlands', 'sage_plains'],
    maxHp: 18,
    walkSpeedMs: 1.25,
    fleeSpeedMs: 2.6,
    bodyRadius: 0.14,
    bodyHeight: 0.12,
    bodyLength: 0.26,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0xb68a4c,
    accentColor: 0x6e4d23,
    yieldVenison: 0,
    yieldHide: 0,
    spookRangeM: 5,
  },
  darkling_beetle: {
    species: 'darkling_beetle',
    label: 'Darkling Beetle',
    biomes: ['conifer_forest', 'sage_plains', 'red_badlands'],
    maxHp: 12,
    walkSpeedMs: 0.9,
    fleeSpeedMs: 1.8,
    bodyRadius: 0.1,
    bodyHeight: 0.08,
    bodyLength: 0.18,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x26282e,
    accentColor: 0x484d56,
    yieldVenison: 0,
    yieldHide: 0,
    spookRangeM: 4,
  },
  dragonfly: {
    species: 'dragonfly',
    label: 'Creek Dragonfly',
    biomes: ['river_meadow'],
    maxHp: 8,
    walkSpeedMs: 2.4,
    fleeSpeedMs: 4.8,
    bodyRadius: 0.1,
    bodyHeight: 0.1,
    bodyLength: 0.24,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x2e7d8c,
    accentColor: 0x7cb8c2,
    yieldVenison: 0,
    yieldHide: 0,
    spookRangeM: 6,
  },
  rattlesnake: {
    species: 'rattlesnake',
    label: 'Prairie Rattlesnake',
    biomes: ['red_badlands', 'sage_plains', 'alkali_salt_flats', 'scorched_timber_burn'],
    maxHp: 24,
    walkSpeedMs: 1.05,
    fleeSpeedMs: 2.35,
    bodyRadius: 0.22,
    bodyHeight: 0.14,
    bodyLength: 1.05,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x8f7a52,
    accentColor: 0x453521,
    yieldVenison: 1,
    yieldHide: 1,
    spookRangeM: 7.5,
  },
  cave_bat: {
    species: 'cave_bat',
    label: 'Townsend Cave Bat',
    biomes: ['alpine_talus_ridge', 'conifer_forest', 'red_badlands'],
    maxHp: 14,
    walkSpeedMs: 2.2,
    fleeSpeedMs: 5.4,
    bodyRadius: 0.22,
    bodyHeight: 0.28,
    bodyLength: 0.34,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x3b312d,
    accentColor: 0x6b5348,
    yieldVenison: 0,
    yieldHide: 1,
    spookRangeM: 9.0,
  },
  blind_cave_salamander: {
    species: 'blind_cave_salamander',
    label: 'Blind Cave Olm',
    biomes: ['river_meadow', 'peat_bog_mire'],
    maxHp: 18,
    walkSpeedMs: 0.65,
    fleeSpeedMs: 1.55,
    bodyRadius: 0.16,
    bodyHeight: 0.14,
    bodyLength: 0.56,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0xd9c7c0,
    accentColor: 0xe87b92,
    yieldVenison: 1,
    yieldHide: 0,
    spookRangeM: 5.5,
  },
  crystal_cave_beetle: {
    species: 'crystal_cave_beetle',
    label: 'Crystal Carapace Beetle',
    biomes: ['alpine_talus_ridge', 'red_badlands'],
    maxHp: 32,
    walkSpeedMs: 0.9,
    fleeSpeedMs: 2.0,
    bodyRadius: 0.24,
    bodyHeight: 0.22,
    bodyLength: 0.44,
    hasAntlers: false,
    hasCurvedHorns: false,
    coatColor: 0x1d242e,
    accentColor: 0x52f2d8,
    yieldVenison: 0,
    yieldHide: 1,
    spookRangeM: 6.5,
  },
};

export interface BirdSpec {
  species: BirdSpecies;
  label: string;
  cruiseSpeedMs: number;
  cruiseAltAboveGround: number;
  wingSpanM: number;
  plumageColor: number;
  accentColor: number;
  yieldPoultry: number;
  yieldFeathers: number;
}

export const BIRD_SPECS: Record<BirdSpecies, BirdSpec> = {
  hawk: {
    species: 'hawk',
    label: 'Red-Tailed Hawk',
    cruiseSpeedMs: 7.8,
    cruiseAltAboveGround: 18,
    wingSpanM: 1.15,
    plumageColor: 0x6b4b34,
    accentColor: 0x9b4b2c,
    yieldPoultry: 1,
    yieldFeathers: 4,
  },
  raven: {
    species: 'raven',
    label: 'Mountain Raven',
    cruiseSpeedMs: 6.4,
    cruiseAltAboveGround: 13.5,
    wingSpanM: 0.92,
    plumageColor: 0x222428,
    accentColor: 0x353b45,
    yieldPoultry: 1,
    yieldFeathers: 3,
  },
  mallard: {
    species: 'mallard',
    label: 'Creek Mallard',
    cruiseSpeedMs: 6.9,
    cruiseAltAboveGround: 10.5,
    wingSpanM: 0.84,
    plumageColor: 0x5c5348,
    accentColor: 0x285642,
    yieldPoultry: 2,
    yieldFeathers: 3,
  },
};

export interface WildlifeEntity {
  id: number;
  species: AnimalSpecies;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  harvested: boolean;
  skinned?: boolean;
  state: 'graze' | 'wander' | 'alert' | 'flee' | 'hunt';
  stateTimer: number;
  alertLookYaw?: number;
  alertThreatX?: number;
  alertThreatZ?: number;
  stridePhase: number;
  hitFlashTimer: number;
  fallTimer: number;
  targetX: number;
  targetZ: number;
  vy?: number;
  howlTimer?: number;
  rattleTimer?: number;
  attackCooldown?: number;
  attackWindupTimer?: number;
  staggerTimer?: number;
  flankAngle?: number;
  pattyTimer?: number;
  isSwimming?: boolean;
  lootGrid?: Array<InventorySlotItem | null>;
  /** Severed gore limbs/head on downed or killed wildlife (excluded from raycasts). */
  severedLimbs?: {
    head?: boolean;
    leftArm?: boolean;
    rightArm?: boolean;
    leftLeg?: boolean;
    rightLeg?: boolean;
  };
  /** Accumulated gore-capable hits per limb (wildlife is tougher to dismember than zombies). */
  goreLimbHits?: Partial<Record<'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg', number>>;
  deathImpulseX?: number;
  deathImpulseZ?: number;
  /** Remaining duration of directional hit/shot stumble reaction (seconds). */
  stumbleTimer?: number;
  stumbleMaxTimer?: number;
  stumbleDirX?: number;
  stumbleDirZ?: number;
  stumbleZone?: 'head' | 'torso' | 'limbs';
  stumbleVariant?: number;
  /** True when animal is injured badly (or took a limb hit) and visibly limps at reduced speed. */
  injuredLimp?: boolean;
  /** Which side the limping animal favors (-1 left, +1 right). */
  limpSide?: number;
}

export interface SkyBirdEntity {
  id: number;
  species: BirdSpecies;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  orbitCenterX: number;
  orbitCenterZ: number;
  orbitRadius: number;
  orbitAngle: number;
  orbitSpeed: number;
  targetAlt: number;
  wingPhase: number;
  alive: boolean;
  grounded: boolean;
  harvested: boolean;
  spookTimer: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SPECIES_BY_BIOME: Record<BiomeId, AnimalSpecies[]> = {
  conifer_forest: ['deer', 'elk', 'mule_deer', 'rabbit', 'squirrel', 'fox', 'snowshoe_hare', 'timber_wolf', 'black_bear', 'giant_spider', 'darkling_beetle'],
  sage_plains: ['pronghorn', 'deer', 'mule_deer', 'rabbit', 'fox', 'cow', 'coyote', 'bark_scorpion', 'darkling_beetle', 'rattlesnake'],
  river_meadow: ['deer', 'rabbit', 'squirrel', 'fox', 'cow', 'elk', 'mule_deer', 'snowshoe_hare', 'black_bear', 'dragonfly'],
  red_badlands: ['bighorn_sheep', 'pronghorn', 'rabbit', 'coyote', 'timber_wolf', 'bark_scorpion', 'darkling_beetle', 'rattlesnake'],
  alpine_ridge: ['bighorn_sheep', 'squirrel', 'fox', 'snowshoe_hare', 'timber_wolf', 'black_bear'],
  frontier_town: ['cow', 'rabbit', 'fox', 'coyote', 'deer'],
  scorched_timber_burn: ['coyote', 'bark_scorpion', 'darkling_beetle', 'rabbit', 'rattlesnake'],
  alkali_salt_flats: ['pronghorn', 'coyote', 'timber_wolf', 'bark_scorpion', 'darkling_beetle', 'rattlesnake'],
  peat_bog_mire: ['deer', 'rabbit', 'fox', 'black_bear', 'dragonfly', 'giant_spider'],
  alpine_talus_ridge: ['bighorn_sheep', 'snowshoe_hare', 'timber_wolf', 'squirrel'],
  ashfall_exclusion_zone: ['coyote', 'darkling_beetle', 'giant_spider', 'bark_scorpion'],
  flooded_quarry_flats: ['deer', 'dragonfly', 'rabbit', 'fox', 'coyote'],
};

let wildlifeNextId = 1;

const GRAZABLE_BLOCK_IDS = new Set<number>([
  BLOCK_IDS.BUFFALO_GRASS,
  BLOCK_IDS.BLUEBUNCH_WHEATGRASS,
  BLOCK_IDS.BRACKEN_FERN,
  BLOCK_IDS.MEADOW_SOD,
  BLOCK_IDS.TALL_WOODLAND_FERN,
]);

/**
 * Returns true if there is a grass/meadow/fern block within a small horizontal radius around the animal.
 */
export function isNearGrassBlock(
  world: HalfVoxelWorld,
  x: number,
  y: number,
  z: number,
  radiusVoxels = 3,
): boolean {
  const cx = Math.floor(x / VOXEL_SIZE);
  const cy = Math.floor(y / VOXEL_SIZE);
  const cz = Math.floor(z / VOXEL_SIZE);
  for (let dz = -radiusVoxels; dz <= radiusVoxels; dz += 1) {
    for (let dx = -radiusVoxels; dx <= radiusVoxels; dx += 1) {
      for (let dy = -2; dy <= 1; dy += 1) {
        const bid = world.getBlock(cx + dx, cy + dy, cz + dz);
        if (GRAZABLE_BLOCK_IDS.has(bid)) return true;
      }
    }
  }
  return false;
}

/**
 * Returns true if (x, z) lies inside a nuclear fallout biome or within radius of an active radiation source.
 */
export function isNuclearAreaForWildlife(
  world: HalfVoxelWorld,
  x: number,
  z: number,
  radBufferM = 20,
): boolean {
  const vx = Math.floor(x / VOXEL_SIZE);
  const vz = Math.floor(z / VOXEL_SIZE);
  if (getBiomeAt(vx, vz) === 'ashfall_exclusion_zone') return true;
  const srcs = world.radiationSources;
  if (srcs && srcs.length > 0) {
    const r2 = radBufferM * radBufferM;
    for (let i = 0; i < srcs.length; i++) {
      const s = srcs[i];
      if (s.msvH < 0.08) continue;
      const dx = s.vx * VOXEL_SIZE - x;
      const dz = s.vz * VOXEL_SIZE - z;
      if (dx * dx + dz * dz <= r2) return true;
    }
  }
  return false;
}

/**
 * Rejects water, submerged riverbeds, building roofs, decks, asphalt, nuclear zones, and any non-natural surface
 * so wildlife only ever spawns on healthy natural dry terrain.
 */
export function isValidNaturalAnimalSpawn(
  world: HalfVoxelWorld,
  x: number,
  z: number,
  radius: number,
  height: number,
): { ok: boolean; groundY: number } {
  const vx = Math.floor(x / VOXEL_SIZE);
  const vz = Math.floor(z / VOXEL_SIZE);
  const groundY = world.getStandableTerrainHeightAt(x, z);
  if (isNuclearAreaForWildlife(world, x, z, 22)) {
    return { ok: false, groundY };
  }
  const belowVy = Math.floor((groundY - 0.08) / VOXEL_SIZE);
  const belowBlock = world.getBlock(vx, belowVy, vz);
  if (belowBlock === BLOCK_IDS.AIR || belowBlock === BLOCK_IDS.SNOWMELT_WATER) {
    return { ok: false, groundY };
  }
  if (belowVy > 3 && !world.isSolid(vx, belowVy - 1, vz)) {
    return { ok: false, groundY };
  }
  if (!world.isNaturalTerrainBlock(belowBlock)) {
    return { ok: false, groundY };
  }
  // Reject submerged riverbeds or shallow water tiles
  if (world.getWaterSurfaceY(x, groundY + 0.2, z, 2.8, true) >= groundY - 0.14) {
    return { ok: false, groundY };
  }
  if (world.getBlock(vx, belowVy + 1, vz) === BLOCK_IDS.SNOWMELT_WATER) {
    return { ok: false, groundY };
  }
  if (world.collidesBox(x, groundY + 0.05, z, radius, height)) {
    return { ok: false, groundY };
  }
  return { ok: true, groundY };
}

export function spawnWyomingWildlife(
  world: HalfVoxelWorld,
  seed: number,
  playerSpawnX: number,
  playerSpawnZ: number,
): { animals: WildlifeEntity[]; birds: SkyBirdEntity[] } {
  const rng = mulberry32(seed ^ 0x51a7c3f1);
  const animals: WildlifeEntity[] = [];
  const birds: SkyBirdEntity[] = [];

  // Spawn 11 sparse biome-authentic land animals across a 20m..88m ring (zombies outnumber animals sharply!)
  let wolfCount = 0;
  let bearCount = 0;
  for (let attempt = 0; attempt < 320 && animals.length < 11; attempt++) {
    const angle = rng() * Math.PI * 2;
    const dist = 20 + rng() * 68;
    const x = playerSpawnX + Math.cos(angle) * dist;
    const z = playerSpawnZ + Math.sin(angle) * dist;

    world.ensureColumn(Math.floor(x / (16 * VOXEL_SIZE)), Math.floor(z / (16 * VOXEL_SIZE)));
    const vx = Math.floor(x / VOXEL_SIZE);
    const vz = Math.floor(z / VOXEL_SIZE);

    const biome = getBiomeAt(vx, vz);
    const pool = dist < 65
      ? SPECIES_BY_BIOME[biome].filter((sp) => sp !== 'timber_wolf' && sp !== 'black_bear' && sp !== 'giant_spider')
      : SPECIES_BY_BIOME[biome];
    const safePool = pool.length > 0 ? pool : (['mule_deer'] as AnimalSpecies[]);
    let species = safePool[Math.floor(rng() * safePool.length)];
    const isMountainWolfBiome = biome === 'alpine_ridge' || biome === 'alpine_talus_ridge';
    const isDesertWolfBiome = biome === 'red_badlands' || biome === 'alkali_salt_flats';
    const wolfMaxSpawn = isMountainWolfBiome ? 2 : 1;
    const wolfSpawnRoll = isMountainWolfBiome ? 0.52 : isDesertWolfBiome ? 0.22 : 0.28;
    if (species === 'timber_wolf' && (wolfCount >= wolfMaxSpawn || rng() > wolfSpawnRoll)) {
      const nonWolf = safePool.filter((sp) => sp !== 'timber_wolf' && sp !== 'black_bear');
      if (nonWolf.length === 0) continue;
      species = nonWolf[Math.floor(rng() * nonWolf.length)];
    }
    // Black bears are RARE: max 1 at spawn and ~14% roll when picked
    if (species === 'black_bear' && (bearCount >= 1 || rng() > 0.14)) {
      const nonBear = safePool.filter((sp) => sp !== 'black_bear');
      if (nonBear.length === 0) continue;
      species = nonBear[Math.floor(rng() * nonBear.length)];
    }
    const spec = ANIMAL_SPECS[species];
    const spawnCheck = isValidNaturalAnimalSpawn(world, x, z, spec.bodyRadius, spec.bodyHeight);
    if (!spawnCheck.ok) continue;
    const groundY = spawnCheck.groundY;
    if (species === 'timber_wolf') wolfCount++;
    if (species === 'black_bear') bearCount++;

    animals.push({
      id: wildlifeNextId++,
      species,
      x,
      y: groundY,
      z,
      yaw: rng() * Math.PI * 2,
      vx: 0,
      vy: 0,
      vz: 0,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      alive: true,
      harvested: false,
      state: rng() < 0.72 ? 'graze' : 'wander',
      stateTimer: 5.5 + rng() * 8.0,
      stridePhase: rng() * Math.PI * 2,
      hitFlashTimer: 0,
      fallTimer: 0,
      targetX: x,
      targetZ: z,
      howlTimer: species === 'timber_wolf' ? 55 + rng() * 55 : undefined,
      rattleTimer: species === 'rattlesnake' ? 4 + rng() * 6 : undefined,
    });
  }

  // Sparse scenic frontier wildlife (no overcrowded yard full of darting animals)
  const nearOffsets: Array<[number, number, AnimalSpecies]> = [
    [24, 18, 'deer'],
    [-26, 20, 'elk'],
    [14, 18, 'squirrel'],
  ];
  for (const [ox, oz, sp] of nearOffsets) {
    let nx = playerSpawnX + ox;
    let nz = playerSpawnZ + oz;
    world.ensureColumn(Math.floor(nx / (16 * VOXEL_SIZE)), Math.floor(nz / (16 * VOXEL_SIZE)));
    const spec = ANIMAL_SPECS[sp];
    let spawnCheck = isValidNaturalAnimalSpawn(world, nx, nz, spec.bodyRadius, spec.bodyHeight);
    let groundY = spawnCheck.groundY;
    if (!spawnCheck.ok) {
      let foundDry = false;
      for (let r = 4; r <= 24 && !foundDry; r += 4) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const tx = nx + Math.cos(a) * r;
          const tz = nz + Math.sin(a) * r;
          world.ensureColumn(Math.floor(tx / (16 * VOXEL_SIZE)), Math.floor(tz / (16 * VOXEL_SIZE)));
          const cand = isValidNaturalAnimalSpawn(world, tx, tz, spec.bodyRadius, spec.bodyHeight);
          if (cand.ok) {
            nx = tx;
            nz = tz;
            groundY = cand.groundY;
            spawnCheck = cand;
            foundDry = true;
            break;
          }
        }
      }
      if (!foundDry) continue;
    }
    if (spawnCheck.ok) {
      animals.push({
        id: wildlifeNextId++,
        species: sp,
        x: nx,
        y: groundY,
        z: nz,
        yaw: rng() * Math.PI * 2,
        vx: 0,
        vy: 0,
        vz: 0,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        alive: true,
        harvested: false,
        state: sp === 'timber_wolf' ? 'wander' : 'graze',
        stateTimer: 4,
        stridePhase: 0,
        hitFlashTimer: 0,
        fallTimer: 0,
        targetX: nx,
        targetZ: nz,
        howlTimer: sp === 'timber_wolf' ? 60 + rng() * 55 : undefined,
        pattyTimer: sp === 'cow' ? 14 + rng() * 16 : undefined,
        attackCooldown: 0,
      });
    }
  }

  // Spawn just 4 sparse, atmospheric soaring Wyoming sky birds (2 Hawks, 1 Raven, 1 Mallard)
  const sparseSpecies: BirdSpecies[] = ['hawk', 'hawk', 'raven', 'mallard'];
  for (let i = 0; i < sparseSpecies.length; i++) {
    const species = sparseSpecies[i];
    const spec = BIRD_SPECS[species];
    const spreadAng = (i / sparseSpecies.length) * Math.PI * 2 + rng() * 0.9;
    const cx = playerSpawnX + Math.cos(spreadAng) * (18 + rng() * 24);
    const cz = playerSpawnZ + Math.sin(spreadAng) * (18 + rng() * 24);
    const orbitRadius = 26 + rng() * 22;
    const angle = rng() * Math.PI * 2;
    const bx = cx + Math.cos(angle) * orbitRadius;
    const bz = cz + Math.sin(angle) * orbitRadius;
    world.ensureColumn(Math.floor(bx / (16 * VOXEL_SIZE)), Math.floor(bz / (16 * VOXEL_SIZE)));
    const ground = world.getGroundHeightAt(bx, bz);
    const alt = ground + spec.cruiseAltAboveGround + 5 + rng() * 5;

    birds.push({
      id: wildlifeNextId++,
      species,
      x: bx,
      y: Math.min(world.sizeY * VOXEL_SIZE - 2, alt),
      z: bz,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: angle + Math.PI * 0.5,
      orbitCenterX: cx,
      orbitCenterZ: cz,
      orbitRadius,
      orbitAngle: angle,
      orbitSpeed: (rng() < 0.5 ? 1 : -1) * (spec.cruiseSpeedMs / Math.max(18, orbitRadius)),
      targetAlt: alt,
      wingPhase: rng() * Math.PI * 2,
      alive: true,
      grounded: false,
      harvested: false,
      spookTimer: 0,
    });
  }

  return { animals, birds };
}

/**
 * Infinite-world wildlife & bird maintenance:
 * Recycles distant animals (> 95m) into fresh biome-matched herds ahead of exploration,
 * and smoothly drifts the 4 sparse bird orbit centers as the player travels across the valley.
 */
export function maintainInfiniteWildlife(
  animals: WildlifeEntity[],
  birds: SkyBirdEntity[],
  world: HalfVoxelWorld,
  playerX: number,
  playerZ: number,
): void {
  // Recycle far-behind animals so infinite exploration stays populated with biome-matched game
  for (let i = animals.length - 1; i >= 0; i--) {
    const a = animals[i];
    const ax = a.x - playerX;
    const az = a.z - playerZ;
    if (ax * ax + az * az > 9216) {
      sharedWildlifePathCache.clear(a.id);
      animals.splice(i, 1);
    }
  }

  let activeWolves = 0;
  let activeBears = 0;
  for (const a of animals) {
    if (!a.alive) continue;
    if (a.species === 'timber_wolf') activeWolves++;
    else if (a.species === 'black_bear') activeBears++;
  }

  const targetCount = 14;
  let attempts = 0;
  while (animals.length < targetCount && attempts < 22) {
    attempts++;
    const angle = Math.random() * Math.PI * 2;
    const dist = 42 + Math.random() * 40;
    const x = playerX + Math.cos(angle) * dist;
    const z = playerZ + Math.sin(angle) * dist;
    const cx = Math.floor(x / (16 * VOXEL_SIZE));
    const cz = Math.floor(z / (16 * VOXEL_SIZE));
    if (!world.isColumnGenerated(cx, cz)) continue;

    const vx = Math.floor(x / VOXEL_SIZE);
    const vz = Math.floor(z / VOXEL_SIZE);
    const biome = getBiomeAt(vx, vz);
    const pool = SPECIES_BY_BIOME[biome];
    let species = pool[Math.floor(Math.random() * pool.length)];
    const isMountainWolfBiome = biome === 'alpine_ridge' || biome === 'alpine_talus_ridge';
    const isDesertWolfBiome = biome === 'red_badlands' || biome === 'alkali_salt_flats';
    const maxActiveWolves = isMountainWolfBiome ? 3 : 2;
    const wolfRoll = isMountainWolfBiome ? 0.48 : isDesertWolfBiome ? 0.18 : 0.24;
    if (species === 'timber_wolf' && (activeWolves >= maxActiveWolves || Math.random() > wolfRoll)) {
      let nonWolfCount = 0;
      for (let i = 0; i < pool.length; i++) if (pool[i] !== 'timber_wolf' && pool[i] !== 'black_bear') nonWolfCount++;
      if (nonWolfCount === 0) continue;
      let pick = Math.floor(Math.random() * nonWolfCount);
      for (let i = 0; i < pool.length; i++) {
        if (pool[i] === 'timber_wolf' || pool[i] === 'black_bear') continue;
        if (pick-- === 0) {
          species = pool[i];
          break;
        }
      }
    }
    if (species === 'black_bear' && (activeBears >= 1 || Math.random() > 0.12)) {
      let nonBearCount = 0;
      for (let i = 0; i < pool.length; i++) if (pool[i] !== 'black_bear') nonBearCount++;
      if (nonBearCount === 0) continue;
      let pick = Math.floor(Math.random() * nonBearCount);
      for (let i = 0; i < pool.length; i++) {
        if (pool[i] === 'black_bear') continue;
        if (pick-- === 0) {
          species = pool[i];
          break;
        }
      }
    }
    const spec = ANIMAL_SPECS[species];
    const spawnCheck = isValidNaturalAnimalSpawn(world, x, z, spec.bodyRadius, spec.bodyHeight);
    if (!spawnCheck.ok) continue;
    const groundY = spawnCheck.groundY;
    if (species === 'timber_wolf') activeWolves++;
    if (species === 'black_bear') activeBears++;

    animals.push({
      id: wildlifeNextId++,
      species,
      x,
      y: groundY,
      z,
      yaw: Math.random() * Math.PI * 2,
      vx: 0,
      vz: 0,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      alive: true,
      harvested: false,
      state: Math.random() < 0.6 ? 'graze' : 'wander',
      stateTimer: 2.5 + Math.random() * 5,
      stridePhase: Math.random() * Math.PI * 2,
      hitFlashTimer: 0,
      fallTimer: 0,
      targetX: x,
      targetZ: z,
    });
  }

  // Gently migrate bird orbit centers and respawn harvested birds so the sky stays alive
  for (const b of birds) {
    if (!b.alive) {
      const bd2 = (b.x - playerX) ** 2 + (b.z - playerZ) ** 2;
      if (b.harvested && bd2 > 1600) {
        const ang = Math.random() * Math.PI * 2;
        const r = 45 + Math.random() * 25;
        b.orbitCenterX = playerX + Math.cos(ang) * r;
        b.orbitCenterZ = playerZ + Math.sin(ang) * r;
        b.orbitAngle = Math.random() * Math.PI * 2;
        b.x = b.orbitCenterX + Math.cos(b.orbitAngle) * b.orbitRadius;
        b.z = b.orbitCenterZ + Math.sin(b.orbitAngle) * b.orbitRadius;
        b.y = world.getGroundHeightAt(b.x, b.z) + BIRD_SPECS[b.species].cruiseAltAboveGround + 6;
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.alive = true;
        b.grounded = false;
        b.harvested = false;
        b.spookTimer = 0;
      }
      continue;
    }
    const bcx = b.orbitCenterX - playerX;
    const bcz = b.orbitCenterZ - playerZ;
    if (bcx * bcx + bcz * bcz > 6084) {
      b.orbitCenterX += (playerX - b.orbitCenterX) * 0.25;
      b.orbitCenterZ += (playerZ - b.orbitCenterZ) * 0.25;
    }
  }
}

export interface GunshotNoiseOptions {
  /** Normalized horizontal shot direction X (from shooter forward ray). */
  shotDirX?: number;
  /** Normalized horizontal shot direction Z (from shooter forward ray). */
  shotDirZ?: number;
  /** Optional animal id directly struck or aimed at by the shot. */
  directTargetId?: number;
  /** Perpendicular corridor radius (meters) treated as "shot at them". */
  directCorridorM?: number;
  /** Seconds an animal freezes and stares toward a nearby shot before fleeing. */
  alertDurationSec?: number;
}

export function spookWildlifeByNoise(
  animals: WildlifeEntity[],
  birds: SkyBirdEntity[],
  originX: number,
  originZ: number,
  radiusM: number,
  opts?: GunshotNoiseOptions,
): void {
  const radiusM2 = radiusM * radiusM;
  const birdRadiusM2 = radiusM * 1.15 * (radiusM * 1.15);
  const hasShotDir =
    typeof opts?.shotDirX === 'number' &&
    typeof opts?.shotDirZ === 'number' &&
    Number.isFinite(opts.shotDirX) &&
    Number.isFinite(opts.shotDirZ);
  const rawDirLen = hasShotDir ? Math.hypot(opts!.shotDirX!, opts!.shotDirZ!) : 0;
  const dirX = rawDirLen > 1e-4 ? opts!.shotDirX! / rawDirLen : 0;
  const dirZ = rawDirLen > 1e-4 ? opts!.shotDirZ! / rawDirLen : 0;
  const corridorM = opts?.directCorridorM ?? 2.8;
  const alertSec = opts?.alertDurationSec ?? 1.15;

  for (const a of animals) {
    if (!a.alive) continue;
    const dx = a.x - originX;
    const dz = a.z - originZ;
    const dist2 = dx * dx + dz * dz;
    const isDirectTarget = opts?.directTargetId !== undefined && opts.directTargetId === a.id;
    let shotAtOrVeryCloseRay = isDirectTarget;
    if (!shotAtOrVeryCloseRay && rawDirLen > 1e-4 && dist2 < Math.max(radiusM2, 90 * 90)) {
      const along = dx * dirX + dz * dirZ;
      if (along > 0 && along <= Math.max(radiusM, 90)) {
        const perp = Math.abs(dx * -dirZ + dz * dirX);
        if (perp <= corridorM) {
          shotAtOrVeryCloseRay = true;
        }
      }
    }

    if (!shotAtOrVeryCloseRay && dist2 >= radiusM2) continue;

    if (shotAtOrVeryCloseRay || !opts) {
      // Shot directly at them (or non-gunshot loud noise): flee immediately!
      a.state = 'flee';
      a.stateTimer = 7 + Math.random() * 4;
      a.alertLookYaw = undefined;
      a.alertThreatX = originX;
      a.alertThreatZ = originZ;
      const len = Math.max(0.1, Math.sqrt(dist2));
      a.targetX = a.x + (dx / len) * 28;
      a.targetZ = a.z + (dz / len) * 28;
    } else if (a.state !== 'flee') {
      // Nearby gunshot not aimed at them: look toward the shot for ~1s, then flee!
      a.state = 'alert';
      a.stateTimer = alertSec;
      a.alertThreatX = originX;
      a.alertThreatZ = originZ;
      a.alertLookYaw = Math.atan2(originX - a.x, originZ - a.z);
    }
  }
  for (const b of birds) {
    if (!b.alive) continue;
    const bdx = b.x - originX;
    const bdz = b.z - originZ;
    if (bdx * bdx + bdz * bdz < birdRadiusM2) {
      b.spookTimer = 5.5;
    }
  }
}

/**
 * Returns the movement speed multiplier (0.44..1.0) for injured/limping wildlife.
 * Healthy animals move at 1.0x; wounded animals limp slower, especially with limb hits or critical HP.
 */
export function getWildlifeLimpSpeedMultiplier(
  animal: Pick<WildlifeEntity, 'hp' | 'maxHp' | 'injuredLimp' | 'severedLimbs'>,
): number {
  const ratio = animal.maxHp > 0 ? Math.max(0, Math.min(1, animal.hp / animal.maxHp)) : 1;
  const legSevered = Boolean(animal.severedLimbs?.leftLeg || animal.severedLimbs?.rightLeg);
  if (legSevered) return Math.min(0.46, 0.36 + ratio * 0.14);
  if (!animal.injuredLimp && ratio >= 0.48) return 1.0;
  if (ratio < 0.25) return 0.50;
  if (ratio < 0.48) return 0.62;
  return 0.72; // fresh limb shot slows animal noticeably while favoring the hurt leg
}

export function applyAnimalHit(
  animal: WildlifeEntity,
  energyJ: number,
  hitX: number,
  hitZ: number,
  zone: 'head' | 'torso' | 'limbs' = 'torso',
  world?: HalfVoxelWorld,
): { killed: boolean } {
  if (!animal.alive) return { killed: false };
  const zoneMult = zone === 'head' ? 1.65 : zone === 'limbs' ? 0.85 : 1.0;
  const dmg = Math.max(18, energyJ * 0.095 * zoneMult);
  animal.hp -= dmg;
  animal.hitFlashTimer = 0.16;

  // Compute real incoming knockback direction away from shot/strike origin
  const dx = animal.x - hitX;
  const dz = animal.z - hitZ;
  const dLen = Math.hypot(dx, dz) || 1;
  const dirX = dx / dLen;
  const dirZ = dz / dLen;

  if (animal.hp <= 0) {
    animal.hp = 0;
    animal.alive = false;
    animal.fallTimer = 0;
    animal.deathImpulseX = dirX * (zone === 'head' ? 2.9 : 2.2);
    animal.deathImpulseZ = dirZ * (zone === 'head' ? 2.9 : 2.2);
    sharedWildlifePathCache.clear(animal.id);
    return { killed: true };
  }

  // Trigger dramatic directional stumble with deterministic-yet-varied reaction variant
  const dur = zone === 'head' ? 0.58 : zone === 'limbs' ? 0.50 : 0.38;
  animal.staggerTimer = zone === 'head' ? 0.36 : 0.26;
  animal.stumbleTimer = dur;
  animal.stumbleMaxTimer = dur;
  animal.stumbleDirX = dirX;
  animal.stumbleDirZ = dirZ;
  animal.stumbleZone = zone;
  animal.stumbleVariant = ((animal.stumbleVariant ?? animal.id) + 1 + (zone === 'head' ? 2 : zone === 'limbs' ? 1 : 0)) & 3;

  // Mark injured limping when badly wounded (<48% HP) or hit in the legs (<94% HP)
  const hpRatio = animal.maxHp > 0 ? animal.hp / animal.maxHp : 1;
  if (hpRatio < 0.48 || (zone === 'limbs' && hpRatio < 0.94)) {
    animal.injuredLimp = true;
    if (!animal.limpSide) {
      // Pick the favored side based on which flank took the hit
      const sinY = Math.sin(animal.yaw);
      const cosY = Math.cos(animal.yaw);
      const localRightDot = dirX * cosY - dirZ * sinY;
      animal.limpSide = localRightDot >= 0 ? -1 : 1;
    }
  }

  // Collision-safe knockback lunge from heavy shots/hits
  const push = Math.min(0.32, zone === 'head' ? 0.26 : 0.16);
  const nx = animal.x + dirX * push;
  const nz = animal.z + dirZ * push;
  const spec = ANIMAL_SPECS[animal.species];
  const rad = Math.min(0.24, spec.bodyRadius * 0.72);
  if (!world || !world.collidesBox(nx, animal.y + 0.08, nz, rad, spec.bodyHeight)) {
    animal.x = nx;
    animal.z = nz;
  }
  animal.vx = dirX * (zone === 'head' ? 1.8 : 1.15);
  animal.vz = dirZ * (zone === 'head' ? 1.8 : 1.15);

  const isPredator =
    animal.species === 'timber_wolf' ||
    animal.species === 'black_bear' ||
    animal.species === 'giant_spider' ||
    animal.species === 'bark_scorpion';
  if (isPredator && animal.hp > animal.maxHp * 0.18) {
    // Wounded predators turn aggressive and charge the shooter instead of blindly fleeing!
    animal.state = 'hunt';
    animal.stateTimer = 10;
    animal.targetX = hitX;
    animal.targetZ = hitZ;
  } else {
    // Prey (or critically wounded predator) bolts away from shot
    animal.state = 'flee';
    animal.stateTimer = 9;
    animal.targetX = animal.x + dirX * 28;
    animal.targetZ = animal.z + dirZ * 28;
  }
  return { killed: false };
}

export function applyBirdHit(bird: SkyBirdEntity): { killed: boolean } {
  if (!bird.alive) return { killed: false };
  bird.alive = false;
  bird.grounded = false;
  bird.vy = -1.2;
  return { killed: true };
}

const wildlifeGroundCache = new Map<number, { x: number; z: number; floorY: number; waterY: number }>();
const sharedWildlifeTrappedRegister = new AiTrappedRegister();
const WILDLIFE_STEER_POS = [0, 0.42, -0.42, 0.9, -0.9, 1.45, -1.45, 2.1, -2.1] as const;
const WILDLIFE_STEER_NEG = [0, -0.42, 0.42, -0.9, 0.9, -1.45, 1.45, -2.1, 2.1] as const;

export function resetWildlifeAiCaches(): void {
  wildlifeGroundCache.clear();
  sharedWildlifePathCache.resetAll();
  sharedWildlifeTrappedRegister.resetAll();
}

export function stepWildlifeAndBirds(
  animals: WildlifeEntity[],
  birds: SkyBirdEntity[],
  world: HalfVoxelWorld,
  player: CharacterState,
  infected: InfectedEntity[],
  dt: number,
  isNight = false,
  isFullMoon = false,
  playerVulnerable = true,
  armorDamageReduction = 0,
  damageMult = 1.0,
  predatorWardMult = 1.0,
  detectMult = 1.0,
): {
  predatorHit?: { label: string; damage: number; zone: HitZoneId; attackerX?: number; attackerZ?: number };
  wolfTelegraph?: { label: string; distanceM: number };
  pattyDropped?: { vx: number; vy: number; vz: number; sproutedMushroom: boolean };
  wolfHowlDistM?: number;
  animalVocal?: { species: string; kind: 'alert' | 'flee' | 'roar' | 'ambient'; distanceM: number };
} {
  let predatorHit: { label: string; damage: number; zone: HitZoneId; attackerX?: number; attackerZ?: number } | undefined;
  let wolfTelegraph: { label: string; distanceM: number } | undefined;
  let pattyDropped: { vx: number; vy: number; vz: number; sproutedMushroom: boolean } | undefined;
  let wolfHowlDistM: number | undefined;
  let animalVocal: { species: string; kind: 'alert' | 'flee' | 'roar' | 'ambient'; distanceM: number } | undefined;

  const hasWildlifeLos = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
  ): boolean => {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.35) return true;
    return !world.raycast(ax, ay, az, dx / len, dy / len, dz / len, Math.max(0.15, len - 0.25), false);
  };

  const isPreySpecies = (sp: AnimalSpecies): boolean =>
    sp === 'deer' ||
    sp === 'mule_deer' ||
    sp === 'elk' ||
    sp === 'pronghorn' ||
    sp === 'bighorn_sheep' ||
    sp === 'rabbit' ||
    sp === 'snowshoe_hare' ||
    sp === 'squirrel' ||
    sp === 'fox' ||
    sp === 'cow';

  const isFoxPrey = (sp: AnimalSpecies): boolean =>
    sp === 'rattlesnake' ||
    sp === 'squirrel' ||
    sp === 'bark_scorpion' ||
    sp === 'giant_spider' ||
    sp === 'rabbit' ||
    sp === 'snowshoe_hare';

  // 1. Land wildlife AI: grazing, cow-patty sprouting, active wolf/coyote/fox predator-prey chases, and 3D block traversal
  for (const a of animals) {
    if (a.hitFlashTimer > 0) a.hitFlashTimer = Math.max(0, a.hitFlashTimer - dt);
    if (a.attackCooldown && a.attackCooldown > 0) a.attackCooldown = Math.max(0, a.attackCooldown - dt);
    if (a.stumbleTimer && a.stumbleTimer > 0) {
      a.stumbleTimer = Math.max(0, a.stumbleTimer - dt);
    }
    if (a.staggerTimer && a.staggerTimer > 0) {
      a.staggerTimer = Math.max(0, a.staggerTimer - dt);
      a.attackWindupTimer = 0;
      const stagSpec = ANIMAL_SPECS[a.species];
      const stagRad = Math.min(0.24, stagSpec.bodyRadius * 0.72);
      const slideX = a.x + a.vx * dt;
      const slideZ = a.z + a.vz * dt;
      if (!world.collidesBox(slideX, a.y + 0.08, slideZ, stagRad, stagSpec.bodyHeight)) {
        a.x = slideX;
        a.z = slideZ;
      }
      a.vx *= Math.exp(-9 * dt);
      a.vz *= Math.exp(-9 * dt);
      if (!world.hasColumnGenerator || world.isColumnGenerated(Math.floor(a.x / 8), Math.floor(a.z / 8))) {
        const stagFloor = world.getSupportFloorY(a.x, a.y + 0.14, a.z, Math.min(0.16, stagRad * 0.7), 0.54);
        const stagWater = world.getWaterSurfaceY(a.x, a.y + 0.45, a.z, 2.8, true);
        const stagInWater = stagWater > 0 && stagWater - stagFloor > 0.35;
        resolveEntityVerticalMove(a, stagInWater ? Math.max(stagFloor, stagWater - 0.38) : stagFloor, 0.54, stagInWater, dt);
      } else {
        a.vy = 0;
      }
      continue;
    }
    if (!a.alive) {
      a.fallTimer = Math.min(1, a.fallTimer + dt * 2.4);
      if (wildlifeGroundCache.has(a.id)) wildlifeGroundCache.delete(a.id);
      continue;
    }

    const spec = ANIMAL_SPECS[a.species];
    a.stateTimer -= dt;

    // Pasture Cows periodically drop Cow Patties that can sprout Psilocybin Mushrooms nearby!
    if (a.species === 'cow') {
      a.pattyTimer = (a.pattyTimer ?? 22) - dt;
      if (a.pattyTimer <= 0) {
        a.pattyTimer = 28 + Math.random() * 24;
        const pVx = Math.floor(a.x / VOXEL_SIZE);
        const pVy = Math.floor((a.y + 0.08) / VOXEL_SIZE);
        const pVz = Math.floor(a.z / VOXEL_SIZE);
        if (world.getBlock(pVx, pVy, pVz) === BLOCK_IDS.AIR && world.isSolid(pVx, pVy - 1, pVz)) {
          world.setBlock(pVx, pVy, pVz, BLOCK_IDS.COW_PATTY);
          let sprouted = false;
          if (Math.random() < 0.65) {
            const mx = pVx + (Math.random() < 0.5 ? 1 : -1);
            const mz = pVz + (Math.random() < 0.5 ? 1 : -1);
            if (world.getBlock(mx, pVy, mz) === BLOCK_IDS.AIR && world.isSolid(mx, pVy - 1, mz)) {
              world.setBlock(mx, pVy, mz, BLOCK_IDS.PSILOCYBIN_MUSHROOM);
              sprouted = true;
            }
          }
          pattyDropped = { vx: pVx, vy: pVy, vz: pVz, sproutedMushroom: sprouted };
        }
      }
    }

    const toPlayerX = player.x - a.x;
    const toPlayerZ = player.z - a.z;
    const playerDist = Math.hypot(toPlayerX, toPlayerZ);
    const isWolf = a.species === 'timber_wolf';
    const isBear = a.species === 'black_bear';
    const isCoyote = a.species === 'coyote';
    const isFox = a.species === 'fox';
    const isBug =
      a.species === 'giant_spider' ||
      a.species === 'bark_scorpion' ||
      a.species === 'rattlesnake';
    const isPredator = isWolf || isBear || isBug;

    // Wolves howl sparingly in the woods and rally nearby packmates!
    if (isWolf) {
      a.howlTimer = (a.howlTimer ?? 65) - dt;
      if (a.howlTimer <= 0) {
        a.howlTimer = (isFullMoon ? 58 : isNight ? 90 : 140) + Math.random() * 55;
        if (playerDist < 72 && (wolfHowlDistM === undefined || playerDist < wolfHowlDistM)) {
          wolfHowlDistM = playerDist;
        }
      }
    }

    // Living animals actively flee and steer out of irradiated/nuclear exclusion areas
    if (isNuclearAreaForWildlife(world, a.x, a.z, 18)) {
      let awayX = 0;
      let awayZ = 0;
      const srcs = world.radiationSources;
      if (srcs && srcs.length > 0) {
        for (let i = 0; i < srcs.length; i++) {
          const s = srcs[i];
          if (s.msvH < 0.08) continue;
          const dx = a.x - s.vx * VOXEL_SIZE;
          const dz = a.z - s.vz * VOXEL_SIZE;
          const d2 = dx * dx + dz * dz;
          if (d2 < 625 && d2 > 0.01) {
            const d = Math.sqrt(d2);
            awayX += dx / d;
            awayZ += dz / d;
          }
        }
      }
      if (awayX * awayX + awayZ * awayZ < 0.01) {
        // Fallback: probe 8 directions for the first clean non-nuclear point
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2;
          const tx = a.x + Math.cos(ang) * 24;
          const tz = a.z + Math.sin(ang) * 24;
          if (!isNuclearAreaForWildlife(world, tx, tz, 18)) {
            awayX = Math.cos(ang);
            awayZ = Math.sin(ang);
            break;
          }
        }
      }
      const al = Math.hypot(awayX, awayZ);
      if (al > 0.01) {
        a.state = 'flee';
        a.stateTimer = Math.max(a.stateTimer, 4.5);
        a.targetX = a.x + (awayX / al) * 28;
        a.targetZ = a.z + (awayZ / al) * 28;
      }
    }

    // Strict Creative Mode immunity: predators never hunt or attack invulnerable Creative players
    let huntingPrey = false;
    if (isPredator && !playerVulnerable && a.state === 'hunt') {
      a.state = 'wander';
      a.stateTimer = 2.0;
      a.attackWindupTimer = 0;
    }

    // Single combined animals pass per entity: prey scan (wolf/coyote/fox), pack rally (wolf), and predator-fear scan (prey/coyote/fox)
    const isPrey = isPreySpecies(a.species);
    let bestPrey: WildlifeEntity | null = null;
    let bestPreyDist2 = isWolf ? 576 : isFox ? 225 : 196; // 24m^2 / 15m^2 / 14m^2
    let fleePred: WildlifeEntity | null = null;
    let fleePredDx = 0;
    let fleePredDz = 0;
    let fleePredDist2 = Infinity;

    // Smart species-aware stealth detection: crouch/prone concealment, motion noise, facing cone & windward scent
    const playerSpeedM = Math.hypot(player.vx, player.vz);
    const stanceStealthMult = player.stance === 'prone' ? 0.42 : player.stance === 'crouch' ? 0.65 : 1.0;
    const motionNoiseMult = playerSpeedM > 4.2 ? 1.45 : playerSpeedM > 1.8 ? 1.15 : playerSpeedM > 0.25 ? 0.92 : 0.72;
    const toPlayerDx = player.x - a.x;
    const toPlayerDz = player.z - a.z;
    const toPlayerLen = Math.hypot(toPlayerDx, toPlayerDz) || 1;
    const cosToPlayer = (toPlayerDx * Math.sin(a.yaw) + toPlayerDz * Math.cos(a.yaw)) / toPlayerLen;
    const facingFactor = cosToPlayer > 0.35 ? 1.18 : cosToPlayer > -0.25 ? 0.78 : 0.48;
    const scentBonus = a.species === 'timber_wolf' || a.species === 'black_bear' ? 1.25 : 0.95;
    const wolfDetectRange =
      (isFullMoon ? 34 : isNight ? 26 : 18) *
      (0.38 + player.stealthVisibility * 0.62) *
      stanceStealthMult *
      motionNoiseMult *
      facingFactor *
      scentBonus *
      Math.max(0.5, predatorWardMult) *
      Math.max(0.6, detectMult);
    const wolfLowHpRetreat = isWolf && a.hp / Math.max(1, a.maxHp) < 0.24 && playerDist > 2.2;
    const wolfDetectPlayer =
      isWolf &&
      !wolfLowHpRetreat &&
      playerVulnerable &&
      player.bio.alive &&
      (playerDist < wolfDetectRange || (a.state === 'hunt' && a.stateTimer > 0 && playerDist < 42)) &&
      hasWildlifeLos(a.x, a.y + 0.55, a.z, player.x, player.y + Math.min(1.1, player.eyeHeight), player.z);
    if (wolfLowHpRetreat && a.state === 'hunt') {
      a.state = 'flee';
      a.stateTimer = 6.0;
    }

    if (isWolf || isCoyote || isFox || isPrey) {
      for (let i = 0; i < animals.length; i++) {
        const other = animals[i];
        if (!other.alive || other.id === a.id) continue;
        const odx = other.x - a.x;
        const odz = other.z - a.z;
        const od2 = odx * odx + odz * odz;

        // Wolf pack rally when detecting player (22m -> 484)
        if (wolfDetectPlayer && other.species === 'timber_wolf' && od2 < 484) {
          other.state = 'hunt';
          other.stateTimer = Math.max(other.stateTimer, 5.0);
          if (other.flankAngle === undefined) other.flankAngle = ((other.id % 5) - 2) * 0.72;
          other.targetX = player.x;
          other.targetZ = player.z;
          continue;
        }

        // Predator-to-prey hunt candidate (skip when wolf already chasing player or currently fleeing)
        if (a.state !== 'flee' && ((isWolf && !wolfDetectPlayer) || isCoyote || isFox)) {
          const validTarget = isFox
            ? isFoxPrey(other.species)
            : isPreySpecies(other.species) && (!isCoyote || other.species === 'rabbit' || other.species === 'snowshoe_hare' || other.species === 'squirrel');
          if (validTarget && od2 < bestPreyDist2 && Math.abs(other.y - a.y) < 4.5) {
            bestPreyDist2 = od2;
            bestPrey = other;
          }
        }

        // Prey predator-fear check — pick CLOSEST predator!
        const fearedByThisPrey =
          other.species === 'timber_wolf' ||
          other.species === 'black_bear' ||
          other.species === 'coyote' ||
          (other.species === 'fox' && isFoxPrey(a.species));
        if (isPrey && fearedByThisPrey) {
          const fearDist2 =
            other.species === 'black_bear' ? 361 : other.species === 'timber_wolf' ? 324 : other.species === 'coyote' ? 121 : 100;
          if (od2 < fearDist2 && od2 < fleePredDist2) {
            fleePred = other;
            fleePredDx = -odx;
            fleePredDz = -odz;
            fleePredDist2 = od2;
          }
        }
      }
    }

    // Active Predator AI: Species-distinct hunting, stalking, flanking, and wounded retreat!
    if (isWolf || isCoyote || isFox) {
      const hpFrac = a.hp / Math.max(1, spec.maxHp);
      const shouldRetreat =
        (isWolf && hpFrac < 0.26) ||
        (isCoyote && (hpFrac < 0.42 || (playerDist < 11 && player.isSprinting))) ||
        (isFox && (hpFrac < 0.65 || fleePred !== null));

      if (shouldRetreat && (wolfDetectPlayer || playerDist < 14)) {
        a.attackWindupTimer = 0;
        a.state = 'flee';
        a.stateTimer = Math.max(a.stateTimer, 5.2);
        const ft = computePreyFleeTarget(a.x, a.z, player.x, player.z, a.id, a.stridePhase * 0.4, 28);
        a.targetX = ft.x;
        a.targetZ = ft.z;
      } else if (wolfDetectPlayer && !isFox) {
        a.state = 'hunt';
        a.stateTimer = Math.max(a.stateTimer, isWolf ? 7.2 : 4.6);
        const flankAng = a.flankAngle ?? (((a.id % 5) - 2) * 0.72);
        if (playerDist > 12.5 && isWolf) {
          // Wolf pack ambush/stalking arc: approach obliquely while circling ahead
          const base = Math.atan2(a.x - player.x, a.z - player.z);
          const leadAng = base + flankAng * 0.9;
          const stalkR = Math.max(6.5, playerDist * 0.78);
          a.targetX = player.x + Math.sin(leadAng) * stalkR;
          a.targetZ = player.z + Math.cos(leadAng) * stalkR;
        } else if (playerDist > 3.2 && playerDist <= 18) {
          // Coordinated flank pinch
          const base = Math.atan2(a.x - player.x, a.z - player.z);
          const orbitR = Math.min(3.6, playerDist * 0.45);
          const pinchShift = Math.sin(a.stridePhase * 0.35 + a.id) * 0.25;
          a.targetX = player.x + Math.sin(base + flankAng + pinchShift) * orbitR;
          a.targetZ = player.z + Math.cos(base + flankAng + pinchShift) * orbitR;
        } else {
          a.targetX = player.x;
          a.targetZ = player.z;
        }
        // Telegraph bite windup with aggressive lunge & audio warning!
        if ((a.attackWindupTimer ?? 0) > 0) {
          a.attackWindupTimer = (a.attackWindupTimer ?? 0) - dt;
          // Aggressive forward lunge impulse during crouch-snarl windup
          if (playerDist > 0.65) {
            const dxW = (player.x - a.x) / playerDist;
            const dzW = (player.z - a.z) / playerDist;
            a.vx += dxW * 4.8 * dt;
            a.vz += dzW * 4.8 * dt;
          }
          if ((a.attackWindupTimer ?? 0) <= 0) {
            if (
              playerDist < 2.25 &&
              Math.abs(player.y - a.y) < 1.4 &&
              hasWildlifeLos(a.x, a.y + 0.55, a.z, player.x, player.y + Math.min(1.0, player.eyeHeight), player.z)
            ) {
              a.attackCooldown = 1.15;
              const baseDmg = isFullMoon ? 22 : isCoyote ? 11 : 16;
              const finalDmg = Math.max(2, Math.round(baseDmg * damageMult * (1 - Math.min(0.65, armorDamageReduction))));
              const zone: HitZoneId = Math.random() < 0.5 ? 'leftLeg' : 'rightLeg';
              applyPlayerTrauma(player, zone, finalDmg, 0.28, 0.08);
              predatorHit = { label: spec.label, damage: finalDmg, zone, attackerX: a.x, attackerZ: a.z };
            }
          }
        } else if (
          playerDist < 2.35 &&
          Math.abs(player.y - a.y) < 1.4 &&
          (a.attackCooldown ?? 0) <= 0 &&
          hasWildlifeLos(a.x, a.y + 0.55, a.z, player.x, player.y + Math.min(1.0, player.eyeHeight), player.z)
        ) {
          a.attackWindupTimer = isCoyote ? 0.30 : 0.36;
          wolfTelegraph = { label: spec.label, distanceM: playerDist };
        }
      } else {
        a.attackWindupTimer = 0;
        if (bestPrey && hasWildlifeLos(a.x, a.y + 0.5, a.z, bestPrey.x, bestPrey.y + 0.4, bestPrey.z)) {
          // Foxes yield to immediate wolves/bears/sprinting humans; coyotes cautiously stalk small prey
          const foxThreatened = isFox && (fleePred !== null || (playerVulnerable && playerDist < 10));
          if (!foxThreatened) {
            huntingPrey = true;
            a.state = 'hunt';
            a.stateTimer = 5.0;
            // Lead moving prey slightly for smarter interception
            const leadT = Math.min(0.65, Math.sqrt(bestPreyDist2) / 9.0);
            a.targetX = bestPrey.x + bestPrey.vx * leadT;
            a.targetZ = bestPrey.z + bestPrey.vz * leadT;
            if (isFox && bestPreyDist2 > 4.0 && bestPreyDist2 < 14.0) {
              // Subtle pounce burst when fox closes inside ambush range
              const pd = Math.sqrt(bestPreyDist2);
              a.vx += ((bestPrey.x - a.x) / pd) * 2.4 * dt;
              a.vz += ((bestPrey.z - a.z) / pd) * 2.4 * dt;
            }
            if (bestPreyDist2 < 2.7225 && Math.abs(bestPrey.y - a.y) < 1.25 && (a.attackCooldown ?? 0) <= 0) {
              a.attackCooldown = 1.2;
              applyAnimalHit(bestPrey, isWolf ? 340 : isCoyote ? 180 : 120, a.x, a.z);
            }
          }
        }
      }
    } else if (isBug && playerVulnerable && player.bio.alive) {
      // Snakes/insects sense footstep vibrations strongly when sprinting, less when prone/still.
      const bugVibration = playerSpeedM > 3.5 ? 1.35 : playerSpeedM > 1.2 ? 1.0 : 0.62;
      const detectDist =
        7.2 *
        (0.42 + player.stealthVisibility * 0.58) *
        (player.stance === 'prone' ? 0.58 : player.stance === 'crouch' ? 0.78 : 1.0) *
        bugVibration *
        Math.max(0.5, predatorWardMult) *
        Math.max(0.6, detectMult);
      if (playerDist < detectDist && hasWildlifeLos(a.x, a.y + 0.25, a.z, player.x, player.y + 0.6, player.z)) {
        a.state = 'hunt';
        a.stateTimer = 5.5;
        a.targetX = player.x;
        a.targetZ = player.z;
        if ((a.attackWindupTimer ?? 0) > 0) {
          a.attackWindupTimer = (a.attackWindupTimer ?? 0) - dt;
          if ((a.attackWindupTimer ?? 0) <= 0 && playerDist < 1.35 && Math.abs(player.y - a.y) < 1.1) {
            a.attackCooldown = a.species === 'rattlesnake' ? 1.85 : 1.5;
            const baseDmg = a.species === 'rattlesnake' ? 8 : 5;
            const finalDmg = Math.max(2, Math.round(baseDmg * damageMult * (1 - Math.min(0.65, armorDamageReduction))));
            const zone: HitZoneId = Math.random() < 0.5 ? 'leftLeg' : 'rightLeg';
            applyPlayerTrauma(player, zone, finalDmg, a.species === 'rattlesnake' ? 0.28 : 0.14, 0);
            if (a.species === 'rattlesnake') {
              player.bio.foodPoisoning = Math.min(1, Math.max(player.bio.foodPoisoning ?? 0, 0.45));
            }
            predatorHit = {
              label: a.species === 'rattlesnake' ? 'Rattlesnake Venom Bite' : spec.label,
              damage: finalDmg,
              zone,
              attackerX: a.x,
              attackerZ: a.z,
            };
          }
        } else if (playerDist < 1.2 && Math.abs(player.y - a.y) < 1.1 && (a.attackCooldown ?? 0) <= 0) {
          a.attackWindupTimer = 0.28;
        }
      } else {
        a.attackWindupTimer = 0;
      }
    } else if (isBear && playerVulnerable && player.bio.alive) {
      // Black bears forage peacefully, bluff-charge/warn when encroached upon, and retreat only when badly hurt.
      const bearHpFrac = a.hp / Math.max(1, spec.maxHp);
      const provoked = a.state === 'hunt' && a.stateTimer > 0 && playerDist < 34;
      const bearSense = stanceStealthMult * motionNoiseMult * (cosToPlayer > 0.2 ? 1.15 : 0.72) * scentBonus;
      const warnDist = 11.2 * (0.52 + player.stealthVisibility * 0.48) * bearSense * Math.max(0.6, predatorWardMult);
      const closeThreat = playerDist < 7.8 * (0.48 + player.stealthVisibility * 0.52) * bearSense * Math.max(0.6, predatorWardMult);
      if (bearHpFrac < 0.2 && playerDist < 24) {
        a.attackWindupTimer = 0;
        a.state = 'flee';
        a.stateTimer = 6.5;
        const ft = computePreyFleeTarget(a.x, a.z, player.x, player.z, a.id, a.stridePhase * 0.4, 30);
        a.targetX = ft.x;
        a.targetZ = ft.z;
      } else if (
        (provoked || closeThreat) &&
        hasWildlifeLos(a.x, a.y + 0.85, a.z, player.x, player.y + Math.min(1.1, player.eyeHeight), player.z)
      ) {
        a.state = 'hunt';
        a.stateTimer = Math.max(a.stateTimer, provoked ? 7.0 : 5.5);
        a.targetX = player.x;
        a.targetZ = player.z;
        if ((a.attackWindupTimer ?? 0) > 0) {
          a.attackWindupTimer = (a.attackWindupTimer ?? 0) - dt;
          if (playerDist > 0.9) {
            const dxB = (player.x - a.x) / playerDist;
            const dzB = (player.z - a.z) / playerDist;
            a.vx += dxB * 3.8 * dt;
            a.vz += dzB * 3.8 * dt;
          }
          if ((a.attackWindupTimer ?? 0) <= 0) {
            if (
              playerDist < 2.65 &&
              Math.abs(player.y - a.y) < 1.8 &&
              hasWildlifeLos(a.x, a.y + 0.85, a.z, player.x, player.y + Math.min(1.0, player.eyeHeight), player.z)
            ) {
              a.attackCooldown = 1.45;
              const baseDmg = isFullMoon ? 32 : 26;
              const finalDmg = Math.max(4, Math.round(baseDmg * damageMult * (1 - Math.min(0.65, armorDamageReduction))));
              const zone: HitZoneId = Math.random() < 0.5 ? 'thorax' : Math.random() < 0.5 ? 'leftArm' : 'rightArm';
              applyPlayerTrauma(player, zone, finalDmg, 0.42, 0.14);
              predatorHit = { label: spec.label, damage: finalDmg, zone, attackerX: a.x, attackerZ: a.z };
            }
          }
        } else if (
          playerDist < 2.55 &&
          Math.abs(player.y - a.y) < 1.8 &&
          (a.attackCooldown ?? 0) <= 0 &&
          hasWildlifeLos(a.x, a.y + 0.85, a.z, player.x, player.y + Math.min(1.0, player.eyeHeight), player.z)
        ) {
          a.attackWindupTimer = 0.44;
          wolfTelegraph = { label: spec.label, distanceM: playerDist };
        }
      } else if (playerDist < warnDist && a.state !== 'flee' && hasWildlifeLos(a.x, a.y + 0.85, a.z, player.x, player.y + 1.0, player.z)) {
        // Territorial warning stance: bear squares up and looks at intruder before charging
        a.attackWindupTimer = 0;
        a.state = 'alert';
        a.stateTimer = Math.max(a.stateTimer, 1.4);
        a.alertThreatX = player.x;
        a.alertThreatZ = player.z;
        a.alertLookYaw = Math.atan2(player.x - a.x, player.z - a.z);
        if (!wolfTelegraph && (a.attackCooldown ?? 0) <= 0) {
          wolfTelegraph = { label: spec.label, distanceM: playerDist };
          a.attackCooldown = 3.2;
        }
      } else {
        a.attackWindupTimer = 0;
      }
    }

    // Prey & Coyote threat awareness: flee visible predators (wolves/bears/coyotes), infected, and close noisy players with faster zigzag bursts
    if (!isWolf && !isBear && !isBug && !huntingPrey) {
      if (fleePred && hasWildlifeLos(a.x, a.y + 0.5, a.z, fleePred.x, fleePred.y + 0.5, fleePred.z)) {
        a.state = 'flee';
        a.stateTimer = 6.2;
        const ft = computePreyFleeTarget(a.x, a.z, fleePred.x, fleePred.z, a.id, a.stridePhase * 0.4, 30);
        a.targetX = ft.x;
        a.targetZ = ft.z;
      }

      if (playerVulnerable && a.state !== 'flee') {
        // Species-aware prey stealth: wide sight cone ahead, sharp hearing on sprinting/fast steps/noise, forgiving crouch/prone from behind.
        const preyStance = player.stance === 'prone' ? 0.34 : player.stance === 'crouch' ? 0.54 : 1.05;
        const preyCone = cosToPlayer > 0.15 ? 1.28 : cosToPlayer > -0.35 ? 0.85 : 0.55;
        const preyNoise = player.isSprinting ? 1.75 : playerSpeedM > 3.6 ? 1.48 : playerSpeedM > 2.0 ? 1.22 : playerSpeedM > 0.35 ? 0.92 : 0.62;
        const effectiveSpookRange = spec.spookRangeM * (0.38 + player.stealthVisibility * 0.78) * preyStance * preyCone * preyNoise;
        const closePanic = playerDist < Math.max(4.5, spec.spookRangeM * 0.32) && player.stance !== 'prone';
        if (
          (playerDist < effectiveSpookRange &&
            hasWildlifeLos(a.x, a.y + 0.5, a.z, player.x, player.y + Math.min(1.1, player.eyeHeight), player.z)) ||
          closePanic
        ) {
          a.state = 'flee';
          a.stateTimer = 6.8;
          if (!animalVocal && playerDist < 65) {
            animalVocal = { species: a.species, kind: 'flee', distanceM: playerDist };
          }
          const ft = computePreyFleeTarget(a.x, a.z, player.x, player.z, a.id, a.stridePhase * 0.4, 32);
          // Avoid fleeing straight into deep water or off steep drops
          const sampleAheadY = world.getGroundHeightAt(ft.x, ft.z);
          const waterAheadY = world.getWaterSurfaceY(ft.x, sampleAheadY + 0.5, ft.z, 2.5, true);
          if (waterAheadY > 0 && waterAheadY - sampleAheadY > 0.65) {
            const perpAng = Math.atan2(ft.z - a.z, ft.x - a.x) + (a.id % 2 === 0 ? 1.15 : -1.15);
            a.targetX = a.x + Math.cos(perpAng) * 26;
            a.targetZ = a.z + Math.sin(perpAng) * 26;
          } else {
            a.targetX = ft.x;
            a.targetZ = ft.z;
          }
          // Herd alert ripple: spook nearby same-species herd mates into alert/flee!
          for (let hi = 0; hi < animals.length; hi++) {
            const mate = animals[hi];
            if (mate === a || !mate.alive || mate.species !== a.species || mate.state === 'flee') continue;
            const hdx = mate.x - a.x;
            const hdz = mate.z - a.z;
            if (hdx * hdx + hdz * hdz < 324) {
              mate.state = 'flee';
              mate.stateTimer = 5.4 + (mate.id % 3) * 0.5;
              const mft = computePreyFleeTarget(mate.x, mate.z, player.x, player.z, mate.id, mate.stridePhase * 0.4, 28);
              mate.targetX = mft.x;
              mate.targetZ = mft.z;
            }
          }
        }
      }

      if (a.state !== 'flee' && ((a.id + ((a.stateTimer * 60) | 0)) & 3) === 0) {
        let nearestInf: (typeof infected)[number] | null = null;
        let nearestDist2 = 400;
        for (let i = 0; i < infected.length; i++) {
          const inf = infected[i];
          if (!inf.alive || Math.abs(inf.y - a.y) >= 5.0) continue;
          const idx = a.x - inf.x;
          const idz = a.z - inf.z;
          const idist2 = idx * idx + idz * idz;
          if (idist2 < nearestDist2) {
            nearestDist2 = idist2;
            nearestInf = inf;
          }
        }
        if (nearestInf && hasWildlifeLos(a.x, a.y + 0.5, a.z, nearestInf.x, nearestInf.y + 1.0, nearestInf.z)) {
          a.state = 'flee';
          a.stateTimer = 6.0;
          const ft = computePreyFleeTarget(a.x, a.z, nearestInf.x, nearestInf.z, a.id, a.stridePhase * 0.4, 30);
          a.targetX = ft.x;
          a.targetZ = ft.z;
        }
      }
    }

    if (a.state === 'alert') {
      const lookYaw = a.alertLookYaw ?? Math.atan2((a.alertThreatX ?? a.x) - a.x, (a.alertThreatZ ?? a.z) - a.z);
      let dYaw = lookYaw - a.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      a.yaw += dYaw * Math.min(1, dt * 8.5);
    }

    if (a.stateTimer <= 0) {
      if (a.state === 'alert') {
        // After looking toward the shot for a second, bolt away from the shooter!
        const tx = a.alertThreatX ?? player.x;
        const tz = a.alertThreatZ ?? player.z;
        const dx = a.x - tx;
        const dz = a.z - tz;
        const len = Math.max(0.1, Math.hypot(dx, dz));
        a.state = 'flee';
        a.stateTimer = 7 + Math.random() * 4;
        a.targetX = a.x + (dx / len) * 28;
        a.targetZ = a.z + (dz / len) * 28;
        a.alertLookYaw = undefined;
      } else if (a.state === 'flee' || a.state === 'wander' || a.state === 'hunt') {
        const isGrazer = a.species === 'deer' || a.species === 'mule_deer' || a.species === 'elk' || a.species === 'cow' || a.species === 'pronghorn';
        if (!isGrazer || isNearGrassBlock(world, a.x, a.y, a.z)) {
          a.state = 'graze';
          a.stateTimer = 6.0 + Math.random() * 8.5;
        } else {
          a.state = 'wander';
          a.stateTimer = 3.5 + Math.random() * 4.0;
          const angle = a.yaw + (Math.random() - 0.5) * 2.4;
          const dist = 5.0 + Math.random() * 6.5;
          a.targetX = a.x + Math.cos(angle) * dist;
          a.targetZ = a.z + Math.sin(angle) * dist;
        }
      } else {
        // Calm realistic strolls: stay grazing when near grass (~45% of cycles), otherwise wander a short natural distance
        const isGrazer = a.species === 'deer' || a.species === 'mule_deer' || a.species === 'elk' || a.species === 'cow' || a.species === 'pronghorn';
        const canGraze = !isGrazer || isNearGrassBlock(world, a.x, a.y, a.z);
        if (canGraze && Math.random() < 0.45) {
          a.state = 'graze';
          a.stateTimer = 5.0 + Math.random() * 7.0;
        } else {
          a.state = 'wander';
          a.stateTimer = 3.2 + Math.random() * 4.2;
          const angle = a.yaw + (Math.random() - 0.5) * 2.1;
          const dist = 4.5 + Math.random() * 7.5;
          const tx = a.x + Math.cos(angle) * dist;
          const tz = a.z + Math.sin(angle) * dist;
          if (isNuclearAreaForWildlife(world, tx, tz, 20)) {
            // Avoid wandering into nuclear/radiation zones
            a.targetX = a.x - Math.cos(angle) * dist;
            a.targetZ = a.z - Math.sin(angle) * dist;
          } else {
            a.targetX = tx;
            a.targetZ = tz;
          }
        }
      }
    }

    let speed = 0;
    if (a.state === 'alert') speed = 0;
    else if (a.state === 'wander') speed = spec.walkSpeedMs;
    else if (a.state === 'flee') speed = spec.fleeSpeedMs;
    else if (a.state === 'hunt') {
      speed = isWolf ? (isFullMoon ? 5.2 : 4.5) : isBear ? 4.25 : isCoyote ? 4.4 : 3.15;
    }
    // Wounded/limping animals move visibly slower, and momentarily lose momentum during stumble recovery
    if (speed > 0) {
      speed *= getWildlifeLimpSpeedMultiplier(a);
      if ((a.stumbleTimer ?? 0) > 0) speed *= 0.42;
    }

    const maxStepUp = spec.bodyHeight < 0.45 ? 0.58 : 0.66;
    const collideRad = Math.min(0.24, spec.bodyRadius * 0.72);
    const isSquirrel = a.species === 'squirrel';

    if (speed > 0.05) {
      const dx = a.targetX - a.x;
      const dz = a.targetZ - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.55) {
        const wp = sharedWildlifePathCache.getNextWaypoint(a.id, world, a.x, a.y, a.z, a.targetX, a.targetZ, dt, {
          radius: collideRad,
          height: spec.bodyHeight,
          maxStepM: maxStepUp,
          maxJumpM: maxStepUp + 0.42,
          maxDropM: 3.0,
          allowWater: a.state === 'flee' || a.state === 'hunt',
          avoidSludge: true,
          maxExpansions: a.state === 'hunt' || a.state === 'flee' ? 90 : 50,
          maxRadiusM: 12,
        });
        const baseYaw = Math.atan2(wp.x - a.x, wp.z - a.z);
        // Persistent turn bias per animal prevents rapid left/right shaking against blocks/fences!
        const bias = (a.id & 1) === 0 ? 1 : -1;
        const steerOffsets = bias > 0 ? WILDLIFE_STEER_POS : WILDLIFE_STEER_NEG;
        let moved = false;
        const curWaterY = world.getWaterSurfaceY(a.x, a.y + 0.45, a.z, 2.8, true);
        const curInWater = Boolean(a.isSwimming) || (curWaterY > 0 && curWaterY - a.y > -0.15);
        for (let pass = 0; pass < 2 && !moved; pass++) {
          for (const off of steerOffsets) {
            const tryYaw = baseYaw + off;
            const sinY = Math.sin(tryYaw);
            const cosY = Math.cos(tryYaw);
            const stepX = sinY * speed * dt;
            const stepZ = cosY * speed * dt;
            const candX = a.x + stepX;
            const candZ = a.z + stepZ;
            if (world.hasColumnGenerator && !world.isColumnGenerated(Math.floor(candX / (16 * VOXEL_SIZE)), Math.floor(candZ / (16 * VOXEL_SIZE)))) continue;
            // Probe slightly ahead with generous vertical step tolerance for 0.5m blocks/slabs/stairs and water exits
            const probeJumpTol = curInWater ? Math.max(maxStepUp + 0.1, 1.72) : maxStepUp + 0.1;
            let floorY = world.getSupportFloorY(
              candX,
              a.y + 0.14,
              candZ,
              Math.min(0.18, collideRad * 0.72),
              probeJumpTol,
            );
            const waterY = world.getWaterSurfaceY(candX, a.y + 0.45, candZ, 2.8, true);
            const solidFloor = floorY;
            const inWater = waterY > 0 && waterY - solidFloor > Math.max(0.28, spec.bodyHeight * 0.32);
            if (inWater) {
              const swimDepth = Math.min(0.55, spec.bodyHeight * 0.48);
              const swimFloor = waterY - swimDepth;
              if (swimFloor > floorY) floorY = swimFloor;
            }
            const climb = floorY - a.y;
            const drop = a.y - floorY;

            // If currently in water, prefer dry shoreline exits on pass 0; avoid entering water while grazing/wandering
            if (inWater && (curInWater || a.state === 'wander' || a.state === 'graze') && pass === 0) continue;

            // Test collision at target stepped height so small 0.5m voxels and slabs NEVER block forward entry
            const clearanceY = Math.max(a.y, floorY) + 0.06;
            const effSpd = inWater ? speed * 0.65 : speed;
            const adjStepX = sinY * effSpd * dt;
            const adjStepZ = cosY * effSpd * dt;
            const checkX = a.x + adjStepX;
            const checkZ = a.z + adjStepZ;
            const maxClimbHere = (curInWater && !inWater) ? Math.max(maxStepUp + 0.08, 1.72) : maxStepUp + 0.08;
            if (
              climb <= maxClimbHere &&
              (drop <= 3.0 || inWater) &&
              !world.collidesBox(checkX, clearanceY, checkZ, collideRad, spec.bodyHeight)
            ) {
              const vRes = resolveEntityVerticalMove(a, floorY, maxStepUp, inWater, dt);
              a.isSwimming = inWater;
              if (vRes.horizontalAllowed) {
                a.x = checkX;
                a.z = checkZ;
                a.vx = adjStepX / Math.max(0.001, dt);
                a.vz = adjStepZ / Math.max(0.001, dt);
              } else if (!vRes.jumping) {
                a.vx *= 0.35;
                a.vz *= 0.35;
              }
              const rawDyaw = tryYaw - a.yaw;
              const dyaw = Number.isFinite(rawDyaw) ? Math.atan2(Math.sin(rawDyaw), Math.cos(rawDyaw)) : 0;
              // Smooth turn rate eliminates jerky yaw snapping
              a.yaw = (Number.isFinite(a.yaw) ? a.yaw : 0) + dyaw * Math.min(1, dt * (isSquirrel ? 10.5 : 6.2));
              a.stridePhase += (inWater ? effSpd * 3.6 : effSpd * (isSquirrel ? 4.2 : 2.6)) * dt;
              moved = vRes.horizontalAllowed || Boolean(vRes.jumping);
              break;
            }
          }
        }
        const applyWildlifeIdleGravity = () => {
          if (world.hasColumnGenerator && !world.isColumnGenerated(Math.floor(a.x / 8), Math.floor(a.z / 8))) {
            wildlifeGroundCache.delete(a.id);
            a.vy = 0;
            return;
          }
          let gCache = wildlifeGroundCache.get(a.id);
          const dxC = gCache ? a.x - gCache.x : 99;
          const dzC = gCache ? a.z - gCache.z : 99;
          if (!gCache || dxC * dxC + dzC * dzC > 0.04) {
            const floorY = world.getSupportFloorY(a.x, a.y + 0.14, a.z, Math.min(0.16, collideRad * 0.7), maxStepUp);
            const waterY = world.getWaterSurfaceY(a.x, a.y + 0.45, a.z, 2.8, true);
            gCache = { x: a.x, z: a.z, floorY, waterY };
            wildlifeGroundCache.set(a.id, gCache);
          }
          const inW = gCache.waterY > 0 && gCache.waterY - gCache.floorY > 0.35;
          a.isSwimming = inW;
          resolveEntityVerticalMove(a, inW ? Math.max(gCache.floorY, gCache.waterY - 0.38) : gCache.floorY, maxStepUp, inW, dt);
        };
        const trapRes = sharedWildlifeTrappedRegister.update(a.id, a.x, a.z, a.state === 'hunt' || a.state === 'flee', moved, dt, 2.4);
        if (!moved) {
          sharedWildlifePathCache.clear(a.id);
          // Pace laterally around obstacles when trapped instead of snapping back into walls
          const openAng = trapRes.trapped
            ? trapRes.paceAngleRad
            : a.yaw + bias * (1.6 + Math.random() * 0.9);
          a.targetX = a.x + Math.sin(openAng) * (isSquirrel ? 10 : 14);
          a.targetZ = a.z + Math.cos(openAng) * (isSquirrel ? 10 : 14);
          if (a.state !== 'flee' && a.state !== 'hunt') {
            a.state = 'wander';
            a.stateTimer = 2.4 + Math.random() * 1.4;
          }
          a.vx *= Math.exp(-8 * dt);
          a.vz *= Math.exp(-8 * dt);
          applyWildlifeIdleGravity();
        }
      } else {
        let gCache = wildlifeGroundCache.get(a.id);
        const dxC = gCache ? a.x - gCache.x : 99;
        const dzC = gCache ? a.z - gCache.z : 99;
        if (!gCache || dxC * dxC + dzC * dzC > 0.04) {
          const floorY = world.getSupportFloorY(a.x, a.y + 0.14, a.z, Math.min(0.16, collideRad * 0.7), maxStepUp);
          const waterY = world.getWaterSurfaceY(a.x, a.y + 0.45, a.z, 2.8, true);
          gCache = { x: a.x, z: a.z, floorY, waterY };
          wildlifeGroundCache.set(a.id, gCache);
        }
        const inW = gCache.waterY > 0 && gCache.waterY - gCache.floorY > 0.35;
        a.isSwimming = inW;
        resolveEntityVerticalMove(a, inW ? Math.max(gCache.floorY, gCache.waterY - 0.38) : gCache.floorY, maxStepUp, inW, dt);
        if (a.state !== 'flee' && a.state !== 'hunt') {
          const isGrazer = a.species === 'deer' || a.species === 'mule_deer' || a.species === 'elk' || a.species === 'cow' || a.species === 'pronghorn';
          if (!isGrazer || isNearGrassBlock(world, a.x, a.y, a.z)) {
            a.state = 'graze';
            a.stateTimer = isSquirrel ? 1.8 + Math.random() * 2.2 : 3.2 + Math.random() * 4.0;
          }
        }
      }
    } else {
      a.vx = 0;
      a.vz = 0;
      if (world.hasColumnGenerator && !world.isColumnGenerated(Math.floor(a.x / 8), Math.floor(a.z / 8))) {
        wildlifeGroundCache.delete(a.id);
        a.vy = 0;
        continue;
      }
      let gCache = wildlifeGroundCache.get(a.id);
      const dxC = gCache ? a.x - gCache.x : 99;
      const dzC = gCache ? a.z - gCache.z : 99;
      if (!gCache || dxC * dxC + dzC * dzC > 0.04) {
        const floorY = world.getSupportFloorY(a.x, a.y + 0.14, a.z, Math.min(0.16, collideRad * 0.7), maxStepUp);
        const waterY = world.getWaterSurfaceY(a.x, a.y + 0.45, a.z, 2.8, true);
        gCache = { x: a.x, z: a.z, floorY, waterY };
        wildlifeGroundCache.set(a.id, gCache);
      }
      const inW = gCache.waterY > 0 && gCache.waterY - gCache.floorY > 0.35;
      a.isSwimming = inW;
      resolveEntityVerticalMove(a, inW ? Math.max(gCache.floorY, gCache.waterY - 0.38) : gCache.floorY, maxStepUp, inW, dt);
    }
  }

  // 2. Sky Birds: sparse soaring/flapping orbits & ballistic tumble-to-ground when shot!
  for (const b of birds) {
    if (!b.alive) {
      if (!b.grounded) {
        b.vy -= 9.81 * dt;
        const nx = b.x + b.vx * dt;
        const nz = b.z + b.vz * dt;
        if (!world.collidesBox(nx, b.y, nz, 0.16, 0.25)) {
          b.x = nx;
          b.z = nz;
        } else {
          b.vx *= -0.25;
          b.vz *= -0.25;
        }
        b.y += b.vy * dt;
        b.vx *= Math.exp(-1.5 * dt);
        b.vz *= Math.exp(-1.5 * dt);
        world.ensureColumn(Math.floor(b.x / (16 * VOXEL_SIZE)), Math.floor(b.z / (16 * VOXEL_SIZE)));
        const groundY = world.getLocalFloorHeight(b.x, b.y + 0.5, b.z, 2.0);
        if (b.y <= groundY + 0.12) {
          b.y = groundY + 0.12;
          b.vy = 0;
          b.vx = 0;
          b.vz = 0;
          b.grounded = true;
        }
      }
      continue;
    }

    const spec = BIRD_SPECS[b.species];
    if (b.spookTimer > 0) b.spookTimer = Math.max(0, b.spookTimer - dt);
    const speedMult = b.spookTimer > 0 ? 1.75 : 1.0;

    b.orbitAngle += b.orbitSpeed * speedMult * dt;
    const prevX = b.x;
    const prevZ = b.z;
    const wobble = Math.sin(b.orbitAngle * 2.1) * 4.5;
    const nextX = b.orbitCenterX + Math.cos(b.orbitAngle) * (b.orbitRadius + wobble);
    const nextZ = b.orbitCenterZ + Math.sin(b.orbitAngle) * (b.orbitRadius - wobble * 0.6);
    b.vx = (nextX - prevX) / Math.max(0.001, dt);
    b.vz = (nextZ - prevZ) / Math.max(0.001, dt);
    b.x = nextX;
    b.z = nextZ;
    b.yaw = Math.atan2(b.vx, b.vz);

    const groundY = world.getGroundHeightAt(b.x, b.z);
    const spookClimb = b.spookTimer > 0 ? 5.0 : 0;
    const desiredY = Math.min(
      world.sizeY * VOXEL_SIZE - 1.5,
      groundY + spec.cruiseAltAboveGround + 4.5 + spookClimb + Math.sin(b.orbitAngle * 1.5) * 1.6,
    );
    b.y += (desiredY - b.y) * Math.min(1, dt * 1.6);

    const flapRate = b.species === 'hawk' ? (b.spookTimer > 0 ? 11 : 4.6) : b.species === 'mallard' ? 12.0 : 8.0;
    b.wingPhase += dt * flapRate * (b.spookTimer > 0 ? 1.4 : 1.0);
  }

  return { predatorHit, wolfTelegraph, pattyDropped, wolfHowlDistM, animalVocal };
}