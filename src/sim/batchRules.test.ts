import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCarDamageOutcome,
  computeDeathCameraPose,
  computeLeanedEyeOrigin,
  computeStuckBlockJump,
  computeSwimStrokeProfile,
  resolveMeleeArmorMitigation,
  resolveMeleeHitZone,
} from './tacticsRules';
import { getClampedCompassOffsetDeg } from './teams';
import { canHireSurvivor, CURRENCY_LABELS, HIRE_SURVIVOR_FEE } from './shopkeeper';
import { createStartingPouch } from './crafting';
import { makeMedicalInventoryItem } from './inventory';
import { generateWyomingWorld } from './worldGen';
import { BLOCK_IDS } from './catalog';
import {
  canBoardVehicleSeat,
  computeTwoWheelLeanRoll,
  isGasMaskGearId,
  resolveBiomeAmbientParticleMode,
} from './worldPolish';
import { DEFAULT_GAME_SETTINGS } from './uiTypes';
import { FOOD_COOK_PROFILES } from './cooking';
import { validateClientMessage } from './netProtocol';
import { resolveWoodChipPalette } from './materialImpact';

test('resolveMeleeHitZone classifies head, torso, and limbs accurately', () => {
  assert.equal(resolveMeleeHitZone(1.55, 0, 1.72, false), 'head');
  assert.equal(resolveMeleeHitZone(1.05, 0, 1.72, false), 'torso');
  assert.equal(resolveMeleeHitZone(0.45, 0, 1.72, false), 'limbs');

  // Crawler uses horizontal compact height
  assert.equal(resolveMeleeHitZone(0.46, 0, 0.56, true), 'head');
  assert.equal(resolveMeleeHitZone(0.25, 0, 0.56, true), 'torso');
  assert.equal(resolveMeleeHitZone(0.10, 0, 0.56, true), 'limbs');
});

test('resolveMeleeArmorMitigation handles unhelmeted head vs helmeted/vest zones independently', () => {
  // Body armor ONLY (no helmet): head MUST take full normal damage!
  const unhelmetedHead = resolveMeleeArmorMitigation('head', 0, 3, 0.45, 40);
  assert.equal(unhelmetedHead.stoppedByArmor, false);
  assert.equal(unhelmetedHead.damageMultiplier, 1.0);

  // Body armor ONLY: torso IS mitigated
  const armoredTorso = resolveMeleeArmorMitigation('torso', 0, 3, 0.45, 40);
  assert.equal(armoredTorso.stoppedByArmor, true);
  assert.ok(armoredTorso.damageMultiplier < 0.7);

  // Both helmet AND body armor: both head & torso are mitigated independently, limbs remain unarmored
  const helmetedHead = resolveMeleeArmorMitigation('head', 2, 3, 0.45, 40);
  assert.equal(helmetedHead.stoppedByArmor, true);
  assert.ok(helmetedHead.damageMultiplier < 0.7);

  const limbHit = resolveMeleeArmorMitigation('limbs', 3, 3, 0.5, 40);
  assert.equal(limbHit.stoppedByArmor, false);
  assert.equal(limbHit.damageMultiplier, 1.0);
});

test('computeStuckBlockJump triggers jump after stalled movement and resets when moving/idle', () => {
  let timer = 0;
  let jumped = false;
  for (let i = 0; i < 8; i++) {
    const res = computeStuckBlockJump(0.0, true, timer, 0.05, 0);
    timer = res.nextStuckTimer;
    if (res.shouldJump) jumped = true;
  }
  assert.equal(jumped, true);

  const moving = computeStuckBlockJump(0.12, true, 0.25, 0.05, 0);
  assert.equal(moving.shouldJump, false);
  assert.ok(moving.nextStuckTimer < 0.25);

  const idle = computeStuckBlockJump(0, false, 0.25, 0.05, 0);
  assert.equal(idle.shouldJump, false);
  assert.equal(idle.nextStuckTimer, 0);
});

