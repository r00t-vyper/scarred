/**
 * Stuck Arrow / Crossbow Bolt Manager
 *
 * When a bow arrow or crossbow bolt hits a voxel block or humanoid/wildlife entity,
 * spawns a crisp voxel arrow/bolt mesh oriented along its flight vector with half
 * embedded and half sticking out.
 *
 * - Block hits attach directly to the world scene.
 * - Entity hits can optionally attach to the entity's Object3D root/bodyGroup in local space
 *   so arrows move naturally with the target.
 * - Enforces a strict FIFO cap (`maxArrows`) and disposes removed/cleared meshes cleanly.
 */

import * as THREE from 'three';

export interface StuckArrowEmbedMath {
  /** World-space origin of the arrow pivot (its center, where half protrudes forward and half back). */
  posX: number;
  posY: number;
  posZ: number;
  /** Unit flight direction vector. */
  dirX: number;
  dirY: number;
  dirZ: number;
  /** Total arrow/bolt length in meters. */
  length: number;
}

/**
 * Pure helper (unit-testable without Three.js): computes the embedded arrow center
 * so exactly `embedFraction` (default 0.5 = half!) sits inside the struck surface
 * and `1 - embedFraction` protrudes outward along `-dir`.
 */
export function computeStuckArrowTransform(
  hitX: number,
  hitY: number,
  hitZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  length: number,
  embedFraction = 0.5,
): StuckArrowEmbedMath {
  const len = Math.hypot(dirX, dirY, dirZ) || 1;
  const nx = dirX / len;
  const ny = dirY / len;
  const nz = dirZ / len;
  const clampedFrac = Math.max(0.1, Math.min(0.9, embedFraction));
  // Offset center back along -dir so (embedFraction * length) penetrates past hit point
  const shift = (clampedFrac - 0.5) * length;
  return {
    posX: hitX + nx * shift,
    posY: hitY + ny * shift,
    posZ: hitZ + nz * shift,
    dirX: nx,
    dirY: ny,
    dirZ: nz,
    length,
  };
}

interface StuckArrowRecord {
  group: THREE.Group;
  attachedParent: THREE.Object3D;
  spawnTimeSec: number;
  isWorld: boolean;
  isBolt: boolean;
}

function appendColoredBox(
  posArr: number[],
  normArr: number[],
  colArr: number[],
  idxArr: number[],
  w: number,
  h: number,
  d: number,
  ox: number,
  oy: number,
  oz: number,
  rotZ: number,
  hex: number,
): void {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotZ !== 0) g.rotateZ(rotZ);
  g.translate(ox, oy, oz);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  const idx = g.getIndex();
  const baseVert = posArr.length / 3;
  const r = ((hex >> 16) & 255) / 255;
  const gr = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  for (let i = 0; i < pos.count; i++) {
    posArr.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    normArr.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
    colArr.push(r, gr, b);
  }
  if (idx) {
    for (let i = 0; i < idx.count; i++) idxArr.push(baseVert + idx.getX(i));
  }
  g.dispose();
}

function buildMergedProjectileGeo(isBolt: boolean): THREE.BufferGeometry {
  const posArr: number[] = [];
  const normArr: number[] = [];
  const colArr: number[] = [];
  const idxArr: number[] = [];
  const len = isBolt ? 0.46 : 0.78;
  const half = len * 0.5;
  // Shaft
  appendColoredBox(
    posArr, normArr, colArr, idxArr,
    isBolt ? 0.024 : 0.022, isBolt ? 0.024 : 0.022, len,
    0, 0, 0, 0, isBolt ? 0x262b30 : 0x8f663a,
  );
  // Steel broadhead
  appendColoredBox(posArr, normArr, colArr, idxArr, 0.044, 0.018, 0.09, 0, 0, half + 0.02, 0, 0xbac4cd);
  // Nock
  appendColoredBox(
    posArr, normArr, colArr, idxArr,
    0.028, 0.028, 0.032, 0, 0, -half - 0.008, 0, isBolt ? 0xc23c2f : 0xe6dfd0,
  );
  // 3 fletching vanes spaced 120° around shaft tail
  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const r = 0.026;
    appendColoredBox(
      posArr, normArr, colArr, idxArr,
      0.008, 0.068, 0.14,
      Math.sin(ang) * r, Math.cos(ang) * r, -half + 0.08,
      -ang, i === 0 ? 0xc23c2f : 0xe6dfd0,
    );
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geo.setIndex(idxArr);
  geo.computeBoundingSphere();
  return geo;
}

