/**
 * Shared weighty ragdoll physics & upright ground-snapped contact shadow helper.
 * Used across infected, raiders, and frontier NPCs for consistent tumbling,
 * ground collision, permanent sleep/settlement, and slope-safe shadow planes.
 */
import * as THREE from 'three';

export interface HumanoidRagdollState {
  settled: boolean;
  settleTime: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
  vrx: number;
  vrz: number;
  dirSign: number;
  fallBack: number;
  splayL: number;
  splayR: number;
  kneeL: number;
  kneeR: number;
  elbowL: number;
  elbowR: number;
  headYaw: number;
  headPitch: number;
  yawOffset: number;
}

export function createHumanoidRagdoll(
  id: number,
  yaw: number,
  impulseX = 0,
  impulseZ = 0,
  zone: 'head' | 'torso' | 'limb' = 'torso',
  alreadyLongDead = false,
): HumanoidRagdollState {
  const h = ((id * 2654435761) >>> 0) / 4294967296;
  const h2 = (((id + 17) * 2246822519) >>> 0) / 4294967296;
  const dirSign = h > 0.5 ? 1 : -1;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const localImpX = impulseX * cosY - impulseZ * sinY;
  const localImpZ = impulseX * sinY + impulseZ * cosY;
  const hasImp = Math.hypot(localImpX, localImpZ) > 0.05;
  const fallBack = hasImp
    ? localImpZ >= 0 ? 1 : -1
    : zone === 'head' ? -1 : h2 > 0.42 ? -1 : 1;
  const pushScale = zone === 'head' ? 1.25 : zone === 'limb' ? 0.85 : 1.05;
  const startVx = hasImp ? Math.max(-2.2, Math.min(2.2, localImpX * 0.58)) : dirSign * (0.2 + h * 0.3);
  const startVz = hasImp ? Math.max(-2.4, Math.min(2.4, localImpZ * 0.65)) : fallBack * (0.25 + h2 * 0.32);

  return {
    settled: alreadyLongDead,
    settleTime: alreadyLongDead ? 1 : 0,
    x: alreadyLongDead ? startVx * 0.14 : 0,
    y: alreadyLongDead ? 0.13 : 0,
    z: alreadyLongDead ? startVz * 0.12 : 0,
    vx: alreadyLongDead ? 0 : startVx * pushScale,
    vy: alreadyLongDead ? 0 : (zone === 'head' ? 1.35 : 0.9) + h * 0.35,
    vz: alreadyLongDead ? 0 : startVz * pushScale,
    rx: alreadyLongDead ? fallBack * (Math.PI * 0.5 - 0.09) : 0,
    rz: alreadyLongDead ? dirSign * (0.14 + h * 0.22) : 0,
    vrx: alreadyLongDead ? 0 : fallBack * (3.8 + h2 * 2.0) * pushScale,
    vrz: alreadyLongDead ? 0 : dirSign * (0.55 + h * 0.75),
    dirSign,
    fallBack,
    splayL: 0.42 + h * 0.46,
    splayR: 0.36 + h2 * 0.5,
    kneeL: 0.2 + (id % 3) * 0.26,
    kneeR: 0.14 + ((id + 1) % 3) * 0.24,
    elbowL: -0.42 - h * 0.52,
    elbowR: -0.34 - h2 * 0.52,
    headYaw: dirSign * (0.24 + h * 0.46),
    headPitch: fallBack * -0.22,
    yawOffset: dirSign * (h2 - 0.5) * 0.24,
  };
}

/**
 * Integrates one weighty ragdoll step with ground collision, single damped thud bounce,
 * heavy terrain drag, and permanent settlement once flat & still.
 */
export function stepHumanoidRagdoll(
  rg: HumanoidRagdollState,
  dt: number,
  localFloorOffsetY = 0,
): { poseE: number; passedFlat: boolean } {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  rg.vy -= 15.2 * clampedDt;
  rg.x += rg.vx * clampedDt;
  rg.y += rg.vy * clampedDt;
  rg.z += rg.vz * clampedDt;

  rg.vrx += rg.fallBack * 13.8 * clampedDt;
  rg.rx += rg.vrx * clampedDt;
  rg.rz += rg.vrz * clampedDt;

  const targetRx = rg.fallBack * (Math.PI * 0.5 - 0.09);
  const passedFlat = rg.fallBack > 0 ? rg.rx >= targetRx : rg.rx <= targetRx;
  if (passedFlat) {
    rg.rx = targetRx;
    if (Math.abs(rg.vrx) > 1.35) {
      rg.vrx *= -0.15;
      rg.vy = Math.max(rg.vy, 0.32);
    } else {
      rg.vrx = 0;
    }
  }
  const maxRz = 0.34;
  if (Math.abs(rg.rz) > maxRz) {
    rg.rz = Math.sign(rg.rz) * maxRz;
    rg.vrz *= -0.18;
  }

  const flatFrac = Math.min(1, Math.abs(rg.rx) / (Math.PI * 0.5));
  const floorY = localFloorOffsetY + 0.13 * flatFrac;
  if (rg.y <= floorY) {
    rg.y = floorY;
    if (Math.abs(rg.vy) > 1.45) {
      rg.vy = Math.abs(rg.vy) * 0.18;
    } else {
      rg.vy = 0;
    }
    const drag = Math.exp(-9.8 * clampedDt);
    rg.vx *= drag;
    rg.vz *= drag;
    rg.vrz *= drag;
  } else {
    const airDrag = Math.exp(-1.6 * clampedDt);
    rg.vx *= airDrag;
    rg.vz *= airDrag;
  }

  const speedSq = rg.vx * rg.vx + rg.vy * rg.vy + rg.vz * rg.vz;
  if (passedFlat && rg.y <= floorY + 0.015 && speedSq < 0.015 && Math.abs(rg.vrx) < 0.08 && Math.abs(rg.vrz) < 0.08) {
    rg.settleTime += clampedDt;
    if (rg.settleTime >= 0.2) {
      rg.settled = true;
      rg.vx = 0; rg.vy = 0; rg.vz = 0;
      rg.vrx = 0; rg.vrz = 0;
    }
  } else {
    rg.settleTime = 0;
  }

  const poseE = flatFrac * flatFrac * (3 - 2 * flatFrac);
  return { poseE, passedFlat };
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
