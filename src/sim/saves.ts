/**
 * Separate Character Save/Load and World Save/Load Persistence
 *
 * - Players can save & load Character Profiles (skills, equipables, inventory, biometrics,
 *   unlocked weapons, ammo reserves, resource pouch) independently from World Saves
 *   (seed, biome, climate/weather, dayCount, timeOfDay, placed/broken block deltas,
 *   discovered map cells/POIs, quest progress).
 */

import { CharacterBiometrics } from './character';
import { ResourcePouch } from './crafting';
import { createInitialEquippedGear, EquippedGearLoadout } from './gearRegistry';
import { InventoryState } from './inventory';
import { EquipablesState, SkillsState } from './progression';
import { BiomeId, WeatherPreset } from './worldGen';
import type { ExpansionSaveState } from './ironAshfallRegistry';
import type { BedRespawnPoint } from './respawn';
import type { CharacterAppearance } from './appearance';

export const CHARACTER_SAVES_KEY = 'scarred_character_saves_v2';
export const WORLD_SAVES_KEY = 'scarred_world_saves_v2';
const LEGACY_CHARACTER_SAVES_KEY = 'highline_character_saves_v2';
const LEGACY_WORLD_SAVES_KEY = 'highline_world_saves_v2';

export interface SavedCharacterProfile {
  id: string;
  name: string;
  savedAtIso: string;
  bio: CharacterBiometrics;
  skills: SkillsState;
  equipables: EquipablesState;
  equippedGear?: EquippedGearLoadout;
  outfitHex?: number;
  appearance?: CharacterAppearance;
  inventory: InventoryState;
  pouch: ResourcePouch;
  ownedWeaponCodes: string[];
  ammoReserves: Record<string, number>;
  weaponAttachments?: Record<string, Record<string, string>>;
  psilocybinPermanentBonus: number;
  combatDifficulty?: 'scavenger' | 'frontier' | 'hardcore';
  expansion?: ExpansionSaveState;
}

export interface WorldVoxelDelta {
  vx: number;
  vy: number;
  vz: number;
  blockId: number;
}

export interface SavedWorldSlot {
  id: string;
  name: string;
  savedAtIso: string;
  seed: number;
  startingBiome: BiomeId;
  weatherPreset: WeatherPreset;
  lootDifficulty?: 'scarce' | 'balanced' | 'plentiful' | 'hardcore';
  dayCount: number;
  timeOfDay: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  discoveredChunks: string[];
  discoveredPoiIds: string[];
  taggedPoiIds?: string[];
  townReputation?: number;
  completedQuestIds: string[];
  activeQuestIds: string[];
  voxelDeltas: WorldVoxelDelta[];
  respawnBed?: BedRespawnPoint | null;
  expansion?: ExpansionSaveState;
}

function readJsonList<T>(key: string): T[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonList<T>(key: string, items: T[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function loadCharacterProfiles(): SavedCharacterProfile[] {
  const raw = readJsonList<SavedCharacterProfile>(CHARACTER_SAVES_KEY);
  const list = raw.length > 0 ? raw : readJsonList<SavedCharacterProfile>(LEGACY_CHARACTER_SAVES_KEY);
  const validList = list.filter((p): p is SavedCharacterProfile => Boolean(p && typeof p === 'object' && typeof p.id === 'string'));
  for (const p of validList) {
    if (p.pouch) {
      if (p.pouch.sticks === undefined) p.pouch.sticks = 6;
      if (p.pouch.thatch === undefined) p.pouch.thatch = 4;
      if (p.pouch.flint === undefined) p.pouch.flint = 2;
      if (p.pouch.fat === undefined) p.pouch.fat = 0;
      if (p.pouch.bone === undefined) p.pouch.bone = 0;
      if (p.pouch.seasonedWood === undefined) p.pouch.seasonedWood = 2;
    }
    if (!p.equippedGear) {
      p.equippedGear = createInitialEquippedGear();
    } else {
      if (p.equippedGear.undersuit === undefined) p.equippedGear.undersuit = null;
      if (p.equippedGear.trinket1 === undefined) p.equippedGear.trinket1 = null;
      if (p.equippedGear.trinket2 === undefined) p.equippedGear.trinket2 = null;
      if (p.equippedGear.trinket3 === undefined) p.equippedGear.trinket3 = null;
      if (p.equippedGear.trinket4 === undefined) p.equippedGear.trinket4 = null;
    }
  }
  return validList;
}

export function saveCharacterProfile(profile: SavedCharacterProfile, onStatus?: (ok: boolean) => void): SavedCharacterProfile[] {
  const list = loadCharacterProfiles().filter((p) => p.id !== profile.id);
  const next = [profile, ...list].slice(0, 12);
  const ok = writeJsonList(CHARACTER_SAVES_KEY, next);
  onStatus?.(ok);
  return next;
}

export function deleteCharacterProfile(id: string): SavedCharacterProfile[] {
  const next = loadCharacterProfiles().filter((p) => p.id !== id);
  writeJsonList(CHARACTER_SAVES_KEY, next);
  return next;
}

export function loadWorldSlots(): SavedWorldSlot[] {
  const raw = readJsonList<SavedWorldSlot>(WORLD_SAVES_KEY);
  return raw.length > 0 ? raw : readJsonList<SavedWorldSlot>(LEGACY_WORLD_SAVES_KEY);
}

export function saveWorldSlot(slot: SavedWorldSlot, onStatus?: (ok: boolean) => void): SavedWorldSlot[] {
  const list = loadWorldSlots().filter((w) => w.id !== slot.id);
  const capped: SavedWorldSlot = {
    ...slot,
    // Cap deltas to keep localStorage fast & reliable
    voxelDeltas: slot.voxelDeltas.slice(-4000),
  };
  const next = [capped, ...list].slice(0, 10);
  const ok = writeJsonList(WORLD_SAVES_KEY, next);
  onStatus?.(ok);
  return next;
}

export function deleteWorldSlot(id: string): SavedWorldSlot[] {
  const next = loadWorldSlots().filter((w) => w.id !== id);
  writeJsonList(WORLD_SAVES_KEY, next);
  return next;
}
