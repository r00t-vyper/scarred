/**
 * .wytex PBR Texture Atlas GPU Builder & Multi-Pass Culled Half-Voxel Subchunk Mesher
 *
 * Studio-grade voxel surface pipeline:
 * - Full PBR maps generated for all 56 16×16 .wytex tiles (8×7 atlas):
 *   1. Albedo RGBA (sRGB, NearestFilter for crisp voxel aesthetic + Fancy alpha cutouts)
 *   2. Sobel Tangent-Space Normal Map (linear, per-tile clamped so atlas neighbors never bleed)
 *   3. Per-Tile PBR Roughness Map (linear: matte duff/soil vs weathered timber vs metallic iron/tin)
 * - Full 6-face 3-neighbor Voxel Ambient Occlusion (with anisotropy-free quad diagonal flip)
 * - Animated Seamless Multi-Octave Rippling Water Normal Map + Roughness Map + World-Space UVs
 *   (eliminating flat smooth water reflections; shimmering directional sun glints + bank foam!)
 * - Smart Jamb-Aware Double Door Open Geometry: left & right door leaves tuck flush against
 *   their respective wall jambs, leaving the entire double doorway wide open!
 */

import * as THREE from 'three';
import { BLOCK_IDS, WYTEX_TILES, getBlockTrait } from '../sim/catalog';
import { shouldCactusBridgeHorizontal } from '../sim/worldPolish';
import {
  DecodedWytexArchive,
  WYTEX_TILE_RES,
  buildWyomingWytexBinary,
  decodeWytexBinary,
  evaluateWytexSurface,
  unpackWytexChannel,
} from '../sim/wytex';
import {
  CHUNKS_Y,
  HalfVoxelWorld,
  SUBCHUNK_SIZE,
  VOXEL_SIZE,
  VoxelSubchunk,
  isWaterPermeableBlock,
  unpackEnvField,
} from '../sim/voxelWorld';
import { LodStructureHint } from '../sim/worldGen';
import { TextureFilteringMode } from '../sim/uiTypes';
import { resolveTextureFilterSpec } from '../sim/settingsConfig';
import { blockIdToWorkbenchKind } from './workbenchRenderer';
import { registerTilePreviewCanvas } from '../sim/isoIcons';
import { BUSH_ATLAS_COLS, BUSH_ATLAS_ROWS, createBushCutoutTexture, getBushSpeciesSpec } from './bushAtlas';
import { TALL_FLORA_COLS, TALL_FLORA_TILES, createTallFloraTexture, getTallFloraSpec } from './tallFloraAtlas';
import { CAVE_ATLAS_COLS, CAVE_ATLAS_ROWS, CAVE_ATLAS_TILES, createCaveAtlasTexture } from './caveTextureAtlas';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 16; // 8 * 16 = 128 tile slots (exact 128x256 power-of-2 WebGL mipmap atlas)

export interface WytexGpuResources {
  binary: Uint8Array;
  archive: DecodedWytexArchive;
  albedoTexture: THREE.DataTexture;
  normalTexture: THREE.DataTexture;
  roughnessTexture: THREE.DataTexture;
  waterNormalTexture: THREE.DataTexture;
  waterRoughnessTexture: THREE.DataTexture;
  solidMaterial: THREE.MeshStandardMaterial;
  debrisMaterial: THREE.MeshStandardMaterial;
  lodMaterial: THREE.MeshStandardMaterial;
  lodNoShadowMaterial: THREE.MeshStandardMaterial;
  cutoutMaterial: THREE.MeshStandardMaterial;
  bushTexture: THREE.DataTexture;
  bushCutoutMaterial: THREE.MeshStandardMaterial;
  tallFloraTexture: THREE.DataTexture;
  tallFloraCutoutMaterial: THREE.MeshStandardMaterial;
  caveTexture: THREE.DataTexture;
  caveSolidMaterial: THREE.MeshStandardMaterial;
  caveGlowMaterial: THREE.MeshStandardMaterial;
  glassMaterial: THREE.MeshStandardMaterial;
  waterMaterial: THREE.MeshStandardMaterial;
  updateWater: (dt: number, windX: number, windZ: number, gustEnv?: number, waterChop?: number, foliageSwayAmp?: number) => void;
  triggerFoliageGust: (x: number, y: number, z: number, dirX: number, dirZ: number, strength?: number) => void;
  getFoliageWindIntensity: () => number;
  applyTextureFiltering: (mode: TextureFilteringMode, maxAnisotropy: number) => void;
  dispose: () => void;
}

const iconCache = new Map<string, string>();

const tileCanvasCache = new Map<string, HTMLCanvasElement>();

export function renderWytexTileCanvas(
  archive: DecodedWytexArchive,
  tileId: number,
  displaySize = 48,
): HTMLCanvasElement | null {
  const key = `${tileId}_${displaySize}`;
  const cached = tileCanvasCache.get(key);
  if (cached) return cached;

  const res = WYTEX_TILE_RES;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = res;
  srcCanvas.height = res;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) return null;

  const img = sctx.createImageData(res, res);
  const clampedTile = Math.max(0, Math.min(archive.header.tileCount - 1, tileId));
  for (let ty = 0; ty < res; ty++) {
    for (let tx = 0; tx < res; tx++) {
      const px = evaluateWytexSurface(archive, clampedTile, tx, ty, {
        wetness: 0,
        snowDust: 0,
        fireChar: 0,
        bloodSplatter: 0,
        isUpwardFace: true,
      });
      const o = (ty * res + tx) * 4;
      img.data[o] = px.r;
      img.data[o + 1] = px.g;
      img.data[o + 2] = px.b;
      img.data[o + 3] = px.a;
    }
  }
  sctx.putImageData(img, 0, 0);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = displaySize;
  outCanvas.height = displaySize;
  const octx = outCanvas.getContext('2d');
  if (!octx) return null;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(srcCanvas, 0, 0, displaySize, displaySize);
  if (tileCanvasCache.size >= 256) {
    const oldest = tileCanvasCache.keys().next().value;
    if (oldest !== undefined) tileCanvasCache.delete(oldest);
  }
  tileCanvasCache.set(key, outCanvas);
  return outCanvas;
}

/**
 * Renders a crisp 16×16 .wytex tile (with true alpha transparency) to an upscaled pixel-art PNG data URL
 * for the Minecraft-style Visual Icon Block Picker and hotbar thumbnails.
 */
export function renderWytexTileDataUrl(
  archive: DecodedWytexArchive,
  tileId: number,
  displaySize = 48,
): string {
  const key = `${tileId}_${displaySize}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  const outCanvas = renderWytexTileCanvas(archive, tileId, displaySize);
  if (!outCanvas) return '';
  const url = outCanvas.toDataURL('image/png');
  registerTilePreviewCanvas(url, outCanvas);
  if (iconCache.size >= 256) {
    const oldest = iconCache.keys().next().value;
    if (oldest !== undefined) iconCache.delete(oldest);
  }
  iconCache.set(key, url);
  return url;
}

/**
 * Generates a seamlessly tileable 64×64 pixelated procedural water wave normal & roughness texture pair
 * using NearestFilter so water ripples and reflections match the exact texel scale of nearby voxel blocks
 * without looking overly chunky or blotchy.
 */
function createWaterWaveMaps(_maxAnisotropy: number): { normalTex: THREE.DataTexture; roughTex: THREE.DataTexture } {
  const size = 64;

  const tileHash = (ix: number, iy: number, period: number, salt: number): number => {
    const x = ((ix % period) + period) % period;
    const y = ((iy % period) + period) % period;
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  const smoothstep = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

  const periodicNoise = (u: number, v: number, period: number, salt: number): number => {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smoothstep(x - ix);
    const fy = smoothstep(y - iy);
    const a = tileHash(ix, iy, period, salt);
    const b = tileHash(ix + 1, iy, period, salt);
    const c = tileHash(ix, iy + 1, period, salt);
    const d = tileHash(ix + 1, iy + 1, period, salt);
    const ab = a + (b - a) * fx;
    const cd = c + (d - c) * fx;
    return ab + (cd - ab) * fy;
  };

  // Multi-octave pixel-stepped water heightfield matching ~32 px/m block texel density
  const fbmWater = (u: number, v: number, salt: number): number => {
    let sum = 0;
    sum += periodicNoise(u, v, 6, salt + 1) * 0.42;
    sum += periodicNoise(u, v, 12, salt + 7) * 0.30;
    sum += periodicNoise(u, v, 24, salt + 13) * 0.18;
    sum += tileHash(Math.floor(u * size), Math.floor(v * size), size, salt + 19) * 0.10;
    // Fine pixel quantization so specular reflections glint cleanly at block texel scale
    return Math.round(sum * 12) / 12;
  };

  const heights = new Float32Array(size * size);
  const roughField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      heights[y * size + x] = fbmWater(u, v, 103);
      roughField[y * size + x] = fbmWater(u + 0.37, v + 0.61, 577);
    }
  }

  const normData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 1.45;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hD = heights[ym * size + x];
      const hU = heights[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);

      const o = (y * size + x) * 4;
      normData[o] = Math.max(0, Math.min(255, Math.round((dx * inv * 0.5 + 0.5) * 255)));
      normData[o + 1] = Math.max(0, Math.min(255, Math.round((dy * inv * 0.5 + 0.5) * 255)));
      normData[o + 2] = Math.max(0, Math.min(255, Math.round((dz * inv * 0.5 + 0.5) * 255)));
      normData[o + 3] = 255;

      const crest = Math.abs(roughField[y * size + x] - 0.5) * 2;
      const rStep = Math.round(crest * 8) / 8;
      const rByte = Math.round((0.16 + rStep * 0.30) * 255);
      roughData[o] = rByte;
      roughData[o + 1] = rByte;
      roughData[o + 2] = rByte;
      roughData[o + 3] = 255;
    }
  }

  const normalTex = new THREE.DataTexture(normData, size, size, THREE.RGBAFormat);
  normalTex.colorSpace = THREE.NoColorSpace;
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.magFilter = THREE.NearestFilter;
  normalTex.minFilter = THREE.NearestFilter;
  normalTex.repeat.set(1, 1);
  normalTex.anisotropy = 1;
  normalTex.generateMipmaps = false;
  normalTex.needsUpdate = true;

  const roughTex = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughTex.colorSpace = THREE.NoColorSpace;
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.magFilter = THREE.NearestFilter;
  roughTex.minFilter = THREE.NearestFilter;
  roughTex.repeat.set(1, 1);
  roughTex.anisotropy = 1;
  roughTex.generateMipmaps = false;
  roughTex.needsUpdate = true;

  return { normalTex, roughTex };
}

/**
 * Generates a full power-of-2 mipmap chain for the 128×256 voxel atlas.
 * Levels 0..4 (16×16 down to 1×1 per tile) downsample strictly inside each tile boundary:
 * - Albedo uses alpha-weighted RGB averaging + cutout coverage boost (zero dark fringes or distant shimmer!)
 * - Normals re-normalize averaged tangent vectors per mip level
 * - Roughness adds mild Toksvig anti-aliasing bump on coarser mips (eliminates distant specular flicker)
 */
function buildTileClampedMipmaps(
  base: Uint8Array,
  width: number,
  height: number,
  mode: 'albedo' | 'normal' | 'roughness',
): Array<{ data: Uint8Array; width: number; height: number }> {
  const levels: Array<{ data: Uint8Array; width: number; height: number }> = [
    { data: base, width, height },
  ];
  let prev = base;
  let pw = width;
  let ph = height;
  let mipIdx = 0;

  while (pw > 1 || ph > 1) {
    const nw = Math.max(1, pw >> 1);
    const nh = Math.max(1, ph >> 1);
    const next = new Uint8Array(nw * nh * 4);
    mipIdx++;

    for (let y = 0; y < nh; y++) {
      const sy0 = Math.min(ph - 1, y * 2);
      const sy1 = Math.min(ph - 1, y * 2 + 1);
      for (let x = 0; x < nw; x++) {
        const sx0 = Math.min(pw - 1, x * 2);
        const sx1 = Math.min(pw - 1, x * 2 + 1);

        const o00 = (sy0 * pw + sx0) * 4;
        const o10 = (sy0 * pw + sx1) * 4;
        const o01 = (sy1 * pw + sx0) * 4;
        const o11 = (sy1 * pw + sx1) * 4;
        const dst = (y * nw + x) * 4;

        if (mode === 'albedo') {
          const a00 = prev[o00 + 3];
          const a10 = prev[o10 + 3];
          const a01 = prev[o01 + 3];
          const a11 = prev[o11 + 3];
          const aSum = a00 + a10 + a01 + a11;
          if (aSum > 0) {
            next[dst] = Math.round((prev[o00] * a00 + prev[o10] * a10 + prev[o01] * a01 + prev[o11] * a11) / aSum);
            next[dst + 1] = Math.round((prev[o00 + 1] * a00 + prev[o10 + 1] * a10 + prev[o01 + 1] * a01 + prev[o11 + 1] * a11) / aSum);
            next[dst + 2] = Math.round((prev[o00 + 2] * a00 + prev[o10 + 2] * a10 + prev[o01 + 2] * a01 + prev[o11 + 2] * a11) / aSum);
            // Mild alpha-coverage preservation on partial cutouts so leaves/grass stay crisp at mid-range
            const avgA = aSum * 0.25;
            next[dst + 3] = aSum === 1020 ? 255 : Math.min(255, Math.round(avgA * (mipIdx <= 3 ? 1.14 : 1.0)));
          } else {
            next[dst] = prev[o00];
            next[dst + 1] = prev[o00 + 1];
            next[dst + 2] = prev[o00 + 2];
            next[dst + 3] = 0;
          }
        } else if (mode === 'normal') {
          const nx =
            (prev[o00] + prev[o10] + prev[o01] + prev[o11]) / (255 * 2) - 2.0;
          const ny =
            (prev[o00 + 1] + prev[o10 + 1] + prev[o01 + 1] + prev[o11 + 1]) / (255 * 2) - 2.0;
          const nz =
            (prev[o00 + 2] + prev[o10 + 2] + prev[o01 + 2] + prev[o11 + 2]) / (255 * 2) - 2.0;
          const len = Math.hypot(nx, ny, nz) || 1;
          next[dst] = Math.max(0, Math.min(255, Math.round((nx / len * 0.5 + 0.5) * 255)));
          next[dst + 1] = Math.max(0, Math.min(255, Math.round((ny / len * 0.5 + 0.5) * 255)));
          next[dst + 2] = Math.max(0, Math.min(255, Math.round((nz / len * 0.5 + 0.5) * 255)));
          next[dst + 3] = 255;
        } else {
          // Roughness + mild Toksvig anti-aliasing so distant micro-facets don't sparkle
          const avg = (prev[o00] + prev[o10] + prev[o01] + prev[o11]) * 0.25;
          const bumped = Math.min(250, Math.round(avg + (mipIdx <= 4 ? 7 : 4)));
          next[dst] = bumped;
          next[dst + 1] = bumped;
          next[dst + 2] = bumped;
          next[dst + 3] = 255;
        }
      }
    }

    levels.push({ data: next, width: nw, height: nh });
    prev = next;
    pw = nw;
    ph = nh;
  }

  return levels;
}

export function createWytexGpuResources(maxAnisotropy: number): WytexGpuResources {
  const binary = buildWyomingWytexBinary();
  const archive = decodeWytexBinary(binary);

  const res = WYTEX_TILE_RES;
  const atlasW = ATLAS_COLS * res;
  const atlasH = ATLAS_ROWS * res;
  const albedoData = new Uint8Array(atlasW * atlasH * 4);
  const normalData = new Uint8Array(atlasW * atlasH * 4);
  const roughData = new Uint8Array(atlasW * atlasH * 4);

  const tileHeights = new Float32Array(res * res);
  const drySurfaceCtx = {
    wetness: 0,
    snowDust: 0,
    fireChar: 0,
    bloodSplatter: 0,
    isUpwardFace: false,
  };

  for (let tileId = 0; tileId < archive.header.tileCount; tileId++) {
    const col = tileId % ATLAS_COLS;
    const row = Math.floor(tileId / ATLAS_COLS);
    const meta = archive.tileMeta[tileId] ?? { baseRoughness: 0.85, baseMetallic: 0.04 };

    // Pass 1: Sample albedo + tile-local heightfield + roughness
    for (let ty = 0; ty < res; ty++) {
      for (let tx = 0; tx < res; tx++) {
        const px = evaluateWytexSurface(archive, tileId, tx, ty, drySurfaceCtx);
        const idx = tileId * res * res + ty * res + tx;
        const ch = unpackWytexChannel(archive.texelPackedChannels[idx]);
        // Combine microHeight and luminance so wood planks, bricks, stone cracks pop cleanly in normal map
        const luma = (px.r * 0.299 + px.g * 0.587 + px.b * 0.114) / 255;
        tileHeights[ty * res + tx] = ch.microHeight * 0.65 + luma * 0.35;

        const ax = col * res + tx;
        const ay = (ATLAS_ROWS - 1 - row) * res + (res - 1 - ty);
        const dst = (ay * atlasW + ax) * 4;

        albedoData[dst] = px.r;
        albedoData[dst + 1] = px.g;
        albedoData[dst + 2] = px.b;
        albedoData[dst + 3] = px.a;

        // Per-texel PBR roughness (clamped 0.12..0.98)
        const rough = Math.max(0.12, Math.min(0.98, px.roughness * 0.72 + meta.baseRoughness * 0.28 + (0.5 - ch.microHeight) * 0.14));
        const rByte = Math.round(rough * 255);
        roughData[dst] = rByte;
        roughData[dst + 1] = rByte;
        roughData[dst + 2] = rByte;
        roughData[dst + 3] = 255;
      }
    }

    // Pass 2: Sobel tangent-space normal map (wrapped cleanly inside each 16×16 tile!)
    const normalStrength = meta.baseRoughness < 0.35 ? 1.45 : 2.35;
    for (let ty = 0; ty < res; ty++) {
      const ym = (ty - 1 + res) % res;
      const yp = (ty + 1) % res;
      for (let tx = 0; tx < res; tx++) {
        const xm = (tx - 1 + res) % res;
        const xp = (tx + 1) % res;

        const tl = tileHeights[ym * res + xm];
        const tc = tileHeights[ym * res + tx];
        const tr = tileHeights[ym * res + xp];
        const ml = tileHeights[ty * res + xm];
        const mr = tileHeights[ty * res + xp];
        const bl = tileHeights[yp * res + xm];
        const bc = tileHeights[yp * res + tx];
        const br = tileHeights[yp * res + xp];

        const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * normalStrength;
        const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * normalStrength;
        const dZ = 1.0;
        const inv = 1 / Math.hypot(dX, dY, dZ);

        const ax = col * res + tx;
        const ay = (ATLAS_ROWS - 1 - row) * res + (res - 1 - ty);
        const dst = (ay * atlasW + ax) * 4;

        normalData[dst] = Math.max(0, Math.min(255, Math.round((-dX * inv * 0.5 + 0.5) * 255)));
        normalData[dst + 1] = Math.max(0, Math.min(255, Math.round((dY * inv * 0.5 + 0.5) * 255)));
        normalData[dst + 2] = Math.max(0, Math.min(255, Math.round((dZ * inv * 0.5 + 0.5) * 255)));
        normalData[dst + 3] = 255;
      }
    }
  }

  const aniso = Math.max(1, Math.min(16, maxAnisotropy));

  const albedoTexture = new THREE.DataTexture(albedoData, atlasW, atlasH, THREE.RGBAFormat);
  albedoTexture.colorSpace = THREE.SRGBColorSpace;
  albedoTexture.magFilter = THREE.NearestFilter;
  albedoTexture.minFilter = THREE.NearestMipmapLinearFilter;
  albedoTexture.generateMipmaps = false;
  albedoTexture.mipmaps = buildTileClampedMipmaps(albedoData, atlasW, atlasH, 'albedo');
  albedoTexture.anisotropy = aniso;
  albedoTexture.needsUpdate = true;

  const normalTexture = new THREE.DataTexture(normalData, atlasW, atlasH, THREE.RGBAFormat);
  normalTexture.colorSpace = THREE.NoColorSpace;
  normalTexture.magFilter = THREE.NearestFilter;
  normalTexture.minFilter = THREE.NearestMipmapLinearFilter;
  normalTexture.generateMipmaps = false;
  normalTexture.mipmaps = buildTileClampedMipmaps(normalData, atlasW, atlasH, 'normal');
  normalTexture.anisotropy = aniso;
  normalTexture.needsUpdate = true;

  const roughnessTexture = new THREE.DataTexture(roughData, atlasW, atlasH, THREE.RGBAFormat);
  roughnessTexture.colorSpace = THREE.NoColorSpace;
  roughnessTexture.magFilter = THREE.NearestFilter;
  roughnessTexture.minFilter = THREE.NearestMipmapLinearFilter;
  roughnessTexture.generateMipmaps = false;
  roughnessTexture.mipmaps = buildTileClampedMipmaps(roughData, atlasW, atlasH, 'roughness');
  roughnessTexture.anisotropy = aniso;
  roughnessTexture.needsUpdate = true;

  const { normalTex: waterNormalTexture, roughTex: waterRoughnessTexture } = createWaterWaveMaps(maxAnisotropy);

  const solidMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: albedoTexture,
    normalMap: normalTexture,
    normalScale: new THREE.Vector2(0.36, 0.36),
    roughnessMap: roughnessTexture,
    roughness: 1.0,
    metalness: 0.03,
    vertexColors: true,
    envMapIntensity: 0.34,
  });

  // Real-time dynamic terrain texture blending (coplanar top faces, mip-safe UV clamp, smooth zero-shimmer feathering)
  solidMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aBlendUv;
attribute float aBlendWeight;
varying vec2 vBlendUv;
varying float vBlendWeight;
varying vec3 vTerrainWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vBlendUv = aBlendUv;
vBlendWeight = aBlendWeight;
vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vBlendUv;
varying float vBlendWeight;
varying vec3 vTerrainWorldPos;

float wyHash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float wyValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = wyHash21(i);
  float b = wyHash21(i + vec2(1.0, 0.0));
  float c = wyHash21(i + vec2(0.0, 1.0));
  float d = wyHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  if (vBlendWeight > 0.02) {
    // Squared-distance check avoids sqrt and skips 2x noise + extra texture fetch past 28m
    vec3 _bd = cameraPosition - vTerrainWorldPos;
    float _bdSq = dot(_bd, _bd);
    if (_bdSq < 784.0) {
      float distFade = 1.0 - smoothstep(225.0, 784.0, _bdSq);
      vec4 nbColor = texture2D( map, vBlendUv );
      float macroN = wyValueNoise(vTerrainWorldPos.xz * 2.2);
      float microN = wyValueNoise(vTerrainWorldPos.xz * 5.8 + 13.7);
      float organic = macroN * 0.65 + microN * 0.35;
      float edgeW = smoothstep(0.04, 0.96, vBlendWeight);
      float perturbed = clamp(edgeW + (organic - 0.5) * 0.28 * edgeW, 0.0, 0.78);
      sampledDiffuseColor = mix(sampledDiffuseColor, nbColor, perturbed * distFade);
    }
  }
  diffuseColor *= sampledDiffuseColor;
#endif`,
      );
  };
  solidMaterial.customProgramCacheKey = () => 'wytex-terrain-blend-v4';

  // Dedicated Z-fight-free LOD terrain material (polygonOffset pushes distant rings strictly behind LOD0, DoubleSide prevents twisted-ridge backface holes)
  const lodMaterial = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: albedoTexture,
    vertexColors: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 3,
    polygonOffsetUnits: 3,
  }) as unknown as THREE.MeshStandardMaterial;

  // Dedicated 1/8 far-horizon LOD material (zero shadow map cost for maximum distant draw distance!)
  const lodNoShadowMaterial = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: albedoTexture,
    vertexColors: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 4,
    polygonOffsetUnits: 4,
  }) as unknown as THREE.MeshStandardMaterial;

  // Dedicated crisp pixel-art material for detached collapsing physics bodies (NO terrain-blend attributes, zero Z-fighting!)
  const debrisMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: albedoTexture,
    normalMap: normalTexture,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: roughnessTexture,
    roughness: 1.0,
    metalness: 0.03,
    vertexColors: true,
    envMapIntensity: 0.34,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  // Slow, subtle wind uniforms shared by cutout foliage & bushes (base pinned at 0, tops bend quadratically)
  // Plus 4-slot bullet-gust ring buffer so rounds zipping through grass/bushes/leaves whip them visibly!
  const foliageWindUniforms = {
    uWindTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.8, 0.45) },
    uWindStrength: { value: 0.032 },
    uGustPos0: { value: new THREE.Vector4(0, -999, 0, 0) },
    uGustPos1: { value: new THREE.Vector4(0, -999, 0, 0) },
    uGustPos2: { value: new THREE.Vector4(0, -999, 0, 0) },
    uGustPos3: { value: new THREE.Vector4(0, -999, 0, 0) },
    uGustDir0: { value: new THREE.Vector2(1, 0) },
    uGustDir1: { value: new THREE.Vector2(1, 0) },
    uGustDir2: { value: new THREE.Vector2(1, 0) },
    uGustDir3: { value: new THREE.Vector2(1, 0) },
  };
  let foliageGustCursor = 0;
  const gustPosSlots = [
    foliageWindUniforms.uGustPos0,
    foliageWindUniforms.uGustPos1,
    foliageWindUniforms.uGustPos2,
    foliageWindUniforms.uGustPos3,
  ];
  const gustDirSlots = [
    foliageWindUniforms.uGustDir0,
    foliageWindUniforms.uGustDir1,
    foliageWindUniforms.uGustDir2,
    foliageWindUniforms.uGustDir3,
  ];
  const triggerFoliageGust = (x: number, y: number, z: number, dirX: number, dirZ: number, strength = 0.28) => {
    const idx = foliageGustCursor;
    foliageGustCursor = (foliageGustCursor + 1) & 3;
    const dLen = Math.hypot(dirX, dirZ) || 1;
    gustPosSlots[idx].value.set(x, y, z, Math.max(0.05, Math.min(0.45, strength)));
    gustDirSlots[idx].value.set(dirX / dLen, dirZ / dLen);
  };

  const attachFoliageWindShader = (mat: THREE.MeshLambertMaterial, cacheKey: string) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = foliageWindUniforms.uWindTime;
      shader.uniforms.uWindDir = foliageWindUniforms.uWindDir;
      shader.uniforms.uWindStrength = foliageWindUniforms.uWindStrength;
      shader.uniforms.uGustPos0 = foliageWindUniforms.uGustPos0;
      shader.uniforms.uGustPos1 = foliageWindUniforms.uGustPos1;
      shader.uniforms.uGustPos2 = foliageWindUniforms.uGustPos2;
      shader.uniforms.uGustPos3 = foliageWindUniforms.uGustPos3;
      shader.uniforms.uGustDir0 = foliageWindUniforms.uGustDir0;
      shader.uniforms.uGustDir1 = foliageWindUniforms.uGustDir1;
      shader.uniforms.uGustDir2 = foliageWindUniforms.uGustDir2;
      shader.uniforms.uGustDir3 = foliageWindUniforms.uGustDir3;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aSway;
          uniform float uWindTime;
          uniform vec2 uWindDir;
          uniform float uWindStrength;
          uniform vec4 uGustPos0;
          uniform vec4 uGustPos1;
          uniform vec4 uGustPos2;
          uniform vec4 uGustPos3;
          uniform vec2 uGustDir0;
          uniform vec2 uGustDir1;
          uniform vec2 uGustDir2;
          uniform vec2 uGustDir3;
          vec2 applyBulletGust(vec3 wP, vec4 gPos, vec2 gDir, float bend) {
            if (gPos.w <= 0.004) return vec2(0.0);
            float dXZ = length(wP.xz - gPos.xz);
            float dY = abs(wP.y - gPos.y);
            float mask = max(0.0, 1.0 - dXZ * 0.45) * max(0.0, 1.0 - dY * 0.55);
            if (mask <= 0.001) return vec2(0.0);
            float whip = sin(uWindTime * 19.0 - dXZ * 2.8) * 0.55 + 0.45;
            return gDir * (mask * mask * gPos.w * bend * whip);
          }`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          if (aSway > 0.001) {
            vec4 wPosSway = modelMatrix * vec4(transformed, 1.0);
            float bend = aSway * (0.45 + 0.55 * aSway);
            float spatialPhase = dot(wPosSway.xz, vec2(0.42, 0.31)) + wPosSway.y * 0.16;
            // Rolling gust front travelling along wind direction
            float gustBand = 0.65 + 0.35 * sin(uWindTime * 0.55 - dot(wPosSway.xz, uWindDir) * 0.16);
            float primary = sin(uWindTime * 1.45 + spatialPhase);
            float secondary = sin(uWindTime * 2.55 + spatialPhase * 1.63 + 1.8) * 0.42;
            // High-frequency subtle leaf/blade flutter scaled by wind strength
            float flutterPhase = dot(wPosSway.xyz, vec3(3.1, 2.7, 2.9));
            float flutter = sin(uWindTime * 5.8 + flutterPhase) * 0.24 * clamp(uWindStrength * 4.5, 0.0, 1.0);
            float disp = ((primary * 0.66 + secondary * 0.34) * gustBand + flutter) * uWindStrength * bend;
            // Slight cross-wind swirl so leaves shake organically rather than sliding on a rail
            float crossDisp = sin(uWindTime * 1.95 + spatialPhase * 1.29 + 0.9) * uWindStrength * 0.32 * bend * gustBand;
            vec2 gOff = applyBulletGust(wPosSway.xyz, uGustPos0, uGustDir0, bend)
              + applyBulletGust(wPosSway.xyz, uGustPos1, uGustDir1, bend)
              + applyBulletGust(wPosSway.xyz, uGustPos2, uGustDir2, bend)
              + applyBulletGust(wPosSway.xyz, uGustPos3, uGustDir3, bend);
            transformed.x += uWindDir.x * disp - uWindDir.y * crossDisp + gOff.x;
            transformed.z += uWindDir.y * disp + uWindDir.x * crossDisp + gOff.y;
            transformed.y -= (abs(disp) * 0.12 + length(gOff) * 0.24) * bend;
          }`,
        );
    };
    mat.customProgramCacheKey = () => cacheKey;
  };

  // Fast cutout material for see-through tree leaves & crisp grass blades (Lambert cuts PBR/IBL overdraw dramatically)
  const cutoutRaw = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: albedoTexture,
    vertexColors: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  attachFoliageWindShader(cutoutRaw, 'scarred-cutout-top-sway-v3');
  const cutoutMaterial = cutoutRaw as unknown as THREE.MeshStandardMaterial;

  // Companion 64x32 cutout atlas material for 8 distinct multi-scale Wyoming bush species
  const bushTexture = createBushCutoutTexture(maxAnisotropy);
  const bushRaw = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: bushTexture,
    vertexColors: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  attachFoliageWindShader(bushRaw, 'scarred-bush-sway-v1');
  const bushCutoutMaterial = bushRaw as unknown as THREE.MeshStandardMaterial;

  // Companion 128x32 cutout atlas material for continuous 1x2 tall vegetation (zero stacked 1x1 tiles)
  const tallFloraTexture = createTallFloraTexture(maxAnisotropy);
  const tallFloraRaw = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: tallFloraTexture,
    vertexColors: true,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
  });
  attachFoliageWindShader(tallFloraRaw, 'scarred-tall-flora-sway-v1');
  const tallFloraCutoutMaterial = tallFloraRaw as unknown as THREE.MeshStandardMaterial;

  // Dedicated 128x32 cave overhaul pixel-art atlas: matte rock solid + self-lit bioluminescent crystals/lichen/magma
  const caveTexture = createCaveAtlasTexture(maxAnisotropy);
  const caveSolidMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: caveTexture,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
  });
  const caveGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: caveTexture,
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.04,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });

  // Translucent stained & clear glass material (all 6 faces outward-wound FrontSide to cut overdraw)
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: albedoTexture,
    normalMap: normalTexture,
    normalScale: new THREE.Vector2(0.35, 0.35),
    vertexColors: true,
    transparent: true,
    opacity: 0.84,
    roughness: 0.14,
    metalness: 0.16,
    depthWrite: false,
    envMapIntensity: 0.9,
  });

  // Textured, deep moving Highline river & lake water with non-linear gust/lull waves
  // and pixel-locked world-space reflection/glints matching surrounding half-voxel block texel density.
  const waterUniforms = {
    uWaterTime: { value: 0 },
    uWaterPhase: { value: 0 },
    uWaterFlowX: { value: 0.042 },
    uWaterFlowZ: { value: 0.068 },
    uWaterGust: { value: 0.45 },
    uWaterChop: { value: 0.65 },
  };
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    normalMap: waterNormalTexture,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap: waterRoughnessTexture,
    roughness: 0.44,
    metalness: 0.16,
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    envMapIntensity: 0.56,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  waterMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterUniforms.uWaterTime;
    shader.uniforms.uWaterPhase = waterUniforms.uWaterPhase;
    shader.uniforms.uWaterFlowX = waterUniforms.uWaterFlowX;
    shader.uniforms.uWaterFlowZ = waterUniforms.uWaterFlowZ;
    shader.uniforms.uWaterGust = waterUniforms.uWaterGust;
    shader.uniforms.uWaterChop = waterUniforms.uWaterChop;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWaterWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaterTime;
        uniform float uWaterPhase;
        uniform float uWaterFlowX;
        uniform float uWaterFlowZ;
        uniform float uWaterGust;
        uniform float uWaterChop;
        varying vec3 vWaterWorldPos;
        float wHash2(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Non-linear wind-gust modulated multi-directional wave bands snapped to 16 px/m voxel grid
        vec2 wDir = normalize(vec2(uWaterFlowX, uWaterFlowZ) + vec2(0.0001));
        vec2 wPerp = vec2(-wDir.y, wDir.x);
        vec2 wDriftA = wDir * (uWaterPhase * 0.42) + wPerp * sin(uWaterTime * 0.37) * 0.18;
        vec2 wDriftB = -wDir * (uWaterPhase * 0.19) + wPerp * (uWaterPhase * 0.27);
        vec2 wPx = floor((vWaterWorldPos.xz + wDriftA) * 16.0) / 16.0;
        vec2 wPxSlow = floor((vWaterWorldPos.xz + wDriftB) * 8.0) / 8.0;
        float wCellA = wHash2(wPx * 2.0);
        float wWave1 = sin(dot(wPxSlow, wDir) * 2.8 + uWaterPhase * 1.15) * 0.5 + 0.5;
        float wWave2 = sin(dot(wPxSlow, wPerp) * 2.1 - uWaterTime * 0.62 + wWave1 * 1.35) * 0.5 + 0.5;
        float chopAmp = (0.35 + 0.65 * uWaterGust) * uWaterChop;
        float wRipple = floor((wCellA * 0.30 + wWave1 * 0.42 + wWave2 * 0.28) * 4.0) / 4.0;
        diffuseColor.rgb *= mix(0.96, 0.88 + wRipple * 0.24, clamp(chopAmp, 0.15, 1.0));`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// Quantize total outgoing lighting / sky reflection into crisp pixel-stepped water shimmer bands
        vec2 qCell = floor((vWaterWorldPos.xz + vec2(uWaterPhase * 0.22, -uWaterPhase * 0.16)) * 16.0);
        float qNoise = wHash2(qCell);
        float luma = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
        // Posterize bright specular/sky reflections so glints lock cleanly to pixel blocks instead of smooth streaks
        float glintStep = smoothstep(0.47 - uWaterGust * 0.04, 0.51, luma + (qNoise - 0.5) * (0.14 + uWaterGust * 0.08));
        float qBand = floor(luma * 7.0 + qNoise * 0.35) / 7.0;
        float scaleBand = luma > 0.001 ? clamp(qBand / luma, 0.80, 1.16) : 1.0;
        outgoingLight = mix(outgoingLight * scaleBand, vec3(0.92, 0.96, 1.0) * max(luma, 0.55), glintStep * (0.12 + uWaterGust * 0.18));
        #include <opaque_fragment>`,
      );
  };
  waterMaterial.customProgramCacheKey = () => 'scarred-pixel-water-v2';

  let waterScrollPhase = 0;
  let lastFoliageShakeNorm = 0.25;
  const updateWater = (dt: number, windX: number, windZ: number, gustEnv = 0.5, waterChop = 0.65, foliageSwayAmp = 0.16) => {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    const safeGust = Math.max(0.08, Math.min(1.45, gustEnv));
    const windLen = Math.hypot(windX, windZ);
    const dirX = windLen > 0.05 ? windX / windLen : 0.84;
    const dirZ = windLen > 0.05 ? windZ / windLen : 0.54;

    // Update expressive foliage wind uniforms (calm breeze -> rolling gust -> strong shake)
    const windFactor = Math.min(2.1, 0.52 + windLen * 0.13);
    foliageWindUniforms.uWindTime.value += safeDt * (0.9 + safeGust * 0.95 + Math.min(0.9, windLen * 0.08));
    foliageWindUniforms.uWindDir.value.set(dirX, dirZ);
    const targetStrength = Math.min(0.32, Math.max(0.045, foliageSwayAmp * safeGust * windFactor));
    foliageWindUniforms.uWindStrength.value = targetStrength;
    // Normalized 0..~1.6 shake metric driving dynamic falling-leaf spawn & drift rates
    lastFoliageShakeNorm = targetStrength / 0.18;

    // Decay active gunshot foliage ripple impulses smoothly
    const gDecay = Math.exp(-safeDt * 4.2);
    for (let gi = 0; gi < 4; gi++) {
      const gp = gustPosSlots[gi].value;
      if (gp.w > 0.004) {
        gp.w *= gDecay;
        if (gp.w <= 0.004) gp.w = 0;
      }
    }

    // Non-linear wind-modulated water wave phase: relaxes smoothly during lulls, builds during gusts
    const phaseRate = 0.24 + safeGust * (0.58 + Math.min(0.9, windLen * 0.09)) * waterChop;
    waterScrollPhase += safeDt * phaseRate;
    waterUniforms.uWaterTime.value += safeDt;
    waterUniforms.uWaterPhase.value = waterScrollPhase;
    waterUniforms.uWaterGust.value = safeGust;
    waterUniforms.uWaterChop.value = waterChop;

    const baseFlowX = dirX * (0.018 + Math.min(0.055, windLen * 0.0045)) * (0.35 + safeGust * 0.75);
    const baseFlowZ = dirZ * (0.018 + Math.min(0.055, windLen * 0.0045)) * (0.35 + safeGust * 0.75);
    waterUniforms.uWaterFlowX.value = baseFlowX;
    waterUniforms.uWaterFlowZ.value = baseFlowZ;

    // Modulate normal map strength smoothly with wind gusts for visible calm-to-ripple shifts
    const nScale = 0.36 + safeGust * 0.58 * waterChop;
    waterMaterial.normalScale.set(nScale, nScale);

    // Advance normal/roughness texture offsets non-linearly so water never scrolls in a mechanical straight line
    const wobble = Math.sin(waterUniforms.uWaterTime.value * 0.41) * 0.006 * safeGust;
    waterNormalTexture.offset.x = (waterNormalTexture.offset.x + (baseFlowX + wobble) * safeDt) % 1;
    waterNormalTexture.offset.y = (waterNormalTexture.offset.y + (baseFlowZ - wobble * 0.7) * safeDt) % 1;
    waterRoughnessTexture.offset.x = (waterRoughnessTexture.offset.x - baseFlowX * 0.48 * safeDt + wobble * 0.5 * safeDt) % 1;
    waterRoughnessTexture.offset.y = (waterRoughnessTexture.offset.y + baseFlowZ * 0.36 * safeDt) % 1;
  };

  const toMinFilter = (
    m: 'nearest' | 'linear' | 'nearest_mipmap_linear' | 'linear_mipmap_linear',
  ): THREE.MinificationTextureFilter => {
    switch (m) {
      case 'nearest':
        return THREE.NearestFilter;
      case 'linear':
        return THREE.LinearFilter;
      case 'linear_mipmap_linear':
        return THREE.LinearMipmapLinearFilter;
      case 'nearest_mipmap_linear':
      default:
        return THREE.NearestMipmapLinearFilter;
    }
  };

  const updateTexFilter = (tex: THREE.Texture, mag: THREE.MagnificationTextureFilter, min: THREE.MinificationTextureFilter, aniso: number) => {
    if (tex.magFilter === mag && tex.minFilter === min && tex.anisotropy === aniso) return;
    tex.magFilter = mag;
    tex.minFilter = min;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
  };

  const applyTextureFiltering = (mode: TextureFilteringMode, maxDevAniso: number) => {
    const spec = resolveTextureFilterSpec(mode, maxDevAniso);
    const atlasMag = spec.albedoMagLinear ? THREE.LinearFilter : THREE.NearestFilter;
    const atlasMin = toMinFilter(spec.albedoMinMode);
    const auxAniso = Math.min(2, spec.anisotropy);
    updateTexFilter(albedoTexture, atlasMag, atlasMin, spec.anisotropy);
    updateTexFilter(normalTexture, atlasMag, atlasMin, auxAniso);
    updateTexFilter(roughnessTexture, atlasMag, atlasMin, auxAniso);
    const detailMag = spec.detailMagLinear ? THREE.LinearFilter : THREE.NearestFilter;
    const detailMin = toMinFilter(spec.detailMinMode);
    updateTexFilter(waterNormalTexture, detailMag, detailMin, auxAniso);
    updateTexFilter(waterRoughnessTexture, detailMag, detailMin, auxAniso);
  };

  return {
    binary,
    archive,
    albedoTexture,
    normalTexture,
    roughnessTexture,
    waterNormalTexture,
    waterRoughnessTexture,
    solidMaterial,
    debrisMaterial,
    lodMaterial,
    lodNoShadowMaterial,
    cutoutMaterial,
    bushTexture,
    bushCutoutMaterial,
    tallFloraTexture,
    tallFloraCutoutMaterial,
    caveTexture,
    caveSolidMaterial,
    caveGlowMaterial,
    glassMaterial,
    waterMaterial,
    updateWater,
    triggerFoliageGust,
    getFoliageWindIntensity: () => lastFoliageShakeNorm,
    applyTextureFiltering,
    dispose: () => {
      albedoTexture.dispose();
      normalTexture.dispose();
      roughnessTexture.dispose();
      waterNormalTexture.dispose();
      waterRoughnessTexture.dispose();
      bushTexture.dispose();
      tallFloraTexture.dispose();
      caveTexture.dispose();
      solidMaterial.dispose();
      debrisMaterial.dispose();
      lodMaterial.dispose();
      lodNoShadowMaterial.dispose();
      cutoutMaterial.dispose();
      bushCutoutMaterial.dispose();
      tallFloraCutoutMaterial.dispose();
      caveSolidMaterial.dispose();
      caveGlowMaterial.dispose();
      glassMaterial.dispose();
      waterMaterial.dispose();
    },
  };
}

