/**
 * Pure Data-Driven Simulation Helpers for v0.9 World, Economy, Stealth, NPCs, Towns, Quests,
 * and Stepped Animation Frame Quantization.
 *
 * Loads externalized JSON configs from `src/data/*.json` via static imports (zero runtime 404 fetches).
 */

import factionsJson from '../data/factions.json';
import pricesJson from '../data/prices.json';
import lootTablesJson from '../data/lootTables.json';
import barksJson from '../data/barks.json';
import questsJson from '../data/quests.json';
import { SPEC_BUSH_TYPES, SPEC_NPC_ARCHETYPES, clampScripWallet, type FactionId } from './voxelSystemsV09';

export const V09_FACTIONS_CONFIG = factionsJson;
export const V09_PRICES_CONFIG = pricesJson;
export const V09_LOOT_CONFIG = lootTablesJson;
export const V09_BARKS_CONFIG = barksJson;
export const V09_QUESTS_CONFIG = questsJson;

export type BushType = (typeof SPEC_BUSH_TYPES)[number];
export type SpecNpcArchetype = (typeof SPEC_NPC_ARCHETYPES)[number];
export type TownTier = 1 | 2 | 3 | 4;

/** Exact town decay index per tier: tier1=0, tier2=0.3, tier3=0.6, tier4=1.0 (abandoned). */
export const TOWN_DECAY_INDEX: Readonly<Record<TownTier, number>> = {
  1: 0.0,
  2: 0.3,
  3: 0.6,
  4: 1.0,
};

/** Stepped animation quantizer (strictly 8 fps characters/crawlers, 6 fps props — zero smooth tweening). */
export function quantizeSteppedAnimTime(timeSec: number, kind: 'character' | 'crawler' | 'prop'): number {
  if (!Number.isFinite(timeSec) || timeSec <= 0) return 0;
  const fps = kind === 'prop' ? 6 : 8;
  return Math.floor(timeSec * fps) / fps;
}

/** Splits a scrip amount into canonical physical notes (100, 25, 5, 1). */
export function breakdownScripNotes(amount: number): Record<100 | 25 | 5 | 1, number> {
  let rem = clampScripWallet(amount);
  const n100 = Math.floor(rem / 100);
  rem -= n100 * 100;
  const n25 = Math.floor(rem / 25);
  rem -= n25 * 25;
  const n5 = Math.floor(rem / 5);
  rem -= n5 * 5;
  return { 100: n100, 25: n25, 5: n5, 1: rem };
}

/** Applies bush traversal speed modifier and contact damage (e.g. bramble/thorn). */
export function getBushTraversalEffect(bush: BushType): { slowMult: number; contactDamage: number; drop: string } {
  const entry = V09_LOOT_CONFIG.bushes[bush];
  return entry ?? { slowMult: 1, contactDamage: 0, drop: 'fiber' };
}

/** Computes silenced weapon stats (noise -36, damage -15%, durability 40 shots). */
export function applySilencerToShot(baseNoiseDb: number, baseDamage: number, remainingDurability: number): {
  noiseDb: number;
  damage: number;
  nextDurability: number;
  active: boolean;
} {
  if (remainingDurability <= 0) {
    return { noiseDb: baseNoiseDb, damage: baseDamage, nextDurability: 0, active: false };
  }
  const s = V09_LOOT_CONFIG.silencer;
  return {
    noiseDb: Math.max(0, baseNoiseDb - s.noiseReduction),
    damage: Math.max(1, Math.round(baseDamage * (1 - s.damagePenaltyPct))),
    nextDurability: remainingDurability - 1,
    active: true,
  };
}

/** Returns deterministic signature drops for an unwitnessed assassination stealth kill. */
export function getStealthKillSignatureDrops(archetype: string): string[] {
  const table = V09_LOOT_CONFIG.stealthKillDrops as Record<string, string[]>;
  return [...(table[archetype] ?? table.default)];
}

/** Returns the NPC bark list for an archetype and total bark count across all archetypes. */
export function getNpcBarks(archetype: SpecNpcArchetype): readonly string[] {
  return V09_BARKS_CONFIG.barks[archetype] ?? [];
}

export function getTotalBarkCount(): number {
  let total = 0;
  for (const key of SPEC_NPC_ARCHETYPES) {
    total += (V09_BARKS_CONFIG.barks[key] ?? []).length;
  }
  return total;
}

export interface BoltCutterState {
  usesRemaining: number;
  cutPanels: Set<string>;
}

export function createBoltCutterState(): BoltCutterState {
  return {
    usesRemaining: V09_LOOT_CONFIG.boltCutters.uses,
    cutPanels: new Set<string>(),
  };
}

export function cutFencePanel(state: BoltCutterState, panelKey: string): {
  ok: boolean;
  noiseRadiusBlocks: number;
  usesRemaining: number;
} {
  if (state.cutPanels.has(panelKey)) {
    return { ok: true, noiseRadiusBlocks: 0, usesRemaining: state.usesRemaining };
  }
  if (state.usesRemaining <= 0) {
    return { ok: false, noiseRadiusBlocks: 0, usesRemaining: 0 };
  }
  state.usesRemaining -= 1;
  state.cutPanels.add(panelKey);
  return {
    ok: true,
    noiseRadiusBlocks: V09_LOOT_CONFIG.boltCutters.noiseRadiusBlocks,
    usesRemaining: state.usesRemaining,
  };
}

export function serializeCutPanels(state: BoltCutterState): string[] {
  return Array.from(state.cutPanels);
}

export function restoreCutPanels(usesRemaining: number, keys: readonly string[]): BoltCutterState {
  return {
    usesRemaining: Math.max(0, Math.min(V09_LOOT_CONFIG.boltCutters.uses, Math.floor(usesRemaining))),
    cutPanels: new Set(keys),
  };
}

/** Deterministic NPC LOD budget check (<=40 active NPCs, full AI within 64 blocks). */
export const MAX_ACTIVE_NPCS = 40;
export const NPC_FULL_AI_RANGE_BLOCKS = 64;

export function selectNpcSimulationTier(distBlocks: number, activeRank: number): 'full' | 'simplified' | 'culled' {
  if (activeRank >= MAX_ACTIVE_NPCS) return 'culled';
  if (distBlocks <= NPC_FULL_AI_RANGE_BLOCKS) return 'full';
  return 'simplified';
}

/** Creates a fresh 5-act quest tracker state for the 5 main NPCs. */
export interface MainQuestState {
  activeAct: number; // 1..5, 6 = completed
  completedActs: number[];
  factionRep: Record<FactionId, number>;
}

export function createMainQuestState(): MainQuestState {
  return {
    activeAct: 1,
    completedActs: [],
    factionRep: {
      town_watch: 0,
      scrappers: 0,
      marsh_union: 0,
      cinder_pact: 0,
      rail_co: 0,
      hollow: 0,
    },
  };
}

export function advanceMainQuestAct(state: MainQuestState, actCompleted: number): MainQuestState {
  if (actCompleted < 1 || actCompleted > 5 || state.completedActs.includes(actCompleted)) {
    return state;
  }
  const completedActs = [...state.completedActs, actCompleted].sort((a, b) => a - b);
  let nextAct = 6;
  for (let a = 1; a <= 5; a++) {
    if (!completedActs.includes(a)) {
      nextAct = a;
      break;
    }
  }
  return {
    ...state,
    activeAct: nextAct,
    completedActs,
  };
}
