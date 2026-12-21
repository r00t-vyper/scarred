/**
 * Highline Basin — Procedural 32 px/m Texture & 16×16 Pixel Icon Generator (Phase A)
 *
 * - Renders deterministic 16×16 texel canvases (16 px per 0.5m voxel = exact 32 px/m scale)
 *   with `THREE.NearestFilter` (no mip blurring) and proper RGBA cutout support.
 * - Renders crisp 16×16 pixelated SVG/PNG data-URL icons for every item in
 *   `EXPANSION_ITEM_REGISTRY` (works both in Browser Canvas and headless Node.js tests).
 * - Tracks allocated `THREE.CanvasTexture` objects for clean GPU disposal on unload/eviction.
 */

import * as THREE from 'three';
import {
  EXPANSION_BLOCK_REGISTRY,
  EXPANSION_ITEM_REGISTRY,
  PixelIconSpec,
  ProceduralTextureSpec,
} from '../sim/ironAshfallRegistry';

const TEX_RES_DEFAULT = 16; // 16px across 0.5m voxel face = 32 px/m
const ICON_RES = 32; // Matches src/sim/itemIcons.ts 32x32 crisp pixel-art sprite standard

const blockTextureCache = new Map<string, THREE.CanvasTexture>();
const itemTextureCache = new Map<string, THREE.CanvasTexture>();
const iconDataUrlCache = new Map<string, string>();

function hash2d(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, '0').slice(0, 6);
  const v = parseInt(full, 16);
  if (Number.isNaN(v)) return [128, 128, 128];
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function shiftRgb(rgb: [number, number, number], delta: number): [number, number, number] {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] + delta))),
    Math.max(0, Math.min(255, Math.round(rgb[1] + delta))),
    Math.max(0, Math.min(255, Math.round(rgb[2] + delta))),
  ];
}

function hexOf(rgb: [number, number, number]): string {
  return `#${rgb[0].toString(16).padStart(2, '0')}${rgb[1].toString(16).padStart(2, '0')}${rgb[2].toString(16).padStart(2, '0')}`;
}

export interface ProceduralPixelBuffer {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

/**
 * Pure CPU texel synthesizer usable by both Three.js CanvasTextures and headless Node tests.
 */
export function synthesizeBlockTexels(spec: ProceduralTextureSpec): ProceduralPixelBuffer {
  const res = spec.resolutionPx ?? TEX_RES_DEFAULT;
  const rgba = new Uint8ClampedArray(res * res * 4);
  const base = parseHexRgb(spec.baseHex);
  const accent = parseHexRgb(spec.accentHex);
  const detail = parseHexRgb(spec.detailHex);
  const emissive = spec.emissiveHex ? parseHexRgb(spec.emissiveHex) : null;

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const idx = (y * res + x) * 4;
      const n = hash2d(x, y, spec.seed);
      const jitter = (n - 0.5) * 20;
      let rgb: [number, number, number] = base;
      let alpha = 255;

      switch (spec.pattern) {
        case 'lattice_wood':
        case 'rebar_mesh':
        case 'scrap_scaffold': {
          const isBar = x === 0 || y === 0 || x === res - 1 || y === res - 1 || x === (res >> 1) || y === (res >> 1) || Math.abs(x - y) <= 0;
          if (spec.cutout && !isBar) {
            alpha = 0;
          } else {
            rgb = (x + y) % 3 === 0 ? accent : detail;
          }
          break;
        }
        case 'window_slats': {
          const slat = y % 4 === 0 || y % 4 === 1 || x === 0 || x === res - 1;
          if (spec.cutout && !slat) alpha = 0;
          else rgb = y % 4 === 0 ? accent : base;
          break;
        }
        case 'firing_slit': {
          const slit = y >= 6 && y <= 9 && x >= 3 && x <= res - 4;
          if (spec.cutout && slit) alpha = 0;
          else rgb = y % 4 === 0 || ((x + (y >> 2) * 4) % 8 === 0) ? accent : base;
          break;
        }
        case 'steel_grate': {
          const grid = x % 3 === 0 || y % 3 === 0 || x === 0 || y === 0 || x === res - 1 || y === res - 1;
          if (spec.cutout && !grid) alpha = 0;
          else rgb = (x + y) % 2 === 0 ? base : detail;
          break;
        }
        case 'spike_trap': {
          const col = x % 4;
          const stake = (col === 1 || col === 2) && y >= 4;
          const tip = col === 1 && y >= 2 && y < 4;
          if (spec.cutout && !stake && !tip && y < res - 2) alpha = 0;
          else rgb = tip ? detail : y >= res - 2 ? accent : base;
          break;
        }
        case 'barbed_wire': {
          const diag = Math.abs((x + y) % 6 - 2) === 0 || Math.abs((x - y + 32) % 6 - 2) === 0;
          const barb = n > 0.88 && diag;
          if (spec.cutout && !diag) alpha = 0;
          else rgb = barb ? detail : accent;
          break;
        }
        case 'broken_glass': {
          const shard = y >= res - 5 && ((x + (y * 3)) % 3 !== 0 || n > 0.5);
          if (spec.cutout && !shard) alpha = 0;
          else rgb = n > 0.65 ? detail : base;
          break;
        }
        case 'tripwire_can': {
          const wire = y === res - 5;
          const canL = x >= 2 && x <= 4 && y >= res - 8 && y <= res - 4;
          const canR = x >= res - 5 && x <= res - 3 && y >= res - 8 && y <= res - 4;
          if (spec.cutout && !wire && !canL && !canR) alpha = 0;
          else rgb = wire ? detail : n > 0.5 ? base : accent;
          break;
        }
        case 'adobe_brick':
        case 'cinderblock':
        case 'brick_bond':
        case 'chimney_brick': {
          const row = y >> 2;
          const off = (row % 2) * 4;
          const mortar = y % 4 === 0 || (x + off) % 8 === 0;
          rgb = mortar ? detail : n > 0.7 ? accent : base;
          break;
        }
        case 'pine_plank':
        case 'stud_wall':
        case 'bench_timber': {
          const seam = y % 4 === 0 || (spec.pattern === 'stud_wall' && (x === 0 || x === res - 1 || x === (res >> 1)));
          const grain = Math.sin(x * 0.5 + rowHash(y, spec.seed)) * 0.5 + 0.5;
          rgb = seam ? accent : grain > 0.72 ? detail : base;
          break;
        }
        case 'log_palisade': {
          const seam = x % 4 === 0;
          rgb = seam ? accent : x % 4 === 2 ? detail : base;
          break;
        }
        case 'cedar_shingle': {
          const row = y >> 2;
          const off = (row % 2) * 2;
          const edge = y % 4 === 3 || (x + off) % 4 === 0;
          rgb = edge ? accent : n > 0.78 ? detail : base;
          break;
        }
        case 'corrugated_tin':
        case 'rain_gutter': {
          const rib = x % 4;
          rgb = rib === 0 ? accent : rib === 2 ? detail : base;
          break;
        }
        case 'riveted_plate':
        case 'welded_steel':
        case 'blast_door': {
          const border = x === 0 || y === 0 || x === res - 1 || y === res - 1;
          const rivet = (x === 2 || x === res - 3) && (y === 2 || y === res - 3 || y === (res >> 1));
          const stripe = spec.pattern === 'blast_door' && y >= 6 && y <= 9 && x >= 4 && x <= res - 5;
          rgb = border ? accent : rivet || stripe ? detail : base;
          break;
        }
        case 'composite_insul': {
          const band = y < 4 || y >= res - 4;
          rgb = band ? detail : (x % 4 === 0 ? accent : base);
          break;
        }
        case 'sandbag_wall': {
          const row = y >> 2;
          const off = (row % 2) * 4;
          const seam = y % 4 === 0 || (x + off) % 8 === 0;
          const weave = (x + y) % 2 === 0 ? 6 : -6;
          rgb = seam ? accent : shiftRgb(n > 0.75 ? detail : base, weave);
          break;
        }
        case 'cast_iron':
        case 'forge_stone': {
          const glow = emissive && x >= 5 && x <= res - 6 && y >= 7 && y <= res - 4;
          const seam = x === 0 || y === 0 || x === res - 1 || y === res - 1;
          rgb = glow ? emissive! : seam ? accent : n > 0.8 ? detail : base;
          break;
        }
        case 'bog_iron':
        case 'ore_vein':
        case 'sulfur_crust':
        case 'copper_conduit':
        case 'cracked_rebar': {
          const vein =
            spec.pattern === 'copper_conduit'
              ? y === 5 || y === 10 || x === 7
              : spec.pattern === 'cracked_rebar'
                ? Math.abs(x - y) === 1 || x === 4 && y > 6
                : n > 0.76;
          rgb = vein ? detail : n < 0.2 ? accent : base;
          break;
        }
        case 'disturbed_soil':
        case 'ash_crust':
        case 'salt_crust':
        case 'gypsum_band':
        case 'peat_mud':
        case 'packed_clay':
        case 'wattle_daub':
        case 'fieldstone':
        case 'limestone':
        case 'rebar_concrete':
        case 'plywood':
        case 'charred_bark':
        default: {
          rgb = n > 0.78 ? detail : n < 0.22 ? accent : base;
          break;
        }
      }

      const shaded = alpha === 0 ? rgb : shiftRgb(rgb, jitter);
      rgba[idx] = shaded[0];
      rgba[idx + 1] = shaded[1];
      rgba[idx + 2] = shaded[2];
      rgba[idx + 3] = alpha;
    }
  }

  return { width: res, height: res, rgba };
}

