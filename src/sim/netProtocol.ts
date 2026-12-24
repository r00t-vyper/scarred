/**
 * Shared Multiplayer Protocol, Strict Input/Schema Validators, Delta Helpers, Sleep Consensus & Container Locks
 *
 * Used identically by both the authoritative Express/WebSocket server (`server/mpServer.ts`)
 * and the browser client (`src/engine/mpClient.ts`). Zero Node or Three.js dependencies so
 * unit tests, server, and Vite client all share a single source of truth.
 */

import { GEAR_REGISTRY, type NetGearSignature } from './gearRegistry';
import { sanitizeNetWeaponAttachments, type NetWeaponAttachments } from './attachments';
import { sanitizeCookingStationState, type CookingStationState } from './cooking';
import type { InventorySlotItem, InventoryItemCategory } from './inventory';
import type { BiomeId, WeatherPreset } from './worldGen';
import type { PlayMode, DifficultyMode, LootDifficultyMode } from './uiTypes';
import {
  sanitizeCustomTeam,
  sanitizeTeamId,
  type CustomTeamDef,
  type PlayerDeathCause,
  type TeamId,
} from './teams';
import { sanitizeAppearance, type CharacterAppearance } from './appearance';

export const MP_PROTOCOL_VERSION = 2;
export const MP_TICK_HZ = 20;
export const MP_MAX_MESSAGE_BYTES = 16384;
export const MP_MAX_PLAYERS_DEFAULT = 12;
export const MP_INTEREST_RADIUS_PLAYERS = 110;
export const MP_INTEREST_RADIUS_AI = 96;
export const MP_HEARTBEAT_TIMEOUT_MS = 12000;
export const MP_PING_INTERVAL_MS = 2000;

export type PlayerAnimState =
  | 'idle'
  | 'walk'
  | 'sprint'
  | 'crouch'
  | 'prone'
  | 'swim'
  | 'ladder'
  | 'aim'
  | 'shoot'
  | 'reload'
  | 'interact'
  | 'loot'
  | 'swing'
  | 'hurt'
  | 'dead'
  | 'sleep'
  | 'jump'
  | 'land'
  | 'slide'
  | 'shove'
  | 'eat';

export const VALID_HIT_ZONES = new Set([
  'head',
  'neck',
  'thorax',
  'abdomen',
  'pelvis',
  'leftArm',
  'rightArm',
  'leftLeg',
  'rightLeg',
  'torso',
]);

const SAFE_ID_REGEX = /^[a-zA-Z0-9_:.,-]{1,80}$/;

export interface PlayerOutfitPreset {
  id: string;
  label: string;
  hex: number;
  css: string;
  accentHex: number;
}

export const PLAYER_OUTFIT_COLORS: readonly PlayerOutfitPreset[] = [
  { id: 'olive', label: 'Ranger Olive', hex: 0x4f6343, css: '#4f6343', accentHex: 0x35442d },
  { id: 'amber', label: 'Timber Amber', hex: 0xb87a38, css: '#b87a38', accentHex: 0x7a4d20 },
  { id: 'cobalt', label: 'Denim Cobalt', hex: 0x3c5f87, css: '#3c5f87', accentHex: 0x263f5b },
  { id: 'rust', label: 'Signal Rust', hex: 0x9b4638, css: '#9b4638', accentHex: 0x672c22 },
  { id: 'slate', label: 'Ash Slate', hex: 0x56626c, css: '#56626c', accentHex: 0x363e45 },
  { id: 'sage', label: 'Pine Sage', hex: 0x527a66, css: '#527a66', accentHex: 0x324d40 },
  { id: 'tan', label: 'Ochre Tan', hex: 0x9e8860, css: '#9e8860', accentHex: 0x6d5c3e },
  { id: 'oxblood', label: 'Oxblood Red', hex: 0x753238, css: '#753238', accentHex: 0x4d1e23 },
];

export const DEFAULT_OUTFIT_HEX = PLAYER_OUTFIT_COLORS[0].hex;
export const MP_MAX_VOXEL_BATCH = 128;

export interface NetVoxelDelta {
  vx: number;
  vy: number;
  vz: number;
  blockId: number;
}

export interface NetPlayerState {
  id: string;
  name: string;
  outfitHex: number;
  appearance?: CharacterAppearance;
  team?: TeamId | null;
  customTeamId?: string | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  stance: 'stand' | 'crouch' | 'prone';
  anim: PlayerAnimState;
  heldItem: string; // weaponCode, meleeId, block:<id>, or 'empty_hand'
  attachments?: NetWeaponAttachments;
  lightOn?: boolean;
  nvgOn?: boolean;
  hp: number;
  alive: boolean;
  sleeping: boolean;
  playMode: PlayMode;
  gear?: NetGearSignature;
  lastSeq: number;
  pingMs: number;
  godMode?: boolean;
  invisible?: boolean;
  lean?: number;
  vehicle?: 'none' | 'bike' | 'moped' | 'kayak' | 'couch';
  vehicleSeat?: 0 | 1;
  vehicleLean?: number;
  pedalPhase?: number;
  bodyYaw?: number;
  headYaw?: number;
  reloading?: boolean;
  reloadPhase?: number;
  swingPhase?: number;
  shovePhase?: number;
  eatPhase?: number;
  landing?: boolean;
  hitTwitch?: number;
  sprinting?: boolean;
  isSwimming?: boolean;
  onLadder?: boolean;
  aiming?: boolean;
  shooting?: boolean;
  parachute?: boolean;
  creativeFlying?: boolean;
  paddlePhase?: number;
  steerInput?: number;
  isBlocking?: boolean;
  deathImpulseX?: number;
  deathImpulseZ?: number;
  deathZone?: string;
  severedLimbs?: { head?: boolean; leftArm?: boolean; rightArm?: boolean; leftLeg?: boolean; rightLeg?: boolean };
}

export interface NetAiSnapshot {
  id: number | string;
  kind: 'infected' | 'raider' | 'wildlife' | 'npc';
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  alive: boolean;
  state: string;
  species?: string;
  hordeId?: number;
  archetype?: string;
  outfitId?: string;
  weaponCode?: string;
  inCover?: boolean;
  isSwimming?: boolean;
  headYaw?: number;
  meleeSwingTimer?: number;
  role?: string;
  deathImpulseX?: number;
  deathImpulseZ?: number;
  deathZone?: string;
  isAiming?: boolean;
  gunLowered?: boolean;
  reloadTimer?: number;
  muzzleFlashTimer?: number;
  moveSpeed?: number;
  name?: string;
  shirtHex?: number;
  pantsHex?: number;
  isShopkeeper?: boolean;
  isTrader?: boolean;
  isWanderer?: boolean;
}

export interface NetProjectileEvent {
  ownerId: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  weaponCode: string;
  suppressed: boolean;
  speedMs?: number;
  attachments?: NetWeaponAttachments;
}

export interface NetSleepStatus {
  sleeping: number;
  total: number;
  fastForwarding: boolean;
}

export interface NetDoorState {
  vx: number;
  vy: number;
  vz: number;
  open: boolean;
}

export interface NetCollapseEvent {
  sourceVx: number;
  sourceVy: number;
  sourceVz: number;
  removedVoxels: Array<{ vx: number; vy: number; vz: number }>;
}

export interface NetBlockFacing {
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
}

export interface NetWorldDrop {
  lootId: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
  weaponCode?: string;
  attachmentId?: string;
  attachments?: NetWeaponAttachments;
  cookwareId?: string;
  expansionItemId?: string;
  ammoAmount?: number;
}

