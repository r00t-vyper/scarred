import assert from 'node:assert/strict';
import test from 'node:test';
import { getCatalogItemByCode } from './catalog';
import { FIREARM_DISPLAY_LABELS } from './worldLoot';
import { getItemIconUrl } from './itemIcons';
import { EXPANSION_ITEM_REGISTRY } from './ironAshfallRegistry';
import { makeExpansionInventoryItem } from './inventory';
import { GEAR_REGISTRY } from './gearRegistry';
import { IRON_SIGHT_SPECS, getGunRecoilProfile } from './gunplayMetrics';
import {
  ALL_CONSUMABLE_KEYS,
  getConsumableActionVerb,
  getConsumableAnimKind,
  getConsumableDurationSec,
  isEquippableMedicalItem,
  resolveConsumableVisualKey,
} from './consumablesMeta';

test('Every firearm in FIREARM_DISPLAY_LABELS resolves to a catalog item with firearm ballistics and a real icon', () => {
  const placeholderUrl = getItemIconUrl('__unknown_placeholder__');
  const codes = Object.keys(FIREARM_DISPLAY_LABELS);
  assert.ok(codes.length >= 50, `Expected full firearm catalog, got ${codes.length}`);
  for (const code of codes) {
    const cat = getCatalogItemByCode(code);
    assert.ok(cat, `Missing catalog entry for firearm ${code}`);
    assert.ok(cat.firearm, `Missing firearm ballistics on ${code}`);
    const iconUrl = getItemIconUrl(code);
    assert.notEqual(iconUrl, placeholderUrl, `Firearm ${code} should not fall back to generic box icon`);
  }
});

test('Every expansion firearm maps cleanly to a functional weaponCode in the catalog', () => {
  const expansionFirearms = Object.values(EXPANSION_ITEM_REGISTRY).filter((it) => it.category === 'firearm');
  assert.ok(expansionFirearms.length >= 8, `Expected at least 8 expansion firearms, got ${expansionFirearms.length}`);
  for (const it of expansionFirearms) {
    const slot = makeExpansionInventoryItem(it.id, 1);
    assert.ok(slot, `Failed to instantiate expansion firearm ${it.id}`);
    assert.equal(slot.category, 'weapon', `Expansion firearm ${it.id} should have category 'weapon'`);
    assert.ok(slot.weaponCode, `Expansion firearm ${it.id} missing weaponCode`);
    const cat = getCatalogItemByCode(slot.weaponCode);
    assert.ok(cat && cat.firearm, `Expansion firearm ${it.id} mapped to invalid weaponCode ${slot.weaponCode}`);
  }
});

test('Heavier calibers have strictly stronger recoil impulse and kick than lighter calibers', () => {
  const b50 = getGunRecoilProfile('barrett_50');
  const r3006 = getGunRecoilProfile('rifle_3006');
  const sg12 = getGunRecoilProfile('shotgun_12ga');
  const scarH = getGunRecoilProfile('scar_h');
  const deagle = getGunRecoilProfile('deagle_50');
  const c556 = getGunRecoilProfile('carbine_556');
  const p9 = getGunRecoilProfile('pistol_9mm');
  const r22 = getGunRecoilProfile('trail_22lr');

  assert.ok(b50.kickZ > sg12.kickZ && sg12.kickZ > r3006.kickZ);
  assert.ok(r3006.kickZ > scarH.kickZ && scarH.kickZ > c556.kickZ);
  assert.ok(deagle.climbPitch > p9.climbPitch && p9.climbPitch > r22.climbPitch);
  assert.ok(getCatalogItemByCode('wpn_barrett_50_amr')!.firearm!.recoilImpulseNs > getCatalogItemByCode('wpn_ranch_3006_bolt')!.firearm!.recoilImpulseNs);
  assert.ok(getCatalogItemByCode('wpn_ranch_3006_bolt')!.firearm!.recoilImpulseNs > getCatalogItemByCode('wpn_ar15_556')!.firearm!.recoilImpulseNs);
});

test('Barrett .50 and P90 ironsight sightlines clear receiver rails cleanly', () => {
  assert.ok(IRON_SIGHT_SPECS.barrett_50.sightlineY >= 0.106);
  assert.ok(IRON_SIGHT_SPECS.p90_pdw.sightlineY >= 0.112);
});

test('All 32 consumable keys map to valid animation kinds, verbs, and positive durations', () => {
  assert.equal(ALL_CONSUMABLE_KEYS.length, 32);
  for (const key of ALL_CONSUMABLE_KEYS) {
    assert.equal(resolveConsumableVisualKey({ effectKind: key }), key);
    assert.notEqual(getConsumableAnimKind(key), 'none');
    assert.ok(getConsumableActionVerb(key).length > 0);
    assert.ok(getConsumableDurationSec({ effectKind: key }) >= 0.8);
  }
  assert.equal(isEquippableMedicalItem({ effectKind: 'bandage' }), true);
  assert.equal(isEquippableMedicalItem({ effectKind: 'stim_injector' }), true);
  assert.equal(isEquippableMedicalItem({ effectKind: 'rolled_joint' }), true);
  assert.equal(isEquippableMedicalItem({ effectKind: 'empty_can' }), false);
  assert.equal(isEquippableMedicalItem({ effectKind: 'apple_spoiled' }), false);
});

test('All 10 trinkets exist in GEAR_REGISTRY with active gameplay modifiers', () => {
  const trinkets = Object.values(GEAR_REGISTRY).filter((g) => g.slot === 'trinket');
  assert.equal(trinkets.length, 10, `Expected 10 trinkets, got ${trinkets.length}`);
  for (const tr of trinkets) {
    const modKeys = Object.keys(tr.modifiers ?? {});
    assert.ok(modKeys.length > 0, `Trinket ${tr.id} has no modifiers`);
  }
});
