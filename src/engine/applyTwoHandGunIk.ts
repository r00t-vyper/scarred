/**
 * Zero-allocation Three.js bridge for applying pure 2-bone analytical arm IK
 * directly in `bodyGroup` local space (independent of world transform/yaw).
 */
import * as THREE from 'three';
import {
  computeProtractedLeftShoulder,
  getWeaponForegripOffset,
  solveTwoBoneArmIk,
  type Vec3Like,
} from '../sim/twoHandGunIk';
import { HUMANOID_SPEC } from './humanoidSpec';

const _matRight = new THREE.Matrix4();
const _matElbow = new THREE.Matrix4();
const _matWeapon = new THREE.Matrix4();
const _foregrip = new THREE.Vector3();
const _ikQuat = new THREE.Quaternion();
const _baseShoulder: Vec3Like = {
  x: HUMANOID_SPEC.shoulder.x,
  y: HUMANOID_SPEC.shoulder.y,
  z: HUMANOID_SPEC.shoulder.z,
};

export interface ApplyTwoHandGunIkArgs {
  rightArm: THREE.Object3D;
  rightElbow: THREE.Object3D;
  weaponObj: THREE.Object3D;
  leftArm: THREE.Object3D;
  leftElbow: THREE.Object3D;
  weaponCode: string;
  rigKind: 'player' | 'raider' | 'npc';
  /** 0 = rest (no IK), 1 = full lock onto weapon foregrip/support grip. */
  blend: number;
  /** Optional subtle right-shoulder inward tuck (e.g. rifle shoulder pocket). */
  rightShoulderTuckX?: number;
  /** Optional vertical tweak when weapon mount differs from hand center. */
  foregripZScale?: number;
}

/**
 * Resets both shoulder pivots cleanly back to HUMANOID_SPEC rest coordinates.
 */
export function resetHumanoidShoulders(leftArm: THREE.Object3D, rightArm: THREE.Object3D): void {
  leftArm.position.set(HUMANOID_SPEC.shoulder.x, HUMANOID_SPEC.shoulder.y, HUMANOID_SPEC.shoulder.z);
  rightArm.position.set(-HUMANOID_SPEC.shoulder.x, HUMANOID_SPEC.shoulder.y, HUMANOID_SPEC.shoulder.z);
}

/**
 * Computes the weapon foregrip position in `bodyGroup` local space from `rightArm -> rightElbow -> weaponObj`
 * and solves exact 2-bone IK on `leftArm` + `leftElbow` so the left hand physically meets the weapon.
 */
export function applyTwoHandGunIk(args: ApplyTwoHandGunIkArgs): void {
  const blend = Math.max(0, Math.min(1, args.blend));
  if (blend <= 0.005) {
    resetHumanoidShoulders(args.leftArm, args.rightArm);
    return;
  }

  const gripCfg = getWeaponForegripOffset(args.weaponCode, args.rigKind);
  const tuckX = (args.rightShoulderTuckX ?? (gripCfg.isLongGun ? 0.045 : 0.02)) * blend;
  const tuckZ = (gripCfg.isLongGun ? 0.035 : 0.02) * blend;
  args.rightArm.position.set(
    -HUMANOID_SPEC.shoulder.x + tuckX,
    HUMANOID_SPEC.shoulder.y - 0.01 * blend,
    HUMANOID_SPEC.shoulder.z + tuckZ,
  );

  // Build exact local chain matrix inside bodyGroup space: M = rightArm * rightElbow * weaponObj
  args.rightArm.rotation.order = 'YXZ';
  args.rightArm.updateMatrix();
  args.rightElbow.updateMatrix();
  args.weaponObj.updateMatrix();
  _matRight.copy(args.rightArm.matrix);
  _matElbow.multiplyMatrices(_matRight, args.rightElbow.matrix);
  _matWeapon.multiplyMatrices(_matElbow, args.weaponObj.matrix);

  const zScale = args.foregripZScale ?? (gripCfg.isLongGun ? 0.85 : 1.0);
  _foregrip.set(
    gripCfg.foregripOffset.x,
    gripCfg.foregripOffset.y,
    gripCfg.foregripOffset.z * zScale,
  );
  _foregrip.applyMatrix4(_matWeapon);

  const target: Vec3Like = { x: _foregrip.x, y: _foregrip.y, z: _foregrip.z };
  const protracted = computeProtractedLeftShoulder(
    _baseShoulder,
    target,
    blend,
    Math.abs(HUMANOID_SPEC.elbow.y),
    Math.abs(HUMANOID_SPEC.hand.offsetY),
  );
  args.leftArm.position.set(protracted.x, protracted.y, protracted.z);

  const sol = solveTwoBoneArmIk(
    protracted,
    target,
    gripCfg.pole,
    Math.abs(HUMANOID_SPEC.elbow.y),
    Math.abs(HUMANOID_SPEC.hand.offsetY),
  );

  _ikQuat.set(sol.upperArmQuat.x, sol.upperArmQuat.y, sol.upperArmQuat.z, sol.upperArmQuat.w);
  if (blend >= 0.995) {
    args.leftArm.quaternion.copy(_ikQuat);
    args.leftElbow.rotation.set(sol.elbowRotX, 0, 0);
  } else {
    args.leftArm.quaternion.slerp(_ikQuat, blend);
    args.leftElbow.rotation.x = args.leftElbow.rotation.x + (sol.elbowRotX - args.leftElbow.rotation.x) * blend;
    args.leftElbow.rotation.y = 0;
    args.leftElbow.rotation.z = 0;
  }
}
