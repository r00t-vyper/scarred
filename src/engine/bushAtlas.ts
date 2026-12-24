/**
 * Procedural 64×32 (4×2 = 8 tiles × 16×16) cutout pixel-art atlas for distinct Wyoming bushes & shrubs.
 * Exact power-of-two texture dimensions with crisp NearestFilter texels matching the .wytex art style.
 * Leaves WYTEX_TILE_COUNT (128) untouched while giving every shrub/bush its own rich texture & 3D size profile.
 */
import * as THREE from 'three';
import { BLOCK_IDS } from '../sim/catalog';

export const BUSH_ATLAS_COLS = 4;
export const BUSH_ATLAS_ROWS = 2;
export const BUSH_TILE_RES = 16;

export interface BushSpeciesSpec {
  tile: number;
  widthM: number;
  heightM: number;
  planes: 2 | 3;
  twoTier: boolean;
  swayTop: number;
  tintVar: number;
}

export const BUSH_SPECIES_MAP: Record<number, BushSpeciesSpec> = {
  [BLOCK_IDS.BIG_SAGEBRUSH]: { tile: 0, widthM: 0.60, heightM: 0.46, planes: 3, twoTier: false, swayTop: 0.62, tintVar: 0.14 },
  [BLOCK_IDS.SILVER_SAGEBRUSH]: { tile: 1, widthM: 0.56, heightM: 0.42, planes: 3, twoTier: false, swayTop: 0.68, tintVar: 0.12 },
  [BLOCK_IDS.RUBBER_RABBITBRUSH]: { tile: 2, widthM: 0.54, heightM: 0.62, planes: 3, twoTier: false, swayTop: 0.78, tintVar: 0.14 },
  [BLOCK_IDS.WESTERN_JUNIPER_SHRUB]: { tile: 3, widthM: 0.78, heightM: 0.38, planes: 3, twoTier: false, swayTop: 0.48, tintVar: 0.12 },
  [BLOCK_IDS.MOUNTAIN_MAHOGANY]: { tile: 4, widthM: 0.62, heightM: 0.88, planes: 3, twoTier: false, swayTop: 0.86, tintVar: 0.12 },
  [BLOCK_IDS.BERRY_BUSH_RIPE]: { tile: 5, widthM: 0.64, heightM: 0.56, planes: 3, twoTier: false, swayTop: 0.66, tintVar: 0.12 },
  [BLOCK_IDS.BERRY_BUSH_BARE]: { tile: 6, widthM: 0.54, heightM: 0.46, planes: 3, twoTier: false, swayTop: 0.60, tintVar: 0.14 },
  [BLOCK_IDS.HUCKLEBERRY_BUSH_RIPE]: { tile: 7, widthM: 0.58, heightM: 0.50, planes: 3, twoTier: false, swayTop: 0.68, tintVar: 0.12 },
};

export function getBushSpeciesSpec(blockId: number): BushSpeciesSpec | undefined {
  return BUSH_SPECIES_MAP[blockId];
}

function hashPx(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

type Rgb = [number, number, number];

function setPx(data: Uint8Array, atlasW: number, tile: number, tx: number, ty: number, rgb: Rgb, a = 255): void {
  const col = tile % BUSH_ATLAS_COLS;
  const row = Math.floor(tile / BUSH_ATLAS_COLS);
  const ax = col * BUSH_TILE_RES + tx;
  const ay = (BUSH_ATLAS_ROWS - 1 - row) * BUSH_TILE_RES + ty;
  const idx = (ay * atlasW + ax) * 4;
  data[idx] = rgb[0];
  data[idx + 1] = rgb[1];
  data[idx + 2] = rgb[2];
  data[idx + 3] = a;
}

function shade(rgb: Rgb, f: number): Rgb {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] * f))),
    Math.max(0, Math.min(255, Math.round(rgb[1] * f))),
    Math.max(0, Math.min(255, Math.round(rgb[2] * f))),
  ];
}

