import assert from 'node:assert/strict';
import test from 'node:test';
import { GEAR_REGISTRY, serializeNetGearSignature } from './gearRegistry';
import { DEFAULT_KEYBINDINGS } from './keybindings';
import { resolveIsoStyleForItem } from './isoIcons';
import { validateClientMessage, quantizePlayerState } from './netProtocol';
import { buildUnifiedCreativeCatalog } from './creativeBrowserCatalog';

test('NVG goggles exist in GEAR_REGISTRY, creative catalog, and net gear signatures', () => {
  const nvg = GEAR_REGISTRY.nvg_goggles;
  assert.ok(nvg, 'nvg_goggles must exist in GEAR_REGISTRY');
  assert.equal(nvg.slot, 'face');
  assert.ok(nvg.name.toLowerCase().includes('night vision'));

  const sigWithout = serializeNetGearSignature({} as never);
  const sigWith = serializeNetGearSignature({ face: { gearId: 'nvg_goggles', condition: 100 } } as never);
  assert.notDeepEqual(sigWithout, sigWith);

  const catalog = buildUnifiedCreativeCatalog();
  const entry = catalog.find((e) => e.action.kind === 'gear' && e.action.gearId === 'nvg_goggles');
  assert.ok(entry, 'nvg_goggles must appear in the creative item browser');
});

test('DEFAULT_KEYBINDINGS assigns toggleNvg to KeyN with no conflict with switchFireMode', () => {
  assert.equal(DEFAULT_KEYBINDINGS.toggleNvg, 'KeyN');
  assert.notEqual(DEFAULT_KEYBINDINGS.toggleNvg, DEFAULT_KEYBINDINGS.switchFireMode);
});

test('resolveIsoStyleForItem assigns dedicated 3D isometric extrusion styles for guns, foods, and armor', () => {
  assert.equal(resolveIsoStyleForItem({ category: 'weapon', weaponCode: 'wpn_ak47' }), 'weapon');
  assert.equal(resolveIsoStyleForItem({ category: 'food_water', code: 'food_apple_red' }), 'food');
  assert.equal(resolveIsoStyleForItem({ category: 'equipable', gearId: 'nvg_goggles' }), 'armor');
  assert.equal(resolveIsoStyleForItem({ category: 'attachment', attachmentId: 'opt_thermal_flir' }), 'mod');
});

test('netProtocol preserves nvgOn state across client messages and quantized player snapshots', () => {
  const clientMsg = validateClientMessage(JSON.stringify({
    type: 'input',
    seq: 1,
    x: 1,
    y: 2,
    z: 3,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0.5,
    pitch: -0.1,
    stance: 'stand',
    anim: 'idle',
    heldItem: 'wpn_ak47',
    lightOn: false,
    nvgOn: true,
    hp: 100,
    alive: true,
  }));
  assert.ok(clientMsg && clientMsg.type === 'input');
  assert.equal(clientMsg.nvgOn, true);

  const q = quantizePlayerState({
    id: 'p1',
    name: 'Ranger',
    x: 1,
    y: 2,
    z: 3,
    yaw: 0,
    pitch: 0,
    stance: 'stand',
    moving: false,
    sprinting: false,
    aiming: false,
    reloading: false,
    sliding: false,
    shooting: false,
    heldItem: 'wpn_ak47',
    nvgOn: true,
    alive: true,
    hp: 100,
    maxHp: 100,
    outfitHex: 0x3f5e42,
    pingMs: 0,
  } as never);
  assert.equal(q.nvgOn, true);
});

test('every separated UI texture asset in UI_ASSETS exists under public/assets/ui/', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { UI_ASSETS } = await import('./uiAssetPaths');
  for (const [key, urlPath] of Object.entries(UI_ASSETS)) {
    const diskPath = path.join('public', urlPath.replace(/^\//, ''));
    assert.ok(fs.existsSync(diskPath), `Missing UI asset ${key}: ${diskPath}`);
    const stat = fs.statSync(diskPath);
    assert.ok(stat.size > 100, `UI asset ${key} is unexpectedly empty (${stat.size} bytes)`);
  }
});
