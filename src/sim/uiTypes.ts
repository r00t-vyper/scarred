/**
 * Shared UI Snapshot, Settings, Hotbar, Loot, Map & Dialogue Types
 * Keeps React UI components and the Three.js GameEngine cleanly decoupled with zero circular imports.
 */

import { CharacterBiometrics } from './character';
import { WorkstationKind, ResourcePouch } from './crafting';
import { AggregatedGearStats, EquippedGearLoadout } from './gearRegistry';
import { InventorySlotItem } from './inventory';
import { FrontierQuest } from './npcs';
import { EquipablesState, MoonPhaseInfo, SkillsState } from './progression';
import { BiomeId, WeatherPreset, WorldPoiMetadata } from './worldGen';
import { MeleeWeaponId, ScopeType } from './catalog';
import type { ControllerSettings, InputDeviceMode } from '../engine/controllerInput';
import type { KeybindMap } from './keybindings';

export type { ControllerSettings, InputDeviceMode, KeybindMap };

export interface ChatLogEntry {
  id: number;
  kind: 'world' | 'chat';
  sender?: string;
  text: string;
  timestampMs: number;
}

export type GameMode = 'title' | 'playing' | 'paused' | 'dead';
export type PlayMode = 'survival' | 'creative';
export type DifficultyMode = 'scavenger' | 'frontier' | 'hardcore';
export type LootDifficultyMode = 'scarce' | 'balanced' | 'plentiful' | 'hardcore';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export interface LoadingProgress {
  stage: string;
  detail: string;
  progress: number; // 0..100
  done: boolean;
}

export interface PerfStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  chunkRebuilds: number;
  dirtyChunks: number;
  loadedChunks: number;
  activeLights: number;
  preset: GraphicsPreset;
  pingMs?: number;
}

export type ColorLutPreset =
  | 'default'
  | 'green_wasteland'
  | 'amber_desert'
  | 'savanna_ochre'
  | 'cold_east'
  | 'crimson_rust'
  | 'sepia_brown'
  | 'teal_cyan'
  | 'olive_moss'
  | 'violet_dusk'
  | 'cobalt_blue'
  | 'gold_sand'
  | 'charcoal_ash'
  | 'emerald_deep'
  | 'copper_warm';

export interface ColorLutOption {
  id: ColorLutPreset;
  label: string;
  swatch: string;
  cssFilter: string;
  tintColor: string;
  tintOpacity: number;
  tintBlend: 'soft-light' | 'multiply' | 'color';
  matrixValues?: string;
}