interface FaceDef {
  dir: [number, number, number];
  tangentU: [number, number, number];
  tangentV: [number, number, number];
  corners: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
  shade: number;
}

const FACES: readonly FaceDef[] = [
  // +Y Top
  { dir: [0, 1, 0], tangentU: [1, 0, 0], tangentV: [0, 0, 1], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 0.96 },
  // -Y Bottom
  { dir: [0, -1, 0], tangentU: [1, 0, 0], tangentV: [0, 0, 1], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.34 },
  // +X East
  { dir: [1, 0, 0], tangentU: [0, 0, 1], tangentV: [0, 1, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.78 },
  // -X West
  { dir: [-1, 0, 0], tangentU: [0, 0, 1], tangentV: [0, 1, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.56 },
  // +Z South
  { dir: [0, 0, 1], tangentU: [1, 0, 0], tangentV: [0, 1, 0], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.82 },
  // -Z North
  { dir: [0, 0, -1], tangentU: [1, 0, 0], tangentV: [0, 1, 0], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.50 },
];

const PAD_DIM = 18;
const PAD_PLANE = PAD_DIM * PAD_DIM; // 324
// Reusable 18×18×18 padded block scratch buffer eliminates thousands of world.getBlock() Map lookups per subchunk
const _paddedBlocks = new Uint16Array(PAD_DIM * PAD_DIM * PAD_DIM);
const _blendWeights = new Float32Array(4);
const SLAB_FACE_IDS = [0, 2, 3, 4, 5] as const;

function isBlockIdOpaqueForCulling(bId: number): boolean {
  if (bId === BLOCK_IDS.AIR) return false;
  if (blockIdToWorkbenchKind(bId)) return true;
  if (bId === BLOCK_IDS.CAMPFIRE_HEARTH || bId === BLOCK_IDS.WHITE_PICKET_FENCE) return false;
  const tr = getBlockTrait(bId);
  if (!tr) return false;
  if (tr.isTreeLog) return false;
  if (
    tr.isCutout ||
    tr.isGlass ||
    tr.isLiquid ||
    tr.isDoor ||
    tr.isLadder ||
    tr.isTrapdoor ||
    tr.isStair ||
    tr.isPickupNode
  ) {
    return false;
  }
  return tr.isSolid;
}

function getPaddedBlock(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
): number {
  if (vy < 0 || vy >= world.sizeY) return BLOCK_IDS.AIR;
  const lx = vx - baseVx;
  const ly = vy - baseVy;
  const lz = vz - baseVz;
  if (lx >= -1 && lx <= 16 && ly >= -1 && ly <= 16 && lz >= -1 && lz <= 16) {
    return _paddedBlocks[(ly + 1) * PAD_PLANE + (lz + 1) * PAD_DIM + (lx + 1)];
  }
  return world.getBlock(vx, vy, vz);
}

function isOpaquePadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
): boolean {
  if (vy < 0) return true;
  if (vy >= world.sizeY) return false;
  const lx = vx - baseVx;
  const ly = vy - baseVy;
  const lz = vz - baseVz;
  const bId =
    lx >= -1 && lx <= 16 && ly >= -1 && ly <= 16 && lz >= -1 && lz <= 16
      ? _paddedBlocks[(ly + 1) * PAD_PLANE + (lz + 1) * PAD_DIM + (lx + 1)]
      : world.getBlock(vx, vy, vz);
  return isBlockIdOpaqueForCulling(bId);
}

function isSolidPadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
): boolean {
  const bId = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy, vz);
  if (bId === BLOCK_IDS.AIR) return false;
  const tr = getBlockTrait(bId);
  return tr ? tr.isSolid : true;
}

/**
 * Exact 3-neighbor voxel Ambient Occlusion (side1, side2, corner) using the padded 18³ buffer!
 */
function sampleCornerAOPadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
  face: FaceDef,
  corner: [number, number, number],
): number {
  const nx = vx + face.dir[0];
  const ny = vy + face.dir[1];
  const nz = vz + face.dir[2];

  // Signed step (-1 or +1) along face's tangentU and tangentV axes for this vertex corner
  const su =
    face.tangentU[0] !== 0
      ? corner[0] === 0 ? -1 : 1
      : face.tangentU[1] !== 0
        ? corner[1] === 0 ? -1 : 1
        : corner[2] === 0 ? -1 : 1;
  const sv =
    face.tangentV[0] !== 0
      ? corner[0] === 0 ? -1 : 1
      : face.tangentV[1] !== 0
        ? corner[1] === 0 ? -1 : 1
        : corner[2] === 0 ? -1 : 1;

  const udx = face.tangentU[0] * su;
  const udy = face.tangentU[1] * su;
  const udz = face.tangentU[2] * su;

  const vdx = face.tangentV[0] * sv;
  const vdy = face.tangentV[1] * sv;
  const vdz = face.tangentV[2] * sv;

  const side1 = isOpaquePadded(world, baseVx, baseVy, baseVz, nx + udx, ny + udy, nz + udz) ? 1 : 0;
  const side2 = isOpaquePadded(world, baseVx, baseVy, baseVz, nx + vdx, ny + vdy, nz + vdz) ? 1 : 0;
  const diag =
    side1 && side2
      ? 1
      : isOpaquePadded(world, baseVx, baseVy, baseVz, nx + udx + vdx, ny + udy + vdy, nz + udz + vdz)
        ? 1
        : 0;

  const occ = side1 + side2 + diag; // 0..3
  return occ === 0 ? 1.0 : occ === 1 ? 0.70 : occ === 2 ? 0.44 : 0.24;
}

interface GeoAccum {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  blendUvs: number[];
  blendWeights: number[];
  swayWeights: number[];
  indices: number[];
  vCount: number;
}

function makeAccum(): GeoAccum {
  return { positions: [], normals: [], uvs: [], colors: [], blendUvs: [], blendWeights: [], swayWeights: [], indices: [], vCount: 0 };
}

function resetAccum(acc: GeoAccum): GeoAccum {
  acc.positions.length = 0;
  acc.normals.length = 0;
  acc.uvs.length = 0;
  acc.colors.length = 0;
  acc.blendUvs.length = 0;
  acc.blendWeights.length = 0;
  acc.swayWeights.length = 0;
  acc.indices.length = 0;
  acc.vCount = 0;
  return acc;
}

// Reusable module-level accumulators eliminate 28 JS array allocations per subchunk rebuild
const _scSolid = makeAccum();
const _scCutout = makeAccum();
const _scBush = makeAccum();
const _scTallFlora = makeAccum();
const _scCaveSolid = makeAccum();
const _scCaveGlow = makeAccum();
const _scGlass = makeAccum();
const _scWater = makeAccum();
const _lodSampleCache = new Map<number, { vy: number; tileId: number; tintR: number; tintG: number; tintB: number }>();

function padBlendDefaults(acc: GeoAccum): void {
  const missing = acc.vCount - acc.blendWeights.length;
  if (missing <= 0) return;
  const uvStart = acc.blendWeights.length * 2;
  for (let i = 0; i < missing; i++) {
    acc.blendUvs.push(acc.uvs[uvStart + i * 2] ?? 0, acc.uvs[uvStart + i * 2 + 1] ?? 0);
    acc.blendWeights.push(0);
  }
}

function isLiquidAtPadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  qx: number,
  qy: number,
  qz: number,
): boolean {
  const qId = getPaddedBlock(world, baseVx, baseVy, baseVz, qx, qy, qz);
  const qTr = getBlockTrait(qId);
  if (qTr?.isLiquid) return true;
  return isWaterPermeableBlock(qId) && world.getWaterLevel(qx, qy, qz) > 0;
}

function cellLiquidHeightPadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  qx: number,
  qy: number,
  qz: number,
): number {
  if (!isLiquidAtPadded(world, baseVx, baseVy, baseVz, qx, qy, qz)) return -1;
  if (isLiquidAtPadded(world, baseVx, baseVy, baseVz, qx, qy + 1, qz)) return 1.0;
  const ql = world.getWaterLevel(qx, qy, qz);
  if (ql >= 8) return 1.0;
  if (ql === 7) return 0.88;
  return Math.max(0.14, 0.14 + (ql / 7) * 0.74);
}

function sampleCornerTopYPadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
  aboveLiquid: boolean,
  cxOff: number,
  czOff: number,
): number {
  if (aboveLiquid) return (vy + 1) * VOXEL_SIZE;
  let sum = 0;
  let weight = 0;
  for (let dx = -1; dx <= 0; dx++) {
    for (let dz = -1; dz <= 0; dz++) {
      const nx = vx + cxOff + dx;
      const nz = vz + czOff + dz;
      const hAbove = cellLiquidHeightPadded(world, baseVx, baseVy, baseVz, nx, vy + 1, nz);
      if (hAbove > 0) return (vy + 1) * VOXEL_SIZE;
      const h = cellLiquidHeightPadded(world, baseVx, baseVy, baseVz, nx, vy, nz);
      if (h > 0) {
        const w = h >= 0.87 ? 8 : 1;
        sum += h * w;
        weight += w;
      } else if (!isSolidPadded(world, baseVx, baseVy, baseVz, nx, vy, nz)) {
        weight += 1;
      }
    }
  }
  const frac = weight > 0 ? Math.max(0.12, Math.min(1.0, sum / weight)) : 0.88;
  return (vy + frac) * VOXEL_SIZE;
}

function isLogNeighborPadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
  isCactus: boolean,
  dx: number,
  dy: number,
  dz: number,
): boolean {
  const nb = getPaddedBlock(world, baseVx, baseVy, baseVz, vx + dx, vy + dy, vz + dz);
  if (isCactus) return nb === BLOCK_IDS.SAGUARO_CACTUS;
  const nt = getBlockTrait(nb);
  return Boolean(nt?.isTreeLog && !nt?.isSlab && nb !== BLOCK_IDS.SAGUARO_CACTUS);
}

function isLeafNeighborPadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
  isCactus: boolean,
  dx: number,
  dy: number,
  dz: number,
): boolean {
  if (isCactus) return false;
  const nb = getPaddedBlock(world, baseVx, baseVy, baseVz, vx + dx, vy + dy, vz + dz);
  return Boolean(getBlockTrait(nb)?.isTreeLeaf);
}

function isSolidSupportPadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
  dx: number,
  dy: number,
  dz: number,
): boolean {
  const nb = getPaddedBlock(world, baseVx, baseVy, baseVz, vx + dx, vy + dy, vz + dz);
  return nb !== BLOCK_IDS.AIR && Boolean(getBlockTrait(nb)?.isSolid);
}

function emitStickGeo(
  solid: GeoAccum,
  bu0: number,
  bv0: number,
  bdu: number,
  bdv: number,
  cx: number,
  cy: number,
  cz: number,
  len: number,
  thick: number,
  ang: number,
): void {
  padBlendDefaults(solid);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const hl = len * 0.5;
  const ht = thick * 0.5;
  for (let fIdx = 0; fIdx < 6; fIdx++) {
    const face = FACES[fIdx];
    const fSpanU = face.tangentU[0] !== 0 ? len : thick;
    const fSpanV = face.tangentV[0] !== 0 ? len : thick;
    const fu1 = bu0 + bdu * Math.min(1, fSpanU / VOXEL_SIZE);
    const fv1 = bv0 + bdv * Math.min(1, fSpanV / VOXEL_SIZE);
    const nrx = face.dir[0] * ca - face.dir[2] * sa;
    const nrz = face.dir[0] * sa + face.dir[2] * ca;
    const sh = face.shade * 0.9;
    for (let c = 0; c < 4; c++) {
      const corner = face.corners[c];
      const lx = (corner[0] - 0.5) * 2 * hl;
      const ly = corner[1] * thick;
      const lz = (corner[2] - 0.5) * 2 * ht;
      solid.positions.push(cx + lx * ca - lz * sa, cy + ly, cz + lx * sa + lz * ca);
      solid.normals.push(nrx, face.dir[1], nrz);
      solid.colors.push(sh, sh * 0.96, sh * 0.9);
    }
    solid.uvs.push(bu0, bv0, fu1, bv0, fu1, fv1, bu0, fv1);
    solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
    solid.vCount += 4;
    padBlendDefaults(solid);
  }
}

function emitLogBoxGeo(
  solid: GeoAccum,
  u0: number,
  v0: number,
  du: number,
  dv: number,
  x0: number,
  y0: number,
  z0: number,
  sx: number,
  sy: number,
  sz: number,
  shadeTint = 1.0,
): void {
  for (let fIdx = 0; fIdx < 6; fIdx++) {
    const face = FACES[fIdx];
    const fSpanU = face.tangentU[0] !== 0 ? sx : face.tangentU[1] !== 0 ? sy : sz;
    const fSpanV = face.tangentV[0] !== 0 ? sx : face.tangentV[1] !== 0 ? sy : sz;
    const fu1 = u0 + du * Math.min(1, fSpanU / VOXEL_SIZE);
    const fv1 = v0 + dv * Math.min(1, fSpanV / VOXEL_SIZE);
    const sh = face.shade * shadeTint;
    for (let c = 0; c < 4; c++) {
      const corner = face.corners[c];
      solid.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
      solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
      solid.colors.push(sh, sh * 0.99, sh * 0.97);
    }
    solid.uvs.push(u0, v0, fu1, v0, fu1, fv1, u0, fv1);
    solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
    solid.vCount += 4;
    padBlendDefaults(solid);
  }
}

