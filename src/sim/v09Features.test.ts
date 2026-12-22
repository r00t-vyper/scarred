import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { applyInfectedBallisticHit, InfectedEntity } from './infected';
import { computeScopeSway, stepAdsSwayBlend } from './tacticsRules';
import { findFlatMovingTruckSpawn, MovingTruckSpawnWorld } from './vehicleGeometry';
import { quantizeSteppedAnimPhase, STEPPED_CHAR_FPS, STEPPED_PROP_FPS, SCRIP_PRICE_TABLE } from './voxelSystemsV09';

function makeStandingZombie(): InfectedEntity {
  return {
    id: 901,
    archetype: 'shambler',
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
  const res = applyInfectedBallisticHit(z, 'limbs', 900, 0, 1, 0, -5, 0, [z], true);

  assert.equal(z.id, originalId);
  assert.equal(res.convertedToCrawler, true);
  assert.equal(z.convertedToCrawler, true);
  assert.equal(z.archetype, 'crawler');
  assert.equal(z.alive, true);
  assert.ok(z.severedLimbs?.leftLeg || z.severedLimbs?.rightLeg);
  assert.ok(res.goreLimb === 'leftLeg' || res.goreLimb === 'rightLeg');
});

test('scope sway is NaN-safe, bounded, breath-damped, frame-rate independent, and snaps to exact zero', () => {
  // NaN / zero alpha guards
  const nanOut = computeScopeSway(Number.NaN, Number.NaN, true, 1, false);
  assert.ok(Number.isFinite(nanOut.pxX) && Number.isFinite(nanOut.pxY));
  assert.ok(Number.isFinite(nanOut.yawOffsetRad) && Number.isFinite(nanOut.pitchOffsetRad));

  const offOut = computeScopeSway(10, 2.0, true, 0, false);
  assert.equal(offOut.pxX, 0);
  assert.equal(offOut.pxY, 0);
  assert.equal(offOut.yawOffsetRad, 0);
  assert.equal(offOut.pitchOffsetRad, 0);

  // Breath hold strictly reduces sway magnitude
  const free = computeScopeSway(1.7, 1.5, true, 1, false);
  const calm = computeScopeSway(1.7, 1.5, true, 1, true);
  assert.ok(Math.hypot(calm.pxX, calm.pxY) < Math.hypot(free.pxX, free.pxY) * 0.35);

  // Frame-rate independence across 30 FPS vs 240 FPS over 0.25s
  let a30 = 0;
  for (let i = 0; i < 8; i++) a30 = stepAdsSwayBlend(a30, true, 0.25 / 8);
  let a240 = 0;
  for (let i = 0; i < 60; i++) a240 = stepAdsSwayBlend(a240, true, 0.25 / 60);
  assert.ok(Math.abs(a30 - a240) < 0.01, `FPS mismatch: a30=${a30} a240=${a240}`);

  // Exiting ADS rapidly returns to exact 0 with zero residual drift
  let exitAlpha = 1;
  for (let i = 0; i < 40; i++) exitAlpha = stepAdsSwayBlend(exitAlpha, false, 1 / 60);
  assert.equal(exitAlpha, 0);
});

test('findFlatMovingTruckSpawn enforces flat ground, rejects water/slopes/obstacles, and bounds retries', () => {
  const flatWorld: MovingTruckSpawnWorld = {
    getSupportFloorY: () => 10.0,
    getWaterDepthAt: () => 0,
    collidesBox: () => false,
  };
  const ok = findFlatMovingTruckSpawn(flatWorld, 0, 0, []);
  assert.ok(ok !== null);
  assert.equal(ok.y, 10.0);

  const slopedWorld: MovingTruckSpawnWorld = {
    getSupportFloorY: (x) => 10.0 + x * 0.4,
    getWaterDepthAt: () => 0,
    collidesBox: () => false,
  };
  assert.equal(findFlatMovingTruckSpawn(slopedWorld, 0, 0, [], { maxHeightDelta: 0.05, maxAttempts: 24 }), null);

  const waterWorld: MovingTruckSpawnWorld = {
    getSupportFloorY: () => 10.0,
    getWaterDepthAt: () => 0.8,
    collidesBox: () => false,
  };
  assert.equal(findFlatMovingTruckSpawn(waterWorld, 0, 0, [], { maxAttempts: 24 }), null);

  const blockedWorld: MovingTruckSpawnWorld = {
    getSupportFloorY: () => 10.0,
    getWaterDepthAt: () => 0,
    collidesBox: () => true,
  };
  assert.equal(findFlatMovingTruckSpawn(blockedWorld, 0, 0, [], { maxAttempts: 24 }), null);
});

test('stepped animation driver quantizes to exact 8 fps character / 6 fps prop steps', () => {
  assert.equal(quantizeSteppedAnimPhase(0.01, STEPPED_CHAR_FPS), quantizeSteppedAnimPhase(0.12, STEPPED_CHAR_FPS));
  assert.notEqual(quantizeSteppedAnimPhase(0.12, STEPPED_CHAR_FPS), quantizeSteppedAnimPhase(0.13, STEPPED_CHAR_FPS));
  assert.equal(quantizeSteppedAnimPhase(0.01, STEPPED_PROP_FPS), quantizeSteppedAnimPhase(0.16, STEPPED_PROP_FPS));
  assert.notEqual(quantizeSteppedAnimPhase(0.16, STEPPED_PROP_FPS), quantizeSteppedAnimPhase(0.17, STEPPED_PROP_FPS));
});

test('external v0.9 JSON data files match schema and reference tables', () => {
  const readJson = (name: string) => JSON.parse(fs.readFileSync(path.join('src/data', name), 'utf8'));

  const prices = readJson('prices.json');
  assert.equal(prices.walletMax, 99999);
  for (const [id, entry] of Object.entries(SCRIP_PRICE_TABLE)) {
    assert.equal(prices.items[id]?.buy, entry.buy, `buy mismatch for ${id}`);
    assert.equal(prices.items[id]?.sell, entry.sell, `sell mismatch for ${id}`);
  }

  const factions = readJson('factions.json');
  assert.equal(factions.factions.length, 6);
  const uniqueHex = new Set(factions.factions.map((f: { uniformHex: string }) => f.uniformHex));
  assert.equal(uniqueHex.size, 6);

  const barks = readJson('barks.json');
  const archetypes = ['vendor', 'guard', 'mechanic', 'farmer', 'courier', 'drunk', 'kid', 'elder', 'officer'];
  for (const arch of archetypes) {
    assert.equal(barks.archetypes[arch]?.length, 24, `expected 24 barks for ${arch}`);
  }

  const quests = readJson('quests.json');
  assert.equal(quests.mainNpcs.length, 5);
  assert.equal(quests.acts.length, 5);

  const loot = readJson('lootTables.json');
  assert.equal(loot.abandonedTowns.lootMultiplier, 2.2);
  assert.equal(loot.abandonedTowns.npcDensity, 0);
});
