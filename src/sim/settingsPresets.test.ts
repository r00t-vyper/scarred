import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applySettingsPreset,
  BUILT_IN_DEFAULT_PRESET,
  CUSTOM_PRESET_ID,
  DEFAULT_PRESET_ID,
  deleteCustomSettingsPreset,
  resolveActiveSettingsPresetId,
  saveCustomSettingsPreset,
} from './settingsPresets';
import { DEFAULT_GAME_SETTINGS } from './uiTypes';

test('default preset matches defaults and cannot be deleted', () => {
  assert.equal(resolveActiveSettingsPresetId(DEFAULT_GAME_SETTINGS, []), DEFAULT_PRESET_ID);
  const res = deleteCustomSettingsPreset([BUILT_IN_DEFAULT_PRESET], DEFAULT_PRESET_ID);
  assert.equal(res.length, 1);
  assert.equal(res[0].id, DEFAULT_PRESET_ID);
});

test('saving, detecting, applying, overwriting, and deleting custom presets works', () => {
  assert.equal(saveCustomSettingsPreset([], 'Default', DEFAULT_GAME_SETTINGS), null);
  assert.equal(saveCustomSettingsPreset([], 'Custom', DEFAULT_GAME_SETTINGS), null);
  assert.equal(saveCustomSettingsPreset([], '   ', DEFAULT_GAME_SETTINGS), null);

  const modified = { ...DEFAULT_GAME_SETTINGS, fov: 92, showCompass: false, showGroundItemRings: false };
  assert.equal(resolveActiveSettingsPresetId(modified, []), CUSTOM_PRESET_ID);

  const save1 = saveCustomSettingsPreset([], 'Ultra Stealth', modified);
  assert.ok(save1);
  assert.equal(resolveActiveSettingsPresetId(modified, save1.nextPresets), save1.saved.id);
  assert.equal(resolveActiveSettingsPresetId(DEFAULT_GAME_SETTINGS, save1.nextPresets), DEFAULT_PRESET_ID);

  const applied = applySettingsPreset(save1.saved.id, save1.nextPresets);
  assert.ok(applied);
  assert.equal(applied.fov, 92);
  assert.equal(applied.showCompass, false);
  assert.equal(applied.showGroundItemRings, false);

  const afterDel = deleteCustomSettingsPreset(save1.nextPresets, save1.saved.id);
  assert.equal(afterDel.length, 0);
  assert.equal(resolveActiveSettingsPresetId(modified, afterDel), CUSTOM_PRESET_ID);
});
