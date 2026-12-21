/**
 * Pure, decoupled configuration resolvers for Display, Graphics, Audio,
 * Gameplay, and Electron/Windows runtime settings.
 */

import {
  AntiAliasingMode,
  CloudQualitySetting,
  DEFAULT_GAME_SETTINGS,
  DisplayResolutionPreset,
  DlssMultiFrameGenMode,
  FrameGenMode,
  FrameLimitOption,
  GameSettings,
  GraphicsBackendApi,
  GraphicsPreset,
  LeafQuality,
  NvidiaReflexMode,
  ReflectionQuality,
  ShadowQuality,
  TextureFilteringMode,
  UpscalerMode,
  UpscalerQuality,
} from './uiTypes';

export interface LabeledOption<T extends string | number> {
  id: T;
  label: string;
  hint?: string;
}

export const RESOLUTION_OPTIONS: LabeledOption<DisplayResolutionPreset>[] = [
  { id: 'native', label: 'Native (Window)', hint: 'Matches window' },
  { id: '1280x720', label: '1280 × 720 (720p)', hint: '16:9 HD' },
  { id: '1600x900', label: '1600 × 900 (900p)', hint: '16:9 HD+' },
  { id: '1920x1080', label: '1920 × 1080 (1080p)', hint: '16:9 Full HD' },
  { id: '2560x1440', label: '2560 × 1440 (1440p)', hint: '16:9 QHD' },
  { id: '3840x2160', label: '3840 × 2160 (4K)', hint: '16:9 UHD' },
];

export const FRAME_LIMIT_OPTIONS: LabeledOption<FrameLimitOption>[] = [
  { id: 0, label: 'Uncapped' },
  { id: 30, label: '30 FPS' },
  { id: 60, label: '60 FPS' },
  { id: 90, label: '90 FPS' },
  { id: 120, label: '120 FPS' },
  { id: 144, label: '144 FPS' },
  { id: 165, label: '165 FPS' },
  { id: 240, label: '240 FPS' },
];

export const NVIDIA_REFLEX_OPTIONS: LabeledOption<NvidiaReflexMode>[] = [
  { id: 'off', label: 'Off', hint: 'Standard queue' },
  { id: 'on', label: 'On', hint: 'Low latency pacing' },
  { id: 'boost', label: 'On + Boost', hint: 'Min queue + high clock hint' },
];

export const GRAPHICS_BACKEND_OPTIONS: LabeledOption<GraphicsBackendApi>[] = [
  { id: 'auto', label: 'Auto (Default)', hint: 'OS default ANGLE backend' },
  { id: 'dx11', label: 'DirectX 11', hint: 'ANGLE D3D11 (Windows)' },
  { id: 'vulkan', label: 'Vulkan', hint: 'ANGLE Vulkan (Restart)' },
  { id: 'opengl', label: 'OpenGL', hint: 'ANGLE GL (Restart)' },
];

export const AA_MODE_OPTIONS: LabeledOption<AntiAliasingMode>[] = [
  { id: 'off', label: 'Off', hint: 'Fastest, crisp raw pixels' },
  { id: 'fxaa', label: 'FXAA', hint: 'Fast post-process edge smooth' },
  { id: 'msaa', label: 'MSAA (Hardware)', hint: 'Hardware multisample (Restart)' },
  { id: 'supersample', label: 'SSAA 1.25×', hint: 'Crisp oversampled render' },
];

export const TEXTURE_FILTERING_OPTIONS: LabeledOption<TextureFilteringMode>[] = [
  { id: 'nearest', label: 'Nearest (Pixel)', hint: 'Sharp raw voxel texels' },
  { id: 'bilinear', label: 'Bilinear', hint: 'Smooth close-up, no mips' },
  { id: 'trilinear', label: 'Trilinear', hint: 'Smooth mip blending' },
  { id: 'aniso2', label: 'Anisotropic 2×', hint: 'Light oblique clarity' },
  { id: 'aniso4', label: 'Anisotropic 4×', hint: 'Balanced oblique clarity' },
  { id: 'aniso8', label: 'Anisotropic 8×', hint: 'Sharp angled terrain' },
  { id: 'aniso16', label: 'Anisotropic 16×', hint: 'Max angled clarity' },
];

