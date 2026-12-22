import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAR_ALARM_FALL_BLOCKS,
  CAR_ALARM_FALL_HEIGHT_M,
  CAR_ALARM_REQUIRED_HITS,
  COMPASS_POI_VISIBLE_RANGE_M,
  clampBuildScale,
  computeVisibleCompassPois,
  generateDynamicPoiName,
  resolveLocationalGoreLimb,
  shouldFallTriggerCarAlarm,
} from './polishRules';
import { computeCarDamageOutcome } from './tacticsRules';
import { isAttachmentCompatible } from './attachments';
import { BLOCK_IDS, getCatalogItemByCode } from './catalog';
import { BUILD_WAND_MODES, computeWandPreviewCoords } from './worldRules';
import { InfectedEntity, attractInfectedToAlarm } from './infected';
import { buildUnifiedCreativeCatalog } from './creativeBrowserCatalog';
import { getRegionalTheme } from './americanBuildings';

function makeTestZombie(
  id: number,
  x: number,
  y: number,
  z: number,
  state: InfectedEntity['state'] = 'idle',
  isSubterranean = false,
): InfectedEntity {
  return {
    id,
    archetype: 'shambler',
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    alive: true,
    hp: 80,
    maxHp: 80,
    baseMaxHp: 80,
    state,
    targetX: x,
    targetZ: z,
    homeX: x,
    homeZ: z,
    alertTimer: 0,
    isSubterranean,
  } as InfectedEntity;
}

test('dynamic POI naming produces deterministic distinct names and preserves SC-482 crash site', () => {
  const t1 = generateDynamicPoiName('town', 120, -240, 4242);
  const t2 = generateDynamicPoiName('town', 120, -240, 4242);
  const t3 = generateDynamicPoiName('town', 420, 180, 4242);
  assert.equal(t1, t2);
  assert.notEqual(t1, t3);
  assert.ok(t1.includes(' '));

  const tower = generateDynamicPoiName('watchtower', 64, 96, 4242);
  assert.match(tower, /(Lookout Tower|Fire Tower|Watchtower)$/);

  const crash = generateDynamicPoiName('crash', 0, 0, 4242, 'SC-482 Plane Crash Site');
  assert.equal(crash, 'SC-482 Plane Crash Site');
});

test('compass POIs strictly show only discovered POIs within proximity range', () => {
  const pois = [
    { id: 'near_disc', name: 'Redrock Crossing', kind: 'town', x: 50, z: 0, discovered: true },
    { id: 'near_undisc', name: 'Secret Bunker', kind: 'vault', x: 30, z: 0, discovered: false },
    { id: 'far_disc', name: 'Distant Ranch', kind: 'ranch', x: COMPASS_POI_VISIBLE_RANGE_M + 40, z: 0, discovered: true },
  ];
  const visible = computeVisibleCompassPois(pois, 0, 0);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].id, 'near_disc');
  assert.equal(Math.round(visible[0].bearingDeg), 90);
});

test('locational gore resolves exact head, left/right arm, and left/right leg (standing & downed)', () => {
  // Facing +Z (yaw=0): +X is right side, -X is left side
  assert.equal(resolveLocationalGoreLimb(0, 1.65, 0, 0, 0, 0, 0, 1.82, false), 'head');
  assert.equal(resolveLocationalGoreLimb(0.28, 1.15, 0, 0, 0, 0, 0, 1.82, false), 'rightArm');
  assert.equal(resolveLocationalGoreLimb(-0.28, 1.15, 0, 0, 0, 0, 0, 1.82, false), 'leftArm');
  assert.equal(resolveLocationalGoreLimb(0.18, 0.35, 0, 0, 0, 0, 0, 1.82, false), 'rightLeg');
  assert.equal(resolveLocationalGoreLimb(-0.18, 0.35, 0, 0, 0, 0, 0, 1.82, false), 'leftLeg');

  // Downed corpse laid along +Z
  assert.equal(resolveLocationalGoreLimb(0, 0.2, 0.65, 0, 0, 0, 0, 1.82, true), 'head');
  assert.equal(resolveLocationalGoreLimb(0.2, 0.2, -0.45, 0, 0, 0, 0, 1.82, true), 'rightLeg');
  assert.equal(resolveLocationalGoreLimb(-0.2, 0.2, 0.05, 0, 0, 0, 0, 1.82, true), 'leftArm');
});

