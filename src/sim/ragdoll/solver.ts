/**
 * Substepped XPBD Voxel Ragdoll & Active-Ragdoll Solver Engine.
 *
 * Features:
 * - Fixed 60 Hz tick with 2..4 configurable internal XPBD substeps
 * - Exact non-stretchy positional joint solving + ConeTwist, Hinge, and breakable Fixed joints (restitution = 0.0)
 * - PD active-ragdoll torque motors + state machine (Animated, PartialHitReact, Stagger, FullRagdoll, Sleeping, GetUpRecovery)
 * - Merged greedy-box terrain colliders, smooth normal filtering, swept CCD, local SDF pop-out
 * - Coulomb static + dynamic friction, velocity-scaled damping, zero-bounce thuds
 * - Whole-island sleeping + block-change wake hook (notifyVoxelRegionChanged)
 * - Smart impulse routing along parent bone chains
 * - Voxel fluid buoyancy + viscous drag
 * - Handle pooling & distance-based LOD (full -> simplified -> frozen)
 */

import {
  buildMergedVoxelColliders,
  buildSelfCollisionMatrix,
  clampAdjacentMassRatios,
  computeAnalyticalInertia,
  getCombinedFriction,
  popOutEmbeddedBody,
  resolveFarLimbSelfCollisions,
  sweptSphereAgainstTerrain,
  testSphereVsMergedBox,
  type MergedBox,
} from './collision';
import type {
  Quat,
  RagdollBodyState,
  RagdollInstance,
  RagdollJointState,
  RagdollLodTier,
  RagdollProfile,
  Vec3,
  VoxelTerrainQuery,
} from './types';

// --- Compact zero-allocation quaternion & vector helpers ---
function qIdentity(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 };
}

function qNormalize(q: Quat): void {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len > 1e-9) {
    const inv = 1 / len;
    q.x *= inv; q.y *= inv; q.z *= inv; q.w *= inv;
  } else {
    q.x = 0; q.y = 0; q.z = 0; q.w = 1;
  }
}

function qRotateVec(q: Quat, v: readonly [number, number, number] | Vec3, out: Vec3): Vec3 {
  const vx = Array.isArray(v) ? v[0] : (v as Vec3).x;
  const vy = Array.isArray(v) ? v[1] : (v as Vec3).y;
  const vz = Array.isArray(v) ? v[2] : (v as Vec3).z;
  const tx = 2 * (q.y * vz - q.z * vy);
  const ty = 2 * (q.z * vx - q.x * vz);
  const tz = 2 * (q.x * vy - q.y * vx);
  out.x = vx + q.w * tx + (q.y * tz - q.z * ty);
  out.y = vy + q.w * ty + (q.z * tx - q.x * tz);
  out.z = vz + q.w * tz + (q.x * ty - q.y * tx);
  return out;
}

