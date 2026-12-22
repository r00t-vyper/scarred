/**
 * Pixelated Dynamic Rain Puddle & Lightning Strike System
 *
 * - Puddles form during rain, thunder, and squall weather and evaporate smoothly once skies clear.
 * - Uses crisp NearestFilter procedural textures with animated pixelated raindrop ripple rings
 *   and pixelated sky/cloud/sun/lightning reflections matching the game's voxel texel scale.
 * - Scales puddle count, ripple texture resolution, update cadence, and reflection sheen with WeatherQuality.
 */

import * as THREE from 'three';
import { WeatherPreset } from '../sim/worldGen';
import { WeatherQuality } from '../sim/uiTypes';
import { resolveWeatherQualityConfig } from '../sim/settingsConfig';

export interface PuddlePlacementSample {
  x: number;
  y: number;
  z: number;
  size: number;
  rotY: number;
  seed: number;
}

/** Returns true when current weather actively fills/sustains rain puddles. */
export function isRainWeatherActive(preset: WeatherPreset | string, rainIntensity: number): boolean {
  return (
    preset === 'rain' ||
    preset === 'thunder' ||
    preset === 'squall' ||
    rainIntensity > 0.22
  );
}

/** Pure wetness accumulator for rain puddles (0..1). */
export function stepPuddleWetness(
  currentWetness: number,
  preset: WeatherPreset | string,
  rainIntensity: number,
  dt: number,
  enabled: boolean,
): number {
  const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0));
  const cur = Math.max(0, Math.min(1, Number.isFinite(currentWetness) ? currentWetness : 0));
  if (!enabled) {
    return Math.max(0, cur - safeDt * 0.6);
  }
  const active = isRainWeatherActive(preset, rainIntensity);
  if (active) {
    const target = preset === 'thunder' ? 1.0 : preset === 'squall' ? 0.92 : Math.max(0.55, Math.min(1, rainIntensity + 0.15));
    const fillRate = preset === 'thunder' ? 0.26 : 0.16;
    return Math.min(target, cur + safeDt * fillRate);
  }
  const dryRate = preset === 'sunny' ? 0.085 : preset === 'clear' || preset === 'noon' ? 0.05 : 0.025;
  return Math.max(0, cur - safeDt * dryRate);
}

/** Deterministic spatial hash in [0,1) for puddle placement and pixelated mask cells. */
function hash2i(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Computes crisp opacity alpha for a puddle given global wetness and world cell. */
export function computePuddleMaskAlpha(wetness: number, worldX: number, worldZ: number): number {
  const w = Math.max(0, Math.min(1, wetness));
  if (w <= 0.04) return 0;
  const h = hash2i(Math.floor(worldX * 0.25), Math.floor(worldZ * 0.25), 9173);
  const threshold = 0.22 + h * 0.45;
  const t = Math.max(0, Math.min(1, (w - (threshold - 0.28)) / 0.35));
  return t * Math.min(1, 0.38 + w * 0.56);
}

/** Generates a deterministic pixelated puddle silhouette alpha mask (0..255). */
export function generatePixelatedPuddlePattern(size: number, seed = 42): Uint8Array {
  const n = Math.max(8, Math.min(64, Math.floor(size)));
  const out = new Uint8Array(n * n);
  const half = (n - 1) * 0.5;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const angle = Math.atan2(dy, dx);
      const lobe =
        0.72 +
        0.14 * Math.sin(angle * 3.0 + seed * 0.37) +
        0.10 * Math.cos(angle * 5.0 - seed * 0.71) +
        (hash2i(x, y, seed) - 0.5) * 0.16;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < lobe) {
        const edge = Math.max(0, Math.min(1, (lobe - dist) / 0.24));
        // Quantized 3-step voxel-style alpha edge for crisp retro pixel look
        const stepped = edge > 0.66 ? 1.0 : edge > 0.3 ? 0.72 : 0.42;
        out[y * n + x] = Math.round(stepped * 255);
      } else {
        out[y * n + x] = 0;
      }
    }
  }
  return out;
}

const MAX_PUDDLE_INSTANCES = 96;

export class RainPuddleSystem {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private geo: THREE.PlaneGeometry;
  private mat: THREE.MeshStandardMaterial;
  private tex: THREE.DataTexture;
  private texData: Uint8Array;
  private texSize = 24;
  private maskAlpha: Uint8Array;
  private dummy = new THREE.Object3D();

