/**
 * Pure, deterministic helpers for world polish systems:
 * - Dynamic cactus elbow-only horizontal bridging
 * - Height/velocity-scaled capped water splash acoustics & VFX
 * - Oriented animal anatomical hitboxes (torso + head/neck + legs)
 * - Procedural deep underground vault dungeon layouts (unique per seed)
 * - Procedural survivor & raider camp layouts (unique per seed)
 * - Raider 10%/90% neutrality roll & dynamic wandering survivor dialogue
 */

import type { AnimalSpec } from './wildlife';

function hash32(n: number): number {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = x ^ (x >>> 16);
  return x >>> 0;
}

export function seededRng(seed: number): () => number {
  let state = (seed | 0) || 1337;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Dynamic cactus horizontal connection rule:
 * Adjacent cactus blocks bridge horizontally ONLY at the elbow/base where a branch starts
 * (i.e., at least one of the two lacks a cactus block directly beneath it), and NEVER bridge
 * two adjacent ground-planted trunks or vertically stacked arm blocks next to the main stem.
 */
export function shouldCactusBridgeHorizontal(
  selfHasCactusBelow: boolean,
  neighborHasCactusBelow: boolean,
  selfOnGround: boolean,
  neighborOnGround: boolean,
): boolean {
  if (selfOnGround && neighborOnGround) return false;
  return !selfHasCactusBelow || !neighborHasCactusBelow;
}

/**
 * Computes water splash intensity (0.22..1.35 capped) from vertical impact speed & entity mass scale.
 * Higher jumps / faster drops produce bigger splashes, capped realistically so audio/VFX never clip.
 */
export function computeWaterSplashIntensity(impactSpeedMs: number, massScale = 1.0): number {
  const spd = Math.max(0, Math.abs(impactSpeedMs));
  const scaled = Math.max(0.22, (0.26 + Math.pow(spd, 0.88) * 0.12) * Math.max(0.35, Math.min(1.5, massScale)));
  return Math.min(1.35, scaled);
}

/**
 * Computes capped splash audio peak gain (0.14..0.68) from splash intensity.
 */
export function computeWaterSplashGain(intensity: number): number {
  const k = Math.max(0.18, Math.min(1.35, intensity));
  return Math.min(0.68, 0.24 + k * 0.34);
}

/**
 * Oriented 3D segment test against rendered voxel animal anatomy (torso, neck/head, legs).
 * Transforms the world ray segment into animal local space (facing +Z in wildlifeRenderer.ts).
 */
export function testSegmentAgainstAnimalHitbox(
  p0x: number,
  p0y: number,
  p0z: number,
  p1x: number,
  p1y: number,
  p1z: number,
  ax: number,
  ay: number,
  az: number,
  ayaw: number,
  spec: Pick<AnimalSpec, 'species' | 'bodyRadius' | 'bodyHeight' | 'bodyLength'>,
): { t: number; zone: 'head' | 'torso' | 'limbs'; hx: number; hy: number; hz: number } | null {
  const dx = p1x - p0x;
  const dy = p1y - p0y;
  const dz = p1z - p0z;

  // Inverse rotate by -ayaw so animal local forward (+Z) aligns with +Z
  const sinY = Math.sin(-ayaw);
  const cosY = Math.cos(-ayaw);

  const l0x = (p0x - ax) * cosY + (p0z - az) * sinY;
  const l0y = p0y - ay;
  const l0z = -(p0x - ax) * sinY + (p0z - az) * cosY;

  const ldx = dx * cosY + dz * sinY;
  const ldy = dy;
  const ldz = -dx * sinY + dz * cosY;

  const testSlabBox = (
    minX: number, maxX: number,
    minY: number, maxY: number,
    minZ: number, maxZ: number,
  ): number | null => {
    let tMin = 0;
    let tMax = 1;
    const axes: Array<[number, number, number, number]> = [
      [l0x, ldx, minX, maxX],
      [l0y, ldy, minY, maxY],
      [l0z, ldz, minZ, maxZ],
    ];
    for (let i = 0; i < 3; i++) {
      const [o, d, lo, hi] = axes[i];
      if (Math.abs(d) < 1e-7) {
        if (o < lo || o > hi) return null;
      } else {
        let t1 = (lo - o) / d;
        let t2 = (hi - o) / d;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return null;
      }
    }
    return tMin;
  };

  const isTiny = spec.bodyHeight < 0.45;
  const isCrawlerBug =
    spec.species === 'giant_spider' ||
    spec.species === 'bark_scorpion' ||
    spec.species === 'darkling_beetle' ||
    spec.species === 'dragonfly' ||
    spec.species === 'rattlesnake';

  // Proportional slight hit-assist pad (tight on tiny squirrels, comfortable on large elk)
  const pad = isTiny ? 0.04 : 0.06;

  let bestT = Infinity;
  let bestZone: 'head' | 'torso' | 'limbs' = 'torso';

  if (isCrawlerBug) {
    const hw = spec.bodyRadius * 1.1 + pad;
    const hl = spec.bodyLength * 0.56 + pad;
    const t = testSlabBox(-hw, hw, -0.02, spec.bodyHeight + 0.09, -hl, hl);
    if (t !== null && t < bestT) {
      bestT = t;
      const hz = l0z + ldz * t;
      bestZone = hz > hl * 0.35 ? 'head' : 'torso';
    }
  } else {
    const legH = spec.bodyHeight * 0.52;
    const torsoW = spec.bodyRadius * 1.15;
    const torsoH = spec.bodyHeight * 0.36;
    const torsoL = spec.bodyLength * 0.78;

    // 1. Head & neck zone forward along +Z
    const headHW = Math.max(0.11, torsoW * 0.42 + pad * 0.9);
    const headMinY = Math.max(0, legH + torsoH * 0.25);
    const headMaxY = spec.bodyHeight + (isTiny ? 0.08 : 0.14);
    const headMinZ = torsoL * 0.26;
    const headMaxZ = Math.max(spec.bodyLength * 0.62, torsoL * 0.5 + torsoW * 0.46) + pad;
    const tHead = testSlabBox(-headHW, headHW, headMinY, headMaxY, headMinZ, headMaxZ);
    if (tHead !== null && tHead < bestT) {
      bestT = tHead;
      bestZone = 'head';
    }

    // 2. Torso core box matching rendered body width/length
    const tTorso = testSlabBox(
      -(torsoW * 0.5 + pad),
      torsoW * 0.5 + pad,
      Math.max(0, legH - 0.06),
      legH + torsoH + pad,
      -(torsoL * 0.54 + pad),
      torsoL * 0.52 + pad,
    );
    if (tTorso !== null && tTorso < bestT) {
      bestT = tTorso;
      const hz = l0z + ldz * tTorso;
      const hy = l0y + ldy * tTorso;
      bestZone = hz > torsoL * 0.34 && hy >= legH + torsoH * 0.58 ? 'head' : 'torso';
    }

    // 3. Lower legs volume (narrower so shooting between/past legs doesn't feel magnetic)
    const legHW = torsoW * 0.44 + pad * 0.5;
    const tLegs = testSlabBox(-legHW, legHW, -0.02, legH + 0.04, -(torsoL * 0.44), torsoL * 0.42);
    if (tLegs !== null && tLegs < bestT) {
      bestT = tLegs;
      bestZone = isTiny ? 'torso' : 'limbs';
    }
  }

  if (bestT === Infinity) return null;
  return {
    t: bestT,
    zone: bestZone,
    hx: p0x + dx * bestT,
    hy: p0y + dy * bestT,
    hz: p0z + dz * bestT,
  };
}

/**
 * Computes a panicked zigzag flee target for aware prey animals (faster & less predictable).
 */
export function computePreyFleeTarget(
  animalX: number,
  animalZ: number,
  threatX: number,
  threatZ: number,
  animalId: number,
  simTimeSec: number,
  distanceM = 28,
): { x: number; z: number } {
  let dx = animalX - threatX;
  let dz = animalZ - threatZ;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  const baseAng = Math.atan2(dz, dx);
  // Subtle alternating lateral juke so fleeing rabbits/deer weave away unpredictably
  const juke = Math.sin(simTimeSec * 2.1 + animalId * 1.9) * 0.42;
  const ang = baseAng + juke;
  return {
    x: animalX + Math.cos(ang) * distanceM,
    z: animalZ + Math.sin(ang) * distanceM,
  };
}

/**
 * Deterministic 10% neutral / 90% hostile-on-sight roll for Raiders.
 */
export function isRaiderNeutralBySeed(raiderIdOrSeed: number): boolean {
  return hash32(raiderIdOrSeed * 2654435761 + 17) % 10 === 0;
}

export type VaultRoomKind = 'armory' | 'medbay' | 'reactor' | 'storage' | 'barracks' | 'lab' | 'security';

export interface VaultRoomPlan {
  id: number;
  kind: VaultRoomKind;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  floorY: number;
  ceilY: number;
  centerX: number;
  centerZ: number;
  doorX: number;
  doorZ: number;
  doorAxis: 'x' | 'z';
  hasSludge: boolean;
  spawnGhoul: boolean;
}

export interface VaultDungeonLayout {
  seed: number;
  entranceStyle: 'surface_hatch' | 'hidden_shed';
  stairStartX: number;
  stairStartZ: number;
  stairTopY: number;
  floorY: number;
  upperFloorY: number;
  rooms: VaultRoomPlan[];
  corridors: Array<{ x0: number; x1: number; z0: number; z1: number; floorY: number; ceilY: number }>;
  ghoulSpawnsVx: Array<{ vx: number; vy: number; vz: number }>;
}

/**
 * Procedural multi-room underground vault dungeon layout generator.
 * Goes much deeper underground (~16-22 voxels down via a wide concrete staircase) and chains
 * 4-6 distinct rooms in varied directions so no two vaults share the same floorplan!
 */
export function generateVaultDungeonLayout(
  cx: number,
  cz: number,
  surfY: number,
  entranceStyle: 'surface_hatch' | 'hidden_shed',
): VaultDungeonLayout {
  const seed = hash32((cx * 73856093) ^ (cz * 19349663) ^ (entranceStyle === 'hidden_shed' ? 0x51a7 : 0x2b9d));
  const rng = seededRng(seed);
  const depthVoxels = 14 + Math.floor(rng() * 6); // 14..19 voxels deep (7..9.5m subterranean!)
  const floorY = Math.max(4, surfY - depthVoxels);
  const upperFloorY = Math.min(surfY - 5, floorY + 7);
  const ceilY = floorY + 6;

  // Main hub hall directly at bottom of the long descending staircase
  const stairLen = Math.max(10, surfY - floorY);
  const hubCx = cx;
  const hubCz = cz + stairLen + 4;
  const rooms: VaultRoomPlan[] = [];
  const corridors: VaultDungeonLayout['corridors'] = [];
  const ghoulSpawnsVx: VaultDungeonLayout['ghoulSpawnsVx'] = [];

  const hubRoom: VaultRoomPlan = {
    id: 0,
    kind: 'security',
    x0: hubCx - 5,
    x1: hubCx + 5,
    z0: hubCz - 4,
    z1: hubCz + 4,
    floorY,
    ceilY,
    centerX: hubCx,
    centerZ: hubCz,
    doorX: hubCx,
    doorZ: hubCz - 4,
    doorAxis: 'z',
    hasSludge: false,
    spawnGhoul: true,
  };
  rooms.push(hubRoom);
  ghoulSpawnsVx.push({ vx: hubCx - 1, vy: floorY, vz: hubCz + 1 });

  const pool: VaultRoomKind[] = ['armory', 'medbay', 'reactor', 'storage', 'barracks', 'lab'];
  // Shuffle room pool deterministically
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  // Always guarantee at least 1 reactor (for ghoul sludge) & 1 armory
  const chosen: VaultRoomKind[] = ['reactor', 'armory', ...pool.filter((k) => k !== 'reactor' && k !== 'armory').slice(0, 2 + Math.floor(rng() * 2))];

  // Branch left (-X), right (+X), south (+Z), and deep lower sub-chamber
  const branchDirs: Array<{ dx: number; dz: number; axis: 'x' | 'z' }> = [
    { dx: -1, dz: 0, axis: 'x' },
    { dx: 1, dz: 0, axis: 'x' },
    { dx: 0, dz: 1, axis: 'z' },
    { dx: rng() < 0.5 ? -1 : 1, dz: 1, axis: 'x' },
  ];

  let roomId = 1;
  for (let i = 0; i < chosen.length && i < branchDirs.length; i++) {
    const kind = chosen[i];
    const dir = branchDirs[i];
    const hw = 4 + Math.floor(rng() * 2); // 4..5 half-width
    const hd = 4 + Math.floor(rng() * 2); // 4..5 half-depth
    const corrLen = 4 + Math.floor(rng() * 3); // 4..6 voxel tunnel

    let rx = hubCx;
    let rz = hubCz;
    let doorX = hubCx;
    let doorZ = hubCz;
    let rFloorY = floorY;

    if (i === 0) {
      // West wing
      doorX = hubRoom.x0 - 1;
      doorZ = hubCz;
      corridors.push({ x0: hubRoom.x0 - corrLen, x1: hubRoom.x0 - 1, z0: hubCz - 1, z1: hubCz + 1, floorY, ceilY: floorY + 4 });
      rx = hubRoom.x0 - corrLen - hw - 1;
      rz = hubCz + (Math.floor(rng() * 3) - 1);
    } else if (i === 1) {
      // East wing
      doorX = hubRoom.x1 + 1;
      doorZ = hubCz;
      corridors.push({ x0: hubRoom.x1 + 1, x1: hubRoom.x1 + corrLen, z0: hubCz - 1, z1: hubCz + 1, floorY, ceilY: floorY + 4 });
      rx = hubRoom.x1 + corrLen + hw + 1;
      rz = hubCz + (Math.floor(rng() * 3) - 1);
    } else if (i === 2) {
      // South deeper dungeon wing
      doorX = hubCx;
      doorZ = hubRoom.z1 + 1;
      corridors.push({ x0: hubCx - 1, x1: hubCx + 1, z0: hubRoom.z1 + 1, z1: hubRoom.z1 + corrLen, floorY, ceilY: floorY + 4 });
      rx = hubCx + (Math.floor(rng() * 3) - 1);
      rz = hubRoom.z1 + corrLen + hd + 1;
    } else {
      // Deep extension chained off the south chamber!
      const anchor = rooms[3];
      const side = dir.dx >= 0 ? 1 : -1;
      if (side > 0) {
        doorX = anchor.x1 + 1;
        doorZ = anchor.centerZ;
        corridors.push({ x0: anchor.x1 + 1, x1: anchor.x1 + corrLen, z0: anchor.centerZ - 1, z1: anchor.centerZ + 1, floorY: rFloorY, ceilY: rFloorY + 4 });
        rx = anchor.x1 + corrLen + hw + 1;
      } else {
        doorX = anchor.x0 - 1;
        doorZ = anchor.centerZ;
        corridors.push({ x0: anchor.x0 - corrLen, x1: anchor.x0 - 1, z0: anchor.centerZ - 1, z1: anchor.centerZ + 1, floorY: rFloorY, ceilY: rFloorY + 4 });
        rx = anchor.x0 - corrLen - hw - 1;
      }
      rz = anchor.centerZ;
    }

    const hasSludge = kind === 'reactor' || (kind === 'lab' && rng() < 0.5);
    const spawnGhoul = kind === 'reactor' || kind === 'lab' || kind === 'storage' || rng() < 0.65;
    rooms.push({
      id: roomId++,
      kind,
      x0: rx - hw,
      x1: rx + hw,
      z0: rz - hd,
      z1: rz + hd,
      floorY: rFloorY,
      ceilY: rFloorY + 6,
      centerX: rx,
      centerZ: rz,
      doorX,
      doorZ,
      doorAxis: dir.axis,
      hasSludge,
      spawnGhoul,
    });
    if (spawnGhoul) {
      ghoulSpawnsVx.push({ vx: rx + (i % 2 === 0 ? 1 : -1), vy: rFloorY, vz: rz });
      if (kind === 'reactor') {
        ghoulSpawnsVx.push({ vx: rx - 2, vy: rFloorY, vz: rz + 1 });
      }
    }
  }

  return {
    seed,
    entranceStyle,
    stairStartX: cx,
    stairStartZ: cz,
    stairTopY: surfY,
    floorY,
    upperFloorY,
    rooms,
    corridors,
    ghoulSpawnsVx,
  };
}

export type TentStyleVariant = 'aframe_olive' | 'aframe_tan' | 'aframe_torn' | 'pup_dome' | 'leanto_tarp';

export interface CampLayoutPlan {
  seed: number;
  kind: 'survivor' | 'raider';
  tents: Array<{
    dxM: number;
    dzM: number;
    yawOffset: number;
    style: TentStyleVariant;
  }>;
  crates: Array<{ dxM: number; dzM: number; yaw: number; containerKind: 'footlocker' | 'luggage' | 'crate' | 'bedroll' }>;
  headStakes: Array<{ dxM: number; dzM: number; yaw: number; variant: number }>;
  barbedWire: Array<{ dxM: number; dzM: number; yaw: number }>;
  survivorCount: number;
  hasLeader: boolean;
}

/**
 * Generates a unique procedural Survivor Campsite or dirty Raider Camp layout from world coords.
 * Never identical between camps!
 */
export function generateProceduralCampLayout(cx: number, cz: number, kind: 'survivor' | 'raider'): CampLayoutPlan {
  const seed = hash32((cx * 19349663) ^ (cz * 83492791) ^ (kind === 'raider' ? 0x6a09 : 0xbb67));
  const rng = seededRng(seed);

  const tentCount = kind === 'raider' ? 2 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 2);
  const survivorStyles: TentStyleVariant[] = ['aframe_olive', 'aframe_tan', 'pup_dome', 'leanto_tarp', 'aframe_torn'];
  const raiderStyles: TentStyleVariant[] = ['aframe_torn', 'leanto_tarp', 'aframe_tan', 'aframe_torn'];

  const tents: CampLayoutPlan['tents'] = [];
  const baseAng = rng() * Math.PI * 2;
  for (let i = 0; i < tentCount; i++) {
    const ang = baseAng + (i / tentCount) * Math.PI * 1.45 + (rng() - 0.5) * 0.45;
    const dist = 2.8 + rng() * 2.1;
    const stylePool = kind === 'raider' ? raiderStyles : survivorStyles;
    tents.push({
      dxM: Math.cos(ang) * dist,
      dzM: Math.sin(ang) * dist,
      yawOffset: (rng() - 0.5) * 0.25,
      style: stylePool[Math.floor(rng() * stylePool.length)],
    });
  }

  const crates: CampLayoutPlan['crates'] = [];
  const crateCount = kind === 'raider' ? 2 + Math.floor(rng() * 2) : 2;
  for (let i = 0; i < crateCount; i++) {
    let placed = false;
    for (let attempt = 0; attempt < 18; attempt++) {
      const ang = baseAng + Math.PI * 0.7 + i * 1.15 + attempt * 0.48 + (rng() - 0.5) * 0.35;
      const dist = 2.0 + rng() * 1.6;
      const cdx = Math.cos(ang) * dist;
      const cdz = Math.sin(ang) * dist;
      // Guarantee crate never spawns inside or clipping through any tent canvas footprint
      const tooCloseToTent = tents.some((t) => Math.hypot(t.dxM - cdx, t.dzM - cdz) < 2.9);
      const tooCloseToCrate = crates.some((c) => Math.hypot(c.dxM - cdx, c.dzM - cdz) < 1.35);
      if (tooCloseToTent || tooCloseToCrate) continue;
      crates.push({
        dxM: cdx,
        dzM: cdz,
        yaw: rng() * Math.PI * 2,
        containerKind: kind === 'raider' ? (i % 2 === 0 ? 'crate' : 'footlocker') : (i === 0 ? 'footlocker' : 'luggage'),
      });
      placed = true;
      break;
    }
    if (!placed) {
      // Fallback strictly opposite primary tent cluster near campfire edge
      const safeAng = baseAng + Math.PI + i * 0.65;
      crates.push({
        dxM: Math.cos(safeAng) * 2.1,
        dzM: Math.sin(safeAng) * 2.1,
        yaw: rng() * Math.PI * 2,
        containerKind: kind === 'raider' ? 'crate' : 'luggage',
      });
    }
  }

  const headStakes: CampLayoutPlan['headStakes'] = [];
  const barbedWire: CampLayoutPlan['barbedWire'] = [];
  if (kind === 'raider') {
    const stakeCount = 3 + Math.floor(rng() * 3);
    for (let i = 0; i < stakeCount; i++) {
      const ang = baseAng + (i / stakeCount) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      const dist = 4.2 + rng() * 1.8;
      headStakes.push({
        dxM: Math.cos(ang) * dist,
        dzM: Math.sin(ang) * dist,
        yaw: ang + Math.PI + (rng() - 0.5) * 0.35,
        variant: Math.floor(rng() * 5),
      });
    }
    const wireCount = 4 + Math.floor(rng() * 4);
    for (let i = 0; i < wireCount; i++) {
      const ang = baseAng + (i / wireCount) * Math.PI * 2 + 0.25;
      const dist = 5.4 + rng() * 1.1;
      barbedWire.push({
        dxM: Math.cos(ang) * dist,
        dzM: Math.sin(ang) * dist,
        yaw: ang + Math.PI * 0.5,
      });
    }
  }

  const survivorCount = kind === 'survivor' ? (rng() < 0.38 ? 2 + Math.floor(rng() * 2) : 1) : 2 + Math.floor(rng() * 2);
  return {
    seed,
    kind,
    tents,
    crates,
    headStakes,
    barbedWire,
    survivorCount,
    hasLeader: survivorCount >= 2,
  };
}

