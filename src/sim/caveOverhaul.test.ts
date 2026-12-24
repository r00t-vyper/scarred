import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAVE_BIOME_PALETTES,
  CaveBiomeId,
  computeCaveDarknessFactor,
  evaluateCaveColumn,
  getCaveBiomeAt,
  isCaveRockBlock,
  shouldSpawnRareCaveZombie,
} from './caveOverhaul';
import { BLOCK_IDS } from './catalog';

test('all 6 distinct cave biomes are reachable procedurally and have valid palettes', () => {
  const seen = new Set<CaveBiomeId>();
  const seed = 42077;
  for (let gx = -24; gx <= 24; gx += 3) {
    for (let gz = -24; gz <= 24; gz += 3) {
      for (const vy of [5, 11, 16]) {
        const b = getCaveBiomeAt(gx * 16, vy, gz * 16, seed);
        seen.add(b);
      }
    }
  }
  const expected: CaveBiomeId[] = [
    'karst_limestone',
    'deep_slate_rift',
    'basalt_magma',
    'crystal_geode',
    'fungal_biolume',
    'abandoned_mine',
  ];
  for (const id of expected) {
    assert.ok(seen.has(id), `Expected cave biome "${id}" to spawn procedurally`);
    const pal = CAVE_BIOME_PALETTES[id];
    assert.ok(pal.label.length > 0);
    assert.ok(pal.wallBlocks.length > 0);
    assert.ok(pal.floorBlocks.length > 0);
    assert.ok(pal.dripRateMult > 0);
  }
});

test('evaluateCaveColumn is deterministic and carves multi-tier caves with variety', () => {
  const seed = 1337;
  let carvedColumns = 0;
  let deepCarved = 0;
  let upperCarved = 0;
  const biomesSeen = new Set<CaveBiomeId>();

  for (let vx = -140; vx <= 140; vx += 4) {
    for (let vz = -140; vz <= 140; vz += 4) {
      const a = evaluateCaveColumn({
        vx,
        vz,
        gy: 112,
        waterLevelVy: 96,
        seed,
        nearRoad: false,
        distSqFromCrash: 6400,
      });
      const b = evaluateCaveColumn({
        vx,
        vz,
        gy: 112,
        waterLevelVy: 96,
        seed,
        nearRoad: false,
        distSqFromCrash: 6400,
      });
      assert.deepEqual(a, b, 'evaluateCaveColumn must be strictly deterministic');
      if (a.length > 0) {
        carvedColumns++;
        for (const seg of a) {
          assert.ok(seg.ceilY > seg.floorY, 'ceiling must exceed floor');
          biomesSeen.add(seg.caveBiome);
          if (seg.floorY <= 52) deepCarved++;
          if (seg.floorY > 52) upperCarved++;
        }
      }
    }
  }
  assert.ok(carvedColumns > 40 && carvedColumns < 2000, `Expected expanded yet bounded cave network coverage, got ${carvedColumns}`);
  assert.ok(deepCarved > 0, 'Expected deep subterranean cave tiers');
  assert.ok(upperCarved > 0, 'Expected upper/mid subterranean cave tiers');
  assert.ok(biomesSeen.size >= 2, `Expected multiple biomes across cave tiers, got ${biomesSeen.size}`);
});

test('isCaveRockBlock recognizes all new underground stone & crystal blocks', () => {
  assert.equal(isCaveRockBlock(BLOCK_IDS.CAVE_SLATE), true);
  assert.equal(isCaveRockBlock(BLOCK_IDS.DEEP_BASALT), true);
  assert.equal(isCaveRockBlock(BLOCK_IDS.CALCITE_BLOCK), true);
  assert.equal(isCaveRockBlock(BLOCK_IDS.CAVE_MOSS_BLOCK), true);
  assert.equal(isCaveRockBlock(BLOCK_IDS.MAGMA_CRUST), true);
  assert.equal(isCaveRockBlock(BLOCK_IDS.MEADOW_SOD), false);
  assert.equal(isCaveRockBlock(BLOCK_IDS.AIR), false);
});

test('computeCaveDarknessFactor stays bright outdoors and crushes to near pitch-black deep underground', () => {
  const outdoors = computeCaveDarknessFactor({
    overheadSolidCount: 0,
    overheadCaveRock: false,
    playerY: 16,
    surfaceY: 16,
    lateralOccludedCount: 0,
  });
  assert.equal(outdoors, 0);

  const woodRoof = computeCaveDarknessFactor({
    overheadSolidCount: 1,
    overheadCaveRock: false,
    playerY: 16,
    surfaceY: 16,
    lateralOccludedCount: 4,
  });
  assert.ok(woodRoof < 0.2, `House roof must not trigger pitch-black cave darkness (got ${woodRoof})`);

  const mouth = computeCaveDarknessFactor({
    overheadSolidCount: 2,
    overheadCaveRock: true,
    playerY: 14,
    surfaceY: 16,
    lateralOccludedCount: 2,
  });
  const deep = computeCaveDarknessFactor({
    overheadSolidCount: 8,
    overheadCaveRock: true,
    playerY: 4,
    surfaceY: 18,
    lateralOccludedCount: 7,
  });
  assert.ok(deep > mouth, 'Deep caves must be much darker than cave entrances');
  assert.ok(deep >= 0.88, `Deep caves must require light source / NVG (got ${deep})`);
});

test('shouldSpawnRareCaveZombie enforces rarity, ceiling height, and active cap', () => {
  const capped = shouldSpawnRareCaveZombie({
    vx: 11,
    vz: 11,
    floorY: 6,
    ceilY: 14,
    seed: 1337,
    caveBiome: 'abandoned_mine',
    existingCaveZombieCount: 3,
    maxCaveZombies: 3,
  });
  assert.equal(capped, false, 'Must respect maxCaveZombies cap');

  const lowCeil = shouldSpawnRareCaveZombie({
    vx: 11,
    vz: 11,
    floorY: 6,
    ceilY: 8,
    seed: 1337,
    caveBiome: 'abandoned_mine',
    existingCaveZombieCount: 0,
    maxCaveZombies: 3,
  });
  assert.equal(lowCeil, false, 'Must reject cramped tunnels with < 4 voxels clearance');

  let spawns = 0;
  let total = 0;
  for (let x = 0; x < 40; x++) {
    for (let z = 0; z < 40; z++) {
      total++;
      if (
        shouldSpawnRareCaveZombie({
          vx: x * 22 + 11,
          vz: z * 22 + 11,
          floorY: 6,
          ceilY: 14,
          seed: 9999,
          caveBiome: 'karst_limestone',
          existingCaveZombieCount: 0,
          maxCaveZombies: 3,
        })
      ) {
        spawns++;
      }
    }
  }
  const rate = spawns / total;
  assert.ok(rate > 0.01 && rate < 0.25, `Cave zombie spawn rate should be rare but present (got ${rate.toFixed(3)})`);
});