export interface NetWorldConfig {
  seed: number;
  weatherPreset: WeatherPreset;
  startingBiome: BiomeId;
  startingTime?: string;
  playMode: PlayMode;
  difficulty: DifficultyMode;
  lootDifficulty?: LootDifficultyMode; // serverside loot scarcity setting
  worldName: string;
  maxPlayers: number;
}

// ============================================================================
// Client -> Server Messages
// ============================================================================

export type ClientNetMessage =
  | {
      type: 'hello';
      protocolVersion: number;
      name: string;
      outfitHex: number;
      appearance?: CharacterAppearance;
      team?: TeamId | null;
      customTeamId?: string | null;
      playMode?: PlayMode;
      gear?: NetGearSignature;
      passwordProof?: string;
    }
  | {
      type: 'input';
      seq: number;
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      yaw: number;
      pitch: number;
      stance: 'stand' | 'crouch' | 'prone';
      anim: PlayerAnimState;
      heldItem: string;
      attachments?: NetWeaponAttachments;
      lightOn?: boolean;
      nvgOn?: boolean;
      hp: number;
      alive: boolean;
      gear?: NetGearSignature;
      appearance?: CharacterAppearance;
      team?: TeamId | null;
      customTeamId?: string | null;
      lean?: number;
      vehicle?: 'none' | 'bike' | 'moped' | 'kayak' | 'couch';
      vehicleSeat?: 0 | 1;
      vehicleLean?: number;
      pedalPhase?: number;
      bodyYaw?: number;
      headYaw?: number;
      reloading?: boolean;
      reloadPhase?: number;
      swingPhase?: number;
      shovePhase?: number;
      eatPhase?: number;
      landing?: boolean;
      hitTwitch?: number;
      sprinting?: boolean;
      isSwimming?: boolean;
      onLadder?: boolean;
      aiming?: boolean;
      shooting?: boolean;
      parachute?: boolean;
      creativeFlying?: boolean;
      paddlePhase?: number;
      steerInput?: number;
      isBlocking?: boolean;
    }
  | { type: 'ping'; clientTimeMs: number }
  | { type: 'voxel_edit'; vx: number; vy: number; vz: number; blockId: number }
  | { type: 'voxel_batch'; deltas: NetVoxelDelta[] }
  | { type: 'block_facing'; vx: number; vy: number; vz: number; yaw: number }
  | { type: 'door_toggle'; vx: number; vy: number; vz: number; open: boolean }
  | { type: 'container_open'; containerId: string }
  | { type: 'container_close'; containerId: string }
  | {
      type: 'container_transfer';
      containerId: string;
      slotIndex: number;
      nextSlot: InventorySlotItem | null;
      requestId: string;
    }
  | {
      type: 'container_sync';
      containerId: string;
      slots: Array<InventorySlotItem | null>;
    }
  | { type: 'cooking_sync'; station: CookingStationState }
  | { type: 'loot_pickup'; lootId: string }
  | { type: 'world_drop'; drop: NetWorldDrop }
  | { type: 'death_pack_spawn'; pack: NetWorldDrop }
  | { type: 'projectile_fire'; proj: NetProjectileEvent }
  | { type: 'player_hit'; targetId: string; damage: number; zone: string }
  | { type: 'ai_damage'; kind: 'infected' | 'raider' | 'wildlife'; id: number; damage: number }
  | { type: 'explosion'; x: number; y: number; z: number; radiusM: number }
  | { type: 'car_alarm'; propId: string; x: number; y: number; z: number; remaining: number }
  | {
      type: 'town_event';
      townName: string;
      status: 'started' | 'victory' | 'failed';
      threatKind: 'zombies' | 'raiders' | 'mixed';
      repDelta?: number;
      scripDelta?: number;
    }
  | {
      type: 'bike_sync';
      id: number;
      kind: 'bicycle' | 'moped' | 'kayak';
      x: number;
      y: number;
      z: number;
      yaw: number;
      speed: number;
      leanRoll: number;
      steerInput: number;
      mounted: boolean;
      passengerMounted: boolean;
      hasCrate: boolean;
      lightOn?: boolean;
    }
  | { type: 'sleep_set'; sleeping: boolean }
  | { type: 'set_respawn_bed'; bedId: string; label: string; x: number; y: number; z: number; yaw: number }
  | { type: 'clear_respawn_bed' }
  | { type: 'respawn' }
  | { type: 'chat'; text: string }
  | {
      type: 'admin_cmd';
      cmd: 'set_time' | 'set_weather' | 'set_godmode' | 'set_invisible' | 'set_playmode' | 'heal_player' | 'clear_inv' | 'tp_to_player' | 'tp_player_to_me';
      hours?: number;
      weather?: WeatherPreset;
      targetId?: string;
      enabled?: boolean;
      playMode?: 'survival' | 'creative';
    }
  | { type: 'team_create'; team: CustomTeamDef }
  | { type: 'team_join'; teamId: string | null }
  | {
      type: 'flag_claim';
      q: number;
      r: number;
      x: number;
      y: number;
      z: number;
      teamId: string;
      teamName: string;
      primaryHex: number;
      emblemPixels?: string[];
    }
  | {
      type: 'player_died';
      cause: PlayerDeathCause | string;
      detail?: string;
      deathImpulseX?: number;
      deathImpulseZ?: number;
      deathZone?: string;
      severedLimbs?: { head?: boolean; leftArm?: boolean; rightArm?: boolean; leftLeg?: boolean; rightLeg?: boolean };
    };

// ============================================================================
// Server -> Client Messages
// ============================================================================

