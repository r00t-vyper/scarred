import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { getElectronChromiumFlags } from './settingsConfig';

const require = createRequire(import.meta.url);
const {
  applyCliOverrides,
  buildChromiumGpuSwitches,
  sanitizeGpuPrefs,
} = require('../../electron/gpuFlags.cjs');

describe('electron/gpuFlags.cjs', () => {
  it('binds DirectX 11 and discrete GPU acceleration on Windows by default', () => {
    const res = buildChromiumGpuSwitches(sanitizeGpuPrefs({ graphicsBackend: 'auto' }), 'win32');
    assert.equal(res.effectiveBackend, 'auto');
    assert.ok(res.cliFlags.includes('--use-gl=angle'));
    assert.ok(res.cliFlags.includes('--use-angle=d3d11'));
    assert.ok(res.cliFlags.includes('--force_high_performance_gpu'));
    assert.ok(res.cliFlags.includes('--enable-zero-copy'));
    assert.ok(res.cliFlags.includes('--enable-hardware-overlays=single-fullscreen,single-on-top,underlay'));
  });

  it('enables full Vulkan ANGLE pipeline and matches renderer settingsConfig flags', () => {
    const res = buildChromiumGpuSwitches(
      sanitizeGpuPrefs({ graphicsBackend: 'vulkan', vsyncEnabled: false, frameLimitFps: 165, nvidiaReflex: 'boost' }),
      'win32',
    );
    assert.equal(res.effectiveBackend, 'vulkan');
    assert.equal(res.fallbackTriggered, false);
    assert.ok(res.cliFlags.includes('--use-angle=vulkan'));
    assert.ok(res.cliFlags.includes('--enable-features=Vulkan'));
    assert.ok(res.cliFlags.includes('--disable-frame-rate-limit'));
    assert.ok(res.cliFlags.includes('--disable-gpu-vsync'));

    const tsFlags = getElectronChromiumFlags({
      graphicsBackend: 'vulkan',
      vsyncEnabled: false,
      frameLimitFps: 165,
      nvidiaReflex: 'boost',
    });
    for (const f of tsFlags) {
      assert.ok(res.cliFlags.includes(f), `Expected Electron launcher flag parity for ${f}`);
    }
  });

  it('enables DirectX 12 (d3d11on12) ANGLE pipeline for Reflex 2 and matches settingsConfig flags', () => {
    const res = buildChromiumGpuSwitches(
      sanitizeGpuPrefs({ graphicsBackend: 'dx12', vsyncEnabled: false, frameLimitFps: 0, nvidiaReflex: 'boost' }),
      'win32',
    );
    assert.equal(res.effectiveBackend, 'dx12');
    assert.equal(res.fallbackTriggered, false);
    assert.ok(res.cliFlags.includes('--use-angle=d3d11on12'));
    assert.ok(res.cliFlags.includes('--enable-hardware-overlays=single-fullscreen,single-on-top,underlay'));
    const tsFlags = getElectronChromiumFlags({
      graphicsBackend: 'dx12',
      vsyncEnabled: false,
      frameLimitFps: 0,
      nvidiaReflex: 'boost',
    });
    assert.ok(tsFlags.includes('--use-angle=d3d11on12'));
  });

  it('automatically falls back from Vulkan and DX12 to DirectX 11 on Windows after a GPU crash flag', () => {
    const res = buildChromiumGpuSwitches(
      { graphicsBackend: 'vulkan', vulkanFailedOnce: true },
      'win32',
    );
    assert.equal(res.effectiveBackend, 'dx11');
    assert.equal(res.fallbackTriggered, true);
    assert.ok(res.cliFlags.includes('--use-angle=d3d11'));

    const dx12Res = buildChromiumGpuSwitches(
      { graphicsBackend: 'dx12', dx12FailedOnce: true },
      'win32',
    );
    assert.equal(dx12Res.effectiveBackend, 'dx11');
    assert.equal(dx12Res.fallbackTriggered, true);
    assert.ok(dx12Res.cliFlags.includes('--use-angle=d3d11'));
  });

  it('applies CLI launcher overrides for DX11, DX12, Vulkan, OpenGL, and unlocked FPS', () => {
    const vk = applyCliOverrides({}, ['--backend=vulkan', '--unlock-fps']);
    assert.equal(vk.graphicsBackend, 'vulkan');
    assert.equal(vk.vsyncEnabled, false);

    const dx = applyCliOverrides({}, ['--backend=d3d11']);
    assert.equal(dx.graphicsBackend, 'dx11');

    const dx12 = applyCliOverrides({}, ['--backend=d3d12']);
    assert.equal(dx12.graphicsBackend, 'dx12');

    const gl = applyCliOverrides({}, ['--backend=gl']);
    assert.equal(gl.graphicsBackend, 'opengl');

    const fsDefault = sanitizeGpuPrefs({});
    assert.equal(fsDefault.fullscreen, true);
    assert.equal(applyCliOverrides({}, ['--windowed']).fullscreen, false);
    assert.equal(applyCliOverrides({ fullscreen: false }, ['--fullscreen']).fullscreen, true);
  });
});
