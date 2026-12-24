/**
 * Procedural Modern & Frontier American Architecture, Roads & Regional Themes
 *
 * Inspired by Chernarus exploration flow re-imagined across real American regions:
 * - Colorado Alpine (timber chalets, stone chimneys, slate roofs, A-frames)
 * - Utah Red-Rock (stucco/sandstone modern flat-roof homes, mesas, canyon diners)
 * - Wyoming Frontier (red barns, grain silos, ranch bungalows, sheriff & hardware towns)
 * - Nevada High Desert (cinderblock garages, corrugated scrap ranches, motels, gas stations)
 * - South Carolina Lowcountry (raised-pier clapboard cottages, wrap-around porches, crop farmsteads)
 *
 * Zero hardcoded snow or mismatched preset ground: every structure strictly inherits
 * the real biome surface block supplied by `StructureContext.sampleSurfaceBlock`.
 */

import { BLOCK_IDS } from './catalog';
import {
  clearDoorApproach,
  makeContainer,
  makeProp,
  stampBackyardShed,
} from './prefabs';
import type { StructureContext } from './structures';
import { VOXEL_SIZE } from './voxelWorld';
import { FIREARM_DISPLAY_LABELS, createWorldLootItem } from './worldLoot';
import {
  InteriorPlacementGuard,
  TOWN_HALF_SPAN_X,
  TOWN_HALF_SPAN_Z,
  generateProceduralTownPlan,
  type ExpandedTownBuildingKind,
  type TownBuildingSlot,
} from './townLayout';
import { WATER_TOWER_DIMS } from './waterTowerStyle';

export type AmericanRegionId =
  | 'wyoming_frontier'
  | 'colorado_alpine'
  | 'utah_redrock'
  | 'nevada_high_desert'
  | 'carolina_lowcountry';

export type HouseArchetype =
  | 'ranch_bungalow'
  | 'colonial_two_story'
  | 'a_frame_cabin'
  | 'desert_modern'
  | 'southern_raised';

export type FarmArchetype =
  | 'classic_barn_ranch'
  | 'dairy_silo_homestead'
  | 'desert_scrap_ranch'
  | 'southern_crop_farmstead';

export type TownLayoutKind =
  | 'main_strip'
  | 't_junction'
  | 'crossroads_plaza'
  | 'l_corner_town';

export type TownBuildingKind =
  | 'gas_station'
  | 'diner'
  | 'motel'
  | 'auto_garage'
  | 'fire_station'
  | 'sheriff_pd'
  | 'clinic_pharmacy'
  | 'hardware_store'
  | 'gun_tackle'
  | 'general_store';

export interface RegionalTheme {
  id: AmericanRegionId;
  wallPrimary: number[];
  wallSecondary: number;
  foundation: number;
  roofFlat: number;
  roofPitched: number;
  roofStair: number;
  trimPost: number;
  fence: number;
  glass: number;
  floorInterior: number;
  groundFallback: number;
  barnWall: number;
  barnRoof: number;
}

export function getRegionalTheme(biome: string): RegionalTheme {
  switch (biome) {
    case 'alpine_ridge':
    case 'alpine_talus_ridge':
      return {
        id: 'colorado_alpine',
        wallPrimary: [
          BLOCK_IDS.PINE_LUMBER_WALL,
          BLOCK_IDS.WEATHERED_SHIPLAP,
          BLOCK_IDS.HOUSE_SIDING_SLATE,
          BLOCK_IDS.HOUSE_SIDING_CHARCOAL,
          BLOCK_IDS.HOUSE_SIDING_SAGE,
          BLOCK_IDS.HOUSE_SIDING_CREAM,
          BLOCK_IDS.COBBLESTONE_WALL,
        ],
        wallSecondary: BLOCK_IDS.COBBLESTONE_WALL,
        foundation: BLOCK_IDS.WIND_RIVER_GRANITE,
        roofFlat: BLOCK_IDS.SLATE_ROOF_TILE,
        roofPitched: BLOCK_IDS.SLATE_ROOF_TILE,
        roofStair: BLOCK_IDS.SLATE_ROOF_STAIRS,
        trimPost: BLOCK_IDS.PINE_TIMBER_POST,
        fence: BLOCK_IDS.SPLIT_RAIL_FENCE,
        glass: BLOCK_IDS.GLASS_CLEAR,
        floorInterior: BLOCK_IDS.PINE_FLOOR_PLANK,
        groundFallback: BLOCK_IDS.ALPINE_SCREE,
        barnWall: BLOCK_IDS.WEATHERED_SHIPLAP,
        barnRoof: BLOCK_IDS.SLATE_ROOF_TILE,
      };
    case 'red_badlands':
      return {
        id: 'utah_redrock',
        wallPrimary: [
          BLOCK_IDS.HOUSE_SIDING_SAND,
          BLOCK_IDS.RED_DESERT_SANDSTONE,
          BLOCK_IDS.HOUSE_SIDING_CREAM,
          BLOCK_IDS.CINDERBLOCK_WALL,
        ],
        wallSecondary: BLOCK_IDS.RED_DESERT_SANDSTONE,
        foundation: BLOCK_IDS.RED_DESERT_SANDSTONE,
        roofFlat: BLOCK_IDS.POURED_CONCRETE,
        roofPitched: BLOCK_IDS.CORRUGATED_TIN_SHEET,
        roofStair: BLOCK_IDS.CEDAR_ROOF_STAIRS,
        trimPost: BLOCK_IDS.RED_DESERT_SANDSTONE,
        fence: BLOCK_IDS.SPLIT_RAIL_FENCE,
        glass: BLOCK_IDS.GLASS_AMBER,
        floorInterior: BLOCK_IDS.POURED_CONCRETE,
        groundFallback: BLOCK_IDS.RED_DESERT_SAND,
        barnWall: BLOCK_IDS.HOUSE_SIDING_SAND,
        barnRoof: BLOCK_IDS.CORRUGATED_TIN_SHEET,
      };
    case 'alkali_salt_flats':
    case 'scorched_timber_burn':
    case 'ashfall_exclusion_zone':
      return {
        id: 'nevada_high_desert',
        wallPrimary: [
          BLOCK_IDS.CINDERBLOCK_WALL,
          BLOCK_IDS.HOUSE_SIDING_SAND,
          BLOCK_IDS.HOUSE_SIDING_CHARCOAL,
          BLOCK_IDS.CRACKED_BRICK_WALL,
        ],
        wallSecondary: BLOCK_IDS.COLUMBIA_BASALT,
        foundation: BLOCK_IDS.POURED_CONCRETE,
        roofFlat: BLOCK_IDS.CORRUGATED_TIN_SHEET,
        roofPitched: BLOCK_IDS.CORRUGATED_TIN_SHEET,
        roofStair: BLOCK_IDS.SLATE_ROOF_STAIRS,
        trimPost: BLOCK_IDS.VAULT_STEEL_WALL,
        fence: BLOCK_IDS.SPLIT_RAIL_FENCE,
        glass: BLOCK_IDS.GLASS_SMOKED,
        floorInterior: BLOCK_IDS.POURED_CONCRETE,
        groundFallback:
          biome === 'alkali_salt_flats'
            ? BLOCK_IDS.ALKALINE_CRUST
            : biome === 'scorched_timber_burn'
              ? BLOCK_IDS.CHARRED_DUFF
              : BLOCK_IDS.VOLCANIC_ASH,
        barnWall: BLOCK_IDS.CORRUGATED_TIN_SHEET,
        barnRoof: BLOCK_IDS.CORRUGATED_TIN_SHEET,
      };
    case 'peat_bog_mire':
    case 'flooded_quarry_flats':
      return {
        id: 'carolina_lowcountry',
        wallPrimary: [
          BLOCK_IDS.HOUSE_SIDING_SAGE,
          BLOCK_IDS.HOUSE_SIDING_CREAM,
          BLOCK_IDS.HOUSE_SIDING_SLATE,
          BLOCK_IDS.HOUSE_SIDING_SAND,
        ],
        wallSecondary: BLOCK_IDS.MOSSY_COBBLESTONE,
        foundation: BLOCK_IDS.TOWN_BRICK_WALL,
        roofFlat: BLOCK_IDS.SLATE_ROOF_TILE,
        roofPitched: BLOCK_IDS.SLATE_ROOF_TILE,
        roofStair: BLOCK_IDS.SLATE_ROOF_STAIRS,
        trimPost: BLOCK_IDS.PINE_TIMBER_POST,
        fence: BLOCK_IDS.WHITE_PICKET_FENCE,
        glass: BLOCK_IDS.GLASS_SAGE,
        floorInterior: BLOCK_IDS.PINE_FLOOR_PLANK,
        groundFallback:
          biome === 'peat_bog_mire' ? BLOCK_IDS.PEAT_MOSS : BLOCK_IDS.MADISON_LIMESTONE,
        barnWall: BLOCK_IDS.HOUSE_SIDING_BARN_RED,
        barnRoof: BLOCK_IDS.CORRUGATED_TIN_SHEET,
      };
    default:
      return {
        id: 'wyoming_frontier',
        wallPrimary: [
          BLOCK_IDS.HOUSE_SIDING_CREAM,
          BLOCK_IDS.HOUSE_SIDING_SAGE,
          BLOCK_IDS.HOUSE_SIDING_SLATE,
          BLOCK_IDS.HOUSE_SIDING_SAND,
          BLOCK_IDS.HOUSE_SIDING_BARN_RED,
          BLOCK_IDS.WEATHERED_SHIPLAP,
        ],
        wallSecondary: BLOCK_IDS.TOWN_BRICK_WALL,
        foundation: BLOCK_IDS.POURED_CONCRETE,
        roofFlat: BLOCK_IDS.SLATE_ROOF_TILE,
        roofPitched: BLOCK_IDS.CEDAR_SHINGLE_ROOF,
        roofStair: BLOCK_IDS.CEDAR_ROOF_STAIRS,
        trimPost: BLOCK_IDS.PINE_TIMBER_POST,
        fence: BLOCK_IDS.WHITE_PICKET_FENCE,
        glass: BLOCK_IDS.GLASS_CLEAR,
        floorInterior: BLOCK_IDS.PINE_FLOOR_PLANK,
        groundFallback:
          biome === 'conifer_forest'
            ? BLOCK_IDS.PINE_DUFF
            : biome === 'river_meadow'
              ? BLOCK_IDS.MEADOW_SOD
              : BLOCK_IDS.HIGH_PLAINS_LOAM,
        barnWall: BLOCK_IDS.BARN_WOOD_WALL,
        barnRoof: BLOCK_IDS.CORRUGATED_TIN_SHEET,
      };
  }
}

