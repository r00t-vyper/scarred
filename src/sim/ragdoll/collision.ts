/**
 * Collision geometry, analytical inertia tensors, mass-ratio clamping,
 * merged greedy-box voxel terrain colliders, smooth contact-normal filtering,
 * swept CCD casts, local SDF pop-out queries, and self-collision exclusion matrices.
 */

import type {
  FrictionPair,
  RagdollBodyDef,
  RagdollBodyState,
  RagdollContactInfo,
  RagdollJointDef,
  RagdollProxyDef,
  SelfCollisionConfig,
  SurfaceMaterialTag,
  Vec3,
  VoxelTerrainQuery,
} from './types';

export interface MergedBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  tag: SurfaceMaterialTag;
}

const SURFACE_FRICTION_BASE: Record<SurfaceMaterialTag, FrictionPair> = {
  stone: { staticMu: 0.78, dynamicMu: 0.62 },
  wood: { staticMu: 0.72, dynamicMu: 0.56 },
  grass: { staticMu: 0.74, dynamicMu: 0.58 },
  dirt: { staticMu: 0.68, dynamicMu: 0.54 },
  sand: { staticMu: 0.64, dynamicMu: 0.52 },
  mud: { staticMu: 0.58, dynamicMu: 0.48 },
  ice: { staticMu: 0.14, dynamicMu: 0.08 },
  wet_metal: { staticMu: 0.24, dynamicMu: 0.16 },
  flesh: { staticMu: 0.66, dynamicMu: 0.50 },
  chitin: { staticMu: 0.54, dynamicMu: 0.40 },
  armor: { staticMu: 0.46, dynamicMu: 0.34 },
};

export function getCombinedFriction(a: SurfaceMaterialTag, b: SurfaceMaterialTag): FrictionPair {
  const fa = SURFACE_FRICTION_BASE[a] ?? SURFACE_FRICTION_BASE.stone;
  const fb = SURFACE_FRICTION_BASE[b] ?? SURFACE_FRICTION_BASE.stone;
  return {
    staticMu: Math.sqrt(fa.staticMu * fb.staticMu),
    dynamicMu: Math.sqrt(fa.dynamicMu * fb.dynamicMu),
  };
}

/**
 * Computes exact analytical mass (if density used) and principal inertia tensor
 * for a solid Capsule, RoundedBox, or Sphere proxy. Never returns unit inertia.
 */
export function computeAnalyticalInertia(
  proxy: RagdollProxyDef,
  massKg?: number,
  density = 980,
): { mass: number; inertiaLocal: Vec3 } {
  if (proxy.shape === 'sphere') {
    const r = Math.max(0.02, proxy.radius);
    const vol = (4 / 3) * Math.PI * r * r * r;
    const m = Math.max(0.05, massKg ?? vol * density);
    const I = 0.4 * m * r * r;
    return { mass: m, inertiaLocal: { x: I, y: I, z: I } };
  }
  if (proxy.shape === 'rounded_box') {
    const [hx, hy, hz] = proxy.halfExtents ?? [0.15, 0.15, 0.15];
    const r = Math.max(0, proxy.radius);
    const sx = Math.max(0.04, (hx + r) * 2);
    const sy = Math.max(0.04, (hy + r) * 2);
    const sz = Math.max(0.04, (hz + r) * 2);
    const vol = sx * sy * sz;
    const m = Math.max(0.05, massKg ?? vol * density);
    return {
      mass: m,
      inertiaLocal: {
        x: Math.max(1e-4, (m / 12) * (sy * sy + sz * sz)),
        y: Math.max(1e-4, (m / 12) * (sx * sx + sz * sz)),
        z: Math.max(1e-4, (m / 12) * (sx * sx + sy * sy)),
      },
    };
  }
  // Capsule aligned along local Y axis (cylinder + 2 hemispheres)
  const r = Math.max(0.02, proxy.radius);
  const h = Math.max(0.02, (proxy.halfHeight ?? 0.15) * 2);
  const vCyl = Math.PI * r * r * h;
  const vSph = (4 / 3) * Math.PI * r * r * r;
  const vTot = vCyl + vSph;
  const m = Math.max(0.05, massKg ?? vTot * density);
  const mCyl = m * (vCyl / vTot);
  const mSph = m * (vSph / vTot);
  // Axial (Y) and transverse (X, Z) analytical inertia
  const iY = mCyl * (0.5 * r * r) + mSph * (0.4 * r * r);
  const iXZ =
    mCyl * ((h * h) / 12 + (r * r) / 4) +
    mSph * (0.4 * r * r + (0.5 * h) * (0.5 * h) + (3 / 8) * h * r);
  return {
    mass: m,
    inertiaLocal: {
      x: Math.max(1e-4, iXZ),
      y: Math.max(1e-4, iY),
      z: Math.max(1e-4, iXZ),
    },
  };
}

