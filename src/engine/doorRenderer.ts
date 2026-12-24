/**
 * Smooth Animated Hinged 3D Door Leaf Renderer
 *
 * Scans loaded subchunks around the player for interactive hinged doors
 * (Pine Door Panel, Iron Bunker Door, Vault Blast Door) and renders articulated
 * jamb-hinged 3D door leaves with smooth 88-degree swinging animation!
 */

import * as THREE from 'three';
import { BLOCK_IDS, getBlockTrait } from '../sim/catalog';
import { CHUNKS_Y, HalfVoxelWorld, SUBCHUNK_SIZE, VOXEL_SIZE } from '../sim/voxelWorld';
import { computeVaultDoorGeometryMetrics, DoorHeightClass, getDoorTextureMetrics } from '../sim/doorMetrics';
import { makePixelatedRoughnessMap, makePixelatedRoughnessMapFromCanvas } from './pixelMaterials';
import { disposeBatchedGroup, mergeStaticGroupByMaterial } from './meshBatcher';

interface DoorLeafNode {
  key: string;
  vx: number;
  vy: number;
  vz: number;
  pivot: THREE.Group;
  wheelPivots?: THREE.Group[];
  style: 'pine' | 'iron' | 'vault';
  closedAngle: number;
  openAngle: number;
  currentAngle: number;
  targetOpen: boolean;
  lastAppliedAngle: number;
  wheelAngle: number;
  checkAccum: number;
}

interface TrapdoorNode {
  key: string;
  vx: number;
  vy: number;
  vz: number;
  pivot: THREE.Group;
  style: 'wood' | 'vault';
  currentAngle: number;
  targetOpen: boolean;
  lastAppliedAngle: number;
  checkAccum: number;
}