function emitRockBoxGeo(
  solid: GeoAccum,
  ru0: number,
  rv0: number,
  rdu: number,
  rdv: number,
  x0: number,
  y0: number,
  z0: number,
  sx: number,
  sy: number,
  sz: number,
  shadeBias: number,
): void {
  for (let fIdx = 0; fIdx < 6; fIdx++) {
    const face = FACES[fIdx];
    const fSpanU = face.tangentU[0] !== 0 ? sx : face.tangentU[1] !== 0 ? sy : sz;
    const fSpanV = face.tangentV[0] !== 0 ? sx : face.tangentV[1] !== 0 ? sy : sz;
    const fu1 = ru0 + rdu * Math.min(1, fSpanU / VOXEL_SIZE);
    const fv1 = rv0 + rdv * Math.min(1, fSpanV / VOXEL_SIZE);
    const b = face.shade * shadeBias;
    for (let c = 0; c < 4; c++) {
      const corner = face.corners[c];
      solid.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
      solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
      solid.colors.push(b, b, b);
    }
    solid.uvs.push(ru0, rv0, fu1, rv0, fu1, fv1, ru0, fv1);
    solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
    solid.vCount += 4;
    padBlendDefaults(solid);
  }
}

function emitFenceBoxGeo(
  solid: GeoAccum,
  u0: number,
  v0: number,
  du: number,
  dv: number,
  x0: number,
  y0: number,
  z0: number,
  sx: number,
  sy: number,
  sz: number,
  shadeTint = 1.0,
): void {
  for (let fIdx = 0; fIdx < 6; fIdx++) {
    const face = FACES[fIdx];
    const fSpanU = face.tangentU[0] !== 0 ? sx : face.tangentU[1] !== 0 ? sy : sz;
    const fSpanV = face.tangentV[0] !== 0 ? sx : face.tangentV[1] !== 0 ? sy : sz;
    const fu1 = u0 + du * Math.min(1, fSpanU / VOXEL_SIZE);
    const fv1 = v0 + dv * Math.min(1, fSpanV / VOXEL_SIZE);
    const sh = face.shade * shadeTint;
    const cr = 0.95 * sh;
    const cg = 0.94 * sh;
    const cb = 0.91 * sh;
    for (let c = 0; c < 4; c++) {
      const corner = face.corners[c];
      solid.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
      solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
      solid.colors.push(cr, cg, cb);
    }
    solid.uvs.push(u0, v0, fu1, v0, fu1, fv1, u0, fv1);
    solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
    solid.vCount += 4;
    padBlendDefaults(solid);
  }
}

function finishAccum(
  acc: GeoAccum,
  includeBlend = false,
  bounds?: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number },
  includeSway = false,
): THREE.BufferGeometry | null {
  if (acc.vCount === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(acc.positions), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(acc.normals), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(acc.uvs), 2));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(acc.colors), 3));
  if (includeSway) {
    const swArr = new Float32Array(acc.vCount);
    const len = Math.min(acc.vCount, acc.swayWeights.length);
    for (let i = 0; i < len; i++) swArr[i] = acc.swayWeights[i];
    geo.setAttribute('aSway', new THREE.BufferAttribute(swArr, 1));
  }
  if (includeBlend) {
    let hasBlend = false;
    const bw = acc.blendWeights;
    for (let i = 0; i < bw.length; i++) {
      if (bw[i] > 0.001) {
        hasBlend = true;
        break;
      }
    }
    if (hasBlend) {
      padBlendDefaults(acc);
      geo.setAttribute('aBlendUv', new THREE.BufferAttribute(new Float32Array(acc.blendUvs), 2));
      geo.setAttribute('aBlendWeight', new THREE.BufferAttribute(new Float32Array(acc.blendWeights), 1));
    }
  }
  const idxArr = acc.vCount <= 65535 ? new Uint16Array(acc.indices) : new Uint32Array(acc.indices);
  geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
  if (bounds) {
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cy = (bounds.minY + bounds.maxY) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    const hx = bounds.maxX - cx;
    const hy = bounds.maxY - cy;
    const hz = bounds.maxZ - cz;
    const r = Math.sqrt(hx * hx + hy * hy + hz * hz);
    if (geo.boundingSphere) {
      geo.boundingSphere.center.set(cx, cy, cz);
      geo.boundingSphere.radius = r;
    } else {
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
    }
  } else {
    geo.computeBoundingSphere();
  }
  return geo;
}

/**
 * Deterministic geological continuity priority so higher-cover soils (snow > grass > pine duff > loam >
 * sage > sand > clay > gravel > scree > bedrock) feather one-way over lower materials — eliminating
 * conflicting border transitions and Z-fighting along shared terrain seams!
 */
export function getTerrainBlendPriority(blockId: number): number {
  switch (blockId) {
    case BLOCK_IDS.SNOW_DRIFT:
      return 100;
    case BLOCK_IDS.MEADOW_SOD:
      return 90;
    case BLOCK_IDS.PINE_DUFF:
      return 82;
    case BLOCK_IDS.HIGH_PLAINS_LOAM:
      return 74;
    case BLOCK_IDS.SANDY_SAGE_SOIL:
      return 66;
    case BLOCK_IDS.RED_DESERT_SAND:
      return 58;
    case BLOCK_IDS.WET_BENTONITE_CLAY:
    case BLOCK_IDS.DRY_BENTONITE_CLAY:
      return 50;
    case BLOCK_IDS.CREEK_GRAVEL:
      return 42;
    case BLOCK_IDS.ALPINE_SCREE:
      return 34;
    case BLOCK_IDS.RED_DESERT_SANDSTONE:
      return 24;
    case BLOCK_IDS.WIND_RIVER_GRANITE:
    case BLOCK_IDS.CAVE_STONE:
    case BLOCK_IDS.WET_LIMESTONE:
    case BLOCK_IDS.MOSSY_CAVE_STONE:
    case BLOCK_IDS.CAVE_SLATE:
    case BLOCK_IDS.DEEP_BASALT:
    case BLOCK_IDS.CALCITE_BLOCK:
    case BLOCK_IDS.CAVE_MOSS_BLOCK:
      return 16;
    default:
      return 10;
  }
}

const CAVE_ATLAS_SOLID_TILE: Record<number, number> = {
  [BLOCK_IDS.CAVE_SLATE]: CAVE_ATLAS_TILES.CAVE_SLATE,
  [BLOCK_IDS.DEEP_BASALT]: CAVE_ATLAS_TILES.DEEP_BASALT,
  [BLOCK_IDS.CALCITE_BLOCK]: CAVE_ATLAS_TILES.CALCITE_BLOCK,
  [BLOCK_IDS.CAVE_MOSS_BLOCK]: CAVE_ATLAS_TILES.CAVE_MOSS_BLOCK,
  [BLOCK_IDS.MINE_TIMBER_BRACE]: CAVE_ATLAS_TILES.MINE_TIMBER_BRACE,
};

const CAVE_ATLAS_GLOW_TILE: Record<number, number> = {
  [BLOCK_IDS.MAGMA_CRUST]: CAVE_ATLAS_TILES.MAGMA_CRUST,
  [BLOCK_IDS.CAVE_MUSHROOM_CAP]: CAVE_ATLAS_TILES.CAVE_MUSHROOM_CAP,
  [BLOCK_IDS.AMETHYST_CRYSTAL]: CAVE_ATLAS_TILES.AMETHYST_CRYSTAL,
  [BLOCK_IDS.SULFUR_CRYSTAL]: CAVE_ATLAS_TILES.SULFUR_CRYSTAL,
  [BLOCK_IDS.GLOW_LICHEN]: CAVE_ATLAS_TILES.GLOW_LICHEN,
};

/**
 * Computes a consistent, priority-ordered dominant natural terrain neighbor tile + per-corner blend weights [0..0.72]
 * for seamless real-time GPU terrain blending across grass, loam, sand, snow, duff, clay & stone with ZERO Z-fighting!
 */
// Reusable scratch arrays for zero-allocation terrain blend priority tallying (major chunk-meshing FPS gain!)
const _blendIds = new Int32Array(8);
const _blendCounts = new Int32Array(8);
const _blendNbCache = new Int32Array(9);

function computeTerrainBlendForFacePadded(
  world: HalfVoxelWorld,
  baseVx: number,
  baseVy: number,
  baseVz: number,
  vx: number,
  vy: number,
  vz: number,
  selfBlockId: number,
  face: FaceDef,
): number {
  if (!world.isNaturalTerrainBlock(selfBlockId)) return -1;
  const selfPrio = getTerrainBlendPriority(selfBlockId);

  let bestBlock: number = BLOCK_IDS.AIR;
  let bestScore = -1;
  let used = 0;
  for (let oz = -1; oz <= 1; oz++) {
    const rowOff = (oz + 1) * 3;
    for (let ox = -1; ox <= 1; ox++) {
      if (ox === 0 && oz === 0) continue;
      const b0 = getPaddedBlock(world, baseVx, baseVy, baseVz, vx + ox, vy, vz + oz);
      _blendNbCache[rowOff + (ox + 1)] = b0;
      if (b0 === BLOCK_IDS.AIR || b0 === selfBlockId || !world.isNaturalTerrainBlock(b0)) continue;
      const nbPrio = getTerrainBlendPriority(b0);
      // Strict one-way priority dominance eliminates seam fighting and inverted borders
      if (nbPrio <= selfPrio) continue;
      const w = ox === 0 || oz === 0 ? 2 : 1;
      let slot = -1;
      for (let i = 0; i < used; i++) {
        if (_blendIds[i] === b0) {
          slot = i;
          break;
        }
      }
      if (slot === -1) {
        slot = used++;
        _blendIds[slot] = b0;
        _blendCounts[slot] = w;
      } else {
        _blendCounts[slot] += w;
      }
      const score = nbPrio * 16 + _blendCounts[slot];
      if (score > bestScore) {
        bestScore = score;
        bestBlock = b0;
      }
    }
  }
  if (bestBlock === BLOCK_IDS.AIR) return -1;
  const nbTrait = getBlockTrait(bestBlock);
  if (!nbTrait) return -1;

  for (let c = 0; c < 4; c++) {
    const corner = face.corners[c];
    const xi = corner[0] === 0 ? 0 : 2;
    const zi = corner[2] === 0 ? 0 : 6;
    const n1 = _blendNbCache[3 + xi] === bestBlock ? 1 : 0;
    const n2 = _blendNbCache[zi + 1] === bestBlock ? 1 : 0;
    const n3 = _blendNbCache[zi + xi] === bestBlock ? 1 : 0;
    const hits = n1 + n2 + n3;
    _blendWeights[c] = hits === 0 ? 0 : hits === 1 ? 0.34 : hits === 2 ? 0.52 : 0.68;
  }
  return nbTrait.wytexTileId;
}

export interface SubchunkGeometries {
  solidGeo: THREE.BufferGeometry | null;
  cutoutGeo: THREE.BufferGeometry | null;
  bushGeo: THREE.BufferGeometry | null;
  tallFloraGeo: THREE.BufferGeometry | null;
  caveSolidGeo: THREE.BufferGeometry | null;
  caveGlowGeo: THREE.BufferGeometry | null;
  glassGeo: THREE.BufferGeometry | null;
  waterGeo: THREE.BufferGeometry | null;
}

const DEFAULT_TILE_META = { basePorosity: 0.5 };