test('computeDeathCameraPose smoothly drops camera, tilts roll, and ramps crimson fade', () => {
  const start = computeDeathCameraPose(0);
  const mid = computeDeathCameraPose(0.45);
  const settled = computeDeathCameraPose(1.3);

  assert.equal(start.eyeDropM, 0);
  assert.equal(start.rollRad, 0);
  assert.equal(start.fadeAlpha, 0);

  assert.ok(mid.eyeDropM > 0.5);
  assert.ok(settled.eyeDropM > mid.eyeDropM);
  assert.ok(settled.rollRad > 0.6);
  assert.ok(settled.fadeAlpha > 0.65);
});

test('Frontier Dollars currency and survivor hire thresholds integrate cleanly', () => {
  const pouch = createStartingPouch();
  assert.equal(CURRENCY_LABELS.dollars, 'Frontier $');
  assert.equal(typeof pouch.dollars, 'number');
  assert.equal(canHireSurvivor(pouch.dollars, HIRE_SURVIVOR_FEE), false);
  assert.equal(canHireSurvivor(HIRE_SURVIVOR_FEE, HIRE_SURVIVOR_FEE), true);
  assert.equal(canHireSurvivor(120), true);
});

test('Apple variants distinguish edible apples from spoiled rotten apples', () => {
  const red = makeMedicalInventoryItem('apple_red', 1);
  const green = makeMedicalInventoryItem('apple_green', 1);
  const gold = makeMedicalInventoryItem('apple_gold', 1);
  const spoiled = makeMedicalInventoryItem('apple_spoiled', 1);

  assert.equal(red.category, 'food');
  assert.equal(green.category, 'food');
  assert.equal(gold.category, 'food');
  assert.equal(spoiled.category, 'material');
  assert.ok(spoiled.summary.toLowerCase().includes('cannot be eaten'));
});

test('Plane crash site removes campfire and spawns varied suitcases & dufflebags', () => {
  const gen = generateWyomingWorld(4242);
  const cx = Math.floor(gen.crashBeacon.x / 0.5);
  const cz = Math.floor(gen.crashBeacon.z / 0.5);
  let foundCrashCampfire = false;
  for (let dx = -12; dx <= 12; dx++) {
    for (let dz = -12; dz <= 12; dz++) {
      for (let vy = 0; vy < 48; vy++) {
        if (gen.world.getBlock(cx + dx, vy, cz + dz) === BLOCK_IDS.CAMPFIRE_HEARTH) {
          foundCrashCampfire = true;
        }
      }
    }
  }
  assert.equal(foundCrashCampfire, false, 'Crash site must not have a campfire hearth');

  const crashSuitcases = gen.containers.filter((c) => c.lootTier === 'crash' && c.kind === 'luggage');
  const crashDuffles = gen.containers.filter((c) => c.lootTier === 'crash' && c.kind === 'duffle_bag');
  assert.ok(crashSuitcases.length >= 6, 'Crash site should have scattered varied suitcases');
  assert.ok(crashDuffles.length >= 2, 'Crash site should have scattered dufflebags');
  const uniqueColors = new Set(crashSuitcases.map((s) => s.meta));
  assert.ok(uniqueColors.size >= 5, 'Crash suitcases should use varied color designs');
});

test('getClampedCompassOffsetDeg maps bearings radially and clamps 180° behind to edge', () => {
  const fwd = getClampedCompassOffsetDeg(90, 90, 82);
  assert.equal(fwd.clamped, false);
  assert.equal(fwd.offsetDeg, 0);
  assert.equal(fwd.side, 0);

  const right = getClampedCompassOffsetDeg(210, 90, 82);
  assert.equal(right.clamped, true);
  assert.equal(right.offsetDeg, 82);
  assert.equal(right.side, 1);

  const left = getClampedCompassOffsetDeg(330, 90, 82);
  assert.equal(left.clamped, true);
  assert.equal(left.offsetDeg, -82);
  assert.equal(left.side, -1);

  // Directly 180° behind MUST clamp to an edge (never render at center/top 0!)
  const behind = getClampedCompassOffsetDeg(180, 0, 82);
  assert.equal(behind.clamped, true);
  assert.equal(Math.abs(behind.offsetDeg), 82);
  assert.notEqual(behind.side, 0);
});

