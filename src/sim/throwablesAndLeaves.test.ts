import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GROUND_REST_SEC,
  FULL_PLAYOUT_SHOT_THRESHOLD,
  LeafBurstTracker,
  computeLeafOpacity,
  pickLeafSlotIndex,
} from './leafBurstPolicy';
import {
  THROWABLE_SPECS,
  computeBlastDamageFalloff,
  createActiveThrowable,
  resolveThrowableKindFromItem,
  stepActiveThrowable,
} from './throwables';
import { buildUnifiedCreativeCatalog } from './creativeBrowserCatalog';
import { BLOCK_IDS } from './catalog';

test('LeafBurstTracker plays out fully with < 6 bursts and delays fade on oldest bursts when 6+ overlap', () => {
  const tracker = new LeafBurstTracker();
  const ids: number[] = [];
  for (let i = 0; i < FULL_PLAYOUT_SHOT_THRESHOLD - 1; i++) {
    ids.push(tracker.beginBurst(i * 0.2, 18));
  }
  assert.equal(tracker.getActiveBurstCount(), 5);
  for (const id of ids) {
    const sched = tracker.getFadeScheduleForBurst(id);
    assert.equal(sched.acceleratedFade, false, 'Under 6 bursts, leaves must NOT accelerate fade');
    assert.equal(sched.fadeDelayAfterGroundSec, DEFAULT_GROUND_REST_SEC);
  }

  // Triggering the 6th overlapping burst applies a staggered delayed fade ONLY to the oldest burst(s)
  const sixthId = tracker.beginBurst(1.2, 18);
  assert.equal(tracker.getActiveBurstCount(), 6);
  const oldestSched = tracker.getFadeScheduleForBurst(ids[0]);
  const newestSched = tracker.getFadeScheduleForBurst(sixthId);
  assert.equal(oldestSched.acceleratedFade, true, '6th burst must trigger delayed staggered fade on oldest burst');
  assert.ok(oldestSched.fadeDelayAfterGroundSec > 0, 'Delayed fade must wait before fading out');
  assert.ok(oldestSched.fadeDelayAfterGroundSec < DEFAULT_GROUND_REST_SEC);
  assert.equal(newestSched.acceleratedFade, false, 'Newest burst must continue playing out normally');

  // Verify airborne shot leaf stays opaque until reaching ground
  assert.equal(
    computeLeafOpacity({
      isShotLeaf: true,
      grounded: false,
      life: 2.0,
      maxLife: 16.0,
      groundAge: 0,
      fadeDelayAfterGroundSec: DEFAULT_GROUND_REST_SEC,
      fadeDurationSec: 1.15,
    }),
    1,
  );
  // Settled leaf rests fully opaque on ground, then smoothly fades out after delay
  assert.equal(
    computeLeafOpacity({
      isShotLeaf: true,
      grounded: true,
      life: 3.0,
      maxLife: 16.0,
      groundAge: 0.5,
      fadeDelayAfterGroundSec: DEFAULT_GROUND_REST_SEC,
      fadeDurationSec: 1.15,
    }),
    1,
  );
  const midFade = computeLeafOpacity({
    isShotLeaf: true,
    grounded: true,
    life: 6.0,
    maxLife: 16.0,
    groundAge: DEFAULT_GROUND_REST_SEC + 0.55,
    fadeDelayAfterGroundSec: DEFAULT_GROUND_REST_SEC,
    fadeDurationSec: 1.15,
  });
  assert.ok(midFade > 0 && midFade < 1);
});

test('pickLeafSlotIndex protects shot-burst leaves from ambient leaf overwrite', () => {
  const slots = [
    { active: true, isShotLeaf: true, grounded: false, life: 0.4, groundAge: 0 },
    { active: true, isShotLeaf: true, grounded: false, life: 0.2, groundAge: 0 },
    { active: true, isShotLeaf: false, grounded: false, life: 1.5, groundAge: 0 },
  ];
  assert.equal(pickLeafSlotIndex(slots, slots.length, false), 2, 'Ambient spawn should overwrite oldest ambient slot, not shot leaves');
  assert.equal(pickLeafSlotIndex(slots, slots.length, true), 2, 'Shot spawn should prefer ambient slot over existing shot leaf');

  const allShot = slots.slice(0, 2);
  assert.equal(pickLeafSlotIndex(allShot, allShot.length, false), -1, 'Ambient wind leaf must skip rather than overwrite active shot leaves');
});

