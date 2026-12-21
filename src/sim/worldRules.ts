/**
 * Pure simulation helpers for:
 * - Ground pickup item gravity & Minecraft-style block push-up
 * - Creative vs Survival block break drops & full ore functionality
 * - Weapon quality / rarity tiers (no gun degradation)
 * - Better Builder's Wands (1.7.10) inspired multi-mode placement coordinates
 * - Day-scaled baseline progression curve
 */

import { BLOCK_IDS } from './catalog.ts';

export const VOXEL_M = 0.5;
export const ITEM_GRAVITY_MS2 = 16.5;

export interface GroundItemBody {
  x: number;
  y: number;
  z: number;
  vy?: number;
}

/**
 * Steps vertical gravity on a ground pickup item so dropped items fall smoothly
 * onto the supporting floor (no physics tumbling). Returns true if position changed.
 */
export function stepGroundItemGravity(
  item: GroundItemBody,
  supportFloorY: number,
  dt: number,
): boolean {
  const safeDt = Math.min(0.05, Math.max(0, dt));
  const targetY = supportFloorY;
  // If buried inside a newly placed solid block, snap immediately onto top (Minecraft-style push-up)
  if (item.y < targetY - 0.02) {
    item.y = targetY;
    item.vy = 0;
    return true;
  }
  if (item.y <= targetY + 0.004) {
    const moved = item.y !== targetY || (item.vy ?? 0) !== 0;
    item.y = targetY;
    item.vy = 0;
    return moved;
  }
  const nextVy = Math.max(-18, (item.vy ?? 0) - ITEM_GRAVITY_MS2 * safeDt);
  const nextY = item.y + nextVy * safeDt;
  if (nextY <= targetY) {
    item.y = targetY;
    item.vy = 0;
  } else {
    item.y = nextY;
    item.vy = nextVy;
  }
  return true;
}

/**
 * Elevates a ground pickup item onto the top face of a voxel placed directly over/inside it.
 */
export function elevateItemAbovePlacedBlock(
  item: GroundItemBody,
  vx: number,
  vy: number,
  vz: number,
): boolean {
  const minX = vx * VOXEL_M - 0.12;
  const maxX = (vx + 1) * VOXEL_M + 0.12;
  const minZ = vz * VOXEL_M - 0.12;
  const maxZ = (vz + 1) * VOXEL_M + 0.12;
  const botY = vy * VOXEL_M - 0.05;
  const topY = (vy + 1) * VOXEL_M;
  if (
    item.x >= minX &&
    item.x <= maxX &&
    item.z >= minZ &&
    item.z <= maxZ &&
    item.y >= botY &&
    item.y < topY - 0.01
  ) {
    item.y = topY + 0.02;
    item.vy = 0;
    return true;
  }
  return false;
}

export interface OreDropSpec {
  itemId: string;
  pouchKey?: string;
  qtyMin: number;
  qtyMax: number;
  label: string;
}

const ORE_BLOCK_DROP_MAP: Record<number, OreDropSpec> = {
  [BLOCK_IDS.HEMATITE_IRON_ORE]: { itemId: 'item_raw_iron_ore', pouchKey: 'iron', qtyMin: 2, qtyMax: 3, label: 'Raw Iron Ore' },
  [BLOCK_IDS.MAGNETITE_IRON_ORE]: { itemId: 'item_raw_iron_ore', pouchKey: 'iron', qtyMin: 2, qtyMax: 4, label: 'Rich Iron Ore' },
  [BLOCK_IDS.CHALCOPYRITE_COPPER_ORE]: { itemId: 'item_raw_copper_ore', pouchKey: 'copper', qtyMin: 2, qtyMax: 4, label: 'Copper Ore' },
  [BLOCK_IDS.MALACHITE_COPPER_ORE]: { itemId: 'item_raw_copper_ore', pouchKey: 'copper', qtyMin: 2, qtyMax: 4, label: 'Malachite Copper Ore' },
  [BLOCK_IDS.CASSITERITE_TIN_ORE]: { itemId: 'item_tin_ore', pouchKey: 'tin', qtyMin: 1, qtyMax: 3, label: 'Tin Ore' },
  [BLOCK_IDS.BITUMINOUS_COAL_SEAM]: { itemId: 'item_coal', pouchKey: 'coal', qtyMin: 2, qtyMax: 4, label: 'Coal Lump' },
  [BLOCK_IDS.COAL_CLASTIC]: { itemId: 'item_coal', pouchKey: 'coal', qtyMin: 2, qtyMax: 3, label: 'Coal Lump' },
  [BLOCK_IDS.GALENA_LEAD_ORE]: { itemId: 'item_lead_ore', pouchKey: 'lead', qtyMin: 2, qtyMax: 3, label: 'Lead Ore' },
  [BLOCK_IDS.NATIVE_SULFUR_VENT]: { itemId: 'item_sulfur', pouchKey: 'sulfur', qtyMin: 2, qtyMax: 4, label: 'Native Sulfur' },
  [BLOCK_IDS.NATIVE_SILVER_VEIN]: { itemId: 'item_silver_ore', pouchKey: 'silver', qtyMin: 1, qtyMax: 2, label: 'Silver Ore' },
  [BLOCK_IDS.NATIVE_GOLD_QUARTZ]: { itemId: 'item_gold_nugget', pouchKey: 'gold', qtyMin: 1, qtyMax: 3, label: 'Quartz Gold Nugget' },
  [BLOCK_IDS.ROLL_FRONT_URANIUM_ORE]: { itemId: 'item_uranium_ore', pouchKey: 'uranium', qtyMin: 1, qtyMax: 2, label: 'Uranium Ore' },
};

