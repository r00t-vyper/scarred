/**
 * Shared Procedural PBR Texture & Material Library for SCARRED
 *
 * Generates cohesive 32×32 / 64×64 tactile frontier pixel-art PBR textures
 * (paired Albedo in SRGBColorSpace + Bump/Relief heightfield in NoColorSpace)
 * so furniture, workbenches, vehicles, kayaks, airdrops, and props read with
 * crisp physical relief, riveted steel specs, wood grain, fabric weave, and
 * authentic surface weathering while staying 100% zero-404 procedural.
 */

import * as THREE from 'three';

export type PbrSurfacePattern =
  | 'wood_plank'
  | 'wood_grain'
  | 'butcher_block'
  | 'brushed_steel'
  | 'riveted_steel'
  | 'painted_metal'
  | 'rust_drum'
  | 'brick_mortar'
  | 'stone_block'
  | 'canvas_weave'
  | 'quilt_fabric'
  | 'leather'
  | 'polyethylene'
  | 'foliage_bundle'
  | 'ember_coal';

export interface PbrMaterialSpec {
  baseHex: number;
  accentHex: number;
  pattern: PbrSurfacePattern;
  roughness?: number;
  metalness?: number;
  bumpScale?: number;
  size?: 32 | 64;
  seed?: number;
  anisotropy?: number;
  emissiveHex?: number;
  emissiveIntensity?: number;
}

function hash2D(x: number, y: number, seed: number): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function hexToRgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Generates paired Albedo (sRGB) and Bump (Linear) CanvasTextures for a procedural PBR material.
 */
