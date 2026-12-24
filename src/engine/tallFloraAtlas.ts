/**
 * Procedural 128×32 (8 tiles × 16×32) cutout pixel-art atlas for continuous 1×2 tall vegetation.
 * Every tall plant is authored as ONE seamless vertical sprite (zero stacking of 1×1 tiles!)
 * with crisp NearestFilter texels matching the .wytex world pixel density (32 px/m).
 * Keeps WYTEX_TILE_COUNT (128) untouched.
 */
import * as THREE from 'three';
import { BLOCK_IDS } from '../sim/catalog';

export const TALL_FLORA_COLS = 8;
export const TALL_FLORA_TILE_W = 16;
export const TALL_FLORA_TILE_H = 32;

export const TALL_FLORA_TILES = {
  TALL_GRASS: 0,
  TALL_PRAIRIE_REED: 1,
  TALL_WILD_WHEAT: 2,
  TALL_WOODLAND_FERN: 3,
  TALL_YARROW: 4,
  TALL_SAGEBRUSH: 5,
  TALL_RABBITBRUSH: 6,
  TALL_MAHOGANY: 7,
} as const;

export interface TallFloraSpec {
  tile: number;
  widthM: number;
  heightM: number;
  planes: 2 | 3;
  swayTop: number;
  tintVar: number;
}

export const TALL_FLORA_MAP: Record<number, TallFloraSpec> = {
  [BLOCK_IDS.TALL_PRAIRIE_REED]: { tile: TALL_FLORA_TILES.TALL_PRAIRIE_REED, widthM: 0.48, heightM: 1.08, planes: 2, swayTop: 1.48, tintVar: 0.14 },
  [BLOCK_IDS.TALL_WILD_WHEAT]: { tile: TALL_FLORA_TILES.TALL_WILD_WHEAT, widthM: 0.50, heightM: 1.02, planes: 2, swayTop: 1.42, tintVar: 0.16 },
  [BLOCK_IDS.TALL_WOODLAND_FERN]: { tile: TALL_FLORA_TILES.TALL_WOODLAND_FERN, widthM: 0.62, heightM: 0.96, planes: 2, swayTop: 1.18, tintVar: 0.14 },
  [BLOCK_IDS.TALL_YARROW]: { tile: TALL_FLORA_TILES.TALL_YARROW, widthM: 0.54, heightM: 0.98, planes: 2, swayTop: 1.24, tintVar: 0.12 },
  [BLOCK_IDS.TALL_SAGEBRUSH]: { tile: TALL_FLORA_TILES.TALL_SAGEBRUSH, widthM: 0.68, heightM: 1.04, planes: 3, swayTop: 0.82, tintVar: 0.14 },
  [BLOCK_IDS.TALL_RABBITBRUSH]: { tile: TALL_FLORA_TILES.TALL_RABBITBRUSH, widthM: 0.66, heightM: 1.08, planes: 3, swayTop: 0.92, tintVar: 0.14 },
  [BLOCK_IDS.MOUNTAIN_MAHOGANY]: { tile: TALL_FLORA_TILES.TALL_MAHOGANY, widthM: 0.68, heightM: 1.02, planes: 3, swayTop: 0.88, tintVar: 0.14 },
};

/** Also register dynamic 1×2 tall vegetation variants by numeric blockId (registered in catalog.ts). */
export function registerTallFloraSpec(blockId: number, spec: TallFloraSpec): void {
  TALL_FLORA_MAP[blockId] = spec;
}

export function getTallFloraSpec(blockId: number): TallFloraSpec | undefined {
  return TALL_FLORA_MAP[blockId];
}

type Rgb = [number, number, number];

function hashPx(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function shade(rgb: Rgb, f: number): Rgb {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] * f))),
    Math.max(0, Math.min(255, Math.round(rgb[1] * f))),
    Math.max(0, Math.min(255, Math.round(rgb[2] * f))),
  ];
}

function setPx(data: Uint8Array, atlasW: number, tile: number, tx: number, ty: number, rgb: Rgb, a = 255): void {
  if (tx < 0 || tx >= TALL_FLORA_TILE_W || ty < 0 || ty >= TALL_FLORA_TILE_H) return;
  const ax = tile * TALL_FLORA_TILE_W + tx;
  // ty=0 bottom (roots), ty=31 top (tips) -> matches OpenGL bottom-up UV orientation directly
  const idx = (ty * atlasW + ax) * 4;
  data[idx] = rgb[0];
  data[idx + 1] = rgb[1];
  data[idx + 2] = rgb[2];
  data[idx + 3] = a;
}