export const COLOR_LUT_OPTIONS: ColorLutOption[] = [
  {
    id: 'default',
    label: 'Default',
    swatch: '#9c9284',
    cssFilter: '',
    tintColor: 'transparent',
    tintOpacity: 0,
    tintBlend: 'soft-light',
  },
  {
    id: 'green_wasteland',
    label: 'Green',
    swatch: '#6f8748',
    cssFilter: 'saturate(0.92) contrast(1.03)',
    tintColor: '#6f8748',
    tintOpacity: 0.07,
    tintBlend: 'soft-light',
    matrixValues: '0.92 0.05 0.02 0 0  0.03 0.98 0.02 0 0.004  0.01 0.04 0.89 0 0  0 0 0 1 0',
  },
  {
    id: 'amber_desert',
    label: 'Amber',
    swatch: '#c98842',
    cssFilter: 'saturate(0.96) contrast(1.03) sepia(0.08)',
    tintColor: '#c98842',
    tintOpacity: 0.06,
    tintBlend: 'soft-light',
    matrixValues: '1.03 0.03 0.01 0 0.006  0.02 0.97 0.01 0 0  0.00 0.02 0.90 0 0  0 0 0 1 0',
  },
  {
    id: 'savanna_ochre',
    label: 'Ochre',
    swatch: '#b5934a',
    cssFilter: 'saturate(0.94) contrast(1.04) sepia(0.06)',
    tintColor: '#b5934a',
    tintOpacity: 0.06,
    tintBlend: 'soft-light',
    matrixValues: '1.02 0.05 0.00 0 0.004  0.03 0.96 0.01 0 0  0.01 0.02 0.88 0 0  0 0 0 1 0',
  },
  {
    id: 'cold_east',
    label: 'Slate',
    swatch: '#5c7270',
    cssFilter: 'saturate(0.86) contrast(1.03)',
    tintColor: '#5c7270',
    tintOpacity: 0.07,
    tintBlend: 'soft-light',
    matrixValues: '0.94 0.02 0.03 0 0  0.02 0.96 0.03 0 0  0.02 0.04 0.98 0 0.004  0 0 0 1 0',
  },
  {
    id: 'crimson_rust',
    label: 'Crimson',
    swatch: '#9e3e36',
    cssFilter: 'saturate(0.95) contrast(1.04)',
    tintColor: '#8c2d27',
    tintOpacity: 0.06,
    tintBlend: 'soft-light',
    matrixValues: '1.03 0.03 0.01 0 0.005  0.01 0.93 0.01 0 0  0.01 0.01 0.91 0 0  0 0 0 1 0',
  },
  {
    id: 'sepia_brown',
    label: 'Sepia',
    swatch: '#8c6d4d',
    cssFilter: 'sepia(0.18) contrast(1.03)',
    tintColor: '#785a3a',
    tintOpacity: 0.05,
    tintBlend: 'soft-light',
    matrixValues: '0.99 0.05 0.01 0 0.004  0.03 0.95 0.01 0 0  0.01 0.02 0.88 0 0  0 0 0 1 0',
  },
  {
    id: 'teal_cyan',
    label: 'Teal',
    swatch: '#427f85',
    cssFilter: 'saturate(0.93) contrast(1.03)',
    tintColor: '#36757d',
    tintOpacity: 0.07,
    tintBlend: 'soft-light',
    matrixValues: '0.91 0.03 0.03 0 0  0.02 0.99 0.04 0 0  0.01 0.05 1.02 0 0.004  0 0 0 1 0',
  },
  {
    id: 'olive_moss',
    label: 'Olive',
    swatch: '#6b7042',
    cssFilter: 'saturate(0.90) contrast(1.03)',
    tintColor: '#5c6134',
    tintOpacity: 0.06,
    tintBlend: 'soft-light',
    matrixValues: '0.97 0.04 0.01 0 0  0.04 0.97 0.01 0 0  0.01 0.02 0.87 0 0  0 0 0 1 0',
  },
  {
    id: 'violet_dusk',
    label: 'Violet',
    swatch: '#6f5980',
    cssFilter: 'saturate(0.92) contrast(1.03)',
    tintColor: '#5d4670',
    tintOpacity: 0.07,
    tintBlend: 'soft-light',
    matrixValues: '0.98 0.01 0.05 0 0.003  0.01 0.93 0.03 0 0  0.04 0.02 1.01 0 0.004  0 0 0 1 0',
  },
  {
    id: 'cobalt_blue',
    label: 'Blue',
    swatch: '#466a94',
    cssFilter: 'saturate(0.91) contrast(1.03)',
    tintColor: '#3b5d87',
    tintOpacity: 0.07,
    tintBlend: 'soft-light',
    matrixValues: '0.91 0.02 0.04 0 0  0.01 0.95 0.04 0 0  0.02 0.03 1.04 0 0.006  0 0 0 1 0',
  },
  {
    id: 'gold_sand',
    label: 'Gold',
    swatch: '#c4a652',
    cssFilter: 'saturate(0.97) contrast(1.03)',
    tintColor: '#bda048',
    tintOpacity: 0.06,
    tintBlend: 'soft-light',
    matrixValues: '1.03 0.04 0.00 0 0.004  0.03 1.00 0.00 0 0.003  0.00 0.01 0.89 0 0  0 0 0 1 0',
  },
  {
    id: 'charcoal_ash',
    label: 'Charcoal',
    swatch: '#575552',
    cssFilter: 'saturate(0.68) contrast(1.06)',
    tintColor: '#2e2c2a',
    tintOpacity: 0.07,
    tintBlend: 'multiply',
    matrixValues: '0.90 0.06 0.04 0 0  0.06 0.90 0.04 0 0  0.06 0.06 0.88 0 0  0 0 0 1 0',
  },
  {
    id: 'emerald_deep',
    label: 'Emerald',
    swatch: '#3a7a5c',
    cssFilter: 'saturate(0.94) contrast(1.03)',
    tintColor: '#2d6b4d',
    tintOpacity: 0.06,
    tintBlend: 'soft-light',
    matrixValues: '0.90 0.04 0.01 0 0  0.03 1.01 0.02 0 0.003  0.01 0.04 0.93 0 0  0 0 0 1 0',
  },
  {
    id: 'copper_warm',
    label: 'Copper',
    swatch: '#b86c40',
    cssFilter: 'saturate(0.96) contrast(1.03)',
    tintColor: '#a85a32',
    tintOpacity: 0.06,
    tintBlend: 'soft-light',
    matrixValues: '1.04 0.03 0.01 0 0.004  0.02 0.94 0.01 0 0  0.01 0.01 0.89 0 0  0 0 0 1 0',
  },
];