/**
 * Clamps adjacent connected body mass ratios to <= maxRatio (default 1:5)
 * so heavy torsos/armor never destabilize thinner hands, feet, necks, wings, or tails.
 */
export function clampAdjacentMassRatios(
  bodies: RagdollBodyState[],
  joints: readonly RagdollJointDef[],
  maxRatio = 5.0,
): void {
  const nameToIdx = new Map<string, number>();
  for (const b of bodies) nameToIdx.set(b.name, b.index);
  const safeMax = Math.max(1.5, maxRatio);

  // Run 3 relaxation passes across the tree so ratios converge smoothly
  for (let pass = 0; pass < 3; pass++) {
    for (const j of joints) {
      const pIdx = nameToIdx.get(j.parent);
      const cIdx = nameToIdx.get(j.child);
      if (pIdx === undefined || cIdx === undefined) continue;
      const pb = bodies[pIdx];
      const cb = bodies[cIdx];
      if (pb.mass > cb.mass * safeMax) {
        const nextChildMass = pb.mass / safeMax;
        const scale = nextChildMass / cb.mass;
        cb.mass = nextChildMass;
        cb.invMass = 1 / cb.mass;
        cb.inertiaLocal.x *= scale;
        cb.inertiaLocal.y *= scale;
        cb.inertiaLocal.z *= scale;
        cb.invInertiaLocal.x = 1 / cb.inertiaLocal.x;
        cb.invInertiaLocal.y = 1 / cb.inertiaLocal.y;
        cb.invInertiaLocal.z = 1 / cb.inertiaLocal.z;
      } else if (cb.mass > pb.mass * safeMax) {
        const nextChildMass = pb.mass * safeMax;
        const scale = nextChildMass / cb.mass;
        cb.mass = nextChildMass;
        cb.invMass = 1 / cb.mass;
        cb.inertiaLocal.x *= scale;
        cb.inertiaLocal.y *= scale;
        cb.inertiaLocal.z *= scale;
        cb.invInertiaLocal.x = 1 / cb.inertiaLocal.x;
        cb.invInertiaLocal.y = 1 / cb.inertiaLocal.y;
        cb.invInertiaLocal.z = 1 / cb.inertiaLocal.z;
      }
    }
  }
}

/**
 * Generates an explicit symmetric self-collision exclusion matrix:
 * disables collisions between all body pairs within `hopDistance` joint hops
 * plus any explicitly excluded pairs.
 */
export function buildSelfCollisionMatrix(
  bodies: readonly RagdollBodyDef[],
  joints: readonly RagdollJointDef[],
  config: SelfCollisionConfig,
): Uint8Array {
  const n = bodies.length;
  const mat = new Uint8Array(n * n);
  const nameToIdx = new Map<string, number>();
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    nameToIdx.set(bodies[i].name, i);
    mat[i * n + i] = 1; // Always exclude self
  }
  for (const j of joints) {
    const a = nameToIdx.get(j.parent);
    const b = nameToIdx.get(j.child);
    if (a !== undefined && b !== undefined) {
      adj[a].push(b);
      adj[b].push(a);
    }
  }
  // BFS up to hopDistance from each node
  const maxHops = Math.max(1, config.hopDistance);
  for (let src = 0; src < n; src++) {
    const dist = new Int16Array(n).fill(-1);
    const q: number[] = [src];
    dist[src] = 0;
    while (q.length > 0) {
      const u = q.shift()!;
      if (dist[u] >= maxHops) continue;
      for (const v of adj[u]) {
        if (dist[v] === -1) {
          dist[v] = dist[u] + 1;
          mat[src * n + v] = 1;
          mat[v * n + src] = 1;
          q.push(v);
        }
      }
    }
  }
  if (config.excludePairs) {
    for (const [aName, bName] of config.excludePairs) {
      const a = nameToIdx.get(aName);
      const b = nameToIdx.get(bName);
      if (a !== undefined && b !== undefined) {
        mat[a * n + b] = 1;
        mat[b * n + a] = 1;
      }
    }
  }
  return mat;
}