export function resolveOreBlockDrop(blockId: number): OreDropSpec | null {
  return ORE_BLOCK_DROP_MAP[blockId] ?? null;
}

export function shouldBlockDropOnBreak(isCreative: boolean): boolean {
  return !isCreative;
}

/**
 * Day-scaled enemy baseline multiplier: softens early encounters and reaches
 * full baseline difficulty (1.0) on Day 7.
 */
export function getDayDifficultyScale(dayNumber: number): {
  damageMult: number;
  hpMult: number;
  aggroMult: number;
} {
  const day = Math.max(1, dayNumber);
  const t = Math.min(1, (day - 1) / 6); // Day 1 => 0, Day 7+ => 1
  return {
    damageMult: 0.62 + 0.38 * t,
    hpMult: 0.72 + 0.28 * t,
    aggroMult: 0.78 + 0.22 * t,
  };
}

// =============================================================================
// WEAPON RARITY & FOUND-QUALITY SYSTEM (NO degradation!)
// =============================================================================

export type WeaponRarityId = 'salvaged' | 'common' | 'milspec' | 'custom' | 'prototype';

export interface WeaponRarityMeta {
  id: WeaponRarityId;
  label: string;
  color: string;
  damageMult: number;
  accuracyMult: number;
  fireRateMult: number;
  weight: number;
}

export const WEAPON_RARITY_META: Record<WeaponRarityId, WeaponRarityMeta> = {
  salvaged: { id: 'salvaged', label: 'Salvaged', color: '#9c9286', damageMult: 0.9, accuracyMult: 1.14, fireRateMult: 0.94, weight: 40 },
  common: { id: 'common', label: 'Field', color: '#b5b8a8', damageMult: 1.0, accuracyMult: 1.0, fireRateMult: 1.0, weight: 32 },
  milspec: { id: 'milspec', label: 'Mil-Spec', color: '#5c9de0', damageMult: 1.1, accuracyMult: 0.88, fireRateMult: 1.04, weight: 18 },
  custom: { id: 'custom', label: 'Black-Market', color: '#c073e8', damageMult: 1.2, accuracyMult: 0.78, fireRateMult: 1.09, weight: 8 },
  prototype: { id: 'prototype', label: 'Prototype', color: '#f0b23a', damageMult: 1.32, accuracyMult: 0.7, fireRateMult: 1.14, weight: 2 },
};

export function rollWeaponRarity(
  pool: 'civilian' | 'military' | 'vault' | 'pipe' | 'raider',
  rand: () => number = Math.random,
): WeaponRarityId {
  const r = Math.max(0, Math.min(0.9999, rand()));
  if (pool === 'pipe') return r < 0.65 ? 'salvaged' : r < 0.94 ? 'common' : 'milspec';
  if (pool === 'vault') return r < 0.08 ? 'common' : r < 0.4 ? 'milspec' : r < 0.78 ? 'custom' : 'prototype';
  if (pool === 'military') return r < 0.14 ? 'salvaged' : r < 0.45 ? 'common' : r < 0.8 ? 'milspec' : r < 0.96 ? 'custom' : 'prototype';
  if (pool === 'raider') return r < 0.42 ? 'salvaged' : r < 0.82 ? 'common' : r < 0.96 ? 'milspec' : 'custom';
  return r < 0.52 ? 'salvaged' : r < 0.86 ? 'common' : r < 0.97 ? 'milspec' : 'custom';
}