function detHash(a: number, b: number, seed: number): number {
  let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smooth1D(x: number, seed: number): number {
  const xi = Math.floor(x);
  const f = x - xi;
  const u = f * f * (3 - 2 * f);
  return detHash(xi, 17, seed) * (1 - u) + detHash(xi + 1, 17, seed) * u;
}

export type RoadSurfaceKind = 'highway' | 'highway_line' | 'highway_shoulder' | 'gravel' | 'trail';

/**
 * Pure deterministic gate that keeps bridges rare and purposeful:
 * only major highway corridors may build bridges, and even then only on spaced river spans.
 */
export function isBridgeAllowedAt(
  vx: number,
  vz: number,
  kind: RoadSurfaceKind,
  seed: number,
): boolean {
  if (kind !== 'highway' && kind !== 'highway_line' && kind !== 'highway_shoulder') return false;
  // Quantize to ~96-voxel (48m) bridge-crossing sectors so each crossing is either all-bridge or none (no half-bridges!)
  const sx = Math.floor(vx / 96);
  const sz = Math.floor(vz / 96);
  // Require sparse deterministic hash (~30% of major highway river encounters)
  return detHash(sx, sz, seed + 14821) > 0.70;
}

/**
 * Continuous deterministic American road & backcountry nature path network.
 * Fast pure math (no allocations!) safe to call inside chunk generation and tree clearing.
 */
export function sampleRoadAt(
  vx: number,
  vz: number,
  seed: number,
): { kind: RoadSurfaceKind; tangentX: number; tangentZ: number } | null {
  // Keep crash opening wilderness completely natural & unspoiled
  const crashDx = vx - 120;
  const crashDz = vz - 120;
  if (crashDx * crashDx + crashDz * crashDz < 52 * 52) return null;

  // 1. Continuous E-W and N-S American two-lane highways every 512 voxels (256m) — spacious, realistic & far fewer bridges!
  const hSpacing = 512;
  const hCenterForCell = (cz: number, x: number) =>
    cz * hSpacing + 256 + (smooth1D(x * 0.0028 + cz * 3.1, seed + 9101) - 0.5) * 90;
  const vCenterForCell = (cx: number, z: number) =>
    cx * hSpacing + 256 + (smooth1D(z * 0.0028 + cx * 2.7, seed + 9137) - 0.5) * 90;

  const baseCZ = Math.floor(vz / hSpacing);
  let bestDistH = Infinity;
  let bestCZ = baseCZ;
  for (let dz = -1; dz <= 1; dz++) {
    const cz = baseCZ + dz;
    const d = Math.abs(vz - hCenterForCell(cz, vx));
    if (d < bestDistH) {
      bestDistH = d;
      bestCZ = cz;
    }
  }
  const baseCX = Math.floor(vx / hSpacing);
  let bestDistV = Infinity;
  let bestCX = baseCX;
  for (let dx = -1; dx <= 1; dx++) {
    const cx = baseCX + dx;
    const d = Math.abs(vx - vCenterForCell(cx, vz));
    if (d < bestDistV) {
      bestDistV = d;
      bestCX = cx;
    }
  }

  // At highway intersections, cleanly prioritize highway core over shoulder so intersections connect seamlessly
  const inH = bestDistH <= 4.4;
  const inV = bestDistV <= 4.4;
  if (inH || inV) {
    const useH = inH && (!inV || bestDistH <= bestDistV);
    if (useH) {
      const slope = (hCenterForCell(bestCZ, vx + 2) - hCenterForCell(bestCZ, vx - 2)) / 4;
      const inv = 1 / Math.hypot(1, slope);
      if (bestDistH <= 0.65 && !inV && (((Math.floor(vx) % 10) + 10) % 10) < 4) {
        return { kind: 'highway_line', tangentX: inv, tangentZ: slope * inv };
      }
      if (bestDistH <= 3.1 || (inV && bestDistV <= 3.1)) {
        return { kind: 'highway', tangentX: inv, tangentZ: slope * inv };
      }
      return { kind: 'highway_shoulder', tangentX: inv, tangentZ: slope * inv };
    } else {
      const slope = (vCenterForCell(bestCX, vz + 2) - vCenterForCell(bestCX, vz - 2)) / 4;
      const inv = 1 / Math.hypot(slope, 1);
      if (bestDistV <= 0.65 && (((Math.floor(vz) % 10) + 10) % 10) < 4) {
        return { kind: 'highway_line', tangentX: slope * inv, tangentZ: inv };
      }
      if (bestDistV <= 3.1) return { kind: 'highway', tangentX: slope * inv, tangentZ: inv };
      return { kind: 'highway_shoulder', tangentX: slope * inv, tangentZ: inv };
    }
  }

  // 2. Sparse county gravel connector roads every 512 voxels (mid-offset so they cleanly meet the highways!)
  const gSpacing = 512;
  const gCenterZForCell = (gz: number, x: number) =>
    gz * gSpacing + 64 + (smooth1D(x * 0.0052 + gz * 5.7, seed + 9209) - 0.5) * 48;
  const gCenterXForCell = (gx: number, z: number) =>
    gx * gSpacing + 64 + (smooth1D(z * 0.0052 + gx * 4.3, seed + 9241) - 0.5) * 48;

  const baseGZ = Math.floor(vz / gSpacing);
  for (let dz = -1; dz <= 1; dz++) {
    const gz = baseGZ + dz;
    if (detHash(gz, 17, seed + 9301) < 0.35) continue;
    if (Math.abs(vz - gCenterZForCell(gz, vx)) <= 2.15) {
      const slope = (gCenterZForCell(gz, vx + 2) - gCenterZForCell(gz, vx - 2)) / 4;
      const inv = 1 / Math.hypot(1, slope);
      return { kind: 'gravel', tangentX: inv, tangentZ: slope * inv };
    }
  }
  const baseGX = Math.floor(vx / gSpacing);
  for (let dx = -1; dx <= 1; dx++) {
    const gx = baseGX + dx;
    if (detHash(gx, 29, seed + 9311) < 0.35) continue;
    if (Math.abs(vx - gCenterXForCell(gx, vz)) <= 2.15) {
      const slope = (gCenterXForCell(gx, vz + 2) - gCenterXForCell(gx, vz - 2)) / 4;
      const inv = 1 / Math.hypot(slope, 1);
      return { kind: 'gravel', tangentX: slope * inv, tangentZ: inv };
    }
  }

  // 3. Occasional winding backcountry dirt nature trails with real gradient tangent
  const trailVal = (x: number, z: number) =>
    Math.sin(x * 0.0095 + Math.cos(z * 0.0082 + seed * 0.01) * 1.9) +
    Math.cos(z * 0.0102 + Math.sin(x * 0.0088 - seed * 0.02) * 1.8);
  const tv = trailVal(vx, vz);
  if (Math.abs(tv) < 0.036) {
    const dfdx = (trailVal(vx + 1, vz) - trailVal(vx - 1, vz)) * 0.5;
    const dfdz = (trailVal(vx, vz + 1) - trailVal(vx, vz - 1)) * 0.5;
    const tLen = Math.hypot(-dfdz, dfdx) || 1;
    return { kind: 'trail', tangentX: -dfdz / tLen, tangentZ: dfdx / tLen };
  }

  return null;
}

/** Shared helper: safely pour structural footing under a building down to solid ground (prevents floating hillside corners) */
function pourFooting(
  ctx: StructureContext,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  floorY: number,
  blockId: number,
): void {
  const { world } = ctx;
  const minY = Math.max(2, floorY - 18);
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const isEdge = x === x0 || x === x1 || z === z0 || z === z1;
      for (let y = floorY - 1; y >= minY; y--) {
        const cur = world.getBlock(x, y, z);
        if (y < floorY - 4 && cur !== BLOCK_IDS.AIR && cur !== BLOCK_IDS.SNOWMELT_WATER) {
          if (!isEdge || y <= floorY - 6) break;
        }
        world.setBlock(x, y, z, blockId, false);
      }
    }
  }
}

/** Shared helper: build framed double doorway facing any cardinal direction */
function buildDoubleDoorZ(
  ctx: StructureContext,
  dx0: number,
  floorY: number,
  z: number,
  doorId: number,
  frameId: number,
): void {
  const { world } = ctx;
  for (let y = 0; y <= 3; y++) {
    world.setBlock(dx0, floorY + y, z, doorId, false);
    world.setBlock(dx0 + 1, floorY + y, z, doorId, false);
    world.setBlock(dx0 - 1, floorY + y, z, frameId, false);
    world.setBlock(dx0 + 2, floorY + y, z, frameId, false);
  }
  for (let x = dx0 - 1; x <= dx0 + 2; x++) {
    world.setBlock(x, floorY + 4, z, frameId, false);
  }
}

function clearBoxAir(
  ctx: StructureContext,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): void {
  const { world } = ctx;
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
      }
    }
  }
}

function pickHouseArchetype(biome: string, seed: number, variant: number): HouseArchetype {
  const r = detHash(variant * 13 + 7, biome.length * 19, seed + 4409);
  if (biome === 'alpine_ridge' || biome === 'alpine_talus_ridge') {
    return r > 0.4 ? 'a_frame_cabin' : 'colonial_two_story';
  }
  if (biome === 'red_badlands' || biome === 'alkali_salt_flats') {
    return r > 0.35 ? 'desert_modern' : 'ranch_bungalow';
  }
  if (biome === 'peat_bog_mire' || biome === 'flooded_quarry_flats') {
    return r > 0.35 ? 'southern_raised' : 'ranch_bungalow';
  }
  const pool: HouseArchetype[] = [
    'ranch_bungalow',
    'colonial_two_story',
    'a_frame_cabin',
    'desert_modern',
    'southern_raised',
  ];
  return pool[Math.floor(r * pool.length) % pool.length];
}

/**
 * Stamps one of 5 distinct American residential house archetypes matching the local biome!
 */
