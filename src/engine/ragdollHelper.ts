/**
 * Shared weighty ragdoll physics & upright ground-snapped contact shadow helper.
 * Pure physics solver lives in `src/sim/ragdollPhysics.ts` (unit-tested via node:test)
 * and is re-exported here alongside Three.js raycast & gore stump helpers.
 */
import * as THREE from 'three';

export {
  type RagdollZone,
  type HumanoidRagdollState,
  type QuadrupedRagdollState,
  type SlopeSample,
  sampleBodySlope,
  createHumanoidRagdoll,
  stepHumanoidRagdoll,
  applyHumanoidRagdollImpulse,
  createQuadrupedRagdoll,
  stepQuadrupedRagdoll,
  applyQuadrupedRagdollImpulse,
} from '../sim/ragdollPhysics';

/**
 * Keeps a contact shadow plane strictly upright (flat horizontal on the ground block)
 * and snaps its vertical offset directly onto the underlying ground surface height.
 */
export function snapShadowPlaneToGround(
  shadow: THREE.Mesh,
  entityX: number,
  entityY: number,
  entityZ: number,
  entityYaw: number,
  localOffX: number,
  localOffZ: number,
  scaleX: number,
  scaleY: number,
  rotZ: number,
  sampleGroundY?: (wx: number, wz: number) => number,
): void {
  let localY = 0.018;
  if (sampleGroundY) {
    const cosY = Math.cos(entityYaw);
    const sinY = Math.sin(entityYaw);
    const wx = entityX + localOffX * cosY + localOffZ * sinY;
    const wz = entityZ - localOffX * sinY + localOffZ * cosY;
    const gY = sampleGroundY(wx, wz);
    if (Number.isFinite(gY)) {
      const delta = gY - entityY;
      // Only snap within realistic ledge/slope bounds so shadows don't jump onto roofs above
      if (delta >= -2.5 && delta <= 1.25) {
        localY = delta + 0.018;
      }
    }
  }
  shadow.visible = true;
  shadow.position.set(localOffX, localY, localOffZ);
  shadow.rotation.set(-Math.PI * 0.5, 0, rotZ);
  shadow.scale.set(scaleX, scaleY, 1);
}

export type RigGoreLimb = 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';

export interface RigHitResult {
  dist: number;
  zone: 'head' | 'torso' | 'limbs';
  goreLimb?: RigGoreLimb;
  hx: number;
  hy: number;
  hz: number;
  nx: number;
  ny: number;
  nz: number;
}

const _rigRaycaster = new THREE.Raycaster();
const _rigOrigin = new THREE.Vector3();
const _rigDir = new THREE.Vector3();
const _rigNormalMat = new THREE.Matrix3();
const _rigWorldNormal = new THREE.Vector3();
const _rigMeshQueue: THREE.Mesh[] = [];
const _rigIntersects: THREE.Intersection[] = [];

function collectRaycastableMeshes(obj: THREE.Object3D, out: THREE.Mesh[]): void {
  if (!obj.visible || obj.userData.ignoreRaycast) return;
  if ((obj as THREE.Mesh).isMesh) {
    out.push(obj as THREE.Mesh);
  }
  const children = obj.children;
  for (let i = 0; i < children.length; i++) {
    collectRaycastableMeshes(children[i], out);
  }
}

/**
 * Zero-GC exact world-space raycast against an articulated entity rig.
 * Strictly skips hidden/severed limb subtrees, stump caps, contact shadows,
 * muzzle flashes, and objects tagged `userData.ignoreRaycast = true`.
 */
