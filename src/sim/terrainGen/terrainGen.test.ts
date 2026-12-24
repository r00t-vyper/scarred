import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_IDS, getFullBlockForSlab, resolveSlabPlacementHalf } from '../catalog';
import { CHUNKS_Y, HalfVoxelWorld, WORLD_VY } from '../voxelWorld';
import {
  BALANCED_REALISTIC_CONFIG,
  BiomeRegistryBuilder,
  EPIC_TECTONIC_CONFIG,
  createTerrainPipeline,
  debugImageToPPM,
  deserializeWorldGenConfig,
  evaluateDensity3D,
  evaluateRiverCarve,
  evaluateSnowRetention,
  exportDebugMaps,
  hashBiomeSeed,
  registerCoreStarterBiomes,
  sampleChunkDensityInterpolated,
  serializeWorldGenConfig,
} from './index';

test('world depth is expanded to 256 half-voxels (16 vertical subchunks) with top/bottom slab support', () => {
  assert.equal(WORLD_VY, 256);
  assert.equal(CHUNKS_Y, 16);

  const world = new HalfVoxelWorld();
  world.setBlock(10, 120, 10, BLOCK_IDS.SLATE_ROOF_SLAB, false);
  world.setSlabHalf(10, 120, 10, 'top');
  assert.equal(world.getSlabHalf(10, 120, 10), 'top');
  const topY = world.getVoxelTopY(10, 120, 10);
  assert.equal(topY, 121 * 0.5);

  world.setBlock(12, 120, 10, BLOCK_IDS.CAVE_STONE_SLAB, false);
  world.setSlabHalf(12, 120, 10, 'bottom');
  assert.equal(world.getSlabHalf(12, 120, 10), 'bottom');
  assert.equal(world.getVoxelTopY(12, 120, 10), 120 * 0.5 + 0.25);

  // Breaking block clears slab half automatically
  world.setBlock(10, 120, 10, BLOCK_IDS.AIR, false);
  assert.equal(world.getSlabHalf(10, 120, 10), 'bottom');

  // Slab-to-full-block merging
  assert.equal(getFullBlockForSlab(BLOCK_IDS.CAVE_STONE_SLAB), BLOCK_IDS.CAVE_STONE);
  assert.equal(getFullBlockForSlab(BLOCK_IDS.CAVE_SLATE_SLAB), BLOCK_IDS.CAVE_SLATE);
  assert.equal(getFullBlockForSlab(BLOCK_IDS.DEEP_BASALT_SLAB), BLOCK_IDS.DEEP_BASALT);
  assert.equal(getFullBlockForSlab(BLOCK_IDS.LIMESTONE_SLAB), BLOCK_IDS.WET_LIMESTONE);
  assert.equal(getFullBlockForSlab(BLOCK_IDS.WIND_RIVER_GRANITE_SLAB), BLOCK_IDS.WIND_RIVER_GRANITE);
  assert.equal(getFullBlockForSlab(BLOCK_IDS.SLATE_ROOF_SLAB), BLOCK_IDS.SLATE_ROOF_TILE);
  assert.equal(getFullBlockForSlab(BLOCK_IDS.CEDAR_SHINGLE_SLAB), BLOCK_IDS.CEDAR_SHINGLE_ROOF);
  assert.equal(getFullBlockForSlab(BLOCK_IDS.MEADOW_SOD), undefined);

  // Placement half resolution
  assert.equal(resolveSlabPlacementHalf(-1, 0.5), 'top');
  assert.equal(resolveSlabPlacementHalf(1, 0.5), 'bottom');
  assert.equal(resolveSlabPlacementHalf(0, 0.72), 'top');
  assert.equal(resolveSlabPlacementHalf(0, 0.25), 'bottom');
});

test('pipeline is strictly deterministic across repeated runs & config round-trips', () => {
  const json = serializeWorldGenConfig(BALANCED_REALISTIC_CONFIG);
  const reloaded = deserializeWorldGenConfig(json);
  const pA = createTerrainPipeline(778899, BALANCED_REALISTIC_CONFIG);
  const pB = createTerrainPipeline(778899, reloaded);

  for (let x = -64; x <= 64; x += 16) {
    for (let z = -64; z <= 64; z += 16) {
      const a = pA.sampleBlendedColumn(x, z);
      const b = pB.sampleBlendedColumn(x, z);
      assert.equal(a.surfaceY, b.surfaceY);
      assert.equal(a.blend.primary.biome.id, b.blend.primary.biome.id);
      const dA = pA.evaluateDensity(x, 96, z);
      const dB = pB.evaluateDensity(x, 96, z);
      assert.equal(dA.density, dB.density);
    }
  }
});