export type ServerNetMessage =
  | {
      type: 'welcome';
      playerId: string;
      isOwner?: boolean;
      serverTimeMs: number;
      tickHz: number;
      config: NetWorldConfig;
      timeOfDayHours: number;
      dayCount: number;
      weatherPreset: WeatherPreset;
      spawn: { x: number; y: number; z: number; yaw: number };
      players: NetPlayerState[];
      voxelDeltas: NetVoxelDelta[];
      blockFacings?: NetBlockFacing[];
      doors: NetDoorState[];
      pickedLootIds: string[];
      worldDrops?: NetWorldDrop[];
      cookingStations?: CookingStationState[];
      containerStates: Array<{ containerId: string; slots: Array<InventorySlotItem | null> }>;
      lockedContainers: Array<{ containerId: string; byPlayerId: string }>;
      sleepStatus: NetSleepStatus;
      customTeams?: CustomTeamDef[];
      deathPacks?: NetWorldDrop[];
      claimedFlags?: Array<{ q: number; r: number; x: number; y: number; z: number; teamId: string; teamName: string; primaryHex: number; emblemPixels?: string[]; byPlayerId: string }>;
      bikes?: Array<{
        id: number;
        kind: 'bicycle' | 'moped' | 'kayak';
        x: number;
        y: number;
        z: number;
        yaw: number;
        speed: number;
        leanRoll: number;
        steerInput: number;
        mounted: boolean;
        passengerMounted: boolean;
        hasCrate: boolean;
        lightOn?: boolean;
        riderId: string | null;
        passengerId?: string | null;
      }>;
      parachute?: boolean;
    }
  | {
      type: 'snapshot';
      tick: number;
      serverTimeMs: number;
      timeOfDayHours: number;
      dayCount: number;
      weatherPreset: WeatherPreset;
      rainIntensity?: number;
      snowIntensity?: number;
      windSpeedMs?: number;
      visibilityM?: number;
      ambientTempC?: number;
      players: NetPlayerState[];
      removedPlayerIds: string[];
      ai: NetAiSnapshot[];
      sleepStatus: NetSleepStatus;
      localAckSeq: number;
    }
  | { type: 'pong'; clientTimeMs: number; serverTimeMs: number }
  | { type: 'player_join'; player: NetPlayerState }
  | { type: 'player_leave'; playerId: string; name: string }
  | { type: 'voxel_delta'; delta: NetVoxelDelta; byPlayerId: string }
  | { type: 'voxel_batch'; deltas: NetVoxelDelta[]; byPlayerId: string }
  | { type: 'block_facing'; facing: NetBlockFacing; byPlayerId: string }
  | { type: 'collapse'; event: NetCollapseEvent }
  | { type: 'door_toggle'; door: NetDoorState; byPlayerId: string }
  | { type: 'container_lock'; containerId: string; byPlayerId: string | null; denied?: boolean }
  | {
      type: 'container_update';
      containerId: string;
      slots: Array<InventorySlotItem | null>;
      requestId?: string;
    }
  | { type: 'cooking_sync'; station: CookingStationState; byPlayerId: string }
  | { type: 'loot_picked'; lootId: string; byPlayerId: string; accepted: boolean }
  | { type: 'world_drop'; drop: NetWorldDrop; byPlayerId: string }
  | { type: 'projectile'; proj: NetProjectileEvent }
  | { type: 'explosion'; x: number; y: number; z: number; radiusM: number; byPlayerId: string }
  | { type: 'car_alarm'; propId: string; x: number; y: number; z: number; remaining: number; byPlayerId: string }
  | {
      type: 'town_event';
      townName: string;
      status: 'started' | 'victory' | 'failed';
      threatKind: 'zombies' | 'raiders' | 'mixed';
      repDelta?: number;
      scripDelta?: number;
      byPlayerId: string;
    }
  | {
      type: 'bike_sync';
      id: number;
      kind: 'bicycle' | 'moped' | 'kayak';
      x: number;
      y: number;
      z: number;
      yaw: number;
      speed: number;
      leanRoll: number;
      steerInput: number;
      mounted: boolean;
      passengerMounted: boolean;
      hasCrate: boolean;
      lightOn?: boolean;
      byPlayerId: string;
    }
  | {
      type: 'player_damage';
      targetId: string;
      attackerId: string;
      damage: number;
      hp: number;
      zone: string;
      deathImpulseX?: number;
      deathImpulseZ?: number;
      deathZone?: string;
      severedLimbs?: { head?: boolean; leftArm?: boolean; rightArm?: boolean; leftLeg?: boolean; rightLeg?: boolean };
    }
  | { type: 'sleep_state'; status: NetSleepStatus; wakeupHours?: number; dayCount?: number }
  | { type: 'player_respawn'; playerId: string; x: number; y: number; z: number; yaw: number; hp: number; parachute?: boolean; usedBed?: boolean }
  | { type: 'chat'; speaker: string; text: string; colorHex: number }
  | {
      type: 'admin_effect';
      cmd: 'set_time' | 'set_weather' | 'set_godmode' | 'set_invisible' | 'set_playmode' | 'heal_player' | 'clear_inv' | 'teleport';
      hours?: number;
      weather?: WeatherPreset;
      targetId?: string;
      enabled?: boolean;
      playMode?: 'survival' | 'creative';
      x?: number;
      y?: number;
      z?: number;
    }
  | { type: 'teams_sync'; teams: CustomTeamDef[] }
  | {
      type: 'flag_claimed';
      q: number;
      r: number;
      x: number;
      y: number;
      z: number;
      teamId: string;
      teamName: string;
      primaryHex: number;
      emblemPixels?: string[];
      byPlayerId: string;
    }
  | { type: 'owner_update'; isOwner: boolean }
  | { type: 'death_pack_spawn'; pack: NetWorldDrop; byPlayerId: string }
  | { type: 'auth_challenge'; salt: string; requiresPassword: boolean }
  | { type: 'error'; code: string; message: string };

// ============================================================================
// Pure Validation, Quantization & Consensus Helpers
// ============================================================================

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

const VALID_ANIMS: ReadonlySet<PlayerAnimState> = new Set([
  'idle', 'walk', 'sprint', 'crouch', 'prone', 'swim', 'ladder', 'aim', 'shoot', 'reload', 'interact', 'loot', 'swing', 'hurt', 'dead', 'sleep', 'jump', 'land', 'slide', 'shove', 'eat',
]);

const VALID_ADMIN_CMDS: ReadonlySet<string> = new Set([
  'set_time', 'set_weather', 'set_godmode', 'set_invisible', 'set_playmode', 'heal_player', 'clear_inv', 'tp_to_player', 'tp_player_to_me',
]);

const VALID_ADMIN_WEATHERS: ReadonlySet<WeatherPreset> = new Set([
  'sunny', 'clear', 'cloudy', 'rain', 'thunder', 'dawn', 'noon', 'fog', 'chinook', 'squall', 'blizzard', 'night', 'full_moon',
]);

function hasOwnEntries(obj: Record<string, unknown>): boolean {
  for (const k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) return true;
  }
  return false;
}

export function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
        continue;
      }
      bytes += 3;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function sanitizePlayerName(raw: unknown, fallback = 'Survivor'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^\x20-\x7E]/g, '').trim().slice(0, 20);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeOutfitHex(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const masked = Math.floor(raw) & 0xffffff;
    if (PLAYER_OUTFIT_COLORS.some((c) => c.hex === masked)) return masked;
  }
  return DEFAULT_OUTFIT_HEX;
}

export function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^\x20-\x7E]/g, '').trim().slice(0, 140);
}

export function sanitizeNetGearSignature(raw: unknown): NetGearSignature | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: NetGearSignature = {};
  const keys: Array<keyof NetGearSignature> = [
    'head', 'face', 'vest', 'jacket', 'undersuit', 'pants', 'boots',
    'backpack', 'watch', 'trinket1', 'trinket2', 'trinket3', 'trinket4',
  ];
  let any = false;
  for (const k of keys) {
    const v = src[k];
    if (typeof v === 'string' && v.length > 0 && v.length <= 40) {
      const clean = v.replace(/[^a-zA-Z0-9_]/g, '');
      // Verify gear ID actually exists in GEAR_REGISTRY (prevents arbitrary spoof/cache DoS)
      if (clean && GEAR_REGISTRY[clean]) {
        out[k] = clean;
        any = true;
      }
    }
  }
  return any ? out : undefined;
}

const VALID_INV_CATEGORIES = new Set<InventoryItemCategory>([
  'weapon', 'melee', 'ammo', 'block', 'food', 'medical', 'material', 'equipable', 'quest', 'attachment', 'cookware',
]);

/**
 * Strictly validates & reconstructs an InventorySlotItem from untrusted network JSON.
 * Strips prototype-pollution keys (`__proto__`, `constructor`, `prototype`) and clamps all bounds.
 */