export function buildSubchunkGeometry(
  world: HalfVoxelWorld,
  sc: VoxelSubchunk,
  archive: DecodedWytexArchive,
  globalWetness: number,
  globalSnowDust: number,
  leafQuality: 'low' | 'medium' | 'high' | 'ultra' = 'high',
): SubchunkGeometries {
  if (sc.isHomogeneous() && sc.uniformBlockId === BLOCK_IDS.AIR) {
    return {
      solidGeo: null,
      cutoutGeo: null,
      bushGeo: null,
      tallFloraGeo: null,
      caveSolidGeo: null,
      caveGlowGeo: null,
      glassGeo: null,
      waterGeo: null,
    };
  }

  const solid = resetAccum(_scSolid);
  const cutout = resetAccum(_scCutout);
  const bush = resetAccum(_scBush);
  const tallFlora = resetAccum(_scTallFlora);
  const caveSolid = resetAccum(_scCaveSolid);
  const caveGlow = resetAccum(_scCaveGlow);
  const glass = resetAccum(_scGlass);
  const water = resetAccum(_scWater);

  const baseVx = sc.cx * SUBCHUNK_SIZE;
  const baseVy = sc.cy * SUBCHUNK_SIZE;
  const baseVz = sc.cz * SUBCHUNK_SIZE;

  // Populate 18×18×18 flat Uint16Array cache once per subchunk so all neighbor culling, AO, blend & water checks are zero-Map-lookup
  _paddedBlocks.fill(BLOCK_IDS.AIR);
  let scHasNaturalTerrain = false;
  if (sc.isHomogeneous()) {
    const u = sc.uniformBlockId;
    if (u !== BLOCK_IDS.AIR) {
      if (world.isNaturalTerrainBlock(u)) scHasNaturalTerrain = true;
      for (let ly = 0; ly < SUBCHUNK_SIZE; ly++) {
        const pyOff = (ly + 1) * PAD_PLANE + 1;
        for (let lz = 0; lz < SUBCHUNK_SIZE; lz++) {
          const rowOff = pyOff + (lz + 1) * PAD_DIM;
          _paddedBlocks.fill(u, rowOff, rowOff + SUBCHUNK_SIZE);
        }
      }
    }
  } else {
    const pal = sc.palette;
    const indices = sc.localIndices!;
    for (let ly = 0; ly < SUBCHUNK_SIZE; ly++) {
      const pyOff = (ly + 1) * PAD_PLANE + 1;
      const lyIdx = ly << 8;
      for (let lz = 0; lz < SUBCHUNK_SIZE; lz++) {
        const pOff = pyOff + (lz + 1) * PAD_DIM;
        const lzIdx = lyIdx | (lz << 4);
        for (let lx = 0; lx < SUBCHUNK_SIZE; lx++) {
          const b = pal[indices[lzIdx | lx]] ?? BLOCK_IDS.AIR;
          _paddedBlocks[pOff + lx] = b;
          if (!scHasNaturalTerrain && b !== BLOCK_IDS.AIR && world.isNaturalTerrainBlock(b)) {
            scHasNaturalTerrain = true;
          }
        }
      }
    }
  }

  let belowHasNonAir = false;
  for (let oy = -1; oy <= 1; oy++) {
    const ncy = sc.cy + oy;
    if (ncy < 0 || ncy >= CHUNKS_Y) continue;
    const lyStart = oy === -1 ? -1 : oy === 0 ? 0 : 16;
    const lyEnd = oy === -1 ? -1 : oy === 0 ? 15 : 16;
    for (let oz = -1; oz <= 1; oz++) {
      const lzStart = oz === -1 ? -1 : oz === 0 ? 0 : 16;
      const lzEnd = oz === -1 ? -1 : oz === 0 ? 15 : 16;
      for (let ox = -1; ox <= 1; ox++) {
        if (ox === 0 && oy === 0 && oz === 0) continue;
        const nbSc = world.getSubchunk(sc.cx + ox, ncy, sc.cz + oz);
        if (!nbSc) continue;
        if (nbSc.isHomogeneous() && nbSc.uniformBlockId === BLOCK_IDS.AIR) continue;
        if (ox === 0 && oy === -1 && oz === 0) belowHasNonAir = true;
        const lxStart = ox === -1 ? -1 : ox === 0 ? 0 : 16;
        const lxEnd = ox === -1 ? -1 : ox === 0 ? 15 : 16;
        if (nbSc.isHomogeneous()) {
          const u = nbSc.uniformBlockId;
          for (let ly = lyStart; ly <= lyEnd; ly++) {
            const pyOff = (ly + 1) * PAD_PLANE;
            for (let lz = lzStart; lz <= lzEnd; lz++) {
              const pOff = pyOff + (lz + 1) * PAD_DIM;
              for (let lx = lxStart; lx <= lxEnd; lx++) {
                _paddedBlocks[pOff + (lx + 1)] = u;
              }
            }
          }
        } else {
          for (let ly = lyStart; ly <= lyEnd; ly++) {
            const nly = ly & 15;
            const pyOff = (ly + 1) * PAD_PLANE;
            for (let lz = lzStart; lz <= lzEnd; lz++) {
              const nlz = lz & 15;
              const pOff = pyOff + (lz + 1) * PAD_DIM;
              for (let lx = lxStart; lx <= lxEnd; lx++) {
                _paddedBlocks[pOff + (lx + 1)] = nbSc.getBlock(lx & 15, nly, nlz);
              }
            }
          }
        }
      }
    }
  }
  const canHaveTerrainSlabs = scHasNaturalTerrain || belowHasNonAir;

  const uStep = 1 / ATLAS_COLS;
  const vStep = 1 / ATLAS_ROWS;
  const pad = 0.002;

  for (let ly = 0; ly < SUBCHUNK_SIZE; ly++) {
    const vy = baseVy + ly;
    const pyOff = (ly + 1) * PAD_PLANE;
    const belowYOff = ly * PAD_PLANE;
    for (let lz = 0; lz < SUBCHUNK_SIZE; lz++) {
      const vz = baseVz + lz;
      const pzOff = (lz + 1) * PAD_DIM;
      const rowOff = pyOff + pzOff + 1;
      for (let lx = 0; lx < SUBCHUNK_SIZE; lx++) {
        const vx = baseVx + lx;
        const blockId = _paddedBlocks[rowOff + lx];
        if (blockIdToWorkbenchKind(blockId)) continue;

        // 0. Dynamic 0.25m Half-Height Terrain Slabs (skip entirely if neither this subchunk nor the one below has non-air ground)
        if (blockId === BLOCK_IDS.AIR) {
          if (!canHaveTerrainSlabs) continue;
          if (ly === 0 && !belowHasNonAir) continue;
          const belowLocal = _paddedBlocks[belowYOff + pzOff + lx + 1];
          if (belowLocal === BLOCK_IDS.AIR || !world.isNaturalTerrainBlock(belowLocal)) continue;
          const slabId = world.getDynamicTerrainSlabBlock(vx, vy, vz);
          if (slabId === BLOCK_IDS.AIR) continue;
          const slabTrait = getBlockTrait(slabId);
          if (!slabTrait) continue;

          const stId = slabTrait.wytexTileId;
          const sCol = stId % ATLAS_COLS;
          const sRow = Math.floor(stId / ATLAS_COLS);
          const su0 = sCol * uStep + pad;
          const su1 = (sCol + 1) * uStep - pad;
          const sv0 = (ATLAS_ROWS - 1 - sRow) * vStep + pad;
          const sv1 = (ATLAS_ROWS - sRow) * vStep - pad;
          const svMid = sv0 + (sv1 - sv0) * 0.5;

          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const slabH = VOXEL_SIZE * 0.5;

          const envPacked = world.getEnvPacked(vx, vy - 1, vz);
          const env = unpackEnvField(envPacked);
          const meta = archive.tileMeta[stId] ?? DEFAULT_TILE_META;
          const effWet = Math.max(env.moisture, globalWetness * 0.85);
          const wetDark = 1 - effWet * meta.basePorosity * 0.34;
          const charDark = 1 - env.char * 0.72;

          // Emit top (+Y) and exposed half-height side faces (0, 2, 3, 4, 5)
          for (let fi = 0; fi < SLAB_FACE_IDS.length; fi++) {
            const fIdx = SLAB_FACE_IDS[fi];
            const face = FACES[fIdx];
            if (fIdx !== 0) {
              const nbx = vx + face.dir[0];
              const nbz = vz + face.dir[2];
              if (isOpaquePadded(world, baseVx, baseVy, baseVz, nbx, vy, nbz)) continue;
              if (world.getDynamicTerrainSlabBlock(nbx, vy, nbz) !== BLOCK_IDS.AIR) continue;
            }
            const snowBlend =
              fIdx === 0 && slabId !== BLOCK_IDS.SNOW_DRIFT ? Math.min(0.82, globalSnowDust * 0.78) : 0;
            const baseBright = face.shade * wetDark * charDark;
            const cr = baseBright * (1 - snowBlend) + 0.96 * snowBlend;
            const cg = baseBright * (1 - snowBlend) + 0.97 * snowBlend;
            const cb = baseBright * (1 - snowBlend) + 0.99 * snowBlend;

            let ao0 = 1, ao1 = 1, ao2 = 1, ao3 = 1;
            // Restrict slab terrain blend strictly to top face with exact slab elevation vy (no cliff/side bleed!)
            const slabBlendTile =
              fIdx === 0 ? computeTerrainBlendForFacePadded(world, baseVx, baseVy, baseVz, vx, vy, vz, slabId, face) : -1;
            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              solid.positions.push(
                wx + corner[0] * VOXEL_SIZE,
                wy + corner[1] * slabH,
                wz + corner[2] * VOXEL_SIZE,
              );
              solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
              const ao = fIdx === 0 ? sampleCornerAOPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, face, corner) : 0.88;
              if (c === 0) ao0 = ao;
              else if (c === 1) ao1 = ao;
              else if (c === 2) ao2 = ao;
              else ao3 = ao;
              solid.colors.push(cr * ao, cg * ao, cb * ao);
            }
            if (fIdx === 0) {
              solid.uvs.push(su0, sv0, su1, sv0, su1, sv1, su0, sv1);
            } else {
              solid.uvs.push(su0, sv0, su1, sv0, su1, svMid, su0, svMid);
            }
            if (slabBlendTile >= 0) {
              padBlendDefaults(solid);
              const bCol = slabBlendTile % ATLAS_COLS;
              const bRow = Math.floor(slabBlendTile / ATLAS_COLS);
              const safePad = pad + uStep * 0.04;
              const safePadV = pad + vStep * 0.04;
              const bu0 = bCol * uStep + safePad;
              const bu1 = (bCol + 1) * uStep - safePad;
              const bv0 = (ATLAS_ROWS - 1 - bRow) * vStep + safePadV;
              const bv1 = (ATLAS_ROWS - bRow) * vStep - safePadV;
              solid.blendUvs.push(bu0, bv0, bu1, bv0, bu1, bv1, bu0, bv1);
              solid.blendWeights.push(_blendWeights[0], _blendWeights[1], _blendWeights[2], _blendWeights[3]);
            }
            if (ao0 + ao2 > ao1 + ao3) {
              solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
            } else {
              solid.indices.push(solid.vCount + 1, solid.vCount + 2, solid.vCount + 3, solid.vCount + 1, solid.vCount + 3, solid.vCount);
            }
            solid.vCount += 4;
            if (slabBlendTile < 0) padBlendDefaults(solid);
          }
          continue;
        }

        const trait = getBlockTrait(blockId);
        if (!trait) continue;

        // 1. Minecraft-Style Sloped Flowing Water Mesh (interpolated corner heights, directional flow UVs & seamless waterfalls!)
        // Also emits water around & through waterlogged cave formations (stalagmites, stalactites, quartz clusters)!
        const isWaterloggedFormation =
          isWaterPermeableBlock(blockId) && sc.getWaterLevel(lx, ly, lz) > 0;
        if (trait.isLiquid || isWaterloggedFormation) {
          const wx = vx * VOXEL_SIZE;
          const wyBot = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const isSludge = Boolean(trait.isSludge);
          const aboveLiquid = isLiquidAtPadded(world, baseVx, baseVy, baseVz, vx, vy + 1, vz);
          const y01 = sampleCornerTopYPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, aboveLiquid, 0, 1);
          const y11 = sampleCornerTopYPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, aboveLiquid, 1, 1);
          const y10 = sampleCornerTopYPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, aboveLiquid, 1, 0);
          const y00 = sampleCornerTopYPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, aboveLiquid, 0, 0);

          const nearBank =
            isSolidPadded(world, baseVx, baseVy, baseVz, vx + 1, vy, vz) ||
            isSolidPadded(world, baseVx, baseVy, baseVz, vx - 1, vy, vz) ||
            isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy, vz + 1) ||
            isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy, vz - 1);
          const shallow = isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy - 1, vz);
          const rCol = isSludge ? 0.34 : nearBank ? 0.22 : shallow ? 0.11 : 0.06;
          const gCol = isSludge ? 1.18 : nearBank ? 0.38 : shallow ? 0.25 : 0.16;
          const bCol = isSludge ? 0.24 : nearBank ? 0.48 : shallow ? 0.38 : 0.29;

          const slopeX = (y00 + y01) * 0.5 - (y10 + y11) * 0.5;
          const slopeZ = (y00 + y10) * 0.5 - (y01 + y11) * 0.5;
          const slopeLen = Math.sqrt(slopeX * slopeX + slopeZ * slopeZ);
          const uvScale = 0.22;

          if (!aboveLiquid) {
            const nx = (slopeX / VOXEL_SIZE) * 0.6;
            const nz = (slopeZ / VOXEL_SIZE) * 0.6;
            const nLen = Math.hypot(nx, 1, nz) || 1;
            const fnx = nx / nLen;
            const fny = 1 / nLen;
            const fnz = nz / nLen;

            water.positions.push(
              wx, y01, wz + VOXEL_SIZE,
              wx + VOXEL_SIZE, y11, wz + VOXEL_SIZE,
              wx + VOXEL_SIZE, y10, wz,
              wx, y00, wz,
            );

            // Consistent world-space UV projection so ripples flow seamlessly across sloped & flat voxels
            water.uvs.push(
              wx * uvScale, (wz + VOXEL_SIZE) * uvScale,
              (wx + VOXEL_SIZE) * uvScale, (wz + VOXEL_SIZE) * uvScale,
              (wx + VOXEL_SIZE) * uvScale, wz * uvScale,
              wx * uvScale, wz * uvScale,
            );

            const foamBoost = Math.min(0.24, slopeLen * 1.15);
            for (let k = 0; k < 4; k++) {
              water.normals.push(fnx, fny, fnz);
              water.colors.push(
                Math.min(1, rCol + foamBoost),
                Math.min(1, gCol + foamBoost * 0.85),
                Math.min(1, bCol + foamBoost * 0.7),
              );
            }
            water.indices.push(
              water.vCount, water.vCount + 1, water.vCount + 2,
              water.vCount, water.vCount + 2, water.vCount + 3,
            );
            water.vCount += 4;
          }

          for (let s = 0; s < 4; s++) {
            const dx = s === 0 ? 1 : s === 1 ? -1 : 0;
            const dz = s === 2 ? 1 : s === 3 ? -1 : 0;
            if (
              !isLiquidAtPadded(world, baseVx, baseVy, baseVz, vx + dx, vy, vz + dz) &&
              !isOpaquePadded(world, baseVx, baseVy, baseVz, vx + dx, vy, vz + dz)
            ) {
              const x0 = s === 0 || s === 3 ? wx + VOXEL_SIZE : wx;
              const z0 = s === 0 || s === 2 ? wz + VOXEL_SIZE : wz;
              const x1 = s === 0 || s === 2 ? wx + VOXEL_SIZE : wx;
              const z1 = s === 1 || s === 2 ? wz + VOXEL_SIZE : wz;
              const topY0 = s === 0 ? y11 : s === 1 ? y00 : s === 2 ? y01 : y10;
              const topY1 = s === 0 ? y10 : s === 1 ? y01 : s === 2 ? y11 : y00;
              water.positions.push(x0, wyBot, z0, x1, wyBot, z1, x1, topY1, z1, x0, topY0, z0);
              water.uvs.push(
                0, wyBot * uvScale,
                VOXEL_SIZE * uvScale, wyBot * uvScale,
                VOXEL_SIZE * uvScale, topY1 * uvScale,
                0, topY0 * uvScale,
              );
              const wcr = isSludge ? 0.42 : 0.56;
              const wcg = isSludge ? 1.15 : 0.74;
              const wcb = isSludge ? 0.30 : 0.84;
              for (let k = 0; k < 4; k++) {
                water.normals.push(dx, 0, dz);
                water.colors.push(wcr, wcg, wcb);
              }
              water.indices.push(
                water.vCount, water.vCount + 1, water.vCount + 2,
                water.vCount, water.vCount + 2, water.vCount + 3,
              );
              water.vCount += 4;
            }
          }
          if (trait.isLiquid) continue;
        }

        const tileId = trait.wytexTileId;
        const col = tileId % ATLAS_COLS;
        const row = Math.floor(tileId / ATLAS_COLS);
        const u0 = col * uStep + pad;
        const u1 = (col + 1) * uStep - pad;
        const v0 = (ATLAS_ROWS - 1 - row) * vStep + pad;
        const v1 = (ATLAS_ROWS - row) * vStep - pad;

        // 2a. Vertical Climbing Ladders (explicit Minecraft-style face placement, falling back to column-majority scan!)
        if (trait.isLadder) {
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const off = 0.05;
          let x0 = wx;
          let z0 = wz + VOXEL_SIZE * 0.5;
          let x1 = wx + VOXEL_SIZE;
          let z1 = wz + VOXEL_SIZE * 0.5;
          let nx = 0;
          let nz = 1;
          const explicitFacing = world.getBlockFacing(vx, vy, vz);
          if (explicitFacing !== undefined) {
            if (explicitFacing === 0) {
              z0 = wz + off; z1 = wz + off; nx = 0; nz = 1;
            } else if (explicitFacing === 1) {
              z0 = wz + VOXEL_SIZE - off; z1 = wz + VOXEL_SIZE - off; nx = 0; nz = -1;
            } else if (explicitFacing === 2) {
              x0 = wx + VOXEL_SIZE - off; x1 = wx + VOXEL_SIZE - off; z0 = wz; z1 = wz + VOXEL_SIZE; nx = -1; nz = 0;
            } else {
              x0 = wx + off; x1 = wx + off; z0 = wz; z1 = wz + VOXEL_SIZE; nx = 1; nz = 0;
            }
          } else {
            // Resolve dominant wall face across the whole vertical ladder column (vy-6 .. vy+6)
            let cntN = 0;
            let cntS = 0;
            let cntW = 0;
            let cntE = 0;
            for (let dy = -6; dy <= 6; dy++) {
              const cy = vy + dy;
              if (cy < 0 || cy >= world.sizeY) continue;
              const cb = dy === 0 ? blockId : world.getBlock(vx, cy, vz);
              if (cb !== blockId) {
                if (dy > 0 && dy > 1) break;
                continue;
              }
              if (world.isSolid(vx, cy, vz - 1)) cntN++;
              if (world.isSolid(vx, cy, vz + 1)) cntS++;
              if (world.isSolid(vx - 1, cy, vz)) cntW++;
              if (world.isSolid(vx + 1, cy, vz)) cntE++;
            }
            const best = Math.max(cntN, cntS, cntW, cntE);
            if (best > 0) {
              if (cntN === best) {
                z0 = wz + off; z1 = wz + off; nx = 0; nz = 1;
              } else if (cntS === best) {
                z0 = wz + VOXEL_SIZE - off; z1 = wz + VOXEL_SIZE - off; nx = 0; nz = -1;
              } else if (cntW === best) {
                x0 = wx + off; x1 = wx + off; z0 = wz; z1 = wz + VOXEL_SIZE; nx = 1; nz = 0;
              } else {
                x0 = wx + VOXEL_SIZE - off; x1 = wx + VOXEL_SIZE - off; z0 = wz; z1 = wz + VOXEL_SIZE; nx = -1; nz = 0;
              }
            }
          }
          cutout.positions.push(x0, wy, z0, x1, wy, z1, x1, wy + VOXEL_SIZE, z1, x0, wy + VOXEL_SIZE, z0);
          for (let k = 0; k < 4; k++) {
            cutout.normals.push(nx, 0, nz);
            cutout.colors.push(0.92, 0.92, 0.92);
            cutout.swayWeights.push(0.0);
          }
          cutout.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
          cutout.indices.push(cutout.vCount, cutout.vCount + 1, cutout.vCount + 2, cutout.vCount, cutout.vCount + 2, cutout.vCount + 3);
          cutout.vCount += 4;
          continue;
        }

        // 2a-ii. Wall-hugging nailed plank barricade (looks like ladder panel, NOT climbable, visible both sides)
        if (trait.isBarricade) {
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const off = 0.045;
          const thick = 0.036;
          let bx0 = wx;
          let bz0 = wz + VOXEL_SIZE * 0.5 - thick * 0.5;
          let bsx = VOXEL_SIZE;
          let bsz = thick;
          const explicitFacing = world.getBlockFacing(vx, vy, vz);
          if (explicitFacing !== undefined) {
            if (explicitFacing === 0) {
              bz0 = wz + off;
            } else if (explicitFacing === 1) {
              bz0 = wz + VOXEL_SIZE - off - thick;
            } else if (explicitFacing === 2) {
              bx0 = wx + VOXEL_SIZE - off - thick;
              bz0 = wz;
              bsx = thick;
              bsz = VOXEL_SIZE;
            } else {
              bx0 = wx + off;
              bz0 = wz;
              bsx = thick;
              bsz = VOXEL_SIZE;
            }
          } else {
            const nWall = world.isSolid(vx, vy, vz - 1);
            const sWall = world.isSolid(vx, vy, vz + 1);
            const wWall = world.isSolid(vx - 1, vy, vz);
            const eWall = world.isSolid(vx + 1, vy, vz);
            if (nWall && !sWall) {
              bz0 = wz + off;
            } else if (sWall && !nWall) {
              bz0 = wz + VOXEL_SIZE - off - thick;
            } else if (wWall && !eWall) {
              bx0 = wx + off;
              bz0 = wz;
              bsx = thick;
              bsz = VOXEL_SIZE;
            } else if (eWall && !wWall) {
              bx0 = wx + VOXEL_SIZE - off - thick;
              bz0 = wz;
              bsx = thick;
              bsz = VOXEL_SIZE;
            }
          }
          // Emit thin solid plank box into cutout buffer so nail holes/gaps between boards show through cleanly
          for (let fIdx = 0; fIdx < 6; fIdx++) {
            const face = FACES[fIdx];
            const isMainFace =
              (bsx > bsz && (face.dir[2] !== 0)) ||
              (bsz > bsx && (face.dir[0] !== 0));
            const fu0 = isMainFace ? u0 : u0;
            const fv0 = isMainFace ? v0 : v0;
            const fu1 = isMainFace ? u1 : u0 + (u1 - u0) * 0.16;
            const fv1 = isMainFace ? v1 : v0 + (v1 - v0) * 0.16;
            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              cutout.positions.push(
                bx0 + corner[0] * bsx,
                wy + corner[1] * VOXEL_SIZE,
                bz0 + corner[2] * bsz,
              );
              cutout.normals.push(face.dir[0], face.dir[1], face.dir[2]);
              cutout.colors.push(face.shade * 0.94, face.shade * 0.92, face.shade * 0.89);
              cutout.swayWeights.push(0.0);
            }
            cutout.uvs.push(fu0, fv0, fu1, fv0, fu1, fv1, fu0, fv1);
            cutout.indices.push(
              cutout.vCount, cutout.vCount + 1, cutout.vCount + 2,
              cutout.vCount, cutout.vCount + 2, cutout.vCount + 3,
            );
            cutout.vCount += 4;
          }
          continue;
        }

        // 2a-iii. Water tower metal grating catwalk (full solid voxel box with cutout transparency)
        if (blockId === BLOCK_IDS.WATER_TOWER_CATWALK) {
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const slabH = VOXEL_SIZE * 0.34;
          const yOff = wy + VOXEL_SIZE - slabH;
          for (let fIdx = 0; fIdx < 6; fIdx++) {
            const face = FACES[fIdx];
            const isTopBot = face.dir[1] !== 0;
            const fu1 = isTopBot ? u1 : u1;
            const fv1 = isTopBot ? v1 : v0 + (v1 - v0) * 0.34;
            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              cutout.positions.push(
                wx + corner[0] * VOXEL_SIZE,
                yOff + corner[1] * slabH,
                wz + corner[2] * VOXEL_SIZE,
              );
              cutout.normals.push(face.dir[0], face.dir[1], face.dir[2]);
              cutout.colors.push(face.shade * 0.88, face.shade * 0.9, face.shade * 0.92);
              cutout.swayWeights.push(0.0);
            }
            cutout.uvs.push(u0, v0, fu1, v0, fu1, fv1, u0, fv1);
            cutout.indices.push(
              cutout.vCount, cutout.vCount + 1, cutout.vCount + 2,
              cutout.vCount, cutout.vCount + 2, cutout.vCount + 3,
            );
            cutout.vCount += 4;
          }
          continue;
        }

        // 2b. Hinged Floor Trapdoors (rendered smoothly as full 2x2 animated hatches by DoorSceneRenderer!)
        if (trait.isTrapdoor) {
          continue;
        }

        // 2c. Real Stepped 3D Stairs (explicit facing 0=N/-Z, 1=S/+Z, 2=E/+X, 3=W/-X with uniform UV texel scaling)
        if (trait.isStair) {
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const half = VOXEL_SIZE * 0.5;
          const du = u1 - u0;
          const dv = v1 - v0;
          const emitBox = (x0: number, y0: number, z0: number, sx: number, sy: number, sz: number) => {
            for (let fIdx = 0; fIdx < 6; fIdx++) {
              const face = FACES[fIdx];
              const fSpanU = face.tangentU[0] !== 0 ? sx : face.tangentU[1] !== 0 ? sy : sz;
              const fSpanV = face.tangentV[0] !== 0 ? sx : face.tangentV[1] !== 0 ? sy : sz;
              const fu1 = u0 + du * Math.min(1, fSpanU / VOXEL_SIZE);
              const fv1 = v0 + dv * Math.min(1, fSpanV / VOXEL_SIZE);
              for (let c = 0; c < 4; c++) {
                const corner = face.corners[c];
                solid.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
                solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
                solid.colors.push(face.shade * 0.92, face.shade * 0.92, face.shade * 0.92);
              }
              solid.uvs.push(u0, v0, fu1, v0, fu1, fv1, u0, fv1);
              solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
              solid.vCount += 4;
              padBlendDefaults(solid);
            }
          };
          // Bottom full slab
          emitBox(wx, wy, wz, VOXEL_SIZE, half, VOXEL_SIZE);

          const explicitFacing = world.getBlockFacing(vx, vy, vz);
          if (explicitFacing !== undefined) {
            if (explicitFacing === 0) {
              emitBox(wx, wy + half, wz, VOXEL_SIZE, half, half); // -Z North high riser
            } else if (explicitFacing === 1) {
              emitBox(wx, wy + half, wz + half, VOXEL_SIZE, half, half); // +Z South high riser
            } else if (explicitFacing === 2) {
              emitBox(wx + half, wy + half, wz, half, half, VOXEL_SIZE); // +X East high riser
            } else {
              emitBox(wx, wy + half, wz, half, half, VOXEL_SIZE); // -X West high riser
            }
          } else {
            // Fallback: orient upper step toward adjacent higher solid or stair neighbor
            const upN =
              isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy, vz - 1) ||
              isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy + 1, vz - 1);
            const upS =
              isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy, vz + 1) ||
              isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy + 1, vz + 1);
            const upW =
              isSolidPadded(world, baseVx, baseVy, baseVz, vx - 1, vy, vz) ||
              isSolidPadded(world, baseVx, baseVy, baseVz, vx - 1, vy + 1, vz);
            const upE =
              isSolidPadded(world, baseVx, baseVy, baseVz, vx + 1, vy, vz) ||
              isSolidPadded(world, baseVx, baseVy, baseVz, vx + 1, vy + 1, vz);
            if (upN && !upS) {
              emitBox(wx, wy + half, wz, VOXEL_SIZE, half, half);
            } else if (upS && !upN) {
              emitBox(wx, wy + half, wz + half, VOXEL_SIZE, half, half);
            } else if (upW && !upE) {
              emitBox(wx, wy + half, wz, half, half, VOXEL_SIZE);
            } else if (upE && !upW) {
              emitBox(wx + half, wy + half, wz, half, half, VOXEL_SIZE);
            } else {
              emitBox(wx, wy + half, wz, VOXEL_SIZE, half, half);
            }
          }
          continue;
        }

        // 2c-0. Half-height Root Flare, Rock, Cave & Roof Slabs (supports BOTH bottom-half and top-half orientation!)
        if (trait.isSlab) {
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const slabH = VOXEL_SIZE * 0.5;
          const slabHalf = world.getSlabHalf(vx, vy, vz);
          const isTopSlab = slabHalf === 'top';
          const yBase = isTopSlab ? slabH : 0;
          const svMid = v0 + (v1 - v0) * 0.5;
          const tR = trait.tintHex !== undefined ? ((trait.tintHex >> 16) & 255) / 255 : 1;
          const tG = trait.tintHex !== undefined ? ((trait.tintHex >> 8) & 255) / 255 : 1;
          const tB = trait.tintHex !== undefined ? (trait.tintHex & 255) / 255 : 1;
          const env = unpackEnvField(sc.getEnvPacked(lx, ly, lz));
          const integrity = sc.getIntegrity(lx, ly, lz);
          const meta = archive.tileMeta[tileId] ?? DEFAULT_TILE_META;
          const effWet = Math.max(env.moisture, globalWetness * 0.85);
          const wetDark = 1 - effWet * meta.basePorosity * 0.34;
          const charDark = 1 - env.char * 0.72;
          const dmgDark = 0.65 + integrity * 0.35;

          const stretchToAbove = !isTopSlab && Boolean(trait.isTreeLog && isOpaquePadded(world, baseVx, baseVy, baseVz, vx, vy + 1, vz));

          for (let fIdx = 0; fIdx < 6; fIdx++) {
            const face = FACES[fIdx];
            const nx = vx + face.dir[0];
            const ny = vy + face.dir[1];
            const nz = vz + face.dir[2];
            // Cull top face of top-slab against opaque block above; cull bottom face of bottom-slab against opaque block below
            if (fIdx === 0 && isTopSlab && isOpaquePadded(world, baseVx, baseVy, baseVz, nx, ny, nz)) continue;
            if (fIdx === 1 && !isTopSlab && isOpaquePadded(world, baseVx, baseVy, baseVz, nx, ny, nz)) continue;
            if (fIdx >= 2) {
              if (isOpaquePadded(world, baseVx, baseVy, baseVz, nx, ny, nz)) continue;
              const nbId = getPaddedBlock(world, baseVx, baseVy, baseVz, nx, ny, nz);
              const nbTr = getBlockTrait(nbId);
              if (nbTr?.isSlab && world.getSlabHalf(nx, ny, nz) === slabHalf) continue;
            }
            const snowBlend = fIdx === 0 ? Math.min(0.72, globalSnowDust * 0.7) : 0;
            const baseBright = face.shade * wetDark * charDark * dmgDark;
            const cr = baseBright * tR * (1 - snowBlend) + 0.96 * snowBlend;
            const cg = baseBright * tG * (1 - snowBlend) + 0.97 * snowBlend;
            const cb = baseBright * tB * (1 - snowBlend) + 0.99 * snowBlend;

            padBlendDefaults(solid);
            let ao0 = 1, ao1 = 1, ao2 = 1, ao3 = 1;
            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              const localY = fIdx >= 2 && stretchToAbove && corner[1] === 1
                ? VOXEL_SIZE
                : yBase + corner[1] * slabH;
              solid.positions.push(
                wx + corner[0] * VOXEL_SIZE,
                wy + localY,
                wz + corner[2] * VOXEL_SIZE,
              );
              solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
              const ao = fIdx === 0 ? sampleCornerAOPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, face, corner) : 0.9;
              if (c === 0) ao0 = ao;
              else if (c === 1) ao1 = ao;
              else if (c === 2) ao2 = ao;
              else ao3 = ao;
              solid.colors.push(cr * ao, cg * ao, cb * ao);
            }
            if (fIdx === 0 || fIdx === 1) {
              solid.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
            } else {
              const vTop = stretchToAbove ? v1 : svMid;
              solid.uvs.push(u0, v0, u1, v0, u1, vTop, u0, vTop);
            }
            const base = solid.vCount;
            if (ao0 + ao2 > ao1 + ao3) {
              solid.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
            } else {
              solid.indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
            }
            solid.vCount += 4;
            padBlendDefaults(solid);
          }
          continue;
        }

        // 2c-i. True 3D Non-Block Cave Formations (Tapered Stalagmites, Hanging Stalactites & 3-Shard Quartz Clusters!)
        // Exact 32 px/m world-matched UV scaling + water-permeable so cave streams flow right around & through them!
        if (
          blockId === BLOCK_IDS.STALAGMITE ||
          blockId === BLOCK_IDS.STALACTITE ||
          blockId === BLOCK_IDS.CAVE_CRYSTAL
        ) {
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const du = u1 - u0;
          const dv = v1 - v0;
          const hashF = (((vx * 374761393 + vy * 668265263 + vz * 1442695041) >>> 0) % 1000) / 1000;
          const emitTaperBox = (
            cx: number,
            y0: number,
            cz: number,
            sx: number,
            sy: number,
            sz: number,
            tint = 1.0,
            glow = false,
          ) => {
            padBlendDefaults(solid);
            const x0 = cx - sx * 0.5;
            const z0 = cz - sz * 0.5;
            for (let fIdx = 0; fIdx < 6; fIdx++) {
              const face = FACES[fIdx];
              const fSpanU = face.tangentU[0] !== 0 ? sx : face.tangentU[1] !== 0 ? sy : sz;
              const fSpanV = face.tangentV[0] !== 0 ? sx : face.tangentV[1] !== 0 ? sy : sz;
              const fu1 = u0 + du * Math.max(0.125, Math.min(1, fSpanU / VOXEL_SIZE));
              const fv1 = v0 + dv * Math.max(0.125, Math.min(1, fSpanV / VOXEL_SIZE));
              const br = (glow ? 1.28 : 0.94) * face.shade * tint;
              for (let c = 0; c < 4; c++) {
                const corner = face.corners[c];
                solid.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
                solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
                solid.colors.push(br, br * (glow ? 1.04 : 1.0), br * (glow ? 1.12 : 1.0));
              }
              solid.uvs.push(u0, v0, fu1, v0, fu1, fv1, u0, fv1);
              solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
              solid.vCount += 4;
              padBlendDefaults(solid);
            }
          };

          const jx = (hashF - 0.5) * 0.08;
          const jz = (((hashF * 7.3) % 1) - 0.5) * 0.08;
          const mx = wx + VOXEL_SIZE * 0.5 + jx;
          const mz = wz + VOXEL_SIZE * 0.5 + jz;

          if (blockId === BLOCK_IDS.STALAGMITE) {
            // 3-tier tapered stone cone rising from cave floor (plus secondary nubbin)
            emitTaperBox(mx, wy, mz, 0.28, 0.16, 0.28, 0.96);
            emitTaperBox(mx, wy + 0.16, mz, 0.18, 0.18, 0.18, 1.0);
            emitTaperBox(mx, wy + 0.34, mz, 0.09, 0.14, 0.09, 1.05);
            if (hashF > 0.42) {
              emitTaperBox(mx + 0.12, wy, mz - 0.10, 0.12, 0.14, 0.12, 0.92);
              emitTaperBox(mx + 0.12, wy + 0.14, mz - 0.10, 0.06, 0.09, 0.06, 0.98);
            }
          } else if (blockId === BLOCK_IDS.STALACTITE) {
            // 3-tier tapered limestone icicle hanging from cave ceiling
            emitTaperBox(mx, wy + 0.34, mz, 0.26, 0.16, 0.26, 0.94);
            emitTaperBox(mx, wy + 0.16, mz, 0.16, 0.18, 0.16, 0.98);
            emitTaperBox(mx, wy + 0.03, mz, 0.08, 0.13, 0.08, 1.04);
            if (hashF > 0.45) {
              emitTaperBox(mx - 0.11, wy + 0.36, mz + 0.09, 0.11, 0.14, 0.11, 0.9);
            }
          } else {
            // 3D Faceted Glowing Cave Quartz Cluster (4 crystalline prisms of varying heights — NOT a cube!)
            emitTaperBox(mx, wy, mz, 0.24, 0.08, 0.24, 0.85, false);
            emitTaperBox(mx, wy + 0.06, mz, 0.12, 0.34, 0.12, 1.06, true);
            emitTaperBox(mx, wy + 0.40, mz, 0.06, 0.08, 0.06, 1.15, true);
            emitTaperBox(mx + 0.10, wy + 0.04, mz + 0.07, 0.09, 0.24, 0.09, 1.0, true);
            emitTaperBox(mx - 0.09, wy + 0.04, mz - 0.08, 0.08, 0.20, 0.08, 0.98, true);
            emitTaperBox(mx - 0.07, wy + 0.03, mz + 0.10, 0.07, 0.14, 0.07, 0.95, true);
          }
          continue;
        }

        // 2c-i-b. Dedicated AAA Cave Atlas Crystals (Amethyst & Sulfur 3D Prisms) & Glow Lichen Wall/Ceiling Patches
        if (
          blockId === BLOCK_IDS.AMETHYST_CRYSTAL ||
          blockId === BLOCK_IDS.SULFUR_CRYSTAL ||
          blockId === BLOCK_IDS.GLOW_LICHEN
        ) {
          const cTile = CAVE_ATLAS_GLOW_TILE[blockId];
          const cuStep = 1 / CAVE_ATLAS_COLS;
          const cvStep = 1 / CAVE_ATLAS_ROWS;
          const cCol = cTile % CAVE_ATLAS_COLS;
          const cRow = Math.floor(cTile / CAVE_ATLAS_COLS);
          const cPad = 0.004;
          const cu0 = cCol * cuStep + cPad;
          const cu1 = (cCol + 1) * cuStep - cPad;
          const cv0 = (CAVE_ATLAS_ROWS - 1 - cRow) * cvStep + cPad;
          const cv1 = (CAVE_ATLAS_ROWS - cRow) * cvStep - cPad;
          const cdu = cu1 - cu0;
          const cdv = cv1 - cv0;
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;

          if (blockId === BLOCK_IDS.GLOW_LICHEN) {
            const inset = 0.025;
            const emitPatch = (
              p0: [number, number, number],
              p1: [number, number, number],
              p2: [number, number, number],
              p3: [number, number, number],
              nx: number,
              ny: number,
              nz: number,
              br: number,
            ) => {
              caveGlow.positions.push(...p0, ...p1, ...p2, ...p3);
              for (let k = 0; k < 4; k++) {
                caveGlow.normals.push(nx, ny, nz);
                caveGlow.colors.push(br * 0.78, br * 1.0, br * 0.94);
              }
              caveGlow.uvs.push(cu0, cv0, cu1, cv0, cu1, cv1, cu0, cv1);
              caveGlow.indices.push(caveGlow.vCount, caveGlow.vCount + 1, caveGlow.vCount + 2, caveGlow.vCount, caveGlow.vCount + 2, caveGlow.vCount + 3);
              caveGlow.vCount += 4;
            };
            // Attach thin lichen mats cleanly to any adjacent solid rock face
            if (isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy - 1, vz)) {
              emitPatch([wx, wy + inset, wz], [wx + VOXEL_SIZE, wy + inset, wz], [wx + VOXEL_SIZE, wy + inset, wz + VOXEL_SIZE], [wx, wy + inset, wz + VOXEL_SIZE], 0, 1, 0, 0.95);
            } else if (isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy + 1, vz)) {
              emitPatch([wx, wy + VOXEL_SIZE - inset, wz + VOXEL_SIZE], [wx + VOXEL_SIZE, wy + VOXEL_SIZE - inset, wz + VOXEL_SIZE], [wx + VOXEL_SIZE, wy + VOXEL_SIZE - inset, wz], [wx, wy + VOXEL_SIZE - inset, wz], 0, -1, 0, 0.92);
            }
            if (isSolidPadded(world, baseVx, baseVy, baseVz, vx - 1, vy, vz)) {
              emitPatch([wx + inset, wy, wz], [wx + inset, wy, wz + VOXEL_SIZE], [wx + inset, wy + VOXEL_SIZE, wz + VOXEL_SIZE], [wx + inset, wy + VOXEL_SIZE, wz], 1, 0, 0, 0.88);
            }
            if (isSolidPadded(world, baseVx, baseVy, baseVz, vx + 1, vy, vz)) {
              emitPatch([wx + VOXEL_SIZE - inset, wy, wz + VOXEL_SIZE], [wx + VOXEL_SIZE - inset, wy, wz], [wx + VOXEL_SIZE - inset, wy + VOXEL_SIZE, wz], [wx + VOXEL_SIZE - inset, wy + VOXEL_SIZE, wz + VOXEL_SIZE], -1, 0, 0, 0.88);
            }
            if (isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy, vz - 1)) {
              emitPatch([wx + VOXEL_SIZE, wy, wz + inset], [wx, wy, wz + inset], [wx, wy + VOXEL_SIZE, wz + inset], [wx + VOXEL_SIZE, wy + VOXEL_SIZE, wz + inset], 0, 0, 1, 0.88);
            }
            if (isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy, vz + 1)) {
              emitPatch([wx, wy, wz + VOXEL_SIZE - inset], [wx + VOXEL_SIZE, wy, wz + VOXEL_SIZE - inset], [wx + VOXEL_SIZE, wy + VOXEL_SIZE, wz + VOXEL_SIZE - inset], [wx, wy + VOXEL_SIZE, wz + VOXEL_SIZE - inset], 0, 0, -1, 0.88);
            }
          } else {
            const hashC = (((vx * 374761393 + vy * 668265263 + vz * 1442695041) >>> 0) % 1000) / 1000;
            const emitPrism = (cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, tint: number) => {
              const x0 = cx - sx * 0.5;
              const z0 = cz - sz * 0.5;
              for (let fIdx = 0; fIdx < 6; fIdx++) {
                const face = FACES[fIdx];
                const fu1 = cu0 + cdu * 0.85;
                const fv1 = cv0 + cdv * 0.85;
                const br = face.shade * tint * 1.1;
                for (let c = 0; c < 4; c++) {
                  const corner = face.corners[c];
                  caveGlow.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
                  caveGlow.normals.push(face.dir[0], face.dir[1], face.dir[2]);
                  caveGlow.colors.push(br, br, br);
                }
                caveGlow.uvs.push(cu0, cv0, fu1, cv0, fu1, fv1, cu0, fv1);
                caveGlow.indices.push(caveGlow.vCount, caveGlow.vCount + 1, caveGlow.vCount + 2, caveGlow.vCount, caveGlow.vCount + 2, caveGlow.vCount + 3);
                caveGlow.vCount += 4;
              }
            };
            const mx = wx + VOXEL_SIZE * 0.5 + (hashC - 0.5) * 0.08;
            const mz = wz + VOXEL_SIZE * 0.5 + (((hashC * 5.7) % 1) - 0.5) * 0.08;
            emitPrism(mx, wy, mz, 0.28, 0.09, 0.28, 0.72);
            emitPrism(mx, wy + 0.06, mz, 0.14, 0.36, 0.14, 1.05);
            emitPrism(mx, wy + 0.42, mz, 0.07, 0.09, 0.07, 1.18);
            emitPrism(mx + 0.11, wy + 0.04, mz + 0.08, 0.10, 0.26, 0.10, 0.96);
            emitPrism(mx - 0.10, wy + 0.04, mz - 0.07, 0.09, 0.22, 0.09, 0.92);
          }
          continue;
        }

        // 2c-ii. Real 3D Blocky Ground Rock Cluster (NO flat 2-sided X-quad plant texture!)
        if (blockId === BLOCK_IDS.GROUND_ROCK_NODE) {
          if (vy <= 0 || !isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy - 1, vz)) continue;
          const underId = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy - 1, vz);
          const rockTileId = underId === BLOCK_IDS.RED_DESERT_SAND || underId === BLOCK_IDS.RED_DESERT_SANDSTONE
            ? WYTEX_TILES.SANDSTONE
            : underId === BLOCK_IDS.CREEK_GRAVEL || underId === BLOCK_IDS.WET_BENTONITE_CLAY
              ? WYTEX_TILES.BASALT
              : WYTEX_TILES.GRANITE;
          const rCol = rockTileId % ATLAS_COLS;
          const rRow = Math.floor(rockTileId / ATLAS_COLS);
          const ru0 = rCol * uStep + pad;
          const ru1 = (rCol + 1) * uStep - pad;
          const rv0 = (ATLAS_ROWS - 1 - rRow) * vStep + pad;
          const rv1 = (ATLAS_ROWS - rRow) * vStep - pad;
          const rdu = ru1 - ru0;
          const rdv = rv1 - rv0;
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const seedHash = ((vx * 73 + vz * 151) & 15) / 15;
          const jx = (seedHash - 0.5) * 0.08;
          const jz = ((((vx * 31 + vz * 97) & 15) / 15) - 0.5) * 0.08;
          // Grounded multi-cobble 3D cluster seated flush at wy with exact 32 px/m world pixel scale
          emitRockBoxGeo(solid, ru0, rv0, rdu, rdv, wx + 0.11 + jx, wy, wz + 0.12 + jz, 0.22, 0.14, 0.19, 0.94);
          emitRockBoxGeo(solid, ru0, rv0, rdu, rdv, wx + 0.15 + jx, wy + 0.12, wz + 0.16 + jz, 0.14, 0.06, 0.12, 0.98);
          emitRockBoxGeo(solid, ru0, rv0, rdu, rdv, wx + 0.28 + jx, wy, wz + 0.25 + jz, 0.13, 0.09, 0.13, 0.86);
          emitRockBoxGeo(solid, ru0, rv0, rdu, rdv, wx + 0.06 + jx, wy, wz + 0.29 + jz, 0.11, 0.07, 0.10, 0.9);
          continue;
        }

        // 2c-iii. Real 3D Blocky Fallen Sticks/Twigs under trees (NO flat X-quad plant texture!)
        if (blockId === BLOCK_IDS.FALLEN_BRANCH_NODE) {
          if (vy <= 0 || !isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy - 1, vz)) continue;
          const barkTile = WYTEX_TILES.LODGEPOLE_BARK; // 14 (was 15=ASPEN_BARK chalky white!)
          const bCol = barkTile % ATLAS_COLS;
          const bRow = Math.floor(barkTile / ATLAS_COLS);
          const bu0 = bCol * uStep + pad;
          const bu1 = (bCol + 1) * uStep - pad;
          const bv0 = (ATLAS_ROWS - 1 - bRow) * vStep + pad;
          const bv1 = (ATLAS_ROWS - bRow) * vStep - pad;
          const bdu = bu1 - bu0;
          const bdv = bv1 - bv0;
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const baseAng = (((vx * 41 + vz * 83) & 15) / 15) * Math.PI;
          emitStickGeo(solid, bu0, bv0, bdu, bdv, wx + 0.25, wy, wz + 0.24, 0.42, 0.045, baseAng);
          emitStickGeo(solid, bu0, bv0, bdu, bdv, wx + 0.22, wy + 0.03, wz + 0.28, 0.30, 0.038, baseAng + 0.95);
          emitStickGeo(solid, bu0, bv0, bdu, bdv, wx + 0.30, wy, wz + 0.18, 0.20, 0.032, baseAng - 0.6);
          continue;
        }

        // 2d-tall. Continuous seamless 1x2 tall vegetation (zero stacked 1x1 tiles!)
        const tallSpec = getTallFloraSpec(blockId);
        if (tallSpec) {
          if (vy <= 0 || !isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy - 1, vz)) {
            continue;
          }
          const belowId = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy - 1, vz);
          const belowTrait = getBlockTrait(belowId);
          if (belowTrait && (belowTrait.isFoliage || belowTrait.isTallPlant || belowTrait.isBerryBush)) {
            continue;
          }
          let tHash = (Math.imul(vx | 0, 374761393) + Math.imul(vz | 0, 668265263) + Math.imul(vy | 0, 1442695041)) | 0;
          tHash = Math.imul(tHash ^ (tHash >>> 13), 1274126177) >>> 0;
          tHash = (tHash ^ (tHash >>> 16)) >>> 0;
          const sizeVar = 0.88 + ((tHash & 31) / 31) * 0.26;
          const hVar = 0.88 + (((tHash >>> 5) & 31) / 31) * 0.28;
          const jx = ((((tHash >>> 10) & 15) / 15) - 0.5) * 0.08;
          const jz = ((((tHash >>> 14) & 15) / 15) - 0.5) * 0.08;
          const baseYaw = (((tHash >>> 18) & 63) / 63) * Math.PI;
          const cx = vx * VOXEL_SIZE + VOXEL_SIZE * 0.5 + jx;
          const wy = vy * VOXEL_SIZE;
          const cz = vz * VOXEL_SIZE + VOXEL_SIZE * 0.5 + jz;
          const shadeVar = 0.90 + (((tHash >>> 24) & 15) / 15) * tallSpec.tintVar;
          const tuStep = 1 / TALL_FLORA_COLS;
          const tPad = 0.002;
          const tu0 = tallSpec.tile * tuStep + tPad;
          const tu1 = (tallSpec.tile + 1) * tuStep - tPad;
          const tv0 = 0.01;
          const tv1 = 0.99;
          const halfW = tallSpec.widthM * 0.5 * sizeVar;
          const totalH = tallSpec.heightM * hVar;
          for (let q = 0; q < tallSpec.planes; q++) {
            const ang = baseYaw + (q * Math.PI) / tallSpec.planes;
            const ca = Math.cos(ang) * halfW;
            const sa = Math.sin(ang) * halfW;
            tallFlora.positions.push(
              cx - ca, wy, cz - sa,
              cx + ca, wy, cz + sa,
              cx + ca, wy + totalH, cz + sa,
              cx - ca, wy + totalH, cz - sa,
            );
            const nx = -Math.sin(ang) * 0.6;
            const nz = Math.cos(ang) * 0.6;
            for (let k = 0; k < 4; k++) {
              const tb = k >= 2 ? 1.08 : 0.78;
              tallFlora.normals.push(nx, 0.5, nz);
              tallFlora.colors.push(shadeVar * tb, shadeVar * tb, shadeVar * tb);
              tallFlora.swayWeights.push(k >= 2 ? tallSpec.swayTop : 0.0);
            }
            tallFlora.uvs.push(tu0, tv0, tu1, tv0, tu1, tv1, tu0, tv1);
            tallFlora.indices.push(
              tallFlora.vCount, tallFlora.vCount + 1, tallFlora.vCount + 2,
              tallFlora.vCount, tallFlora.vCount + 2, tallFlora.vCount + 3,
            );
            tallFlora.vCount += 4;
          }
          continue;
        }

        // 2d-bush. Custom multi-scale 3-plane star shrubs with dedicated 8-species cutout pixel atlas & wind sway
        const bushSpec = getBushSpeciesSpec(blockId);
        if (bushSpec) {
          if (vy <= 0 || !isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy - 1, vz)) {
            continue;
          }
          const belowId = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy - 1, vz);
          const belowTrait = getBlockTrait(belowId);
          if (belowTrait && (belowTrait.isFoliage || belowTrait.isTallPlant || belowTrait.isBerryBush)) {
            continue;
          }
          let bHash = (Math.imul(vx | 0, 374761393) + Math.imul(vz | 0, 668265263) + Math.imul(vy | 0, 1442695041)) | 0;
          bHash = Math.imul(bHash ^ (bHash >>> 13), 1274126177) >>> 0;
          bHash = (bHash ^ (bHash >>> 16)) >>> 0;
          const sizeVar = 0.84 + ((bHash & 31) / 31) * 0.42;
          const hVar = 0.82 + (((bHash >>> 5) & 31) / 31) * 0.46;
          const jx = ((((bHash >>> 10) & 15) / 15) - 0.5) * 0.11;
          const jz = ((((bHash >>> 14) & 15) / 15) - 0.5) * 0.11;
          const baseYaw = (((bHash >>> 18) & 63) / 63) * Math.PI;
          const cx = vx * VOXEL_SIZE + VOXEL_SIZE * 0.5 + jx;
          const wy = vy * VOXEL_SIZE;
          const cz = vz * VOXEL_SIZE + VOXEL_SIZE * 0.5 + jz;
          const shadeVar = 0.90 + (((bHash >>> 24) & 15) / 15) * bushSpec.tintVar;
          const buStep = 1 / BUSH_ATLAS_COLS;
          const bvStep = 1 / BUSH_ATLAS_ROWS;
          const bCol = bushSpec.tile % BUSH_ATLAS_COLS;
          const bRow = Math.floor(bushSpec.tile / BUSH_ATLAS_COLS);
          const bPad = 0.004;
          const bu0 = bCol * buStep + bPad;
          const bu1 = (bCol + 1) * buStep - bPad;
          const bv0 = (BUSH_ATLAS_ROWS - 1 - bRow) * bvStep + bPad;
          const bv1 = (BUSH_ATLAS_ROWS - bRow) * bvStep - bPad;
          const halfW = bushSpec.widthM * 0.5 * sizeVar;
          const bushH = bushSpec.heightM * hVar;
          const tiers = bushSpec.twoTier ? 2 : 1;
          for (let tier = 0; tier < tiers; tier++) {
            const tierY = wy + (tier === 0 ? 0 : bushH * 0.44);
            const tierH = tiers === 2 ? bushH * 0.58 : bushH;
            const tierW = tier === 0 ? halfW : halfW * 0.78;
            const sBase = tiers === 2 && tier === 1 ? bushSpec.swayTop * 0.46 : 0.0;
            const sTop = tiers === 2 && tier === 0 ? bushSpec.swayTop * 0.46 : bushSpec.swayTop;
            for (let q = 0; q < bushSpec.planes; q++) {
              const ang = baseYaw + (q * Math.PI) / bushSpec.planes;
              const ca = Math.cos(ang) * tierW;
              const sa = Math.sin(ang) * tierW;
              bush.positions.push(
                cx - ca, tierY, cz - sa,
                cx + ca, tierY, cz + sa,
                cx + ca, tierY + tierH, cz + sa,
                cx - ca, tierY + tierH, cz - sa,
              );
              const nx = -Math.sin(ang) * 0.65;
              const nz = Math.cos(ang) * 0.65;
              for (let k = 0; k < 4; k++) {
                const tb = k >= 2 ? 1.06 : 0.78;
                bush.normals.push(nx, 0.55, nz);
                bush.colors.push(shadeVar * tb, shadeVar * tb, shadeVar * tb);
                bush.swayWeights.push(k >= 2 ? sTop : sBase);
              }
              bush.uvs.push(bu0, bv0, bu1, bv0, bu1, bv1, bu0, bv1);
              bush.indices.push(bush.vCount, bush.vCount + 1, bush.vCount + 2, bush.vCount, bush.vCount + 2, bush.vCount + 3);
              bush.vCount += 4;
            }
          }
          continue;
        }

        // 2d. Cross-quad foliage, 2-block-tall vegetation, crops, traps & torches (grounded strictly over solid terrain!)
        if (trait.isCutout && !trait.isTreeLeaf) {
          const requiresGround = Boolean(
            trait.isFoliage || trait.isPickupNode || trait.isCrop || trait.isBurntCrop || trait.isBerryBush || trait.isTallPlant,
          );
          if (requiresGround && (vy <= 0 || !isSolidPadded(world, baseVx, baseVy, baseVz, vx, vy - 1, vz))) {
            continue;
          }
          if (requiresGround) {
            const belowId = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy - 1, vz);
            const belowTrait = getBlockTrait(belowId);
            // Prevent ANY 1x ground vegetation from ever rendering stacked on top of another plant/bush!
            if (belowTrait && (belowTrait.isFoliage || belowTrait.isTallPlant || belowTrait.isBerryBush)) {
              continue;
            }
          }
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const isBush = Boolean(trait.isBerryBush);
          const isCrop = Boolean(trait.isCrop || trait.isBurntCrop);
          const isPickup = Boolean(trait.isPickupNode);
          const isTall = Boolean(trait.isTallPlant);
          const jitterX = (((vx * 37 + vz * 17) & 7) - 3.5) * 0.012;
          const jitterZ = (((vx * 13 + vz * 53) & 7) - 3.5) * 0.012;
          const shadeVar = 0.88 + (((vx * 19 + vz * 29) & 7) / 7) * 0.16;
          const emissiveBoost = trait.emitsLight ? 1.4 : 1.0;
          const tintR = trait.tintHex !== undefined ? ((trait.tintHex >> 16) & 255) / 255 : 1.0;
          const tintG = trait.tintHex !== undefined ? ((trait.tintHex >> 8) & 255) / 255 : 1.0;
          const tintB = trait.tintHex !== undefined ? (trait.tintHex & 255) / 255 : 1.0;

          // Fallback any remaining isTallPlant onto continuous 1x2 Tall Grass tile (never stacked 1x1!)
          if (isTall) {
            const cx = wx + VOXEL_SIZE * 0.5 + jitterX;
            const cz = wz + VOXEL_SIZE * 0.5 + jitterZ;
            const halfW = 0.25;
            const totalH = VOXEL_SIZE * 2.02;
            const tuStep = 1 / TALL_FLORA_COLS;
            const tu0 = TALL_FLORA_TILES.TALL_GRASS * tuStep + 0.002;
            const tu1 = (TALL_FLORA_TILES.TALL_GRASS + 1) * tuStep - 0.002;
            for (let q = 0; q < 2; q++) {
              const ang = (q * Math.PI) / 2 + (((vx * 7 + vz * 13) & 7) / 7) * 0.6;
              const ca = Math.cos(ang) * halfW;
              const sa = Math.sin(ang) * halfW;
              tallFlora.positions.push(
                cx - ca, wy, cz - sa,
                cx + ca, wy, cz + sa,
                cx + ca, wy + totalH, cz + sa,
                cx - ca, wy + totalH, cz - sa,
              );
              for (let k = 0; k < 4; k++) {
                const tb = k >= 2 ? 1.08 : 0.78;
                tallFlora.normals.push(-Math.sin(ang) * 0.6, 0.5, Math.cos(ang) * 0.6);
                tallFlora.colors.push(shadeVar * tb * tintR, shadeVar * tb * tintG, shadeVar * tb * tintB);
                tallFlora.swayWeights.push(k >= 2 ? 1.44 : 0.0);
              }
              tallFlora.uvs.push(tu0, 0.01, tu1, 0.01, tu1, 0.99, tu0, 0.99);
              tallFlora.indices.push(
                tallFlora.vCount, tallFlora.vCount + 1, tallFlora.vCount + 2,
                tallFlora.vCount, tallFlora.vCount + 2, tallFlora.vCount + 3,
              );
              tallFlora.vCount += 4;
            }
            continue;
          }

          const h = VOXEL_SIZE * (isCrop ? 1.32 : isPickup ? 0.62 : isBush ? 1.06 : 1.02);
          const inset = isPickup ? 0.08 : isBush ? 0.03 : 0.04;
          const xMin = wx + inset + jitterX;
          const xMax = wx + VOXEL_SIZE - inset + jitterX;
          const zMin = wz + inset + jitterZ;
          const zMax = wz + VOXEL_SIZE - inset + jitterZ;
          const topSway = trait.emitsLight ? 0.0 : isBush ? 0.42 : isPickup ? 0.25 : 0.92;
          for (let q = 0; q < 2; q++) {
            const x0 = q === 0 ? xMin : xMax;
            const z0 = zMin;
            const x1 = q === 0 ? xMax : xMin;
            const z1 = zMax;
            const nx = q === 0 ? 0.7 : -0.7;
            cutout.positions.push(x0, wy, z0, x1, wy, z1, x1, wy + h, z1, x0, wy + h, z0);
            for (let k = 0; k < 4; k++) {
              const tipBright = (k >= 2 ? 1.04 : 0.72) * emissiveBoost;
              cutout.normals.push(nx, 0.35, 0.7);
              cutout.colors.push(shadeVar * tipBright * tintR, shadeVar * tipBright * tintG, shadeVar * tipBright * 0.96 * tintB);
              cutout.swayWeights.push(k >= 2 ? topSway : 0.0);
            }
            cutout.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
            cutout.indices.push(cutout.vCount, cutout.vCount + 1, cutout.vCount + 2, cutout.vCount, cutout.vCount + 2, cutout.vCount + 3);
            cutout.vCount += 4;
          }
          continue;
        }

        // 2e. Campfire Hearth thin ash pad (keeps solid raycast target while PropsRenderer draws the 3D ring, logs & flames!)
        if (blockId === BLOCK_IDS.CAMPFIRE_HEARTH) {
          const wx = vx * VOXEL_SIZE + 0.05;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE + 0.05;
          const span = VOXEL_SIZE - 0.1;
          const ashH = 0.065;
          const du = u1 - u0;
          const dv = v1 - v0;
          for (let fIdx = 0; fIdx < 6; fIdx++) {
            const face = FACES[fIdx];
            const fSpanU = face.tangentU[0] !== 0 ? span : face.tangentU[1] !== 0 ? ashH : span;
            const fSpanV = face.tangentV[0] !== 0 ? span : face.tangentV[1] !== 0 ? ashH : span;
            const fu1 = u0 + du * Math.min(1, fSpanU / VOXEL_SIZE);
            const fv1 = v0 + dv * Math.min(1, fSpanV / VOXEL_SIZE);
            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              solid.positions.push(wx + corner[0] * span, wy + corner[1] * ashH, wz + corner[2] * span);
              solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
              solid.colors.push(0.28 * face.shade, 0.25 * face.shade, 0.23 * face.shade);
            }
            solid.uvs.push(u0, v0, fu1, v0, fu1, fv1, u0, fv1);
            solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
            solid.vCount += 4;
          }
          continue;
        }

        // 2f. White Picket Fence (center post + pointed pickets + horizontal stringer rails connecting to neighbors)
        if (blockId === BLOCK_IDS.WHITE_PICKET_FENCE) {
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const du = u1 - u0;
          const dv = v1 - v0;
          const nbN = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy, vz - 1);
          const nConn = nbN === BLOCK_IDS.WHITE_PICKET_FENCE || isBlockIdOpaqueForCulling(nbN);
          const nbS = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy, vz + 1);
          const sConn = nbS === BLOCK_IDS.WHITE_PICKET_FENCE || isBlockIdOpaqueForCulling(nbS);
          const nbW = getPaddedBlock(world, baseVx, baseVy, baseVz, vx - 1, vy, vz);
          const wConn = nbW === BLOCK_IDS.WHITE_PICKET_FENCE || isBlockIdOpaqueForCulling(nbW);
          const nbE = getPaddedBlock(world, baseVx, baseVy, baseVz, vx + 1, vy, vz);
          const eConn = nbE === BLOCK_IDS.WHITE_PICKET_FENCE || isBlockIdOpaqueForCulling(nbE);
          // Main upright picket post & chamfer cap
          emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.19, wy, wz + 0.19, 0.12, 0.56, 0.12, 1.0);
          emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.21, wy + 0.56, wz + 0.21, 0.08, 0.06, 0.08, 1.02);
          if (wConn) {
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx, wy + 0.14, wz + 0.22, 0.22, 0.05, 0.06, 0.94);
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx, wy + 0.36, wz + 0.22, 0.22, 0.05, 0.06, 0.94);
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.04, wy + 0.02, wz + 0.20, 0.08, 0.46, 0.09, 0.98);
          }
          if (eConn) {
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.28, wy + 0.14, wz + 0.22, 0.22, 0.05, 0.06, 0.94);
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.28, wy + 0.36, wz + 0.22, 0.22, 0.05, 0.06, 0.94);
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.38, wy + 0.02, wz + 0.20, 0.08, 0.46, 0.09, 0.98);
          }
          if (nConn) {
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.22, wy + 0.14, wz, 0.06, 0.05, 0.22, 0.94);
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.22, wy + 0.36, wz, 0.06, 0.05, 0.22, 0.94);
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.20, wy + 0.02, wz + 0.04, 0.09, 0.46, 0.08, 0.98);
          }
          if (sConn) {
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.22, wy + 0.14, wz + 0.28, 0.06, 0.05, 0.22, 0.94);
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.22, wy + 0.36, wz + 0.28, 0.06, 0.05, 0.22, 0.94);
            emitFenceBoxGeo(solid, u0, v0, du, dv, wx + 0.20, wy + 0.02, wz + 0.38, 0.09, 0.46, 0.08, 0.98);
          }
          continue;
        }

        // 2g. Tree Shelf Bracket Fungus (3D stepped polypore conk fans attached flush to adjacent trunk!)
        if (blockId === BLOCK_IDS.TREE_FUNGUS) {
          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const du = u1 - u0;
          const dv = v1 - v0;
          const isLogAt = (dx: number, dz: number) =>
            Boolean(getBlockTrait(getPaddedBlock(world, baseVx, baseVy, baseVz, vx + dx, vy, vz + dz))?.isTreeLog);
          let adx = 0;
          let adz = 0;
          if (isLogAt(-1, 0)) adx = -1;
          else if (isLogAt(1, 0)) adx = 1;
          else if (isLogAt(0, -1)) adz = -1;
          else if (isLogAt(0, 1)) adz = 1;

          const emitConk = (x0: number, y0: number, z0: number, sx: number, sy: number, sz: number, tint = 1.0) => {
            for (let fIdx = 0; fIdx < 6; fIdx++) {
              const face = FACES[fIdx];
              const fu1 = u0 + du * Math.min(1, (face.tangentU[0] !== 0 ? sx : face.tangentU[1] !== 0 ? sy : sz) / VOXEL_SIZE);
              const fv1 = v0 + dv * Math.min(1, (face.tangentV[0] !== 0 ? sx : face.tangentV[1] !== 0 ? sy : sz) / VOXEL_SIZE);
              for (let c = 0; c < 4; c++) {
                const corner = face.corners[c];
                solid.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
                solid.normals.push(face.dir[0], face.dir[1], face.dir[2]);
                const sh = face.shade * tint;
                solid.colors.push(sh, sh * 0.96, sh * 0.92);
              }
              solid.uvs.push(u0, v0, fu1, v0, fu1, fv1, u0, fv1);
              solid.indices.push(solid.vCount, solid.vCount + 1, solid.vCount + 2, solid.vCount, solid.vCount + 2, solid.vCount + 3);
              solid.vCount += 4;
              padBlendDefaults(solid);
            }
          };
          if (adx < 0) {
            emitConk(wx, wy + 0.14, wz + 0.10, 0.24, 0.055, 0.30, 1.0);
            emitConk(wx, wy + 0.29, wz + 0.16, 0.19, 0.048, 0.22, 0.94);
          } else if (adx > 0) {
            emitConk(wx + 0.26, wy + 0.14, wz + 0.10, 0.24, 0.055, 0.30, 1.0);
            emitConk(wx + 0.31, wy + 0.29, wz + 0.16, 0.19, 0.048, 0.22, 0.94);
          } else if (adz < 0) {
            emitConk(wx + 0.10, wy + 0.14, wz, 0.30, 0.055, 0.24, 1.0);
            emitConk(wx + 0.16, wy + 0.29, wz, 0.22, 0.048, 0.19, 0.94);
          } else {
            emitConk(wx + 0.10, wy + 0.14, wz + 0.26, 0.30, 0.055, 0.24, 1.0);
            emitConk(wx + 0.16, wy + 0.29, wz + 0.31, 0.22, 0.048, 0.19, 0.94);
          }
          continue;
        }

        // 2h. True Minecraft "Dynamic Trees" Smoothly Tapering Trunks, Branches & Slim Saguaro Cacti!
        // Scans vertical column height so trunks taper gracefully voxel-by-voxel from flared roots to fine spire tips.
        if (trait.isTreeLog && !trait.isSlab) {
          const isCactus = blockId === BLOCK_IDS.SAGUARO_CACTUS;
          const nU = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, 1, 0);
          const nD = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, -1, 0);
          const nE = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 1, 0, 0);
          const nW = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, -1, 0, 0);
          const nS = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, 0, 1);
          const nN = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, 0, -1);
          const hCount = (nE ? 1 : 0) + (nW ? 1 : 0) + (nS ? 1 : 0) + (nN ? 1 : 0);
          const totalLogLinks = hCount + (nU ? 1 : 0) + (nD ? 1 : 0);

          const wx = vx * VOXEL_SIZE;
          const wy = vy * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE;
          const cx = wx + 0.25;
          const cy = wy + 0.25;
          const cz = wz + 0.25;
          const du = u1 - u0;
          const dv = v1 - v0;

          // Compact realistic slimmed Saguaro Cactus (0.31m trunk, 0.22m arms, elbow-only branch splits!)
          if (isCactus) {
            const onGround = !nD && isSolidSupportPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, 0, -1, 0);
            const isMainStem = onGround || (nD && nU) || (nD && hCount > 0);
            const r = isMainStem ? 0.145 : !nD && hCount > 0 ? 0.105 : 0.115;
            const span = r * 2;
            emitLogBoxGeo(solid, u0, v0, du, dv, cx - r, cy - r, cz - r, span, span, span, 1.0);
            if (nD || onGround) emitLogBoxGeo(solid, u0, v0, du, dv, cx - r, wy, cz - r, span, 0.25 - r + 0.002, span, 0.96);
            if (nU) emitLogBoxGeo(solid, u0, v0, du, dv, cx - r, cy + r - 0.002, cz - r, span, 0.25 - r + 0.002, span, 1.0);
            // Only bridge horizontally at the base elbow where a branch starts (split upper vertical arms!)
            const ar = 0.10;
            if (nW) {
              const nbDown = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx - 1, vy, vz, true, 0, -1, 0);
              const nbOnGround = !nbDown && isSolidSupportPadded(world, baseVx, baseVy, baseVz, vx - 1, vy, vz, 0, -1, 0);
              if (shouldCactusBridgeHorizontal(nD, nbDown, onGround, nbOnGround)) {
                emitLogBoxGeo(solid, u0, v0, du, dv, wx, cy - ar, cz - ar, 0.25 - r + 0.002, ar * 2, ar * 2, 0.95);
              }
            }
            if (nE) {
              const nbDown = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx + 1, vy, vz, true, 0, -1, 0);
              const nbOnGround = !nbDown && isSolidSupportPadded(world, baseVx, baseVy, baseVz, vx + 1, vy, vz, 0, -1, 0);
              if (shouldCactusBridgeHorizontal(nD, nbDown, onGround, nbOnGround)) {
                emitLogBoxGeo(solid, u0, v0, du, dv, cx + r - 0.002, cy - ar, cz - ar, 0.25 - r + 0.002, ar * 2, ar * 2, 0.95);
              }
            }
            if (nN) {
              const nbDown = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz - 1, true, 0, -1, 0);
              const nbOnGround = !nbDown && isSolidSupportPadded(world, baseVx, baseVy, baseVz, vx, vy, vz - 1, 0, -1, 0);
              if (shouldCactusBridgeHorizontal(nD, nbDown, onGround, nbOnGround)) {
                emitLogBoxGeo(solid, u0, v0, du, dv, cx - ar, cy - ar, wz, ar * 2, ar * 2, 0.25 - r + 0.002, 0.95);
              }
            }
            if (nS) {
              const nbDown = isLogNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz + 1, true, 0, -1, 0);
              const nbOnGround = !nbDown && isSolidSupportPadded(world, baseVx, baseVy, baseVz, vx, vy, vz + 1, 0, -1, 0);
              if (shouldCactusBridgeHorizontal(nD, nbDown, onGround, nbOnGround)) {
                emitLogBoxGeo(solid, u0, v0, du, dv, cx - ar, cy - ar, cz + r - 0.002, ar * 2, ar * 2, 0.25 - r + 0.002, 0.95);
              }
            }
            continue;
          }

          // Continuous Dynamic Trees vertical taper (scans ground-to-apex along trunk!)
          let distAboveGround = 0;
          let groundedColumn = false;
          for (let k = 1; k <= 16; k++) {
            const below = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy - k, vz);
            const bt = getBlockTrait(below);
            if (bt?.isTreeLog && !bt?.isSlab && below !== BLOCK_IDS.SAGUARO_CACTUS) {
              distAboveGround = k;
            } else {
              groundedColumn = Boolean(bt?.isSolid && !bt?.isTreeLog);
              break;
            }
          }
          let distToTop = 0;
          for (let k = 1; k <= 16; k++) {
            const above = getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy + k, vz);
            const at = getBlockTrait(above);
            if (at?.isTreeLog && !at?.isSlab && above !== BLOCK_IDS.SAGUARO_CACTUS) {
              distToTop = k;
            } else {
              break;
            }
          }
          const isTrunkColumn = groundedColumn && (distAboveGround + distToTop >= 3);
          const hFrac = isTrunkColumn ? distAboveGround / Math.max(1, distAboveGround + distToTop) : 1;

          const hasLeafTouch =
            isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, 1, 0) ||
            isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 1, 0, 0) ||
            isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, -1, 0, 0) ||
            isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, 0, 1) ||
            isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, 0, -1);

          // Clean Dynamic Trees radius curve (no awkward overly-thin bevel flares up close!)
          let r = 0.105;
          if (isTrunkColumn) {
            if (distAboveGround === 0) r = 0.235;
            else if (distAboveGround === 1) r = 0.205;
            else if (distAboveGround === 2) r = 0.175;
            else r = Math.max(0.105, 0.175 - Math.max(0, hFrac - 0.35) * 0.105);
          } else if (nD && nU) {
            r = 0.125; // clean secondary vertical fork
          } else if (!nD && nU && hCount === 0) {
            r = 0.11;
          } else if (totalLogLinks <= 1 && hasLeafTouch) {
            r = 0.088; // neat terminal twig tip
          } else if (totalLogLinks <= 1) {
            r = 0.095; // outer bare branch tip
          } else if (!nD) {
            r = totalLogLinks >= 3 ? 0.115 : 0.095; // lateral bough
          } else if (!nU && hasLeafTouch) {
            r = 0.09; // apical spire tip
          }

          // Clean centered voxel trunk/bough core (removes blocky side-jutting buttress bevels)
          const span = r * 2;
          emitLogBoxGeo(solid, u0, v0, du, dv, cx - r, cy - r, cz - r, span, span, span, 1.0);

          // Flush vertical & horizontal connectors
          if (nD || (groundedColumn && distAboveGround === 0)) {
            emitLogBoxGeo(solid, u0, v0, du, dv, cx - r, wy, cz - r, span, 0.25 - r + 0.002, span, 0.96);
          }
          if (nU) {
            const ur = Math.max(0.085, r);
            emitLogBoxGeo(solid, u0, v0, du, dv, cx - ur, cy + r - 0.002, cz - ur, ur * 2, 0.25 - r + 0.002, ur * 2, 1.0);
          }
          const bRad = Math.min(r * 0.94, 0.102);
          if (nW) emitLogBoxGeo(solid, u0, v0, du, dv, wx, cy - bRad, cz - bRad, 0.25 - r + 0.002, bRad * 2, bRad * 2, 0.94);
          if (nE) emitLogBoxGeo(solid, u0, v0, du, dv, cx + r - 0.002, cy - bRad, cz - bRad, 0.25 - r + 0.002, bRad * 2, bRad * 2, 0.94);
          if (nN) emitLogBoxGeo(solid, u0, v0, du, dv, cx - bRad, cy - bRad, wz, bRad * 2, bRad * 2, 0.25 - r + 0.002, 0.94);
          if (nS) emitLogBoxGeo(solid, u0, v0, du, dv, cx - bRad, cy - bRad, cz + r - 0.002, bRad * 2, bRad * 2, 0.25 - r + 0.002, 0.94);
          // Tuck branches neatly into adjacent leaf blocks
          if (!nW && isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, -1, 0, 0) && r <= 0.125) {
            emitLogBoxGeo(solid, u0, v0, du, dv, wx, cy - 0.06, cz - 0.06, 0.25 - r, 0.12, 0.12, 0.9);
          }
          if (!nE && isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 1, 0, 0) && r <= 0.125) {
            emitLogBoxGeo(solid, u0, v0, du, dv, cx + r, cy - 0.06, cz - 0.06, 0.25 - r, 0.12, 0.12, 0.9);
          }
          if (!nN && isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, 0, -1) && r <= 0.125) {
            emitLogBoxGeo(solid, u0, v0, du, dv, cx - 0.06, cy - 0.06, wz, 0.12, 0.12, 0.25 - r, 0.9);
          }
          if (!nS && isLeafNeighborPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, isCactus, 0, 0, 1) && r <= 0.125) {
            emitLogBoxGeo(solid, u0, v0, du, dv, cx - 0.06, cy - 0.06, cz + r, 0.12, 0.12, 0.25 - r, 0.9);
          }
          continue;
        }

        // 3. Hinged Doors are rendered smoothly in 3D by DoorSceneRenderer
        if (trait.isDoor) {
          continue;
        }

        // 4. Fancy See-Through Tree Leaves, Translucent Glass, Cave Atlas Solid/Glow Blocks, or Standard Solid Block
        const isLeaf = Boolean(trait.isTreeLeaf);
        const isGlass = Boolean(trait.isGlass);
        const caveSolidTile = CAVE_ATLAS_SOLID_TILE[blockId];
        const caveGlowTile = CAVE_ATLAS_GLOW_TILE[blockId];
        const isCaveSolid = caveSolidTile !== undefined;
        const isCaveGlow = caveGlowTile !== undefined;
        // Route ALL leaf types through cutoutMaterial so every tree canopy waves uniformly in wind & gunshot gusts!
        const target = isLeaf ? cutout : isGlass ? glass : isCaveSolid ? caveSolid : isCaveGlow ? caveGlow : solid;
        let faceU0 = u0;
        let faceU1 = u1;
        let faceV0 = v0;
        let faceV1 = v1;
        if (isCaveSolid || isCaveGlow) {
          const ct = isCaveSolid ? caveSolidTile : caveGlowTile!;
          const cuStep = 1 / CAVE_ATLAS_COLS;
          const cvStep = 1 / CAVE_ATLAS_ROWS;
          const cc = ct % CAVE_ATLAS_COLS;
          const cr = Math.floor(ct / CAVE_ATLAS_COLS);
          faceU0 = cc * cuStep + 0.004;
          faceU1 = (cc + 1) * cuStep - 0.004;
          faceV0 = (CAVE_ATLAS_ROWS - 1 - cr) * cvStep + 0.004;
          faceV1 = (CAVE_ATLAS_ROWS - cr) * cvStep - 0.004;
        }

        const env = unpackEnvField(sc.getEnvPacked(lx, ly, lz));
        const integrity = sc.getIntegrity(lx, ly, lz);
        const meta = archive.tileMeta[tileId] ?? DEFAULT_TILE_META;
        const effWet = Math.max(env.moisture, globalWetness * 0.85);
        const wetDark = isGlass ? 1.0 : 1 - effWet * meta.basePorosity * 0.34;
        const charDark = 1 - env.char * 0.72;
        const dmgDark = 0.65 + integrity * 0.35;

        for (let fIdx = 0; fIdx < 6; fIdx++) {
          const face = FACES[fIdx];
          const nx = vx + face.dir[0];
          const ny = vy + face.dir[1];
          const nz = vz + face.dir[2];

          const nbId = getPaddedBlock(world, baseVx, baseVy, baseVz, nx, ny, nz);
          const nbTr = getBlockTrait(nbId);
          const nbIsSlab = Boolean(nbTr?.isSlab);
          const isBench = Boolean(blockIdToWorkbenchKind(nbId));
          const nbOpaque = ny < 0 ? true : isBlockIdOpaqueForCulling(nbId);
          if (isGlass) {
            if (nbId === blockId || nbOpaque) continue;
          } else if (isLeaf) {
            if (nbOpaque) continue;
            // Cull strictly interior faces between identical adjacent leaves so crowns stay crisp & fast!
            if (nbId === blockId) continue;
          } else {
            if (nbOpaque && !nbIsSlab) {
              if (fIdx === 0 && isBench) {
                // Do not cull top face beneath a workbench
              } else {
                continue;
              }
            }
          }

          const isTop = fIdx === 0;
          const snowBlend =
            isTop && !isGlass && !trait.emitsHeatK && blockId !== BLOCK_IDS.SNOW_DRIFT
              ? Math.min(0.82, globalSnowDust * (isLeaf ? 0.6 : 0.78))
              : 0;

          const tR = trait.tintHex !== undefined ? ((trait.tintHex >> 16) & 255) / 255 : 1;
          const tG = trait.tintHex !== undefined ? ((trait.tintHex >> 8) & 255) / 255 : 1;
          const tB = trait.tintHex !== undefined ? (trait.tintHex & 255) / 255 : 1;
          const baseBright = (isLeaf ? 0.82 + (isTop ? 0.18 : 0.06) : face.shade) * wetDark * charDark * dmgDark * (trait.emitsLight ? 1.42 : 1.0);
          const cr = baseBright * tR * (1 - snowBlend) + 0.96 * snowBlend;
          const cg = baseBright * tG * (1 - snowBlend) + 0.97 * snowBlend;
          const cb = baseBright * tB * (1 - snowBlend) + 0.99 * snowBlend;

          // Only blend strictly coplanar top terrain faces (zero vertical cliff smearing or seam fighting!)
          const solidBlendTile =
            target === solid &&
            fIdx === 0 &&
            world.isNaturalTerrainBlock(blockId)
              ? computeTerrainBlendForFacePadded(world, baseVx, baseVy, baseVz, vx, vy, vz, blockId, face)
              : -1;

          if (target === solid) padBlendDefaults(solid);

          let ao0 = 1, ao1 = 1, ao2 = 1, ao3 = 1;
          const isSideHalf = nbIsSlab && fIdx >= 2;
          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            const yOffset = isSideHalf && corner[1] === 0 ? 0.5 : corner[1];
            target.positions.push(
              (vx + corner[0]) * VOXEL_SIZE,
              (vy + yOffset) * VOXEL_SIZE,
              (vz + corner[2]) * VOXEL_SIZE,
            );
            if (isLeaf) {
              // Softened outward-upward leaf normals eliminate harsh faceted dark sides on tree canopies
              target.normals.push(face.dir[0] * 0.45, Math.max(0.35, face.dir[1] * 0.65 + 0.45), face.dir[2] * 0.45);
            } else {
              target.normals.push(face.dir[0], face.dir[1], face.dir[2]);
            }

            const ao = !isGlass && !isLeaf ? sampleCornerAOPadded(world, baseVx, baseVy, baseVz, vx, vy, vz, face, corner) : isLeaf ? 0.95 : 1.0;
            if (c === 0) ao0 = ao;
            else if (c === 1) ao1 = ao;
            else if (c === 2) ao2 = ao;
            else ao3 = ao;
            target.colors.push(cr * ao, cg * ao, cb * ao);
            if (target === cutout) {
              // Outer canopy wave weight (higher on upper leaf corners for organic ripple across every leaf species)
              cutout.swayWeights.push(isLeaf ? 0.34 + corner[1] * 0.24 : 0.0);
            }
          }

          if (isSideHalf) {
            const vMid = faceV0 + (faceV1 - faceV0) * 0.5;
            target.uvs.push(faceU0, vMid, faceU1, vMid, faceU1, faceV1, faceU0, faceV1);
          } else {
            target.uvs.push(faceU0, faceV0, faceU1, faceV0, faceU1, faceV1, faceU0, faceV1);
          }

          if (target === solid && solidBlendTile >= 0) {
            const bCol = solidBlendTile % ATLAS_COLS;
            const bRow = Math.floor(solidBlendTile / ATLAS_COLS);
            // Extra interior half-texel safe pad prevents mipmap bleed from neighboring atlas tiles
            const safePad = pad + uStep * 0.04;
            const safePadV = pad + vStep * 0.04;
            const bu0 = bCol * uStep + safePad;
            const bu1 = (bCol + 1) * uStep - safePad;
            const bv0 = (ATLAS_ROWS - 1 - bRow) * vStep + safePadV;
            const bv1 = (ATLAS_ROWS - bRow) * vStep - safePadV;
            solid.blendUvs.push(bu0, bv0, bu1, bv0, bu1, bv1, bu0, bv1);
            solid.blendWeights.push(_blendWeights[0], _blendWeights[1], _blendWeights[2], _blendWeights[3]);
          }

          // Anisotropy-free AO diagonal triangulation
          const base = target.vCount;
          if (ao0 + ao2 < ao1 + ao3) {
            target.indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
          } else {
            target.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
          target.vCount += 4;
          if (target === solid && solidBlendTile < 0) padBlendDefaults(solid);
        }

        // 5. Crossed X-shape foliage depth (skipped on Low/Medium, sparse outer tufts on High, full exposed canopy X-depth on Ultra)
        if (isLeaf && (leafQuality === 'high' || leafQuality === 'ultra')) {
          const exposedAir =
            getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy + 1, vz) === BLOCK_IDS.AIR ||
            getPaddedBlock(world, baseVx, baseVy, baseVz, vx + 1, vy, vz) === BLOCK_IDS.AIR ||
            getPaddedBlock(world, baseVx, baseVy, baseVz, vx - 1, vy, vz) === BLOCK_IDS.AIR ||
            getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy, vz + 1) === BLOCK_IDS.AIR ||
            getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy, vz - 1) === BLOCK_IDS.AIR;
          const placeTuft =
            leafQuality === 'ultra'
              ? exposedAir
              : exposedAir && ((vx * 7 + vy * 13 + vz * 19) & 3) === 0;
          if (placeTuft) {
            const wx = vx * VOXEL_SIZE;
            const wy = vy * VOXEL_SIZE;
            const wz = vz * VOXEL_SIZE;
            const overhang = leafQuality === 'ultra' ? 0.085 : 0.075;
            const shadeF = 0.88 + (((vx * 13 + vy * 7 + vz * 23) & 7) / 7) * 0.12;
            const tR = trait.tintHex !== undefined ? ((trait.tintHex >> 16) & 255) / 255 : 1;
            const tG = trait.tintHex !== undefined ? ((trait.tintHex >> 8) & 255) / 255 : 1;
            const tB = trait.tintHex !== undefined ? (trait.tintHex & 255) / 255 : 1;
            const lMinX = wx - overhang;
            const lMaxX = wx + VOXEL_SIZE + overhang;
            const lMinZ = wz - overhang;
            const lMaxZ = wz + VOXEL_SIZE + overhang;
            for (let q = 0; q < 2; q++) {
              const x0 = q === 0 ? lMinX : lMaxX;
              const x1 = q === 0 ? lMaxX : lMinX;
              cutout.positions.push(
                x0, wy - overhang * 0.4, lMinZ,
                x1, wy - overhang * 0.4, lMaxZ,
                x1, wy + VOXEL_SIZE + overhang * 0.55, lMaxZ,
                x0, wy + VOXEL_SIZE + overhang * 0.55, lMinZ,
              );
              for (let k = 0; k < 4; k++) {
                cutout.normals.push(0, 1, 0);
                cutout.colors.push(shadeF * tR, shadeF * tG, shadeF * tB);
                cutout.swayWeights.push(k >= 2 ? 0.36 : 0.16);
              }
              cutout.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
              cutout.indices.push(cutout.vCount, cutout.vCount + 1, cutout.vCount + 2, cutout.vCount, cutout.vCount + 2, cutout.vCount + 3);
              cutout.vCount += 4;
            }
          }
        }

        // 6. Varied Crossed Grass Tuft Patches on exposed natural meadow/loam tops (organic hash clumping — zero stripes/grid lines!)
        if (
          world.isNaturalTerrainBlock(blockId) &&
          (blockId === BLOCK_IDS.HIGH_PLAINS_LOAM || blockId === BLOCK_IDS.MEADOW_SOD) &&
          getPaddedBlock(world, baseVx, baseVy, baseVz, vx, vy + 1, vz) === BLOCK_IDS.AIR &&
          world.getDynamicTerrainSlabBlock(vx, vy + 1, vz) === BLOCK_IDS.AIR
        ) {
          let gHash = (Math.imul(vx | 0, 374761393) + Math.imul(vz | 0, 668265263) + 1442695041) | 0;
          gHash = Math.imul(gHash ^ (gHash >>> 13), 1274126177) >>> 0;
          gHash = (gHash ^ (gHash >>> 16)) >>> 0;
          const gRoll = gHash / 4294967295;
          const clump =
            0.5 +
            0.5 *
              Math.sin(vx * 0.17 + Math.cos(vz * 0.15) * 2.2) *
              Math.cos(vz * 0.19 + Math.sin(vx * 0.13) * 1.9);
          const spawnThreshold = 0.72 + (1 - clump) * 0.22;
          if (gRoll <= spawnThreshold) continue;
          const variant = (gHash >>> 2) & 3;
          const gtTile = variant === 1 ? WYTEX_TILES.TALL_GRASS : WYTEX_TILES.GRASS_TUFT;
          const gtCol = gtTile % ATLAS_COLS;
          const gtRow = Math.floor(gtTile / ATLAS_COLS);
          const gu0 = gtCol * uStep + pad;
          const gu1 = (gtCol + 1) * uStep - pad;
          const gv0 = (ATLAS_ROWS - 1 - gtRow) * vStep + pad;
          const gv1 = (ATLAS_ROWS - gtRow) * vStep - pad;
          const jx = ((((gHash >>> 8) & 31) / 31) - 0.5) * 0.14;
          const jz = ((((gHash >>> 13) & 31) / 31) - 0.5) * 0.14;
          const wx = vx * VOXEL_SIZE + VOXEL_SIZE * 0.5 + jx;
          const wy = (vy + 1) * VOXEL_SIZE;
          const wz = vz * VOXEL_SIZE + VOXEL_SIZE * 0.5 + jz;
          const lean = ((((gHash >>> 4) & 15) / 15) - 0.5) * 0.08;
          const gh = variant === 0 ? 0.21 : variant === 1 ? 0.31 : variant === 2 ? 0.26 : 0.17;
          const halfSpan = (VOXEL_SIZE * 0.5) - (variant === 1 ? 0.05 : variant === 3 ? 0.11 : 0.08);
          const ang = ((((gHash >>> 18) & 63) / 63) * Math.PI);
          const ca = Math.cos(ang) * halfSpan;
          const sa = Math.sin(ang) * halfSpan;
          const tr = variant === 0 ? 0.80 : variant === 1 ? 0.68 : variant === 2 ? 0.96 : 0.74;
          const tg = variant === 0 ? 0.90 : variant === 1 ? 0.84 : variant === 2 ? 0.88 : 0.86;
          const tb = variant === 0 ? 0.74 : variant === 1 ? 0.62 : variant === 2 ? 0.60 : 0.70;
          const gCount = variant === 3 ? 1 : 2;
          for (let q = 0; q < gCount; q++) {
            const x0 = q === 0 ? wx - ca : wx + sa;
            const z0 = q === 0 ? wz - sa : wz - ca;
            const x1 = q === 0 ? wx + ca : wx - sa;
            const z1 = q === 0 ? wz + sa : wz + ca;
            cutout.positions.push(
              x0, wy, z0,
              x1, wy, z1,
              x1 + lean, wy + gh, z1 - lean,
              x0 + lean, wy + gh, z0 - lean,
            );
            for (let k = 0; k < 4; k++) {
              cutout.normals.push(0.45, 0.82, 0.35);
              cutout.colors.push(tr, tg, tb);
              // Grass tuft base strictly pinned (0.0); only top tips bend in the wind!
              cutout.swayWeights.push(k >= 2 ? (variant === 1 ? 1.05 : 0.82) : 0.0);
            }
            cutout.uvs.push(gu0, gv0, gu1, gv0, gu1, gv1, gu0, gv1);
            cutout.indices.push(cutout.vCount, cutout.vCount + 1, cutout.vCount + 2, cutout.vCount, cutout.vCount + 2, cutout.vCount + 3);
            cutout.vCount += 4;
          }
        }
      }
    }
  }

  const scBounds = {
    minX: baseVx * VOXEL_SIZE - 0.5,
    minY: baseVy * VOXEL_SIZE - 0.5,
    minZ: baseVz * VOXEL_SIZE - 0.5,
    maxX: (baseVx + SUBCHUNK_SIZE) * VOXEL_SIZE + 0.5,
    maxY: (baseVy + SUBCHUNK_SIZE) * VOXEL_SIZE + 0.5,
    maxZ: (baseVz + SUBCHUNK_SIZE) * VOXEL_SIZE + 0.5,
  };
  return {
    solidGeo: finishAccum(solid, true, scBounds),
    cutoutGeo: finishAccum(cutout, false, scBounds, true),
    bushGeo: finishAccum(bush, false, scBounds, true),
    tallFloraGeo: finishAccum(tallFlora, false, scBounds, true),
    caveSolidGeo: finishAccum(caveSolid, false, scBounds),
    caveGlowGeo: finishAccum(caveGlow, false, scBounds),
    glassGeo: finishAccum(glass, false, scBounds),
    waterGeo: finishAccum(water, false, scBounds),
  };
}

