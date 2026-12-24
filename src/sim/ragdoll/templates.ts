/**
 * Universal Archetype Templates for all 6 required model types:
 * 1. biped_humanoid
 * 2. quadruped
 * 3. multi_limb_arachnid
 * 4. winged_avian_dragon
 * 5. serpentine_chain
 * 6. heavy_mech_golem
 *
 * Every profile uses inset smooth proxies, restitution = 0.0 on all joint limits,
 * realistic mass ratios (<= 1:5 enforced by solver too), and anatomical limits.
 */

import type { RagdollBodyDef, RagdollJointDef, RagdollProfile } from './types';

const DEFAULT_LOD = {
  fullDistM: 28,
  simplifiedDistM: 64,
  frozenDistM: 120,
  maxActiveRagdolls: 18,
} as const;

export function createBipedHumanoidProfile(voxelScale = 0.5): RagdollProfile {
  const bodies: RagdollBodyDef[] = [
    { name: 'pelvis', parent: null, proxy: { shape: 'rounded_box', radius: 0.04, halfExtents: [0.13, 0.09, 0.09], socketInset: 0.02 }, localOffset: [0, 0.92, 0], massKg: 14.0, material: 'flesh', allowCCD: true },
    { name: 'spine', parent: 'pelvis', proxy: { shape: 'rounded_box', radius: 0.04, halfExtents: [0.14, 0.14, 0.10], socketInset: 0.02 }, localOffset: [0, 0.25, 0], massKg: 19.0, material: 'flesh', allowCCD: true },
    { name: 'chest', parent: 'spine', proxy: { shape: 'rounded_box', radius: 0.04, halfExtents: [0.16, 0.14, 0.11], socketInset: 0.02 }, localOffset: [0, 0.24, 0], massKg: 17.0, material: 'flesh', allowCCD: true },
    { name: 'neck', parent: 'chest', proxy: { shape: 'capsule', radius: 0.055, halfHeight: 0.05, socketInset: 0.015 }, localOffset: [0, 0.19, 0], massKg: 3.6, material: 'flesh' },
    { name: 'head', parent: 'neck', proxy: { shape: 'sphere', radius: 0.12, socketInset: 0.01 }, localOffset: [0, 0.14, 0], massKg: 5.2, material: 'flesh', allowCCD: true, breakableTag: 'head' },
    { name: 'upper_arm_l', parent: 'chest', proxy: { shape: 'capsule', radius: 0.055, halfHeight: 0.11, socketInset: 0.015 }, localOffset: [-0.24, 0.09, 0], massKg: 3.8, material: 'flesh' },
    { name: 'forearm_l', parent: 'upper_arm_l', proxy: { shape: 'capsule', radius: 0.048, halfHeight: 0.10, socketInset: 0.015 }, localOffset: [0, -0.28, 0], massKg: 2.2, material: 'flesh', breakableTag: 'arm_l' },
    { name: 'upper_arm_r', parent: 'chest', proxy: { shape: 'capsule', radius: 0.055, halfHeight: 0.11, socketInset: 0.015 }, localOffset: [0.24, 0.09, 0], massKg: 3.8, material: 'flesh' },
    { name: 'forearm_r', parent: 'upper_arm_r', proxy: { shape: 'capsule', radius: 0.048, halfHeight: 0.10, socketInset: 0.015 }, localOffset: [0, -0.28, 0], massKg: 2.2, material: 'flesh', breakableTag: 'arm_r' },
    { name: 'thigh_l', parent: 'pelvis', proxy: { shape: 'capsule', radius: 0.075, halfHeight: 0.15, socketInset: 0.015 }, localOffset: [-0.10, -0.26, 0], massKg: 7.5, material: 'flesh' },
    { name: 'shin_l', parent: 'thigh_l', proxy: { shape: 'capsule', radius: 0.06, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [0, -0.38, 0], massKg: 4.0, material: 'flesh', breakableTag: 'leg_l' },
    { name: 'foot_l', parent: 'shin_l', proxy: { shape: 'rounded_box', radius: 0.025, halfExtents: [0.05, 0.035, 0.09], socketInset: 0.01 }, localOffset: [0, -0.22, 0.05], massKg: 1.4, material: 'dirt' },
    { name: 'thigh_r', parent: 'pelvis', proxy: { shape: 'capsule', radius: 0.075, halfHeight: 0.15, socketInset: 0.015 }, localOffset: [0.10, -0.26, 0], massKg: 7.5, material: 'flesh' },
    { name: 'shin_r', parent: 'thigh_r', proxy: { shape: 'capsule', radius: 0.06, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [0, -0.38, 0], massKg: 4.0, material: 'flesh', breakableTag: 'leg_r' },
    { name: 'foot_r', parent: 'shin_r', proxy: { shape: 'rounded_box', radius: 0.025, halfExtents: [0.05, 0.035, 0.09], socketInset: 0.01 }, localOffset: [0, -0.22, 0.05], massKg: 1.4, material: 'dirt' },
  ];
  const joints: RagdollJointDef[] = [
    { name: 'j_spine', parent: 'pelvis', child: 'spine', type: 'ConeTwist', anchorParent: [0, 0.11, 0], anchorChild: [0, -0.14, 0], swingY: 0.42, swingZ: 0.35, twistMin: -0.35, twistMax: 0.35, passiveDamping: 0.45, restitution: 0.0 },
    { name: 'j_chest', parent: 'spine', child: 'chest', type: 'ConeTwist', anchorParent: [0, 0.14, 0], anchorChild: [0, -0.12, 0], swingY: 0.38, swingZ: 0.32, twistMin: -0.38, twistMax: 0.38, passiveDamping: 0.45, restitution: 0.0 },
    { name: 'j_neck', parent: 'chest', child: 'neck', type: 'ConeTwist', anchorParent: [0, 0.15, 0], anchorChild: [0, -0.05, 0], swingY: 0.55, swingZ: 0.45, twistMin: -0.65, twistMax: 0.65, passiveDamping: 0.35, restitution: 0.0 },
    { name: 'j_head', parent: 'neck', child: 'head', type: 'ConeTwist', anchorParent: [0, 0.06, 0], anchorChild: [0, -0.09, 0], swingY: 0.5, swingZ: 0.42, twistMin: -0.7, twistMax: 0.7, passiveDamping: 0.32, restitution: 0.0 },
    { name: 'j_shoulder_l', parent: 'chest', child: 'upper_arm_l', type: 'ConeTwist', anchorParent: [-0.21, 0.10, 0], anchorChild: [0, 0.12, 0], swingY: 1.45, swingZ: 1.2, twistMin: -1.1, twistMax: 1.0, passiveDamping: 0.25, restitution: 0.0 },
    { name: 'j_elbow_l', parent: 'upper_arm_l', child: 'forearm_l', type: 'Hinge', anchorParent: [0, -0.15, 0], anchorChild: [0, 0.12, 0], axis: [1, 0, 0], minAngle: 0, maxAngle: 2.35, passiveDamping: 0.28, restitution: 0.0 },
    { name: 'j_shoulder_r', parent: 'chest', child: 'upper_arm_r', type: 'ConeTwist', anchorParent: [0.21, 0.10, 0], anchorChild: [0, 0.12, 0], swingY: 1.45, swingZ: 1.2, twistMin: -1.0, twistMax: 1.1, passiveDamping: 0.25, restitution: 0.0 },
    { name: 'j_elbow_r', parent: 'upper_arm_r', child: 'forearm_r', type: 'Hinge', anchorParent: [0, -0.15, 0], anchorChild: [0, 0.12, 0], axis: [1, 0, 0], minAngle: 0, maxAngle: 2.35, passiveDamping: 0.28, restitution: 0.0 },
    { name: 'j_hip_l', parent: 'pelvis', child: 'thigh_l', type: 'ConeTwist', anchorParent: [-0.10, -0.09, 0], anchorChild: [0, 0.17, 0], swingY: 1.15, swingZ: 0.72, twistMin: -0.55, twistMax: 0.65, passiveDamping: 0.35, restitution: 0.0 },
    { name: 'j_knee_l', parent: 'thigh_l', child: 'shin_l', type: 'Hinge', anchorParent: [0, -0.19, 0], anchorChild: [0, 0.19, 0], axis: [1, 0, 0], minAngle: -2.25, maxAngle: 0.04, passiveDamping: 0.30, restitution: 0.0 },
    { name: 'j_ankle_l', parent: 'shin_l', child: 'foot_l', type: 'Hinge', anchorParent: [0, -0.19, 0], anchorChild: [0, 0.04, -0.05], axis: [1, 0, 0], minAngle: -0.65, maxAngle: 0.55, passiveDamping: 0.35, restitution: 0.0 },
    { name: 'j_hip_r', parent: 'pelvis', child: 'thigh_r', type: 'ConeTwist', anchorParent: [0.10, -0.09, 0], anchorChild: [0, 0.17, 0], swingY: 1.15, swingZ: 0.72, twistMin: -0.65, twistMax: 0.55, passiveDamping: 0.35, restitution: 0.0 },
    { name: 'j_knee_r', parent: 'thigh_r', child: 'shin_r', type: 'Hinge', anchorParent: [0, -0.19, 0], anchorChild: [0, 0.19, 0], axis: [1, 0, 0], minAngle: -2.25, maxAngle: 0.04, passiveDamping: 0.30, restitution: 0.0 },
    { name: 'j_ankle_r', parent: 'shin_r', child: 'foot_r', type: 'Hinge', anchorParent: [0, -0.19, 0], anchorChild: [0, 0.04, -0.05], axis: [1, 0, 0], minAngle: -0.65, maxAngle: 0.55, passiveDamping: 0.35, restitution: 0.0 },
  ];
  return {
    profileId: 'core:biped_humanoid',
    voxelScale,
    substeps: 3,
    gravityY: -9.81,
    maxMassRatio: 5.0,
    maxDepenetrationVelocity: 3.5,
    impactRestitution: 0.04,
    sleepEnergyThreshold: 0.28,
    sleepDelayS: 0.65,
    bodies,
    joints,
    selfCollision: {
      hopDistance: 2,
      excludePairs: [['thigh_l', 'thigh_r'], ['upper_arm_l', 'neck'], ['upper_arm_r', 'neck']],
      enableFarLimbSelfCollision: true,
    },
    motorProfile: { kP: 85, kD: 14, maxTorque: 160, muscleStrength: 1.0, getUpBlendSpeed: 2.2, enableGetUpRecovery: true },
    ragdollLod: DEFAULT_LOD,
  };
}

export function createQuadrupedProfile(voxelScale = 0.5): RagdollProfile {
  const bodies: RagdollBodyDef[] = [
    { name: 'pelvis', parent: null, proxy: { shape: 'rounded_box', radius: 0.04, halfExtents: [0.15, 0.13, 0.18], socketInset: 0.02 }, localOffset: [0, 0.72, -0.32], massKg: 24.0, material: 'flesh', allowCCD: true },
    { name: 'torso', parent: 'pelvis', proxy: { shape: 'rounded_box', radius: 0.05, halfExtents: [0.17, 0.15, 0.26], socketInset: 0.02 }, localOffset: [0, 0.03, 0.44], massKg: 32.0, material: 'flesh', allowCCD: true },
    { name: 'neck', parent: 'torso', proxy: { shape: 'capsule', radius: 0.09, halfHeight: 0.14, socketInset: 0.02 }, localOffset: [0, 0.14, 0.30], massKg: 9.0, material: 'flesh' },
    { name: 'head', parent: 'neck', proxy: { shape: 'rounded_box', radius: 0.04, halfExtents: [0.09, 0.09, 0.14], socketInset: 0.015 }, localOffset: [0, 0.10, 0.20], massKg: 7.0, material: 'flesh', allowCCD: true },
    { name: 'tail_1', parent: 'pelvis', proxy: { shape: 'capsule', radius: 0.04, halfHeight: 0.12, socketInset: 0.01 }, localOffset: [0, 0.04, -0.28], massKg: 4.8, material: 'flesh' },
    { name: 'tail_2', parent: 'tail_1', proxy: { shape: 'capsule', radius: 0.03, halfHeight: 0.12, socketInset: 0.01 }, localOffset: [0, -0.02, -0.26], massKg: 1.5, material: 'flesh' },
    { name: 'fl_upper', parent: 'torso', proxy: { shape: 'capsule', radius: 0.06, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [-0.15, -0.22, 0.18], massKg: 7.2, material: 'flesh' },
    { name: 'fl_lower', parent: 'fl_upper', proxy: { shape: 'capsule', radius: 0.045, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [0, -0.34, 0], massKg: 3.4, material: 'dirt' },
    { name: 'fr_upper', parent: 'torso', proxy: { shape: 'capsule', radius: 0.06, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [0.15, -0.22, 0.18], massKg: 7.2, material: 'flesh' },
    { name: 'fr_lower', parent: 'fr_upper', proxy: { shape: 'capsule', radius: 0.045, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [0, -0.34, 0], massKg: 3.4, material: 'dirt' },
    { name: 'bl_upper', parent: 'pelvis', proxy: { shape: 'capsule', radius: 0.068, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [-0.15, -0.22, -0.06], massKg: 7.8, material: 'flesh' },
    { name: 'bl_lower', parent: 'bl_upper', proxy: { shape: 'capsule', radius: 0.045, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [0, -0.34, 0], massKg: 3.4, material: 'dirt' },
    { name: 'br_upper', parent: 'pelvis', proxy: { shape: 'capsule', radius: 0.068, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [0.15, -0.22, -0.06], massKg: 7.8, material: 'flesh' },
    { name: 'br_lower', parent: 'br_upper', proxy: { shape: 'capsule', radius: 0.045, halfHeight: 0.16, socketInset: 0.015 }, localOffset: [0, -0.34, 0], massKg: 3.4, material: 'dirt' },
  ];
  const joints: RagdollJointDef[] = [
    { name: 'j_spine', parent: 'pelvis', child: 'torso', type: 'ConeTwist', anchorParent: [0, 0.02, 0.18], anchorChild: [0, -0.01, -0.26], swingY: 0.45, swingZ: 0.38, twistMin: -0.3, twistMax: 0.3, passiveDamping: 0.45, restitution: 0.0 },
    { name: 'j_neck', parent: 'torso', child: 'neck', type: 'ConeTwist', anchorParent: [0, 0.08, 0.24], anchorChild: [0, -0.06, -0.08], swingY: 0.72, swingZ: 0.55, twistMin: -0.45, twistMax: 0.45, passiveDamping: 0.35, restitution: 0.0 },
    { name: 'j_head', parent: 'neck', child: 'head', type: 'ConeTwist', anchorParent: [0, 0.10, 0.10], anchorChild: [0, 0.0, -0.10], swingY: 0.55, swingZ: 0.45, twistMin: -0.45, twistMax: 0.45, passiveDamping: 0.32, restitution: 0.0 },
    { name: 'j_tail1', parent: 'pelvis', child: 'tail_1', type: 'ConeTwist', anchorParent: [0, 0.04, -0.18], anchorChild: [0, 0, 0.11], swingY: 0.9, swingZ: 0.9, twistMin: -0.4, twistMax: 0.4, passiveDamping: 0.2, restitution: 0.0 },
    { name: 'j_tail2', parent: 'tail_1', child: 'tail_2', type: 'ConeTwist', anchorParent: [0, 0, -0.13], anchorChild: [0, 0, 0.12], swingY: 0.9, swingZ: 0.9, twistMin: -0.4, twistMax: 0.4, passiveDamping: 0.18, restitution: 0.0 },
    { name: 'j_fl_hip', parent: 'torso', child: 'fl_upper', type: 'ConeTwist', anchorParent: [-0.15, -0.08, 0.18], anchorChild: [0, 0.15, 0], swingY: 0.95, swingZ: 0.45, twistMin: -0.25, twistMax: 0.25, passiveDamping: 0.34, restitution: 0.0 },
    { name: 'j_fl_knee', parent: 'fl_upper', child: 'fl_lower', type: 'Hinge', anchorParent: [0, -0.17, 0], anchorChild: [0, 0.17, 0], axis: [1, 0, 0], minAngle: -1.9, maxAngle: 0.08, passiveDamping: 0.3, restitution: 0.0 },
    { name: 'j_fr_hip', parent: 'torso', child: 'fr_upper', type: 'ConeTwist', anchorParent: [0.15, -0.08, 0.18], anchorChild: [0, 0.15, 0], swingY: 0.95, swingZ: 0.45, twistMin: -0.25, twistMax: 0.25, passiveDamping: 0.34, restitution: 0.0 },
    { name: 'j_fr_knee', parent: 'fr_upper', child: 'fr_lower', type: 'Hinge', anchorParent: [0, -0.17, 0], anchorChild: [0, 0.17, 0], axis: [1, 0, 0], minAngle: -1.9, maxAngle: 0.08, passiveDamping: 0.3, restitution: 0.0 },
    { name: 'j_bl_hip', parent: 'pelvis', child: 'bl_upper', type: 'ConeTwist', anchorParent: [-0.15, -0.08, -0.06], anchorChild: [0, 0.15, 0], swingY: 0.95, swingZ: 0.45, twistMin: -0.25, twistMax: 0.25, passiveDamping: 0.34, restitution: 0.0 },
    { name: 'j_bl_knee', parent: 'bl_upper', child: 'bl_lower', type: 'Hinge', anchorParent: [0, -0.17, 0], anchorChild: [0, 0.17, 0], axis: [1, 0, 0], minAngle: -0.08, maxAngle: 1.9, passiveDamping: 0.3, restitution: 0.0 },
    { name: 'j_br_hip', parent: 'pelvis', child: 'br_upper', type: 'ConeTwist', anchorParent: [0.15, -0.08, -0.06], anchorChild: [0, 0.15, 0], swingY: 0.95, swingZ: 0.45, twistMin: -0.25, twistMax: 0.25, passiveDamping: 0.34, restitution: 0.0 },
    { name: 'j_br_knee', parent: 'br_upper', child: 'br_lower', type: 'Hinge', anchorParent: [0, -0.17, 0], anchorChild: [0, 0.17, 0], axis: [1, 0, 0], minAngle: -0.08, maxAngle: 1.9, passiveDamping: 0.3, restitution: 0.0 },
  ];
  return {
    profileId: 'core:quadruped',
    voxelScale,
    substeps: 3,
    gravityY: -9.81,
    maxMassRatio: 5.0,
    maxDepenetrationVelocity: 3.5,
    impactRestitution: 0.04,
    sleepEnergyThreshold: 0.38,
    sleepDelayS: 0.65,
    bodies,
    joints,
    selfCollision: { hopDistance: 2, enableFarLimbSelfCollision: true },
    motorProfile: { kP: 90, kD: 15, maxTorque: 210, muscleStrength: 1.0, getUpBlendSpeed: 2.0, enableGetUpRecovery: true },
    ragdollLod: DEFAULT_LOD,
  };
}

export function createMultiLimbArachnidProfile(voxelScale = 0.5): RagdollProfile {
  const bodies: RagdollBodyDef[] = [
    { name: 'thorax', parent: null, proxy: { shape: 'sphere', radius: 0.22, socketInset: 0.02 }, localOffset: [0, 0.46, 0], massKg: 12.0, material: 'chitin', allowCCD: true },
    { name: 'abdomen', parent: 'thorax', proxy: { shape: 'rounded_box', radius: 0.08, halfExtents: [0.22, 0.14, 0.26], socketInset: 0.02 }, localOffset: [0, 0.06, -0.44], massKg: 16.0, material: 'chitin', allowCCD: true },
  ];
  const joints: RagdollJointDef[] = [
    { name: 'j_abdomen', parent: 'thorax', child: 'abdomen', type: 'ConeTwist', anchorParent: [0, 0, -0.18], anchorChild: [0, 0, 0.24], swingY: 0.42, swingZ: 0.35, twistMin: -0.25, twistMax: 0.25, passiveDamping: 0.4, restitution: 0.0 },
  ];

  // 8 two-segment chitin legs radiating around the thorax
  const angles = [-1.05, -0.35, 0.35, 1.05];
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const side = sideIdx === 0 ? -1 : 1;
    const sName = sideIdx === 0 ? 'l' : 'r';
    for (let i = 0; i < 4; i++) {
      const ang = angles[i];
      const ox = side * Math.cos(ang * 0.5) * 0.22;
      const oz = Math.sin(ang) * 0.20;
      const femur = `leg_${sName}${i}_femur`;
      const tibia = `leg_${sName}${i}_tibia`;
      bodies.push(
        { name: femur, parent: 'thorax', proxy: { shape: 'capsule', radius: 0.036, halfHeight: 0.16, socketInset: 0.01 }, localOffset: [ox * 1.9, 0.06, oz * 1.5], massKg: 2.6, material: 'chitin' },
        { name: tibia, parent: femur, proxy: { shape: 'capsule', radius: 0.026, halfHeight: 0.20, socketInset: 0.01 }, localOffset: [side * 0.28, -0.30, 0], massKg: 1.0, material: 'chitin' },
      );
      joints.push(
        { name: `j_${femur}`, parent: 'thorax', child: femur, type: 'ConeTwist', anchorParent: [ox, 0, oz], anchorChild: [-side * 0.15, 0, 0], swingY: 0.8, swingZ: 0.85, twistMin: -0.3, twistMax: 0.3, passiveDamping: 0.35, restitution: 0.0 },
        { name: `j_${tibia}`, parent: femur, child: tibia, type: 'Hinge', anchorParent: [side * 0.16, 0, 0], anchorChild: [0, 0.18, 0], axis: [0, 0, 1], minAngle: -1.8, maxAngle: 0.2, passiveDamping: 0.32, restitution: 0.0 },
      );
    }
  }
  return {
    profileId: 'core:multi_limb_arachnid',
    voxelScale,
    substeps: 3,
    gravityY: -9.81,
    maxMassRatio: 5.0,
    maxDepenetrationVelocity: 3.2,
    impactRestitution: 0.03,
    sleepEnergyThreshold: 0.25,
    sleepDelayS: 0.7,
    bodies,
    joints,
    selfCollision: { hopDistance: 2, enableFarLimbSelfCollision: false },
    motorProfile: { kP: 70, kD: 12, maxTorque: 120, muscleStrength: 1.0, getUpBlendSpeed: 2.4, enableGetUpRecovery: true },
    ragdollLod: DEFAULT_LOD,
  };
}

export function createWingedAvianDragonProfile(voxelScale = 0.5): RagdollProfile {
  const bodies: RagdollBodyDef[] = [
    { name: 'torso', parent: null, proxy: { shape: 'rounded_box', radius: 0.06, halfExtents: [0.22, 0.18, 0.34], socketInset: 0.02 }, localOffset: [0, 1.35, 0], massKg: 36.0, material: 'chitin', allowCCD: true },
    { name: 'neck', parent: 'torso', proxy: { shape: 'capsule', radius: 0.085, halfHeight: 0.18, socketInset: 0.015 }, localOffset: [0, 0.22, 0.42], massKg: 8.5, material: 'chitin' },
    { name: 'head', parent: 'neck', proxy: { shape: 'rounded_box', radius: 0.04, halfExtents: [0.10, 0.09, 0.18], socketInset: 0.015 }, localOffset: [0, 0.14, 0.28], massKg: 6.5, material: 'chitin', allowCCD: true },
    // 3-segment tail
    { name: 'tail_1', parent: 'torso', proxy: { shape: 'capsule', radius: 0.10, halfHeight: 0.18, socketInset: 0.015 }, localOffset: [0, -0.04, -0.50], massKg: 8.5, material: 'chitin' },
    { name: 'tail_2', parent: 'tail_1', proxy: { shape: 'capsule', radius: 0.075, halfHeight: 0.18, socketInset: 0.015 }, localOffset: [0, -0.02, -0.38], massKg: 4.0, material: 'chitin' },
    { name: 'tail_3', parent: 'tail_2', proxy: { shape: 'capsule', radius: 0.05, halfHeight: 0.16, socketInset: 0.01 }, localOffset: [0, -0.01, -0.34], massKg: 1.8, material: 'chitin' },
    // Left 3-segment wing
    { name: 'wing_l_1', parent: 'torso', proxy: { shape: 'rounded_box', radius: 0.025, halfExtents: [0.24, 0.04, 0.16], socketInset: 0.01 }, localOffset: [-0.46, 0.12, 0.10], massKg: 8.0, material: 'flesh', buoyancyScale: 1.2 },
    { name: 'wing_l_2', parent: 'wing_l_1', proxy: { shape: 'rounded_box', radius: 0.02, halfExtents: [0.28, 0.03, 0.14], socketInset: 0.01 }, localOffset: [-0.52, 0, -0.02], massKg: 3.4, material: 'flesh', buoyancyScale: 1.3 },
    { name: 'wing_l_3', parent: 'wing_l_2', proxy: { shape: 'rounded_box', radius: 0.015, halfExtents: [0.24, 0.025, 0.11], socketInset: 0.01 }, localOffset: [-0.48, 0, -0.04], massKg: 1.4, material: 'flesh', buoyancyScale: 1.4 },
    // Right 3-segment wing
    { name: 'wing_r_1', parent: 'torso', proxy: { shape: 'rounded_box', radius: 0.025, halfExtents: [0.24, 0.04, 0.16], socketInset: 0.01 }, localOffset: [0.46, 0.12, 0.10], massKg: 8.0, material: 'flesh', buoyancyScale: 1.2 },
    { name: 'wing_r_2', parent: 'wing_r_1', proxy: { shape: 'rounded_box', radius: 0.02, halfExtents: [0.28, 0.03, 0.14], socketInset: 0.01 }, localOffset: [0.52, 0, -0.02], massKg: 3.4, material: 'flesh', buoyancyScale: 1.3 },
    { name: 'wing_r_3', parent: 'wing_r_2', proxy: { shape: 'rounded_box', radius: 0.015, halfExtents: [0.24, 0.025, 0.11], socketInset: 0.01 }, localOffset: [0.48, 0, -0.04], massKg: 1.4, material: 'flesh', buoyancyScale: 1.4 },
    // Hind legs
    { name: 'leg_l_upper', parent: 'torso', proxy: { shape: 'capsule', radius: 0.08, halfHeight: 0.18, socketInset: 0.015 }, localOffset: [-0.20, -0.26, -0.14], massKg: 8.0, material: 'chitin' },
    { name: 'leg_l_lower', parent: 'leg_l_upper', proxy: { shape: 'capsule', radius: 0.055, halfHeight: 0.18, socketInset: 0.015 }, localOffset: [0, -0.38, 0], massKg: 3.2, material: 'dirt' },
    { name: 'leg_r_upper', parent: 'torso', proxy: { shape: 'capsule', radius: 0.08, halfHeight: 0.18, socketInset: 0.015 }, localOffset: [0.20, -0.26, -0.14], massKg: 8.0, material: 'chitin' },
    { name: 'leg_r_lower', parent: 'leg_r_upper', proxy: { shape: 'capsule', radius: 0.055, halfHeight: 0.18, socketInset: 0.015 }, localOffset: [0, -0.38, 0], massKg: 3.2, material: 'dirt' },
  ];
  const joints: RagdollJointDef[] = [
    { name: 'j_neck', parent: 'torso', child: 'neck', type: 'ConeTwist', anchorParent: [0, 0.14, 0.30], anchorChild: [0, -0.08, -0.12], swingY: 0.7, swingZ: 0.55, twistMin: -0.5, twistMax: 0.5, passiveDamping: 0.35, restitution: 0.0 },
    { name: 'j_head', parent: 'neck', child: 'head', type: 'ConeTwist', anchorParent: [0, 0.10, 0.14], anchorChild: [0, 0, -0.14], swingY: 0.55, swingZ: 0.45, twistMin: -0.5, twistMax: 0.5, passiveDamping: 0.3, restitution: 0.0 },
    { name: 'j_tail1', parent: 'torso', child: 'tail_1', type: 'ConeTwist', anchorParent: [0, -0.04, -0.32], anchorChild: [0, 0, 0.18], swingY: 0.75, swingZ: 0.75, twistMin: -0.4, twistMax: 0.4, passiveDamping: 0.28, restitution: 0.0 },
    { name: 'j_tail2', parent: 'tail_1', child: 'tail_2', type: 'ConeTwist', anchorParent: [0, 0, -0.19], anchorChild: [0, 0, 0.19], swingY: 0.85, swingZ: 0.85, twistMin: -0.4, twistMax: 0.4, passiveDamping: 0.24, restitution: 0.0 },
    { name: 'j_tail3', parent: 'tail_2', child: 'tail_3', type: 'ConeTwist', anchorParent: [0, 0, -0.18], anchorChild: [0, 0, 0.16], swingY: 0.9, swingZ: 0.9, twistMin: -0.4, twistMax: 0.4, passiveDamping: 0.2, restitution: 0.0 },
    { name: 'j_wl1', parent: 'torso', child: 'wing_l_1', type: 'ConeTwist', anchorParent: [-0.22, 0.12, 0.10], anchorChild: [0.24, 0, 0], swingY: 1.2, swingZ: 0.8, twistMin: -0.5, twistMax: 0.5, passiveDamping: 0.26, restitution: 0.0 },
    { name: 'j_wl2', parent: 'wing_l_1', child: 'wing_l_2', type: 'Hinge', anchorParent: [-0.24, 0, 0], anchorChild: [0.28, 0, 0], axis: [0, 1, 0], minAngle: -2.0, maxAngle: 0.3, passiveDamping: 0.25, restitution: 0.0 },
    { name: 'j_wl3', parent: 'wing_l_2', child: 'wing_l_3', type: 'Hinge', anchorParent: [-0.26, 0, 0], anchorChild: [0.22, 0, 0], axis: [0, 1, 0], minAngle: -1.6, maxAngle: 0.25, passiveDamping: 0.22, restitution: 0.0 },
    { name: 'j_wr1', parent: 'torso', child: 'wing_r_1', type: 'ConeTwist', anchorParent: [0.22, 0.12, 0.10], anchorChild: [-0.24, 0, 0], swingY: 1.2, swingZ: 0.8, twistMin: -0.5, twistMax: 0.5, passiveDamping: 0.26, restitution: 0.0 },
    { name: 'j_wr2', parent: 'wing_r_1', child: 'wing_r_2', type: 'Hinge', anchorParent: [0.24, 0, 0], anchorChild: [-0.28, 0, 0], axis: [0, 1, 0], minAngle: -0.3, maxAngle: 2.0, passiveDamping: 0.25, restitution: 0.0 },
    { name: 'j_wr3', parent: 'wing_r_2', child: 'wing_r_3', type: 'Hinge', anchorParent: [0.26, 0, 0], anchorChild: [-0.22, 0, 0], axis: [0, 1, 0], minAngle: -0.25, maxAngle: 1.6, passiveDamping: 0.22, restitution: 0.0 },
    { name: 'j_ll_hip', parent: 'torso', child: 'leg_l_upper', type: 'ConeTwist', anchorParent: [-0.20, -0.10, -0.14], anchorChild: [0, 0.16, 0], swingY: 0.9, swingZ: 0.5, twistMin: -0.3, twistMax: 0.3, passiveDamping: 0.32, restitution: 0.0 },
    { name: 'j_ll_knee', parent: 'leg_l_upper', child: 'leg_l_lower', type: 'Hinge', anchorParent: [0, -0.19, 0], anchorChild: [0, 0.19, 0], axis: [1, 0, 0], minAngle: -1.8, maxAngle: 0.1, passiveDamping: 0.3, restitution: 0.0 },
    { name: 'j_lr_hip', parent: 'torso', child: 'leg_r_upper', type: 'ConeTwist', anchorParent: [0.20, -0.10, -0.14], anchorChild: [0, 0.16, 0], swingY: 0.9, swingZ: 0.5, twistMin: -0.3, twistMax: 0.3, passiveDamping: 0.32, restitution: 0.0 },
    { name: 'j_lr_knee', parent: 'leg_r_upper', child: 'leg_r_lower', type: 'Hinge', anchorParent: [0, -0.19, 0], anchorChild: [0, 0.19, 0], axis: [1, 0, 0], minAngle: -1.8, maxAngle: 0.1, passiveDamping: 0.3, restitution: 0.0 },
  ];
  return {
    profileId: 'core:winged_avian_dragon',
    voxelScale,
    substeps: 3,
    gravityY: -9.81,
    maxMassRatio: 5.0,
    maxDepenetrationVelocity: 3.5,
    impactRestitution: 0.04,
    sleepEnergyThreshold: 0.42,
    sleepDelayS: 0.7,
    bodies,
    joints,
    selfCollision: { hopDistance: 2, enableFarLimbSelfCollision: true },
    motorProfile: { kP: 82, kD: 14, maxTorque: 220, muscleStrength: 1.0, getUpBlendSpeed: 1.8, enableGetUpRecovery: true },
    ragdollLod: DEFAULT_LOD,
  };
}

export function createSerpentineChainProfile(voxelScale = 0.5, segments = 12): RagdollProfile {
  const count = Math.max(6, Math.min(20, segments));
  const bodies: RagdollBodyDef[] = [];
  const joints: RagdollJointDef[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const radius = Math.max(0.032, 0.11 * (1 - t * 0.65));
    const halfLen = 0.12;
    const mass = Math.max(0.65, 3.8 * (1 - t * 0.72));
    const name = i === 0 ? 'head' : `seg_${i}`;
    bodies.push({
      name,
      parent: i === 0 ? null : i === 1 ? 'head' : `seg_${i - 1}`,
      proxy: { shape: 'capsule', radius, halfHeight: halfLen, socketInset: 0.01 },
      localOffset: i === 0 ? [0, 0.25, 0] : [0, 0, -0.26],
      massKg: mass,
      material: 'chitin',
      allowCCD: i <= 2,
    });
    if (i > 0) {
      joints.push({
        name: `j_${i}`,
        parent: i === 1 ? 'head' : `seg_${i - 1}`,
        child: name,
        type: 'ConeTwist',
        anchorParent: [0, 0, -0.13],
        anchorChild: [0, 0, 0.13],
        swingY: 0.72,
        swingZ: 0.55,
        twistMin: -0.35,
        twistMax: 0.35,
        passiveDamping: 0.3,
        restitution: 0.0,
      });
    }
  }
  return {
    profileId: 'core:serpentine_chain',
    voxelScale,
    substeps: 3,
    gravityY: -9.81,
    maxMassRatio: 5.0,
    maxDepenetrationVelocity: 3.0,
    impactRestitution: 0.02,
    sleepEnergyThreshold: 0.18,
    sleepDelayS: 0.6,
    bodies,
    joints,
    selfCollision: { hopDistance: 2, enableFarLimbSelfCollision: false },
    motorProfile: { kP: 55, kD: 10, maxTorque: 90, muscleStrength: 1.0, getUpBlendSpeed: 2.0, enableGetUpRecovery: false },
    ragdollLod: DEFAULT_LOD,
  };
}

export function createHeavyMechGolemProfile(voxelScale = 0.5): RagdollProfile {
  const bodies: RagdollBodyDef[] = [
    { name: 'pelvis', parent: null, proxy: { shape: 'rounded_box', radius: 0.05, halfExtents: [0.22, 0.14, 0.16], socketInset: 0.02 }, localOffset: [0, 1.12, 0], massKg: 75.0, material: 'armor', allowCCD: true },
    { name: 'core', parent: 'pelvis', proxy: { shape: 'rounded_box', radius: 0.06, halfExtents: [0.30, 0.28, 0.24], socketInset: 0.02 }, localOffset: [0, 0.44, 0], massKg: 140.0, material: 'armor', allowCCD: true },
    { name: 'head', parent: 'core', proxy: { shape: 'rounded_box', radius: 0.04, halfExtents: [0.14, 0.13, 0.14], socketInset: 0.015 }, localOffset: [0, 0.38, 0.04], massKg: 32.0, material: 'armor', allowCCD: true },
    { name: 'pauldron_l', parent: 'core', proxy: { shape: 'rounded_box', radius: 0.03, halfExtents: [0.14, 0.12, 0.16], socketInset: 0.01 }, localOffset: [-0.42, 0.22, 0], massKg: 30.0, material: 'armor', breakableTag: 'pauldron_l' },
    { name: 'pauldron_r', parent: 'core', proxy: { shape: 'rounded_box', radius: 0.03, halfExtents: [0.14, 0.12, 0.16], socketInset: 0.01 }, localOffset: [0.42, 0.22, 0], massKg: 30.0, material: 'armor', breakableTag: 'pauldron_r' },
    { name: 'arm_l_upper', parent: 'core', proxy: { shape: 'rounded_box', radius: 0.03, halfExtents: [0.10, 0.20, 0.10], socketInset: 0.015 }, localOffset: [-0.44, -0.02, 0], massKg: 34.0, material: 'armor' },
    { name: 'arm_l_lower', parent: 'arm_l_upper', proxy: { shape: 'rounded_box', radius: 0.03, halfExtents: [0.11, 0.20, 0.11], socketInset: 0.015 }, localOffset: [0, -0.44, 0], massKg: 26.0, material: 'armor' },
    { name: 'arm_r_upper', parent: 'core', proxy: { shape: 'rounded_box', radius: 0.03, halfExtents: [0.10, 0.20, 0.10], socketInset: 0.015 }, localOffset: [0.44, -0.02, 0], massKg: 34.0, material: 'armor' },
    { name: 'arm_r_lower', parent: 'arm_r_upper', proxy: { shape: 'rounded_box', radius: 0.03, halfExtents: [0.11, 0.20, 0.11], socketInset: 0.015 }, localOffset: [0, -0.44, 0], massKg: 26.0, material: 'armor' },
    { name: 'leg_l_upper', parent: 'pelvis', proxy: { shape: 'rounded_box', radius: 0.035, halfExtents: [0.12, 0.22, 0.13], socketInset: 0.015 }, localOffset: [-0.18, -0.34, 0], massKg: 42.0, material: 'armor' },
    { name: 'leg_l_lower', parent: 'leg_l_upper', proxy: { shape: 'rounded_box', radius: 0.035, halfExtents: [0.13, 0.24, 0.14], socketInset: 0.015 }, localOffset: [0, -0.48, 0], massKg: 36.0, material: 'armor' },
    { name: 'leg_r_upper', parent: 'pelvis', proxy: { shape: 'rounded_box', radius: 0.035, halfExtents: [0.12, 0.22, 0.13], socketInset: 0.015 }, localOffset: [0.18, -0.34, 0], massKg: 42.0, material: 'armor' },
    { name: 'leg_r_lower', parent: 'leg_r_upper', proxy: { shape: 'rounded_box', radius: 0.035, halfExtents: [0.13, 0.24, 0.14], socketInset: 0.015 }, localOffset: [0, -0.48, 0], massKg: 36.0, material: 'armor' },
  ];
  const joints: RagdollJointDef[] = [
    { name: 'j_waist', parent: 'pelvis', child: 'core', type: 'ConeTwist', anchorParent: [0, 0.15, 0], anchorChild: [0, -0.29, 0], swingY: 0.28, swingZ: 0.22, twistMin: -0.32, twistMax: 0.32, passiveDamping: 0.65, restitution: 0.0 },
    { name: 'j_neck', parent: 'core', child: 'head', type: 'ConeTwist', anchorParent: [0, 0.28, 0.04], anchorChild: [0, -0.11, 0], swingY: 0.35, swingZ: 0.3, twistMin: -0.5, twistMax: 0.5, passiveDamping: 0.55, restitution: 0.0 },
    { name: 'j_pauldron_l', parent: 'core', child: 'pauldron_l', type: 'Fixed', anchorParent: [-0.30, 0.22, 0], anchorChild: [0.12, 0, 0], breakForce: 1400, breakTorque: 420, breakableTag: 'pauldron_l', restitution: 0.0 },
    { name: 'j_pauldron_r', parent: 'core', child: 'pauldron_r', type: 'Fixed', anchorParent: [0.30, 0.22, 0], anchorChild: [-0.12, 0, 0], breakForce: 1400, breakTorque: 420, breakableTag: 'pauldron_r', restitution: 0.0 },
    { name: 'j_sh_l', parent: 'core', child: 'arm_l_upper', type: 'ConeTwist', anchorParent: [-0.36, 0.16, 0], anchorChild: [0, 0.19, 0], swingY: 1.1, swingZ: 0.85, twistMin: -0.6, twistMax: 0.6, passiveDamping: 0.55, restitution: 0.0 },
    { name: 'j_el_l', parent: 'arm_l_upper', child: 'arm_l_lower', type: 'Hinge', anchorParent: [0, -0.22, 0], anchorChild: [0, 0.22, 0], axis: [1, 0, 0], minAngle: 0, maxAngle: 1.9, passiveDamping: 0.58, restitution: 0.0 },
    { name: 'j_sh_r', parent: 'core', child: 'arm_r_upper', type: 'ConeTwist', anchorParent: [0.36, 0.16, 0], anchorChild: [0, 0.19, 0], swingY: 1.1, swingZ: 0.85, twistMin: -0.6, twistMax: 0.6, passiveDamping: 0.55, restitution: 0.0 },
    { name: 'j_el_r', parent: 'arm_r_upper', child: 'arm_r_lower', type: 'Hinge', anchorParent: [0, -0.22, 0], anchorChild: [0, 0.22, 0], axis: [1, 0, 0], minAngle: 0, maxAngle: 1.9, passiveDamping: 0.58, restitution: 0.0 },
    { name: 'j_hip_l', parent: 'pelvis', child: 'leg_l_upper', type: 'ConeTwist', anchorParent: [-0.18, -0.14, 0], anchorChild: [0, 0.21, 0], swingY: 0.82, swingZ: 0.45, twistMin: -0.35, twistMax: 0.35, passiveDamping: 0.6, restitution: 0.0 },
    { name: 'j_knee_l', parent: 'leg_l_upper', child: 'leg_l_lower', type: 'Hinge', anchorParent: [0, -0.23, 0], anchorChild: [0, 0.25, 0], axis: [1, 0, 0], minAngle: -1.65, maxAngle: 0.02, passiveDamping: 0.62, restitution: 0.0 },
    { name: 'j_hip_r', parent: 'pelvis', child: 'leg_r_upper', type: 'ConeTwist', anchorParent: [0.18, -0.14, 0], anchorChild: [0, 0.21, 0], swingY: 0.82, swingZ: 0.45, twistMin: -0.35, twistMax: 0.35, passiveDamping: 0.6, restitution: 0.0 },
    { name: 'j_knee_r', parent: 'leg_r_upper', child: 'leg_r_lower', type: 'Hinge', anchorParent: [0, -0.23, 0], anchorChild: [0, 0.25, 0], axis: [1, 0, 0], minAngle: -1.65, maxAngle: 0.02, passiveDamping: 0.62, restitution: 0.0 },
  ];
  return {
    profileId: 'core:heavy_mech_golem',
    voxelScale,
    substeps: 4,
    gravityY: -9.81,
    maxMassRatio: 5.0,
    maxDepenetrationVelocity: 2.8,
    impactRestitution: 0.0,
    sleepEnergyThreshold: 1.4,
    sleepDelayS: 0.5,
    bodies,
    joints,
    selfCollision: { hopDistance: 2, excludePairs: [['pauldron_l', 'arm_l_upper'], ['pauldron_r', 'arm_r_upper']], enableFarLimbSelfCollision: true },
    motorProfile: { kP: 260, kD: 48, maxTorque: 900, muscleStrength: 1.0, getUpBlendSpeed: 1.1, enableGetUpRecovery: true },
    ragdollLod: DEFAULT_LOD,
  };
}

export const ALL_RAGDOLL_ARCHETYPE_IDS = [
  'biped_humanoid',
  'quadruped',
  'multi_limb_arachnid',
  'winged_avian_dragon',
  'serpentine_chain',
  'heavy_mech_golem',
] as const;

export type RagdollArchetypeId = (typeof ALL_RAGDOLL_ARCHETYPE_IDS)[number];

export function createArchetypeProfile(id: RagdollArchetypeId, voxelScale = 0.5): RagdollProfile {
  switch (id) {
    case 'biped_humanoid': return createBipedHumanoidProfile(voxelScale);
    case 'quadruped': return createQuadrupedProfile(voxelScale);
    case 'multi_limb_arachnid': return createMultiLimbArachnidProfile(voxelScale);
    case 'winged_avian_dragon': return createWingedAvianDragonProfile(voxelScale);
    case 'serpentine_chain': return createSerpentineChainProfile(voxelScale);
    case 'heavy_mech_golem': return createHeavyMechGolemProfile(voxelScale);
  }
}
