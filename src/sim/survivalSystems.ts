/**
 * Additive Field Survival Systems:
 * - Wood seasoning (green damp sticks -> seasoned dry wood near hearths or indoors)
 * - Hearth & wood-fired oven thermal state machine (unlit / heat_up / active_cook / ember_cooldown)
 * - Lit-only pooled chimney smoke gating (distance & fuel-adjusted density)
 * - Food cooking progression (raw -> warming -> cooked -> charred) & ambient spoilage
 * - Composite 0.5 m³ wall acoustics, rain runoff capture, tripwire alarms & punji stake hits
 */

import { getBlockCatalogItem, getBlockTrait } from './catalog';
import { VOXEL_SIZE } from './voxelWorld';

export type WoodCondition = 'green' | 'seasoned';
export type FoodCookState = 'raw' | 'warming' | 'cooked' | 'charred';
export type HearthKind = 'campfire' | 'wood_oven';
export type HearthPhase = 'unlit' | 'heat_up' | 'active_cook' | 'ember_cooldown';

export interface HearthRecord {
  id: string;
  kind: HearthKind;
  x: number;
  y: number;
  z: number;
  chimneyTopY?: number;
  phase: HearthPhase;
  fuelKind: WoodCondition;
  fuelRemainingSec: number;
  tempC: number;
  heatRatio: number; // 0..1
  smokeOpacity: number; // 0..1 (darker/thicker for green wood, paler/thinner for seasoned)
  scentRadiusM: number;
  sheltered: boolean;
}

export interface FoodItemMeta {
  cookState?: FoodCookState;
  cookProgress?: number; // 0..1 (0.25 warming, 0.65 cooked, >=1.0 charred)
  freshness?: number; // 0..1 (0 = spoiled)
  isHot?: boolean;
}

export interface TripwireAlarm {
  id: string;
  x: number;
  y: number;
  z: number;
  radiusM: number;
  armed: boolean;
  lastTriggeredSec: number;
}

/**
 * Advances a hearth/oven by a throttled step (recommended 0.5s - 2.0s).
 * Indoor wood-fired ovens burn hotter, stay rain-proof, and cool slower than open campfires.
 */
export function stepHearth(h: HearthRecord, dtSec: number, rainIntensity = 0): void {
  const isOven = h.kind === 'wood_oven';
  const rainPenalty = isOven || h.sheltered ? 1.0 : 1.0 + Math.max(0, rainIntensity) * 1.4;
  const fuelEfficiency = h.fuelKind === 'seasoned' ? 1.35 : 0.85;
  const targetMaxTemp = isOven ? (h.fuelKind === 'seasoned' ? 285 : 230) : h.fuelKind === 'seasoned' ? 210 : 165;

  if (h.fuelRemainingSec > 0) {
    h.fuelRemainingSec = Math.max(0, h.fuelRemainingSec - (dtSec * rainPenalty) / fuelEfficiency);
    h.tempC += (targetMaxTemp - h.tempC) * Math.min(1, dtSec * (isOven ? 0.16 : 0.11));
    h.heatRatio = Math.max(0, Math.min(1, (h.tempC - 20) / 260));
    h.phase = h.heatRatio >= 0.48 ? 'active_cook' : 'heat_up';
    h.smokeOpacity = h.fuelKind === 'green' ? 0.58 : 0.22;
    h.scentRadiusM = isOven ? 14 : 28;
  } else if (h.tempC > 42) {
    const coolRate = isOven ? 0.045 : 0.095;
    h.tempC += (20 - h.tempC) * Math.min(1, dtSec * coolRate);
    h.heatRatio = Math.max(0, Math.min(1, (h.tempC - 20) / 260));
    h.phase = 'ember_cooldown';
    h.smokeOpacity = h.tempC > 95 ? 0.12 : 0;
    h.scentRadiusM = 6;
  } else {
    h.tempC = 20;
    h.heatRatio = 0;
    h.phase = 'unlit';
    h.smokeOpacity = 0;
    h.scentRadiusM = 0;
  }
}

/**
 * Chimney smoke emits ONLY while actively lit/hot AND within player culling range.
 */
export function shouldEmitChimneySmoke(
  h: HearthRecord,
  playerX: number,
  playerZ: number,
  maxDistM = 64,
): boolean {
  if (h.smokeOpacity <= 0.01) return false;
  if (h.phase === 'unlit') return false;
  if (h.phase === 'ember_cooldown' && h.tempC <= 95) return false;
  const dx = h.x - playerX;
  const dz = h.z - playerZ;
  return dx * dx + dz * dz <= maxDistM * maxDistM;
}

