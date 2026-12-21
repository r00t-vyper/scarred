import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_IDS } from './catalog';
import {
  BLOCK_FLAMMABILITY,
  FireSimulation,
  findFurnitureSupportedByBlock,
  getBlockFlammability,
  isWaterBlockId,
} from './fireSystem';
import { VOXEL_SIZE } from './voxelWorld';

function makeMockWorld(blocks: Map<string, number>) {
  const key = (vx: number, vy: number, vz: number) => `${vx},${vy},${vz}`;
  return {
    getBlock(vx: number, vy: number, vz: number) {
      return blocks.get(key(vx, vy, vz)) ?? BLOCK_IDS.AIR;
    },
    setBlock(vx: number, vy: number, vz: number, id: number) {
      if (id === BLOCK_IDS.AIR) blocks.delete(key(vx, vy, vz));
      else blocks.set(key(vx, vy, vz), id);
      return true;
    },
  };
}

test('every declared BLOCK_IDS entry has an explicit flammability in [0, 1]', () => {
  for (const [name, id] of Object.entries(BLOCK_IDS)) {
    const f = BLOCK_FLAMMABILITY[id];
    assert.equal(typeof f, 'number', `Missing flammability for ${name} (${id})`);
    assert.ok(f >= 0 && f <= 1, `Out of range flammability ${f} for ${name}`);
  }
  assert.equal(getBlockFlammability(BLOCK_IDS.SNOWMELT_WATER), 0);
  assert.equal(getBlockFlammability(BLOCK_IDS.WIND_RIVER_GRANITE), 0);
  assert.equal(getBlockFlammability(BLOCK_IDS.IRON_DOOR_CLOSED), 0);
  assert.ok(getBlockFlammability(BLOCK_IDS.LODGEPOLE_LOG) > 0.3);
  assert.ok(getBlockFlammability(BLOCK_IDS.LODGEPOLE_NEEDLES) > 0.7);
  assert.ok(getBlockFlammability(BLOCK_IDS.EXPLOSIVE_FUEL_BARREL) === 1.0);
  assert.equal(isWaterBlockId(BLOCK_IDS.SNOWMELT_WATER), true);
  assert.equal(isWaterBlockId(BLOCK_IDS.LODGEPOLE_LOG), false);
});

test('fire can never ignite or touch water blocks or blocks adjacent to water', () => {
  const map = new Map<string, number>([
    ['0,5,0', BLOCK_IDS.SNOWMELT_WATER],
    ['1,5,0', BLOCK_IDS.LODGEPOLE_LOG], // touching water
    ['4,5,0', BLOCK_IDS.LODGEPOLE_LOG], // dry
  ]);
  const world = makeMockWorld(map);
  const fire = new FireSimulation();

  assert.equal(fire.ignite(world, 0, 5, 0), null, 'water itself must not ignite');
  assert.equal(fire.ignite(world, 1, 5, 0), null, 'log touching water must not ignite');
  const dry = fire.ignite(world, 4, 5, 0);
  assert.ok(dry !== null, 'dry log must ignite');

  // Pour water next to burning log -> next step immediately extinguishes it
  world.setBlock(5, 5, 0, BLOCK_IDS.SNOWMELT_WATER);
  const res = fire.step(world, 0.2, { rng: () => 0.99 });
  assert.equal(res.extinguished.length, 1);
  assert.equal(res.extinguished[0].reason, 'water');
  assert.equal(fire.getActiveCount(), 0);
});

test('burning block chars, breaks, and reports supported furniture above it', () => {
  const map = new Map<string, number>([
    ['2,4,2', BLOCK_IDS.LODGEPOLE_LOG],
    ['2,5,2', BLOCK_IDS.LODGEPOLE_NEEDLES],
  ]);
  const world = makeMockWorld(map);
  const fire = new FireSimulation();

  assert.ok(fire.ignite(world, 2, 4, 2, 0.9));
  let broken = false;
  for (let i = 0; i < 40 && !broken; i++) {
    const res = fire.step(world, 0.5, { rng: () => 0.1 });
    if (res.burnedOut.some((b) => b.vx === 2 && b.vy === 4 && b.vz === 2)) {
      broken = true;
      assert.equal(world.getBlock(2, 4, 2), BLOCK_IDS.AIR);
    }
  }
  assert.equal(broken, true, 'burning log must char and break');

  const furniture = [
    { id: 'crate_on_top', x: 2.5 * VOXEL_SIZE, y: 5 * VOXEL_SIZE, z: 2.5 * VOXEL_SIZE },
    { id: 'far_crate', x: 12 * VOXEL_SIZE, y: 5 * VOXEL_SIZE, z: 12 * VOXEL_SIZE },
  ];
  const collapsed = findFurnitureSupportedByBlock(furniture, 2, 4, 2);
  assert.equal(collapsed.length, 1);
  assert.equal(collapsed[0].id, 'crate_on_top');
});