  private slots: Array<{ gx: number; gz: number; y: number; size: number; rotY: number; seed: number; visible: boolean }> = [];
  private activeCount = 60;
  private quality: WeatherQuality = 'high';
  private enabled = true;
  private wetness = 0;
  private elapsed = 0;
  private updateAccum = 0;
  private lastCellX = 999999;
  private lastCellZ = 999999;

  // Jagged vertical lightning bolt mesh for thunderstorms
  private boltLine: THREE.Line;
  private boltGeo: THREE.BufferGeometry;
  private boltMat: THREE.LineBasicMaterial;
  private boltTimer = 0;
  private nextBoltCooldown = 4.5;
  private flashIntensity = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = 'rain_puddle_system';
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.rotateX(-Math.PI * 0.5);

    this.texSize = 24;
    this.maskAlpha = generatePixelatedPuddlePattern(this.texSize, 42);
    this.texData = new Uint8Array(this.texSize * this.texSize * 4);
    this.tex = new THREE.DataTexture(this.texData, this.texSize, this.texSize, THREE.RGBAFormat);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.minFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;

    this.mat = new THREE.MeshStandardMaterial({
      map: this.tex,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      roughness: 0.14,
      metalness: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      emissive: new THREE.Color(0x283644),
      emissiveIntensity: 0.18,
    });

    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, MAX_PUDDLE_INSTANCES);
    this.mesh.name = 'rain_puddles_instanced';
    this.mesh.count = 0;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    // Lightning bolt geometry (10 jagged segments)
    const pts = new Float32Array(12 * 3);
    this.boltGeo = new THREE.BufferGeometry();
    this.boltGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.boltMat = new THREE.LineBasicMaterial({
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.boltLine = new THREE.Line(this.boltGeo, this.boltMat);
    this.boltLine.name = 'thunder_lightning_bolt';
    this.boltLine.visible = false;
    this.boltLine.frustumCulled = false;
    this.group.add(this.boltLine);

    scene.add(this.group);
    this.paintDynamicTexture(0.5, 0x5c7084, 0);
  }

  getWetness(): number {
    return this.wetness;
  }

  getLightningFlash(): number {
    return this.flashIntensity;
  }

  setConfig(enabled: boolean, quality: WeatherQuality): void {
    const cfg = resolveWeatherQualityConfig(quality);
    this.enabled = enabled;
    this.quality = quality;
    this.activeCount = Math.min(MAX_PUDDLE_INSTANCES, cfg.maxPuddles);
    this.mat.envMapIntensity = 0.55 + cfg.reflectionStrength * 0.9;
    if (cfg.rippleTexSize !== this.texSize) {
      this.texSize = cfg.rippleTexSize;
      this.maskAlpha = generatePixelatedPuddlePattern(this.texSize, 42);
      this.texData = new Uint8Array(this.texSize * this.texSize * 4);
      this.tex.dispose();
      this.tex = new THREE.DataTexture(this.texData, this.texSize, this.texSize, THREE.RGBAFormat);
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.tex.magFilter = THREE.NearestFilter;
      this.tex.minFilter = THREE.NearestFilter;
      this.tex.generateMipmaps = false;
      this.mat.map = this.tex;
      this.mat.needsUpdate = true;
    }
    this.lastCellX = 999999; // force refresh positions
  }

  private paintDynamicTexture(rainIntensity: number, skyHex: number, flashBoost: number): void {
    const n = this.texSize;
    const t = this.elapsed;
    const sr = (skyHex >> 16) & 255;
    const sg = (skyHex >> 8) & 255;
    const sb = skyHex & 255;
    const qCfg = resolveWeatherQualityConfig(this.quality);
    const refl = qCfg.reflectionStrength;

    // 3 deterministic pixelated expanding raindrop rings
    const r1t = (t * 1.45) % 1.0;
    const r2t = (t * 1.45 + 0.37) % 1.0;
    const r3t = (t * 1.45 + 0.71) % 1.0;
    const rings = [
      { cx: 0.33 + Math.sin(Math.floor(t * 1.45) * 3.1) * 0.14, cy: 0.38 + Math.cos(Math.floor(t * 1.45) * 2.7) * 0.14, rad: r1t * 0.42, fade: (1 - r1t) * rainIntensity },
      { cx: 0.66 + Math.sin(Math.floor(t * 1.45 + 0.37) * 5.2) * 0.12, cy: 0.56 + Math.cos(Math.floor(t * 1.45 + 0.37) * 1.9) * 0.12, rad: r2t * 0.38, fade: (1 - r2t) * rainIntensity },
      { cx: 0.48 + Math.cos(Math.floor(t * 1.45 + 0.71) * 4.3) * 0.16, cy: 0.70 + Math.sin(Math.floor(t * 1.45 + 0.71) * 3.6) * 0.10, rad: r3t * 0.34, fade: (1 - r3t) * rainIntensity },
    ];

    for (let y = 0; y < n; y++) {
      const ny = y / (n - 1);
      for (let x = 0; x < n; x++) {
        const idx = y * n + x;
        const alpha = this.maskAlpha[idx];
        const o = idx * 4;
        if (alpha === 0) {
          this.texData[o] = 0;
          this.texData[o + 1] = 0;
          this.texData[o + 2] = 0;
          this.texData[o + 3] = 0;
          continue;
        }
        const nx = x / (n - 1);
        // Pixelated sky/cloud reflection bands matching voxel texture aesthetics
        const cloudBand =
          Math.floor((Math.sin(nx * 5.2 + t * 0.55) * 0.5 + Math.cos(ny * 4.1 - t * 0.32) * 0.5 + 1.0) * 1.9) / 3.8;
        const skyMix = (0.36 + cloudBand * 0.48) * refl;
        let r = 24 + sr * skyMix * 0.78;
        let g = 34 + sg * skyMix * 0.82;
        let b = 46 + sb * skyMix * 0.90;

        // Sharp quantized rim darkening so puddles read clearly against wet dirt/asphalt
        if (alpha < 150) {
          r *= 0.62;
          g *= 0.65;
          b *= 0.70;
        }

        // Crisp pixelated concentric raindrop ripple highlight
        for (let k = 0; k < 3; k++) {
          const rg = rings[k];
          if (rg.fade <= 0.04) continue;
          const dx = nx - rg.cx;
          const dy = ny - rg.cy;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (Math.abs(d - rg.rad) < 1.1 / n) {
            const boost = rg.fade * 105;
            r += boost * 0.85;
            g += boost * 0.92;
            b += boost;
          }
        }

        // Lightning flash sheen in pixelated puddles
        if (flashBoost > 0.01) {
          const fl = flashBoost * (150 + cloudBand * 80);
          r += fl * 0.88;
          g += fl * 0.94;
          b += fl;
        }

        this.texData[o] = Math.max(0, Math.min(255, Math.round(r)));
        this.texData[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
        this.texData[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
        this.texData[o + 3] = alpha;
      }
    }
    this.tex.needsUpdate = true;
  }

  private triggerLightningBolt(playerX: number, playerY: number, playerZ: number): number {
    const angle = Math.random() * Math.PI * 2;
    const dist = 42 + Math.random() * 58;
    const bx = playerX + Math.cos(angle) * dist;
    const bz = playerZ + Math.sin(angle) * dist;
    const topY = playerY + 72;
    const botY = playerY - 4;
    const posAttr = this.boltGeo.getAttribute('position') as THREE.BufferAttribute;
    const segs = 11;
    let cx = bx;
    let cz = bz;
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const y = topY + (botY - topY) * f;
      if (i > 0 && i < segs) {
        cx += (Math.random() - 0.5) * 6.5;
        cz += (Math.random() - 0.5) * 6.5;
      }
      posAttr.setXYZ(i, cx, y, cz);
    }
    posAttr.needsUpdate = true;
    this.boltTimer = 0.24 + Math.random() * 0.14;
    this.flashIntensity = 0.95;
    this.boltLine.visible = true;
    this.boltMat.opacity = 1.0;
    return Math.max(0.35, Math.min(1.2, 1.25 - dist / 110));
  }

  update(params: {
    dt: number;
    playerX: number;
    playerY: number;
    playerZ: number;
    preset: WeatherPreset;
    rainIntensity: number;
    skyHex: number;
    sampleGroundY: (wx: number, wz: number) => number | null;
    onThunderStrike?: (intensity: number) => void;
  }): void {
    const { dt, playerX, playerY, playerZ, preset, rainIntensity, skyHex, sampleGroundY, onThunderStrike } = params;
    const safeDt = Math.max(0, Math.min(0.1, dt));
    this.elapsed += safeDt;

    this.wetness = stepPuddleWetness(this.wetness, preset, rainIntensity, safeDt, this.enabled);

    // Step thunderstorm lightning strikes
    if (this.boltTimer > 0) {
      this.boltTimer = Math.max(0, this.boltTimer - safeDt);
      const flick = this.boltTimer > 0.14 ? 1.0 : this.boltTimer / 0.14;
      this.boltMat.opacity = flick;
      if (this.boltTimer <= 0) this.boltLine.visible = false;
    }
    if (this.flashIntensity > 0) {
      this.flashIntensity = Math.max(0, this.flashIntensity - safeDt * 3.6);
    }

    if (preset === 'thunder' || (preset === 'squall' && Math.random() < 0.08 * safeDt)) {
      this.nextBoltCooldown -= safeDt;
      if (this.nextBoltCooldown <= 0) {
        this.nextBoltCooldown = preset === 'thunder' ? 3.8 + Math.random() * 6.5 : 14 + Math.random() * 14;
        const intensity = this.triggerLightningBolt(playerX, playerY, playerZ);
        onThunderStrike?.(intensity);
      }
    } else {
      this.nextBoltCooldown = Math.min(this.nextBoltCooldown, 2.5);
    }

    if (this.wetness <= 0.02 || !this.enabled) {
      this.mesh.visible = false;
      this.mat.opacity = 0;
      return;
    }
    this.mesh.visible = true;
    this.mat.opacity = Math.min(0.92, this.wetness * 0.88);
    this.mat.emissive.setHex(skyHex).multiplyScalar(0.32);
    this.mat.emissiveIntensity = 0.16 + this.flashIntensity * 1.4;

    // Refresh pixelated puddle texture on weather quality cadence
    const qCfg = resolveWeatherQualityConfig(this.quality);
    this.updateAccum += safeDt;
    if (this.updateAccum >= qCfg.updateIntervalSec || this.flashIntensity > 0.2) {
      this.updateAccum = 0;
      this.paintDynamicTexture(Math.max(0.15, rainIntensity), skyHex, this.flashIntensity);
    }

    // Re-scatter grounded puddle slots when player moves to a new 4m grid cell
    const cellX = Math.floor(playerX / 4);
    const cellZ = Math.floor(playerZ / 4);
    if (cellX !== this.lastCellX || cellZ !== this.lastCellZ) {
      this.lastCellX = cellX;
      this.lastCellZ = cellZ;
      this.slots.length = 0;
      const radiusCells = Math.ceil(Math.sqrt(this.activeCount) * 0.95) + 1;
      for (let dz = -radiusCells; dz <= radiusCells && this.slots.length < this.activeCount; dz++) {
        for (let dx = -radiusCells; dx <= radiusCells && this.slots.length < this.activeCount; dx++) {
          const gx = cellX + dx;
          const gz = cellZ + dz;
          const pick = hash2i(gx, gz, 3311);
          if (pick > 0.56) continue;
          const wx = (gx + 0.2 + hash2i(gx, gz, 17) * 0.6) * 4;
          const wz = (gz + 0.2 + hash2i(gx, gz, 31) * 0.6) * 4;
          const gy = sampleGroundY(wx, wz);
          if (gy === null || !Number.isFinite(gy)) continue;
          // Ensure gentle local flatness (avoid sticking off vertical cliff edges)
          const g1 = sampleGroundY(wx + 0.6, wz);
          const g2 = sampleGroundY(wx - 0.6, wz);
          const g3 = sampleGroundY(wx, wz + 0.6);
          const g4 = sampleGroundY(wx, wz - 0.6);
          if (
            g1 === null || g2 === null || g3 === null || g4 === null ||
            Math.max(Math.abs(g1 - gy), Math.abs(g2 - gy), Math.abs(g3 - gy), Math.abs(g4 - gy)) > 0.26
          ) {
            continue;
          }
          const size = 1.15 + hash2i(gx, gz, 53) * 1.95;
          const rotY = hash2i(gx, gz, 79) * Math.PI * 2;
          this.slots.push({ gx: wx, gz: wz, y: gy + 0.018, size, rotY, seed: Math.floor(pick * 1000), visible: true });
        }
      }
      let outIdx = 0;
      for (let i = 0; i < this.slots.length && outIdx < this.activeCount; i++) {
        const s = this.slots[i];
        const alpha = computePuddleMaskAlpha(Math.max(0.5, this.wetness), s.gx, s.gz);
        if (alpha <= 0.02) continue;
        this.dummy.position.set(s.gx, s.y, s.gz);
        this.dummy.rotation.set(0, s.rotY, 0);
        this.dummy.scale.set(s.size, 1, s.size * (0.78 + (s.seed % 10) * 0.035));
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(outIdx, this.dummy.matrix);
        outIdx++;
      }
      this.mesh.count = outIdx;
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
    this.boltGeo.dispose();
    this.boltMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
