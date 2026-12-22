import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_IDS } from './catalog';
import { findFlatMovingTruckSpot, isMovingTruckSpotValid, MOVING_TRUCK_CARGO_SLOTS } from './truckSpawner';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';

function buildFlatWorld(groundVy = 12, halfSpanVx = 50): HalfVoxelWorld {
  const world = new HalfVoxelWorld();
  for (let z = -halfSpanVx; z <= halfSpanVx; z++) {
    for (let x = -halfSpanVx; x <= halfSpanVx; x++) {
      world.setBlock(x, groundVy, z, BLOCK_IDS.HIGH_PLAINS_LOAM, false);
    }
  }
  return world;
}

test('moving truck spawner accepts strict flat solid ground and exposes 8 cargo slots', () => {
  assert.equal(MOVING_TRUCK_CARGO_SLOTS, 8);
  const world = buildFlatWorld(12, 48);
  const spot = findFlatMovingTruckSpot(world, {
    anchorX: 0,
    anchorZ: 0,
    maxHeightDeltaM: 0,
    maxAttempts: 24,
  });
  assert.ok(spot !== null, 'Expected valid flat spot on level world');
  assert.equal(spot.y, 13 * VOXEL_SIZE);
  assert.ok(spot.attemptsUsed >= 1 && spot.attemptsUsed <= 24);
});

test('moving truck spawner rejects slopes, water, void, obstacles, and blocked rear door buffer', () => {
  const world = buildFlatWorld(12, 24);

  // Raise a 1-block bump under footprint center -> height delta > 0 -> rejected
  world.setBlock(0, 13, 0, BLOCK_IDS.HIGH_PLAINS_LOAM, false);
  assert.equal(isMovingTruckSpotValid(world, 0, 0, 0, 0), null);
  world.setBlock(0, 13, 0, BLOCK_IDS.AIR, false);

  // Place water inside rear roll-up door buffer (local x = -4.0, z = 0) -> rejected
  const rearVx = Math.floor(-4.0 / VOXEL_SIZE);
  world.setBlock(rearVx, 12, 0, BLOCK_IDS.SNOWMELT_WATER, false);
  assert.equal(isMovingTruckSpotValid(world, 0, 0, 0, 0), null);
  world.setBlock(rearVx, 12, 0, BLOCK_IDS.HIGH_PLAINS_LOAM, false);

  // Place solid wall / tree trunk inside rear buffer -> rejected
  world.setBlock(rearVx, 13, 0, BLOCK_IDS.PONDEROSA_LOG, false);
  assert.equal(isMovingTruckSpotValid(world, 0, 0, 0, 0), null);
  world.setBlock(rearVx, 13, 0, BLOCK_IDS.AIR, false);

  // Existing vehicle obstacle too close -> rejected
  assert.equal(
    isMovingTruckSpotValid(world, 0, 0, 0, 0, [{ x: 2.0, z: 0, radiusM: 2.8, kind: 'broken_pickup' }]),
    null,
  );

  // Unloaded/void world returns null cleanly within bounded attempts (never hangs)
  const voidWorld = new HalfVoxelWorld();
  let debugCalled = false;
  const skipped = findFlatMovingTruckSpot(voidWorld, {
    anchorX: 0,
    anchorZ: 0,
    maxAttempts: 12,
    onDebug: () => { debugCalled = true; },
  });
  assert.equal(skipped, null);
  assert.equal(debugCalled, true);
});
