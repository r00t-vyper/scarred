import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BLOOD_DECAL_TTL_SEC,
  CORPSE_TTL_SEC,
  MAX_CORPSES,
  SHOVE_CONFIG,
  computeDecalFadeScale,
  computeRaiderAimError,
  computeShoveImpulse,
  getConsumeDurationSec,
  getWeaponFireRateStats,
  isEquippableFoodItem,
  isGoreCapableWeapon,
  isTargetInShoveCone,
  pickWeightedWeapon,
  shouldPruneCorpse,
  stepEatProgress,
} from './combatRules';
import {
  RAIDER_WEAPON_POOLS,
  convertSurvivorToRaider,
  isRaiderMeleeRole,
  pickRaiderWeaponForRole,
} from './raiders';
import { advanceTraderRouteWaypoint } from './npcs';
import { quantizePlayerState, validateClientMessage } from './netProtocol';
import type { InventorySlotItem } from './inventory';

test('gore gating blocks light weapons and allows heavy/capable weapons', () => {
  assert.equal(isGoreCapableWeapon({ meleeId: 'empty_hand' }), false);
  assert.equal(isGoreCapableWeapon({ meleeId: 'bat' }), false);
  assert.equal(isGoreCapableWeapon({ meleeId: 'knife' }), false);
  assert.equal(isGoreCapableWeapon({ weaponCode: 'wpn_slingshot' }), false);
  assert.equal(isGoreCapableWeapon({ weaponCode: 'wpn_hunting_bow' }), false);
  assert.equal(isGoreCapableWeapon({ weaponCode: 'wpn_9mm_pistol' }), false);
  assert.equal(isGoreCapableWeapon({ weaponCode: 'wpn_mp5_smg' }), false);

  assert.equal(isGoreCapableWeapon({ weaponCode: 'wpn_pump_12ga' }), true);
  assert.equal(isGoreCapableWeapon({ weaponCode: 'wpn_m24_sniper' }), true);
  assert.equal(isGoreCapableWeapon({ weaponCode: 'wpn_308_bolt' }), true);
  assert.equal(isGoreCapableWeapon({ meleeId: 'fire_axe' }), true);
  assert.equal(isGoreCapableWeapon({ meleeId: 'machete' }), true);
  assert.equal(isGoreCapableWeapon({ isExplosive: true }), true);
  assert.equal(isGoreCapableWeapon({ meleeId: 'crowbar', heavyCleave: true }), true);
  assert.equal(isGoreCapableWeapon({ meleeId: 'crowbar', heavyCleave: false, damage: 15 }), false);
});

test('L4D2-style shove cone and impulse stay moderate and bounded', () => {
  assert.ok(SHOVE_CONFIG.cooldownSec >= 0.5 && SHOVE_CONFIG.cooldownSec <= 1.2);
  assert.ok(SHOVE_CONFIG.chipDamage <= 5);
  assert.ok(SHOVE_CONFIG.reachM >= 2.0 && SHOVE_CONFIG.reachM <= 3.2);

  const inFront = isTargetInShoveCone(0, 0, 0, 0, -1, 0.2, 0, -1.8);
  assert.equal(inFront.inCone, true);

  const behind = isTargetInShoveCone(0, 0, 0, 0, -1, 0, 0, 1.5);
  assert.equal(behind.inCone, false);

  const tooFar = isTargetInShoveCone(0, 0, 0, 0, -1, 0, 0, -4.5);
  assert.equal(tooFar.inCone, false);

  const lightImp = computeShoveImpulse(1.2, false, 1.0);
  const heavyImp = computeShoveImpulse(1.2, true, 1.0);
  const bruteImp = computeShoveImpulse(1.2, true, 1.6);
  assert.ok(heavyImp.horizSpeedMs > lightImp.horizSpeedMs);
  assert.ok(bruteImp.horizSpeedMs < heavyImp.horizSpeedMs);
  assert.ok(heavyImp.horizSpeedMs < 7.5);
});