test('computeLeanedEyeOrigin applies lean offsets cleanly to bullet/interact origin', () => {
  const origin = computeLeanedEyeOrigin(10, 5, 20, 1.62, 0.38, -0.14);
  assert.equal(origin.x, 10.38);
  assert.equal(origin.y, 6.62);
  assert.equal(origin.z, 19.86);
});

test('computeCarDamageOutcome triggers alarm before exploding into permanent charred wreck', () => {
  const first = computeCarDamageOutcome(120, 25, false, false, 0.2, 1);
  assert.equal(first.nextHp, 95);
  assert.equal(first.triggeredAlarm, true);
  assert.equal(first.exploded, false);

  const second = computeCarDamageOutcome(95, 25, true, false, 0.1, 2);
  assert.equal(second.triggeredAlarm, false);
  assert.equal(second.exploded, false);

  const boom = computeCarDamageOutcome(20, 35, true, false, 0.9, 5);
  assert.equal(boom.nextHp, 0);
  assert.equal(boom.exploded, true);

  const already = computeCarDamageOutcome(0, 50, false, true, 0.0, 9);
  assert.equal(already.nextHp, 0);
  assert.equal(already.triggeredAlarm, false);
  assert.equal(already.exploded, false);
});

test('computeSwimStrokeProfile scales cadence, splashes, and acoustic noise for Shift sprint-swim', () => {
  const normal = computeSwimStrokeProfile(false, 2.8, 0.5);
  const fast = computeSwimStrokeProfile(true, 5.8, 0.5);
  assert.ok(fast.intervalSec < normal.intervalSec);
  assert.ok(fast.splashIntensity > normal.splashIntensity);
  assert.ok(fast.bubbleCount > normal.bubbleCount);
  assert.ok(fast.noiseDb > normal.noiseDb);
});

test('isGasMaskGearId identifies sealed respirators and gas masks accurately', () => {
  assert.equal(isGasMaskGearId('respirator_mask'), true);
  assert.equal(isGasMaskGearId('dual_filter_respirator'), true);
  assert.equal(isGasMaskGearId('tactical_gasmask'), true);
  assert.equal(isGasMaskGearId('vault_gasmask_cbrn'), true);
  assert.equal(isGasMaskGearId('bandana_mask'), false);
  assert.equal(isGasMaskGearId('welding_mask'), false);
  assert.equal(isGasMaskGearId(null), false);
  assert.equal(isGasMaskGearId(undefined), false);
});

test('resolveBiomeAmbientParticleMode selects snow on mountains, dust in arid zones, none elsewhere', () => {
  assert.equal(resolveBiomeAmbientParticleMode('alpine_ridge', 10), 'snow');
  assert.equal(resolveBiomeAmbientParticleMode('sage_plains', 22), 'snow');
  assert.equal(resolveBiomeAmbientParticleMode('red_badlands', 8), 'dust');
  assert.equal(resolveBiomeAmbientParticleMode('alkali_salt_flats', 6), 'dust');
  assert.equal(resolveBiomeAmbientParticleMode('scorched_timber_burn', 7), 'dust');
  assert.equal(resolveBiomeAmbientParticleMode('sage_plains', 8), 'none');
});

test('computeTwoWheelLeanRoll tilts into turns proportionally to speed and skips pedal sway on mopeds', () => {
  assert.equal(computeTwoWheelLeanRoll(1, 0, true, 0), 0);
  const mopedRight = computeTwoWheelLeanRoll(1, 8, true, 1.2);
  const bikeRight = computeTwoWheelLeanRoll(1, 8, false, 0);
  assert.ok(mopedRight < 0, 'right turn should lean inward negatively');
  assert.ok(Math.abs(mopedRight) > Math.abs(bikeRight), 'moped should have steeper max lean cap than bicycle');
  assert.equal(computeTwoWheelLeanRoll(0, 4, true, Math.PI / 2), 0, 'moped stays planted with no pedal sway');
  assert.notEqual(computeTwoWheelLeanRoll(0, 4, false, Math.PI / 2), 0, 'bicycle applies subtle pedal sway');
});

