/**
 * Universal data-driven types for the rig-agnostic XPBD voxel ragdoll & active-ragdoll engine.
 * Zero DOM / Three.js dependencies so the physics core runs identically in Node tests and workers.
 */

export type Vec3 = { x: number; y: number; z: number };
export type Quat = { x: number; y: number; z: number; w: number };

export type RagdollProxyShapeType = 'capsule' | 'rounded_box' | 'sphere';

export type SurfaceMaterialTag =
  | 'stone'
  | 'wood'
  | 'grass'
  | 'dirt'
  | 'sand'
  | 'mud'
  | 'ice'
  | 'wet_metal'
  | 'flesh'
  | 'chitin'
  | 'armor';

export type FluidMaterialTag = 'water' | 'mud' | 'lava';

export type RagdollState =
  | 'Animated'
  | 'PartialHitReact'
  | 'Stagger'
  | 'FullRagdoll'
  | 'Sleeping'
  | 'GetUpRecovery';

export type RagdollLodTier = 'full' | 'simplified' | 'frozen';

export interface RagdollProxyDef {
  readonly shape: RagdollProxyShapeType;
  /** Capsule: radius; Sphere: radius; RoundedBox: corner bevel radius. */
  readonly radius: number;
  /** Capsule: half-height along local Y axis (total length = 2*halfHeight + 2*radius). */
  readonly halfHeight?: number;
  /** RoundedBox: half extents along local X/Y/Z before corner radius. */
  readonly halfExtents?: readonly [number, number, number];
  /** Slight inset at joint sockets to guarantee extreme bends never explode. */
  readonly socketInset?: number;
}

export interface RagdollBodyDef {
  readonly name: string;
  readonly parent: string | null;
  readonly proxy: RagdollProxyDef;
  /** Local offset from parent joint anchor (or bind-pose offset from root for root body). */
  readonly localOffset: readonly [number, number, number];
  /** Explicit mass in kg (preferred) OR computed from density * analytical volume. */
  readonly massKg?: number;
  /** Density in kg/m³ when massKg is omitted. */
  readonly density?: number;
  readonly material: SurfaceMaterialTag;
  /** Enable swept CCD cast against voxel terrain for fast torsos/heads/limbs. */
  readonly allowCCD?: boolean;
  /** Optional breakable/dismemberment tag for armor plates, horns, tails, etc. */
  readonly breakableTag?: string;
  /** Optional buoyancy multiplier (e.g. >1 floats slightly, <1 sinks like iron). */
  readonly buoyancyScale?: number;
}

export type RagdollJointType = 'ConeTwist' | 'Hinge' | 'Fixed';

export interface RagdollJointDef {
  readonly name: string;
  readonly parent: string;
  readonly child: string;
  readonly type: RagdollJointType;
  /** Pivot anchor in parent body local coordinates. */
  readonly anchorParent: readonly [number, number, number];
  /** Pivot anchor in child body local coordinates. */
  readonly anchorChild: readonly [number, number, number];
  /** Joint primary axis in parent local frame (twist axis for ConeTwist, rotation axis for Hinge). */
  readonly axis?: readonly [number, number, number];
  /** ConeTwist elliptical swing limits (radians). */
  readonly swingY?: number;
  readonly swingZ?: number;
  /** ConeTwist asymmetric twist limits (radians). */
  readonly twistMin?: number;
  readonly twistMax?: number;
  /** Hinge angular limits (radians). */
  readonly minAngle?: number;
  readonly maxAngle?: number;
  /** Passive anatomical resistance damping (0..1) so fallen rigs rest heavily without folding flat. */
  readonly passiveDamping?: number;
  /** Joint softness/compliance for XPBD angular end-stops (0 = rigid, >0 = soft flesh end-stop). */
  readonly compliance?: number;
  /** Forced 0.0 on all joint limits per stability specification. */
  readonly restitution: 0.0;
  /** Breakable Fixed/socket threshold (Newtons impulse magnitude / N·m torque). */
  readonly breakForce?: number;
  readonly breakTorque?: number;
  readonly breakableTag?: string;
}

export interface SelfCollisionConfig {
  /** Disable collisions for all body pairs within this joint-graph hop distance (1 or 2 recommended). */
  readonly hopDistance: 1 | 2;
  /** Additional explicit non-colliding body-name pairs. */
  readonly excludePairs?: ReadonlyArray<readonly [string, string]>;
  /** Enable gentle, low-restitution far-limb self-collision (e.g. hand vs opposite shin/head). */
  readonly enableFarLimbSelfCollision: boolean;
}

export interface MotorProfile {
  /** Proportional stiffness for PD torque motor: τ = kP * angleError - kD * ω */
  readonly kP: number;
  /** Derivative damping for PD torque motor. */
  readonly kD: number;
  /** Peak torque cap in N·m to prevent violent snapping. */
  readonly maxTorque: number;
  /** Muscle tone multiplier [0..1] (lowered by hits/stamina/injury). */
  readonly muscleStrength: number;
  /** Recovery blend speed (1/s) when returning from ragdoll to animated pose. */
  readonly getUpBlendSpeed: number;
  /** Whether GetUpRecovery is enabled for this archetype. */
  readonly enableGetUpRecovery: boolean;
}

