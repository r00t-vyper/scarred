import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HR,
  HUMANOID_DIMS_INFECTED,
  HUMANOID_DIMS_STANDARD,
  QR,
  applyHumanoidRagdollImpulse,
  applyQuadrupedRagdollImpulse,
  createHumanoidRagdoll,
  createQuadrupedRagdoll,
  sampleBodySlope,
  stepHumanoidRagdoll,
  stepQuadrupedRagdoll,
} from './ragdollPhysics';
import { computeGunshotRapidFireScale, selectGunshotLayers } from '../engine/audio';
import { evaluateLimbDismemberment } from './combatRules';

test('humanoid Verlet ragdoll keeps bones rigid, collides per-particle with slope, and settles', () => {
  const slopeFn = (wx: number, wz: number) => 0.5 + wx * 0.12 + wz * 0.1;
  const rg = createHumanoidRagdoll(
    42, 0.3, 2.2, 1.1, 'head', false, false, 1.0,
    2.0, slopeFn(2.0, 3.0), 3.0, HUMANOID_DIMS_STANDARD, undefined, slopeFn,
  );
  assert.equal(rg.settled, false);
  assert.equal(rg.particles.length, 16);

  const restBoneLens = rg.constraints
    .filter((c) => !c.structural)
    .map((c) => ({ a: c.a, b: c.b, rest: c.restLen }));

  for (let i = 0; i < 320; i++) {
    stepHumanoidRagdoll(rg, 1 / 60, 0, 0.1, -0.05, slopeFn);
    assert.ok(Number.isFinite(rg.x) && Number.isFinite(rg.y) && Number.isFinite(rg.z));
    for (const pt of rg.particles) {
      if (!pt.active) continue;
      const gY = slopeFn(pt.x, pt.z);
      assert.ok(pt.y >= gY + pt.radius - 0.02, `particle clipped below ground: y=${pt.y}, gY=${gY}`);
    }
    for (const bone of restBoneLens) {
      const pa = rg.particles[bone.a];
      const pb = rg.particles[bone.b];
      if (!pa.active || !pb.active) continue;
      const len = Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
      assert.ok(Math.abs(len - bone.rest) < 0.06, `bone stretched: ${len} vs rest ${bone.rest}`);
    }
  }
  assert.equal(rg.settled, true);
  // Torso should have fallen onto the ground rather than standing upright
  const pel = rg.particles[HR.PELVIS];
  const che = rg.particles[HR.CHEST];
  assert.ok(Math.abs(che.y - pel.y) < 0.38, `expected collapsed horizontal torso, got dy=${che.y - pel.y}`);
});

test('crawler ragdoll initializes prone without snapping upright and respects infected handedness', () => {
  const rg = createHumanoidRagdoll(
    7, 0, 0.5, 0.2, 'torso', false, true, 0.85,
    0, 0, 0, HUMANOID_DIMS_INFECTED,
  );
  assert.equal(rg.isCrawler, true);
  assert.equal(rg.leftSign, -1);
  assert.ok(rg.particles[HR.CHEST].y < 0.45, `crawler chest should start prone/low, got y=${rg.particles[HR.CHEST].y}`);
  for (let i = 0; i < 240; i++) {
    stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, () => 0);
  }
  assert.equal(rg.settled, true);
  assert.ok(rg.particles[HR.PELVIS].y >= 0.12);
});

test('hit-localized corpse impulse wakes ragdoll, kicks target bone hardest, and respects solid walls', () => {
  const rg = createHumanoidRagdoll(12, 0, 0, 0, 'torso', true, false, 1.0, 0, 0, 0, HUMANOID_DIMS_STANDARD, undefined, () => 0);
  assert.equal(rg.settled, true);
  const headBeforeX = rg.particles[HR.HEAD].x;
  const footBeforeX = rg.particles[HR.L_FOOT].x;
  const head = rg.particles[HR.HEAD];

  // Shoot directly at the head particle in +X direction
  applyHumanoidRagdollImpulse(rg, 0, 4.5, 0.9, 0.0, 'head', head.x, head.y, head.z);
  assert.equal(rg.settled, false);
  for (let i = 0; i < 8; i++) {
    stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, () => 0);
  }
  const headDelta = Math.abs(rg.particles[HR.HEAD].x - headBeforeX);
  const footDelta = Math.abs(rg.particles[HR.L_FOOT].x - footBeforeX);
  assert.ok(headDelta > footDelta, `expected head impulse to move head (${headDelta}) more than foot (${footDelta})`);

  // Solid wall at x >= 2.0 should prevent particles from tunneling into wall
  const wallSolid = (wx: number, wy: number) => wx >= 2.0 && wy < 2.0;
  for (let i = 0; i < 240; i++) {
    stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, () => 0, wallSolid);
  }
  assert.equal(rg.settled, true);
  assert.ok(rg.particles[HR.PELVIS].x < 2.02);
});

