/**
 * Pure Melee Combat Bridge (Decoupled & Unit-Testable)
 *
 * Maps live equipped melee tool IDs (`MeleeWeaponId` from catalog.ts) + optional
 * inventory slot `conditionMeta` into `meleeCombat.ts` (`resolveMeleeAttack`) so:
 * - Edge sharpness (`0..1`) scales damage, bleed chance, stamina cost, and skinning speed
 * - Spear/pitchfork/polearm weapons thrust cleanly through 0.5m window barricade slats
 * - Polearms and heavy weapons stop leaping wolves/infected mid-lunge (`lungeStopped`)
 * - Dull blades wear down meaningfully per strike and reward Limestone Whetstone honing
 */

import { MELEE_WEAPONS, MeleeWeaponId } from './catalog';
import {
  canThrustThroughWindowSlat,
  getExpansionMeleeStats,
  resolveMeleeAttack,
  type MeleeAttackOutcome,
} from './meleeCombat';
import { getEdgePerformanceMults } from './survivalLoops';

const CATALOG_TO_EXPANSION_MELEE: Partial<Record<MeleeWeaponId, string>> = {
  wooden_spear: 'item_boar_spear',
  fire_axe: 'item_felling_axe',
  hatchet: 'item_stone_hatchet',
  pickaxe: 'item_pickaxe_iron',
  machete: 'item_hunting_knife',
  spiked_bat: 'item_heavy_club',
  crowbar: 'item_crowbar',
};

export interface LiveMeleeInput {
  toolId: MeleeWeaponId;
  expansionItemId?: string;
  heavyPowerSwing: boolean;
  edgeSharpness01: number;
  durabilityPct: number;
  targetDistanceM: number;
  throughWindowSlatBlockId?: string;
  targetIsLunging?: boolean;
}

export interface LiveMeleeOutcome extends MeleeAttackOutcome {
  usedExpansionStats: boolean;
  sharpnessMult: number;
  staminaMult: number;
  isBladed: boolean;
  isDull: boolean;
  knockbackMult: number;
}

export function isBladedMeleeTool(toolId: MeleeWeaponId, expansionItemId?: string): boolean {
  if (expansionItemId) {
    const st = getExpansionMeleeStats(expansionItemId);
    if (st) return st.woundProfile === 'slash' || st.woundProfile === 'pierce';
  }
  return (
    toolId === 'hatchet' ||
    toolId === 'fire_axe' ||
    toolId === 'machete' ||
    toolId === 'handsaw' ||
    toolId === 'wooden_spear'
  );
}