function paintTallBlades(
  data: Uint8Array,
  atlasW: number,
  tile: number,
  seed: number,
  stalks: Array<{ bx: number; h: number; lean: number; curve: number; wBase: number; head?: 'none' | 'cattail' | 'wheat' }>,
  darkRgb: Rgb,
  midRgb: Rgb,
  tipRgb: Rgb,
  headRgb?: Rgb,
): void {
  for (const s of stalks) {
    for (let y = 0; y <= s.h && y < TALL_FLORA_TILE_H; y++) {
      const t = y / Math.max(1, s.h);
      const cx = s.bx + y * s.lean + t * t * s.curve;
      const w = s.wBase * (1 - t * 0.58);
      const xMin = Math.floor(cx - w);
      const xMax = Math.ceil(cx + w);
      for (let x = xMin; x <= xMax; x++) {
        if (Math.abs(x - cx) > w + 0.15) continue;
        const r = hashPx(x, y, seed);
        if (s.head === 'cattail' && t >= 0.72 && t <= 0.90 && headRgb) {
          const hw = 1.05;
          if (Math.abs(x - cx) <= hw) {
            setPx(data, atlasW, tile, x, y, shade(headRgb, 0.85 + r * 0.25));
            continue;
          }
        }
        if (s.head === 'wheat' && t >= 0.68 && headRgb) {
          const earOff = Math.sin(y * 2.1) * 0.65;
          const base = shade(headRgb, 0.88 + r * 0.24);
          setPx(data, atlasW, tile, Math.round(cx + earOff), y, base);
          if (t < 0.95 && r > 0.28) {
            setPx(data, atlasW, tile, Math.round(cx - earOff * 0.7), y, shade(headRgb, 0.78 + r * 0.22));
          }
          continue;
        }
        const col = t > 0.72 ? tipRgb : t > 0.30 ? midRgb : darkRgb;
        setPx(data, atlasW, tile, x, y, shade(col, 0.84 + r * 0.28));
      }
      // Extra plump width on cattail cylinder
      if (s.head === 'cattail' && t >= 0.73 && t <= 0.89 && headRgb) {
        const icx = Math.round(cx);
        for (let ox = -1; ox <= 1; ox++) {
          const r = hashPx(icx + ox, y, seed + 17);
          setPx(data, atlasW, tile, icx + ox, y, shade(headRgb, ox === -1 ? 0.78 : ox === 0 ? 1.05 : 0.88 + r * 0.14));
        }
      }
    }
  }
}

function paintTallFern(data: Uint8Array, atlasW: number, tile: number, seed: number): void {
  const dark: Rgb = [42, 72, 34];
  const mid: Rgb = [68, 108, 52];
  const tip: Rgb = [104, 148, 74];
  const stem: Rgb = [52, 66, 34];
  const fronds = [
    { bx: 7.5, h: 30, lean: -0.05, curve: -2.2 },
    { bx: 8.5, h: 28, lean: 0.06, curve: 2.6 },
    { bx: 6.5, h: 22, lean: -0.14, curve: -2.6 },
    { bx: 9.5, h: 21, lean: 0.14, curve: 2.5 },
  ];
  for (const f of fronds) {
    for (let y = 0; y <= f.h; y++) {
      const t = y / f.h;
      const cx = f.bx + y * f.lean + t * t * f.curve;
      const r = hashPx(Math.round(cx), y, seed);
      setPx(data, atlasW, tile, Math.round(cx), y, shade(stem, 0.85 + r * 0.25));
      if (y >= 4 && (y % 2 === 0 || y >= f.h - 4)) {
        const span = Math.round(Math.sin(t * Math.PI) * 4.4);
        for (let ox = -span; ox <= span; ox++) {
          if (ox === 0) continue;
          const dist = Math.abs(ox) / Math.max(1, span);
          const col = dist > 0.65 || t > 0.78 ? tip : t > 0.35 ? mid : dark;
          setPx(data, atlasW, tile, Math.round(cx) + ox, y + (Math.abs(ox) >= 3 ? 0 : 0), shade(col, 0.86 + hashPx(ox, y, seed + 5) * 0.24));
        }
      }
    }
  }
}