export function getColorLutOption(preset?: ColorLutPreset): ColorLutOption {
  return COLOR_LUT_OPTIONS.find((opt) => opt.id === preset) ?? COLOR_LUT_OPTIONS[0];
}

export type DisplayResolutionPreset =
  | 'native'
  | '1280x720'
  | '1600x900'
  | '1920x1080'
  | '2560x1440'
  | '3840x2160';

export type FrameLimitOption = 0 | 30 | 60 | 90 | 120 | 144 | 165 | 240;

export type NvidiaReflexMode = 'off' | 'on' | 'boost';

export type GraphicsBackendApi = 'auto' | 'vulkan' | 'dx11' | 'opengl';

export type AntiAliasingMode = 'off' | 'msaa' | 'fxaa' | 'supersample';

export type TextureFilteringMode =
  | 'nearest'
  | 'bilinear'
  | 'trilinear'
  | 'aniso2'
  | 'aniso4'
  | 'aniso8'
  | 'aniso16';

export type ShadowQuality = 'off' | 'low' | 'medium' | 'high' | 'ultra';

export type ReflectionQuality = 'off' | 'low' | 'medium' | 'high';

export type CloudQualitySetting = 'off' | 'flat' | 'low' | 'medium' | 'high';

export type LeafQuality = 'low' | 'medium' | 'high' | 'ultra';

export type UpscalerMode = 'off' | 'fsr' | 'dlss';

export type UpscalerQuality =
  | 'ultra_perf'
  | 'performance'
  | 'balanced'
  | 'quality'
  | 'native_aa';

export type FrameGenMode = 'off' | '2x' | '3x';

export type DlssMultiFrameGenMode = 'off' | '2x' | '3x' | '4x';

export interface RuntimeGraphicsInfo {
  rendererName: string;
  detectedBackend: GraphicsBackendApi;
  bufferWidth: number;
  bufferHeight: number;
  displayWidth: number;
  displayHeight: number;
  pixelRatio: number;
  isElectron: boolean;
  isSoftwareGl: boolean;
  restartRequired: boolean;
  restartReasons: string[];
  activeLatencyMode: NvidiaReflexMode;
  recommendedLaunchFlags: string[];
  dlssSupported: boolean;
  dlssReason: string;
  dlss4RtxSeries?: 0 | 20 | 30 | 40 | 50;
  dlss4MfgSupported?: boolean;
  dlss4MaxMfgFactor?: 1 | 2 | 4;
  fsr3NativeDllPresent?: boolean;
  fsr3ShadersPresent?: boolean;
  dlss4NativeDllPresent?: boolean;
  dlss4FrameGenDllPresent?: boolean;
  dlss4RayReconDllPresent?: boolean;
  dlss4InterposerPresent?: boolean;
  activeFrameGenMode?: FrameGenMode;
  upscalerInputWidth?: number;
  upscalerInputHeight?: number;
}

