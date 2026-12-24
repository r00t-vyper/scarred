/**
 * Pure, zero-allocation humanoid swimming animation solver shared across
 * PlayerRig (first/third-person & remote players), NPCs, Raiders, and Infected.
 *
 * Coordinate convention (facing local +Z forward, +X = left, -X = right):
 * - All rotations assume Euler order 'YXZ' on bodyGroup / shoulder / hip joints
 *   so world yaw never mixes into pitch to produce sideways diagonal tilting.
 * - `bodyRoll` is strictly bounded (<= 0.06 rad) across every state so bodies
 *   never roll sideways or flip in water.
 */

export type SwimState =
  | 'float_idle'
  | 'tread'
  | 'forward'
  | 'backward'
  | 'strafe_left'
  | 'strafe_right'
  | 'underwater';

export interface SwimmingPoseInput {
  vx: number;
  vy: number;
  vz: number;
  /** World facing yaw in radians matching +Z local forward (sin(yaw), cos(yaw)). */
  meshYaw: number;
  timeSec: number;
  isUnderwater?: boolean;
  moving?: boolean;
  /** Per-entity phase offset so nearby swimmers do not move in robotic lockstep. */
  phaseOffset?: number;
  /** Optional look pitch (radians, positive = looking up) for underwater glide trim. */
  lookPitch?: number;
}

export interface SwimmingPoseOutput {
  state: SwimState;
  bodyY: number;
  bodyPitch: number;
  bodyYawOffset: number;
  bodyRoll: number;
  headPitch: number;
  headYawOffset: number;
  lArmX: number;
  lArmY: number;
  lArmZ: number;
  lElbowX: number;
  rArmX: number;
  rArmY: number;
  rArmZ: number;
  rElbowX: number;
  lLegX: number;
  lLegY: number;
  lLegZ: number;
  lKneeX: number;
  rLegX: number;
  rLegY: number;
  rLegZ: number;
  rKneeX: number;
}

export function createSwimmingPoseOutput(): SwimmingPoseOutput {
  return {
    state: 'float_idle',
    bodyY: 0,
    bodyPitch: 0,
    bodyYawOffset: 0,
    bodyRoll: 0,
    headPitch: 0,
    headYawOffset: 0,
    lArmX: 0,
    lArmY: 0,
    lArmZ: 0,
    lElbowX: 0,
    rArmX: 0,
    rArmY: 0,
    rArmZ: 0,
    rElbowX: 0,
    lLegX: 0,
    lLegY: 0,
    lLegZ: 0,
    lKneeX: 0,
    rLegX: 0,
    rLegY: 0,
    rLegZ: 0,
    rKneeX: 0,
  };
}

function organicWave(v: number, power = 0.82): number {
  return Math.sign(v) * Math.pow(Math.abs(v), power);
}

/**
 * Classifies current swim locomotion state from world velocity relative to facing yaw.
 * Facing +Z at yaw=0: forward=(0,+1), left=(+1,0).
 */
export function classifySwimState(
  vx: number,
  vy: number,
  vz: number,
  meshYaw: number,
  isUnderwater = false,
  movingHint = false,
): SwimState {
  if (isUnderwater) return 'underwater';

  const fwdX = Math.sin(meshYaw);
  const fwdZ = Math.cos(meshYaw);
  const leftX = Math.cos(meshYaw);
  const leftZ = -Math.sin(meshYaw);

  const fVel = vx * fwdX + vz * fwdZ;
  const lVel = vx * leftX + vz * leftZ;
  const hSpeed = Math.hypot(vx, vz);

  if (hSpeed > 0.28 || (movingHint && hSpeed > 0.14)) {
    const absF = Math.abs(fVel);
    const absL = Math.abs(lVel);
    if (absL > absF * 1.15 && absL > 0.22) {
      return lVel > 0 ? 'strafe_left' : 'strafe_right';
    }
    if (fVel < -0.22) return 'backward';
    return 'forward';
  }

  if (Math.abs(vy) > 0.35 || movingHint) return 'tread';
  return 'float_idle';
}

/**
 * Computes a clean, anatomically grounded swimming pose into `out` with zero allocations.
 */