/**
 * Multi-tier skirted radial clipmap LOD terrain mesh builder (2x2, 4x4, 8x8, 16x16 voxel stride rings)
 * strictly skipping any chunk column already rendered by LOD0 subchunks + continuous downward skirts
 * on ring borders and height drops so LOD transitions have ZERO cracks, holes, or Z-fighting!
 */
const _lodTileCount = ATLAS_COLS * ATLAS_ROWS;
function buildLodUvTable(pad: number): Float32Array {
  const table = new Float32Array(_lodTileCount * 4);
  const uStep = 1 / ATLAS_COLS;
  const vStep = 1 / ATLAS_ROWS;
  for (let t = 0; t < _lodTileCount; t++) {
    const col = t % ATLAS_COLS;
    const row = Math.floor(t / ATLAS_COLS);
    const o = t * 4;
    table[o] = col * uStep + pad;
    table[o + 1] = (col + 1) * uStep - pad;
    table[o + 2] = (ATLAS_ROWS - 1 - row) * vStep + pad;
    table[o + 3] = (ATLAS_ROWS - row) * vStep - pad;
  }
  return table;
}
const _lodTerrainUv = buildLodUvTable(0.0028);
const _lodPropUv = buildLodUvTable(0.0022);

export function buildLodTerrainRing(
  sampleHeightAndTile: (vx: number, vz: number) => { vy: number; tileId: number; tintR: number; tintG: number; tintB: number },
  centerVx: number,
  centerVz: number,
  innerRadiusVox: number,
  outerRadiusVox: number,
  strideVox: number,
  isColumnLoaded?: (cx: number, cz: number) => boolean,
  ySinkM = 0.04,
  waterLevelVy = 10,
  sampleRoadLod?: (vx: number, vz: number) => { isBridge: boolean; tileId: number } | null,
): THREE.BufferGeometry | null {
  const acc = resetAccum(_scSolid);
  const uvTab = _lodTerrainUv;
  const step = Math.max(1, strideVox);

  const alignedCenterX = Math.floor(centerVx / step) * step;
  const alignedCenterZ = Math.floor(centerVz / step) * step;
  const spanM = step * VOXEL_SIZE;

  const sampleCache = _lodSampleCache;
  if (sampleCache.size > 28000) {
    // Small-batch FIFO eviction avoids burst stalls while moving across terrain rings
    let evicted = 0;
    for (const k of sampleCache.keys()) {
      sampleCache.delete(k);
      if (++evicted >= 256) break;
    }
  }
  const sampleCached = (sx: number, sz: number) => {
    if (Math.abs(sx) >= 2097152 || Math.abs(sz) >= 2097152) {
      return sampleHeightAndTile(sx, sz);
    }
    const key = (sx + 2097152) * 4194304 + (sz + 2097152);
    let hit = sampleCache.get(key);
    if (!hit) {
      hit = sampleHeightAndTile(sx, sz);
      sampleCache.set(key, hit);
    }
    return hit;
  };

  const innerSq = innerRadiusVox * innerRadiusVox;
  const outerSq = outerRadiusVox * outerRadiusVox;
  const halfStep = step * 0.5;
  const isCellActive = (dx: number, dz: number): boolean => {
    const px = dx + halfStep;
    const pz = dz + halfStep;
    const distSq = px * px + pz * pz;
    if (distSq < innerSq || distSq >= outerSq) return false;
    if (!isColumnLoaded) return true;
    const vx = alignedCenterX + dx;
    const vz = alignedCenterZ + dz;
    const cx0 = vx >> 4;
    const cz0 = vz >> 4;
    const cx1 = (vx + step - 1) >> 4;
    const cz1 = (vz + step - 1) >> 4;
    return !(
      isColumnLoaded(cx0, cz0) ||
      isColumnLoaded(cx1, cz0) ||
      isColumnLoaded(cx0, cz1) ||
      isColumnLoaded(cx1, cz1)
    );
  };

  for (let dz = -outerRadiusVox; dz < outerRadiusVox; dz += step) {
    const vz = alignedCenterZ + dz;
    for (let dx = -outerRadiusVox; dx < outerRadiusVox; dx += step) {
      if (!isCellActive(dx, dz)) continue;

      const vx = alignedCenterX + dx;
      const vzLocal = alignedCenterZ + dz;
      const sx = vx + (step >> 1);
      const sz = vzLocal + (step >> 1);
      const sample = sampleCached(sx, sz);
      const isWaterCell = sample.vy < waterLevelVy;
      // 5-point cross smoothing on land cells eliminates coarse single-voxel spike pillars in distant LOD rings
      let landVy = sample.vy;
      if (!isWaterCell && step >= 4) {
        const subOff = Math.max(1, Math.floor(step / 3));
        const sA = sampleCached(sx + subOff, sz).vy;
        const sB = sampleCached(sx - subOff, sz).vy;
        const sC = sampleCached(sx, sz + subOff).vy;
        const sD = sampleCached(sx, sz - subOff).vy;
        let sum = sample.vy * 2;
        let w = 2;
        if (sA >= waterLevelVy) { sum += sA; w++; }
        if (sB >= waterLevelVy) { sum += sB; w++; }
        if (sC >= waterLevelVy) { sum += sC; w++; }
        if (sD >= waterLevelVy) { sum += sD; w++; }
        landVy = Math.round(sum / w);
      }
      const effVy = isWaterCell ? waterLevelVy : landVy;
      const topY = (effVy + (isWaterCell ? 0.88 : 1.0)) * VOXEL_SIZE - ySinkM;
      const botY = Math.max(0, effVy - Math.max(10, step * 2)) * VOXEL_SIZE;
      const wx = vx * VOXEL_SIZE;
      const wz = vzLocal * VOXEL_SIZE;

      // Finite-difference neighbor heights for directional hillshading & water shoreline detection
      const hE = sampleCached(vx + step + (step >> 1), sz).vy;
      const hW = sampleCached(vx - step + (step >> 1), sz).vy;
      const hS = sampleCached(sx, vzLocal + step + (step >> 1)).vy;
      const hN = sampleCached(sx, vzLocal - step + (step >> 1)).vy;

      // Smooth bilinear corner elevations on mid/far land rings so distant ridges sweep continuously without stair-step blocks
      let yNW = topY;
      let yNE = topY;
      let ySE = topY;
      let ySW = topY;
      const useSmoothCorners = !isWaterCell && step >= 4;
      if (useSmoothCorners) {
        const hNE = sampleCached(vx + step, vzLocal).vy;
        const hNW = sampleCached(vx, vzLocal).vy;
        const hSE = sampleCached(vx + step, vzLocal + step).vy;
        const hSW = sampleCached(vx, vzLocal + step).vy;
        const cornerToY = (raw: number) => {
          const clamped = raw < waterLevelVy ? waterLevelVy - 0.12 : raw;
          return (clamped + 1.0) * VOXEL_SIZE - ySinkM;
        };
        yNW = cornerToY(hNW);
        yNE = cornerToY(hNE);
        ySE = cornerToY(hSE);
        ySW = cornerToY(hSW);
      }

      // Skip sub-pixel road sampling on coarsest horizon tier (step >= 16) to save SDF lookups
      const roadLod = sampleRoadLod && (isWaterCell || step < 16) ? sampleRoadLod(sx, sz) : null;
      const showRoadOnLand = !isWaterCell && roadLod && Math.abs(hE - hW) <= step * 2 && Math.abs(hS - hN) <= step * 2;
      const tId = isWaterCell ? WYTEX_TILES.WATER : showRoadOnLand ? roadLod.tileId : sample.tileId;
      const tOff = Math.max(0, Math.min(_lodTileCount - 1, tId)) * 4;
      const u0 = uvTab[tOff];
      const u1 = uvTab[tOff + 1];
      const v0 = uvTab[tOff + 2];
      const v1 = uvTab[tOff + 3];

      let tr = sample.tintR;
      let tg = sample.tintG;
      let tb = sample.tintB;
      let tnx = 0;
      let tny = 1;
      let tnz = 0;
      let topShade = 0.94;

      // Subtle depth darkening on lower-LOD terrain rings so foreground reads crisp against distant ridges
      const lodShade = step >= 20 ? 0.81 : step >= 12 ? 0.84 : step >= 8 ? 0.87 : step >= 4 ? 0.91 : 0.95;

      if (isWaterCell) {
        const depth = Math.max(0, waterLevelVy - sample.vy);
        const depthT = Math.min(1, depth / 6.0);
        const nearShore = hE >= waterLevelVy || hW >= waterLevelVy || hS >= waterLevelVy || hN >= waterLevelVy;
        const rimWave = (((sx * 19 + sz * 31) & 7) / 7) * 0.04;
        tr = (nearShore ? 0.38 : 0.20 + (1 - depthT) * 0.16) + rimWave;
        tg = (nearShore ? 0.59 : 0.42 + (1 - depthT) * 0.14) + rimWave;
        tb = (nearShore ? 0.69 : 0.56 + (1 - depthT) * 0.10) + rimWave * 1.1;
        topShade = (nearShore ? 0.98 : 0.90) * lodShade;
      } else {
        const dHdx = (hE - hW) / (2 * step);
        const dHdz = (hS - hN) / (2 * step);
        const invL = 1 / Math.hypot(-dHdx * 0.78, 1.0, -dHdz * 0.78);
        tnx = -dHdx * 0.78 * invL;
        tny = invL;
        tnz = -dHdz * 0.78 * invL;
        const slopeSteep = Math.min(1, Math.hypot(dHdx, dHdz) * 1.45);
        const sunDot = Math.max(-1, Math.min(1, tnx * 0.52 + tny * 0.72 + tnz * 0.46));
        const macroVar = 0.96 + (((sx * 13 + sz * 29) & 7) / 7) * 0.08;
        topShade = (0.76 + sunDot * 0.23) * macroVar * lodShade;
        if (showRoadOnLand) {
          tr = 0.88;
          tg = 0.88;
          tb = 0.89;
        } else {
          const cliffFactor = slopeSteep > 0.34 ? (slopeSteep - 0.34) * 0.48 : 0;
          tr *= 1 - cliffFactor * 0.24;
          tg *= 1 - cliffFactor * 0.28;
          tb *= 1 - cliffFactor * 0.25;
        }
      }

      // Top face (smoothly interpolated on mid/far land rings, crisp voxel-flat on near rings & water)
      acc.positions.push(
        wx, ySW, wz + spanM,
        wx + spanM, ySE, wz + spanM,
        wx + spanM, yNE, wz,
        wx, yNW, wz,
      );
      for (let k = 0; k < 4; k++) {
        acc.normals.push(tnx, tny, tnz);
        acc.colors.push(tr * topShade, tg * topShade, tb * topShade);
      }
      acc.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      acc.indices.push(acc.vCount, acc.vCount + 1, acc.vCount + 2, acc.vCount, acc.vCount + 2, acc.vCount + 3);
      acc.vCount += 4;

      // Elevated LOD bridge deck slab over water when an allowed rare highway crosses this cell!
      if (isWaterCell && roadLod?.isBridge) {
        const bTopY = (waterLevelVy + 8.5) * VOXEL_SIZE - ySinkM;
        const bOff = WYTEX_TILES.ASPHALT * 4;
        const bu0 = uvTab[bOff];
        const bu1 = uvTab[bOff + 1];
        const bv0 = uvTab[bOff + 2];
        const bv1 = uvTab[bOff + 3];
        acc.positions.push(
          wx, bTopY, wz + spanM,
          wx + spanM, bTopY, wz + spanM,
          wx + spanM, bTopY, wz,
          wx, bTopY, wz,
        );
        for (let k = 0; k < 4; k++) {
          acc.normals.push(0, 1, 0);
          acc.colors.push(0.84, 0.84, 0.86);
        }
        acc.uvs.push(bu0, bv0, bu1, bv0, bu1, bv1, bu0, bv1);
        acc.indices.push(acc.vCount, acc.vCount + 1, acc.vCount + 2, acc.vCount, acc.vCount + 2, acc.vCount + 3);
        acc.vCount += 4;
      }

      // Downward skirts where neighbor drops below OR crosses a ring/LOD0 boundary.
      // Match ordinary soil/loam skirts to the surface tile (eliminates stark speckled floating gray slabs!)
      // and reserve soft cliff rock ONLY for genuine tall vertical drops (>= 2.4m).
      for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
        let ox = 0;
        let oz = 0;
        let x0 = wx;
        let z0 = wz;
        let x1 = wx;
        let z1 = wz;
        let nx = 0;
        const ny = 0;
        let nz = 0;
        if (sideIdx === 0) {
          oz = step; z0 = wz + spanM; x1 = wx + spanM; z1 = wz + spanM; nz = 1;
        } else if (sideIdx === 1) {
          oz = -step; x0 = wx + spanM; nz = -1;
        } else if (sideIdx === 2) {
          ox = step; x0 = wx + spanM; z0 = wz + spanM; x1 = wx + spanM; nx = 1;
        } else {
          ox = -step; z1 = wz + spanM; nx = -1;
        }
        const nbActive = isCellActive(dx + ox, dz + oz);
        const nb = sampleCached(vx + ox + (step >> 1), vzLocal + oz + (step >> 1));
        const nbEffVy = nb.vy < waterLevelVy ? waterLevelVy : nb.vy;
        const nbTopY = (nbEffVy + (nb.vy < waterLevelVy ? 0.88 : 1.0)) * VOXEL_SIZE - ySinkM;
        if (!nbActive || (!useSmoothCorners && nbTopY < topY - 0.08) || (useSmoothCorners && nb.vy < waterLevelVy)) {
          const dropY = !nbActive
            ? 0
            : Math.max(botY, nbTopY - VOXEL_SIZE * 2.2);
          const edgeY0 = sideIdx === 0 ? ySW : sideIdx === 1 ? yNE : sideIdx === 2 ? ySE : yNW;
          const edgeY1 = sideIdx === 0 ? ySE : sideIdx === 1 ? yNW : sideIdx === 2 ? yNE : ySW;
          const dropM = Math.max(edgeY0, edgeY1) - dropY;
          const isTallCliff = !isWaterCell && dropM >= 2.4 && nbActive;
          const sideTileId = isWaterCell
            ? WYTEX_TILES.WATER
            : isTallCliff
              ? sample.tileId === WYTEX_TILES.SANDSTONE
                ? WYTEX_TILES.SANDSTONE
                : sample.tileId === WYTEX_TILES.SNOW
                  ? WYTEX_TILES.ALPINE_SCREE
                  : WYTEX_TILES.LIMESTONE
              : sample.tileId;
          const sOff = Math.max(0, Math.min(_lodTileCount - 1, sideTileId)) * 4;
          const su0 = uvTab[sOff];
          const su1 = uvTab[sOff + 1];
          const sv0 = uvTab[sOff + 2];
          const sv1 = uvTab[sOff + 3];

          const sShade = nx !== 0 ? (nx > 0 ? 0.72 : 0.56) : nz > 0 ? 0.78 : 0.52;
          const sr = isTallCliff ? Math.min(1, tr * 0.88 + 0.06) : tr * 0.92;
          const sg = isTallCliff ? Math.min(1, tg * 0.86 + 0.04) : tg * 0.92;
          const sb = isTallCliff ? Math.min(1, tb * 0.84 + 0.04) : tb * 0.90;
          acc.positions.push(x0, dropY, z0, x1, dropY, z1, x1, edgeY1, z1, x0, edgeY0, z0);
          for (let k = 0; k < 4; k++) {
            acc.normals.push(nx, ny, nz);
            acc.colors.push(sr * sShade, sg * sShade, sb * sShade);
          }
          acc.uvs.push(su0, sv0, su1, sv0, su1, sv1, su0, sv1);
          acc.indices.push(acc.vCount, acc.vCount + 1, acc.vCount + 2, acc.vCount, acc.vCount + 2, acc.vCount + 3);
          acc.vCount += 4;
        }
      }
    }
  }

  return finishAccum(acc, false);
}