test('car alarms require strictly 2 hits or 8-block (4.0m) high jump fall', () => {
  assert.equal(CAR_ALARM_REQUIRED_HITS, 2);
  assert.equal(CAR_ALARM_FALL_BLOCKS, 8);
  assert.equal(CAR_ALARM_FALL_HEIGHT_M, 4.0);
  // Single hit MUST NOT trigger alarm even with low RNG roll
  const hit1 = computeCarDamageOutcome(120, 20, false, false, 0.01, 1);
  assert.equal(hit1.triggeredAlarm, false);
  // Second hit triggers alarm
  const hit2 = computeCarDamageOutcome(hit1.nextHp, 20, false, false, 0.99, 2);
  assert.equal(hit2.triggeredAlarm, true);

  // Normal jumps (~1.5–2.5m) or < 4.0m drops do NOT trigger; >= 4.0m (8 blocks) triggers
  assert.equal(shouldFallTriggerCarAlarm(2.5, false, false), false);
  assert.equal(shouldFallTriggerCarAlarm(CAR_ALARM_FALL_HEIGHT_M - 0.1, false, false), false);
  assert.equal(shouldFallTriggerCarAlarm(CAR_ALARM_FALL_HEIGHT_M, false, false), true);
  assert.equal(shouldFallTriggerCarAlarm(5.0, true, false), false);
  assert.equal(shouldFallTriggerCarAlarm(5.0, false, true), false);
});

test('attractInfectedToAlarm steers nearby surface zombies straight to alarming car', () => {
  const idleNear = makeTestZombie(1, 18, 0, 12, 'idle', false);
  const chasingFar = makeTestZombie(2, 35, 0, 25, 'chase', false);
  const chasingCloseToPlayer = makeTestZombie(3, 2, 0, 2, 'chase', false);
  const underground = makeTestZombie(4, 10, -8, 10, 'idle', true);
  const outOfRange = makeTestZombie(5, 150, 0, 0, 'idle', false);

  const count = attractInfectedToAlarm(
    [idleNear, chasingFar, chasingCloseToPlayer, underground, outOfRange],
    40,
    30,
    85,
    24,
    0,
    0,
    11,
  );
  assert.equal(count, 2);
  assert.equal(idleNear.state, 'investigate');
  assert.equal(idleNear.targetX, 40);
  assert.equal(idleNear.targetZ, 30);
  assert.ok(idleNear.alertTimer >= 24);
  assert.equal(chasingFar.state, 'investigate');
  assert.equal(chasingFar.targetX, 40);
  assert.equal(chasingCloseToPlayer.state, 'chase');
  assert.equal(underground.state, 'idle');
  assert.equal(outOfRange.state, 'idle');
});

test('builders menu exposes every non-zero BLOCK_IDS entry with accurate tabs and distinct siding tints', () => {
  const entries = buildUnifiedCreativeCatalog();
  const allBlocksIds = new Set(
    entries
      .filter((e) => e.tab === 'all_blocks' && e.action.kind === 'voxel_block')
      .map((e) => (e.action.kind === 'voxel_block' ? e.action.blockId : -1)),
  );
  for (const [key, id] of Object.entries(BLOCK_IDS)) {
    if (id <= 0) continue;
    assert.ok(allBlocksIds.has(id), `Missing BLOCK_IDS.${key} (#${id}) from builders menu All Blocks`);
  }

  const sandSiding = entries.find((e) => e.tab !== 'all_blocks' && e.action.kind === 'voxel_block' && e.action.blockId === BLOCK_IDS.HOUSE_SIDING_SAND);
  assert.ok(sandSiding);
  assert.equal(sandSiding.tab, 'building_blocks');
  assert.ok(sandSiding.badgeColor, 'Painted siding blocks should expose tint badgeColor for menu distinction');

  const saguaro = entries.find((e) => e.tab !== 'all_blocks' && e.action.kind === 'voxel_block' && e.action.blockId === BLOCK_IDS.SAGUARO_CACTUS);
  assert.ok(saguaro);
  assert.equal(saguaro.tab, 'natural_ores');
});

