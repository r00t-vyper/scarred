import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRecoilImpulse,
  computeAlignedAdsY,
  computeEyeBoxOffset,
  computeSightAlignmentError,
  createRecoilSpringState,
  getGunRecoilProfile,
  IRON_SIGHT_SPECS,
  isPipScopeVisual,
  PIP_SCOPE_SPECS,
  stepRecoilSpring,
} from './gunplayMetrics';

test('all IRON_SIGHT_SPECS entries align dead-center at ADS with zero error', () => {
  const entries = Object.entries(IRON_SIGHT_SPECS);
  assert.ok(entries.length >= 34, `expected >=34 firearm specs, got ${entries.length}`);
  for (const [id, spec] of entries) {
    assert.ok(spec, `missing spec for ${id}`);
    assert.ok(Number.isFinite(spec.sightlineY), `${id} sightlineY not finite`);
    assert.ok(spec.sightlineY >= 0.03 && spec.sightlineY <= 0.14, `${id} sightlineY out of range: ${spec.sightlineY}`);
    assert.ok(spec.frontZ < spec.rearZ, `${id} frontZ must sit ahead of rearZ`);
    const adsY = computeAlignedAdsY(spec);
    assert.equal(adsY, -spec.sightlineY, `${id} adsY should negate sightlineY`);
    const err = computeSightAlignmentError(spec.sightlineY, spec.sightlineY, adsY);
    assert.equal(err, 0, `${id} expected 0 alignment error, got ${err}`);
  }
});

test('stepRecoilSpring is stable, bounded, and returns to zero across 30/60/120 FPS', () => {
  const fpsList = [30, 60, 120];
  for (const mode of ['barrett_50', 'm24_sniper', 'shotgun_12ga', 'akm_762', 'pistol_9mm', 'trail_22lr']) {
    const prof = getGunRecoilProfile(mode);
    for (const fps of fpsList) {
      const dt = 1 / fps;
      const st = createRecoilSpringState();
      applyRecoilImpulse(st, prof, 1.0, 0.4, -0.6);
      assert.ok(st.vz > 0 && st.vpitch > 0 && st.eyeBoxDisturb > 0);
      let maxZ = 0;
      let maxPitch = 0;
      for (let i = 0; i < fps * 2; i++) {
        stepRecoilSpring(st, prof, dt);
        assert.ok(Number.isFinite(st.z) && Number.isFinite(st.pitch) && Number.isFinite(st.yaw) && Number.isFinite(st.roll));
        assert.ok(st.z <= 0.19 && st.z >= -0.025);
        assert.ok(st.pitch <= 0.36 && st.pitch >= -0.06);
        maxZ = Math.max(maxZ, st.z);
        maxPitch = Math.max(maxPitch, st.pitch);
      }
      assert.ok(maxZ > 0.005 && maxPitch > 0.01, `${mode}@${fps}fps should kick visibly`);
      assert.ok(Math.abs(st.z) < 0.002 && Math.abs(st.pitch) < 0.004, `${mode}@${fps}fps should settle to center`);
      assert.ok(st.eyeBoxDisturb < 0.01, `${mode}@${fps}fps eyeBoxDisturb should settle`);
    }
  }
});

test('stepRecoilSpring handles zero dt and NaN safely', () => {
  const st = createRecoilSpringState();
  const prof = getGunRecoilProfile('akm_762');
  applyRecoilImpulse(st, prof, Number.NaN, Number.POSITIVE_INFINITY, Number.NaN);
  assert.ok(Number.isFinite(st.vz) && Number.isFinite(st.vpitch));
  const vz0 = st.vz;
  stepRecoilSpring(st, prof, 0);
  assert.equal(st.vz, vz0);
  stepRecoilSpring(st, prof, Number.NaN);
  assert.equal(st.vz, vz0);
});

test('PIP_SCOPE_SPECS have valid optical magnification and outer periphery FOV', () => {
  const keys = Object.keys(PIP_SCOPE_SPECS);
  assert.equal(keys.length, 6);
  for (const k of keys) {
    assert.equal(isPipScopeVisual(k), true);
    const spec = PIP_SCOPE_SPECS[k as keyof typeof PIP_SCOPE_SPECS];
    assert.ok(spec.magnification >= 2 && spec.magnification <= 12);
    assert.ok(spec.pipFovDeg > 0 && spec.pipFovDeg < spec.outerAdsFovDeg, `${k} inner FOV must be narrower than outer FOV`);
    assert.ok(spec.outerAdsFovDeg >= 24 && spec.outerAdsFovDeg <= 52, `${k} outer FOV should zoom screen into optic`);
    assert.ok(spec.vignetteStrength >= 0.4 && spec.vignetteStrength <= 1.2);
  }
  assert.equal(isPipScopeVisual('red_dot'), false);
  assert.equal(isPipScopeVisual('holo'), false);
  assert.equal(isPipScopeVisual('none'), false);
  assert.equal(isPipScopeVisual(undefined), false);
});

test('computeEyeBoxOffset clamps extremes and guards NaN inputs', () => {
  const calm = computeEyeBoxOffset(0, 0, 0, 0, 1.0);
  assert.equal(calm.x, 0);
  assert.equal(calm.y, 0);
  assert.ok(calm.shadowRadius >= 0.85 && calm.shadowRadius <= 1.0);

  const extreme = computeEyeBoxOffset(99, -99, 50, -50, 2.0);
  assert.ok(Math.abs(extreme.x) <= 0.42);
  assert.ok(Math.abs(extreme.y) <= 0.42);
  assert.ok(extreme.shadowRadius >= 0.56 && extreme.shadowRadius <= 1.0);

  const bad = computeEyeBoxOffset(Number.NaN, Number.NaN, Number.NaN, Number.NaN, Number.NaN);
  assert.ok(Number.isFinite(bad.x) && Number.isFinite(bad.y) && Number.isFinite(bad.shadowRadius));
});