test('hold-to-eat item detection, duration, and progress stepping', () => {
  const apple = { id: 'a1', name: 'Red Apple', category: 'food', quantity: 2, effectKind: 'apple' } as unknown as InventorySlotItem;
  const spoiled = { id: 'a2', name: 'Spoiled Apple', category: 'food', quantity: 1, effectKind: 'apple_spoiled' } as unknown as InventorySlotItem;
  const emptyCan = { id: 'a3', name: 'Empty Can', category: 'food', quantity: 1, effectKind: 'empty_can' } as unknown as InventorySlotItem;
  const water = { id: 'w1', name: 'Clean Water Bottle', category: 'food', quantity: 1, effectKind: 'water_bottle' } as unknown as InventorySlotItem;
  const stew = { id: 's1', name: 'Venison Stew', category: 'food', quantity: 1, foodItemKey: 'venison_stew', foodDoneness: 'cooked' } as unknown as InventorySlotItem;

  assert.equal(isEquippableFoodItem(apple), true);
  assert.equal(isEquippableFoodItem(water), true);
  assert.equal(isEquippableFoodItem(stew), true);
  assert.equal(isEquippableFoodItem(spoiled), false);
  assert.equal(isEquippableFoodItem(emptyCan), false);

  assert.ok(getConsumeDurationSec(water) < getConsumeDurationSec(apple));
  assert.ok(getConsumeDurationSec(stew) > getConsumeDurationSec(apple));

  const p1 = stepEatProgress(0, 1.5, 0.75, true, true);
  assert.equal(p1.completed, false);
  assert.ok(Math.abs(p1.progress01 - 0.5) < 0.01);

  const cancelled = stepEatProgress(p1.elapsedSec, 1.5, 0.1, false, true);
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.elapsedSec, 0);

  const done = stepEatProgress(1.0, 1.5, 0.6, true, true);
  assert.equal(done.completed, true);
  assert.equal(done.progress01, 1);
});

test('decal fade and corpse cleanup TTL helpers expire old entries cleanly', () => {
  assert.equal(computeDecalFadeScale(0, BLOOD_DECAL_TTL_SEC), 1);
  const midFade = computeDecalFadeScale(BLOOD_DECAL_TTL_SEC * 0.86, BLOOD_DECAL_TTL_SEC);
  assert.ok(midFade > 0 && midFade < 1);
  assert.equal(computeDecalFadeScale(BLOOD_DECAL_TTL_SEC, BLOOD_DECAL_TTL_SEC), 0);

  assert.equal(shouldPruneCorpse(10, 5, MAX_CORPSES, CORPSE_TTL_SEC), false);
  assert.equal(shouldPruneCorpse(CORPSE_TTL_SEC + 1, 2, MAX_CORPSES, CORPSE_TTL_SEC), true);
  assert.equal(shouldPruneCorpse(15, MAX_CORPSES + 5, MAX_CORPSES, CORPSE_TTL_SEC), true);
});

test('melee raiders never spawn with guns and sniper role uses sniper pool with rarity weights', () => {
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (const role of Object.keys(RAIDER_WEAPON_POOLS) as Array<keyof typeof RAIDER_WEAPON_POOLS>) {
    for (let i = 0; i < 60; i++) {
      const w = pickRaiderWeaponForRole(role, rng);
      if (isRaiderMeleeRole(role)) {
        assert.ok(w.startsWith('melee_'), `Expected melee role ${role} to get melee weapon, got ${w}`);
      } else {
        assert.ok(!w.startsWith('melee_'), `Expected firearm role ${role} to get firearm, got ${w}`);
      }
    }
  }
  const sniperCodes = new Set(RAIDER_WEAPON_POOLS.sniper.map((e) => e.code));
  for (let i = 0; i < 40; i++) {
    assert.ok(sniperCodes.has(pickRaiderWeaponForRole('sniper', rng)));
  }

  // Common items should be picked far more frequently than rare items
  const testPool = [
    { code: 'common', weight: 10 },
    { code: 'rare', weight: 1 },
  ];
  let commonCount = 0;
  for (let i = 0; i < 500; i++) {
    if (pickWeightedWeapon(testPool, rng) === 'common') commonCount++;
  }
  assert.ok(commonCount > 380);
});

