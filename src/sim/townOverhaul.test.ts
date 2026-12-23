import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BLOCK_IDS,
  getBlockTrait,
  getBlockBreakTimeSec,
} from './catalog';
import { WYTEX_TILE_COUNT } from './wytex';
import { buildUnifiedCreativeCatalog } from './creativeBrowserCatalog';
import {
  boxesOverlap2D,
  evaluateTownRescueState,
  generateProceduralTownPlan,
  InteriorPlacementGuard,
  TOWN_HALF_SPAN_X,
  TOWN_HALF_SPAN_Z,
} from './townLayout';
import {
  computeWaterTowerTextLayout,
  getWaterTowerColliderBoxes,
  pickWaterTowerStyle,
  WATER_TOWER_DIMS,
  WATER_TOWER_FONTS,
  WATER_TOWER_PALETTES,
} from './waterTowerStyle';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { spawnAlertedInfectedPack, stepInfectedAI } from './infected';
import { stampTownWaterTower } from './americanBuildings';
import { stampPrairieChapel } from './structures';
import { createInitialClimate } from './worldGen';

test('new blocks: plank barricade, rusted metal ladder, and water tower blocks registered & in Builder Menu', () => {
  const barTrait = getBlockTrait(BLOCK_IDS.PLANK_BARRICADE);
  assert.ok(barTrait, 'PLANK_BARRICADE trait missing');
  assert.equal(barTrait.isBarricade, true);
  assert.equal(barTrait.isLadder, false, 'PLANK_BARRICADE must NOT be climbable');
  assert.equal(barTrait.isWalkThrough, false, 'PLANK_BARRICADE must block walking');
  assert.ok(getBlockBreakTimeSec(BLOCK_IDS.PLANK_BARRICADE, 'empty_hand') > 0, 'PLANK_BARRICADE must be breakable');

  const ladderTrait = getBlockTrait(BLOCK_IDS.RUSTED_METAL_LADDER);
  assert.ok(ladderTrait, 'RUSTED_METAL_LADDER trait missing');
  assert.equal(ladderTrait.isLadder, true, 'RUSTED_METAL_LADDER must be climbable');
  assert.equal(ladderTrait.isWalkThrough, true);

  const catwalkTrait = getBlockTrait(BLOCK_IDS.WATER_TOWER_CATWALK);
  assert.ok(catwalkTrait?.isSolid, 'WATER_TOWER_CATWALK must be solid/walkable');

  assert.ok(WYTEX_TILE_COUNT <= 128, `WYTEX_TILE_COUNT=${WYTEX_TILE_COUNT} exceeds 8x16=128 atlas capacity`);

  const builderIds = new Set(
    buildUnifiedCreativeCatalog()
      .map((it) => (it.action.kind === 'voxel_block' ? it.action.blockId : undefined))
      .filter((id): id is number => id !== undefined),
  );
  const requiredIds = [
    BLOCK_IDS.PLANK_BARRICADE,
    BLOCK_IDS.RUSTED_METAL_LADDER,
    BLOCK_IDS.WATER_TOWER_TANK_PANEL,
    BLOCK_IDS.WATER_TOWER_RUST_PANEL,
    BLOCK_IDS.WATER_TOWER_STRUT,
    BLOCK_IDS.WATER_TOWER_CATWALK,
    BLOCK_IDS.WATER_TOWER_ROOF_PANEL,
    BLOCK_IDS.WATER_TOWER_PIPE,
  ];
  for (const id of requiredIds) {
    assert.ok(builderIds.has(id), `Block ID ${id} missing from Builder Menu catalog`);
  }
});