export interface SurvivorDialogueContext {
  biomeName: string;
  isNight: boolean;
  isRaining: boolean;
  nearbyRaiders: boolean;
  nearbyZombies: boolean;
  playerLowHp: boolean;
  playerArmed: boolean;
  teamName?: string | null;
  role: string;
  isLeader: boolean;
}

/**
 * Generates rich, context-aware dynamic dialogue for wandering survivors & lively town NPCs.
 */
export function buildDynamicSurvivorLine(ctx: SurvivorDialogueContext, seed: number): string {
  const pool: string[] = [];
  if (ctx.playerLowHp) {
    pool.push(
      'Easy now — you look torn up. Wrap those wounds before the cold or the smell draws pack dogs.',
      'You’re bleeding bad, friend. Keep moving slow and patch yourself by a fire if you can.',
      'Hold steady — looks like you tangling with something nasty out there. Need clean ground to rest?',
    );
  }
  if (ctx.nearbyRaiders) {
    pool.push(
      'Keep your head down. Saw spiked stakes and barbed wire over the ridge — raiders are sniffing around.',
      'Heard rifle cracks not far off. Wasn’t townsfolk — probably Red-Rock raiders stripping corpses.',
      'Those freaks put heads on sticks to mark their camps. Don’t rush ‘em unless your mag’s full.',
    );
  }
  if (ctx.nearbyZombies) {
    pool.push(
      'Shh — listen. Biters shuffling near the treeline. Stay upwind and save your loud ammo.',
      'If you’re going to swing at the dead, aim high for the skull. Body shots just waste breath.',
      'Got a few infected circling nearby. Stick near me and watch my flank if they break through.',
    );
  }
  if (ctx.isRaining) {
    pool.push(
      'Rain’s good for hiding footsteps, terrible for keeping powder dry and feet warm.',
      'Soaked through again... still beats the dust storms out in the badlands.',
    );
  }
  if (ctx.isNight) {
    pool.push(
      'Shouldn’t be caught out after dark. Those eyes in the timber don’t care about your flashlight.',
      'Night chill drops fast here. Keep a bedroll handy or find a concrete stairwell underground.',
    );
  }
  if (ctx.isLeader) {
    pool.push(
      `I’m leading this little outfit across ${ctx.biomeName}. Keep your iron holstered and we’ve got no quarrel.`,
      'We’re scavenging camps between here and the nearest settlement. Watch our fire and don’t steal from the crates.',
    );
  }
  if (ctx.playerArmed) {
    pool.push(
      'Nice iron you’re carrying. Just keep the barrel pointed away from my pack and we’ll stay friendly.',
      'Good to see another survivor still armed. Most folks out here traded sense for panic.',
    );
  }
  if (ctx.teamName) {
    pool.push(
      `Saw that ${ctx.teamName} armband. Running with a crew beats dying alone in the sagebrush.`,
    );
  }
  pool.push(
    `Passed an old concrete hatch back in ${ctx.biomeName} — stairs went way down. Heard something glowing and clicking below.`,
    'Most tents out here are shredded to ribbons, but check under the ripped tarps anyway. Folks leave scraps behind.',
    'Not every raider shoots on sight — maybe one in ten just wants you to leave ‘em alone. The rest? Don’t gamble.',
    'Keep moving through the draws. If a deer bolts right past you, either wolves or dead ones are behind it.',
    'Water’s loud if you jump in from a bank. Better than drowning, just don’t splash next to a horde.',
    'Word says the townsfolk still trade clean goods if you keep the dead off their porch.',
  );
  return pool[hash32(seed) % pool.length];
}

