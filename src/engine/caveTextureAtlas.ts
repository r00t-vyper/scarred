/**
 * Dedicated 128×32 (8×2 = 16 tiles × 16×16) procedural pixel-art atlas for realistic cave rock.
 * Grounded, desaturated geological palettes matching core .wytex stone tiles (no neon glow!).
 */
import * as THREE from 'three';

export const CAVE_ATLAS_COLS = 8;
export const CAVE_ATLAS_ROWS = 2;
export const CAVE_TILE_RES = 16;

export const CAVE_ATLAS_TILES = {
  CAVE_SLATE: 0,
  DEEP_BASALT: 1,
  CALCITE_BLOCK: 2,
  AMETHYST_CRYSTAL: 3, // Banded milky quartz/chert vein (realistic, muted)
  GLOW_LICHEN: 4,      // Subtle damp cave lichen/moss cutout (realistic dark olive-sage)
  CAVE_MOSS_BLOCK: 5,  // Damp mossy limestone/dolomite stone
  MAGMA_CRUST: 6,      // Dark iron-stained fractured basalt (no neon lava cartoon lines)
  SULFUR_CRYSTAL: 7,   // Muted ochre-tan limonite mineral crust
  CAVE_MUSHROOM_CAP: 8,// Weathered brownish-gray cave shelf stone
  MINE_TIMBER_BRACE: 9,// Aged dark pine mine shaft timber with rusted iron bands
} as const;

type Rgb = [number, number, number];

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function clampRgb(r: number, g: number, b: number): Rgb {
  return [
    Math.max(0, Math.min(255, Math.round(r))),
    Math.max(0, Math.min(255, Math.round(g))),
    Math.max(0, Math.min(255, Math.round(b))),
  ];
}

function shade(c: Rgb, f: number): Rgb {
  return clampRgb(c[0] * f, c[1] * f, c[2] * f);
}

function paintTile(
  data: Uint8Array,
  atlasW: number,
  tile: number,
  fn: (x: number, y: number) => [Rgb, number],
): void {
  const col = tile % CAVE_ATLAS_COLS;
  const row = Math.floor(tile / CAVE_ATLAS_COLS);
  for (let y = 0; y < CAVE_TILE_RES; y++) {
    for (let x = 0; x < CAVE_TILE_RES; x++) {
      const [rgb, a] = fn(x, y);
      const ax = col * CAVE_TILE_RES + x;
      const ay = (CAVE_ATLAS_ROWS - 1 - row) * CAVE_TILE_RES + y;
      const idx = (ay * atlasW + ax) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = a;
    }
  }
}

