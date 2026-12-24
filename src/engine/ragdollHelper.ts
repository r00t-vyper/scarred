/**
 * Shared weighty ragdoll physics & upright ground-snapped contact shadow helper.
 * Pure physics solver lives in `src/sim/ragdollPhysics.ts` (unit-tested via node:test)
 * and is re-exported here alongside Three.js raycast & gore stump helpers.
 */
import * as THREE from 'three';

export {
  type RagdollZone,
  type RagdollSeveredFlags,
  type VerletParticle,
  type VerletConstraint,
  type VerletHingeLimit,
  type HumanoidRigDimensions,
  type HumanoidRagdollState,
  type QuadrupedRagdollState,
  type SlopeSample,
  type GroundSampleFn,
  type SolidVoxelFn,
  HR,
  QR,
  HUMANOID_DIMS_STANDARD,
  HUMANOID_DIMS_INFECTED,
  sampleBodySlope,
  createHumanoidRagdoll,
  stepHumanoidRagdoll,
  applyHumanoidRagdollImpulse,
  createQuadrupedRagdoll,
  stepQuadrupedRagdoll,
  applyQuadrupedRagdollImpulse,
} from '../sim/ragdollPhysics';

export * from '../sim/ragdoll';


import {
  HR,
  QR,
  type HumanoidRagdollState,
  type QuadrupedRagdollState,
  type VerletParticle,
} from '../sim/ragdollPhysics';

// ── Zero-GC Three.js World-Space Verlet Bone Alignment Helpers ───────────────

const _vRootPos = new THREE.Vector3();
const _vPelvis = new THREE.Vector3();
const _vChest = new THREE.Vector3();
const _vLSh = new THREE.Vector3();
const _vRSh = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _vSide = new THREE.Vector3();
const _vFwd = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vLocalDir = new THREE.Vector3();
const _vRestUp = new THREE.Vector3(0, 1, 0);
const _vRestDown = new THREE.Vector3(0, -1, 0);
const _vRestFwd = new THREE.Vector3(0, 0, 1);
const _mBasis = new THREE.Matrix4();
const _qRootInv = new THREE.Quaternion();
const _qTorsoWorld = new THREE.Quaternion();
const _qTorsoInv = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qChildWorld = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();
const _qSwing = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'YXZ');

function pToVec(p: VerletParticle, out: THREE.Vector3): THREE.Vector3 {
  return out.set(p.x, p.y, p.z);
}

const _vOrthoAxis = new THREE.Vector3();

function alignBoneSegment(
  bone: THREE.Object3D,
  parentWorldQuatInv: THREE.Quaternion,
  from: VerletParticle,
  to: VerletParticle,
  restDir: THREE.Vector3,
  outBoneWorldQuat: THREE.Quaternion,
): void {
  _vDir.set(to.x - from.x, to.y - from.y, to.z - from.z);
  const lenSq = _vDir.lengthSq();
  if (lenSq < 1e-6) {
    outBoneWorldQuat.copy(parentWorldQuatInv).invert();
    return;
  }
  _vDir.multiplyScalar(1 / Math.sqrt(lenSq));
  // Bring target world direction into parent's local space and swing restDir onto it
  _vLocalDir.copy(_vDir).applyQuaternion(parentWorldQuatInv).normalize();
  const dot = restDir.dot(_vLocalDir);
  if (dot < -0.9992) {
    // Antiparallel vectors flip wildly in setFromUnitVectors; rotate deterministically around local X
    _vOrthoAxis.set(1, 0, 0);
    if (Math.abs(restDir.dot(_vOrthoAxis)) > 0.9) _vOrthoAxis.set(0, 0, 1);
    _vOrthoAxis.cross(restDir).normalize();
    _qSwing.setFromAxisAngle(_vOrthoAxis, Math.PI);
  } else {
    _qSwing.setFromUnitVectors(restDir, _vLocalDir);
  }
  bone.quaternion.copy(_qSwing);
  outBoneWorldQuat.copy(parentWorldQuatInv).invert().multiply(_qSwing);
}