function makeDoorTex(
  baseHex: number,
  trimHex: number,
  accentHex: number,
  style: 'pine' | 'iron' | 'vault' = 'pine',
  texW = 16,
  texH = 64,
  heightBlocks: DoorHeightClass = 4,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = Math.max(12, Math.round(texW));
  c.height = Math.max(24, Math.round(texH));
  const W = c.width;
  const H = c.height;
  const ctx = c.getContext('2d');
  if (ctx) {
    const r = (baseHex >> 16) & 255;
    const g = (baseHex >> 8) & 255;
    const b = baseHex & 255;
    const tr = (trimHex >> 16) & 255;
    const tg = (trimHex >> 8) & 255;
    const tb = trimHex & 255;
    const hash = (x: number, y: number) => {
      let n = (x * 374761 + y * 668265) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const px = (x: number, y: number, cr: number, cg: number, cb: number) => {
      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, Math.round(cr)))},${Math.max(0, Math.min(255, Math.round(cg)))},${Math.max(0, Math.min(255, Math.round(cb)))})`;
      ctx.fillRect(x, y, 1, 1);
    };

    // Purpose-authored blueprints for exact 1×2 (16×32), 1×3 (16×48), and 1×4 (16×64) door proportions!
    const frameX = W >= 24 ? 3 : 2;
    const frameY = 2;
    const inX0 = frameX + 1;
    const inX1 = Math.max(inX0 + 2, W - 1 - inX0);
    const innerSpan = Math.max(1, inX1 - inX0 + 1);
    const plankStep = Math.max(3, Math.round(innerSpan / 3));

    const hasMidRail = heightBlocks >= 3;
    const midY0 = heightBlocks === 3 ? 19 : 28;
    const midY1 = heightBlocks === 3 ? 22 : 32;
    const upY0 = frameY + 2;
    const upY1 = hasMidRail ? midY0 - 2 : H - frameY - 3;
    const loY0 = hasMidRail ? midY1 + 2 : H;
    const loY1 = hasMidRail ? H - frameY - 3 : H - 1;
    const hingeRows = heightBlocks === 2 ? [5, H - 7] : heightBlocks === 3 ? [7, H - 9] : [9, 30, H - 11];
    const strapLen = Math.min(Math.round(W * 0.42), 9);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = (hash(x, y) - 0.5) * 16;
        const border = x < frameX || x >= W - frameX || y < frameY || y >= H - frameY;
        const midRail = hasMidRail && y >= midY0 && y <= midY1;
        const upperInset = x >= inX0 && x <= inX1 && y >= upY0 && y <= upY1;
        const lowerInset = hasMidRail && x >= inX0 && x <= inX1 && y >= loY0 && y <= loY1;
        const upperBevelTop = upperInset && (y === upY0 || x === inX0);
        const upperBevelBot = upperInset && (y === upY1 || x === inX1);
        const lowerBevelTop = lowerInset && (y === loY0 || x === inX0);
        const lowerBevelBot = lowerInset && (y === loY1 || x === inX1);
        const wearStart = H - Math.min(10, Math.round(H * 0.16));
        const wear = y > wearStart ? ((y - wearStart) / Math.max(1, H - wearStart)) * -16 : 0;
        let cr = r + n + wear;
        let cg = g + n + wear;
        let cb = b + n + wear;

        if (style === 'pine') {
          const grain = Math.sin(y * 0.2 + Math.floor(x / 4) * 2.1) * 7 + (hash(x >> 1, y >> 2) - 0.5) * 10;
          const relX = x - inX0;
          const plankSeam = (upperInset || lowerInset) && relX > 0 && relX < innerSpan - 1 && relX % plankStep === 0;
          if (border || midRail) {
            cr = tr + grain * 0.55; cg = tg + grain * 0.55; cb = tb + grain * 0.55;
          } else if (plankSeam) {
            cr = tr * 0.72; cg = tg * 0.72; cb = tb * 0.72;
          } else if (upperInset || lowerInset) {
            cr = r * 0.9 + grain; cg = g * 0.9 + grain; cb = b * 0.9 + grain;
            if (upperBevelTop || lowerBevelTop) { cr -= 26; cg -= 20; cb -= 15; }
            if (upperBevelBot || lowerBevelBot) { cr += 18; cg += 13; cb += 9; }
          } else {
            cr += grain * 0.65; cg += grain * 0.65; cb += grain * 0.65;
          }
          // Forged iron strap hinges sized per 1×2 / 1×3 / 1×4 blueprint
          for (const hy of hingeRows) {
            if (y >= hy && y <= hy + 1 && x >= 1 && x <= strapLen) {
              cr = 44 + n * 0.4; cg = 46 + n * 0.4; cb = 50 + n * 0.4;
              if (x === 2 || x === strapLen - 1) { cr = 92; cg = 96; cb = 102; }
            }
          }
        } else if (style === 'iron') {
          const brush = (hash(x >> 2, y) - 0.5) * 12;
          if (border || midRail) {
            cr = tr + brush; cg = tg + brush; cb = tb + brush;
          } else if (upperInset || lowerInset) {
            cr = r * 0.88 + brush; cg = g * 0.88 + brush; cb = b * 0.88 + brush;
            if (upperBevelTop || lowerBevelTop) { cr -= 20; cg -= 20; cb -= 20; }
            if (upperBevelBot || lowerBevelBot) { cr += 18; cg += 18; cb += 18; }
          } else {
            cr += brush; cg += brush; cb += brush;
          }
          // Observation slit tailored per 1×2 / 1×3 / 1×4 height class
          const slitHalfW = Math.max(2, Math.min(4, Math.floor((inX1 - inX0) * 0.34)));
          const cx = Math.floor(W * 0.5);
          const sy0 = heightBlocks === 2 ? 6 : upY0 + 2;
          const slitH = heightBlocks === 2 ? 4 : heightBlocks === 3 ? 6 : 8;
          const sy1 = Math.min(upY1 - 2, sy0 + slitH);
          if (x >= cx - slitHalfW && x <= cx + slitHalfW && y >= sy0 && y <= sy1) {
            const isGrid = (x - (cx - slitHalfW)) % 2 === 0 || (y - sy0) % 3 === 0;
            if (isGrid) { cr = 34; cg = 40; cb = 46; }
            else { cr = 20; cg = 30; cb = 36; }
          }
          // Corner rivets
          const rxL = frameX;
          const rxR = W - 1 - frameX;
          if (
            (x === rxL || x === rxR) &&
            (y === frameY + 1 || y === H - frameY - 2 || (hasMidRail && (y === midY0 - 1 || y === midY1 + 1)))
          ) {
            cr = 136; cg = 148; cb = 156;
          }
        } else {
          // Vault Blast Door: dark ribbed armored steel bulkhead + crisp perimeter rivets + tight bottom caution strip
          const bottomStripeY = H - 3;
          const panelSeamY = hasMidRail ? Math.round((midY0 + midY1) * 0.5) : Math.round(H * 0.5);
          const platePad = border;
          if (y >= bottomStripeY && !platePad) {
            const stripe = ((x + y) >> 1) % 2 === 0;
            cr = stripe ? 186 : 36;
            cg = stripe ? 138 : 38;
            cb = stripe ? 42 : 42;
          } else if (platePad) {
            cr = tr + n * 0.35;
            cg = tg + n * 0.35;
            cb = tb + n * 0.35;
          } else if (y === panelSeamY || y === panelSeamY + 1) {
            cr = tr * 0.8; cg = tg * 0.8; cb = tb * 0.8;
          } else if ((x === frameX || x === W - 1 - frameX) && y % 6 === 2) {
            cr = 142; cg = 154; cb = 164;
          } else {
            const brush = (hash(x, y >> 1) - 0.5) * 9;
            cr = r + brush + wear * 0.6;
            cg = g + brush + wear * 0.6;
            cb = b + brush + wear * 0.6;
          }
        }
        px(x, y, cr, cg, cb);
      }
    }

    // Non-vault doors get a crisp physical-pixel lock escutcheon scaled per 1×2 / 1×3 / 1×4 height
    if (style !== 'vault') {
      const ar = (accentHex >> 16) & 255;
      const ag = (accentHex >> 8) & 255;
      const ab = accentHex & 255;
      const plateW = 3;
      const plateH = heightBlocks === 2 ? 5 : heightBlocks === 3 ? 6 : 7;
      const lx = Math.max(frameX + 1, W - frameX - plateW);
      const ly = heightBlocks === 2 ? Math.round(H * 0.45) : midY0 - 1;
      ctx.fillStyle = `rgb(${Math.round(ar * 0.65)},${Math.round(ag * 0.65)},${Math.round(ab * 0.65)})`;
      ctx.fillRect(lx, ly, plateW, plateH);
      ctx.fillStyle = `rgb(${ar},${ag},${ab})`;
      ctx.fillRect(lx + 1, ly + 1, 1, 2);
      ctx.fillStyle = '#181412';
      ctx.fillRect(lx + 1, ly + plateH - 2, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  // Downscale to crisp chunky voxel-block pixel density matching 16x16 .wytex blocks
  if (typeof document !== 'undefined' && W > 8 && H > 16) {
    const lowW = Math.max(8, Math.round(W * 0.5));
    const lowH = Math.max(16, Math.round(H * 0.5));
    const lowC = document.createElement('canvas');
    lowC.width = lowW;
    lowC.height = lowH;
    const lowCtx = lowC.getContext('2d');
    if (lowCtx) {
      lowCtx.imageSmoothingEnabled = false;
      lowCtx.drawImage(c, 0, 0, lowW, lowH);
      tex.image = lowC;
    }
  }
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  return tex;
}

function makeDoorSideTex(trimHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    const r = (trimHex >> 16) & 255;
    const g = (trimHex >> 8) & 255;
    const b = trimHex & 255;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 4; x++) {
        const n = (((x * 19 + y * 37) & 7) - 3) * 3;
        const cr = Math.max(0, Math.min(255, r + n));
        const cg = Math.max(0, Math.min(255, g + n));
        const cb = Math.max(0, Math.min(255, b + n));
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  return tex;
}

export class DoorSceneRenderer {
  readonly group = new THREE.Group();
  private readonly leaves = new Map<string, DoorLeafNode>();
  private readonly trapdoors = new Map<string, TrapdoorNode>();
  private readonly activeIds = new Set<string>();
  private readonly activeTrapIds = new Set<string>();
  private readonly subchunkCache = new Map<string, Array<{ vx: number; vy: number; vz: number }>>();
  private scanTimer = 0;
  private lastPlayerCx = NaN;
  private lastPlayerCz = NaN;
  private readonly mats: Record<'pine' | 'iron' | 'vault', THREE.MeshStandardMaterial>;
  private readonly sideMats: Record<'pine' | 'iron' | 'vault', THREE.MeshStandardMaterial>;
  private readonly trapMats: Record<'wood' | 'vault', THREE.MeshStandardMaterial>;
  private readonly handleMat = new THREE.MeshStandardMaterial({ color: 0xcfa44e, roughnessMap: makePixelatedRoughnessMap(16, 0.36, 0.24, 53, 4), roughness: 1.0, metalness: 0.72 });
  private readonly vaultWheelMat = new THREE.MeshStandardMaterial({ color: 0xd08d47, roughnessMap: makePixelatedRoughnessMap(16, 0.48, 0.22, 67, 4), roughness: 1.0, metalness: 0.42 });
  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  private readonly vaultWheelRingGeo = new THREE.TorusGeometry(0.095, 0.017, 4, 8);
  private readonly leafGeoCache = new Map<string, THREE.BoxGeometry>();
  private readonly leafMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly trapGeoCache = new Map<string, THREE.BoxGeometry>();
  private readonly vaultSubGeoCache = new Map<string, THREE.BufferGeometry>();

  forceScan(): void {
    this.scanTimer = 0;
    this.subchunkCache.clear();
  }

  /** Invalidates one subchunk's door cache so newly streamed or edited chunks appear immediately. */
  invalidateSubchunk(cx: number, cy: number, cz: number): void {
    this.subchunkCache.delete(`${cx},${cy},${cz}`);
    this.scanTimer = 0;
  }

  /** Clears stale caches and forces an immediate rescan for a fresh world session. */
  reset(): void {
    for (const node of this.leaves.values()) {
      this.group.remove(node.pivot);
      disposeBatchedGroup(node.pivot);
    }
    this.leaves.clear();
    for (const node of this.trapdoors.values()) {
      this.group.remove(node.pivot);
      disposeBatchedGroup(node.pivot);
    }
    this.trapdoors.clear();
    this.subchunkCache.clear();
    this.lastPlayerCx = NaN;
    this.lastPlayerCz = NaN;
    this.scanTimer = 0;
  }

  /** Immediately updates matching hinged door leaves at (vx, vy, vz) so player/NPC toggles animate on the very next frame. */
  setDoorOpenImmediate(vx: number, vy: number, vz: number, open: boolean): void {
    for (const node of this.leaves.values()) {
      if (node.vx === vx && node.vz === vz && Math.abs(node.vy - vy) <= 3) {
        node.targetOpen = open;
        node.checkAccum = 0.2;
      }
    }
    for (const node of this.trapdoors.values()) {
      if (node.vy === vy && Math.abs(node.vx - vx) <= 1 && Math.abs(node.vz - vz) <= 1) {
        node.targetOpen = open;
        node.checkAccum = 0.2;
      }
    }
  }

  /** Removes evicted subchunk entries so door coordinate caches stay bounded during long exploration. */
  evictSubchunk(cx: number, cy: number, cz: number): void {
    this.subchunkCache.delete(`${cx},${cy},${cz}`);
  }

  /** Removes all cached subchunk entries belonging to an evicted chunk column. */
  evictColumn(cx: number, cz: number): void {
    for (let cy = 0; cy < CHUNKS_Y; cy++) {
      this.subchunkCache.delete(`${cx},${cy},${cz}`);
    }
  }

  private static makeTrapdoorTex(style: 'wood' | 'vault'): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (style === 'vault') {
      ctx.fillStyle = '#4c5964';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#333d45';
      ctx.fillRect(0, 0, 32, 3);
      ctx.fillRect(0, 29, 32, 3);
      ctx.fillRect(0, 0, 3, 32);
      ctx.fillRect(29, 0, 3, 32);
      ctx.fillStyle = '#5c6b78';
      ctx.fillRect(4, 4, 24, 24);
      for (let i = 3; i < 29; i += 4) {
        ctx.fillStyle = (i >> 2) % 2 === 0 ? '#c99438' : '#262b30';
        ctx.fillRect(i, 2, 3, 2);
        ctx.fillRect(i, 28, 3, 2);
      }
      ctx.fillStyle = '#3e4a54';
      ctx.fillRect(15, 5, 2, 22);
      ctx.fillRect(5, 15, 22, 2);
      ctx.fillStyle = '#738594';
      for (let y = 6; y < 26; y += 4) {
        for (let x = 6; x < 26; x += 4) {
          if (Math.abs(x - 15) > 2 && Math.abs(y - 15) > 2) ctx.fillRect(x, y, 2, 1);
        }
      }
      ctx.fillStyle = '#8b9ba8';
      for (const rx of [5, 25]) {
        for (const ry of [5, 25]) {
          ctx.fillRect(rx, ry, 2, 2);
        }
      }
      ctx.strokeStyle = '#2d363d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(16, 16, 6, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#6e492b';
      ctx.fillRect(0, 0, 32, 32);
      for (let y = 0; y < 32; y += 8) {
        ctx.fillStyle = y % 16 === 0 ? '#785030' : '#664226';
        ctx.fillRect(2, y + 1, 28, 6);
        ctx.fillStyle = '#472c18';
        ctx.fillRect(2, y, 28, 1);
      }
      ctx.strokeStyle = '#422917';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, 29, 29);
      ctx.fillStyle = '#52341d';
      ctx.fillRect(2, 5, 28, 3);
      ctx.fillRect(2, 24, 28, 3);
      ctx.fillStyle = '#363c42';
      ctx.fillRect(6, 1, 3, 9);
      ctx.fillRect(23, 1, 3, 9);
    }
    const tex = new THREE.CanvasTexture(canvas);
    // Match chunky 16x16 voxel block art style (half-res nearest-neighbor trapdoor lid)
    if (typeof document !== 'undefined') {
      const lowC = document.createElement('canvas');
      lowC.width = 16;
      lowC.height = 16;
      const lowCtx = lowC.getContext('2d');
      if (lowCtx) {
        lowCtx.imageSmoothingEnabled = false;
        lowCtx.drawImage(canvas, 0, 0, 16, 16);
        tex.image = lowC;
      }
    }
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private readonly trapSideMats: Record<'wood' | 'vault', THREE.MeshStandardMaterial>;

  private static makeTrapdoorSideTex(style: 'wood' | 'vault'): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    // High-density 64×4 edge strip so 0.08m thin trapdoor side matches 32px/m voxel density (ZERO stretched pixels!)
    canvas.width = 32;
    canvas.height = 4;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (style === 'vault') {
      ctx.fillStyle = '#3b464f';
      ctx.fillRect(0, 0, 32, 4);
      ctx.fillStyle = '#586773';
      ctx.fillRect(0, 1, 32, 1);
      ctx.fillStyle = '#252c32';
      ctx.fillRect(0, 3, 32, 1);
      for (let x = 2; x < 30; x += 6) {
        ctx.fillStyle = '#8b9ba8';
        ctx.fillRect(x, 1, 1, 1);
      }
      ctx.fillStyle = '#c4923a';
      ctx.fillRect(14, 1, 3, 2);
    } else {
      ctx.fillStyle = '#5a3a21';
      ctx.fillRect(0, 0, 32, 4);
      ctx.fillStyle = '#704a2b';
      ctx.fillRect(0, 1, 32, 1);
      ctx.fillStyle = '#4a2f1a';
      ctx.fillRect(0, 2, 32, 1);
      ctx.fillStyle = '#3b2413';
      ctx.fillRect(0, 3, 32, 1);
      for (let x = 0; x < 32; x += 7) {
        ctx.fillStyle = '#442a16';
        ctx.fillRect(x, 0, 1, 4);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  constructor(scene: THREE.Scene) {
    const roughFor = (t: THREE.CanvasTexture | null, base: number, spread: number, seed: number) =>
      t && t.image instanceof HTMLCanvasElement
        ? makePixelatedRoughnessMapFromCanvas(t.image, base, spread, seed, 5)
        : makePixelatedRoughnessMap(16, base, spread, seed, 5);
    const ironTex = makeDoorTex(0x525c64, 0x30383e, 0x9ab0bd, 'iron');
    const vaultTex = makeDoorTex(0x5c6d7a, 0x34404a, 0xdf9f49, 'vault');
    const ironSideTex = makeDoorSideTex(0x343c42);
    const vaultSideTex = makeDoorSideTex(0x37424b);
    const vaultTrapTex = DoorSceneRenderer.makeTrapdoorTex('vault');
    const vaultTrapSideTex = DoorSceneRenderer.makeTrapdoorSideTex('vault');
    this.mats = {
      pine: new THREE.MeshStandardMaterial({ map: makeDoorTex(0x7f5534, 0x4b2f1a, 0xd4ab52, 'pine'), roughness: 0.84 }),
      iron: new THREE.MeshStandardMaterial({ map: ironTex, roughnessMap: roughFor(ironTex, 0.48, 0.32, 13), roughness: 1.0, metalness: 0.64 }),
      vault: new THREE.MeshStandardMaterial({ map: vaultTex, roughnessMap: roughFor(vaultTex, 0.52, 0.28, 29), roughness: 1.0, metalness: 0.36 }),
    };
    this.sideMats = {
      pine: new THREE.MeshStandardMaterial({ map: makeDoorSideTex(0x4f321c), roughness: 0.86 }),
      iron: new THREE.MeshStandardMaterial({ map: ironSideTex, roughnessMap: roughFor(ironSideTex, 0.52, 0.28, 37), roughness: 1.0, metalness: 0.62 }),
      vault: new THREE.MeshStandardMaterial({ map: vaultSideTex, roughnessMap: roughFor(vaultSideTex, 0.54, 0.26, 43), roughness: 1.0, metalness: 0.36 }),
    };
    this.trapMats = {
      wood: new THREE.MeshStandardMaterial({ map: DoorSceneRenderer.makeTrapdoorTex('wood'), roughness: 0.86 }),
      vault: new THREE.MeshStandardMaterial({ map: vaultTrapTex, roughnessMap: roughFor(vaultTrapTex, 0.50, 0.28, 59), roughness: 1.0, metalness: 0.42 }),
    };
    this.trapSideMats = {
      wood: new THREE.MeshStandardMaterial({ map: DoorSceneRenderer.makeTrapdoorSideTex('wood'), roughness: 0.86 }),
      vault: new THREE.MeshStandardMaterial({ map: vaultTrapSideTex, roughnessMap: roughFor(vaultTrapSideTex, 0.48, 0.28, 73), roughness: 1.0, metalness: 0.48 }),
    };
    scene.add(this.group);
  }

  private getLeafFaceMaterial(style: 'pine' | 'iron' | 'vault', leafW: number, heightM: number): THREE.MeshStandardMaterial {
    // Explicit 1×2 (16×32), 1×3 (16×48), and 1×4 (16×64) textures at exact 32px/m voxel density!
    const { heightBlocks, texW, texH, variant } = getDoorTextureMetrics(leafW, heightM);
    const key = `${style}_${variant}_${texW}x${texH}`;
    let mat = this.leafMatCache.get(key);
    if (!mat) {
      if (style === 'pine') {
        const tex = makeDoorTex(0x7f5534, 0x4b2f1a, 0xd4ab52, 'pine', texW, texH, heightBlocks);
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.84 });
      } else if (style === 'iron') {
        const tex = makeDoorTex(0x525c64, 0x30383e, 0x9ab0bd, 'iron', texW, texH, heightBlocks);
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughnessMap: makePixelatedRoughnessMapFromCanvas(tex.image as HTMLCanvasElement, 0.48, 0.32, 13, 5),
          roughness: 1.0,
          metalness: 0.64,
        });
      } else {
        const tex = makeDoorTex(0x5c6d7a, 0x34404a, 0xdf9f49, 'vault', texW, texH, heightBlocks);
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughnessMap: makePixelatedRoughnessMapFromCanvas(tex.image as HTMLCanvasElement, 0.52, 0.28, 29, 5),
          roughness: 1.0,
          metalness: 0.36,
        });
      }
      this.leafMatCache.set(key, mat);
    }
    return mat;
  }

  private getLeafGeometry(leafW: number, heightM: number, thick: number): THREE.BoxGeometry {
    const key = `${leafW.toFixed(3)}_${heightM.toFixed(3)}_${thick.toFixed(3)}`;
    let geo = this.leafGeoCache.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(leafW, heightM, thick);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      // BoxGeometry faces: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z(front), 5:-Z(back)
      // Side texture is 4×16 (0.125m × 0.5m at 32px/m). Keep texel density square on ALL edges!
      const setQuadUv = (faceIdx: number, uMax: number, vMax: number) => {
        const b = faceIdx * 4;
        uv.setXY(b + 0, 0, vMax);
        uv.setXY(b + 1, uMax, vMax);
        uv.setXY(b + 2, 0, 0);
        uv.setXY(b + 3, uMax, 0);
      };
      const setQuadUvRotated = (faceIdx: number, uMax: number, vMax: number) => {
        // Rotate 90° so the 16px grain runs along the wide X edge (leafW) and 4px across thin Z (thick)
        const b = faceIdx * 4;
        uv.setXY(b + 0, 0, 0);
        uv.setXY(b + 1, 0, vMax);
        uv.setXY(b + 2, uMax, 0);
        uv.setXY(b + 3, uMax, vMax);
      };
      const sideU = Math.max(0.5, thick / 0.125);
      const sideV = Math.max(0.5, heightM / 0.5);
      const topU = Math.max(0.5, thick / 0.125);
      const topV = Math.max(0.5, leafW / 0.5);
      setQuadUv(0, sideU, sideV);
      setQuadUv(1, sideU, sideV);
      setQuadUvRotated(2, topU, topV);
      setQuadUvRotated(3, topU, topV);
      setQuadUv(4, 1, 1);
      setQuadUv(5, 1, 1);
      uv.needsUpdate = true;
      this.leafGeoCache.set(key, geo);
    }
    return geo;
  }

  private getCachedVaultGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let geo = this.vaultSubGeoCache.get(key);
    if (!geo) {
      geo = factory();
      this.vaultSubGeoCache.set(key, geo);
    }
    return geo;
  }

  private createLeafMesh(style: 'pine' | 'iron' | 'vault', heightM: number, leafW = VOXEL_SIZE): { pivot: THREE.Group; wheelPivots?: THREE.Group[] } {
    const pivot = new THREE.Group();
    const thick = style === 'vault' ? 0.14 : style === 'iron' ? 0.11 : 0.085;
    const faceMat = this.getLeafFaceMaterial(style, leafW, heightM);
    const edgeMat = this.sideMats[style];
    const geo = this.getLeafGeometry(leafW, heightM, thick);

    const panel = new THREE.Mesh(geo, [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, faceMat]);
    panel.position.set(leafW * 0.5, heightM * 0.5, 0);
    panel.castShadow = false;
    panel.receiveShadow = true;
    pivot.add(panel);

    if (style === 'vault') {
      // Chunky voxel-style vault blast door hardware (low-segment blocky disc/ring/bolts matching .wytex blocks)
      const m = computeVaultDoorGeometryMetrics(leafW, heightM, thick);
      const discGeo = this.getCachedVaultGeo(
        `disc_${m.discRadius.toFixed(3)}_${m.discDepth.toFixed(3)}`,
        () => new THREE.CylinderGeometry(m.discRadius, m.discRadius, m.discDepth, 8),
      );
      const ringGeo = this.getCachedVaultGeo(
        `ring_${m.ringRadius.toFixed(3)}_${m.ringTube.toFixed(3)}`,
        () => new THREE.TorusGeometry(m.ringRadius, m.ringTube, 4, 8),
      );
      const wheelGeo = this.getCachedVaultGeo(
        `wheel_${m.wheelRadius.toFixed(3)}_${m.wheelTube.toFixed(3)}`,
        () => new THREE.TorusGeometry(m.wheelRadius, m.wheelTube, 4, 8),
      );
      const spindleGeo = this.getCachedVaultGeo(
        `spindle_${m.spindleRadius.toFixed(3)}_${m.spindleLen.toFixed(3)}`,
        () => new THREE.BoxGeometry(m.spindleRadius * 1.8, m.spindleLen, m.spindleRadius * 1.8),
      );

      const wheelPivots: THREE.Group[] = [];
      for (const faceSign of [1, -1] as const) {
        // Chunky flat armor plate
        const plate = new THREE.Mesh(this.unitBox, this.sideMats.vault);
        plate.scale.set(m.plateW, m.plateH, m.plateDepth);
        plate.position.set(m.centerX, m.centerY, faceSign * m.plateZ);
        pivot.add(plate);

        // Octagonal chunky locking disc
        const disc = new THREE.Mesh(discGeo, this.mats.vault);
        disc.rotation.x = Math.PI * 0.5;
        disc.rotation.y = Math.PI / 8;
        disc.position.set(m.centerX, m.centerY, faceSign * m.discZ);
        pivot.add(disc);

        // Chunky 8-sided pressure collar
        const ring = new THREE.Mesh(ringGeo, this.sideMats.vault);
        ring.rotation.z = Math.PI / 8;
        ring.position.set(m.centerX, m.centerY, faceSign * m.ringZ);
        pivot.add(ring);

        // 4 cardinal blocky steel locking bolts (cleaner voxel silhouette)
        for (let b = 0; b < 4; b++) {
          const ang = (b / 4) * Math.PI * 2;
          const bolt = new THREE.Mesh(this.unitBox, this.vaultWheelMat);
          bolt.scale.set(m.boltSize * 1.05, m.boltSize * 1.25, m.boltDepth);
          bolt.position.set(
            m.centerX + Math.cos(ang) * m.boltRadius,
            m.centerY + Math.sin(ang) * m.boltRadius,
            faceSign * m.boltZ,
          );
          bolt.rotation.z = ang + Math.PI * 0.5;
          pivot.add(bolt);
        }

        // Square spindle shaft connecting disc cleanly to blocky valve wheel
        const spindle = new THREE.Mesh(spindleGeo, this.sideMats.vault);
        spindle.rotation.x = Math.PI * 0.5;
        spindle.position.set(m.centerX, m.centerY, faceSign * m.spindleZ);
        pivot.add(spindle);

        // Rotating chunky brass-and-steel valve wheel handle
        const wPivot = new THREE.Group();
        wPivot.position.set(m.centerX, m.centerY, faceSign * m.wheelZ);
        const wRing = new THREE.Mesh(wheelGeo, this.vaultWheelMat);
        wPivot.add(wRing);
        for (let s = 0; s < 2; s++) {
          const spoke = new THREE.Mesh(this.unitBox, this.vaultWheelMat);
          spoke.scale.set(m.spokeLen, m.spokeThick * 1.2, m.spokeThick * 1.2);
          spoke.rotation.z = (s / 2) * Math.PI;
          wPivot.add(spoke);
        }
        const hub = new THREE.Mesh(this.unitBox, this.sideMats.vault);
        hub.scale.set(m.hubSize, m.hubSize, m.hubDepth);
        hub.position.z = faceSign * (m.hubZ - m.wheelZ);
        wPivot.add(hub);

        mergeStaticGroupByMaterial(wPivot, { minShadowExtent: 0.25 });
        pivot.add(wPivot);
        wheelPivots.push(wPivot);
      }
      mergeStaticGroupByMaterial(pivot, { exclude: new Set<THREE.Object3D>(wheelPivots), minShadowExtent: 0.3 });
      return { pivot, wheelPivots };
    } else {
      const knob = new THREE.Mesh(this.unitBox, this.handleMat);
      knob.scale.set(0.055, 0.055, thick + 0.045);
      knob.position.set(leafW * 0.8, Math.min(heightM * 0.48, 0.95), 0);
      pivot.add(knob);
    }

    return { pivot };
  }

  private createTrapdoorMesh(style: 'wood' | 'vault', spanX: number, spanZ: number): THREE.Group {
    const pivot = new THREE.Group();
    const thick = style === 'vault' ? 0.11 : 0.08;
    const topMat = this.trapMats[style];
    const sideMat = this.trapSideMats[style];
    const geoKey = `${style}:${spanX}:${spanZ}`;
    let geo = this.trapGeoCache.get(geoKey);
    if (!geo) {
      geo = new THREE.BoxGeometry(spanX, thick, spanZ);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      // Correct BoxGeometry face order: 0:+X, 1:-X, 2:+Y(top lid), 3:-Y(bottom lid), 4:+Z, 5:-Z
      const setQuadUv = (faceIdx: number, uMax: number, vMax: number) => {
        const b = faceIdx * 4;
        uv.setXY(b + 0, 0, vMax);
        uv.setXY(b + 1, uMax, vMax);
        uv.setXY(b + 2, 0, 0);
        uv.setXY(b + 3, uMax, 0);
      };
      const sideRepeatX = Math.max(1, spanX / 0.5);
      const sideRepeatZ = Math.max(1, spanZ / 0.5);
      // Keep top/bottom lid texel aspect square if spanX !== spanZ
      const lidMin = Math.max(0.001, Math.min(spanX, spanZ));
      const topRepeatX = spanX / lidMin;
      const topRepeatZ = spanZ / lidMin;
      setQuadUv(0, sideRepeatZ, 1);         // +X side edge
      setQuadUv(1, sideRepeatZ, 1);         // -X side edge
      setQuadUv(2, topRepeatX, topRepeatZ); // +Y top lid panel (aspect-locked)
      setQuadUv(3, topRepeatX, topRepeatZ); // -Y bottom lid panel (aspect-locked)
      setQuadUv(4, sideRepeatX, 1);         // +Z side edge
      setQuadUv(5, sideRepeatX, 1);         // -Z side edge
      uv.needsUpdate = true;
      this.trapGeoCache.set(geoKey, geo);
    }
    const panel = new THREE.Mesh(geo, [sideMat, sideMat, topMat, topMat, sideMat, sideMat]);
    panel.position.set(spanX * 0.5, -thick * 0.5, spanZ * 0.5);
    panel.castShadow = false;
    panel.receiveShadow = true;
    pivot.add(panel);

    if (style === 'vault') {
      const wheelRing = new THREE.Mesh(this.vaultWheelRingGeo, this.vaultWheelMat);
      wheelRing.rotation.x = Math.PI / 2;
      wheelRing.position.set(spanX * 0.5, 0.032, spanZ * 0.5);
      pivot.add(wheelRing);
      for (let i = 0; i < 3; i++) {
        const spoke = new THREE.Mesh(this.unitBox, this.vaultWheelMat);
        spoke.scale.set(0.18, 0.018, 0.018);
        spoke.rotation.y = (i * Math.PI) / 3;
        spoke.position.set(spanX * 0.5, 0.032, spanZ * 0.5);
        pivot.add(spoke);
      }
      const bar = new THREE.Mesh(this.unitBox, this.handleMat);
      bar.scale.set(spanX * 0.86, 0.04, 0.07);
      bar.position.set(spanX * 0.5, 0.015, spanZ * 0.14);
      pivot.add(bar);
    } else {
      const ring = new THREE.Mesh(this.unitBox, this.handleMat);
      ring.scale.set(0.14, 0.035, 0.14);
      ring.position.set(spanX * 0.5, 0.02, spanZ * 0.76);
      pivot.add(ring);
    }
    return pivot;
  }

  /**
   * Synchronizes hinged door leaves near loaded subchunks and smoothly animates open/close swing.
   */
  syncAndAnimate(world: HalfVoxelWorld, playerX: number, playerZ: number, dt: number): void {
    const pCx = Math.floor(playerX / (SUBCHUNK_SIZE * VOXEL_SIZE));
    const pCz = Math.floor(playerZ / (SUBCHUNK_SIZE * VOXEL_SIZE));
    const scanChunkRadius = 4;

    this.scanTimer -= dt;
    const shouldScan =
      pCx !== this.lastPlayerCx ||
      pCz !== this.lastPlayerCz ||
      this.scanTimer <= 0 ||
      dt <= 0;

    if (shouldScan) {
      this.lastPlayerCx = pCx;
      this.lastPlayerCz = pCz;
      // Faster initial discovery cadence so doors pop in right away after world load / chunk stream
      this.scanTimer = this.leaves.size === 0 ? 0.25 : 0.65;
      this.activeIds.clear();
      this.activeTrapIds.clear();

      const isWallJamb = (vx: number, vy: number, vz: number): boolean => {
        const id = world.getBlock(vx, vy, vz);
        if (id === BLOCK_IDS.AIR) return false;
        const tr = getBlockTrait(id);
        return Boolean(tr && tr.isSolid && !tr.isDoor);
      };
      const isVaultDoorId = (id: number): boolean =>
        id === BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED || id === BLOCK_IDS.VAULT_BLAST_DOOR_OPEN;
      const isTrapdoorId = (id: number): boolean =>
        id === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED ||
        id === BLOCK_IDS.VAULT_TRAPDOOR_OPEN ||
        id === BLOCK_IDS.WOOD_TRAPDOOR_CLOSED ||
        id === BLOCK_IDS.WOOD_TRAPDOOR_OPEN;

      // Scan columns around the player using per-subchunk cached door/trapdoor coordinates (invalidated when sc reference or dirty flag changes)
      for (let cz = pCz - scanChunkRadius; cz <= pCz + scanChunkRadius; cz++) {
        for (let cx = pCx - scanChunkRadius; cx <= pCx + scanChunkRadius; cx++) {
          if (!world.isColumnGenerated(cx, cz)) continue;
          for (let cy = 0; cy < CHUNKS_Y; cy++) {
            const sc = world.getSubchunk(cx, cy, cz);
            if (!sc) continue;
            const scKey = `${cx},${cy},${cz}`;
            let coords = this.subchunkCache.get(scKey);
            if (!coords || coords.length === 0) {
              // Always rescan empty subchunk cache on scan ticks in case async generation/editing just populated a door!
              const fresh: Array<{ vx: number; vy: number; vz: number }> = [];
              if (!sc.isHomogeneous()) {
                for (let ly = 0; ly < SUBCHUNK_SIZE; ly++) {
                  for (let lz = 0; lz < SUBCHUNK_SIZE; lz++) {
                    for (let lx = 0; lx < SUBCHUNK_SIZE; lx++) {
                      const bid = sc.getBlock(lx, ly, lz);
                      if (bid === BLOCK_IDS.AIR) continue;
                      const btr = getBlockTrait(bid);
                      if ((btr?.isTrapdoor && isTrapdoorId(bid)) || btr?.isDoor) {
                        fresh.push({
                          vx: cx * SUBCHUNK_SIZE + lx,
                          vy: cy * SUBCHUNK_SIZE + ly,
                          vz: cz * SUBCHUNK_SIZE + lz,
                        });
                      }
                    }
                  }
                }
              }
              coords = fresh;
              this.subchunkCache.set(scKey, coords);
            }
            for (let ci = 0; ci < coords.length; ci++) {
              const { vx, vy, vz } = coords[ci];
              const id = world.getBlock(vx, vy, vz);
              if (id === BLOCK_IDS.AIR) continue;
              const tr = getBlockTrait(id);
              if (tr?.isTrapdoor && isTrapdoorId(id)) {
                // Anchor each contiguous 2×2 trapdoor strictly at its min-(vx, vz) corner
                if (isTrapdoorId(world.getBlock(vx - 1, vy, vz)) || isTrapdoorId(world.getBlock(vx, vy, vz - 1))) {
                  continue;
                }
                const style: 'wood' | 'vault' =
                  id === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED || id === BLOCK_IDS.VAULT_TRAPDOOR_OPEN ? 'vault' : 'wood';
                const hasE = isTrapdoorId(world.getBlock(vx + 1, vy, vz));
                const hasS = isTrapdoorId(world.getBlock(vx, vy, vz + 1));
                const spanX = (hasE ? 2 : 1) * VOXEL_SIZE;
                const spanZ = (hasS ? 2 : 1) * VOXEL_SIZE;
                const isOpen = Boolean(tr.trapdoorOpen);
                const tKey = `td:${vx},${vy},${vz}:${style}:${hasE ? 2 : 1}x${hasS ? 2 : 1}`;
                this.activeTrapIds.add(tKey);
                let tNode = this.trapdoors.get(tKey);
                if (!tNode) {
                  const pivot = this.createTrapdoorMesh(style, spanX, spanZ);
                  pivot.position.set(vx * VOXEL_SIZE, (vy + 1) * VOXEL_SIZE, vz * VOXEL_SIZE);
                  const ang = isOpen ? -Math.PI * 0.49 : 0;
                  pivot.rotation.x = ang;
                  this.group.add(pivot);
                  tNode = { key: tKey, vx, vy, vz, pivot, style, currentAngle: ang, targetOpen: isOpen, lastAppliedAngle: ang, checkAccum: 0.16 };
                  this.trapdoors.set(tKey, tNode);
                } else {
                  tNode.targetOpen = isOpen;
                }
                continue;
              }
              if (!tr?.isDoor) continue;

                  // Only start a leaf assembly from the lowest door voxel in a contiguous column
                  if (vy > 0 && getBlockTrait(world.getBlock(vx, vy - 1, vz))?.isDoor) continue;

                  let topVy = vy;
                  while (topVy + 1 < world.sizeY && getBlockTrait(world.getBlock(vx, topVy + 1, vz))?.isDoor) {
                    topVy++;
                  }

                  const heightM = (topVy - vy + 1) * VOXEL_SIZE;
                  const style: 'pine' | 'iron' | 'vault' = isVaultDoorId(id)
                    ? 'vault'
                    : id === BLOCK_IDS.IRON_DOOR_CLOSED || id === BLOCK_IDS.IRON_DOOR_OPEN
                      ? 'iron'
                      : 'pine';
                  const isOpen = Boolean(tr.doorOpen);

                  const midVy = vy + Math.floor((topVy - vy) * 0.5);
                  // Detect 3-block wide vault blast doorway: skip center voxel and make 2 symmetrical 1.5-voxel leaves!
                  let leafWidthM = VOXEL_SIZE;
                  if (style === 'vault') {
                    const vW = isVaultDoorId(world.getBlock(vx - 1, midVy, vz));
                    const vE = isVaultDoorId(world.getBlock(vx + 1, midVy, vz));
                    const vN = isVaultDoorId(world.getBlock(vx, midVy, vz - 1));
                    const vS = isVaultDoorId(world.getBlock(vx, midVy, vz + 1));
                    // Skip middle column when sandwiched by two vault door columns
                    if ((vW && vE) || (vN && vS)) continue;
                    // Outer column of a 3-wide vault blast door -> widen leaf to 1.5 voxels so twin leaves meet cleanly
                    if (
                      (vE && isVaultDoorId(world.getBlock(vx + 2, midVy, vz))) ||
                      (vW && isVaultDoorId(world.getBlock(vx - 2, midVy, vz))) ||
                      (vS && isVaultDoorId(world.getBlock(vx, midVy, vz + 2))) ||
                      (vN && isVaultDoorId(world.getBlock(vx, midVy, vz - 2)))
                    ) {
                      leafWidthM = VOXEL_SIZE * 1.5;
                    }
                  }

                  // Determine jamb hinge orientation cleanly across mid-door height
                  const wallW = isWallJamb(vx - 1, midVy, vz);
                  const wallE = isWallJamb(vx + 1, midVy, vz);
                  const wallN = isWallJamb(vx, midVy, vz - 1);
                  const wallS = isWallJamb(vx, midVy, vz + 1);

                  let hingeX = vx * VOXEL_SIZE;
                  const hingeY = vy * VOXEL_SIZE;
                  let hingeZ = (vz + 0.5) * VOXEL_SIZE;
                  let closedAngle = 0;
                  let swingSign = -1; // -1 or +1 * ~88 degrees

                  if (wallE && !wallW) {
                    // Right-hand leaf: hinge on EAST jamb, leaf extends -X (angle = Math.PI) when closed
                    hingeX = (vx + 1) * VOXEL_SIZE;
                    hingeZ = (vz + 0.5) * VOXEL_SIZE;
                    closedAngle = Math.PI;
                    swingSign = -1;
                  } else if (wallW && !wallE) {
                    // Left-hand leaf: hinge on WEST jamb, leaf extends +X (angle = 0) when closed
                    hingeX = vx * VOXEL_SIZE;
                    hingeZ = (vz + 0.5) * VOXEL_SIZE;
                    closedAngle = 0;
                    swingSign = 1;
                  } else if (wallS && !wallN) {
                    // South jamb on E/W doorway: hinge on SOUTH jamb, leaf extends -Z (angle = Math.PI/2)
                    hingeX = (vx + 0.5) * VOXEL_SIZE;
                    hingeZ = (vz + 1) * VOXEL_SIZE;
                    closedAngle = Math.PI * 0.5;
                    swingSign = 1;
                  } else if (wallN && !wallS) {
                    // North jamb on E/W doorway: hinge on NORTH jamb, leaf extends +Z (angle = -Math.PI/2)
                    hingeX = (vx + 0.5) * VOXEL_SIZE;
                    hingeZ = vz * VOXEL_SIZE;
                    closedAngle = -Math.PI * 0.5;
                    swingSign = -1;
                  } else {
                    const doorW = Boolean(getBlockTrait(world.getBlock(vx - 1, midVy, vz))?.isDoor);
                    const doorE = Boolean(getBlockTrait(world.getBlock(vx + 1, midVy, vz))?.isDoor);
                    const doorN = Boolean(getBlockTrait(world.getBlock(vx, midVy, vz - 1))?.isDoor);
                    const doorS = Boolean(getBlockTrait(world.getBlock(vx, midVy, vz + 1))?.isDoor);
                    if (doorN || doorS) {
                      hingeX = (vx + 0.5) * VOXEL_SIZE;
                      hingeZ = doorS ? vz * VOXEL_SIZE : (vz + 1) * VOXEL_SIZE;
                      closedAngle = doorS ? -Math.PI * 0.5 : Math.PI * 0.5;
                      swingSign = doorS ? -1 : 1;
                    } else {
                      hingeX = doorE ? vx * VOXEL_SIZE : (vx + 1) * VOXEL_SIZE;
                      hingeZ = (vz + 0.5) * VOXEL_SIZE;
                      closedAngle = doorE ? 0 : Math.PI;
                      swingSign = doorE ? 1 : -1;
                    }
                  }

                  const openAngle = closedAngle + swingSign * (Math.PI * 0.48);
                  const key = `${vx},${vy},${vz}:${style}:${topVy - vy + 1}:${Math.round(leafWidthM * 100)}`;
                  this.activeIds.add(key);

                  let node = this.leaves.get(key);
                  if (!node) {
                    const built = this.createLeafMesh(style, heightM, leafWidthM);
                    const initWheel = isOpen ? Math.PI * 0.85 : 0;
                    built.pivot.position.set(hingeX, hingeY, hingeZ);
                    built.pivot.rotation.y = isOpen ? openAngle : closedAngle;
                    if (built.wheelPivots) {
                      for (const wp of built.wheelPivots) wp.rotation.z = initWheel;
                    }
                    this.group.add(built.pivot);
                    node = {
                      key,
                      vx,
                      vy,
                      vz,
                      pivot: built.pivot,
                      wheelPivots: built.wheelPivots,
                      style,
                      closedAngle,
                      openAngle,
                      currentAngle: isOpen ? openAngle : closedAngle,
                      targetOpen: isOpen,
                      lastAppliedAngle: isOpen ? openAngle : closedAngle,
                      wheelAngle: initWheel,
                      checkAccum: 0.16,
                    };
                    this.leaves.set(key, node);
                  } else {
                    node.pivot.position.set(hingeX, hingeY, hingeZ);
                    node.closedAngle = closedAngle;
                    node.openAngle = openAngle;
                    node.targetOpen = isOpen;
                  }
            }
          }
        }
      }

      for (const [key, node] of this.leaves.entries()) {
        if (!this.activeIds.has(key)) {
          this.group.remove(node.pivot);
          disposeBatchedGroup(node.pivot);
          this.leaves.delete(key);
        }
      }
      for (const [key, node] of this.trapdoors.entries()) {
        if (!this.activeTrapIds.has(key)) {
          this.group.remove(node.pivot);
          disposeBatchedGroup(node.pivot);
          this.trapdoors.delete(key);
        }
      }
    }

    // Fast, crisp frame-rate-independent door swing (~0.18s full open/close with smooth ease-out!)
    const stepDt = Math.min(0.08, Math.max(0, dt));
    const maxRad = stepDt * 9.5;
    const blend = 1 - Math.exp(-28.0 * stepDt);
    for (const node of this.leaves.values()) {
      node.checkAccum -= stepDt;
      if (node.checkAccum <= 0) {
        node.checkAccum = 0.16;
        const tr = getBlockTrait(world.getBlock(node.vx, node.vy, node.vz));
        if (tr?.isDoor) {
          node.targetOpen = Boolean(tr.doorOpen);
        }
      }
      const target = node.targetOpen ? node.openAngle : node.closedAngle;
      const diff = target - node.currentAngle;
      if (Math.abs(diff) <= 0.012) {
        node.currentAngle = target;
      } else {
        const move = diff * blend;
        node.currentAngle += Math.abs(move) < maxRad ? Math.sign(diff) * Math.min(Math.abs(diff), maxRad) : move;
      }
      if (node.currentAngle !== node.lastAppliedAngle) {
        node.lastAppliedAngle = node.currentAngle;
        node.pivot.rotation.y = node.currentAngle;
      }
      if (node.wheelPivots) {
        const wTarget = node.targetOpen ? Math.PI * 0.85 : 0;
        const wDiff = wTarget - node.wheelAngle;
        if (Math.abs(wDiff) <= 0.01) {
          node.wheelAngle = wTarget;
        } else {
          node.wheelAngle += wDiff * Math.min(1, stepDt * 12);
        }
        for (const wp of node.wheelPivots) wp.rotation.z = node.wheelAngle;
      }
    }

    // Smooth animated 2×2 Vault & Wood Trapdoor hatch lid rotation around north hinge!
    for (const node of this.trapdoors.values()) {
      node.checkAccum -= stepDt;
      if (node.checkAccum <= 0) {
        node.checkAccum = 0.16;
        const tr = getBlockTrait(world.getBlock(node.vx, node.vy, node.vz));
        if (tr?.isTrapdoor) {
          node.targetOpen = Boolean(tr.trapdoorOpen);
        }
      }
      const target = node.targetOpen ? -Math.PI * 0.49 : 0;
      const diff = target - node.currentAngle;
      if (Math.abs(diff) <= 0.012) {
        node.currentAngle = target;
      } else {
        const move = diff * blend;
        node.currentAngle += Math.abs(move) < maxRad ? Math.sign(diff) * Math.min(Math.abs(diff), maxRad) : move;
      }
      if (node.currentAngle !== node.lastAppliedAngle) {
        node.lastAppliedAngle = node.currentAngle;
        node.pivot.rotation.x = node.currentAngle;
      }
    }
  }

  dispose(): void {
    this.unitBox.dispose();
    this.vaultWheelRingGeo.dispose();
    for (const g of this.leafGeoCache.values()) g.dispose();
    this.leafGeoCache.clear();
    for (const m of this.leafMatCache.values()) {
      m.map?.dispose();
      m.roughnessMap?.dispose();
      m.dispose();
    }
    this.leafMatCache.clear();
    for (const g of this.trapGeoCache.values()) g.dispose();
    this.trapGeoCache.clear();
    for (const g of this.vaultSubGeoCache.values()) g.dispose();
    this.vaultSubGeoCache.clear();
    this.handleMat.roughnessMap?.dispose();
    this.handleMat.dispose();
    this.vaultWheelMat.roughnessMap?.dispose();
    this.vaultWheelMat.dispose();
    for (const m of Object.values(this.mats)) {
      m.map?.dispose();
      m.roughnessMap?.dispose();
      m.dispose();
    }
    for (const m of Object.values(this.sideMats)) {
      m.map?.dispose();
      m.roughnessMap?.dispose();
      m.dispose();
    }
    for (const m of Object.values(this.trapMats)) {
      m.map?.dispose();
      m.roughnessMap?.dispose();
      m.dispose();
    }
    for (const m of Object.values(this.trapSideMats)) {
      m.map?.dispose();
      m.roughnessMap?.dispose();
      m.dispose();
    }
    this.subchunkCache.clear();
    this.leaves.clear();
    this.trapdoors.clear();
    this.activeIds.clear();
    this.activeTrapIds.clear();
    this.group.parent?.remove(this.group);
  }
}