export class StuckArrowManager {
  private readonly scene: THREE.Scene;
  private readonly maxArrows: number;
  private readonly arrows: StuckArrowRecord[] = [];
  private readonly arrowPool: THREE.Group[] = [];
  private readonly boltPool: THREE.Group[] = [];
  private readonly mergedArrowGeo: THREE.BufferGeometry;
  private readonly mergedBoltGeo: THREE.BufferGeometry;
  private readonly sharedMat: THREE.MeshStandardMaterial;
  private readonly tmpWorldPos = new THREE.Vector3();
  private readonly tmpWorldDir = new THREE.Vector3();
  private readonly tmpZAxis = new THREE.Vector3(0, 0, 1);
  private readonly tmpWorldQ = new THREE.Quaternion();
  private readonly tmpParentQ = new THREE.Quaternion();

  constructor(scene: THREE.Scene, maxArrows = 96) {
    this.scene = scene;
    this.maxArrows = maxArrows;
    this.mergedArrowGeo = buildMergedProjectileGeo(false);
    this.mergedBoltGeo = buildMergedProjectileGeo(true);
    this.sharedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.18,
    });
  }

  private acquireArrowGroup(isBolt: boolean): THREE.Group {
    const pool = isBolt ? this.boltPool : this.arrowPool;
    const reused = pool.pop();
    if (reused) return reused;
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(isBolt ? this.mergedBoltGeo : this.mergedArrowGeo, this.sharedMat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData.ignoreRaycast = true;
    g.add(mesh);
    return g;
  }

  private releaseArrowGroup(rec: StuckArrowRecord): void {
    rec.group.parent?.remove(rec.group);
    const pool = rec.isBolt ? this.boltPool : this.arrowPool;
    if (pool.length < this.maxArrows) pool.push(rec.group);
  }

  /**
   * Stick an arrow/bolt into a world block or entity at world-space `(hitX, hitY, hitZ)`
   * travelling along `(dirX, dirY, dirZ)`.
   */
  stick(opts: {
    hitX: number;
    hitY: number;
    hitZ: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    isBolt?: boolean;
    timeSec?: number;
    attachTarget?: THREE.Object3D | null;
    embedFraction?: number;
  }): void {
    const isBolt = Boolean(opts.isBolt);
    const len = isBolt ? 0.46 : 0.78;
    const xform = computeStuckArrowTransform(
      opts.hitX,
      opts.hitY,
      opts.hitZ,
      opts.dirX,
      opts.dirY,
      opts.dirZ,
      len,
      opts.embedFraction ?? 0.5,
    );

    const group = this.acquireArrowGroup(isBolt);
    this.tmpWorldPos.set(xform.posX, xform.posY, xform.posZ);
    this.tmpWorldDir.set(xform.dirX, xform.dirY, xform.dirZ);
    this.tmpWorldQ.setFromUnitVectors(this.tmpZAxis, this.tmpWorldDir);

    const parent = opts.attachTarget ?? this.scene;
    const isWorld = parent === this.scene;

    if (isWorld) {
      group.position.copy(this.tmpWorldPos);
      group.quaternion.copy(this.tmpWorldQ);
    } else {
      parent.updateMatrixWorld(true);
      parent.worldToLocal(this.tmpWorldPos);
      parent.getWorldQuaternion(this.tmpParentQ);
      group.position.copy(this.tmpWorldPos);
      group.quaternion.copy(this.tmpParentQ.invert().multiply(this.tmpWorldQ));
    }

    parent.add(group);
    this.arrows.push({
      group,
      attachedParent: parent,
      spawnTimeSec: opts.timeSec ?? 0,
      isWorld,
      isBolt,
    });

    while (this.arrows.length > this.maxArrows) {
      const oldest = this.arrows.shift();
      if (oldest) this.releaseArrowGroup(oldest);
    }
  }

  /** Optional maintenance to remove arrows whose parent entity was detached from the scene or expired. */
  prune(timeSec: number, maxAgeSec = 95): void {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      const expired = maxAgeSec > 0 && timeSec - a.spawnTimeSec > maxAgeSec;
      const orphaned = !a.isWorld && !a.attachedParent.parent;
      if (expired || orphaned) {
        this.releaseArrowGroup(a);
        this.arrows.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const a of this.arrows) {
      this.releaseArrowGroup(a);
    }
    this.arrows.length = 0;
  }

  dispose(): void {
    this.clear();
    this.arrowPool.length = 0;
    this.boltPool.length = 0;
    this.mergedArrowGeo.dispose();
    this.mergedBoltGeo.dispose();
    this.sharedMat.dispose();
  }
}