/**
 * Advances drying progress for green sticks/wood near a lit hearth or indoors.
 * Returns how many green units completed seasoning into dry firewood.
 */
export function stepWoodSeasoning(
  greenCount: number,
  accumProgress: number,
  dtSec: number,
  nearLitHearth: boolean,
  underRoof: boolean,
): { seasonedNow: number; nextProgress: number } {
  if (greenCount <= 0 || (!nearLitHearth && !underRoof)) {
    return { seasonedNow: 0, nextProgress: accumProgress };
  }
  const ratePerSec = nearLitHearth ? 0.055 : 0.008;
  let prog = accumProgress + ratePerSec * dtSec;
  let seasonedNow = 0;
  while (prog >= 1.0 && seasonedNow < greenCount) {
    prog -= 1.0;
    seasonedNow += 1;
  }
  return { seasonedNow, nextProgress: prog };
}

/**
 * Updates cook state and ambient freshness/spoilage on a cookable food entry.
 */
export function stepFoodCookingAndSpoilage(
  meta: FoodItemMeta,
  dtSec: number,
  ambientTempC: number,
  hearthHeatRatio = 0,
  isOven = false,
): FoodItemMeta {
  let cookProgress = meta.cookProgress ?? 0;
  let freshness = meta.freshness ?? 1.0;
  const ovenMult = isOven ? 1.32 : 1.0;

  if (hearthHeatRatio > 0.25) {
    cookProgress = Math.min(1.25, cookProgress + dtSec * 0.035 * hearthHeatRatio * ovenMult);
  } else {
    // Ambient spoilage slows strongly in cold air and speeds up when warm
    const tempScale = ambientTempC <= 4 ? 0.22 : ambientTempC <= 18 ? 0.65 : 1.35;
    const cookedPreserve = meta.cookState === 'cooked' ? 0.45 : meta.cookState === 'charred' ? 0.15 : 1.0;
    freshness = Math.max(0, freshness - dtSec * 0.00055 * tempScale * cookedPreserve);
  }

  let cookState: FoodCookState = 'raw';
  if (cookProgress >= 1.0) cookState = 'charred';
  else if (cookProgress >= 0.65) cookState = 'cooked';
  else if (cookProgress >= 0.25) cookState = 'warming';

  return {
    cookState,
    cookProgress,
    freshness,
    isHot: hearthHeatRatio > 0.35 || cookState === 'warming',
  };
}

/**
 * Evaluates health, warmth, hydration, and food-poisoning effects when eating.
 */
export function evaluateFoodConsumptionEffect(meta: FoodItemMeta): {
  hpDelta: number;
  hydrationDelta: number;
  warmthDeltaC: number;
  poisoned: boolean;
} {
  const freshness = meta.freshness ?? 1.0;
  const state = meta.cookState ?? 'cooked';
  if (freshness < 0.25 || state === 'raw') {
    return {
      hpDelta: -6,
      hydrationDelta: -10,
      warmthDeltaC: 0,
      poisoned: true,
    };
  }
  if (state === 'charred') {
    return {
      hpDelta: 4,
      hydrationDelta: -4,
      warmthDeltaC: meta.isHot ? 0.5 : 0.1,
      poisoned: false,
    };
  }
  return {
    hpDelta: 18,
    hydrationDelta: 6,
    warmthDeltaC: meta.isHot ? 1.4 : 0.5,
    poisoned: false,
  };
}

/**
 * Sums sound attenuation across composite double walls using the existing 0.5 m³ block grid constant
 * and each material's acousticLossDb trait.
 */
export function computeCompositeWallAcousticLossDb(blockIds: number[]): number {
  let totalDb = 0;
  for (let i = 0; i < blockIds.length; i++) {
    const tr = getBlockTrait(blockIds[i]);
    if (!tr || !tr.isSolid) continue;
    const cat = getBlockCatalogItem(blockIds[i]);
    totalDb += (cat?.acousticLossDb ?? 0) * (VOXEL_SIZE / 0.5);
  }
  return totalDb;
}

/**
 * Computes rainwater volume captured by sloped tin runoff panels into a barrel/basin.
 */
