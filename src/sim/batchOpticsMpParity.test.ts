import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUnifiedCreativeCatalog } from './creativeBrowserCatalog';
import { getCatalogItemByCode } from './catalog';
import { makeExpansionInventoryItem } from './inventory';
import { ATTACHMENT_REGISTRY } from './attachments';
import { IRON_SIGHT_SPECS, isPipScopeVisual } from './gunplayMetrics';
import { MP_MAX_VOXEL_BATCH, validateClientMessage } from './netProtocol';
import { FACTION_OUTFIT_STYLES, HUMANOID_SPEC } from '../engine/humanoidSpec';

test('Firearms tab entries all resolve to real working firearm definitions', () => {
  const entries = buildUnifiedCreativeCatalog().filter((e) => e.tab === 'firearms');
  assert.ok(entries.length >= 60, `Expected >= 60 firearm tab entries, got ${entries.length}`);

  const broken: string[] = [];
  for (const e of entries) {
    if (e.action.kind === 'weapon') {
      const cat = getCatalogItemByCode(e.action.weaponCode);
      if (!cat?.firearm) broken.push(`weapon:${e.action.weaponCode}`);
    } else if (e.action.kind === 'expansion') {
      const inv = makeExpansionInventoryItem(e.action.expansionId);
      if (inv && inv.category === 'weapon' && inv.weaponCode) {
        const cat = getCatalogItemByCode(inv.weaponCode);
        if (!cat?.firearm) broken.push(`expansion:${e.action.expansionId}->${inv.weaponCode}`);
      }
    }
  }
  assert.deepEqual(broken, [], `Broken firearms tab items: ${broken.join(', ')}`);
});

test('New makeshift guns, optics, and attachments are fully registered and aligned', () => {
  const newGunCodes = [
    'wpn_pipe_pistol',
    'wpn_pipe_revolver',
    'wpn_pipe_rifle',
    'wpn_pipe_auto_carbine',
    'wpn_black_powder_musket',
    'wpn_22lr_plinking_pistol',
    'wpn_semi_field_shotgun',
    'wpn_bolt_308_rifle',
    'wpn_dmr_marksman_rifle',
  ];
  for (const code of newGunCodes) {
    const cat = getCatalogItemByCode(code);
    assert.ok(cat?.firearm, `Missing firearm catalog definition for ${code}`);
  }

  for (const mode of ['pipe_pistol', 'pipe_revolver', 'pipe_rifle', 'pipe_auto_carbine', 'black_powder_musket'] as const) {
    const spec = IRON_SIGHT_SPECS[mode];
    assert.ok(spec, `Missing IRON_SIGHT_SPECS for ${mode}`);
    assert.ok(Number.isFinite(spec.sightlineY) && spec.sightlineY > 0);
  }

  const newOptics = ['opt_dot_amber', 'opt_holo_cyan', 'opt_reflex_tpost', 'opt_holo_delta', 'opt_scrap_red_dot'] as const;
  for (const id of newOptics) {
    const def = ATTACHMENT_REGISTRY[id];
    assert.ok(def, `Missing optic ${id}`);
    assert.equal(def.slot, 'optic');
    assert.equal(def.compatibleWeapons, 'all');
    assert.equal(isPipScopeVisual(def.scopeVisual), false, `${id} should be collimated non-magnified optic`);
  }
  assert.equal(isPipScopeVisual('acog_4x'), true);
  assert.equal(isPipScopeVisual('sniper_8x'), true);
  assert.equal(isPipScopeVisual('hunting_6x'), true);

  const newMakeshift = [
    'muz_scrap_pipe_brake',
    'muz_tin_can_supp',
    'und_rebar_grip',
    'rail_taped_light',
    'stk_wire_scrap_stock',
    'mag_taped_ext_mag',
  ];
  for (const id of newMakeshift) {
    const def = ATTACHMENT_REGISTRY[id];
    assert.ok(def, `Missing makeshift attachment ${id}`);
    assert.equal(def.compatibleWeapons, 'all');
  }
});

test('Humanoid proportions match Raider standard and include all faction outfit palettes', () => {
  assert.equal(HUMANOID_SPEC.torso.w, 0.42);
  assert.equal(HUMANOID_SPEC.torso.h, 0.56);
  assert.equal(HUMANOID_SPEC.head.w, 0.25);
  assert.equal(HUMANOID_SPEC.shoulder.x, 0.28);
  assert.equal(HUMANOID_SPEC.shin.w, 0.158);
  for (const f of ['town_watch', 'scrappers', 'marsh_union', 'cinder_pact', 'rail_co', 'hollow', 'independent', 'militant', 'raider'] as const) {
    assert.ok(FACTION_OUTFIT_STYLES[f], `Missing faction outfit style ${f}`);
  }
});

test('validateClientMessage strictly validates voxel_batch and rejects malformed payloads', () => {
  // Valid single & multi-cell batch
  const valid = validateClientMessage(JSON.stringify({
    type: 'voxel_batch',
    deltas: [
      { vx: 10, vy: 24, vz: -5, blockId: 4 },
      { vx: 11, vy: 24, vz: -5, blockId: 0 },
    ],
  }));
  assert.ok(valid && valid.type === 'voxel_batch');
  assert.equal(valid.deltas.length, 2);

  // Empty batch rejected
  assert.equal(validateClientMessage(JSON.stringify({ type: 'voxel_batch', deltas: [] })), null);

  // Oversized batch rejected
  const tooMany = Array.from({ length: MP_MAX_VOXEL_BATCH + 1 }, (_, i) => ({
    vx: i,
    vy: 24,
    vz: 0,
    blockId: 1,
  }));
  assert.equal(validateClientMessage(JSON.stringify({ type: 'voxel_batch', deltas: tooMany })), null);

  // Bedrock protection (vy <= 1) & ceiling protection (vy > 127)
  assert.equal(validateClientMessage(JSON.stringify({ type: 'voxel_batch', deltas: [{ vx: 0, vy: 1, vz: 0, blockId: 0 }] })), null);
  assert.equal(validateClientMessage(JSON.stringify({ type: 'voxel_batch', deltas: [{ vx: 0, vy: 0, vz: 0, blockId: 0 }] })), null);
  assert.equal(validateClientMessage(JSON.stringify({ type: 'voxel_batch', deltas: [{ vx: 0, vy: 128, vz: 0, blockId: 1 }] })), null);

  // Non-integer / invalid blockId / NaN (serialized as null in JSON)
  assert.equal(validateClientMessage(JSON.stringify({ type: 'voxel_batch', deltas: [{ vx: 1.5, vy: 24, vz: 0, blockId: 1 }] })), null);
  assert.equal(validateClientMessage(JSON.stringify({ type: 'voxel_batch', deltas: [{ vx: 1, vy: 24, vz: 0, blockId: -1 }] })), null);
  assert.equal(validateClientMessage(JSON.stringify({ type: 'voxel_batch', deltas: [{ vx: 1, vy: 24, vz: 0, blockId: 512 }] })), null);
  assert.equal(validateClientMessage('{"type":"voxel_batch","deltas":[{"vx":null,"vy":24,"vz":0,"blockId":1}]}'), null);

  // admin_cmd rejects invalid commands and weather strings
  assert.equal(validateClientMessage(JSON.stringify({ type: 'admin_cmd', cmd: 'drop_database' })), null);
  const badWeather = validateClientMessage(JSON.stringify({ type: 'admin_cmd', cmd: 'set_weather', weather: 'meteor_swarm' }));
  assert.ok(badWeather && badWeather.type === 'admin_cmd' && badWeather.weather === undefined);
});