export function sanitizeInventorySlotItem(raw: unknown): InventorySlotItem | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.code !== 'string' || typeof o.name !== 'string' || typeof o.category !== 'string') return null;
  if (!VALID_INV_CATEGORIES.has(o.category as InventoryItemCategory)) return null;
  const safeStr = (v: unknown, maxLen: number): string | undefined =>
    typeof v === 'string' && v.length <= maxLen ? v.replace(/[^\x20-\x7E]/g, '') : undefined;

  const maxStack = Math.max(1, Math.min(999, Math.floor(clampFinite(o.maxStack, 1, 999, 1))));
  const item: InventorySlotItem = {
    id: safeStr(o.id, 48) || `net_${Math.floor(Math.random() * 1e8)}`,
    code: safeStr(o.code, 48) || 'item',
    name: safeStr(o.name, 64) || 'Item',
    category: o.category as InventoryItemCategory,
    quantity: Math.max(1, Math.min(maxStack, Math.floor(clampFinite(o.quantity, 1, maxStack, 1)))),
    maxStack,
    iconColor: typeof o.iconColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(o.iconColor) ? o.iconColor : '#7c8288',
    iconGlyph: (safeStr(o.iconGlyph, 6) || 'ITM').toUpperCase(),
    summary: safeStr(o.summary, 180) || '',
  };
  if (typeof o.blockId === 'number' && Number.isFinite(o.blockId)) item.blockId = Math.floor(clampFinite(o.blockId, 0, 511, 0));
  if (typeof o.wytexTileId === 'number' && Number.isFinite(o.wytexTileId)) item.wytexTileId = Math.floor(clampFinite(o.wytexTileId, 0, 255, 0));
  const wc = safeStr(o.weaponCode, 48); if (wc) item.weaponCode = wc;
  const mid = safeStr(o.meleeId, 32); if (mid) item.meleeId = mid as InventorySlotItem['meleeId'];
  const ak = safeStr(o.ammoKey, 24); if (ak) item.ammoKey = ak as InventorySlotItem['ammoKey'];
  const ek = safeStr(o.equipKind, 24); if (ek) item.equipKind = ek as InventorySlotItem['equipKind'];
  const ev = safeStr(o.equipValue, 32); if (ev) item.equipValue = ev as InventorySlotItem['equipValue'];
  const gid = safeStr(o.gearId, 48); if (gid) item.gearId = gid;
  const aid = safeStr(o.attachmentId, 48); if (aid) item.attachmentId = aid;
  const cid = safeStr(o.cookwareId, 24); if (cid) item.cookwareId = cid as InventorySlotItem['cookwareId'];
  const eff = safeStr(o.effectKind, 32); if (eff) item.effectKind = eff as InventorySlotItem['effectKind'];
  const rk = safeStr(o.resourceKey, 32); if (rk) item.resourceKey = rk as InventorySlotItem['resourceKey'];
  const eid = safeStr(o.expansionItemId, 64); if (eid) item.expansionItemId = eid;
  if (typeof o.durability === 'number' && Number.isFinite(o.durability)) item.durability = clampFinite(o.durability, 0, 5000, 100);
  if (typeof o.maxDurability === 'number' && Number.isFinite(o.maxDurability)) item.maxDurability = clampFinite(o.maxDurability, 1, 5000, 100);
  if (typeof o.weightKg === 'number' && Number.isFinite(o.weightKg)) item.weightKg = clampFinite(o.weightKg, 0, 100, 0.2);
  const fkey = safeStr(o.foodItemKey, 32); if (fkey) item.foodItemKey = fkey;
  const fdon = safeStr(o.foodDoneness, 16); if (fdon) item.foodDoneness = fdon as InventorySlotItem['foodDoneness'];
  const ffresh = safeStr(o.foodFreshness, 16); if (ffresh) item.foodFreshness = ffresh as InventorySlotItem['foodFreshness'];
  if (typeof o.foodProgress === 'number' && Number.isFinite(o.foodProgress)) item.foodProgress = clampFinite(o.foodProgress, 0, 1.5, 0);
  if (typeof o.foodTempC === 'number' && Number.isFinite(o.foodTempC)) item.foodTempC = clampFinite(o.foodTempC, -30, 260, 22);
  if (typeof o.foodPurified === 'boolean') item.foodPurified = o.foodPurified;
  if (typeof o.foodSalted === 'boolean') item.foodSalted = o.foodSalted;
  if (typeof o.foodFatAdded === 'boolean') item.foodFatAdded = o.foodFatAdded;
  if (typeof o.foodSmoked === 'boolean') item.foodSmoked = o.foodSmoked;
  if (typeof o.foodAgeHours === 'number' && Number.isFinite(o.foodAgeHours)) item.foodAgeHours = clampFinite(o.foodAgeHours, 0, 9999, 0);
  return item;
}

