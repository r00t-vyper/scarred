import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import { BLOCK_IDS } from './catalog';
import { createInitialCharacter } from './character';
import { createInitialClimate } from './worldGen';
import { createStartingPouch } from './crafting';
import { getElectronChromiumFlags } from './settingsConfig';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { resolveEntityVerticalMove } from './aiPathfinding';
import { stepInfectedAI, type InfectedEntity } from './infected';
import { ANIMAL_SPECS, stepWildlifeAndBirds, applyAnimalHit, type WildlifeEntity } from './wildlife';
import { generateCorpseLootGrid } from './worldLoot';
import { getShopOffersForNpc, SHOP_OFFERS } from './shopkeeper';

const require = createRequire(import.meta.url);
const gpuFlags = require('../../electron/gpuFlags.cjs') as {
  buildChromiumGpuSwitches: (prefs: Record<string, unknown>, platform?: string) => {
    effectiveBackend: string;
    cliFlags: string[];
  };
};
const nativeBridge = require('../../electron/upscaling/nativeBridge.cjs') as {
  scanUpscalerStatus: () => {
    fsr3: { webgl2RuntimeActive: boolean; shadersPresent: boolean; files: Record<string, boolean> };
    dlss4: { nativeNgxPresent: boolean };
  };
};

function buildPoolWithBankWorld(): HalfVoxelWorld {
  const world = new HalfVoxelWorld();
  // Solid ground at vy = 0..7 (surface at y = 4.0m)
  for (let vx = 0; vx < 48; vx++) {
    for (let vz = 0; vz < 48; vz++) {
      for (let vy = 0; vy <= 7; vy++) {
        world.setBlock(vx, vy, vz, BLOCK_IDS.PACKED_RANCH_DIRT, true);
      }
    }
  }
  // Carve a 2-voxel-deep water pool (surface at y = 4.0m, bed at y = 2.0m) for vx 10..20, vz 10..24
  for (let vx = 10; vx <= 20; vx++) {
    for (let vz = 10; vz <= 24; vz++) {
      for (let vy = 4; vy <= 7; vy++) {
        world.setBlock(vx, vy, vz, BLOCK_IDS.SNOWMELT_WATER, true);
      }
    }
  }
  return world;
}

describe('Vulkan flags & FSR/DLSS runtime bridge', () => {
  it('uses clean Vulkan flags without experimental VulkanFromANGLE/DefaultANGLEVulkan', () => {
    const res = gpuFlags.buildChromiumGpuSwitches({ graphicsBackend: 'vulkan' }, 'win32');
    assert.equal(res.effectiveBackend, 'vulkan');
    assert.ok(res.cliFlags.includes('--use-angle=vulkan'));
    assert.ok(res.cliFlags.includes('--enable-features=Vulkan'));
    assert.ok(res.cliFlags.includes('--disable-features=VulkanFromANGLE,DefaultANGLEVulkan'));
    assert.ok(!res.cliFlags.includes('--enable-zero-copy'));

    const tsFlags = getElectronChromiumFlags({
      graphicsBackend: 'vulkan',
      vsyncEnabled: true,
      frameLimitFps: 0,
      nvidiaReflex: 'on',
    });
    assert.ok(tsFlags.includes('--enable-features=Vulkan'));
    assert.ok(tsFlags.includes('--disable-features=VulkanFromANGLE,DefaultANGLEVulkan'));
    assert.ok(!tsFlags.includes('--enable-zero-copy'));
  });

  it('reports FSR 3 WebGL2 runtime shaders ready without fabricating DLLs', () => {
    const status = nativeBridge.scanUpscalerStatus();
    assert.equal(status.fsr3.webgl2RuntimeActive, true);
    assert.equal(status.fsr3.shadersPresent, true);
    assert.equal(status.fsr3.files['ffx_fsr3_temporal.glsl'], true);
    assert.equal(status.fsr3.files['ffx_fsr3_optical_flow_fg.glsl'], true);
    assert.equal(status.fsr3.files['ffx_fsr3_rcas.glsl'], true);
  });
});

