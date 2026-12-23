/**
 * Shared Pixel-Art Billboard Muzzle Flash Pool
 *
 * Uses the 3 user-provided muzzle flash textures directly from /assets/aistudio/
 * with crisp nearest-neighbor filtering, fast 128x128 offscreen normalization
 * (preserving alpha or stripping solid white/black matte if present),
 * zero per-shot allocations, randomized variant + rotation + scale per shot,
 * and automatic Doom-style camera billboarding via THREE.Sprite.
 */

import * as THREE from 'three';

const FLASH_TEXTURE_URLS = [
  '/assets/aistudio/image_fafaf1c1.png',
  '/assets/aistudio/image_08214c91.png',
  '/assets/aistudio/image_b5b9d030.png',
] as const;

let cachedTextures: THREE.Texture[] | null = null;
let loadStarted = false;

function normalizeFlashImage(img: HTMLImageElement): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    try {
      const id = ctx.getImageData(0, 0, size, size);
      const d = id.data;
      // Check corner alpha to see if asset already ships with transparency
      const cornerAlpha = (d[3] + d[(size - 1) * 4 + 3] + d[(size - 1) * size * 4 + 3] + d[(size * size - 1) * 4 + 3]) / 4;
      if (cornerAlpha > 200) {
        // Fallback keying for solid dark or white background across all 4 corners
        const iTL = 0;
        const iTR = (size - 1) * 4;
        const iBL = (size - 1) * size * 4;
        const iBR = (size * size - 1) * 4;
        const cr = (d[iTL] + d[iTR] + d[iBL] + d[iBR]) / 4;
        const cg = (d[iTL + 1] + d[iTR + 1] + d[iBL + 1] + d[iBR + 1]) / 4;
        const cb = (d[iTL + 2] + d[iTR + 2] + d[iBL + 2] + d[iBR + 2]) / 4;
        const cornerBright = (cr + cg + cb) / 3;
        const isWhiteBg = cornerBright > 210;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          if (isWhiteBg) {
            const minC = Math.min(r, g, b);
            if (minC > 235) d[i + 3] = 0;
          } else {
            const maxC = Math.max(r, g, b);
            if (maxC < 18) d[i + 3] = 0;
          }
        }
        ctx.putImageData(id, 0, 0);
      }
    } catch {
      // Ignore CORS/readback issues safely
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFallbackFlashTexture(): THREE.CanvasTexture {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(255,190,70,0.9)';
    ctx.fillRect(10, 4, 12, 24);
    ctx.fillRect(4, 10, 24, 12);
    ctx.fillStyle = '#fff5d1';
    ctx.fillRect(12, 12, 8, 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedFallbackTex: THREE.CanvasTexture | null = null;

export function getMuzzleFlashTextures(): THREE.Texture[] {
  if (cachedTextures) return cachedTextures;
  const fallback = makeFallbackFlashTexture();
  sharedFallbackTex = fallback;
  const list: THREE.Texture[] = [fallback, fallback, fallback];
  cachedTextures = list;

  if (!loadStarted && typeof Image !== 'undefined') {
    loadStarted = true;
    let remaining = FLASH_TEXTURE_URLS.length;
    let failed = false;
    for (let i = 0; i < FLASH_TEXTURE_URLS.length; i++) {
      const idx = i;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (cachedTextures !== list) return;
        list[idx] = normalizeFlashImage(img);
        remaining--;
        if (remaining <= 0 && !failed && sharedFallbackTex === fallback) {
          sharedFallbackTex = null;
          fallback.dispose();
        }
      };
      img.onerror = () => {
        failed = true;
        remaining--;
        if (remaining <= 0) {
          loadStarted = false;
          if (cachedTextures === list && list.every((t) => t === fallback)) {
            cachedTextures = null;
            if (sharedFallbackTex === fallback) {
              sharedFallbackTex = null;
              fallback.dispose();
            }
          }
        }
      };
      img.src = FLASH_TEXTURE_URLS[idx];
    }
  }
  return list;
}

export function disposeSharedMuzzleFlashTextures(): void {
  const seen = new Set<THREE.Texture>();
  const list = cachedTextures;
  const fallback = sharedFallbackTex;
  cachedTextures = null;
  sharedFallbackTex = null;
  loadStarted = false;
  if (list) {
    for (const tex of list) {
      if (!seen.has(tex)) {
        seen.add(tex);
        tex.dispose();
      }
    }
  }
  if (fallback && !seen.has(fallback)) {
    fallback.dispose();
  }
}

/**
 * Lightweight, zero-allocation billboard muzzle flash controller attached at a barrel tip.
 * Always faces the active camera like a Doom sprite.
 */
export class BillboardMuzzleFlash {
  readonly sprite: THREE.Sprite;
  readonly material: THREE.SpriteMaterial;
  private timer = 0;
  private duration = 0.055;
  private baseScale = 0.42;
  private lastVariant = -1;

  constructor(baseScale = 0.42, renderOrder = 10) {
    const textures = getMuzzleFlashTextures();
    this.baseScale = baseScale;
    this.material = new THREE.SpriteMaterial({
      map: textures[0],
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      alphaTest: 0.08,
      color: 0xffffff,
      toneMapped: false,
    });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.visible = false;
    this.sprite.renderOrder = renderOrder;
    this.sprite.frustumCulled = true;
  }

  trigger(scaleMult = 1.0, durationSec = 0.058): void {
    const textures = getMuzzleFlashTextures();
    // Pick a different texture than the previous shot when possible for crisp variation
    let idx = (Math.random() * textures.length) | 0;
    if (textures.length > 1 && idx === this.lastVariant) {
      idx = (idx + 1 + ((Math.random() * (textures.length - 1)) | 0)) % textures.length;
    }
    this.lastVariant = idx;

    this.material.map = textures[idx];
    this.material.rotation = Math.random() * Math.PI * 2;
    this.material.opacity = 1.0;

    const sx = this.baseScale * scaleMult * (0.82 + Math.random() * 0.44);
    const sy = sx * (0.86 + Math.random() * 0.30);
    this.sprite.scale.set(sx, sy, 1);

    this.duration = Math.max(0.032, durationSec);
    this.timer = this.duration;
    this.sprite.visible = true;
  }

  update(dt: number): void {
    if (this.timer <= 0) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0;
      this.sprite.visible = false;
      return;
    }
    const alpha = Math.max(0, this.timer / this.duration);
    this.material.opacity = alpha > 0.35 ? 1.0 : alpha / 0.35;
  }

  isActive(): boolean {
    return this.timer > 0;
  }

  dispose(): void {
    this.material.dispose();
  }
}