export function makePbrMaterial(spec: PbrMaterialSpec): THREE.MeshStandardMaterial {
  const size = spec.size ?? 32;
  const seed = (spec.seed ?? spec.baseHex) | 0;
  const [br, bg, bb] = hexToRgb(spec.baseHex);
  const [ar, ag, ab] = hexToRgb(spec.accentHex);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  if (actx && bctx) {
    const aImg = actx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const aData = aImg.data;
    const bData = bImg.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = hash2D(x, y, seed);
        const n2 = hash2D(x >> 1, y >> 1, seed + 17);
        let mix = 0; // -0.25..1 toward accent
        let bump = 128; // 0..255 heightfield
        let shade = 0;

        switch (spec.pattern) {
          case 'wood_plank': {
            const plankH = size >= 64 ? 16 : 8;
            const py = y % plankH;
            const plankId = Math.floor(y / plankH);
            const plankShift = (hash2D(plankId, 3, seed) - 0.5) * 0.14;
            const seam = py === 0;
            const bevel = py === 1 ? 0.12 : py === plankH - 1 ? -0.14 : 0;
            const wave = Math.sin((x * 0.35 + plankId * 2.1 + n2 * 1.4)) * 0.5 + 0.5;
            const knotDist = Math.hypot((x - (plankId * 11 + 9) % size), (py - plankH * 0.5) * 1.9);
            const knot = knotDist < 2.3 ? 0.58 : 0;
            const nail = (x === 2 || x === size - 3) && (py === 2 || py === plankH - 2);
            mix = seam ? 0.82 : nail ? 0.92 : knot > 0 ? knot : (wave > 0.78 ? 0.22 : 0) + (n - 0.5) * 0.12;
            shade = seam ? -22 : nail ? -18 : bevel * 48 + plankShift * 36 + (n2 - 0.5) * 12;
            bump = seam ? 32 : nail ? 225 : bevel > 0 ? 158 : bevel < 0 ? 96 : 128 + (wave - 0.5) * 32 + (n - 0.5) * 16;
            break;
          }
          case 'wood_grain': {
            const ring = Math.sin(y * 0.65 + Math.sin(x * 0.19) * 2.2) * 0.5 + 0.5;
            const streak = ring > 0.72 ? 0.28 : ring < 0.22 ? 0.12 : 0;
            mix = streak + (n - 0.5) * 0.1;
            shade = (ring - 0.5) * 18 + (n2 - 0.5) * 10;
            bump = 128 + (ring - 0.5) * 42 + (n - 0.5) * 14;
            break;
          }
          case 'butcher_block': {
            const cellH = size >= 64 ? 8 : 4;
            const cellW = size >= 64 ? 16 : 8;
            const row = Math.floor(y / cellH);
            const sx = (x + (row % 2) * (cellW >> 1)) % size;
            const col = Math.floor(sx / cellW);
            const tone = (hash2D(col, row, seed) - 0.5) * 0.26;
            const seam = y % cellH === 0 || sx % cellW === 0;
            const cutMark = hash2D(x + y, row, seed + 99) > 0.965;
            mix = seam ? 0.55 : cutMark ? 0.35 : Math.max(0, tone);
            shade = seam ? -14 : tone * 45 + (n - 0.5) * 10;
            bump = seam ? 84 : cutMark ? 96 : 132 + (n - 0.5) * 14;
            break;
          }
          case 'brushed_steel': {
            const brush = (hash2D(0, y, seed) - 0.5) * 0.22 + (hash2D(x >> 2, y, seed + 5) - 0.5) * 0.12;
            const scratch = hash2D(x, y >> 1, seed + 31) > 0.97;
            mix = scratch ? -0.18 : Math.max(0, brush + 0.1);
            shade = scratch ? 24 : brush * 46 + (n - 0.5) * 8;
            bump = scratch ? 182 : 128 + brush * 54 + (n - 0.5) * 10;
            break;
          }
          case 'riveted_steel': {
            const border = x === 0 || y === 0 || x === size - 1 || y === size - 1;
            const innerFrame = x === 1 || y === 1 || x === size - 2 || y === size - 2;
            const midSeam = y === (size >> 1);
            const rivetCorner =
              ((x === 3 || x === size - 4 || x === (size >> 1)) && (y === 3 || y === size - 4));
            const rivetEdge =
              rivetCorner ||
              ((x === 3 || x === size - 4) && y === (size >> 1) - 3) ||
              ((x === 3 || x === size - 4) && y === (size >> 1) + 3);
            const streak = (hash2D(0, y, seed) - 0.5) * 0.14;
            const chip = n > 0.955;
            mix = border || midSeam ? 0.68 : rivetEdge ? 0.35 : chip ? 0.48 : streak + 0.08;
            shade = border || midSeam ? -22 : innerFrame ? 14 : rivetEdge ? 28 : streak * 32 + (n - 0.5) * 12;
            bump = border || midSeam ? 52 : innerFrame ? 156 : rivetEdge ? 236 : 128 + (n - 0.5) * 18;
            break;
          }
          case 'painted_metal': {
            const border = x === 0 || y === 0 || x === size - 1 || y === size - 1;
            const chip = n > 0.94 || (y > size - 5 && n > 0.78);
            const grime = (y / size) * 0.18;
            const scratch = hash2D(x + y * 3, y, seed + 12) > 0.98;
            mix = border ? 0.58 : chip ? 0.72 : scratch ? 0.4 : grime + (n - 0.5) * 0.08;
            shade = border ? -16 : scratch ? 16 : (n2 - 0.5) * 12 - grime * 16;
            bump = border ? 78 : chip ? 102 : scratch ? 168 : 128 + (n - 0.5) * 12;
            break;
          }
          case 'rust_drum': {
            const rib = y === Math.floor(size * 0.32) || y === Math.floor(size * 0.68);
            const ribShadow = y === Math.floor(size * 0.32) + 1 || y === Math.floor(size * 0.68) + 1;
            const drip = n2 > 0.72 && (y > size * 0.7 || y < 5);
            const rustPatch = n2 > 0.78 && n > 0.35;
            mix = ribShadow ? 0.65 : drip || rustPatch ? 0.78 : (n - 0.5) * 0.12;
            shade = rib ? 24 : ribShadow ? -20 : (n - 0.5) * 14;
            bump = rib ? 220 : ribShadow ? 82 : drip ? 104 : 128 + (n - 0.5) * 18;
            break;
          }
          case 'brick_mortar': {
            const rowH = size >= 64 ? 12 : 6;
            const brickW = size >= 64 ? 22 : 11;
            const row = Math.floor(y / rowH);
            const sx = (x + (row % 2) * (brickW >> 1)) % size;
            const col = Math.floor(sx / brickW);
            const mortar = y % rowH === 0 || sx % brickW === 0;
            const bTone = (hash2D(col, row, seed) - 0.5) * 0.25;
            mix = mortar ? 0.88 : Math.max(0, 0.1 + bTone);
            shade = mortar ? -6 : bTone * 38 + (n - 0.5) * 18;
            bump = mortar ? 46 : 156 + (n - 0.5) * 30;
            break;
          }
          case 'stone_block': {
            const pit = n < 0.14 ? 0.35 : 0;
            const fleck = n > 0.9 ? -0.15 : 0;
            const bevel = x === 0 || y === 0 ? 0.15 : x === size - 1 || y === size - 1 ? -0.2 : 0;
            mix = pit > 0 ? pit : (n2 - 0.5) * 0.22 + fleck;
            shade = bevel * 42 + (n2 - 0.5) * 20 + (n - 0.5) * 16;
            bump = pit > 0 ? 74 : 128 + (n2 - 0.5) * 52 + (n - 0.5) * 24;
            break;
          }
          case 'canvas_weave': {
            const warp = (x & 1) === 0 ? 0.12 : -0.06;
            const weft = (y & 1) === 0 ? 0.12 : -0.06;
            const stitch = (y === 2 || y === size - 3) && (x % 3 !== 0);
            const dirt = n2 > 0.78 ? 0.22 : 0;
            mix = stitch ? 0.78 : dirt + Math.max(0, warp + weft);
            shade = stitch ? -12 : (warp + weft) * 32 + (n - 0.5) * 12;
            bump = stitch ? 175 : 128 + (warp + weft) * 90 + (n - 0.5) * 10;
            break;
          }
          case 'quilt_fabric': {
            const diag = ((x + y) % 8 === 0) || (((x - y) + size * 2) % 8 === 0);
            const puff = Math.sin((x + y) * 0.785) * 0.5 + 0.5;
            mix = diag ? 0.62 : (n - 0.5) * 0.1;
            shade = diag ? -16 : (puff - 0.5) * 16 + (n - 0.5) * 8;
            bump = diag ? 64 : 138 + puff * 48;
            break;
          }
          case 'leather': {
            const cell = hash2D(x >> 1, y >> 1, seed + 7);
            const crease = cell > 0.85 || (x === 1 || x === size - 2);
            const stitch = (x === 2 || x === size - 3) && (y % 4 < 2);
            mix = stitch ? 0.75 : crease ? 0.36 : (n - 0.5) * 0.12;
            shade = stitch ? 20 : (cell - 0.5) * 20;
            bump = stitch ? 190 : crease ? 98 : 134 + (n - 0.5) * 22;
            break;
          }
          case 'polyethylene': {
            const scuff = hash2D(x + (y >> 1), y, seed + 22) > 0.94;
            const rib = y % 8 === 0;
            const salt = n > 0.92;
            mix = rib ? 0.24 : scuff ? 0.45 : salt ? -0.1 : (n - 0.5) * 0.1;
            shade = rib ? -10 : scuff ? 18 : (n2 - 0.5) * 14;
            bump = rib ? 168 : scuff ? 92 : 128 + (n - 0.5) * 16;
            break;
          }
          case 'foliage_bundle': {
            const stem = x % 4 === 1 && y < size * 0.4;
            const leaf = n > 0.42;
            mix = stem ? 0.72 : leaf ? 0.28 : -0.1;
            shade = (n2 - 0.5) * 28 + (n - 0.5) * 22;
            bump = stem ? 172 : leaf ? 152 : 98;
            break;
          }
          case 'ember_coal': {
            const glow = n2 > 0.58;
            const hot = n > 0.78 && glow;
            mix = hot ? 0.12 : glow ? 0.35 : 0.88;
            shade = hot ? 48 : glow ? 16 : -28;
            bump = glow ? 92 : 196;
            break;
          }
        }

        const ct = Math.max(-0.22, Math.min(1, mix));
        const r = ct >= 0 ? br * (1 - ct) + ar * ct + shade : br * (1 - ct * 0.5) + shade;
        const g = ct >= 0 ? bg * (1 - ct) + ag * ct + shade : bg * (1 - ct * 0.5) + shade;
        const b = ct >= 0 ? bb * (1 - ct) + ab * ct + shade : bb * (1 - ct * 0.5) + shade;

        const i = (y * size + x) * 4;
        aData[i] = clampByte(r);
        aData[i + 1] = clampByte(g);
        aData[i + 2] = clampByte(b);
        aData[i + 3] = 255;

        const bv = clampByte(bump);
        bData[i] = bv;
        bData[i + 1] = bv;
        bData[i + 2] = bv;
        bData[i + 3] = 255;
      }
    }
    actx.putImageData(aImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = spec.anisotropy ?? 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.magFilter = THREE.NearestFilter;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.generateMipmaps = true;
  bumpMap.anisotropy = spec.anisotropy ?? 4;

  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: spec.bumpScale ?? 0.018,
    roughness: spec.roughness ?? 0.78,
    metalness: spec.metalness ?? 0.08,
  });
  if (spec.emissiveHex !== undefined) {
    mat.emissive = new THREE.Color(spec.emissiveHex);
    mat.emissiveIntensity = spec.emissiveIntensity ?? 1.0;
  }
  return mat;
}

