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
  | 'wall_drag'
  | 'floor'
  | 'floor_drag'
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
  { id: 'line', label: 'Line Span', shortLabel: 'Line', description: 'Click-drag a straight voxel line.' },
  { id: 'wall', label: 'Scaled Wall', shortLabel: 'Wall', description: 'Vertical wall panel (Scroll / [ ] scales 1–5).' },
  { id: 'wall_drag', label: 'Drag Wall', shortLabel: 'W-Drag', description: 'Drag from corner to corner for tall walls.' },
  { id: 'floor', label: 'Flat Floor', shortLabel: 'Floor', description: 'Horizontal deck plane strictly on target face.' },
  { id: 'floor_drag', label: 'Drag Floor', shortLabel: 'F-Drag', description: 'Drag across ground for custom floor slabs.' },
  { id: 'column', label: 'Pillar Stack', shortLabel: 'Pillar', description: 'Raise a vertical support column (height scales).' },
  { id: 'hollow_box', label: 'Frame Box', shortLabel: 'Frame', description: 'Hollow structural shell outline.' },
  { id: 'fill_box', label: 'Solid Cube', shortLabel: 'Cube', description: 'Fill a solid structural block volume.' },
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
  maxBlocks = 128,
  scale = 3,
  playerYaw?: number,
): Array<[number, number, number]> {
  const [ax, ay, az] = anchor;
  const [nx, ny, nz] = normal;
  const s = Math.max(1, Math.min(5, Math.round(scale)));
  const out: Array<[number, number, number]> = [];
  const push = (x: number, y: number, z: number) => {
    if (out.length < maxBlocks) out.push([x, y, z]);
  };

  if (mode === 'single' || mode === 'line' || mode === 'wall_drag' || mode === 'floor_drag') {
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
    const colH = Math.max(2, s + 1);
    for (let i = 0; i < colH; i++) push(ax, ay + i, az);
    return out;
  }
  if (mode === 'floor') {
    // Strictly flat single Y layer (never places an accidental block on top!)
    const r = Math.floor((s - 1) / 2);
    const maxOff = s % 2 === 0 ? r + 1 : r;
    for (let dx = -r; dx <= maxOff; dx++) {
      for (let dz = -r; dz <= maxOff; dz++) {
        push(ax + dx, ay, az + dz);
      }
    }
    return out;
  }
  if (mode === 'wall') {
    // On a side face, spread perpendicular to the hit normal.
    // On a ground/ceiling face (ny !== 0), spread perpendicular to the player's gaze!
    let alongZ = Math.abs(nx) > 0;
    if (nx === 0 && nz === 0 && playerYaw !== undefined) {
      const fwdX = Math.abs(Math.sin(playerYaw));
      const fwdZ = Math.abs(Math.cos(playerYaw));
      alongZ = fwdX > fwdZ;
    }
    const halfW = Math.floor((s - 1) / 2);
    const maxW = s % 2 === 0 ? halfW + 1 : halfW;
    for (let h = 0; h < s; h++) {
      for (let w = -halfW; w <= maxW; w++) {
        push(alongZ ? ax : ax + w, ay + h, alongZ ? az + w : az);
      }
    }
    return out;
  }
  if (mode === 'hollow_box') {
    // Scale 1..2 -> 3x2x3, Scale 3 -> 3x3x3 (clean doorway/room cube = 26 blocks),
    // Scale 4..5 -> 5x4x5 (full shelter shell = 82 blocks, never truncated!)
    const r = s >= 4 ? 2 : 1;
    const hMax = Math.max(2, Math.min(4, s === 1 ? 2 : s === 2 ? 2 : s === 3 ? 3 : 4));
    for (let dy = 0; dy < hMax; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          const onShell = dy === 0 || dy === hMax - 1 || dx === -r || dx === r || dz === -r || dz === r;
          if (onShell) push(ax + dx, ay + dy, az + dz);
        }
      }
    }
    return out;
  }
  if (mode === 'fill_box') {
    // Scale 1..5 -> 2x2x2 (1,2), 3x3x3 (3), 4x4x4 (4,5 = 64 blocks!)
    const dim = s <= 2 ? 2 : s === 3 ? 3 : 4;
    for (let dy = 0; dy < dim; dy++) {
      for (let dx = 0; dx < dim; dx++) {
        for (let dz = 0; dz < dim; dz++) {
          push(ax + dx, ay + dy, az + dz);
        }
      }
    }
    return out;
  }
  void ny;
  void nz;
  push(ax, ay, az);
  return out;
}
