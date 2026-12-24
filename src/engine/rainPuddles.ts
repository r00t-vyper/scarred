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
    return Math.max(0, cur - safeDt * 0.45);
  }
  const active = isRainWeatherActive(preset, rainIntensity);
  if (active) {
    const target =
      preset === 'thunder'
        ? 1.0
        : preset === 'squall'
          ? 0.94
          : Math.max(0.55, Math.min(1, rainIntensity + 0.14));
    // Smooth gradual puddle fade-in during rain build-up
    const fillRate = preset === 'thunder' ? 0.085 : preset === 'squall' ? 0.072 : 0.052;
    return Math.min(target, cur + safeDt * fillRate);
  }
  // Long-lasting puddles that gently evaporate after rain ends (~80-160s+)
  const dryRate =
    preset === 'sunny' ? 0.014 : preset === 'clear' || preset === 'noon' ? 0.0095 : 0.006;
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
  if (w <= 0.03) return 0;
  const h = hash2i(Math.floor(worldX * 0.38), Math.floor(worldZ * 0.38), 9173);
  const threshold = 0.22 + h * 0.42;
  const t = Math.max(0, Math.min(1, (w - (threshold - 0.26)) / 0.38));
  // Smoothstep for soft organic fade-in / fade-out
  const ss = t * t * (3 - 2 * t);
  return ss * Math.min(0.86, 0.28 + w * 0.56);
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
        0.64 +
        0.13 * Math.sin(angle * 3.0 + seed * 0.37) +
        0.09 * Math.cos(angle * 5.0 - seed * 0.71) +
        (hash2i(x, y, seed) - 0.5) * 0.14;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < lobe) {
        const edge = Math.max(0, Math.min(1, (lobe - dist) / 0.24));
        const stepped = edge > 0.66 ? 1.0 : edge > 0.32 ? 0.68 : 0.38;
        out[y * n + x] = Math.round(stepped * 255);
      } else {
        out[y * n + x] = 0;
      }
    }
  }
  return out;
}

