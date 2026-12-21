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

interface DoorLeafNode {
  key: string;
  vx: number;
  vy: number;
  vz: number;
  pivot: THREE.Group;
  style: 'pine' | 'iron' | 'vault';
  closedAngle: number;
  openAngle: number;
  currentAngle: number;
  targetOpen: boolean;
  lastAppliedAngle: number;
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

function makeDoorTex(baseHex: number, trimHex: number, accentHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const r = (baseHex >> 16) & 255;
    const g = (baseHex >> 8) & 255;
    const b = baseHex & 255;
    const tr = (trimHex >> 16) & 255;
    const tg = (trimHex >> 8) & 255;
    const tb = trimHex & 255;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 16; x++) {
        const frame = x <= 1 || x >= 14 || y <= 1 || y >= 30 || y === 15;
        const inset =
          (x >= 3 && x <= 12 && y >= 4 && y <= 12) ||
          (x >= 3 && x <= 12 && y >= 18 && y <= 27);
        const n = (((x * 31 + y * 57) & 15) - 7) * 2;
        const cr = Math.max(0, Math.min(255, (frame ? tr : inset ? Math.round(r * 0.85) : r) + n));
        const cg = Math.max(0, Math.min(255, (frame ? tg : inset ? Math.round(g * 0.85) : g) + n));
        const cb = Math.max(0, Math.min(255, (frame ? tb : inset ? Math.round(b * 0.85) : b) + n));
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    const ar = (accentHex >> 16) & 255;
    const ag = (accentHex >> 8) & 255;
    const ab = accentHex & 255;
    ctx.fillStyle = `rgb(${ar},${ag},${ab})`;
    ctx.fillRect(11, 15, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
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
  private readonly handleMat = new THREE.MeshStandardMaterial({ color: 0xcfa44e, roughness: 0.35, metalness: 0.72 });
  private readonly vaultWheelMat = new THREE.MeshStandardMaterial({ color: 0xd08d47, roughness: 0.48, metalness: 0.42 });
  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  private readonly vaultWheelRingGeo = new THREE.TorusGeometry(0.14, 0.024, 6, 12);
  private readonly leafGeoCache = new Map<string, THREE.BoxGeometry>();
  private readonly trapGeoCache = new Map<string, THREE.BoxGeometry>();

  forceScan(): void {
    this.scanTimer = 0;
    this.subchunkCache.clear();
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
    canvas.width = 32;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (style === 'vault') {
      ctx.fillStyle = '#3b464f';
      ctx.fillRect(0, 0, 32, 8);
      ctx.fillStyle = '#566470';
      ctx.fillRect(0, 1, 32, 3);
      ctx.fillStyle = '#262d33';
      ctx.fillRect(0, 6, 32, 2);
      // Crisp small bevel rivets along steel rim
      for (let x = 2; x < 30; x += 6) {
        ctx.fillStyle = '#7e8f9c';
        ctx.fillRect(x, 3, 2, 2);
      }
      ctx.fillStyle = '#b98732';
      ctx.fillRect(14, 2, 4, 4);
    } else {
      ctx.fillStyle = '#5a3a21';
      ctx.fillRect(0, 0, 32, 8);
      ctx.fillStyle = '#6c4729';
      ctx.fillRect(0, 1, 32, 2);
      ctx.fillRect(0, 4, 32, 2);
      ctx.fillStyle = '#3c2514';
      ctx.fillRect(0, 3, 32, 1);
      ctx.fillRect(0, 7, 32, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  constructor(scene: THREE.Scene) {
    this.mats = {
      pine: new THREE.MeshStandardMaterial({ map: makeDoorTex(0x7c5332, 0x4f321c, 0xcba14b), roughness: 0.84 }),
      iron: new THREE.MeshStandardMaterial({ map: makeDoorTex(0x525c64, 0x343c42, 0x8fa0ad), roughness: 0.48, metalness: 0.62 }),
      vault: new THREE.MeshStandardMaterial({ map: makeDoorTex(0x5c6d7a, 0x37424b, 0xd99b48), roughness: 0.52, metalness: 0.32 }),
    };
    this.sideMats = {
      pine: new THREE.MeshStandardMaterial({ map: makeDoorSideTex(0x4f321c), roughness: 0.86 }),
      iron: new THREE.MeshStandardMaterial({ map: makeDoorSideTex(0x343c42), roughness: 0.5, metalness: 0.62 }),
      vault: new THREE.MeshStandardMaterial({ map: makeDoorSideTex(0x37424b), roughness: 0.52, metalness: 0.36 }),
    };
    this.trapMats = {
      wood: new THREE.MeshStandardMaterial({ map: DoorSceneRenderer.makeTrapdoorTex('wood'), roughness: 0.86 }),
      vault: new THREE.MeshStandardMaterial({ map: DoorSceneRenderer.makeTrapdoorTex('vault'), roughness: 0.48, metalness: 0.42 }),
    };
    this.trapSideMats = {
      wood: new THREE.MeshStandardMaterial({ map: DoorSceneRenderer.makeTrapdoorSideTex('wood'), roughness: 0.86 }),
      vault: new THREE.MeshStandardMaterial({ map: DoorSceneRenderer.makeTrapdoorSideTex('vault'), roughness: 0.46, metalness: 0.48 }),
    };
    scene.add(this.group);
  }

  private getLeafGeometry(leafW: number, heightM: number, thick: number): THREE.BoxGeometry {
    const key = `${leafW.toFixed(3)}_${heightM.toFixed(3)}_${thick.toFixed(3)}`;
    let geo = this.leafGeoCache.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(leafW, heightM, thick);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      // BoxGeometry faces: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z(front), 5:-Z(back)
      const setQuadUv = (faceIdx: number, uMax: number, vMax: number) => {
        const b = faceIdx * 4;
        uv.setXY(b + 0, 0, vMax);
        uv.setXY(b + 1, uMax, vMax);
        uv.setXY(b + 2, 0, 0);
        uv.setXY(b + 3, uMax, 0);
      };
      // Repeat thin edges cleanly at physical scale instead of squashing/stretching front door panels!
      const sideV = Math.max(1, heightM / 0.5);
      const topU = Math.max(1, leafW / 0.5);
      setQuadUv(0, 1, sideV);
      setQuadUv(1, 1, sideV);
      setQuadUv(2, topU, 1);
      setQuadUv(3, topU, 1);
      setQuadUv(4, 1, 1);
      setQuadUv(5, 1, 1);
      uv.needsUpdate = true;
      this.leafGeoCache.set(key, geo);
    }
    return geo;
  }

  private createLeafMesh(style: 'pine' | 'iron' | 'vault', heightM: number, leafW = VOXEL_SIZE): THREE.Group {
    const pivot = new THREE.Group();
    const thick = style === 'vault' ? 0.14 : style === 'iron' ? 0.11 : 0.085;
    const faceMat = this.mats[style];
    const edgeMat = this.sideMats[style];
    const geo = this.getLeafGeometry(leafW, heightM, thick);

    const panel = new THREE.Mesh(geo, [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, faceMat]);
    panel.position.set(leafW * 0.5, heightM * 0.5, 0);
    panel.castShadow = false;
    panel.receiveShadow = true;
    pivot.add(panel);

    if (style === 'vault') {
      // Realistic heavy circular machined-steel vault blast door mounted on recessed steel slab
      const discRadius = Math.min(leafW * 0.72, heightM * 0.44);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(discRadius, discRadius * 1.04, thick + 0.14, 16),
        this.sideMats.vault,
      );
      disc.rotation.x = Math.PI * 0.5;
      disc.position.set(leafW * 0.56, heightM * 0.5, 0);
      pivot.add(disc);

      // Outer beveled steel pressure ring
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(discRadius * 0.94, 0.048, 8, 16),
        this.mats.vault,
      );
      ring.position.set(leafW * 0.56, heightM * 0.5, thick * 0.5 + 0.06);
      pivot.add(ring);
      const backRing = ring.clone();
      backRing.position.z = -(thick * 0.5 + 0.06);
      pivot.add(backRing);

      // 8 radial steel locking lugs/bolts protruding from the vault disc perimeter
      for (let b = 0; b < 8; b++) {
        const ang = (b / 8) * Math.PI * 2;
        const bolt = new THREE.Mesh(this.unitBox, this.vaultWheelMat);
        bolt.scale.set(0.065, 0.11, thick + 0.18);
        bolt.position.set(
          leafW * 0.56 + Math.cos(ang) * discRadius * 0.86,
          heightM * 0.5 + Math.sin(ang) * discRadius * 0.86,
          0,
        );
        bolt.rotation.z = ang + Math.PI * 0.5;
        pivot.add(bolt);
      }

      // Central brass-and-steel spoked gear wheel on both faces
      const wheelRing = new THREE.Mesh(this.vaultWheelRingGeo, this.vaultWheelMat);
      wheelRing.scale.setScalar(1.35);
      wheelRing.position.set(leafW * 0.56, heightM * 0.5, thick * 0.5 + 0.13);
      pivot.add(wheelRing);
      for (let s = 0; s < 4; s++) {
        const spoke = new THREE.Mesh(this.unitBox, this.vaultWheelMat);
        spoke.scale.set(0.36, 0.032, 0.032);
        spoke.position.set(leafW * 0.56, heightM * 0.5, thick * 0.5 + 0.13);
        spoke.rotation.z = (s / 4) * Math.PI;
        pivot.add(spoke);
      }
      const wheelHub = new THREE.Mesh(this.unitBox, this.sideMats.vault);
      wheelHub.scale.set(0.08, 0.08, 0.09);
      wheelHub.position.set(leafW * 0.56, heightM * 0.5, thick * 0.5 + 0.12);
      pivot.add(wheelHub);
    } else {
      const knob = new THREE.Mesh(this.unitBox, this.handleMat);
      knob.scale.set(0.06, 0.06, thick + 0.05);
      knob.position.set(leafW * 0.8, Math.min(heightM * 0.48, 0.95), 0);
      pivot.add(knob);
    }

    return pivot;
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
      wheelRing.position.set(spanX * 0.5, 0.04, spanZ * 0.5);
      pivot.add(wheelRing);
      for (let i = 0; i < 3; i++) {
        const spoke = new THREE.Mesh(this.unitBox, this.vaultWheelMat);
        spoke.scale.set(0.28, 0.024, 0.026);
        spoke.rotation.y = (i * Math.PI) / 3;
        spoke.position.set(spanX * 0.5, 0.04, spanZ * 0.5);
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
      this.scanTimer = 1.4;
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

      // Scan columns around the player using per-subchunk cached door/trapdoor coordinates
      for (let cz = pCz - scanChunkRadius; cz <= pCz + scanChunkRadius; cz++) {
        for (let cx = pCx - scanChunkRadius; cx <= pCx + scanChunkRadius; cx++) {
          if (!world.isColumnGenerated(cx, cz)) continue;
          for (let cy = 0; cy < CHUNKS_Y; cy++) {
            const sc = world.getSubchunk(cx, cy, cz);
            if (!sc) continue;
            const scKey = `${cx},${cy},${cz}`;
            let coords = this.subchunkCache.get(scKey);
            if (!coords) {
              coords = [];
              for (let lz = 0; lz < SUBCHUNK_SIZE; lz++) {
                for (let lx = 0; lx < SUBCHUNK_SIZE; lx++) {
                  for (let ly = 0; ly < SUBCHUNK_SIZE; ly++) {
                    const bid = sc.getBlock(lx, ly, lz);
                    if (bid === BLOCK_IDS.AIR) continue;
                    const btr = getBlockTrait(bid);
                    if ((btr?.isTrapdoor && isTrapdoorId(bid)) || btr?.isDoor) {
                      coords.push({
                        vx: cx * SUBCHUNK_SIZE + lx,
                        vy: cy * SUBCHUNK_SIZE + ly,
                        vz: cz * SUBCHUNK_SIZE + lz,
                      });
                    }
                  }
                }
              }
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
                    const pivot = this.createLeafMesh(style, heightM, leafWidthM);
                    pivot.position.set(hingeX, hingeY, hingeZ);
                    pivot.rotation.y = isOpen ? openAngle : closedAngle;
                    this.group.add(pivot);
                    node = {
                      key,
                      vx,
                      vy,
                      vz,
                      pivot,
                      style,
                      closedAngle,
                      openAngle,
                      currentAngle: isOpen ? openAngle : closedAngle,
                      targetOpen: isOpen,
                      lastAppliedAngle: isOpen ? openAngle : closedAngle,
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
          this.leaves.delete(key);
        }
      }
      for (const [key, node] of this.trapdoors.entries()) {
        if (!this.activeTrapIds.has(key)) {
          this.group.remove(node.pivot);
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
    for (const g of this.trapGeoCache.values()) g.dispose();
    this.trapGeoCache.clear();
    this.handleMat.dispose();
    this.vaultWheelMat.dispose();
    for (const m of Object.values(this.mats)) {
      m.map?.dispose();
      m.dispose();
    }
    for (const m of Object.values(this.sideMats)) {
      m.map?.dispose();
      m.dispose();
    }
    for (const m of Object.values(this.trapMats)) {
      m.map?.dispose();
      m.dispose();
    }
    for (const m of Object.values(this.trapSideMats)) {
      m.map?.dispose();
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