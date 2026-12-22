import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIFFICULTY_PRESETS,
  resolveDifficultyTuning,
  resolveEffectiveLootDifficultyMults,
  scaleSpawnCount,
} from './difficultyConfig';

test('DIFFICULTY_PRESETS escalate smoothly from scavenger to hardcore', () => {
  const s = DIFFICULTY_PRESETS.scavenger;
  const f = DIFFICULTY_PRESETS.frontier;
  const h = DIFFICULTY_PRESETS.hardcore;

  assert.ok(s.enemyHealthMult < f.enemyHealthMult && f.enemyHealthMult < h.enemyHealthMult);
  assert.ok(s.enemyDamageMult < f.enemyDamageMult && f.enemyDamageMult < h.enemyDamageMult);
  assert.ok(s.spawnRateMult < f.spawnRateMult && f.spawnRateMult < h.spawnRateMult);
  assert.ok(s.weaponDamageMult > f.weaponDamageMult && f.weaponDamageMult > h.weaponDamageMult);
  assert.ok(s.lootChanceMult > f.lootChanceMult && f.lootChanceMult > h.lootChanceMult);
  assert.ok(s.lootQtyMult > f.lootQtyMult && f.lootQtyMult > h.lootQtyMult);
  assert.ok(s.survivalDrainMult < f.survivalDrainMult && f.survivalDrainMult < h.survivalDrainMult);
});

test('resolveDifficultyTuning merges partial overrides and clamps bounds safely', () => {
  const custom = resolveDifficultyTuning('frontier', {
    enemyDamageMult: 9.9,
    weaponDamageMult: 0.01,
    spawnRateMult: 1.5,
  });

  assert.equal(custom.enemyDamageMult, 2.5);
  assert.equal(custom.weaponDamageMult, 0.5);
  assert.equal(custom.spawnRateMult, 1.5);
  assert.equal(custom.enemyHealthMult, DIFFICULTY_PRESETS.frontier.enemyHealthMult);
});

test('scaleSpawnCount keeps at least 1 for positive bases and handles zero', () => {
  assert.equal(scaleSpawnCount(0, 1.5), 0);
  assert.equal(scaleSpawnCount(1, 0.3), 1);
  assert.equal(scaleSpawnCount(3, 1.38), 4);
  assert.equal(scaleSpawnCount(10, 0.7), 7);
});

test('resolveEffectiveLootDifficultyMults respects both world loot preset and tuning delta', () => {
  const baseBalanced = resolveEffectiveLootDifficultyMults('balanced', null, 'frontier');
  const boosted = resolveEffectiveLootDifficultyMults('balanced', { lootChanceMult: 2.0 }, 'frontier');
  const scarce = resolveEffectiveLootDifficultyMults('scarce', null, 'frontier');
  const hardcore = resolveEffectiveLootDifficultyMults('hardcore', null, 'frontier');

  assert.ok(boosted.chanceMult > baseBalanced.chanceMult);
  assert.ok(baseBalanced.chanceMult > scarce.chanceMult);
  assert.ok(scarce.chanceMult > hardcore.chanceMult);
});
