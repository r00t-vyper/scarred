import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_IDS } from './catalog';
import { HalfVoxelWorld, VOXEL_SIZE, WORLD_VY } from './voxelWorld';
import { stampTrailerPark, stampWeatherStation, type StructureContext } from './structures';
import { sampleLandmarksForLod, getStructureFootprintBounds } from './worldGen';
import { stampProceduralTown } from './americanBuildings';
import type { WorldContainer, WorldPropPlacement } from './prefabs';
import type { TownMetadata } from './townLayout';
import { buildLodFoliageAndStructures, buildLodTerrainRing } from '../engine/voxelMesher';

function makeFlatCtx(seed = 1337, baseH = 24) {
  const world = new HalfVoxelWorld();
  const containers: WorldContainer[] = [];
  const props: WorldPropPlacement[] = [];
  const pois: Array<{ name: string; x: number; y: number; z: number; role: string; kind: string }> = [];
  const towns: TownMetadata[] = [];

  for (let z = -80; z <= 80; z++) {
    for (let x = -80; x <= 80; x++) {
      for (let y = 0; y <= baseH; y++) {
        world.setBlock(x, y, z, y === baseH ? BLOCK_IDS.HIGH_PLAINS_LOAM : BLOCK_IDS.MADISON_LIMESTONE, false);
      }
    }
  }

  const ctx: StructureContext = {
    world,
    seed,
    sampleHeight: () => baseH,
    sampleSurfaceBlock: () => BLOCK_IDS.HIGH_PLAINS_LOAM,
    sampleBiome: () => 'sage_plains',
    levelPad: (x0, z0, x1, z1, floorY, clearHeight = 16, footing = BLOCK_IDS.HIGH_PLAINS_LOAM) => {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          world.setBlock(x, floorY - 1, z, footing, false);
          for (let y = floorY; y < Math.min(WORLD_VY, floorY + clearHeight); y++) {
            world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
          }
        }
      }
    },
    registerLoot: () => {},
    registerPoi: (p) => pois.push(p),
    registerContainer: (c) => containers.push(c),
    registerProp: (p) => props.push(p),
    registerRaiderCamp: () => {},
    registerSuburbZone: () => {},
    registerGhoulCave: () => {},
    registerTownMetadata: (t) => towns.push(t),
  };
  return { world, ctx, containers, props, pois, towns };
}

test('revamped weather station has monitoring house, tapered lattice mast, ladder, catwalk, beacon, Stevenson screen & solar rack', () => {
  const { world, ctx, containers, pois } = makeFlatCtx(42, 24);
  stampWeatherStation(ctx, 0, 0, 'Test Ridge Weather Station');
  const baseY = 25;

  let struts = 0;
  let catwalk = 0;
  let metalLadder = 0;
  let solar = 0;
  let roofStairs = 0;
  let doors = 0;
  let fences = 0;
  for (let z = -15; z <= 15; z++) {
    for (let x = -15; x <= 15; x++) {
      for (let y = baseY; y <= baseY + 20; y++) {
        const id = world.getBlock(x, y, z);
        if (id === BLOCK_IDS.WATER_TOWER_STRUT) struts++;
        else if (id === BLOCK_IDS.WATER_TOWER_CATWALK) catwalk++;
        else if (id === BLOCK_IDS.RUSTED_METAL_LADDER) metalLadder++;
        else if (id === BLOCK_IDS.GLASS_COBALT) solar++;
        else if (id === BLOCK_IDS.SLATE_ROOF_STAIRS) roofStairs++;
        else if (id === BLOCK_IDS.IRON_DOOR_CLOSED) doors++;
        else if (id === BLOCK_IDS.CHAINLINK_FENCE) fences++;
      }
    }
  }

  assert.ok(struts >= 45, `expected tapered 4-leg lattice struts, got ${struts}`);
  assert.ok(catwalk >= 20, `expected elevated catwalk deck, got ${catwalk}`);
  assert.ok(metalLadder >= 12, `expected climbable metal ladder, got ${metalLadder}`);
  assert.ok(solar >= 8, `expected tilted solar panel rack, got ${solar}`);
  assert.ok(roofStairs >= 18, `expected pitched roof stairs eaves, got ${roofStairs}`);
  assert.ok(doors >= 4, `expected steel monitoring house door, got ${doors}`);
  assert.ok(fences >= 120, `expected 4-sided chainlink perimeter fence, got ${fences}`);
  // Beacon light at tower top (6, baseY + 18, -4)
  assert.equal(world.getBlock(6, baseY + 18, -4), BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK);
  // Containers must not share exact coordinates
  for (let i = 0; i < containers.length; i++) {
    for (let j = i + 1; j < containers.length; j++) {
      const d = Math.hypot(containers[i].x - containers[j].x, containers[i].z - containers[j].z);
      assert.ok(d >= 0.7, `containers overlapped: ${containers[i].label} vs ${containers[j].label} (${d.toFixed(2)}m)`);
    }
  }
  assert.ok(pois.length === 1);
  // Footprint bounds match revamped station pad
  const b = getStructureFootprintBounds('weather_station');
  assert.ok(b.maxX >= 16 && b.minX <= -16 && b.maxZ >= 14 && b.minZ <= -14);
});