function rowHash(y: number, seed: number): number {
  return hash2d(y, seed, 17) * Math.PI * 2;
}

function makeCanvasTextureFromPixels(buf: ProceduralPixelBuffer): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = buf.width;
  canvas.height = buf.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(buf.width, buf.height);
    img.data.set(buf.rgba);
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Returns a cached 32 px/m `NearestFilter` `THREE.CanvasTexture` for any block in
 * `EXPANSION_BLOCK_REGISTRY`. Never returns null/missing textures.
 */
export function createExpansionBlockTexture(blockId: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = blockTextureCache.get(blockId);
  if (cached) return cached;
  const def = EXPANSION_BLOCK_REGISTRY[blockId];
  const fallbackSpec: ProceduralTextureSpec = {
    pattern: 'fieldstone',
    baseHex: '#737675',
    accentHex: '#464948',
    detailHex: '#9c9e99',
    seed: 999,
  };
  const buf = synthesizeBlockTexels(def?.textureSpec ?? fallbackSpec);
  const tex = makeCanvasTextureFromPixels(buf);
  blockTextureCache.set(blockId, tex);
  return tex;
}

/**
 * Returns a cached 32 px/m `NearestFilter` `THREE.CanvasTexture` for any expansion item
 * with a 3D mesh (weapons, armor, tools).
 */
export function createExpansionItemTexture(itemId: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = itemTextureCache.get(itemId);
  if (cached) return cached;
  const def = EXPANSION_ITEM_REGISTRY[itemId];
  const idLow = itemId.toLowerCase();
  const inferredPattern: ProceduralTextureSpec['pattern'] =
    def?.category === 'armor_clothing' || idLow.includes('cloth') || idLow.includes('hide') || idLow.includes('bag')
      ? 'sandbag_wall'
      : def?.category === 'food_water' || idLow.includes('wood') || idLow.includes('bow') || idLow.includes('spear') || idLow.includes('plank') || idLow.includes('stick')
        ? 'pine_plank'
        : idLow.includes('stone') || idLow.includes('flint') || idLow.includes('bone') || idLow.includes('rock')
          ? 'limestone'
          : 'cast_iron';
  const spec: ProceduralTextureSpec =
    def?.textureSpec ?? {
      pattern: inferredPattern,
      baseHex: def?.iconSpec.primaryHex ?? '#787e82',
      accentHex: '#25292d',
      detailHex: def?.iconSpec.secondaryHex ?? '#b3aba0',
      seed: hashString(itemId),
    };
  const buf = synthesizeBlockTexels(spec);
  const tex = makeCanvasTextureFromPixels(buf);
  itemTextureCache.set(itemId, tex);
  return tex;
}

function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Synthesizes a crisp 32×32 pixelated silhouette matching `src/sim/itemIcons.ts` resolution & style.
 * Un-collapses every `PixelIconShape` and layers deterministic per-item bespoke variations using `itemId`.
 */