/** Builds a crisp pixelated ring/droplet splash texture for rain hitting open water. */
function buildPixelSplashTexture(): THREE.DataTexture {
  const size = 16;
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - c) / c;
      const dy = (y - c) / c;
      const d = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * size + x) * 4;
      // Subtle pixelated outer ripple ring + tiny center pip
      const onRing = d >= 0.56 && d <= 0.88;
      const onCenter = d <= 0.22;
      if (onRing || onCenter) {
        const a = onRing ? 195 : 135;
        data[idx] = 205;
        data[idx + 1] = 228;
        data[idx + 2] = 244;
        data[idx + 3] = a;
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const MAX_PUDDLE_INSTANCES = 112;
const MAX_WATER_SPLASHES = 48;

interface WaterSplashSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  maxScale: number;
}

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

  // Subtle pixelated raindrop splash rings on open water surfaces
  private splashMesh: THREE.InstancedMesh;
  private splashGeo: THREE.PlaneGeometry;
  private splashMat: THREE.MeshBasicMaterial;
  private splashTex: THREE.DataTexture;
  private splashSlots: WaterSplashSlot[] = [];
  private splashCursor = 0;
  private splashSpawnAccum = 0;

  private slots: Array<{ gx: number; gz: number; y: number; size: number; rotY: number; seed: number; visible: boolean }> = [];
  private readonly ringsScratch: Array<{ cx: number; cy: number; rad: number; fade: number }> = [
    { cx: 0, cy: 0, rad: 0, fade: 0 },
    { cx: 0, cy: 0, rad: 0, fade: 0 },
    { cx: 0, cy: 0, rad: 0, fade: 0 },
  ];
  private activeCount = 72;
  private quality: WeatherQuality = 'high';
  private enabled = true;
  private wetness = 0;
  private elapsed = 0;
  private updateAccum = 0;
  private lastCellX = 999999;
  private lastCellZ = 999999;
  private lastAppliedWetnessScale = -1;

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

    this.mat = new THREE.MeshStandardMaterial({
      map: this.tex,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      roughness: 0.22,
      metalness: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      emissive: new THREE.Color(0x16202a),
      emissiveIntensity: 0.04,
    });

    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, MAX_PUDDLE_INSTANCES);
    this.mesh.name = 'rain_puddles_instanced';
    this.mesh.count = 0;
    this.mesh.receiveShadow = false;
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    // Subtle pixelated water raindrop ripple rings (1 draw call)
    this.splashGeo = new THREE.PlaneGeometry(1, 1);
    this.splashGeo.rotateX(-Math.PI * 0.5);
    this.splashTex = buildPixelSplashTexture();
    this.splashMat = new THREE.MeshBasicMaterial({
      map: this.splashTex,
      color: 0xd9edf8,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -5,
    });
    this.splashMesh = new THREE.InstancedMesh(this.splashGeo, this.splashMat, MAX_WATER_SPLASHES);
    this.splashMesh.name = 'water_rain_splashes_instanced';
    this.splashMesh.count = MAX_WATER_SPLASHES;
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_WATER_SPLASHES; i++) {
      this.splashSlots.push({ active: false, x: 0, y: -999, z: 0, age: 0, maxAge: 0.55, maxScale: 0.36 });
      this.splashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.splashMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.splashMesh);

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

  /** Fast check used by bicycles/mopeds to detect riding across an active puddle. */
  isOnPuddle(wx: number, wz: number): boolean {
    if (!this.enabled || this.wetness < 0.22 || this.slots.length === 0) return false;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      const r = s.size * 0.52;
      const dx = wx - s.gx;
      const dz = wz - s.gz;
      if (dx * dx + dz * dz <= r * r) return true;
    }
    return false;
  }

  setConfig(enabled: boolean, quality: WeatherQuality): void {
    const cfg = resolveWeatherQualityConfig(quality);
    this.enabled = enabled;
    this.quality = quality;
    this.activeCount = Math.min(MAX_PUDDLE_INSTANCES, cfg.maxPuddles + 12);
    this.mat.envMapIntensity = 0.42 + cfg.reflectionStrength * 0.55;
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

    // 3 deterministic pixelated expanding raindrop rings (reused scratch objects)
    const tStep = t * 1.35;
    const r1t = tStep % 1.0;
    const r2t = (tStep + 0.37) % 1.0;
    const r3t = (tStep + 0.71) % 1.0;
    const f1 = Math.floor(tStep);
    const f2 = Math.floor(tStep + 0.37);
    const f3 = Math.floor(tStep + 0.71);
    const rings = this.ringsScratch;
    rings[0].cx = 0.34 + Math.sin(f1 * 3.1) * 0.13;
    rings[0].cy = 0.38 + Math.cos(f1 * 2.7) * 0.13;
    rings[0].rad = r1t * 0.36;
    rings[0].fade = (1 - r1t) * rainIntensity;
    rings[1].cx = 0.65 + Math.sin(f2 * 5.2) * 0.11;
    rings[1].cy = 0.56 + Math.cos(f2 * 1.9) * 0.11;
    rings[1].rad = r2t * 0.34;
    rings[1].fade = (1 - r2t) * rainIntensity;
    rings[2].cx = 0.48 + Math.cos(f3 * 4.3) * 0.14;
    rings[2].cy = 0.68 + Math.sin(f3 * 3.6) * 0.10;
    rings[2].rad = r3t * 0.30;
    rings[2].fade = (1 - r3t) * rainIntensity;

    const ringBand = 1.05 / n;
    const invN = 1 / (n - 1);
    for (let y = 0; y < n; y++) {
      const ny = y * invN;
      const cosNy = Math.cos(ny * 4.8 - t * 0.28) * 0.5;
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
        const nx = x * invN;
        const cloudBand = Math.floor((Math.sin(nx * 6.0 + t * 0.45) * 0.5 + cosNy + 1.0) * 2.0) * 0.25;
        const skyMix = (0.34 + cloudBand * 0.42) * refl;
        let r = 20 + sr * skyMix * 0.72;
        let g = 30 + sg * skyMix * 0.78;
        let b = 42 + sb * skyMix * 0.86;

        if (alpha < 150) {
          r *= 0.60;
          g *= 0.64;
          b *= 0.68;
        }

        // Fast squared-ring band check without calling sqrt on pixels far from ring
        for (let k = 0; k < 3; k++) {
          const rg = rings[k];
          if (rg.fade <= 0.04) continue;
          const dx = nx - rg.cx;
          const dy = ny - rg.cy;
          const d2 = dx * dx + dy * dy;
          const rLo = rg.rad - ringBand;
          const rHi = rg.rad + ringBand;
          if (d2 >= rLo * rLo && d2 <= rHi * rHi) {
            const boost = rg.fade * 88;
            r += boost * 0.84;
            g += boost * 0.92;
            b += boost;
          }
        }

        if (flashBoost > 0.01) {
          const fl = flashBoost * (95 + cloudBand * 48);
          r += fl * 0.88;
          g += fl * 0.94;
          b += fl;
        }

        this.texData[o] = r > 255 ? 255 : r < 0 ? 0 : r | 0;
        this.texData[o + 1] = g > 255 ? 255 : g < 0 ? 0 : g | 0;
        this.texData[o + 2] = b > 255 ? 255 : b < 0 ? 0 : b | 0;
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
    this.flashIntensity = 0.82;
    this.boltLine.visible = true;
    this.boltMat.opacity = 0.92;
    return Math.max(0.35, Math.min(1.2, 1.25 - dist / 110));
  }

  private syncPuddleMatrices(wetScale: number): void {
    let outIdx = 0;
    for (let i = 0; i < this.slots.length && outIdx < this.activeCount; i++) {
      const s = this.slots[i];
      const alpha = computePuddleMaskAlpha(this.wetness, s.gx, s.gz);
      if (alpha <= 0.02) continue;
      // Smoothly grow/shrink puddle footprint during fade-in and fade-out
      const sz = s.size * (0.48 + 0.52 * wetScale);
      this.dummy.position.set(s.gx, s.y, s.gz);
      this.dummy.rotation.set(0, s.rotY, 0);
      this.dummy.scale.set(sz, 1, sz * (0.76 + (s.seed % 10) * 0.032));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(outIdx, this.dummy.matrix);
      outIdx++;
    }
    this.mesh.count = outIdx;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private updateWaterSplashes(
    dt: number,
    rainIntensity: number,
    playerX: number,
    playerZ: number,
    sampleWaterY?: (wx: number, wz: number) => number | null,
  ): void {
    const activeRain = sampleWaterY && rainIntensity > 0.08;
    if (activeRain) {
      const spawnRate = 8 + rainIntensity * 26;
      this.splashSpawnAccum += dt * spawnRate;
      const toSpawn = Math.min(4, Math.floor(this.splashSpawnAccum));
      this.splashSpawnAccum -= toSpawn;
      for (let s = 0; s < toSpawn; s++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 1.8 + Math.random() * 19.0;
        const wx = playerX + Math.cos(ang) * rad;
        const wz = playerZ + Math.sin(ang) * rad;
        const wy = sampleWaterY(wx, wz);
        if (wy === null || !Number.isFinite(wy)) continue;
        const slot = this.splashSlots[this.splashCursor];
        this.splashCursor = (this.splashCursor + 1) % MAX_WATER_SPLASHES;
        slot.active = true;
        slot.x = wx;
        slot.y = wy + 0.025;
        slot.z = wz;
        slot.age = 0;
        slot.maxAge = 0.44 + Math.random() * 0.34;
        slot.maxScale = 0.28 + Math.random() * 0.28;
      }
    }

    let anyVisible = false;
    let dirty = false;
    let minDirty = MAX_WATER_SPLASHES;
    let maxDirty = -1;
    for (let i = 0; i < MAX_WATER_SPLASHES; i++) {
      const sl = this.splashSlots[i];
      if (!sl.active) continue;
      sl.age += dt;
      dirty = true;
      if (i < minDirty) minDirty = i;
      if (i > maxDirty) maxDirty = i;
      if (sl.age >= sl.maxAge) {
        sl.active = false;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      anyVisible = true;
      const f = sl.age / sl.maxAge;
      // Crisp expanding ring that settles out gently
      const sc = sl.maxScale * (0.25 + f * 0.95);
      this.dummy.position.set(sl.x, sl.y, sl.z);
      this.dummy.rotation.set(0, (i * 1.17) % (Math.PI * 2), 0);
      this.dummy.scale.set(sc, 1, sc * 0.96);
      this.dummy.updateMatrix();
      this.splashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.splashMesh.visible = anyVisible;
    if (dirty && maxDirty >= minDirty) {
      this.splashMat.opacity = Math.min(0.46, 0.14 + rainIntensity * 0.32);
      const attr = this.splashMesh.instanceMatrix;
      attr.clearUpdateRanges();
      attr.addUpdateRange(minDirty * 16, (maxDirty - minDirty + 1) * 16);
      attr.needsUpdate = true;
    }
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
    sampleWaterY?: (wx: number, wz: number) => number | null;
    onThunderStrike?: (intensity: number) => void;
  }): void {
    const { dt, playerX, playerY, playerZ, preset, rainIntensity, skyHex, sampleGroundY, sampleWaterY, onThunderStrike } = params;
    const safeDt = Math.max(0, Math.min(0.1, dt));
    this.elapsed += safeDt;

    this.wetness = stepPuddleWetness(this.wetness, preset, rainIntensity, safeDt, this.enabled);

    if (!this.enabled) {
      this.boltLine.visible = false;
      this.flashIntensity = 0;
      this.mesh.visible = false;
      this.splashMesh.visible = false;
      this.mat.opacity = 0;
      return;
    }

    // Skip splash & storm checks completely while dry and calm
    if (rainIntensity > 0.08 || this.splashMesh.visible) {
      this.updateWaterSplashes(safeDt, rainIntensity, playerX, playerZ, sampleWaterY);
    }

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
        this.nextBoltCooldown = preset === 'thunder' ? 4.2 + Math.random() * 6.5 : 15 + Math.random() * 14;
        const intensity = this.triggerLightningBolt(playerX, playerY, playerZ);
        onThunderStrike?.(intensity);
      }
    } else {
      this.nextBoltCooldown = Math.min(this.nextBoltCooldown, 2.5);
    }

    if (this.wetness <= 0.015) {
      this.mesh.visible = false;
      this.mat.opacity = 0;
      return;
    }
    this.mesh.visible = true;
    // Smoothstep fade curve so puddles fade in and fade out seamlessly
    const wSS = this.wetness * this.wetness * (3 - 2 * this.wetness);
    this.mat.opacity = Math.min(0.84, wSS * 0.84);
    this.mat.emissive.setHex(skyHex).multiplyScalar(0.18);
    this.mat.emissiveIntensity = 0.04 + this.flashIntensity * 0.42;

    // Refresh pixelated puddle texture at ~12.5 Hz (15 Hz during lightning flash)
    const qCfg = resolveWeatherQualityConfig(this.quality);
    this.updateAccum += safeDt;
    const minInterval = this.flashIntensity > 0.2 ? Math.max(0.066, Math.min(qCfg.updateIntervalSec, 0.066)) : Math.max(0.08, qCfg.updateIntervalSec);
    if (this.updateAccum >= minInterval) {
      this.updateAccum = 0;
      this.paintDynamicTexture(Math.max(0.08, rainIntensity), skyHex, this.flashIntensity);
    }

    // Re-scatter grounded smaller puddle slots when player moves to a new 3.2m grid cell
    const cellX = Math.floor(playerX / 3.2);
    const cellZ = Math.floor(playerZ / 3.2);
    let matricesDirty = false;
    if (cellX !== this.lastCellX || cellZ !== this.lastCellZ) {
      this.lastCellX = cellX;
      this.lastCellZ = cellZ;
      this.slots.length = 0;
      const radiusCells = Math.ceil(Math.sqrt(this.activeCount) * 0.92) + 1;
      for (let dz = -radiusCells; dz <= radiusCells && this.slots.length < this.activeCount; dz++) {
        for (let dx = -radiusCells; dx <= radiusCells && this.slots.length < this.activeCount; dx++) {
          const gx = cellX + dx;
          const gz = cellZ + dz;
          const pick = hash2i(gx, gz, 3311);
          if (pick > 0.54) continue;
          const wx = (gx + 0.2 + hash2i(gx, gz, 17) * 0.6) * 3.2;
          const wz = (gz + 0.2 + hash2i(gx, gz, 31) * 0.6) * 3.2;
          const gy = sampleGroundY(wx, wz);
          if (gy === null || !Number.isFinite(gy)) continue;
          // Ensure gentle local flatness (avoid sticking off vertical cliff edges or inside deep water)
          const g1 = sampleGroundY(wx + 0.45, wz);
          const g2 = sampleGroundY(wx - 0.45, wz);
          const g3 = sampleGroundY(wx, wz + 0.45);
          const g4 = sampleGroundY(wx, wz - 0.45);
          if (
            g1 === null || g2 === null || g3 === null || g4 === null ||
            Math.max(Math.abs(g1 - gy), Math.abs(g2 - gy), Math.abs(g3 - gy), Math.abs(g4 - gy)) > 0.22
          ) {
            continue;
          }
          // Skip puddles directly on top of open river/lake water
          if (sampleWaterY && sampleWaterY(wx, wz) !== null) continue;
          // Smaller, finer-scale puddles (0.58m..1.32m instead of huge 3.1m rugs!)
          const size = 0.58 + hash2i(gx, gz, 53) * 0.74;
          const rotY = hash2i(gx, gz, 79) * Math.PI * 2;
          this.slots.push({ gx: wx, gz: wz, y: gy + 0.016, size, rotY, seed: Math.floor(pick * 1000), visible: true });
        }
      }
      matricesDirty = true;
    }

    // Update instance fade scale whenever wetness shifts meaningfully
    if (matricesDirty || Math.abs(wSS - this.lastAppliedWetnessScale) >= 0.025) {
      this.lastAppliedWetnessScale = wSS;
      this.syncPuddleMatrices(wSS);
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
    this.splashGeo.dispose();
    this.splashMat.dispose();
    this.splashTex.dispose();
    this.boltGeo.dispose();
    this.boltMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