export function stampProceduralHouse(
  ctx: StructureContext,
  x0: number,
  z0: number,
  floorY: number,
  variant: number,
  biome: string,
  forcedArchetype?: HouseArchetype,
  groundBlockOverride?: number,
  isAbandoned = false,
): { x1: number; z1: number; archetype: HouseArchetype } {
  const { world } = ctx;
  const theme = getRegionalTheme(biome);
  const hSeed = ctx.seed + variant * 131 + Math.floor(x0) * 17 + Math.floor(z0) * 31;
  const archetype = forcedArchetype ?? pickHouseArchetype(biome, ctx.seed, variant);
  const wallBlock = theme.wallPrimary[Math.floor(detHash(x0, z0, hSeed) * theme.wallPrimary.length) % theme.wallPrimary.length];
  const groundBlock =
    groundBlockOverride ?? (ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(x0 + 6, z0 + 5) : theme.groundFallback);

  const w = archetype === 'ranch_bungalow' ? 14 : archetype === 'colonial_two_story' ? 13 : archetype === 'a_frame_cabin' ? 11 : 12;
  const d = archetype === 'a_frame_cabin' ? 11 : 10;
  const x1 = x0 + w;
  const z1 = z0 + d;
  const doorX = x0 + Math.floor(w * 0.5) - 1;
  const raiseY = archetype === 'southern_raised' ? 2 : 0;
  const fY = floorY + raiseY;

  pourFooting(ctx, x0, z0, x1, z1, fY, archetype === 'southern_raised' ? BLOCK_IDS.AIR : theme.foundation);
  if (archetype === 'southern_raised') {
    // Lowcountry brick piers under raised cottage + wrap-around porch floor
    for (let px = x0; px <= x1; px += 4) {
      for (let pz = z0; pz <= z1 + 3; pz += 4) {
        for (let py = floorY - 1; py < fY; py++) {
          world.setBlock(px, py, pz, BLOCK_IDS.TOWN_BRICK_WALL, false);
        }
      }
    }
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1 + 3; z++) {
        world.setBlock(x, fY - 1, z, theme.floorInterior, false);
      }
    }
    // Covered southern porch posts & railing
    for (const px of [x0, x0 + 4, x1 - 4, x1]) {
      for (let py = 0; py <= 3; py++) {
        world.setBlock(px, fY + py, z1 + 3, theme.trimPost, false);
      }
    }
    for (let x = x0; x <= x1; x++) {
      world.setBlock(x, fY + 4, z1 + 1, theme.roofPitched, false);
      world.setBlock(x, fY + 4, z1 + 2, theme.roofPitched, false);
      world.setBlock(x, fY + 4, z1 + 3, theme.roofPitched, false);
      const isPorchPillar = x === x0 || x === x0 + 4 || x === x1 - 4 || x === x1;
      if (!isPorchPillar && Math.abs(x - (doorX + 0.5)) > 1.2) {
        world.setBlock(x, fY, z1 + 3, BLOCK_IDS.WHITE_PICKET_FENCE, false);
      }
    }
    // Wide steps descending off porch
    for (let s = 0; s < raiseY; s++) {
      for (let sx = doorX; sx <= doorX + 1; sx++) {
        world.setBlock(sx, floorY + s, z1 + 4 + (raiseY - 1 - s), BLOCK_IDS.PINE_STAIRS, false);
        world.setBlockFacing(sx, floorY + s, z1 + 4 + (raiseY - 1 - s), 0);
      }
    }
  } else {
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        world.setBlock(x, fY - 1, z, theme.floorInterior, false);
      }
    }
  }

  clearBoxAir(ctx, x0, fY, z0, x1, fY + 11, z1);

  if (archetype === 'a_frame_cabin') {
    // Iconic steep A-Frame mountain chalet with panoramic glass front & loft!
    const midX = Math.floor((x0 + x1) * 0.5);
    const halfSpan = Math.ceil((x1 - x0) * 0.5);
    for (let ry = 0; ry <= halfSpan + 1; ry++) {
      const lx = x0 + Math.floor(ry * 0.72);
      const rx = x1 - Math.floor(ry * 0.72);
      if (lx > rx) break;
      for (let z = z0; z <= z1; z++) {
        const isFront = z === z1;
        const isBack = z === z0;
        if (isFront || isBack) {
          for (let x = lx; x <= rx; x++) {
            const isDoor = isFront && (x === midX || x === midX + 1) && ry <= 3;
            if (isDoor) continue;
            const isGlass = isFront && ry >= 2 && ry <= halfSpan - 1 && x > lx && x < rx;
            world.setBlock(x, fY + ry, z, isGlass ? BLOCK_IDS.GLASS_CLEAR : wallBlock, false);
          }
        } else {
          world.setBlock(lx, fY + ry, z, theme.roofPitched, false);
          world.setBlock(rx, fY + ry, z, theme.roofPitched, false);
        }
      }
    }
    buildDoubleDoorZ(ctx, midX, fY, z1, BLOCK_IDS.PINE_DOOR_PANEL, theme.trimPost);
    // Loft deck & climbable ladder
    for (let x = x0 + 2; x <= x1 - 2; x++) {
      for (let z = z0 + 1; z <= z0 + 4; z++) {
        world.setBlock(x, fY + 4, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
      }
    }
    for (let ly = 0; ly <= 4; ly++) {
      world.setBlock(x0 + 3, fY + ly, z0 + 5, BLOCK_IDS.WOOD_LADDER, false);
      world.setBlockFacing(x0 + 3, fY + ly, z0 + 5, 0);
    }
    world.setBlock(midX, fY + 5, z0 + 3, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    // Front deck & steps
    for (let x = x0; x <= x1; x++) {
      world.setBlock(x, fY - 1, z1 + 1, BLOCK_IDS.PINE_FLOOR_PLANK, false);
      world.setBlock(x, fY - 1, z1 + 2, BLOCK_IDS.PINE_FLOOR_PLANK, false);
    }
    clearDoorApproach(world, midX, fY, z1, 0, 1, 2, 5, groundBlock);
  } else {
    const wallH = archetype === 'colonial_two_story' ? 9 : archetype === 'desert_modern' ? 5 : 4;
    for (let y = 0; y <= wallH; y++) {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const onWall = x === x0 || x === x1 || z === z0 || z === z1;
          if (!onWall) continue;
          const isDoor = z === z1 && (x === doorX || x === doorX + 1) && y <= 3;
          if (isDoor) continue;
          const isCorner = (x === x0 || x === x1) && (z === z0 || z === z1);
          const isLowerWin =
            y >= 2 && y <= 3 &&
            ((z === z1 && (x === x0 + 2 || x === x0 + 3 || x === x1 - 3 || x === x1 - 2)) ||
              ((x === x0 || x === x1) && (z === z0 + 3 || z === z0 + 4)));
          const isUpperWin =
            archetype === 'colonial_two_story' &&
            y >= 7 && y <= 8 &&
            (z === z1 || z === z0) &&
            (x === x0 + 2 || x === x0 + 3 || x === x1 - 3 || x === x1 - 2);
          if (isLowerWin || isUpperWin) {
            const boarded = detHash(x + y, z, hSeed) > 0.62;
            world.setBlock(x, fY + y, z, boarded ? BLOCK_IDS.BOARDED_WINDOW : theme.glass, false);
          } else if (isCorner) {
            world.setBlock(x, fY + y, z, theme.trimPost, false);
          } else if (archetype === 'colonial_two_story' && y <= 1) {
            world.setBlock(x, fY + y, z, theme.wallSecondary, false);
          } else {
            world.setBlock(x, fY + y, z, wallBlock, false);
          }
        }
      }
    }
    buildDoubleDoorZ(ctx, doorX, fY, z1, BLOCK_IDS.PINE_DOOR_PANEL, theme.trimPost);

    if (archetype === 'colonial_two_story') {
      // 2nd floor slab + stairwell opening + interior stairs
      for (let x = x0 + 1; x <= x1 - 1; x++) {
        for (let z = z0 + 1; z <= z1 - 1; z++) {
          const inStairwell = x === x0 + 2 && z >= z0 + 2 && z <= z0 + 6;
          if (!inStairwell) world.setBlock(x, fY + 5, z, theme.floorInterior, false);
        }
      }
      for (let s = 0; s < 5; s++) {
        world.setBlock(x0 + 2, fY + s, z0 + 6 - s, BLOCK_IDS.PINE_STAIRS, false);
        // Steps run toward -Z (North), so high riser MUST face North (0), not South (1)!
        world.setBlockFacing(x0 + 2, fY + s, z0 + 6 - s, 0);
      }
      world.setBlock(x0 + 6, fY + 4, z0 + 5, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
      world.setBlock(x0 + 6, fY + 9, z0 + 5, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    } else {
      // Partition wall for ground-floor homes
      const splitX = x0 + Math.floor(w * 0.5);
      for (let y = 0; y <= wallH - 1; y++) {
        for (let z = z0 + 1; z <= z1 - 3; z++) {
          world.setBlock(splitX, fY + y, z, theme.floorInterior, false);
        }
      }
      world.setBlock(x0 + 3, fY + wallH, z0 + 5, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
      world.setBlock(x1 - 3, fY + wallH, z0 + 5, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    }

    if (archetype === 'desert_modern') {
      // Contemporary flat concrete roof with raised parapet rim & rooftop AC unit
      for (let x = x0 - 1; x <= x1 + 1; x++) {
        for (let z = z0 - 1; z <= z1 + 1; z++) {
          world.setBlock(x, fY + wallH + 1, z, theme.roofFlat, false);
          const onRim = x === x0 - 1 || x === x1 + 1 || z === z0 - 1 || z === z1 + 1;
          if (onRim) world.setBlock(x, fY + wallH + 2, z, theme.wallSecondary, false);
        }
      }
      world.setBlock(x1 - 2, fY + wallH + 2, z0 + 2, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
      world.setBlock(x1 - 3, fY + wallH + 2, z0 + 2, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
    } else {
      // Pitched gable roof with slanted eaves
      const ridgeZ = Math.floor((z0 + z1) * 0.5);
      for (let ry = 0; ry < 4; ry++) {
        const zMin = z0 - 1 + ry;
        const zMax = z1 + 1 - ry;
        if (zMin > zMax) break;
        for (let x = x0 - 1; x <= x1 + 1; x++) {
          for (let z = zMin; z <= zMax; z++) {
            const yRoof = fY + wallH + 1 + ry;
            if (z === zMin && ry < 3 && z < ridgeZ) {
              world.setBlock(x, yRoof, z, theme.roofStair, false);
              world.setBlockFacing(x, yRoof, z, 1);
            } else if (z === zMax && ry < 3 && z > ridgeZ) {
              world.setBlock(x, yRoof, z, theme.roofStair, false);
              world.setBlockFacing(x, yRoof, z, 0);
            } else {
              world.setBlock(x, yRoof, z, theme.roofPitched, false);
            }
          }
        }
      }
      // Brick/stone chimney rising cleanly past roofline with a stepped masonry cap
      const chBlock = archetype === 'southern_raised' ? BLOCK_IDS.TOWN_BRICK_WALL : theme.wallSecondary;
      for (let cy = 0; cy <= wallH + 5; cy++) {
        world.setBlock(x1 - 1, fY + cy, z0, chBlock, false);
      }
      world.setBlock(x1 - 1, fY + wallH + 6, z0, BLOCK_IDS.POURED_CONCRETE, false);
    }

    // Covered front porch overhang & crisp flush front walkway for non-raised homes
    if (archetype !== 'southern_raised') {
      const porchSlabBlock =
        theme.id === 'colorado_alpine' || theme.id === 'carolina_lowcountry'
          ? BLOCK_IDS.PINE_FLOOR_PLANK
          : BLOCK_IDS.POURED_CONCRETE;
      for (let ax = doorX - 1; ax <= doorX + 2; ax++) {
        for (let py = fY - 1; py >= Math.max(2, fY - 4); py--) {
          world.setBlock(ax, py, z1 + 1, py === fY - 1 ? porchSlabBlock : theme.foundation, false);
        }
        world.setBlock(ax, fY + 4, z1 + 1, theme.roofFlat, false);
      }
      for (let py = 0; py <= 3; py++) {
        world.setBlock(doorX - 1, fY + py, z1 + 1, theme.trimPost, false);
        world.setBlock(doorX + 2, fY + py, z1 + 1, theme.trimPost, false);
      }
      // Clean 2-wide flush front walkway from porch out toward yard/sidewalk (zero gaps or holes!)
      for (let wz = z1 + 2; wz <= z1 + 4; wz++) {
        for (let wx = doorX; wx <= doorX + 1; wx++) {
          for (let py = fY - 1; py >= Math.max(2, fY - 4); py--) {
            world.setBlock(wx, py, wz, py === fY - 1 ? BLOCK_IDS.POURED_CONCRETE : theme.foundation, false);
          }
          world.setBlock(wx, fY, wz, BLOCK_IDS.AIR, false);
          world.setBlock(wx, fY + 1, wz, BLOCK_IDS.AIR, false);
        }
      }
      clearDoorApproach(world, doorX, fY, z1, 0, 1, 2, 5, groundBlock);
    }

    // Ranch Bungalow attached side carport
    if (archetype === 'ranch_bungalow') {
      for (let gx = x1 + 1; gx <= x1 + 5; gx++) {
        for (let gz = z0 + 1; gz <= z1 - 1; gz++) {
          world.setBlock(gx, fY - 1, gz, BLOCK_IDS.POURED_CONCRETE, false);
          world.setBlock(gx, fY + 4, gz, theme.roofFlat, false);
        }
      }
      for (let py = 0; py <= 3; py++) {
        world.setBlock(x1 + 5, fY + py, z0 + 1, theme.trimPost, false);
        world.setBlock(x1 + 5, fY + py, z1 - 1, theme.trimPost, false);
      }
    }
  }

  // Regional yard fence (clear of doorway walkway & carport apron)
  if (detHash(x0 + 3, z0 + 9, hSeed) > 0.35) {
    for (let fx = x0 - 2; fx <= x1 + 2; fx++) {
      if (fx >= doorX - 2 && fx <= doorX + 3) continue;
      if (archetype === 'ranch_bungalow' && fx >= x1) continue;
      world.setBlock(fx, floorY, z1 + 4, theme.fence, false);
    }
  }

  // Guarded interior furniture placement: zero wall clipping, zero overlap, clear doorway & stairwell!
  const houseGuard = new InteriorPlacementGuard(x0, z0, x1, z1, fY, archetype === 'a_frame_cabin' ? 1.8 : 1.15);
  houseGuard.addKeepOutVoxels(doorX - 1, z1 - 3, doorX + 2, z1);
  if (archetype === 'colonial_two_story') {
    houseGuard.addKeepOutVoxels(x0 + 1, z0 + 1, x0 + 3, z0 + 7);
  } else if (archetype === 'a_frame_cabin') {
    houseGuard.addKeepOutVoxels(x0 + 2, z0 + 4, x0 + 4, z0 + 6);
  }

  const furnPick = Math.floor(detHash(x0, z0, hSeed + 19) * 3);
  houseGuard.tryRegister(
    world,
    makeContainer(
      furnPick === 0 ? 'bed' : 'bedroll',
      furnPick === 0 ? 'Residential Bed' : 'Camped Floor Bedroll',
      (x1 - 2.3) * VOXEL_SIZE,
      fY * VOXEL_SIZE,
      (z0 + 3.0) * VOXEL_SIZE,
      0,
      'civilian',
      false,
    ),
    ctx.registerContainer,
  );
  if (furnPick !== 2) {
    houseGuard.tryRegister(
      world,
      makeContainer('dresser', 'Bedroom Dresser', (x1 - 2.1) * VOXEL_SIZE, fY * VOXEL_SIZE, (z1 - 2.3) * VOXEL_SIZE, -Math.PI * 0.5, 'civilian'),
      ctx.registerContainer,
    );
  }
  houseGuard.tryRegister(
    world,
    makeContainer(furnPick === 2 ? 'footlocker' : 'crate', 'Home Supply Box', (x0 + 2.4) * VOXEL_SIZE, fY * VOXEL_SIZE, (z0 + 2.8) * VOXEL_SIZE, 0, furnPick === 1 ? 'grocery' : 'civilian'),
    ctx.registerContainer,
  );
  houseGuard.tryRegister(
    world,
    makeContainer('couch', 'Living Room Sofa', (x0 + 3.8) * VOXEL_SIZE, fY * VOXEL_SIZE, (z1 - 2.5) * VOXEL_SIZE, Math.PI, 'civilian', false),
    ctx.registerContainer,
  );

  // If house belongs to an abandoned town, nail wooden plank barricades over doorway & ground windows!
  if (isAbandoned) {
    for (let by = 0; by <= 2; by++) {
      world.setBlock(doorX, fY + by, z1 + 1, BLOCK_IDS.PLANK_BARRICADE, false);
      world.setBlockFacing(doorX, fY + by, z1 + 1, 0);
      world.setBlock(doorX + 1, fY + by, z1 + 1, BLOCK_IDS.PLANK_BARRICADE, false);
      world.setBlockFacing(doorX + 1, fY + by, z1 + 1, 0);
    }
    for (const wx of [x0 + 2, x0 + 3, x1 - 3, x1 - 2]) {
      for (let wy = 2; wy <= 3; wy++) {
        if (world.getBlock(wx, fY + wy, z1) === theme.glass) {
          world.setBlock(wx, fY + wy, z1 + 1, BLOCK_IDS.PLANK_BARRICADE, false);
          world.setBlockFacing(wx, fY + wy, z1 + 1, 0);
        }
      }
    }
    if (detHash(x0 + 7, z0 + 11, hSeed) > 0.45) {
      ctx.registerProp(
        makeProp(
          detHash(x0, z0, hSeed + 51) > 0.72 ? 'skeleton' : 'corpse_survivor',
          (x0 + 2.5) * VOXEL_SIZE,
          fY * VOXEL_SIZE,
          (z0 + 1.9) * VOXEL_SIZE,
          0,
          undefined,
          'slumped_wall',
        ),
      );
    }
  }

  // Sparse, cleanly spaced household loot (no floor clutter piles!)
  const lHash = (salt: number) => detHash(x0 + salt * 7, z0 + salt * 13, hSeed);
  if (lHash(1) > 0.32) {
    ctx.registerLoot(createWorldLootItem({ kind: 'ration', x: (x0 + 2.2) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z1 - 2.2) * VOXEL_SIZE, yaw: lHash(2) * Math.PI, label: 'Canned Trail Ration' }));
  }
  if (lHash(3) > 0.44) {
    ctx.registerLoot(createWorldLootItem({ kind: 'drink', x: (x0 + 3.4) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z1 - 2.0) * VOXEL_SIZE, yaw: lHash(4) * Math.PI, label: 'Purified Water Bottle' }));
  }
  if (lHash(5) > 0.52) {
    ctx.registerLoot(createWorldLootItem({ kind: 'bandage', x: (x1 - 2.8) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z0 + 4.4) * VOXEL_SIZE, yaw: lHash(6) * Math.PI, label: 'Field Gauze Bandage' }));
  }
  if (lHash(7) > 0.6) {
    ctx.registerLoot(createWorldLootItem({ kind: 'ammo', x: (x1 - 3.0) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z1 - 2.8) * VOXEL_SIZE, yaw: lHash(8) * Math.PI, label: '9mm Ammo Box (+12)', ammoKey: 'pistol9mm', ammoAmount: 12 }));
  }
  if (lHash(11) > 0.62) {
    ctx.registerLoot(createWorldLootItem({ kind: 'cookware', cookwareId: lHash(12) > 0.5 ? 'frying_pan' : 'cooking_pot', x: (x0 + 2.2) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z0 + 4.0) * VOXEL_SIZE, yaw: lHash(13) * Math.PI, label: lHash(12) > 0.5 ? 'Cast-Iron Frying Pan' : 'Enamel Cooking Pot' }));
  }
  if (lHash(14) > 0.64) {
    const pick = lHash(15);
    const meleeId = pick > 0.62 ? 'stone_knife' : pick > 0.32 ? 'crowbar' : 'hatchet';
    const label = pick > 0.62 ? 'Hunting Skinning Knife' : pick > 0.32 ? 'Forged Pry Crowbar' : 'Camp Hatchet';
    ctx.registerLoot(createWorldLootItem({ kind: 'melee', meleeId, x: (x1 - 3.6) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z1 - 1.9) * VOXEL_SIZE, yaw: lHash(16) * Math.PI, label }));
  }

  return { x1, z1, archetype };
}

