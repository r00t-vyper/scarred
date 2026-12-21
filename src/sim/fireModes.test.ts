import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeFallFeedback,
  cycleFireMode,
  detectNewlyFracturedZone,
  formatFireModeLabel,
  getBurstRoundCount,
  getDefaultFireMode,
  getWeaponFireModes,
  isHoldToFireMode,
  resolveFireMode,
} from './fireModes';

test('select-fire rifles and SMGs expose auto/burst/semi modes properly', () => {
  assert.deepEqual(getWeaponFireModes('wpn_mp5_smg'), ['auto', 'burst', 'semi']);
  assert.equal(getDefaultFireMode('wpn_mp5_smg'), 'auto');
  assert.equal(cycleFireMode('wpn_mp5_smg', 'auto'), 'burst');
  assert.equal(cycleFireMode('wpn_mp5_smg', 'burst'), 'semi');
  assert.equal(cycleFireMode('wpn_mp5_smg', 'semi'), 'auto');

  assert.equal(getDefaultFireMode('wpn_famas_f1_556'), 'burst');
  assert.equal(getBurstRoundCount('wpn_famas_f1_556', 'burst'), 3);
  assert.equal(getBurstRoundCount('wpn_vector_45_smg', 'burst'), 2);
  assert.equal(getBurstRoundCount('wpn_famas_f1_556', 'semi'), 1);

  assert.equal(isHoldToFireMode('auto'), true);
  assert.equal(isHoldToFireMode('burst'), false);
  assert.equal(isHoldToFireMode('semi'), false);

  assert.equal(formatFireModeLabel('auto'), 'AUTO');
  assert.equal(formatFireModeLabel('burst'), 'BURST');
  assert.equal(formatFireModeLabel('semi'), 'SEMI');
});

test('semi-only weapons stay locked on semi', () => {
  assert.deepEqual(getWeaponFireModes('wpn_9mm_pistol'), ['semi']);
  assert.equal(cycleFireMode('wpn_9mm_pistol', 'semi'), 'semi');
  assert.equal(resolveFireMode('wpn_m24_sniper_308', 'auto'), 'semi');
});

test('computeFallFeedback scales dip, shake, chromatic aberration, and fracture threshold', () => {
  const tiny = computeFallFeedback(0.5);
  assert.equal(tiny.landingDip, 0);
  assert.equal(tiny.traumaAdd, 0);
  assert.equal(tiny.chromaticAberration, 0);
  assert.equal(tiny.causesFracture, false);

  const jump = computeFallFeedback(5.5);
  assert.ok(jump.landingDip > 0.2);
  assert.ok(jump.camDipMeters > 0.04);
  assert.equal(jump.chromaticAberration, 0);
  assert.equal(jump.causesFracture, false);

  const hard = computeFallFeedback(12.2);
  assert.ok(hard.landingDip > jump.landingDip);
  assert.ok(hard.traumaAdd > jump.traumaAdd);
  assert.ok(hard.chromaticAberration > 0.4);
  assert.ok(hard.chromaticDurationSec >= 1.0);
  assert.equal(hard.causesFracture, false);

  const broken = computeFallFeedback(16.0);
  assert.equal(broken.causesFracture, true);
  assert.ok(broken.chromaticAberration > hard.chromaticAberration);
  assert.ok(broken.camDipMeters > hard.camDipMeters);
});

test('detectNewlyFracturedZone identifies fresh fractures accurately', () => {
  const before = { leftLeg: false, rightLeg: false, leftArm: true };
  const afterNone = {
    leftLeg: { fractured: false },
    rightLeg: { fractured: false },
    leftArm: { fractured: true },
  };
  assert.deepEqual(detectNewlyFracturedZone(before, afterNone), { zone: null, isLeg: false });

  const afterLeg = {
    leftLeg: { fractured: true },
    rightLeg: { fractured: false },
    leftArm: { fractured: true },
  };
  assert.deepEqual(detectNewlyFracturedZone(before, afterLeg), { zone: 'leftLeg', isLeg: true });

  const afterArm = {
    leftLeg: { fractured: false },
    rightLeg: { fractured: false },
    rightArm: { fractured: true },
    leftArm: { fractured: true },
  };
  assert.deepEqual(detectNewlyFracturedZone(before, afterArm), { zone: 'rightArm', isLeg: false });
});
