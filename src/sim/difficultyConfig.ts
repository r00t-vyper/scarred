/**
 * Unified Difficulty & Balance Tuning System for Scarred.
 *
 * Single source of truth for:
 * - Enemy HP & attack damage multipliers (infected, raiders, wildlife)
 * - Dynamic spawn rate multipliers (patrols, hordes, ambushes)
 * - Player weapon damage / lethality scaling
 * - Loot abundance (drop chance & quantity multipliers)
 * - Survival metabolism drain scaling
 *
 * Supports both preset modes (`scavenger` / `frontier` / `hardcore`)
 * and per-setting custom overrides in Settings -> Gameplay.
 */

import type { DifficultyMode, LootDifficultyMode } from './uiTypes';

export interface DifficultyTuning {
  enemyHealthMult: number;    // 0.40 .. 2.50
  enemyDamageMult: number;    // 0.30 .. 2.50
  spawnRateMult: number;      // 0.30 .. 2.20
  weaponDamageMult: number;   // 0.50 .. 2.00
  lootChanceMult: number;     // 0.35 .. 2.50
  lootQtyMult: number;        // 0.40 .. 2.50
  survivalDrainMult: number;  // 0.30 .. 2.00
}

export const DIFFICULTY_PRESETS: Record<DifficultyMode, DifficultyTuning> = {
  scavenger: {
    enemyHealthMult: 0.72,
    enemyDamageMult: 0.62,
    spawnRateMult: 0.72,
    weaponDamageMult: 1.20,
    lootChanceMult: 1.45,
    lootQtyMult: 1.35,
    survivalDrainMult: 0.72,
  },
  frontier: {
    enemyHealthMult: 0.95,
    enemyDamageMult: 0.90,
    spawnRateMult: 0.95,
    weaponDamageMult: 1.05,
    lootChanceMult: 1.08,
    lootQtyMult: 1.08,
    survivalDrainMult: 0.92,
  },
  hardcore: {
    enemyHealthMult: 1.35,
    enemyDamageMult: 1.48,
    spawnRateMult: 1.38,
    weaponDamageMult: 0.92,
    lootChanceMult: 0.58,
    lootQtyMult: 0.68,
    survivalDrainMult: 1.32,
  },
};

export const DIFFICULTY_LABELS: Record<DifficultyMode, { label: string; summary: string }> = {
  scavenger: {
    label: 'Scavenger',
    summary: 'Generous loot, forgiving combat, lighter survival drain.',
  },
  frontier: {
    label: 'Frontier',
    summary: 'Balanced survival pacing, fair weapon lethality, steady spawns.',
  },
  hardcore: {
    label: 'Hardcore',
    summary: 'Scarce supplies, lethal enemies, dense packs, harsher survival.',
  },
};

function clampRange(val: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function resolveDifficultyTuning(
  mode: DifficultyMode = 'frontier',
  overrides?: Partial<DifficultyTuning> | null,
): DifficultyTuning {
  const base = DIFFICULTY_PRESETS[mode] ?? DIFFICULTY_PRESETS.frontier;
  if (!overrides) return { ...base };
  return {
    enemyHealthMult: clampRange(overrides.enemyHealthMult, 0.4, 2.5, base.enemyHealthMult),
    enemyDamageMult: clampRange(overrides.enemyDamageMult, 0.3, 2.5, base.enemyDamageMult),
    spawnRateMult: clampRange(overrides.spawnRateMult, 0.3, 2.2, base.spawnRateMult),
    weaponDamageMult: clampRange(overrides.weaponDamageMult, 0.5, 2.0, base.weaponDamageMult),
    lootChanceMult: clampRange(overrides.lootChanceMult, 0.35, 2.5, base.lootChanceMult),
    lootQtyMult: clampRange(overrides.lootQtyMult, 0.4, 2.5, base.lootQtyMult),
    survivalDrainMult: clampRange(overrides.survivalDrainMult, 0.3, 2.0, base.survivalDrainMult),
  };
}

/**
 * Scales a base squad/wave spawn count smoothly with `spawnRateMult`, always keeping at least 1
 * when `baseCount > 0`.
 */
export function scaleSpawnCount(baseCount: number, spawnRateMult: number): number {
  if (baseCount <= 0) return 0;
  const safeMult = clampRange(spawnRateMult, 0.3, 2.2, 1.0);
  return Math.max(1, Math.round(baseCount * safeMult));
}

/**
 * Combines world loot scarcity setting with custom difficulty tuning multiplier.
 */
export function resolveEffectiveLootDifficultyMults(
  lootDifficulty: LootDifficultyMode = 'balanced',
  tuning?: Partial<DifficultyTuning> | null,
  combatMode: DifficultyMode = 'frontier',
): { chanceMult: number; qtyMult: number } {
  const presetChance =
    lootDifficulty === 'hardcore' ? 0.55
    : lootDifficulty === 'scarce' ? 0.75
    : lootDifficulty === 'plentiful' ? 1.48
    : 1.05;
  const presetQty =
    lootDifficulty === 'hardcore' ? 0.68
    : lootDifficulty === 'scarce' ? 0.85
    : lootDifficulty === 'plentiful' ? 1.42
    : 1.05;
  const t = resolveDifficultyTuning(combatMode, tuning);
  // Keep tuning balanced without double-punishing/double-stacking preset loot excessively
  const basePreset = DIFFICULTY_PRESETS[combatMode] ?? DIFFICULTY_PRESETS.frontier;
  const chanceDelta = t.lootChanceMult / Math.max(0.1, basePreset.lootChanceMult);
  const qtyDelta = t.lootQtyMult / Math.max(0.1, basePreset.lootQtyMult);
  return {
    chanceMult: Math.max(0.3, Math.min(2.8, presetChance * chanceDelta)),
    qtyMult: Math.max(0.35, Math.min(2.8, presetQty * qtyDelta)),
  };
}