export const GAS_MASK_GEAR_IDS = new Set<string>([
  'respirator_mask',
  'dual_filter_respirator',
  'tactical_gasmask',
  'vault_gasmask_cbrn',
]);

/** Returns true when the equipped face gear is a sealed respirator / gas mask (vignette + subtle audio muffle + rad protection). */
export function isGasMaskGearId(gearId?: string | null): boolean {
  if (!gearId) return false;
  return GAS_MASK_GEAR_IDS.has(gearId);
}

/** Resolves subtle ambient wind-borne biome VFX even under clear skies (desert dust / alpine mountain snow). */
export function resolveBiomeAmbientParticleMode(
  biomeId: string,
  altitudeM: number,
  snowElevationM = 18,
): 'none' | 'dust' | 'snow' {
  if (biomeId === 'alpine_ridge' || altitudeM >= snowElevationM) {
    return 'snow';
  }
  if (
    biomeId === 'red_badlands' ||
    biomeId === 'alkali_salt_flats' ||
    biomeId === 'scorched_timber_burn'
  ) {
    return 'dust';
  }
  return 'none';
}

/**
 * Computes smooth target roll angle (radians) for a bicycle or moped turning at speed.
 * Leaning tilts into the turn proportionally to both steering magnitude and speed.
 */
export function computeTwoWheelLeanRoll(
  steerInput: number,
  speedMs: number,
  isMoped: boolean,
  pedalPhase = 0,
): number {
  const clampedSteer = Math.max(-1, Math.min(1, steerInput));
  const absSpeed = Math.abs(speedMs);
  const maxLean = isMoped ? 0.34 : 0.26;
  const speedFactor = isMoped
    ? Math.min(1, absSpeed / 7.5)
    : Math.min(1, absSpeed / 5.4);
  const turnLean = -clampedSteer * maxLean * speedFactor;
  // Bikes add subtle side-to-side pedaling sway; mopeds stay smoothly planted on power.
  const pedalSway = isMoped ? 0 : Math.sin(pedalPhase) * 0.048 * Math.min(1, absSpeed / 3.0);
  return turnLean + pedalSway;
}

/**
 * Picks the next open seat index for a 2-seater vehicle (0 = driver, 1 = passenger, null = full).
 */
export function canBoardVehicleSeat(
  driverOccupied: boolean,
  passengerOccupied: boolean,
  preferPassenger = false,
): 0 | 1 | null {
  if (preferPassenger) {
    if (!passengerOccupied) return 1;
    if (!driverOccupied) return 0;
    return null;
  }
  if (!driverOccupied) return 0;
  if (!passengerOccupied) return 1;
  return null;
}

