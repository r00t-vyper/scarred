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
          BLOCK_IDS.LODGEPOLE_LOG,
          BLOCK_IDS.WEATHERED_SHIPLAP,
          BLOCK_IDS.HOUSE_SIDING_SLATE,
          BLOCK_IDS.HOUSE_SIDING_CHARCOAL,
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

/** Shared helper: safely pour footing directly under a building footprint */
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
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      for (let y = Math.max(2, floorY - 4); y < floorY; y++) {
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
        world.setBlockFacing(x0 + 2, fY + s, z0 + 6 - s, 1);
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
      // Brick/stone chimney rising cleanly past roofline
      const chBlock = archetype === 'southern_raised' ? BLOCK_IDS.TOWN_BRICK_WALL : theme.wallSecondary;
      for (let cy = 0; cy <= wallH + 5; cy++) {
        world.setBlock(x1 - 1, fY + cy, z0, chBlock, false);
      }
    }

    // Covered front porch overhang for non-raised homes
    if (archetype !== 'southern_raised') {
      for (let ax = doorX - 1; ax <= doorX + 2; ax++) {
        world.setBlock(ax, fY - 1, z1 + 1, theme.foundation, false);
        world.setBlock(ax, fY + 4, z1 + 1, theme.roofFlat, false);
      }
      for (let py = 0; py <= 3; py++) {
        world.setBlock(doorX - 1, fY + py, z1 + 1, theme.trimPost, false);
        world.setBlock(doorX + 2, fY + py, z1 + 1, theme.trimPost, false);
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

  // Regional yard fence for suburban/lowcountry feel
  if (detHash(x0 + 3, z0 + 9, hSeed) > 0.35) {
    for (let fx = x0 - 2; fx <= x1 + 2; fx++) {
      if (Math.abs(fx - doorX) <= 1) continue;
      world.setBlock(fx, floorY, z1 + 4, theme.fence, false);
    }
  }

  // Interior furniture & loot (varied across 3 layouts)
  world.setBlock(x0 + 1, fY, z0 + 1, BLOCK_IDS.BOOKSHELF_CABINET, false);
  const furnPick = Math.floor(detHash(x0, z0, hSeed + 19) * 3);
  ctx.registerContainer(
    makeContainer(
      furnPick === 0 ? 'bed' : 'bedroll',
      furnPick === 0 ? 'Residential Bed' : 'Camped Floor Bedroll',
      (x1 - 2.0) * VOXEL_SIZE,
      fY * VOXEL_SIZE,
      (z0 + 2.2) * VOXEL_SIZE,
      0,
      'civilian',
      false,
    ),
  );
  ctx.registerContainer(
    makeContainer('dresser', 'Bedroom Dresser', (x1 - 1.2) * VOXEL_SIZE, fY * VOXEL_SIZE, (z1 - 1.6) * VOXEL_SIZE, -Math.PI * 0.5, 'civilian'),
  );
  ctx.registerContainer(
    makeContainer(furnPick === 2 ? 'footlocker' : 'crate', 'Home Supply Box', (x0 + 2.0) * VOXEL_SIZE, fY * VOXEL_SIZE, (z0 + 2.6) * VOXEL_SIZE, 0.2, furnPick === 1 ? 'grocery' : 'civilian'),
  );
  ctx.registerContainer(
    makeContainer('couch', 'Living Room Sofa', (x0 + 3.4) * VOXEL_SIZE, fY * VOXEL_SIZE, (z0 + 5.2) * VOXEL_SIZE, 0, 'civilian', false),
  );
  ctx.registerContainer(
    makeContainer('coffee_table', 'Coffee Table', (x0 + 3.4) * VOXEL_SIZE, fY * VOXEL_SIZE, (z0 + 6.8) * VOXEL_SIZE, 0, 'civilian', false),
  );

  // Realistic grounded household loot scattered on floors & near furniture
  const lHash = (salt: number) => detHash(x0 + salt * 7, z0 + salt * 13, hSeed);
  if (lHash(1) > 0.25) {
    ctx.registerLoot(createWorldLootItem({ kind: 'ration', x: (x0 + 3.6) * VOXEL_SIZE, y: fY * VOXEL_SIZE + 0.42, z: (z0 + 6.8) * VOXEL_SIZE, yaw: lHash(2) * Math.PI, label: 'Canned Trail Ration' }));
  }
  if (lHash(3) > 0.35) {
    ctx.registerLoot(createWorldLootItem({ kind: 'drink', x: (x0 + 2.8) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z0 + 6.2) * VOXEL_SIZE, yaw: lHash(4) * Math.PI, label: 'Purified Water Bottle' }));
  }
  if (lHash(5) > 0.42) {
    ctx.registerLoot(createWorldLootItem({ kind: 'bandage', x: (x1 - 2.6) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z0 + 3.8) * VOXEL_SIZE, yaw: lHash(6) * Math.PI, label: 'Field Gauze Bandage' }));
  }
  if (lHash(7) > 0.48) {
    ctx.registerLoot(createWorldLootItem({ kind: 'ammo', x: (x1 - 2.8) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z1 - 2.6) * VOXEL_SIZE, yaw: lHash(8) * Math.PI, label: '9mm Ammo Box (+12)', ammoKey: 'pistol9mm', ammoAmount: 12 }));
  }
  if (lHash(9) > 0.52) {
    ctx.registerLoot(createWorldLootItem({ kind: 'light', x: (x0 + 4.4) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z0 + 4.4) * VOXEL_SIZE, yaw: lHash(10) * Math.PI, label: 'D-Cell Flashlight' }));
  }
  if (lHash(11) > 0.55) {
    ctx.registerLoot(createWorldLootItem({ kind: 'cookware', cookwareId: lHash(12) > 0.5 ? 'frying_pan' : 'cooking_pot', x: (x0 + 2.4) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z1 - 2.2) * VOXEL_SIZE, yaw: lHash(13) * Math.PI, label: lHash(12) > 0.5 ? 'Cast-Iron Frying Pan' : 'Enamel Cooking Pot' }));
  }
  if (lHash(14) > 0.68) {
    ctx.registerLoot(createWorldLootItem({ kind: 'melee', meleeId: lHash(15) > 0.5 ? 'crowbar' : 'hatchet', x: (x1 - 3.6) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z1 - 1.8) * VOXEL_SIZE, yaw: lHash(16) * Math.PI, label: lHash(15) > 0.5 ? 'Forged Pry Crowbar' : 'Camp Hatchet' }));
  }
  if (lHash(17) > 0.72) {
    ctx.registerLoot(createWorldLootItem({ kind: 'material', x: (x0 + 5.2) * VOXEL_SIZE, y: fY * VOXEL_SIZE, z: (z0 + 2.2) * VOXEL_SIZE, yaw: lHash(18) * Math.PI, label: 'Salvaged Scrap Steel', expansionItemId: 'item_scrap_steel', expansionQty: 2 }));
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

  // Farmhouse stays strictly inside ranch_farm bounds [-42..30, -18..16]
  const rx0 = flipX ? cx - 32 : cx + 2;
  const rz0 = cz - 8;
  const rY = padY(rx0, rz0, rx0 + 14, rz0 + 12);
  ctx.levelPad(rx0 - 3, rz0 - 2, rx0 + 17, rz0 + 16, rY, 20, groundBlock);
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

  // Barn placed opposite farmhouse (varied red/timber/tin regional style)
  const bx0 = flipX ? cx + 4 : cx - 34;
  const bz0 = cz - 12;
  const bx1 = bx0 + 13;
  const bz1 = bz0 + 13;
  const bY = padY(bx0, bz0, bx1, bz1);
  ctx.levelPad(bx0 - 2, bz0 - 2, bx1 + 2, bz1 + 4, bY, 20, groundBlock);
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

  // Variant extras in center yard (inside ranch_farm footprint!)
  const midX = cx - 10;
  const midZ = cz - 2;
  const midY = padY(midX - 5, midZ - 5, midX + 5, midZ + 5);
  ctx.levelPad(midX - 6, midZ - 6, midX + 6, midZ + 8, midY, 18, groundBlock);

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
 * Helper: stamps one of 10 distinct American commercial/civic buildings for procedural towns!
 */
function stampTownBuilding(
  ctx: StructureContext,
  kind: TownBuildingKind,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  y0: number,
  doorFaceSouth: boolean,
  theme: RegionalTheme,
  groundBlock: number,
): void {
  const { world } = ctx;
  const doorZ = doorFaceSouth ? z1 : z0;
  const doorX = Math.floor((x0 + x1) * 0.5) - 1;
  const outDir = doorFaceSouth ? 1 : -1;

  const isConcreteFloor =
    kind === 'gas_station' ||
    kind === 'auto_garage' ||
    kind === 'fire_station' ||
    kind === 'sheriff_pd' ||
    kind === 'clinic_pharmacy';
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      world.setBlock(x, y0 - 1, z, isConcreteFloor ? BLOCK_IDS.POURED_CONCRETE : BLOCK_IDS.PINE_FLOOR_PLANK, false);
    }
  }
  clearBoxAir(ctx, x0, y0, z0, x1, y0 + 10, z1);

  const wallBlock =
    kind === 'fire_station' || kind === 'sheriff_pd'
      ? BLOCK_IDS.TOWN_BRICK_WALL
      : kind === 'auto_garage'
        ? BLOCK_IDS.CINDERBLOCK_WALL
        : kind === 'diner'
          ? BLOCK_IDS.HOUSE_SIDING_CREAM
          : kind === 'gas_station'
            ? BLOCK_IDS.HOUSE_SIDING_SLATE
            : kind === 'motel'
              ? BLOCK_IDS.HOUSE_SIDING_SAND
              : kind === 'clinic_pharmacy'
                ? BLOCK_IDS.HOUSE_SIDING_SAGE
                : kind === 'hardware_store'
                  ? BLOCK_IDS.WEATHERED_SHIPLAP
                  : theme.wallPrimary[0];

  const wallH = kind === 'fire_station' ? 6 : 5;
  for (let y = 0; y <= wallH; y++) {
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const onWall = x === x0 || x === x1 || z === z0 || z === z1;
        if (!onWall) continue;
        // Wide open bay doors for auto garage & fire station!
        if ((kind === 'auto_garage' || kind === 'fire_station') && z === doorZ && x >= x0 + 2 && x <= x0 + 6 && y <= 4) {
          continue;
        }
        if (z === doorZ && (x === doorX || x === doorX + 1) && y <= 3) continue;
        const isGlassFront =
          z === doorZ &&
          y >= 2 &&
          y <= 3 &&
          (kind === 'diner' || kind === 'gas_station' || kind === 'clinic_pharmacy' || kind === 'general_store') &&
          Math.abs(x - doorX - 0.5) >= 2.2 &&
          x > x0 + 1 &&
          x < x1 - 1;
        const isWin =
          y >= 2 && y <= 3 && z === doorZ && (x === x0 + 3 || x === x1 - 3);
        const wId = isGlassFront
          ? kind === 'clinic_pharmacy'
            ? BLOCK_IDS.GLASS_SAGE
            : kind === 'general_store'
              ? BLOCK_IDS.GLASS_COBALT
              : BLOCK_IDS.GLASS_CLEAR
          : isWin
            ? kind === 'sheriff_pd'
              ? BLOCK_IDS.GLASS_SMOKED
              : theme.glass
            : (kind === 'diner' && y <= 1)
              ? BLOCK_IDS.TOWN_BRICK_WALL
              : wallBlock;
        world.setBlock(x, y0 + y, z, wId, false);
      }
    }
  }

  // Doors
  const doorBlock = kind === 'sheriff_pd' ? BLOCK_IDS.IRON_DOOR_CLOSED : BLOCK_IDS.PINE_DOOR_PANEL;
  buildDoubleDoorZ(ctx, doorX, y0, doorZ, doorBlock, theme.trimPost);

  // Flat parapet modern roof for gas/diner/garage/fire/clinic/motel; pitched for others
  const useFlat =
    kind === 'gas_station' ||
    kind === 'diner' ||
    kind === 'auto_garage' ||
    kind === 'fire_station' ||
    kind === 'clinic_pharmacy' ||
    kind === 'motel';
  if (useFlat) {
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        world.setBlock(x, y0 + wallH + 1, z, theme.roofFlat, false);
        const onRim = x === x0 - 1 || x === x1 + 1 || z === z0 - 1 || z === z1 + 1;
        if (onRim) world.setBlock(x, y0 + wallH + 2, z, wallBlock, false);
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

  // Ceiling fluorescent lighting
  world.setBlock(doorX, y0 + wallH, Math.floor((z0 + z1) * 0.5), BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);

  // Signature exterior & interior detailing per building type
  const inZ = doorFaceSouth ? z0 + 2 : z1 - 2;
  if (kind === 'gas_station') {
    // Iconic gas station canopy overhang supported by 4 steel pillars + pump islands!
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
    ctx.registerContainer(makeContainer('grocery_shelf', 'Mart Snack Rack', (x0 + 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'grocery'));
    ctx.registerContainer(makeContainer('crate', 'Gas Station Backroom Crate', (x1 - 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'civilian'));
  } else if (kind === 'diner') {
    for (let x = x0 + 2; x <= x1 - 2; x++) {
      world.setBlock(x, y0, inZ, BLOCK_IDS.STORE_COUNTER, false);
    }
    const shelfZ = (z0 + z1) * 0.5;
    ctx.registerContainer(makeContainer('grocery_shelf', 'Diner Pantry Shelf', (x0 + 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, shelfZ * VOXEL_SIZE, 0, 'grocery'));
    ctx.registerContainer(makeContainer('couch', 'Vinyl Diner Booth', (x1 - 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, shelfZ * VOXEL_SIZE, 0, 'civilian', false));
  } else if (kind === 'motel') {
    // Covered balcony awning + room beds
    for (let x = x0; x <= x1; x++) {
      world.setBlock(x, y0 + 4, doorZ + outDir, theme.roofFlat, false);
      world.setBlock(x, y0 + 4, doorZ + outDir * 2, theme.roofFlat, false);
    }
    ctx.registerContainer(makeContainer('bed', 'Motel Room Bed', (x0 + 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'civilian', false));
    ctx.registerContainer(makeContainer('dresser', 'Motel Nightstand', (x1 - 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'civilian'));
  } else if (kind === 'auto_garage') {
    world.setBlock(x1 - 2, y0, inZ, BLOCK_IDS.SMITHING_FORGE, false);
    world.setBlock(x1 - 4, y0, inZ, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
    ctx.registerContainer(makeContainer('crate', 'Mechanic Tool Chest', (x1 - 2.5) * VOXEL_SIZE, y0 * VOXEL_SIZE, (z0 + z1) * 0.5 * VOXEL_SIZE, 0, 'military'));
  } else if (kind === 'fire_station') {
    // Iconic tall hose drying tower
    for (let hy = wallH + 1; hy <= wallH + 5; hy++) {
      for (let tx = x1 - 3; tx <= x1; tx++) {
        for (let tz = z0; tz <= z0 + 3; tz++) {
          const isShell = tx === x1 - 3 || tx === x1 || tz === z0 || tz === z0 + 3 || hy === wallH + 5;
          if (isShell) world.setBlock(tx, y0 + hy, tz, BLOCK_IDS.TOWN_BRICK_WALL, false);
        }
      }
    }
    ctx.registerContainer(makeContainer('ambulance_med', 'Firehouse EMS Cabinet', (x1 - 2.5) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'medical'));
    ctx.registerContainer(makeContainer('footlocker', 'Turnout Gear Locker', (x0 + 2.5) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'military'));
  } else if (kind === 'sheriff_pd') {
    world.setBlock(x0 + 2, y0, inZ, BLOCK_IDS.RELOADING_BENCH, false);
    ctx.registerContainer(makeContainer('gun_case', 'Sheriff Armory Case', (x1 - 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'gunshop'));
    ctx.registerLoot(createWorldLootItem({ kind: 'gun', x: (x0 + 5) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (z0 + z1) * 0.5 * VOXEL_SIZE, yaw: 0.4, label: FIREARM_DISPLAY_LABELS.wpn_9mm_pistol, weaponCode: 'wpn_9mm_pistol' }));
  } else if (kind === 'clinic_pharmacy') {
    ctx.registerContainer(makeContainer('ambulance_med', 'Pharmacy Med Cabinet', (x0 + 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'medical'));
    ctx.registerContainer(makeContainer('bed', 'Clinic Exam Bed', (x1 - 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'medical', false));
  } else if (kind === 'hardware_store') {
    world.setBlock(x0 + 2, y0, inZ, BLOCK_IDS.CARPENTRY_BENCH, false);
    ctx.registerContainer(makeContainer('crate', 'Hardware Surplus Crate', (x1 - 3) * VOXEL_SIZE, y0 * VOXEL_SIZE, inZ * VOXEL_SIZE, 0, 'civilian'));
  } else if (kind === 'gun_tackle') {
    for (let x = x0 + 2; x <= x1 - 2; x++) world.setBlock(x, y0, inZ, BLOCK_IDS.STORE_COUNTER, false);
    const aisleZ = (z0 + z1) * 0.5;
    ctx.registerContainer(makeContainer('gun_case', 'Rifle Display Case', (x0 + 4) * VOXEL_SIZE, y0 * VOXEL_SIZE, aisleZ * VOXEL_SIZE, 0, 'gunshop'));
    ctx.registerLoot(createWorldLootItem({ kind: 'gun', x: (x1 - 4) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: aisleZ * VOXEL_SIZE, yaw: 0.8, label: FIREARM_DISPLAY_LABELS.wpn_ar15_556, weaponCode: 'wpn_ar15_556' }));
  } else {
    for (let x = x0 + 2; x <= x1 - 2; x++) {
      if (Math.abs(x - doorX) > 1) world.setBlock(x, y0, inZ, BLOCK_IDS.STORE_COUNTER, false);
    }
    const aisleZ = (z0 + z1) * 0.5;
    ctx.registerContainer(makeContainer('grocery_shelf', 'General Store Shelf', (x0 + 3.5) * VOXEL_SIZE, y0 * VOXEL_SIZE, aisleZ * VOXEL_SIZE, 0, 'grocery'));
    ctx.registerContainer(makeContainer('grocery_shelf', 'Canned Goods Shelf', (x1 - 3.5) * VOXEL_SIZE, y0 * VOXEL_SIZE, aisleZ * VOXEL_SIZE, 0, 'grocery'));
  }

  // Grounded realistic loot props inside EVERY town commercial building
  const midZ = (z0 + z1) * 0.5;
  const bHash = (s: number) => detHash(x0 + s * 11, z0 + s * 17, ctx.seed + 881);
  if (kind === 'clinic_pharmacy') {
    ctx.registerLoot(createWorldLootItem({ kind: 'medkit', x: (x0 + 5.0) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: midZ * VOXEL_SIZE, yaw: 0.4, label: 'Trauma Medkit' }));
    ctx.registerLoot(createWorldLootItem({ kind: 'bandage', x: (x1 - 5.2) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 1.4) * VOXEL_SIZE, yaw: 1.1, label: 'Sterile Gauze Roll' }));
    ctx.registerLoot(createWorldLootItem({ kind: 'drink', x: (x0 + 6.4) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ - 1.2) * VOXEL_SIZE, yaw: 0.2, label: 'Purified Water Bottle' }));
  } else if (kind === 'sheriff_pd' || kind === 'gun_tackle') {
    ctx.registerLoot(createWorldLootItem({ kind: 'ammo', x: (x0 + 6.5) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ + 1.0) * VOXEL_SIZE, yaw: 0.5, label: '9mm Ammo Box (+20)', ammoKey: 'pistol9mm', ammoAmount: 20 }));
    ctx.registerLoot(createWorldLootItem({ kind: 'ammo', x: (x1 - 5.5) * VOXEL_SIZE, y: y0 * VOXEL_SIZE, z: (midZ - 1.2) * VOXEL_SIZE, yaw: -0.4, label: '12ga Buckshot Box (+8)', ammoKey: 'shotgun12ga', ammoAmount: 8 }));
  } else if (kind === 'diner' || kind === 'general_store' || kind === 'gas_station') {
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

  // Crisp low-res pixel storefront sign mounted cleanly above doorway (zero stretched high-res text!)
  const signMetaMap: Record<string, string> = {
    gun_tackle: 'GUNS',
    clinic_pharmacy: 'MED',
    hardware_store: 'GEAR',
    general_store: 'GEN',
    diner: 'DINER',
    gas_station: 'FUEL',
    sheriff_pd: 'PD',
    fire_station: 'FIRE',
  };
  const signText = signMetaMap[kind];
  if (signText) {
    ctx.registerProp(
      makeProp(
        'street_sign',
        (doorX + 0.5) * VOXEL_SIZE,
        (y0 + 3.8) * VOXEL_SIZE,
        (doorZ + outDir * 0.65) * VOXEL_SIZE,
        doorFaceSouth ? 0 : Math.PI,
        signText,
        `SHOP_${signText}`,
      ),
    );
  }
  if (bHash(7) > 0.58) {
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
        (doorZ + outDir * 1.6) * VOXEL_SIZE,
        bHash(10) * 3.14,
        'civilian',
        true,
        bagVar,
      ),
    );
  }

  clearDoorApproach(world, doorX, y0, doorZ, 0, outDir, 2, 5, BLOCK_IDS.ASPHALT_HIGHWAY);
}

/**
 * Stamps a varied procedural American town with 4 distinct street layouts and 10 building types!
 * Strictly stays inside frontier_town dry footprint [-44..44, -30..30].
 */
export function stampProceduralTown(
  ctx: StructureContext,
  cx: number,
  cz: number,
  title: string,
  biome: string,
  townY: number,
): void {
  const { world } = ctx;
  const theme = getRegionalTheme(biome);
  const tSeed = ctx.seed + cx * 43 + cz * 59;
  const groundBlock = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : theme.groundFallback;
  ctx.levelPad(cx - 40, cz - 26, cx + 40, cz + 26, townY, 20, groundBlock);

  const layouts: TownLayoutKind[] = ['main_strip', 't_junction', 'crossroads_plaza', 'l_corner_town'];
  const layout = layouts[Math.floor(detHash(cx, cz, tSeed + 13) * layouts.length) % layouts.length];

  // Asphalt main street + optional cross street
  for (let x = cx - 39; x <= cx + 39; x++) {
    for (let z = cz - 5; z <= cz + 5; z++) {
      const isLine = z === cz && (((Math.abs(x) % 8) < 3));
      world.setBlock(
        x,
        townY - 1,
        z,
        isLine ? BLOCK_IDS.POURED_CONCRETE : (x + z) % 7 === 0 ? BLOCK_IDS.CRACKED_ASPHALT : BLOCK_IDS.ASPHALT_HIGHWAY,
        false,
      );
    }
  }
  if (layout === 'crossroads_plaza' || layout === 't_junction') {
    const zMin = layout === 't_junction' ? cz : cz - 24;
    for (let z = zMin; z <= cz + 24; z++) {
      for (let x = cx - 5; x <= cx + 5; x++) {
        world.setBlock(x, townY - 1, z, BLOCK_IDS.ASPHALT_HIGHWAY, false);
      }
    }
  }
  // Concrete sidewalks framing Main Street
  for (let x = cx - 38; x <= cx + 38; x++) {
    world.setBlock(x, townY - 1, cz - 6, BLOCK_IDS.POURED_CONCRETE, false);
    world.setBlock(x, townY - 1, cz + 6, BLOCK_IDS.POURED_CONCRETE, false);
  }

  // Guarantee every procedural town has core barter shops while keeping layouts & extra buildings varied!
  const coreShops: TownBuildingKind[] = ['general_store', 'clinic_pharmacy', 'gun_tackle'];
  const extraBuildings: TownBuildingKind[] = [
    'gas_station',
    'diner',
    'motel',
    'auto_garage',
    'fire_station',
    'sheriff_pd',
    'hardware_store',
  ];
  for (let i = coreShops.length - 1; i > 0; i--) {
    const j = Math.floor(detHash(i + 3, cx + cz, tSeed + 37) * (i + 1));
    const tmp = coreShops[i];
    coreShops[i] = coreShops[j];
    coreShops[j] = tmp;
  }
  for (let i = extraBuildings.length - 1; i > 0; i--) {
    const j = Math.floor(detHash(i, cx + cz, tSeed + 71) * (i + 1));
    const tmp = extraBuildings[i];
    extraBuildings[i] = extraBuildings[j];
    extraBuildings[j] = tmp;
  }
  const roster: TownBuildingKind[] = [...coreShops, ...extraBuildings];

  // Place 4-5 distinct major buildings cleanly around the street layout (ZERO cross-street overlap!)
  if (layout === 'crossroads_plaza') {
    stampTownBuilding(ctx, roster[0], cx - 34, cz - 22, cx - 10, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[1], cx + 10, cz - 22, cx + 34, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[2], cx - 34, cz + 8, cx - 10, cz + 21, townY, false, theme, groundBlock);
    stampTownBuilding(ctx, roster[3], cx + 10, cz + 8, cx + 34, cz + 21, townY, false, theme, groundBlock);
  } else if (layout === 't_junction') {
    stampTownBuilding(ctx, roster[0], cx - 34, cz - 22, cx - 18, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[1], cx - 13, cz - 22, cx + 3, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[2], cx + 9, cz - 22, cx + 26, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[3], cx - 34, cz + 8, cx - 10, cz + 21, townY, false, theme, groundBlock);
    stampTownBuilding(ctx, roster[4], cx + 10, cz + 8, cx + 32, cz + 21, townY, false, theme, groundBlock);
  } else if (layout === 'l_corner_town') {
    stampTownBuilding(ctx, roster[0], cx - 34, cz - 22, cx - 16, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[1], cx - 10, cz - 22, cx + 8, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[2], cx + 14, cz - 22, cx + 32, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[3], cx - 22, cz + 8, cx - 2, cz + 21, townY, false, theme, groundBlock);
    stampBackyardShed(world, cx + 18, cz + 11, townY, ctx, false, groundBlock);
  } else {
    stampTownBuilding(ctx, roster[0], cx - 34, cz - 22, cx - 18, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[1], cx - 13, cz - 22, cx + 3, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[2], cx + 9, cz - 22, cx + 26, cz - 8, townY, true, theme, groundBlock);
    stampTownBuilding(ctx, roster[3], cx - 32, cz + 8, cx - 14, cz + 21, townY, false, theme, groundBlock);
    stampTownBuilding(ctx, roster[4], cx + 9, cz + 8, cx + 27, cz + 21, townY, false, theme, groundBlock);
    stampBackyardShed(world, cx + 30, cz + 11, townY, ctx, false, groundBlock);
  }

  // Street props & 6 warm night-active NPC town streetlights flanking Main Street:
  // Arm extends toward local +X, so north curb (cz - 5.4) uses -PI/2 (faces +Z road) and south curb (cz + 5.4) uses +PI/2 (faces -Z road).
  // Placed at exact sidewalk gaps clear of all building doorways & awnings!
  const lampXs: Array<[number, boolean]> =
    layout === 'crossroads_plaza'
      ? [[cx - 36, true], [cx - 8, false], [cx + 8, true], [cx + 36, false]]
      : layout === 't_junction'
        ? [[cx - 36, true], [cx - 15.5, false], [cx + 6, true], [cx + 28, false]]
        : [[cx - 36, true], [cx - 15.5, false], [cx + 6, true], [cx + 28, false], [cx - 35, false], [cx + 34, true]];
  for (const [lx, isNorth] of lampXs) {
    const lz = isNorth ? cz - 5.4 : cz + 5.4;
    const yaw = isNorth ? -Math.PI * 0.5 : Math.PI * 0.5;
    ctx.registerProp(makeProp('street_lamp', lx * VOXEL_SIZE, townY * VOXEL_SIZE, lz * VOXEL_SIZE, yaw, undefined, 'npc_town'));
  }
  ctx.registerProp(makeProp('street_sign', (cx - 37) * VOXEL_SIZE, townY * VOXEL_SIZE, (cz + 6) * VOXEL_SIZE, 0, title.split(' ')[0].toUpperCase()));

  // Procedural parked vehicles aligned PARALLEL to East-West Main Street (vehicle local +X axis!)
  const vehA = roster[0] === 'fire_station' ? 'broken_ambulance' : 'broken_pickup';
  ctx.registerProp(
    makeProp(vehA, (cx - 14) * VOXEL_SIZE, townY * VOXEL_SIZE, (cz + 2.4) * VOXEL_SIZE, 0.04, 'Parked Town Vehicle'),
  );
  ctx.registerProp(
    makeProp('broken_sedan', (cx + 16) * VOXEL_SIZE, townY * VOXEL_SIZE, (cz - 2.4) * VOXEL_SIZE, Math.PI - 0.05, 'Abandoned Sedan'),
  );

  // Roadblock sandbags at west edge
  world.setBlock(cx - 37, townY, cz - 2, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(cx - 37, townY, cz - 1, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(cx - 37, townY, cz + 2, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);

  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: townY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: `American Town (${layout.replace(/_/g, ' ')}) — ${roster.slice(0, 3).map((s) => s.replace(/_/g, ' ')).join(', ')}`,
    kind: 'town',
  });
}