/**
 * Stamps one of 4 varied American procedural farms strictly matching the biome terrain!
 */
export function computeFarmSideFlip(cx: number, cz: number, seed: number): boolean {
  const fSeed = seed + cx * 73 + cz * 97;
  return detHash(cx + 11, cz, fSeed) > 0.5;
}

export function stampProceduralFarm(
  ctx: StructureContext,
  cx: number,
  cz: number,
  title: string,
  biome: string,
  padY: (x0: number, z0: number, x1: number, z1: number) => number,
): void {
  const { world } = ctx;
  const theme = getRegionalTheme(biome);
  const fSeed = ctx.seed + cx * 73 + cz * 97;
  const farmKinds: FarmArchetype[] = [
    'classic_barn_ranch',
    'dairy_silo_homestead',
    'desert_scrap_ranch',
    'southern_crop_farmstead',
  ];
  const farmKind =
    theme.id === 'utah_redrock' || theme.id === 'nevada_high_desert'
      ? 'desert_scrap_ranch'
      : theme.id === 'carolina_lowcountry'
        ? 'southern_crop_farmstead'
        : farmKinds[Math.floor(detHash(cx, cz, fSeed) * farmKinds.length) % farmKinds.length];

  const flipX = computeFarmSideFlip(cx, cz, ctx.seed);
  const groundBlock = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : theme.groundFallback;

  // Farmhouse & barn coordinates strictly inside ranch_farm bounds [-48..36, -24..24]
  const rx0 = flipX ? cx - 32 : cx + 2;
  const rz0 = cz - 8;
  const bx0 = flipX ? cx + 4 : cx - 34;
  const bz0 = cz - 12;
  const bx1 = bx0 + 13;
  const bz1 = bz0 + 13;
  const midX = cx - 10;
  const midZ = cz - 2;

  // CRITICAL: Level ONE unified compound pad covering farmhouse, center yard, AND barn BEFORE stamping
  // any walls so a neighbor pad's slope apron can NEVER slice off a barn wall or cut a cliff next to the door!
  const padMinX = Math.min(rx0, bx0) - 4;
  const padMaxX = Math.max(rx0 + 20, bx1) + 4;
  const padMinZ = Math.min(rz0, bz0) - 4;
  const padMaxZ = Math.max(rz0 + 16, bz1 + 5, midZ + 9);
  const compoundY = padY(padMinX + 4, padMinZ + 4, padMaxX - 4, padMaxZ - 4);
  ctx.levelPad(padMinX, padMinZ, padMaxX, padMaxZ, compoundY, 22, groundBlock, 12);

  const rY = compoundY;
  const bY = compoundY;
  const houseRes = stampProceduralHouse(
    ctx,
    rx0,
    rz0,
    rY,
    Math.abs(cx + cz),
    biome,
    theme.id === 'utah_redrock' || theme.id === 'nevada_high_desert'
      ? 'desert_modern'
      : theme.id === 'carolina_lowcountry'
        ? 'southern_raised'
        : detHash(cx + 5, cz + 7, fSeed) > 0.5
          ? 'ranch_bungalow'
          : 'colonial_two_story',
    groundBlock,
  );

  // Barn placed opposite farmhouse (varied red/timber/tin regional style) on the SAME unified compound pad!
  pourFooting(ctx, bx0, bz0, bx1, bz1, bY, theme.foundation);

  for (let x = bx0; x <= bx1; x++) {
    for (let z = bz0; z <= bz1; z++) {
      world.setBlock(x, bY - 1, z, BLOCK_IDS.PACKED_RANCH_DIRT, false);
    }
  }
  const bDoorX = bx0 + 6;
  for (let y = 0; y <= 6; y++) {
    for (let x = bx0; x <= bx1; x++) {
      for (let z = bz0; z <= bz1; z++) {
        const onWall = x === bx0 || x === bx1 || z === bz0 || z === bz1;
        if (!onWall) continue;
        if (z === bz1 && (x === bDoorX || x === bDoorX + 1) && y <= 3) continue;
        const isCorner = (x === bx0 || x === bx1) && (z === bz0 || z === bz1);
        const isWin = y >= 2 && y <= 3 && (x === bx0 || x === bx1) && (z === bz0 + 6 || z === bz0 + 7);
        world.setBlock(
          x,
          bY + y,
          z,
          isCorner ? theme.trimPost : isWin ? theme.glass : theme.barnWall,
          false,
        );
      }
    }
  }
  buildDoubleDoorZ(ctx, bDoorX, bY, bz1, BLOCK_IDS.PINE_DOOR_PANEL, theme.trimPost);
  clearDoorApproach(world, bDoorX, bY, bz1, 0, 1, 2, 5, groundBlock);

  // Solid pitched barn roof (Wyoming keeps classic slate-eave + corrugated tin core contrast)
  const barnEaveStair = theme.id === 'wyoming_frontier' ? BLOCK_IDS.SLATE_ROOF_STAIRS : theme.roofStair;
  const bRidgeX = Math.floor((bx0 + bx1) * 0.5);
  for (let ry = 0; ry < 4; ry++) {
    const xMin = bx0 - 1 + ry;
    const xMax = bx1 + 1 - ry;
    for (let x = xMin; x <= xMax; x++) {
      for (let z = bz0 - 1; z <= bz1 + 1; z++) {
        if (x === xMin && x < bRidgeX && ry < 3) {
          world.setBlock(x, bY + 7 + ry, z, barnEaveStair, false);
          world.setBlockFacing(x, bY + 7 + ry, z, 2);
        } else if (x === xMax && x > bRidgeX && ry < 3) {
          world.setBlock(x, bY + 7 + ry, z, barnEaveStair, false);
          world.setBlockFacing(x, bY + 7 + ry, z, 3);
        } else {
          world.setBlock(x, bY + 7 + ry, z, theme.barnRoof, false);
        }
      }
    }
  }

  // Hayloft mezzanine + ladder + loot crate inside barn
  for (let x = bx0 + 1; x <= bx1 - 1; x++) {
    for (let z = bz0 + 1; z <= bz0 + 5; z++) {
      world.setBlock(x, bY + 3, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
    }
  }
  for (let ly = 0; ly <= 3; ly++) {
    world.setBlock(bx0 + 2, bY + ly, bz0 + 6, BLOCK_IDS.WOOD_LADDER, false);
    world.setBlockFacing(bx0 + 2, bY + ly, bz0 + 6, 0);
  }
  world.setBlock(bx1 - 3, bY + 4, bz0 + 2, BLOCK_IDS.MILITARY_SUPPLY_CRATE, false);
  ctx.registerContainer(
    makeContainer('crate', 'Barn Loft Supply Crate', (bx0 + 6.5) * VOXEL_SIZE, (bY + 4) * VOXEL_SIZE, (bz0 + 2.5) * VOXEL_SIZE, 0.2, 'military'),
  );

  // Variant extras in center yard on the unified compound pad (zero overlapping levelPad calls!)
  const midY = compoundY;
  // Crisp gravel yard lane connecting farmhouse porch, corral/silo, and barn doorway
  const laneMinX = Math.min(bDoorX, rx0 + 6);
  const laneMaxX = Math.max(bDoorX, rx0 + 6);
  for (let lx = laneMinX; lx <= laneMaxX; lx++) {
    world.setBlock(lx, compoundY - 1, midZ + 6, BLOCK_IDS.CREEK_GRAVEL, false);
    world.setBlock(lx, compoundY - 1, midZ + 7, BLOCK_IDS.CREEK_GRAVEL, false);
  }
  for (let lz = bz1 + 1; lz <= midZ + 6; lz++) {
    world.setBlock(bDoorX, compoundY - 1, lz, BLOCK_IDS.CREEK_GRAVEL, false);
    world.setBlock(bDoorX + 1, compoundY - 1, lz, BLOCK_IDS.CREEK_GRAVEL, false);
  }

  if (farmKind === 'dairy_silo_homestead') {
    // Mini galvanized grain silo tower right next to the barn!
    for (let y = 0; y <= 10; y++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const d = Math.hypot(dx, dz);
          if (d >= 1.6 && d <= 2.45) {
            if (dz > 1 && dx === 0 && y <= 2) continue;
            world.setBlock(midX + dx, midY + y, midZ + dz, BLOCK_IDS.SILO_GALVANIZED_WALL, false);
          }
        }
      }
    }
    world.setBlock(midX, midY + 11, midZ, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
  } else if (farmKind === 'southern_crop_farmstead') {
    // Fenced irrigated crop garden rows
    for (let fx = midX - 5; fx <= midX + 5; fx++) {
      for (let fz = midZ - 3; fz <= midZ + 4; fz++) {
        const isEdge = fx === midX - 5 || fx === midX + 5 || fz === midZ - 3 || fz === midZ + 4;
        if (isEdge && Math.abs(fx - midX) > 1) {
          world.setBlock(fx, midY, fz, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
        } else if (!isEdge && fx % 2 === 0 && fz % 2 === 0) {
          world.setBlock(fx, midY - 1, fz, BLOCK_IDS.HIGH_PLAINS_LOAM, false);
          world.setBlock(fx, midY, fz, BLOCK_IDS.CANNABIS_CROP, false);
        }
      }
    }
  } else {
    // Split-rail corral paddock with stone water trough & camp hearth
    for (let fx = midX - 5; fx <= midX + 5; fx++) {
      world.setBlock(fx, midY, midZ - 4, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
      world.setBlock(fx, midY, midZ + 4, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    }
    world.setBlock(midX + 2, midY, midZ, BLOCK_IDS.COBBLESTONE_WALL, false);
    world.setBlock(midX + 3, midY, midZ, BLOCK_IDS.SNOWMELT_WATER, false);
    world.setBlock(midX + 4, midY, midZ, BLOCK_IDS.COBBLESTONE_WALL, false);
    world.setBlock(midX - 3, midY, midZ + 2, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
  }

  // Workbenches & tools (keep carpentry bench clear of ranch_bungalow east carport)
  const benchX = houseRes.archetype === 'ranch_bungalow' ? rx0 - 2 : houseRes.x1 + 2;
  world.setBlock(benchX, rY, rz0 + 4, BLOCK_IDS.CARPENTRY_BENCH, false);
  world.setBlockFacing(benchX, rY, rz0 + 4, houseRes.archetype === 'ranch_bungalow' ? 3 : 2);
  world.setBlock(bx1 + 2, bY, bz0 + 3, BLOCK_IDS.SMITHING_FORGE, false);
  world.setBlockFacing(bx1 + 2, bY, bz0 + 3, 2);
  world.setBlock(rx0 + 2, rY, rz0 + 13, BLOCK_IDS.CAMPFIRE_HEARTH, false);

  // Varied farm vehicle placement
  const carKind = detHash(cx, cz, fSeed + 31) > 0.3 ? 'broken_pickup' : 'broken_sedan';
  ctx.registerProp(
    makeProp(
      carKind,
      (midX - 1.5) * VOXEL_SIZE,
      midY * VOXEL_SIZE,
      (midZ + 7.2) * VOXEL_SIZE,
      (detHash(cx, cz, fSeed + 41) - 0.5) * 0.9,
      carKind === 'broken_pickup' ? 'Farm Utility Pickup' : 'Old Ranch Sedan',
    ),
  );

  // Ground guns & survival loot
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'gun',
      x: (rx0 + 8.5) * VOXEL_SIZE,
      y: rY * VOXEL_SIZE,
      z: (rz0 + 13.5) * VOXEL_SIZE,
      yaw: 0.4,
      label: FIREARM_DISPLAY_LABELS.wpn_3030_lever,
      weaponCode: 'wpn_3030_lever',
    }),
  );
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'gun',
      x: (bx0 + 6.5) * VOXEL_SIZE,
      y: bY * VOXEL_SIZE,
      z: (bz0 + 6.5) * VOXEL_SIZE,
      yaw: 0.9,
      label: FIREARM_DISPLAY_LABELS.wpn_12ga_pump,
      weaponCode: 'wpn_12ga_pump',
    }),
  );
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'ammo',
      x: (rx0 + 4.5) * VOXEL_SIZE,
      y: rY * VOXEL_SIZE,
      z: (rz0 + 13.0) * VOXEL_SIZE,
      yaw: -0.3,
      label: 'Frontier Ammo Box (+16)',
      ammoAmount: 16,
    }),
  );

  ctx.registerPoi({
    name: title,
    x: ((rx0 + houseRes.x1) * 0.5) * VOXEL_SIZE,
    y: rY * VOXEL_SIZE,
    z: (rz0 + 6) * VOXEL_SIZE,
    role: `${farmKind.replace(/_/g, ' ')} (${houseRes.archetype.replace(/_/g, ' ')})`,
    kind: 'ranch',
  });
  ctx.registerPoi({
    name: `${title} Red Barn`,
    x: ((bx0 + bx1) * 0.5) * VOXEL_SIZE,
    y: bY * VOXEL_SIZE,
    z: ((bz0 + bz1) * 0.5) * VOXEL_SIZE,
    role: 'Hayloft Barn & Smithing Forge',
    kind: 'farm',
  });
}

