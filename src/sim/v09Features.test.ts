import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { applyInfectedBallisticHit, InfectedEntity } from './infected';
import { computeScopeSway } from './tacticsRules';
import { SCRIP_PRICE_TABLE } from './voxelSystemsV09';

function makeStandingZombie(): InfectedEntity {
  return {
    id: 901,
    archetype: 'shambler',
    outfitId: 'red_flannel',
    x: 0,
    y: 1,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    hp: 90,
    maxHp: 90,
    baseMaxHp: 90,
    alive: true,
    koTimer: 0,
    hitFlashTimer: 0,
    staggerTimer: 0,
    stumbleTimer: 0,
    stumbleMaxTimer: 0,
    stumbleDirX: 0,
    stumbleDirZ: 0,
    stumbleZone: 'limbs',
    state: 'idle',
    attackCooldown: 0,
    attackWindupTimer: 0,
    breachCooldown: 0,
    targetX: 0,
    targetZ: 0,
    alertTimer: 0,
    stridePhase: 0,
    homeX: 0,
    homeZ: 0,
    wanderTimer: 0,
    groundPitch: 0,
    steerBias: 1,
    steerHoldTimer: 0,
    looted: false,
  };
}

test('shooting off a zombie leg converts the SAME entity into a live crawler with severed leg flag', () => {
  const z = makeStandingZombie();
  const originalId = z.id;
  const originalArch = z.archetype;
  const res = applyInfectedBallisticHit(z, 'limbs', 900, 0, 1, 0, -5, 0, [z], true, 'leftLeg');

  assert.equal(z.id, originalId);
  assert.equal(z.archetype, originalArch);
  assert.equal(res.convertedToCrawler, true);
  assert.equal(z.isCrawler, true);
  assert.equal(z.alive, true);
  assert.ok(z.severedLimbs?.leftLeg || z.severedLimbs?.rightLeg);
  assert.ok(res.goreLimb === 'leftLeg' || res.goreLimb === 'rightLeg');
});

test('scope sway is bounded, deterministic, and scales between hip/iron and zoomed optics', () => {
  const zoomed = computeScopeSway(1.7, 1.5, true);
  const iron = computeScopeSway(1.7, 1.5, false);
  assert.ok(Number.isFinite(zoomed.pxX) && Number.isFinite(zoomed.pxY));
  assert.ok(Number.isFinite(zoomed.yawOffsetRad) && Number.isFinite(zoomed.pitchOffsetRad));
  assert.ok(Math.hypot(zoomed.pxX, zoomed.pxY) > Math.hypot(iron.pxX, iron.pxY));

  const calm = computeScopeSway(1.7, 0.2, true);
  const high = computeScopeSway(1.7, 2.8, true);
  assert.ok(Math.hypot(calm.pxX, calm.pxY) < Math.hypot(high.pxX, high.pxY));

  const overClamped = computeScopeSway(1.7, 99, true);
  assert.equal(overClamped.pxX, high.pxX);
  assert.equal(overClamped.pxY, high.pxY);
});

test('external v0.9 JSON data files match schema and reference tables', () => {
  const readJson = (name: string) => JSON.parse(fs.readFileSync(path.join('src/data', name), 'utf8'));

  const prices = readJson('prices.json');
  assert.equal(prices.walletCap, 99999);
  for (const [id, entry] of Object.entries(SCRIP_PRICE_TABLE)) {
    assert.equal(prices.items[id]?.buy, entry.buy, `buy mismatch for ${id}`);
    assert.equal(prices.items[id]?.sell, entry.sell, `sell mismatch for ${id}`);
  }

  const factions = readJson('factions.json');
  assert.equal(factions.factions.length, 6);
  const uniqueHex = new Set(factions.factions.map((f: { paletteHex: string }) => f.paletteHex));
  assert.equal(uniqueHex.size, 6);

  const barks = readJson('barks.json');
  assert.ok(barks.barks && Object.keys(barks.barks).length >= 6);

  const quests = readJson('quests.json');
  assert.equal(quests.mainNpcs.length, 5);
  assert.equal(quests.acts.length, 5);

  const loot = readJson('lootTables.json');
  assert.ok(loot.trees && loot.bushes && loot.vaultLocker && loot.stealthKillDrops);
});
