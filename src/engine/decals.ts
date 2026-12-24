/**
 * Pixel-Matched Surface Decals (Blood Splatters + Dynamic Nailed Building Wall Art/Pages)
 * & Organic Pixel-Art Screen Blood Overlay Generator
 *
 * All decals are generated at exact crisp pixel-art density matching the 16x16 / 32x32
 * .wytex voxel aesthetic (NearestFilter) so there is zero style clash.
 */

import * as THREE from 'three';
import { BLOOD_DECAL_TTL_SEC, TIRE_DECAL_TTL_SEC, computeDecalFadeScale } from '../sim/combatRules';
import { ImpactMaterialKind, MATERIAL_IMPACT_SPECS } from '../sim/materialImpact';
import { WallDecalPlacement } from '../sim/worldGen';

export interface ActiveBloodDecal {
  mesh: THREE.Mesh;
  age: number;
}

interface ActiveImpactDecal {
  poolIdx: number;
  instIdx: number;
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
  baseScale: number;
  age: number;
  maxAge: number;
  active: boolean;
}

const MAX_BLOOD_DECALS = 64;
const MAX_IMPACT_DECALS = 96;
const MAX_WALL_DECALS_PER_KIND = 160;

function makePixelTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    draw(ctx, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function buildBloodDecalTextures(): THREE.CanvasTexture[] {
  const variants: THREE.CanvasTexture[] = [];
  for (let v = 0; v < 4; v++) {
    const tex = makePixelTexture(16, (ctx) => {
      ctx.clearRect(0, 0, 16, 16);
      const seed = (v + 1) * 9173;
      const hash = (x: number, y: number) => {
        let h = (x * 374761 + y * 668265 + seed) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      };
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const dx = (x - 7.5) / 6.8;
          const dy = (y - 7.5) / 6.8;
          const dist = Math.hypot(dx, dy);
          const n = hash(x, y);
          // Irregular spatter core + streaked drips downward + scattered droplets
          const drip = Math.abs(x - (6 + v * 2)) <= 1 && y > 7 && y < 14 && n > 0.35;
          const core = dist < 0.62 + (n - 0.5) * 0.42;
          const droplet = dist < 1.05 && n > 0.87;
          if (core || drip || droplet) {
            const darkCore = dist < 0.38 || (drip && y > 11);
            const r = darkCore ? 78 : 124 + Math.floor(n * 24);
            const g = darkCore ? 12 : 18;
            const b = darkCore ? 14 : 20;
            const a = core ? 0.94 : drip ? 0.88 : 0.78;
            ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
    });
    variants.push(tex);
  }
  return variants;
}

function buildBulletDecalTextures(): THREE.CanvasTexture[] {
  const variants: THREE.CanvasTexture[] = [];
  for (let v = 0; v < 3; v++) {
    variants.push(
      makePixelTexture(16, (ctx) => {
        ctx.clearRect(0, 0, 16, 16);
        const seed = (v + 1) * 4327;
        const hash = (x: number, y: number) => {
          let h = (x * 19349663 + y * 83492791 + seed) | 0;
          h = Math.imul(h ^ (h >>> 13), 1274126177);
          return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
        };
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const dx = (x - 7.5) / 5.5;
            const dy = (y - 7.5) / 5.5;
            const d = Math.hypot(dx, dy);
            const n = hash(x, y);
            // Deep crater core + chipped radial rim + faint scorch ring
            if (d < 0.34 + n * 0.14) {
              ctx.fillStyle = 'rgba(20,20,20,0.96)';
              ctx.fillRect(x, y, 1, 1);
            } else if (d < 0.64 + n * 0.24) {
              ctx.fillStyle = n > 0.45 ? 'rgba(92,92,92,0.88)' : 'rgba(155,155,155,0.75)';
              ctx.fillRect(x, y, 1, 1);
            } else if (d < 1.02 && (Math.abs(dx) < 0.18 || Math.abs(dy) < 0.18 || n > 0.84)) {
              ctx.fillStyle = 'rgba(220,220,220,0.52)';
              ctx.fillRect(x, y, 1, 1);
            }
          }
        }
      }),
    );
  }
  return variants;
}

function buildMeleeDecalTextures(): THREE.CanvasTexture[] {
  const variants: THREE.CanvasTexture[] = [];
  for (let v = 0; v < 2; v++) {
    variants.push(
      makePixelTexture(16, (ctx) => {
        ctx.clearRect(0, 0, 16, 16);
        // HL2-style diagonal crowbar/blade gash with dark groove + bright scraped lip
        const flip = v === 1;
        for (let i = 2; i <= 13; i++) {
          const x = flip ? 15 - i : i;
          const y = i;
          ctx.fillStyle = 'rgba(24,24,24,0.95)';
          ctx.fillRect(x, y, 2, 1);
          if (i >= 4 && i <= 11) {
            ctx.fillStyle = 'rgba(72,72,72,0.86)';
            ctx.fillRect(x + (flip ? -1 : 1), y - 1, 1, 1);
            ctx.fillStyle = 'rgba(235,235,235,0.68)';
            ctx.fillRect(x + (flip ? 1 : -1), y + 1, 1, 1);
          }
        }
        // Subtle chip flecks alongside gouge
        ctx.fillStyle = 'rgba(190,190,190,0.58)';
        ctx.fillRect(v === 0 ? 5 : 10, 10, 1, 1);
        ctx.fillRect(v === 0 ? 11 : 4, 5, 1, 1);
      }),
    );
  }
  return variants;
}