/**
 * Helper: nails breakable, non-climbable wall-hugging plank barricades over a building's exterior door and ground windows.
 */
function barricadeBuildingExterior(
  ctx: StructureContext,
  slot: TownBuildingSlot,
  y0: number,
  glassIds: readonly number[],
): void {
  const { world } = ctx;
  const { x0, z0, x1, z1, doorFacing } = slot;
  const isHorizDoor = doorFacing === 'north' || doorFacing === 'south';
  if (isHorizDoor) {
    const wallZ = doorFacing === 'south' ? z1 : z0;
    const outZ = doorFacing === 'south' ? wallZ + 1 : wallZ - 1;
    const facing: 0 | 1 = doorFacing === 'south' ? 0 : 1; // hug the door wall!
    for (let dx = slot.doorX; dx <= slot.doorX + 1; dx++) {
      for (let by = 0; by <= 2; by++) {
        world.setBlock(dx, y0 + by, outZ, BLOCK_IDS.PLANK_BARRICADE, false);
        world.setBlockFacing(dx, y0 + by, outZ, facing);
      }
    }
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let by = 2; by <= 3; by++) {
        const b = world.getBlock(x, y0 + by, wallZ);
        if (glassIds.includes(b)) {
          world.setBlock(x, y0 + by, outZ, BLOCK_IDS.PLANK_BARRICADE, false);
          world.setBlockFacing(x, y0 + by, outZ, facing);
        }
      }
    }
  } else {
    const wallX = doorFacing === 'east' ? x1 : x0;
    const outX = doorFacing === 'east' ? wallX + 1 : wallX - 1;
    const facing: 2 | 3 = doorFacing === 'east' ? 3 : 2;
    for (let dz = slot.doorZ; dz <= slot.doorZ + 1; dz++) {
      for (let by = 0; by <= 2; by++) {
        world.setBlock(outX, y0 + by, dz, BLOCK_IDS.PLANK_BARRICADE, false);
        world.setBlockFacing(outX, y0 + by, dz, facing);
      }
    }
    for (let z = z0 + 1; z <= z1 - 1; z++) {
      for (let by = 2; by <= 3; by++) {
        const b = world.getBlock(wallX, y0 + by, z);
        if (glassIds.includes(b)) {
          world.setBlock(outX, y0 + by, z, BLOCK_IDS.PLANK_BARRICADE, false);
          world.setBlockFacing(outX, y0 + by, z, facing);
        }
      }
    }
  }
}

/**
 * Helper: stamps one of 11 distinct commercial/civic buildings for procedural towns,
 * strictly guarding every piece of furniture/loot against walls, blocks, counters, doorways, and each other.
 */
