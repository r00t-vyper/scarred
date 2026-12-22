import assert from 'node:assert/strict';
import test from 'node:test';
import { computeVaultDoorGeometryMetrics, getDoorTextureMetrics } from './doorMetrics';
import { BLOCK_IDS } from './catalog';
import { HalfVoxelWorld } from './voxelWorld';
import { stampVaultBunker, StructureContext } from './structures';

test('door texture metrics resolve crisp 1x2, 1x3, and 1x4 blueprints at 32px/m', () => {
  const d12 = getDoorTextureMetrics(0.5, 1.0);
  assert.equal(d12.variant, '1x2');
  assert.equal(d12.heightBlocks, 2);
  assert.equal(d12.texW, 16);
  assert.equal(d12.texH, 32);

  const d13 = getDoorTextureMetrics(0.5, 1.5);
  assert.equal(d13.variant, '1x3');
  assert.equal(d13.heightBlocks, 3);
  assert.equal(d13.texW, 16);
  assert.equal(d13.texH, 48);

  const d14 = getDoorTextureMetrics(0.5, 2.0);
  assert.equal(d14.variant, '1x4');
  assert.equal(d14.heightBlocks, 4);
  assert.equal(d14.texW, 16);
  assert.equal(d14.texH, 64);

  const twinVault = getDoorTextureMetrics(0.75, 2.0);
  assert.equal(twinVault.heightBlocks, 4);
  assert.equal(twinVault.texW, 24);
  assert.equal(twinVault.texH, 64);
});

test('vault door 3D metrics never clip jambs, twin leaves, or overlap layers and keep valve wheel compact', () => {
  for (const [leafW, heightM] of [
    [0.5, 1.0],
    [0.5, 1.5],
    [0.5, 2.0],
    [0.75, 2.0],
  ]) {
    const thick = 0.14;
    const halfThick = thick * 0.5;
    const m = computeVaultDoorGeometryMetrics(leafW, heightM, thick);

    // Strictly inside leaf bounds with clean margin on both left jamb & center meeting seam
    assert.ok(m.minOuterX >= 0.04, `leafW=${leafW} minOuterX=${m.minOuterX} too close to jamb`);
    assert.ok(m.maxOuterX <= leafW - 0.04, `leafW=${leafW} maxOuterX=${m.maxOuterX} clips sibling leaf`);

    // Compact realistic valve handwheel (<= 22cm diameter!) and spokes fit strictly inside rim
    assert.ok(m.wheelRadius * 2 <= 0.22, `valve wheel too large: diameter=${m.wheelRadius * 2}m`);
    assert.ok(m.spokeLen * 0.5 <= m.wheelRadius, 'wheel spokes must not poke outside torus rim');

    // Monotonic Z-layering from slab surface outward -> zero Z-fighting
    assert.ok(m.plateZ > halfThick);
    assert.ok(m.discZ > m.plateZ);
    assert.ok(m.ringZ > halfThick + m.plateDepth + m.discDepth);
    assert.ok(m.wheelZ > m.ringZ + m.ringTube);
    assert.ok(m.hubZ > m.wheelZ);
  }
});

test('hidden_shed vault keeps shed walls, doorway, floor planks, and roof 100% intact with clear ladder shaft', () => {
  const world = new HalfVoxelWorld();
  const cx = 64;
  const cz = 64;
  const surfY = 30;
  const ctx: StructureContext = {
    world,
    seed: 999,
    sampleHeight: () => surfY - 1,
    sampleSurfaceBlock: () => BLOCK_IDS.HIGH_PLAINS_LOAM,
    levelPad: (x0, z0, x1, z1, y, _depth, groundBlock) => {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          for (let yy = y - 10; yy < y; yy++) {
            world.setBlock(x, yy, z, groundBlock ?? BLOCK_IDS.HIGH_PLAINS_LOAM, false);
          }
          for (let yy = y; yy <= y + 8; yy++) {
            world.setBlock(x, yy, z, BLOCK_IDS.AIR, false);
          }
        }
      }
    },
    registerContainer: () => {},
    registerProp: () => {},
    registerLoot: () => {},
    registerPoi: () => {},
    registerSuburbZone: () => {},
    registerRaiderCamp: () => {},
    registerGhoulCave: () => {},
  };

  stampVaultBunker(ctx, cx, cz, 'Test Hidden Shed Vault', 'hidden_shed');

  // Shed footprint is x: cx-3..cx+3, z: cz-3..cz+3, y: surfY-1..surfY+6
  for (let y = surfY - 1; y <= surfY + 6; y++) {
    for (let x = cx - 4; x <= cx + 4; x++) {
      for (let z = cz - 4; z <= cz + 4; z++) {
        const id = world.getBlock(x, y, z);
        assert.notEqual(
          id,
          BLOCK_IDS.VAULT_STEEL_WALL,
          `Vault steel wall leaked into shed at (${x}, ${y}, ${z})`,
        );
        assert.notEqual(
          id,
          BLOCK_IDS.REINFORCED_CONCRETE,
          `Vault concrete leaked into shed at (${x}, ${y}, ${z})`,
        );
        assert.notEqual(
          id,
          BLOCK_IDS.COBBLESTONE_STAIRS,
          `Vault stairwell leaked into shed at (${x}, ${y}, ${z})`,
        );
      }
    }
  }

  // Front shed double doors MUST remain intact
  assert.equal(world.getBlock(cx, surfY, cz + 3), BLOCK_IDS.PINE_DOOR_PANEL);
  assert.equal(world.getBlock(cx + 1, surfY, cz + 3), BLOCK_IDS.PINE_DOOR_PANEL);

  // Secret 2x2 vault trapdoor sits intact in shed floor at (cx-1..cx, cz-1..cz, surfY-1)
  for (let dx = 0; dx <= 1; dx++) {
    for (let dz = 0; dz <= 1; dz++) {
      assert.equal(world.getBlock(cx - 1 + dx, surfY - 1, cz - 1 + dz), BLOCK_IDS.VAULT_TRAPDOOR_CLOSED);
    }
  }

  // Shaft directly beneath hatch must be open with a working ladder descending into vestibule
  assert.equal(world.getBlock(cx - 1, surfY - 2, cz - 1), BLOCK_IDS.METAL_LADDER);
  assert.equal(world.getBlock(cx, surfY - 2, cz - 1), BLOCK_IDS.AIR);
  assert.equal(world.getBlock(cx, surfY - 3, cz - 1), BLOCK_IDS.AIR);
  assert.equal(world.getBlock(cx, surfY - 4, cz - 1), BLOCK_IDS.AIR);
});
