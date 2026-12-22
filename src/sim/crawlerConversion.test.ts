import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_IDS, getBlockTrait } from './catalog';
import { sealDoorTopGaps } from './doorMetrics';
import {
  type InfectedEntity,
  applyInfectedBallisticHit,
  convertInfectedToCrawler,
  isInfectedCrawling,
} from './infected';
import {
  V09_FACTIONS_CONFIG,
  V09_PRICES_CONFIG,
  V09_QUESTS_CONFIG,
  TOWN_DECAY_INDEX,
  advanceMainQuestAct,
  applySilencerToShot,
  breakdownScripNotes,
  createBoltCutterState,
  createMainQuestState,
  cutFencePanel,
  getNpcBarks,
  getStealthKillSignatureDrops,
  getTotalBarkCount,
  quantizeSteppedAnimTime,
  restoreCutPanels,
  selectNpcSimulationTier,
  serializeCutPanels,
} from './v09SpecData';
import { HalfVoxelWorld } from './voxelWorld';
import { generateContainerLootGrid } from './worldLoot';

function makeTestInfected(id: number, x: number, z: number): InfectedEntity {
  return {
    id,
    archetype: 'shambler',
    outfitId: 'red_flannel',
    x,
    y: 0,
    z,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 95,
    maxHp: 95,
    baseMaxHp: 95,
    alive: true,
    koTimer: 0,
    hitFlashTimer: 0,
    staggerTimer: 0,
    state: 'idle',
    targetX: x,
    targetZ: z,
    alertTimer: 0,
    attackWindupTimer: 0,
    attackCooldown: 0,
    breachCooldown: 0,
    stridePhase: 0,
    homeX: x,
    homeZ: z,
    wanderTimer: 0,
    groundPitch: 0,
    steerBias: 1,
    steerHoldTimer: 0,
    looted: false,
  };
}

test('shooting off a zombie leg converts the exact same entity into a living crawler', () => {
  const inf = makeTestInfected(101, 10, 10);
  assert.equal(isInfectedCrawling(inf), false);
  const origId = inf.id;
  const origArchetype = inf.archetype;

  const hit = applyInfectedBallisticHit(inf, 'limbs', 2400, 3, 0, 1, 10, 8, [inf], true, 'leftLeg');
  assert.equal(hit.convertedToCrawler, true);
  assert.equal(hit.killed, false);
  assert.equal(inf.alive, true);
  assert.equal(inf.id, origId);
  assert.equal(inf.archetype, origArchetype); // exact same model/rig
  assert.equal(isInfectedCrawling(inf), true);
  assert.equal(inf.severedLimbs?.leftLeg, true);
  assert.equal(inf.crawlerAnimState, 'crawl_hit');
  assert.ok(inf.hp >= 12);

  // Direct helper also enforces crawler conversion without changing entity identity
  const inf2 = makeTestInfected(102, 12, 12);
  convertInfectedToCrawler(inf2, 'rightLeg');
  assert.equal(inf2.severedLimbs?.rightLeg, true);
  assert.equal(inf2.isCrawler, true);
});

test('vault_locker loot is nerfed away from endgame super-weapons', () => {
  const banned = new Set(['wpn_barrett_50_amr', 'wpn_scar_h_308', 'wpn_saiga_12ga_auto', 'wpn_p90_pdw_57', 'wpn_vector_45_smg']);
  for (let seed = 1; seed <= 40; seed++) {
    const grid = generateContainerLootGrid('vault_locker', seed * 97, 12, 0, 'balanced');
    for (const slot of grid) {
      if (slot && slot.category === 'weapon' && slot.weaponCode) {
        assert.equal(banned.has(slot.weaponCode), false, `Found OP weapon ${slot.weaponCode} in nerfed vault_locker`);
      }
    }
  }
});