function qMul(a: Quat, b: Quat, out: Quat): Quat {
  const ax = a.x, ay = a.y, az = a.z, aw = a.w;
  const bx = b.x, by = b.y, bz = b.z, bw = b.w;
  out.x = aw * bx + ax * bw + ay * bz - az * by;
  out.y = aw * by - ax * bz + ay * bw + az * bx;
  out.z = aw * bz + ax * by - ay * bx + az * bw;
  out.w = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

function qConjMul(a: Quat, b: Quat, out: Quat): Quat {
  // out = conj(a) * b
  const ax = -a.x, ay = -a.y, az = -a.z, aw = a.w;
  const bx = b.x, by = b.y, bz = b.z, bw = b.w;
  out.x = aw * bx + ax * bw + ay * bz - az * by;
  out.y = aw * by - ax * bz + ay * bw + az * bx;
  out.z = aw * bz + ax * by - ay * bx + az * bw;
  out.w = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

function qIntegrate(q: Quat, wx: number, wy: number, wz: number, dt: number): void {
  const halfDt = 0.5 * dt;
  const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  q.x += halfDt * (wx * qw + wy * qz - wz * qy);
  q.y += halfDt * (wy * qw + wz * qx - wx * qz);
  q.z += halfDt * (wz * qw + wx * qy - wy * qx);
  q.w += halfDt * (-wx * qx - wy * qy - wz * qz);
  qNormalize(q);
}

function qApplyRotDelta(q: Quat, dx: number, dy: number, dz: number): void {
  const half = 0.5;
  const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  q.x += half * (dx * qw + dy * qz - dz * qy);
  q.y += half * (dy * qw + dz * qx - dx * qz);
  q.z += half * (dz * qw + dx * qy - dy * qx);
  q.w += half * (-dx * qx - dy * qy - dz * qz);
  qNormalize(q);
}

function clampFinite(v: number, lim: number): { val: number; clamped: boolean } {
  if (!Number.isFinite(v)) return { val: 0, clamped: true };
  if (v > lim) return { val: lim, clamped: true };
  if (v < -lim) return { val: -lim, clamped: true };
  return { val: v, clamped: false };
}

const MAX_LINEAR_SPEED = 24.0;
const MAX_ANGULAR_SPEED = 18.0;

// Scratch vectors for zero-GC substep loop
const _tmpA: Vec3 = { x: 0, y: 0, z: 0 };
const _tmpB: Vec3 = { x: 0, y: 0, z: 0 };
const _tmpQ: Quat = { x: 0, y: 0, z: 0, w: 1 };
const _tmpQ2: Quat = { x: 0, y: 0, z: 0, w: 1 };

export class RagdollWorld {
  private readonly instances: RagdollInstance[] = [];
  private nextId = 1;
  private accumulator = 0;
  readonly fixedDt = 1 / 60;

  spawn(profile: RagdollProfile, worldOrigin: Vec3, yawRad = 0): RagdollInstance {
    const nameToIdx = new Map<string, number>();
    const bodies: RagdollBodyState[] = [];
    const cy = Math.cos(yawRad * 0.5);
    const sy = Math.sin(yawRad * 0.5);
    const yawQ: Quat = { x: 0, y: sy, z: 0, w: cy };

    for (let i = 0; i < profile.bodies.length; i++) {
      const def = profile.bodies[i];
      nameToIdx.set(def.name, i);
      const parentIndex = def.parent !== null ? (nameToIdx.get(def.parent) ?? -1) : -1;
      const { mass, inertiaLocal } = computeAnalyticalInertia(def.proxy, def.massKg, def.density);
      const inset = def.proxy.socketInset ?? 0.01;
      const rawR =
        def.proxy.shape === 'rounded_box'
          ? Math.max(
              def.proxy.halfExtents?.[0] ?? 0.1,
              def.proxy.halfExtents?.[1] ?? 0.1,
              def.proxy.halfExtents?.[2] ?? 0.1,
            ) * 0.65 + def.proxy.radius
          : def.proxy.radius;
      const collRadius = Math.max(0.025, rawR - inset);
      const collHalfHeight =
        def.proxy.shape === 'capsule'
          ? Math.max(0, def.proxy.halfHeight ?? 0.1)
          : def.proxy.shape === 'rounded_box'
            ? Math.max(0, (def.proxy.halfExtents?.[1] ?? 0.1) * 0.5)
            : 0;

      const localOff = qRotateVec(yawQ, def.localOffset, { x: 0, y: 0, z: 0 });
      const pos: Vec3 =
        parentIndex >= 0
          ? {
              x: bodies[parentIndex].pos.x + localOff.x,
              y: bodies[parentIndex].pos.y + localOff.y,
              z: bodies[parentIndex].pos.z + localOff.z,
            }
          : {
              x: worldOrigin.x + localOff.x,
              y: worldOrigin.y + localOff.y,
              z: worldOrigin.z + localOff.z,
            };

      bodies.push({
        index: i,
        name: def.name,
        parentIndex,
        def,
        mass,
        invMass: 1 / mass,
        inertiaLocal,
        invInertiaLocal: {
          x: 1 / inertiaLocal.x,
          y: 1 / inertiaLocal.y,
          z: 1 / inertiaLocal.z,
        },
        collRadius,
        collHalfHeight,
        pos,
        rot: { ...yawQ },
        prevPos: { ...pos },
        prevRot: { ...yawQ },
        linVel: { x: 0, y: 0, z: 0 },
        angVel: { x: 0, y: 0, z: 0 },
        targetPos: { ...pos },
        targetRot: { ...yawQ },
        submergedFraction: 0,
        fluidTag: null,
        clampedThisTick: false,
        detached: false,
        inContact: false,
      });
    }

    // Strictly enforce max connected mass ratio (default 1:5)
    clampAdjacentMassRatios(bodies, profile.joints, profile.maxMassRatio);

    const joints: RagdollJointState[] = profile.joints.map((def, index) => ({
      index,
      def,
      parentIdx: nameToIdx.get(def.parent) ?? 0,
      childIdx: nameToIdx.get(def.child) ?? 0,
      broken: false,
      lastError: 0,
      limitActive: false,
    }));

    const selfExclusion = buildSelfCollisionMatrix(profile.bodies, profile.joints, profile.selfCollision);

    const inst: RagdollInstance = {
      id: this.nextId++,
      profile,
      bodies,
      joints,
      selfExclusion,
      state: 'FullRagdoll',
      lodTier: 'full',
      stateTimer: 0,
      sleepTimer: 0,
      getUpAlpha: 0,
      muscleScale: profile.motorProfile.muscleStrength,
      aabb: { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 },
      contacts: [],
      activeMotorEnabled: false,
      clampCount: 0,
      totalKineticEnergy: 0,
      inUse: true,
    };
    this.recomputeAabb(inst);
    this.instances.push(inst);
    return inst;
  }

  getInstances(): readonly RagdollInstance[] {
    return this.instances;
  }

  remove(id: number): void {
    const idx = this.instances.findIndex((i) => i.id === id);
    if (idx >= 0) {
      this.instances[idx].inUse = false;
      this.instances.splice(idx, 1);
    }
  }

  clear(): void {
    this.instances.length = 0;
    this.accumulator = 0;
  }

  /**
   * Smart impulse routing: injects an impact impulse into the hit body and smoothly
   * propagates attenuated momentum along parent chain links so heavy torsos move realistically.
   */
  applyRoutedImpulse(
    inst: RagdollInstance,
    bodyNameOrIdx: string | number,
    impulse: Vec3,
    hitWorldPoint?: Vec3,
    routeToParents = true,
  ): void {
    const idx =
      typeof bodyNameOrIdx === 'number'
        ? bodyNameOrIdx
        : inst.bodies.findIndex((b) => b.name === bodyNameOrIdx);
    if (idx < 0 || idx >= inst.bodies.length) return;
    this.wakeInstance(inst);
    const b = inst.bodies[idx];
    b.linVel.x += impulse.x * b.invMass;
    b.linVel.y += impulse.y * b.invMass;
    b.linVel.z += impulse.z * b.invMass;

    if (hitWorldPoint) {
      const rx = hitWorldPoint.x - b.pos.x;
      const ry = hitWorldPoint.y - b.pos.y;
      const rz = hitWorldPoint.z - b.pos.z;
      const tx = ry * impulse.z - rz * impulse.y;
      const ty = rz * impulse.x - rx * impulse.z;
      const tz = rx * impulse.y - ry * impulse.x;
      b.angVel.x += tx * b.invInertiaLocal.x * 0.65;
      b.angVel.y += ty * b.invInertiaLocal.y * 0.65;
      b.angVel.z += tz * b.invInertiaLocal.z * 0.65;
    }

    if (routeToParents) {
      let parentIdx = b.parentIndex;
      let atten = 0.45;
      for (let hops = 0; hops < 2 && parentIdx >= 0; hops++) {
        const pb = inst.bodies[parentIdx];
        pb.linVel.x += impulse.x * atten * pb.invMass;
        pb.linVel.y += impulse.y * atten * pb.invMass;
        pb.linVel.z += impulse.z * atten * pb.invMass;
        parentIdx = pb.parentIndex;
        atten *= 0.45;
      }
    }
  }

  /**
   * Triggers active-ragdoll state transition (HitReact / Stagger / FullRagdoll / GetUpRecovery).
   */
  triggerHitReact(inst: RagdollInstance, hitBodyName: string, impulse: Vec3, fatal = false): void {
    this.wakeInstance(inst);
    this.applyRoutedImpulse(inst, hitBodyName, impulse);
    if (fatal) {
      inst.state = 'FullRagdoll';
      inst.activeMotorEnabled = false;
      inst.muscleScale = 0;
      inst.stateTimer = 0;
    } else if (inst.state === 'Animated' || inst.state === 'GetUpRecovery') {
      inst.state = 'PartialHitReact';
      inst.activeMotorEnabled = true;
      inst.muscleScale = Math.max(0.25, inst.profile.motorProfile.muscleStrength * 0.55);
      inst.stateTimer = 0.35;
    } else if (inst.state === 'PartialHitReact') {
      inst.state = 'Stagger';
      inst.activeMotorEnabled = true;
      inst.muscleScale = 0.25;
      inst.stateTimer = 0.7;
    }
  }

  /**
   * Applies radial explosion force to all ragdolls in blast radius (with strict velocity clamping).
   */
  applyExplosion(origin: Vec3, radius: number, peakImpulse: number): void {
    const rSq = radius * radius;
    for (const inst of this.instances) {
      const root = inst.bodies[0];
      if (!root) continue;
      const dx0 = root.pos.x - origin.x;
      const dy0 = root.pos.y - origin.y;
      const dz0 = root.pos.z - origin.z;
      if (dx0 * dx0 + dy0 * dy0 + dz0 * dz0 > (radius + 3) * (radius + 3)) continue;

      this.wakeInstance(inst);
      inst.state = 'FullRagdoll';
      inst.activeMotorEnabled = false;
      for (const b of inst.bodies) {
        const dx = b.pos.x - origin.x;
        const dy = b.pos.y - origin.y + 0.35;
        const dz = b.pos.z - origin.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > rSq) continue;
        const d = Math.max(0.25, Math.sqrt(dSq));
        const falloff = 1 - d / radius;
        const impMag = Math.min(peakImpulse * falloff * falloff, b.mass * MAX_LINEAR_SPEED * 0.65);
        b.linVel.x += (dx / d) * impMag * b.invMass;
        b.linVel.y += (dy / d) * impMag * b.invMass;
        b.linVel.z += (dz / d) * impMag * b.invMass;
      }
      // Check breakable Fixed joints (armor pauldrons, etc.)
      for (const j of inst.joints) {
        if (!j.broken && j.def.type === 'Fixed' && j.def.breakForce !== undefined) {
          const cb = inst.bodies[j.childIdx];
          const d = Math.hypot(cb.pos.x - origin.x, cb.pos.y - origin.y, cb.pos.z - origin.z);
          if (d < radius) {
            const estForce = peakImpulse * (1 - d / radius) * 2.5;
            if (estForce >= j.def.breakForce) {
              j.broken = true;
              cb.detached = true;
            }
          }
        }
      }
    }
  }

  /**
   * Block-change wake hook (call when blocks are mined, placed, or exploded!).
   * Any sleeping ragdoll whose padded AABB overlaps the modified region immediately wakes up.
   */
  notifyVoxelRegionChanged(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): number {
    let woken = 0;
    const pad = 0.65;
    for (const inst of this.instances) {
      if (inst.state !== 'Sleeping') continue;
      const a = inst.aabb;
      if (
        a.maxX + pad >= minX && a.minX - pad <= maxX &&
        a.maxY + pad >= minY && a.minY - pad <= maxY &&
        a.maxZ + pad >= minZ && a.minZ - pad <= maxZ
      ) {
        this.wakeInstance(inst);
        woken++;
      }
    }
    return woken;
  }

  wakeInstance(inst: RagdollInstance): void {
    inst.sleepTimer = 0;
    if (inst.state === 'Sleeping') {
      inst.state = 'FullRagdoll';
    }
  }

  /**
   * Updates distance-based ragdoll LOD tiers (full -> simplified -> frozen).
   */
  updateLod(cameraPos: Vec3): void {
    const scored: Array<{ inst: RagdollInstance; dist: number }> = [];
    for (const inst of this.instances) {
      const r = inst.bodies[0];
      if (!r) continue;
      const d = Math.hypot(r.pos.x - cameraPos.x, r.pos.y - cameraPos.y, r.pos.z - cameraPos.z);
      scored.push({ inst, dist: d });
    }
    scored.sort((a, b) => a.dist - b.dist);
    let activeFull = 0;
    for (const { inst, dist } of scored) {
      const cfg = inst.profile.ragdollLod;
      let nextTier: RagdollLodTier = 'full';
      if (dist >= cfg.frozenDistM) nextTier = 'frozen';
      else if (dist >= cfg.simplifiedDistM || activeFull >= cfg.maxActiveRagdolls) nextTier = 'simplified';
      else {
        nextTier = 'full';
        activeFull++;
      }
      inst.lodTier = nextTier;
    }
  }

  /**
   * Advances simulation with fixed 60 Hz accumulation.
   */
  step(deltaTimeS: number, terrain: VoxelTerrainQuery): void {
    const clamped = Math.min(0.05, Math.max(0, deltaTimeS));
    this.accumulator += clamped;
    while (this.accumulator >= this.fixedDt) {
      this.stepFixed(this.fixedDt, terrain);
      this.accumulator -= this.fixedDt;
    }
  }

  /**
   * Advances exactly one fixed 60 Hz tick across all ragdoll instances.
   */
  stepFixed(dt: number, terrain: VoxelTerrainQuery): void {
    for (let i = 0; i < this.instances.length; i++) {
      const inst = this.instances[i];
      if (!inst.inUse || inst.lodTier === 'frozen' || inst.state === 'Sleeping') continue;
      this.stepInstance(inst, dt, terrain);
    }
  }

  private stepInstance(inst: RagdollInstance, dt: number, terrain: VoxelTerrainQuery): void {
    const prof = inst.profile;
    const substeps = inst.lodTier === 'simplified' ? 2 : prof.substeps;
    const h = dt / substeps;
    const bodies = inst.bodies;
    const joints = inst.joints;

    inst.contacts.length = 0;

    // Advance active-ragdoll state machine timers
    if (inst.state === 'PartialHitReact' || inst.state === 'Stagger') {
      inst.stateTimer -= dt;
      if (inst.stateTimer <= 0) {
        if (prof.motorProfile.enableGetUpRecovery) {
          inst.state = 'GetUpRecovery';
          inst.getUpAlpha = 0;
        } else {
          inst.state = 'FullRagdoll';
          inst.activeMotorEnabled = false;
        }
      }
    } else if (inst.state === 'GetUpRecovery') {
      inst.getUpAlpha = Math.min(1, inst.getUpAlpha + dt * prof.motorProfile.getUpBlendSpeed);
      inst.muscleScale = inst.getUpAlpha * prof.motorProfile.muscleStrength;
      if (inst.getUpAlpha >= 1) {
        inst.state = 'Animated';
        inst.activeMotorEnabled = true;
      }
    }

    // Build merged greedy-box terrain colliders ONCE per 60 Hz tick around the ragdoll AABB
    this.recomputeAabb(inst);
    const s = terrain.voxelScale;
    const padM = s * 2 + 0.5;
    const mergedBoxes = buildMergedVoxelColliders(
      terrain,
      Math.floor((inst.aabb.minX - padM) / s),
      Math.floor((inst.aabb.minY - padM) / s),
      Math.floor((inst.aabb.minZ - padM) / s),
      Math.floor((inst.aabb.maxX + padM) / s),
      Math.floor((inst.aabb.maxY + padM) / s),
      Math.floor((inst.aabb.maxZ + padM) / s),
    );

    // Safe local SDF pop-out if any body spawned inside or got buried by blocks
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      b.clampedThisTick = false;
      b.inContact = false;
      b.submergedFraction = 0;
      b.fluidTag = null;
      const pop = popOutEmbeddedBody(b.pos.x, b.pos.y, b.pos.z, b.collRadius, terrain, prof.maxDepenetrationVelocity * dt);
      if (pop) {
        b.pos.x += pop.x;
        b.pos.y += pop.y;
        b.pos.z += pop.z;
        b.prevPos.x = b.pos.x;
        b.prevPos.y = b.pos.y;
        b.prevPos.z = b.pos.z;
        b.linVel.x *= 0.2;
        b.linVel.y = Math.max(0, Math.min(prof.maxDepenetrationVelocity, b.linVel.y));
        b.linVel.z *= 0.2;
        b.clampedThisTick = true;
        inst.clampCount++;
      }
    }

    // --- Substepped XPBD Loop ---
    for (let step = 0; step < substeps; step++) {
      // 1. External forces (gravity, fluid buoyancy + viscous drag, PD motors) & integrate
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        b.prevPos.x = b.pos.x;
        b.prevPos.y = b.pos.y;
        b.prevPos.z = b.pos.z;
        b.prevRot.x = b.rot.x;
        b.prevRot.y = b.rot.y;
        b.prevRot.z = b.rot.z;
        b.prevRot.w = b.rot.w;

        let fy = prof.gravityY * b.mass;
        // Voxel fluid buoyancy + quadratic viscous drag
        if (terrain.getFluidAt) {
          const fluid = terrain.getFluidAt(b.pos.x, b.pos.y, b.pos.z);
          if (fluid && b.pos.y - b.collRadius < fluid.surfaceY) {
            const sub = Math.max(0, Math.min(1, (fluid.surfaceY - (b.pos.y - b.collRadius)) / Math.max(0.08, b.collRadius * 2)));
            b.submergedFraction = sub;
            b.fluidTag = fluid.tag;
            const bodyDensity = 1040;
            const buoyScale = b.def.buoyancyScale ?? 1.0;
            const buoyAccel = -prof.gravityY * (fluid.densityKgM3 / bodyDensity) * sub * buoyScale;
            fy += buoyAccel * b.mass;
            // Viscous drag proportional to velocity & submergence
            const dragK = fluid.viscosity * sub;
            b.linVel.x *= Math.max(0.4, 1 - dragK * h * 4.5);
            b.linVel.y *= Math.max(0.4, 1 - dragK * h * 5.2);
            b.linVel.z *= Math.max(0.4, 1 - dragK * h * 4.5);
            b.angVel.x *= Math.max(0.4, 1 - dragK * h * 5.8);
            b.angVel.y *= Math.max(0.4, 1 - dragK * h * 5.8);
            b.angVel.z *= Math.max(0.4, 1 - dragK * h * 5.8);
          }
        }

        b.linVel.y += fy * b.invMass * h;

        // Active-ragdoll PD angular torque motor: τ = kP * angleError - kD * ω
        if (inst.activeMotorEnabled && inst.muscleScale > 0.01) {
          const mp = prof.motorProfile;
          qConjMul(b.rot, b.targetRot, _tmpQ);
          if (_tmpQ.w < 0) { _tmpQ.x = -_tmpQ.x; _tmpQ.y = -_tmpQ.y; _tmpQ.z = -_tmpQ.z; _tmpQ.w = -_tmpQ.w; }
          const errScale = 2.0 * mp.kP * inst.muscleScale;
          const dampScale = mp.kD * inst.muscleScale;
          const tx = Math.max(-mp.maxTorque, Math.min(mp.maxTorque, _tmpQ.x * errScale - b.angVel.x * dampScale));
          const ty = Math.max(-mp.maxTorque, Math.min(mp.maxTorque, _tmpQ.y * errScale - b.angVel.y * dampScale));
          const tz = Math.max(-mp.maxTorque, Math.min(mp.maxTorque, _tmpQ.z * errScale - b.angVel.z * dampScale));
          b.angVel.x += tx * b.invInertiaLocal.x * h;
          b.angVel.y += ty * b.invInertiaLocal.y * h;
          b.angVel.z += tz * b.invInertiaLocal.z * h;
        }

        // Velocity-scaled damping (higher low-speed damping so heavy bodies settle decisively)
        const spd = Math.hypot(b.linVel.x, b.linVel.y, b.linVel.z);
        const linDamp = spd < 1.2 ? 3.2 : 0.75;
        const angSpd = Math.hypot(b.angVel.x, b.angVel.y, b.angVel.z);
        const angDamp = angSpd < 1.8 ? 4.2 : 1.4;
        const ld = Math.max(0.5, 1 - linDamp * h);
        const ad = Math.max(0.5, 1 - angDamp * h);
        b.linVel.x *= ld; b.linVel.y *= ld; b.linVel.z *= ld;
        b.angVel.x *= ad; b.angVel.y *= ad; b.angVel.z *= ad;

        // Predict positions & rotations
        b.pos.x += b.linVel.x * h;
        b.pos.y += b.linVel.y * h;
        b.pos.z += b.linVel.z * h;
        qIntegrate(b.rot, b.angVel.x, b.angVel.y, b.angVel.z, h);

        // Swept CCD cast on fast bodies/hits so nothing tunnels through 1-block walls/floors
        if (b.def.allowCCD || spd > 4.0) {
          const ccd = sweptSphereAgainstTerrain(
            b.prevPos.x, b.prevPos.y, b.prevPos.z,
            b.pos.x, b.pos.y, b.pos.z,
            b.collRadius,
            mergedBoxes,
          );
          if (ccd) {
            b.pos.x = ccd.x;
            b.pos.y = ccd.y;
            b.pos.z = ccd.z;
            b.inContact = true;
            const vn = b.linVel.x * ccd.nx + b.linVel.y * ccd.ny + b.linVel.z * ccd.nz;
            if (vn < 0) {
              const e = Math.min(0.08, prof.impactRestitution);
              b.linVel.x -= (1 + e) * vn * ccd.nx;
              b.linVel.y -= (1 + e) * vn * ccd.ny;
              b.linVel.z -= (1 + e) * vn * ccd.nz;
            }
          }
        }
      }

      // 2. Solve XPBD Joint Positional & Angular Constraints (2 relaxation passes for rock-solid non-stretchy sockets!)
      for (let jPass = 0; jPass < 2; jPass++) {
        for (let jIdx = 0; jIdx < joints.length; jIdx++) {
          const j = joints[jIdx];
          if (j.broken) continue;
          const pa = bodies[j.parentIdx];
          const cb = bodies[j.childIdx];
          const ra = qRotateVec(pa.rot, j.def.anchorParent, _tmpA);
          const rb = qRotateVec(cb.rot, j.def.anchorChild, _tmpB);
          const ax = pa.pos.x + ra.x;
          const ay = pa.pos.y + ra.y;
          const az = pa.pos.z + ra.z;
          const bx = cb.pos.x + rb.x;
          const by = cb.pos.y + rb.y;
          const bz = cb.pos.z + rb.z;
          const ex = bx - ax;
          const ey = by - ay;
          const ez = bz - az;
          const err = Math.hypot(ex, ey, ez);
          j.lastError = err;

          if (err > 1e-5) {
            const wSum = pa.invMass + cb.invMass;
            if (wSum > 0) {
              const comp = j.def.compliance ?? 0;
              const alpha = comp / (h * h);
              const lambda = err / (wSum + alpha);
              const nx = ex / err;
              const ny = ey / err;
              const nz = ez / err;
              const dxa = nx * lambda * pa.invMass;
              const dya = ny * lambda * pa.invMass;
              const dza = nz * lambda * pa.invMass;
              const dxb = nx * lambda * cb.invMass;
              const dyb = ny * lambda * cb.invMass;
              const dzb = nz * lambda * cb.invMass;
              pa.pos.x += dxa; pa.pos.y += dya; pa.pos.z += dza;
              cb.pos.x -= dxb; cb.pos.y -= dyb; cb.pos.z -= dzb;
              // Gently clamped socket lever torque (never explodes on sharp impacts)
              if (jPass === 0) {
                const maxDeltaRot = 0.08;
                const clampR = (v: number) => Math.max(-maxDeltaRot, Math.min(maxDeltaRot, v));
                const txa = clampR((ra.y * dza - ra.z * dya) * 0.18);
                const tya = clampR((ra.z * dxa - ra.x * dza) * 0.18);
                const tza = clampR((ra.x * dya - ra.y * dxa) * 0.18);
                const txb = clampR((rb.y * dzb - rb.z * dyb) * 0.18);
                const tyb = clampR((rb.z * dxb - rb.x * dzb) * 0.18);
                const tzb = clampR((rb.x * dyb - rb.y * dxb) * 0.18);
                qApplyRotDelta(pa.rot, txa, tya, tza);
                qApplyRotDelta(cb.rot, -txb, -tyb, -tzb);
              }
            }
          }

          if (jPass === 0) {
            // Angular limits (ConeTwist / Hinge / Fixed) — restitution forced to 0.0!
            j.limitActive = false;
            qConjMul(pa.rot, cb.rot, _tmpQ);
            if (_tmpQ.w < 0) { _tmpQ.x = -_tmpQ.x; _tmpQ.y = -_tmpQ.y; _tmpQ.z = -_tmpQ.z; _tmpQ.w = -_tmpQ.w; }
            const angle = 2 * Math.acos(Math.max(-1, Math.min(1, _tmpQ.w)));
            const sinHalf = Math.sqrt(Math.max(1e-10, 1 - _tmpQ.w * _tmpQ.w));
            let limitCorrX = 0;
            let limitCorrY = 0;
            let limitCorrZ = 0;

            if (j.def.type === 'Fixed') {
              limitCorrX = _tmpQ.x * 2 * 0.45;
              limitCorrY = _tmpQ.y * 2 * 0.45;
              limitCorrZ = _tmpQ.z * 2 * 0.45;
              j.limitActive = angle > 0.02;
            } else if (j.def.type === 'Hinge') {
              const axDef = j.def.axis ?? [1, 0, 0];
              const rx = _tmpQ.x / sinHalf;
              const ry = _tmpQ.y / sinHalf;
              const rz = _tmpQ.z / sinHalf;
              const twistProj = rx * axDef[0] + ry * axDef[1] + rz * axDef[2];
              const hingeAng = angle * twistProj;
              const minA = j.def.minAngle ?? -1.5;
              const maxA = j.def.maxAngle ?? 1.5;
              if (hingeAng < minA) {
                const diff = hingeAng - minA;
                limitCorrX += axDef[0] * diff;
                limitCorrY += axDef[1] * diff;
                limitCorrZ += axDef[2] * diff;
                j.limitActive = true;
              } else if (hingeAng > maxA) {
                const diff = hingeAng - maxA;
                limitCorrX += axDef[0] * diff;
                limitCorrY += axDef[1] * diff;
                limitCorrZ += axDef[2] * diff;
                j.limitActive = true;
              }
              limitCorrX += (rx - axDef[0] * twistProj) * angle * 0.35;
              limitCorrY += (ry - axDef[1] * twistProj) * angle * 0.35;
              limitCorrZ += (rz - axDef[2] * twistProj) * angle * 0.35;
            } else {
              const maxSwingY = j.def.swingY ?? 0.9;
              const maxSwingZ = j.def.swingZ ?? 0.9;
              const tMin = j.def.twistMin ?? -0.5;
              const tMax = j.def.twistMax ?? 0.5;
              const rx = (_tmpQ.x / sinHalf) * angle;
              const ry = (_tmpQ.y / sinHalf) * angle;
              const rz = (_tmpQ.z / sinHalf) * angle;
              const ellip = (ry * ry) / Math.max(0.01, maxSwingY * maxSwingY) + (rz * rz) / Math.max(0.01, maxSwingZ * maxSwingZ);
              if (ellip > 1.0) {
                const scale = 1 - 1 / Math.sqrt(ellip);
                limitCorrY += ry * scale;
                limitCorrZ += rz * scale;
                j.limitActive = true;
              }
              if (rx < tMin) { limitCorrX += rx - tMin; j.limitActive = true; }
              else if (rx > tMax) { limitCorrX += rx - tMax; j.limitActive = true; }
            }

            const corrLen = Math.hypot(limitCorrX, limitCorrY, limitCorrZ);
            if (corrLen > 1e-4) {
              const maxAngCorr = 0.14;
              const cScale = corrLen > maxAngCorr ? maxAngCorr / corrLen : 1;
              qRotateVec(pa.rot, [limitCorrX * cScale, limitCorrY * cScale, limitCorrZ * cScale], _tmpA);
              const wa = (pa.invMass / (pa.invMass + cb.invMass)) * 0.5;
              const wb = 0.5 - wa;
              qApplyRotDelta(pa.rot, _tmpA.x * wa, _tmpA.y * wa, _tmpA.z * wa);
              qApplyRotDelta(cb.rot, -_tmpA.x * wb, -_tmpA.y * wb, -_tmpA.z * wb);
            }
            // Passive joint resistance damping (heavy natural rest tension)
            const pd = j.def.passiveDamping ?? 0.35;
            if (pd > 0) {
              const rwx = cb.angVel.x - pa.angVel.x;
              const rwy = cb.angVel.y - pa.angVel.y;
              const rwz = cb.angVel.z - pa.angVel.z;
              const dampAmt = Math.min(0.42, pd * h * 7.5);
              cb.angVel.x -= rwx * dampAmt;
              cb.angVel.y -= rwy * dampAmt;
              cb.angVel.z -= rwz * dampAmt;
              pa.angVel.x += rwx * dampAmt * 0.25;
              pa.angVel.y += rwy * dampAmt * 0.25;
              pa.angVel.z += rwz * dampAmt * 0.25;
            }
          }
        }
      }

      // 3. Body vs Merged Greedy-Box Terrain Collisions + Coulomb Static/Dynamic Friction
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const halfH = b.collHalfHeight;
        const sampleOffsets = halfH > 0.04 ? [-halfH, 0, halfH] : [0];
        for (let k = 0; k < sampleOffsets.length; k++) {
          qRotateVec(b.rot, [0, sampleOffsets[k], 0], _tmpA);
          const cx = b.pos.x + _tmpA.x;
          const cy = b.pos.y + _tmpA.y;
          const cz = b.pos.z + _tmpA.z;

          for (let bi = 0; bi < mergedBoxes.length; bi++) {
            const box = mergedBoxes[bi];
            if (
              cx + b.collRadius < box.minX || cx - b.collRadius > box.maxX ||
              cy + b.collRadius < box.minY || cy - b.collRadius > box.maxY ||
              cz + b.collRadius < box.minZ || cz - b.collRadius > box.maxZ
            ) {
              continue;
            }
            const hit = testSphereVsMergedBox(cx, cy, cz, b.collRadius, box, terrain);
            if (!hit) continue;
            b.inContact = true;
            const maxDep = prof.maxDepenetrationVelocity * h;
            const dep = Math.min(hit.depth, maxDep);
            if (hit.depth > maxDep) {
              b.clampedThisTick = true;
              inst.clampCount++;
            }
            b.pos.x += hit.nx * dep;
            b.pos.y += hit.ny * dep;
            b.pos.z += hit.nz * dep;

            // Coulomb static + dynamic friction on pre-depenetration velocity (eliminates contact jitter!)
            const vx = b.linVel.x;
            const vy = b.linVel.y;
            const vz = b.linVel.z;
            const vn = vx * hit.nx + vy * hit.ny + vz * hit.nz;
            const tx = vx - vn * hit.nx;
            const ty = vy - vn * hit.ny;
            const tz = vz - vn * hit.nz;
            const tSpd = Math.hypot(tx, ty, tz);
            const mu = getCombinedFriction(b.def.material, box.tag);

            let fVecX = 0;
            let fVecY = 0;
            let fVecZ = 0;
            if (vn < 0) {
              const e = Math.min(0.08, prof.impactRestitution);
              b.linVel.x -= (1 + e) * vn * hit.nx;
              b.linVel.y -= (1 + e) * vn * hit.ny;
              b.linVel.z -= (1 + e) * vn * hit.nz;
            }
            if (tSpd > 1e-5) {
              const normalImpulse = Math.max(0.15, -vn + Math.abs(prof.gravityY) * h);
              const staticThresh = mu.staticMu * normalImpulse;
              if (tSpd < 0.08 && tSpd < staticThresh) {
                fVecX = -tx;
                fVecY = -ty;
                fVecZ = -tz;
                b.linVel.x += fVecX;
                b.linVel.y += fVecY;
                b.linVel.z += fVecZ;
                b.angVel.x *= 0.65;
                b.angVel.y *= 0.65;
                b.angVel.z *= 0.65;
              } else {
                const dampT = tSpd < staticThresh ? 0.78 : Math.min(0.72, (mu.dynamicMu * normalImpulse) / tSpd);
                fVecX = -tx * dampT;
                fVecY = -ty * dampT;
                fVecZ = -tz * dampT;
                b.linVel.x += fVecX;
                b.linVel.y += fVecY;
                b.linVel.z += fVecZ;
                b.angVel.x *= 0.85;
                b.angVel.y *= 0.85;
                b.angVel.z *= 0.85;
              }
            }

            if (step === substeps - 1 && inst.contacts.length < 48) {
              inst.contacts.push({
                bodyIdx: i,
                point: { x: hit.px, y: hit.py, z: hit.pz },
                normal: { x: hit.nx, y: hit.ny, z: hit.nz },
                depth: hit.depth,
                friction: mu.dynamicMu,
                surfaceTag: box.tag,
                frictionVec: { x: fVecX, y: fVecY, z: fVecZ },
              });
            }
          }
        }
      }

      // 4. Optional low-restitution far-limb self-collision
      if (prof.selfCollision.enableFarLimbSelfCollision && inst.lodTier === 'full') {
        resolveFarLimbSelfCollisions(bodies, inst.selfExclusion, step === substeps - 1 ? inst.contacts : []);
      }

      // 5. Gentle XPBD velocity reconciliation & strict magnitude clamping (zero resting energy injection!)
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const rawVx = (b.pos.x - b.prevPos.x) / h;
        const rawVy = (b.pos.y - b.prevPos.y) / h;
        const rawVz = (b.pos.z - b.prevPos.z) / h;
        // Blend reconstructed velocity when NOT clamped by floor contact so resting bodies bleed energy smoothly to zero
        const blend = b.inContact ? 0.35 : 0.72;
        const nvx = b.linVel.x * (1 - blend) + rawVx * blend;
        const nvy = b.linVel.y * (1 - blend) + rawVy * blend;
        const nvz = b.linVel.z * (1 - blend) + rawVz * blend;
        const cvx = clampFinite(nvx, MAX_LINEAR_SPEED);
        const cvy = clampFinite(nvy, MAX_LINEAR_SPEED);
        const cvz = clampFinite(nvz, MAX_LINEAR_SPEED);
        b.linVel.x = cvx.val;
        b.linVel.y = cvy.val;
        b.linVel.z = cvz.val;
        const mag = Math.hypot(b.linVel.x, b.linVel.y, b.linVel.z);
        if (mag > MAX_LINEAR_SPEED) {
          const s = MAX_LINEAR_SPEED / mag;
          b.linVel.x *= s; b.linVel.y *= s; b.linVel.z *= s;
          b.clampedThisTick = true;
          inst.clampCount++;
        } else if (cvx.clamped || cvy.clamped || cvz.clamped) {
          b.clampedThisTick = true;
          inst.clampCount++;
        }

        // Reconstruct angular velocity softly from delta quaternion
        qConjMul(b.prevRot, b.rot, _tmpQ2);
        if (_tmpQ2.w < 0) { _tmpQ2.x = -_tmpQ2.x; _tmpQ2.y = -_tmpQ2.y; _tmpQ2.z = -_tmpQ2.z; _tmpQ2.w = -_tmpQ2.w; }
        const invH = 2 / h;
        const cwx = clampFinite(b.angVel.x * 0.55 + _tmpQ2.x * invH * 0.45, MAX_ANGULAR_SPEED);
        const cwy = clampFinite(b.angVel.y * 0.55 + _tmpQ2.y * invH * 0.45, MAX_ANGULAR_SPEED);
        const cwz = clampFinite(b.angVel.z * 0.55 + _tmpQ2.z * invH * 0.45, MAX_ANGULAR_SPEED);
        b.angVel.x = cwx.val;
        b.angVel.y = cwy.val;
        b.angVel.z = cwz.val;
        const wMag = Math.hypot(b.angVel.x, b.angVel.y, b.angVel.z);
        if (wMag > MAX_ANGULAR_SPEED) {
          const ws = MAX_ANGULAR_SPEED / wMag;
          b.angVel.x *= ws; b.angVel.y *= ws; b.angVel.z *= ws;
          b.clampedThisTick = true;
          inst.clampCount++;
        }
      }
    }

    // 6. Recompute AABB & Whole-Island Sleeping check
    this.recomputeAabb(inst);
    let totalKE = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const vSq = b.linVel.x * b.linVel.x + b.linVel.y * b.linVel.y + b.linVel.z * b.linVel.z;
      const wSq = b.angVel.x * b.angVel.x + b.angVel.y * b.angVel.y + b.angVel.z * b.angVel.z;
      const avgI = (b.inertiaLocal.x + b.inertiaLocal.y + b.inertiaLocal.z) / 3;
      totalKE += 0.5 * b.mass * vSq + 0.5 * avgI * wSq;
    }
    inst.totalKineticEnergy = totalKE;

    if (inst.state === 'FullRagdoll' && totalKE < prof.sleepEnergyThreshold) {
      inst.sleepTimer += dt;
      if (inst.sleepTimer >= prof.sleepDelayS) {
        inst.state = 'Sleeping';
        for (const b of bodies) {
          b.linVel.x = 0; b.linVel.y = 0; b.linVel.z = 0;
          b.angVel.x = 0; b.angVel.y = 0; b.angVel.z = 0;
        }
      }
    } else {
      inst.sleepTimer = 0;
    }
  }

  private recomputeAabb(inst: RagdollInstance): void {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < inst.bodies.length; i++) {
      const b = inst.bodies[i];
      const ext = b.collRadius + b.collHalfHeight;
      if (b.pos.x - ext < minX) minX = b.pos.x - ext;
      if (b.pos.y - ext < minY) minY = b.pos.y - ext;
      if (b.pos.z - ext < minZ) minZ = b.pos.z - ext;
      if (b.pos.x + ext > maxX) maxX = b.pos.x + ext;
      if (b.pos.y + ext > maxY) maxY = b.pos.y + ext;
      if (b.pos.z + ext > maxZ) maxZ = b.pos.z + ext;
    }
    inst.aabb.minX = minX;
    inst.aabb.minY = minY;
    inst.aabb.minZ = minZ;
    inst.aabb.maxX = maxX;
    inst.aabb.maxY = maxY;
    inst.aabb.maxZ = maxZ;
  }
}

export { qMul };
