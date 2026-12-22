/**
 * Pure 360-degree directional humanoid gait calculator (no Three.js imports so it is directly unit-testable).
 *
 * Coordinate convention (shared by PlayerRig, NpcRenderer, RaiderRenderer):
 * - In the humanoid's local space, +Z is forward, +Y is up, and +X is the character's left.
 * - Under Three.js Y-axis rotation by `meshYaw`:
 *     worldForward = (sin(meshYaw), 0, cos(meshYaw))
 *     worldLeft    = (cos(meshYaw), 0, -sin(meshYaw))
 */

export interface DirectionalGaitInput {
  vx: number;
  vz: number;
  /** The Y rotation (radians) of the character's facing mesh whose local +Z is forward. */
  meshYaw: number;
  stridePhase: number;
  isSprint?: boolean;
  isCrouch?: boolean;
}

export interface DirectionalGaitOutput {
  speed: number;
  /** Normalized forward (+1) / backward (-1) component in [-1, 1]. */
  fwdRatio: number;
  /** Normalized strafe-right (+1) / strafe-left (-1) component in [-1, 1]. */
  strafeRightRatio: number;
  /** True when predominantly moving backward. */
  isBackpedal: boolean;
  /** True when predominantly strafing sideways. */
  isStrafing: boolean;
  /** Signed pitch offsets (rad) for left and right hip X rotation. */
  legPitchL: number;
  legPitchR: number;
  /** Roll offsets (rad) for left and right hip Z rotation (lateral scissor-step). */
  legRollL: number;
  legRollR: number;
  /** Additional knee flexion (rad) for left and right knees. */
  kneeBendL: number;
  kneeBendR: number;
  /** Subtle hip/torso yaw bias (rad) to angle legs naturally during diagonal strafes. */
  torsoYawOffset: number;
  /** Forward (+)/back (-) torso pitch lean (rad). */
  torsoLeanX: number;
  /** Lateral torso roll lean (rad). */
  torsoLeanZ: number;
  /** Vertical double-bounce amplitude factor. */
  bob: number;
}

function organicWave(v: number, power = 0.78): number {
  return Math.sign(v) * Math.pow(Math.abs(v), power);
}

/**
 * Computes natural 360-degree locomotion angles (forward, backpedal, left/right strafe, and diagonals)
 * from world-space horizontal velocity and the rendered body mesh yaw.
 */