/**
 * Face-culled compound debris geometry builder for detached collapsing physics structures!
 * Preserves exact block shapes (stairs/slabs/full blocks) and exact .wytex tile UVs with ZERO Z-fighting!
 */
const _detachedOccupied = new Set<number>();

export function buildDetachedBodyGeometry(
  cells: ReadonlyArray<{ lx: number; ly: number; lz: number; blockId: number }>,
): THREE.BufferGeometry | null {
  if (cells.length === 0) return null;
  const acc = resetAccum(_scSolid);
  const occupied = _detachedOccupied;
  occupied.clear();
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const tr = getBlockTrait(c.blockId);
    if (tr && tr.isSolid && !tr.isCutout && !tr.isStair) {
      occupied.add(((c.lx + 512) << 20) | ((c.ly + 512) << 10) | (c.lz + 512));
    }
  }

  const uStep = 1 / ATLAS_COLS;
  const vStep = 1 / ATLAS_ROWS;
  const pad = 0.0014;

  const emitCellBox = (
    x0: number,
    y0: number,
    z0: number,
    sx: number,
    sy: number,
    sz: number,
    tileId: number,
    cullKey?: [number, number, number],
  ) => {
    const col = tileId % ATLAS_COLS;
    const row = Math.floor(tileId / ATLAS_COLS);
    const u0 = col * uStep + pad;
    const u1 = (col + 1) * uStep - pad;
    const v0 = (ATLAS_ROWS - 1 - row) * vStep + pad;
    const v1 = (ATLAS_ROWS - row) * vStep - pad;
    const du = u1 - u0;
    const dv = v1 - v0;

    for (let fIdx = 0; fIdx < 6; fIdx++) {
      const face = FACES[fIdx];
      if (cullKey) {
        const nk =
          ((cullKey[0] + face.dir[0] + 512) << 20) |
          ((cullKey[1] + face.dir[1] + 512) << 10) |
          (cullKey[2] + face.dir[2] + 512);
        if (occupied.has(nk)) continue;
      }
      const fSpanU = face.tangentU[0] !== 0 ? sx : face.tangentU[1] !== 0 ? sy : sz;
      const fSpanV = face.tangentV[0] !== 0 ? sx : face.tangentV[1] !== 0 ? sy : sz;
      const fu1 = u0 + du * Math.min(1, fSpanU / VOXEL_SIZE);
      const fv1 = v0 + dv * Math.min(1, fSpanV / VOXEL_SIZE);
      for (let k = 0; k < 4; k++) {
        const corner = face.corners[k];
        acc.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
        acc.normals.push(face.dir[0], face.dir[1], face.dir[2]);
        acc.colors.push(face.shade * 0.94, face.shade * 0.94, face.shade * 0.94);
      }
      acc.uvs.push(u0, v0, fu1, v0, fu1, fv1, u0, fv1);
      acc.indices.push(acc.vCount, acc.vCount + 1, acc.vCount + 2, acc.vCount, acc.vCount + 2, acc.vCount + 3);
      acc.vCount += 4;
    }
  };

  for (const c of cells) {
    const tr = getBlockTrait(c.blockId);
    const tileId = tr?.wytexTileId ?? 0;
    const bx = c.lx * VOXEL_SIZE - VOXEL_SIZE * 0.5;
    const by = c.ly * VOXEL_SIZE - VOXEL_SIZE * 0.5;
    const bz = c.lz * VOXEL_SIZE - VOXEL_SIZE * 0.5;
    if (tr?.isStair) {
      const half = VOXEL_SIZE * 0.5;
      emitCellBox(bx, by, bz, VOXEL_SIZE, half, VOXEL_SIZE, tileId);
      emitCellBox(bx, by + half, bz, VOXEL_SIZE, half, half, tileId);
    } else {
      emitCellBox(bx, by, bz, VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE, tileId, [c.lx, c.ly, c.lz]);
    }
  }

  return finishAccum(acc, false);
}