test('canBoardVehicleSeat assigns driver first, passenger second, and respects preferPassenger', () => {
  assert.equal(canBoardVehicleSeat(false, false, false), 0);
  assert.equal(canBoardVehicleSeat(true, false, false), 1);
  assert.equal(canBoardVehicleSeat(false, false, true), 1);
  assert.equal(canBoardVehicleSeat(false, true, true), 0);
  assert.equal(canBoardVehicleSeat(true, true, false), null);
  assert.equal(canBoardVehicleSeat(true, true, true), null);
});

test('DEFAULT_GAME_SETTINGS keeps optional cel-shading disabled by default', () => {
  assert.equal(DEFAULT_GAME_SETTINGS.celShadingEnabled, false);
});

test('New cooked meat items exist in FOOD_COOK_PROFILES and inventory factory as safe healing food', () => {
  const keys = ['roast_elk_steak', 'bear_medallion', 'smoked_rabbit', 'venison_stew'] as const;
  for (const key of keys) {
    const prof = FOOD_COOK_PROFILES[key];
    assert.ok(prof, `Missing FOOD_COOK_PROFILES entry for ${key}`);
    assert.ok(prof.baseHp >= 20, `${key} should restore meaningful HP`);
    assert.equal(prof.rawPoisonChance, 0, `${key} should be safe to eat`);
    const item = makeMedicalInventoryItem(key, 1);
    assert.equal(item.category, 'food');
  }
});

test('validateClientMessage preserves moped vehicle, passenger seat, lean, and pedalPhase with clamping', () => {
  const msg = validateClientMessage(
    JSON.stringify({
      type: 'input',
      seq: 5,
      x: 1,
      y: 2,
      z: 3,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0.5,
      pitch: 0.1,
      stance: 'stand',
      anim: 'idle',
      heldItem: 'wpn_m4',
      lightOn: false,
      hp: 100,
      alive: true,
      vehicle: 'moped',
      vehicleSeat: 1,
      vehicleLean: 2.5,
      pedalPhase: 1.25,
    }),
  );
  assert.ok(msg && msg.type === 'input');
  assert.equal(msg.vehicle, 'moped');
  assert.equal(msg.vehicleSeat, 1);
  assert.equal(msg.vehicleLean, 0.5);
  assert.equal(msg.pedalPhase, 1.25);
});

test('resolveWoodChipPalette distinguishes bark flakes on logs from wood chips on planks and skips non-wood', () => {
  const birch = resolveWoodChipPalette(BLOCK_IDS.SILVER_BIRCH_LOG);
  assert.ok(birch && birch.isBark === true);
  const pineLog = resolveWoodChipPalette(BLOCK_IDS.LODGEPOLE_LOG);
  assert.ok(pineLog && pineLog.isBark === true);
  const redCedar = resolveWoodChipPalette(BLOCK_IDS.RED_CEDAR_LOG);
  assert.ok(redCedar && redCedar.isBark === true);
  assert.notEqual(birch.outerColor, pineLog.outerColor, 'birch bark should be paler than conifer bark');

  const plank = resolveWoodChipPalette(BLOCK_IDS.PINE_FLOOR_PLANK);
  assert.ok(plank && plank.isBark === false, 'milled planks should emit wood chips, not bark flakes');
  const lumber = resolveWoodChipPalette(BLOCK_IDS.PINE_LUMBER_WALL);
  assert.ok(lumber && lumber.isBark === false, 'lumber walls should emit wood chips, not bark flakes');

  assert.equal(resolveWoodChipPalette(BLOCK_IDS.WIND_RIVER_GRANITE), null);
  assert.equal(resolveWoodChipPalette(BLOCK_IDS.QUAKING_ASPEN_LEAVES), null);
  assert.equal(resolveWoodChipPalette(undefined), null);
});