describe('Water jump-out & hand-built world compatibility', () => {
  it('marks resolveEntityVerticalMove as jumping while climbing a 1m bank out of water', () => {
    const entity = { y: 3.1, vy: 0 };
    const r = resolveEntityVerticalMove(entity, 4.0, 0.55, false, 0.05);
    assert.equal(r.jumping, true);
    assert.ok(entity.y > 3.1);
    assert.ok((entity.vy ?? 0) > 0);
  });

  it('lets a zombie swim and climb out of a water pool onto dry land', () => {
    const world = buildPoolWithBankWorld();
    const player = createInitialCharacter(24 * VOXEL_SIZE, 4.0, 16 * VOXEL_SIZE);
    const climate = createInitialClimate();

    const inf: InfectedEntity = {
      id: 9001,
      archetype: 'fresh_sprinter',
      outfitId: 'red_flannel',
      x: 19 * VOXEL_SIZE,
      y: 3.25,
      z: 16 * VOXEL_SIZE,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      hp: 80,
      maxHp: 80,
      alive: true,
      isSwimming: true,
      state: 'chase',
      alertTimer: 10,
      attackCooldown: 0,
      stridePhase: 0,
      hitFlashTimer: 0,
      staggerTimer: 0,
      lastHeardX: player.x,
      lastHeardZ: player.z,
      steerBias: 1,
      steerHoldTimer: 0,
      patrolTimer: 0,
      patrolAngle: 0,
      isCrawler: false,
      limbIntact: { leftArm: true, rightArm: true, leftLeg: true, rightLeg: true },
      dismemberedCount: 0,
      breachCooldown: 0,
      fallTimer: 0,
      deathSpin: 0,
      variantSeed: 1,
      scale: 1,
      hasSoundPlayed: true,
    } as unknown as InfectedEntity;

    for (let i = 0; i < 160; i++) {
      stepInfectedAI([inf], player, world, climate, [], [], 0.05);
    }
    assert.ok(inf.x >= 20.5 * VOXEL_SIZE, `Expected zombie to exit pool onto bank, got x=${inf.x}`);
    assert.ok(inf.y >= 3.85, `Expected zombie on bank height ~4.0, got y=${inf.y}`);
  });

  it('lets a fleeing black bear jump out of water on a world without columnGenerator', () => {
    const world = buildPoolWithBankWorld();
    assert.equal(world.hasColumnGenerator, false);
    const player = createInitialCharacter(26 * VOXEL_SIZE, 4.0, 16 * VOXEL_SIZE);

    const bear: WildlifeEntity = {
      id: 777,
      species: 'black_bear',
      x: 19 * VOXEL_SIZE,
      y: 3.3,
      z: 16 * VOXEL_SIZE,
      yaw: Math.PI / 2,
      vx: 0,
      vy: 0,
      vz: 0,
      hp: ANIMAL_SPECS.black_bear.maxHp,
      maxHp: ANIMAL_SPECS.black_bear.maxHp,
      alive: true,
      harvested: false,
      state: 'hunt',
      stateTimer: 10,
      stridePhase: 0,
      hitFlashTimer: 0,
      fallTimer: 0,
      targetX: 25 * VOXEL_SIZE,
      targetZ: 16 * VOXEL_SIZE,
      isSwimming: true,
    };

    for (let i = 0; i < 120; i++) {
      stepWildlifeAndBirds([bear], [], world, player, [], 0.05);
    }
    assert.ok(bear.x > 19.8 * VOXEL_SIZE, `Expected bear to move onto bank, got x=${bear.x}`);
    assert.ok(bear.y >= 3.8, `Expected bear up on bank height ~4.0, got y=${bear.y}`);
  });
});

describe('Black Bear, Coyote loot & Town NPC trades', () => {
  it('defines rare black_bear stats and provokes bear when damaged', () => {
    assert.equal(ANIMAL_SPECS.black_bear.label, 'Black Bear');
    assert.ok(ANIMAL_SPECS.black_bear.maxHp >= 200);
    const bear: WildlifeEntity = {
      id: 801,
      species: 'black_bear',
      x: 0,
      y: 4,
      z: 0,
      yaw: 0,
      vx: 0,
      vz: 0,
      hp: 240,
      maxHp: 240,
      alive: true,
      harvested: false,
      state: 'graze',
      stateTimer: 5,
      stridePhase: 0,
      hitFlashTimer: 0,
      fallTimer: 0,
      targetX: 0,
      targetZ: 0,
    };
    const res = applyAnimalHit(bear, 400, 12, 0);
    assert.equal(res.killed, false);
    assert.equal(bear.state, 'hunt');
  });

  it('drops tradable pelts and bear claws from coyote and black_bear carcasses', () => {
    const coyoteLoot = generateCorpseLootGrid('coyote', 42);
    assert.ok(coyoteLoot.some((s) => s?.resourceKey === 'coyotePelt'));

    const bearLoot = generateCorpseLootGrid('black_bear', 99);
    assert.ok(bearLoot.some((s) => s?.resourceKey === 'bearPelt'));
    assert.ok(bearLoot.some((s) => s?.resourceKey === 'bearClaw'));
  });

  it('wires coyote & bear loot into starting pouch and town NPC barter offers', () => {
    const pouch = createStartingPouch();
    assert.equal(pouch.coyotePelt, 0);
    assert.equal(pouch.bearPelt, 0);
    assert.equal(pouch.bearClaw, 0);

    assert.ok(SHOP_OFFERS.some((o) => o.baseCosts.some((c) => c.key === 'coyotePelt')));
    assert.ok(SHOP_OFFERS.some((o) => o.baseCosts.some((c) => c.key === 'bearPelt')));
    assert.ok(SHOP_OFFERS.some((o) => o.baseCosts.some((c) => c.key === 'bearClaw')));

    const margeOffers = getShopOffersForNpc('npc_marge', 0, { coyotePelt: 1, bearPelt: 1 });
    assert.ok(margeOffers.some((o) => o.id === 'marge_trade_coyote_pelt' && o.canAfford));
    assert.ok(margeOffers.some((o) => o.id === 'marge_trade_bear_pelt' && o.canAfford));

    const daleOffers = getShopOffersForNpc('npc_dale', 0, { bearClaw: 2, coyotePelt: 1 });
    assert.ok(daleOffers.some((o) => o.id === 'dale_bear_claw_ammo' && o.canAfford));
    assert.ok(daleOffers.some((o) => o.id === 'dale_coyote_pelt_shells' && o.canAfford));
  });
});
