import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_IDS,
  getBlockTrait,
  validateMasterCatalog,
} from './catalog.ts';
import {
  BIOME_WIND_PROFILES,
  blendBiomeWindProfiles,
  getBiomeWindProfile,
  sampleWindGustEnvelope,
  type BiomeId,
} from './worldGen.ts';
import {
  NPC_DEATH_GROUND_LOOT_TTL_SEC,
  pruneExpiredNpcDeathLoot,
  spillCorpseLootToGround,
  type WorldLootItem,
} from './worldLoot.ts';
import {
  createHumanoidRagdoll,
  stepHumanoidRagdoll,
} from './ragdollPhysics.ts';

test('new 2-block-tall vegetation blocks are registered with isTallPlant', () => {
  const report = validateMasterCatalog();
  assert.ok(report.totalCount >= 2020, `Expected at least 2020 items, got ${report.totalCount}`);

  for (const id of [BLOCK_IDS.TALL_PRAIRIE_REED, BLOCK_IDS.TALL_WILD_WHEAT, BLOCK_IDS.TALL_WOODLAND_FERN]) {
    const trait = getBlockTrait(id);
    assert.ok(trait, `Missing trait for block ${id}`);
    assert.equal(trait.isTallPlant, true, `Expected isTallPlant on block ${id}`);
  }
});

test('all 12 biome wind profiles exist, gust envelope stays bounded, and blending interpolates smoothly', () => {
  const allBiomes: BiomeId[] = [
    'conifer_forest',
    'sage_plains',
    'river_meadow',
    'red_badlands',
    'alpine_ridge',
    'frontier_town',
    'scorched_timber_burn',
    'alkali_salt_flats',
    'peat_bog_mire',
    'alpine_talus_ridge',
    'ashfall_exclusion_zone',
    'flooded_quarry_flats',
  ];
  assert.equal(Object.keys(BIOME_WIND_PROFILES).length, allBiomes.length);

  for (const b of allBiomes) {
    const prof = getBiomeWindProfile(b);
    let minEnv = 1;
    let maxEnv = 0;
    for (let t = 0; t <= 120; t += 0.5) {
      const env = sampleWindGustEnvelope(t, prof);
      assert.ok(env >= 0.06 && env <= 1.0, `Out-of-range gust envelope ${env} for ${b}`);
      if (env < minEnv) minEnv = env;
      if (env > maxEnv) maxEnv = env;
    }
    assert.ok(maxEnv > minEnv + 0.15, `Gust envelope should vary between lulls and swells for ${b}`);
  }

  const a = getBiomeWindProfile('conifer_forest');
  const b = getBiomeWindProfile('alpine_ridge');
  const mid = blendBiomeWindProfiles(a, b, 0.5);
  assert.ok(
    mid.speedScale >= Math.min(a.speedScale, b.speedScale) - 1e-6 &&
      mid.speedScale <= Math.max(a.speedScale, b.speedScale) + 1e-6,
  );
  assert.ok(
    mid.waterChop >= Math.min(a.waterChop, b.waterChop) - 1e-6 &&
      mid.waterChop <= Math.max(a.waterChop, b.waterChop) + 1e-6,
  );
});

test('NPC death loot spills to ground with TTL and pruning spares normal world loot', () => {
  const existingNormal: WorldLootItem = {
    id: 999,
    kind: 'ammo',
    x: 10,
    y: 5,
    z: 10,
    yaw: 0,
    pickedUp: false,
    label: '9mm Box',
  };
  const items: WorldLootItem[] = [existingNormal];
  const created = spillCorpseLootToGround(
    [
      {
        id: 'slot_1',
        code: 'ammo_9mm',
        name: '9mm Rounds',
        category: 'ammo',
        quantity: 15,
        maxStack: 60,
        iconColor: '#c9a25e',
        iconGlyph: 'A',
        summary: 'Test ammo',
        ammoKey: 'pistol9mm',
      },
    ],
    20,
    5,
    20,
    100,
    () => 5,
  );
  items.push(...created);
  assert.equal(created.length, 1);
  assert.equal(created[0].fromNpcDeath, true);
  assert.equal(created[0].npcDropExpiresAtSec, 100 + NPC_DEATH_GROUND_LOOT_TTL_SEC);

  // Before TTL expires: both remain
  const beforePrune = pruneExpiredNpcDeathLoot(items, 100 + NPC_DEATH_GROUND_LOOT_TTL_SEC - 1);
  assert.equal(beforePrune, 0);
  assert.equal(items.length, 2);

  // After TTL expires: ONLY NPC-death drop is removed; regular world loot survives
  const afterPrune = pruneExpiredNpcDeathLoot(items, 100 + NPC_DEATH_GROUND_LOOT_TTL_SEC + 1);
  assert.equal(afterPrune, 1);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 999);
});

test('humanoid ragdoll settles with finite coordinates and respects floor collision', () => {
  const groundAt = () => 4;
  const ragdoll = createHumanoidRagdoll(
    1,
    0,
    2,
    -1,
    'torso',
    false,
    false,
    1.0,
    0,
    5,
    0,
    undefined,
    undefined,
    groundAt,
  );
  for (let i = 0; i < 90; i++) {
    stepHumanoidRagdoll(ragdoll, 1 / 60, 0, 0, 0, groundAt);
  }
  for (let i = 0; i < ragdoll.particles.length; i++) {
    const p = ragdoll.particles[i];
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), `Non-finite particle ${i}`);
    assert.ok(p.y >= 3.8, `Particle ${i} sank excessively below floor: ${p.y}`);
  }
});
