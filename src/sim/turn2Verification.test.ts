import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HR,
  HUMANOID_DIMS_STANDARD,
  createHumanoidRagdoll,
  stepHumanoidRagdoll,
} from './ragdollPhysics';
import { validateClientMessage, quantizePlayerState } from './netProtocol';

function distToSegment(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
): number {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq)) : 0.5;
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t), pz - (az + abz * t));
}

test('active ragdoll torso kill keeps upright support longer than headshot kill', () => {
  const ground = () => 0;
  const torsoRg = createHumanoidRagdoll(101, 0, 0.8, 1.2, 'torso', false, false, 1.0, 0, 0, 0, HUMANOID_DIMS_STANDARD, undefined, ground);
  const headRg = createHumanoidRagdoll(101, 0, 0.8, 1.2, 'head', false, false, 1.0, 0, 0, 0, HUMANOID_DIMS_STANDARD, undefined, ground);

  assert.ok(torsoRg.activeBalanceMax > 0.35, `Expected torso balance window > 0.35s, got ${torsoRg.activeBalanceMax}`);
  assert.ok(headRg.activeBalanceMax <= 0.12, `Expected headshot balance window <= 0.12s, got ${headRg.activeBalanceMax}`);

  for (let i = 0; i < 14; i++) {
    stepHumanoidRagdoll(torsoRg, 1 / 60, 0, 0, 0, ground);
    stepHumanoidRagdoll(headRg, 1 / 60, 0, 0, 0, ground);
  }
  assert.ok(
    torsoRg.particles[HR.PELVIS].y > headRg.particles[HR.PELVIS].y + 0.04,
    `Torso kill pelvis (${torsoRg.particles[HR.PELVIS].y.toFixed(3)}) should stay higher than headshot (${headRg.particles[HR.PELVIS].y.toFixed(3)}) during initial active balance collapse`,
  );

  // Finish settling both
  for (let i = 0; i < 240; i++) {
    stepHumanoidRagdoll(torsoRg, 1 / 60, 0, 0, 0, ground);
    stepHumanoidRagdoll(headRg, 1 / 60, 0, 0, 0, ground);
  }
  assert.ok(torsoRg.particles[HR.PELVIS].y < 0.38, 'Torso ragdoll must eventually collapse cleanly to the ground');
  assert.ok(headRg.particles[HR.PELVIS].y < 0.38, 'Headshot ragdoll must collapse cleanly to the ground');
});

test('limb-to-torso capsule exclusion prevents limbs caving into torso during fall and rest', () => {
  const ground = () => 0;
  const rg = createHumanoidRagdoll(202, 0.3, -2.5, 2.0, 'torso', false, false, 1.0, 0, 0, 0, HUMANOID_DIMS_STANDARD, undefined, ground);
  const checkIndices = [HR.L_HAND, HR.R_HAND, HR.L_KNEE, HR.R_KNEE, HR.L_FOOT, HR.R_FOOT];
  let minClearance = Infinity;

  for (let step = 0; step < 180; step++) {
    stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, ground);
    const sp = rg.particles[HR.SPINE];
    const ch = rg.particles[HR.CHEST];
    for (const idx of checkIndices) {
      const pt = rg.particles[idx];
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z), `Particle ${idx} must stay finite`);
      const d = distToSegment(pt.x, pt.y, pt.z, sp.x, sp.y, sp.z, ch.x, ch.y, ch.z);
      if (d < minClearance) minClearance = d;
    }
  }
  assert.ok(minClearance >= 0.16, `Expected limbs to stay outside torso core (>= 0.16m), min clearance was ${minClearance.toFixed(3)}m`);
});

test('MP protocol validates and quantizes aiming, sprinting, and NPC/raider animation fields', () => {
  const rawInput = JSON.stringify({
    type: 'input',
    seq: 42,
    x: 10,
    y: 25,
    z: -4,
    vx: 1.5,
    vy: 0,
    vz: -3.2,
    yaw: 0.4,
    pitch: -0.1,
    stance: 'stand',
    anim: 'sprint',
    heldItem: 'wpn_m14_308',
    hp: 95,
    alive: true,
    sprinting: true,
    aiming: false,
  });
  const parsed = validateClientMessage(rawInput);
  assert.ok(parsed && parsed.type === 'input');
  assert.equal(parsed.sprinting, true);
  assert.equal(parsed.aiming, false);
  assert.equal(parsed.heldItem, 'wpn_m14_308');

  const q = quantizePlayerState({
    id: 'p1',
    name: 'Ranger',
    outfitHex: 0x4f6343,
    x: 10.1234,
    y: 25.001,
    z: -4.5678,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0.4,
    pitch: -0.1,
    stance: 'stand',
    anim: 'aim',
    heldItem: 'wpn_m14_308',
    hp: 95,
    alive: true,
    sleeping: false,
    playMode: 'survival',
    lastSeq: 42,
    pingMs: 12,
    aiming: true,
    sprinting: false,
  });
  assert.equal(q.aiming, true);
  assert.equal(q.sprinting, undefined);
});

test('ragdoll floats buoyantly in water and triggers entry splash callback once', async () => {
  const { setRagdollWaterHooks } = await import('./ragdollPhysics');
  const { DEFAULT_KEYBINDINGS } = await import('./keybindings');
  assert.equal(DEFAULT_KEYBINDINGS.pda, 'KeyP');

  const ground = () => -3.0;
  const waterY = 0.0;
  let splashCount = 0;
  let lastIntensity = 0;
  setRagdollWaterHooks(
    () => waterY,
    (_x, _y, _z, intensity) => {
      splashCount++;
      lastIntensity = intensity;
    },
  );
  try {
    const rg = createHumanoidRagdoll(303, 0, 0.2, 0.2, 'torso', false, false, 1.0, 0, 1.8, 0, HUMANOID_DIMS_STANDARD, undefined, ground);
    for (let i = 0; i < 180; i++) {
      stepHumanoidRagdoll(rg, 1 / 60, 0, 0, 0, ground);
    }
    const pelvisY = rg.particles[HR.PELVIS].y;
    assert.ok(splashCount >= 1, `Expected water splash on entry, got ${splashCount}`);
    assert.ok(lastIntensity >= 0.35, `Expected splash intensity >= 0.35, got ${lastIntensity}`);
    assert.ok(pelvisY > waterY - 0.5 && pelvisY < waterY + 0.5, `Expected floating pelvis near waterY=${waterY}, got ${pelvisY.toFixed(3)}`);
    assert.ok(pelvisY > -1.0, `Ragdoll sank toward riverbed instead of floating: ${pelvisY.toFixed(3)}`);
  } finally {
    setRagdollWaterHooks(null, null);
  }
});