export interface GameSettings {
  // Display
  fullscreen: boolean;
  resolutionPreset: DisplayResolutionPreset;
  resolutionScale: number; // 0.5..1.5
  vsyncEnabled: boolean;
  frameLimitFps: FrameLimitOption; // 0 = uncapped
  nvidiaReflex: NvidiaReflexMode;
  graphicsBackend: GraphicsBackendApi;

  // Graphics
  fov: number; // 65..105
  renderDistanceChunks: number; // 4..10 active LOD0 chunks (LOD rings radiate beyond!)
  graphicsPreset: GraphicsPreset;
  shadowsEnabled: boolean;
  shadowQuality: ShadowQuality;
  antiAliasing?: boolean; // legacy alias kept for backwards compatibility
  antiAliasingMode: AntiAliasingMode;
  textureFiltering: TextureFilteringMode;
  reflectionQuality: ReflectionQuality;
  cloudQuality: CloudQualitySetting;
  leafQuality: LeafQuality;
  upscalerMode: UpscalerMode;
  upscalerQuality: UpscalerQuality;
  upscalerSharpness: number; // 0..1
  fsrFrameGen: boolean; // legacy boolean synced with fsrFrameGenMode !== 'off'
  fsrFrameGenMode: FrameGenMode; // 'off' | '2x' | '3x'
  dlssMultiFrameGen: DlssMultiFrameGenMode; // 'off' | '2x' | '3x' | '4x'
  normalDofEnabled: boolean;
  colorLut?: ColorLutPreset;

  // Gameplay / HUD
  hudScale: number; // 0.8..1.25
  hudElementScale: number; // 0.5..1.0
  hudOpacity: number; // 0.35..1.0
  autoHideVitals: boolean;
  showWorldMessages?: boolean; // Show automated world/combat feed in left-side chat box

  // Controls
  mouseSensitivity: number; // 0.35..2.4
  controllerSettings?: ControllerSettings;
  keybindings?: Partial<KeybindMap>;

  // Audio
  masterVolume: number; // 0..1
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  // Display
  fullscreen: false,
  resolutionPreset: 'native',
  resolutionScale: 1.0,
  vsyncEnabled: true,
  frameLimitFps: 0,
  nvidiaReflex: 'on',
  graphicsBackend: 'auto',

  // Graphics
  fov: 76,
  renderDistanceChunks: 6,
  graphicsPreset: 'high',
  shadowsEnabled: true,
  shadowQuality: 'high',
  antiAliasing: true,
  antiAliasingMode: 'msaa',
  textureFiltering: 'aniso8',
  reflectionQuality: 'medium',
  cloudQuality: 'high',
  leafQuality: 'high',
  upscalerMode: 'off',
  upscalerQuality: 'quality',
  upscalerSharpness: 0.65,
  fsrFrameGen: false,
  fsrFrameGenMode: 'off',
  dlssMultiFrameGen: 'off',
  normalDofEnabled: true,
  colorLut: 'default',

  // Gameplay / HUD
  hudScale: 1.0,
  hudElementScale: 1.0,
  hudOpacity: 0.92,
  autoHideVitals: true,
  showWorldMessages: true,

  // Controls
  mouseSensitivity: 1.0,

  // Audio
  masterVolume: 0.88,
};

