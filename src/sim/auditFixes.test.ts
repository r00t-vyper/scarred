import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_IDS } from './catalog';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { AiPathCache, findLocalPath, hasWalkableLine, resolveEntityVerticalMove } from './aiPathfinding';
import { resetStructuralBodyIds, solveStructuralCollapse } from './structuralPhysics';
import { MP_MAX_MESSAGE_BYTES, validateClientMessage } from './netProtocol';

function buildFlatFloor(
  world: HalfVoxelWorld,
  minVx: number,
  maxVx: number,
  minVz: number,
  maxVz: number,
  vy: number,
  blockId: number = BLOCK_IDS.POURED_CONCRETE,
): void {
  for (let vx = minVx; vx <= maxVx; vx++) {
    for (let vz = minVz; vz <= maxVz; vz++) {
      world.setBlock(vx, vy, vz, blockId, false);
    }
  }
}

test('netProtocol accepts land and slide animations, downgrades invalid anims, and rejects oversized messages', () => {
  const land = validateClientMessage(
    JSON.stringify({
      type: 'input',
      seq: 1,
      x: 1,
      y: 2,
      z: 3,
      yaw: 0,
      pitch: 0,
      stance: 'stand',
      anim: 'land',
    }),
  );
  assert.ok(land && land.type === 'input');
  assert.equal(land.anim, 'land');

  const slide = validateClientMessage(
    JSON.stringify({
      type: 'input',
      seq: 2,
      x: 1,
      y: 2,
      z: 3,
      yaw: 0,
      pitch: 0,
      stance: 'crouch',
      anim: 'slide',
    }),
  );
  assert.ok(slide && slide.type === 'input');
  assert.equal(slide.anim, 'slide');

  const invalidAnim = validateClientMessage(
    JSON.stringify({
      type: 'input',
      seq: 3,
      x: 1,
      y: 2,
      z: 3,
      yaw: 0,
      pitch: 0,
      stance: 'stand',
      anim: 'telekinetic_backflip',
    }),
  );
  assert.ok(invalidAnim && invalidAnim.type === 'input');
  assert.equal(invalidAnim.anim, 'idle');

  const oversized = JSON.stringify({
    type: 'chat',
    text: 'a'.repeat(MP_MAX_MESSAGE_BYTES + 100),
  });
  assert.equal(validateClientMessage(oversized), null);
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

test('aiPathfinding keeps multi-floor paths distinct at identical x/z', () => {
  const world = new HalfVoxelWorld();
  buildFlatFloor(world, 0, 12, 0, 12, 2, BLOCK_IDS.POURED_CONCRETE);
  buildFlatFloor(world, 0, 12, 0, 12, 10, BLOCK_IDS.PINE_FLOOR_PLANK);

  const lowPath = findLocalPath(world, 2.25, 3 * VOXEL_SIZE, 2.25, 4.75, 2.25, {
    radius: 0.2,
    height: 1.6,
  });
  assert.ok(lowPath.length > 0);
  assert.ok(Math.abs(lowPath[lowPath.length - 1].y - 3 * VOXEL_SIZE) < 0.08, `got low y=${lowPath[lowPath.length - 1].y}`);

  const highPath = findLocalPath(world, 2.25, 11 * VOXEL_SIZE, 2.25, 4.75, 2.25, {
    radius: 0.2,
    height: 1.6,
  });
  assert.ok(highPath.length > 0);
  assert.ok(Math.abs(highPath[highPath.length - 1].y - 11 * VOXEL_SIZE) < 0.08, `got high y=${highPath[highPath.length - 1].y}`);
});

test('aiPathfinding blocks diagonal corner-cut past a closed breachable door', () => {
  const world = new HalfVoxelWorld();
  buildFlatFloor(world, 0, 10, 0, 10, 2, BLOCK_IDS.POURED_CONCRETE);
  for (let vz = 0; vz <= 10; vz++) {
    for (let vy = 3; vy <= 6; vy++) {
      if (vz === 5 && vy <= 5) {
        world.setBlock(5, vy, vz, BLOCK_IDS.PINE_DOOR_PANEL, false);
      } else {
        world.setBlock(5, vy, vz, BLOCK_IDS.TOWN_BRICK_WALL, false);
      }
    }
  }

  const path = findLocalPath(
    world,
    4.25 * VOXEL_SIZE,
    3 * VOXEL_SIZE,
    4.25 * VOXEL_SIZE,
    6.25 * VOXEL_SIZE,
    6.25 * VOXEL_SIZE,
    {
      radius: 0.2,
      height: 1.6,
      breachWood: true,
    },
  );
  for (let i = 1; i < path.length; i++) {
    const prevVx = Math.floor(path[i - 1].x / VOXEL_SIZE);
    const prevVz = Math.floor(path[i - 1].z / VOXEL_SIZE);
    const curVx = Math.floor(path[i].x / VOXEL_SIZE);
    const curVz = Math.floor(path[i].z / VOXEL_SIZE);
    if (prevVx !== curVx && prevVz !== curVz) {
      assert.notEqual(world.getBlock(prevVx, 3, curVz), BLOCK_IDS.PINE_DOOR_PANEL);
      assert.notEqual(world.getBlock(curVx, 3, prevVz), BLOCK_IDS.PINE_DOOR_PANEL);
    }
  }
});

test('aiPathfinding resolveEntityVerticalMove does not kill upward jump velocity or snap prematurely mid-ascent', () => {
  const ripple = { y: 1.0, vy: 5.5 };
  resolveEntityVerticalMove(ripple, 1.01, 0.54, false, 0.016);
  assert.ok(ripple.vy > 0, `Expected upward vy to remain positive, got ${ripple.vy}`);

  const climb = { y: 1.0, vy: 5.5 };
  const res = resolveEntityVerticalMove(climb, 2.0, 0.54, false, 0.016);
  assert.equal(res.horizontalAllowed, false);
  assert.equal(res.jumping, true);
  assert.ok(climb.y < 2.0, `Expected smooth ascent below ledge, got ${climb.y}`);
});

test('aiPathfinding cache resets cleanly when switching worlds', () => {
  const cache = new AiPathCache();
  const worldA = new HalfVoxelWorld();
  const worldB = new HalfVoxelWorld();
  buildFlatFloor(worldA, 0, 12, 0, 6, 2);
  buildFlatFloor(worldB, 0, 12, 0, 6, 2);

  const wpA = cache.getNextWaypoint('e1', worldA, 1, 1.5, 1, 5, 1, 0.016, { radius: 0.2, height: 1.7 });
  assert.ok(Number.isFinite(wpA.x));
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
    resetStructuralBodyIds();
    const world = new HalfVoxelWorld();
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
  assert.equal(r1.detachedBodies[0].vx, r2.detachedBodies[0].vx);
  assert.equal(r1.detachedBodies[0].vy, r2.detachedBodies[0].vy);
  assert.equal(r1.detachedBodies[0].vz, r2.detachedBodies[0].vz);
  assert.equal(r1.detachedBodies[0].angVx, r2.detachedBodies[0].angVx);
  assert.equal(r1.detachedBodies[0].angVy, r2.detachedBodies[0].angVy);
  assert.equal(r1.detachedBodies[0].angVz, r2.detachedBodies[0].angVz);
  assert.equal(r1.detachedBodies[0].id, 1);
  assert.equal(r2.detachedBodies[0].id, 1);
});