/**
 * Builds merged greedy-box terrain colliders around a local voxel window so bodies
 * glide smoothly across flat/stepped voxel faces with zero phantom internal edge snagging.
 */
export function buildMergedVoxelColliders(
  terrain: VoxelTerrainQuery,
  minVx: number,
  minVy: number,
  minVz: number,
  maxVx: number,
  maxVy: number,
  maxVz: number,
): MergedBox[] {
  const s = terrain.voxelScale;
  const sx = Math.max(0, maxVx - minVx + 1);
  const sy = Math.max(0, maxVy - minVy + 1);
  const sz = Math.max(0, maxVz - minVz + 1);
  const total = sx * sy * sz;
  if (total === 0 || total > 16384) return [];

  const visited = new Uint8Array(total);
  const solid = new Uint8Array(total);
  const idx = (x: number, y: number, z: number) => (y * sz + z) * sx + x;

  for (let y = 0; y < sy; y++) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        if (terrain.isSolidVoxel(minVx + x, minVy + y, minVz + z)) {
          solid[idx(x, y, z)] = 1;
        }
      }
    }
  }

  const boxes: MergedBox[] = [];
  for (let y = 0; y < sy; y++) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        const i0 = idx(x, y, z);
        if (!solid[i0] || visited[i0]) continue;
        const tag = terrain.getSurfaceTag
          ? terrain.getSurfaceTag(minVx + x, minVy + y, minVz + z)
          : 'stone';

        // Greedy expand along X
        let wx = 1;
        while (x + wx < sx) {
          const ii = idx(x + wx, y, z);
          if (!solid[ii] || visited[ii]) break;
          if (terrain.getSurfaceTag && terrain.getSurfaceTag(minVx + x + wx, minVy + y, minVz + z) !== tag) break;
          wx++;
        }
        // Greedy expand along Z
        let wz = 1;
        outerZ: while (z + wz < sz) {
          for (let dx = 0; dx < wx; dx++) {
            const ii = idx(x + dx, y, z + wz);
            if (!solid[ii] || visited[ii]) break outerZ;
            if (terrain.getSurfaceTag && terrain.getSurfaceTag(minVx + x + dx, minVy + y, minVz + z + wz) !== tag) break outerZ;
          }
          wz++;
        }
        // Greedy expand along Y
        let wy = 1;
        outerY: while (y + wy < sy) {
          for (let dz = 0; dz < wz; dz++) {
            for (let dx = 0; dx < wx; dx++) {
              const ii = idx(x + dx, y + wy, z + dz);
              if (!solid[ii] || visited[ii]) break outerY;
              if (terrain.getSurfaceTag && terrain.getSurfaceTag(minVx + x + dx, minVy + y + wy, minVz + z + dz) !== tag) break outerY;
            }
          }
          wy++;
        }

        for (let dy = 0; dy < wy; dy++) {
          for (let dz = 0; dz < wz; dz++) {
            for (let dx = 0; dx < wx; dx++) {
              visited[idx(x + dx, y + dy, z + dz)] = 1;
            }
          }
        }

        boxes.push({
          minX: (minVx + x) * s,
          minY: (minVy + y) * s,
          minZ: (minVz + z) * s,
          maxX: (minVx + x + wx) * s,
          maxY: (minVy + y + wy) * s,
          maxZ: (minVz + z + wz) * s,
          tag,
        });
      }
    }
  }
  return boxes;
}

/**
 * Closest point on an AABB to a sphere center, with smooth internal-edge normal filtering
 * that discards horizontal phantom seams when rolling across flat top faces.
 */