export interface HumanoidRigBones {
  bodyGroup: THREE.Object3D;
  headPivot: THREE.Object3D;
  leftArm: THREE.Object3D;
  leftElbow: THREE.Object3D;
  rightArm: THREE.Object3D;
  rightElbow: THREE.Object3D;
  leftLeg: THREE.Object3D;
  leftKnee: THREE.Object3D;
  rightLeg: THREE.Object3D;
  rightKnee: THREE.Object3D;
  /** Infected rig optional intermediate pelvis/torso pivots (reset to neutral during Verlet drive). */
  pelvis?: THREE.Object3D;
  torsoPivot?: THREE.Object3D;
}

/**
 * Projects a live 16-particle Verlet humanoid ragdoll directly onto a Three.js character rig.
 * Handles both `HUMANOID_SPEC` (+X = left) and `infectedRenderer` (-X = left) via `rg.leftSign`.
 */
export function applyHumanoidVerletToRig(
  rg: HumanoidRagdollState,
  root: THREE.Object3D,
  bones: HumanoidRigBones,
  pelvisRestY = 0.78,
): void {
  const p = rg.particles;
  const pel = p[HR.PELVIS];
  const che = p[HR.CHEST];
  const lSh = p[HR.L_SHOULDER];
  const rSh = p[HR.R_SHOULDER];

  // Reset intermediate pivots so boneGroup maps directly to torso world basis
  if (bones.pelvis) {
    bones.pelvis.position.set(0, pelvisRestY, 0);
    bones.pelvis.quaternion.identity();
  }
  if (bones.torsoPivot) {
    bones.torsoPivot.quaternion.identity();
  }

  _vPelvis.set(pel.x, pel.y, pel.z);
  _vChest.set(che.x, che.y, che.z);
  _vLSh.set(lSh.x, lSh.y, lSh.z);
  _vRSh.set(rSh.x, rSh.y, rSh.z);

  // Orthonormal torso basis: +Y = pelvis->chest, +X = left*ls (right-handed with +Z forward)
  _vUp.subVectors(_vChest, _vPelvis);
  if (_vUp.lengthSq() < 1e-6) _vUp.set(0, 1, 0);
  else _vUp.normalize();

  // Vector from character's -X side to +X side: when leftSign=+1 (L is +X), L - R points +X; when leftSign=-1 (R is +X), R - L points +X
  if (rg.leftSign === 1) _vSide.subVectors(_vLSh, _vRSh);
  else _vSide.subVectors(_vRSh, _vLSh);
  if (_vSide.lengthSq() < 1e-4) {
    _vSide.set(Math.cos(rg.entityYaw), 0, -Math.sin(rg.entityYaw));
  } else {
    _vSide.normalize();
  }

  // +Z (forward) = +X cross +Y with degeneracy guard if shoulders align vertically with spine
  _vFwd.crossVectors(_vSide, _vUp);
  if (_vFwd.lengthSq() < 1e-4) {
    _vFwd.set(Math.sin(rg.entityYaw), 0, Math.cos(rg.entityYaw));
    _vSide.crossVectors(_vUp, _vFwd);
    if (_vSide.lengthSq() < 1e-4) _vSide.set(1, 0, 0);
    else _vSide.normalize();
    _vFwd.crossVectors(_vSide, _vUp).normalize();
  } else {
    _vFwd.normalize();
    // Re-orthogonalize +X = +Y cross +Z
    _vSide.crossVectors(_vUp, _vFwd).normalize();
  }

  _mBasis.makeBasis(_vSide, _vUp, _vFwd);
  _qTorsoWorld.setFromRotationMatrix(_mBasis);

  // Convert torso world transform into `root` local frame
  _eTmp.set(0, root.rotation.y, 0, 'YXZ');
  _qRootInv.setFromEuler(_eTmp).invert();
  _vRootPos.copy(root.position);

  // bodyGroup origin sits pelvisRestY * scaleY below the pelvis pivot in world space
  const scaleY = bones.bodyGroup.scale.y || 1;
  const bgPos = bones.bodyGroup.position;
  bgPos.copy(_vPelvis).addScaledVector(_vUp, -pelvisRestY * scaleY).sub(_vRootPos).applyQuaternion(_qRootInv);
  bones.bodyGroup.quaternion.copy(_qRootInv).multiply(_qTorsoWorld);

  _qTorsoInv.copy(_qTorsoWorld).invert();

  // Head (+Y local)
  if (p[HR.HEAD].active) {
    alignBoneSegment(bones.headPivot, _qTorsoInv, che, p[HR.HEAD], _vRestUp, _qChildWorld);
  }

  // Left arm (-Y local)
  if (p[HR.L_ELBOW].active) {
    alignBoneSegment(bones.leftArm, _qTorsoInv, lSh, p[HR.L_ELBOW], _vRestDown, _qChildWorld);
    if (p[HR.L_HAND].active) {
      _qParentInv.copy(_qChildWorld).invert();
      alignBoneSegment(bones.leftElbow, _qParentInv, p[HR.L_ELBOW], p[HR.L_HAND], _vRestDown, _qTmp);
    }
  }

  // Right arm (-Y local)
  if (p[HR.R_ELBOW].active) {
    alignBoneSegment(bones.rightArm, _qTorsoInv, rSh, p[HR.R_ELBOW], _vRestDown, _qChildWorld);
    if (p[HR.R_HAND].active) {
      _qParentInv.copy(_qChildWorld).invert();
      alignBoneSegment(bones.rightElbow, _qParentInv, p[HR.R_ELBOW], p[HR.R_HAND], _vRestDown, _qTmp);
    }
  }

  // Left leg (-Y local)
  if (p[HR.L_KNEE].active) {
    alignBoneSegment(bones.leftLeg, _qTorsoInv, p[HR.L_HIP], p[HR.L_KNEE], _vRestDown, _qChildWorld);
    if (p[HR.L_FOOT].active) {
      _qParentInv.copy(_qChildWorld).invert();
      alignBoneSegment(bones.leftKnee, _qParentInv, p[HR.L_KNEE], p[HR.L_FOOT], _vRestDown, _qTmp);
    }
  }

  // Right leg (-Y local)
  if (p[HR.R_KNEE].active) {
    alignBoneSegment(bones.rightLeg, _qTorsoInv, p[HR.R_HIP], p[HR.R_KNEE], _vRestDown, _qChildWorld);
    if (p[HR.R_FOOT].active) {
      _qParentInv.copy(_qChildWorld).invert();
      alignBoneSegment(bones.rightKnee, _qParentInv, p[HR.R_KNEE], p[HR.R_FOOT], _vRestDown, _qTmp);
    }
  }
}

