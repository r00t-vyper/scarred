import assert from 'node:assert/strict';
import test from 'node:test';
import { ScopeSwayController, sanitizeDt, wrapAngleRad } from './scopeSway';

test('sanitizeDt clamps spikes and guards zero/negative/NaN dt', () => {
  assert.equal(sanitizeDt(0), 0);
  assert.equal(sanitizeDt(-0.2), 0);
  assert.equal(sanitizeDt(NaN), 0);
  assert.equal(sanitizeDt(Infinity), 0);
  assert.equal(sanitizeDt(1.5), 0.05);
  assert.equal(sanitizeDt(0.016), 0.016);
});

test('wrapAngleRad keeps angles strictly inside [-PI, PI] without snapping', () => {
  assert.ok(Math.abs(wrapAngleRad(Math.PI * 2)) < 1e-9);
  assert.ok(Math.abs(wrapAngleRad(-Math.PI * 2)) < 1e-9);
  assert.ok(wrapAngleRad(Math.PI + 0.25) < 0);
  assert.ok(wrapAngleRad(-Math.PI - 0.25) > 0);
  assert.equal(wrapAngleRad(NaN), 0);
});

test('ScopeSwayController blends smoothly, guards zero FOV, and resets cleanly on swap/exit', () => {
  const ctrl = new ScopeSwayController();

  // Hipfire returns exact zero
  const hip = ctrl.update({
    dt: 0.016,
    isAiming: false,
    weaponKey: 'wpn_ranch_3006_bolt:sniper_8x',
    isZoomedOptic: true,
    swayFactor: 1.0,
    cameraFovDeg: 0, // intentionally invalid
    viewportHeightPx: 900,
  });
  assert.equal(hip.pxX, 0);
  assert.equal(hip.pxY, 0);
  assert.equal(hip.adsBlend, 0);

  // ADS blend-in is gradual and finite even with zero/NaN FOV
  const first = ctrl.update({
    dt: 0.016,
    isAiming: true,
    weaponKey: 'wpn_ranch_3006_bolt:sniper_8x',
    isZoomedOptic: true,
    swayFactor: 1.0,
    cameraFovDeg: 0,
    viewportHeightPx: 900,
  });
  assert.ok(first.adsBlend > 0 && first.adsBlend < 0.5);
  assert.ok(Number.isFinite(first.pxX) && Number.isFinite(first.pxY));

  // After sustained ADS, sway stays bounded & finite (no runaway drift)
  let maxMag = 0;
  for (let i = 0; i < 600; i++) {
    const out = ctrl.update({
      dt: 1 / 60,
      isAiming: true,
      weaponKey: 'wpn_ranch_3006_bolt:sniper_8x',
      isZoomedOptic: true,
      swayFactor: 1.0,
      cameraFovDeg: 28,
      viewportHeightPx: 900,
    });
    assert.ok(Math.abs(out.pxX) <= 48 && Math.abs(out.pxY) <= 48);
    maxMag = Math.max(maxMag, Math.hypot(out.pxX, out.pxY));
  }
  assert.ok(maxMag > 0.2, 'Zoomed optic should exhibit subtle visible sway');

  // Breath hold stabilizes sway amplitude noticeably
  const normalSamples: number[] = [];
  const breathSamples: number[] = [];
  const ctrlNormal = new ScopeSwayController();
  const ctrlBreath = new ScopeSwayController();
  for (let i = 0; i < 180; i++) {
    const a = ctrlNormal.update({
      dt: 1 / 60,
      isAiming: true,
      weaponKey: 'rifle:sniper_8x',
      isZoomedOptic: true,
      swayFactor: 1.0,
      breathHeld: false,
      cameraFovDeg: 28,
      viewportHeightPx: 900,
    });
    const b = ctrlBreath.update({
      dt: 1 / 60,
      isAiming: true,
      weaponKey: 'rifle:sniper_8x',
      isZoomedOptic: true,
      swayFactor: 1.0,
      breathHeld: true,
      cameraFovDeg: 28,
      viewportHeightPx: 900,
    });
    if (i >= 90) {
      normalSamples.push(Math.hypot(a.pxX, a.pxY));
      breathSamples.push(Math.hypot(b.pxX, b.pxY));
    }
  }
  const avgNormal = normalSamples.reduce((s, v) => s + v, 0) / normalSamples.length;
  const avgBreath = breathSamples.reduce((s, v) => s + v, 0) / breathSamples.length;
  assert.ok(avgBreath < avgNormal * 0.5, `breath hold (${avgBreath}) should strongly dampen sway (${avgNormal})`);

  // Weapon swap resets blend and residual drift immediately
  const swapped = ctrl.update({
    dt: 0,
    isAiming: false,
    weaponKey: 'wpn_9mm_pistol:none',
    isZoomedOptic: false,
    swayFactor: 1.0,
    cameraFovDeg: 68,
    viewportHeightPx: 900,
  });
  assert.equal(swapped.adsBlend, 0);
  assert.equal(swapped.pxX, 0);
  assert.equal(swapped.pxY, 0);
  assert.equal(swapped.yawOffsetRad, 0);
  assert.equal(swapped.pitchOffsetRad, 0);
});

test('ScopeSwayController behaves consistently across 30 FPS and 120 FPS', () => {
  const c30 = new ScopeSwayController();
  const c120 = new ScopeSwayController();
  for (let i = 0; i < 30; i++) {
    c30.update({ dt: 1 / 30, isAiming: true, weaponKey: 'k:4x', isZoomedOptic: true, swayFactor: 1, cameraFovDeg: 35, viewportHeightPx: 900 });
  }
  for (let i = 0; i < 120; i++) {
    c120.update({ dt: 1 / 120, isAiming: true, weaponKey: 'k:4x', isZoomedOptic: true, swayFactor: 1, cameraFovDeg: 35, viewportHeightPx: 900 });
  }
  assert.ok(Math.abs(c30.getAdsBlend() - c120.getAdsBlend()) < 0.02);
});