test('Dynamite excavates terrain while Frag Grenade preserves terrain with wide shrapnel damage', () => {
  assert.equal(THROWABLE_SPECS.dynamite.destroysTerrain, true);
  assert.ok(THROWABLE_SPECS.dynamite.blockBlastRadiusVoxels >= 3);
  assert.equal(THROWABLE_SPECS.frag_grenade.destroysTerrain, false);
  assert.ok(THROWABLE_SPECS.frag_grenade.entityBlastRadiusM >= THROWABLE_SPECS.dynamite.entityBlastRadiusM);
  assert.ok(THROWABLE_SPECS.frag_grenade.peakNpcDamage >= THROWABLE_SPECS.dynamite.peakNpcDamage);

  assert.equal(resolveThrowableKindFromItem({ effectKind: 'dynamite' }), 'dynamite');
  assert.equal(resolveThrowableKindFromItem({ name: 'M67 Frag Grenade' }), 'frag_grenade');
  assert.equal(resolveThrowableKindFromItem({ name: 'Bandage' }), null);
});

test('stepActiveThrowable bounces off floor and detonates when fuse expires', () => {
  const t = createActiveThrowable(1, 'dynamite', 0, 1.2, 0, 0.8, 0.2, 0, 'player', 1.0);
  const floorSolid = (_wx: number, wy: number, _wz: number) => wy <= 0;
  let bounced = false;
  let detonated = false;
  for (let i = 0; i < 400; i++) {
    const res = stepActiveThrowable(t, 0.02, floorSolid);
    if (res.bounced) bounced = true;
    if (res.detonated) {
      detonated = true;
      break;
    }
  }
  assert.equal(bounced, true, 'Throwable should bounce on solid floor');
  assert.equal(detonated, true, 'Throwable should detonate when fuse reaches 0');
  assert.ok(t.y >= 0.05, 'Throwable must rest above the floor surface');
});

test('computeBlastDamageFalloff is monotonic and zero outside blast radius', () => {
  const center = computeBlastDamageFalloff(0, 8, 120);
  const mid = computeBlastDamageFalloff(4, 8, 120);
  const edge = computeBlastDamageFalloff(8.1, 8, 120);
  assert.equal(center, 120);
  assert.ok(mid > 0 && mid < center);
  assert.equal(edge, 0);
});

test('Creative Build Menu puts cave blocks, tall flora, and throwables in their organized tabs', () => {
  const catalog = buildUnifiedCreativeCatalog();
  assert.ok(catalog.some((e) => e.tab === 'caves_ores' && e.action.kind === 'voxel_block' && e.action.blockId === BLOCK_IDS.AMETHYST_CRYSTAL));
  assert.ok(catalog.some((e) => e.tab === 'caves_ores' && e.action.kind === 'voxel_block' && e.action.blockId === BLOCK_IDS.DEEP_BASALT));
  assert.ok(catalog.some((e) => e.tab === 'caves_ores' && e.action.kind === 'voxel_block' && e.action.blockId === BLOCK_IDS.MINE_TIMBER_BRACE));
  assert.ok(catalog.some((e) => e.tab === 'natural_ores' && e.action.kind === 'voxel_block' && e.action.blockId === BLOCK_IDS.TALL_YARROW));
  assert.ok(catalog.some((e) => e.tab === 'natural_ores' && e.action.kind === 'voxel_block' && e.action.blockId === BLOCK_IDS.TALL_SAGEBRUSH));
  assert.ok(catalog.some((e) => e.tab === 'natural_ores' && e.action.kind === 'voxel_block' && e.action.blockId === BLOCK_IDS.TALL_RABBITBRUSH));
  assert.ok(catalog.some((e) => e.tab === 'explosives' && e.action.kind === 'medical' && e.action.effectKind === 'dynamite'));
  assert.ok(catalog.some((e) => e.tab === 'explosives' && e.action.kind === 'medical' && e.action.effectKind === 'frag_grenade'));
});
