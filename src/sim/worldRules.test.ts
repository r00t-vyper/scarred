import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_IDS } from './catalog.ts';
import {
  BUILD_WAND_MODES,
  computeWandPreviewCoords,
  elevateItemAbovePlacedBlock,
  getDayDifficultyScale,
  getRarityStatMult,
  resolveOreBlockDrop,
  rollWeaponRarity,
  shouldBlockDropOnBreak,
  stepGroundItemGravity,
} from './worldRules.ts';

test('stepGroundItemGravity drops airborne item vertically onto floor without horizontal physics', () => {
  const item = { x: 2.5, y: 4.0, z: 3.5, vy: 0 };
  for (let i = 0; i < 60; i++) {
    stepGroundItemGravity(item, 1.0, 1 / 60);
  }
  assert.equal(item.x, 2.5);
  assert.equal(item.z, 3.5);
  assert.equal(item.y, 1.0);
  assert.equal(item.vy, 0);
});

test('stepGroundItemGravity snaps buried item straight onto top of support floor', () => {
  const item = { x: 1.2, y: 0.4, z: 1.2, vy: 0 };
  const moved = stepGroundItemGravity(item, 1.0, 1 / 60);
  assert.equal(moved, true);
  assert.equal(item.y, 1.0);
  assert.equal(item.vy, 0);
});

test('elevateItemAbovePlacedBlock elevates item inside placed voxel to top face', () => {
  const item = { x: 1.25, y: 1.05, z: 1.25, vy: 0 };
  // Voxel (2, 2, 2) spans [1.0..1.5, 1.0..1.5, 1.0..1.5] at 0.5m
  const elevated = elevateItemAbovePlacedBlock(item, 2, 2, 2);
  assert.equal(elevated, true);
  assert.ok(item.y >= 1.5, `expected item above 1.5m, got ${item.y}`);
  // Item far away is untouched
  const far = { x: 10, y: 1.05, z: 10, vy: 0 };
  assert.equal(elevateItemAbovePlacedBlock(far, 2, 2, 2), false);
});

test('resolveOreBlockDrop covers all ore blocks including legacy aliases', () => {
  const ores = [
    BLOCK_IDS.HEMATITE_IRON_ORE,
    BLOCK_IDS.MAGNETITE_IRON_ORE,
    BLOCK_IDS.CHALCOPYRITE_COPPER_ORE,
    BLOCK_IDS.MALACHITE_COPPER_ORE,
    BLOCK_IDS.CASSITERITE_TIN_ORE,
    BLOCK_IDS.BITUMINOUS_COAL_SEAM,
    BLOCK_IDS.COAL_CLASTIC,
    BLOCK_IDS.GALENA_LEAD_ORE,
    BLOCK_IDS.NATIVE_SULFUR_VENT,
    BLOCK_IDS.NATIVE_SILVER_VEIN,
    BLOCK_IDS.NATIVE_GOLD_QUARTZ,
    BLOCK_IDS.ROLL_FRONT_URANIUM_ORE,
  ];
  for (const id of ores) {
    const spec = resolveOreBlockDrop(id);
    assert.ok(spec, `Missing ore drop spec for blockId=${id}`);
    assert.ok(spec.qtyMin >= 1 && spec.qtyMax >= spec.qtyMin);
  }
  assert.equal(resolveOreBlockDrop(BLOCK_IDS.AIR), null);
});

test('shouldBlockDropOnBreak suppresses drops in Creative and allows in Survival', () => {
  assert.equal(shouldBlockDropOnBreak(true), false);
  assert.equal(shouldBlockDropOnBreak(false), true);
});

test('getDayDifficultyScale softens Day 1 and hits baseline 1.0 on Day 7', () => {
  const d1 = getDayDifficultyScale(1);
  const d4 = getDayDifficultyScale(4);
  const d7 = getDayDifficultyScale(7);
  const d20 = getDayDifficultyScale(20);
  assert.ok(d1.damageMult < 1 && d1.hpMult < 1 && d1.aggroMult < 1);
  assert.ok(d4.damageMult > d1.damageMult && d4.damageMult < 1);
  assert.equal(d7.damageMult, 1);
  assert.equal(d7.hpMult, 1);
  assert.equal(d7.aggroMult, 1);
  assert.equal(d20.damageMult, 1);
});

test('rollWeaponRarity and getRarityStatMult return valid tiers with no degradation', () => {
  const tiers = new Set<string>();
  for (let i = 0; i < 20; i++) {
    tiers.add(rollWeaponRarity('vault', () => i / 20));
  }
  assert.ok(tiers.has('prototype'));
  assert.ok(tiers.has('custom'));
  const proto = getRarityStatMult('prototype');
  const salv = getRarityStatMult('salvaged');
  assert.ok(proto.damageMult > salv.damageMult);
  assert.ok(proto.accuracyMult < salv.accuracyMult);
});

test('computeWandPreviewCoords supports all 8 Alt radial building wand modes', () => {
  assert.equal(BUILD_WAND_MODES.length, 8);
  assert.equal(computeWandPreviewCoords('single', [0, 1, 0], [0, 1, 0]).length, 1);
  assert.equal(computeWandPreviewCoords('column', [0, 1, 0], [0, 1, 0]).length, 4);
  assert.equal(computeWandPreviewCoords('floor', [0, 1, 0], [0, 1, 0]).length, 9);
  assert.equal(computeWandPreviewCoords('wall', [0, 1, 0], [0, 0, 1]).length, 9);
  assert.equal(computeWandPreviewCoords('fill_box', [0, 1, 0], [0, 1, 0]).length, 8);
  assert.equal(computeWandPreviewCoords('hollow_box', [0, 1, 0], [0, 1, 0]).length, 26);
  assert.equal(
    computeWandPreviewCoords('wand_ext', [0, 2, 0], [0, 1, 0], [[0, 1, 0], [1, 1, 0]]).length,
    2,
  );
});
