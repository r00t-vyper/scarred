import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MELEE_CHARGE_DEADZONE_SEC,
  classifyStealthLineOfSight,
  computeMeleeChargeAlpha,
  computeStealthDetectionRate,
  computeWeaponStealthProfile,
  evaluateStealthAttackResponse,
  isHeavyMeleeCharge,
  projectRadialViewportEdge,
  shouldAiJumpOutOfWater,
  shouldInvestigatorDiscoverPlayer,
} from './stealthRules';
import { FrontierNpc, applyNpcHit } from './npcs';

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

test('classifyStealthLineOfSight distinguishes solid blocks, foliage, and open sightlines', () => {
  assert.equal(classifyStealthLineOfSight(4, 3, 12), 'solid');
  assert.equal(classifyStealthLineOfSight(null, 5, 12), 'foliage');
  assert.equal(classifyStealthLineOfSight(11.9, null, 12), 'open');
  assert.equal(classifyStealthLineOfSight(null, null, 12), 'open');
});

test('evaluateStealthAttackResponse supports stealth assassination, witness aggro, and foliage investigation', () => {
  // Crouching behind solid blocks with a quiet weapon = true stealth assassination
  const stealth = evaluateStealthAttackResponse({
    playerStance: 'crouch',
    isQuietWeapon: true,
    killedVictim: true,
    victimInTown: true,
    playerInTown: true,
    witnesses: [
      {
        id: 'w1',
        isSameTown: true,
        isSameGroup: false,
        distToVictimM: 12,
        distToPlayerM: 22,
        coverToVictim: 'solid',
        coverToPlayer: 'solid',
        seesVictim: false,
      },
    ],
  });
  assert.equal(stealth.stealthAssassination, true);
  assert.equal(stealth.townTurnedHostile, false);
  assert.equal(stealth.reputationDelta, 0);

  // Witness sees victim drop + player open LOS nearby = town turns hostile & rep drops
  const spotted = evaluateStealthAttackResponse({
    playerStance: 'crouch',
    isQuietWeapon: true,
    killedVictim: true,
    victimInTown: true,
    playerInTown: true,
    witnesses: [
      {
        id: 'w2',
        isSameTown: true,
        isSameGroup: false,
        distToVictimM: 10,
        distToPlayerM: 14,
        coverToVictim: 'open',
        coverToPlayer: 'open',
        seesVictim: true,
      },
    ],
  });
  assert.equal(spotted.stealthAssassination, false);
  assert.equal(spotted.townTurnedHostile, true);
  assert.ok(spotted.reputationDelta < 0);

  // Player hidden behind trees = witness walks over to investigate instead of instant aggro
  const behindTrees = evaluateStealthAttackResponse({
    playerStance: 'crouch',
    isQuietWeapon: true,
    killedVictim: true,
    victimInTown: true,
    playerInTown: true,
    witnesses: [
      {
        id: 'w3',
        isSameTown: true,
        isSameGroup: false,
        distToVictimM: 11,
        distToPlayerM: 12,
        coverToVictim: 'open',
        coverToPlayer: 'foliage',
        seesVictim: true,
      },
    ],
  });
  assert.equal(behindTrees.townTurnedHostile, false);
  assert.equal(behindTrees.investigators.length, 1);
  assert.equal(behindTrees.investigators[0].id, 'w3');
  assert.equal(shouldInvestigatorDiscoverPlayer(10, 'foliage', 'crouch'), false);
  assert.equal(shouldInvestigatorDiscoverPlayer(3.2, 'foliage', 'crouch'), true);
});

test('applyNpcHit turns ALL NPCs in the same town hostile unless stealth-assassinated', () => {
  const mkNpc = (id: string, townId: string, x: number): FrontierNpc => ({
    id,
    name: id,
    role: 'Settler',
    x,
    y: 10,
    z: 0,
    yaw: 0,
    shirtHex: 0x555555,
    pantsHex: 0x333333,
    questIds: [],
    greeting: '',
    idleLines: [],
    homeX: x,
    homeZ: 0,
    townId,
    townCenterX: townId === 't1' ? 0 : 200,
    townCenterZ: 0,
    targetX: x,
    targetZ: 0,
    patrolTimer: 0,
    stridePhase: 0,
    moveSpeed: 0,
    isAiming: false,
    fireCooldown: 0,
    muzzleFlashTimer: 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    hitFlashTimer: 0,
  });

  const a = mkNpc('a', 't1', 0);
  const b = mkNpc('b', 't1', 25);
  const other = mkNpc('other', 't2', 200);
  const all = [a, b, other];

  // Stealth hit does not turn townmate hostile
  applyNpcHit(a, 100, all, true, 5, 5, { stealthAssassination: true });
  assert.equal(b.hostileToPlayer ?? false, false);

  // Loud/witnessed attack turns ALL living NPCs in the same town hostile, leaving other towns alone
  a.alive = true;
  a.hp = 100;
  const res = applyNpcHit(a, 20, all, true, 5, 5, { stealthAssassination: false });
  assert.equal(a.hostileToPlayer, true);
  assert.equal(b.hostileToPlayer, true);
  assert.equal(other.hostileToPlayer ?? false, false);
  assert.ok(res.provoked.some((n) => n.id === 'b'));
});
