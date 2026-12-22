/**
 * Pure, testable gunplay metrics:
 * - Authoritative ironsight line-of-sight heights for every firearm (guaranteed aligned at ADS center)
 * - Two-stage damped recoil spring solver (fast kick + natural climb + harmonic settle)
 * - Picture-in-Picture (PiP) scope optical specifications and eye-box shadow math
 */

export type IronSightStyle =
  | 'notch_post'
  | 'ghost_ring'
  | 'bead_rib'
  | 'peep_post'
  | 'tangent_leaf';

export interface IronSightSpec {
  /** World-space Y height of the aligned sightline (both rear notch center & front tip). */
  sightlineY: number;
  /** Rear sight Z coordinate in weapon-local space (negative = forward). */
  rearZ: number;
  /** Front sight Z coordinate in weapon-local space (negative = forward). */
  frontZ: number;
  /** Visual aperture style (all styles are open & non-blocking!). */
  style: IronSightStyle;
  /** Optional glowing fiber-optic dot color hex on the front post/bead. */
  frontDotHex?: number;
  /** Optional flanking dots on the rear sight ears. */
  rearDotHex?: number;
  /** Protective wings/hood around front post or peep ring. */
  hoodedFront?: boolean;
}

/**
 * Authoritative ADS sightline height for every firearm in the game.
 * At ADS, weaponPivot.position.y = computeAlignedAdsY(spec), placing both the rear notch/aperture
 * and the front post/bead tip strictly at camera eye line y = 0, x = 0.
 */