test('sealDoorTopGaps fills missing 1-block AIR gaps above framed doors', () => {
  const world = new HalfVoxelWorld();
  // Build a wall with a door at x=5, y=1..4 and a 1-block AIR gap at y=5 under ceiling y=6
  for (let y = 1; y <= 6; y++) {
    world.setBlock(4, y, 5, BLOCK_IDS.BARN_WOOD_WALL, false);
    world.setBlock(6, y, 5, BLOCK_IDS.BARN_WOOD_WALL, false);
  }
  for (let y = 1; y <= 4; y++) {
    world.setBlock(5, y, 5, BLOCK_IDS.PINE_DOOR_PANEL, false);
  }
  world.setBlock(5, 5, 5, BLOCK_IDS.AIR, false);
  world.setBlock(5, 6, 5, BLOCK_IDS.BARN_WOOD_WALL, false);

  const filled = sealDoorTopGaps(world, 0, 0, 0, 10, 10, 10, {
    airId: BLOCK_IDS.AIR,
    isDoor: (id) => Boolean(getBlockTrait(id)?.isDoor),
    isSolidWall: (id) => {
      const tr = getBlockTrait(id);
      return Boolean(tr && tr.isSolid && !tr.isDoor && !tr.isFoliage && !tr.isLiquid && !tr.isGlass);
    },
    defaultLintelId: BLOCK_IDS.BARN_WOOD_WALL,
    vaultLintelId: BLOCK_IDS.REINFORCED_CONCRETE,
    isVaultDoor: (id) => id === BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED || id === BLOCK_IDS.VAULT_BLAST_DOOR_OPEN,
  });

  assert.equal(filled, 1);
  assert.equal(world.getBlock(5, 5, 5), BLOCK_IDS.BARN_WOOD_WALL);
});

test('v0.9 external JSON configs and pure helpers satisfy spec contracts', () => {
  assert.equal(V09_FACTIONS_CONFIG.factions.length, 6);
  assert.equal(V09_FACTIONS_CONFIG.armbandColors.length, 12);
  assert.equal(V09_PRICES_CONFIG.items.bolt_cutters.buy, 120);
  assert.equal(V09_QUESTS_CONFIG.mainNpcs.length, 5);
  assert.equal(V09_QUESTS_CONFIG.acts.length, 5);
  assert.equal(getTotalBarkCount(), 24);
  assert.ok(getNpcBarks('vendor').length >= 3);

  assert.deepEqual(TOWN_DECAY_INDEX, { 1: 0, 2: 0.3, 3: 0.6, 4: 1 });
  assert.deepEqual(breakdownScripNotes(137), { 100: 1, 25: 1, 5: 2, 1: 2 });

  const s = applySilencerToShot(45, 40, 40);
  assert.equal(s.noiseDb, 9);
  assert.equal(s.damage, 34);
  assert.equal(s.nextDurability, 39);
  assert.ok(getStealthKillSignatureDrops('officer').includes('dispatch_badge'));

  const bc = createBoltCutterState();
  const cut = cutFencePanel(bc, 'wt_12_panel_a');
  assert.equal(cut.ok, true);
  assert.equal(cut.usesRemaining, 11);
  assert.equal(cut.noiseRadiusBlocks, 18);
  const restored = restoreCutPanels(bc.usesRemaining, serializeCutPanels(bc));
  assert.equal(restored.usesRemaining, 11);
  assert.equal(restored.cutPanels.has('wt_12_panel_a'), true);

  assert.equal(quantizeSteppedAnimTime(0.19, 'crawler'), 0.125); // 8 fps
  assert.equal(quantizeSteppedAnimTime(0.24, 'prop'), 1 / 6); // 6 fps
  assert.equal(selectNpcSimulationTier(40, 5), 'full');
  assert.equal(selectNpcSimulationTier(80, 5), 'simplified');
  assert.equal(selectNpcSimulationTier(10, 40), 'culled');

  let q = createMainQuestState();
  q = advanceMainQuestAct(q, 1);
  assert.equal(q.activeAct, 2);
  q = advanceMainQuestAct(q, 2);
  assert.equal(q.activeAct, 3);
});