export interface RagdollLodConfig {
  readonly fullDistM: number;
  readonly simplifiedDistM: number;
  readonly frozenDistM: number;
  readonly maxActiveRagdolls: number;
}

export interface RagdollProfile {
  readonly profileId: string;
  /** Voxel grid size in meters (SCARRED uses 0.5m; also supports 1.0m). */
  readonly voxelScale: number;
  /** Fixed step solver substeps (2..4 recommended). */
  readonly substeps: 2 | 3 | 4;
  /** Gravity in m/s² (negative Y). */
  readonly gravityY: number;
  /** Maximum allowed mass ratio between any connected parent–child pair (default 5.0 = 1:5). */
  readonly maxMassRatio: number;
  /** Maximum allowed overlap depenetration speed in m/s (prevents crush explosions). */
  readonly maxDepenetrationVelocity: number;
  /** Restitution for bone-to-block impacts (strictly clamped to 0.0..0.08). */
  readonly impactRestitution: number;
  /** Kinetic energy threshold (Joules) below which the whole island counts toward sleep. */
  readonly sleepEnergyThreshold: number;
  /** Seconds below threshold before the whole ragdoll sleeps together. */
  readonly sleepDelayS: number;
  readonly bodies: readonly RagdollBodyDef[];
  readonly joints: readonly RagdollJointDef[];
  readonly selfCollision: SelfCollisionConfig;
  readonly motorProfile: MotorProfile;
  readonly ragdollLod: RagdollLodConfig;
}

export interface RagdollBodyState {
  readonly index: number;
  readonly name: string;
  readonly parentIndex: number;
  readonly def: RagdollBodyDef;
  mass: number;
  invMass: number;
  /** Analytical principal inertia tensor diagonals in local frame (kg·m²). */
  inertiaLocal: Vec3;
  invInertiaLocal: Vec3;
  /** Effective collision radius (with socketInset applied). */
  collRadius: number;
  /** Half-length along local Y for capsule/box bounds. */
  collHalfHeight: number;
  /** World transform. */
  pos: Vec3;
  rot: Quat;
  /** Previous substep transform for XPBD velocity update & CCD swept casts. */
  prevPos: Vec3;
  prevRot: Quat;
  /** Velocities. */
  linVel: Vec3;
  angVel: Vec3;
  /** Target animated pose in world space (for PD active-ragdoll motors & GetUpRecovery). */
  targetRot: Quat;
  targetPos: Vec3;
  /** Flags for debug visualization & HUD hooks. */
  submergedFraction: number;
  fluidTag: FluidMaterialTag | null;
  clampedThisTick: boolean;
  detached: boolean;
  inContact: boolean;
}

export interface RagdollJointState {
  readonly index: number;
  readonly def: RagdollJointDef;
  readonly parentIdx: number;
  readonly childIdx: number;
  broken: boolean;
  lastError: number;
  limitActive: boolean;
}

export interface RagdollContactInfo {
  bodyIdx: number;
  point: Vec3;
  normal: Vec3;
  depth: number;
  friction: number;
  surfaceTag: SurfaceMaterialTag;
  frictionVec: Vec3;
}

export interface RagdollAabb {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface VoxelFluidSample {
  readonly tag: FluidMaterialTag;
  readonly surfaceY: number;
  readonly densityKgM3: number;
  readonly viscosity: number;
}

export interface VoxelTerrainQuery {
  readonly voxelScale: number;
  isSolidVoxel(vx: number, vy: number, vz: number): boolean;
  getSurfaceTag?(vx: number, vy: number, vz: number): SurfaceMaterialTag;
  getFluidAt?(wx: number, wy: number, wz: number): VoxelFluidSample | null;
}

export interface RagdollInstance {
  readonly id: number;
  readonly profile: RagdollProfile;
  readonly bodies: RagdollBodyState[];
  readonly joints: RagdollJointState[];
  /** Symmetric flat boolean matrix (N*N): true = self-collision EXCLUDED. */
  readonly selfExclusion: Uint8Array;
  state: RagdollState;
  lodTier: RagdollLodTier;
  stateTimer: number;
  sleepTimer: number;
  getUpAlpha: number;
  muscleScale: number;
  aabb: RagdollAabb;
  contacts: RagdollContactInfo[];
  /** Optional active-ragdoll muscle override. */
  activeMotorEnabled: boolean;
  /** Number of solver steps this instance has been clamped by safety limits. */
  clampCount: number;
  /** Diagnostic kinetic energy of entire island. */
  totalKineticEnergy: number;
  /** Whether the instance is currently allocated inside a pool. */
  inUse: boolean;
}

export interface FrictionPair {
  readonly staticMu: number;
  readonly dynamicMu: number;
}