export function normalizeServerUrl(raw: string): string {
  let trimmed = raw.trim();
  if (!trimmed) return '';
  const isSecurePage =
    typeof window !== 'undefined' && window.location?.protocol === 'https:';
  if (trimmed.startsWith('http://')) {
    if (isSecurePage) return ''; // Never allow insecure downgrade from HTTPS pages!
    trimmed = `ws://${trimmed.slice('http://'.length)}`;
  } else if (trimmed.startsWith('https://')) {
    trimmed = `wss://${trimmed.slice('https://'.length)}`;
  } else if (trimmed.startsWith('ws://')) {
    if (isSecurePage && !trimmed.includes('localhost') && !trimmed.includes('127.0.0.1')) {
      return '';
    }
  } else if (!trimmed.startsWith('wss://')) {
    if (/^[a-zA-Z]+:/.test(trimmed) && !/^localhost:\d+/.test(trimmed)) return ''; // reject javascript:, ftp:, file:, etc.
    trimmed = `${isSecurePage ? 'wss' : 'ws'}://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return '';
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function computeSleepConsensus(
  players: ReadonlyArray<{ alive: boolean; sleeping: boolean }>,
): NetSleepStatus {
  let total = 0;
  let sleeping = 0;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p.alive) continue;
    total++;
    if (p.sleeping) sleeping++;
  }
  return {
    sleeping,
    total,
    fastForwarding: total > 0 && sleeping === total,
  };
}

export function filterByRadius<T extends { x: number; z: number }>(
  items: ReadonlyArray<T>,
  cx: number,
  cz: number,
  radius: number,
): T[] {
  const rSq = radius * radius;
  const out: T[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const dx = it.x - cx;
    const dz = it.z - cz;
    if (dx * dx + dz * dz <= rSq) out.push(it);
  }
  return out;
}

export function selectNearestPlayerTarget<
  T extends { x: number; y: number; z: number; bio: { alive: boolean }; stealthVisibility?: number },
>(
  originX: number,
  originZ: number,
  players: ReadonlyArray<T>,
  maxRange: number,
  noiseBonusFn?: (p: T) => number,
): { target: T; dist: number } | null {
  let best: T | null = null;
  let bestScore = Infinity;
  let bestDist = Infinity;

  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p.bio.alive) continue;
    const dist = Math.hypot(p.x - originX, p.z - originZ);
    if (dist > maxRange) continue;
    const stealth = p.stealthVisibility ?? 1.0;
    const noiseBonus = noiseBonusFn ? noiseBonusFn(p) : 0;
    const effectiveScore = dist / Math.max(0.35, stealth) - noiseBonus;
    if (effectiveScore < bestScore) {
      bestScore = effectiveScore;
      bestDist = dist;
      best = p;
    }
  }
  return best ? { target: best, dist: bestDist } : null;
}

export class ContainerLockManager {
  private readonly locks = new Map<string, string>();

  tryLock(containerId: string, playerId: string): boolean {
    if (!containerId || !playerId) return false;
    const holder = this.locks.get(containerId);
    if (holder && holder !== playerId) return false;
    this.locks.set(containerId, playerId);
    return true;
  }

  isLockedBy(containerId: string, playerId: string): boolean {
    return this.locks.get(containerId) === playerId;
  }

  getHolder(containerId: string): string | null {
    return this.locks.get(containerId) ?? null;
  }

  release(containerId: string, playerId: string): boolean {
    if (this.locks.get(containerId) !== playerId) return false;
    this.locks.delete(containerId);
    return true;
  }

  releaseAllForPlayer(playerId: string): string[] {
    const released: string[] = [];
    for (const [cid, holder] of this.locks.entries()) {
      if (holder === playerId) {
        this.locks.delete(cid);
        released.push(cid);
      }
    }
    return released;
  }

  clear(): void {
    this.locks.clear();
  }

  entries(): Array<{ containerId: string; byPlayerId: string }> {
    const out: Array<{ containerId: string; byPlayerId: string }> = [];
    for (const [containerId, byPlayerId] of this.locks.entries()) {
      out.push({ containerId, byPlayerId });
    }
    return out;
  }
}

export function validateClientMessage(raw: string): ClientNetMessage | null {
  if (typeof raw !== 'string' || raw.length === 0 || utf8ByteLength(raw) > MP_MAX_MESSAGE_BYTES) {
    return null;
  }
  let obj: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    obj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  const type = obj.type;
  if (typeof type !== 'string') return null;

  switch (type) {
    case 'hello':
      return {
        type: 'hello',
        protocolVersion: clampFinite(obj.protocolVersion, 0, 999, 0),
        name: sanitizePlayerName(obj.name),
        outfitHex: sanitizeOutfitHex(obj.outfitHex),
        appearance: obj.appearance ? sanitizeAppearance(obj.appearance as Partial<CharacterAppearance>) : undefined,
        team: sanitizeTeamId(obj.team),
        customTeamId: typeof obj.customTeamId === 'string' && SAFE_ID_REGEX.test(obj.customTeamId) ? obj.customTeamId : null,
        playMode: obj.playMode === 'creative' ? 'creative' : 'survival',
        gear: sanitizeNetGearSignature(obj.gear),
        passwordProof:
          typeof obj.passwordProof === 'string' && /^[0-9a-fA-F]{32,128}$/.test(obj.passwordProof)
            ? obj.passwordProof.toLowerCase()
            : undefined,
      };
    case 'ping':
      return {
        type: 'ping',
        clientTimeMs: clampFinite(obj.clientTimeMs, 0, Number.MAX_SAFE_INTEGER, 0),
      };
    case 'input': {
      const stanceRaw = obj.stance;
      const stance: 'stand' | 'crouch' | 'prone' =
        stanceRaw === 'crouch' ? 'crouch' : stanceRaw === 'prone' ? 'prone' : 'stand';
      const animRaw = obj.anim;
      const anim: PlayerAnimState = typeof animRaw === 'string' && VALID_ANIMS.has(animRaw as PlayerAnimState)
        ? (animRaw as PlayerAnimState)
        : 'idle';
      const heldItem = typeof obj.heldItem === 'string' ? obj.heldItem.replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, 48) : 'empty_hand';
      return {
        type: 'input',
        seq: Math.floor(clampFinite(obj.seq, 0, 1e9, 0)),
        x: clampFinite(obj.x, -50000, 50000, 0),
        y: clampFinite(obj.y, -20, 128, 24),
        z: clampFinite(obj.z, -50000, 50000, 0),
        vx: clampFinite(obj.vx, -60, 60, 0),
        vy: clampFinite(obj.vy, -80, 80, 0),
        vz: clampFinite(obj.vz, -60, 60, 0),
        yaw: clampFinite(obj.yaw, -Math.PI * 100, Math.PI * 100, 0),
        pitch: clampFinite(obj.pitch, -Math.PI * 0.55, Math.PI * 0.55, 0),
        stance,
        anim,
        heldItem: heldItem || 'empty_hand',
        attachments: sanitizeNetWeaponAttachments(obj.attachments, heldItem.startsWith('wpn_') ? heldItem : undefined),
        lightOn: Boolean(obj.lightOn),
        nvgOn: Boolean(obj.nvgOn),
        hp: clampFinite(obj.hp, 0, 100, 100),
        alive: Boolean(obj.alive),
        gear: sanitizeNetGearSignature(obj.gear),
        appearance: obj.appearance ? sanitizeAppearance(obj.appearance as Partial<CharacterAppearance>) : undefined,
        team: obj.team === undefined ? undefined : sanitizeTeamId(obj.team),
        customTeamId:
          obj.customTeamId === undefined
            ? undefined
            : typeof obj.customTeamId === 'string' && SAFE_ID_REGEX.test(obj.customTeamId)
              ? obj.customTeamId
              : null,
        lean: typeof obj.lean === 'number' && Number.isFinite(obj.lean) ? Math.max(-1, Math.min(1, obj.lean)) : 0,
        vehicle:
          obj.vehicle === 'bike' || obj.vehicle === 'moped' || obj.vehicle === 'kayak' || obj.vehicle === 'couch'
            ? obj.vehicle
            : 'none',
        vehicleSeat: obj.vehicleSeat === 1 ? 1 : 0,
        vehicleLean:
          typeof obj.vehicleLean === 'number' && Number.isFinite(obj.vehicleLean)
            ? Math.max(-0.85, Math.min(0.85, obj.vehicleLean))
            : 0,
        pedalPhase:
          typeof obj.pedalPhase === 'number' && Number.isFinite(obj.pedalPhase)
            ? obj.pedalPhase % (Math.PI * 200)
            : 0,
        bodyYaw:
          typeof obj.bodyYaw === 'number' && Number.isFinite(obj.bodyYaw)
            ? clampFinite(obj.bodyYaw, -Math.PI * 100, Math.PI * 100, 0)
            : undefined,
        headYaw:
          typeof obj.headYaw === 'number' && Number.isFinite(obj.headYaw)
            ? clampFinite(obj.headYaw, -1.25, 1.25, 0)
            : undefined,
        reloading: Boolean(obj.reloading),
        reloadPhase:
          typeof obj.reloadPhase === 'number' && Number.isFinite(obj.reloadPhase)
            ? clampFinite(obj.reloadPhase, 0, 1, 0)
            : 0,
        swingPhase:
          typeof obj.swingPhase === 'number' && Number.isFinite(obj.swingPhase)
            ? clampFinite(obj.swingPhase, 0, Math.PI * 2, 0)
            : 0,
        shovePhase:
          typeof obj.shovePhase === 'number' && Number.isFinite(obj.shovePhase)
            ? clampFinite(obj.shovePhase, 0, 1, 0)
            : 0,
        eatPhase:
          typeof obj.eatPhase === 'number' && Number.isFinite(obj.eatPhase)
            ? clampFinite(obj.eatPhase, 0, 1, 0)
            : 0,
        landing: Boolean(obj.landing),
        hitTwitch:
          typeof obj.hitTwitch === 'number' && Number.isFinite(obj.hitTwitch)
            ? clampFinite(obj.hitTwitch, 0, 1, 0)
            : 0,
        sprinting: Boolean(obj.sprinting),
        isSwimming: Boolean(obj.isSwimming),
        onLadder: Boolean(obj.onLadder),
        aiming: Boolean(obj.aiming),
        shooting: Boolean(obj.shooting),
        parachute: Boolean(obj.parachute),
        creativeFlying: Boolean(obj.creativeFlying),
        paddlePhase:
          typeof obj.paddlePhase === 'number' && Number.isFinite(obj.paddlePhase)
            ? obj.paddlePhase % (Math.PI * 200)
            : 0,
        steerInput:
          typeof obj.steerInput === 'number' && Number.isFinite(obj.steerInput)
            ? clampFinite(obj.steerInput, -1, 1, 0)
            : 0,
        isBlocking: Boolean(obj.isBlocking),
      };
    }
    case 'voxel_edit': {
      const vy = Math.floor(clampFinite(obj.vy, 0, 127, 0));
      return {
        type: 'voxel_edit',
        vx: Math.floor(clampFinite(obj.vx, -100000, 100000, 0)),
        vy,
        vz: Math.floor(clampFinite(obj.vz, -100000, 100000, 0)),
        blockId: Math.floor(clampFinite(obj.blockId, 0, 511, 0)),
      };
    }
    case 'voxel_batch': {
      if (!Array.isArray(obj.deltas) || obj.deltas.length === 0 || obj.deltas.length > MP_MAX_VOXEL_BATCH) {
        return null;
      }
      const deltas: NetVoxelDelta[] = [];
      for (let i = 0; i < obj.deltas.length; i++) {
        const raw = obj.deltas[i];
        if (!raw || typeof raw !== 'object') return null;
        const r = raw as Record<string, unknown>;
        if (
          typeof r.vx !== 'number' || !Number.isFinite(r.vx) || !Number.isInteger(r.vx) ||
          typeof r.vy !== 'number' || !Number.isFinite(r.vy) || !Number.isInteger(r.vy) ||
          typeof r.vz !== 'number' || !Number.isFinite(r.vz) || !Number.isInteger(r.vz) ||
          typeof r.blockId !== 'number' || !Number.isFinite(r.blockId) || !Number.isInteger(r.blockId)
        ) {
          return null;
        }
        if (r.vx < -100000 || r.vx > 100000 || r.vz < -100000 || r.vz > 100000) return null;
        if (r.vy <= 1 || r.vy > 127) return null;
        if (r.blockId < 0 || r.blockId > 511) return null;
        deltas.push({ vx: r.vx, vy: r.vy, vz: r.vz, blockId: r.blockId });
      }
      return { type: 'voxel_batch', deltas };
    }
    case 'block_facing':
      return {
        type: 'block_facing',
        vx: Math.floor(clampFinite(obj.vx, -100000, 100000, 0)),
        vy: Math.floor(clampFinite(obj.vy, 0, 127, 0)),
        vz: Math.floor(clampFinite(obj.vz, -100000, 100000, 0)),
        yaw: clampFinite(obj.yaw, -Math.PI * 4, Math.PI * 4, 0),
      };
    case 'door_toggle':
      return {
        type: 'door_toggle',
        vx: Math.floor(clampFinite(obj.vx, -100000, 100000, 0)),
        vy: Math.floor(clampFinite(obj.vy, 0, 127, 0)),
        vz: Math.floor(clampFinite(obj.vz, -100000, 100000, 0)),
        open: Boolean(obj.open),
      };
    case 'container_open':
      if (typeof obj.containerId !== 'string' || !SAFE_ID_REGEX.test(obj.containerId)) return null;
      return { type: 'container_open', containerId: obj.containerId };
    case 'container_close':
      if (typeof obj.containerId !== 'string' || !SAFE_ID_REGEX.test(obj.containerId)) return null;
      return { type: 'container_close', containerId: obj.containerId };
    case 'container_transfer':
      if (
        typeof obj.containerId !== 'string' ||
        !SAFE_ID_REGEX.test(obj.containerId) ||
        typeof obj.requestId !== 'string' ||
        !SAFE_ID_REGEX.test(obj.requestId)
      ) {
        return null;
      }
      if (obj.nextSlot !== null && obj.nextSlot !== undefined) {
        const sanitized = sanitizeInventorySlotItem(obj.nextSlot);
        if (!sanitized) return null;
        return {
          type: 'container_transfer',
          containerId: obj.containerId,
          slotIndex: Math.floor(clampFinite(obj.slotIndex, 0, 63, 0)),
          nextSlot: sanitized,
          requestId: obj.requestId,
        };
      }
      return {
        type: 'container_transfer',
        containerId: obj.containerId,
        slotIndex: Math.floor(clampFinite(obj.slotIndex, 0, 63, 0)),
        nextSlot: null,
        requestId: obj.requestId,
      };
    case 'container_sync':
      if (typeof obj.containerId !== 'string' || !SAFE_ID_REGEX.test(obj.containerId) || !Array.isArray(obj.slots)) {
        return null;
      }
      return {
        type: 'container_sync',
        containerId: obj.containerId,
        slots: obj.slots.slice(0, 64).map((s) => sanitizeInventorySlotItem(s)),
      };
    case 'cooking_sync': {
      const station = sanitizeCookingStationState(obj.station);
      if (!station) return null;
      return { type: 'cooking_sync', station };
    }
    case 'loot_pickup':
      if (typeof obj.lootId !== 'string' || !SAFE_ID_REGEX.test(obj.lootId)) return null;
      return { type: 'loot_pickup', lootId: obj.lootId };
    case 'world_drop': {
      const d = obj.drop as Record<string, unknown> | undefined;
      if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
      if (typeof d.lootId !== 'string' || !SAFE_ID_REGEX.test(d.lootId)) return null;
      const wc = typeof d.weaponCode === 'string' ? d.weaponCode.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) : undefined;
      return {
        type: 'world_drop',
        drop: {
          lootId: d.lootId,
          kind: typeof d.kind === 'string' ? d.kind.replace(/[^a-z_]/g, '').slice(0, 20) || 'scrap' : 'scrap',
          x: clampFinite(d.x, -50000, 50000, 0),
          y: clampFinite(d.y, -20, 128, 24),
          z: clampFinite(d.z, -50000, 50000, 0),
          yaw: clampFinite(d.yaw, -Math.PI * 4, Math.PI * 4, 0),
          label: typeof d.label === 'string' ? d.label.replace(/[^\x20-\x7E]/g, '').slice(0, 64) : 'Item',
          weaponCode: wc,
          attachmentId: typeof d.attachmentId === 'string' ? d.attachmentId.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) : undefined,
          attachments: sanitizeNetWeaponAttachments(d.attachments, wc),
          cookwareId: typeof d.cookwareId === 'string' ? d.cookwareId.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24) : undefined,
          expansionItemId: typeof d.expansionItemId === 'string' ? d.expansionItemId.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 64) : undefined,
          ammoAmount: typeof d.ammoAmount === 'number' ? Math.floor(clampFinite(d.ammoAmount, 1, 200, 1)) : undefined,
        },
      };
    }
    case 'death_pack_spawn': {
      const d = obj.pack as Record<string, unknown> | undefined;
      if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
      if (typeof d.lootId !== 'string' || !SAFE_ID_REGEX.test(d.lootId)) return null;
      return {
        type: 'death_pack_spawn',
        pack: {
          lootId: d.lootId,
          kind: typeof d.kind === 'string' ? d.kind.replace(/[^a-z_]/g, '').slice(0, 20) || 'death_pack' : 'death_pack',
          x: clampFinite(d.x, -50000, 50000, 0),
          y: clampFinite(d.y, -20, 128, 24),
          z: clampFinite(d.z, -50000, 50000, 0),
          yaw: clampFinite(d.yaw, -Math.PI * 4, Math.PI * 4, 0),
          label: typeof d.label === 'string' ? d.label.replace(/[^\x20-\x7E]/g, '').slice(0, 64) : 'Death Pack',
        },
      };
    }
    case 'projectile_fire': {
      const p = obj.proj as Record<string, unknown> | undefined;
      if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
      const dx = clampFinite(p.dx, -2, 2, 0);
      const dy = clampFinite(p.dy, -2, 2, 0);
      const dz = clampFinite(p.dz, -2, 2, 1);
      const dLen = Math.hypot(dx, dy, dz) || 1;
      const weaponCode = typeof p.weaponCode === 'string' ? p.weaponCode.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) : 'wpn_9mm_pistol';
      return {
        type: 'projectile_fire',
        proj: {
          ownerId: '',
          x: clampFinite(p.x, -50000, 50000, 0),
          y: clampFinite(p.y, -20, 128, 24),
          z: clampFinite(p.z, -50000, 50000, 0),
          dx: dx / dLen,
          dy: dy / dLen,
          dz: dz / dLen,
          weaponCode,
          suppressed: Boolean(p.suppressed),
          speedMs: typeof p.speedMs === 'number' ? clampFinite(p.speedMs, 40, 1200, 450) : undefined,
          attachments: sanitizeNetWeaponAttachments(p.attachments, weaponCode),
        },
      };
    }
    case 'player_hit': {
      if (typeof obj.targetId !== 'string' || !SAFE_ID_REGEX.test(obj.targetId)) return null;
      const zRaw = typeof obj.zone === 'string' ? obj.zone : 'thorax';
      return {
        type: 'player_hit',
        targetId: obj.targetId,
        damage: clampFinite(obj.damage, 0, 100, 0),
        zone: VALID_HIT_ZONES.has(zRaw) ? zRaw : 'thorax',
      };
    }
    case 'ai_damage':
      if (obj.kind !== 'infected' && obj.kind !== 'raider' && obj.kind !== 'wildlife') return null;
      return {
        type: 'ai_damage',
        kind: obj.kind,
        id: Math.floor(clampFinite(obj.id, 0, 1e9, 0)),
        damage: clampFinite(obj.damage, 0, 350, 0),
      };
    case 'explosion':
      return {
        type: 'explosion',
        x: clampFinite(obj.x, -50000, 50000, 0),
        y: clampFinite(obj.y, -20, 128, 24),
        z: clampFinite(obj.z, -50000, 50000, 0),
        radiusM: clampFinite(obj.radiusM, 1, 10, 4),
      };
    case 'car_alarm': {
      if (typeof obj.propId !== 'string' || !SAFE_ID_REGEX.test(obj.propId)) return null;
      return {
        type: 'car_alarm',
        propId: obj.propId.slice(0, 64),
        x: clampFinite(obj.x, -50000, 50000, 0),
        y: clampFinite(obj.y, -20, 128, 24),
        z: clampFinite(obj.z, -50000, 50000, 0),
        remaining: clampFinite(obj.remaining, 2, 30, 18),
      };
    }
    case 'town_event': {
      if (typeof obj.townName !== 'string') return null;
      const townName = obj.townName.replace(/[^\x20-\x7E]/g, '').trim().slice(0, 48);
      if (!townName) return null;
      const status =
        obj.status === 'started' || obj.status === 'victory' || obj.status === 'failed'
          ? obj.status
          : null;
      const threatKind =
        obj.threatKind === 'zombies' || obj.threatKind === 'raiders' || obj.threatKind === 'mixed'
          ? obj.threatKind
          : null;
      if (!status || !threatKind) return null;
      return {
        type: 'town_event',
        townName,
        status,
        threatKind,
        repDelta: typeof obj.repDelta === 'number' ? Math.round(clampFinite(obj.repDelta, -100, 150, 0)) : undefined,
        scripDelta: typeof obj.scripDelta === 'number' ? Math.round(clampFinite(obj.scripDelta, 0, 500, 0)) : undefined,
      };
    }
    case 'bike_sync': {
      if (typeof obj.id !== 'number' || !Number.isFinite(obj.id) || obj.id < 1 || obj.id > 99999) return null;
      const id = Math.floor(obj.id);
      const kind =
        obj.kind === 'moped' ? 'moped' : obj.kind === 'bicycle' ? 'bicycle' : obj.kind === 'kayak' ? 'kayak' : null;
      if (!kind) return null;
      return {
        type: 'bike_sync',
        id,
        kind,
        x: clampFinite(obj.x, -50000, 50000, 0),
        y: clampFinite(obj.y, -20, 160, 24),
        z: clampFinite(obj.z, -50000, 50000, 0),
        yaw: clampFinite(obj.yaw, -100, 100, 0),
        speed: clampFinite(obj.speed, -6, 16, 0),
        leanRoll: clampFinite(obj.leanRoll, -0.9, 0.9, 0),
        steerInput: clampFinite(obj.steerInput, -1, 1, 0),
        mounted: Boolean(obj.mounted),
        passengerMounted: Boolean(obj.passengerMounted),
        hasCrate: Boolean(obj.hasCrate),
        lightOn: typeof obj.lightOn === 'boolean' ? obj.lightOn : undefined,
      };
    }
    case 'sleep_set':
      return { type: 'sleep_set', sleeping: Boolean(obj.sleeping) };
    case 'set_respawn_bed': {
      const bedId = typeof obj.bedId === 'string' && SAFE_ID_REGEX.test(obj.bedId) ? obj.bedId : '';
      if (!bedId) return null;
      const label = (sanitizeChatText(obj.label) || 'Bed').slice(0, 48);
      return {
        type: 'set_respawn_bed',
        bedId,
        label,
        x: clampFinite(obj.x, -5000, 5000, 0),
        y: clampFinite(obj.y, -20, 260, 10),
        z: clampFinite(obj.z, -5000, 5000, 0),
        yaw: clampFinite(obj.yaw, -Math.PI * 4, Math.PI * 4, 0),
      };
    }
    case 'clear_respawn_bed':
      return { type: 'clear_respawn_bed' };
    case 'respawn':
      return { type: 'respawn' };
    case 'chat': {
      const text = sanitizeChatText(obj.text);
      if (!text) return null;
      return { type: 'chat', text };
    }
    case 'admin_cmd': {
      if (typeof obj.cmd !== 'string' || !VALID_ADMIN_CMDS.has(obj.cmd)) return null;
      const targetId = typeof obj.targetId === 'string' && SAFE_ID_REGEX.test(obj.targetId) ? obj.targetId : undefined;
      return {
        type: 'admin_cmd',
        cmd: obj.cmd as 'set_time' | 'set_weather' | 'set_godmode' | 'set_invisible' | 'set_playmode' | 'heal_player' | 'clear_inv' | 'tp_to_player' | 'tp_player_to_me',
        hours: typeof obj.hours === 'number' && Number.isFinite(obj.hours) ? ((obj.hours % 24) + 24) % 24 : undefined,
        weather: typeof obj.weather === 'string' && VALID_ADMIN_WEATHERS.has(obj.weather as WeatherPreset) ? (obj.weather as WeatherPreset) : undefined,
        targetId,
        enabled: typeof obj.enabled === 'boolean' ? obj.enabled : undefined,
        playMode: obj.playMode === 'creative' || obj.playMode === 'survival' ? obj.playMode : undefined,
      };
    }
    case 'team_create': {
      const team = sanitizeCustomTeam(obj.team);
      if (!team) return null;
      return { type: 'team_create', team };
    }
    case 'team_join': {
      if (obj.teamId === null || obj.teamId === '') {
        return { type: 'team_join', teamId: null };
      }
      if (typeof obj.teamId !== 'string' || !SAFE_ID_REGEX.test(obj.teamId)) return null;
      return { type: 'team_join', teamId: obj.teamId };
    }
    case 'flag_claim': {
      if (typeof obj.teamId !== 'string' || !SAFE_ID_REGEX.test(obj.teamId)) return null;
      const teamName = (sanitizeChatText(obj.teamName) || 'Team').slice(0, 24);
      const primaryHex =
        typeof obj.primaryHex === 'number' && Number.isFinite(obj.primaryHex)
          ? obj.primaryHex & 0xffffff
          : 0xc85c28;
      return {
        type: 'flag_claim',
        q: Math.floor(clampFinite(obj.q, -10000, 10000, 0)),
        r: Math.floor(clampFinite(obj.r, -10000, 10000, 0)),
        x: clampFinite(obj.x, -50000, 50000, 0),
        y: clampFinite(obj.y, -20, 260, 10),
        z: clampFinite(obj.z, -50000, 50000, 0),
        teamId: obj.teamId,
        teamName,
        primaryHex,
        emblemPixels: Array.isArray(obj.emblemPixels) && obj.emblemPixels.length === 256
          ? obj.emblemPixels.map((px) => (typeof px === 'string' && /^#[0-9a-fA-F]{6}$/.test(px) ? px.toLowerCase() : ''))
          : undefined,
      };
    }
    case 'player_died': {
      const cause = typeof obj.cause === 'string' ? obj.cause.replace(/[^a-zA-Z0-9_ -]/g, '').slice(0, 32) : 'unknown';
      const detail = typeof obj.detail === 'string' ? sanitizeChatText(obj.detail).slice(0, 48) : undefined;
      const deathImpulseX = typeof obj.deathImpulseX === 'number' && Number.isFinite(obj.deathImpulseX)
        ? Math.max(-14, Math.min(14, round2(obj.deathImpulseX)))
        : undefined;
      const deathImpulseZ = typeof obj.deathImpulseZ === 'number' && Number.isFinite(obj.deathImpulseZ)
        ? Math.max(-14, Math.min(14, round2(obj.deathImpulseZ)))
        : undefined;
      const deathZone = typeof obj.deathZone === 'string'
        ? obj.deathZone.replace(/[^a-zA-Z]/g, '').slice(0, 16)
        : undefined;
      let severedLimbs: { head?: boolean; leftArm?: boolean; rightArm?: boolean; leftLeg?: boolean; rightLeg?: boolean } | undefined;
      if (obj.severedLimbs && typeof obj.severedLimbs === 'object') {
        const sl = obj.severedLimbs as Record<string, unknown>;
        const out: { head?: boolean; leftArm?: boolean; rightArm?: boolean; leftLeg?: boolean; rightLeg?: boolean } = {};
        if (sl.head) out.head = true;
        if (sl.leftArm) out.leftArm = true;
        if (sl.rightArm) out.rightArm = true;
        if (sl.leftLeg) out.leftLeg = true;
        if (sl.rightLeg) out.rightLeg = true;
        if (hasOwnEntries(out as Record<string, unknown>)) severedLimbs = out;
      }
      return {
        type: 'player_died',
        cause: cause || 'unknown',
        detail,
        ...(deathImpulseX !== undefined ? { deathImpulseX } : {}),
        ...(deathImpulseZ !== undefined ? { deathImpulseZ } : {}),
        ...(deathZone ? { deathZone } : {}),
        ...(severedLimbs ? { severedLimbs } : {}),
      };
    }
    default:
      return null;
  }
}

export function quantizePlayerState(p: NetPlayerState): NetPlayerState {
  return {
    id: p.id,
    name: p.name,
    outfitHex: p.outfitHex,
    ...(p.appearance ? { appearance: p.appearance } : {}),
    ...(p.team ? { team: p.team } : {}),
    ...(p.customTeamId ? { customTeamId: p.customTeamId } : {}),
    x: round2(p.x),
    y: round2(p.y),
    z: round2(p.z),
    vx: round2(p.vx),
    vy: round2(p.vy),
    vz: round2(p.vz),
    yaw: round3(p.yaw),
    pitch: round3(p.pitch),
    stance: p.stance,
    anim: p.anim,
    heldItem: p.heldItem,
    ...(p.attachments && hasOwnEntries(p.attachments as Record<string, unknown>) ? { attachments: p.attachments } : {}),
    ...(p.lightOn ? { lightOn: true } : {}),
    ...(p.nvgOn ? { nvgOn: true } : {}),
    hp: Math.round(p.hp),
    alive: p.alive,
    sleeping: p.sleeping,
    playMode: p.playMode,
    ...(p.gear ? { gear: p.gear } : {}),
    lastSeq: p.lastSeq,
    pingMs: Math.round(p.pingMs),
    ...(p.godMode ? { godMode: true } : {}),
    ...(p.invisible ? { invisible: true } : {}),
    ...(p.lean ? { lean: round2(p.lean) } : {}),
    ...(p.vehicle && p.vehicle !== 'none' ? { vehicle: p.vehicle } : {}),
    ...(p.vehicleSeat ? { vehicleSeat: p.vehicleSeat } : {}),
    ...(p.vehicleLean ? { vehicleLean: round2(p.vehicleLean) } : {}),
    ...(p.pedalPhase ? { pedalPhase: round2(p.pedalPhase) } : {}),
    ...(p.bodyYaw !== undefined ? { bodyYaw: round3(p.bodyYaw) } : {}),
    ...(p.headYaw ? { headYaw: round3(p.headYaw) } : {}),
    ...(p.reloading ? { reloading: true } : {}),
    ...(p.reloadPhase ? { reloadPhase: round2(p.reloadPhase) } : {}),
    ...(p.swingPhase ? { swingPhase: round2(p.swingPhase) } : {}),
    ...(p.shovePhase ? { shovePhase: round2(p.shovePhase) } : {}),
    ...(p.eatPhase ? { eatPhase: round2(p.eatPhase) } : {}),
    ...(p.landing ? { landing: true } : {}),
    ...(p.hitTwitch ? { hitTwitch: round2(p.hitTwitch) } : {}),
    ...(p.sprinting ? { sprinting: true } : {}),
    ...(p.isSwimming ? { isSwimming: true } : {}),
    ...(p.onLadder ? { onLadder: true } : {}),
    ...(p.aiming ? { aiming: true } : {}),
    ...(p.shooting ? { shooting: true } : {}),
    ...(p.parachute ? { parachute: true } : {}),
    ...(p.creativeFlying ? { creativeFlying: true } : {}),
    ...(p.paddlePhase ? { paddlePhase: round2(p.paddlePhase) } : {}),
    ...(p.steerInput ? { steerInput: round2(p.steerInput) } : {}),
    ...(p.isBlocking ? { isBlocking: true } : {}),
    ...(p.deathImpulseX !== undefined ? { deathImpulseX: round2(p.deathImpulseX) } : {}),
    ...(p.deathImpulseZ !== undefined ? { deathImpulseZ: round2(p.deathImpulseZ) } : {}),
    ...(p.deathZone ? { deathZone: p.deathZone } : {}),
    ...(p.severedLimbs && hasOwnEntries(p.severedLimbs as Record<string, unknown>) ? { severedLimbs: p.severedLimbs } : {}),
  };
}