function buildIconGrid(spec: PixelIconSpec, itemId = ''): Array<string | null> {
  const g: Array<string | null> = new Array(ICON_RES * ICON_RES).fill(null);
  const id = itemId.toLowerCase();
  const h = hashString(id || `${spec.shape}:${spec.primaryHex}:${spec.secondaryHex}`);
  const p = spec.primaryHex;
  const s = spec.secondaryHex;
  const pHi = spec.accentHex ?? hexOf(shiftRgb(parseHexRgb(p), 36));
  const pLo = hexOf(shiftRgb(parseHexRgb(p), -34));
  const sHi = hexOf(shiftRgb(parseHexRgb(s), 30));
  const a = pHi;

  const px = (x: number, y: number, c: string) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix >= 0 && ix < ICON_RES && iy >= 0 && iy < ICON_RES) {
      g[iy * ICON_RES + ix] = c;
    }
  };
  const rect = (x: number, y: number, w: number, hgt: number, c: string) => {
    for (let dy = 0; dy < Math.round(hgt); dy++) {
      for (let dx = 0; dx < Math.round(w); dx++) px(x + dx, y + dy, c);
    }
  };
  const line = (x0: number, y0: number, x1: number, y1: number, c: string, thick = 1) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
    for (let i = 0; i <= steps; i++) {
      const cx = x0 + ((x1 - x0) * i) / steps;
      const cy = y0 + ((y1 - y0) * i) / steps;
      if (thick <= 1) px(cx, cy, c);
      else rect(cx - (thick - 1) * 0.5, cy - (thick - 1) * 0.5, thick, thick, c);
    }
  };
  const circle = (cx: number, cy: number, r: number, c: string) => {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) px(x, y, c);
      }
    }
  };

  switch (spec.shape) {
    case 'stick':
      if (id.includes('match')) {
        line(7, 25, 22, 10, p, 2);
        line(10, 26, 24, 12, s, 2);
        circle(23, 9, 3, '#d9483b');
        circle(25, 11, 2, '#f0a830');
        px(23, 8, '#ffe0a3');
      } else {
        line(5, 25, 26, 6, p, 3);
        line(6, 24, 25, 7, pHi, 1);
        line(14, 16, 12, 10, s, 2); // twig fork
        px(12, 9, '#6ba353');
        px(13, 10, '#4f7a3c');
      }
      break;
    case 'log':
      rect(5, 11, 22, 10, p);
      rect(5, 11, 22, 2, pHi);
      rect(5, 19, 22, 2, pLo);
      circle(6, 16, 5, s);
      circle(6, 16, 3, pHi);
      px(6, 16, pLo);
      if (id.includes('pitch')) {
        rect(15, 13, 5, 3, '#e09d3d'); // amber resin drip
        rect(16, 16, 2, 4, '#f2c16b');
      } else if (id.includes('hardwood')) {
        rect(12, 11, 2, 10, pLo);
        rect(20, 11, 2, 10, pLo);
      }
      break;
    case 'stone':
      if (id.includes('flint_and_steel')) {
        circle(12, 19, 5, p);
        circle(11, 17, 2, pHi);
        rect(16, 9, 10, 4, s); // steel striker
        rect(22, 9, 4, 11, s);
        px(18, 17, '#ffd166');
        px(20, 15, '#ff9f43');
      } else if (id.includes('sharp') || id.includes('flint')) {
        line(8, 24, 21, 7, p, 5);
        line(11, 22, 23, 8, pHi, 2);
        line(16, 22, 24, 12, s, 2);
      } else {
        circle(16, 17, 8, p);
        circle(12, 15, 5, p);
        circle(20, 18, 5, pLo);
        circle(13, 13, 3, pHi);
        if (id.includes('limestone')) {
          rect(10, 17, 12, 2, sHi);
          rect(13, 21, 8, 1, sHi);
        }
      }
      break;
    case 'ore':
      rect(8, 10, 16, 13, pLo);
      circle(16, 16, 8, p);
      circle(12, 14, 4, pHi);
      if (id.includes('iron') || id.includes('bog')) {
        rect(11, 13, 4, 4, '#c77d4a');
        rect(18, 17, 4, 3, '#a85a32');
        px(12, 14, '#e6a877');
      } else if (id.includes('charcoal')) {
        rect(10, 14, 5, 3, '#3d4247');
        rect(17, 12, 4, 4, '#1b1e21');
        px(12, 15, '#687078');
      } else {
        rect(13, 12, 5, 5, s);
        px(14, 13, a);
      }
      break;
    case 'crystal':
      line(15, 25, 16, 6, p, 6);
      line(14, 23, 15, 7, pHi, 2);
      line(10, 24, 8, 13, s, 4);
      line(21, 24, 24, 14, pLo, 4);
      px(15, 7, '#ffffff');
      if (id.includes('saltpeter')) rect(11, 20, 10, 5, '#e8e4da');
      else if (id.includes('salt')) rect(12, 14, 8, 8, pHi);
      break;
    case 'ingot':
      rect(5, 15, 22, 9, p);
      rect(7, 11, 18, 4, pHi);
      rect(5, 21, 22, 3, pLo);
      line(9, 12, 21, 12, '#ffffff', 1);
      if (id.includes('scrap')) {
        rect(8, 17, 14, 2, s);
        rect(14, 14, 2, 6, '#3a2d24'); // rust seam
      } else if (id.includes('lead')) {
        rect(9, 17, 4, 3, sHi);
        rect(18, 17, 4, 3, sHi);
      }
      break;
    case 'wire':
      circle(16, 16, 9, p);
      circle(16, 16, 6, pLo);
      for (let yy = 11; yy < 21; yy++) {
        for (let xx = 11; xx < 21; xx++) {
          if ((xx - 16) ** 2 + (yy - 16) ** 2 <= 20) g[yy * ICON_RES + xx] = null;
        }
      }
      for (let i = 0; i < 3; i++) {
        rect(8 + i * 2, 12, 16 - i * 4, 2, p);
        rect(9 + i * 2, 18, 14 - i * 4, 2, s);
      }
      line(22, 12, 27, 6, pHi, 2);
      break;
    case 'rope':
      circle(16, 16, 9, p);
      circle(16, 16, 5, pLo);
      for (let yy = 12; yy < 20; yy++) for (let xx = 12; xx < 20; xx++) g[yy * ICON_RES + xx] = null;
      rect(7, 14, 4, 4, s);
      rect(21, 14, 4, 4, s);
      rect(14, 7, 4, 4, pHi);
      line(21, 21, 27, 26, p, 3);
      break;
    case 'spring':
      for (let y = 7; y <= 23; y += 4) {
        line(10, y, 22, y + 2, p, 2);
        line(11, y, 21, y + 1, pHi, 1);
      }
      rect(9, 6, 14, 2, s);
      rect(9, 24, 14, 2, s);
      break;
    case 'powder':
      rect(7, 19, 18, 7, p);
      rect(10, 15, 12, 5, p);
      rect(13, 12, 6, 3, pHi);
      rect(9, 22, 14, 3, pLo);
      px(11, 18, sHi);
      px(18, 20, sHi);
      px(15, 16, a);
      break;
    case 'fiber':
      line(7, 24, 24, 7, p, 2);
      line(10, 26, 26, 10, s, 2);
      line(6, 19, 19, 6, pHi, 2);
      rect(12, 13, 8, 5, sHi); // tied bundle band
      break;
    case 'hide':
      rect(7, 7, 18, 18, p);
      rect(5, 11, 22, 10, p);
      rect(9, 9, 14, 14, s);
      rect(11, 11, 10, 10, p);
      rect(14, 10, 4, 12, pHi);
      if (id.includes('rubber')) {
        line(8, 22, 22, 8, '#383e45', 2);
        line(11, 23, 24, 10, '#5a626b', 1);
      }
      break;
    case 'fat':
      circle(16, 17, 8, p);
      circle(13, 14, 4, pHi);
      rect(9, 21, 14, 4, s);
      px(12, 13, '#fff9e6');
      break;
    case 'bone':
      line(9, 23, 23, 9, p, 5);
      line(10, 22, 22, 10, pHi, 2);
      circle(8, 21, 3, pHi);
      circle(11, 24, 3, p);
      circle(21, 8, 3, pHi);
      circle(24, 11, 3, p);
      break;
    case 'tape':
      circle(16, 16, 10, p);
      for (let yy = 11; yy < 21; yy++) {
        for (let xx = 11; xx < 21; xx++) {
          if ((xx - 16) ** 2 + (yy - 16) ** 2 <= 25) g[yy * ICON_RES + xx] = null;
        }
      }
      circle(16, 16, 6, s);
      for (let yy = 13; yy < 19; yy++) {
        for (let xx = 13; xx < 19; xx++) {
          if ((xx - 16) ** 2 + (yy - 16) ** 2 <= 9) g[yy * ICON_RES + xx] = null;
        }
      }
      rect(16, 22, 11, 4, pHi); // loose tape tail
      break;
    case 'gear':
      circle(16, 16, 8, p);
      rect(14, 4, 4, 24, p);
      rect(4, 14, 24, 4, p);
      line(8, 8, 24, 24, p, 3);
      line(24, 8, 8, 24, p, 3);
      circle(16, 16, 5, s);
      for (let yy = 13; yy < 19; yy++) {
        for (let xx = 13; xx < 19; xx++) {
          if ((xx - 16) ** 2 + (yy - 16) ** 2 <= 9) g[yy * ICON_RES + xx] = null;
        }
      }
      px(12, 10, pHi);
      break;
    case 'nails':
      for (const nx of [9, 15, 21]) {
        rect(nx, 9, 3, 16, p);
        rect(nx - 2, 7, 7, 3, pHi);
        if (id.includes('bolt')) {
          rect(nx - 1, 14, 5, 2, s);
          rect(nx - 1, 18, 5, 2, s);
          rect(nx - 2, 20, 7, 4, sHi); // hex nut
        } else {
          px(nx + 1, 25, pLo);
        }
      }
      break;
    case 'circuit':
      rect(6, 7, 20, 18, p);
      rect(8, 9, 16, 14, s);
      rect(11, 12, 7, 7, '#1b1f24'); // IC chip
      line(8, 12, 11, 12, '#e6b868', 1);
      line(18, 14, 23, 14, '#e6b868', 1);
      line(14, 19, 14, 23, '#e6b868', 1);
      rect(20, 10, 3, 3, '#d9534f');
      rect(20, 17, 3, 3, '#74a86e');
      break;
    case 'ceramic':
      rect(6, 8, 20, 16, p);
      rect(8, 10, 16, 12, s);
      line(8, 20, 20, 8, pHi, 2);
      rect(6, 8, 20, 2, pHi);
      break;
    case 'rubber':
      rect(6, 12, 20, 10, p);
      rect(8, 10, 16, 4, pHi);
      for (let x = 8; x < 24; x += 4) rect(x, 12, 2, 10, s);
      break;
    case 'whetstone':
      rect(5, 13, 22, 9, p);
      rect(5, 11, 22, 3, pHi);
      rect(5, 19, 22, 3, s);
      line(9, 12, 21, 12, '#dce4ec', 1);
      break;
    case 'bottle':
      rect(13, 4, 6, 4, s);
      rect(12, 8, 8, 3, pLo);
      rect(9, 11, 14, 16, p);
      rect(11, 13, 3, 11, pHi);
      rect(9, 17, 14, 5, id.includes('water') ? '#dbeeff' : id.includes('alcohol') ? '#e8c4c4' : sHi);
      if (id.includes('marsh')) rect(11, 19, 10, 6, '#5c6b42');
      if (id.includes('empty')) {
        rect(11, 13, 10, 12, '#8faab8');
        line(12, 22, 20, 14, '#e6f5ff', 2);
      }
      break;
    case 'tea':
      rect(7, 13, 15, 12, p);
      rect(22, 15, 5, 8, s);
      for (let yy = 17; yy < 21; yy++) for (let xx = 22; xx < 25; xx++) g[yy * ICON_RES + xx] = null;
      rect(8, 12, 13, 3, '#6c9c4e');
      line(11, 9, 11, 5, '#dce4ec', 1);
      line(16, 8, 16, 4, '#dce4ec', 1);
      break;
    case 'can':
      rect(8, 8, 16, 17, p);
      rect(7, 6, 18, 3, '#b8c3cc');
      rect(7, 24, 18, 3, '#8c97a1');
      rect(8, 13, 16, 7, s);
      rect(11, 15, 10, 3, pHi);
      break;
    case 'salve':
      rect(7, 15, 18, 10, p);
      rect(6, 11, 20, 4, s);
      rect(10, 17, 12, 6, pHi);
      rect(14, 18, 4, 4, '#6aa84f');
      break;
    case 'filter':
      rect(7, 9, 18, 14, p);
      rect(6, 7, 20, 3, s);
      rect(6, 22, 20, 3, s);
      for (let x = 9; x <= 21; x += 4) rect(x, 10, 2, 12, pLo);
      rect(12, 13, 8, 5, '#d4a259');
      break;
    case 'fuel':
      rect(7, 8, 18, 19, p);
      rect(9, 11, 14, 13, pLo);
      rect(10, 4, 7, 4, s);
      rect(18, 5, 5, 3, pHi); // handle
      line(11, 13, 21, 22, pHi, 2);
      line(21, 13, 11, 22, pHi, 2);
      break;
    case 'oil_kit':
      rect(10, 12, 12, 14, p);
      rect(12, 7, 8, 5, s);
      rect(15, 3, 2, 4, '#b8c2cc'); // spout
      rect(12, 16, 8, 6, pHi);
      break;
    case 'bandage':
      rect(5, 11, 22, 10, p);
      rect(7, 12, 18, 2, pHi);
      rect(14, 12, 4, 8, '#c93c32');
      rect(12, 14, 8, 4, '#c93c32');
      if (id.includes('dirty')) {
        rect(7, 17, 5, 3, '#6e5c45');
        rect(20, 13, 4, 5, '#786248');
      }
      break;
    case 'poultice':
      circle(16, 17, 8, p);
      circle(13, 15, 4, '#79a85a');
      rect(10, 12, 12, 2, s);
      rect(13, 18, 6, 4, pHi);
      break;
    case 'splint':
      rect(10, 5, 4, 22, p);
      rect(18, 5, 4, 22, p);
      rect(7, 9, 18, 4, s);
      rect(7, 19, 18, 4, s);
      rect(10, 5, 1, 22, pHi);
      rect(18, 5, 1, 22, pHi);
      break;
    case 'suture':
      line(7, 23, 23, 7, '#dce4ec', 2);
      line(17, 7, 25, 13, '#b8c2cc', 2);
      line(8, 24, 16, 26, p, 2); // thread
      line(16, 26, 23, 20, s, 2);
      break;
    case 'lockpick':
      line(6, 24, 22, 8, p, 2);
      line(22, 8, 26, 10, pHi, 2);
      line(9, 25, 25, 15, s, 2); // tension wrench
      rect(24, 15, 3, 6, sHi);
      break;
    case 'pill':
      rect(6, 11, 10, 10, p);
      rect(16, 11, 10, 10, s);
      rect(8, 12, 16, 2, '#ffffff');
      if (id.includes('iodide')) {
        rect(11, 15, 10, 3, '#e6c84f');
      } else if (id.includes('charcoal')) {
        circle(16, 16, 6, '#2b3036');
        circle(14, 14, 2, '#5c646d');
      }
      break;
    case 'ration':
      rect(5, 8, 22, 16, p);
      rect(7, 10, 18, 12, s);
      rect(7, 13, 18, 4, pHi);
      rect(13, 11, 6, 8, '#3f523a');
      break;
    case 'injector':
      line(7, 25, 23, 9, p, 4);
      rect(11, 13, 9, 9, s);
      line(23, 9, 27, 5, '#dce4ec', 1); // needle
      line(5, 27, 8, 24, pHi, 3); // plunger
      break;
    case 'meat':
      if (id.includes('fish')) {
        circle(14, 16, 6, p);
        rect(14, 11, 8, 10, p);
        line(22, 16, 27, 11, s, 2);
        line(22, 16, 27, 21, s, 2);
        rect(10, 15, 10, 2, '#f0d8d8');
      } else if (id.includes('fowl')) {
        circle(18, 13, 6, p);
        circle(16, 11, 3, pHi);
        line(14, 17, 7, 24, '#e6dfd1', 3);
        circle(7, 24, 2, '#f2eee4');
      } else if (id.includes('rabbit')) {
        rect(9, 12, 14, 9, p);
        rect(11, 14, 10, 5, pHi);
        rect(9, 12, 14, 2, '#ebd8d8');
      } else if (id.includes('elk')) {
        rect(5, 10, 22, 12, p);
        rect(7, 12, 18, 8, pHi);
        rect(5, 10, 22, 2, '#f2e8dc');
        rect(11, 16, 10, 2, '#e8d8d0');
      } else {
        rect(6, 11, 20, 11, p);
        rect(8, 13, 16, 7, pHi);
        rect(6, 11, 20, 2, sHi);
        if (id.includes('seared')) {
          line(9, 13, 13, 20, '#362319', 2);
          line(15, 13, 19, 20, '#362319', 2);
          line(21, 13, 24, 19, '#362319', 2);
        } else if (id.includes('charred')) {
          rect(8, 12, 16, 9, '#241f1c');
          rect(10, 14, 12, 4, '#3d342f');
        }
      }
      break;
    case 'jerky':
      line(7, 22, 15, 8, p, 4);
      line(15, 24, 23, 10, s, 4);
      if (id.includes('salted')) {
        px(10, 18, '#f0ece4');
        px(13, 12, '#f0ece4');
        px(19, 16, '#f0ece4');
        px(21, 13, '#f0ece4');
      }
      break;
    case 'bread':
      circle(16, 16, 8, p);
      rect(6, 14, 20, 9, p);
      rect(8, 11, 16, 5, pHi);
      line(11, 13, 14, 17, s, 2);
      line(17, 13, 20, 17, s, 2);
      break;
    case 'soup':
      circle(16, 19, 9, s);
      rect(7, 14, 18, 5, s);
      rect(8, 14, 16, 4, p);
      rect(11, 15, 4, 2, '#d97836');
      rect(17, 15, 4, 2, '#6ca34f');
      line(12, 11, 12, 6, '#e6edf2', 1);
      line(18, 10, 18, 5, '#e6edf2', 1);
      break;
    case 'berries':
      line(16, 10, 16, 6, '#4f7a3c', 2);
      line(16, 10, 10, 15, '#4f7a3c', 2);
      line(16, 10, 22, 15, '#4f7a3c', 2);
      circle(10, 18, 4, p);
      circle(21, 18, 4, p);
      circle(16, 14, 4, s);
      px(9, 16, pHi);
      px(20, 16, pHi);
      px(15, 12, '#ffffff');
      break;
    case 'lantern':
      rect(11, 5, 10, 3, s);
      rect(9, 8, 14, 3, s);
      rect(9, 11, 14, 12, '#ffd166');
      rect(12, 13, 8, 8, '#fff0b3');
      rect(8, 23, 16, 4, p);
      line(9, 11, 9, 23, s, 2);
      line(23, 11, 23, 23, s, 2);
      break;
    case 'headlamp':
      rect(5, 12, 22, 8, s); // elastic strap
      rect(10, 10, 12, 12, p);
      circle(16, 16, 4, '#fff2b8');
      px(15, 14, '#ffffff');
      break;
    case 'geiger':
      rect(8, 6, 16, 20, p);
      rect(10, 8, 12, 8, '#a6bf98'); // meter face
      line(16, 15, 20, 10, '#c93c32', 1); // needle
      rect(11, 19, 10, 3, s);
      rect(11, 23, 3, 2, '#d9483b');
      break;
    case 'drill':
      rect(6, 10, 15, 7, p);
      rect(12, 17, 5, 10, s);
      rect(21, 12, 7, 3, '#c8d2dc'); // chuck + bit
      rect(8, 12, 6, 3, pHi);
      break;
    case 'crowbar':
      line(7, 25, 22, 10, p, 3);
      line(7, 25, 21, 11, pHi, 1);
      line(21, 10, 24, 6, s, 3);
      line(24, 6, 20, 5, '#dce4ec', 2);
      line(5, 27, 8, 24, '#b8c2cc', 2);
      break;
    case 'cutters':
      line(7, 25, 18, 14, p, 3);
      line(12, 27, 21, 16, p, 3);
      rect(16, 7, 8, 8, '#8d99a6');
      line(20, 7, 25, 10, '#dce4ec', 2);
      break;
    case 'wrench':
      line(8, 24, 21, 11, p, 4);
      line(9, 23, 20, 12, pHi, 1);
      circle(22, 10, 5, s);
      for (let yy = 6; yy < 11; yy++) for (let xx = 22; xx < 27; xx++) g[yy * ICON_RES + xx] = null;
      circle(8, 24, 3, sHi);
      break;
    case 'shovel':
      rect(5, 23, 5, 4, s);
      line(9, 23, 19, 13, s, 3);
      line(18, 12, 26, 6, p, 6);
      line(22, 10, 27, 5, pHi, 2);
      break;
    case 'compass':
      circle(16, 17, 10, s);
      circle(16, 17, 7, p);
      rect(14, 4, 4, 3, s);
      line(16, 17, 20, 12, '#d9483b', 2);
      line(16, 17, 12, 22, '#dce4ec', 2);
      circle(16, 17, 1, pHi);
      break;
    case 'binoculars':
      rect(6, 9, 8, 15, p);
      rect(18, 9, 8, 15, p);
      rect(14, 13, 4, 5, s);
      rect(7, 21, 6, 3, '#54a0c9');
      rect(19, 21, 6, 3, '#54a0c9');
      break;
    case 'respirator':
      rect(10, 9, 12, 14, p);
      rect(4, 15, 7, 9, s); // side canister L
      rect(21, 15, 7, 9, s); // side canister R
      rect(12, 12, 8, 4, '#5fa8cf'); // visor/seal
      rect(13, 19, 6, 3, '#2b3036');
      break;
    case 'undersuit':
      rect(12, 4, 8, 4, s);
      rect(8, 8, 16, 11, p);
      rect(4, 8, 4, 10, p);
      rect(24, 8, 4, 10, p);
      rect(8, 19, 6, 9, p);
      rect(18, 19, 6, 9, p);
      rect(15, 8, 2, 11, a);
      rect(8, 26, 6, 2, s);
      rect(18, 26, 6, 2, s);
      break;
    case 'shirt':
      rect(8, 7, 16, 18, p);
      rect(4, 7, 4, 11, p);
      rect(24, 7, 4, 11, p);
      rect(12, 6, 8, 3, s);
      rect(15, 9, 2, 16, sHi);
      break;
    case 'coat':
      rect(7, 6, 18, 22, p);
      rect(3, 7, 4, 14, pLo);
      rect(25, 7, 4, 14, pLo);
      rect(11, 5, 10, 4, s);
      rect(15, 9, 2, 18, a);
      if (id.includes('ghillie')) {
        for (let y = 8; y < 26; y += 4) rect(6 + (y % 3), y, 20, 2, sHi);
      } else if (id.includes('parka')) {
        rect(10, 5, 12, 3, '#ded6c8'); // fur hood trim
      }
      break;
    case 'vest':
      rect(8, 7, 16, 19, p);
      rect(11, 5, 4, 4, s);
      rect(17, 5, 4, 4, s);
      rect(10, 11, 12, 8, s);
      if (id.includes('plate') || id.includes('hardplate') || id.includes('ceramic')) {
        rect(11, 12, 10, 7, '#2f373f');
        rect(12, 13, 8, 5, pHi);
      } else if (id.includes('tire')) {
        rect(9, 10, 14, 3, '#26292c');
        rect(9, 15, 14, 3, '#26292c');
        rect(9, 20, 14, 3, '#26292c');
      } else if (id.includes('riot')) {
        rect(9, 10, 14, 2, '#b8c4cf');
        rect(10, 14, 12, 8, '#38434e');
      } else if (id.includes('brigandine')) {
        for (let y = 11; y <= 21; y += 4) for (let x = 10; x <= 20; x += 4) px(x, y, '#d4a259');
      } else {
        rect(9, 18, 5, 5, pLo);
        rect(18, 18, 5, 5, pLo);
      }
      break;
    case 'pants':
      rect(8, 6, 16, 7, p);
      rect(8, 13, 6, 14, p);
      rect(18, 13, 6, 14, p);
      rect(8, 6, 16, 2, s);
      if (id.includes('cargo')) {
        rect(7, 16, 3, 5, pHi);
        rect(22, 16, 3, 5, pHi);
      }
      break;
    case 'helmet':
      circle(16, 15, 9, p);
      rect(6, 15, 20, 8, p);
      if (id.includes('welding') || id.includes('motorcycle')) {
        rect(9, 13, 14, 6, '#1f2933');
        rect(10, 14, 12, 2, '#4ba3c7'); // visor glint
      } else if (id.includes('kettle')) {
        rect(4, 18, 24, 3, pHi); // wide brim
      } else if (id.includes('hard_hat')) {
        rect(14, 6, 4, 10, pHi);
        rect(5, 19, 22, 2, s);
      } else if (id.includes('highcut')) {
        rect(7, 13, 18, 3, s); // NVG rail strip
        rect(14, 9, 4, 4, '#2f353b');
      }
      break;
    case 'gloves':
      rect(9, 11, 12, 13, p);
      rect(6, 15, 4, 7, p);
      rect(9, 6, 3, 6, pHi);
      rect(13, 5, 3, 7, pHi);
      rect(17, 6, 3, 6, pHi);
      rect(21, 9, 3, 6, p);
      rect(9, 22, 12, 3, s);
      break;
    case 'boots':
      rect(9, 7, 9, 15, p);
      rect(9, 19, 15, 6, p);
      rect(8, 24, 17, 3, '#1f2326');
      rect(9, 7, 9, 3, s);
      if (id.includes('steel_toe')) rect(20, 19, 4, 5, '#b8c3cc');
      if (id.includes('rubber')) line(11, 11, 11, 20, pHi, 1);
      break;
    case 'pack':
      if (id.includes('bandolier')) {
        line(6, 25, 25, 6, p, 6);
        for (let i = 0; i < 5; i++) rect(8 + i * 3, 21 - i * 3, 3, 4, '#d4a259');
      } else {
        rect(7, 7, 18, 19, p);
        rect(11, 4, 10, 3, s);
        rect(9, 11, 14, 6, s);
        rect(10, 19, 12, 5, pLo);
        rect(15, 13, 2, 3, a);
        if (id.includes('frame')) rect(5, 6, 2, 21, '#8c96a0');
        if (id.includes('chest_rig')) rect(9, 19, 4, 5, '#d4a259');
      }
      break;
    case 'knife':
      if (id.includes('butcher')) {
        line(5, 25, 12, 18, s, 4);
        rect(11, 6, 15, 12, p);
        rect(11, 15, 15, 3, '#dce4ec');
        px(23, 8, '#1a1e22');
      } else if (id.includes('machete')) {
        line(5, 26, 11, 20, s, 3);
        line(11, 20, 26, 5, p, 5);
        line(13, 21, 27, 7, '#dce4ec', 2);
      } else if (id.includes('bone_shiv')) {
        line(6, 25, 13, 18, '#a69672', 4);
        line(13, 18, 25, 6, '#e8e0cf', 3);
        line(14, 17, 25, 7, '#f7f3eb', 1);
      } else if (id.includes('bottle_shank')) {
        line(6, 25, 13, 18, '#6e7378', 4);
        line(13, 18, 25, 6, '#5ea864', 4);
        line(14, 17, 25, 7, '#b5f0b8', 1);
      } else if (id.includes('pocket')) {
        line(8, 23, 18, 13, '#b83c32', 4);
        line(17, 13, 25, 6, '#cfd8e0', 2);
        px(11, 20, '#e6b868');
      } else if (id.includes('trench')) {
        line(6, 25, 12, 19, '#30363c', 4);
        rect(9, 16, 4, 8, '#b89448'); // knuckle guard
        line(13, 18, 26, 5, p, 3);
        line(14, 19, 26, 6, '#dce4ec', 1);
      } else {
        line(6, 25, 13, 18, s, 3);
        rect(12, 15, 3, 6, '#b89448');
        line(14, 17, 26, 6, p, 3);
        line(15, 18, 26, 7, '#dce4ec', 1);
      }
      break;
    case 'spear':
      if (id.includes('pitchfork')) {
        line(5, 27, 20, 12, s, 2);
        line(16, 8, 24, 4, p, 2);
        line(19, 11, 27, 7, p, 2);
        line(22, 14, 29, 11, p, 2);
        line(17, 9, 23, 15, pHi, 2);
      } else if (id.includes('halberd')) {
        line(5, 27, 25, 7, s, 3);
        rect(18, 5, 8, 7, p);
        line(23, 6, 28, 3, '#dce4ec', 2);
      } else {
        line(4, 27, 23, 8, s, 2);
        line(21, 10, 27, 4, p, 4);
        line(19, 9, 23, 13, '#b89448', 2); // boar cross-lug
        px(27, 4, '#dce4ec');
      }
      break;
    case 'club':
      if (id.includes('rebar')) {
        line(6, 26, 25, 7, p, 3);
        for (let i = 0; i < 6; i++) px(11 + i * 2, 21 - i * 2, pHi);
        line(6, 26, 11, 21, '#3b4248', 4);
      } else if (id.includes('nail')) {
        line(6, 26, 24, 8, p, 4);
        line(14, 18, 25, 7, pHi, 2);
        px(19, 9, '#dce4ec');
        px(22, 6, '#dce4ec');
        px(25, 11, '#dce4ec');
        px(21, 15, '#dce4ec');
      } else {
        line(6, 26, 23, 9, p, 4);
        circle(23, 9, 4, s);
        circle(22, 8, 2, pHi);
      }
      break;
    case 'axe':
      line(6, 26, 21, 11, s, 3);
      rect(17, 6, 8, 8, p);
      line(24, 6, 26, 14, '#dce4ec', 2);
      break;
    case 'hammer':
      line(6, 26, 22, 10, s, 3);
      if (id.includes('sledge')) {
        rect(17, 4, 11, 8, p);
        rect(17, 4, 11, 2, pHi);
      } else {
        rect(17, 6, 8, 6, p);
        line(16, 7, 13, 12, pHi, 2); // claw
      }
      break;
    case 'pickaxe':
      line(6, 26, 21, 11, s, 3);
      line(12, 7, 21, 9, p, 3);
      line(21, 9, 25, 18, p, 3);
      px(11, 7, '#dce4ec');
      px(25, 19, '#dce4ec');
      break;
    case 'pistol':
      line(8, 23, 12, 15, s, 4);
      rect(10, 11, 14, 4, p);
      rect(11, 11, 12, 1, pHi);
      if (id.includes('pipe')) {
        rect(22, 11, 5, 2, '#9ca6b0');
        rect(11, 15, 3, 2, '#d4a259'); // hose clamp
      } else {
        rect(11, 15, 9, 2, '#2d333a');
        px(14, 17, '#5a6570');
      }
      break;
    case 'revolver':
      line(7, 23, 11, 15, s, 4);
      rect(11, 11, 6, 5, p);
      rect(12, 12, 4, 3, pHi);
      rect(17, 11, 10, 3, p);
      px(10, 10, '#cfd8e0');
      break;
    case 'shotgun':
      line(4, 21, 13, 15, s, 4);
      rect(12, 13, 7, 4, p);
      rect(18, 13, 11, 2, pHi);
      rect(18, 15, 9, 2, id.includes('pipe') ? '#9ca6b0' : sHi);
      if (id.includes('pipe')) {
        rect(20, 13, 2, 4, '#d4a259'); // hose clamp
        rect(25, 13, 2, 4, '#d4a259');
      }
      break;
    case 'rifle':
      if (id.includes('musket')) {
        line(3, 21, 12, 15, s, 4);
        rect(11, 14, 18, 2, p);
        rect(14, 16, 13, 1, '#b89448'); // ramrod
        rect(11, 12, 3, 2, '#d4a259'); // flintlock cock
        rect(21, 13, 2, 3, '#d4a259'); // brass band
      } else if (id.includes('dmr')) {
        rect(4, 14, 6, 4, '#2d333a');
        rect(10, 13, 11, 3, p);
        line(15, 16, 16, 22, '#282f36', 3);
        rect(21, 13, 8, 2, pHi);
        rect(12, 9, 9, 3, '#23282e'); // long DMR scope
        px(11, 10, '#5ea3cc');
        px(21, 10, '#5ea3cc');
      } else {
        line(4, 21, 14, 15, s, 4);
        rect(12, 13, 16, 2, p);
        rect(14, 12, 6, 2, pHi);
        rect(13, 9, 8, 2, '#23282e'); // hunting scope
        px(16, 15, '#dce4ec'); // bolt knob
      }
      break;
    case 'smg':
      rect(5, 14, 5, 2, s);
      rect(10, 13, 11, 4, p);
      rect(11, 17, 3, 5, '#252b30');
      line(15, 17, 17, 24, '#3b444d', 3);
      rect(21, 13, 6, 2, pHi);
      break;
    case 'ammo': {
      // Unique distinct caliber silhouette + tip/hull color for every ammo item!
      const isShotgun = id.includes('12ga');
      const isMusket = id.includes('musket');
      const isBrassOnly = id.includes('brass_casings');
      const isSub = id.includes('subsonic');
      const isHp = id.includes('_hp');
      const isAp = id.includes('_ap');
      const isFlare = id.includes('flare');
      const isSlug = id.includes('slug');
      const is22 = id.includes('22lr');
      const is308 = id.includes('308');
      const is357 = id.includes('357');

      if (isMusket) {
        circle(12, 17, 5, p);
        circle(20, 14, 5, pHi);
        px(10, 15, '#dce4ec');
        px(18, 12, '#dce4ec');
      } else if (isShotgun) {
        const hull = isFlare ? '#e65c2e' : isSlug ? '#35689c' : '#a8322d';
        for (const ox of [8, 15, 22]) {
          rect(ox, 10, 5, 10, hull);
          rect(ox, 20, 5, 5, '#c9a354');
          rect(ox + 1, 11, 1, 8, hexOf(shiftRgb(parseHexRgb(hull), 40)));
        }
      } else if (isBrassOnly) {
        for (const ox of [8, 15, 22]) {
          rect(ox, 13, 4, 10, '#c9a354');
          rect(ox + 1, 13, 2, 2, '#2d2415'); // open empty mouth
          rect(ox, 22, 4, 1, '#9e7d3b');
        }
      } else {
        const bodyH = is22 ? 8 : is308 ? 14 : is357 ? 12 : 10;
        const tipCol = isAp ? '#24292e' : isHp ? '#d9483b' : isSub ? '#6b94ad' : is308 ? '#c97d3b' : '#b88f4c';
        const w = is22 ? 3 : 4;
        for (const ox of [8, 14, 20]) {
          const baseY = 25 - bodyH;
          rect(ox, baseY, w, bodyH, '#c9a354');
          rect(ox, baseY - 4, w, 4, tipCol);
          if (isAp) rect(ox, baseY - 5, w, 2, '#1f2326');
          if (isHp) px(ox + 1, baseY - 4, '#241818');
          if (isSub) rect(ox, baseY + bodyH - 3, w, 2, '#3d5e73');
          if (is308) rect(ox - 1, baseY + bodyH - 1, w + 2, 2, '#9e7d3b');
        }
      }
      break;
    }
    case 'suppressor':
      if (id.includes('recoil_comp')) {
        rect(7, 12, 18, 8, p);
        for (const sx of [10, 15, 20]) rect(sx, 12, 2, 8, '#1b1f24');
        rect(7, 12, 18, 2, pHi);
      } else if (id.includes('oil_can')) {
        rect(7, 10, 18, 12, p);
        for (const rx of [10, 14, 18, 22]) rect(rx, 10, 2, 12, s);
        rect(7, 10, 18, 2, pHi);
      } else {
        rect(6, 12, 20, 8, p);
        rect(6, 12, 20, 2, pHi);
        for (const kx of [9, 13, 17, 21]) rect(kx, 14, 1, 5, s);
      }
      break;
    case 'optic':
      if (id.includes('red_dot')) {
        rect(8, 17, 16, 4, p);
        rect(10, 10, 12, 7, s);
        rect(11, 11, 10, 5, '#2b4759');
        px(16, 13, '#ff3b30');
        px(16, 14, '#ff8a80');
      } else {
        rect(4, 12, 24, 8, p);
        rect(22, 10, 5, 12, s);
        rect(5, 11, 4, 10, s);
        rect(14, 8, 4, 4, pHi);
        rect(26, 12, 2, 8, '#4ba8d6');
      }
      break;
    case 'grip':
      rect(9, 8, 14, 4, s);
      rect(13, 12, 6, 13, p);
      rect(14, 14, 4, 9, pHi);
      break;
    case 'mag':
      rect(10, 6, 10, 16, p);
      rect(12, 18, 10, 8, s);
      rect(12, 8, 6, 3, '#c9a354');
      break;
  }

  // Crisp 1px dark silhouette outline matching src/sim/itemIcons.ts
  void h;
  const snap = g.slice();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let y = 0; y < ICON_RES; y++) {
    for (let x = 0; x < ICON_RES; x++) {
      if (snap[y * ICON_RES + x] !== null) continue;
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < ICON_RES && ny >= 0 && ny < ICON_RES && snap[ny * ICON_RES + nx] !== null) {
          g[y * ICON_RES + x] = '#111418';
          break;
        }
      }
    }
  }
  return g;
}

