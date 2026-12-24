'use strict';

/**
 * Shared Chromium / ANGLE Hardware GPU Switch Builder for SCARRED (Windows / Electron)
 *
 * Ensures the app binds directly to the user's discrete GPU (NVIDIA / AMD / Intel Arc)
 * using verified, stable Chromium ANGLE switches with no unsafe WebGPU or SwiftShader forcing.
 */

const VALID_BACKENDS = new Set(['auto', 'dx11', 'dx12', 'vulkan', 'opengl']);
const VALID_LATENCY = new Set(['off', 'on', 'boost']);

const DEFAULT_GPU_PREFS = Object.freeze({
  graphicsBackend: 'auto',
  vsyncEnabled: true,
  frameLimitFps: 0,
  nvidiaReflex: 'on',
  resolutionWidth: null,
  resolutionHeight: null,
  resolutionPreset: 'native',
  fullscreen: true,
  vulkanFailedOnce: false,
  dx12FailedOnce: false,
});

function sanitizeGpuPrefs(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const backend = VALID_BACKENDS.has(input.graphicsBackend) ? input.graphicsBackend : 'auto';
  const latency = VALID_LATENCY.has(input.nvidiaReflex) ? input.nvidiaReflex : 'on';
  const fps = Number.isFinite(Number(input.frameLimitFps))
    ? Math.max(0, Math.min(240, Math.round(Number(input.frameLimitFps))))
    : 0;
  const w = Number.isFinite(Number(input.resolutionWidth)) && Number(input.resolutionWidth) >= 640
    ? Math.round(Number(input.resolutionWidth))
    : null;
  const h = Number.isFinite(Number(input.resolutionHeight)) && Number(input.resolutionHeight) >= 360
    ? Math.round(Number(input.resolutionHeight))
    : null;

  return {
    graphicsBackend: backend,
    vsyncEnabled: input.vsyncEnabled !== false,
    frameLimitFps: fps,
    nvidiaReflex: latency,
    resolutionWidth: w,
    resolutionHeight: h,
    resolutionPreset: typeof input.resolutionPreset === 'string' ? input.resolutionPreset : 'native',
    fullscreen: input.fullscreen !== false,
    vulkanFailedOnce: Boolean(input.vulkanFailedOnce),
    dx12FailedOnce: Boolean(input.dx12FailedOnce),
  };
}

/**
 * Parses CLI overrides like `--backend=vulkan`, `--backend=dx11`, `--backend=opengl`, `--unlock-fps`
 */
function applyCliOverrides(prefs, argv) {
  const next = sanitizeGpuPrefs(prefs);
  const args = Array.isArray(argv) ? argv : [];
  for (const arg of args) {
    if (typeof arg !== 'string') continue;
    if (arg.startsWith('--backend=')) {
      const val = arg.slice('--backend='.length).trim().toLowerCase();
      if (val === 'd3d11') next.graphicsBackend = 'dx11';
      else if (val === 'd3d12' || val === 'd3d11on12' || val === 'dx12') next.graphicsBackend = 'dx12';
      else if (val === 'gl') next.graphicsBackend = 'opengl';
      else if (VALID_BACKENDS.has(val)) next.graphicsBackend = val;
    } else if (arg === '--unlock-fps' || arg === '--disable-vsync') {
      next.vsyncEnabled = false;
    } else if (arg === '--fullscreen') {
      next.fullscreen = true;
    } else if (arg === '--windowed') {
      next.fullscreen = false;
    }
  }
  return next;
}

/**
 * Resolves the active backend and exact Electron `app.commandLine.appendSwitch` entries.
 */
function buildChromiumGpuSwitches(rawPrefs, platform = process.platform) {
  const prefs = sanitizeGpuPrefs(rawPrefs);
  let effectiveBackend = prefs.graphicsBackend;

  // Automatic safety fallback if Vulkan or DX12 crashed the GPU process on the previous boot
  if (effectiveBackend === 'vulkan' && prefs.vulkanFailedOnce) {
    effectiveBackend = platform === 'win32' ? 'dx11' : 'opengl';
  } else if (effectiveBackend === 'dx12' && (prefs.dx12FailedOnce || platform !== 'win32')) {
    effectiveBackend = platform === 'win32' ? 'dx11' : 'opengl';
  }

  const switches = [
    ['enable-gpu-rasterization', null],
    ['ignore-gpu-blocklist', null],
    ['enable-accelerated-2d-canvas', null],
  ];

  // Keep renderer responsive during MP hosting / uncapped mode without forcing unnecessary background burn
  if (!prefs.vsyncEnabled || prefs.nvidiaReflex !== 'off') {
    switches.push(['disable-renderer-backgrounding', null]);
    switches.push(['disable-background-timer-throttling', null]);
    switches.push(['disable-backgrounding-occluded-windows', null]);
  }

  // Zero-copy breaks ANGLE-Vulkan swapchain sync on Windows NVIDIA GPUs (causes heavy stutter)
  if (effectiveBackend !== 'vulkan') {
    switches.push(['enable-zero-copy', null]);
  }

  // Force discrete NVIDIA / AMD GPU on Windows hybrid laptops & dual-GPU desktops
  if (prefs.nvidiaReflex !== 'off' || platform === 'win32') {
    switches.push(['force_high_performance_gpu', null]);
  }

  if (effectiveBackend === 'vulkan') {
    switches.push(['use-gl', 'angle']);
    switches.push(['use-angle', 'vulkan']);
    // Avoid experimental VulkanFromANGLE/DefaultANGLEVulkan which force Chromium's entire
    // Skia 2D compositor and DWM swapchain onto ANGLE-Vulkan and cause severe Windows stalls/flickers.
    switches.push(['enable-features', 'Vulkan']);
    switches.push(['disable-features', 'VulkanFromANGLE,DefaultANGLEVulkan']);
  } else if (effectiveBackend === 'dx12') {
    switches.push(['use-gl', 'angle']);
    switches.push(['use-angle', 'd3d11on12']);
  } else if (effectiveBackend === 'dx11') {
    switches.push(['use-gl', 'angle']);
    switches.push(['use-angle', 'd3d11']);
  } else if (effectiveBackend === 'opengl') {
    switches.push(['use-gl', 'angle']);
    switches.push(['use-angle', 'gl']);
  } else if (platform === 'win32') {
    // Auto on Windows binds directly to native DirectX 11 hardware via ANGLE
    switches.push(['use-gl', 'angle']);
    switches.push(['use-angle', 'd3d11']);
  }

  // Unlock full Windows hardware refresh / FPS only when VSync is explicitly off
  if (!prefs.vsyncEnabled) {
    switches.push(['disable-frame-rate-limit', null]);
    switches.push(['disable-gpu-vsync', null]);
  }

  // Hardware overlay promotion lowers DX11/GL latency, but stalls ANGLE-Vulkan on Windows 11
  if (platform === 'win32' && effectiveBackend !== 'vulkan') {
    switches.push(['enable-hardware-overlays', 'single-fullscreen,single-on-top,underlay']);
  }

  const cliFlags = switches.map(([key, val]) => (val === null ? `--${key}` : `--${key}=${val}`));

  return {
    effectiveBackend,
    fallbackTriggered:
      (prefs.graphicsBackend === 'vulkan' || prefs.graphicsBackend === 'dx12') &&
      effectiveBackend !== prefs.graphicsBackend,
    switches,
    cliFlags,
    prefs,
  };
}

module.exports = {
  DEFAULT_GPU_PREFS,
  sanitizeGpuPrefs,
  applyCliOverrides,
  buildChromiumGpuSwitches,
};
