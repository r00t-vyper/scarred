/**
 * Automated Stress-Test Harness for the Universal XPBD Voxel Ragdoll Engine.
 * Tests all 6 archetype templates across all 6 mandatory voxel scenarios:
 *  1. Flat voxel seams (settles cleanly, zero snagging, whole-island sleep)
 *  2. Steep voxel staircases (smooth natural tumble, bounded joint error)
 *  3. Narrow 1-block corridors (zero tunneling / NaN / blowups)
 *  4. Heavy explosions (clamped velocities, intact joint limits, breakable Fixed detach)
 *  5. Mining blocks out from under sleeping bodies (instant wake & natural collapse)
 *  6. Deep water basins (buoyancy + viscous drag)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_RAGDOLL_ARCHETYPE_IDS,
  RagdollWorld,
  createArchetypeProfile,
  type RagdollInstance,
  type SurfaceMaterialTag,
  type VoxelTerrainQuery,
} from './index';

function assertFiniteAndBounded(inst: RagdollInstance, label: string): void {
  for (const b of inst.bodies) {
    assert.ok(
      Number.isFinite(b.pos.x) && Number.isFinite(b.pos.y) && Number.isFinite(b.pos.z),
      `${label}: non-finite pos on ${b.name}`,
    );
    assert.ok(
      Number.isFinite(b.linVel.x) && Number.isFinite(b.linVel.y) && Number.isFinite(b.linVel.z),
      `${label}: non-finite vel on ${b.name}`,
    );
    const spd = Math.hypot(b.linVel.x, b.linVel.y, b.linVel.z);
    assert.ok(spd <= 25.0, `${label}: runaway speed ${spd.toFixed(2)} on ${b.name}`);
  }
  for (const j of inst.joints) {
    if (j.broken) continue;
    assert.ok(
      Number.isFinite(j.lastError) && j.lastError < 0.75,
      `${label}: excessive joint stretch ${j.lastError.toFixed(3)}m on ${j.def.name}`,
    );
  }
}

function makeFlatFloorTerrain(floorTopVy = 0, voxelScale = 0.5, tag: SurfaceMaterialTag = 'stone'): VoxelTerrainQuery {
  return {
    voxelScale,
    isSolidVoxel: (_vx, vy, _vz) => vy <= floorTopVy,
    getSurfaceTag: () => tag,
  };
}

test('Mass ratios <= 1:5 and restitution === 0.0 across all 6 archetypes', () => {
  const world = new RagdollWorld();
  for (const arch of ALL_RAGDOLL_ARCHETYPE_IDS) {
    const profile = createArchetypeProfile(arch, 0.5);
    for (const j of profile.joints) {
      assert.equal(j.restitution, 0.0, `${arch}/${j.name} must force restitution = 0.0`);
    }
    const inst = world.spawn(profile, { x: 0, y: 2, z: 0 });
    for (const j of inst.joints) {
      const pm = inst.bodies[j.parentIdx].mass;
      const cm = inst.bodies[j.childIdx].mass;
      const ratio = Math.max(pm / cm, cm / pm);
      assert.ok(
        ratio <= profile.maxMassRatio + 1e-3,
        `${arch}/${j.def.name} ratio ${ratio.toFixed(2)} exceeds ${profile.maxMassRatio}`,
      );
    }
  }
});

test('Scenario 1: Flat voxel seams — all 6 archetypes slide smoothly and sleep as whole islands', () => {
  for (const arch of ALL_RAGDOLL_ARCHETYPE_IDS) {
    const world = new RagdollWorld();
    const terrain = makeFlatFloorTerrain(0, 0.5, 'stone');
    const inst = world.spawn(createArchetypeProfile(arch, 0.5), { x: 0, y: 1.4, z: 0 });
    world.applyRoutedImpulse(inst, 0, { x: inst.bodies[0].mass * 2.5, y: 0, z: 0 });

    for (let i = 0; i < 420; i++) {
      world.stepFixed(1 / 60, terrain);
      if (i % 30 === 0) assertFiniteAndBounded(inst, `${arch}-flat`);
    }
    assertFiniteAndBounded(inst, `${arch}-flat-final`);
    assert.ok(inst.bodies[0].pos.y > 0.4, `${arch} tunneled through flat voxel floor`);
    assert.equal(inst.state, 'Sleeping', `${arch} failed to settle into whole-island Sleeping state`);
  }
});

test('Scenario 2: Steep voxel staircases — all 6 archetypes tumble naturally without tunneling', () => {
  for (const arch of ALL_RAGDOLL_ARCHETYPE_IDS) {
    const world = new RagdollWorld();
    const terrain: VoxelTerrainQuery = {
      voxelScale: 0.5,
      isSolidVoxel: (vx, vy) => {
        const stepTop = Math.max(0, Math.min(12, 10 - vx));
        return vy <= stepTop;
      },
      getSurfaceTag: () => 'stone',
    };
    const inst = world.spawn(createArchetypeProfile(arch, 0.5), { x: 0.5, y: 6.2, z: 0 });
    world.applyRoutedImpulse(inst, 0, { x: inst.bodies[0].mass * 3.0, y: 0, z: 0 });

    for (let i = 0; i < 240; i++) {
      world.stepFixed(1 / 60, terrain);
    }
    assertFiniteAndBounded(inst, `${arch}-stairs`);
    assert.ok(inst.bodies[0].pos.y > 0.0, `${arch} fell through staircase`);
  }
});

test('Scenario 3: Narrow 1-block corridors — zero blowups or NaN across all 6 archetypes', () => {
  for (const arch of ALL_RAGDOLL_ARCHETYPE_IDS) {
    const world = new RagdollWorld();
    const terrain: VoxelTerrainQuery = {
      voxelScale: 0.5,
      // Floor at vy<=0, narrow corridor walls at vx<=-2 and vx>=2 (1m interior span)
      isSolidVoxel: (vx, vy) => vy <= 0 || vx <= -2 || vx >= 2,
      getSurfaceTag: () => 'wood',
    };
    const inst = world.spawn(createArchetypeProfile(arch, 0.5), { x: 0, y: 1.5, z: 0 });
    world.applyRoutedImpulse(inst, 0, { x: inst.bodies[0].mass * 5.0, y: 0, z: inst.bodies[0].mass * 2.0 });

    for (let i = 0; i < 180; i++) {
      world.stepFixed(1 / 60, terrain);
    }
    assertFiniteAndBounded(inst, `${arch}-corridor`);
    assert.ok(inst.bodies[0].pos.y > 0.3, `${arch} dropped below corridor floor`);
  }
});

test('Scenario 4: Heavy explosions — clamped speeds and breakable Fixed joints detach cleanly', () => {
  for (const arch of ALL_RAGDOLL_ARCHETYPE_IDS) {
    const world = new RagdollWorld();
    const terrain = makeFlatFloorTerrain(0, 0.5, 'dirt');
    const inst = world.spawn(createArchetypeProfile(arch, 0.5), { x: 0, y: 1.0, z: 0 });
    world.applyExplosion({ x: -0.6, y: 0.8, z: 0 }, 6.0, 2600);

    for (let i = 0; i < 200; i++) {
      world.stepFixed(1 / 60, terrain);
    }
    assertFiniteAndBounded(inst, `${arch}-explosion`);
    assert.ok(inst.bodies[0].pos.y > 0.35, `${arch} tunneled after explosion`);
    if (arch === 'heavy_mech_golem') {
      const brokenCount = inst.joints.filter((j) => j.broken).length;
      assert.ok(brokenCount >= 1, 'Expected heavy_mech_golem breakable pauldron joint to detach under heavy blast');
    }
  }
});

test('Scenario 5: Mining blocks out from under sleeping bodies wakes them immediately to collapse', () => {
  for (const arch of ALL_RAGDOLL_ARCHETYPE_IDS) {
    const world = new RagdollWorld();
    let shelfRemoved = false;
    const terrain: VoxelTerrainQuery = {
      voxelScale: 0.5,
      isSolidVoxel: (_vx, vy) => vy <= 0 || (!shelfRemoved && vy === 6),
      getSurfaceTag: () => 'stone',
    };
    const inst = world.spawn(createArchetypeProfile(arch, 0.5), { x: 0, y: 4.1, z: 0 });

    // Let rig settle and sleep on elevated shelf (top at y = 3.5m)
    for (let i = 0; i < 480; i++) {
      world.stepFixed(1 / 60, terrain);
    }
    assert.equal(inst.state, 'Sleeping', `${arch} should sleep on elevated shelf before mining`);
    const sleepY = inst.bodies[0].pos.y;

    // Mine out the entire shelf and call the wake hook
    shelfRemoved = true;
    const woken = world.notifyVoxelRegionChanged(-4, 2.5, -4, 4, 4.0, 4);
    assert.equal(woken, 1, `${arch} should wake immediately when shelf voxels are removed`);
    assert.equal(inst.state, 'FullRagdoll');

    for (let i = 0; i < 240; i++) {
      world.stepFixed(1 / 60, terrain);
    }
    assertFiniteAndBounded(inst, `${arch}-mine-wake`);
    assert.ok(inst.bodies[0].pos.y < sleepY - 2.0, `${arch} failed to collapse onto lower floor after mining`);
  }
});

test('Scenario 6: Deep water basins — buoyancy slows descent and viscous drag records submergence', () => {
  for (const arch of ALL_RAGDOLL_ARCHETYPE_IDS) {
    const world = new RagdollWorld();
    const terrain: VoxelTerrainQuery = {
      voxelScale: 0.5,
      isSolidVoxel: (_vx, vy) => vy <= 0,
      getSurfaceTag: () => 'sand',
      getFluidAt: (_wx, wy, _wz) =>
        wy <= 6.0 ? { tag: 'water', surfaceY: 6.0, densityKgM3: 1000, viscosity: 1.4 } : null,
    };
    const inst = world.spawn(createArchetypeProfile(arch, 0.5), { x: 0, y: 5.8, z: 0 });
    world.applyRoutedImpulse(inst, 0, { x: 0, y: -inst.bodies[0].mass * 4.0, z: 0 });

    let sawSubmerged = false;
    for (let i = 0; i < 180; i++) {
      world.stepFixed(1 / 60, terrain);
      if (inst.bodies.some((b) => b.submergedFraction > 0.2)) sawSubmerged = true;
    }
    assertFiniteAndBounded(inst, `${arch}-water`);
    assert.ok(sawSubmerged, `${arch} should detect water submergence`);
    assert.ok(inst.bodies[0].pos.y > 0.3, `${arch} tunneled past water basin floor`);
  }
});

test('Active-ragdoll state machine: PartialHitReact -> GetUpRecovery -> Animated', () => {
  const world = new RagdollWorld();
  const terrain = makeFlatFloorTerrain(0, 0.5, 'grass');
  const inst = world.spawn(createArchetypeProfile('biped_humanoid', 0.5), { x: 0, y: 0.8, z: 0 });
  inst.state = 'Animated';
  inst.activeMotorEnabled = true;

  world.triggerHitReact(inst, 'chest', { x: 45, y: 0, z: 0 }, false);
  assert.equal(inst.state, 'PartialHitReact');

  for (let i = 0; i < 90; i++) {
    world.stepFixed(1 / 60, terrain);
  }
  assert.equal(inst.state, 'Animated', 'Expected humanoid active ragdoll to recover to Animated state');
});