/**
 * Projects a live Verlet quadruped or snake ragdoll onto a wildlife rig.
 */
export function applyQuadrupedVerletToRig(
  rg: QuadrupedRagdollState,
  root: THREE.Object3D,
  bodyGroup: THREE.Object3D,
  neckPivot: THREE.Object3D,
  legs: THREE.Object3D[],
): void {
  const p = rg.particles;
  _eTmp.set(0, root.rotation.y, 0, 'YXZ');
  _qRootInv.setFromEuler(_eTmp).invert();
  _vRootPos.copy(root.position);

  if (rg.isSnake) {
    bodyGroup.position.set(0, 0, 0);
    bodyGroup.quaternion.identity();
    if (p.length >= 2) {
      neckPivot.position.copy(pToVec(p[0], _vDir)).sub(_vRootPos).applyQuaternion(_qRootInv);
      neckPivot.rotation.set(0, 0, 0);
    }
    const segCount = Math.min(legs.length, p.length);
    for (let i = 0; i < segCount; i++) {
      const idx = Math.min(p.length - 1, Math.round((i / Math.max(1, segCount - 1)) * (p.length - 1)));
      const nextIdx = Math.min(p.length - 1, idx + 1);
      const prevIdx = Math.max(0, idx - 1);
      legs[i].position.copy(pToVec(p[idx], _vDir)).sub(_vRootPos).applyQuaternion(_qRootInv);
      const tx = p[prevIdx].x - p[nextIdx].x;
      const tz = p[prevIdx].z - p[nextIdx].z;
      if (tx * tx + tz * tz > 1e-6) {
        legs[i].rotation.set(0, Math.atan2(tx, tz) - root.rotation.y, rg.rz);
      }
    }
    return;
  }

  const pel = p[QR.PELVIS];
  const spi = p[QR.SPINE];
  const che = p[QR.CHEST];
  const l0 = p[QR.LEG0_BASE];
  const l1 = p[QR.LEG1_BASE];

  // +Z (forward) = pelvis -> chest
  _vFwd.set(che.x - pel.x, che.y - pel.y, che.z - pel.z);
  if (_vFwd.lengthSq() < 1e-6) _vFwd.set(0, 0, 1);
  else _vFwd.normalize();

  // +X = left side -> right side (LEG1 - LEG0)
  _vSide.set(l1.x - l0.x, l1.y - l0.y, l1.z - l0.z);
  if (_vSide.lengthSq() < 1e-6) _vSide.set(1, 0, 0);
  else _vSide.normalize();

  // +Y = +Z cross +X (points up when standing upright on +X/+Z)
  _vUp.crossVectors(_vFwd, _vSide);
  if (_vUp.lengthSq() < 1e-6) _vUp.set(0, 1, 0);
  else _vUp.normalize();
  _vSide.crossVectors(_vUp, _vFwd).normalize();

  _mBasis.makeBasis(_vSide, _vUp, _vFwd);
  _qTorsoWorld.setFromRotationMatrix(_mBasis);

  const spineScaleY = bodyGroup.scale.y || 1;
  const spineRestY = Math.max(0.24, (rg.legLengths[0] + rg.legLengths[2]) * 0.5 + rg.bodyRadius * 0.35) * spineScaleY;
  bodyGroup.position
    .set(spi.x, spi.y, spi.z)
    .addScaledVector(_vUp, -spineRestY)
    .sub(_vRootPos)
    .applyQuaternion(_qRootInv);
  bodyGroup.quaternion.copy(_qRootInv).multiply(_qTorsoWorld);

  _qTorsoInv.copy(_qTorsoWorld).invert();
  if (p[QR.HEAD].active) {
    alignBoneSegment(neckPivot, _qTorsoInv, p[QR.NECK], p[QR.HEAD], _vRestFwd, _qChildWorld);
  }
  const legCount = Math.min(4, legs.length);
  for (let i = 0; i < legCount; i++) {
    const base = p[QR.LEG0_BASE + i * 2];
    const tip = p[QR.LEG0_BASE + i * 2 + 1];
    if (tip.active) {
      alignBoneSegment(legs[i], _qTorsoInv, base, tip, _vRestDown, _qTmp);
    }
  }
}

