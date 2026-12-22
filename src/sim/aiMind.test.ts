import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCameraClampTarget,
  computeHeadBodyAngles,
  createAiMind,
  provokeAiMind,
  selectAiTactic,
  smoothCameraDistance,
  stepAiMindMemory,
} from './aiMind';
import { getClampedCompassOffsetDeg } from './teams';
import { applyNpcHit, FrontierNpc } from './npcs';

test('createAiMind and provokeAiMind transition hostility without swapping visuals', () => {
  const mind = createAiMind('passive', { hasRangedWeapon: true, bodyYaw: 0.5 });
  assert.equal(mind.hostileToPlayer, false);
  assert.equal(mind.targetKind, 'none');

  provokeAiMind(mind, 12, -8);
  assert.equal(mind.hostileToPlayer, true);
  assert.equal(mind.targetKind, 'player');
  assert.equal(mind.archetype, 'defensive_survivor');
  assert.equal(mind.lastThreatX, 12);
  assert.equal(mind.lastThreatZ, -8);
  assert.ok(mind.threatMemorySec >= 20);
  assert.equal(mind.alertLevel, 1.0);
});

test('applyNpcHit provokes survivor/town NPC mind in-place without changing appearance fields', () => {
  const target: FrontierNpc = {
    id: 'test-npc',
    name: 'Mara Vance',
    role: 'Town Guard',
    x: 10,
    y: 5,
    z: 10,
    yaw: 0,
    shirtHex: 0x3b5f4a,
    pantsHex: 0x2c2f36,
    hatHex: 0x4d3a2c,
    questIds: [],
    greeting: 'Stay sharp.',
    idleLines: [],
    homeX: 10,
    homeZ: 10,
    targetX: 10,
    targetZ: 10,
    patrolTimer: 1,
    stridePhase: 0,
    moveSpeed: 0,
    isAiming: false,
    fireCooldown: 0,
    muzzleFlashTimer: 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    hitFlashTimer: 0,
    weaponCode: 'rifle',
    isWanderer: false,
    groupId: 'grp-1',
    hostileToPlayer: false,
    backpackHex: 0x6b5b47,
    gearVariant: 2,
  };

  const snapShirt = target.shirtHex;
  const snapPants = target.pantsHex;
  const snapHat = target.hatHex;
  const snapWeapon = target.weaponCode;
  const snapRole = target.role;
  const snapName = target.name;
  const snapGear = target.gearVariant;

  const res = applyNpcHit(target, 15, [target], true, 0, 0);
  assert.equal(res.killed, false);
  assert.equal(res.provoked.length, 1);
  assert.equal(res.provoked[0].id, target.id);
  assert.equal(target.hostileToPlayer, true);
  assert.ok(target.mind?.hostileToPlayer);
  assert.ok((target.hitTwitchTimer ?? 0) > 0);
  // Visual identity MUST remain untouched
  assert.equal(target.shirtHex, snapShirt);
  assert.equal(target.pantsHex, snapPants);
  assert.equal(target.hatHex, snapHat);
  assert.equal(target.weaponCode, snapWeapon);
  assert.equal(target.role, snapRole);
  assert.equal(target.name, snapName);
  assert.equal(target.gearVariant, snapGear);
});

test('computeHeadBodyAngles keeps body still inside dead-zone and never owl-turns head', () => {
  // Inside dead-zone (0.25 rad < 0.42 rad): body stays completely still, only head turns
  const inside = computeHeadBodyAngles({
    aimYaw: 0.25,
    aimPitch: 0.1,
    currentBodyYaw: 0,
    moving: false,
    dt: 0.016,
  });
  assert.equal(inside.bodyYaw, 0);
  assert.ok(Math.abs(inside.headYaw - 0.25) < 1e-6);

  // Instant 180-degree flick behind: head must be clamped <= maxHeadYaw (1.02 rad), body guards against backwards head
  const behind = computeHeadBodyAngles({
    aimYaw: Math.PI,
    aimPitch: 1.5,
    currentBodyYaw: 0,
    moving: false,
    dt: 0.016,
    maxHeadYawRad: 1.02,
    maxHeadPitchRad: 0.72,
  });
  assert.ok(Math.abs(behind.headYaw) <= 1.02 + 1e-6);
  assert.ok(Math.abs(behind.headPitch) <= 0.72 + 1e-6);
  assert.notEqual(behind.bodyYaw, 0);

  // Beyond dead-zone while standing still: body smoothly follows
  const outside = computeHeadBodyAngles({
    aimYaw: 0.85,
    aimPitch: 0,
    currentBodyYaw: 0,
    moving: false,
    dt: 0.05,
    deadZoneRad: 0.42,
  });
  assert.ok(outside.bodyYaw > 0);
  assert.ok(outside.bodyYaw < 0.85);
});

test('stepAiMindMemory and selectAiTactic handle ranged, melee, retreat, and flee', () => {
  const mind = createAiMind('defensive_survivor', { hasRangedWeapon: true, preferredRangeM: 12 });
  provokeAiMind(mind, 5, 5);
  assert.equal(selectAiTactic(mind, 1.0, 10, true, true), 'engage_ranged');
  assert.equal(selectAiTactic(mind, 1.0, 2.0, true, true), 'retreat');
  assert.equal(selectAiTactic(mind, 1.0, 10, true, false), 'engage_melee');
  assert.equal(selectAiTactic(mind, 0.1, 10, true, true), 'flee');
  assert.equal(selectAiTactic(mind, 1.0, 10, false, true), 'patrol');

  // Calm down after memory expires
  stepAiMindMemory(mind, 35, false, undefined, undefined, true);
  assert.equal(mind.hostileToPlayer, false);
  assert.equal(mind.targetKind, 'none');
  assert.equal(selectAiTactic(mind, 1.0, 10, false, true), 'idle');
});

test('3rd-person camera clamp and smoothing pull in quickly and suppress jitter', () => {
  assert.equal(computeCameraClampTarget(false, 2.0, 4.2), 4.2);
  assert.equal(computeCameraClampTarget(true, 1.5, 4.2, 0.25, 0.5), 1.25);
  assert.equal(computeCameraClampTarget(true, 0.1, 4.2, 0.25, 0.5), 0.5);

  // Deadband suppresses tiny oscillation
  assert.equal(smoothCameraDistance(3.0, 3.01, 0.016, false), 3.0);

  // Occluded pull-in is significantly faster than ease-out recovery
  const pulled = smoothCameraDistance(4.0, 1.5, 0.05, true);
  const eased = smoothCameraDistance(1.5, 4.0, 0.05, false);
  assert.ok(Math.abs(4.0 - pulled) > Math.abs(eased - 1.5));
});

test('getClampedCompassOffsetDeg clamps 180-degree opposite waypoint cleanly to edge', () => {
  const behind = getClampedCompassOffsetDeg(180, 0, 82);
  assert.equal(behind.clamped, true);
  assert.equal(Math.abs(behind.offsetDeg), 82);

  const forward = getClampedCompassOffsetDeg(45, 45, 82);
  assert.equal(forward.clamped, false);
  assert.equal(forward.offsetDeg, 0);
});
