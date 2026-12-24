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
import type { TeamId } from './teams';
import type { CharacterAppearance } from './appearance';

export type { CharacterAppearance, ControllerSettings, InputDeviceMode, KeybindMap, TeamId };

export interface HudWorldMarker {
  id: string;
  kind: 'teammate' | 'waypoint' | 'airdrop' | 'distress' | 'death';
  label: string;
  colorCss: string;
  screenX: number; // 0..100 viewport percentage
  screenY: number; // 0..100 viewport percentage
  distM: number;
  offscreen: boolean;
}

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
  | 'copper_warm'
  | 'pastoral_sun'
  | 'overcast_tactical'
  | 'autumn_glow';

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
    cssFilter: 'saturate(0.86) contrast(1.12) sepia(0.16) hue-rotate(34deg)',
    tintColor: '#5c7f33',
    tintOpacity: 0.24,
    tintBlend: 'soft-light',
    matrixValues: '0.86 0.08 0.02 0 0  0.04 1.04 0.02 0 0.01  0.01 0.05 0.78 0 0  0 0 0 1 0',
  },
  {
    id: 'amber_desert',
    label: 'Amber',
    swatch: '#c98842',
    cssFilter: 'saturate(1.08) contrast(1.12) sepia(0.28) hue-rotate(-6deg)',
    tintColor: '#d9842c',
    tintOpacity: 0.23,
    tintBlend: 'soft-light',
    matrixValues: '1.12 0.05 0.01 0 0.015  0.03 0.94 0.01 0 0  0.00 0.02 0.76 0 0  0 0 0 1 0',
  },
  {
    id: 'savanna_ochre',
    label: 'Ochre',
    swatch: '#b5934a',
    cssFilter: 'saturate(0.95) contrast(1.13) sepia(0.26) hue-rotate(4deg)',
    tintColor: '#c2993c',
    tintOpacity: 0.23,
    tintBlend: 'soft-light',
    matrixValues: '1.08 0.07 0.00 0 0.012  0.05 0.95 0.01 0 0  0.01 0.02 0.74 0 0  0 0 0 1 0',
  },
  {
    id: 'cold_east',
    label: 'Slate',
    swatch: '#5c7270',
    cssFilter: 'saturate(0.68) contrast(1.12) hue-rotate(12deg) brightness(0.97)',
    tintColor: '#3f5f63',
    tintOpacity: 0.25,
    tintBlend: 'soft-light',
    matrixValues: '0.86 0.02 0.04 0 0  0.02 0.94 0.05 0 0  0.03 0.06 1.06 0 0.012  0 0 0 1 0',
  },
  {
    id: 'crimson_rust',
    label: 'Crimson',
    swatch: '#9e3e36',
    cssFilter: 'saturate(1.06) contrast(1.14) sepia(0.18) hue-rotate(-24deg)',
    tintColor: '#a6261e',
    tintOpacity: 0.22,
    tintBlend: 'soft-light',
    matrixValues: '1.14 0.04 0.01 0 0.014  0.01 0.86 0.01 0 0  0.01 0.01 0.82 0 0  0 0 0 1 0',
  },
  {
    id: 'sepia_brown',
    label: 'Sepia',
    swatch: '#8c6d4d',
    cssFilter: 'sepia(0.52) contrast(1.12) saturate(0.92)',
    tintColor: '#7d5630',
    tintOpacity: 0.21,
    tintBlend: 'soft-light',
    matrixValues: '1.04 0.08 0.02 0 0.01  0.04 0.92 0.02 0 0  0.01 0.02 0.74 0 0  0 0 0 1 0',
  },
  {
    id: 'teal_cyan',
    label: 'Teal',
    swatch: '#427f85',
    cssFilter: 'saturate(0.92) contrast(1.12) sepia(0.14) hue-rotate(138deg)',
    tintColor: '#247e88',
    tintOpacity: 0.24,
    tintBlend: 'soft-light',
    matrixValues: '0.82 0.03 0.04 0 0  0.02 1.02 0.06 0 0  0.01 0.08 1.08 0 0.012  0 0 0 1 0',
  },
  {
    id: 'olive_moss',
    label: 'Olive',
    swatch: '#6b7042',
    cssFilter: 'saturate(0.80) contrast(1.11) sepia(0.24) hue-rotate(24deg)',
    tintColor: '#5c6626',
    tintOpacity: 0.24,
    tintBlend: 'soft-light',
    matrixValues: '0.94 0.07 0.01 0 0  0.06 0.98 0.01 0 0  0.01 0.02 0.72 0 0  0 0 0 1 0',
  },
  {
    id: 'violet_dusk',
    label: 'Violet',
    swatch: '#6f5980',
    cssFilter: 'saturate(0.90) contrast(1.12) sepia(0.18) hue-rotate(-118deg)',
    tintColor: '#663c87',
    tintOpacity: 0.24,
    tintBlend: 'soft-light',
    matrixValues: '1.00 0.01 0.09 0 0.008  0.01 0.85 0.04 0 0  0.07 0.03 1.08 0 0.012  0 0 0 1 0',
  },
  {
    id: 'cobalt_blue',
    label: 'Blue',
    swatch: '#466a94',
    cssFilter: 'saturate(0.92) contrast(1.14) sepia(0.16) hue-rotate(175deg)',
    tintColor: '#285ca1',
    tintOpacity: 0.25,
    tintBlend: 'soft-light',
    matrixValues: '0.82 0.02 0.06 0 0  0.01 0.92 0.06 0 0  0.03 0.05 1.14 0 0.016  0 0 0 1 0',
  },
  {
    id: 'gold_sand',
    label: 'Gold',
    swatch: '#c4a652',
    cssFilter: 'saturate(1.12) contrast(1.10) sepia(0.30) hue-rotate(-2deg)',
    tintColor: '#cfa832',
    tintOpacity: 0.22,
    tintBlend: 'soft-light',
    matrixValues: '1.10 0.06 0.00 0 0.01  0.05 1.02 0.00 0 0.008  0.00 0.01 0.74 0 0  0 0 0 1 0',
  },
  {
    id: 'charcoal_ash',
    label: 'Charcoal',
    swatch: '#575552',
    cssFilter: 'saturate(0.36) contrast(1.20) brightness(0.95)',
    tintColor: '#242220',
    tintOpacity: 0.20,
    tintBlend: 'multiply',
    matrixValues: '0.82 0.09 0.06 0 0  0.09 0.82 0.06 0 0  0.09 0.09 0.79 0 0  0 0 0 1 0',
  },
  {
    id: 'emerald_deep',
    label: 'Emerald',
    swatch: '#3a7a5c',
    cssFilter: 'saturate(1.00) contrast(1.12) sepia(0.16) hue-rotate(96deg)',
    tintColor: '#1f7a52',
    tintOpacity: 0.23,
    tintBlend: 'soft-light',
    matrixValues: '0.82 0.06 0.01 0 0  0.05 1.08 0.03 0 0.008  0.01 0.06 0.88 0 0  0 0 0 1 0',
  },
  {
    id: 'copper_warm',
    label: 'Copper',
    swatch: '#b86c40',
    cssFilter: 'saturate(1.08) contrast(1.13) sepia(0.28) hue-rotate(-14deg)',
    tintColor: '#bf5e28',
    tintOpacity: 0.23,
    tintBlend: 'soft-light',
    matrixValues: '1.14 0.05 0.01 0 0.012  0.03 0.90 0.01 0 0  0.01 0.01 0.75 0 0  0 0 0 1 0',
  },
  {
    id: 'pastoral_sun',
    label: 'Pastoral',
    swatch: '#84a868',
    cssFilter: 'saturate(1.18) contrast(1.10) brightness(1.04) sepia(0.08)',
    tintColor: '#98c264',
    tintOpacity: 0.16,
    tintBlend: 'soft-light',
    matrixValues: '1.08 0.05 -0.02 0 0.014  0.03 1.12 0.02 0 0.012  -0.02 0.06 1.06 0 0.010  0 0 0 1 0',
  },
  {
    id: 'overcast_tactical',
    label: 'Overcast',
    swatch: '#616d70',
    cssFilter: 'saturate(0.58) contrast(1.22) brightness(0.94)',
    tintColor: '#3a4a4f',
    tintOpacity: 0.24,
    tintBlend: 'soft-light',
    matrixValues: '0.84 0.06 0.06 0 -0.012  0.04 0.90 0.06 0 -0.010  0.05 0.08 0.98 0 -0.004  0 0 0 1 0',
  },
  {
    id: 'autumn_glow',
    label: 'Autumn',
    swatch: '#b89448',
    cssFilter: 'saturate(1.22) contrast(1.06) brightness(1.06) sepia(0.18) hue-rotate(6deg)',
    tintColor: '#76b59d',
    tintOpacity: 0.17,
    tintBlend: 'soft-light',
    matrixValues: '1.10 0.06 -0.02 0 0.018  0.04 1.09 0.03 0 0.016  0.00 0.07 0.96 0 0.012  0 0 0 1 0',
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

export type GraphicsBackendApi = 'auto' | 'dx11' | 'dx12' | 'vulkan' | 'opengl';

export type AntiAliasingMode = 'off' | 'msaa' | 'fxaa' | 'smaa' | 'smaa2x' | 'supersample';

export type RtgiQuality = 'off' | 'low' | 'medium' | 'high';

export type AmbientOcclusionMode = 'off' | 'ssao' | 'gtao';

export type WeatherQuality = 'low' | 'medium' | 'high' | 'ultra';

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

export type ScopeRenderMode = 'pip' | 'overlay';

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
  upscalerDownloadState?: 'idle' | 'checking' | 'downloading' | 'ready' | 'error';
  upscalerDownloadFile?: string;
  upscalerDownloadPercent?: number;
  upscalerDownloadError?: string;
  upscalerBinDir?: string;
  reflex2Present?: boolean;
  reflex2InterposerPresent?: boolean;
  reflex2Compatible?: boolean;
  reflex2Dx12Active?: boolean;
  reflex2CompatReason?: string;
  reflex2DownloadState?: 'idle' | 'checking' | 'downloading' | 'ready' | 'error';
  reflex2DownloadFile?: string;
  reflex2DownloadPercent?: number;
  reflex2DownloadError?: string;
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
  renderDistanceChunks: number; // 4..24 active LOD0 chunks (LOD rings radiate beyond!)
  graphicsPreset: GraphicsPreset;
  shadowsEnabled: boolean;
  shadowQuality: ShadowQuality;
  shadowDistance?: number; // 48..200m shadow frustum & tree/solid caster distance
  firstPersonShadow?: boolean;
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
  celShadingEnabled?: boolean;
  colorLut?: ColorLutPreset;
  bloomEnabled?: boolean;
  bloomIntensity?: number; // 0..1
  rtgiQuality?: RtgiQuality;
  rayTracedLightingEnabled?: boolean;
  ssrEnabled?: boolean;
  ambientOcclusionMode?: AmbientOcclusionMode;
  weatherQuality?: WeatherQuality;
  rainPuddlesEnabled?: boolean;
  brightness?: number; // 0.5..1.5
  contrast?: number; // 0.5..1.5
  saturation?: number; // 0..2.0

  // Gameplay / HUD
  hudScale: number; // 0.8..1.25
  hudElementScale: number; // 0.5..1.0
  hudOpacity: number; // 0.35..1.0
  autoHideVitals: boolean;
  showWorldMessages?: boolean; // Show automated world/combat feed in left-side chat box
  showGroundItemRings?: boolean;
  showDamageIndicators?: boolean;
  showSubtitles?: boolean;
  showCompass?: boolean;
  showWorldMarkers?: boolean;
  showCrosshair?: boolean;
  showVitals?: boolean;
  showHotbar?: boolean;
  showInteractPrompts?: boolean;
  showStatusChips?: boolean;
  showDetectionArcs?: boolean;
  showHitMarker?: boolean;
  showBanners?: boolean;
  showTopInfoBar?: boolean;
  showChatBox?: boolean;
  showLeanIndicator?: boolean;
  showGameplayHints?: boolean;

  // Crosshair Customization
  crosshairStyle: 'cross' | 'dot' | 't_shape' | 'circle' | 'chevron' | 'cross_dot';
  crosshairColor: string;
  crosshairSize: number; // 3..16 px
  crosshairGap: number; // 0..14 px
  crosshairThickness: number; // 1..4 px
  crosshairOpacity: number; // 0.25..1.0
  crosshairDynamic: boolean;
  crosshairCenterDot: boolean;
  crosshairOutline: boolean;
  scopeRenderMode?: ScopeRenderMode;

  // Controls
  mouseSensitivity: number; // 0.35..2.4
  controllerSettings?: ControllerSettings;
  keybindings?: Partial<KeybindMap>;

  // Audio
  masterVolume: number; // 0..1
  audioPreset: 'headphones' | 'tv';
  sfxVolume: number; // 0..1
  gunfireVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  reverbAmount: number; // 0..1
  spatialStrength: number; // 0.2..1.5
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
  shadowDistance: 120,
  firstPersonShadow: true,
  antiAliasing: true,
  antiAliasingMode: 'fxaa',
  textureFiltering: 'aniso4',
  reflectionQuality: 'medium',
  cloudQuality: 'medium',
  leafQuality: 'medium',
  upscalerMode: 'off',
  upscalerQuality: 'quality',
  upscalerSharpness: 0.65,
  fsrFrameGen: false,
  fsrFrameGenMode: 'off',
  dlssMultiFrameGen: 'off',
  normalDofEnabled: true,
  celShadingEnabled: false,
  colorLut: 'default',
  bloomEnabled: true,
  bloomIntensity: 0.36,
  rtgiQuality: 'medium',
  rayTracedLightingEnabled: true,
  ssrEnabled: true,
  ambientOcclusionMode: 'ssao',
  weatherQuality: 'high',
  rainPuddlesEnabled: true,
  brightness: 1.0,
  contrast: 1.0,
  saturation: 1.0,

  // Gameplay / HUD
  hudScale: 1.0,
  hudElementScale: 1.0,
  hudOpacity: 0.92,
  autoHideVitals: true,
  showWorldMessages: false,
  showGroundItemRings: true,
  showDamageIndicators: true,
  showSubtitles: true,
  showCompass: true,
  showWorldMarkers: true,
  showCrosshair: true,
  showVitals: true,
  showHotbar: true,
  showInteractPrompts: true,
  showStatusChips: true,
  showDetectionArcs: true,
  showHitMarker: true,
  showBanners: true,
  showTopInfoBar: true,
  showChatBox: true,
  showLeanIndicator: true,
  showGameplayHints: true,

  // Crosshair Customization
  crosshairStyle: 'cross',
  crosshairColor: '#f5f0e0',
  crosshairSize: 7,
  crosshairGap: 4,
  crosshairThickness: 1.5,
  crosshairOpacity: 0.85,
  crosshairDynamic: true,
  crosshairCenterDot: true,
  crosshairOutline: true,
  scopeRenderMode: 'pip',

  // Controls
  mouseSensitivity: 1.0,

  // Audio
  masterVolume: 0.88,
  audioPreset: 'headphones',
  sfxVolume: 0.9,
  gunfireVolume: 1.0,
  ambienceVolume: 0.72,
  reverbAmount: 0.65,
  spatialStrength: 1.0,
};