export const IRON_SIGHT_SPECS: Record<string, IronSightSpec> = {
  // --- Original / Core Firearms ---
  rifle_3006: { sightlineY: 0.056, rearZ: -0.145, frontZ: -0.68, style: 'notch_post', frontDotHex: 0xffc84a, rearDotHex: 0xd9efe0 },
  carbine_300blk: { sightlineY: 0.078, rearZ: 0.035, frontZ: -0.39, style: 'peep_post', frontDotHex: 0x4eff8a, hoodedFront: true },
  shotgun_12ga: { sightlineY: 0.054, rearZ: -0.055, frontZ: -0.66, style: 'bead_rib', frontDotHex: 0xf0c14b },
  lever_3030: { sightlineY: 0.054, rearZ: -0.17, frontZ: -0.62, style: 'notch_post', frontDotHex: 0xffb84d, rearDotHex: 0xe6e0c8 },
  revolver_357: { sightlineY: 0.060, rearZ: -0.048, frontZ: -0.335, style: 'notch_post', frontDotHex: 0xff7034, rearDotHex: 0xe8efe4 },
  revolver_44mag: { sightlineY: 0.066, rearZ: -0.048, frontZ: -0.415, style: 'notch_post', frontDotHex: 0xff6229, rearDotHex: 0xe8efe4 },
  revolver_45_wheelgun: { sightlineY: 0.056, rearZ: -0.032, frontZ: -0.376, style: 'notch_post', frontDotHex: 0xf0c14b },
  revolver_22_kit: { sightlineY: 0.046, rearZ: -0.048, frontZ: -0.26, style: 'notch_post', frontDotHex: 0xd8ff4a, rearDotHex: 0xdde5d0 },
  carbine_556: { sightlineY: 0.080, rearZ: 0.04, frontZ: -0.44, style: 'peep_post', frontDotHex: 0x4eff8a, hoodedFront: true },
  pistol_9mm: { sightlineY: 0.052, rearZ: -0.02, frontZ: -0.228, style: 'notch_post', frontDotHex: 0x55ff8d, rearDotHex: 0xeef5ef },
  mp5_smg: { sightlineY: 0.072, rearZ: 0.015, frontZ: -0.39, style: 'ghost_ring', frontDotHex: 0xff6438, hoodedFront: true },
  dbl_12ga: { sightlineY: 0.048, rearZ: -0.045, frontZ: -0.56, style: 'bead_rib', frontDotHex: 0xf0c14b },
  trail_22lr: { sightlineY: 0.040, rearZ: -0.14, frontZ: -0.58, style: 'notch_post', frontDotHex: 0xffd252 },
  trench_1897: { sightlineY: 0.058, rearZ: -0.055, frontZ: -0.64, style: 'bead_rib', frontDotHex: 0xf0c14b },
  akm_762: { sightlineY: 0.074, rearZ: -0.155, frontZ: -0.615, style: 'tangent_leaf', frontDotHex: 0xffb84d, hoodedFront: true },
  pipe_shotgun: { sightlineY: 0.078, rearZ: -0.07, frontZ: -0.305, style: 'bead_rib', frontDotHex: 0xff9b40 },
  pipe_smg: { sightlineY: 0.062, rearZ: 0.085, frontZ: -0.235, style: 'notch_post', frontDotHex: 0xffc84a },
  pipe_pistol: { sightlineY: 0.056, rearZ: -0.015, frontZ: -0.235, style: 'notch_post', frontDotHex: 0xff9b40 },
  pipe_revolver: { sightlineY: 0.062, rearZ: -0.042, frontZ: -0.325, style: 'notch_post', frontDotHex: 0xff7034, rearDotHex: 0xe8efe4 },
  pipe_rifle: { sightlineY: 0.068, rearZ: -0.105, frontZ: -0.58, style: 'notch_post', frontDotHex: 0xffb84d },
  pipe_auto_carbine: { sightlineY: 0.076, rearZ: 0.02, frontZ: -0.40, style: 'peep_post', frontDotHex: 0xffc84a, hoodedFront: true },
  black_powder_musket: { sightlineY: 0.058, rearZ: -0.16, frontZ: -0.74, style: 'bead_rib', frontDotHex: 0xffc84a },
  vault_carbine: { sightlineY: 0.074, rearZ: 0.025, frontZ: -0.42, style: 'peep_post', frontDotHex: 0x4eff8a, hoodedFront: true },
  vault_pdw: { sightlineY: 0.076, rearZ: 0.025, frontZ: -0.305, style: 'ghost_ring', frontDotHex: 0x4eff8a, hoodedFront: true },

  // --- Extended Arsenal Firearms ---
  m24_sniper: { sightlineY: 0.060, rearZ: -0.085, frontZ: -0.66, style: 'peep_post', frontDotHex: 0xffd252, hoodedFront: true },
  barrett_50: { sightlineY: 0.108, rearZ: 0.055, frontZ: -0.55, style: 'peep_post', frontDotHex: 0xffaa38, hoodedFront: true },
  svd_dragunov: { sightlineY: 0.074, rearZ: -0.16, frontZ: -0.64, style: 'tangent_leaf', frontDotHex: 0xffb84d, hoodedFront: true },
  mk14_ebr: { sightlineY: 0.072, rearZ: 0.04, frontZ: -0.54, style: 'peep_post', frontDotHex: 0x55ff8d, hoodedFront: true },
  scar_h: { sightlineY: 0.082, rearZ: 0.05, frontZ: -0.36, style: 'peep_post', frontDotHex: 0x4eff8a, hoodedFront: true },
  aug_a3: { sightlineY: 0.090, rearZ: 0.02, frontZ: -0.24, style: 'ghost_ring', frontDotHex: 0x4eff8a, hoodedFront: true },
  famas_f1: { sightlineY: 0.114, rearZ: 0.08, frontZ: -0.20, style: 'peep_post', frontDotHex: 0x55ff8d, hoodedFront: true },
  galil_ace: { sightlineY: 0.078, rearZ: 0.02, frontZ: -0.44, style: 'tangent_leaf', frontDotHex: 0xffa838, hoodedFront: true },
  sks_classic: { sightlineY: 0.058, rearZ: -0.145, frontZ: -0.62, style: 'tangent_leaf', frontDotHex: 0xffc84a, hoodedFront: true },
  p90_pdw: { sightlineY: 0.114, rearZ: -0.02, frontZ: -0.20, style: 'ghost_ring', frontDotHex: 0x4eff8a },
  vector_45: { sightlineY: 0.076, rearZ: 0.03, frontZ: -0.22, style: 'peep_post', frontDotHex: 0x4eff8a, hoodedFront: true },
  ump45_smg: { sightlineY: 0.082, rearZ: 0.04, frontZ: -0.25, style: 'ghost_ring', frontDotHex: 0xff7034, hoodedFront: true },
  uzi_micro: { sightlineY: 0.066, rearZ: 0.06, frontZ: -0.18, style: 'peep_post', frontDotHex: 0xffc84a, hoodedFront: true },
  saiga_12: { sightlineY: 0.076, rearZ: -0.09, frontZ: -0.52, style: 'tangent_leaf', frontDotHex: 0xff7838, hoodedFront: true },
  benelli_m4: { sightlineY: 0.070, rearZ: -0.01, frontZ: -0.54, style: 'ghost_ring', frontDotHex: 0x55ff8d, hoodedFront: true },
  ksg_12: { sightlineY: 0.082, rearZ: 0.02, frontZ: -0.32, style: 'peep_post', frontDotHex: 0x4eff8a, hoodedFront: true },
  pistol_1911: { sightlineY: 0.056, rearZ: -0.015, frontZ: -0.215, style: 'notch_post', frontDotHex: 0xffe49a, rearDotHex: 0xedf2ea },
  deagle_50: { sightlineY: 0.068, rearZ: -0.02, frontZ: -0.25, style: 'notch_post', frontDotHex: 0xff6b38, rearDotHex: 0xf4f7f2 },
  mac10_9mm: { sightlineY: 0.070, rearZ: 0.06, frontZ: -0.16, style: 'peep_post', frontDotHex: 0xffb84d, hoodedFront: true },
};