export function computeDirectionalGait(input: DirectionalGaitInput): DirectionalGaitOutput {
  const { vx, vz, meshYaw, stridePhase } = input;
  const isSprint = Boolean(input.isSprint);
  const isCrouch = Boolean(input.isCrouch);

  const speed = Math.hypot(vx, vz);
  if (speed < 0.05) {
    return {
      speed: 0,
      fwdRatio: 1,
      strafeRightRatio: 0,
      isBackpedal: false,
      isStrafing: false,
      legPitchL: 0,
      legPitchR: 0,
      legRollL: 0,
      legRollR: 0,
      kneeBendL: 0,
      kneeBendR: 0,
      torsoYawOffset: 0,
      torsoLeanX: 0,
      torsoLeanZ: 0,
      bob: 0,
    };
  }

  const sinY = Math.sin(meshYaw);
  const cosY = Math.cos(meshYaw);
  // Project world velocity into character local space (+Z = forward, +X = left, -X = right)
  const localFwd = vx * sinY + vz * cosY;
  const localLeft = vx * cosY - vz * sinY;
  const fwdRatio = Math.max(-1, Math.min(1, localFwd / speed));
  const strafeRightRatio = Math.max(-1, Math.min(1, -localLeft / speed));

  const absFwd = Math.abs(fwdRatio);
  const absStrafe = Math.abs(strafeRightRatio);
  const isBackpedal = fwdRatio < -0.35 && absFwd >= absStrafe * 0.8;
  const isStrafing = absStrafe > 0.45 && absStrafe > absFwd * 0.85;

  const waveP = isSprint ? 0.72 : 0.8;
  const swing = organicWave(Math.sin(stridePhase), waveP);
  const liftCos = Math.cos(stridePhase - 0.42);
  const liftL = Math.pow(Math.max(0, liftCos), 1.25);
  const liftR = Math.pow(Math.max(0, -liftCos), 1.25);
  const doubleBob = 1 - Math.cos(stridePhase * 2);

  // Direction sign reverses leg pitch smoothly when backpedaling
  const fwdSign = fwdRatio >= 0 ? 1 : -1;
  const strideAmp = isSprint ? 0.82 : isCrouch ? 0.40 : 0.56;
  const fwdWeight = absFwd;
  const strafeWeight = absStrafe;

  // Backpedal has slightly shorter stride & faster tuck
  const backScale = isBackpedal ? 0.82 : 1.0;
  const pitchWave = swing * strideAmp * fwdSign * fwdWeight * backScale;

  // Lateral strafe scissor-step: alternating side kick + subtle forward-back clearance so boots never fuse
  const strafeAmp = isSprint ? 0.40 : isCrouch ? 0.24 : 0.32;
  const strafeLead = strafeRightRatio >= 0 ? 1 : -1;
  const sideStepL = swing * strafeAmp * strafeWeight * strafeLead;
  const sideStepR = -swing * strafeAmp * strafeWeight * strafeLead;
  // Tiny forward/back arc while strafing pure sideways keeps legs from clipping straight through each other
  const crossClear = Math.sin(stridePhase * 1.0) * 0.14 * strafeWeight * (1 - fwdWeight * 0.7);

  // Slight outward rest bias prevents legs colliding during wide strafe swings
  const legRollL = Math.max(-0.22, Math.min(0.46, sideStepL + 0.04 * strafeWeight));
  const legRollR = Math.max(-0.46, Math.min(0.22, sideStepR - 0.04 * strafeWeight));

  // Knee lift scales with total directional motion (higher lift when sprinting/forward, crisp tuck when strafing)
  const liftAmp = isSprint ? 1.12 : isCrouch ? 0.48 : 0.62;
  const strafeLiftAmp = isSprint ? 0.58 : isCrouch ? 0.34 : 0.46;
  const kneeGain = liftAmp * fwdWeight + strafeLiftAmp * strafeWeight * (1 - fwdWeight * 0.5);
  const kneeBendL = (isBackpedal ? liftR : liftL) * kneeGain;
  const kneeBendR = (isBackpedal ? liftL : liftR) * kneeGain;

  // Subtle torso twist toward travel diagonal (never extreme so upper aim stays aligned with facing yaw)
  const torsoYawOffset = Math.max(-0.34, Math.min(0.34, -strafeRightRatio * (0.26 * (0.35 + 0.65 * Math.abs(fwdRatio)))));
  const baseLeanFwd = isSprint ? 0.28 : isCrouch ? 0.24 : 0.075;
  const torsoLeanX =
    fwdRatio >= 0
      ? baseLeanFwd * (0.25 + 0.75 * fwdWeight) + (isSprint ? doubleBob * 0.025 * fwdWeight : 0)
      : isCrouch
        ? 0.16 * fwdWeight
        : -0.065 * fwdWeight;
  const torsoLeanZ =
    -strafeRightRatio * (isSprint ? 0.095 : isCrouch ? 0.045 : 0.068) +
    organicWave(Math.sin(stridePhase), 0.85) * (isSprint ? 0.036 : 0.018);

  return {
    speed,
    fwdRatio,
    strafeRightRatio,
    isBackpedal,
    isStrafing,
    legPitchL: pitchWave + crossClear - (isCrouch ? 0.46 : 0.04),
    legPitchR: -pitchWave - crossClear - (isCrouch ? 0.46 : 0.04),
    legRollL,
    legRollR,
    kneeBendL,
    kneeBendR,
    torsoYawOffset,
    torsoLeanX,
    torsoLeanZ,
    bob: doubleBob,
  };
}
