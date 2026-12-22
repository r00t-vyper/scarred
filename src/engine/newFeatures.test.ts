import assert from 'node:assert/strict';
import test from 'node:test';
import { computeDirectionalGait } from './directionalGait';
import { computeStuckArrowTransform } from './stuckArrows';
import { resolveIsoShapeForBlockName, resolveIsoShapeForModelKind } from '../sim/isoIcons';

test('directionalGait produces zero offsets when stationary', () => {
  const g = computeDirectionalGait({
    vx: 0,
    vz: 0,
    meshYaw: 0,
    stridePhase: 1.2,
    isSprint: false,
    isCrouch: false,
  });
  assert.equal(g.speed, 0);
  assert.equal(g.legPitchL, 0);
  assert.equal(g.legPitchR, 0);
  assert.equal(g.legRollL, 0);
  assert.equal(g.legRollR, 0);
  assert.equal(g.torsoLeanZ, 0);
});

test('directionalGait differentiates forward, backpedal, left strafe, right strafe, and diagonal', () => {
  const fwd = computeDirectionalGait({ vx: 0, vz: 4.5, meshYaw: 0, stridePhase: 0.7, isSprint: false, isCrouch: false });
  const back = computeDirectionalGait({ vx: 0, vz: -3.2, meshYaw: 0, stridePhase: 0.7, isSprint: false, isCrouch: false });
  const left = computeDirectionalGait({ vx: 4.0, vz: 0, meshYaw: 0, stridePhase: 0.7, isSprint: false, isCrouch: false });
  const right = computeDirectionalGait({ vx: -4.0, vz: 0, meshYaw: 0, stridePhase: 0.7, isSprint: false, isCrouch: false });
  const diag = computeDirectionalGait({ vx: 3.0, vz: 3.0, meshYaw: 0, stridePhase: 0.7, isSprint: false, isCrouch: false });

  assert.ok(fwd.fwdRatio > 0.9, 'forward motion should map to fwdRatio ~ +1');
  assert.ok(back.fwdRatio < -0.9, 'backpedal motion should map to fwdRatio ~ -1');
  assert.ok(left.strafeRightRatio < -0.9, 'left strafe should map to strafeRightRatio ~ -1');
  assert.ok(right.strafeRightRatio > 0.9, 'right strafe should map to strafeRightRatio ~ +1');

  assert.ok(fwd.legPitchL * back.legPitchL < 0, 'forward and backpedal leg pitch should invert');
  assert.ok(Math.abs(left.legRollL) > 0.05, 'left strafe should produce lateral scissor leg roll');
  assert.ok((left.legRollL - 0.04) * (right.legRollL - 0.04) < 0, 'left and right strafe leg roll should mirror');
  assert.ok(left.torsoLeanZ * right.torsoLeanZ < 0, 'left and right strafe torso lean should mirror');
  assert.ok(Math.abs(diag.torsoYawOffset) > 0.1, 'diagonal movement should angle hips toward travel direction');
});

test('resolveIsoShapeForBlockName detects slab and stair models accurately', () => {
  assert.equal(resolveIsoShapeForBlockName('Dressed Cobblestone Stairs'), 'stairs');
  assert.equal(resolveIsoShapeForBlockName('Pine Log Steps'), 'stairs');
  assert.equal(resolveIsoShapeForBlockName('Asphalt Highway Slab'), 'slab');
  assert.equal(resolveIsoShapeForBlockName('Concrete Half-Slab'), 'slab');
  assert.equal(resolveIsoShapeForBlockName('Granite Wall Block'), 'block');
});

test('resolveIsoShapeForModelKind maps vehicle items to isometric icons', () => {
  assert.equal(resolveIsoShapeForModelKind('bicycle'), 'vehicle_bicycle');
  assert.equal(resolveIsoShapeForModelKind('moped'), 'vehicle_moped');
  assert.equal(resolveIsoShapeForModelKind('kayak'), 'vehicle_kayak');
  assert.equal(resolveIsoShapeForModelKind('broken_ambulance'), 'vehicle_ambulance');
  assert.equal(resolveIsoShapeForModelKind('broken_pickup'), 'vehicle_pickup');
});

test('computeStuckArrowTransform normalizes direction and embeds half inside target', () => {
  const arrow = computeStuckArrowTransform(10, 2, 5, 0, 0, 20, 0.78, 0.5);
  assert.equal(arrow.posX, 10);
  assert.equal(arrow.posY, 2);
  assert.equal(arrow.posZ, 5);
  assert.equal(arrow.dirX, 0);
  assert.equal(arrow.dirY, 0);
  assert.equal(arrow.dirZ, 1);

  const deep = computeStuckArrowTransform(0, 0, 0, 1, 0, 0, 0.8, 0.75);
  assert.ok(Math.abs(deep.posX - 0.2) < 1e-6);
});