export function computeSwimmingPose(
  input: SwimmingPoseInput,
  out: SwimmingPoseOutput = createSwimmingPoseOutput(),
): SwimmingPoseOutput {
  const vx = Number.isFinite(input.vx) ? input.vx : 0;
  const vy = Number.isFinite(input.vy) ? input.vy : 0;
  const vz = Number.isFinite(input.vz) ? input.vz : 0;
  const yaw = Number.isFinite(input.meshYaw) ? input.meshYaw : 0;
  const t = Number.isFinite(input.timeSec) ? input.timeSec : 0;
  const po = input.phaseOffset ?? 0;
  const underwater = Boolean(input.isUnderwater);
  const lookPitch = Math.max(-1.0, Math.min(1.0, input.lookPitch ?? 0));

  const state = classifySwimState(vx, vy, vz, yaw, underwater, Boolean(input.moving));
  out.state = state;

  // Reset optional offsets cleanly every frame so no stale tilt persists
  out.bodyYawOffset = 0;
  out.bodyRoll = 0;
  out.headYawOffset = 0;
  out.lLegY = 0;
  out.rLegY = 0;
  out.lLegZ = 0;
  out.rLegZ = 0;

  if (state === 'float_idle') {
    const ph = t * 1.7 + po;
    const bob = Math.sin(ph) * 0.038;
    const scull = Math.sin(t * 2.1 + po);
    out.bodyY = 0.04 + bob;
    out.bodyPitch = 0.14 + Math.sin(ph * 0.5) * 0.03;
    out.bodyRoll = 0;
    out.headPitch = -0.08 + Math.cos(ph) * 0.025;
    out.lArmX = -0.32 + scull * 0.12;
    out.lArmY = 0.22;
    out.lArmZ = 0.42 + scull * 0.10;
    out.lElbowX = -0.68 - Math.max(0, scull) * 0.12;
    out.rArmX = -0.32 - scull * 0.12;
    out.rArmY = -0.22;
    out.rArmZ = -0.42 - scull * 0.10;
    out.rElbowX = -0.68 - Math.max(0, -scull) * 0.12;
    const drift = Math.sin(t * 1.9 + po);
    out.lLegX = 0.16 + drift * 0.12;
    out.lKneeX = 0.24 + Math.max(0, -drift) * 0.16;
    out.rLegX = 0.16 - drift * 0.12;
    out.rKneeX = 0.24 + Math.max(0, drift) * 0.16;
    return out;
  }

  if (state === 'tread') {
    const ph = t * 3.1 + po;
    const bob = Math.sin(ph) * 0.042;
    const sweep = Math.sin(ph);
    const kick = Math.sin(ph * 1.45);
    out.bodyY = 0.06 + bob;
    out.bodyPitch = 0.08;
    out.bodyRoll = 0;
    out.headPitch = -0.06;
    // Symmetrical horizontal figure-8 sculling keeps head cleanly above surface
    out.lArmX = -0.48 + sweep * 0.22;
    out.lArmY = 0.34 + Math.cos(ph) * 0.32;
    out.lArmZ = 0.56 + Math.max(0, -sweep) * 0.18;
    out.lElbowX = -0.78;
    out.rArmX = -0.48 + sweep * 0.22;
    out.rArmY = -0.34 - Math.cos(ph) * 0.32;
    out.rArmZ = -0.56 - Math.max(0, -sweep) * 0.18;
    out.rElbowX = -0.78;
    // Alternating eggbeater / scissor kick
    out.lLegX = -0.18 + kick * 0.28;
    out.lLegZ = 0.10 + Math.max(0, kick) * 0.10;
    out.lKneeX = 0.42 + Math.max(0, -kick) * 0.34;
    out.rLegX = -0.18 - kick * 0.28;
    out.rLegZ = -0.10 - Math.max(0, -kick) * 0.10;
    out.rKneeX = 0.42 + Math.max(0, kick) * 0.34;
    return out;
  }

  if (state === 'forward') {
    const ph = t * 4.6 + po;
    // Asymmetric freestyle cycle: smooth underwater catch-pull (cos > 0) vs bent-elbow over-water recovery
    const reachL = Math.sin(ph);
    const reachR = Math.sin(ph + Math.PI);
    const pullL = Math.max(0, Math.cos(ph));
    const pullR = Math.max(0, -Math.cos(ph));
    const recovL = Math.max(0, -Math.cos(ph));
    const recovR = Math.max(0, Math.cos(ph));
    // Streamlined horizontal torso with subtle freestyle hip/shoulder roll & breathing head lift/turn
    const breathPhase = Math.max(0, Math.sin(ph * 0.5 - 0.35));
    out.bodyY = 0.28 + Math.sin(ph * 0.5) * 0.025;
    out.bodyPitch = 1.24 + Math.sin(ph * 0.5) * 0.03;
    out.bodyYawOffset = Math.sin(ph) * 0.11;
    out.bodyRoll = Math.sin(ph) * 0.055;
    out.headPitch = -0.84 - breathPhase * 0.14;
    out.headYawOffset = breathPhase * 0.42;
    // Full alternating high-elbow pull-and-recovery stroke
    out.lArmX = -2.35 + reachL * 1.15;
    out.lArmY = 0.12 + pullL * 0.28 - recovL * 0.18;
    out.lArmZ = 0.22 + recovL * 0.46 + pullL * 0.18;
    out.lElbowX = -0.18 - pullL * 0.68 - recovL * 0.92;
    out.rArmX = -2.35 + reachR * 1.15;
    out.rArmY = -0.12 - pullR * 0.28 + recovR * 0.18;
    out.rArmZ = -0.22 - recovR * 0.46 - pullR * 0.18;
    out.rElbowX = -0.18 - pullR * 0.68 - recovR * 0.92;
    // Crisp 6-beat alternating flutter kick from hips (minimal knee bend)
    const kick = Math.sin(ph * 2.6);
    out.lLegX = kick * 0.36 + 0.08;
    out.lKneeX = 0.10 + Math.max(0, -kick) * 0.28;
    out.rLegX = -kick * 0.36 + 0.08;
    out.rKneeX = 0.10 + Math.max(0, kick) * 0.28;
    return out;
  }

  if (state === 'backward') {
    const ph = t * 3.6 + po;
    const scull = Math.sin(ph);
    out.bodyY = 0.14 + Math.sin(ph * 0.5) * 0.03;
    out.bodyPitch = -0.42;
    out.bodyYawOffset = 0;
    out.bodyRoll = 0;
    out.headPitch = 0.30;
    // Reverse sculling sweeps push water forward while torso stays balanced
    out.lArmX = -0.72 - scull * 0.36;
    out.lArmY = 0.26;
    out.lArmZ = 0.36 + Math.max(0, scull) * 0.22;
    out.lElbowX = -0.58 - Math.max(0, -scull) * 0.28;
    out.rArmX = -0.72 + scull * 0.36;
    out.rArmY = -0.26;
    out.rArmZ = -0.36 - Math.max(0, -scull) * 0.22;
    out.rElbowX = -0.58 - Math.max(0, scull) * 0.28;
    const kick = Math.sin(ph * 1.9);
    out.lLegX = -0.18 + kick * 0.30;
    out.lKneeX = 0.18 + Math.max(0, kick) * 0.34;
    out.rLegX = -0.18 - kick * 0.30;
    out.rKneeX = 0.18 + Math.max(0, -kick) * 0.34;
    return out;
  }

  if (state === 'strafe_left' || state === 'strafe_right') {
    const dir = state === 'strafe_left' ? 1 : -1;
    const ph = t * 3.8 + po;
    const sweep = Math.sin(ph);
    // Turn shoulders cleanly into strafe direction instead of tilting sideways!
    out.bodyY = 0.10 + Math.sin(ph * 0.5) * 0.032;
    out.bodyPitch = 0.28;
    out.bodyYawOffset = dir * 0.32;
    out.bodyRoll = 0;
    out.headPitch = -0.18;
    out.headYawOffset = -dir * 0.28;
    // Lead arm reaches laterally and pulls across; trail arm counter-sculls
    out.lArmX = -0.58 + (dir > 0 ? sweep * 0.32 : -sweep * 0.18);
    out.lArmY = dir > 0 ? 0.34 * sweep : 0.18;
    out.lArmZ = 0.52 + (dir > 0 ? Math.max(0, sweep) * 0.34 : 0.16);
    out.lElbowX = -0.62 - Math.max(0, -sweep) * 0.26;
    out.rArmX = -0.58 + (dir < 0 ? sweep * 0.32 : -sweep * 0.18);
    out.rArmY = dir < 0 ? -0.34 * sweep : -0.18;
    out.rArmZ = -0.52 - (dir < 0 ? Math.max(0, sweep) * 0.34 : 0.16);
    out.rElbowX = -0.62 - Math.max(0, sweep) * 0.26;
    // Lateral scissor kick
    const kick = Math.sin(ph * 1.4);
    out.lLegX = 0.12 + dir * kick * 0.14;
    out.lLegZ = 0.14 + Math.max(0, kick * dir) * 0.24;
    out.lKneeX = 0.34 + Math.max(0, -kick) * 0.24;
    out.rLegX = 0.12 - dir * kick * 0.14;
    out.rLegZ = -0.14 - Math.max(0, -kick * dir) * 0.24;
    out.rKneeX = 0.34 + Math.max(0, kick) * 0.24;
    return out;
  }

  // 'underwater' — streamlined horizontal glide with wide breaststroke pull & flutter kick
  const movingUw = Math.hypot(vx, vz) > 0.25 || Boolean(input.moving);
  const ph = t * (movingUw ? 3.4 : 2.1) + po;
  const pull = Math.sin(ph);
  const open = Math.max(0, Math.cos(ph));
  out.bodyY = 0.18 + Math.sin(ph * 0.5) * 0.025;
  out.bodyPitch = (movingUw ? 1.26 : 0.62) - lookPitch * 0.38;
  out.bodyYawOffset = 0;
  out.bodyRoll = 0;
  out.headPitch = movingUw ? -0.44 : -0.24;
  out.lArmX = (movingUw ? -2.35 : -1.15) + Math.max(0, -pull) * 0.92;
  out.lArmY = 0.18 + open * 0.42;
  out.lArmZ = 0.26 + open * 0.48;
  out.lElbowX = -0.18 - open * 0.58;
  out.rArmX = (movingUw ? -2.35 : -1.15) + Math.max(0, -pull) * 0.92;
  out.rArmY = -0.18 - open * 0.42;
  out.rArmZ = -0.26 - open * 0.48;
  out.rElbowX = -0.18 - open * 0.58;
  const kick = Math.sin(ph * (movingUw ? 2.2 : 1.3));
  out.lLegX = kick * (movingUw ? 0.36 : 0.20) + 0.08;
  out.lKneeX = 0.12 + Math.max(0, -kick) * (movingUw ? 0.38 : 0.22);
  out.rLegX = -kick * (movingUw ? 0.36 : 0.20) + 0.08;
  out.rKneeX = 0.12 + Math.max(0, kick) * (movingUw ? 0.38 : 0.22);
  return out;
}