export const SHADOW_QUALITY_OPTIONS: LabeledOption<ShadowQuality>[] = [
  { id: 'off', label: 'Off' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

export const REFLECTION_QUALITY_OPTIONS: LabeledOption<ReflectionQuality>[] = [
  { id: 'off', label: 'Off' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

export const CLOUD_QUALITY_OPTIONS: LabeledOption<CloudQualitySetting>[] = [
  { id: 'off', label: 'Off' },
  { id: 'flat', label: 'Flat 2D' },
  { id: 'low', label: 'Low 3D' },
  { id: 'medium', label: 'Med 3D' },
  { id: 'high', label: 'High 3D' },
];

export const LEAF_QUALITY_OPTIONS: LabeledOption<LeafQuality>[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

export const UPSCALER_MODE_OPTIONS: LabeledOption<UpscalerMode>[] = [
  { id: 'off', label: 'Off', hint: 'Native render resolution' },
  { id: 'fsr', label: 'FSR 3', hint: 'Temporal SR + Frame Gen (All GPUs)' },
  { id: 'dlss', label: 'DLSS 4', hint: 'NVIDIA RTX Transformer SR + MFG' },
];

export const FRAME_GEN_OPTIONS: LabeledOption<FrameGenMode>[] = [
  { id: 'off', label: 'None', hint: 'Standard frame pacing' },
  { id: '2x', label: '2×', hint: '1 interpolated frame per real frame' },
  { id: '3x', label: '3×', hint: '2 interpolated frames per real frame' },
];

export const DLSS_MFG_OPTIONS: LabeledOption<DlssMultiFrameGenMode>[] = [
  { id: 'off', label: 'None', hint: 'No generated frames' },
  { id: '2x', label: '2×', hint: 'RTX 40 / 50 series' },
  { id: '3x', label: '3×', hint: 'RTX 50 series' },
  { id: '4x', label: '4×', hint: 'RTX 50 series' },
];

export const UPSCALER_QUALITY_OPTIONS: LabeledOption<UpscalerQuality>[] = [
  { id: 'ultra_perf', label: 'Ultra Performance', hint: '50% internal res' },
  { id: 'performance', label: 'Performance', hint: '59% internal res' },
  { id: 'balanced', label: 'Balanced', hint: '67% internal res' },
  { id: 'quality', label: 'Quality', hint: '77% internal res' },
  { id: 'native_aa', label: 'Native (DLAA)', hint: '100% native + temporal AA' },
];

export function resolveUpscalerScale(quality: UpscalerQuality): number {
  switch (quality) {
    case 'ultra_perf':
      return 0.5;
    case 'performance':
      return 0.59;
    case 'balanced':
      return 0.67;
    case 'native_aa':
      return 1.0;
    case 'quality':
    default:
      return 0.77;
  }
}

export interface Dlss4Capability {
  supported: boolean;
  isNvidiaGpu: boolean;
  isRtxGpu: boolean;
  rtxSeries: 0 | 20 | 30 | 40 | 50;
  mfgSupported: boolean;
  maxMfgFactor: 1 | 2 | 4;
  reason: string;
}

export type DlssCapability = Dlss4Capability;

/**
 * Probes whether the current GPU and runtime can genuinely execute NVIDIA DLSS 4
 * (Transformer Super Resolution + RTX 40/50 Multi-Frame Generation).
 * Keeps DLSS 4 disabled & grayed out on non-NVIDIA / non-RTX GPUs or whenever
 * the official signed native DX12 NGX (`nvngx_dlss.dll`) module is absent.
 */
export function detectDlss4Capability(
  rendererName: string,
  hasNativeNgxBridge = false,
  hasFrameGenDll = false,
): Dlss4Capability {
  const lower = String(rendererName || '').toLowerCase();
  const isNvidiaGpu = /\b(nvidia|geforce|quadro|rtx\s*\d|gtx\s*\d)\b/.test(lower);
  const isRtxGpu = isNvidiaGpu && /\brtx\b|\btitan\s*rtx\b/.test(lower);

  let rtxSeries: 0 | 20 | 30 | 40 | 50 = 0;
  if (isRtxGpu) {
    const match = lower.match(/\brtx\s*(?:pro\s*)?([2345])\d{3}\b/);
    if (match) {
      const digit = Number(match[1]);
      if (digit === 5) rtxSeries = 50;
      else if (digit === 4) rtxSeries = 40;
      else if (digit === 3) rtxSeries = 30;
      else if (digit === 2) rtxSeries = 20;
    } else if (/\btitan\s*rtx\b/.test(lower)) {
      rtxSeries = 20;
    }
  }

  const hardwareMaxMfg: 1 | 2 | 4 =
    rtxSeries >= 50 ? 4 : rtxSeries === 40 ? 2 : 1;

  if (!isNvidiaGpu) {
    return {
      supported: false,
      isNvidiaGpu: false,
      isRtxGpu: false,
      rtxSeries: 0,
      mfgSupported: false,
      maxMfgFactor: 1,
      reason: 'Requires an NVIDIA GeForce RTX GPU (use FSR 3 instead)',
    };
  }
  if (!isRtxGpu) {
    return {
      supported: false,
      isNvidiaGpu: true,
      isRtxGpu: false,
      rtxSeries: 0,
      mfgSupported: false,
      maxMfgFactor: 1,
      reason: 'Detected non-RTX NVIDIA GPU (no Tensor Cores — use FSR 3)',
    };
  }
  if (!hasNativeNgxBridge) {
    const tierNote =
      rtxSeries >= 50
        ? 'RTX 50 series (4× MFG capable)'
        : rtxSeries === 40
          ? 'RTX 40 series (2× FG capable)'
          : rtxSeries > 0
            ? `RTX ${rtxSeries} series (Transformer SR)`
            : 'RTX GPU';
    return {
      supported: false,
      isNvidiaGpu: true,
      isRtxGpu: true,
      rtxSeries,
      mfgSupported: false,
      maxMfgFactor: hardwareMaxMfg,
      reason: `${tierNote} detected — downloading official nvngx_dlss.dll automatically on launch (use FSR 3 meanwhile)`,
    };
  }
  const mfgSupported = hardwareMaxMfg >= 2 && hasFrameGenDll;
  return {
    supported: true,
    isNvidiaGpu: true,
    isRtxGpu: true,
    rtxSeries,
    mfgSupported,
    maxMfgFactor: hardwareMaxMfg,
    reason: mfgSupported
      ? `DLSS 4 DLLs verified (RTX ${rtxSeries} — up to ${hardwareMaxMfg}× FG active)`
      : `DLSS 4 DLLs verified${hardwareMaxMfg >= 2 ? ' (downloading nvngx_dlssg.dll for FG)' : ''}`,
  };
}

export function detectDlssCapability(
  rendererName: string,
  hasNativeNgxBridge = false,
  hasFrameGenDll = false,
): Dlss4Capability {
  return detectDlss4Capability(rendererName, hasNativeNgxBridge, hasFrameGenDll);
}

export interface GraphicsPresetBundle {
  pixelRatioCap: number;
  renderDistanceChunks: number;
  shadowsEnabled: boolean;
  shadowQuality: ShadowQuality;
  antiAliasingMode: AntiAliasingMode;
  textureFiltering: TextureFilteringMode;
  reflectionQuality: ReflectionQuality;
  cloudQuality: CloudQualitySetting;
  leafQuality: LeafQuality;
  maxWorldLights: number;
  normalDofEnabled: boolean;
}

export function resolvePresetBundle(preset: GraphicsPreset): GraphicsPresetBundle {
  switch (preset) {
    case 'low':
      return {
        pixelRatioCap: 1.0,
        renderDistanceChunks: 4,
        shadowsEnabled: false,
        shadowQuality: 'off',
        antiAliasingMode: 'off',
        textureFiltering: 'bilinear',
        reflectionQuality: 'off',
        cloudQuality: 'flat',
        leafQuality: 'low',
        maxWorldLights: 2,
        normalDofEnabled: false,
      };
    case 'medium':
      return {
        pixelRatioCap: 1.1,
        renderDistanceChunks: 5,
        shadowsEnabled: true,
        shadowQuality: 'medium',
        antiAliasingMode: 'fxaa',
        textureFiltering: 'aniso4',
        reflectionQuality: 'low',
        cloudQuality: 'medium',
        leafQuality: 'medium',
        maxWorldLights: 3,
        normalDofEnabled: true,
      };
    case 'ultra':
      return {
        pixelRatioCap: 1.5,
        renderDistanceChunks: 8,
        shadowsEnabled: true,
        shadowQuality: 'ultra',
        antiAliasingMode: 'supersample',
        textureFiltering: 'aniso16',
        reflectionQuality: 'high',
        cloudQuality: 'high',
        leafQuality: 'ultra',
        maxWorldLights: 4,
        normalDofEnabled: true,
      };
    case 'high':
    default:
      return {
        pixelRatioCap: 1.25,
        renderDistanceChunks: 6,
        shadowsEnabled: true,
        shadowQuality: 'high',
        antiAliasingMode: 'msaa',
        textureFiltering: 'aniso8',
        reflectionQuality: 'medium',
        cloudQuality: 'high',
        leafQuality: 'high',
        maxWorldLights: 4,
        normalDofEnabled: true,
      };
  }
}

export interface ShadowConfig {
  enabled: boolean;
  mapSize: number;
  span: number;
  type: 'basic' | 'pcf' | 'pcf_soft';
  solidDistSq: number;
  cutoutDistSq: number;
}

export function resolveShadowConfig(quality: ShadowQuality): ShadowConfig {
  switch (quality) {
    case 'off':
      return { enabled: false, mapSize: 512, span: 64, type: 'basic', solidDistSq: 0, cutoutDistSq: 0 };
    case 'low':
      return { enabled: true, mapSize: 512, span: 68, type: 'basic', solidDistSq: 36 * 36, cutoutDistSq: 0 };
    case 'medium':
      return { enabled: true, mapSize: 1024, span: 84, type: 'pcf', solidDistSq: 48 * 48, cutoutDistSq: 18 * 18 };
    case 'ultra':
      return { enabled: true, mapSize: 2048, span: 120, type: 'pcf_soft', solidDistSq: 72 * 72, cutoutDistSq: 34 * 34 };
    case 'high':
    default:
      return { enabled: true, mapSize: 2048, span: 98, type: 'pcf', solidDistSq: 58 * 58, cutoutDistSq: 16 * 16 };
  }
}

export interface ReflectionConfig {
  envEnabled: boolean;
  envIntensity: number;
  waterEnvIntensity: number;
  glassEnvIntensity: number;
}

export function resolveReflectionConfig(quality: ReflectionQuality): ReflectionConfig {
  switch (quality) {
    case 'off':
      return { envEnabled: false, envIntensity: 0, waterEnvIntensity: 0.08, glassEnvIntensity: 0.08 };
    case 'low':
      return { envEnabled: true, envIntensity: 0.09, waterEnvIntensity: 0.42, glassEnvIntensity: 0.38 };
    case 'ultra' as ReflectionQuality: // safe fallthrough guard
    case 'high':
      return { envEnabled: true, envIntensity: 0.28, waterEnvIntensity: 1.25, glassEnvIntensity: 1.15 };
    case 'medium':
    default:
      return { envEnabled: true, envIntensity: 0.18, waterEnvIntensity: 0.96, glassEnvIntensity: 0.9 };
  }
}

export interface LeafConfig {
  spawnInterval: number; // 0 disables falling leaves
  maxActiveLeaves: number;
  cutoutAlphaTest: number;
  cutoutShadowDistCapSq: number;
}

export function resolveLeafConfig(quality: LeafQuality): LeafConfig {
  switch (quality) {
    case 'low':
      return { spawnInterval: 0, maxActiveLeaves: 0, cutoutAlphaTest: 0.58, cutoutShadowDistCapSq: 0 };
    case 'medium':
      return { spawnInterval: 0.55, maxActiveLeaves: 14, cutoutAlphaTest: 0.52, cutoutShadowDistCapSq: 14 * 14 };
    case 'ultra':
      return { spawnInterval: 0.2, maxActiveLeaves: 48, cutoutAlphaTest: 0.44, cutoutShadowDistCapSq: 32 * 32 };
    case 'high':
    default:
      return { spawnInterval: 0.36, maxActiveLeaves: 28, cutoutAlphaTest: 0.5, cutoutShadowDistCapSq: 22 * 22 };
  }
}

export interface TextureFilterSpec {
  albedoMagLinear: boolean;
  albedoMinMode: 'nearest' | 'linear' | 'nearest_mipmap_linear' | 'linear_mipmap_linear';
  detailMagLinear: boolean;
  detailMinMode: 'nearest' | 'linear' | 'nearest_mipmap_linear' | 'linear_mipmap_linear';
  anisotropy: number;
}

export function resolveTextureFilterSpec(
  mode: TextureFilteringMode,
  maxDeviceAnisotropy: number,
): TextureFilterSpec {
  const cap = Math.max(1, Math.min(16, Math.floor(maxDeviceAnisotropy || 1)));
  switch (mode) {
    case 'nearest':
      return {
        albedoMagLinear: false,
        albedoMinMode: 'nearest',
        detailMagLinear: false,
        detailMinMode: 'nearest',
        anisotropy: 1,
      };
    case 'bilinear':
      return {
        albedoMagLinear: false,
        albedoMinMode: 'linear',
        detailMagLinear: true,
        detailMinMode: 'linear',
        anisotropy: 1,
      };
    case 'trilinear':
      return {
        albedoMagLinear: false,
        albedoMinMode: 'linear_mipmap_linear',
        detailMagLinear: true,
        detailMinMode: 'linear',
        anisotropy: 1,
      };
    case 'aniso2':
      return {
        albedoMagLinear: false,
        albedoMinMode: 'nearest_mipmap_linear',
        detailMagLinear: true,
        detailMinMode: 'linear',
        anisotropy: Math.min(2, cap),
      };
    case 'aniso4':
      return {
        albedoMagLinear: false,
        albedoMinMode: 'nearest_mipmap_linear',
        detailMagLinear: true,
        detailMinMode: 'linear',
        anisotropy: Math.min(4, cap),
      };
    case 'aniso16':
      return {
        albedoMagLinear: false,
        albedoMinMode: 'linear_mipmap_linear',
        detailMagLinear: true,
        detailMinMode: 'linear',
        anisotropy: Math.min(16, cap),
      };
    case 'aniso8':
    default:
      return {
        albedoMagLinear: false,
        albedoMinMode: 'nearest_mipmap_linear',
        detailMagLinear: true,
        detailMinMode: 'linear',
        anisotropy: Math.min(8, cap),
      };
  }
}

export function resolveResolutionDimensions(
  preset: DisplayResolutionPreset,
): { width: number; height: number } | null {
  switch (preset) {
    case '1280x720':
      return { width: 1280, height: 720 };
    case '1600x900':
      return { width: 1600, height: 900 };
    case '1920x1080':
      return { width: 1920, height: 1080 };
    case '2560x1440':
      return { width: 2560, height: 1440 };
    case '3840x2160':
      return { width: 3840, height: 2160 };
    case 'native':
    default:
      return null;
  }
}

export function resolveEffectivePixelRatio(
  devicePixelRatio: number,
  displayWidth: number,
  displayHeight: number,
  resolutionPreset: DisplayResolutionPreset,
  resolutionScale: number,
  antiAliasingMode: AntiAliasingMode,
  isSoftwareGl: boolean,
  presetCap?: number,
): number {
  const safeDpr = Math.max(0.5, Math.min(3, devicePixelRatio || 1));
  const safeScale = Math.max(0.5, Math.min(1.5, resolutionScale || 1));
  const targetDims = resolveResolutionDimensions(resolutionPreset);

  const cap = isSoftwareGl ? 1.0 : Math.max(0.75, Math.min(1.5, presetCap ?? 1.25));
  let baseRatio = isSoftwareGl ? 1.0 : Math.min(safeDpr, cap);
  if (targetDims && displayWidth > 0 && displayHeight > 0) {
    const scaleX = targetDims.width / displayWidth;
    const scaleY = targetDims.height / displayHeight;
    baseRatio = Math.max(0.5, Math.min(2.25, Math.max(scaleX, scaleY)));
  }

  const aaBoost = !isSoftwareGl && antiAliasingMode === 'supersample' ? 1.25 : 1.0;
  const maxRatio = isSoftwareGl ? 1.25 : 2.25;
  return Math.max(0.5, Math.min(maxRatio, baseRatio * safeScale * aaBoost));
}

export function resolveTargetFrameIntervalMs(
  frameLimitFps: FrameLimitOption,
  vsyncEnabled: boolean,
): number {
  if (frameLimitFps > 0) {
    return 1000 / frameLimitFps;
  }
  if (vsyncEnabled) {
    return 0; // Let requestAnimationFrame sync to display refresh
  }
  return 0;
}

export function getElectronChromiumFlags(
  settings: Pick<GameSettings, 'graphicsBackend' | 'vsyncEnabled' | 'frameLimitFps' | 'nvidiaReflex'>,
): string[] {
  const flags: string[] = [
    '--enable-gpu-rasterization',
    '--ignore-gpu-blocklist',
    '--enable-accelerated-2d-canvas',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--force_high_performance_gpu',
  ];
  if (settings.graphicsBackend !== 'vulkan') {
    flags.push('--enable-zero-copy');
  }
  if (settings.graphicsBackend === 'vulkan') {
    flags.push(
      '--use-gl=angle',
      '--use-angle=vulkan',
      '--enable-features=Vulkan',
      '--disable-features=VulkanFromANGLE,DefaultANGLEVulkan',
    );
  } else if (settings.graphicsBackend === 'dx11' || settings.graphicsBackend === 'auto') {
    flags.push('--use-gl=angle', '--use-angle=d3d11');
  } else if (settings.graphicsBackend === 'opengl') {
    flags.push('--use-gl=angle', '--use-angle=gl');
  }
  if (!settings.vsyncEnabled || settings.frameLimitFps > 60) {
    flags.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
  }
  return flags;
}

export function migrateLegacySettings(raw: Partial<GameSettings> & Record<string, unknown>): GameSettings {
  const merged: GameSettings = { ...DEFAULT_GAME_SETTINGS, ...raw } as GameSettings;

  const rawPreset = String(raw.graphicsPreset ?? DEFAULT_GAME_SETTINGS.graphicsPreset);
  if (rawPreset === 'performance') merged.graphicsPreset = 'low';
  else if (rawPreset === 'balanced') merged.graphicsPreset = 'medium';
  else if (rawPreset === 'low' || rawPreset === 'medium' || rawPreset === 'high' || rawPreset === 'ultra') {
    merged.graphicsPreset = rawPreset;
  } else {
    merged.graphicsPreset = DEFAULT_GAME_SETTINGS.graphicsPreset;
  }

  // Migrate legacy shadowsEnabled boolean if shadowQuality was absent
  if (!raw.shadowQuality) {
    if (raw.shadowsEnabled === false) merged.shadowQuality = 'off';
    else merged.shadowQuality = resolvePresetBundle(merged.graphicsPreset).shadowQuality;
  }
  merged.shadowsEnabled = merged.shadowQuality !== 'off';

  // Migrate legacy antiAliasing boolean if antiAliasingMode was absent
  if (!raw.antiAliasingMode) {
    merged.antiAliasingMode =
      raw.antiAliasing === false ? 'off' : resolvePresetBundle(merged.graphicsPreset).antiAliasingMode;
  }
  merged.antiAliasing = merged.antiAliasingMode !== 'off';

  // Fill preset-appropriate defaults for newly added options when absent
  const bundle = resolvePresetBundle(merged.graphicsPreset);
  if (!raw.textureFiltering) merged.textureFiltering = bundle.textureFiltering;
  if (!raw.reflectionQuality) merged.reflectionQuality = bundle.reflectionQuality;
  if (!raw.cloudQuality) merged.cloudQuality = bundle.cloudQuality;
  if (!raw.leafQuality) merged.leafQuality = bundle.leafQuality;

  // Validate new Display enums
  if (!RESOLUTION_OPTIONS.some((o) => o.id === merged.resolutionPreset)) {
    merged.resolutionPreset = 'native';
  }
  if (!FRAME_LIMIT_OPTIONS.some((o) => o.id === merged.frameLimitFps)) {
    merged.frameLimitFps = 0;
  }
  if (!NVIDIA_REFLEX_OPTIONS.some((o) => o.id === merged.nvidiaReflex)) {
    merged.nvidiaReflex = 'on';
  }
  if (!GRAPHICS_BACKEND_OPTIONS.some((o) => o.id === merged.graphicsBackend)) {
    merged.graphicsBackend = 'auto';
  }
  if (!AA_MODE_OPTIONS.some((o) => o.id === merged.antiAliasingMode)) {
    merged.antiAliasingMode = 'msaa';
  }
  if (!TEXTURE_FILTERING_OPTIONS.some((o) => o.id === merged.textureFiltering)) {
    merged.textureFiltering = 'aniso8';
  }
  if (!SHADOW_QUALITY_OPTIONS.some((o) => o.id === merged.shadowQuality)) {
    merged.shadowQuality = 'high';
  }
  if (!REFLECTION_QUALITY_OPTIONS.some((o) => o.id === merged.reflectionQuality)) {
    merged.reflectionQuality = 'medium';
  }
  if (!CLOUD_QUALITY_OPTIONS.some((o) => o.id === merged.cloudQuality)) {
    merged.cloudQuality = 'high';
  }
  if (!LEAF_QUALITY_OPTIONS.some((o) => o.id === merged.leafQuality)) {
    merged.leafQuality = 'high';
  }
  if (!UPSCALER_MODE_OPTIONS.some((o) => o.id === merged.upscalerMode)) {
    merged.upscalerMode = 'off';
  }
  if (!UPSCALER_QUALITY_OPTIONS.some((o) => o.id === merged.upscalerQuality)) {
    merged.upscalerQuality = 'quality';
  }
  merged.upscalerSharpness = Math.max(
    0,
    Math.min(1, Number.isFinite(Number(merged.upscalerSharpness)) ? Number(merged.upscalerSharpness) : 0.65),
  );
  if (raw.fsrFrameGenMode === 'off' || raw.fsrFrameGenMode === '2x' || raw.fsrFrameGenMode === '3x') {
    merged.fsrFrameGenMode = raw.fsrFrameGenMode;
  } else {
    merged.fsrFrameGenMode = raw.fsrFrameGen ? '2x' : 'off';
  }
  merged.fsrFrameGen = merged.fsrFrameGenMode !== 'off';
  if (!DLSS_MFG_OPTIONS.some((o) => o.id === merged.dlssMultiFrameGen)) {
    merged.dlssMultiFrameGen = 'off';
  }

  // Clamp continuous sliders safely
  merged.resolutionScale = Math.max(0.5, Math.min(1.5, Number(merged.resolutionScale) || 1.0));
  merged.renderDistanceChunks = Math.max(4, Math.min(16, Math.round(Number(merged.renderDistanceChunks) || 6)));
  merged.fov = Math.max(65, Math.min(105, Math.round(Number(merged.fov) || 76)));
  merged.mouseSensitivity = Math.max(0.35, Math.min(2.4, Number(merged.mouseSensitivity) || 1.0));
  merged.masterVolume = Math.max(0, Math.min(1, Number.isFinite(Number(merged.masterVolume)) ? Number(merged.masterVolume) : 0.88));
  merged.hudScale = Math.max(0.8, Math.min(1.25, Number(merged.hudScale) || 1.0));
  merged.hudElementScale = Math.max(0.5, Math.min(1.0, Number(merged.hudElementScale) || 1.0));
  merged.hudOpacity = Math.max(0.35, Math.min(1.0, Number(merged.hudOpacity) || 0.92));

  // Crosshair customization
  const validCrosshairStyles = new Set(['cross', 'dot', 't_shape', 'circle', 'chevron', 'cross_dot']);
  if (!validCrosshairStyles.has(merged.crosshairStyle)) {
    merged.crosshairStyle = DEFAULT_GAME_SETTINGS.crosshairStyle;
  }
  if (typeof merged.crosshairColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(merged.crosshairColor)) {
    merged.crosshairColor = DEFAULT_GAME_SETTINGS.crosshairColor;
  }
  merged.crosshairSize = Math.max(3, Math.min(16, Number.isFinite(Number(merged.crosshairSize)) ? Number(merged.crosshairSize) : 7));
  merged.crosshairGap = Math.max(0, Math.min(14, Number.isFinite(Number(merged.crosshairGap)) ? Number(merged.crosshairGap) : 4));
  merged.crosshairThickness = Math.max(1, Math.min(4, Number.isFinite(Number(merged.crosshairThickness)) ? Number(merged.crosshairThickness) : 1.5));
  merged.crosshairOpacity = Math.max(0.25, Math.min(1.0, Number.isFinite(Number(merged.crosshairOpacity)) ? Number(merged.crosshairOpacity) : 0.85));
  merged.crosshairDynamic = typeof raw.crosshairDynamic === 'boolean' ? raw.crosshairDynamic : true;
  merged.crosshairCenterDot = typeof raw.crosshairCenterDot === 'boolean' ? raw.crosshairCenterDot : true;
  merged.crosshairOutline = typeof raw.crosshairOutline === 'boolean' ? raw.crosshairOutline : true;

  // Audio preset & mixer
  merged.audioPreset = raw.audioPreset === 'tv' || raw.audioPreset === 'headphones' ? raw.audioPreset : 'headphones';
  merged.sfxVolume = Math.max(0, Math.min(1, Number.isFinite(Number(merged.sfxVolume)) ? Number(merged.sfxVolume) : 0.9));
  merged.gunfireVolume = Math.max(0, Math.min(1, Number.isFinite(Number(merged.gunfireVolume)) ? Number(merged.gunfireVolume) : 1.0));
  merged.ambienceVolume = Math.max(0, Math.min(1, Number.isFinite(Number(merged.ambienceVolume)) ? Number(merged.ambienceVolume) : 0.72));
  merged.reverbAmount = Math.max(0, Math.min(1, Number.isFinite(Number(merged.reverbAmount)) ? Number(merged.reverbAmount) : 0.65));
  merged.spatialStrength = Math.max(0.2, Math.min(1.5, Number.isFinite(Number(merged.spatialStrength)) ? Number(merged.spatialStrength) : 1.0));

  // Optional HUD / Gameplay visibility toggles
  const hudToggleKeys: Array<keyof GameSettings> = [
    'showGroundItemRings',
    'showDamageIndicators',
    'showSubtitles',
    'showCompass',
    'showWorldMarkers',
    'showCrosshair',
    'showVitals',
    'showHotbar',
    'showInteractPrompts',
    'showStatusChips',
    'showDetectionArcs',
    'showHitMarker',
    'showBanners',
    'showTopInfoBar',
    'showChatBox',
    'showLeanIndicator',
  ];
  for (const key of hudToggleKeys) {
    (merged as unknown as Record<string, unknown>)[key] =
      typeof raw[key] === 'boolean' ? raw[key] : true;
  }

  return merged;
}
