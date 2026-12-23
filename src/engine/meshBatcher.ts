import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface BatchGroupOptions {
  /** Meshes that must remain separate (e.g. animated lamp bulbs, lids, embers). */
  exclude?: Set<THREE.Object3D>;
  /**
   * Disable castShadow on meshes whose largest local bounding-box extent is
   * smaller than this threshold (in meters). Keeps silhouettes identical while
   * cutting tiny buckles, knobs, cans, pegs, and mullions from the shadow pass.
   */
  minShadowExtent?: number;
  /** Optional shared geometry flag check; always clones before transforming. */
  defaultReceiveShadow?: boolean;
}

const _tmpBox = new THREE.Box3();
const _tmpSize = new THREE.Vector3();
const _rootInv = new THREE.Matrix4();
const _relMat = new THREE.Matrix4();

function getAttrSignature(geo: THREE.BufferGeometry): string {
  const keys = Object.keys(geo.attributes);
  if (!geo.attributes.normal) keys.push('normal');
  keys.sort();
  return keys.join(',');
}

function getMaxWorldExtent(mesh: THREE.Mesh, relMatrix: THREE.Matrix4): number {
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  if (!geo.boundingBox) return 1;
  _tmpBox.copy(geo.boundingBox).applyMatrix4(relMatrix);
  _tmpBox.getSize(_tmpSize);
  return Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z);
}

/**
 * Collapses static child meshes inside a THREE.Group into one merged Mesh per
 * (material, attribute-signature, castShadow, receiveShadow) bucket.
 *
 * Call BEFORE placing the group at its final world position/rotation (or any
 * transform is safely made relative to `root`). Zero visual change: vertices,
 * normals, UVs, PBR textures, and bump maps remain identical.
 */
export function mergeStaticGroupByMaterial(
  root: THREE.Group,
  options: BatchGroupOptions = {},
): number {
  const exclude = options.exclude;
  const minShadowExtent = options.minShadowExtent ?? 0;

  root.updateMatrixWorld(true);
  _rootInv.copy(root.matrixWorld).invert();

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    entries: Array<{ mesh: THREE.Mesh; relMatrix: THREE.Matrix4 }>;
  }

  const buckets = new Map<string, Bucket>();
  const toVisit: THREE.Object3D[] = [...root.children];

  while (toVisit.length > 0) {
    const obj = toVisit.pop()!;
    if (exclude?.has(obj)) continue;
    if (obj.children.length > 0) {
      for (let i = 0; i < obj.children.length; i++) {
        toVisit.push(obj.children[i]);
      }
    }
    if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) continue;
    if (obj instanceof THREE.Mesh) {
      if (Array.isArray(obj.material) || !obj.geometry || !obj.visible) continue;
      const geo = obj.geometry;
      if (!geo.attributes.position) continue;
      // Compute transform strictly relative to `root`
      _relMat.multiplyMatrices(_rootInv, obj.matrixWorld);
      let castShadow = obj.castShadow;
      if (castShadow && minShadowExtent > 0) {
        if (getMaxWorldExtent(obj, _relMat) < minShadowExtent) {
          castShadow = false;
          obj.castShadow = false;
        }
      }
      const receiveShadow = Boolean(obj.receiveShadow || options.defaultReceiveShadow);
      const attrSig = getAttrSignature(geo);
      const bucketKey = `${obj.material.uuid}|${attrSig}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}`;
      let b = buckets.get(bucketKey);
      if (!b) {
        b = { material: obj.material, castShadow, receiveShadow, entries: [] };
        buckets.set(bucketKey, b);
      }
      b.entries.push({ mesh: obj, relMatrix: _relMat.clone() });
    }
  }

  let savedCalls = 0;
  const emptyGroups = new Set<THREE.Object3D>();

  for (const b of buckets.values()) {
    if (b.entries.length < 2) continue;

    let allIndexed = true;
    for (let i = 0; i < b.entries.length; i++) {
      if (!b.entries[i].mesh.geometry.index) {
        allIndexed = false;
        break;
      }
    }

    const prepared: THREE.BufferGeometry[] = [];
    for (let i = 0; i < b.entries.length; i++) {
      const { mesh, relMatrix } = b.entries[i];
      const src = mesh.geometry;
      const g = allIndexed || !src.index ? src.clone() : src.toNonIndexed();
      g.applyMatrix4(relMatrix);
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      prepared.push(g);
    }

    const merged = mergeGeometries(prepared, false);
    for (let i = 0; i < prepared.length; i++) prepared[i].dispose();

    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();

    const mergedMesh = new THREE.Mesh(merged, b.material);
    mergedMesh.castShadow = b.castShadow;
    mergedMesh.receiveShadow = b.receiveShadow;
    mergedMesh.userData._batchedGeo = true;
    root.add(mergedMesh);

    for (let i = 0; i < b.entries.length; i++) {
      const m = b.entries[i].mesh;
      const p = m.parent;
      if (p) {
        p.remove(m);
        if (m.userData._batchedGeo) {
          m.geometry.dispose();
        }
        if (p !== root && p.children.length === 0 && !exclude?.has(p)) {
          emptyGroups.add(p);
        }
      }
    }
    savedCalls += b.entries.length - 1;
  }

  // Prune full empty ancestor chains up to root
  const queue = Array.from(emptyGroups);
  while (queue.length > 0) {
    const eg = queue.pop()!;
    const parent = eg.parent;
    if (!parent || eg === root || eg.children.length > 0 || exclude?.has(eg)) continue;
    parent.remove(eg);
    if (parent !== root && parent.children.length === 0 && !exclude?.has(parent)) {
      queue.push(parent);
    }
  }

  return savedCalls;
}

/** Disposes geometries created by `mergeStaticGroupByMaterial` inside a group. */
export function disposeBatchedGroup(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData._batchedGeo) {
      obj.geometry.dispose();
    }
  });
}