/**
 * 5-Tier Progressive LOD Specification:
 * - Tier 0: 3/4 detail (close low-LOD, 3/4 shadow quality)
 * - Tier 1: 1/2 detail (mid-near LOD, 1/2 shadow quality)
 * - Tier 2: 1/3 detail (mid LOD, 1/3 shadow quality)
 * - Tier 3: 1/4 detail (far LOD, 1/4 shadow quality)
 * - Tier 4: 1/8 detail (horizon LOD, NO shadow rendering!)
 */
export interface LodTierSpec {
  id: number;
  label: '3/4' | '1/2' | '1/3' | '1/4' | '1/6' | '1/8' | '1/12';
  detailFraction: number;
  strideVox: number;
  ringSpanVox: number;
  ySinkM: number;
  castShadow: boolean;
  receiveShadow: boolean;
  shadowQuality: number;
  treeStepVox: number;
}

/**
 * 7-Tier Progressive Smooth Horizon LOD:
 * Crisp near transition (stride 2 -> 4) seamlessly blending into sweeping interpolated mountain
 * ridges extending > 1,100 voxels (550m+) beyond loaded chunks!
 */
export const LOD_TIER_SPECS: readonly LodTierSpec[] = [
  { id: 0, label: '3/4', detailFraction: 0.75, strideVox: 2, ringSpanVox: 48, ySinkM: 0.06, castShadow: false, receiveShadow: true, shadowQuality: 0.5, treeStepVox: 10 },
  { id: 1, label: '1/2', detailFraction: 0.5, strideVox: 4, ringSpanVox: 72, ySinkM: 0.10, castShadow: false, receiveShadow: true, shadowQuality: 0.25, treeStepVox: 12 },
  { id: 2, label: '1/3', detailFraction: 1 / 3, strideVox: 6, ringSpanVox: 96, ySinkM: 0.16, castShadow: false, receiveShadow: false, shadowQuality: 0, treeStepVox: 16 },
  { id: 3, label: '1/4', detailFraction: 0.25, strideVox: 8, ringSpanVox: 128, ySinkM: 0.22, castShadow: false, receiveShadow: false, shadowQuality: 0, treeStepVox: 20 },
  { id: 4, label: '1/6', detailFraction: 0.18, strideVox: 12, ringSpanVox: 168, ySinkM: 0.30, castShadow: false, receiveShadow: false, shadowQuality: 0, treeStepVox: 26 },
  { id: 5, label: '1/8', detailFraction: 0.125, strideVox: 20, ringSpanVox: 240, ySinkM: 0.42, castShadow: false, receiveShadow: false, shadowQuality: 0, treeStepVox: 36 },
  { id: 6, label: '1/12', detailFraction: 0.083, strideVox: 32, ringSpanVox: 360, ySinkM: 0.56, castShadow: false, receiveShadow: false, shadowQuality: 0, treeStepVox: 52 },
];

export type LodTreeKind =
  | 'conifer'
  | 'lodgepole'
  | 'ponderosa'
  | 'pine'
  | 'blue_spruce'
  | 'cedar'
  | 'aspen'
  | 'birch'
  | 'cottonwood'
  | 'snag';

export interface LodTreeHint {
  kind: LodTreeKind;
  heightVox: number;
  crownR: number;
}

/**
 * Builds crisp merged voxel LOD Trees (all 8 real Wyoming species + deadwood snags with CORRECT .wytex tiles!)
 * AND multi-part LOD Structures (watchtowers with 4 stilts & glass cab, red barns with silos & corrals,
 * frontier towns with main street & distinct storefronts, octagonal grain silos, suburbs, trailer parks,
 * weed farms, campsites, bunkers, mines & ambulances!) across a given LOD ring.
 */