export function raycastRigHierarchy(
  root: THREE.Object3D,
  bodyGroup: THREE.Object3D,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  classify: (hitObj: THREE.Object3D) => { zone: 'head' | 'torso' | 'limbs'; goreLimb?: RigGoreLimb },
): RigHitResult | null {
  const dirLen = Math.hypot(dx, dy, dz);
  if (dirLen < 1e-6 || maxDist <= 0) return null;
  const invLen = 1 / dirLen;

  root.updateWorldMatrix(true, true);
  _rigOrigin.set(ox, oy, oz);
  _rigDir.set(dx * invLen, dy * invLen, dz * invLen);
  _rigRaycaster.set(_rigOrigin, _rigDir);
  _rigRaycaster.near = 0;
  _rigRaycaster.far = maxDist;

  _rigMeshQueue.length = 0;
  collectRaycastableMeshes(bodyGroup, _rigMeshQueue);
  if (_rigMeshQueue.length === 0) return null;

  _rigIntersects.length = 0;
  _rigRaycaster.intersectObjects(_rigMeshQueue, false, _rigIntersects);
  _rigMeshQueue.length = 0;
  if (_rigIntersects.length === 0) return null;

  const best = _rigIntersects[0];
  _rigIntersects.length = 0;

  const cls = classify(best.object);
  if (best.face) {
    _rigNormalMat.getNormalMatrix(best.object.matrixWorld);
    _rigWorldNormal.copy(best.face.normal).applyMatrix3(_rigNormalMat).normalize();
  } else {
    _rigWorldNormal.set(-_rigDir.x, -_rigDir.y, -_rigDir.z);
  }

  return {
    dist: best.distance,
    zone: cls.zone,
    goreLimb: cls.goreLimb,
    hx: best.point.x,
    hy: best.point.y,
    hz: best.point.z,
    nx: _rigWorldNormal.x,
    ny: _rigWorldNormal.y,
    nz: _rigWorldNormal.z,
  };
}

export function isDescendantOf(obj: THREE.Object3D, ancestor: THREE.Object3D | null | undefined): boolean {
  if (!ancestor) return false;
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

export interface SharedGoreStumpAssets {
  fleshGeo: THREE.BoxGeometry;
  neckFleshGeo: THREE.BoxGeometry;
  boneGeo: THREE.BoxGeometry;
  fleshMat: THREE.MeshStandardMaterial;
  boneMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSharedGoreStumpAssets(): SharedGoreStumpAssets {
  const fleshGeo = new THREE.BoxGeometry(0.115, 0.048, 0.115);
  const neckFleshGeo = new THREE.BoxGeometry(0.165, 0.056, 0.165);
  const boneGeo = new THREE.BoxGeometry(0.038, 0.072, 0.038);
  const fleshMat = new THREE.MeshStandardMaterial({
    color: 0x6c0b0f,
    roughness: 0.42,
    metalness: 0.08,
    emissive: 0x220203,
    emissiveIntensity: 0.25,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: 0xe6dac2,
    roughness: 0.62,
    metalness: 0.02,
  });
  return {
    fleshGeo,
    neckFleshGeo,
    boneGeo,
    fleshMat,
    boneMat,
    dispose: () => {
      fleshGeo.dispose();
      neckFleshGeo.dispose();
      boneGeo.dispose();
      fleshMat.dispose();
      boneMat.dispose();
    },
  };
}

export function createGoreStumpCap(
  assets: SharedGoreStumpAssets,
  isNeck: boolean,
  dir: 'up' | 'down' | 'left' | 'right' | 'forward' | 'back',
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();
  g.visible = false;
  g.userData.ignoreRaycast = true;
  const flesh = new THREE.Mesh(isNeck ? assets.neckFleshGeo : assets.fleshGeo, assets.fleshMat);
  const bone = new THREE.Mesh(assets.boneGeo, assets.boneMat);
  if (dir === 'up') {
    bone.position.set(0, 0.032, 0);
  } else if (dir === 'down') {
    flesh.rotation.z = Math.PI;
    bone.position.set(0, -0.032, 0);
  } else if (dir === 'left') {
    flesh.rotation.z = Math.PI * 0.5;
    bone.rotation.z = Math.PI * 0.5;
    bone.position.set(-0.032, 0, 0);
  } else if (dir === 'right') {
    flesh.rotation.z = -Math.PI * 0.5;
    bone.rotation.z = -Math.PI * 0.5;
    bone.position.set(0.032, 0, 0);
  } else if (dir === 'forward') {
    flesh.rotation.x = Math.PI * 0.5;
    bone.rotation.x = Math.PI * 0.5;
    bone.position.set(0, 0, 0.032);
  } else {
    flesh.rotation.x = -Math.PI * 0.5;
    bone.rotation.x = -Math.PI * 0.5;
    bone.position.set(0, 0, -0.032);
  }
  if (scale !== 1) g.scale.setScalar(scale);
  g.add(flesh, bone);
  return g;
}