function paintTallYarrow(data: Uint8Array, atlasW: number, tile: number, seed: number): void {
  const leafDark: Rgb = [46, 76, 38];
  const leafMid: Rgb = [72, 112, 54];
  const bloomCream: Rgb = [238, 232, 206];
  const bloomGold: Rgb = [226, 198, 96];
  // Feathery basal leaves
  paintTallBlades(
    data,
    atlasW,
    tile,
    seed,
    [
      { bx: 4.5, h: 12, lean: -0.18, curve: -1.2, wBase: 0.9 },
      { bx: 7.5, h: 14, lean: 0.02, curve: 0.4, wBase: 1.0 },
      { bx: 10.5, h: 11, lean: 0.16, curve: 1.1, wBase: 0.9 },
    ],
    leafDark,
    leafMid,
    [96, 138, 70],
  );
  // Tall slender flower stems + wide flat umbel flower heads
  const stems = [
    { bx: 4.2, h: 25, lean: -0.05, r: 2.6 },
    { bx: 8.2, h: 29, lean: 0.02, r: 3.1 },
    { bx: 11.8, h: 22, lean: 0.06, r: 2.3 },
  ];
  for (const s of stems) {
    for (let y = 0; y <= s.h; y++) {
      const cx = s.bx + y * s.lean;
      setPx(data, atlasW, tile, Math.round(cx), y, shade(leafMid, 0.82 + hashPx(Math.round(cx), y, seed + 3) * 0.2));
      if (y % 5 === 2 && y < s.h - 4) {
        setPx(data, atlasW, tile, Math.round(cx) - 1, y, leafDark);
        setPx(data, atlasW, tile, Math.round(cx) + 1, y, leafMid);
      }
    }
    const hx = s.bx + s.h * s.lean;
    for (let dy = -1; dy <= 2; dy++) {
      const rowW = dy === 0 || dy === 1 ? s.r : s.r - 0.9;
      for (let ox = -Math.ceil(rowW); ox <= Math.ceil(rowW); ox++) {
        if (Math.abs(ox) > rowW) continue;
        const rr = hashPx(ox + 10, dy + 10, seed + Math.round(hx * 7));
        if (dy === -1 && rr > 0.65) continue;
        const isCenter = Math.abs(ox) <= 0.7 && dy === 1;
        setPx(data, atlasW, tile, Math.round(hx) + ox, s.h + dy, shade(isCenter ? bloomGold : bloomCream, 0.9 + rr * 0.16));
      }
    }
  }
}

function paintTallShrub(
  data: Uint8Array,
  atlasW: number,
  tile: number,
  seed: number,
  wood: Rgb,
  leafDark: Rgb,
  leafMid: Rgb,
  leafLight: Rgb,
  accent?: Rgb,
  accentStartY = 20,
  accentRate = 0.22,
): void {
  for (let y = 0; y < TALL_FLORA_TILE_H; y++) {
    const ny = y / (TALL_FLORA_TILE_H - 1);
    for (let x = 0; x < TALL_FLORA_TILE_W; x++) {
      const nx = (x - 7.5) / 7.5;
      const dist = Math.abs(nx);
      const r = hashPx(x, y, seed);
      // Tall continuous gnarled woody trunk & forks
      const trunk = y <= 14 && dist < 0.14 + (1 - ny) * 0.12;
      const forkL = y >= 5 && y <= 21 && Math.abs(nx + (y - 5) * 0.042) < 0.11;
      const forkR = y >= 7 && y <= 22 && Math.abs(nx - (y - 7) * 0.040) < 0.10;
      if (trunk || (y <= 15 && (forkL || forkR) && r > 0.22)) {
        setPx(data, atlasW, tile, x, y, shade(wood, 0.84 + r * 0.28));
        continue;
      }
      // Natural layered canopy rising smoothly from y=7 to y=31 with zero horizontal seam
      if (ny < 0.20 || ny > 0.98) continue;
      const wave = 0.12 * Math.sin(ny * 10.5 + seed * 0.3);
      const maxW = Math.sin(Math.max(0, Math.min(1, (ny - 0.14) / 0.86)) * Math.PI) * 0.94 + wave;
      const edgeFade = dist - (maxW - 0.14);
      if (edgeFade > 0.16) continue;
      const fillProb = edgeFade > 0 ? 0.44 - edgeFade * 1.4 : 0.88 - (1 - ny) * 0.10;
      if (r > fillProb && !(forkL || forkR)) continue;
      if (accent && y >= accentStartY) {
        const ar = hashPx(x + 9, y + 5, seed + 77);
        if (ar < accentRate + (ny - 0.6) * 0.55) {
          setPx(data, atlasW, tile, x, y, shade(accent, 0.88 + r * 0.22));
          continue;
        }
      }
      const sun = ny * 0.55 + (1 - dist) * 0.28 + r * 0.22;
      const base = sun > 0.78 ? leafLight : sun > 0.46 ? leafMid : leafDark;
      setPx(data, atlasW, tile, x, y, shade(base, 0.86 + r * 0.22));
    }
  }
}

