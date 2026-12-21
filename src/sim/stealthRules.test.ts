import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MELEE_CHARGE_DEADZONE_SEC,
  computeMeleeChargeAlpha,
  computeStealthDetectionRate,
  computeWeaponStealthProfile,
  isHeavyMeleeCharge,
  projectRadialViewportEdge,
  shouldAiJumpOutOfWater,
} from './stealthRules';

test('melee charge deadzone keeps quick taps at 0 and scales only after hold threshold', () => {
  assert.equal(computeMeleeChargeAlpha(0), 0);
  assert.equal(computeMeleeChargeAlpha(0.12), 0);
  assert.equal(computeMeleeChargeAlpha(MELEE_CHARGE_DEADZONE_SEC), 0);
  assert.equal(isHeavyMeleeCharge(0.15), false);
  assert.equal(isHeavyMeleeCharge(MELEE_CHARGE_DEADZONE_SEC), false);

  const mid = computeMeleeChargeAlpha(MELEE_CHARGE_DEADZONE_SEC + 0.2);
  assert.ok(mid > 0.4 && mid < 0.6, `expected ~0.5 mid charge, got ${mid}`);
  assert.equal(isHeavyMeleeCharge(MELEE_CHARGE_DEADZONE_SEC + 0.2), true);
  assert.equal(computeMeleeChargeAlpha(1.2), 1);
});

test('quiet weapons have dramatically smaller alert radius than unsuppressed firearms', () => {
  const bow = computeWeaponStealthProfile('wpn_hunting_bow', false, 50);
  const sling = computeWeaponStealthProfile('wpn_slingshot', false, 45);
  const supp = computeWeaponStealthProfile('wpn_ar15_556', true, 160);
  const loud = computeWeaponStealthProfile('wpn_akm_762', false, 162);

  assert.equal(bow.isQuiet, true);
  assert.equal(sling.isQuiet, true);
  assert.equal(supp.isQuiet, true);
  assert.equal(loud.isQuiet, false);
  assert.ok(sling.zombieAlertM < bow.zombieAlertM);
  assert.ok(bow.zombieAlertM < supp.zombieAlertM);
  assert.ok(supp.zombieAlertM * 2.5 < loud.zombieAlertM);
  assert.ok(loud.raiderAlertM >= 40);
});

test('stealth detection smoothly scales with stance, FOV, motion, and LOS', () => {
  const blindLos = computeStealthDetectionRate({
    distM: 5, maxVisRangeM: 25, cosFov: 1, stance: 'stand', hasLos: false, isMoving: true, alreadyAlerted: false,
  });
  assert.ok(blindLos < 0, 'blocked LOS must decay awareness');

  const behindCrouch = computeStealthDetectionRate({
    distM: 5, maxVisRangeM: 25, cosFov: -0.9, stance: 'crouch', hasLos: true, isMoving: true, alreadyAlerted: false,
  });
  assert.ok(behindCrouch < 0, 'crouching behind AI must stay undetected');

  const crouchFar = computeStealthDetectionRate({
    distM: 18, maxVisRangeM: 25, cosFov: 0.9, stance: 'crouch', hasLos: true, isMoving: false, alreadyAlerted: false,
  });
  const standClose = computeStealthDetectionRate({
    distM: 6, maxVisRangeM: 25, cosFov: 0.95, stance: 'stand', hasLos: true, isMoving: true, alreadyAlerted: false,
  });
  assert.ok(crouchFar > 0 && crouchFar < standClose, 'far still crouch must fill awareness much slower than close standing sprint');
});

test('projectRadialViewportEdge maps targets radially onto viewport perimeter', () => {
  const right = projectRadialViewportEdge(10, 0, -2, 5, 95, 8, 92);
  assert.equal(Math.round(right.screenX), 95);
  assert.equal(Math.round(right.screenY), 50);

  const left = projectRadialViewportEdge(-10, 0, -2, 5, 95, 8, 92);
  assert.equal(Math.round(left.screenX), 5);
  assert.equal(Math.round(left.screenY), 50);

  const behind = projectRadialViewportEdge(0.8, 0, 10, 5, 95, 8, 92);
  assert.ok(behind.screenX > 50, 'target behind-right must project to right side edge');
  assert.equal(Math.round(behind.screenY), 92, 'target behind must project to bottom edge');
});

test('shouldAiJumpOutOfWater detects climbable bank with clear headroom', () => {
  const bankSolid = (wx: number, wy: number) => wx > 0.5 && wy < 1.0;
  assert.equal(shouldAiJumpOutOfWater(bankSolid, 0, 0, 0, 1, 0), true);

  const wallSolid = (wx: number) => wx > 0.5;
  assert.equal(shouldAiJumpOutOfWater(wallSolid, 0, 0, 0, 1, 0), false);
});