export function computeRainRunoffFillLiters(
  slopedRoofPanels: number,
  rainIntensity: number,
  dtSec: number,
): number {
  if (slopedRoofPanels <= 0 || rainIntensity <= 0.05) return 0;
  return slopedRoofPanels * VOXEL_SIZE * 0.42 * Math.min(1, rainIntensity) * dtSec;
}

/**
 * Returns true if an entity trips an armed tin-can tripwire alarm across a 0.5 m³ doorway.
 */
export function evaluateTripwireTrigger(
  entityX: number,
  entityY: number,
  entityZ: number,
  wire: TripwireAlarm,
  nowSec: number,
): boolean {
  if (!wire.armed) return false;
  if (nowSec - wire.lastTriggeredSec < 4.0) return false;
  if (Math.abs(entityY - wire.y) > 1.2) return false;
  const dx = entityX - wire.x;
  const dz = entityZ - wire.z;
  return dx * dx + dz * dz <= wire.radiusM * wire.radiusM;
}

/**
 * Punji stake damage scaling: faster sprinting targets take higher limb/bleed damage and cripple chance.
 */
export function evaluatePunjiStakeHit(horizontalSpeedMs: number): {
  damage: number;
  bleedSeverity: number;
  crippleToCrawler: boolean;
} {
  const speedNorm = Math.max(0.4, Math.min(2.0, horizontalSpeedMs / 2.2));
  return {
    damage: Math.round(14 * speedNorm),
    bleedSeverity: Math.min(1, 0.25 * speedNorm),
    crippleToCrawler: horizontalSpeedMs >= 2.0,
  };
}

export type ToolHeadMaterial = 'river_stone' | 'flint' | 'scrap_iron' | 'steel';
export type ToolHandleMaterial = 'green_stick' | 'seasoned_pine' | 'rebar';
export type ToolBindingMaterial = 'thatch' | 'rawhide' | 'duct_tape';

export interface PrimitiveToolSpec {
  head?: ToolHeadMaterial;
  handle?: ToolHandleMaterial;
  binding?: ToolBindingMaterial;
  edgePct?: number; // 0..100
}

export function computeModularToolStats(spec: PrimitiveToolSpec): {
  damageMult: number;
  durabilityMax: number;
  staminaCostMult: number;
  harvestSpeedMult: number;
} {
  const head = spec.head ?? 'river_stone';
  const handle = spec.handle ?? 'green_stick';
  const binding = spec.binding ?? 'thatch';
  const edgeNorm = Math.max(0.25, Math.min(1.0, (spec.edgePct ?? 100) / 100));

  const headDmg = head === 'steel' ? 1.45 : head === 'scrap_iron' ? 1.25 : head === 'flint' ? 1.15 : 0.95;
  const headSpeed = head === 'steel' ? 1.35 : head === 'scrap_iron' ? 1.18 : head === 'flint' ? 1.1 : 0.9;
  const handleDur = handle === 'rebar' ? 1.5 : handle === 'seasoned_pine' ? 1.25 : 0.85;
  const bindDur = binding === 'duct_tape' ? 1.35 : binding === 'rawhide' ? 1.15 : 0.85;
  const staminaBase = handle === 'rebar' ? 1.18 : handle === 'seasoned_pine' ? 0.92 : 1.05;

  return {
    damageMult: Number((headDmg * (0.65 + 0.35 * edgeNorm)).toFixed(2)),
    durabilityMax: Math.round(80 * handleDur * bindDur),
    staminaCostMult: Number((staminaBase * (1.18 - 0.18 * edgeNorm)).toFixed(2)),
    harvestSpeedMult: Number((headSpeed * (0.7 + 0.3 * edgeNorm)).toFixed(2)),
  };
}

export function evaluateFlintKnapping(hasGloves: boolean, roll01: number): {
  flakesYielded: number;
  cutRiskTriggered: boolean;
  minorCutDamage: number;
} {
  const cut = !hasGloves && roll01 < 0.18;
  return {
    flakesYielded: roll01 > 0.65 ? 2 : 1,
    cutRiskTriggered: cut,
    minorCutDamage: cut ? 3 : 0,
  };
}

export function applyLimestoneSharpening(
  currentEdgePct: number,
  maxEdgePct = 100,
): { nextEdgePct: number; staminaCostMult: number } {
  const nextEdgePct = Math.min(maxEdgePct, Math.max(0, currentEdgePct + 32));
  const staminaCostMult = Number((1.18 - 0.18 * (nextEdgePct / 100)).toFixed(2));
  return { nextEdgePct, staminaCostMult };
}