/**
 * Generates and caches a crisp 16×16 pixelated block-face data-URL icon for any expansion block ID.
 * Uses the real procedural texture synthesizer so every block has its own distinct surface texture.
 */
export function getExpansionBlockIconDataUrl(blockId: string): string {
  const cacheKey = `blk:${blockId}`;
  const cached = iconDataUrlCache.get(cacheKey);
  if (cached) return cached;

  const blk = EXPANSION_BLOCK_REGISTRY[blockId];
  const buf = synthesizeBlockTexels(
    blk?.textureSpec ?? {
      pattern: 'packed_clay',
      baseHex: '#7d807e',
      accentHex: '#5a5e5c',
      detailHex: '#3f4240',
      seed: 17,
      resolutionPx: ICON_RES,
    },
  );
  const w = buf.width;
  const h = buf.height;

  let url = '';
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(w, h);
        img.data.set(buf.rgba);
        ctx.putImageData(img, 0, 0);
        // Subtle top-left bevel highlight & bottom-right shadow so blocks read crisply in slots
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(0, 0, w, 1);
        ctx.fillRect(0, 0, 1, h);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(0, h - 1, w, 1);
        ctx.fillRect(w - 1, 0, 1, h);
        url = canvas.toDataURL('image/png');
      }
    } catch {
      url = '';
    }
  }

  if (!url) {
    const rects: string[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const a = buf.rgba[idx + 3];
        if (a < 16) continue;
        const col = hexOf([buf.rgba[idx], buf.rgba[idx + 1], buf.rgba[idx + 2]]);
        rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${col}" fill-opacity="${(a / 255).toFixed(2)}"/>`);
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  iconDataUrlCache.set(cacheKey, url);
  return url;
}

/**
 * Generates and caches a crisp 16×16 pixelated data-URL icon for any expansion item or block ID.
 * Uses PNG Canvas data URL in browser and crisp SVG data URI fallback in Node.js tests.
 */
export function getExpansionIconDataUrl(itemId: string): string {
  if (EXPANSION_BLOCK_REGISTRY[itemId]) {
    return getExpansionBlockIconDataUrl(itemId);
  }
  const cached = iconDataUrlCache.get(itemId);
  if (cached) return cached;

  const def = EXPANSION_ITEM_REGISTRY[itemId];
  const spec: PixelIconSpec = def?.iconSpec ?? {
    shape: 'stone',
    primaryHex: '#7d807e',
    secondaryHex: '#4f5250',
  };
  const pixels = buildIconGrid(spec, itemId);

  let url = '';
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = ICON_RES;
      canvas.height = ICON_RES;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        for (let y = 0; y < ICON_RES; y++) {
          for (let x = 0; x < ICON_RES; x++) {
            const col = pixels[y * ICON_RES + x];
            if (!col) continue;
            ctx.fillStyle = col;
            ctx.fillRect(x, y, 1, 1);
          }
        }
        url = canvas.toDataURL('image/png');
      }
    } catch {
      url = '';
    }
  }

  if (!url) {
    const rects: string[] = [];
    for (let y = 0; y < ICON_RES; y++) {
      let x = 0;
      while (x < ICON_RES) {
        const col = pixels[y * ICON_RES + x];
        if (!col) {
          x++;
          continue;
        }
        let w = 1;
        while (x + w < ICON_RES && pixels[y * ICON_RES + (x + w)] === col) w++;
        rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${col}"/>`);
        x += w;
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_RES}" height="${ICON_RES}" viewBox="0 0 ${ICON_RES} ${ICON_RES}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  iconDataUrlCache.set(itemId, url);
  return url;
}

/**
 * Cleanly disposes all cached GPU textures allocated by this module on world unload/eviction.
 */
export function disposeExpansionAssetCache(): void {
  for (const tex of blockTextureCache.values()) {
    tex.dispose();
  }
  blockTextureCache.clear();
  for (const tex of itemTextureCache.values()) {
    tex.dispose();
  }
  itemTextureCache.clear();
  iconDataUrlCache.clear();
}

export function getExpansionAssetCacheCounts(): {
  blockTextures: number;
  itemTextures: number;
  icons: number;
} {
  return {
    blockTextures: blockTextureCache.size,
    itemTextures: itemTextureCache.size,
    icons: iconDataUrlCache.size,
  };
}