export interface HotbarWheelItem {
  id: string;
  label: string;
  shortLabel: string;
  kind: 'empty_hand' | 'melee' | 'weapon' | 'block' | 'medkit';
  weaponCode?: string;
  meleeId?: MeleeWeaponId;
  blockId?: number;
  wytexTileId?: number;
  expansionItemId?: string;
  effectKind?: string;
  cookwareId?: string;
  count?: number;
  durability?: number;
  maxDurability?: number;
  accentColor: string;
}

export interface OpenLootTarget {
  targetId: string;
  kind: 'container' | 'corpse';
  title: string;
  subtitle: string;
  slots: Array<InventorySlotItem | null>;
}

export interface MapPoiEntry {
  id: string;
  name: string;
  role: string;
  kind: WorldPoiMetadata['kind'];
  x: number;
  z: number;
  discovered: boolean;
  tagged?: boolean;
  canFastTravel: boolean;
}

export interface MapWaypoint {
  x: number;
  z: number;
  label: string;
}

export interface WorldMapSnapshot {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  discoveredCells: string[]; // "cx,cz" in 16m map cells
  pois: MapPoiEntry[];
  npcs: Array<{ id: string; name: string; role: string; x: number; z: number; hasQuest: boolean }>;
  eventPings?: Array<{ id: number; kind: 'airdrop' | 'raider_ambush' | 'airdrop_raiders' | 'distress_cache'; x: number; z: number; label: string }>;
  waypoint: MapWaypoint | null;
}

export interface NpcDialogueState {
  npcId: string;
  npcName: string;
  npcRole: string;
  text: string;
  quests: FrontierQuest[];
  townReputation?: number;
  repTierLabel?: string;
  repDiscountPct?: number;
  repTierColor?: string;
  shopOffers?: import('./shopkeeper').ResolvedShopOfferView[];
}

export interface DirectionalDetectionArc {
  id: number;
  bearingRad: number; // relative to player forward (0 = ahead, +PI/2 = right, -PI/2 = left, PI = behind)
  intensity: number; // 0..1 detection fill
  alerted: boolean;
}

export interface RaiderChatterSubtitle {
  id: string;
  speaker: string;
  text: string;
  distanceM: number;
  bearingDeg: number; // relative to player look
  alpha: number; // 0..1 fade
  tone?: 'raider' | 'npc';
}

export interface AttackIndicator {
  id: number;
  bearingDeg: number; // clockwise relative to player forward (0 = ahead, +90 = right, -90 = left, 180 = behind)
  alpha: number; // 0..1 fade
  isNearMiss: boolean; // pale amber for bullet whiz near-miss, red-amber for hit
}

