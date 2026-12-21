import test from 'node:test';
import assert from 'node:assert/strict';

import { isBladedMeleeTool, resolveLiveMeleeAttack } from './meleeBridge';
import {
  createAirdropEvent,
  createDistressCacheEvent,
  resetWorldEventIds,
  stepAirdrops,
  stepDistressCaches,
} from './worldEvents';
import { generateContainerLootGrid } from './worldLoot';

test('meleeBridge scales damage and stamina with edge sharpness and flags dull blades', () => {
  assert.equal(isBladedMeleeTool('fire_axe'), true);
  assert.equal(isBladedMeleeTool('crowbar'), false);

  const sharp = resolveLiveMeleeAttack({
    toolId: 'fire_axe',
    heavyPowerSwing: false,
    edgeSharpness01: 1.0,
    durabilityPct: 100,
    targetDistanceM: 1.5,
  });
  const dull = resolveLiveMeleeAttack({
    toolId: 'fire_axe',
    heavyPowerSwing: false,
    edgeSharpness01: 0.15,
    durabilityPct: 100,
    targetDistanceM: 1.5,
  });

  assert.equal(sharp.connected, true);
  assert.equal(dull.connected, true);
  assert.equal(sharp.isDull, false);
  assert.equal(dull.isDull, true);
  assert.ok(sharp.damage > dull.damage, `sharp dmg (${sharp.damage}) should exceed dull dmg (${dull.damage})`);
  assert.ok(dull.staminaCost >= sharp.staminaCost, 'dull blade should not spend less stamina than sharp blade');
  assert.ok(sharp.edgeWear > 0, 'bladed strike should wear edge sharpness');
});

test('meleeBridge spear stops lunging targets and thrusts through window slats while blunt club is blocked', () => {
  const spearLunge = resolveLiveMeleeAttack({
    toolId: 'wooden_spear',
    heavyPowerSwing: false,
    edgeSharpness01: 0.9,
    durabilityPct: 90,
    targetDistanceM: 2.1,
    targetIsLunging: true,
  });
  assert.equal(spearLunge.connected, true);
  assert.equal(spearLunge.lungeStopped, true);
  assert.ok(spearLunge.knockbackMult >= 1.8);

  const spearSlit = resolveLiveMeleeAttack({
    toolId: 'wooden_spear',
    heavyPowerSwing: false,
    edgeSharpness01: 0.9,
    durabilityPct: 90,
    targetDistanceM: 1.8,
    throughWindowSlatBlockId: 'blk_window_barricade_slats',
  });
  assert.equal(spearSlit.blockedByWindow, false);

  const batSlit = resolveLiveMeleeAttack({
    toolId: 'spiked_bat',
    heavyPowerSwing: false,
    edgeSharpness01: 1.0,
    durabilityPct: 100,
    targetDistanceM: 1.3,
    throughWindowSlatBlockId: 'blk_window_barricade_slats',
  });
  assert.equal(batSlit.connected, false);
  assert.equal(batSlit.blockedByWindow, true);
});

test('meleeBridge heavy swings increase noise, cripple chance, and wear', () => {
  const light = resolveLiveMeleeAttack({
    toolId: 'machete',
    heavyPowerSwing: false,
    edgeSharpness01: 0.85,
    durabilityPct: 95,
    targetDistanceM: 1.4,
  });
  const heavy = resolveLiveMeleeAttack({
    toolId: 'machete',
    heavyPowerSwing: true,
    edgeSharpness01: 0.85,
    durabilityPct: 95,
    targetDistanceM: 1.4,
  });
  assert.ok(heavy.damage > light.damage);
  assert.ok(heavy.noiseDb >= light.noiseDb);
  assert.ok(heavy.durabilityWear > light.durabilityWear);
  assert.ok(heavy.edgeWear >= light.edgeWear);
  assert.ok(heavy.crippleChance >= light.crippleChance);
});

test('worldEvents steps airdrops to touchdown and emits beacon pulses', () => {
  resetWorldEventIds();
  const { drop, ping } = createAirdropEvent(120, -80, 14);
  const drops = [drop];
  const pings = [ping];

  let landedCount = 0;
  let totalSmoke = 0;
  let totalBeacons = 0;

  for (let i = 0; i < 40; i++) {
    const res = stepAirdrops(drops, pings, 1.0);
    landedCount += res.justLanded.length;
    totalSmoke += res.smokeSpawns.length;
    totalBeacons += res.beaconPulses.length;
  }

  assert.equal(landedCount, 1);
  assert.equal(drops[0].landed, true);
  assert.equal(drops[0].y, 14);
  assert.ok(totalSmoke > 0, 'airdrop should emit smoke puffs');
  assert.ok(totalBeacons > 0, 'landed airdrop should emit beacon pulses');
});

test('worldEvents steps distress caches with smoke/beeps and cleans up once looted', () => {
  resetWorldEventIds();
  const { cache } = createDistressCacheEvent(-45, 92, 8);
  const caches = [cache];

  let smokeCount = 0;
  let beepCount = 0;
  for (let i = 0; i < 12; i++) {
    const res = stepDistressCaches(caches, 1.0);
    smokeCount += res.smokeSpawns.length;
    beepCount += res.beepPulses.length;
  }
  assert.ok(smokeCount > 0, 'distress cache should emit smoke');
  assert.ok(beepCount > 0, 'distress cache should emit ELT radio beeps');

  caches[0].looted = true;
  caches[0].ageSec = 65;
  stepDistressCaches(caches, 0.5);
  assert.equal(caches.length, 0, 'looted distress cache should be removed after linger window');
});

test('worldLoot populates rich grounded airdrop_supply and distress_beacon grids', () => {
  for (const mode of ['scarce', 'balanced', 'plentiful', 'hardcore'] as const) {
    const dropGrid = generateContainerLootGrid('airdrop_supply', 4242, 16, 0.1, mode);
    const dropItems = dropGrid.filter((s) => s !== null);
    const minDrop = mode === 'hardcore' || mode === 'scarce' ? 4 : 6;
    assert.ok(dropItems.length >= minDrop, `airdrop_supply (${mode}) should contain substantial loot, got ${dropItems.length}`);
    assert.ok(dropItems.some((s) => s.category === 'weapon'), `airdrop_supply (${mode}) should include a firearm`);
    assert.ok(dropItems.some((s) => s.category === 'ammo'), `airdrop_supply (${mode}) should include matched ammo`);

    const sosGrid = generateContainerLootGrid('distress_beacon', 9191, 12, 0.05, mode);
    const sosItems = sosGrid.filter((s) => s !== null);
    const minSos = mode === 'hardcore' || mode === 'scarce' ? 3 : 5;
    assert.ok(sosItems.length >= minSos, `distress_beacon (${mode}) should contain survival supplies, got ${sosItems.length}`);
    assert.ok(
      sosItems.some((s) => s.category === 'medical' || s.category === 'food'),
      `distress_beacon (${mode}) should include medical or food supplies`,
    );
  }
});