export function getRarityStatMult(rarity?: WeaponRarityId): WeaponRarityMeta {
  return WEAPON_RARITY_META[rarity ?? 'common'];
}

// =============================================================================
// BETTER BUILDER'S WANDS (1.7.10) INSPIRED ALT RADIAL BUILDING MODES
// =============================================================================

export type BuildWandMode =
  | 'single'
  | 'line'
  | 'wall'
  | 'floor'
  | 'column'
  | 'wand_ext'
  | 'hollow_box'
  | 'fill_box';

export interface BuildWandModeSpec {
  id: BuildWandMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const BUILD_WAND_MODES: readonly BuildWandModeSpec[] = [
  { id: 'single', label: 'Single Block', shortLabel: 'Single', description: 'Place one block precisely.' },
  { id: 'wand_ext', label: 'Face Extend', shortLabel: 'Extend', description: 'Auto-extends matching surface like a Builder Wand.' },
  { id: 'line', label: 'Line Span', shortLabel: 'Line', description: 'Drag a straight voxel line.' },
  { id: 'wall', label: 'Vertical Wall', shortLabel: 'Wall', description: 'Drag a vertical sheet or partition wall.' },
  { id: 'floor', label: 'Flat Floor', shortLabel: 'Floor', description: 'Place a 3x3 horizontal deck plane.' },
  { id: 'column', label: 'Pillar Stack', shortLabel: 'Pillar', description: 'Raise a vertical support column (4 high).' },
  { id: 'hollow_box', label: 'Frame Box', shortLabel: 'Frame', description: 'Hollow 3x3 structural shell outline.' },
  { id: 'fill_box', label: 'Solid Cube', shortLabel: 'Cube', description: 'Fill a 2x2x2 structural block.' },
] as const;

/**
 * Computes candidate placement voxel coordinates for the active Alt radial wand mode.
 * Pure & deterministic — caller colors indices >= availableStock as RED preview!
 */
export function computeWandPreviewCoords(
  mode: BuildWandMode,
  anchor: [number, number, number],
  normal: [number, number, number],
  matchingFace?: Array<[number, number, number]>,
  maxBlocks = 64,
): Array<[number, number, number]> {
  const [ax, ay, az] = anchor;
  const [nx, ny, nz] = normal;
  const out: Array<[number, number, number]> = [];
  const push = (x: number, y: number, z: number) => {
    if (out.length < maxBlocks) out.push([x, y, z]);
  };

  if (mode === 'single' || mode === 'line') {
    push(ax, ay, az);
    return out;
  }
  if (mode === 'wand_ext') {
    if (matchingFace && matchingFace.length > 0) {
      for (const [fx, fy, fz] of matchingFace) push(fx + nx, fy + ny, fz + nz);
    } else {
      push(ax, ay, az);
    }
    return out;
  }
  if (mode === 'column') {
    for (let i = 0; i < 4; i++) push(ax, ay + i, az);
    return out;
  }
  if (mode === 'floor') {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        push(ax + dx, ay, az + dz);
      }
    }
    return out;
  }
  if (mode === 'wall') {
    const alongZ = Math.abs(nx) > 0;
    for (let h = 0; h < 3; h++) {
      for (let w = -1; w <= 1; w++) {
        push(alongZ ? ax : ax + w, ay + h, alongZ ? az + w : az);
      }
    }
    return out;
  }
  if (mode === 'hollow_box') {
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const onShell = dy === 0 || dy === 2 || dx === -1 || dx === 1 || dz === -1 || dz === 1;
          if (onShell) push(ax + dx, ay + dy, az + dz);
        }
      }
    }
    return out;
  }
  if (mode === 'fill_box') {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        for (let dz = 0; dz < 2; dz++) {
          push(ax + dx, ay + dy, az + dz);
        }
      }
    }
    return out;
  }
  // Suppress unused warning for nz
  void nz;
  push(ax, ay, az);
  return out;
}
