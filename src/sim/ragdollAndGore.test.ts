import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHumanoidRagdollImpulse,
  applyQuadrupedRagdollImpulse,
  createHumanoidRagdoll,
  createQuadrupedRagdoll,
  sampleBodySlope,
  stepHumanoidRagdoll,
  stepQuadrupedRagdoll,
} from './ragdollPhysics';
import { evaluateLimbDismemberment } from './combatRules';

test('humanoid ragdoll tumbles, conforms to slope, never clips below ground, and settles', () => {
  const rg = createHumanoidRagdoll(42, 0.3, 1.8, 0.9, 'head', false, false, 1.0);
  assert.equal(rg.settled, false);
  const floorY = 0.25;
  for (let i = 0; i < 240; i++) {
    stepHumanoidRagdoll(rg, 1 / 60, floorY, 0.14, -0.06);
    assert.ok(Number.isFinite(rg.x) && Number.isFinite(rg.y) && Number.isFinite(rg.z));
    if (i > 20) {
      assert.ok(rg.y >= floorY - 0.001, `expected ragdoll y >= ${floorY}, got ${rg.y}`);
    }
  }
  assert.equal(rg.settled, true);
  assert.ok(Math.abs(rg.y - (floorY + rg.restOffsetY)) < 0.03);
  assert.ok(Math.abs(rg.slopePitch - 0.14) < 0.02);
});

test('crawler ragdoll initializes prone without snapping upright', () => {
  const rg = createHumanoidRagdoll(7, 0, 0.5, 0.2, 'torso', false, true, 0.85);
  assert.equal(rg.isCrawler, true);
  assert.ok(rg.rx > 1.2, `crawler should start prone (~PI/2), got rx=${rg.rx}`);
  for (let i = 0; i < 180; i++) {
    stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0);
  }
  assert.equal(rg.settled, true);
  assert.ok(rg.y >= rg.restOffsetY - 0.01);
});

test('corpse impulse wakes settled humanoid ragdoll and re-settles cleanly', () => {
  const rg = createHumanoidRagdoll(12, 0, 0, 0, 'torso', true, false, 1.0);
  assert.equal(rg.settled, true);
  const startX = rg.x;
  applyHumanoidRagdollImpulse(rg, 0, 2.5, 0.5, 0.0, 'limb');
  assert.equal(rg.settled, false);
  for (let i = 0; i < 180; i++) {
    stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0);
  }
  assert.equal(rg.settled, true);
  assert.ok(rg.x > startX + 0.05, 'expected hit impulse to shift corpse');
});

test('quadruped and snake ragdolls settle smoothly with mass scaling', () => {
  const bear = createQuadrupedRagdoll(5, 0, 0.62, false, 1.5, 0.4, false);
  const hare = createQuadrupedRagdoll(5, 0, 0.22, false, 1.5, 0.4, false);
  assert.ok(bear.mass > hare.mass);

  for (let i = 0; i < 200; i++) {
    stepQuadrupedRagdoll(bear, 1 / 60, 0, 0.08, 0.05);
    stepQuadrupedRagdoll(hare, 1 / 60, 0, 0.08, 0.05);
  }
  assert.equal(bear.settled, true);
  assert.equal(hare.settled, true);
  assert.ok(Math.abs(bear.rz) > 1.2);
  assert.ok(bear.x < hare.x || Math.abs(bear.vx) === 0);

  applyQuadrupedRagdollImpulse(bear, 0, 2.0, 0.4, 0.2);
  assert.equal(bear.settled, false);

  const snake = createQuadrupedRagdoll(9, 0, 0.14, true, 0.8, 0.2, false);
  for (let i = 0; i < 150; i++) {
    stepQuadrupedRagdoll(snake, 1 / 60, 0, 0, 0);
  }
  assert.equal(snake.settled, true);
  assert.ok(Math.abs(snake.rz) < 0.3, `snake should stay flat, got rz=${snake.rz}`);
});

test('sampleBodySlope returns pitch and roll matching terrain incline', () => {
  const slopeFn = (wx: number, wz: number) => wx * 0.2 + wz * 0.3;
  const s = sampleBodySlope(0, 0, 0, 0, 0, 0, 0, 1, 0.7, 0.3, slopeFn);
  assert.ok(Math.abs(s.slopePitch) > 0.15);
  assert.ok(Math.abs(s.slopeRoll) > 0.1);
  assert.ok(Number.isFinite(s.floorDeltaY));
});

test('evaluateLimbDismemberment makes raiders, NPCs, and wildlife tougher than zombies', () => {
  // Non-gore light weapon never severs anyone
  assert.equal(
    evaluateLimbDismemberment({ targetKind: 'infected', weaponCode: 'wpn_9mm_pistol', isCorpse: true }).allowed,
    false,
  );

  // Zombies lose limbs readily on a single gore-capable rifle hit
  const z1 = evaluateLimbDismemberment({
    targetKind: 'infected',
    weaponCode: 'wpn_308_bolt',
    kineticEnergyJ: 1600,
    isCorpse: true,
    priorLimbHits: 0,
  });
  assert.equal(z1.allowed, true);
  assert.equal(z1.severed, true);

  // Living raiders & town NPCs resist the first rifle hit to a limb, then sever on repeat/heavy hits
  const r1 = evaluateLimbDismemberment({
    targetKind: 'raider',
    weaponCode: 'wpn_308_bolt',
    kineticEnergyJ: 1600,
    isCorpse: false,
    priorLimbHits: 0,
  });
  assert.equal(r1.allowed, true);
  assert.equal(r1.severed, false);

  const r2 = evaluateLimbDismemberment({
    targetKind: 'raider',
    weaponCode: 'wpn_308_bolt',
    kineticEnergyJ: 1600,
    isCorpse: false,
    priorLimbHits: r1.nextLimbHits,
  });
  assert.equal(r2.severed, false);

  const r3 = evaluateLimbDismemberment({
    targetKind: 'raider',
    weaponCode: 'wpn_308_bolt',
    kineticEnergyJ: 1600,
    isCorpse: false,
    priorLimbHits: r2.nextLimbHits,
  });
  assert.equal(r3.severed, true);

  // Downed NPC corpse severs on shotgun blast (overkill weight 2 vs corpse requirement 2)
  const nCorpse = evaluateLimbDismemberment({
    targetKind: 'npc',
    weaponCode: 'wpn_pump_12ga',
    kineticEnergyJ: 2200,
    isCorpse: true,
    priorLimbHits: 0,
  });
  assert.equal(nCorpse.severed, true);

  // Large wildlife (bear) takes more hits than small wildlife
  const bear1 = evaluateLimbDismemberment({
    targetKind: 'wildlife',
    weaponCode: 'wpn_308_bolt',
    kineticEnergyJ: 1600,
    isCorpse: true,
    toughnessScale: 1.65,
    priorLimbHits: 0,
  });
  assert.equal(bear1.allowed, true);
  assert.equal(bear1.severed, false);
  const bear3 = evaluateLimbDismemberment({
    targetKind: 'wildlife',
    weaponCode: 'wpn_308_bolt',
    kineticEnergyJ: 1600,
    isCorpse: true,
    toughnessScale: 1.65,
    priorLimbHits: 2,
  });
  assert.equal(bear3.severed, true);
});