/**
 * Given a weapon's aligned ironsight height `sightlineY`, returns the exact `armPoses[mode].adsY`
 * that places the sightline at screen center (y = 0).
 */
export function computeAlignedAdsY(spec: IronSightSpec): number {
  return -spec.sightlineY;
}

/**
 * Verifies sightline error between rear notch center, front post tip, and ADS camera offset.
 */
export function computeSightAlignmentError(
  rearNotchY: number,
  frontTipY: number,
  adsY: number,
): number {
  return Math.max(Math.abs(frontTipY - rearNotchY), Math.abs(rearNotchY + adsY));
}

// ---------------------------------------------------------------------------
// Two-Stage Damped Recoil Spring Profiles & Solver
// ---------------------------------------------------------------------------

export interface GunRecoilProfile {
  /** Rearward kick impulse (m). */
  kickZ: number;
  /** Upward muzzle flip impulse (rad). */
  climbPitch: number;
  /** Random lateral yaw kick amplitude (rad). */
  yawKick: number;
  /** Random torsional roll kick amplitude (rad). */
  rollKick: number;
  /** Spring stiffness for Z recovery (higher = snappier). */
  stiffnessZ: number;
  /** Damping coefficient for Z recovery. */
  dampingZ: number;
  /** Spring stiffness for pitch climb recovery. */
  stiffnessPitch: number;
  /** Damping coefficient for pitch recovery. */
  dampingPitch: number;
  /** Optic eye-box disturbance factor during recoil. */
  eyeBoxPunch: number;
}

const DEFAULT_PROFILE: GunRecoilProfile = {
  kickZ: 0.048,
  climbPitch: 0.095,
  yawKick: 0.018,
  rollKick: 0.042,
  stiffnessZ: 210,
  dampingZ: 22,
  stiffnessPitch: 165,
  dampingPitch: 18,
  eyeBoxPunch: 0.22,
};