function buildWallDecalTexture(kind: WallDecalPlacement['kind']): THREE.CanvasTexture {
  return makePixelTexture(32, (ctx) => {
    ctx.clearRect(0, 0, 32, 32);

    if (kind === 'note') {
      // Torn parchment page nailed to timber wall with iron tack + dark ink lines
      ctx.fillStyle = '#d8cba8';
      ctx.fillRect(5, 3, 22, 26);
      ctx.fillStyle = '#c2b38c';
      ctx.fillRect(5, 27, 22, 2);
      ctx.fillRect(25, 3, 2, 26);
      // Corner fold / tear
      ctx.clearRect(24, 3, 3, 3);
      ctx.fillStyle = '#a89974';
      ctx.fillRect(23, 5, 2, 2);
      // Iron nail at top center
      ctx.fillStyle = '#33363b';
      ctx.fillRect(15, 4, 2, 2);
      ctx.fillStyle = '#777c85';
      ctx.fillRect(15, 4, 1, 1);
      // Handwritten ink lines
      ctx.fillStyle = '#2d241c';
      ctx.fillRect(8, 8, 13, 2);
      for (let row = 12; row <= 24; row += 3) {
        ctx.fillRect(8, row, 10 + ((row * 7) % 7), 1);
      }
      // Subtle blood smudge on edge
      ctx.fillStyle = 'rgba(116,24,22,0.75)';
      ctx.fillRect(21, 20, 4, 4);
      ctx.fillRect(22, 24, 2, 2);
      return;
    }

    if (kind === 'painting') {
      // Framed Wyoming Rockies landscape painting (dark walnut frame + mountains + golden sky + pines)
      ctx.fillStyle = '#472f1d';
      ctx.fillRect(1, 3, 30, 26);
      ctx.fillStyle = '#6d4a2d';
      ctx.fillRect(2, 4, 28, 24);
      // Sky gradient inside painting
      ctx.fillStyle = '#3c618a';
      ctx.fillRect(4, 6, 24, 6);
      ctx.fillStyle = '#df9f64';
      ctx.fillRect(4, 12, 24, 5);
      // Sun disc
      ctx.fillStyle = '#ffe9ae';
      ctx.fillRect(20, 9, 3, 3);
      // Mountain silhouettes
      ctx.fillStyle = '#4b5668';
      for (let i = 0; i < 8; i++) {
        ctx.fillRect(5 + i, 17 - Math.min(i, 7 - i), 1, Math.min(i, 7 - i) + 2);
        ctx.fillRect(13 + i, 17 - Math.min(i + 1, 8 - i), 1, Math.min(i + 1, 8 - i) + 2);
      }
      // Snow peaks
      ctx.fillStyle = '#e2e6ea';
      ctx.fillRect(8, 13, 2, 2);
      ctx.fillRect(16, 12, 3, 2);
      // Pine valley foreground
      ctx.fillStyle = '#2b4730';
      ctx.fillRect(4, 18, 24, 8);
      ctx.fillStyle = '#4b748a';
      ctx.fillRect(12, 20, 6, 6);
      return;
    }

    if (kind === 'poster') {
      // Weathered Frontier Quarantine / Missing Notice Poster
      ctx.fillStyle = '#cbb98e';
      ctx.fillRect(3, 2, 26, 28);
      ctx.fillStyle = '#8b241d';
      ctx.fillRect(4, 3, 24, 6);
      // Header bars
      ctx.fillStyle = '#efe6d0';
      ctx.fillRect(7, 5, 18, 2);
      // Silhouette emblem
      ctx.fillStyle = '#3a3228';
      ctx.fillRect(11, 11, 10, 9);
      ctx.fillStyle = '#cbb98e';
      ctx.fillRect(13, 13, 6, 5);
      // Caption stripes
      ctx.fillStyle = '#2b241d';
      ctx.fillRect(6, 22, 20, 2);
      ctx.fillRect(8, 26, 16, 2);
      // 4 corner nails
      ctx.fillStyle = '#3d4147';
      ctx.fillRect(4, 3, 1, 1);
      ctx.fillRect(27, 3, 1, 1);
      ctx.fillRect(4, 28, 1, 1);
      ctx.fillRect(27, 28, 1, 1);
      return;
    }

    if (kind === 'map') {
      // Topographic Wyoming Valley Map pinned to lookout wall
      ctx.fillStyle = '#d4c8a6';
      ctx.fillRect(2, 3, 28, 26);
      ctx.fillStyle = '#5a7852';
      ctx.fillRect(4, 5, 11, 11);
      ctx.fillStyle = '#8f7d58';
      ctx.fillRect(15, 5, 13, 11);
      ctx.fillStyle = '#a25c42';
      ctx.fillRect(15, 16, 13, 11);
      ctx.fillStyle = '#6f8564';
      ctx.fillRect(4, 16, 11, 11);
      // Wind River blue ribbon
      ctx.fillStyle = '#3f7696';
      for (let y = 5; y < 27; y++) {
        const rx = 14 + Math.round(Math.sin(y * 0.3) * 2);
        ctx.fillRect(rx, y, 2, 1);
      }
      // Red pushpins marking watch towers
      ctx.fillStyle = '#c42b23';
      ctx.fillRect(7, 8, 2, 2);
      ctx.fillRect(23, 22, 2, 2);
      ctx.fillRect(18, 8, 2, 2);
      return;
    }

    // 'warning' — Yellow/black radiation & quarantine metal plate
    ctx.fillStyle = '#c9a032';
    ctx.fillRect(2, 4, 28, 24);
    ctx.fillStyle = '#1f1d1b';
    ctx.fillRect(3, 5, 26, 2);
    ctx.fillRect(3, 25, 26, 2);
    // Trefoil hazard icon in center
    ctx.fillRect(14, 14, 4, 4);
    ctx.fillRect(10, 10, 4, 4);
    ctx.fillRect(18, 10, 4, 4);
    ctx.fillRect(14, 19, 4, 4);
  });
}

let cachedOverlayUrl: string | null = null;

/**
 * Generates an organic pixel-art blood splatter screen vignette overlay (matched to voxel pixel grid)
 * so taking damage displays realistic stylized pixel-blood droplets rather than a generic red box!
 */
