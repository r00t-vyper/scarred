/**
 * Pure Settings Preset storage & comparison helpers.
 * - Built-in "Default" preset mirrors DEFAULT_GAME_SETTINGS and can NEVER be deleted or overwritten.
 * - Supports saving named custom presets, applying any preset, detecting active preset vs "Custom",
 *   and deleting custom presets stored in localStorage.
 */

import { migrateLegacySettings } from './settingsConfig';
import { DEFAULT_GAME_SETTINGS, GameSettings } from './uiTypes';

export const SETTINGS_PRESETS_STORAGE_KEY = 'scarred_settings_presets_v1';
export const DEFAULT_PRESET_ID = '__default__';
export const CUSTOM_PRESET_ID = '__custom__';

export interface SavedSettingsPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  settings: GameSettings;
}

export const BUILT_IN_DEFAULT_PRESET: SavedSettingsPreset = {
  id: DEFAULT_PRESET_ID,
  name: 'Default',
  builtIn: true,
  settings: migrateLegacySettings({ ...DEFAULT_GAME_SETTINGS }),
};

function sanitizeName(name: string): string {
  const cleaned = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 32);
  return cleaned;
}

function stableNormalize(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val * 1000) / 1000 : 0;
  if (Array.isArray(val)) return val.map(stableNormalize);
  if (typeof val === 'object') {
    const rec = val as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(rec).sort()) {
      if (rec[k] !== undefined) out[k] = stableNormalize(rec[k]);
    }
    return out;
  }
  return val;
}

export function areSettingsEqual(a: GameSettings, b: GameSettings): boolean {
  const normA = migrateLegacySettings(a as unknown as Partial<GameSettings> & Record<string, unknown>);
  const normB = migrateLegacySettings(b as unknown as Partial<GameSettings> & Record<string, unknown>);
  return JSON.stringify(stableNormalize(normA)) === JSON.stringify(stableNormalize(normB));
}

export function loadCustomSettingsPresets(): SavedSettingsPreset[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(SETTINGS_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SavedSettingsPreset[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Partial<SavedSettingsPreset>;
      const id = typeof rec.id === 'string' && rec.id && rec.id !== DEFAULT_PRESET_ID && rec.id !== CUSTOM_PRESET_ID
        ? rec.id
        : '';
      const name = sanitizeName(rec.name ?? '');
      if (!id || !name || name.toLowerCase() === 'default' || name.toLowerCase() === 'custom') continue;
      if (!rec.settings || typeof rec.settings !== 'object') continue;
      out.push({
        id,
        name,
        builtIn: false,
        settings: migrateLegacySettings(rec.settings as unknown as Partial<GameSettings> & Record<string, unknown>),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function persistCustomSettingsPresets(presets: SavedSettingsPreset[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const customOnly = presets
      .filter((p) => !p.builtIn && p.id !== DEFAULT_PRESET_ID && p.id !== CUSTOM_PRESET_ID)
      .map((p) => ({
        id: p.id,
        name: sanitizeName(p.name),
        settings: p.settings,
      }));
    localStorage.setItem(SETTINGS_PRESETS_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // ignore storage quota errors
  }
}

export function getAllSettingsPresets(customPresets: SavedSettingsPreset[]): SavedSettingsPreset[] {
  return [
    BUILT_IN_DEFAULT_PRESET,
    ...customPresets.filter((p) => !p.builtIn && p.id !== DEFAULT_PRESET_ID && p.id !== CUSTOM_PRESET_ID),
  ];
}

export function resolveActiveSettingsPresetId(
  current: GameSettings,
  customPresets: SavedSettingsPreset[],
): string {
  if (areSettingsEqual(current, BUILT_IN_DEFAULT_PRESET.settings)) {
    return DEFAULT_PRESET_ID;
  }
  for (const preset of customPresets) {
    if (preset.builtIn || preset.id === DEFAULT_PRESET_ID || preset.id === CUSTOM_PRESET_ID) continue;
    if (areSettingsEqual(current, preset.settings)) {
      return preset.id;
    }
  }
  return CUSTOM_PRESET_ID;
}

export function saveCustomSettingsPreset(
  customPresets: SavedSettingsPreset[],
  rawName: string,
  settings: GameSettings,
): { nextPresets: SavedSettingsPreset[]; saved: SavedSettingsPreset } | null {
  const name = sanitizeName(rawName);
  if (!name || name.toLowerCase() === 'default' || name.toLowerCase() === 'custom') {
    return null;
  }
  const normalized = migrateLegacySettings(settings as unknown as Partial<GameSettings> & Record<string, unknown>);
  const existingIdx = customPresets.findIndex(
    (p) => !p.builtIn && p.name.toLowerCase() === name.toLowerCase(),
  );
  if (existingIdx >= 0) {
    const updated: SavedSettingsPreset = {
      ...customPresets[existingIdx],
      name,
      builtIn: false,
      settings: normalized,
    };
    const nextPresets = customPresets.slice();
    nextPresets[existingIdx] = updated;
    return { nextPresets, saved: updated };
  }
  const id = `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const saved: SavedSettingsPreset = { id, name, builtIn: false, settings: normalized };
  return { nextPresets: [...customPresets, saved], saved };
}

export function deleteCustomSettingsPreset(
  customPresets: SavedSettingsPreset[],
  presetId: string,
): SavedSettingsPreset[] {
  if (!presetId || presetId === DEFAULT_PRESET_ID || presetId === CUSTOM_PRESET_ID) {
    return customPresets;
  }
  return customPresets.filter((p) => p.builtIn !== true && p.id !== presetId);
}

export function applySettingsPreset(
  presetId: string,
  customPresets: SavedSettingsPreset[],
): GameSettings | null {
  if (presetId === DEFAULT_PRESET_ID) {
    return migrateLegacySettings({ ...BUILT_IN_DEFAULT_PRESET.settings });
  }
  const found = customPresets.find((p) => p.id === presetId);
  if (!found) return null;
  return migrateLegacySettings({ ...found.settings });
}
