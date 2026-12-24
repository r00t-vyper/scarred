import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HR,
  QR,
  HUMANOID_DIMS_STANDARD,
  createHumanoidRagdoll,
  stepHumanoidRagdoll,
  createQuadrupedRagdoll,
  stepQuadrupedRagdoll,
  setRagdollWaterHooks,
} from './ragdollPhysics';

test('humanoid ragdoll floats near waterline and triggers splash on entry', () => {
  const splashes: Array<{ x: number; wy: number; z: number; intensity: number }> = [];
  const waterY = 5.0;
  const ground = () => -20; // deep riverbed well below water surface
  setRagdollWaterHooks(
    () => waterY,
    (x, wy, z, intensity) => {
      splashes.push({ x, wy, z, intensity });
    },
  );
  try {
    const rg = createHumanoidRagdoll(
      301,
      0,
      0,
      0.2,
      'torso',
      false,
      false,
      1.0,
      10,
      waterY + 1.8,
      20,
      HUMANOID_DIMS_STANDARD,
      undefined,
      ground,
    );
    for (let i = 0; i < 180; i++) {
      stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, ground);
    }
    assert.ok(splashes.length >= 1, `expected splash callback on entry, got ${splashes.length}`);
    assert.ok(splashes[0].intensity >= 0.25, `expected meaningful splash intensity, got ${splashes[0].intensity}`);
    const pelvisY = rg.particles[HR.PELVIS].y;
    assert.ok(Number.isFinite(pelvisY), 'pelvis y must stay finite');
    assert.ok(
      pelvisY >= waterY - 0.55 && pelvisY <= waterY + 0.65,
      `expected humanoid ragdoll to float near waterY=${waterY}, got pelvisY=${pelvisY.toFixed(3)}`,
    );
  } finally {
    setRagdollWaterHooks(null, null);
  }
});

test('quadruped animal ragdoll floats near waterline and triggers splash', () => {
  const splashes: Array<{ intensity: number }> = [];
  const waterY = 8.0;
  const ground = () => -20;
  setRagdollWaterHooks(
    () => waterY,
    (_x, _wy, _z, intensity) => {
      splashes.push({ intensity });
    },
  );
  try {
    const rg = createQuadrupedRagdoll(
      404,
      0.4,
      0.32,
      false,
      0.3,
      -0.2,
      false,
      0,
      waterY + 1.6,
      0,
      1.2,
      undefined,
      undefined,
      undefined,
      ground,
    );
    for (let i = 0; i < 180; i++) {
      stepQuadrupedRagdoll(rg, 1 / 60, 0, 0, 0, ground);
    }
    assert.ok(splashes.length >= 1, 'expected animal ragdoll water splash');
    const midY = rg.particles[QR.CHEST].y;
    assert.ok(
      midY >= waterY - 0.65 && midY <= waterY + 0.65,
      `expected animal ragdoll to float near waterY=${waterY}, got chestY=${midY.toFixed(3)}`,
    );
  } finally {
    setRagdollWaterHooks(null, null);
  }
});

test('slowly settling ragdoll into water still triggers a gentle splash', () => {
  const splashes: number[] = [];
  const waterY = 3.0;
  const ground = () => -20;
  setRagdollWaterHooks(
    () => waterY,
    (_x, _wy, _z, intensity) => {
      splashes.push(intensity);
    },
  );
  try {
    const rg = createHumanoidRagdoll(
      505,
      0,
      0,
      0.05,
      'torso',
      false,
      false,
      1.0,
      0,
      waterY + 0.15,
      0,
      HUMANOID_DIMS_STANDARD,
      undefined,
      ground,
    );
    for (let i = 0; i < 90; i++) {
      stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, ground);
    }
    assert.ok(splashes.length >= 1, 'expected splash even for a gentle drop into water');
  } finally {
    setRagdollWaterHooks(null, null);
  }
});