export function createTallFloraTexture(maxAnisotropy: number): THREE.DataTexture {
  const atlasW = TALL_FLORA_COLS * TALL_FLORA_TILE_W;
  const atlasH = TALL_FLORA_TILE_H;
  const data = new Uint8Array(atlasW * atlasH * 4);

  // 0: Tall Grass (continuous 16x32 prairie blades)
  paintTallBlades(
    data, atlasW, TALL_FLORA_TILES.TALL_GRASS, 311,
    [
      { bx: 2.0, h: 24, lean: -0.05, curve: -1.4, wBase: 1.05 },
      { bx: 4.5, h: 30, lean: 0.04, curve: 1.8, wBase: 1.15 },
      { bx: 6.8, h: 26, lean: -0.03, curve: -1.0, wBase: 1.05 },
      { bx: 8.8, h: 31, lean: 0.04, curve: 2.1, wBase: 1.2 },
      { bx: 11.2, h: 28, lean: -0.04, curve: -1.3, wBase: 1.1 },
      { bx: 13.6, h: 22, lean: 0.06, curve: 1.5, wBase: 1.0 },
    ],
    [54, 78, 36], [84, 118, 52], [134, 162, 78],
  );

  // 1: Tall Prairie Reed with rich brown cattail heads
  paintTallBlades(
    data, atlasW, TALL_FLORA_TILES.TALL_PRAIRIE_REED, 419,
    [
      { bx: 2.8, h: 21, lean: -0.04, curve: -0.8, wBase: 0.85 },
      { bx: 5.4, h: 29, lean: -0.02, curve: -0.6, wBase: 0.85, head: 'cattail' },
      { bx: 8.2, h: 31, lean: 0.02, curve: 0.9, wBase: 0.9, head: 'cattail' },
      { bx: 10.9, h: 26, lean: 0.04, curve: 1.1, wBase: 0.85 },
      { bx: 13.1, h: 27, lean: 0.03, curve: 0.8, wBase: 0.82, head: 'cattail' },
    ],
    [56, 78, 42], [90, 116, 62], [132, 148, 86], [96, 56, 30],
  );

  // 2: Tall Wild Wheatgrass with drooping golden seedheads
  paintTallBlades(
    data, atlasW, TALL_FLORA_TILES.TALL_WILD_WHEAT, 521,
    [
      { bx: 2.4, h: 25, lean: -0.04, curve: -1.5, wBase: 0.8, head: 'wheat' },
      { bx: 5.3, h: 30, lean: -0.02, curve: 1.1, wBase: 0.85, head: 'wheat' },
      { bx: 8.0, h: 31, lean: 0.03, curve: 1.6, wBase: 0.9, head: 'wheat' },
      { bx: 10.7, h: 28, lean: 0.04, curve: -0.9, wBase: 0.85, head: 'wheat' },
      { bx: 13.4, h: 24, lean: 0.06, curve: 1.7, wBase: 0.8, head: 'wheat' },
    ],
    [104, 96, 48], [156, 140, 72], [198, 178, 96], [224, 194, 108],
  );

  // 3: Tall Woodland Fern
  paintTallFern(data, atlasW, TALL_FLORA_TILES.TALL_WOODLAND_FERN, 613);

  // 4: Tall Yarrow Wildflower
  paintTallYarrow(data, atlasW, TALL_FLORA_TILES.TALL_YARROW, 709);

  // 5: Tall Silver Sagebrush (continuous branching 1×2 arid shrub)
  paintTallShrub(data, atlasW, TALL_FLORA_TILES.TALL_SAGEBRUSH, 811, [82, 72, 58], [68, 82, 74], [102, 120, 110], [138, 158, 146]);

  // 6: Tall Rubber Rabbitbrush (continuous tall autumn golden-plumed shrub)
  paintTallShrub(data, atlasW, TALL_FLORA_TILES.TALL_RABBITBRUSH, 907, [76, 66, 52], [68, 80, 56], [96, 110, 74], [124, 138, 88], [222, 184, 56], 18, 0.34);

  // 7: Tall Mountain Mahogany (continuous woody tall shrub — replaces old 2-tier stacked bush!)
  paintTallShrub(data, atlasW, TALL_FLORA_TILES.TALL_MAHOGANY, 1013, [86, 56, 38], [52, 68, 42], [78, 98, 58], [116, 136, 78], [176, 128, 72], 21, 0.14);

  const tex = new THREE.DataTexture(data, atlasW, atlasH, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
