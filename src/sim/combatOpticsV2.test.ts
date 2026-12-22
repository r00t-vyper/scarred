import test from 'node:test';
import assert from 'node:assert/strict';
import { ATTACHMENT_REGISTRY } from './attachments';
import { getVehicleMaxHp, getVehicleMeleeDamageScale } from './vehicleAlarmSystem';
import { ScopeSwayController } from './scopeSway';
import { computeJumpLandSlidePitch } from './tacticsRules';
import { HalfVoxelWorld } from './voxelWorld';
import { BLOCK_IDS } from './catalog';
import { applyRaiderHit, type RaiderEntity } from './raiders';

function makeTestRaider(overrides: Partial<RaiderEntity> = {}): RaiderEntity {
  return {
    id: 9001,
    name: 'Test Raider',
    role: 'pipe',
    campId: 'test_camp',
    faction: 'raiders',
    weaponCode: 'melee_pipe',
    x: 4,
    y: 4,
    z: 4,
    yaw: 0,
    hp: 160,
    maxHp: 160,
    alive: true,
    state: 'combat',
    homeX: 4,
    homeZ: 4,
    targetX: 4,
    targetZ: 4,
    detectionMeter: 1,
    alertTimer: 10,
    fireCooldown: 0.5,
    burstRemaining: 0,
    burstTimer: 0,
    strafeDir: 1,
    strafeTimer: 1,
    dodgeCooldown: 1,
    stumbleTimer: 0,
    stumbleDirX: 0,
    stumbleDirZ: 0,
    stumbleZone: 'torso',
    hitFlashTimer: 0,
    muzzleFlashTimer: 0,
    chatterCooldown: 5,
    inCover: false,
    coverX: 0,
    coverZ: 0,
    coverTimer: 0,
    animPhase: 0,
    speed: 0,
    meleeSwingTimer: 0,
    neutralUntilProvoked: false,
    blockingTimer: 0,
    ...overrides,
  } as RaiderEntity;
}

test('vehicles are resilient against melee hits and have high HP pools', () => {
  assert.ok(getVehicleMaxHp('sedan') >= 500, 'standard vehicle HP should be >= 500');
  assert.ok(getVehicleMaxHp('broken_ambulance') >= 600, 'ambulance HP should be >= 600');
  assert.ok(getVehicleMaxHp('moving_truck') >= 800, 'moving truck HP should be >= 800');
  const scale = getVehicleMeleeDamageScale();
  assert.ok(scale > 0 && scale < 0.4, `melee damage scale (${scale}) should strongly dampen melee hits`);
});

test('ScopeSwayController keeps ADS sway subtle and bounded', () => {
  const ctrl = new ScopeSwayController();
  let maxUnzoomedYaw = 0;
  let maxUnzoomedPitch = 0;
  for (let i = 0; i < 240; i++) {
    const out = ctrl.update({
      dt: 1 / 60,
      isAiming: true,
      weaponKey: 'rifle_iron',
      isZoomedOptic: false,
      swayFactor: 1.0,
    });
    maxUnzoomedYaw = Math.max(maxUnzoomedYaw, Math.abs(out.yawOffsetRad));
    maxUnzoomedPitch = Math.max(maxUnzoomedPitch, Math.abs(out.pitchOffsetRad));
  }
  assert.ok(maxUnzoomedYaw > 0.0002, 'unzoomed sway should still be subtly alive');
  assert.ok(maxUnzoomedYaw <= 0.0018, `unzoomed yaw sway too large: ${maxUnzoomedYaw}`);
  assert.ok(maxUnzoomedPitch <= 0.0016, `unzoomed pitch sway too large: ${maxUnzoomedPitch}`);

  ctrl.reset('rifle_scope');
  let maxZoomedYaw = 0;
  for (let i = 0; i < 240; i++) {
    const out = ctrl.update({
      dt: 1 / 60,
      isAiming: true,
      weaponKey: 'rifle_scope',
      isZoomedOptic: true,
      swayFactor: 1.0,
    });
    maxZoomedYaw = Math.max(maxZoomedYaw, Math.abs(out.yawOffsetRad));
  }
  assert.ok(maxZoomedYaw > 0.0008, 'zoomed sway should still be noticeable');
  assert.ok(maxZoomedYaw <= 0.0038, `zoomed yaw sway too large: ${maxZoomedYaw}`);
});