test('plank barricade blocks collisions without granting ladder climbability', () => {
  const world = new HalfVoxelWorld();
  for (let x = 0; x < 16; x++) {
    for (let z = 0; z < 16; z++) world.setBlock(x, 1, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
  }
  world.setBlock(8, 2, 7, BLOCK_IDS.PINE_FLOOR_PLANK, false);
  world.setBlock(8, 3, 7, BLOCK_IDS.PINE_FLOOR_PLANK, false);
  world.setBlock(8, 2, 8, BLOCK_IDS.PLANK_BARRICADE, false);
  world.setBlockFacing(8, 2, 8, 0);

  assert.equal(world.getLadderWallNormal(8, 2, 8), null, 'Barricade must never register as climbable ladder');
  assert.ok(world.getBarricadeWallNormal(8, 2, 8) !== null, 'Barricade normal should resolve cleanly');
  const cx = (8 + 0.5) * VOXEL_SIZE;
  const cz = (8 + 0.14) * VOXEL_SIZE;
  assert.equal(world.collidesBox(cx, 2 * VOXEL_SIZE, cz, 0.2, 1.0), true, 'Barricade must block movement');
});

test('expanded procedural towns include turning roads, dead ends, 4 required buildings, clear water tower lot & non-overlapping cars', () => {
  let sawAbandoned = false;
  let sawLivedIn = false;
  const required = ['police_station', 'medical_center', 'grocery_store', 'essential_store'] as const;

  for (let i = 0; i < 16; i++) {
    const cx = 172 + i * 240;
    const cz = 348 + (i % 3) * 180;
    const plan = generateProceduralTownPlan(cx, cz, 12345 + i * 17, `Testville ${i}`, 24, i === 0 ? false : undefined);
    if (i === 0) {
      assert.equal(plan.isAbandoned, false, 'Primary frontier town near spawn must remain lived-in');
    }
    if (plan.isAbandoned) sawAbandoned = true;
    else sawLivedIn = true;

    const hasHoriz = plan.roads.some((r) => Math.abs(r.x1 - r.x0) > 8);
    const hasVert = plan.roads.some((r) => Math.abs(r.z1 - r.z0) > 8);
    const hasDeadEnd = plan.roads.some((r) => r.isDeadEnd);
    assert.ok(hasHoriz && hasVert, `Town ${i} (${plan.layoutStyle}) must have turning horizontal & vertical roads`);
    assert.ok(hasDeadEnd, `Town ${i} (${plan.layoutStyle}) must include at least one dead end`);

    const kinds = new Set(plan.buildings.map((b) => b.kind));
    for (const rk of required) {
      assert.ok(kinds.has(rk), `Town ${i} missing required building: ${rk}`);
    }

    for (let a = 0; a < plan.buildings.length; a++) {
      const ba = plan.buildings[a];
      assert.ok(ba.x0 >= cx - TOWN_HALF_SPAN_X && ba.x1 <= cx + TOWN_HALF_SPAN_X);
      assert.ok(ba.z0 >= cz - TOWN_HALF_SPAN_Z && ba.z1 <= cz + TOWN_HALF_SPAN_Z);
      for (let b = a + 1; b < plan.buildings.length; b++) {
        const bb = plan.buildings[b];
        assert.equal(
          boxesOverlap2D(
            { minX: ba.x0, maxX: ba.x1, minZ: ba.z0, maxZ: ba.z1 },
            { minX: bb.x0, maxX: bb.x1, minZ: bb.z0, maxZ: bb.z1 },
            0.5,
          ),
          false,
          `Buildings ${ba.kind} and ${bb.kind} overlapped in town ${i}`,
        );
      }
    }

    for (const v of plan.vehicles) {
      const vBox = { minX: v.vx - 4, maxX: v.vx + 4, minZ: v.vz - 4, maxZ: v.vz + 4 };
      for (const b of plan.buildings) {
        assert.equal(
          boxesOverlap2D(vBox, { minX: b.x0, maxX: b.x1, minZ: b.z0, maxZ: b.z1 }, 0),
          false,
          `Vehicle ${v.kind} overlapped building ${b.kind} in town ${i}`,
        );
      }
    }

    if (plan.isAbandoned) {
      assert.ok(plan.raiderPatrolPoints.length > 0, 'Abandoned town must define raider patrol points');
      assert.ok(
        plan.vehicles.some((v) => v.charred || v.rusted),
        'Abandoned town should contain charred/exploded or rusted street vehicles',
      );
    }
  }

  assert.ok(sawLivedIn && sawAbandoned, 'Generator should produce both lived-in and abandoned towns');
});

test('InteriorPlacementGuard prevents furniture clipping into walls, keep-out zones, or each other', () => {
  const world = new HalfVoxelWorld();
  const bx0 = 4, bz0 = 4, bx1 = 20, bz1 = 20, fy = 2;
  for (let x = bx0; x <= bx1; x++) {
    for (let z = bz0; z <= bz1; z++) {
      world.setBlock(x, fy, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
      if (x === bx0 || x === bx1 || z === bz0 || z === bz1) {
        world.setBlock(x, fy + 1, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
        world.setBlock(x, fy + 2, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
      }
    }
  }
  const guard = new InteriorPlacementGuard(bx0, bz0, bx1, bz1, fy + 1, 1);
  guard.addKeepOutVoxels(10, 17, 14, 20);

  // Doorway keep-out rejects placement
  assert.equal(guard.canPlace(world, 'crate', 12 * VOXEL_SIZE, 19 * VOXEL_SIZE, 0), false);
  // Wall voxel rejects placement
  assert.equal(guard.canPlace(world, 'crate', bx0 * VOXEL_SIZE, 10 * VOXEL_SIZE, 0), false);

  const placedList: Array<{ x: number; z: number }> = [];
  const ok1 = guard.tryRegister(
    world,
    { id: 'c1', kind: 'bed', x: 8 * VOXEL_SIZE, y: (fy + 1) * VOXEL_SIZE, z: 8 * VOXEL_SIZE, yaw: 0, label: 'Bed', opened: false, searchable: false, lootTier: 'civilian', slots: [] },
    (c) => placedList.push({ x: c.x, z: c.z }),
    false,
  );
  assert.equal(ok1, true, 'First bed should place inside room');

  // Exact same spot without nudge must be rejected (no furniture-on-furniture overlap)
  const okDup = guard.tryRegister(
    world,
    { id: 'c2', kind: 'bed', x: 8 * VOXEL_SIZE, y: (fy + 1) * VOXEL_SIZE, z: 8 * VOXEL_SIZE, yaw: 0, label: 'Bed', opened: false, searchable: false, lootTier: 'civilian', slots: [] },
    (c) => placedList.push({ x: c.x, z: c.z }),
    false,
  );
  assert.equal(okDup, false, 'Overlapping duplicate bed must be rejected');

  // Same spot WITH nudge must either relocate clear or reject safely
  const okNudge = guard.tryRegister(
    world,
    { id: 'c3', kind: 'crate', x: 8 * VOXEL_SIZE, y: (fy + 1) * VOXEL_SIZE, z: 8 * VOXEL_SIZE, yaw: 0, label: 'Crate', opened: false, searchable: true, lootTier: 'civilian', slots: [] },
    (c) => placedList.push({ x: c.x, z: c.z }),
    true,
  );
  if (okNudge && placedList.length === 2) {
    assert.ok(
      Math.hypot(placedList[1].x - placedList[0].x, placedList[1].z - placedList[0].z) >= 0.45,
      'Nudged crate must not share center with bed',
    );
  }
});

test('water tower style variety, text auto-scaling for long names, colliders & climbable metal ladder', () => {
  const seenPalettes = new Set<string>();
  const seenFonts = new Set<string>();
  const names = ['Red Lodge', 'Cheyenne', 'Thunder Basin', 'Medicine Bow Crossing', 'Split Rock Springs', 'Cinder Creek'];
  for (let i = 0; i < names.length; i++) {
    const st = pickWaterTowerStyle(names[i], 100 + i * 31);
    seenPalettes.add(st.palette.id);
    seenFonts.add(st.font.id);
    assert.ok(WATER_TOWER_PALETTES.some((p) => p.id === st.palette.id));
    assert.ok(WATER_TOWER_FONTS.some((f) => f.id === st.font.id));
  }
  assert.ok(seenPalettes.size >= 3, 'Water towers should vary paint/material palettes');
  assert.ok(seenFonts.size >= 2, 'Water towers should vary pixel font styles');

  const panelW = 240;
  const panelH = 128;
  const shortLayout = computeWaterTowerTextLayout('ELK', panelW, panelH);
  const longLayout = computeWaterTowerTextLayout('SUPERLONGWYOMINGFRONTIERTOWNNAME', panelW, panelH);
  assert.ok(longLayout.fontSizePx < shortLayout.fontSizePx, 'Long town name must scale font size down');
  assert.ok(longLayout.totalHeightPx <= panelH, 'Scaled text height must fit panel height');
  const multiWord = computeWaterTowerTextLayout('Medicine Bow Crossing Station', panelW, panelH);
  assert.ok(multiWord.lines.length >= 1 && multiWord.lines.length <= 2);

  const boxes = getWaterTowerColliderBoxes(20, 4, 20);
  const hasDeck = boxes.some(
    (b) => Math.abs(b.maxY - (4 + WATER_TOWER_DIMS.catwalkHeightM)) < 0.05 && b.maxX - b.minX > 4,
  );
  assert.ok(hasDeck, 'Water tower must provide walkable catwalk deck collider');

  const world = new HalfVoxelWorld();
  const props: any[] = [];
  const ctx = {
    seed: 99,
    world,
    sampleHeight: () => 4,
    levelPad: () => 4,
    registerContainer: () => {},
    registerProp: (p: any) => props.push(p),
    registerDecal: () => {},
    registerLoot: () => {},
    registerPoi: () => {},
    registerRaiderCamp: () => {},
    registerSuburbZone: () => {},
    registerGhoulCave: () => {},
  };
  stampTownWaterTower(ctx as any, 20, 20, 4, 'Thunder Basin', 1337);
  const ladVz = 20 + Math.round(WATER_TOWER_DIMS.ladderOffsetZM / VOXEL_SIZE);
  let ladderBlockCount = 0;
  for (let y = 0; y <= 4 + Math.round(WATER_TOWER_DIMS.catwalkHeightM / VOXEL_SIZE) + 2; y++) {
    if (world.getBlock(20, y, ladVz) === BLOCK_IDS.RUSTED_METAL_LADDER) ladderBlockCount++;
  }
  assert.equal(ladderBlockCount, 0, 'Water tower must NOT stamp detached RUSTED_METAL_LADDER blocks nearby');
  const wtProp = props.find((p) => p.kind === 'water_tower');
  assert.ok(wtProp, 'Water tower prop must be registered');
  assert.ok(boxes.length >= 45, `Expected high-precision segmented colliders, got ${boxes.length}`);
});

test('prairie chapel pews face south backrest away from altar', () => {
  const world = new HalfVoxelWorld();
  const ctx = {
    seed: 42,
    world,
    sampleHeight: () => 4,
    levelPad: () => 4,
    registerContainer: () => {},
    registerProp: () => {},
    registerDecal: () => {},
    registerLoot: () => {},
    registerPoi: () => {},
    registerRaiderCamp: () => {},
    registerSuburbZone: () => {},
    registerGhoulCave: () => {},
  };
  stampPrairieChapel(ctx as any, 24, 24);
  let pewCount = 0;
  let rightFacing = 0;
  for (let z = 0; z < 48; z++) {
    for (let x = 0; x < 48; x++) {
      for (let y = 0; y < 16; y++) {
        if (world.getBlock(x, y, z) === BLOCK_IDS.PINE_STAIRS) {
          pewCount++;
          if (world.getBlockFacing(x, y, z) === 1) rightFacing++;
        }
      }
    }
  }
  assert.ok(pewCount > 0, 'Chapel should contain pews');
  assert.equal(rightFacing, pewCount, 'All chapel pews must have backrest facing south (1)');
});

test('zombies bang and claw at closed doors without ever opening or breaking them', () => {
  const world = new HalfVoxelWorld();
  for (let x = 0; x < 24; x++) {
    for (let z = 0; z < 24; z++) {
      world.setBlock(x, 1, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
    }
  }
  const doorVx = 12;
  const doorVz = 11;
  for (let x = 6; x <= 18; x++) {
    for (let y = 2; y <= 7; y++) {
      world.setBlock(x, y, doorVz, x === doorVx && y <= 5 ? BLOCK_IDS.PINE_DOOR_PANEL : BLOCK_IDS.PINE_FLOOR_PLANK, false);
    }
  }
  const pack = spawnAlertedInfectedPack(world, (doorVx + 0.5) * VOXEL_SIZE, (doorVz - 0.8) * VOXEL_SIZE, 1, (doorVx + 0.5) * VOXEL_SIZE, (doorVz + 2.5) * VOXEL_SIZE, 1.0);
  assert.equal(pack.length, 1, 'Expected 1 spawned infected');
  const inf = pack[0];
  inf.x = (doorVx + 0.5) * VOXEL_SIZE;
  inf.y = 2 * VOXEL_SIZE;
  inf.z = (doorVz - 0.5) * VOXEL_SIZE;
  inf.state = 'chase';
  inf.alertTimer = 25;
  inf.targetX = (doorVx + 0.5) * VOXEL_SIZE;
  inf.targetZ = (doorVz + 2.5) * VOXEL_SIZE;
  inf.breachCooldown = 0;

  const dummyPlayer: any = {
    x: (doorVx + 0.5) * VOXEL_SIZE,
    y: 2 * VOXEL_SIZE,
    z: (doorVz + 2.5) * VOXEL_SIZE,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    stance: 'stand',
    underRoof: true,
    stealthVisibility: 1,
    bio: { alive: true, hp: 100, bleed: 0, infection: 0, stamina: 100 },
  };
  const climate = createInitialClimate();
  const loudSounds = [{ x: dummyPlayer.x, y: dummyPlayer.y + 1, z: dummyPlayer.z, db: 95, age: 0 }];

  let beatCount = 0;
  let sawBanging = false;
  for (let step = 0; step < 30; step++) {
    const res = stepInfectedAI([inf], dummyPlayer, world, climate, loudSounds, [], 0.1, true, 1.0, [], [], [], [], 0, 1.0);
    beatCount += res.doorBeatenList?.length ?? 0;
    if (inf.bangingDoor) sawBanging = true;
  }

  assert.equal(
    world.getBlock(doorVx, 2, doorVz),
    BLOCK_IDS.PINE_DOOR_PANEL,
    'Closed pine door must NEVER be opened or broken by zombies',
  );
  assert.equal(sawBanging, true, 'Zombie should enter bangingDoor animation state against closed door');
  assert.ok(beatCount > 0, 'Zombie should emit doorBeatenList bang events');
});

test('evaluateTownRescueState rallies free NPCs and awards reputation when clearing siege on all-trapped town', () => {
  const partial = evaluateTownRescueState(
    [
      { id: 'npc_1', alive: true, x: 10, z: 10, trappedInside: true, doorX: 12, doorZ: 10 },
      { id: 'npc_2', alive: true, x: 30, z: 20, trappedInside: false },
    ],
    [{ id: 'z_1', alive: true, x: 13, z: 10, bangingDoor: true }],
    false,
  );
  assert.equal(partial.allLivingTrapped, false);
  assert.ok(partial.assistTarget !== null, 'Free NPC must receive assistTarget to save trapped comrade');
  assert.equal(partial.rescueCompleted, false);

  const underSiege = evaluateTownRescueState(
    [
      { id: 'npc_1', alive: true, x: 10, z: 10, trappedInside: true, doorX: 12, doorZ: 10 },
      { id: 'npc_2', alive: true, x: 14, z: 10, trappedInside: true, doorX: 16, doorZ: 10 },
    ],
    [{ id: 'z_1', alive: true, x: 13, z: 10, bangingDoor: true }],
    false,
  );
  assert.equal(underSiege.allLivingTrapped, true);
  assert.equal(underSiege.besiegingZombieIds.length, 1);
  assert.equal(underSiege.rescueCompleted, false);

  const cleared = evaluateTownRescueState(
    [
      { id: 'npc_1', alive: true, x: 10, z: 10, trappedInside: true, doorX: 12, doorZ: 10 },
      { id: 'npc_2', alive: true, x: 14, z: 10, trappedInside: true, doorX: 16, doorZ: 10 },
    ],
    [],
    true,
  );
  assert.equal(cleared.rescueCompleted, true);
  assert.ok(cleared.reputationReward > 0, 'Clearing siege trapping all living NPCs must award reputation points');
});