export function buildLodFoliageAndStructures(
  sampleHeightVy: (vx: number, vz: number) => number,
  sampleTreeHint: (vx: number, vz: number) => LodTreeHint | null,
  landmarks: ReadonlyArray<LodStructureHint>,
  centerVx: number,
  centerVz: number,
  innerRadiusVox: number,
  outerRadiusVox: number,
  treeStepVox: number,
  detailFraction: number,
  isColumnLoaded?: (cx: number, cz: number) => boolean,
  isLandmarkLoaded?: (lm: LodStructureHint) => boolean,
  includeInnerUnloaded = false,
): THREE.BufferGeometry | null {
  const acc = resetAccum(_scSolid);
  const uvTab = _lodPropUv;
  const isHorizon = detailFraction <= 0.125;

  // Subtly darken distant LOD trees and structures for grounded atmospheric separation
  const propLodShade = detailFraction <= 0.2 ? 0.82 : detailFraction < 0.45 ? 0.88 : 0.94;

  const emitBox = (
    cx: number,
    y0: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    tileId: number,
    r: number,
    g: number,
    b: number,
    skipBottom = true,
  ) => {
    const tOff = Math.max(0, Math.min(_lodTileCount - 1, tileId)) * 4;
    const u0 = uvTab[tOff];
    const u1 = uvTab[tOff + 1];
    const v0 = uvTab[tOff + 2];
    const v1 = uvTab[tOff + 3];
    const x0 = cx - sx * 0.5;
    const z0 = cz - sz * 0.5;
    for (let fIdx = 0; fIdx < 6; fIdx++) {
      if (skipBottom && fIdx === 1) continue; // skip underside on grounded LOD boxes for perf
      const face = FACES[fIdx];
      const sh = face.shade * propLodShade;
      for (let k = 0; k < 4; k++) {
        const corner = face.corners[k];
        acc.positions.push(x0 + corner[0] * sx, y0 + corner[1] * sy, z0 + corner[2] * sz);
        acc.normals.push(face.dir[0], face.dir[1], face.dir[2]);
        acc.colors.push(r * sh, g * sh, b * sh);
      }
      acc.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      acc.indices.push(acc.vCount, acc.vCount + 1, acc.vCount + 2, acc.vCount, acc.vCount + 2, acc.vCount + 3);
      acc.vCount += 4;
    }
  };

  // Pre-filter landmarks once for this LOD ring so the tree loop doesn't scan every landmark in the world
  let maxLmRadius = 0;
  for (const lm of landmarks) {
    if (lm.radiusVx > maxLmRadius) maxLmRadius = lm.radiusVx;
  }
  const step = Math.max(6, treeStepVox);
  const nearbySearchR = outerRadiusVox + maxLmRadius + step + 8;
  const nearbySearchRSq = nearbySearchR * nearbySearchR;
  const nearbyLandmarks: LodStructureHint[] = [];
  for (const lm of landmarks) {
    const ldx = lm.vx - centerVx;
    const ldz = lm.vz - centerVz;
    if (ldx * ldx + ldz * ldz <= nearbySearchRSq) {
      nearbyLandmarks.push(lm);
    }
  }

  // 1. LOD Trees across the ring (skipping already-loaded LOD0 chunk columns!)
  const alignedX = Math.floor(centerVx / step) * step;
  const alignedZ = Math.floor(centerVz / step) * step;
  const innerRadiusSq = innerRadiusVox * innerRadiusVox;
  const outerRadiusSq = outerRadiusVox * outerRadiusVox;
  for (let dz = -outerRadiusVox; dz < outerRadiusVox; dz += step) {
    const vz = alignedZ + dz;
    for (let dx = -outerRadiusVox; dx < outerRadiusVox; dx += step) {
      const distSq = dx * dx + dz * dz;
      if (distSq < innerRadiusSq || distSq >= outerRadiusSq) continue;
      const vx = alignedX + dx;
      const cx = Math.floor(vx / SUBCHUNK_SIZE);
      const cz = Math.floor(vz / SUBCHUNK_SIZE);
      if (isColumnLoaded && isColumnLoaded(cx, cz)) continue;

      const hint = sampleTreeHint(vx, vz);
      if (!hint) continue;
      // Avoid planting LOD trees right on top of a landmark site
      let onLandmark = false;
      for (const lm of nearbyLandmarks) {
        const ldx = vx - lm.vx;
        const ldz = vz - lm.vz;
        const clearR = lm.radiusVx + 6;
        if (ldx * ldx + ldz * ldz < clearR * clearR) {
          onLandmark = true;
          break;
        }
      }
      if (onLandmark) continue;

      const gy = sampleHeightVy(vx, vz);
      // Organic sub-cell jitter so distant forest canopies never look planted in a strict checkerboard grid
      const jHash = ((Math.imul(vx, 73856093) ^ Math.imul(vz, 19349663)) >>> 0);
      const jitterX = (((jHash & 255) / 255) - 0.5) * Math.min(2.2, step * 0.28);
      const jitterZ = ((((jHash >>> 8) & 255) / 255) - 0.5) * Math.min(2.2, step * 0.28);
      const toneVar = 0.88 + (((jHash >>> 16) & 255) / 255) * 0.22;

      const wx = (vx + 0.5) * VOXEL_SIZE + jitterX;
      // Anchor LOD tree trunks below smoothed coarse terrain elevation so slopes never show floating trunks
      const wy = (gy + 1) * VOXEL_SIZE - (detailFraction <= 0.25 ? 1.85 : 0.95);
      const wz = (vz + 0.5) * VOXEL_SIZE + jitterZ;
      const hM = hint.heightVox * VOXEL_SIZE;
      const rM = hint.crownR * VOXEL_SIZE * (detailFraction <= 0.2 ? 1.32 : 1.14);

      // EXACT named WYTEX_TILES — eliminates the chalk-white ASPEN_BARK (15) bug on distant conifers!
      let barkTile: number = WYTEX_TILES.LODGEPOLE_BARK;
      let leafTile: number = WYTEX_TILES.PINE_NEEDLES;
      let br = 0.84, bg = 0.78, bb = 0.70;
      let lr = 0.78, lg = 0.90, lb = 0.72;

      if (hint.kind === 'aspen') {
        barkTile = WYTEX_TILES.ASPEN_BARK;
        leafTile = WYTEX_TILES.ASPEN_LEAVES;
        br = 0.92; bg = 0.92; bb = 0.90;
        lr = 0.98; lg = 0.92; lb = 0.56;
      } else if (hint.kind === 'birch') {
        barkTile = WYTEX_TILES.SILVER_BIRCH_BARK;
        leafTile = WYTEX_TILES.ASPEN_LEAVES;
        br = 0.92; bg = 0.91; bb = 0.88;
        lr = 0.92; lg = 0.94; lb = 0.62;
      } else if (hint.kind === 'cottonwood') {
        barkTile = WYTEX_TILES.LODGEPOLE_BARK;
        leafTile = WYTEX_TILES.COTTONWOOD_LEAVES;
        lr = 0.78; lg = 0.88; lb = 0.66;
      } else if (hint.kind === 'pine' || hint.kind === 'ponderosa') {
        barkTile = WYTEX_TILES.LODGEPOLE_BARK;
        leafTile = WYTEX_TILES.PONDEROSA_NEEDLES;
        lr = 0.72; lg = 0.86; lb = 0.64;
      } else if (hint.kind === 'blue_spruce') {
        barkTile = WYTEX_TILES.LODGEPOLE_BARK;
        leafTile = WYTEX_TILES.BLUE_SPRUCE_NEEDLES;
        lr = 0.68; lg = 0.86; lb = 0.84;
      } else if (hint.kind === 'cedar') {
        barkTile = WYTEX_TILES.RED_CEDAR_BARK;
        leafTile = WYTEX_TILES.DOUGLAS_FIR_NEEDLES;
        br = 0.88; bg = 0.70; bb = 0.62;
        lr = 0.66; lg = 0.84; lb = 0.68;
      } else if (hint.kind === 'snag') {
        barkTile = WYTEX_TILES.LODGEPOLE_BARK;
        br = 0.58; bg = 0.54; bb = 0.48;
      } else {
        // 'conifer' / 'lodgepole'
        barkTile = WYTEX_TILES.LODGEPOLE_BARK;
        leafTile = WYTEX_TILES.PINE_NEEDLES;
        lr = 0.72; lg = 0.88; lb = 0.70;
      }

      lr *= toneVar;
      lg *= toneVar;
      lb *= toneVar;

      const isBroadleaf = hint.kind === 'aspen' || hint.kind === 'birch' || hint.kind === 'cottonwood';
      const isGiant = hint.kind === 'pine';
      const trunkW = Math.max(0.42, VOXEL_SIZE * (isGiant ? 1.55 : hint.kind === 'snag' ? 0.95 : 1.0));
      emitBox(wx, wy, wz, trunkW, hM * (hint.kind === 'snag' ? 0.88 : 0.62), trunkW, barkTile, br, bg, bb);

      if (hint.kind === 'snag') {
        // Stark deadwood branches silhouetted against sky/ridge
        emitBox(wx + trunkW * 0.9, wy + hM * 0.52, wz, trunkW * 1.4, trunkW * 0.35, trunkW * 0.35, barkTile, br, bg, bb);
        emitBox(wx - trunkW * 0.8, wy + hM * 0.68, wz + trunkW * 0.4, trunkW * 1.1, trunkW * 0.32, trunkW * 0.32, barkTile, br, bg, bb);
      } else if (isBroadleaf) {
        if (detailFraction >= 0.45) {
          emitBox(wx, wy + hM * 0.44, wz, rM * 2.0, hM * 0.34, rM * 2.0, leafTile, lr, lg, lb);
          emitBox(wx + rM * 0.25, wy + hM * 0.66, wz - rM * 0.2, rM * 1.5, hM * 0.26, rM * 1.45, leafTile, lr * 1.06, lg * 1.06, lb * 1.02);
          emitBox(wx - rM * 0.22, wy + hM * 0.78, wz + rM * 0.18, rM * 1.05, hM * 0.2, rM * 1.0, leafTile, lr * 1.1, lg * 1.08, lb * 1.04);
        } else {
          emitBox(wx, wy + hM * 0.45, wz, rM * 1.95, hM * 0.48, rM * 1.95, leafTile, lr, lg, lb);
        }
      } else if (detailFraction >= 0.45) {
        // 4-tier crisp tapered conifer silhouette (distinctive Rockies spruce/pine profile!)
        emitBox(wx, wy + hM * 0.26, wz, rM * 2.15, hM * 0.22, rM * 2.15, leafTile, lr * 0.9, lg * 0.92, lb * 0.9);
        emitBox(wx, wy + hM * 0.46, wz, rM * 1.72, hM * 0.22, rM * 1.72, leafTile, lr * 0.97, lg * 0.98, lb * 0.96);
        emitBox(wx, wy + hM * 0.66, wz, rM * 1.22, hM * 0.20, rM * 1.22, leafTile, lr * 1.03, lg * 1.04, lb * 1.02);
        emitBox(wx, wy + hM * 0.84, wz, rM * 0.66, hM * 0.18, rM * 0.66, leafTile, lr * 1.08, lg * 1.08, lb * 1.05);
      } else if (detailFraction >= 0.22) {
        // 3-tier medium LOD conifer
        emitBox(wx, wy + hM * 0.28, wz, rM * 2.05, hM * 0.28, rM * 2.05, leafTile, lr * 0.94, lg * 0.94, lb * 0.92);
        emitBox(wx, wy + hM * 0.54, wz, rM * 1.38, hM * 0.26, rM * 1.38, leafTile, lr * 1.02, lg * 1.02, lb * 1.0);
        emitBox(wx, wy + hM * 0.78, wz, rM * 0.72, hM * 0.22, rM * 0.72, leafTile, lr * 1.08, lg * 1.08, lb * 1.04);
      } else {
        // Fast 2-tier horizon conifer taper (zero boxy bricks on the ridge!)
        emitBox(wx, wy + hM * 0.28, wz, rM * 2.1, hM * 0.42, rM * 2.1, leafTile, lr * 0.96, lg * 0.96, lb * 0.94);
        emitBox(wx, wy + hM * 0.68, wz, rM * 1.15, hM * 0.34, rM * 1.15, leafTile, lr * 1.06, lg * 1.06, lb * 1.04);
      }
    }
  }

  // 2. Multi-Part LOD Structures / Distant Landmark Silhouettes (using exact WYTEX_TILES!)
  for (const lm of nearbyLandmarks) {
    const ldx = lm.vx - centerVx;
    const ldz = lm.vz - centerVz;
    const distSq = ldx * ldx + ldz * ldz;
    if (distSq >= outerRadiusSq) continue;
    if (distSq < innerRadiusSq) {
      if (!includeInnerUnloaded) continue;
      if (isLandmarkLoaded && isLandmarkLoaded(lm)) continue;
      if (!isLandmarkLoaded) {
        const cx = Math.floor(lm.vx / SUBCHUNK_SIZE);
        const cz = Math.floor(lm.vz / SUBCHUNK_SIZE);
        if (isColumnLoaded && isColumnLoaded(cx, cz)) continue;
      }
    } else {
      if (isLandmarkLoaded) {
        if (isLandmarkLoaded(lm)) continue;
      } else {
        const cx = Math.floor(lm.vx / SUBCHUNK_SIZE);
        const cz = Math.floor(lm.vz / SUBCHUNK_SIZE);
        if (isColumnLoaded && isColumnLoaded(cx, cz)) continue;
      }
    }

    const wx = lm.vx * VOXEL_SIZE;
    const wy = (lm.vy + 1) * VOXEL_SIZE - 0.15;
    const wz = lm.vz * VOXEL_SIZE;

    if (lm.kind === 'watchtower') {
      // 4 slender corner timber stilts + cross-bracing ring + catwalk + lookout cab + glass band + pitched slate roof!
      const sOff = 1.45;
      for (const sx of [-sOff, sOff]) {
        for (const sz of [-sOff, sOff]) {
          emitBox(wx + sx, wy, wz + sz, 0.52, 7.6, 0.52, WYTEX_TILES.TIMBER_POST, 0.78, 0.72, 0.64);
        }
      }
      emitBox(wx, wy + 2.6, wz, 3.4, 0.35, 3.4, WYTEX_TILES.PINE_LUMBER, 0.76, 0.68, 0.58, false);
      emitBox(wx, wy + 5.1, wz, 3.4, 0.35, 3.4, WYTEX_TILES.PINE_LUMBER, 0.76, 0.68, 0.58, false);
      emitBox(wx, wy + 7.2, wz, 4.7, 0.48, 4.7, WYTEX_TILES.PINE_LUMBER, 0.84, 0.76, 0.66, false);
      emitBox(wx, wy + 7.68, wz, 3.6, 0.8, 3.6, WYTEX_TILES.SHIPLAP, 0.88, 0.82, 0.74);
      emitBox(wx, wy + 8.48, wz, 3.45, 1.0, 3.45, WYTEX_TILES.GLASS_CLEAR, 0.68, 0.78, 0.86);
      emitBox(wx, wy + 9.48, wz, 3.6, 0.45, 3.6, WYTEX_TILES.SHIPLAP, 0.84, 0.78, 0.7);
      emitBox(wx, wy + 9.93, wz, 4.6, 0.85, 4.6, WYTEX_TILES.SLATE_ROOF, 0.72, 0.74, 0.76, false);
      emitBox(wx, wy + 10.78, wz, 2.8, 0.75, 2.8, WYTEX_TILES.SLATE_ROOF, 0.78, 0.8, 0.82, false);
    } else if (lm.kind === 'ranch_farm') {
      // Iconic Red Barn (real BARN_SIDING!) + corrugated tin gable roof + Farmhouse + backyard shed!
      emitBox(wx - 14.5, wy, wz - 2.5, 7.0, 3.8, 7.6, WYTEX_TILES.BARN_SIDING, 0.94, 0.88, 0.84);
      emitBox(wx - 14.5, wy + 3.8, wz - 2.5, 7.8, 1.1, 8.2, WYTEX_TILES.CORRUGATED_TIN, 0.78, 0.8, 0.82, false);
      emitBox(wx - 14.5, wy + 4.9, wz - 2.5, 5.2, 0.9, 8.2, WYTEX_TILES.CORRUGATED_TIN, 0.82, 0.84, 0.86, false);
      emitBox(wx - 14.5, wy + 5.8, wz - 2.5, 2.6, 0.6, 8.2, WYTEX_TILES.CORRUGATED_TIN, 0.86, 0.88, 0.9, false);
      // Ranch Timber Farmhouse + pitched cedar shingle roof + chimney
      emitBox(wx + 4.5, wy, wz - 1.0, 7.5, 3.4, 6.5, WYTEX_TILES.SHIPLAP, 0.9, 0.85, 0.76);
      emitBox(wx + 4.5, wy + 3.4, wz - 1.0, 8.2, 1.0, 7.2, WYTEX_TILES.SHINGLE_ROOF, 0.76, 0.7, 0.64, false);
      emitBox(wx + 4.5, wy + 4.4, wz - 1.0, 8.2, 0.9, 4.4, WYTEX_TILES.SHINGLE_ROOF, 0.82, 0.76, 0.7, false);
      emitBox(wx + 6.8, wy + 3.8, wz - 2.6, 1.0, 2.2, 1.0, WYTEX_TILES.BRICK_MASONRY, 0.84, 0.76, 0.7);
      // Backyard shed
      emitBox(wx + 11.5, wy, wz - 2.0, 3.2, 2.6, 3.2, WYTEX_TILES.PINE_LUMBER, 0.86, 0.8, 0.72);
    } else if (lm.kind === 'frontier_town') {
      // Expanded town silhouette: turning/dead-end asphalt road network, civic/commercial storefronts, houses & elevated Water Tower!
      emitBox(wx, wy, wz, 56.0, 0.24, 5.2, WYTEX_TILES.ASPHALT, 0.78, 0.78, 0.8);
      emitBox(wx - 4.0, wy, wz - 6.0, 5.0, 0.24, 42.0, WYTEX_TILES.ASPHALT, 0.76, 0.76, 0.78);
      emitBox(wx + 20.0, wy, wz + 12.0, 4.6, 0.24, 19.0, WYTEX_TILES.CRACKED_ASPHALT, 0.74, 0.74, 0.76);
      // Dead-end cul-de-sac turnaround bulb on east spur
      if (!isHorizon) {
        emitBox(wx + 20.0, wy, wz + 22.0, 10.0, 0.24, 8.5, WYTEX_TILES.CRACKED_ASPHALT, 0.74, 0.74, 0.76);
      }

      // Civic & Essential Storefront Block (Police Station, Medical Center, Grocery Store, Essentials)
      emitBox(wx - 15.0, wy, wz - 10.5, 11.0, 4.0, 7.6, WYTEX_TILES.BRICK_MASONRY, 0.86, 0.84, 0.82); // Police Station
      emitBox(wx - 15.0, wy + 4.0, wz - 10.5, 11.6, 0.8, 8.2, WYTEX_TILES.SLATE_ROOF, 0.72, 0.74, 0.78, false);
      emitBox(wx + 9.0, wy, wz - 10.8, 12.0, 4.2, 8.0, WYTEX_TILES.CONCRETE, 0.90, 0.90, 0.92); // Medical Center
      emitBox(wx + 9.0, wy + 4.2, wz - 10.8, 12.6, 0.8, 8.6, WYTEX_TILES.CORRUGATED_TIN, 0.76, 0.80, 0.84, false);
      emitBox(wx + 11.0, wy, wz + 9.5, 13.5, 3.8, 8.4, WYTEX_TILES.PINE_LUMBER, 0.90, 0.84, 0.74); // Grocery Store
      emitBox(wx + 11.0, wy + 3.8, wz + 9.5, 14.2, 1.0, 9.0, WYTEX_TILES.SLATE_ROOF, 0.74, 0.76, 0.80, false);
      emitBox(wx - 14.5, wy, wz + 9.8, 10.5, 3.6, 7.2, WYTEX_TILES.SHIPLAP, 0.86, 0.82, 0.76); // Essentials Store
      emitBox(wx - 14.5, wy + 3.6, wz + 9.8, 11.2, 1.0, 7.8, WYTEX_TILES.SHINGLE_ROOF, 0.78, 0.72, 0.66, false);

      if (!isHorizon) {
        // Secondary Diner / Motel / Garage / Residential outskirts
        emitBox(wx + 24.5, wy, wz - 9.2, 7.8, 3.2, 6.2, WYTEX_TILES.CINDERBLOCK, 0.84, 0.84, 0.84);
        emitBox(wx + 24.5, wy + 3.2, wz - 9.2, 8.4, 0.6, 6.8, WYTEX_TILES.CORRUGATED_TIN, 0.78, 0.80, 0.82, false);
        emitBox(wx - 25.5, wy, wz - 8.5, 6.4, 3.0, 5.4, WYTEX_TILES.SHIPLAP, 0.88, 0.84, 0.78);
        emitBox(wx - 25.5, wy + 3.0, wz - 8.5, 7.0, 1.1, 6.0, WYTEX_TILES.SLATE_ROOF, 0.74, 0.76, 0.78, false);
        emitBox(wx - 24.0, wy, wz + 11.0, 6.2, 3.0, 5.6, WYTEX_TILES.BRICK_MASONRY, 0.86, 0.80, 0.76);
        emitBox(wx - 24.0, wy + 3.0, wz + 11.0, 6.8, 1.1, 6.2, WYTEX_TILES.SHINGLE_ROOF, 0.76, 0.70, 0.64, false);
        emitBox(wx + 24.0, wy, wz + 12.0, 6.6, 3.0, 5.4, WYTEX_TILES.PINE_LUMBER, 0.88, 0.84, 0.78);
        emitBox(wx + 24.0, wy + 3.0, wz + 12.0, 7.2, 1.0, 6.0, WYTEX_TILES.SLATE_ROOF, 0.74, 0.76, 0.78, false);
      }

      // Iconic Elevated Town Water Tower silhouette (visible even on horizon tier!)
      const wtX = wx + 22.0;
      const wtZ = wz - 18.0;
      const wtTintR = 0.86;
      const wtTintG = 0.82;
      const wtTintB = 0.76;
      // 4 steel support legs + central riser pipe
      const legOff = 2.0;
      for (const [lx, lz] of [
        [-legOff, -legOff],
        [legOff, -legOff],
        [-legOff, legOff],
        [legOff, legOff],
      ]) {
        emitBox(wtX + lx, wy, wtZ + lz, 0.55, 8.8, 0.55, WYTEX_TILES.WATER_TOWER_STRUT, 0.72, 0.70, 0.68);
      }
      emitBox(wtX, wy, wtZ, 1.1, 9.2, 1.1, WYTEX_TILES.WATER_TOWER_PIPE, 0.78, 0.76, 0.74);
      // Catwalk deck + bowl + painted cylindrical tank + conical roof
      emitBox(wtX, wy + 8.6, wtZ, 6.4, 0.45, 6.4, WYTEX_TILES.WATER_TOWER_CATWALK, 0.74, 0.72, 0.70, false);
      emitBox(wtX, wy + 9.05, wtZ, 4.8, 1.2, 4.8, WYTEX_TILES.WATER_TOWER_RUST_PANEL, 0.84, 0.78, 0.72, false);
      emitBox(wtX, wy + 10.25, wtZ, 5.4, 3.6, 5.4, WYTEX_TILES.WATER_TOWER_TANK_PANEL, wtTintR, wtTintG, wtTintB);
      emitBox(wtX, wy + 13.85, wtZ, 6.2, 0.85, 6.2, WYTEX_TILES.WATER_TOWER_ROOF_PANEL, 0.72, 0.74, 0.76, false);
      emitBox(wtX, wy + 14.7, wtZ, 3.8, 1.0, 3.8, WYTEX_TILES.WATER_TOWER_ROOF_PANEL, 0.78, 0.80, 0.82, false);
      emitBox(wtX, wy + 15.7, wtZ, 1.4, 0.9, 1.4, WYTEX_TILES.WATER_TOWER_STRUT, 0.72, 0.74, 0.76, false);
    } else if (lm.kind === 'suburb') {
      // Asphalt avenue + 3 distinct houses with chimneys & roofs + shed
      emitBox(wx, wy, wz, 31.0, 0.25, 4.4, WYTEX_TILES.ASPHALT, 0.76, 0.76, 0.78);
      const houses: ReadonlyArray<[number, number, number, number]> = [
        [-10.0, -8.5, WYTEX_TILES.SHIPLAP, WYTEX_TILES.SLATE_ROOF],
        [7.0, -8.5, WYTEX_TILES.BRICK_MASONRY, WYTEX_TILES.SHINGLE_ROOF],
        [-10.0, 7.2, WYTEX_TILES.PINE_LUMBER, WYTEX_TILES.SLATE_ROOF],
      ];
      for (const [ox, oz, wallTile, roofTile] of houses) {
        emitBox(wx + ox, wy, wz + oz, 6.4, 3.1, 5.4, wallTile, 0.9, 0.88, 0.84);
        emitBox(wx + ox, wy + 3.1, wz + oz, 7.1, 1.0, 6.1, roofTile, 0.76, 0.74, 0.72, false);
        emitBox(wx + ox, wy + 4.1, wz + oz, 7.1, 0.85, 3.5, roofTile, 0.82, 0.8, 0.78, false);
        emitBox(wx + ox + 2.2, wy + 3.4, wz + oz - 1.5, 0.8, 2.0, 0.8, WYTEX_TILES.BRICK_MASONRY, 0.82, 0.74, 0.68);
      }
      emitBox(wx + 8.0, wy, wz + 7.5, 3.4, 2.5, 3.4, WYTEX_TILES.PINE_LUMBER, 0.84, 0.78, 0.72);
    } else if (lm.kind === 'grain_silo') {
      // Crossed galvanized cylinder approximation + conical dome cap + concrete pad
      emitBox(wx, wy, wz, 4.4, 8.6, 4.4, WYTEX_TILES.SILO_METAL, 0.88, 0.9, 0.92);
      emitBox(wx, wy, wz, 5.2, 8.6, 3.2, WYTEX_TILES.SILO_METAL, 0.86, 0.88, 0.9);
      emitBox(wx, wy, wz, 3.2, 8.6, 5.2, WYTEX_TILES.SILO_METAL, 0.86, 0.88, 0.9);
      emitBox(wx, wy + 8.6, wz, 4.8, 1.1, 4.8, WYTEX_TILES.CORRUGATED_TIN, 0.78, 0.8, 0.84, false);
      emitBox(wx, wy + 9.7, wz, 2.8, 1.0, 2.8, WYTEX_TILES.CORRUGATED_TIN, 0.84, 0.86, 0.88, false);
    } else if (lm.kind === 'trailer_park') {
      // Upgraded trailer park silhouette: turning road + dead-end spur, office/laundromat, 5–6 varied trailers & clear-lot trees
      emitBox(wx, wy, wz + 4.5, 28.0, 0.24, 3.2, WYTEX_TILES.CRACKED_ASPHALT, 0.76, 0.76, 0.78);
      emitBox(wx - 12.5, wy, wz, 3.2, 0.24, 12.0, WYTEX_TILES.CREEK_GRAVEL, 0.78, 0.76, 0.72);
      emitBox(wx - 2.0, wy, wz - 5.5, 24.0, 0.24, 3.0, WYTEX_TILES.CREEK_GRAVEL, 0.78, 0.76, 0.72);
      // Office / Laundromat
      emitBox(wx + 6.5, wy, wz + 9.5, 6.0, 2.8, 4.0, WYTEX_TILES.SHIPLAP, 0.90, 0.88, 0.82);
      emitBox(wx + 6.5, wy + 2.8, wz + 9.5, 6.6, 0.6, 4.6, WYTEX_TILES.CORRUGATED_TIN, 0.78, 0.80, 0.82, false);
      // Varied single-wide & double-wide trailers with metal roofs
      const trailers: ReadonlyArray<[number, number, number, number, number]> = [
        [-5.5, -11.2, 7.0, 4.5, WYTEX_TILES.TRAILER_SIDING],
        [6.0, -11.5, 6.5, 3.0, WYTEX_TILES.SHIPLAP],
        [-4.5, -0.5, 6.5, 3.0, WYTEX_TILES.TRAILER_SIDING],
        [5.5, -0.5, 7.0, 3.0, WYTEX_TILES.CINDERBLOCK],
        [-7.5, 10.0, 7.0, 4.0, WYTEX_TILES.SHIPLAP],
      ];
      for (const [ox, oz, sx, sz, tile] of trailers) {
        emitBox(wx + ox, wy, wz + oz, sx, 2.7, sz, tile, 0.88, 0.88, 0.86);
        emitBox(wx + ox, wy + 2.7, wz + oz, sx + 0.4, 0.45, sz + 0.4, WYTEX_TILES.CORRUGATED_TIN, 0.78, 0.80, 0.82, false);
      }
      // Clear-lot scattered LOD trees at park edges (outside road & trailer boxes)
      if (!isHorizon) {
        for (const [tx, tz, leafTile] of [
          [-16.5, -11.5, WYTEX_TILES.PONDEROSA_NEEDLES],
          [-16.5, 11.5, WYTEX_TILES.ASPEN_LEAVES],
          [16.5, 1.5, WYTEX_TILES.SPRUCE_NEEDLES],
          [16.5, -12.0, WYTEX_TILES.PONDEROSA_NEEDLES],
        ] as ReadonlyArray<[number, number, number]>) {
          emitBox(wx + tx, wy, wz + tz, 0.55, 2.8, 0.55, WYTEX_TILES.LODGEPOLE_BARK, 0.78, 0.72, 0.64);
          emitBox(wx + tx, wy + 2.5, wz + tz, 2.6, 2.2, 2.6, leafTile, 0.76, 0.86, 0.68);
          emitBox(wx + tx, wy + 4.5, wz + tz, 1.6, 1.4, 1.6, leafTile, 0.82, 0.90, 0.72);
        }
      }
    } else if (lm.kind === 'weed_farm') {
      // Green crop field patch + drying shed + split-rail perimeter hint
      emitBox(wx - 1.0, wy, wz, 6.8, 1.1, 6.4, WYTEX_TILES.PINE_NEEDLES, 0.78, 0.92, 0.62);
      emitBox(wx + 3.5, wy, wz - 2.0, 3.6, 2.8, 3.6, WYTEX_TILES.PINE_LUMBER, 0.84, 0.78, 0.7);
      emitBox(wx + 3.5, wy + 2.8, wz - 2.0, 4.2, 0.9, 4.2, WYTEX_TILES.SHINGLE_ROOF, 0.74, 0.68, 0.6, false);
    } else if (lm.kind === 'ranger_cabin') {
      emitBox(wx, wy, wz, 6.0, 2.9, 5.6, WYTEX_TILES.LODGEPOLE_BARK, 0.88, 0.82, 0.74);
      emitBox(wx, wy + 2.9, wz, 6.8, 1.0, 6.4, WYTEX_TILES.SHINGLE_ROOF, 0.76, 0.7, 0.62, false);
      emitBox(wx, wy + 3.9, wz, 4.2, 0.8, 6.4, WYTEX_TILES.SHINGLE_ROOF, 0.82, 0.76, 0.68, false);
      if (!isHorizon) {
        emitBox(wx + 1.8, wy + 3.2, wz - 1.4, 0.8, 1.8, 0.8, WYTEX_TILES.COBBLESTONE, 0.82, 0.8, 0.78);
      }
    } else if (lm.kind === 'campsite') {
      if (isHorizon) continue;
      emitBox(wx - 2.1, wy, wz - 1.8, 2.2, 1.35, 2.4, WYTEX_TILES.SANDBAG, 0.88, 0.84, 0.72);
      emitBox(wx, wy, wz, 0.7, 0.35, 0.7, WYTEX_TILES.CAMPFIRE, 1.0, 0.76, 0.42);
    } else if (lm.kind === 'raider_camp') {
      // Barricaded timber/sandbag perimeter + two canvas raider tents + lookout post + central campfire
      emitBox(wx - 3.6, wy, wz - 2.4, 2.8, 1.75, 2.6, WYTEX_TILES.SANDBAG, 0.78, 0.70, 0.58);
      emitBox(wx + 3.4, wy, wz - 2.0, 2.6, 1.65, 2.8, WYTEX_TILES.PINE_LUMBER, 0.74, 0.62, 0.52);
      emitBox(wx, wy, wz + 3.8, 6.2, 1.25, 0.75, WYTEX_TILES.TIMBER_POST, 0.68, 0.58, 0.46);
      emitBox(wx - 4.4, wy, wz + 2.2, 0.65, 3.6, 0.65, WYTEX_TILES.TIMBER_POST, 0.70, 0.60, 0.48);
      emitBox(wx - 4.4, wy + 3.6, wz + 2.2, 2.0, 0.4, 2.0, WYTEX_TILES.CORRUGATED_TIN, 0.68, 0.70, 0.72, false);
      if (!isHorizon) {
        emitBox(wx, wy, wz, 0.9, 0.42, 0.9, WYTEX_TILES.CAMPFIRE, 1.0, 0.72, 0.36);
      }
    } else if (lm.kind === 'prairie_chapel') {
      // Whitewashed timber nave + gable roof + iconic steeple bell tower
      emitBox(wx, wy, wz, 5.4, 3.6, 8.2, WYTEX_TILES.SHIPLAP, 0.90, 0.88, 0.84);
      emitBox(wx, wy + 3.6, wz, 6.0, 1.1, 8.8, WYTEX_TILES.SLATE_ROOF, 0.72, 0.74, 0.76, false);
      emitBox(wx, wy + 4.7, wz, 3.4, 0.9, 8.8, WYTEX_TILES.SLATE_ROOF, 0.78, 0.80, 0.82, false);
      emitBox(wx, wy, wz - 3.6, 2.4, 7.6, 2.4, WYTEX_TILES.SHIPLAP, 0.90, 0.88, 0.84);
      emitBox(wx, wy + 7.6, wz - 3.6, 1.8, 1.8, 1.8, WYTEX_TILES.SLATE_ROOF, 0.74, 0.76, 0.78, false);
    } else if (lm.kind === 'weather_station') {
      // Revamped weather station: gravel/concrete pad, pitched-roof monitoring house, tapered 4-leg lattice tower, catwalk, beacon & solar rack
      emitBox(wx, wy, wz, 12.2, 0.22, 10.2, WYTEX_TILES.CREEK_GRAVEL, 0.76, 0.76, 0.74);
      // Monitoring house (west side) with pitched metal roof
      emitBox(wx - 3.0, wy, wz - 1.0, 4.6, 3.1, 5.5, WYTEX_TILES.CINDERBLOCK, 0.82, 0.84, 0.86);
      emitBox(wx - 3.0, wy + 3.1, wz - 1.0, 5.1, 0.55, 6.0, WYTEX_TILES.CORRUGATED_TIN, 0.74, 0.76, 0.80, false);
      emitBox(wx - 3.0, wy + 3.65, wz - 1.0, 5.1, 0.45, 2.2, WYTEX_TILES.CORRUGATED_TIN, 0.80, 0.82, 0.86, false);
      // Tapered 4-leg lattice steel anemometer tower (northeast)
      const mtX = wx + 3.0;
      const mtZ = wz - 2.0;
      for (const [lx, lz] of [
        [-1.0, -1.0],
        [1.0, -1.0],
        [-1.0, 1.0],
        [1.0, 1.0],
      ]) {
        emitBox(mtX + lx, wy, mtZ + lz, 0.28, 4.0, 0.28, WYTEX_TILES.WATER_TOWER_STRUT, 0.76, 0.78, 0.80);
        emitBox(mtX + lx * 0.55, wy + 4.0, mtZ + lz * 0.55, 0.24, 3.0, 0.24, WYTEX_TILES.WATER_TOWER_STRUT, 0.78, 0.80, 0.82);
      }
      emitBox(mtX, wy + 6.0, mtZ, 2.5, 0.28, 2.5, WYTEX_TILES.WATER_TOWER_CATWALK, 0.78, 0.80, 0.82, false);
      emitBox(mtX, wy + 6.3, mtZ, 0.35, 2.8, 0.35, WYTEX_TILES.WATER_TOWER_STRUT, 0.82, 0.84, 0.86);
      emitBox(mtX, wy + 8.0, mtZ, 2.2, 0.22, 0.22, WYTEX_TILES.SILO_METAL, 0.84, 0.86, 0.88, false);
      emitBox(mtX, wy + 9.0, mtZ, 0.5, 0.45, 0.5, WYTEX_TILES.FLUORESCENT_LIGHT, 1.0, 0.78, 0.42, false);
      if (!isHorizon) {
        // Stevenson screen + tilted cobalt solar panel array
        emitBox(wx + 2.2, wy + 0.5, wz + 2.6, 1.0, 1.1, 0.8, WYTEX_TILES.SHIPLAP, 0.94, 0.94, 0.92);
        emitBox(wx + 4.2, wy + 0.55, wz + 2.2, 2.2, 0.28, 1.4, WYTEX_TILES.GLASS_CLEAR, 0.24, 0.38, 0.68, false);
      }
    } else if (lm.kind === 'outfitter_lodge') {
      emitBox(wx, wy, wz, 7.6, 3.6, 6.2, WYTEX_TILES.LODGEPOLE_BARK, 0.86, 0.78, 0.68);
      emitBox(wx, wy + 3.6, wz, 8.4, 1.1, 7.0, WYTEX_TILES.SHINGLE_ROOF, 0.74, 0.66, 0.58, false);
      emitBox(wx, wy + 4.7, wz, 4.8, 0.9, 7.0, WYTEX_TILES.SHINGLE_ROOF, 0.80, 0.72, 0.64, false);
      if (!isHorizon) {
        emitBox(wx - 2.4, wy + 3.6, wz - 2.0, 0.9, 2.4, 0.9, WYTEX_TILES.COBBLESTONE, 0.78, 0.78, 0.76);
      }
    } else if (lm.kind === 'weigh_station') {
      emitBox(wx, wy, wz, 10.5, 0.28, 4.8, WYTEX_TILES.ASPHALT, 0.74, 0.74, 0.76);
      emitBox(wx, wy, wz - 4.0, 5.2, 3.0, 3.6, WYTEX_TILES.CINDERBLOCK, 0.82, 0.84, 0.84);
      emitBox(wx, wy + 3.0, wz - 4.0, 5.8, 0.5, 4.2, WYTEX_TILES.CORRUGATED_TIN, 0.74, 0.76, 0.78, false);
    } else if (lm.kind === 'mine_adit') {
      emitBox(wx, wy, wz - 1.2, 4.4, 3.6, 3.6, WYTEX_TILES.LIMESTONE, 0.80, 0.78, 0.76);
      emitBox(wx, wy, wz + 0.8, 2.6, 2.7, 0.8, WYTEX_TILES.TIMBER_POST, 0.68, 0.58, 0.46);
    } else if (lm.kind === 'uranium_mine') {
      emitBox(wx, wy, wz - 1.0, 3.8, 3.8, 3.2, WYTEX_TILES.SANDSTONE, 0.9, 0.8, 0.72);
      emitBox(wx, wy, wz + 0.5, 2.4, 2.8, 0.6, WYTEX_TILES.TIMBER_POST, 0.72, 0.62, 0.52);
    } else if (lm.kind === 'vault_bunker') {
      emitBox(wx, wy, wz, 3.6, 2.4, 3.6, WYTEX_TILES.CONCRETE, 0.84, 0.85, 0.86);
      emitBox(wx, wy + 2.4, wz, 4.0, 0.5, 4.0, WYTEX_TILES.CORRUGATED_TIN, 0.76, 0.78, 0.8, false);
    } else if (lm.kind === 'ambulance' && !isHorizon) {
      emitBox(wx, wy, wz, 2.4, 2.2, 4.6, WYTEX_TILES.AMBULANCE_PANEL, 0.94, 0.94, 0.94);
    }
  }

  return finishAccum(acc, false);
}