import assert from 'node:assert/strict';
import test from 'node:test';
import { computeFacingAwayFromPlayer, computeFacingTowardPlayer } from '../engine/workbenchRenderer';
import { computeNpcHeightScale } from './appearance';
import {
  WATER_TOWER_DIMS,
  getWaterTowerColliderBoxes,
  getWaterTowerLadderZone,
  isOnWaterTowerLadder,
} from './waterTowerStyle';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { BLOCK_IDS } from './catalog';
import { AiPathCache, findLocalPath } from './aiPathfinding';
import { isNavigableOpenWaterForKayak } from './kayaks';
import { isVehiclePoseClearOfBuildings } from './truckSpawner';
import { createBicycle, stepBicycle } from './bicycles';
import { createInitialCharacter } from './character';
import { stepPuddleWetness } from '../engine/rainPuddles';
import { resolvePostProcessConfig } from './settingsConfig';

test('stairs placement orientation flips opposite to workbench facing', () => {
  for (const yaw of [0, Math.PI, Math.PI * 0.5, -Math.PI * 0.5]) {
    const toward = computeFacingTowardPlayer(yaw);
    const away = computeFacingAwayFromPlayer(yaw);
    assert.notEqual(away, toward, `Expected flipped facing for yaw=${yaw}`);
  }
  assert.equal(computeFacingAwayFromPlayer(0), 0, 'Player facing North (-Z) places stairs ascending North (-Z)');
  assert.equal(computeFacingAwayFromPlayer(Math.PI), 1, 'Player facing South (+Z) places stairs ascending South (+Z)');
  assert.equal(computeFacingAwayFromPlayer(Math.PI * 0.5), 3, 'Player facing West (-X) places stairs ascending West (-X)');
  assert.equal(computeFacingAwayFromPlayer(-Math.PI * 0.5), 2, 'Player facing East (+X) places stairs ascending East (+X)');
});

test('NPC dynamic height scales stay deterministic and realistic relative to player (1.0)', () => {
  const fHeights: number[] = [];
  const mHeights: number[] = [];
  for (let i = 0; i < 40; i++) {
    const fh = computeNpcHeightScale(100 + i * 37, true);
    const mh = computeNpcHeightScale(100 + i * 37, false);
    assert.ok(fh >= 0.90 && fh <= 1.02, `Female height out of range: ${fh}`);
    assert.ok(mh >= 0.95 && mh <= 1.08, `Male height out of range: ${mh}`);
    assert.equal(fh, computeNpcHeightScale(100 + i * 37, true), 'Height must be deterministic');
    fHeights.push(fh);
    mHeights.push(mh);
  }
  assert.ok(new Set(fHeights).size > 8, 'Expected diverse NPC female heights');
  assert.ok(new Set(mHeights).size > 8, 'Expected diverse NPC male heights');
});

test('water tower provides precise segmented colliders and climbable integrated model ladder zone', () => {
  const wx = 20;
  const wy = 4;
  const wz = 20;
  const boxes = getWaterTowerColliderBoxes(wx, wy, wz);
  // 1 riser + 4 bowl + 3 tank + 3 roof + 6 catwalk + 5 rails + 4 piers + 32 leg segs + 8 girts = 66 tight colliders
  assert.ok(boxes.length >= 60, `Expected tight segmented colliders (>=60), got ${boxes.length}`);

  const zone = getWaterTowerLadderZone(wx, wy, wz);
  const ladderZ = wz + WATER_TOWER_DIMS.ladderOffsetZM;
  assert.ok(isOnWaterTowerLadder(zone, wx, wy + 0.5, ladderZ), 'Player at bottom of model ladder must be climbable');
  assert.ok(
    isOnWaterTowerLadder(zone, wx, wy + WATER_TOWER_DIMS.catwalkHeightM - 0.5, ladderZ),
    'Player near top of model ladder must be climbable',
  );
  assert.equal(
    isOnWaterTowerLadder(zone, wx + 2.5, wy + 2.0, ladderZ),
    false,
    'Player away from ladder must not be climbable',
  );

  // Verify HalfVoxelWorld.isClimbableAt honors dynamic ladder zones without voxel ladder blocks
  const world = new HalfVoxelWorld();
  world.setLadderZones([zone]);
  assert.equal(world.isClimbableAt(wx, wy + 1.0, ladderZ), true);
  assert.equal(world.isClimbableAt(wx + 3.0, wy + 1.0, ladderZ), false);
});

