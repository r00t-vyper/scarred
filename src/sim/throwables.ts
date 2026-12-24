/**
 * Pure, unit-testable throwable explosives system (Dynamite Sticks & M67 Frag Grenades).
 *
 * - Dynamite: heavy terrain/block-breaching mining explosive (blows craters underground & above ground,
 *   breaks ore veins, rock, wood, walls & doors while preserving bedrock/vault steel).
 * - Frag Grenade: high-lethality anti-personnel shrapnel explosive (wide blast radius + 14 shrapnel
 *   rays + light surface destruction without ruining terrain).
 */

export type ThrowableKind = 'dynamite' | 'frag_grenade';

export interface ThrowableSpec {
  id: ThrowableKind;
  name: string;
  shortCode: string;
  fuseSec: number;
  windupSec: number;
  throwSpeedMs: number;
  upwardBoostMs: number;
  gravityMs2: number;
  restitution: number;
  friction: number;
  /** Voxel radius for block destruction (dynamite destroys ground/terrain; grenade preserves ground). */
  blockBlastRadiusVoxels: number;
  /** Whether block destruction carves into ground/terrain blocks beneath the blast center. */
  destroysTerrain: boolean;
  /** Entity radial blast damage radius in meters. */
  entityBlastRadiusM: number;
  /** Peak direct energy/damage multiplier at blast epicenter. */
  peakNpcDamage: number;
  peakPlayerDamage: number;
  shrapnelCount: number;
  loudnessDb: number;
  weightKg: number;
  maxStack: number;
  summary: string;
  lootSummary: string;
}

export const THROWABLE_SPECS: Record<ThrowableKind, ThrowableSpec> = {
  dynamite: {
    id: 'dynamite',
    name: 'Dynamite Stick Bundle',
    shortCode: 'DYN',
    fuseSec: 3.0,
    windupSec: 0.42,
    throwSpeedMs: 14.2,
    upwardBoostMs: 3.4,
    gravityMs2: 19.5,
    restitution: 0.28,
    friction: 0.72,
    blockBlastRadiusVoxels: 6,
    destroysTerrain: true,
    entityBlastRadiusM: 8.6,
    peakNpcDamage: 185,
    peakPlayerDamage: 88,
    shrapnelCount: 6,
    loudnessDb: 148,
    weightKg: 0.48,
    maxStack: 8,
    summary: 'Heavy mining dynamite bundle. Actually carves real blast craters through cave rock, ore veins, terrain & walls.',
    lootSummary: 'Found in mine drifts, cave stashes, supply crates & raider caches.',
  },
  frag_grenade: {
    id: 'frag_grenade',
    name: 'M67 Frag Grenade',
    shortCode: 'FRG',
    fuseSec: 2.8,
    windupSec: 0.36,
    throwSpeedMs: 17.5,
    upwardBoostMs: 4.1,
    gravityMs2: 20.5,
    restitution: 0.48,
    friction: 0.78,
    blockBlastRadiusVoxels: 2,
    destroysTerrain: false,
    entityBlastRadiusM: 9.2,
    peakNpcDamage: 210,
    peakPlayerDamage: 92,
    shrapnelCount: 14,
    loudnessDb: 142,
    weightKg: 0.40,
    maxStack: 6,
    summary: 'Military fragmentation hand grenade. Pull pin, throw on arc — devastating shrapnel blast with minimal cratering.',
    lootSummary: 'Rare find in military crates, vault lockers, airdrops & gun shop cases.',
  },
};

export interface ActiveThrowable {
  id: number;
  kind: ThrowableKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  spinX: number;
  spinZ: number;
  fuseRemaining: number;
  maxFuse: number;
  resting: boolean;
  bounceCount: number;
  owner: 'player' | 'remote' | 'raider';
}

export interface ThrowableStepResult {
  detonated: boolean;
  bounced: boolean;
  bounceSpeed: number;
}

export function resolveThrowableKindFromItem(item: {
  effectKind?: string | null;
  code?: string | null;
  name?: string | null;
  expansionItemId?: string | null;
} | null | undefined): ThrowableKind | null {
  if (!item) return null;
  const hay = `${item.effectKind ?? ''} ${item.code ?? ''} ${item.expansionItemId ?? ''} ${item.name ?? ''}`.toLowerCase();
  if (hay.includes('dynamite') || hay.includes('tnt')) return 'dynamite';
  if (hay.includes('frag_grenade') || hay.includes('grenade') || hay.includes('m67')) return 'frag_grenade';
  return null;
}

export function createActiveThrowable(
  id: number,
  kind: ThrowableKind,
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  owner: ActiveThrowable['owner'] = 'player',
  powerMult = 1.0,
): ActiveThrowable {
  const spec = THROWABLE_SPECS[kind];
  const len = Math.max(0.001, Math.hypot(dirX, dirY, dirZ));
  const nx = dirX / len;
  const ny = dirY / len;
  const nz = dirZ / len;
  const clampedPower = Math.max(0.45, Math.min(1.25, powerMult));
  return {
    id,
    kind,
    x: originX,
    y: originY,
    z: originZ,
    vx: nx * spec.throwSpeedMs * clampedPower,
    vy: ny * spec.throwSpeedMs * clampedPower + spec.upwardBoostMs * Math.max(0.6, clampedPower),
    vz: nz * spec.throwSpeedMs * clampedPower,
    rx: 0,
    ry: Math.atan2(nx, nz),
    rz: 0,
    spinX: kind === 'dynamite' ? 7.4 : 11.2,
    spinZ: kind === 'dynamite' ? 2.6 : 4.2,
    fuseRemaining: spec.fuseSec,
    maxFuse: spec.fuseSec,
    resting: false,
    bounceCount: 0,
    owner,
  };
}