export function createCaveAtlasTexture(maxAnisotropy: number): THREE.DataTexture {
  const atlasW = CAVE_ATLAS_COLS * CAVE_TILE_RES;
  const atlasH = CAVE_ATLAS_ROWS * CAVE_TILE_RES;
  const data = new Uint8Array(atlasW * atlasH * 4);

  // 0: Cave Slate (layered dark cool-gray metamorphic rock with natural bedding planes)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.CAVE_SLATE, (x, y) => {
    const warp = Math.round(Math.sin(x * 0.42) * 0.9);
    const seam = ((y + warp) % 4 === 0) && hash2(x >> 1, y, 2001) > 0.28;
    const micro = hash2(x, y, 2002);
    const base: Rgb = seam ? [44, 46, 51] : micro > 0.72 ? [84, 86, 92] : [66, 68, 74];
    return [shade(base, 0.88 + micro * 0.22), 255];
  });

  // 1: Deep Basalt (dense volcanic charcoal stone with subtle angular fractures)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.DEEP_BASALT, (x, y) => {
    const colCrack = (x === 2 || x === 10) && hash2(x, y >> 2, 2101) > 0.42;
    const crossCrack = (y === 6 && x >= 2 && x <= 10) || (y === 12 && (x < 2 || x > 10));
    const n = hash2(x, y, 2102);
    if (colCrack || crossCrack) return [shade([34, 34, 37], 0.86 + n * 0.18), 255];
    const base: Rgb = n > 0.76 ? [68, 66, 68] : n < 0.2 ? [46, 45, 48] : [56, 55, 58];
    return [shade(base, 0.88 + n * 0.20), 255];
  });

  // 2: Calcite / Pale Limestone (warm weathered buff-gray karst bedding)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.CALCITE_BLOCK, (x, y) => {
    const band = ((y + Math.floor(Math.sin(x * 0.5) * 1.1)) % 5 + 5) % 5;
    const n = hash2(x, y, 2201);
    const base: Rgb = band === 0 ? [128, 122, 112] : band === 3 ? [164, 157, 144] : [148, 141, 128];
    return [shade(base, 0.90 + n * 0.18), 255];
  });

  // 3: Banded Quartz / Chert Vein (subtle off-white mineral streaks in gray host rock)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.AMETHYST_CRYSTAL, (x, y) => {
    const vein = Math.abs(Math.sin(x * 0.45 + y * 0.35)) < 0.22;
    const n = hash2(x, y, 2301);
    const base: Rgb = vein ? [178, 174, 166] : n > 0.65 ? [102, 99, 94] : [82, 80, 77];
    return [shade(base, 0.88 + n * 0.20), 255];
  });

  // 4: Damp Cave Moss / Lichen Patch (earthy muted olive-green mineral stain cutout)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.GLOW_LICHEN, (x, y) => {
    const cluster = hash2(x >> 1, y >> 1, 2402);
    const n = hash2(x, y, 2401);
    if (cluster < 0.45 || n < 0.35) return [[0, 0, 0], 0];
    const base: Rgb = n > 0.72 ? [92, 108, 72] : [64, 78, 54];
    return [shade(base, 0.85 + n * 0.24), 255];
  });

  // 5: Damp Mossy Cave Stone (gray dolomite stone with subdued olive moss patches)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.CAVE_MOSS_BLOCK, (x, y) => {
    const n = hash2(x, y, 2501);
    const patch = hash2(x >> 1, y >> 1, 2502);
    if (patch > 0.66 && n > 0.32) return [shade([72, 88, 60], 0.86 + n * 0.22), 255];
    const base: Rgb = n > 0.65 ? [96, 94, 88] : [76, 75, 72];
    return [shade(base, 0.86 + n * 0.22), 255];
  });

  // 6: Scorched Iron-Stained Basalt (rusty iron-oxide seams in dark volcanic stone)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.MAGMA_CRUST, (x, y) => {
    const seam = Math.abs(Math.sin(x * 0.5 + Math.cos(y * 0.45) * 1.2)) < 0.16;
    const n = hash2(x, y, 2601);
    if (seam) return [shade([108, 66, 46], 0.88 + n * 0.18), 255];
    return [shade([52, 48, 46], 0.86 + n * 0.22), 255];
  });

  // 7: Ochre Limonite Deposit (subtle rusty-tan sedimentary mineral bands)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.SULFUR_CRYSTAL, (x, y) => {
    const ridge = ((x + y) % 5 === 0) && hash2(x, y, 2702) > 0.35;
    const n = hash2(x, y, 2701);
    const base: Rgb = ridge ? [148, 122, 78] : n < 0.3 ? [94, 82, 62] : [122, 102, 72];
    return [shade(base, 0.88 + n * 0.20), 255];
  });

  // 8: Cave Shelf Stone (weathered brown-gray stratified shale)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.CAVE_MUSHROOM_CAP, (x, y) => {
    const strata = y % 3 === 0 ? 0.88 : 1.0;
    const n = hash2(x, y, 2801);
    const base: Rgb = n > 0.65 ? [104, 96, 86] : [82, 76, 68];
    return [shade(base, strata * (0.88 + n * 0.20)), 255];
  });

  // 9: Mine Timber Brace (weathered dark pine support post with rusted iron strap)
  paintTile(data, atlasW, CAVE_ATLAS_TILES.MINE_TIMBER_BRACE, (x, y) => {
    const ironBand = y === 2 || y === 13;
    const bolt = ironBand && (x === 3 || x === 12);
    const n = hash2(x, y, 2901);
    if (bolt) return [[122, 124, 128], 255];
    if (ironBand) return [shade([62, 56, 52], 0.86 + n * 0.22), 255];
    const grain = hash2(x, y >> 2, 2902) * 0.18;
    const base: Rgb = x === 0 || x === 15 ? [64, 46, 30] : [98, 72, 48];
    return [shade(base, 0.86 + grain + n * 0.12), 255];
  });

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