/**
 * Generates a crisp stenciled 2D CanvasTexture material (signs, medical crosses,
 * radiation trefoils, military crate stencils) with matching subtle bump relief.
 */
export function makeStenciledCanvasMat(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts?: {
    roughness?: number;
    metalness?: number;
    repeat?: boolean;
    bumpScale?: number;
    nearest?: boolean;
    doubleSide?: boolean;
  },
): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = !(opts?.nearest ?? true);
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (opts?.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (opts?.nearest ?? true) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  } else {
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.generateMipmaps = true;
  tex.anisotropy = 4;

  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: opts?.roughness ?? 0.62,
    metalness: opts?.metalness ?? 0.14,
    side: opts?.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

/**
 * Soft radial ambient-occlusion contact shadow disc texture used to ground
 * furniture, workbenches, airdrops, kayaks, and caches onto floors/terrain.
 */
export function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(6, 5, 4, 0.56)');
    grad.addColorStop(0.58, 'rgba(6, 5, 4, 0.28)');
    grad.addColorStop(1, 'rgba(6, 5, 4, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Safely disposes both map and bumpMap textures attached to a material created by this module.
 */
export function disposePbrMaterial(m: THREE.Material): void {
  const std = m as THREE.MeshStandardMaterial;
  if (std.map) std.map.dispose();
  if (std.bumpMap) std.bumpMap.dispose();
  if (std.roughnessMap) std.roughnessMap.dispose();
  m.dispose();
}