export function testSphereVsMergedBox(
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  box: MergedBox,
  terrain?: VoxelTerrainQuery,
): { hit: boolean; nx: number; ny: number; nz: number; depth: number; px: number; py: number; pz: number } | null {
  const qx = Math.max(box.minX, Math.min(box.maxX, cx));
  const qy = Math.max(box.minY, Math.min(box.maxY, cy));
  const qz = Math.max(box.minZ, Math.min(box.maxZ, cz));
  let dx = cx - qx;
  let dy = cy - qy;
  let dz = cz - qz;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq >= radius * radius) return null;

  let nx = 0;
  let ny = 1;
  let nz = 0;
  let depth = 0;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
    nz = dz / dist;
    depth = radius - dist;
    // Smooth internal-edge filter: if contacting a top voxel rim whose neighbor is also solid at the same level, snap normal straight up!
    if (terrain && ny > 0.25 && ny < 0.96 && Math.abs(qy - box.maxY) < 0.02) {
      const s = terrain.voxelScale;
      const topVy = Math.floor((box.maxY - s * 0.5) / s);
      const sideVx = Math.floor((qx + Math.sign(nx) * s * 0.35) / s);
      const sideVz = Math.floor((qz + Math.sign(nz) * s * 0.35) / s);
      if (terrain.isSolidVoxel(sideVx, topVy, sideVz)) {
        nx = 0;
        ny = 1;
        nz = 0;
        depth = Math.max(0, box.maxY + radius - cy);
      }
    }
  } else {
    // Center embedded inside box: push out along nearest face axis
    const dMinX = cx - box.minX;
    const dMaxX = box.maxX - cx;
    const dMinY = cy - box.minY;
    const dMaxY = box.maxY - cy;
    const dMinZ = cz - box.minZ;
    const dMaxZ = box.maxZ - cz;
    const minD = Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
    if (minD === dMaxY) { nx = 0; ny = 1; nz = 0; }
    else if (minD === dMinY) { nx = 0; ny = -1; nz = 0; }
    else if (minD === dMinX) { nx = -1; ny = 0; nz = 0; }
    else if (minD === dMaxX) { nx = 1; ny = 0; nz = 0; }
    else if (minD === dMinZ) { nx = 0; ny = 0; nz = -1; }
    else { nx = 0; ny = 0; nz = 1; }
    depth = radius + minD;
  }

  return { hit: true, nx, ny, nz, depth, px: qx, py: qy, pz: qz };
}

/**
 * Local SDF / nearest-empty-voxel pop-out query for bodies spawned inside or buried
 * by placed/collapsed voxel blocks. Returns a safe displacement capped at maxPopDist.
 */
export function popOutEmbeddedBody(
  wx: number,
  wy: number,
  wz: number,
  radius: number,
  terrain: VoxelTerrainQuery,
  maxPopDist = 0.6,
): Vec3 | null {
  const s = terrain.voxelScale;
  const baseVx = Math.floor(wx / s);
  const baseVy = Math.floor(wy / s);
  const baseVz = Math.floor(wz / s);
  if (!terrain.isSolidVoxel(baseVx, baseVy, baseVz)) return null;

  let bestDistSq = Infinity;
  let bestX = wx;
  let bestY = wy + s;
  let bestZ = wz;

  for (let r = 1; r <= 3; r++) {
    let found = false;
    for (let dy = 0; dy <= r; dy++) {
      // Search upward preferentially so buried bodies pop up onto floors rather than under bedrock
      const yCandidates = dy === 0 ? [0] : [dy, -dy];
      for (const oy of yCandidates) {
        for (let oz = -r; oz <= r; oz++) {
          for (let ox = -r; ox <= r; ox++) {
            if (Math.max(Math.abs(ox), Math.abs(oy), Math.abs(oz)) !== r) continue;
            if (terrain.isSolidVoxel(baseVx + ox, baseVy + oy, baseVz + oz)) continue;
            const tx = (baseVx + ox + 0.5) * s;
            const ty = (baseVy + oy) * s + radius + 0.02;
            const tz = (baseVz + oz + 0.5) * s;
            const dSq = (tx - wx) ** 2 + (ty - wy) ** 2 + (tz - wz) ** 2 - (oy > 0 ? 0.08 : 0);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestX = tx;
              bestY = ty;
              bestZ = tz;
              found = true;
            }
          }
        }
      }
    }
    if (found) break;
  }

  let dx = bestX - wx;
  let dy = bestY - wy;
  let dz = bestZ - wz;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > maxPopDist && dist > 1e-6) {
    const scale = maxPopDist / dist;
    dx *= scale;
    dy *= scale;
    dz *= scale;
  }
  return { x: dx, y: dy, z: dz };
}