export interface HotbarWheelItem {
  id: string;
  label: string;
  shortLabel: string;
  kind: 'empty_hand' | 'melee' | 'weapon' | 'block' | 'medkit' | 'food' | 'vehicle' | 'throwable';
  weaponCode?: string;
  throwableKind?: 'dynamite' | 'frag_grenade';
  meleeId?: MeleeWeaponId;
  blockId?: number;
  wytexTileId?: number;
  expansionItemId?: string;
  effectKind?: string;
  cookwareId?: string;
  vehicleKind?: string;
  foodSlotIndex?: number;
  foodItemKey?: string;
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

export interface MapFactionHex {
  q: number;
  r: number;
  factionId: string;
  factionName: string;
  colorCss: string;
  level: number;
  contested: boolean;
  teamClaimed?: boolean;
}

export interface WorldMapSnapshot {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  discoveredCells: string[]; // "cx,cz" in 16m map cells
  pois: MapPoiEntry[];
  npcs: Array<{ id: string; name: string; role: string; x: number; z: number; hasQuest: boolean }>;
  eventPings?: Array<{ id: number; kind: 'airdrop' | 'raider_ambush' | 'airdrop_raiders' | 'distress_cache'; x: number; z: number; label: string }>;
  factionHexes?: MapFactionHex[];
  factionLegend?: Array<{ id: string; name: string; colorCss: string; count: number }>;
  currentFactionName?: string | null;
  loadedLodRadiusM?: number;
  loadedActiveRadiusM?: number;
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
  isDoctor?: boolean;
  scripWallet?: number;
  doctorTreatments?: ReadonlyArray<{
    id: 'full_heal' | 'suture_bleed' | 'splint_fracture' | 'detox_cure';
    label: string;
    desc: string;
    costScrip: number;
  }>;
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
  playerAppearance?: CharacterAppearance;
  playerTeam?: TeamId | null;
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
  scopeVisual?: 'none' | 'red_dot' | 'holo' | 'reflex_green' | 'dot_amber' | 'holo_cyan' | 'reflex_tpost' | 'holo_delta' | 'scrap_red_dot' | 'prism_2x' | 'acog_4x' | 'hunting_6x' | 'sniper_8x' | 'nv_ranger' | 'thermal_ir';
  pipScopeActive?: boolean;
  binocularsActive?: boolean;
  binocularsZoom?: number;
  scopeSwayX?: number;
  scopeSwayY?: number;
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
  eatProgress?: number; // 0..1 hold-LMB/RT food/drink consumption bar matching looting bar style
  eatLabel?: string | null;
  discoveryBanner?: { title: string; role: string; kind: string; alpha: number } | null;
  buildWallScale?: number;
  buildUndoCount?: number;
  buildRedoCount?: number;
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
  deathFadeAlpha?: number;
  bloodSplashAlpha?: number;
  bloodSplashSlidePx?: number;
  bloodSplashVariant?: number;
  onBicycle: boolean;
  vehicleKind?: 'none' | 'bike' | 'moped' | 'kayak' | 'couch';
  vehicleSeat?: 0 | 1;
  wearingGasMask?: boolean;
  gasMaskKind?: string | null;
  nvgEquipped?: boolean;
  nvgOn?: boolean;
  ambientLux?: number;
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
  jointActive?: boolean;
  jointSec?: number;
  painkillerSec: number;
  cbdHealSec: number;
  foodPoisoning?: number;
  infection?: number;
  hotMealBuffSec?: number;
  nearCraftingBench: WorkstationKind | null;
  preferredDrawerTab?: 'equipment' | 'crafting';
  sleepPct?: number;
  daysWithoutSleep?: number;
  hoursWithoutSleep?: number;
  sleepPassOutAlpha?: number;
  sleepWarningLevel?: 0 | 1 | 2 | 3;
  pouch: ResourcePouch;
  hitMarkerTimer: number;
  hitMarkerKind?: 'hit' | 'kill' | 'headshot' | 'armor';
  damageFlashTimer: number;
  shotVignetteTimer?: number;
  shotVignetteIntensity?: number;
  adsFireVignette?: number;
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
  compassPings?: Array<{ id: string; kind: 'airdrop' | 'distress'; label: string; colorCss: string; bearingDeg: number; distM: number }>;
  compassPois?: Array<{ id: string; name: string; kind: string; bearingDeg: number; distanceM: number }>;
  deathPackBearingDeg?: number | null;
  deathPackDistM?: number | null;
  worldMarkers?: HudWorldMarker[];
  mpConnected?: boolean;
  mpPvpEnabled?: boolean;
  mpIsOwner?: boolean;
  mpPingMs?: number;
  mpPlayerCount?: number;
  mpJoinAddress?: string;
  mpSleepStatus?: { sleeping: number; total: number } | null;
  activeCookingStationKey?: string | null;
  weaponCustomizerOpen?: boolean;
  fireMode?: 'semi' | 'burst' | 'auto';
  canSwitchFireMode?: boolean;
  cameraMode?: 'first' | 'third' | 'free';
  chromaticAberration?: number; // 0..1 dizzy RGB split on heavy landing
  crosshairOffsetX?: number; // normalized screen px offset for 3rd-person shoulder convergence
  crosshairOffsetY?: number;
  mpStagingActive?: boolean;
  mpPauseOpen?: boolean;
  mpWorldName?: string;
  hasRespawnBed?: boolean;
  respawnBedLabel?: string | null;
  respawnBedDestroyed?: boolean;
  townReputation?: number;
  scripWallet?: number;
  townDefense?: {
    townName: string;
    threatKind: 'zombies' | 'raiders' | 'mixed';
    remaining: number;
    npcsAlive: number;
    repReward: number;
  } | null;
  deathMessage?: string | null;
  customTeams?: import('./teams').CustomTeamDef[];
  activeCustomTeamId?: string | null;
}