test('improved AI pathfinding routes smoothly around obstacles and triggers stuck recompute', () => {
  const world = new HalfVoxelWorld();
  // Flat ground plane at y=2 voxels (1.0m)
  for (let x = 0; x < 32; x++) {
    for (let z = 0; z < 32; z++) {
      world.setBlock(x, 1, z, BLOCK_IDS.POURED_CONCRETE, false);
    }
  }
  // Vertical stone wall blocking direct line with an opening at z=20
  for (let z = 6; z <= 18; z++) {
    world.setBlock(14, 2, z, BLOCK_IDS.POURED_CONCRETE, false);
    world.setBlock(14, 3, z, BLOCK_IDS.POURED_CONCRETE, false);
    world.setBlock(14, 4, z, BLOCK_IDS.POURED_CONCRETE, false);
  }
  const path = findLocalPath(
    world,
    10 * VOXEL_SIZE + 0.25,
    1.0,
    12 * VOXEL_SIZE + 0.25,
    18 * VOXEL_SIZE + 0.25,
    12 * VOXEL_SIZE + 0.25,
    { radius: 0.21, height: 1.72, maxExpansions: 280, maxRadiusM: 18 },
  );
  assert.ok(path.length > 0, 'A* must find a route around the wall through the opening');

  const cache = new AiPathCache();
  const wp1 = cache.getNextWaypoint(
    1,
    world,
    10 * VOXEL_SIZE + 0.25,
    1.0,
    12 * VOXEL_SIZE + 0.25,
    18 * VOXEL_SIZE + 0.25,
    12 * VOXEL_SIZE + 0.25,
    0.05,
    { radius: 0.21, height: 1.72 },
  );
  assert.ok(Number.isFinite(wp1.x) && Number.isFinite(wp1.z));
  // Feed stalled position for 0.7s -> must gracefully recompute without throwing or NaN
  for (let k = 0; k < 14; k++) {
    const wp = cache.getNextWaypoint(
      1,
      world,
      10 * VOXEL_SIZE + 0.25,
      1.0,
      12 * VOXEL_SIZE + 0.25,
      18 * VOXEL_SIZE + 0.25,
      12 * VOXEL_SIZE + 0.25,
      0.05,
      { radius: 0.21, height: 1.72 },
    );
    assert.ok(Number.isFinite(wp.x) && Number.isFinite(wp.z));
  }
});

test('kayaks reject narrow 3-voxel creeks and accept broad open water', () => {
  const narrow = new HalfVoxelWorld();
  for (let x = 0; x < 48; x++) {
    for (let z = 0; z < 48; z++) {
      narrow.setBlock(x, 1, z, BLOCK_IDS.POURED_CONCRETE, false);
      if (z >= 22 && z <= 24) {
        narrow.setBlock(x, 2, z, BLOCK_IDS.SNOWMELT_WATER, false);
        narrow.setBlock(x, 3, z, BLOCK_IDS.SNOWMELT_WATER, false);
      } else {
        narrow.setBlock(x, 2, z, BLOCK_IDS.POURED_CONCRETE, false);
        narrow.setBlock(x, 3, z, BLOCK_IDS.POURED_CONCRETE, false);
      }
    }
  }
  const wsY = 4 * VOXEL_SIZE;
  assert.equal(
    isNavigableOpenWaterForKayak(narrow, 24 * VOXEL_SIZE, wsY, 23 * VOXEL_SIZE),
    false,
    'Narrow 3-voxel creek must reject kayak spawn',
  );

  const wide = new HalfVoxelWorld();
  for (let x = 0; x < 64; x++) {
    for (let z = 0; z < 64; z++) {
      wide.setBlock(x, 1, z, BLOCK_IDS.POURED_CONCRETE, false);
      if (x >= 10 && x <= 54 && z >= 10 && z <= 54) {
        wide.setBlock(x, 2, z, BLOCK_IDS.SNOWMELT_WATER, false);
        wide.setBlock(x, 3, z, BLOCK_IDS.SNOWMELT_WATER, false);
      } else {
        wide.setBlock(x, 2, z, BLOCK_IDS.POURED_CONCRETE, false);
        wide.setBlock(x, 3, z, BLOCK_IDS.POURED_CONCRETE, false);
      }
    }
  }
  assert.equal(
    isNavigableOpenWaterForKayak(wide, 32 * VOXEL_SIZE, wsY, 32 * VOXEL_SIZE),
    true,
    'Wide open lake/river must accept kayak spawn',
  );
});