export function getGunRecoilProfile(mode: string): GunRecoilProfile {
  if (mode === 'barrett_50' || mode === 'black_powder_musket') {
    return { kickZ: 0.155, climbPitch: 0.325, yawKick: 0.046, rollKick: 0.118, stiffnessZ: 100, dampingZ: 13.8, stiffnessPitch: 78, dampingPitch: 11.4, eyeBoxPunch: 0.72 };
  }
  if (mode === 'm24_sniper' || mode === 'rifle_3006' || mode === 'svd_dragunov' || mode === 'mk14_ebr' || mode === 'pipe_rifle') {
    return { kickZ: 0.114, climbPitch: 0.242, yawKick: 0.032, rollKick: 0.082, stiffnessZ: 132, dampingZ: 16.5, stiffnessPitch: 104, dampingPitch: 13.8, eyeBoxPunch: 0.48 };
  }
  if (mode === 'shotgun_12ga' || mode === 'trench_1897' || mode === 'dbl_12ga' || mode === 'ksg_12' || mode === 'saiga_12' || mode === 'benelli_m4' || mode === 'pipe_shotgun') {
    return { kickZ: 0.132, climbPitch: 0.278, yawKick: 0.046, rollKick: 0.098, stiffnessZ: 124, dampingZ: 15.8, stiffnessPitch: 95, dampingPitch: 13.0, eyeBoxPunch: 0.56 };
  }
  if (mode === 'deagle_50' || mode === 'revolver_44mag') {
    return { kickZ: 0.108, climbPitch: 0.296, yawKick: 0.038, rollKick: 0.106, stiffnessZ: 142, dampingZ: 16.8, stiffnessPitch: 112, dampingPitch: 13.6, eyeBoxPunch: 0.46 };
  }
  if (mode === 'scar_h') {
    return { kickZ: 0.102, climbPitch: 0.218, yawKick: 0.031, rollKick: 0.074, stiffnessZ: 150, dampingZ: 17.6, stiffnessPitch: 116, dampingPitch: 14.5, eyeBoxPunch: 0.42 };
  }
  if (mode === 'pipe_revolver') {
    return { kickZ: 0.072, climbPitch: 0.185, yawKick: 0.030, rollKick: 0.072, stiffnessZ: 178, dampingZ: 19, stiffnessPitch: 138, dampingPitch: 15.5, eyeBoxPunch: 0.34 };
  }
  if (mode === 'pipe_pistol' || mode === 'pipe_auto_carbine') {
    return { kickZ: 0.062, climbPitch: 0.145, yawKick: 0.026, rollKick: 0.056, stiffnessZ: 192, dampingZ: 20.5, stiffnessPitch: 148, dampingPitch: 16.5, eyeBoxPunch: 0.26 };
  }
  if (mode === 'akm_762' || mode === 'lever_3030' || mode === 'sks_classic' || mode === 'galil_ace') {
    return { kickZ: 0.072, climbPitch: 0.156, yawKick: 0.026, rollKick: 0.058, stiffnessZ: 176, dampingZ: 20, stiffnessPitch: 138, dampingPitch: 16.5, eyeBoxPunch: 0.31 };
  }
  if (mode === 'trail_22lr' || mode === 'revolver_22_kit') {
    return { kickZ: 0.022, climbPitch: 0.04, yawKick: 0.007, rollKick: 0.016, stiffnessZ: 250, dampingZ: 25, stiffnessPitch: 200, dampingPitch: 21.5, eyeBoxPunch: 0.09 };
  }
  if (mode === 'p90_pdw' || mode === 'vector_45' || mode === 'mp5_smg' || mode === 'ump45_smg' || mode === 'vault_pdw') {
    return { kickZ: 0.038, climbPitch: 0.072, yawKick: 0.016, rollKick: 0.032, stiffnessZ: 230, dampingZ: 24, stiffnessPitch: 185, dampingPitch: 19.5, eyeBoxPunch: 0.16 };
  }
  if (mode === 'carbine_556' || mode === 'carbine_300blk' || mode === 'aug_a3' || mode === 'famas_f1' || mode === 'vault_carbine') {
    return { kickZ: 0.046, climbPitch: 0.088, yawKick: 0.016, rollKick: 0.036, stiffnessZ: 215, dampingZ: 23, stiffnessPitch: 172, dampingPitch: 18.8, eyeBoxPunch: 0.2 };
  }
  if (mode === 'pistol_9mm' || mode === 'pistol_1911' || mode === 'revolver_357' || mode === 'revolver_45_wheelgun' || mode === 'uzi_micro' || mode === 'mac10_9mm' || mode === 'pipe_smg') {
    return { kickZ: 0.052, climbPitch: 0.125, yawKick: 0.022, rollKick: 0.048, stiffnessZ: 205, dampingZ: 22, stiffnessPitch: 160, dampingPitch: 17.5, eyeBoxPunch: 0.22 };
  }
  return DEFAULT_PROFILE;
}

export interface RecoilSpringState {
  z: number;
  vz: number;
  pitch: number;
  vpitch: number;
  yaw: number;
  vyaw: number;
  roll: number;
  vroll: number;
  eyeBoxDisturb: number;
}

export function createRecoilSpringState(): RecoilSpringState {
  return { z: 0, vz: 0, pitch: 0, vpitch: 0, yaw: 0, vyaw: 0, roll: 0, vroll: 0, eyeBoxDisturb: 0 };
}