/**
 * Swept CCD cast along body displacement [prevPos -> pos] against merged voxel boxes.
 * Prevents fast torsos, heads, and blast-launched limbs from tunneling through 1-block walls/floors.
 */
export function sweptSphereAgainstTerrain(
  px0: number,
  py0: number,
  pz0: number,
  px1: number,
  py1: number,
  pz1: number,
  radius: number,
  boxes: readonly MergedBox[],
): { t: number; nx: number; ny: number; nz: number; x: number; y: number; z: number; tag: SurfaceMaterialTag } | null {
  const dx = px1 - px0;
  const dy = py1 - py0;
  const dz = pz1 - pz0;
  const moveLen = Math.hypot(dx, dy, dz);
  if (moveLen < radius * 0.45) return null;

  let bestT = 1.01;
  let bestNx = 0;
  let bestNy = 1;
  let bestNz = 0;
  let bestTag: SurfaceMaterialTag = 'stone';

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    // Minkowski-expanded slab raycast
    const minX = b.minX - radius;
    const minY = b.minY - radius;
    const minZ = b.minZ - radius;
    const maxX = b.maxX + radius;
    const maxY = b.maxY + radius;
    const maxZ = b.maxZ + radius;

    let tMin = 0;
    let tMax = 1;
    let hitNx = 0;
    let hitNy = 0;
    let hitNz = 0;

    // X slab
    if (Math.abs(dx) < 1e-8) {
      if (px0 < minX || px0 > maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (minX - px0) * inv;
      let t2 = (maxX - px0) * inv;
      let n = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; n = 1; }
      if (t1 > tMin) { tMin = t1; hitNx = n; hitNy = 0; hitNz = 0; }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }
    // Y slab
    if (Math.abs(dy) < 1e-8) {
      if (py0 < minY || py0 > maxY) continue;
    } else {
      const inv = 1 / dy;
      let t1 = (minY - py0) * inv;
      let t2 = (maxY - py0) * inv;
      let n = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; n = 1; }
      if (t1 > tMin) { tMin = t1; hitNx = 0; hitNy = n; hitNz = 0; }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }
    // Z slab
    if (Math.abs(dz) < 1e-8) {
      if (pz0 < minZ || pz0 > maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (minZ - pz0) * inv;
      let t2 = (maxZ - pz0) * inv;
      let n = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; n = 1; }
      if (t1 > tMin) { tMin = t1; hitNx = 0; hitNy = 0; hitNz = n; }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (tMin >= 0 && tMin < bestT && tMin <= 1) {
      bestT = tMin;
      bestNx = hitNx;
      bestNy = hitNy;
      bestNz = hitNz;
      bestTag = b.tag;
    }
  }

  if (bestT > 1) return null;
  const hitT = Math.max(0, bestT - 1e-3);
  return {
    t: hitT,
    nx: bestNx,
    ny: bestNy,
    nz: bestNz,
    x: px0 + dx * hitT,
    y: py0 + dy * hitT,
    z: pz0 + dz * hitT,
    tag: bestTag,
  };
}

/**
 * Low-restitution capsule-segment vs capsule-segment far-limb self-collision push.
 */