function paintOrganicShrub(
  data: Uint8Array,
  atlasW: number,
  tile: number,
  seed: number,
  wood: Rgb,
  leafDark: Rgb,
  leafMid: Rgb,
  leafLight: Rgb,
  accent?: Rgb,
  accentRate = 0,
  silhouette: 'round' | 'tall' | 'wide' | 'spiky' = 'round',
  berryRadius = false,
): void {
  const res = BUSH_TILE_RES;
  for (let y = 0; y < res; y++) {
    // y=0 bottom, y=15 top
    const ny = y / (res - 1);
    for (let x = 0; x < res; x++) {
      const nx = (x - 7.5) / 7.5;
      const r = hashPx(x, y, seed);
      const dist = Math.abs(nx);

      // Woody branching core rising from bottom center
      const mainStem = y <= 5 && dist < 0.16 + (1 - ny) * 0.12;
      const forkL = y >= 2 && y <= 9 && Math.abs(nx + (y - 2) * 0.085) < 0.10;
      const forkR = y >= 2 && y <= 8 && Math.abs(nx - (y - 2) * 0.080) < 0.10;
      if (mainStem || (y <= 6 && (forkL || forkR) && r > 0.25)) {
        setPx(data, atlasW, tile, x, y, shade(wood, 0.85 + r * 0.3));
        continue;
      }

      // Species-specific silhouette envelope
      let maxW = 0.92;
      let yMin = 0.08;
      let yMax = 0.96;
      if (silhouette === 'round') {
        maxW = Math.sin(Math.max(0, Math.min(1, (ny - 0.06) / 0.90)) * Math.PI) * 0.96;
        yMax = 0.94;
      } else if (silhouette === 'tall') {
        maxW = (0.34 + 0.62 * Math.sin(Math.max(0, Math.min(1, ny)) * Math.PI * 0.92));
        yMin = 0.04;
        yMax = 0.99;
      } else if (silhouette === 'wide') {
        maxW = Math.sin(Math.max(0, Math.min(1, (ny + 0.05) / 0.92)) * Math.PI) * 1.04;
        yMin = 0.02;
        yMax = 0.82;
      } else {
        // spiky / plumed shrub
        const plume = 0.18 * Math.sin(x * 1.9 + seed);
        maxW = Math.max(0.2, (1.0 - Math.max(0, ny - 0.18) * 0.72) + plume);
        yMin = 0.06;
        yMax = 0.99;
      }

      if (ny < yMin || ny > yMax) continue;
      const edgeFade = dist - (maxW - 0.16);
      if (edgeFade > 0.16) continue;
      const fillProb = edgeFade > 0 ? 0.42 - edgeFade * 1.5 : 0.84 - (1 - ny) * 0.14;
      if (r > fillProb && !(forkL || forkR)) continue;

      // Berry / blossom / golden plume accent clusters
      if (accent && accentRate > 0 && ny > (silhouette === 'spiky' ? 0.56 : 0.24)) {
        const aRoll = hashPx(x + 11, y + 7, seed + 91);
        const clusterBonus =
          silhouette === 'spiky'
            ? (ny - 0.52) * 0.85
            : berryRadius
              ? ((x + y) & 1) * 0.06
              : 0;
        if (aRoll < accentRate + clusterBonus) {
          setPx(data, atlasW, tile, x, y, shade(accent, 0.86 + r * 0.28));
          continue;
        }
      }

      // Layered ambient lighting: darker deep inside, lighter sunlit leaf tips
      const sun = ny * 0.55 + (1 - dist) * 0.30 + r * 0.22;
      const base = sun > 0.78 ? leafLight : sun > 0.46 ? leafMid : leafDark;
      setPx(data, atlasW, tile, x, y, shade(base, 0.86 + r * 0.24));
    }
  }
}

export function createBushCutoutTexture(maxAnisotropy: number): THREE.DataTexture {
  const atlasW = BUSH_ATLAS_COLS * BUSH_TILE_RES;
  const atlasH = BUSH_ATLAS_ROWS * BUSH_TILE_RES;
  const data = new Uint8Array(atlasW * atlasH * 4);

  // 0: Big Sagebrush (classic dusty olive-grey mound)
  paintOrganicShrub(data, atlasW, 0, 101, [74, 59, 44], [52, 62, 46], [78, 92, 68], [108, 120, 92], undefined, 0, 'round');
  // 1: Silver Sagebrush (cool silvery blue-green feathery fronds)
  paintOrganicShrub(data, atlasW, 1, 202, [86, 78, 64], [72, 86, 78], [106, 124, 114], [142, 160, 148], undefined, 0, 'round');
  // 2: Rubber Rabbitbrush (golden autumn yellow plumes over sage stems)
  paintOrganicShrub(data, atlasW, 2, 303, [82, 66, 48], [58, 70, 48], [86, 102, 64], [120, 132, 74], [202, 164, 56], 0.14, 'spiky');
  // 3: Western Juniper Shrub (sprawling dark evergreen w/ dusty slate juniper berries)
  paintOrganicShrub(data, atlasW, 3, 404, [72, 52, 36], [28, 46, 36], [42, 68, 50], [64, 92, 68], [94, 118, 136], 0.10, 'wide', true);
  // 4: Mountain Mahogany (tall dense bronze-olive woody thicket w/ feathery seed plumes)
  paintOrganicShrub(data, atlasW, 4, 505, [76, 48, 32], [44, 54, 34], [68, 80, 48], [98, 106, 66], [166, 136, 94], 0.08, 'tall');
  // 5: Wild Chokecherry Bush (rich leafy bush w/ deep crimson-black berry clusters)
  paintOrganicShrub(data, atlasW, 5, 606, [66, 46, 34], [32, 56, 32], [50, 82, 42], [78, 112, 58], [156, 32, 44], 0.17, 'round', true);
  // 6: Harvested Bare Berry Bush (gnarled twigs & ragged dark leaves)
  paintOrganicShrub(data, atlasW, 6, 707, [68, 50, 36], [34, 52, 30], [50, 72, 42], [70, 94, 56], undefined, 0, 'round');
  // 7: Huckleberry Shrub (alpine emerald foliage w/ bright royal-purple huckleberries)
  paintOrganicShrub(data, atlasW, 7, 808, [64, 48, 36], [30, 58, 38], [46, 86, 52], [76, 118, 68], [92, 68, 178], 0.18, 'round', true);

  const tex = new THREE.DataTexture(data, atlasW, atlasH, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}
