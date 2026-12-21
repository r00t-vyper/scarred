import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getElectronChromiumFlags,
  migrateLegacySettings,
  resolveEffectivePixelRatio,
  resolveLeafConfig,
  resolvePresetBundle,
  resolveReflectionConfig,
  resolveShadowConfig,
  resolveTargetFrameIntervalMs,
  resolveTextureFilterSpec,
  detectDlssCapability,
  detectDlss4Capability,
  resolveUpscalerScale,
} from './settingsConfig';

describe('settingsConfig', () => {
  it('migrates legacy preset names and booleans cleanly', () => {
    const perf = migrateLegacySettings({
      graphicsPreset: 'performance' as never,
      shadowsEnabled: false,
      antiAliasing: false,
    });
    assert.equal(perf.graphicsPreset, 'low');
    assert.equal(perf.shadowQuality, 'off');
    assert.equal(perf.shadowsEnabled, false);
    assert.equal(perf.antiAliasingMode, 'off');
    assert.equal(perf.antiAliasing, false);
    assert.equal(perf.cloudQuality, 'flat');

    const bal = migrateLegacySettings({
      graphicsPreset: 'balanced' as never,
      shadowsEnabled: true,
      antiAliasing: true,
    });
    assert.equal(bal.graphicsPreset, 'medium');
    assert.equal(bal.shadowQuality, 'medium');
    assert.equal(bal.antiAliasingMode, 'fxaa');
  });

  it('resolves texture filtering levels and caps anisotropy to device max', () => {
    const nearest = resolveTextureFilterSpec('nearest', 16);
    assert.equal(nearest.albedoMagLinear, false);
    assert.equal(nearest.albedoMinMode, 'nearest');
    assert.equal(nearest.anisotropy, 1);

    const aniso16 = resolveTextureFilterSpec('aniso16', 4);
    assert.equal(aniso16.anisotropy, 4);
    assert.equal(aniso16.albedoMinMode, 'linear_mipmap_linear');

    const bilinear = resolveTextureFilterSpec('bilinear', 16);
    assert.equal(bilinear.albedoMinMode, 'linear');
    assert.equal(bilinear.detailMagLinear, true);
  });

  it('resolves shadow, reflection, and leaf tiers monotonically', () => {
    const sOff = resolveShadowConfig('off');
    const sLow = resolveShadowConfig('low');
    const sHigh = resolveShadowConfig('high');
    const sUltra = resolveShadowConfig('ultra');
    assert.equal(sOff.enabled, false);
    assert.equal(sLow.type, 'basic');
    assert.ok(sHigh.mapSize >= sLow.mapSize);
    assert.ok(sUltra.mapSize > sHigh.mapSize);

    const rOff = resolveReflectionConfig('off');
    const rHigh = resolveReflectionConfig('high');
    assert.equal(rOff.envEnabled, false);
    assert.ok(rHigh.envIntensity > rOff.envIntensity);
    assert.ok(rHigh.waterEnvIntensity > rOff.waterEnvIntensity);

    const lLow = resolveLeafConfig('low');
    const lUltra = resolveLeafConfig('ultra');
    assert.equal(lLow.maxActiveLeaves, 0);
    assert.ok(lUltra.maxActiveLeaves > 30);
    assert.ok(lUltra.cutoutShadowDistCapSq > lLow.cutoutShadowDistCapSq);
  });

  it('computes effective pixel ratio for resolutions, scale, and SSAA', () => {
    const native = resolveEffectivePixelRatio(1, 1280, 720, 'native', 1, 'off', false);
    assert.equal(native, 1);

    const ssaa = resolveEffectivePixelRatio(1, 1280, 720, 'native', 1, 'supersample', false);
    assert.equal(ssaa, 1.25);

    const qhdOn720 = resolveEffectivePixelRatio(1, 1280, 720, '2560x1440', 1, 'off', false);
    assert.equal(qhdOn720, 2);

    const halfScale = resolveEffectivePixelRatio(1, 1280, 720, 'native', 0.5, 'off', false);
    assert.equal(halfScale, 0.5);
  });

  it('generates Electron Chromium flags for DX11, Vulkan, OpenGL, and frame limits', () => {
    const vk = getElectronChromiumFlags({
      graphicsBackend: 'vulkan',
      vsyncEnabled: false,
      frameLimitFps: 144,
      nvidiaReflex: 'boost',
    });
    assert.ok(vk.includes('--use-angle=vulkan'));
    assert.ok(vk.includes('--disable-frame-rate-limit'));
    assert.ok(vk.includes('--force_high_performance_gpu'));

    const dx = getElectronChromiumFlags({
      graphicsBackend: 'dx11',
      vsyncEnabled: true,
      frameLimitFps: 60,
      nvidiaReflex: 'off',
    });
    assert.ok(dx.includes('--use-angle=d3d11'));
    assert.ok(!dx.includes('--disable-frame-rate-limit'));

    assert.equal(resolveTargetFrameIntervalMs(60, true), 1000 / 60);
    assert.equal(resolveTargetFrameIntervalMs(0, true), 0);
    assert.equal(resolvePresetBundle('low').cloudQuality, 'flat');
  });

  it('resolves FSR 3 scales and gates NVIDIA DLSS 4 RTX tiers honestly', () => {
    assert.equal(resolveUpscalerScale('ultra_perf'), 0.5);
    assert.equal(resolveUpscalerScale('performance'), 0.59);
    assert.equal(resolveUpscalerScale('balanced'), 0.67);
    assert.equal(resolveUpscalerScale('quality'), 0.77);
    assert.equal(resolveUpscalerScale('native_aa'), 1.0);

    const amd = detectDlssCapability('ANGLE (AMD, Radeon RX 7800 XT Direct3D11)');
    assert.equal(amd.supported, false);
    assert.equal(amd.isNvidiaGpu, false);
    assert.equal(amd.rtxSeries, 0);
    assert.equal(amd.maxMfgFactor, 1);

    const gtx = detectDlssCapability('ANGLE (NVIDIA, GeForce GTX 1080 Ti Direct3D11)');
    assert.equal(gtx.supported, false);
    assert.equal(gtx.isNvidiaGpu, true);
    assert.equal(gtx.isRtxGpu, false);
    assert.equal(gtx.rtxSeries, 0);

    const rtx3080 = detectDlss4Capability('ANGLE (NVIDIA, GeForce RTX 3080 Direct3D11)', true, true);
    assert.equal(rtx3080.supported, true);
    assert.equal(rtx3080.rtxSeries, 30);
    assert.equal(rtx3080.mfgSupported, false);
    assert.equal(rtx3080.maxMfgFactor, 1);

    const rtx4080NoDll = detectDlss4Capability('ANGLE (NVIDIA, GeForce RTX 4080 Direct3D11)', false, false);
    assert.equal(rtx4080NoDll.supported, false);
    assert.equal(rtx4080NoDll.isRtxGpu, true);
    assert.equal(rtx4080NoDll.rtxSeries, 40);
    assert.equal(rtx4080NoDll.maxMfgFactor, 2);

    const rtx4080Ready = detectDlss4Capability('ANGLE (NVIDIA, GeForce RTX 4080 Direct3D11)', true, true);
    assert.equal(rtx4080Ready.supported, true);
    assert.equal(rtx4080Ready.mfgSupported, true);
    assert.equal(rtx4080Ready.maxMfgFactor, 2);

    const rtx5090SrOnly = detectDlss4Capability('ANGLE (NVIDIA, GeForce RTX 5090 Direct3D11)', true, false);
    assert.equal(rtx5090SrOnly.supported, true);
    assert.equal(rtx5090SrOnly.rtxSeries, 50);
    assert.equal(rtx5090SrOnly.mfgSupported, false);
    assert.equal(rtx5090SrOnly.maxMfgFactor, 4);

    const rtx5090Full = detectDlss4Capability('ANGLE (NVIDIA, GeForce RTX 5090 Direct3D11)', true, true);
    assert.equal(rtx5090Full.supported, true);
    assert.equal(rtx5090Full.mfgSupported, true);
    assert.equal(rtx5090Full.maxMfgFactor, 4);

    const migrated = migrateLegacySettings({ fsrFrameGen: true, dlssMultiFrameGen: '99x' as never });
    assert.equal(migrated.fsrFrameGen, true);
    assert.equal(migrated.fsrFrameGenMode, '2x');
    assert.equal(migrated.dlssMultiFrameGen, 'off');

    const migrated3x = migrateLegacySettings({ fsrFrameGenMode: '3x' });
    assert.equal(migrated3x.fsrFrameGen, true);
    assert.equal(migrated3x.fsrFrameGenMode, '3x');

    const migratedBad = migrateLegacySettings({ fsrFrameGenMode: '9x' as never, fsrFrameGen: false });
    assert.equal(migratedBad.fsrFrameGen, false);
    assert.equal(migratedBad.fsrFrameGenMode, 'off');
  });
});