export interface HudSnapshot {
  mode: GameMode;
  playMode: PlayMode;
  difficulty: DifficultyMode;
  combatDifficulty?: DifficultyMode; // clientside combat tuning
  lootDifficulty?: LootDifficultyMode; // serverside loot scarcity tuning
  fps: number;
  pointerLocked: boolean;
  isFullscreen: boolean;
  bio: CharacterBiometrics;
  skills: SkillsState;
  equipables: EquipablesState;
  equippedGear: EquippedGearLoadout;
  gearStats: AggregatedGearStats;
  playerOutfitHex: number;
  moonPhase: MoonPhaseInfo;
  inventorySlots: Array<InventorySlotItem | null>;
  inventoryCapacity: number;
  inventoryUsed: number;
  hotbar: HotbarWheelItem[];
  activeHotbarIndex: number;
  weaponCode: string;
  weaponName: string;
  activeMeleeId: MeleeWeaponId;
  scopeType: ScopeType;
  scopeVisual?: 'none' | 'red_dot' | 'holo' | 'prism_2x' | 'acog_4x' | 'sniper_8x' | 'nv_ranger';
  activeAttachments?: Record<string, string>;
  hasRangefinder?: boolean;
  rangefinderDistM?: number | null;
  hasNightVision?: boolean;
  hasWeaponLight?: boolean;
  weaponLightOn?: boolean;
  swayFactor?: number;
  ammoInMag: number;
  magCapacity: number;
  ammoReserve: number;
  reloadProgress: number; // 0..1 when reloading
  bowDrawPct: number; // 0..1 when drawing bow
  chargeCleavePct: number; // 0..1 when charging melee cleave
  isAiming: boolean;
  accuracyBloomPx: number; // live crosshair spread pixels (~2s post-sprint settle)
  miningProgress: number; // 0..1 Terraria progressive block break bar
  miningBlockName: string | null;
  searchProgress: number; // 0..1 7DTD-style timed container/vehicle search wait bar
  searchLabel: string | null;
  creativeFlying: boolean;
  creativeNoclip: boolean;
  buildMode: boolean;
  selectedBlockId: number;
  selectedBlockName: string;
  selectedBlockTileId: number;
  holdingGeiger: boolean;
  dosimeterActive?: boolean;
  compassAssistActive?: boolean;
  activeTrinkets?: Array<{ id: string; shortTag: string; name: string; color: string; summary: string }>;
  radiationRateMsvH: number;
  weatherPreset: WeatherPreset;
  weatherLabel: string;
  timeOfDayStr: string;
  dayCount: number;
  ambientTempC: number;
  windSpeedMs: number;
  biomeId: BiomeId;
  biomeLabel: string;
  nearestPoi: string;
  compassDeg: number;
  waypointBearingDeg: number | null;
  waypointDistM: number | null;
  raiderDetection: number; // 0..1 stealth meter when spotted by raiders
  raiderAlerted: boolean;
  detectionArcs: DirectionalDetectionArc[];
  attackIndicators: AttackIndicator[];
  chatterLines: RaiderChatterSubtitle[];
  inCave: boolean;
  sleepFadeAlpha: number;
  onBicycle: boolean;
  infectedAlive: number;
  infectedEliminated: number;
  raidersAlive: number;
  wildlifeAlive: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerInWater: boolean;
  isUnderwater: boolean;
  oxygenPct: number;
  onLadder: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  stealthLevel: number; // 0 hidden .. 1 exposed
  stealthLabel: string;
  psilocybinActive: boolean;
  psilocybinSec: number;
  hempCalmSec: number;
  painkillerSec: number;
  cbdHealSec: number;
  foodPoisoning?: number;
  infection?: number;
  hotMealBuffSec?: number;
  nearCraftingBench: WorkstationKind | null;
  preferredDrawerTab?: 'equipment' | 'skills' | 'crafting' | 'medical';
  pouch: ResourcePouch;
  hitMarkerTimer: number;
  hitMarkerKind?: 'hit' | 'kill' | 'headshot' | 'armor';
  damageFlashTimer: number;
  shotVignetteTimer?: number;
  shotVignetteIntensity?: number;
  interactPrompt: string | null; // STRICT crosshair-only prompt
  activeBanner: string | null;
  feedLog: string[];
  chatLog?: ChatLogEntry[];
  activeInputMode?: InputDeviceMode;
  controllerConnected?: boolean;
  leanSide?: -1 | 0 | 1;
  activeQuestsCount: number;
  quests: FrontierQuest[];
  openLootTarget: OpenLootTarget | null;
  activeNpcDialogue: NpcDialogueState | null;
  worldMap: WorldMapSnapshot;
  characterName: string;
  worldName: string;
  worldSeed: number;
  hudMinimalF1: boolean;
  compassTeammates: Array<{ id: string; name: string; colorCss: string; bearingDeg: number; distM: number }>;
  mpConnected?: boolean;
  mpPingMs?: number;
  mpPlayerCount?: number;
  mpJoinAddress?: string;
  mpSleepStatus?: { sleeping: number; total: number } | null;
  activeCookingStationKey?: string | null;
  weaponCustomizerOpen?: boolean;
}
