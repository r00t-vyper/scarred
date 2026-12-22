import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_IDS } from './catalog';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { AiPathCache, findLocalPath, hasWalkableLine, resolveEntityVerticalMove } from './aiPathfinding';
import { resetStructuralPhysicsIds, solveStructuralCollapse } from './structuralPhysics';
import { sanitizeNetPlayerState } from './netProtocol';

function buildFlatFloor(world: HalfVoxelWorld, minVx: number, maxVx: number, minVz: number, maxVz: number, vy: number, blockId = BLOCK_IDS.POURED_CONCRETE): void {
  for (let vx = minVx; vx <= maxVx; vx++) {
    for (let vz = minVz; vz <= maxVz; vz++) {
      world.setBlock(vx, vy, vz, blockId, false);
    }
  }
}

test('netProtocol accepts land and slide animations', () => {
  const land = sanitizeNetPlayerState({
    id: 'p1',
    name: 'Test',
    x: 0,
    y: 1,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    stance: 'stand',
    anim: 'land',
    hp: 100,
    alive: true,
    sleeping: false,
    outfitHex: 0x336699,
    heldItem: 'empty_hand',
  });
  const slide = sanitizeNetPlayerState({
    id: 'p2',
    name: 'Test2',
    x: 0,
    y: 1,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    stance: 'crouch',
    anim: 'slide',
    hp: 100,
    alive: true,
    sleeping: false,
    outfitHex: 0x336699,
    heldItem: 'empty_hand',
  });
  assert.equal(land?.anim, 'land');
  assert.equal(slide?.anim, 'slide');
});

test('catalog defines named roof IDs 177, 178, 179', () => {
  assert.equal(BLOCK_IDS.TERRACOTTA_RIDGE_CAP, 177);
  assert.equal(BLOCK_IDS.STANDING_SEAM_TIN_ROOF, 178);
  assert.equal(BLOCK_IDS.DARK_PINE_SHINGLE_ROOF, 179);
});

test('aiPathfinding fast path returns true destination surface Y on stepped slope', () => {
  const world = new HalfVoxelWorld();
  buildFlatFloor(world, 0, 12, 0, 4, 2);
  // Step up 1 half-voxel (0.5m) halfway across
  buildFlatFloor(world, 6, 12, 0, 4, 3);
  const startY = 3 * VOXEL_SIZE;
  const endY = 4 * VOXEL_SIZE;

  const opts = {
    radius: 0.2,
    height: 1.7,
    maxStepM: 0.54,
    maxJumpM: 1.08,
    maxDropM: 3.2,
    allowWater: true,
    avoidSludge: true,
    avoidRoofs: false,
    breachWood: false,
  };
  assert.equal(hasWalkableLine(world, 1.0, startY, 1.0, 5.0, 1.0, opts), true);
  const path = findLocalPath(world, 1.0, startY, 1.0, 5.0, 1.0, opts);
  assert.ok(path.length > 0);
  const last = path[path.length - 1];
  assert.ok(Math.abs(last.y - endY) < 0.08, `Expected destination y ~ ${endY}, got ${last.y}`);
});

test('aiPathfinding resolveEntityVerticalMove does not kill upward jump velocity on tiny ripple', () => {
  const entity = { y: 1.0, vy: 5.5 };
  resolveEntityVerticalMove(entity, 1.01, 0.54, false, 0.016);
  assert.ok(entity.vy > 0, `Expected upward vy to remain positive, got ${entity.vy}`);
});

test('aiPathfinding cache resets cleanly when switching worlds', () => {
  const cache = new AiPathCache();
  const worldA = new HalfVoxelWorld();
  const worldB = new HalfVoxelWorld();
  buildFlatFloor(worldA, 0, 12, 0, 6, 2);
  buildFlatFloor(worldB, 0, 12, 0, 6, 2);

  const wpA = cache.getNextWaypoint('e1', worldA, 1, 1.5, 1, 5, 1, 0.016, { radius: 0.2, height: 1.7 });
  assert.ok(Number.isFinite(wpA.x));
  // Blocking path in worldB must not reuse worldA cached route
  for (let vz = 0; vz <= 6; vz++) {
    worldB.setBlock(6, 3, vz, BLOCK_IDS.POURED_CONCRETE, false);
    worldB.setBlock(6, 4, vz, BLOCK_IDS.POURED_CONCRETE, false);
    worldB.setBlock(6, 5, vz, BLOCK_IDS.POURED_CONCRETE, false);
    worldB.setBlock(6, 6, vz, BLOCK_IDS.POURED_CONCRETE, false);
  }
  const wpB = cache.getNextWaypoint('e1', worldB, 1, 1.5, 1, 5, 1, 0.016, { radius: 0.2, height: 1.7 });
  assert.ok(Number.isFinite(wpB.x));
});

test('structuralPhysics produces deterministic detached body impulses across identical worlds', () => {
  const runOnce = () => {
    resetStructuralPhysicsIds();
    const world = new HalfVoxelWorld();
    // Floating unsupported 2x2 brick island well above bedrock
    for (let x = 10; x <= 11; x++) {
      for (let z = 10; z <= 11; z++) {
        world.setBlock(x, 12, z, BLOCK_IDS.POURED_CONCRETE, false);
      }
    }
    return solveStructuralCollapse(world, [{ vx: 9, vy: 12, vz: 10 }]);
  };

  const r1 = runOnce();
  const r2 = runOnce();
  assert.equal(r1.detachedBodies.length, 1);
  assert.equal(r2.detachedBodies.length, 1);
  assert.deepEqual(r1.detachedBodies[0].vx, r2.detachedBodies[0].vx);
  assert.deepEqual(r1.detachedBodies[0].vz, r2.detachedBodies[0].vz);
  assert.deepEqual(r1.detachedBodies[0].angVx, r2.detachedBodies[0].angVx);
  assert.deepEqual(r1.detachedBodies[0].angVz, r2.detachedBodies[0].angVz);
  assert.equal(r1.detachedBodies[0].id, 1);
  assert.equal(r2.detachedBodies[0].id, 1);
});