test('upgraded trailer park builds turning roads, office, varied trailers, non-overlapping furniture/cars & clear-lot trees', () => {
  for (const seed of [101, 202, 303, 404]) {
    const { world, ctx, containers, props } = makeFlatCtx(seed, 24);
    stampTrailerPark(ctx, 0, 0, 'Test Trailer Park', false);
    const baseY = 25;

    let logs = 0;
    let leaves = 0;
    let tinRoof = 0;
    let roadBlocks = 0;
    for (let z = -34; z <= 34; z++) {
      for (let x = -42; x <= 42; x++) {
        const g = world.getBlock(x, baseY - 1, z);
        if (g === BLOCK_IDS.CRACKED_ASPHALT || g === BLOCK_IDS.CREEK_GRAVEL) roadBlocks++;
        for (let y = baseY; y <= baseY + 18; y++) {
          const id = world.getBlock(x, y, z);
          if (id === BLOCK_IDS.CORRUGATED_TIN_SHEET) tinRoof++;
          if (
            id === BLOCK_IDS.PONDEROSA_LOG ||
            id === BLOCK_IDS.ENGELMANN_SPRUCE_LOG ||
            id === BLOCK_IDS.QUAKING_ASPEN_LOG
          ) {
            logs++;
          }
          if (
            id === BLOCK_IDS.PONDEROSA_NEEDLES ||
            id === BLOCK_IDS.ENGELMANN_SPRUCE_NEEDLES ||
            id === BLOCK_IDS.QUAKING_ASPEN_LEAVES
          ) {
            leaves++;
            // Verify NO tree leaves sit directly over road asphalt/gravel!
            assert.notEqual(
              world.getBlock(x, baseY - 1, z),
              BLOCK_IDS.CRACKED_ASPHALT,
              `tree leaf clipped over asphalt road at (${x},${z}) seed=${seed}`,
            );
            // Verify NO tree leaves sit inside/above a corrugated tin roof column!
            for (let ry = baseY; ry <= baseY + 9; ry++) {
              assert.notEqual(
                world.getBlock(x, ry, z),
                BLOCK_IDS.CORRUGATED_TIN_SHEET,
                `tree leaf clipped above trailer/office roof at (${x},${z}) seed=${seed}`,
              );
            }
          }
        }
      }
    }

    assert.ok(roadBlocks >= 500, `expected expanded turning lane network, got ${roadBlocks}`);
    assert.ok(tinRoof >= 250, `expected office + 5-6 varied trailers with tin roofs, got ${tinRoof}`);
    assert.ok(logs >= 28, `expected scattered clear-lot tree trunks, got ${logs}`);
    assert.ok(leaves >= 80, `expected scattered clear-lot tree canopies, got ${leaves}`);
    assert.ok(containers.length >= 8, `expected guarded furniture across trailers & office, got ${containers.length}`);

    // Parked vehicles must not overlap each other
    const vehicles = props.filter((p) => p.kind === 'broken_pickup' || p.kind === 'broken_sedan');
    assert.ok(vehicles.length >= 3, `expected parked vehicles on driveways, got ${vehicles.length}`);
    for (let i = 0; i < vehicles.length; i++) {
      for (let j = i + 1; j < vehicles.length; j++) {
        assert.ok(
          Math.hypot(vehicles[i].x - vehicles[j].x, vehicles[i].z - vehicles[j].z) >= 4.0,
          'trailer park vehicles overlapped',
        );
      }
    }
    // Containers must not overlap each other
    for (let i = 0; i < containers.length; i++) {
      for (let j = i + 1; j < containers.length; j++) {
        assert.ok(
          Math.hypot(containers[i].x - containers[j].x, containers[i].z - containers[j].z) >= 0.7,
          `trailer park containers overlapped: ${containers[i].label} vs ${containers[j].label}`,
        );
      }
    }
  }

  // Abandoned variant adds plank barricades & slumped corpses
  const ab = makeFlatCtx(777, 24);
  stampTrailerPark(ab.ctx, 0, 0, 'Abandoned Park', true);
  let barricades = 0;
  for (let z = -34; z <= 34; z++) {
    for (let x = -42; x <= 42; x++) {
      for (let y = 25; y <= 32; y++) {
        if (ab.world.getBlock(x, y, z) === BLOCK_IDS.PLANK_BARRICADE) barricades++;
      }
    }
  }
  assert.ok(barricades >= 6, `expected plank barricades in abandoned trailer park, got ${barricades}`);
  assert.ok(ab.props.some((p) => p.meta === 'slumped_wall'), 'expected slumped corpse/skeleton in abandoned park');
});