export function applyRecoilImpulse(
  state: RecoilSpringState,
  profile: GunRecoilProfile,
  strength: number,
  randYawSigned: number,
  randRollSigned: number,
): void {
  const s = Number.isFinite(strength) ? Math.max(0.15, Math.min(2.2, strength)) : 1;
  const ry = Number.isFinite(randYawSigned) ? Math.max(-1, Math.min(1, randYawSigned)) : 0;
  const rr = Number.isFinite(randRollSigned) ? Math.max(-1, Math.min(1, randRollSigned)) : 0;

  state.vz += profile.kickZ * 16.5 * s;
  state.vpitch += profile.climbPitch * 14.5 * s;
  state.vyaw += profile.yawKick * 12.0 * s * ry;
  state.vroll += profile.rollKick * 13.0 * s * rr;
  state.eyeBoxDisturb = Math.min(1.0, state.eyeBoxDisturb + profile.eyeBoxPunch * s);
}

/**
 * Substepped spring integrator so recoil feel is deterministic & stable across 30/60/120+ FPS.
 */
export function stepRecoilSpring(
  state: RecoilSpringState,
  profile: GunRecoilProfile,
  dt: number,
): void {
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
  if (safeDt <= 0) return;

  const substeps = safeDt > 0.014 ? 4 : safeDt > 0.008 ? 2 : 1;
  const h = safeDt / substeps;
  for (let i = 0; i < substeps; i++) {
    const az = -profile.stiffnessZ * state.z - profile.dampingZ * state.vz;
    const ap = -profile.stiffnessPitch * state.pitch - profile.dampingPitch * state.vpitch;
    const ay = -profile.stiffnessPitch * 1.15 * state.yaw - profile.dampingPitch * 1.05 * state.vyaw;
    const ar = -profile.stiffnessPitch * 0.95 * state.roll - profile.dampingPitch * 0.98 * state.vroll;

    state.vz += az * h;
    state.z += state.vz * h;
    state.vpitch += ap * h;
    state.pitch += state.vpitch * h;
    state.vyaw += ay * h;
    state.yaw += state.vyaw * h;
    state.vroll += ar * h;
    state.roll += state.vroll * h;
  }

  state.z = Math.max(-0.025, Math.min(0.19, Number.isFinite(state.z) ? state.z : 0));
  state.pitch = Math.max(-0.06, Math.min(0.36, Number.isFinite(state.pitch) ? state.pitch : 0));
  state.yaw = Math.max(-0.12, Math.min(0.12, Number.isFinite(state.yaw) ? state.yaw : 0));
  state.roll = Math.max(-0.18, Math.min(0.18, Number.isFinite(state.roll) ? state.roll : 0));
  state.eyeBoxDisturb *= Math.exp(-8.5 * safeDt);
  if (state.eyeBoxDisturb < 0.001) state.eyeBoxDisturb = 0;

  if (Math.abs(state.z) < 0.0001 && Math.abs(state.vz) < 0.0005) { state.z = 0; state.vz = 0; }
  if (Math.abs(state.pitch) < 0.0001 && Math.abs(state.vpitch) < 0.0005) { state.pitch = 0; state.vpitch = 0; }
  if (Math.abs(state.yaw) < 0.0001 && Math.abs(state.vyaw) < 0.0005) { state.yaw = 0; state.vyaw = 0; }
  if (Math.abs(state.roll) < 0.0001 && Math.abs(state.vroll) < 0.0005) { state.roll = 0; state.vroll = 0; }
}

// ---------------------------------------------------------------------------
// Picture-in-Picture (PiP) Scope Optical Specs & Eye-Box Shadow Math
// ---------------------------------------------------------------------------

export type PipScopeVisual =
  | 'prism_2x'
  | 'acog_4x'
  | 'hunting_6x'
  | 'sniper_8x'
  | 'nv_ranger'
  | 'thermal_ir';