test('raider weapon fire rates honor weapon class RPM and overshoot/undershoot adapts', () => {
  const sniperStats = getWeaponFireRateStats('wpn_m24_sniper');
  const smgStats = getWeaponFireRateStats('wpn_mp5_smg');
  const shotgunStats = getWeaponFireRateStats('wpn_pump_12ga');
  assert.ok(sniperStats.shotIntervalSec > smgStats.shotIntervalSec * 3);
  assert.ok(shotgunStats.shotIntervalSec > smgStats.shotIntervalSec * 2);
  assert.equal(sniperStats.burstMax, 1);
  assert.ok(shotgunStats.pellets > 1);

  const kinds = new Set<string>();
  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 0; i < 120; i++) {
    const err = computeRaiderAimError({
      distM: 28,
      baseSpreadRad: 0.08,
      targetSpeedMs: 4.5,
      targetStance: 'stand',
      shooterSuppressed: true,
      shooterStumbling: false,
      shooterMoving: true,
      shooterRole: 'rifle',
      consecutiveShots: 3,
      rng,
    });
    kinds.add(err.biasKind);
    if (err.biasKind === 'overshoot') assert.ok(err.pitchErrRad > 0);
    if (err.biasKind === 'undershoot') assert.ok(err.pitchErrRad < 0);
  }
  assert.ok(kinds.has('overshoot') && kinds.has('undershoot') && kinds.has('on_target'));
});

test('attacked survivor converts to hostile raider keeping weapon type and trader route cycles', () => {
  const meleeRaider = convertSurvivorToRaider(
    {
      id: 'surv_1',
      name: 'Jed',
      x: 10,
      y: 2,
      z: 10,
      yaw: 0,
      hp: 75,
      maxHp: 90,
      homeX: 0,
      homeZ: 0,
      weaponCode: 'melee_hatchet',
    },
    20,
    25,
  );
  assert.equal(meleeRaider.state, 'combat');
  assert.equal(meleeRaider.convertedFromSurvivor, true);
  assert.equal(isRaiderMeleeRole(meleeRaider.role), true);
  assert.ok(meleeRaider.weaponCode.startsWith('melee_'));

  const gunRaider = convertSurvivorToRaider(
    {
      id: 'surv_2',
      name: 'Mara',
      x: 10,
      y: 2,
      z: 10,
      yaw: 0,
      hp: 80,
      maxHp: 90,
      homeX: 0,
      homeZ: 0,
      weaponCode: 'wpn_m24_sniper',
    },
    30,
    30,
  );
  assert.equal(gunRaider.role, 'sniper');
  assert.equal(gunRaider.weaponCode, 'wpn_m24_sniper');

  const trader = {
    x: 100,
    z: 100,
    targetX: 100,
    targetZ: 100,
    tradeRoute: [
      { x: 0, z: 0 },
      { x: 100, z: 100 },
    ],
    tradeRouteIdx: 1,
  };
  const advanced = advanceTraderRouteWaypoint(trader as Parameters<typeof advanceTraderRouteWaypoint>[0], 6);
  assert.equal(advanced, true);
  assert.equal(trader.tradeRouteIdx, 0);
  assert.equal(trader.targetX, 0);
  assert.equal(trader.targetZ, 0);
});

test('netProtocol preserves jump, shove, eat anims, food heldItem, and vehicle state', () => {
  for (const anim of ['jump', 'shove', 'eat'] as const) {
    const clean = validateClientMessage(JSON.stringify({
      type: 'input',
      seq: 1,
      x: 1,
      y: 2,
      z: 3,
      vx: 0,
      vy: 4.2,
      vz: 0,
      yaw: 0.5,
      pitch: -0.1,
      stance: 'stand',
      lean: 0,
      anim,
      heldItem: 'food:venison-stew',
      vehicle: 'bike',
      vehicleSeat: 1,
      vehicleLean: 0.25,
      pedalPhase: 1.5,
      hp: 95,
      alive: true,
    }));
    assert.ok(clean && clean.type === 'input');
    assert.equal(clean.anim, anim);
    assert.equal(clean.heldItem, 'food:venison-stew');

    const q = quantizePlayerState({
      id: 'p1',
      name: 'Scout',
      outfitHex: 0x556644,
      sleeping: false,
      playMode: 'survival',
      lastSeq: 1,
      x: 1,
      y: 2,
      z: 3,
      vx: 0,
      vy: 4.2,
      vz: 0,
      yaw: 0.5,
      pitch: -0.1,
      stance: 'stand',
      lean: 0,
      anim,
      heldItem: 'food:venison-stew',
      vehicle: 'bike',
      vehicleSeat: 1,
      vehicleLean: 0.25,
      pedalPhase: 1.5,
      hp: 95,
      alive: true,
      pingMs: 20,
    });
    assert.equal(q.anim, anim);
    assert.equal(q.vehicleSeat, 1);
    assert.equal(q.vehicleLean, 0.25);
    assert.equal(q.pedalPhase, 1.5);
  }
});