export function resolveLiveMeleeAttack(input: LiveMeleeInput): LiveMeleeOutcome {
  const mappedExpId = input.expansionItemId ?? CATALOG_TO_EXPANSION_MELEE[input.toolId];
  const sharpness = Math.max(0, Math.min(1, Number.isFinite(input.edgeSharpness01) ? input.edgeSharpness01 : 1));
  const durabilityPct = Math.max(0, Math.min(100, Number.isFinite(input.durabilityPct) ? input.durabilityPct : 100));
  const edge = getEdgePerformanceMults(sharpness);
  const bladed = isBladedMeleeTool(input.toolId, mappedExpId);

  if (mappedExpId && getExpansionMeleeStats(mappedExpId)) {
    const res = resolveMeleeAttack({
      itemId: mappedExpId,
      heavyPowerSwing: input.heavyPowerSwing,
      edgeSharpness01: sharpness,
      durabilityPct,
      targetDistanceM: input.targetDistanceM,
      throughWindowSlatBlockId: input.throughWindowSlatBlockId,
      targetIsLunging: input.targetIsLunging,
    });
    const damageBoost = input.heavyPowerSwing ? 1.42 : 1.36;
    const boostedDmg = res.connected ? Math.round(res.damage * damageBoost * 10) / 10 : 0;
    return {
      ...res,
      damage: boostedDmg,
      usedExpansionStats: true,
      sharpnessMult: bladed ? edge.damageMult : 1.0,
      staminaMult: bladed ? edge.staminaMult : 1.0,
      isBladed: bladed,
      isDull: bladed && sharpness < 0.35,
      knockbackMult: res.lungeStopped ? 2.25 : input.heavyPowerSwing ? 1.55 : 1.12,
    };
  }

  // Fallback for core catalog tools without an expansion registry equivalent
  const spec = MELEE_WEAPONS[input.toolId];
  const woundProfile: LiveMeleeOutcome['woundProfile'] =
    input.toolId === 'wooden_spear'
      ? 'pierce'
      : bladed
        ? 'slash'
        : 'blunt';
  const condMult = durabilityPct <= 0 ? 0.5 : 0.75 + (durabilityPct / 100) * 0.25;
  const staminaCost =
    Math.round(
      (input.heavyPowerSwing ? spec.heavyStamina : spec.lightStamina) *
        (bladed ? edge.staminaMult : 1.0) *
        10,
    ) / 10;
  const reach = spec.reachM + 0.38 + (input.heavyPowerSwing ? 0.38 : 0);

  if (input.throughWindowSlatBlockId) {
    const allowed =
      input.toolId === 'wooden_spear' ||
      (mappedExpId ? canThrustThroughWindowSlat(mappedExpId, input.throughWindowSlatBlockId) : false);
    if (!allowed) {
      return {
        connected: false,
        blockedByWindow: true,
        lungeStopped: false,
        damage: 0,
        woundProfile,
        staminaCost,
        noiseDb: 66,
        bleedChance: 0,
        crippleChance: 0,
        armorBreakPct: 0,
        maxTargets: 0,
        durabilityWear: 1.5,
        edgeWear: bladed ? 0.02 : 0,
        reason: 'Only spears and polearms can thrust through barricade slats',
        usedExpansionStats: false,
        sharpnessMult: bladed ? edge.damageMult : 1.0,
        staminaMult: bladed ? edge.staminaMult : 1.0,
        isBladed: bladed,
        isDull: bladed && sharpness < 0.35,
        knockbackMult: 0.4,
      };
    }
  }

  if (input.targetDistanceM > reach) {
    return {
      connected: false,
      blockedByWindow: false,
      lungeStopped: false,
      damage: 0,
      woundProfile,
      staminaCost,
      noiseDb: input.heavyPowerSwing ? 64 : 52,
      bleedChance: 0,
      crippleChance: 0,
      armorBreakPct: 0,
      maxTargets: input.heavyPowerSwing ? spec.maxTargets : 1,
      durabilityWear: 0.1,
      edgeWear: 0,
      reason: 'Target out of melee reach',
      usedExpansionStats: false,
      sharpnessMult: bladed ? edge.damageMult : 1.0,
      staminaMult: bladed ? edge.staminaMult : 1.0,
      isBladed: bladed,
      isDull: bladed && sharpness < 0.35,
      knockbackMult: 1.0,
    };
  }

  const baseDmg = input.heavyPowerSwing ? spec.heavyDamage : spec.lightDamage;
  const dmg = Math.round(baseDmg * (bladed ? edge.damageMult : 1.0) * condMult * 10) / 10;
  const lungeStopped = Boolean(input.targetIsLunging && (input.toolId === 'wooden_spear' || input.toolId === 'shovel'));

  return {
    connected: true,
    blockedByWindow: false,
    lungeStopped,
    damage: dmg,
    woundProfile,
    staminaCost,
    noiseDb: input.heavyPowerSwing ? 64 : 52,
    bleedChance: woundProfile === 'slash' ? (input.heavyPowerSwing ? 0.65 : 0.38) : woundProfile === 'pierce' ? 0.45 : 0.08,
    crippleChance: input.heavyPowerSwing ? 0.42 : 0.12,
    armorBreakPct: woundProfile === 'blunt' ? (input.heavyPowerSwing ? 0.38 : 0.18) : 0.08,
    maxTargets: input.heavyPowerSwing ? spec.maxTargets : 1,
    durabilityWear: input.heavyPowerSwing ? 2.2 : 0.9,
    edgeWear: bladed ? (input.heavyPowerSwing ? 0.032 : 0.014) : 0,
    usedExpansionStats: false,
    sharpnessMult: bladed ? edge.damageMult : 1.0,
    staminaMult: bladed ? edge.staminaMult : 1.0,
    isBladed: bladed,
    isDull: bladed && sharpness < 0.35,
    knockbackMult: lungeStopped ? 2.0 : input.heavyPowerSwing ? 1.4 : 1.0,
  };
}