export interface PipScopeSpec {
  /** Optical magnification factor (e.g. 2x, 4x, 6x, 8x). */
  magnification: number;
  /** Vertical FOV (degrees) of the INNER magnified lens camera. */
  pipFovDeg: number;
  /** Slight comfortable outer camera FOV shift when shouldered (keeps periphery unmagnified!). */
  outerAdsFovDeg: number;
  /** Reticle style index used in the PiP GLSL shader (0=prism, 1=acog chevron, 2=duplex, 3=mildot, 4=nv, 5=thermal). */
  reticleCode: number;
  /** Mode: 0=optical glass, 1=night vision phosphor green, 2=thermal white-hot FLIR. */
  opticMode: 0 | 1 | 2;
  /** Vignette strength near tube wall (0.5..1.4). */
  vignetteStrength: number;
  /** Eye-box sensitivity to sway/recoil (0.4..1.5). */
  eyeBoxSensitivity: number;
  /** Chromatic aberration rim strength (0..0.015). */
  chromaticRim: number;
}

export const PIP_SCOPE_SPECS: Record<PipScopeVisual, PipScopeSpec> = {
  prism_2x: {
    magnification: 2.0,
    pipFovDeg: 26,
    outerAdsFovDeg: 44,
    reticleCode: 0,
    opticMode: 0,
    vignetteStrength: 0.72,
    eyeBoxSensitivity: 0.58,
    chromaticRim: 0.005,
  },
  acog_4x: {
    magnification: 4.0,
    pipFovDeg: 15,
    outerAdsFovDeg: 36,
    reticleCode: 1,
    opticMode: 0,
    vignetteStrength: 0.92,
    eyeBoxSensitivity: 0.85,
    chromaticRim: 0.007,
  },
  hunting_6x: {
    magnification: 6.0,
    pipFovDeg: 10.5,
    outerAdsFovDeg: 30,
    reticleCode: 2,
    opticMode: 0,
    vignetteStrength: 1.05,
    eyeBoxSensitivity: 1.02,
    chromaticRim: 0.0085,
  },
  sniper_8x: {
    magnification: 8.0,
    pipFovDeg: 7.8,
    outerAdsFovDeg: 26,
    reticleCode: 3,
    opticMode: 0,
    vignetteStrength: 1.18,
    eyeBoxSensitivity: 1.18,
    chromaticRim: 0.01,
  },
  nv_ranger: {
    magnification: 3.5,
    pipFovDeg: 17.5,
    outerAdsFovDeg: 38,
    reticleCode: 4,
    opticMode: 1,
    vignetteStrength: 1.1,
    eyeBoxSensitivity: 0.78,
    chromaticRim: 0.009,
  },
  thermal_ir: {
    magnification: 4.0,
    pipFovDeg: 15.5,
    outerAdsFovDeg: 36,
    reticleCode: 5,
    opticMode: 2,
    vignetteStrength: 1.08,
    eyeBoxSensitivity: 0.82,
    chromaticRim: 0.004,
  },
};

export function isPipScopeVisual(visual: string | undefined | null): visual is PipScopeVisual {
  return (
    visual === 'prism_2x' ||
    visual === 'acog_4x' ||
    visual === 'hunting_6x' ||
    visual === 'sniper_8x' ||
    visual === 'nv_ranger' ||
    visual === 'thermal_ir'
  );
}

/**
 * Computes bounded eye-box shadow offset (in normalized lens UV units -0.45..0.45)
 * from weapon sway, recoil disturbance, and optic sensitivity.
 */
export function computeEyeBoxOffset(
  swayX: number,
  swayY: number,
  recoilPitch: number,
  recoilRoll: number,
  sensitivity: number,
): { x: number; y: number; shadowRadius: number } {
  const s = Number.isFinite(sensitivity) ? Math.max(0.2, Math.min(2.0, sensitivity)) : 1;
  const sx = Number.isFinite(swayX) ? swayX : 0;
  const sy = Number.isFinite(swayY) ? swayY : 0;
  const rp = Number.isFinite(recoilPitch) ? recoilPitch : 0;
  const rr = Number.isFinite(recoilRoll) ? recoilRoll : 0;

  const ox = Math.max(-0.42, Math.min(0.42, (sx * 4.8 + rr * 0.45) * s));
  const oy = Math.max(-0.42, Math.min(0.42, (sy * 4.8 - rp * 0.85) * s));
  const mag = Math.hypot(ox, oy);
  const shadowRadius = Math.max(0.56, Math.min(1.0, 0.94 - mag * 0.34));
  return { x: ox, y: oy, shadowRadius };
}