test('guaranteed lived-in NPC town spawns within 1500 blocks in randomized compass directions across seeds', () => {
  const quadrants = new Set<string>();
  const seeds = [1, 7, 42, 99, 1337, 2025, 4242, 7777, 9876, 12345, 54321, 99991];
  for (const seed of seeds) {
    const lms = sampleLandmarksForLod(120, 120, 1500, seed);
    const town = lms.find((l) => l.key === '0,0:town');
    assert.ok(town, `seed ${seed} missing guaranteed 0,0:town within 1500 half-voxels`);
    const dx = town.vx - 120;
    const dz = town.vz - 120;
    const dist = Math.hypot(dx, dz);
    assert.ok(dist >= 196, `seed ${seed} town too close to spawn (${dist.toFixed(1)})`);
    assert.ok(dist <= 1450, `seed ${seed} town exceeded 1450 half-voxels (${dist.toFixed(1)})`);
    quadrants.add(`${dx >= 0 ? 'E' : 'W'}${dz >= 0 ? 'S' : 'N'}`);
  }
  assert.ok(quadrants.size >= 3, `expected randomized town directions across >=3 quadrants, got ${[...quadrants].join(',')}`);

  // Confirm explicit forceAbandoned=false keeps town lived-in regardless of randomized coordinates
  const t = makeFlatCtx(42, 24);
  stampProceduralTown(t.ctx, 0, 0, 'Guaranteed NPC Town', 'sage_plains', 25, false);
  assert.equal(t.towns.length, 1);
  assert.equal(t.towns[0].isAbandoned, false);
});