test('T1 micro red dot and raised 1.93" T1 red dot optics are registered', () => {
  assert.ok(ATTACHMENT_REGISTRY.opt_t1_red_dot, 'opt_t1_red_dot missing');
  assert.equal(ATTACHMENT_REGISTRY.opt_t1_red_dot.slot, 'optic');
  assert.ok(ATTACHMENT_REGISTRY.opt_t1_raised, 'opt_t1_raised missing');
  assert.equal(ATTACHMENT_REGISTRY.opt_t1_raised.slot, 'optic');
  assert.match(ATTACHMENT_REGISTRY.opt_t1_raised.name, /1\.93|raised/i);
});

test('detonateExplosion destroys nearby walls above ground without cratering the ground', () => {
  const world = new HalfVoxelWorld();
  const groundVy = 8;
  for (let x = 20; x <= 32; x++) {
    for (let z = 20; z <= 32; z++) {
      world.setBlock(x, groundVy - 1, z, BLOCK_IDS.ASPHALT_HIGHWAY, false);
      world.setBlock(x, groundVy, z, BLOCK_IDS.ASPHALT_HIGHWAY, false);
    }
  }
  // Build a wall right next to the blast center above ground
  for (let y = groundVy + 1; y <= groundVy + 4; y++) {
    world.setBlock(28, y, 26, BLOCK_IDS.BARN_WOOD_WALL, false);
  }
  const res = world.detonateExplosion(26, groundVy + 1, 26, 4, groundVy + 1);
  assert.ok(res.destroyedCount > 0, 'explosion should destroy nearby above-ground blocks');
  assert.equal(world.getBlock(28, groundVy + 1, 26), BLOCK_IDS.AIR, 'wall next to blast should be destroyed');
  assert.equal(world.getBlock(26, groundVy, 26), BLOCK_IDS.ASPHALT_HIGHWAY, 'road ground at blast center must remain intact');
  assert.equal(world.getBlock(26, groundVy - 1, 26), BLOCK_IDS.ASPHALT_HIGHWAY, 'sub-ground must remain intact');
});

test('applyRaiderHit blocks torso melee hits only, never headshots or bullets', () => {
  const unblocked = makeTestRaider({ blockingTimer: 0, hp: 200 });
  const rUnblocked = applyRaiderHit(unblocked, 'torso', 1200, 1, 0, undefined, { isMelee: true });
  assert.equal(Boolean(rUnblocked.blocked), false);

  const blocked = makeTestRaider({ blockingTimer: 0.6, hp: 200 });
  const rBlocked = applyRaiderHit(blocked, 'torso', 1200, 1, 0, undefined, { isMelee: true });
  assert.equal(rBlocked.blocked, true);
  assert.ok(
    rBlocked.damageDealt < rUnblocked.damageDealt * 0.5,
    `blocked melee damage (${rBlocked.damageDealt}) should be strongly reduced vs (${rUnblocked.damageDealt})`,
  );

  // Bullet ignores active melee guard
  const bulletTarget = makeTestRaider({ blockingTimer: 0.6, hp: 200 });
  const rBullet = applyRaiderHit(bulletTarget, 'torso', 1200, 1, 0, undefined, { isMelee: false });
  assert.equal(Boolean(rBullet.blocked), false);
  assert.equal(rBullet.damageDealt, rUnblocked.damageDealt);

  // Headshot bypasses guard
  const headTarget = makeTestRaider({ blockingTimer: 0.6, hp: 200 });
  const rHead = applyRaiderHit(headTarget, 'head', 1200, 1, 0, undefined, { isMelee: true });
  assert.equal(Boolean(rHead.blocked), false);
});

test('jump takeoff and landing camera pitch provide distinct smooth motion', () => {
  const groundIdle = computeJumpLandSlidePitch(0, 0, 0, 0);
  const takeoff = computeJumpLandSlidePitch(2.4, 0, 0, 0);
  const landDip = computeJumpLandSlidePitch(0, 0.95, 0, 0);
  assert.equal(groundIdle, 0);
  assert.ok(takeoff > 0.01, `expected positive takeoff pitch, got ${takeoff}`);
  assert.ok(landDip < -0.02, `expected noticeable landing dip pitch, got ${landDip}`);
});