test('vehicles reject walled or roofed building interiors and accept open roads', () => {
  const world = new HalfVoxelWorld();
  for (let x = 0; x < 48; x++) {
    for (let z = 0; z < 48; z++) {
      world.setBlock(x, 1, z, BLOCK_IDS.ASPHALT_HIGHWAY, false);
    }
  }
  // Open lot spot clears cleanly
  const openX = 12 * VOXEL_SIZE;
  const openZ = 12 * VOXEL_SIZE;
  assert.equal(isVehiclePoseClearOfBuildings(world, openX, 1.0, openZ, 0, 'broken_sedan'), true);
  assert.equal(isVehiclePoseClearOfBuildings(world, openX, 1.0, openZ, 0, 'moving_truck'), true);

  // Build an enclosed building roof at y=4.0m (vy=8) above (30,30)
  for (let x = 24; x <= 36; x++) {
    for (let z = 24; z <= 36; z++) {
      world.setBlock(x, 8, z, BLOCK_IDS.POURED_CONCRETE, false);
    }
  }
  assert.equal(
    isVehiclePoseClearOfBuildings(world, 30 * VOXEL_SIZE, 1.0, 30 * VOXEL_SIZE, 0, 'broken_pickup'),
    false,
    'Vehicle under building roof must be rejected',
  );
  assert.equal(
    isVehiclePoseClearOfBuildings(world, 30 * VOXEL_SIZE, 1.0, 30 * VOXEL_SIZE, 0, 'broken_ambulance'),
    false,
    'Ambulance under building roof must be rejected',
  );
  // Wall intersecting body at (12,12)
  world.setBlock(12, 3, 12, BLOCK_IDS.POURED_CONCRETE, false);
  assert.equal(
    isVehiclePoseClearOfBuildings(world, openX, 1.0, openZ, 0, 'broken_sedan'),
    false,
    'Vehicle clipping wall block must be rejected',
  );
});

test('mopeds and bicycles slip and hydroplane on puddles or wet roads', () => {
  const world = new HalfVoxelWorld();
  for (let x = 0; x < 48; x++) {
    for (let z = 0; z < 48; z++) {
      world.setBlock(x, 1, z, BLOCK_IDS.ASPHALT_HIGHWAY, false);
    }
  }
  const moped = createBicycle(20 * VOXEL_SIZE, 1.0, 20 * VOXEL_SIZE, 0, 'moped');
  moped.mounted = true;
  moped.speed = 7.2;
  moped.vx = 0;
  moped.vz = 7.2;
  moped.slipTimer = 0.25;
  moped.slipDir = 1;
  const player = createInitialCharacter(20 * VOXEL_SIZE, 1.0, 20 * VOXEL_SIZE);

  const yawBefore = moped.yaw;
  const res = stepBicycle(moped, player, 1, 0, world, 0.05, false, 0, 0.9, true);
  assert.equal(res.hydroplaning, true, 'Active puddle slip should report hydroplaning');
  assert.notEqual(moped.yaw, yawBefore, 'Hydroplaning should apply fishtail yaw kick');
});

test('rain puddles fade smoothly and persist longer, and bloom stays HDR-only', () => {
  let wet = 0;
  // Gradual fade-in during rain (not instant jump)
  wet = stepPuddleWetness(wet, 'rain', 0.85, 0.1, true);
  assert.ok(wet > 0 && wet < 0.02, `Expected gentle puddle fade-in, got ${wet}`);

  // Full wet after sustained rain
  for (let i = 0; i < 200; i++) wet = stepPuddleWetness(wet, 'thunder', 1.0, 0.1, true);
  assert.ok(wet > 0.95, `Expected full saturation during sustained thunder, got ${wet}`);

  // Still lingering after 20s of sunny weather
  for (let i = 0; i < 200; i++) wet = stepPuddleWetness(wet, 'sunny', 0, 0.1, true);
  assert.ok(wet > 0.5 && wet < 0.95, `Expected long-lasting puddle evaporation, got ${wet}`);

  // Eventually dries completely
  for (let i = 0; i < 800; i++) wet = stepPuddleWetness(wet, 'sunny', 0, 0.1, true);
  assert.equal(wet, 0);

  const pp = resolvePostProcessConfig(
    {
      bloomEnabled: true,
      bloomIntensity: 0.5,
      rtgiQuality: 'medium',
      rayTracedLightingEnabled: true,
      ssrEnabled: true,
      ambientOcclusionMode: 'ssao',
      graphicsBackend: 'vulkan',
    },
    false,
  );
  assert.ok(pp.bloomThreshold >= 1.05, `Expected HDR-only bloom threshold >= 1.05, got ${pp.bloomThreshold}`);
  assert.ok(pp.bloomStrength <= 0.25, `Expected restrained bloom strength, got ${pp.bloomStrength}`);
});

