/**
 * Pixel-matched linear roughness/reflection map generator.
 * Ensures smooth-looking surfaces (cars, ambulances, planes, zombies, metal doors)
 * exhibit crisp NearestFilter texel-aligned specular variation matching their albedo grid.
 */

import * as THREE from 'three';

function hash2D(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Generates a linear grayscale roughnessMap matching the exact pixel grid of `source`.
 * Quantizes roughness into crisp steps so reflections break up organically along texel borders.
 * Always use with `roughness: 1.0` on the material so the map controls final roughness directly.
 */
export function makePixelatedRoughnessMapFromCanvas(
  source: HTMLCanvasElement,
  baseRoughness = 0.62,
  spread = 0.24,
  seed = 17,
  steps = 5,
): THREE.CanvasTexture {
  const w = Math.max(1, source.width || 16);
  const h = Math.max(1, source.height || 16);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d');
  const sctx = source.getContext('2d', { willReadFrequently: true });

  if (octx) {
    let srcData: Uint8ClampedArray | null = null;
    if (sctx) {
      try {
        srcData = sctx.getImageData(0, 0, w, h).data;
      } catch {
        srcData = null;
      }
    }
    const img = octx.createImageData(w, h);
    const dst = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        // Derive luminance contrast from albedo texel so scratches/rust/grime read rougher than clean paint
        let lum = 0.5;
        if (srcData) {
          lum = (0.299 * srcData[i] + 0.587 * srcData[i + 1] + 0.114 * srcData[i + 2]) / 255;
        }
        const grain = hash2D(x, y, seed) - 0.5;
        const rustScuff = (0.5 - lum) * spread * 0.85;
        let r = baseRoughness + grain * spread + rustScuff;
        // Quantize to crisp pixel steps for authentic pixelated reflections
        if (steps > 1) {
          r = Math.round(r * steps) / steps;
        }
        const byte = Math.max(18, Math.min(252, Math.round(r * 255)));
        dst[i] = byte;
        dst[i + 1] = byte;
        dst[i + 2] = byte;
        dst[i + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  return tex;
}

/**
 * Generates a standalone pixelated roughnessMap at a given resolution (for solid-color materials
 * like painted metal, zombie visor lenses, or brushed door hardware).
 */
export function makePixelatedRoughnessMap(
  size: number,
  baseRoughness = 0.58,
  spread = 0.22,
  seed = 31,
  steps = 5,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return makePixelatedRoughnessMapFromCanvas(c, baseRoughness, spread, seed, steps);
}
