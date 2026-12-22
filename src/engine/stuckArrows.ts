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
}

export class StuckArrowManager {
  private readonly scene: THREE.Scene;
  private readonly maxArrows: number;
  private readonly arrows: StuckArrowRecord[] = [];
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  private readonly shaftGeoArrow: THREE.BoxGeometry;
  private readonly shaftGeoBolt: THREE.BoxGeometry;
  private readonly headGeo: THREE.BoxGeometry;
  private readonly vaneGeo: THREE.BoxGeometry;
  private readonly nockGeo: THREE.BoxGeometry;

  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly carbonMat: THREE.MeshStandardMaterial;
  private readonly steelMat: THREE.MeshStandardMaterial;
  private readonly featherRedMat: THREE.MeshStandardMaterial;
  private readonly featherWhiteMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, maxArrows = 96) {
    this.scene = scene;
    this.maxArrows = maxArrows;

    // Oriented along local +Z (tip at +Z/2, nock/fletching at -Z/2)
    this.shaftGeoArrow = new THREE.BoxGeometry(0.022, 0.022, 0.78);
    this.shaftGeoBolt = new THREE.BoxGeometry(0.024, 0.024, 0.46);
    this.headGeo = new THREE.BoxGeometry(0.044, 0.018, 0.09);
    this.vaneGeo = new THREE.BoxGeometry(0.008, 0.068, 0.14);
    this.nockGeo = new THREE.BoxGeometry(0.028, 0.028, 0.032);
    this.sharedGeos.push(
      this.shaftGeoArrow,
      this.shaftGeoBolt,
      this.headGeo,
      this.vaneGeo,
      this.nockGeo,
    );

    this.woodMat = new THREE.MeshStandardMaterial({ color: 0x8f663a, roughness: 0.85, metalness: 0.05 });
    this.carbonMat = new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.55, metalness: 0.25 });
    this.steelMat = new THREE.MeshStandardMaterial({ color: 0xbac4cd, roughness: 0.35, metalness: 0.8 });
    this.featherRedMat = new THREE.MeshStandardMaterial({ color: 0xc23c2f, roughness: 0.9, metalness: 0.0 });
    this.featherWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.9, metalness: 0.0 });
    this.sharedMats.push(
      this.woodMat,
      this.carbonMat,
      this.steelMat,
      this.featherRedMat,
      this.featherWhiteMat,
    );
  }

  private buildArrowGroup(isBolt: boolean): THREE.Group {
    const g = new THREE.Group();
    const len = isBolt ? 0.46 : 0.78;
    const half = len * 0.5;

    const shaft = new THREE.Mesh(
      isBolt ? this.shaftGeoBolt : this.shaftGeoArrow,
      isBolt ? this.carbonMat : this.woodMat,
    );
    shaft.castShadow = false;
    shaft.receiveShadow = false;
    shaft.userData.ignoreRaycast = true;
    g.add(shaft);

    const head = new THREE.Mesh(this.headGeo, this.steelMat);
    head.position.set(0, 0, half + 0.02);
    head.userData.ignoreRaycast = true;
    g.add(head);

    const nock = new THREE.Mesh(this.nockGeo, isBolt ? this.featherRedMat : this.featherWhiteMat);
    nock.position.set(0, 0, -half - 0.008);
    nock.userData.ignoreRaycast = true;
    g.add(nock);

    // 3 fletching vanes spaced 120° around shaft tail
    for (let i = 0; i < 3; i++) {
      const vane = new THREE.Mesh(
        this.vaneGeo,
        i === 0 ? this.featherRedMat : this.featherWhiteMat,
      );
      const ang = (i * Math.PI * 2) / 3;
      const r = 0.026;
      vane.position.set(Math.sin(ang) * r, Math.cos(ang) * r, -half + 0.08);
      vane.rotation.z = -ang;
      vane.userData.ignoreRaycast = true;
      g.add(vane);
    }
    return g;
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

    const group = this.buildArrowGroup(isBolt);
    const worldPos = new THREE.Vector3(xform.posX, xform.posY, xform.posZ);
    const worldDir = new THREE.Vector3(xform.dirX, xform.dirY, xform.dirZ);
    const qWorld = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), worldDir);

    const parent = opts.attachTarget ?? this.scene;
    const isWorld = parent === this.scene;

    if (isWorld) {
      group.position.copy(worldPos);
      group.quaternion.copy(qWorld);
    } else {
      parent.updateMatrixWorld(true);
      const localPos = worldPos.clone();
      parent.worldToLocal(localPos);
      const parentWorldQ = new THREE.Quaternion();
      parent.getWorldQuaternion(parentWorldQ);
      group.position.copy(localPos);
      group.quaternion.copy(parentWorldQ.invert().multiply(qWorld));
    }

    parent.add(group);
    this.arrows.push({
      group,
      attachedParent: parent,
      spawnTimeSec: opts.timeSec ?? 0,
      isWorld,
    });

    while (this.arrows.length > this.maxArrows) {
      const oldest = this.arrows.shift();
      oldest?.group.parent?.remove(oldest.group);
    }
  }

  /** Optional maintenance to remove arrows whose parent entity was detached from the scene or expired. */
  prune(timeSec: number, maxAgeSec = 95): void {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      const expired = maxAgeSec > 0 && timeSec - a.spawnTimeSec > maxAgeSec;
      const orphaned = !a.isWorld && !a.attachedParent.parent;
      if (expired || orphaned) {
        a.group.parent?.remove(a.group);
        this.arrows.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const a of this.arrows) {
      a.group.parent?.remove(a.group);
    }
    this.arrows.length = 0;
  }

  dispose(): void {
    this.clear();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.sharedGeos.length = 0;
    this.sharedMats.length = 0;
  }
}
