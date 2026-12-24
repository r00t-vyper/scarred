import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySwimState,
  computeSwimmingPose,
  createSwimmingPoseOutput,
  type SwimState,
} from './swimmingPose';

test('classifySwimState covers idle float, tread, forward, backward, strafes, and underwater', () => {
  // Facing +Z (yaw = 0)
  assert.equal(classifySwimState(0, 0, 0, 0, false, false), 'float_idle');
  assert.equal(classifySwimState(0, 0.5, 0, 0, false, false), 'tread');
  assert.equal(classifySwimState(0, 0, 0, 0, false, true), 'tread');
  assert.equal(classifySwimState(0, 0, 1.5, 0, false, true), 'forward');
  assert.equal(classifySwimState(0, 0, -1.5, 0, false, true), 'backward');
  assert.equal(classifySwimState(1.5, 0, 0, 0, false, true), 'strafe_left');
  assert.equal(classifySwimState(-1.5, 0, 0, 0, false, true), 'strafe_right');
  assert.equal(classifySwimState(0, 0, 1.5, 0, true, true), 'underwater');

  // Facing +X (yaw = +PI/2): +X is forward, -Z is left
  assert.equal(classifySwimState(1.5, 0, 0, Math.PI / 2, false, true), 'forward');
  assert.equal(classifySwimState(-1.5, 0, 0, Math.PI / 2, false, true), 'backward');
  assert.equal(classifySwimState(0, 0, -1.5, Math.PI / 2, false, true), 'strafe_left');
  assert.equal(classifySwimState(0, 0, 1.5, Math.PI / 2, false, true), 'strafe_right');
});

test('computeSwimmingPose never rolls sideways or outputs NaN across all states and yaws', () => {
  const out = createSwimmingPoseOutput();
  const seenStates = new Set<SwimState>();
  const yaws = [0, 0.5, Math.PI / 2, Math.PI, -Math.PI / 2, 2.3];
  const samples = [
    { vx: 0, vy: 0, vz: 0, uw: false, mv: false },
    { vx: 0, vy: 0.6, vz: 0, uw: false, mv: false },
    { vx: 0, vy: 0, vz: 1.8, uw: false, mv: true },
    { vx: 0, vy: 0, vz: -1.8, uw: false, mv: true },
    { vx: 1.8, vy: 0, vz: 0, uw: false, mv: true },
    { vx: -1.8, vy: 0, vz: 0, uw: false, mv: true },
    { vx: 0, vy: 0, vz: 1.8, uw: true, mv: true },
  ];

  for (const yaw of yaws) {
    const fX = Math.sin(yaw);
    const fZ = Math.cos(yaw);
    const lX = Math.cos(yaw);
    const lZ = -Math.sin(yaw);
    for (const s of samples) {
      // Transform local sample velocity into world space matching yaw
      const wvx = s.vx * lX + s.vz * fX;
      const wvz = s.vx * lZ + s.vz * fZ;
      for (let t = 0; t < 4.0; t += 0.25) {
        computeSwimmingPose(
          { vx: wvx, vy: s.vy, vz: wvz, meshYaw: yaw, timeSec: t, isUnderwater: s.uw, moving: s.mv },
          out,
        );
        seenStates.add(out.state);
        assert.ok(Math.abs(out.bodyRoll) <= 0.06, `excessive sideways roll ${out.bodyRoll} in ${out.state}`);
        for (const v of [
          out.bodyY, out.bodyPitch, out.bodyYawOffset, out.bodyRoll, out.headPitch, out.headYawOffset,
          out.lArmX, out.lArmY, out.lArmZ, out.lElbowX,
          out.rArmX, out.rArmY, out.rArmZ, out.rElbowX,
          out.lLegX, out.lLegZ, out.lKneeX, out.rLegX, out.rLegZ, out.rKneeX,
        ]) {
          assert.ok(Number.isFinite(v), `non-finite value in ${out.state}`);
        }
      }
    }
  }

  for (const st of ['float_idle', 'tread', 'forward', 'backward', 'strafe_left', 'strafe_right', 'underwater'] as const) {
    assert.ok(seenStates.has(st), `missing swim state ${st}`);
  }
});

test('forward swim pitches prone with head lifted above waterline', () => {
  const out = computeSwimmingPose({
    vx: 0,
    vy: 0,
    vz: 2.0,
    meshYaw: 0,
    timeSec: 0.5,
    isUnderwater: false,
    moving: true,
  });
  assert.equal(out.state, 'forward');
  assert.ok(out.bodyPitch > 0.7 && out.bodyPitch < 1.25);
  assert.ok(out.headPitch < -0.5, 'head should lift to stay above water surface');
});
