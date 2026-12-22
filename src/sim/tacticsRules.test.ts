import test from 'node:test';
import assert from 'node:assert/strict';
import {
  testCrawlerHitbox,
  computeSlideSpeedStep,
  computeScopeSway,
  computeSpatialAudioParams,
  computeJumpLandSlidePitch,
} from './tacticsRules';

test('testCrawlerHitbox hits head in front of crawler yaw and limbs behind', () => {
  // Crawler at origin facing +Z (yaw = 0): head sits at ~(+0.84m forward, 0.42m up) matching infectedRenderer.ts
  const headHit = testCrawlerHitbox(0, 0.42, 4, 0, 0, -1, 10, 0, 0, 0, 0);
  assert.equal(headHit.hit, true);
  assert.equal(headHit.zone, 'head');

  // Shot from behind (-Z) hits trailing limbs first
  const rearHit = testCrawlerHitbox(0, 0.26, -4, 0, 0, 1, 10, 0, 0, 0, 0);
  assert.equal(rearHit.hit, true);
  assert.equal(rearHit.zone, 'limbs');

  // High shot at standing-head height misses crawler completely
  const overShot = testCrawlerHitbox(0, 1.5, 4, 0, 0, -1, 10, 0, 0, 0, 0);
  assert.equal(overShot.hit, false);
});

test('computeSlideSpeedStep sustains downhill, slows on flat, and stops uphill', () => {
  const down = computeSlideSpeedStep(7.2, 0.45, 0.05);
  assert.equal(down.keepSliding, true);
  assert.ok(down.nextSpeed >= 7.2, 'downhill slide must maintain or gain speed');

  const flat = computeSlideSpeedStep(7.2, 0, 0.05);
  assert.ok(flat.nextSpeed < 7.2, 'flat slide must decelerate smoothly');

  const up = computeSlideSpeedStep(4.0, -0.4, 0.08);
  assert.equal(up.keepSliding, false, 'uphill slide must stop quickly');
});

test('computeScopeSway scales gently with swayFactor and zoomed optics', () => {
  const calm = computeScopeSway(1.2, 0.5, false);
  const tired = computeScopeSway(1.2, 2.0, true);
  assert.ok(Math.abs(tired.yawOffsetRad) > Math.abs(calm.yawOffsetRad));
  assert.ok(Math.abs(tired.yawOffsetRad) < 0.02, 'scope sway must remain subtle');
});

test('computeSpatialAudioParams computes stereo pan, distance muffle, and TV vs Headphones width', () => {
  const rightHp = computeSpatialAudioParams(0, 0, 0, 0, 20, 0, 0, 100, 'headphones');
  const rightTv = computeSpatialAudioParams(0, 0, 0, 0, 20, 0, 0, 100, 'tv');
  assert.ok(rightHp.pan > 0.85, 'source directly right must pan hard right on headphones');
  assert.ok(rightTv.pan < rightHp.pan && rightTv.pan > 0.4, 'TV preset must narrow stereo pan cleanly');

  const near = computeSpatialAudioParams(0, 0, 0, 0, 5, 0, 0, 100, 'headphones');
  const far = computeSpatialAudioParams(0, 0, 0, 0, 80, 0, 0, 100, 'headphones');
  assert.ok(far.gain < near.gain, 'distant gunfire must be quieter');
  assert.ok(far.lowpassHz < near.lowpassHz, 'distant gunfire must be muffled');
  assert.ok(far.reverbSend > near.reverbSend, 'distant gunfire must carry more reverb tail');
});

test('computeJumpLandSlidePitch bounces up on jump, dips down on land, and blends smoothly in slide', () => {
  const jumpUp = computeJumpLandSlidePitch(2.0, 0, 0, 0);
  const landDown = computeJumpLandSlidePitch(0, 0.8, 0, 0);
  const slide = computeJumpLandSlidePitch(0, 0, 1.0, 0.5);
  assert.ok(jumpUp > 0);
  assert.ok(landDown < 0);
  assert.ok(slide > 0);
});