function stampTownBuilding(
  ctx: StructureContext,
  slot: TownBuildingSlot,
  y0: number,
  theme: RegionalTheme,
  isAbandoned: boolean,
): void {
  const { world } = ctx;
  const { kind, x0, z0, x1, z1 } = slot;
  const doorFaceSouth = slot.doorFacing !== 'north';
  const doorZ = doorFaceSouth ? z1 : z0;
  const doorX = Math.floor((x0 + x1) * 0.5) - 1;
  const outDir = doorFaceSouth ? 1 : -1;
  const backZ = doorFaceSouth ? z0 : z1;
  const inDir = doorFaceSouth ? 1 : -1;

  const isConcreteFloor =
    kind === 'gas_station' ||
    kind === 'auto_garage' ||
    kind === 'fire_station' ||
    kind === 'police_station' ||
    kind === 'medical_center' ||
    kind === 'grocery_store';

  pourFooting(ctx, x0, z0, x1, z1, y0, theme.foundation);
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      world.setBlock(
        x,
        y0 - 1,
        z,
        isConcreteFloor ? BLOCK_IDS.POURED_CONCRETE : BLOCK_IDS.PINE_FLOOR_PLANK,
        false,
      );
    }
  }
  clearBoxAir(ctx, x0, y0, z0, x1, y0 + 11, z1);

  const wallBlock =
    kind === 'fire_station' || kind === 'police_station'
      ? BLOCK_IDS.TOWN_BRICK_WALL
      : kind === 'auto_garage' || kind === 'grocery_store'
        ? BLOCK_IDS.CINDERBLOCK_WALL
        : kind === 'diner'
          ? BLOCK_IDS.HOUSE_SIDING_CREAM
          : kind === 'gas_station'
            ? BLOCK_IDS.HOUSE_SIDING_SLATE
            : kind === 'motel'
              ? BLOCK_IDS.HOUSE_SIDING_SAND
              : kind === 'medical_center'
                ? BLOCK_IDS.HOUSE_SIDING_SAGE
                : kind === 'essential_store' || kind === 'hardware_store'
                  ? BLOCK_IDS.WEATHERED_SHIPLAP
                  : theme.wallPrimary[0];

  const wallH = kind === 'fire_station' || kind === 'grocery_store' ? 6 : 5;
  for (let y = 0; y <= wallH; y++) {
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const onWall = x === x0 || x === x1 || z === z0 || z === z1;
        if (!onWall) continue;
        // Wide bay openings for auto garage & fire station (keep doorway clear of frame!)
        if (
          (kind === 'auto_garage' || kind === 'fire_station') &&
          z === doorZ &&
          x >= x0 + 2 &&
          x <= Math.min(doorX - 2, x0 + 6) &&
          y <= 4
        ) {
          continue;
        }
        if (z === doorZ && (x === doorX || x === doorX + 1) && y <= 3) continue;
        const isGlassFront =
          z === doorZ &&
          y >= 2 &&
          y <= 3 &&
          (kind === 'diner' ||
            kind === 'gas_station' ||
            kind === 'medical_center' ||
            kind === 'grocery_store' ||
            kind === 'essential_store') &&
          Math.abs(x - doorX - 0.5) >= 2.2 &&
          x > x0 + 1 &&
          x < x1 - 1;
        const isSideWin =
          y >= 2 &&
          y <= 3 &&
          (x === x0 || x === x1) &&
          (z === Math.floor((z0 + z1) * 0.5) || z === Math.floor((z0 + z1) * 0.5) + 1);
        const isWin = y >= 2 && y <= 3 && z === doorZ && (x === x0 + 3 || x === x1 - 3);
        const wId =
          isGlassFront || isSideWin
            ? kind === 'medical_center'
              ? BLOCK_IDS.GLASS_SAGE
              : kind === 'grocery_store'
                ? BLOCK_IDS.GLASS_COBALT
                : BLOCK_IDS.GLASS_CLEAR
            : isWin
              ? kind === 'police_station'
                ? BLOCK_IDS.GLASS_SMOKED
                : theme.glass
              : (kind === 'diner' || kind === 'grocery_store') && y <= 1
                ? BLOCK_IDS.TOWN_BRICK_WALL
                : wallBlock;
        world.setBlock(x, y0 + y, z, wId, false);
      }
    }
  }

  // Doors
  const doorBlock = kind === 'police_station' ? BLOCK_IDS.IRON_DOOR_CLOSED : BLOCK_IDS.PINE_DOOR_PANEL;
  buildDoubleDoorZ(ctx, doorX, y0, doorZ, doorBlock, theme.trimPost);

  // Roofs (flat parapet for civic/commercial, pitched gable for gun/hardware/essentials)
  const useFlat =
    kind === 'gas_station' ||
    kind === 'diner' ||
    kind === 'auto_garage' ||
    kind === 'fire_station' ||
    kind === 'police_station' ||
    kind === 'medical_center' ||
    kind === 'grocery_store' ||
    kind === 'motel';
  if (useFlat) {
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        world.setBlock(x, y0 + wallH + 1, z, theme.roofFlat, false);
        const onRim = x === x0 - 1 || x === x1 + 1 || z === z0 - 1 || z === z1 + 1;
        if (onRim) {
          world.setBlock(
            x,
            y0 + wallH + 2,
            z,
            kind === 'police_station'
              ? BLOCK_IDS.VAULT_STEEL_WALL
              : kind === 'medical_center'
                ? BLOCK_IDS.HOUSE_SIDING_CREAM
                : wallBlock,
            false,
          );
        }
      }
    }
  } else {
    const ridgeZ = Math.floor((z0 + z1) * 0.5);
    for (let ry = 0; ry < 3; ry++) {
      const zMin = z0 - 1 + ry;
      const zMax = z1 + 1 - ry;
      for (let x = x0 - 1; x <= x1 + 1; x++) {
        for (let z = zMin; z <= zMax; z++) {
          if (z === zMin && z < ridgeZ && ry < 2) {
            world.setBlock(x, y0 + wallH + 1 + ry, z, theme.roofStair, false);
            world.setBlockFacing(x, y0 + wallH + 1 + ry, z, 1);
          } else if (z === zMax && z > ridgeZ && ry < 2) {
            world.setBlock(x, y0 + wallH + 1 + ry, z, theme.roofStair, false);
            world.setBlockFacing(x, y0 + wallH + 1 + ry, z, 0);
          } else {
            world.setBlock(x, y0 + wallH + 1 + ry, z, theme.roofPitched, false);
          }
        }
      }
    }
  }

  // Ceiling lighting spaced cleanly along ceiling
  world.setBlock(doorX, y0 + wallH, Math.floor((z0 + z1) * 0.5), BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
  if (x1 - x0 >= 16) {
    world.setBlock(x0 + 4, y0 + wallH, Math.floor((z0 + z1) * 0.5), BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    world.setBlock(x1 - 4, y0 + wallH, Math.floor((z0 + z1) * 0.5), BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
  }

  // Interior Placement Guard: prevents ANY furniture/container from clipping into walls, counters, doorways, or each other!
  const guard = new InteriorPlacementGuard(x0, z0, x1, z1, y0, 1.12);
  // Keep doorway interior landing wide open
  guard.addKeepOutVoxels(
    doorX - 1,
    doorFaceSouth ? doorZ - 3 : doorZ,
    doorX + 2,
    doorFaceSouth ? doorZ : doorZ + 3,
  );
  const place = (c: ReturnType<typeof makeContainer>) => guard.tryRegister(world, c, ctx.registerContainer);

  const counterZ = backZ + inDir * 3;
  const midZ = (z0 + z1) * 0.5;
  const nearFrontZ = doorZ - outDir * 3.0;
  const backRowZ = backZ + inDir * 1.9;
  const bHash = (s: number) => detHash(x0 + s * 11, z0 + s * 17, ctx.seed + 881);

  if (kind === 'police_station') {
    // Booking counter + armored holding cell + reloading bench + armory gun case + evidence locker
    for (let x = x0 + 2; x <= doorX + 1; x++) {
      world.setBlock(x, y0, counterZ, BLOCK_IDS.STORE_COUNTER, false);
    }
    // Back-right holding cell partition with iron door & steel bars
    const cellX = x1 - 5;
    for (let z = Math.min(backZ, backZ + inDir * 5); z <= Math.max(backZ, backZ + inDir * 5); z++) {
      for (let y = 0; y <= 3; y++) {
        if (z === backZ + inDir * 2 && y <= 2) {
          world.setBlock(cellX, y0 + y, z, BLOCK_IDS.IRON_DOOR_CLOSED, false);
        } else if (z !== backZ) {
          world.setBlock(cellX, y0 + y, z, y === 1 || y === 2 ? BLOCK_IDS.WHITE_PICKET_FENCE : BLOCK_IDS.VAULT_STEEL_WALL, false);
        }
      }
    }
    world.setBlock(x0 + 2, y0, backZ + inDir * 1, BLOCK_IDS.RELOADING_BENCH, false);
    place(makeContainer('gun_case', 'PD Armory Case', (x0 + 5.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'gunshop'));
    place(makeContainer('footlocker', 'Evidence Locker', (x0 + 2.6) * VOXEL_SIZE, y0 * VOXEL_SIZE, nearFrontZ * VOXEL_SIZE, 0, 'military'));
    place(makeContainer('bed', 'Holding Cell Cot', (x1 - 2.6) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, Math.PI * 0.5, 'civilian', false));
    ctx.registerLoot(createWorldLootItem({ kind: 'gun', x: (x0 + 6.5) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: midZ * VOXEL_SIZE, yaw: 0.4, label: FIREARM_DISPLAY_LABELS.wpn_9mm_pistol, weaponCode: 'wpn_9mm_pistol' }));
  } else if (kind === 'medical_center') {
    // Triage reception desk, pharmacy med cabinets, spaced exam beds (zero clipping!)
    for (let x = x0 + 2; x <= x0 + 6; x++) {
      world.setBlock(x, y0, nearFrontZ > midZ ? Math.floor(midZ + 1) : Math.ceil(midZ - 1), BLOCK_IDS.STORE_COUNTER, false);
    }
    place(makeContainer('ambulance_med', 'Pharmacy Med Cabinet', (x0 + 3.0) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'medical'));
    place(makeContainer('ambulance_med', 'Triage Supply Cabinet', (x0 + 6.4) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'medical'));
    place(makeContainer('bed', 'Exam Bed A', (x1 - 3.0) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'medical', false));
    place(makeContainer('bed', 'Exam Bed B', (x1 - 3.0) * VOXEL_SIZE, y0 * VOXEL_SIZE, (midZ + inDir * 1.4) * VOXEL_SIZE, 0, 'medical', false));
    place(makeContainer('crate', 'Surgical Reserve Box', (x1 - 7.5) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'medical'));
  } else if (kind === 'grocery_store') {
    // Wide supermarket with clean parallel grocery aisles + checkout counter + backroom crates
    const checkZ = doorZ - outDir * 3;
    for (let x = x0 + 2; x <= x0 + 6; x++) {
      world.setBlock(x, y0, checkZ, BLOCK_IDS.STORE_COUNTER, false);
    }
    for (let x = x1 - 6; x <= x1 - 2; x++) {
      world.setBlock(x, y0, checkZ, BLOCK_IDS.STORE_COUNTER, false);
    }
    place(makeContainer('grocery_shelf', 'Grocery Aisle 1', (x0 + 4.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, (midZ - 0.5) * VOXEL_SIZE, 0, 'grocery'));
    place(makeContainer('grocery_shelf', 'Grocery Aisle 2', (x0 + 9.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, (midZ - 0.5) * VOXEL_SIZE, 0, 'grocery'));
    place(makeContainer('grocery_shelf', 'Grocery Aisle 3', (x1 - 4.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, (midZ - 0.5) * VOXEL_SIZE, 0, 'grocery'));
    place(makeContainer('crate', 'Backroom Bulk Foods', (x0 + 3.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'grocery'));
    place(makeContainer('crate', 'Water Pallet Crate', (x1 - 3.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'grocery'));
  } else if (kind === 'essential_store') {
    // Survival & household essentials outfitter with counter, shelving, bench & crates
    for (let x = x0 + 2; x <= x1 - 2; x++) {
      if (Math.abs(x - doorX) > 2) world.setBlock(x, y0, backZ + inDir * 2, BLOCK_IDS.STORE_COUNTER, false);
    }
    place(makeContainer('grocery_shelf', 'Essentials Shelf A', (x0 + 3.8) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, 0, 'grocery'));
    place(makeContainer('grocery_shelf', 'Essentials Shelf B', (x1 - 3.8) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, 0, 'civilian'));
    place(makeContainer('crate', 'Utility Gear Crate', (x0 + 2.8) * VOXEL_SIZE, y0 * VOXEL_SIZE, nearFrontZ * VOXEL_SIZE, 0, 'civilian'));
    world.setBlock(x1 - 2, y0, backZ + inDir * 1, BLOCK_IDS.CARPENTRY_BENCH, false);
  } else if (kind === 'gas_station') {
    const cz0 = doorFaceSouth ? z1 + 2 : z0 - 6;
    const cz1 = doorFaceSouth ? z1 + 6 : z0 - 2;
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let z = cz0; z <= cz1; z++) {
        world.setBlock(x, y0 + 5, z, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
      }
    }
    const midCz = Math.floor((cz0 + cz1) * 0.5);
    for (const px of [x0 + 2, x1 - 2]) {
      for (let py = 0; py <= 4; py++) world.setBlock(px, y0 + py, midCz, BLOCK_IDS.VAULT_STEEL_WALL, false);
    }
    world.setBlock(x0 + 5, y0, midCz, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
    world.setBlock(x1 - 5, y0, midCz, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
    place(makeContainer('grocery_shelf', 'Mart Snack Rack', (x0 + 3.6) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'grocery'));
    place(makeContainer('crate', 'Gas Station Backroom Crate', (x1 - 3.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'civilian'));
  } else if (kind === 'diner') {
    for (let x = x0 + 2; x <= x1 - 2; x++) {
      world.setBlock(x, y0, backZ + inDir * 2, BLOCK_IDS.STORE_COUNTER, false);
    }
    place(makeContainer('grocery_shelf', 'Diner Pantry Shelf', (x0 + 3.6) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, 0, 'grocery'));
    place(makeContainer('couch', 'Vinyl Diner Booth', (x1 - 3.6) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, Math.PI, 'civilian', false));
    place(makeContainer('table', 'Diner Table', (x0 + 7.5) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, 0, 'civilian', false));
  } else if (kind === 'motel') {
    for (let x = x0; x <= x1; x++) {
      world.setBlock(x, y0 + 4, doorZ + outDir, theme.roofFlat, false);
      world.setBlock(x, y0 + 4, doorZ + outDir * 2, theme.roofFlat, false);
    }
    place(makeContainer('bed', 'Motel Room Bed A', (x0 + 3.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'civilian', false));
    place(makeContainer('dresser', 'Motel Nightstand', (x0 + 6.4) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'civilian'));
    place(makeContainer('bed', 'Motel Room Bed B', (x1 - 3.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'civilian', false));
  } else if (kind === 'auto_garage') {
    world.setBlock(x1 - 2, y0, backZ + inDir * 1, BLOCK_IDS.SMITHING_FORGE, false);
    world.setBlock(x1 - 4, y0, backZ + inDir * 1, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
    place(makeContainer('crate', 'Mechanic Tool Chest', (x1 - 3.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, 0, 'military'));
  } else if (kind === 'fire_station') {
    for (let hy = wallH + 1; hy <= wallH + 5; hy++) {
      for (let tx = x1 - 3; tx <= x1; tx++) {
        for (let tz = z0; tz <= z0 + 3; tz++) {
          const isShell = tx === x1 - 3 || tx === x1 || tz === z0 || tz === z0 + 3 || hy === wallH + 5;
          if (isShell) world.setBlock(tx, y0 + hy, tz, BLOCK_IDS.TOWN_BRICK_WALL, false);
        }
      }
    }
    place(makeContainer('ambulance_med', 'Firehouse EMS Cabinet', (x1 - 3.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'medical'));
    place(makeContainer('footlocker', 'Turnout Gear Locker', (x0 + 3.0) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'military'));
  } else if (kind === 'hardware_store') {
    world.setBlock(x0 + 2, y0, backZ + inDir * 1, BLOCK_IDS.CARPENTRY_BENCH, false);
    place(makeContainer('crate', 'Hardware Surplus Crate', (x1 - 3.2) * VOXEL_SIZE, y0 * VOXEL_SIZE, backRowZ * VOXEL_SIZE, 0, 'civilian'));
    place(makeContainer('grocery_shelf', 'Tool Display Rack', (x0 + 4.4) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, 0, 'civilian'));
  } else if (kind === 'gun_tackle') {
    for (let x = x0 + 2; x <= x1 - 2; x++) world.setBlock(x, y0, backZ + inDir * 2, BLOCK_IDS.STORE_COUNTER, false);
    place(makeContainer('gun_case', 'Rifle Display Case', (x0 + 4.4) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, 0, 'gunshop'));
    place(makeContainer('footlocker', 'Ammo Vault Crate', (x1 - 3.4) * VOXEL_SIZE, y0 * VOXEL_SIZE, midZ * VOXEL_SIZE, 0, 'gunshop'));
    ctx.registerLoot(createWorldLootItem({ kind: 'gun', x: (x1 - 4.0) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + inDir * 1.8) * VOXEL_SIZE, yaw: 0.8, label: FIREARM_DISPLAY_LABELS.wpn_ar15_556, weaponCode: 'wpn_ar15_556' }));
  }

  // Grounded realistic loot props inside EVERY town commercial building
  if (kind === 'medical_center') {
    ctx.registerLoot(createWorldLootItem({ kind: 'medkit', x: (x0 + 5.0) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: midZ * VOXEL_SIZE, yaw: 0.4, label: 'Trauma Medkit' }));
    ctx.registerLoot(createWorldLootItem({ kind: 'bandage', x: (x1 - 5.2) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 1.4) * VOXEL_SIZE, yaw: 1.1, label: 'Sterile Gauze Roll' }));
    ctx.registerLoot(createWorldLootItem({ kind: 'drink', x: (x0 + 6.4) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ - 1.2) * VOXEL_SIZE, yaw: 0.2, label: 'Purified Water Bottle' }));
  } else if (kind === 'police_station' || kind === 'gun_tackle') {
    ctx.registerLoot(createWorldLootItem({ kind: 'ammo', x: (x0 + 6.5) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 1.0) * VOXEL_SIZE, yaw: 0.5, label: '9mm Ammo Box (+20)', ammoKey: 'pistol9mm', ammoAmount: 20 }));
    ctx.registerLoot(createWorldLootItem({ kind: 'ammo', x: (x1 - 5.5) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ - 1.2) * VOXEL_SIZE, yaw: -0.4, label: '12ga Buckshot Box (+8)', ammoKey: 'shotgun12ga', ammoAmount: 8 }));
  } else if (kind === 'diner' || kind === 'grocery_store' || kind === 'essential_store' || kind === 'gas_station') {
    ctx.registerLoot(createWorldLootItem({ kind: 'ration', x: (x0 + 5.5) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 1.2) * VOXEL_SIZE, yaw: 0.6, label: 'Canned Chili Ration' }));
    ctx.registerLoot(createWorldLootItem({ kind: 'drink', x: (x1 - 5.2) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 0.8) * VOXEL_SIZE, yaw: -0.5, label: 'Bottled Drinking Water' }));
    if (bHash(1) > 0.35) ctx.registerLoot(createWorldLootItem({ kind: 'cookware', cookwareId: 'canteen', x: (x0 + 4.8) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ - 1.4) * VOXEL_SIZE, yaw: 0.9, label: 'Field Canteen' }));
  } else if (kind === 'hardware_store' || kind === 'auto_garage') {
    ctx.registerLoot(createWorldLootItem({ kind: 'melee', meleeId: bHash(2) > 0.5 ? 'crowbar' : 'fire_axe', x: (x0 + 5.2) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 1.1) * VOXEL_SIZE, yaw: 0.3, label: bHash(2) > 0.5 ? 'Forged Pry Crowbar' : 'Heavy Fire Axe' }));
    ctx.registerLoot(createWorldLootItem({ kind: 'material', x: (x1 - 4.8) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 1.4) * VOXEL_SIZE, yaw: 1.2, label: 'Salvaged Scrap Steel', expansionItemId: 'item_scrap_steel', expansionQty: 3 }));
    ctx.registerLoot(createWorldLootItem({ kind: 'light', x: (x0 + 6.2) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ - 1.0) * VOXEL_SIZE, yaw: -0.7, label: 'Heavy Work Flashlight' }));
  } else {
    ctx.registerLoot(createWorldLootItem({ kind: 'bandage', x: (x0 + 5.2) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: midZ * VOXEL_SIZE, yaw: 0.2, label: 'Gauze Bandage' }));
    ctx.registerLoot(createWorldLootItem({ kind: 'ration', x: (x1 - 5.2) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 1.0) * VOXEL_SIZE, yaw: -0.4, label: 'Emergency Ration Pack' }));
  }

  // Crisp low-res pixel storefront sign mounted cleanly above doorway
  const signMetaMap: Partial<Record<ExpandedTownBuildingKind, string>> = {
    gun_tackle: 'GUNS',
    medical_center: 'MED',
    hardware_store: 'GEAR',
    grocery_store: 'GROC',
    essential_store: 'ESS',
    diner: 'DINER',
    gas_station: 'FUEL',
    police_station: 'PD',
    fire_station: 'FIRE',
    motel: 'MOTEL',
    auto_garage: 'AUTO',
  };
  const signText = signMetaMap[kind];
  if (signText) {
    ctx.registerProp(
      makeProp(
        'street_sign',
        (doorX + 0.5) * VOXEL_SIZE,
        (y0 + 5.15) * VOXEL_SIZE,
        (doorZ + outDir * 0.58) * VOXEL_SIZE,
        doorFaceSouth ? 0 : Math.PI,
        signText,
        `SHOP_${signText}`,
      ),
    );
  }

  // Abandoned town dressing: nailed wooden plank barricades over doors/windows + slumped corpses & skeletons!
  if (isAbandoned) {
    barricadeBuildingExterior(
      ctx,
      { ...slot, doorFacing: doorFaceSouth ? 'south' : 'north', doorX, doorZ },
      y0,
      [BLOCK_IDS.GLASS_CLEAR, BLOCK_IDS.GLASS_SAGE, BLOCK_IDS.GLASS_COBALT, BLOCK_IDS.GLASS_SMOKED, BLOCK_IDS.GLASS_AMBER, theme.glass],
    );
    // Slumped/sitting corpse or skeleton inside or leaning against outer wall
    const poseRoll = bHash(13);
    const bodyKind = poseRoll > 0.72 ? 'skeleton' : poseRoll > 0.36 ? 'corpse_survivor' : 'corpse_worker';
    const poseMeta = bHash(14) > 0.45 ? 'sitting_wall' : 'slumped_wall';
    ctx.registerProp(
      makeProp(
        bodyKind,
        (x0 + 2.2) * VOXEL_SIZE,
        y0 * VOXEL_SIZE,
        (backZ + inDir * 1.45) * VOXEL_SIZE,
        doorFaceSouth ? 0 : Math.PI,
        undefined,
        poseMeta,
      ),
    );
    if (bHash(15) > 0.45) {
      ctx.registerProp(
        makeProp(
          'corpse_survivor',
          (x1 - 2.0) * VOXEL_SIZE,
          y0 * VOXEL_SIZE,
          (doorZ + outDir * 1.55) * VOXEL_SIZE,
          doorFaceSouth ? 0 : Math.PI,
          undefined,
          bHash(16) > 0.5 ? 'slumped_wall' : 'bloody',
        ),
      );
    }
  }

  if (bHash(7) > 0.62) {
    const isBag = bHash(8) > 0.5;
    const bagVar = isBag
      ? ['woodland_camo', 'od_green', 'black_tac', 'crimson_gym', 'desert_tan'][Math.floor(bHash(9) * 5) % 5]
      : ['woodland_camo', 'flannel_red', 'coyote_tac', 'navy_hike', 'orange_rescue'][Math.floor(bHash(9) * 5) % 5];
    ctx.registerContainer(
      makeContainer(
        isBag ? 'duffle_bag' : 'backpack_loot',
        isBag ? 'Abandoned Duffle Bag' : 'Stashed Daypack',
        (x0 + 1.4) * VOXEL_SIZE,
        y0 * VOXEL_SIZE,
        (doorZ + outDir * 1.8) * VOXEL_SIZE,
        bHash(10) * 3.14,
        'civilian',
        true,
        bagVar,
      ),
    );
  }

  clearDoorApproach(world, doorX, y0, doorZ, 0, outDir, 2, 5, BLOCK_IDS.POURED_CONCRETE);
}

/**
 * Stamps the physical climbable foundation footings, central riser collar, and vertical ladder
 * column connecting the ground directly up to the dynamic Water Tower catwalk deck.
 */
export function stampTownWaterTower(
  ctx: StructureContext,
  wtVx: number,
  wtVz: number,
  townY: number,
  townName: string,
  texSeed: number,
): void {
  const { world } = ctx;
  const wx = (wtVx + 0.5) * VOXEL_SIZE;
  const wy = townY * VOXEL_SIZE;
  const wz = (wtVz + 0.5) * VOXEL_SIZE;

  // Gravel/concrete utility pad under the water tower
  for (let dx = -6; dx <= 6; dx++) {
    for (let dz = -6; dz <= 6; dz++) {
      if (dx * dx + dz * dz <= 42) {
        world.setBlock(wtVx + dx, townY - 1, wtVz + dz, BLOCK_IDS.CREEK_GRAVEL, false);
      }
    }
  }

  // 4 concrete/steel corner pier bases built from real water tower strut blocks
  const spreadVx = Math.round((WATER_TOWER_DIMS.legBaseSpreadM * Math.SQRT1_2) / VOXEL_SIZE);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = wtVx + sx * spreadVx;
    const pz = wtVz + sz * spreadVx;
    world.setBlock(px, townY - 1, pz, BLOCK_IDS.POURED_CONCRETE, false);
    world.setBlock(px, townY, pz, BLOCK_IDS.WATER_TOWER_STRUT, false);
    world.setBlock(px, townY + 1, pz, BLOCK_IDS.WATER_TOWER_STRUT, false);
  }

  // Concrete pier bases & central riser base pad (ladder is integrated directly into the voxel tower model!)
  world.setBlock(wtVx, townY - 1, wtVz, BLOCK_IDS.POURED_CONCRETE, false);
  world.setBlock(wtVx, townY, wtVz, BLOCK_IDS.WATER_TOWER_PIPE, false);
  world.setBlock(wtVx, townY + 1, wtVz, BLOCK_IDS.WATER_TOWER_PIPE, false);

  // Register dynamic 3D voxel water tower visual prop with town name & material seed
  ctx.registerProp(
    makeProp(
      'water_tower',
      wx,
      wy,
      wz,
      0,
      townName.replace(/\s+Town$/i, ''),
      String(texSeed),
    ),
  );
}

/**
 * Stamps an expanded procedural American town with:
 * - Turning asphalt roads, T-junctions, L-bends & occasional dead-end cul-de-sacs
 * - Dedicated Police Station, Medical Center, Grocery Store, Essential Store + extra commercial & residential buildings
 * - Abandoned town variants with plank barricades, slumped/sitting corpses, blood decals, skeletons, rusted & charred cars
 * - Dynamic climbable Water Tower bearing the town's procedurally scaled name
 */
export function stampProceduralTown(
  ctx: StructureContext,
  cx: number,
  cz: number,
  title: string,
  biome: string,
  townY: number,
  forceAbandoned?: boolean,
): void {
  const { world } = ctx;
  const theme = getRegionalTheme(biome);
  const tSeed = ctx.seed + cx * 43 + cz * 59;
  const groundBlock = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : theme.groundFallback;

  // Smooth wide quintic terrain ramp (apron = 18 half-voxels!) blending surrounding hills naturally into the town pad
  ctx.levelPad(
    cx - TOWN_HALF_SPAN_X,
    cz - TOWN_HALF_SPAN_Z,
    cx + TOWN_HALF_SPAN_X,
    cz + TOWN_HALF_SPAN_Z,
    townY,
    24,
    groundBlock,
    18,
  );

  const plan = generateProceduralTownPlan(cx, cz, ctx.seed, title, townY, forceAbandoned);

  // 1) Stamp procedural road segments (sidewalks first, then asphalt & dashed centerlines so intersections blend cleanly!)
  for (const seg of plan.roads) {
    const xMin = Math.min(seg.x0, seg.x1);
    const xMax = Math.max(seg.x0, seg.x1);
    const zMin = Math.min(seg.z0, seg.z1);
    const zMax = Math.max(seg.z0, seg.z1);
    const sw = seg.halfW + 2;
    for (let x = xMin - sw; x <= xMax + sw; x++) {
      for (let z = zMin - sw; z <= zMax + sw; z++) {
        world.setBlock(x, townY - 1, z, BLOCK_IDS.POURED_CONCRETE, false);
      }
    }
    if (seg.isCulDeSac) {
      const r = seg.halfW + 3;
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        for (let dz = -r - 1; dz <= r + 1; dz++) {
          if (dx * dx + dz * dz <= (r + 1) * (r + 1)) {
            world.setBlock(seg.x1 + dx, townY - 1, seg.z1 + dz, BLOCK_IDS.POURED_CONCRETE, false);
          }
        }
      }
    }
  }

  for (const seg of plan.roads) {
    const isHoriz = Math.abs(seg.x1 - seg.x0) >= Math.abs(seg.z1 - seg.z0);
    const xMin = Math.min(seg.x0, seg.x1);
    const xMax = Math.max(seg.x0, seg.x1);
    const zMin = Math.min(seg.z0, seg.z1);
    const zMax = Math.max(seg.z0, seg.z1);
    for (let x = xMin - seg.halfW; x <= xMax + seg.halfW; x++) {
      for (let z = zMin - seg.halfW; z <= zMax + seg.halfW; z++) {
        const onCenter = isHoriz
          ? z === seg.z0 && Math.abs(x) % 8 < 3
          : x === seg.x0 && Math.abs(z) % 8 < 3;
        const block = onCenter && seg.isMain
          ? BLOCK_IDS.POURED_CONCRETE
          : (x + z) % 7 === 0
            ? BLOCK_IDS.CRACKED_ASPHALT
            : BLOCK_IDS.ASPHALT_HIGHWAY;
        world.setBlock(x, townY - 1, z, block, false);
      }
    }
    if (seg.isCulDeSac) {
      const r = seg.halfW + 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (dx * dx + dz * dz <= r * r) {
            const isIsland = dx * dx + dz * dz <= 4;
            world.setBlock(
              seg.x1 + dx,
              townY - 1,
              seg.z1 + dz,
              isIsland ? groundBlock : BLOCK_IDS.ASPHALT_HIGHWAY,
              false,
            );
          }
        }
      }
    }
  }

  // 2) Stamp all civic, commercial & residential buildings cleanly onto their validated road-side lots
  for (let i = 0; i < plan.buildings.length; i++) {
    const slot = plan.buildings[i];
    if (slot.kind === 'residential_house') {
      stampProceduralHouse(
        ctx,
        slot.x0,
        slot.z0,
        townY,
        Math.abs(cx + cz) + i * 7,
        biome,
        undefined,
        groundBlock,
        plan.isAbandoned,
      );
    } else if (slot.kind === 'backyard_shed') {
      stampBackyardShed(world, slot.x0 + 1, slot.z0 + 1, townY, ctx, false, groundBlock);
    } else {
      stampTownBuilding(ctx, slot, townY, theme, plan.isAbandoned);
    }
  }

  // 3) Stamp dynamic climbable Water Tower near the town edge bearing the town name
  stampTownWaterTower(ctx, plan.waterTower.vx, plan.waterTower.vz, townY, title, Math.abs(tSeed));

  // 4) Warm night-active streetlights along main road sidewalks (clear of building doorways!)
  const mainSeg = plan.roads[0];
  if (mainSeg) {
    const lxMin = Math.min(mainSeg.x0, mainSeg.x1) + 4;
    const lxMax = Math.max(mainSeg.x0, mainSeg.x1) - 4;
    let toggle = true;
    for (let lx = lxMin; lx <= lxMax; lx += 22) {
      const lz = toggle ? mainSeg.z0 - mainSeg.halfW - 0.6 : mainSeg.z0 + mainSeg.halfW + 0.6;
      const yaw = toggle ? -Math.PI * 0.5 : Math.PI * 0.5;
      ctx.registerProp(makeProp('street_lamp', lx * VOXEL_SIZE, townY * VOXEL_SIZE, lz * VOXEL_SIZE, yaw, undefined, plan.isAbandoned ? 'abandoned_town' : 'npc_town'));
      toggle = !toggle;
    }
    ctx.registerProp(makeProp('street_sign', (lxMin - 2) * VOXEL_SIZE, townY * VOXEL_SIZE, (mainSeg.z0 + mainSeg.halfW + 1) * VOXEL_SIZE, 0, title.split(' ')[0].toUpperCase()));
  }

  // 5) Street-aligned vehicles (verified zero building/curb/vehicle overlap, rusted & exploded charred wrecks in abandoned towns!)
  for (const veh of plan.vehicles) {
    const meta = veh.charred ? 'charred' : veh.rusted ? 'rusted' : undefined;
    const label = veh.charred
      ? 'Charred Wrecked Vehicle'
      : veh.rusted
        ? 'Rusted Abandoned Vehicle'
        : 'Parked Town Vehicle';
    ctx.registerProp(
      makeProp(veh.kind, (veh.vx + 0.5) * VOXEL_SIZE, townY * VOXEL_SIZE, (veh.vz + 0.5) * VOXEL_SIZE, veh.yaw, label, meta),
    );
  }

  // 6) Abandoned town street gore: corpses, slumped bodies, skeletons & barricades at dead ends
  if (plan.isAbandoned) {
    for (let i = 0; i < plan.roads.length; i++) {
      const seg = plan.roads[i];
      const mx = (seg.x0 + seg.x1) * 0.5;
      const mz = (seg.z0 + seg.z1) * 0.5;
      const bRoll = detHash(mx, mz, tSeed + 409 + i * 13);
      ctx.registerProp(
        makeProp(
          bRoll > 0.7 ? 'skeleton' : bRoll > 0.35 ? 'corpse_survivor' : 'corpse_worker',
          (mx + (bRoll - 0.5) * 3) * VOXEL_SIZE,
          townY * VOXEL_SIZE,
          (mz + (seg.halfW - 1.5)) * VOXEL_SIZE,
          bRoll * Math.PI * 2,
          undefined,
          'bloody',
        ),
      );
      if (seg.isDeadEnd) {
        world.setBlock(seg.x1 - 2, townY, seg.z1, BLOCK_IDS.SANDBAG_BARRICADE, false);
        world.setBlock(seg.x1 - 1, townY, seg.z1, BLOCK_IDS.SANDBAG_BARRICADE, false);
        world.setBlock(seg.x1 + 2, townY, seg.z1, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
      }
    }
  } else if (mainSeg) {
    // Lived-in town perimeter sandbag checkpoint at west entrance
    const wx = Math.min(mainSeg.x0, mainSeg.x1) + 2;
    world.setBlock(wx, townY, mainSeg.z0 - 2, BLOCK_IDS.SANDBAG_BARRICADE, false);
    world.setBlock(wx, townY, mainSeg.z0 - 1, BLOCK_IDS.SANDBAG_BARRICADE, false);
  }

  ctx.registerTownMetadata?.(plan);

  ctx.registerPoi({
    name: plan.isAbandoned ? `${title} (Abandoned)` : title,
    x: cx * VOXEL_SIZE,
    y: townY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: `${plan.isAbandoned ? 'Abandoned' : 'Lived-In'} Town (${plan.layoutStyle.replace(/_/g, ' ')}) — Police, Medical, Grocery, Essentials & Water Tower`,
    kind: 'town',
  });
}
