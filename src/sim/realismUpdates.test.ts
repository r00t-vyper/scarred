import test from 'node:test';
import assert from 'node:assert/strict';
import { WYTEX_TILES } from './catalog';
import { WYTEX_TILE_COUNT, buildWyomingWytexBinary, decodeWytexBinary, evaluateWytexSurface } from './wytex';
import { pickNextWeatherPreset } from './worldGen';
import { applyRaiderHit, type RaiderEntity } from './raiders';
import { applyNpcHit, type FrontierNpc } from './npcs';
import { applyInfectedBallisticHit, type InfectedEntity } from './infected';

test('1x2 tall grass tiles occupy slots 126 and 127 inside 128-tile atlas', () => {
  assert.equal(WYTEX_TILE_COUNT, 128);
  assert.equal(WYTEX_TILES.TALL_GRASS_BOTTOM, 126);
  assert.equal(WYTEX_TILES.TALL_GRASS_TOP, 127);

  const bin = buildWyomingWytexBinary();
  const dec = decodeWytexBinary(bin);
  assert.equal(dec.header.tileCount, 128);

  // Verify both halves contain real opaque grass blade pixels AND transparent cutout background pixels
  const res = dec.header.tileResolution;
  const checkCutoutTile = (tileIdx: number, label: string) => {
    let opaque = 0;
    let transparent = 0;
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const px = evaluateWytexSurface(dec, tileIdx, x, y, {
          wetness: 0, snowDust: 0, fireChar: 0, bloodSplatter: 0, isUpwardFace: false,
        });
        if (px.a > 128) opaque++;
        else if (px.a === 0) transparent++;
      }
    }
    assert.ok(opaque > 10, `${label} must have visible blade pixels (got ${opaque})`);
    assert.ok(transparent > 10, `${label} must have transparent cutout pixels (got ${transparent})`);
  };
  checkCutoutTile(WYTEX_TILES.TALL_GRASS_BOTTOM, 'TALL_GRASS_BOTTOM');
  checkCutoutTile(WYTEX_TILES.TALL_GRASS_TOP, 'TALL_GRASS_TOP');
});

test('Weather odds favor sunny/clear/cloudy majority of the time (>70%)', () => {
  const N = 1000;
  let calmCount = 0;
  let windyOrStorm = 0;
  for (let i = 0; i < N; i++) {
    const p = pickNextWeatherPreset(i / N);
    if (p === 'sunny' || p === 'clear' || p === 'cloudy') calmCount++;
    else windyOrStorm++;
  }
  assert.ok(calmCount / N >= 0.70, `Expected >=70% sunny/clear/cloudy, got ${calmCount / N}`);
  assert.ok(windyOrStorm / N >= 0.15, `Expected occasional wind/rain/storms, got ${windyOrStorm / N}`);
});

function makeTestRaider(overrides: Partial<RaiderEntity> = {}): RaiderEntity {
  return {
    id: 101,
    name: 'Test Raider',
    role: 'rifle',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    koTimer: 0,
    hitFlashTimer: 0,
    state: 'combat',
    detectionMeter: 1,
    alertTimer: 10,
    homeX: 0,
    homeZ: 0,
    targetX: 0,
    targetZ: 0,
    patrolTimer: 0,
    fireCooldown: 0,
    burstLeft: 3,
    strafeDir: 1,
    stridePhase: 0,
    inCover: false,
    coverTimer: 0,
    muzzleFlashTimer: 0,
    weaponCode: 'wpn_akm_762',
    lootGrid: [],
    looted: false,
    stumbleTimer: 0,
    stumbleDirX: 0,
    stumbleDirZ: 0,
    stumbleZone: 'none',
    chatterCooldown: 0,
    ...overrides,
  };
}

test('Raider limb wounds: leg limps, support arm switches 2H to pistol, shooting arm stows & flees', () => {
  const legR = makeTestRaider();
  applyRaiderHit(legR, 'limbs', 200, 0, -1, undefined, { goreLimb: 'leftLeg' });
  assert.equal(legR.woundedLeg, 'left');

  const offArmR = makeTestRaider();
  applyRaiderHit(offArmR, 'limbs', 200, 0, -1, undefined, { goreLimb: 'leftArm' });
  assert.equal(offArmR.woundedArm, 'left');
  assert.equal(offArmR.weaponCode, 'wpn_9mm_pistol');
  assert.equal(offArmR.stowedWeapon, 'wpn_akm_762');
  assert.equal(offArmR.disarmedFlee, undefined);

  const mainArmR = makeTestRaider();
  applyRaiderHit(mainArmR, 'limbs', 200, 0, -1, undefined, { goreLimb: 'rightArm' });
  assert.equal(mainArmR.woundedArm, 'right');
  assert.equal(mainArmR.weaponCode, 'none');
  assert.equal(mainArmR.disarmedFlee, true);
  assert.equal(mainArmR.stowedWeapon, 'wpn_akm_762');
});

test('NPC limb wounds match raider rules: pistol switch on off-arm, stow & flee on shooting arm', () => {
  const baseNpc = {
    id: 501,
    name: 'Guard',
    role: 'guard',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    homeX: 0,
    homeZ: 0,
    targetX: 0,
    targetZ: 0,
    state: 'idle',
    stateTimer: 0,
    stridePhase: 0,
    moveSpeed: 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    hitFlashTimer: 0,
    weaponCode: 'wpn_akm_762',
    shirtHex: 0x4a5542,
    pantsHex: 0x2b303a,
    questIds: [],
    greeting: 'Stay sharp.',
  } as unknown as FrontierNpc;

  const n1 = { ...baseNpc };
  applyNpcHit(n1, 10, undefined, true, 5, 5, { zone: 'limbs', goreLimb: 'leftArm' });
  assert.equal(n1.woundedArm, 'left');
  assert.equal(n1.weaponCode, 'wpn_9mm_pistol');

  const n2 = { ...baseNpc };
  applyNpcHit(n2, 10, undefined, true, 5, 5, { zone: 'limbs', goreLimb: 'rightArm' });
  assert.equal(n2.weaponCode, 'none');
  assert.equal(n2.disarmedFlee, true);

  const n3 = { ...baseNpc };
  applyNpcHit(n3, 10, undefined, true, 5, 5, { zone: 'limbs', goreLimb: 'rightLeg' });
  assert.equal(n3.woundedLeg, 'right');
});

test('Zombie limb hit records woundedArm and woundedLeg states cleanly', () => {
  const z: InfectedEntity = {
    id: 901,
    archetype: 'shambler',
    outfitId: 'flannel_blue',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 120,
    maxHp: 120,
    baseMaxHp: 120,
    alive: true,
    koTimer: 0,
    hitFlashTimer: 0,
    staggerTimer: 0,
    state: 'chase',
    targetX: 0,
    targetZ: 0,
    alertTimer: 10,
    attackWindupTimer: 0,
    attackCooldown: 0,
    breachCooldown: 0,
    stridePhase: 0,
    homeX: 0,
    homeZ: 0,
    wanderTimer: 0,
    groundPitch: 0,
    steerBias: 1,
    steerHoldTimer: 0,
    looted: false,
  };
  applyInfectedBallisticHit(z, 'limbs', 200, 1, 0, -1, 0, 0, [], false, 'leftArm');
  assert.equal(z.woundedArm, 'left');
  applyInfectedBallisticHit(z, 'limbs', 150, 1, 0, -1, 0, 0, [], false, 'rightLeg');
  assert.equal(z.woundedLeg, 'right');
});
