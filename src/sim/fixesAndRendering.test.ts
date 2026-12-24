import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isHandgunHeldKey,
  resolvePlayerRigGunOffset,
} from '../engine/sharedHeldModels';
import { resolveLocationalGoreLimb } from './polishRules';
import {
  computePuddleMaskAlpha,
  generatePixelatedPuddlePattern,
  isRainWeatherActive,
  stepPuddleWetness,
} from '../engine/rainPuddles';
import {
  AA_MODE_OPTIONS,
  migrateLegacySettings,
  resolveEffectivePixelRatio,
  resolvePostProcessConfig,
  resolveWeatherQualityConfig,
} from './settingsConfig';
import {
  PURE_WEATHER_PRESETS,
  applyWeatherPreset,
  createInitialClimate,
} from './worldGen';

describe('fixesAndRendering', () => {
  it('seats handguns flush in hand while preserving long-gun offsets', () => {
    assert.equal(isHandgunHeldKey('wpn_pistol_9mm'), true);
    assert.equal(isHandgunHeldKey('wpn_revolver_38'), true);
    assert.equal(isHandgunHeldKey('wpn_1911'), true);
    assert.equal(isHandgunHeldKey('wpn_akm'), false);
    assert.equal(isHandgunHeldKey('wpn_trail_22lr'), false);
    assert.equal(isHandgunHeldKey('wpn_hunting_bow'), false);

    assert.deepEqual(resolvePlayerRigGunOffset('wpn_pistol_9mm'), { x: 0, y: 0, z: 0 });
    assert.deepEqual(resolvePlayerRigGunOffset('wpn_akm'), { x: 0, y: 0, z: 0.14 });
  });

  it('matches anatomical right-hand gore coordinates (+X left, -X right facing +Z)', () => {
    // Entity facing +Z (entYaw = 0): anatomical right is -X, anatomical left is +X
    const hitRight = resolveLocationalGoreLimb(-0.35, 1.15, 0.1, 0, 0, 0, 0, 1.82, false);
    const hitLeft = resolveLocationalGoreLimb(0.35, 1.15, 0.1, 0, 0, 0, 0, 1.82, false);
    assert.equal(hitRight, 'rightArm');
    assert.equal(hitLeft, 'leftArm');
  });

  it('supports sunny, cloudy, rain, and thunder weather presets', () => {
    for (const p of ['sunny', 'cloudy', 'rain', 'thunder'] as const) {
      assert.ok(PURE_WEATHER_PRESETS.includes(p), `Missing ${p} in PURE_WEATHER_PRESETS`);
    }
    const climate = createInitialClimate('sunny');
    assert.equal(climate.preset, 'sunny');
    assert.equal(climate.rainIntensity, 0);

    applyWeatherPreset(climate, 'cloudy', true, true);
    assert.equal(climate.preset, 'cloudy');
    assert.equal(climate.rainIntensity, 0);

    applyWeatherPreset(climate, 'rain', true, true);
    assert.equal(climate.preset, 'rain');
    assert.ok(climate.rainIntensity > 0.5);

    applyWeatherPreset(climate, 'thunder', true, true);
    assert.equal(climate.preset, 'thunder');
    assert.equal(climate.rainIntensity, 1.0);
  });

  it('accumulates and evaporates pixelated rain puddles accurately', () => {
    assert.equal(isRainWeatherActive('rain', 0.7), true);
    assert.equal(isRainWeatherActive('thunder', 1.0), true);
    assert.equal(isRainWeatherActive('sunny', 0), false);
    assert.equal(isRainWeatherActive('cloudy', 0), false);

    let wet = 0;
    for (let i = 0; i < 160; i++) wet = stepPuddleWetness(wet, 'thunder', 1.0, 0.1, true);
    assert.ok(wet > 0.9, `Expected puddles to fill during thunder, got ${wet}`);
    assert.ok(computePuddleMaskAlpha(wet, 12, 8) > 0);

    for (let i = 0; i < 900; i++) wet = stepPuddleWetness(wet, 'sunny', 0, 0.1, true);
    assert.equal(wet, 0);

    const disabledWet = stepPuddleWetness(0.8, 'thunder', 1.0, 0.25, false);
    assert.ok(disabledWet < 0.8);

    const pat = generatePixelatedPuddlePattern(24, 42);
    assert.equal(pat.length, 24 * 24);
    assert.ok(pat[12 * 24 + 12] > 0, 'Center of puddle mask should be opaque');
    assert.equal(pat[0], 0, 'Corner of puddle mask should be transparent');
  });

  it('exposes SMAA, SMAA 2x, Bloom, RTGI, AO (DX11/Vulkan), and Weather Quality settings', () => {
    assert.ok(AA_MODE_OPTIONS.some((o) => o.id === 'smaa'));
    assert.ok(AA_MODE_OPTIONS.some((o) => o.id === 'smaa2x'));

    const smaa2x = resolveEffectivePixelRatio(1, 1280, 720, 'native', 1, 'smaa2x', false);
    assert.equal(smaa2x, 1.35);

    const dx11 = resolvePostProcessConfig(
      { bloomEnabled: true, bloomIntensity: 0.5, rtgiQuality: 'high', ambientOcclusionMode: 'gtao', graphicsBackend: 'dx11' },
      false,
    );
    const dx12 = resolvePostProcessConfig(
      { bloomEnabled: true, bloomIntensity: 0.5, rtgiQuality: 'high', ambientOcclusionMode: 'gtao', graphicsBackend: 'dx12' },
      false,
    );
    const vk = resolvePostProcessConfig(
      { bloomEnabled: true, bloomIntensity: 0.5, rtgiQuality: 'high', ambientOcclusionMode: 'gtao', graphicsBackend: 'vulkan' },
      false,
    );
    assert.equal(dx11.backendProfile, 'dx11');
    assert.equal(dx12.backendProfile, 'dx12');
    assert.equal(vk.backendProfile, 'vulkan');
    assert.equal(dx11.bloomEnabled, true);
    assert.equal(dx12.aoEnabled, true);
    assert.equal(vk.aoEnabled, true);
    assert.ok(dx11.rtgiStrength > 0 && dx12.rtgiStrength > 0 && vk.rtgiStrength > 0);
    assert.ok(dx11.aoMaxDistance > vk.aoMaxDistance && vk.aoMaxDistance > dx12.aoMaxDistance);

    const sw = resolvePostProcessConfig(
      { bloomEnabled: true, bloomIntensity: 0.8, rtgiQuality: 'high', ambientOcclusionMode: 'gtao', graphicsBackend: 'vulkan' },
      true,
    );
    assert.equal(sw.bloomEnabled, false);
    assert.equal(sw.aoEnabled, false);
    assert.equal(sw.rtgiStrength, 0);

    const wLow = resolveWeatherQualityConfig('low');
    const wUltra = resolveWeatherQualityConfig('ultra');
    assert.ok(wUltra.maxPuddles > wLow.maxPuddles);
    assert.ok(wUltra.rippleTexSize > wLow.rippleTexSize);

    const migrated = migrateLegacySettings({
      antiAliasingMode: 'smaa2x',
      rtgiQuality: 'high',
      ambientOcclusionMode: 'gtao',
      weatherQuality: 'ultra',
      bloomEnabled: true,
      bloomIntensity: 2.5,
      rainPuddlesEnabled: true,
    });
    assert.equal(migrated.antiAliasingMode, 'smaa2x');
    assert.equal(migrated.rtgiQuality, 'high');
    assert.equal(migrated.ambientOcclusionMode, 'gtao');
    assert.equal(migrated.weatherQuality, 'ultra');
    assert.equal(migrated.bloomIntensity, 1);
  });
});