export function createPixelBloodOverlayDataUrl(): string {
  if (cachedOverlayUrl) return cachedOverlayUrl;
  const w = 160;
  const h = 100;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, w, h);

  const hash = (x: number, y: number) => {
    let n = (x * 374761 + y * 668265 + 430720) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };

  // Edge splatter vignette + scattered directional droplets near corners
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (x / w) * 2 - 1;
      const ny = (y / h) * 2 - 1;
      const edge = Math.hypot(nx * 0.92, ny * 1.05);
      const r = hash(x, y);
      const n2 = hash(x >> 1, y >> 1);
      if (edge > 0.72) {
        const intensity = Math.min(1, (edge - 0.72) / 0.58);
        if (r < intensity * 0.85 || n2 < intensity * 0.6) {
          const dark = edge > 1.05 || r < 0.3;
          const red = dark ? 92 : 148;
          const grn = dark ? 8 : 18;
          const blu = dark ? 10 : 18;
          const alpha = Math.min(0.88, intensity * (0.55 + n2 * 0.45));
          ctx.fillStyle = `rgba(${red},${grn},${blu},${alpha.toFixed(2)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  // Distinct pixel blood splatter bursts near screen corners
  const bursts = [
    { cx: 18, cy: 16, r: 9 },
    { cx: 142, cy: 18, r: 8 },
    { cx: 24, cy: 84, r: 10 },
    { cx: 136, cy: 80, r: 11 },
    { cx: 82, cy: 8, r: 6 },
  ];
  for (const b of bursts) {
    for (let dy = -b.r; dy <= b.r + 6; dy++) {
      for (let dx = -b.r; dx <= b.r; dx++) {
        const d = Math.hypot(dx, dy);
        const hVal = hash(b.cx + dx, b.cy + dy);
        const isDrip = Math.abs(dx) <= 1 && dy > 0 && dy < b.r + 5 && hVal > 0.35;
        if (d < b.r * (0.45 + hVal * 0.55) || isDrip) {
          ctx.fillStyle = d < b.r * 0.4 ? 'rgba(84,10,12,0.92)' : 'rgba(138,16,18,0.82)';
          ctx.fillRect(b.cx + dx, b.cy + dy, 1, 1);
        }
      }
    }
  }

  cachedOverlayUrl = canvas.toDataURL('image/png');
  return cachedOverlayUrl;
}

const cachedGoreSplashUrls: Array<string | null> = [null, null, null];

/**
 * Generates an asymmetrical pixelated arterial blood splash screen overlay (160x100 crisp voxel grid)
 * designed to slide gently downward and fade out after chopping or popping a limb at close range.
 */
export function createPixelGoreSplashDataUrl(variant = 0): string {
  const v = ((Math.floor(variant) % 3) + 3) % 3;
  const cached = cachedGoreSplashUrls[v];
  if (cached) return cached;
  const w = 160;
  const h = 100;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, w, h);

  const hash = (x: number, y: number, s = 0) => {
    let n = (x * 374761 + y * 668265 + (v + 1) * 91459 + s * 19349663) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };

  // Distinct asymmetrical splash clusters per variant (never blocking dead center sightline heavily)
  const clusters: Array<Array<{ cx: number; cy: number; rx: number; ry: number; drips: number }>> = [
    [
      { cx: 34, cy: 20, rx: 14, ry: 11, drips: 5 },
      { cx: 126, cy: 28, rx: 11, ry: 9, drips: 4 },
      { cx: 58, cy: 10, rx: 9, ry: 6, drips: 3 },
      { cx: 20, cy: 62, rx: 8, ry: 7, drips: 2 },
    ],
    [
      { cx: 124, cy: 18, rx: 15, ry: 11, drips: 5 },
      { cx: 30, cy: 36, rx: 12, ry: 10, drips: 4 },
      { cx: 104, cy: 11, rx: 10, ry: 7, drips: 3 },
      { cx: 138, cy: 66, rx: 9, ry: 8, drips: 3 },
    ],
    [
      { cx: 48, cy: 16, rx: 13, ry: 10, drips: 4 },
      { cx: 112, cy: 22, rx: 14, ry: 11, drips: 5 },
      { cx: 18, cy: 24, rx: 10, ry: 9, drips: 3 },
      { cx: 136, cy: 52, rx: 9, ry: 8, drips: 3 },
      { cx: 78, cy: 8, rx: 8, ry: 5, drips: 2 },
    ],
  ];

  const paintBlob = (cx: number, cy: number, rx: number, ry: number, seed: number) => {
    for (let dy = -ry; dy <= ry; dy++) {
      for (let dx = -rx; dx <= rx; dx++) {
        const px = Math.round(cx + dx);
        const py = Math.round(cy + dy);
        if (px < 0 || px >= w || py < 0 || py >= h) continue;
        const d = Math.hypot(dx / Math.max(1, rx), dy / Math.max(1, ry));
        const hVal = hash(px, py, seed);
        if (d < 0.35 + hVal * 0.72) {
          const core = d < 0.45 && hVal > 0.25;
          const dark = core || hVal < 0.28;
          ctx.fillStyle = dark ? 'rgba(82,8,10,0.94)' : hVal > 0.78 ? 'rgba(170,22,22,0.88)' : 'rgba(132,14,16,0.90)';
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
  };

  clusters[v].forEach((c, idx) => {
    paintBlob(c.cx, c.cy, c.rx, c.ry, idx + 1);
    // Scattered flung spray droplets orbiting the main splash
    for (let i = 0; i < 18; i++) {
      const ang = hash(i, idx, 17) * Math.PI * 2;
      const dist = 1.05 + hash(i, idx, 31) * 1.45;
      const sx = Math.round(c.cx + Math.cos(ang) * c.rx * dist);
      const sy = Math.round(c.cy + Math.sin(ang) * c.ry * dist);
      const size = hash(i, idx, 43) > 0.72 ? 2 : 1;
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
        ctx.fillStyle = hash(i, idx, 59) > 0.45 ? 'rgba(128,14,16,0.84)' : 'rgba(88,10,12,0.90)';
        ctx.fillRect(sx, sy, size, size);
      }
    }
    // Thick pixelated downward drips running down the screen
    for (let d = 0; d < c.drips; d++) {
      const dx = Math.round(c.cx + (hash(d, idx, 71) - 0.5) * c.rx * 1.35);
      const startY = Math.round(c.cy + c.ry * (0.2 + hash(d, idx, 83) * 0.5));
      const len = 10 + Math.floor(hash(d, idx, 97) * 28);
      const wide = hash(d, idx, 101) > 0.55;
      for (let step = 0; step < len; step++) {
        const py = startY + step;
        if (py >= h || dx < 0 || dx >= w) break;
        const tip = step >= len - 2;
        const alpha = tip ? 0.94 : Math.max(0.45, 0.88 - (step / len) * 0.3);
        ctx.fillStyle = tip ? `rgba(74,6,8,${alpha.toFixed(2)})` : `rgba(122,12,14,${alpha.toFixed(2)})`;
        ctx.fillRect(dx, py, wide && step < len * 0.55 ? 2 : 1, 1);
      }
    }
  });

  const url = canvas.toDataURL('image/png');
  cachedGoreSplashUrls[v] = url;
  return url;
}

export class WorldDecalManager {
  readonly group = new THREE.Group();
  private readonly wallGroup = new THREE.Group();
  private readonly bloodGroup = new THREE.Group();
  private readonly bloodTextures: THREE.CanvasTexture[];
  private readonly bulletDecalTextures: THREE.CanvasTexture[];
  private readonly meleeDecalTextures: THREE.CanvasTexture[];
  private readonly footprintTex: THREE.CanvasTexture;
  private readonly wallTextures: Record<WallDecalPlacement['kind'], THREE.CanvasTexture>;
  private readonly wallMats: Record<WallDecalPlacement['kind'], THREE.MeshLambertMaterial>;
  private readonly wallInstanced: Record<WallDecalPlacement['kind'], THREE.InstancedMesh>;
  private readonly wallCounts: Record<WallDecalPlacement['kind'], number> = {
    note: 0, painting: 0, poster: 0, map: 0, warning: 0,
  };
  private readonly wallCursors: Record<WallDecalPlacement['kind'], number> = {
    note: 0, painting: 0, poster: 0, map: 0, warning: 0,
  };
  private readonly seenWallKeys = new Set<string>();
  private readonly bloodGeo = new THREE.PlaneGeometry(0.46, 0.46);
  private readonly impactGeo = new THREE.PlaneGeometry(1, 1);
  private readonly footprintGeo = new THREE.PlaneGeometry(0.24, 0.34);
  private readonly wallGeo = new THREE.PlaneGeometry(0.68, 0.68);
  private readonly bloodInstanced: THREE.InstancedMesh[] = [];
  private readonly bloodInstMats: THREE.MeshLambertMaterial[] = [];
  private readonly bloodSlots: Array<{
    texIdx: number;
    instIdx: number;
    x: number;
    y: number;
    z: number;
    px: number;
    py: number;
    pz: number;
    rx: number;
    ry: number;
    rz: number;
    baseScale: number;
    age: number;
    maxAge: number;
    active: boolean;
  }> = [];
  private readonly bloodTexCursors: number[] = [];
  private readonly bloodDirty: boolean[] = [];
  private bloodMinIdx = new Int32Array(0);
  private bloodMaxIdx = new Int32Array(0);
  private readonly impactPool: ActiveImpactDecal[] = [];
  private readonly impactInstanced: THREE.InstancedMesh[] = [];
  private readonly impactInstMats: THREE.MeshLambertMaterial[] = [];
  private readonly impactTexCursors: number[] = [];
  private readonly impactDirty: boolean[] = [];
  private impactMinIdx = new Int32Array(0);
  private impactMaxIdx = new Int32Array(0);
  private readonly footInstanced: THREE.InstancedMesh;
  private readonly pawInstanced: THREE.InstancedMesh;
  private readonly footMat: THREE.MeshLambertMaterial;
  private readonly pawMat: THREE.MeshLambertMaterial;
  private readonly footSlots: Array<{
    isPaw: boolean;
    instIdx: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    baseScale: number;
    age: number;
    maxAge: number;
    active: boolean;
  }> = [];
  private footInstCursor = 0;
  private pawInstCursor = 0;
  private footMaxCount = 0;
  private pawMaxCount = 0;
  private bloodActiveMax: number[] = [];
  private impactActiveMax: number[] = [];
  private trackMaxCount = 0;
  private readonly tireTrackInstanced: THREE.InstancedMesh;
  private readonly tireTrackMat: THREE.MeshLambertMaterial;
  private readonly tireTrackSlots: Array<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    age: number;
    maxAge: number;
    active: boolean;
  }> = [];
  private readonly tireTrackTex: THREE.CanvasTexture;
  private readonly pawPrintTex: THREE.CanvasTexture;
  private readonly tireTrackGeo = new THREE.PlaneGeometry(0.28, 0.48);
  private readonly dummyObj = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private bloodCursor = 0;
  private impactCursor = 0;
  private footCursor = 0;
  private trackCursor = 0;

  constructor(scene: THREE.Scene) {
    this.bloodTextures = buildBloodDecalTextures();
    this.bulletDecalTextures = buildBulletDecalTextures();
    this.meleeDecalTextures = buildMeleeDecalTextures();
    this.footprintTex = makePixelTexture(16, (ctx) => {
      ctx.clearRect(0, 0, 16, 16);
      // Crisp boot sole tread pattern (heel + forefoot lugs)
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.fillRect(5, 2, 6, 6);
      ctx.fillRect(6, 9, 4, 4);
      ctx.fillStyle = 'rgba(170,170,170,0.45)';
      ctx.fillRect(5, 4, 6, 1);
      ctx.fillRect(5, 6, 6, 1);
      ctx.fillRect(6, 11, 4, 1);
    });
    this.pawPrintTex = makePixelTexture(16, (ctx) => {
      ctx.clearRect(0, 0, 16, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillRect(6, 8, 4, 4);
      ctx.fillRect(4, 5, 2, 2);
      ctx.fillRect(7, 3, 2, 2);
      ctx.fillRect(10, 5, 2, 2);
    });
    this.tireTrackTex = makePixelTexture(16, (ctx) => {
      ctx.clearRect(0, 0, 16, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      for (let y = 0; y < 16; y += 4) {
        ctx.fillRect(5, y, 6, 2);
        ctx.fillRect(4, y + 1, 8, 1);
      }
    });
    this.wallTextures = {
      note: buildWallDecalTexture('note'),
      painting: buildWallDecalTexture('painting'),
      poster: buildWallDecalTexture('poster'),
      map: buildWallDecalTexture('map'),
      warning: buildWallDecalTexture('warning'),
    };
    const makeWallMat = (kind: WallDecalPlacement['kind']): THREE.MeshLambertMaterial =>
      new THREE.MeshLambertMaterial({
        map: this.wallTextures[kind],
        transparent: true,
        alphaTest: 0.25,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
    this.wallMats = {
      note: makeWallMat('note'),
      painting: makeWallMat('painting'),
      poster: makeWallMat('poster'),
      map: makeWallMat('map'),
      warning: makeWallMat('warning'),
    };
    this.wallInstanced = {
      note: new THREE.InstancedMesh(this.wallGeo, this.wallMats.note, MAX_WALL_DECALS_PER_KIND),
      painting: new THREE.InstancedMesh(this.wallGeo, this.wallMats.painting, MAX_WALL_DECALS_PER_KIND),
      poster: new THREE.InstancedMesh(this.wallGeo, this.wallMats.poster, MAX_WALL_DECALS_PER_KIND),
      map: new THREE.InstancedMesh(this.wallGeo, this.wallMats.map, MAX_WALL_DECALS_PER_KIND),
      warning: new THREE.InstancedMesh(this.wallGeo, this.wallMats.warning, MAX_WALL_DECALS_PER_KIND),
    };
    for (const kind of Object.keys(this.wallInstanced) as WallDecalPlacement['kind'][]) {
      const wInst = this.wallInstanced[kind];
      wInst.count = 0;
      wInst.frustumCulled = false;
      this.wallGroup.add(wInst);
    }
    for (let i = 0; i < this.bloodTextures.length; i++) {
      const mat = new THREE.MeshLambertMaterial({
        map: this.bloodTextures[i],
        transparent: true,
        alphaTest: 0.14,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const inst = new THREE.InstancedMesh(this.bloodGeo, mat, MAX_BLOOD_DECALS);
      inst.count = 0;
      inst.frustumCulled = false;
      for (let j = 0; j < MAX_BLOOD_DECALS; j++) {
        inst.setMatrixAt(j, this.hiddenMatrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.bloodGroup.add(inst);
      this.bloodInstMats.push(mat);
      this.bloodInstanced.push(inst);
      this.bloodTexCursors.push(0);
      this.bloodDirty.push(false);
      this.bloodActiveMax.push(0);
    }

    // Batched InstancedMesh pools for bullet (0..2) and melee (3..4) impact decals (5 draw calls vs 96)
    const allImpactTextures = [...this.bulletDecalTextures, ...this.meleeDecalTextures];
    for (let i = 0; i < allImpactTextures.length; i++) {
      const mat = new THREE.MeshLambertMaterial({
        map: allImpactTextures[i],
        transparent: true,
        opacity: 0.88,
        alphaTest: 0.12,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const inst = new THREE.InstancedMesh(this.impactGeo, mat, MAX_IMPACT_DECALS);
      inst.count = 0;
      inst.frustumCulled = false;
      for (let j = 0; j < MAX_IMPACT_DECALS; j++) {
        inst.setMatrixAt(j, this.hiddenMatrix);
        inst.setColorAt(j, this.tmpColor.setHex(0xffffff));
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.bloodGroup.add(inst);
      this.impactInstMats.push(mat);
      this.impactInstanced.push(inst);
      this.impactTexCursors.push(0);
      this.impactDirty.push(false);
      this.impactActiveMax.push(0);
    }

    this.footMat = new THREE.MeshLambertMaterial({
      map: this.footprintTex,
      transparent: true,
      opacity: 0.52,
      alphaTest: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.footInstanced = new THREE.InstancedMesh(this.footprintGeo, this.footMat, 128);
    this.footInstanced.count = 0;
    this.footInstanced.frustumCulled = false;
    for (let j = 0; j < 128; j++) {
      this.footInstanced.setMatrixAt(j, this.hiddenMatrix);
      this.footInstanced.setColorAt(j, this.tmpColor.setHex(0xffffff));
    }
    this.footInstanced.instanceMatrix.needsUpdate = true;
    if (this.footInstanced.instanceColor) this.footInstanced.instanceColor.needsUpdate = true;
    this.bloodGroup.add(this.footInstanced);

    this.pawMat = new THREE.MeshLambertMaterial({
      map: this.pawPrintTex,
      transparent: true,
      opacity: 0.48,
      alphaTest: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.pawInstanced = new THREE.InstancedMesh(this.footprintGeo, this.pawMat, 128);
    this.pawInstanced.count = 0;
    this.pawInstanced.frustumCulled = false;
    for (let j = 0; j < 128; j++) {
      this.pawInstanced.setMatrixAt(j, this.hiddenMatrix);
      this.pawInstanced.setColorAt(j, this.tmpColor.setHex(0xffffff));
    }
    this.pawInstanced.instanceMatrix.needsUpdate = true;
    if (this.pawInstanced.instanceColor) this.pawInstanced.instanceColor.needsUpdate = true;
    this.bloodGroup.add(this.pawInstanced);

    this.tireTrackMat = new THREE.MeshLambertMaterial({
      map: this.tireTrackTex,
      transparent: true,
      opacity: 0.58,
      alphaTest: 0.1,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.tireTrackInstanced = new THREE.InstancedMesh(this.tireTrackGeo, this.tireTrackMat, 96);
    this.tireTrackInstanced.count = 0;
    this.tireTrackInstanced.frustumCulled = false;
    for (let j = 0; j < 96; j++) {
      this.tireTrackInstanced.setMatrixAt(j, this.hiddenMatrix);
      this.tireTrackInstanced.setColorAt(j, this.tmpColor.setHex(0xffffff));
    }
    this.tireTrackInstanced.instanceMatrix.needsUpdate = true;
    if (this.tireTrackInstanced.instanceColor) this.tireTrackInstanced.instanceColor.needsUpdate = true;
    this.bloodGroup.add(this.tireTrackInstanced);

    this.group.add(this.wallGroup);
    this.group.add(this.bloodGroup);
    scene.add(this.group);
  }

  loadWallDecals(placements: WallDecalPlacement[]): void {
    // Reset all 5 instanced wall decal pools (shared materials/geometries stay alive until dispose())
    for (const kind of Object.keys(this.wallInstanced) as WallDecalPlacement['kind'][]) {
      this.wallCounts[kind] = 0;
      this.wallCursors[kind] = 0;
      this.wallInstanced[kind].count = 0;
    }
    this.seenWallKeys.clear();
    this.appendWallDecals(placements);
  }

  appendWallDecals(placements: WallDecalPlacement[]): void {
    const d = this.dummyObj;
    const touched: Record<WallDecalPlacement['kind'], [number, number]> = {
      note: [1e9, -1], painting: [1e9, -1], poster: [1e9, -1], map: [1e9, -1], warning: [1e9, -1],
    };
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const key = `${p.kind}:${Math.round(p.x * 10)},${Math.round(p.y * 10)},${Math.round(p.z * 10)}`;
      if (this.seenWallKeys.has(key)) continue;
      this.seenWallKeys.add(key);

      const inst = this.wallInstanced[p.kind];
      const slotIdx = this.wallCursors[p.kind];
      this.wallCursors[p.kind] = (slotIdx + 1) % MAX_WALL_DECALS_PER_KIND;
      if (this.wallCounts[p.kind] < MAX_WALL_DECALS_PER_KIND) {
        this.wallCounts[p.kind]++;
        inst.count = this.wallCounts[p.kind];
      }
      const scale = p.kind === 'painting' || p.kind === 'map' ? 1.25 : p.kind === 'note' ? 0.72 : 0.96;
      d.scale.set(scale, scale, 1);
      d.position.set(p.x + p.nx * 0.015, p.y, p.z + p.nz * 0.015);
      d.lookAt(p.x + p.nx * 2, p.y, p.z + p.nz * 2);
      d.updateMatrix();
      inst.setMatrixAt(slotIdx, d.matrix);
      const rng = touched[p.kind];
      if (slotIdx < rng[0]) rng[0] = slotIdx;
      if (slotIdx > rng[1]) rng[1] = slotIdx;
    }
    for (const kind of Object.keys(touched) as WallDecalPlacement['kind'][]) {
      const [lo, hi] = touched[kind];
      if (hi >= lo) {
        const attr = this.wallInstanced[kind].instanceMatrix;
        attr.clearUpdateRanges();
        attr.addUpdateRange(lo * 16, (hi - lo + 1) * 16);
        attr.needsUpdate = true;
      }
    }
  }

  spawnBloodDecal(x: number, y: number, z: number, nx: number, ny: number, nz: number, scale = 1.0): void {
    const texCount = this.bloodInstanced.length;
    if (texCount === 0) return;
    const texIdx = Math.floor(Math.random() * texCount);

    const d = this.dummyObj;
    if (ny > 0.72) {
      d.position.set(x, y + 0.012, z);
      d.rotation.set(-Math.PI * 0.5, 0, Math.random() * Math.PI * 2);
    } else {
      d.position.set(x + nx * 0.014, y + ny * 0.014, z + nz * 0.014);
      d.lookAt(x + nx * 2, y + ny * 2, z + nz * 2);
      d.rotation.z = (Math.random() - 0.5) * 1.4;
    }
    const s = scale * (0.76 + Math.random() * 0.46);
    d.scale.set(s, s, 1);
    d.updateMatrix();

    let slot: (typeof this.bloodSlots)[number];
    if (this.bloodSlots.length < MAX_BLOOD_DECALS) {
      const instIdx = this.bloodTexCursors[texIdx] % MAX_BLOOD_DECALS;
      this.bloodTexCursors[texIdx] = (instIdx + 1) % MAX_BLOOD_DECALS;
      slot = {
        texIdx,
        instIdx,
        x,
        y,
        z,
        px: d.position.x,
        py: d.position.y,
        pz: d.position.z,
        rx: d.rotation.x,
        ry: d.rotation.y,
        rz: d.rotation.z,
        baseScale: s,
        age: 0,
        maxAge: BLOOD_DECAL_TTL_SEC,
        active: true,
      };
      this.bloodSlots.push(slot);
    } else {
      slot = this.bloodSlots[this.bloodCursor];
      this.bloodCursor = (this.bloodCursor + 1) % MAX_BLOOD_DECALS;
      if (slot.active) {
        const oldInst = this.bloodInstanced[slot.texIdx];
        oldInst.setMatrixAt(slot.instIdx, this.hiddenMatrix);
        oldInst.instanceMatrix.clearUpdateRanges();
        oldInst.instanceMatrix.addUpdateRange(slot.instIdx * 16, 16);
        oldInst.instanceMatrix.needsUpdate = true;
      }
      const instIdx = this.bloodTexCursors[texIdx] % MAX_BLOOD_DECALS;
      this.bloodTexCursors[texIdx] = (instIdx + 1) % MAX_BLOOD_DECALS;
      slot.texIdx = texIdx;
      slot.instIdx = instIdx;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.px = d.position.x;
      slot.py = d.position.y;
      slot.pz = d.position.z;
      slot.rx = d.rotation.x;
      slot.ry = d.rotation.y;
      slot.rz = d.rotation.z;
      slot.baseScale = s;
      slot.age = 0;
      slot.maxAge = BLOOD_DECAL_TTL_SEC;
      slot.active = true;
    }

    const inst = this.bloodInstanced[texIdx];
    inst.setMatrixAt(slot.instIdx, d.matrix);
    if (slot.instIdx + 1 > this.bloodActiveMax[texIdx]) {
      this.bloodActiveMax[texIdx] = slot.instIdx + 1;
      inst.count = this.bloodActiveMax[texIdx];
    }
    inst.instanceMatrix.clearUpdateRanges();
    inst.instanceMatrix.addUpdateRange(slot.instIdx * 16, 16);
    inst.instanceMatrix.needsUpdate = true;
  }

  /**
   * Spawns a crisp pixel-matched bullet-hole crater or HL2-style melee gouge/scrape decal
   * oriented strictly flush to any block surface normal (floor, ceiling, or vertical wall).
   */
  spawnImpactDecal(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    kind: ImpactMaterialKind,
    isMelee = false,
  ): void {
    const spec = MATERIAL_IMPACT_SPECS[kind];
    const bulletCount = this.bulletDecalTextures.length;
    const poolIdx = isMelee
      ? bulletCount + Math.floor(Math.random() * this.meleeDecalTextures.length)
      : Math.floor(Math.random() * bulletCount);
    if (poolIdx < 0 || poolIdx >= this.impactInstanced.length) return;
    const maxAge = isMelee ? 30 : 38;

    const nLen = Math.hypot(nx, ny, nz) || 1;
    const ux = nx / nLen;
    const uy = ny / nLen;
    const uz = nz / nLen;
    const d = this.dummyObj;
    d.position.set(x + ux * 0.011, y + uy * 0.011, z + uz * 0.011);

    if (uy > 0.72) {
      d.rotation.set(-Math.PI * 0.5, 0, Math.random() * Math.PI * 2);
    } else if (uy < -0.72) {
      d.rotation.set(Math.PI * 0.5, 0, Math.random() * Math.PI * 2);
    } else {
      d.lookAt(x + ux * 2, y + uy * 2, z + uz * 2);
      d.rotation.z = isMelee ? (Math.random() - 0.5) * 0.9 : Math.random() * Math.PI * 2;
    }

    const baseScale = isMelee ? spec.meleeDecalScale : spec.decalScale;
    const s = baseScale * (0.85 + Math.random() * 0.3);
    d.scale.set(s, s, 1);
    d.updateMatrix();

    let slot: ActiveImpactDecal;
    const instIdx = this.impactTexCursors[poolIdx] % MAX_IMPACT_DECALS;
    this.impactTexCursors[poolIdx] = (instIdx + 1) % MAX_IMPACT_DECALS;
    if (this.impactPool.length < MAX_IMPACT_DECALS) {
      slot = {
        poolIdx,
        instIdx,
        x, y, z,
        px: d.position.x, py: d.position.y, pz: d.position.z,
        rx: d.rotation.x, ry: d.rotation.y, rz: d.rotation.z,
        baseScale: s,
        age: 0,
        maxAge,
        active: true,
      };
      this.impactPool.push(slot);
    } else {
      slot = this.impactPool[this.impactCursor];
      this.impactCursor = (this.impactCursor + 1) % MAX_IMPACT_DECALS;
      if (slot.active) {
        const oldInst = this.impactInstanced[slot.poolIdx];
        oldInst.setMatrixAt(slot.instIdx, this.hiddenMatrix);
        oldInst.instanceMatrix.clearUpdateRanges();
        oldInst.instanceMatrix.addUpdateRange(slot.instIdx * 16, 16);
        oldInst.instanceMatrix.needsUpdate = true;
      }
      slot.poolIdx = poolIdx;
      slot.instIdx = instIdx;
      slot.x = x; slot.y = y; slot.z = z;
      slot.px = d.position.x; slot.py = d.position.y; slot.pz = d.position.z;
      slot.rx = d.rotation.x; slot.ry = d.rotation.y; slot.rz = d.rotation.z;
      slot.baseScale = s;
      slot.age = 0;
      slot.maxAge = maxAge;
      slot.active = true;
    }

    const inst = this.impactInstanced[poolIdx];
    inst.setMatrixAt(instIdx, d.matrix);
    inst.setColorAt(instIdx, this.tmpColor.setHex(spec.decalTint));
    if (instIdx + 1 > this.impactActiveMax[poolIdx]) {
      this.impactActiveMax[poolIdx] = instIdx + 1;
      inst.count = this.impactActiveMax[poolIdx];
    }
    inst.instanceMatrix.clearUpdateRanges();
    inst.instanceMatrix.addUpdateRange(instIdx * 16, 16);
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) {
      inst.instanceColor.clearUpdateRanges();
      inst.instanceColor.addUpdateRange(instIdx * 3, 3);
      inst.instanceColor.needsUpdate = true;
    }
  }

  spawnFootprint(
    x: number,
    y: number,
    z: number,
    yaw: number,
    surface: 'snow' | 'mud' | 'soil' | 'sand' | 'rock',
    opts?: { wet?: boolean; isPaw?: boolean },
  ): void {
    // Hard rock leaves no footprint unless soaking wet!
    const isWet = Boolean(opts?.wet);
    if (surface === 'rock') return;
    const MAX_FOOT = 128;
    const tint =
      surface === 'snow'
        ? 0x6f8496
        : surface === 'mud'
          ? 0x1f1710
          : surface === 'sand'
            ? 0x8b6a4e
            : isWet
              ? 0x241a12
              : 0x3b2f22;
    const isPaw = Boolean(opts?.isPaw);
    const maxAge = surface === 'sand' ? 18 : surface === 'snow' ? 32 : 26;
    const baseScale = isPaw ? 0.72 : 1.0;

    let slot: (typeof this.footSlots)[number];
    if (this.footSlots.length < MAX_FOOT) {
      const instIdx = isPaw ? (this.pawInstCursor++ % MAX_FOOT) : (this.footInstCursor++ % MAX_FOOT);
      slot = { isPaw, instIdx, x, y, z, yaw, baseScale, age: 0, maxAge, active: true };
      this.footSlots.push(slot);
    } else {
      slot = this.footSlots[this.footCursor];
      this.footCursor = (this.footCursor + 1) % MAX_FOOT;
      if (slot.active) {
        const oldInst = slot.isPaw ? this.pawInstanced : this.footInstanced;
        oldInst.setMatrixAt(slot.instIdx, this.hiddenMatrix);
        oldInst.instanceMatrix.clearUpdateRanges();
        oldInst.instanceMatrix.addUpdateRange(slot.instIdx * 16, 16);
        oldInst.instanceMatrix.needsUpdate = true;
      }
      const instIdx = isPaw ? (this.pawInstCursor++ % MAX_FOOT) : (this.footInstCursor++ % MAX_FOOT);
      slot.isPaw = isPaw;
      slot.instIdx = instIdx;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.yaw = yaw;
      slot.baseScale = baseScale;
      slot.age = 0;
      slot.maxAge = maxAge;
      slot.active = true;
    }
    const sideIndex = this.footSlots.length < 128 ? this.footSlots.length : this.footCursor;
    const sideSign = sideIndex % 2 === 0 ? 1 : -1;
    const rightX = Math.cos(yaw) * (isPaw ? 0.08 : 0.13) * sideSign;
    const rightZ = -Math.sin(yaw) * (isPaw ? 0.08 : 0.13) * sideSign;
    slot.x = x + rightX;
    slot.y = y + 0.012;
    slot.z = z + rightZ;
    const d = this.dummyObj;
    d.position.set(slot.x, slot.y, slot.z);
    d.rotation.set(-Math.PI * 0.5, 0, yaw);
    d.scale.setScalar(baseScale);
    d.updateMatrix();
    const inst = isPaw ? this.pawInstanced : this.footInstanced;
    inst.setMatrixAt(slot.instIdx, d.matrix);
    inst.setColorAt(slot.instIdx, this.tmpColor.setHex(tint));
    if (isPaw) {
      if (slot.instIdx + 1 > this.pawMaxCount) {
        this.pawMaxCount = slot.instIdx + 1;
        inst.count = this.pawMaxCount;
      }
    } else if (slot.instIdx + 1 > this.footMaxCount) {
      this.footMaxCount = slot.instIdx + 1;
      inst.count = this.footMaxCount;
    }
    inst.instanceMatrix.clearUpdateRanges();
    inst.instanceMatrix.addUpdateRange(slot.instIdx * 16, 16);
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) {
      inst.instanceColor.clearUpdateRanges();
      inst.instanceColor.addUpdateRange(slot.instIdx * 3, 3);
      inst.instanceColor.needsUpdate = true;
    }
  }

  update(dt: number): void {
    let footDirty = false;
    let pawDirty = false;
    let footMin = 1e9;
    let footMax = -1;
    let pawMin = 1e9;
    let pawMax = -1;
    const d = this.dummyObj;
    for (let i = 0; i < this.footSlots.length; i++) {
      const slot = this.footSlots[i];
      if (!slot.active) continue;
      slot.age += dt;
      const inst = slot.isPaw ? this.pawInstanced : this.footInstanced;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        inst.setMatrixAt(slot.instIdx, this.hiddenMatrix);
        if (slot.isPaw) {
          pawDirty = true;
          if (slot.instIdx < pawMin) pawMin = slot.instIdx;
          if (slot.instIdx > pawMax) pawMax = slot.instIdx;
        } else {
          footDirty = true;
          if (slot.instIdx < footMin) footMin = slot.instIdx;
          if (slot.instIdx > footMax) footMax = slot.instIdx;
        }
        continue;
      }
      const fadeStart = slot.maxAge * 0.55;
      if (slot.age > fadeStart) {
        const t = 1 - (slot.age - fadeStart) / (slot.maxAge - fadeStart);
        d.position.set(slot.x, slot.y, slot.z);
        d.rotation.set(-Math.PI * 0.5, 0, slot.yaw);
        d.scale.setScalar(Math.max(0.01, slot.baseScale * t));
        d.updateMatrix();
        inst.setMatrixAt(slot.instIdx, d.matrix);
        if (slot.isPaw) {
          pawDirty = true;
          if (slot.instIdx < pawMin) pawMin = slot.instIdx;
          if (slot.instIdx > pawMax) pawMax = slot.instIdx;
        } else {
          footDirty = true;
          if (slot.instIdx < footMin) footMin = slot.instIdx;
          if (slot.instIdx > footMax) footMax = slot.instIdx;
        }
      }
    }
    const flushRange = (inst: THREE.InstancedMesh, minIdx: number, maxIdx: number) => {
      if (maxIdx < minIdx) return;
      const attr = inst.instanceMatrix;
      attr.clearUpdateRanges();
      attr.addUpdateRange(minIdx * 16, (maxIdx - minIdx + 1) * 16);
      attr.needsUpdate = true;
    };
    if (footDirty) flushRange(this.footInstanced, footMin, footMax);
    if (pawDirty) flushRange(this.pawInstanced, pawMin, pawMax);
    const impactDirty = this.impactDirty;
    if (this.impactMinIdx.length !== this.impactInstanced.length) {
      this.impactMinIdx = new Int32Array(this.impactInstanced.length);
      this.impactMaxIdx = new Int32Array(this.impactInstanced.length);
    }
    const impMin = this.impactMinIdx;
    const impMax = this.impactMaxIdx;
    for (let i = 0; i < impactDirty.length; i++) {
      impactDirty[i] = false;
      impMin[i] = 1e9;
      impMax[i] = -1;
    }
    for (let i = 0; i < this.impactPool.length; i++) {
      const slot = this.impactPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      const inst = this.impactInstanced[slot.poolIdx];
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        inst.setMatrixAt(slot.instIdx, this.hiddenMatrix);
        impactDirty[slot.poolIdx] = true;
        if (slot.instIdx < impMin[slot.poolIdx]) impMin[slot.poolIdx] = slot.instIdx;
        if (slot.instIdx > impMax[slot.poolIdx]) impMax[slot.poolIdx] = slot.instIdx;
        continue;
      }
      const fadeStart = slot.maxAge * 0.62;
      if (slot.age > fadeStart) {
        const t = 1 - (slot.age - fadeStart) / (slot.maxAge - fadeStart);
        const s = Math.max(0.01, slot.baseScale * t);
        d.position.set(slot.px, slot.py, slot.pz);
        d.rotation.set(slot.rx, slot.ry, slot.rz);
        d.scale.set(s, s, 1);
        d.updateMatrix();
        inst.setMatrixAt(slot.instIdx, d.matrix);
        impactDirty[slot.poolIdx] = true;
        if (slot.instIdx < impMin[slot.poolIdx]) impMin[slot.poolIdx] = slot.instIdx;
        if (slot.instIdx > impMax[slot.poolIdx]) impMax[slot.poolIdx] = slot.instIdx;
      }
    }
    for (let i = 0; i < impactDirty.length; i++) {
      if (impactDirty[i]) flushRange(this.impactInstanced[i], impMin[i], impMax[i]);
    }
    // Clean up blood splatters over time for performance (reuse persistent dirty flags + update ranges)
    const bloodDirty = this.bloodDirty;
    if (this.bloodMinIdx.length !== this.bloodInstanced.length) {
      this.bloodMinIdx = new Int32Array(this.bloodInstanced.length);
      this.bloodMaxIdx = new Int32Array(this.bloodInstanced.length);
    }
    const bMin = this.bloodMinIdx;
    const bMax = this.bloodMaxIdx;
    for (let i = 0; i < bloodDirty.length; i++) {
      bloodDirty[i] = false;
      bMin[i] = 1e9;
      bMax[i] = -1;
    }
    for (let i = 0; i < this.bloodSlots.length; i++) {
      const slot = this.bloodSlots[i];
      if (!slot.active) continue;
      slot.age += dt;
      const inst = this.bloodInstanced[slot.texIdx];
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        inst.setMatrixAt(slot.instIdx, this.hiddenMatrix);
        bloodDirty[slot.texIdx] = true;
        if (slot.instIdx < bMin[slot.texIdx]) bMin[slot.texIdx] = slot.instIdx;
        if (slot.instIdx > bMax[slot.texIdx]) bMax[slot.texIdx] = slot.instIdx;
        continue;
      }
      const fade = computeDecalFadeScale(slot.age, slot.maxAge);
      if (fade < 0.999) {
        const s = Math.max(0.01, slot.baseScale * fade);
        d.position.set(slot.px, slot.py, slot.pz);
        d.rotation.set(slot.rx, slot.ry, slot.rz);
        d.scale.set(s, s, 1);
        d.updateMatrix();
        inst.setMatrixAt(slot.instIdx, d.matrix);
        bloodDirty[slot.texIdx] = true;
        if (slot.instIdx < bMin[slot.texIdx]) bMin[slot.texIdx] = slot.instIdx;
        if (slot.instIdx > bMax[slot.texIdx]) bMax[slot.texIdx] = slot.instIdx;
      }
    }
    for (let ti = 0; ti < bloodDirty.length; ti++) {
      if (bloodDirty[ti]) flushRange(this.bloodInstanced[ti], bMin[ti], bMax[ti]);
    }
    // Clean up tire tracks over time (range-bounded GPU upload)
    let trackDirty = false;
    let tMin = 1e9;
    let tMax = -1;
    for (let i = 0; i < this.tireTrackSlots.length; i++) {
      const slot = this.tireTrackSlots[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        this.tireTrackInstanced.setMatrixAt(i, this.hiddenMatrix);
        trackDirty = true;
        if (i < tMin) tMin = i;
        if (i > tMax) tMax = i;
        continue;
      }
      const fade = computeDecalFadeScale(slot.age, slot.maxAge);
      if (fade < 0.999) {
        d.position.set(slot.x, slot.y, slot.z);
        d.rotation.set(-Math.PI * 0.5, 0, slot.yaw);
        d.scale.set(Math.max(0.01, fade), Math.max(0.01, fade), 1);
        d.updateMatrix();
        this.tireTrackInstanced.setMatrixAt(i, d.matrix);
        trackDirty = true;
        if (i < tMin) tMin = i;
        if (i > tMax) tMax = i;
      }
    }
    if (trackDirty) flushRange(this.tireTrackInstanced, tMin, tMax);
  }

  spawnTireTrack(x: number, y: number, z: number, yaw: number, surface: 'snow' | 'mud' | 'soil'): void {
    const MAX_TRACK = 96;
    const tint = surface === 'snow' ? 0x6f8496 : surface === 'mud' ? 0x261d14 : 0x3b2f22;
    const idx = this.trackCursor;
    this.trackCursor = (this.trackCursor + 1) % MAX_TRACK;
    if (idx < this.tireTrackSlots.length) {
      const slot = this.tireTrackSlots[idx];
      slot.x = x;
      slot.y = y + 0.012;
      slot.z = z;
      slot.yaw = yaw;
      slot.age = 0;
      slot.maxAge = TIRE_DECAL_TTL_SEC;
      slot.active = true;
    } else {
      this.tireTrackSlots.push({ x, y: y + 0.012, z, yaw, age: 0, maxAge: TIRE_DECAL_TTL_SEC, active: true });
    }
    const d = this.dummyObj;
    d.position.set(x, y + 0.012, z);
    d.rotation.set(-Math.PI * 0.5, 0, yaw);
    d.scale.set(1, 1, 1);
    d.updateMatrix();
    this.tireTrackInstanced.setMatrixAt(idx, d.matrix);
    this.tireTrackInstanced.setColorAt(idx, this.tmpColor.setHex(tint));
    if (idx + 1 > this.trackMaxCount) {
      this.trackMaxCount = idx + 1;
      this.tireTrackInstanced.count = this.trackMaxCount;
    }
    this.tireTrackInstanced.instanceMatrix.clearUpdateRanges();
    this.tireTrackInstanced.instanceMatrix.addUpdateRange(idx * 16, 16);
    this.tireTrackInstanced.instanceMatrix.needsUpdate = true;
    if (this.tireTrackInstanced.instanceColor) {
      this.tireTrackInstanced.instanceColor.clearUpdateRanges();
      this.tireTrackInstanced.instanceColor.addUpdateRange(idx * 3, 3);
      this.tireTrackInstanced.instanceColor.needsUpdate = true;
    }
  }

  removeDecalsAtVoxel(vx: number, vy: number, vz: number): void {
    const minX = vx * 0.5 - 0.05;
    const maxX = (vx + 1) * 0.5 + 0.05;
    const minY = vy * 0.5 - 0.05;
    const maxY = (vy + 1) * 0.5 + 0.05;
    const minZ = vz * 0.5 - 0.05;
    const maxZ = (vz + 1) * 0.5 + 0.05;

    const flushAttr = (inst: THREE.InstancedMesh, lo: number, hi: number) => {
      if (hi < lo) return;
      inst.instanceMatrix.clearUpdateRanges();
      inst.instanceMatrix.addUpdateRange(lo * 16, (hi - lo + 1) * 16);
      inst.instanceMatrix.needsUpdate = true;
    };
    if (this.bloodMinIdx.length !== this.bloodInstanced.length) {
      this.bloodMinIdx = new Int32Array(this.bloodInstanced.length);
      this.bloodMaxIdx = new Int32Array(this.bloodInstanced.length);
    }
    for (let i = 0; i < this.bloodDirty.length; i++) {
      this.bloodDirty[i] = false;
      this.bloodMinIdx[i] = 1e9;
      this.bloodMaxIdx[i] = -1;
    }
    for (const b of this.bloodSlots) {
      if (b.active && b.x >= minX && b.x <= maxX && b.y >= minY && b.y <= maxY && b.z >= minZ && b.z <= maxZ) {
        b.active = false;
        this.bloodInstanced[b.texIdx].setMatrixAt(b.instIdx, this.hiddenMatrix);
        this.bloodDirty[b.texIdx] = true;
        if (b.instIdx < this.bloodMinIdx[b.texIdx]) this.bloodMinIdx[b.texIdx] = b.instIdx;
        if (b.instIdx > this.bloodMaxIdx[b.texIdx]) this.bloodMaxIdx[b.texIdx] = b.instIdx;
      }
    }
    for (let i = 0; i < this.bloodDirty.length; i++) {
      if (this.bloodDirty[i]) flushAttr(this.bloodInstanced[i], this.bloodMinIdx[i], this.bloodMaxIdx[i]);
    }
    if (this.impactMinIdx.length !== this.impactInstanced.length) {
      this.impactMinIdx = new Int32Array(this.impactInstanced.length);
      this.impactMaxIdx = new Int32Array(this.impactInstanced.length);
    }
    const impactDirty = this.impactDirty;
    for (let i = 0; i < impactDirty.length; i++) {
      impactDirty[i] = false;
      this.impactMinIdx[i] = 1e9;
      this.impactMaxIdx[i] = -1;
    }
    for (const imp of this.impactPool) {
      if (imp.active && imp.x >= minX && imp.x <= maxX && imp.y >= minY && imp.y <= maxY && imp.z >= minZ && imp.z <= maxZ) {
        imp.active = false;
        this.impactInstanced[imp.poolIdx].setMatrixAt(imp.instIdx, this.hiddenMatrix);
        impactDirty[imp.poolIdx] = true;
        if (imp.instIdx < this.impactMinIdx[imp.poolIdx]) this.impactMinIdx[imp.poolIdx] = imp.instIdx;
        if (imp.instIdx > this.impactMaxIdx[imp.poolIdx]) this.impactMaxIdx[imp.poolIdx] = imp.instIdx;
      }
    }
    for (let i = 0; i < impactDirty.length; i++) {
      if (impactDirty[i]) flushAttr(this.impactInstanced[i], this.impactMinIdx[i], this.impactMaxIdx[i]);
    }
    let footDirty = false;
    let pawDirty = false;
    let fMin = 1e9, fMax = -1, pMin = 1e9, pMax = -1;
    for (const f of this.footSlots) {
      if (f.active && f.x >= minX && f.x <= maxX && f.y >= minY && f.y <= maxY && f.z >= minZ && f.z <= maxZ) {
        f.active = false;
        const inst = f.isPaw ? this.pawInstanced : this.footInstanced;
        inst.setMatrixAt(f.instIdx, this.hiddenMatrix);
        if (f.isPaw) {
          pawDirty = true;
          if (f.instIdx < pMin) pMin = f.instIdx;
          if (f.instIdx > pMax) pMax = f.instIdx;
        } else {
          footDirty = true;
          if (f.instIdx < fMin) fMin = f.instIdx;
          if (f.instIdx > fMax) fMax = f.instIdx;
        }
      }
    }
    if (footDirty) flushAttr(this.footInstanced, fMin, fMax);
    if (pawDirty) flushAttr(this.pawInstanced, pMin, pMax);
    let trackDirty = false;
    let tMin = 1e9, tMax = -1;
    for (let i = 0; i < this.tireTrackSlots.length; i++) {
      const t = this.tireTrackSlots[i];
      if (t.active && t.x >= minX && t.x <= maxX && t.y >= minY && t.y <= maxY && t.z >= minZ && t.z <= maxZ) {
        t.active = false;
        this.tireTrackInstanced.setMatrixAt(i, this.hiddenMatrix);
        trackDirty = true;
        if (i < tMin) tMin = i;
        if (i > tMax) tMax = i;
      }
    }
    if (trackDirty) flushAttr(this.tireTrackInstanced, tMin, tMax);
  }

  clearBlood(): void {
    for (const b of this.bloodSlots) {
      b.active = false;
    }
    for (let i = 0; i < this.bloodInstanced.length; i++) {
      const inst = this.bloodInstanced[i];
      for (let j = 0; j < MAX_BLOOD_DECALS; j++) inst.setMatrixAt(j, this.hiddenMatrix);
      inst.count = 0;
      inst.instanceMatrix.needsUpdate = true;
      this.bloodTexCursors[i] = 0;
      this.bloodActiveMax[i] = 0;
    }
    for (const imp of this.impactPool) {
      imp.active = false;
      imp.age = 0;
    }
    for (let i = 0; i < this.impactInstanced.length; i++) {
      const inst = this.impactInstanced[i];
      for (let j = 0; j < MAX_IMPACT_DECALS; j++) inst.setMatrixAt(j, this.hiddenMatrix);
      inst.count = 0;
      inst.instanceMatrix.needsUpdate = true;
      this.impactTexCursors[i] = 0;
      this.impactActiveMax[i] = 0;
    }
    for (const f of this.footSlots) {
      f.active = false;
      f.age = 0;
    }
    for (let j = 0; j < 128; j++) {
      this.footInstanced.setMatrixAt(j, this.hiddenMatrix);
      this.pawInstanced.setMatrixAt(j, this.hiddenMatrix);
    }
    this.footInstanced.count = 0;
    this.pawInstanced.count = 0;
    this.footInstanced.instanceMatrix.needsUpdate = true;
    this.pawInstanced.instanceMatrix.needsUpdate = true;
    for (const t of this.tireTrackSlots) {
      t.active = false;
    }
    for (let j = 0; j < 96; j++) {
      this.tireTrackInstanced.setMatrixAt(j, this.hiddenMatrix);
    }
    this.tireTrackInstanced.count = 0;
    this.tireTrackInstanced.instanceMatrix.needsUpdate = true;
    this.bloodCursor = 0;
    this.impactCursor = 0;
    this.footCursor = 0;
    this.footInstCursor = 0;
    this.pawInstCursor = 0;
    this.footMaxCount = 0;
    this.pawMaxCount = 0;
    this.trackMaxCount = 0;
    this.trackCursor = 0;
  }

  dispose(): void {
    this.bloodGeo.dispose();
    this.impactGeo.dispose();
    this.footprintGeo.dispose();
    this.tireTrackGeo.dispose();
    this.wallGeo.dispose();
    this.footprintTex.dispose();
    this.pawPrintTex.dispose();
    this.tireTrackTex.dispose();
    for (const t of this.bloodTextures) t.dispose();
    for (const t of this.bulletDecalTextures) t.dispose();
    for (const t of this.meleeDecalTextures) t.dispose();
    for (const m of Object.values(this.wallMats)) m.dispose();
    for (const t of Object.values(this.wallTextures)) t.dispose();
    for (const m of this.bloodInstMats) m.dispose();
    for (const inst of this.bloodInstanced) inst.dispose();
    for (const m of this.impactInstMats) m.dispose();
    for (const inst of this.impactInstanced) inst.dispose();
    this.footMat.dispose();
    this.pawMat.dispose();
    this.tireTrackMat.dispose();
    this.footInstanced.dispose();
    this.pawInstanced.dispose();
    this.tireTrackInstanced.dispose();
    for (const wInst of Object.values(this.wallInstanced)) wInst.dispose();
    while (this.wallGroup.children.length > 0) {
      this.wallGroup.remove(this.wallGroup.children[0]);
    }
    if (this.group.parent) this.group.parent.remove(this.group);
    this.seenWallKeys.clear();
  }
}