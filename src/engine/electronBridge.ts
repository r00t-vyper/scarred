/**
 * Optional Windows / Electron Desktop Bridge
 *
 * When SCARRED is packaged as a Windows desktop app via Electron, the preload
 * script can expose `window.scarredElectron` to handle native display controls
 * (window resolution, VSync, frame pacing, NVIDIA Reflex hint, and ANGLE
 * Vulkan / DirectX 11 / OpenGL backend switching). In normal web browsers,
 * every helper safely no-ops without errors.
 */

import {
  DisplayResolutionPreset,
  FrameLimitOption,
  GameSettings,
  GraphicsBackendApi,
  NvidiaReflexMode,
} from '../sim/uiTypes';
import { getElectronChromiumFlags, resolveResolutionDimensions } from '../sim/settingsConfig';

export interface NativeUpscalerStatus {
  baseDir: string;
  dlssBinDir?: string;
  fsr3: {
    webgl2RuntimeActive: boolean;
    shadersPresent: boolean;
    nativeDx12Present: boolean;
    files: Record<string, boolean>;
  };
  dlss4: {
    nativeNgxPresent: boolean;
    frameGenDllPresent: boolean;
    rayReconDllPresent: boolean;
    streamlineInterposerPresent: boolean;
    files: Record<string, boolean>;
  };
  reflex2?: {
    reflexDllPresent: boolean;
    streamlineInterposerPresent: boolean;
    files: Record<string, boolean>;
  };
  error?: string;
}

export interface UpscalerDownloadProgress {
  state: 'checking' | 'downloading' | 'ready' | 'error';
  file?: string;
  receivedBytes?: number;
  totalBytes?: number;
  percent: number;
  doneCount: number;
  totalCount: number;
  targetDir?: string;
  error?: string;
  status?: NativeUpscalerStatus;
}

export interface ScarredElectronBridge {
  setVSync?: (enabled: boolean) => void | Promise<void>;
  setFrameLimit?: (fps: FrameLimitOption) => void | Promise<void>;
  setResolution?: (width: number | null, height: number | null, preset: DisplayResolutionPreset) => void | Promise<void>;
  setLatencyMode?: (mode: NvidiaReflexMode) => void | Promise<void>;
  setGraphicsBackend?: (api: GraphicsBackendApi, chromiumFlags: string[]) => void | Promise<void>;
  setFullscreen?: (fullscreen: boolean) => void | Promise<void>;
  isFullscreen?: () => Promise<boolean>;
  onFullscreenChange?: (callback: (isFullscreen: boolean) => void) => () => void;
  getGpuInfo?: () => Promise<{
    effectiveBackend: GraphicsBackendApi;
    fallbackTriggered: boolean;
    cliFlags: string[];
    features?: Record<string, string>;
    gpuDevice?: Array<{ vendorId?: number; deviceId?: number; active?: boolean; description?: string }>;
  }>;
  getUpscalerStatus?: () => Promise<NativeUpscalerStatus>;
  ensureUpscalerDlls?: () => Promise<NativeUpscalerStatus>;
  onUpscalerDownloadProgress?: (callback: (progress: UpscalerDownloadProgress) => void) => () => void;
  ensureReflex2Dlls?: () => Promise<NativeUpscalerStatus>;
  onReflex2DownloadProgress?: (callback: (progress: UpscalerDownloadProgress) => void) => () => void;
  startHostServer?: (options: {
    seed?: number;
    worldName?: string;
    weatherPreset?: string;
    startingBiome?: string;
    startingTime?: string;
    playMode?: 'survival' | 'creative';
    difficulty?: string;
    lootDifficulty?: string;
    pvpEnabled?: boolean;
    maxPlayers?: number;
    password?: string;
  }) => Promise<{ ok: boolean; port?: number; wsUrl?: string; error?: string }>;
  stopHostServer?: () => Promise<{ ok: boolean }>;
  getHostStatus?: () => Promise<{ running: boolean; port?: number; wsUrl?: string }>;
  relaunch?: (chromiumFlags: string[]) => void | Promise<void>;
  quitApp?: () => void | Promise<void>;
  platform?: string;
}

declare global {
  interface Window {
    scarredElectron?: ScarredElectronBridge;
  }
}

export function getElectronBridge(): ScarredElectronBridge | null {
  if (typeof window === 'undefined') return null;
  return window.scarredElectron ?? null;
}

export function isElectronRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.scarredElectron) return true;
  if (typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent)) {
    return true;
  }
  return false;
}

export function pushDisplaySettingsToElectron(settings: GameSettings): void {
  const bridge = getElectronBridge();
  if (!bridge) return;
  const dims = resolveResolutionDimensions(settings.resolutionPreset);
  const flags = getElectronChromiumFlags(settings);
  try {
    bridge.setVSync?.(settings.vsyncEnabled);
    bridge.setFrameLimit?.(settings.frameLimitFps);
    bridge.setResolution?.(dims?.width ?? null, dims?.height ?? null, settings.resolutionPreset);
    bridge.setLatencyMode?.(settings.nvidiaReflex);
    bridge.setGraphicsBackend?.(settings.graphicsBackend, flags);
  } catch {
    // Ignore IPC errors in mismatched host builds
  }
}

export function requestElectronRelaunch(settings: GameSettings): boolean {
  const bridge = getElectronBridge();
  if (!bridge?.relaunch) return false;
  try {
    bridge.relaunch(getElectronChromiumFlags(settings));
    return true;
  } catch {
    return false;
  }
}

export function detectWebGLRendererString(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const unmasked = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').trim();
      if (unmasked) return unmasked;
    }
    const base = String(gl.getParameter(gl.RENDERER) || '').trim();
    return base || 'WebGL Renderer';
  } catch {
    return 'WebGL Renderer';
  }
}

export function detectBackendFromRendererString(rendererStr: string): GraphicsBackendApi {
  const lower = rendererStr.toLowerCase();
  if (lower.includes('vulkan')) return 'vulkan';
  if (lower.includes('d3d11on12') || lower.includes('direct3d12') || lower.includes('d3d12') || lower.includes('dx12')) {
    return 'dx12';
  }
  if (lower.includes('direct3d11') || lower.includes('d3d11') || lower.includes('directx')) return 'dx11';
  if (lower.includes('opengl') || /\bgl\b/.test(lower) || lower.includes('mesa')) return 'opengl';
  return 'auto';
}
