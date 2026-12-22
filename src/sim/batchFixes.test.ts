import test from 'node:test';
import assert from 'node:assert/strict';
import { getCatalogItemByCode } from './catalog.ts';
import { spawnFirearmProjectiles } from './ballistics.ts';
import { isNuclearAreaForWildlife } from './wildlife.ts';
import { pickArchetypeForCoord } from './infected.ts';
import { BUILD_WAND_MODES, computeWandPreviewCoords } from './worldRules.ts';
import { HalfVoxelWorld } from './voxelWorld.ts';

test('hunting bow broadhead arrows deal rifle-grade effective energy at full draw', () => {
  const bow = getCatalogItemByCode('wpn_hunting_bow');
  assert.ok(bow?.firearm, 'wpn_hunting_bow firearm trait must exist');
  const fullDraw = spawnFirearmProjectiles(bow.firearm, 0, 1.6, 0, 0, 0, -1, 12, 0, { energyScale: 8.2 });
  assert.equal(fullDraw.length, 1);
  const p = fullDraw[0];
  const speed = Math.hypot(p.vx, p.vy, p.vz);
  const effKe = 0.5 * p.bulletMassKg * speed * speed * (p.energyScale ?? 1);
  assert.ok(effKe >= 1500 && effKe <= 2400, `Expected rifle-grade arrow KE, got ${effKe.toFixed(1)} J`);
  assert.equal(p.isArrow, true);

  const halfDraw = spawnFirearmProjectiles(
    { ...bow.firearm, muzzleVelocityMs: bow.firearm.muzzleVelocityMs * 0.55 },
    0, 1.6, 0, 0, 0, -1, 12, 0,
    { energyScale: 8.2 },
  )[0];
  const halfSpeed = Math.hypot(halfDraw.vx, halfDraw.vy, halfDraw.vz);
  const halfKe = 0.5 * halfDraw.bulletMassKg * halfSpeed * halfSpeed * (halfDraw.energyScale ?? 1);
  assert.ok(halfKe < effKe * 0.45, 'Half-draw arrow should deal significantly less energy than full draw');
});

test('wildlife nuclear area exclusion detects radiation sources with buffer', () => {
  const world = new HalfVoxelWorld();
  world.radiationSources.push({ vx: 200, vy: 20, vz: 200, msvH: 0.4 });
  assert.equal(isNuclearAreaForWildlife(world, 100, 100, 20), true);
  assert.equal(isNuclearAreaForWildlife(world, 118, 100, 20), true);
});

test('pickArchetypeForCoord produces valid biome-driven infected variants', () => {
  const validIds = new Set<string>();
  for (let x = -400; x <= 400; x += 200) {
    for (let z = -400; z <= 400; z += 200) {
      for (const r of [0.05, 0.25, 0.5, 0.75, 0.95]) {
        const id = pickArchetypeForCoord(x, z, r);
        assert.ok(typeof id === 'string' && id.length > 0);
        validIds.add(id);
      }
    }
  }
  assert.ok(validIds.size >= 3, `Expected multiple biome infected variants, got ${validIds.size}`);
});

test('Alt radial build modes expose all 8 voxel building patterns', () => {
  assert.equal(BUILD_WAND_MODES.length, 8);
  const floor = computeWandPreviewCoords('floor', [0, 5, 0], [0, 1, 0]);
  assert.equal(floor.length, 9);
  const col = computeWandPreviewCoords('column', [2, 5, 2], [0, 1, 0]);
  assert.equal(col.length, 4);
  const wall = computeWandPreviewCoords('wall', [0, 5, 0], [0, 0, 1]);
  assert.equal(wall.length, 9);
  const ext = computeWandPreviewCoords('wand_ext', [0, 5, 0], [0, 1, 0], [[0, 4, 0], [1, 4, 0]]);
  assert.deepEqual(ext, [[0, 5, 0], [1, 5, 0]]);
});