test('low-LOD terrain ring and structure silhouettes build cleanly with water towers, trees, and weather mast', () => {
  let roadCallsAtHorizon = 0;
  const horizonRing = buildLodTerrainRing(
    (vx, vz) => ({ vy: 22 + Math.round(Math.sin(vx * 0.02) * 3 + Math.cos(vz * 0.02) * 2), tileId: 10, tintR: 0.7, tintG: 0.75, tintB: 0.6 }),
    0,
    0,
    120,
    240,
    20,
    undefined,
    0.4,
    10,
    () => {
      roadCallsAtHorizon++;
      return { isBridge: false, tileId: 34 };
    },
  );
  assert.ok(horizonRing, 'horizon LOD ring should build geometry');
  assert.equal(roadCallsAtHorizon, 0, 'coarsest horizon tier should skip sub-pixel land road sampling');
  const posArr = horizonRing.getAttribute('position').array as Float32Array;
  for (let i = 0; i < posArr.length; i++) {
    assert.ok(Number.isFinite(posArr[i]), 'LOD terrain vertex must be finite');
  }
  horizonRing.dispose();

  const townGeo = buildLodFoliageAndStructures(
    () => 22,
    () => null,
    [{ key: 't', kind: 'frontier_town', vx: 200, vy: 22, vz: 0, radiusVx: 66 }],
    0,
    0,
    60,
    360,
    20,
    0.5,
  );
  assert.ok(townGeo, 'town LOD silhouette should build geometry');
  townGeo.computeBoundingBox();
  assert.ok(townGeo.boundingBox!.max.y - townGeo.boundingBox!.min.y >= 15.5, 'town LOD must include tall water tower silhouette');
  townGeo.dispose();

  const parkGeo = buildLodFoliageAndStructures(
    () => 22,
    () => null,
    [{ key: 'p', kind: 'trailer_park', vx: 200, vy: 22, vz: 0, radiusVx: 44 }],
    0,
    0,
    60,
    360,
    20,
    0.5,
  );
  assert.ok(parkGeo, 'trailer park LOD silhouette should build geometry');
  parkGeo.computeBoundingBox();
  assert.ok(parkGeo.boundingBox!.max.y - parkGeo.boundingBox!.min.y >= 5.5, 'trailer park mid-LOD must include scattered trees');
  assert.ok(parkGeo.getAttribute('position').count >= 400, 'trailer park LOD should emit road, office, trailers & trees');
  parkGeo.dispose();

  const wsGeo = buildLodFoliageAndStructures(
    () => 22,
    () => null,
    [{ key: 'w', kind: 'weather_station', vx: 200, vy: 22, vz: 0, radiusVx: 16 }],
    0,
    0,
    60,
    360,
    20,
    0.5,
  );
  assert.ok(wsGeo, 'weather station LOD silhouette should build geometry');
  wsGeo.computeBoundingBox();
  assert.ok(wsGeo.boundingBox!.max.y - wsGeo.boundingBox!.min.y >= 9.0, 'weather station LOD must include tall anemometer tower & beacon');
  wsGeo.dispose();

  // Horizon tier culls tiny ambulance specks
  const ambHorizon = buildLodFoliageAndStructures(
    () => 22,
    () => null,
    [{ key: 'a', kind: 'ambulance', vx: 200, vy: 22, vz: 0, radiusVx: 10 }],
    0,
    0,
    60,
    360,
    40,
    0.125,
  );
  assert.equal(ambHorizon, null, 'horizon LOD should cull sub-pixel ambulance prop');
});

test('sampleLandmarksForLod still finds randomized cell (0,0) town even when center is far away', () => {
  const seed = 42;
  const nearSpawn = sampleLandmarksForLod(120, 120, 1500, seed);
  const town = nearSpawn.find((l) => l.key === '0,0:town')!;
  assert.ok(town);
  // Query with small radius centered right on the town (cell (0,0) may lie outside grid)
  const local = sampleLandmarksForLod(town.vx, town.vz, 200, seed);
  assert.ok(local.some((l) => l.key === '0,0:town'), 'randomized 0,0:town must be returned when player is near it');
  assert.ok(VOXEL_SIZE > 0);
});
