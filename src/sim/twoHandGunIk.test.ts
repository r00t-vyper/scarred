import test from 'node:test';
import assert from 'node:assert/strict';
import {
  solveTwoBoneArmIk,
  evaluateArmFk,
  computeProtractedLeftShoulder,
  getWeaponForegripOffset,
} from './twoHandGunIk';

test('solveTwoBoneArmIk places the left hand precisely onto a rifle foregrip target', () => {
  const baseShoulder = { x: 0.28, y: 1.28, z: 0 };
  const foregripTarget = { x: -0.02, y: 1.15, z: 0.34 };
  const shoulder = computeProtractedLeftShoulder(baseShoulder, foregripTarget, 1.0, 0.22, 0.22);
  const pole = { x: 0.68, y: -0.72, z: 0.08 };

  const sol = solveTwoBoneArmIk(shoulder, foregripTarget, pole, 0.22, 0.22);
  assert.equal(sol.reachable, true, 'Foregrip should be comfortably reachable with scapula protraction');
  assert.ok(sol.elbowRotX <= 0, 'Elbow flexion must bend forward (negative X)');

  const fk = evaluateArmFk(shoulder, sol.upperArmQuat, sol.elbowRotX, 0.22, 0.22);
  const err = Math.hypot(
    fk.handPos.x - foregripTarget.x,
    fk.handPos.y - foregripTarget.y,
    fk.handPos.z - foregripTarget.z,
  );
  assert.ok(err < 0.002, `Expected FK hand error < 2mm, got ${(err * 1000).toFixed(2)}mm`);
});

test('solveTwoBoneArmIk handles pistol support hand and low-ready carry poses cleanly', () => {
  const baseShoulder = { x: 0.28, y: 1.28, z: 0 };
  const lowReadyTarget = { x: 0.05, y: 1.02, z: 0.28 };
  const shoulderLow = computeProtractedLeftShoulder(baseShoulder, lowReadyTarget, 1.0);
  const solLow = solveTwoBoneArmIk(shoulderLow, lowReadyTarget, { x: 0.68, y: -0.72, z: 0.08 });
  const fkLow = evaluateArmFk(shoulderLow, solLow.upperArmQuat, solLow.elbowRotX);
  assert.ok(
    Math.hypot(
      fkLow.handPos.x - lowReadyTarget.x,
      fkLow.handPos.y - lowReadyTarget.y,
      fkLow.handPos.z - lowReadyTarget.z,
    ) < 0.002,
  );

  // Pistol support hand slightly forward-left of right hand
  const pistolTarget = { x: -0.02, y: 1.20, z: 0.28 };
  const shoulderPistol = computeProtractedLeftShoulder(baseShoulder, pistolTarget, 1.0);
  const solPistol = solveTwoBoneArmIk(shoulderPistol, pistolTarget, { x: 0.76, y: -0.62, z: -0.10 });
  const fkPistol = evaluateArmFk(shoulderPistol, solPistol.upperArmQuat, solPistol.elbowRotX);
  assert.ok(
    Math.hypot(
      fkPistol.handPos.x - pistolTarget.x,
      fkPistol.handPos.y - pistolTarget.y,
      fkPistol.handPos.z - pistolTarget.z,
    ) < 0.002,
  );
});

test('solveTwoBoneArmIk clamps gracefully without NaN when target is beyond max reach', () => {
  const sol = solveTwoBoneArmIk(
    { x: 0.28, y: 1.28, z: 0 },
    { x: -0.5, y: 1.2, z: 1.2 },
    { x: 0.68, y: -0.72, z: 0.08 },
  );
  assert.equal(sol.reachable, false);
  assert.ok(Number.isFinite(sol.upperArmQuat.w));
  assert.ok(Number.isFinite(sol.elbowRotX));
  const fk = evaluateArmFk({ x: 0.28, y: 1.28, z: 0 }, sol.upperArmQuat, sol.elbowRotX);
  assert.ok(Number.isFinite(fk.handPos.x) && Number.isFinite(fk.handPos.y) && Number.isFinite(fk.handPos.z));
});

test('getWeaponForegripOffset differentiates handguns, bullpups, SMGs, shotguns, and rifles', () => {
  const pistol = getWeaponForegripOffset('wpn_pistol_9mm', 'player');
  const bullpup = getWeaponForegripOffset('wpn_famas_556', 'player');
  const shotgun = getWeaponForegripOffset('wpn_shotgun_12ga', 'raider');
  const smg = getWeaponForegripOffset('wpn_mp5_smg', 'npc');
  assert.equal(pistol.isLongGun, false);
  assert.equal(bullpup.isLongGun, true);
  assert.ok(shotgun.foregripOffset.z > smg.foregripOffset.z);
  assert.ok(bullpup.foregripOffset.z > pistol.foregripOffset.z);
});
