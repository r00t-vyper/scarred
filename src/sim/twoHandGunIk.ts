/**
 * Pure analytical 2-bone arm IK solver for 2-handed weapon grips.
 *
 * Zero DOM/Three.js dependencies so it can be unit-tested directly with node:test
 * and reused across PlayerRig (local 3P + MP remote), RaiderRenderer, and NpcRenderer.
 *
 * Coordinate convention matches HUMANOID_SPEC in bodyGroup space:
 *   +Z = character forward, +Y = up, +X = character LEFT, -X = character RIGHT.
 *   Local arm rest vector: (0, -1, 0) downward.
 *   Elbow bends forward (+Z) with NEGATIVE rotation around local X (elbowRotX <= 0).
 */

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface QuatLike {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface TwoBoneArmIkResult {
  /** Unit quaternion for upper arm (shoulder pivot) in bodyGroup space. */
  upperArmQuat: QuatLike;
  /** Flexion angle around local X axis for elbow pivot (always <= 0). */
  elbowRotX: number;
  /** Solved elbow joint position in bodyGroup space. */
  elbowPos: Vec3Like;
  /** Solved hand position in bodyGroup space (matches target within reach). */
  handPos: Vec3Like;
  /** Whether the target was within the arm's natural un-stretched reach. */
  reachable: boolean;
}

export interface TwoHandGripConfig {
  /** Local foregrip target in weapon group space (heldGun / weaponMount). */
  foregripOffset: Vec3Like;
  /** Elbow pole hint vector in bodyGroup space (points outward-left and downward). */
  pole: Vec3Like;
  /** Whether this weapon uses a two-handed long-gun grip. */
  isLongGun: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalize(x: number, y: number, z: number): Vec3Like {
  const len = Math.hypot(x, y, z);
  if (len < 1e-8) return { x: 0, y: -1, z: 0 };
  return { x: x / len, y: y / len, z: z / len };
}

function cross(a: Vec3Like, b: Vec3Like): Vec3Like {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Vec3Like, b: Vec3Like): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Converts a right-handed orthonormal column basis (colX, colY, colZ) into a unit quaternion.
 */
export function basisToQuat(colX: Vec3Like, colY: Vec3Like, colZ: Vec3Like): QuatLike {
  const m00 = colX.x, m01 = colY.x, m02 = colZ.x;
  const m10 = colX.y, m11 = colY.y, m12 = colZ.y;
  const m20 = colX.z, m21 = colY.z, m22 = colZ.z;

  const trace = m00 + m11 + m22;
  let x = 0, y = 0, z = 0, w = 1;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  const len = Math.hypot(x, y, z, w) || 1;
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

/** Rotate vector v by unit quaternion q. */
export function rotateVecByQuat(v: Vec3Like, q: QuatLike): Vec3Like {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

/**
 * Forward kinematics check helper: returns elbow & hand positions for an arm solution.
 */
export function evaluateArmFk(
  shoulder: Vec3Like,
  upperArmQuat: QuatLike,
  elbowRotX: number,
  l1 = 0.22,
  l2 = 0.22,
): { elbowPos: Vec3Like; handPos: Vec3Like } {
  const upperOffset = rotateVecByQuat({ x: 0, y: -l1, z: 0 }, upperArmQuat);
  const elbowPos = {
    x: shoulder.x + upperOffset.x,
    y: shoulder.y + upperOffset.y,
    z: shoulder.z + upperOffset.z,
  };
  // Local forearm vector after rotation around X by elbowRotX
  const localForearm: Vec3Like = {
    x: 0,
    y: -Math.cos(elbowRotX) * l2,
    z: -Math.sin(elbowRotX) * l2,
  };
  const worldForearm = rotateVecByQuat(localForearm, upperArmQuat);
  const handPos = {
    x: elbowPos.x + worldForearm.x,
    y: elbowPos.y + worldForearm.y,
    z: elbowPos.z + worldForearm.z,
  };
  return { elbowPos, handPos };
}

/**
 * Computes natural left-clavicle / scapula protraction when reaching across the chest
 * to hold a weapon foregrip or support a pistol grip.
 */
export function computeProtractedLeftShoulder(
  baseShoulder: Vec3Like,
  target: Vec3Like,
  blend: number,
  l1 = 0.22,
  l2 = 0.22,
): Vec3Like {
  const b = clamp(blend, 0, 1);
  if (b <= 0.001) return { x: baseShoulder.x, y: baseShoulder.y, z: baseShoulder.z };

  const maxReach = l1 + l2 - 0.012;
  const dx = target.x - baseShoulder.x;
  const dy = target.y - baseShoulder.y;
  const dz = target.z - baseShoulder.z;
  const rawDist = Math.hypot(dx, dy, dz);

  // Always allow mild natural forward/inward blade protraction during 2H rifle hold,
  // and increase up to anatomical limit when the target is further across the chest.
  const extraNeed = clamp((rawDist - (maxReach - 0.09)) / 0.14, 0, 1);
  const shiftInX = (0.042 + extraNeed * 0.058) * b; // inward toward centerline (-X for left shoulder)
  const shiftY = (-0.012 - extraNeed * 0.018) * b;
  const shiftZ = (0.048 + extraNeed * 0.072) * b; // forward (+Z)

  return {
    x: baseShoulder.x - shiftInX,
    y: baseShoulder.y + shiftY,
    z: baseShoulder.z + shiftZ,
  };
}

/**
 * Solves exact 2-bone analytical IK for the support (left) arm.
 * Guarantees the hand lands precisely on `target` whenever reachable within [|l1-l2|+0.02, l1+l2-0.004].
 */
export function solveTwoBoneArmIk(
  shoulder: Vec3Like,
  target: Vec3Like,
  pole: Vec3Like,
  l1 = 0.22,
  l2 = 0.22,
): TwoBoneArmIkResult {
  const dx = target.x - shoulder.x;
  const dy = target.y - shoulder.y;
  const dz = target.z - shoulder.z;
  const rawDist = Math.hypot(dx, dy, dz);
  const minDist = Math.max(0.06, Math.abs(l1 - l2) + 0.02);
  const maxDist = Math.max(minDist + 0.01, l1 + l2 - 0.004);
  const reachable = rawDist <= maxDist && rawDist >= minDist;
  const dist = clamp(rawDist, minDist, maxDist);

  const dir = rawDist > 1e-6 ? { x: dx / rawDist, y: dy / rawDist, z: dz / rawDist } : { x: 0, y: -0.7, z: 0.7 };
  const clampedTarget: Vec3Like = {
    x: shoulder.x + dir.x * dist,
    y: shoulder.y + dir.y * dist,
    z: shoulder.z + dir.z * dist,
  };

  // Law of cosines for elbow interior angle and shoulder offset angle
  const cosElbow = clamp((l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2), -1, 1);
  const elbowBend = Math.PI - Math.acos(cosElbow); // 0 = straight, PI = folded shut
  const elbowRotX = -elbowBend; // negative X rotates forearm (0,-1,0) toward +Z

  const cosAlpha = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const alpha = Math.acos(cosAlpha);

  // Project pole hint onto plane perpendicular to shoulder->target
  const poleProj = dot(pole, dir);
  let bendPlaneX = pole.x - dir.x * poleProj;
  let bendPlaneY = pole.y - dir.y * poleProj;
  let bendPlaneZ = pole.z - dir.z * poleProj;
  const bendLen = Math.hypot(bendPlaneX, bendPlaneY, bendPlaneZ);
  if (bendLen < 1e-5) {
    // Fallback outward-left-downward axis orthogonal to dir
    const fallback = Math.abs(dir.y) < 0.9 ? { x: 0.65, y: -0.75, z: 0 } : { x: 1, y: 0, z: 0 };
    const c = cross(dir, fallback);
    const cn = normalize(c.x, c.y, c.z);
    bendPlaneX = cn.x;
    bendPlaneY = cn.y;
    bendPlaneZ = cn.z;
  } else {
    bendPlaneX /= bendLen;
    bendPlaneY /= bendLen;
    bendPlaneZ /= bendLen;
  }

  // Upper-arm direction (shoulder -> elbow)
  const u = normalize(
    dir.x * Math.cos(alpha) + bendPlaneX * Math.sin(alpha),
    dir.y * Math.cos(alpha) + bendPlaneY * Math.sin(alpha),
    dir.z * Math.cos(alpha) + bendPlaneZ * Math.sin(alpha),
  );
  const elbowPos: Vec3Like = {
    x: shoulder.x + u.x * l1,
    y: shoulder.y + u.y * l1,
    z: shoulder.z + u.z * l1,
  };

  // Forearm direction (elbow -> target)
  const f = normalize(
    clampedTarget.x - elbowPos.x,
    clampedTarget.y - elbowPos.y,
    clampedTarget.z - elbowPos.z,
  );

  // Construct orthonormal right-handed basis where:
  //   colY = -u  (so local (0, -l1, 0) points along +u)
  //   colZ = normalized component of f perpendicular to u
  //          (so local rotation.x = -elbowBend swings local (0, -l2, 0) toward +f)
  const colY: Vec3Like = { x: -u.x, y: -u.y, z: -u.z };
  const fDotU = dot(f, u);
  let zCandX = f.x - u.x * fDotU;
  let zCandY = f.y - u.y * fDotU;
  let zCandZ = f.z - u.z * fDotU;
  let colZ: Vec3Like;
  if (Math.hypot(zCandX, zCandY, zCandZ) > 1e-4) {
    colZ = normalize(zCandX, zCandY, zCandZ);
  } else {
    // Nearly straight arm: align colZ with pole direction projected perp to u
    const pDotU = dot(pole, u);
    const pPerp = normalize(pole.x - u.x * pDotU, pole.y - u.y * pDotU, pole.z - u.z * pDotU);
    colZ = { x: -pPerp.x, y: -pPerp.y, z: -pPerp.z };
  }
  const colX = normalize(...Object.values(cross(colY, colZ)) as [number, number, number]);
  // Re-orthogonalize colZ just in case of rounding
  const colZOrtho = normalize(...Object.values(cross(colX, colY)) as [number, number, number]);

  const upperArmQuat = basisToQuat(colX, colY, colZOrtho);
  return {
    upperArmQuat,
    elbowRotX,
    elbowPos,
    handPos: clampedTarget,
    reachable,
  };
}

/**
 * Classifies a held weapon code into a foregrip socket offset in weapon-local space
 * (`heldGun` for PlayerRig, `weaponMount` for RaiderRenderer / NpcRenderer).
 */
export function getWeaponForegripOffset(
  weaponCode: string,
  rigKind: 'player' | 'raider' | 'npc',
): TwoHandGripConfig {
  const wc = (weaponCode || '').toLowerCase();
  const isHandgun =
    wc === 'pistol' ||
    wc.includes('pistol') ||
    wc.includes('revolver') ||
    wc.includes('1911') ||
    wc.includes('9mm') ||
    wc.includes('deagle') ||
    wc.includes('22lr') ||
    wc.includes('357');

  if (isHandgun) {
    // Support hand cups underneath/beside the firing hand
    return {
      foregripOffset: rigKind === 'player'
        ? { x: 0.042, y: -0.025, z: 0.01 }
        : { x: 0.036, y: -0.022, z: 0.02 },
      pole: { x: 0.76, y: -0.62, z: -0.10 },
      isLongGun: false,
    };
  }

  const isBullpup =
    wc.includes('bullpup') ||
    wc.includes('famas') ||
    wc.includes('aug') ||
    wc.includes('p90') ||
    wc.includes('tavor') ||
    wc.includes('mdr') ||
    wc.includes('g36');
  const isSmg =
    wc.includes('smg') ||
    wc.includes('mp5') ||
    wc.includes('uzi') ||
    wc.includes('mac10') ||
    wc.includes('ump') ||
    wc.includes('vector') ||
    wc.includes('thompson');
  const isShotgun =
    wc.includes('12ga') ||
    wc.includes('shotgun') ||
    wc.includes('trench') ||
    wc.includes('ksg') ||
    wc.includes('benelli') ||
    wc.includes('saiga') ||
    wc.includes('dbl');
  const isLongRifle =
    wc.includes('sniper') ||
    wc.includes('m24') ||
    wc.includes('barrett') ||
    wc.includes('svd') ||
    wc.includes('mk14') ||
    wc.includes('lever') ||
    wc.includes('3030') ||
    wc.includes('3006');

  if (rigKind === 'player') {
    const z = isBullpup ? 0.22 : isSmg ? 0.21 : isShotgun ? 0.27 : isLongRifle ? 0.29 : 0.25;
    const y = isShotgun ? -0.028 : -0.018;
    return {
      foregripOffset: { x: 0.015, y, z },
      pole: { x: 0.68, y: -0.72, z: 0.08 },
      isLongGun: true,
    };
  }

  // Raider / NPC weaponMount sits at (0.02, -0.22, 0.02)
  const z = isBullpup ? 0.21 : isSmg ? 0.20 : isShotgun ? 0.28 : isLongRifle ? 0.30 : 0.26;
  const y = isShotgun ? -0.028 : -0.018;
  return {
    foregripOffset: { x: 0.01, y, z },
    pole: { x: 0.68, y: -0.72, z: 0.08 },
    isLongGun: true,
  };
}
