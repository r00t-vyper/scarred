import assert from 'node:assert/strict';
import test from 'node:test';
import { ATTACHMENT_REGISTRY, rollLootAttachmentId } from './attachments';
import { MELEE_WEAPONS } from './catalog';
import { buildUnifiedCreativeCatalog } from './creativeBrowserCatalog';
import { GEAR_REGISTRY } from './gearRegistry';
import { resolveIsoShapeForBlockName, resolveIsoShapeForModelKind } from './isoIcons';
import { FIREARM_DISPLAY_LABELS, generateContainerLootGrid } from './worldLoot';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('rollLootAttachmentId enforces strict rarity weighting', () => {
  const rng = makeRng(4242);
  let milCount = 0;
  const N = 1000;
  for (let i = 0; i < N; i++) {
    const id = rollLootAttachmentId('military', rng);
    if (ATTACHMENT_REGISTRY[id]?.rarity === 'military') milCount++;
  }
  assert.ok(milCount / N <= 0.30, `Expected <=30% military OP attachments, got ${milCount}/${N}`);

  const rngCommon = makeRng(1337);
  for (let i = 0; i < 300; i++) {
    const id = rollLootAttachmentId('common', rngCommon);
    const rarity = ATTACHMENT_REGISTRY[id]?.rarity;
    assert.ok(rarity === 'common' || rarity === 'uncommon', `Common roll produced ${id} (${rarity})`);
  }
});

test('airdrop_supply firearm drops are balanced and not guaranteed', () => {
  let gunHits = 0;
  const N = 400;
  for (let seed = 1; seed <= N; seed++) {
    const grid = generateContainerLootGrid('airdrop_supply', seed * 997, 16, 0, 'balanced');
    const hasGun = grid.some((s) => s && s.category === 'weapon' && s.weaponCode);
    if (hasGun) gunHits++;
  }
  const rate = gunHits / N;
  assert.ok(rate >= 0.25 && rate <= 0.65, `Expected airdrop firearm rate 25-65%, got ${(rate * 100).toFixed(1)}%`);
});

test('gun_shop and distress_beacon do not flood guns', () => {
  let gsHits = 0;
  let dbHits = 0;
  const N = 300;
  for (let seed = 1; seed <= N; seed++) {
    if (generateContainerLootGrid('gun_shop', seed * 733, 12, 0, 'balanced').some((s) => s?.weaponCode)) gsHits++;
    if (generateContainerLootGrid('distress_beacon', seed * 571, 12, 0, 'balanced').some((s) => s?.weaponCode)) dbHits++;
  }
  assert.ok(gsHits / N <= 0.45, `gun_shop firearm rate too high: ${gsHits}/${N}`);
  assert.ok(dbHits / N <= 0.28, `distress_beacon firearm rate too high: ${dbHits}/${N}`);
});

test('buildUnifiedCreativeCatalog includes all firearms, melee, armor, vehicles, 1x1x4 doors, 2x2 trapdoors & furniture', () => {
  const entries = buildUnifiedCreativeCatalog();
  const uids = new Set(entries.map((e) => e.uid));

  // Vehicles
  assert.ok(uids.has('mdl_vehicle_bicycle'), 'missing bicycle');
  assert.ok(uids.has('mdl_vehicle_moped'), 'missing moped');
  assert.ok(uids.has('mdl_vehicle_kayak'), 'missing kayak');

  // 1x1x4 doors & 2x2 trapdoors
  assert.ok(uids.has('mdl_workbench_pine_door_1x4'), 'missing pine door 1x1x4');
  assert.ok(uids.has('mdl_workbench_iron_door_1x4'), 'missing iron door 1x1x4');
  assert.ok(uids.has('mdl_workbench_vault_blast_door_1x4'), 'missing vault blast door 1x1x4');
  assert.ok(uids.has('mdl_workbench_wood_trapdoor_2x2'), 'missing wood trapdoor 2x2');
  assert.ok(uids.has('mdl_workbench_vault_trapdoor_2x2'), 'missing vault trapdoor 2x2');

  // Furniture / containers
  for (const k of ['mdl_workbench_bookshelf', 'mdl_workbench_store_counter', 'mdl_furniture_duffle_bag', 'mdl_furniture_airdrop_pallet', 'mdl_furniture_couch', 'mdl_furniture_bed']) {
    assert.ok(uids.has(k), `missing ${k}`);
  }

  // Every firearm
  for (const code of Object.keys(FIREARM_DISPLAY_LABELS)) {
    assert.ok(uids.has(`wpn_${code}`), `missing firearm ${code}`);
  }
  // Every melee weapon (except empty hand)
  for (const m of Object.values(MELEE_WEAPONS)) {
    if (m.id === 'empty_hand') continue;
    assert.ok(uids.has(`mel_${m.id}`), `missing melee ${m.id}`);
  }
  // Every gear/armor piece
  for (const g of Object.values(GEAR_REGISTRY)) {
    assert.ok(uids.has(`gear_b_${g.id}`), `missing gear ${g.id}`);
  }
});

test('isometric icon shape resolvers cover doors, trapdoors, vehicles, furniture & blocks', () => {
  assert.equal(resolveIsoShapeForModelKind('moped'), 'vehicle_moped');
  assert.equal(resolveIsoShapeForModelKind('kayak'), 'vehicle_kayak');
  assert.equal(resolveIsoShapeForModelKind('bicycle'), 'vehicle_bicycle');
  assert.equal(resolveIsoShapeForModelKind('pine_door_1x4'), 'door_pine');
  assert.equal(resolveIsoShapeForModelKind('iron_door_1x4'), 'door_iron');
  assert.equal(resolveIsoShapeForModelKind('vault_blast_door_1x4'), 'door_vault');
  assert.equal(resolveIsoShapeForModelKind('wood_trapdoor_2x2'), 'trapdoor_wood');
  assert.equal(resolveIsoShapeForModelKind('vault_trapdoor_2x2'), 'trapdoor_vault');
  assert.equal(resolveIsoShapeForModelKind('duffle_bag'), 'furn_crate');
  assert.equal(resolveIsoShapeForModelKind('airdrop_pallet'), 'furn_crate');
  assert.equal(resolveIsoShapeForBlockName('Iron Door Closed'), 'door_iron');
  assert.equal(resolveIsoShapeForBlockName('Vault Trapdoor'), 'trapdoor_vault');
  assert.equal(resolveIsoShapeForBlockName('Granite Cobble'), 'block');
});