export function resolveFarLimbSelfCollisions(
  bodies: RagdollBodyState[],
  exclusion: Uint8Array,
  contacts: RagdollContactInfo[],
): void {
  const n = bodies.length;
  for (let i = 0; i < n; i++) {
    const a = bodies[i];
    if (a.detached) continue;
    // Rotate local (0, a.collHalfHeight, 0) by unit quaternion a.rot
    const aqx = a.rot.x, aqy = a.rot.y, aqz = a.rot.z, aqw = a.rot.w;
    const ah = a.collHalfHeight;
    const axx = 2 * (aqx * aqy - aqw * aqz) * ah;
    const axy = (1 - 2 * (aqx * aqx + aqz * aqz)) * ah;
    const axz = 2 * (aqy * aqz + aqw * aqx) * ah;
    const a0x = a.pos.x - axx, a0y = a.pos.y - axy, a0z = a.pos.z - axz;
    const d1x = axx * 2, d1y = axy * 2, d1z = axz * 2;
    const segA = d1x * d1x + d1y * d1y + d1z * d1z;
    for (let j = i + 1; j < n; j++) {
      if (exclusion[i * n + j]) continue;
      const b = bodies[j];
      if (b.detached) continue;
      const bqx = b.rot.x, bqy = b.rot.y, bqz = b.rot.z, bqw = b.rot.w;
      const bh = b.collHalfHeight;
      const bxx = 2 * (bqx * bqy - bqw * bqz) * bh;
      const bxy = (1 - 2 * (bqx * bqx + bqz * bqz)) * bh;
      const bxz = 2 * (bqy * bqz + bqw * bqx) * bh;
      const b0x = b.pos.x - bxx, b0y = b.pos.y - bxy, b0z = b.pos.z - bxz;
      const d2x = bxx * 2, d2y = bxy * 2, d2z = bxz * 2;
      const segB = d2x * d2x + d2y * d2y + d2z * d2z;
      const rx = a0x - b0x, ry = a0y - b0y, rz = a0z - b0z;
      const f = d2x * rx + d2y * ry + d2z * rz;
      let s = 0;
      let t = 0;
      if (segA <= 1e-6 && segB <= 1e-6) {
        s = 0; t = 0;
      } else if (segA <= 1e-6) {
        s = 0; t = Math.max(0, Math.min(1, f / segB));
      } else {
        const c = d1x * rx + d1y * ry + d1z * rz;
        if (segB <= 1e-6) {
          t = 0; s = Math.max(0, Math.min(1, -c / segA));
        } else {
          const bd = d1x * d2x + d1y * d2y + d1z * d2z;
          const denom = segA * segB - bd * bd;
          s = denom > 1e-6 ? Math.max(0, Math.min(1, (bd * f - c * segB) / denom)) : 0.5;
          t = (bd * s + f) / segB;
          if (t < 0) {
            t = 0; s = Math.max(0, Math.min(1, -c / segA));
          } else if (t > 1) {
            t = 1; s = Math.max(0, Math.min(1, (bd - c) / segA));
          }
        }
      }
      const c1x = a0x + d1x * s, c1y = a0y + d1y * s, c1z = a0z + d1z * s;
      const c2x = b0x + d2x * t, c2y = b0y + d2y * t, c2z = b0z + d2z * t;
      const dx = c2x - c1x, dy = c2y - c1y, dz = c2z - c1z;
      const minDist = (a.collRadius + b.collRadius) * 0.88;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq >= minDist * minDist || distSq < 1e-8) continue;
      const dist = Math.sqrt(distSq);
      const pen = Math.min(0.06, minDist - dist);
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      const wSum = a.invMass + b.invMass;
      if (wSum <= 0) continue;
      const wa = a.invMass / wSum;
      const wb = b.invMass / wSum;
      a.pos.x -= nx * pen * wa;
      a.pos.y -= ny * pen * wa;
      a.pos.z -= nz * pen * wa;
      b.pos.x += nx * pen * wb;
      b.pos.y += ny * pen * wb;
      b.pos.z += nz * pen * wb;
      const rvx = b.linVel.x - a.linVel.x;
      const rvy = b.linVel.y - a.linVel.y;
      const rvz = b.linVel.z - a.linVel.z;
      const vn = rvx * nx + rvy * ny + rvz * nz;
      if (vn < 0) {
        const imp = (-vn / wSum) * 0.5;
        a.linVel.x -= nx * imp * a.invMass;
        a.linVel.y -= ny * imp * a.invMass;
        a.linVel.z -= nz * imp * a.invMass;
        b.linVel.x += nx * imp * b.invMass;
        b.linVel.y += ny * imp * b.invMass;
        b.linVel.z += nz * imp * b.invMass;
      }
      if (contacts.length < 48) {
        contacts.push({
          bodyIdx: i,
          point: { x: c1x + nx * a.collRadius, y: c1y + ny * a.collRadius, z: c1z + nz * a.collRadius },
          normal: { x: nx, y: ny, z: nz },
          depth: pen,
          friction: 0.4,
          surfaceTag: a.def.material,
          frictionVec: { x: 0, y: 0, z: 0 },
        });
      }
    }
  }
}