export function resetHumanoidLimbTransforms(bones: HumanoidRigBones): void {
  bones.bodyGroup.position.set(0, 0, 0);
  bones.bodyGroup.quaternion.identity();
  bones.headPivot.quaternion.identity();
  bones.leftArm.quaternion.identity();
  bones.leftElbow.quaternion.identity();
  bones.rightArm.quaternion.identity();
  bones.rightElbow.quaternion.identity();
  bones.leftLeg.quaternion.identity();
  bones.leftKnee.quaternion.identity();
  bones.rightLeg.quaternion.identity();
  bones.rightKnee.quaternion.identity();
  if (bones.pelvis) bones.pelvis.quaternion.identity();
  if (bones.torsoPivot) bones.torsoPivot.quaternion.identity();
}

export function resetQuadrupedLimbTransforms(
  bodyGroup: THREE.Object3D,
  neckPivot: THREE.Object3D,
  legs: THREE.Object3D[],
  neckRest?: [number, number, number],
  legRests?: Array<[number, number, number]>,
): void {
  bodyGroup.position.set(0, 0, 0);
  bodyGroup.quaternion.identity();
  neckPivot.quaternion.identity();
  if (neckRest) neckPivot.position.set(neckRest[0], neckRest[1], neckRest[2]);
  for (let i = 0; i < legs.length; i++) {
    legs[i].quaternion.identity();
    if (legRests && legRests[i]) legs[i].position.set(legRests[i][0], legRests[i][1], legRests[i][2]);
  }
}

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
  sampleGroundY?: (wx: number, wz: number, refY?: number) => number,
): void {
  let localY = 0.018;
  if (sampleGroundY) {
    const cosY = Math.cos(entityYaw);
    const sinY = Math.sin(entityYaw);
    const wx = entityX + localOffX * cosY + localOffZ * sinY;
    const wz = entityZ - localOffX * sinY + localOffZ * cosY;
    const gY = sampleGroundY(wx, wz, entityY);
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