test('ID-scoped biome seeding stays stable when adding future biomes & handles missing fallback', () => {
  const seed = 551122;
  const before = hashBiomeSeed(seed, 'core:alpine_peaks');

  const extended = createTerrainPipeline(seed, BALANCED_REALISTIC_CONFIG, (builder) => {
    builder.register({
      id: 'future:volcanic_caldera',
      displayName: 'Volcanic Caldera',
      debugColorHex: '#5a2e22',
      climate: { temperature: { min: 0.65, max: 1.0 }, erosion: { min: -1.0, max: -0.3 }, softness: 0.16 },
      landformId: 'RidgedAlpine',
      landformParams: { freq: 0.014, sharpness: 2.6, scale: 1.2 },
      palette: {
        topsoil: BLOCK_IDS.COLUMBIA_BASALT,
        subsoil: BLOCK_IDS.DEEP_BASALT,
        moderateSlope: BLOCK_IDS.POWDER_RIVER_SCORIA,
        cliffStrata: [BLOCK_IDS.DEEP_BASALT, BLOCK_IDS.COLUMBIA_BASALT, BLOCK_IDS.POWDER_RIVER_SCORIA],
        talus: BLOCK_IDS.POWDER_RIVER_SCORIA,
        riverbed: BLOCK_IDS.DEEP_BASALT,
        shoreline: BLOCK_IDS.COLUMBIA_BASALT,
        snowBlock: BLOCK_IDS.SNOW_DRIFT,
        slabRock: BLOCK_IDS.DEEP_BASALT_SLAB,
      },
      decorators: [],
    });
  });

  const after = hashBiomeSeed(seed, 'core:alpine_peaks');
  assert.equal(before, after, 'Existing biome seed must never shift when adding new biomes');
  assert.equal(extended.biomeRegistry.has('future:volcanic_caldera'), true);
  assert.equal(
    extended.biomeRegistry.getById('removed:nonexistent_dlc').id,
    extended.biomeRegistry.fallbackBiomeId,
    'Unknown biome IDs must gracefully fall back',
  );
});

test('adjacent chunk borders are seamless with zero vertical cliff discontinuities', () => {
  const pipeline = createTerrainPipeline(4242, BALANCED_REALISTIC_CONFIG);
  let maxDelta = 0;
  for (let z = -128; z <= 128; z += 4) {
    for (const bx of [-16, 0, 16, 32, 64]) {
      const hL = pipeline.sampleBlendedColumn(bx - 1, z).surfaceY;
      const hR = pipeline.sampleBlendedColumn(bx, z).surfaceY;
      maxDelta = Math.max(maxDelta, Math.abs(hR - hL));
    }
  }
  assert.ok(maxDelta < 8.0, `Expected smooth continuous chunk borders, max 1-voxel step was ${maxDelta}`);
});

test('subterranean river tunnels carve under mountain massifs while caves remain rare & tight', () => {
  const pipeline = createTerrainPipeline(1337, EPIC_TECTONIC_CONFIG);
  let foundTunnel = false;
  let caveAirSamples = 0;
  let totalSubSamples = 0;

  for (let x = -600; x <= 600; x += 12) {
    for (let z = -600; z <= 600; z += 12) {
      const { sample, blend, surfaceY } = pipeline.sampleBlendedColumn(x, z);
      const river = evaluateRiverCarve(sample, surfaceY, EPIC_TECTONIC_CONFIG);
      if (river.active && river.isTunnel) {
        const midY = Math.round((river.bedY + river.ceilingY) * 0.5);
        const ev = evaluateDensity3D(x, midY, z, sample, blend, 1337, EPIC_TECTONIC_CONFIG);
        if (ev.isSubterraneanRiver && ev.density <= 0) {
          foundTunnel = true;
        }
      }
      if (surfaceY > EPIC_TECTONIC_CONFIG.seaLevel + 18) {
        totalSubSamples++;
        const ev = evaluateDensity3D(x, EPIC_TECTONIC_CONFIG.seaLevel - 18, z, sample, blend, 1337, EPIC_TECTONIC_CONFIG);
        if (ev.isCaveCarve) caveAirSamples++;
      }
    }
  }

  assert.equal(foundTunnel, true, 'Expected at least one subterranean river tunnel under a mountain massif');
  const caveRatio = totalSubSamples > 0 ? caveAirSamples / totalSubSamples : 0;
  assert.ok(caveRatio < 0.25, `3D caves must stay rare & tight (got ratio ${caveRatio.toFixed(3)})`);
});

test('snow sheds on steep cliffs and strata bands expose rock; coarse density interpolation is fast', () => {
  const pipeline = createTerrainPipeline(999, BALANCED_REALISTIC_CONFIG);
  const sample = pipeline.sampleColumn(0, 0);

  assert.equal(evaluateSnowRetention(190, 0.12, sample, 0, BALANCED_REALISTIC_CONFIG), true);
  assert.equal(evaluateSnowRetention(170, 0.88, sample, 0, BALANCED_REALISTIC_CONFIG), false);

  const paintCliff = pipeline.paintVoxel(12, 150, 12, 165, 0, 0.92, 0.0);
  assert.equal(paintCliff.isCliffExposed, true);
  assert.equal(paintCliff.isSnow, false);

  const t0 = Date.now();
  const field = sampleChunkDensityInterpolated(0, 0, 16, 64, 16, 4, 8, (x, y, z) => y < 32 ? 32 - y : 32 - y);
  const elapsedMs = Date.now() - t0;
  assert.equal(field.length, 16 * 64 * 16);
  assert.ok(elapsedMs < 200, `Coarse interpolated chunk sampling should be fast (${elapsedMs}ms)`);
});

test('standalone 2D debug exporter produces valid RGBA buffers & PPM output for all 5 diagnostic maps', () => {
  const registry = registerCoreStarterBiomes(new BiomeRegistryBuilder()).build();
  const bundle = exportDebugMaps(registry, 42077, BALANCED_REALISTIC_CONFIG, -128, -128, 32, 8);

  for (const map of [bundle.heightmap, bundle.biomeMap, bundle.slopeMap, bundle.riverMask, bundle.crossSection]) {
    assert.ok(map.width === 32 && map.height > 0);
    assert.equal(map.data.length, map.width * map.height * 4);
  }
  const ppm = debugImageToPPM(bundle.biomeMap);
  assert.ok(ppm.startsWith('P3\n32 32\n255\n'));
});