/**
 * Advances one active thrown explosive by `dt` seconds with swept voxel collision & bounce.
 */
export function stepActiveThrowable(
  t: ActiveThrowable,
  dt: number,
  isSolidWorld: (wx: number, wy: number, wz: number) => boolean,
): ThrowableStepResult {
  const spec = THROWABLE_SPECS[t.kind];
  t.fuseRemaining -= dt;
  if (t.fuseRemaining <= 0) {
    return { detonated: true, bounced: false, bounceSpeed: 0 };
  }
  if (t.resting) {
    return { detonated: false, bounced: false, bounceSpeed: 0 };
  }

  let bounced = false;
  let bounceSpeed = 0;
  const subSteps = 3;
  const subDt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    t.vy -= spec.gravityMs2 * subDt;
    const speedBefore = Math.hypot(t.vx, t.vy, t.vz);

    const nx = t.x + t.vx * subDt;
    if (isSolidWorld(nx, t.y, t.z)) {
      t.vx = -t.vx * spec.restitution;
      t.vz *= spec.friction;
      bounced = true;
      bounceSpeed = Math.max(bounceSpeed, speedBefore);
    } else {
      t.x = nx;
    }

    const nz = t.z + t.vz * subDt;
    if (isSolidWorld(t.x, t.y, nz)) {
      t.vz = -t.vz * spec.restitution;
      t.vx *= spec.friction;
      bounced = true;
      bounceSpeed = Math.max(bounceSpeed, speedBefore);
    } else {
      t.z = nz;
    }

    const ny = t.y + t.vy * subDt;
    if (isSolidWorld(t.x, ny - 0.08, t.z)) {
      if (t.vy < 0) {
        if (Math.abs(t.vy) < 1.35 && Math.hypot(t.vx, t.vz) < 0.85) {
          t.vy = 0;
          t.vx = 0;
          t.vz = 0;
          t.spinX = 0;
          t.spinZ = 0;
          t.resting = true;
          break;
        }
        bounced = true;
        bounceSpeed = Math.max(bounceSpeed, Math.abs(t.vy));
        t.vy = -t.vy * spec.restitution;
        t.vx *= spec.friction;
        t.vz *= spec.friction;
        t.spinX *= 0.65;
        t.spinZ *= 0.65;
      } else {
        t.vy = -t.vy * spec.restitution * 0.7;
      }
    } else {
      t.y = ny;
    }
  }

  if (bounced) t.bounceCount++;
  if (!t.resting) {
    t.rx += t.spinX * dt;
    t.rz += t.spinZ * dt;
  }
  return { detonated: false, bounced, bounceSpeed };
}

export function computeBlastDamageFalloff(
  distanceM: number,
  radiusM: number,
  peakDamage: number,
): number {
  if (distanceM >= radiusM || radiusM <= 0) return 0;
  const f = 1 - distanceM / radiusM;
  return Math.round(peakDamage * Math.pow(f, 1.35));
}

export interface TrajectoryPoint {
  x: number;
  y: number;
  z: number;
}

export interface ThrowableTrajectoryResult {
  points: TrajectoryPoint[];
  hitPoint: TrajectoryPoint;
  landed: boolean;
  flightSec: number;
  /** True if fuse detonates mid-air before hitting ground/wall. */
  airburst: boolean;
}

/**
 * Predicts the exact parabolic launch trajectory (and first impact / airburst point)
 * using the same gravity, throw speed, upward boost & swept voxel collision as active throwables.
 */
export function computeThrowableTrajectory(
  kind: ThrowableKind,
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  powerMult: number,
  isSolidWorld: (wx: number, wy: number, wz: number) => boolean,
  maxSteps = 44,
  stepDt = 0.055,
): ThrowableTrajectoryResult {
  const sim = createActiveThrowable(0, kind, originX, originY, originZ, dirX, dirY, dirZ, 'player', powerMult);
  const points: TrajectoryPoint[] = [{ x: originX, y: originY, z: originZ }];
  let landed = false;
  let airburst = false;
  let flightSec = 0;

  for (let i = 0; i < maxSteps; i++) {
    const prevX = sim.x;
    const prevY = sim.y;
    const prevZ = sim.z;
    const res = stepActiveThrowable(sim, stepDt, isSolidWorld);
    flightSec += stepDt;
    if (res.detonated) {
      airburst = true;
      points.push({ x: sim.x, y: sim.y, z: sim.z });
      break;
    }
    if (res.bounced || sim.resting) {
      landed = true;
      points.push({
        x: (prevX + sim.x) * 0.5,
        y: Math.max(sim.y, prevY * 0.5 + sim.y * 0.5),
        z: (prevZ + sim.z) * 0.5,
      });
      break;
    }
    points.push({ x: sim.x, y: sim.y, z: sim.z });
  }

  const last = points[points.length - 1] ?? { x: originX, y: originY, z: originZ };
  return {
    points,
    hitPoint: last,
    landed,
    flightSec,
    airburst,
  };
}

