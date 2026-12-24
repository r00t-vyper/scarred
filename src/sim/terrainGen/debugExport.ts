/**
 * Stage 7: Standalone 2D Debug Map Exporter
 *
 * Generates inspectable RGBA byte buffers (and optional PPM ASCII text) without
 * booting the 3D engine:
 *  1. Heightmap (grayscale elevation)
 *  2. Biome ID & blend heatmap
 *  3. Slope / cliff exposure mask
 *  4. River & subterranean tunnel mask
 *  5. Vertical (X, Y) cross-section slice showing overhangs, cliffs, caves & tunnels
 */

import type { BiomeRegistry } from './biomes';
import { resolveBlendedBiomes } from './biomes';
import { evaluateDensity3D, evaluateRiverCarve } from './density';
import { sampleTectonicColumn } from './tectonics';
import type { WorldGenConfig } from './config';

export interface DebugImageRGBA {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

export interface DebugExportBundle {
  readonly heightmap: DebugImageRGBA;
  readonly biomeMap: DebugImageRGBA;
  readonly slopeMap: DebugImageRGBA;
  readonly riverMask: DebugImageRGBA;
  readonly crossSection: DebugImageRGBA;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [128, 128, 128];
  const n = parseInt(clean, 16);
  return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}

function setPx(img: Uint8Array, w: number, x: number, y: number, r: number, g: number, b: number, a = 255): void {
  const idx = (y * w + x) * 4;
  img[idx] = Math.max(0, Math.min(255, r | 0));
  img[idx + 1] = Math.max(0, Math.min(255, g | 0));
  img[idx + 2] = Math.max(0, Math.min(255, b | 0));
  img[idx + 3] = a;
}

/**
 * Exports all 5 diagnostic RGBA maps covering a `size × size` world region.
 */
export function exportDebugMaps(
  registry: BiomeRegistry,
  worldSeed: number,
  config: WorldGenConfig,
  originX = -256,
  originZ = -256,
  size = 128,
  step = 4,
): DebugExportBundle {
  const hm = new Uint8Array(size * size * 4);
  const bm = new Uint8Array(size * size * 4);
  const sm = new Uint8Array(size * size * 4);
  const rm = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  const sampleMacro = (x: number, z: number) => sampleTectonicColumn(x, z, worldSeed, config);

  for (let pz = 0; pz < size; pz++) {
    const wz = originZ + pz * step;
    for (let px = 0; px < size; px++) {
      const wx = originX + px * step;
      const sample = sampleMacro(wx, wz);
      const blend = resolveBlendedBiomes(registry, sample, worldSeed, config.blendRadiusVoxels, sampleMacro);
      const surfY = sample.macroHeight + blend.microOffset;
      heights[pz * size + px] = surfY;

      // 1. Heightmap
      const h01 = Math.max(0, Math.min(1, surfY / config.maxHeight));
      const hv = Math.round(h01 * 255);
      if (surfY < config.seaLevel) {
        setPx(hm, size, px, pz, Math.round(hv * 0.45), Math.round(hv * 0.72), Math.min(255, hv + 60));
      } else {
        setPx(hm, size, px, pz, hv, hv, hv);
      }

      // 2. Blended Biome Heatmap
      let br = 0, bg = 0, bb = 0;
      for (const bw of blend.weights) {
        const [cr, cg, cb] = parseHexRgb(bw.biome.debugColorHex);
        br += cr * bw.weight;
        bg += cg * bw.weight;
        bb += cb * bw.weight;
      }
      setPx(bm, size, px, pz, br, bg, bb);

      // 4. River & Subterranean Tunnel Mask
      const river = evaluateRiverCarve(sample, surfY, config);
      if (river.active) {
        if (river.isTunnel) {
          // Bright magenta-cyan marks subterranean mountain river tunnels
          setPx(rm, size, px, pz, 0, 235, 255);
        } else {
          const v = Math.round(110 + river.t * 145);
          setPx(rm, size, px, pz, 30, Math.round(v * 0.55), v);
        }
      } else {
        const bgL = Math.round(22 + h01 * 32);
        setPx(rm, size, px, pz, bgL, bgL, bgL);
      }
    }
  }

  // 3. Slope / Cliff Exposure Mask
  for (let pz = 0; pz < size; pz++) {
    for (let px = 0; px < size; px++) {
      const hC = heights[pz * size + px];
      const hL = heights[pz * size + Math.max(0, px - 1)];
      const hR = heights[pz * size + Math.min(size - 1, px + 1)];
      const hD = heights[Math.max(0, pz - 1) * size + px];
      const hU = heights[Math.min(size - 1, pz + 1) * size + px];
      const dx = (hR - hL) / (2 * step);
      const dz = (hU - hD) / (2 * step);
      const slope = Math.sqrt(dx * dx + dz * dz);
      const s01 = Math.max(0, Math.min(1, slope / 1.1));
      if (slope > 0.52) {
        setPx(sm, size, px, pz, 235, Math.round((1 - s01) * 140), 40);
      } else {
        const v = Math.round(hC / config.maxHeight * 90 + s01 * 165);
        setPx(sm, size, px, pz, v, v, v);
      }
    }
  }

  // 5. Vertical (X, Y) cross-section slice at mid-Z showing overhangs, caves & tunnels
  const sliceH = Math.min(128, config.maxHeight);
  const yStep = config.maxHeight / sliceH;
  const cs = new Uint8Array(size * sliceH * 4);
  const midZ = originZ + (size >> 1) * step;

  for (let px = 0; px < size; px++) {
    const wx = originX + px * step;
    const sample = sampleMacro(wx, midZ);
    const blend = resolveBlendedBiomes(registry, sample, worldSeed, config.blendRadiusVoxels, sampleMacro);
    for (let py = 0; py < sliceH; py++) {
      const wy = (sliceH - 1 - py) * yStep;
      const ev = evaluateDensity3D(wx, wy, midZ, sample, blend, worldSeed, config);
      if (ev.density > 0) {
        if (wy > config.snowlineBase + 8) {
          setPx(cs, size, px, py, 232, 238, 244);
        } else {
          const rockShade = Math.round(70 + (wy / config.maxHeight) * 95);
          setPx(cs, size, px, py, rockShade, rockShade - 4, rockShade - 8);
        }
      } else if (ev.isSubterraneanRiver) {
        setPx(cs, size, px, py, 0, 200, 235);
      } else if (ev.isCaveCarve) {
        setPx(cs, size, px, py, 48, 32, 32);
      } else if (wy <= config.seaLevel) {
        setPx(cs, size, px, py, 32, 86, 152);
      } else {
        setPx(cs, size, px, py, 196, 214, 232);
      }
    }
  }

  return {
    heightmap: { width: size, height: size, data: hm },
    biomeMap: { width: size, height: size, data: bm },
    slopeMap: { width: size, height: size, data: sm },
    riverMask: { width: size, height: size, data: rm },
    crossSection: { width: size, height: sliceH, data: cs },
  };
}

/** Converts an RGBA debug image to portable PPM (P3) text for inspection/export. */
export function debugImageToPPM(img: DebugImageRGBA): string {
  const lines: string[] = [`P3`, `${img.width} ${img.height}`, `255`];
  for (let i = 0; i < img.data.length; i += 4) {
    lines.push(`${img.data[i]} ${img.data[i + 1]} ${img.data[i + 2]}`);
  }
  return lines.join('\n');
}