test('severed limbs decouple cleanly without breaking humanoid Verlet solver', () => {
  const rg = createHumanoidRagdoll(
    99, 0.5, 1.6, 0.8, 'limb', false, false, 1.0,
    0, 0, 0, HUMANOID_DIMS_STANDARD,
    { head: true, leftArm: true, rightLeg: true },
    () => 0,
  );
  assert.equal(rg.particles[HR.HEAD].active, false);
  assert.equal(rg.particles[HR.L_ELBOW].active, false);
  assert.equal(rg.particles[HR.L_HAND].active, false);
  assert.equal(rg.particles[HR.R_KNEE].active, false);
  assert.equal(rg.particles[HR.R_FOOT].active, false);
  for (let i = 0; i < 260; i++) {
    stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, () => 0);
    assert.ok(Number.isFinite(rg.particles[HR.PELVIS].y));
  }
  assert.equal(rg.settled, true);
});

test('quadruped and serpentine snake Verlet ragdolls settle smoothly with mass scaling', () => {
  const bear = createQuadrupedRagdoll(5, 0, 0.62, false, 1.5, 0.4, false, 0, 0, 0, 1.8, undefined, undefined, undefined, () => 0);
  const hare = createQuadrupedRagdoll(5, 0, 0.22, false, 1.5, 0.4, false, 0, 0, 0, 0.55, undefined, undefined, undefined, () => 0);
  assert.ok(bear.mass > hare.mass);
  assert.equal(bear.particles.length, 13);

  for (let i = 0; i < 280; i++) {
    stepQuadrupedRagdoll(bear, 1 / 60, 0, 0.08, 0.05, () => 0);
    stepQuadrupedRagdoll(hare, 1 / 60, 0, 0.08, 0.05, () => 0);
  }
  assert.equal(bear.settled, true);
  assert.equal(hare.settled, true);
  // Bear shoulder & hip heights should have dropped toward floor
  assert.ok(bear.particles[QR.SPINE].y < 0.75);

  applyQuadrupedRagdollImpulse(bear, 0, 3.0, 0.7, 0.2, bear.particles[QR.HEAD].x, bear.particles[QR.HEAD].y, bear.particles[QR.HEAD].z);
  assert.equal(bear.settled, false);

  const snake = createQuadrupedRagdoll(9, 0, 0.14, true, 0.8, 0.2, false, 0, 0, 0, 1.2, undefined, undefined, undefined, () => 0);
  assert.equal(snake.particles.length, 6);
  for (let i = 0; i < 220; i++) {
    stepQuadrupedRagdoll(snake, 1 / 60, 0, 0, 0, () => 0);
  }
  assert.equal(snake.settled, true);
  assert.ok(snake.particles[0].y >= 0.03 && snake.particles[0].y < 0.2);
});

test('sampleBodySlope returns pitch and roll matching terrain incline', () => {
  const slopeFn = (wx: number, wz: number) => wx * 0.2 + wz * 0.3;
  const s = sampleBodySlope(0, 0, 0, 0, 0, 0, 0, 1, 0.7, 0.3, slopeFn);
  assert.ok(Math.abs(s.slopePitch) > 0.15);
  assert.ok(Math.abs(s.slopeRoll) > 0.1);
  assert.ok(Number.isFinite(s.floorDeltaY));
});

test('rapid-fire gunshot scaling attenuates cleanly and sheds secondary layers under burst load', () => {
  assert.equal(computeGunshotRapidFireScale(0), 1.0);
  assert.equal(computeGunshotRapidFireScale(1), 1.0);
  assert.ok(computeGunshotRapidFireScale(6) < 1.0 && computeGunshotRapidFireScale(6) >= 0.56);
  assert.equal(computeGunshotRapidFireScale(999), 0.56);

  assert.deepEqual(selectGunshotLayers(1), {
    includeTail: true,
    includeShell: true,
    includeSubOctave: true,
    includeCrack: true,
  });
  assert.deepEqual(selectGunshotLayers(5), {
    includeTail: false,
    includeShell: false,
    includeSubOctave: true,
    includeCrack: true,
  });
  assert.deepEqual(selectGunshotLayers(8), {
    includeTail: false,
    includeShell: false,
    includeSubOctave: false,
    includeCrack: true,
  });
  assert.deepEqual(selectGunshotLayers(12), {
    includeTail: false,
    includeShell: false,
    includeSubOctave: false,
    includeCrack: false,
  });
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