test('regional architectural house themes never use raw dynamic-tree log blocks', () => {
  const rawLogs = new Set<number>([
    BLOCK_IDS.LODGEPOLE_LOG,
    BLOCK_IDS.PONDEROSA_LOG,
    BLOCK_IDS.ENGELMANN_SPRUCE_LOG,
    BLOCK_IDS.DOUGLAS_FIR_LOG,
    BLOCK_IDS.QUAKING_ASPEN_LOG,
    BLOCK_IDS.PLAINS_COTTONWOOD_LOG,
    BLOCK_IDS.SILVER_BIRCH_LOG,
    BLOCK_IDS.RED_CEDAR_LOG,
  ]);
  for (const biome of [
    'alpine_ridge',
    'alpine_talus_ridge',
    'red_badlands',
    'alkali_salt_flats',
    'scorched_timber_burn',
    'ashfall_exclusion_zone',
    'peat_bog_mire',
    'flooded_quarry_flats',
    'conifer_forest',
    'river_meadow',
  ]) {
    const theme = getRegionalTheme(biome);
    assert.ok(theme.wallPrimary.length >= 4, `${biome} should offer varied wall block types`);
    for (const wallId of theme.wallPrimary) {
      assert.equal(rawLogs.has(wallId), false, `${biome} wallPrimary must not use raw tree log #${wallId}`);
    }
  }
});

test('arrow quivers only attach to bows/crossbows and crossbow supports optic/stock/underbarrel/mag', () => {
  assert.equal(isAttachmentCompatible('wpn_hunting_bow', 'mag_saddle_quiver'), true);
  assert.equal(isAttachmentCompatible('wpn_crossbow_tactical', 'mag_saddle_quiver'), true);
  assert.equal(isAttachmentCompatible('wpn_crossbow_tactical', 'mag_xbow_quiver'), true);
  assert.equal(isAttachmentCompatible('wpn_akm_762', 'mag_saddle_quiver'), false);
  assert.equal(isAttachmentCompatible('wpn_9mm_pistol', 'mag_xbow_quiver'), false);

  assert.equal(isAttachmentCompatible('wpn_crossbow_tactical', 'opt_scout_3x_long'), true);
  assert.equal(isAttachmentCompatible('wpn_crossbow_tactical', 'stk_cheek_riser'), true);
  assert.equal(isAttachmentCompatible('wpn_crossbow_tactical', 'und_stubby_grip'), true);
  assert.equal(isAttachmentCompatible('wpn_crossbow_tactical', 'muz_oil_can'), false);
  assert.equal(isAttachmentCompatible('wpn_crossbow_tactical', 'rail_green_laser'), false);

  const pro = getCatalogItemByCode('wpn_slingshot_pro');
  assert.ok(pro);
  assert.equal(pro.firearm?.action, 'bow');
  assert.ok((pro.firearm?.muzzleVelocityMs ?? 0) > (getCatalogItemByCode('wpn_slingshot')?.firearm?.muzzleVelocityMs ?? 0));
});

test('build radial includes drag modes, scales walls 1..5, and keeps floor strictly flat single-layer', () => {
  const modeIds = BUILD_WAND_MODES.map((m) => m.id);
  assert.ok(modeIds.includes('wall_drag'));
  assert.ok(modeIds.includes('floor_drag'));
  assert.equal(clampBuildScale(0), 1);
  assert.equal(clampBuildScale(9), 5);

  const floorCoords = computeWandPreviewCoords('floor', [10, 5, 10], [0, 1, 0], undefined, 64, 3);
  assert.equal(floorCoords.length, 9);
  for (const [, y] of floorCoords) {
    assert.equal(y, 5, 'floor placement must NEVER place an extra block on top');
  }

  const wallSmall = computeWandPreviewCoords('wall', [10, 5, 10], [0, 0, 1], undefined, 64, 2);
  const wallBig = computeWandPreviewCoords('wall', [10, 5, 10], [0, 0, 1], undefined, 64, 5);
  assert.equal(wallSmall.length, 4);
  assert.equal(wallBig.length, 25);
});
