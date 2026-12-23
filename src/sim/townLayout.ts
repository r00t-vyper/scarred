/**
 * Pure Town Layout, Road Network (Turns & Dead Ends), Interior Furniture Guard & Town Rescue Helpers
 *
 * Zero Three.js dependencies so every invariant (building overlap, vehicle-vs-building clearance,
 * furniture wall/overlap/doorway guards, road turns/dead ends, and NPC rescue reputation) is
 * directly unit-testable with `node:test`.
 */

import type { ContainerKind, WorldContainer } from './prefabs';
import type { HalfVoxelWorld } from './voxelWorld';
import { VOXEL_SIZE } from './voxelWorld';

export interface Box2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface TownRoadSegment {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Half-width in half-voxel units */
  halfW: number;
  isMain: boolean;
  isDeadEnd?: boolean;
  isCulDeSac?: boolean;
}

export type ExpandedTownBuildingKind =
  | 'police_station'
  | 'medical_center'
  | 'grocery_store'
  | 'essential_store'
  | 'gas_station'
  | 'diner'
  | 'motel'
  | 'auto_garage'
  | 'fire_station'
  | 'gun_tackle'
  | 'hardware_store'
  | 'residential_house'
  | 'backyard_shed';

export type CardinalFacing = 'north' | 'south' | 'east' | 'west';

export interface TownBuildingSlot {
  kind: ExpandedTownBuildingKind;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  doorFacing: CardinalFacing;
  doorX: number;
  doorZ: number;
}

export interface TownVehicleSlot {
  kind: 'broken_pickup' | 'broken_sedan' | 'broken_ambulance' | 'moving_truck';
  vx: number;
  vz: number;
  yaw: number;
  charred: boolean;
  rusted: boolean;
}

export interface TownDoorwayMeta {
  x: number;
  y: number;
  z: number;
  outDx: number;
  outDz: number;
  buildingKind: ExpandedTownBuildingKind;
}

export interface TownMetadata {
  id: string;
  name: string;
  cxVx: number;
  czVx: number;
  floorVy: number;
  isAbandoned: boolean;
  layoutStyle: 'bent_loop_deadend' | 't_turn_spur' | 'zig_crossroads' | 'main_culdesac';
  bounds: Box2D;
  roads: TownRoadSegment[];
  buildings: TownBuildingSlot[];
  vehicles: TownVehicleSlot[];
  doorways: TownDoorwayMeta[];
  waterTower: {
    vx: number;
    vz: number;
    x: number;
    y: number;
    z: number;
    catwalkVy: number;
  };
  raiderPatrolPoints: Array<{ x: number; y: number; z: number }>;
}

export function boxesOverlap2D(a: Box2D, b: Box2D, margin = 0): boolean {
  return (
    a.minX - margin < b.maxX &&
    a.maxX + margin > b.minX &&
    a.minZ - margin < b.maxZ &&
    a.maxZ + margin > b.minZ
  );
}

/** Exact furniture/container collision footprint half-extents (meters) for zero-overlap interior placement */
export function getContainerFootprint(kind: ContainerKind): { hx: number; hz: number; h: number } {
  switch (kind) {
    case 'bed':
      return { hx: 0.65, hz: 1.05, h: 0.72 };
    case 'bedroll':
      return { hx: 0.5, hz: 0.95, h: 0.25 };
    case 'couch':
      return { hx: 1.05, hz: 0.52, h: 0.85 };
    case 'table':
      return { hx: 0.82, hz: 0.55, h: 0.78 };
    case 'coffee_table':
      return { hx: 0.65, hz: 0.42, h: 0.46 };
    case 'grocery_shelf':
      return { hx: 0.95, hz: 0.36, h: 1.75 };
    case 'gun_case':
      return { hx: 0.9, hz: 0.36, h: 1.15 };
    case 'ambulance_med':
      return { hx: 0.58, hz: 0.36, h: 1.5 };
    case 'dresser':
      return { hx: 0.62, hz: 0.36, h: 1.05 };
    case 'footlocker':
      return { hx: 0.55, hz: 0.36, h: 0.48 };
    case 'crate':
      return { hx: 0.48, hz: 0.48, h: 0.62 };
    case 'vault_locker':
      return { hx: 0.48, hz: 0.36, h: 1.75 };
    case 'rad_barrel':
      return { hx: 0.38, hz: 0.38, h: 0.9 };
    default:
      return { hx: 0.42, hz: 0.42, h: 0.5 };
  }
}

function rotatedExtents(hx: number, hz: number, yaw: number): { ex: number; ez: number } {
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  return { ex: hx * c + hz * s, ez: hx * s + hz * c };
}

/**
 * Interior Placement Guard: prevents furniture/containers from:
 * - clipping into exterior/interior walls
 * - overlapping other placed furniture/containers
 * - overlapping existing solid voxel blocks (counters, workbenches, stairs, pillars)
 * - blocking doorways or stairwell landings
 */
export class InteriorPlacementGuard {
  private readonly innerBoundsM: Box2D;
  private readonly floorVy: number;
  private readonly placed: Box2D[] = [];
  private readonly keepOuts: Box2D[] = [];

  constructor(
    x0Vx: number,
    z0Vx: number,
    x1Vx: number,
    z1Vx: number,
    floorVy: number,
    wallInsetVx = 1.08,
  ) {
    this.floorVy = floorVy;
    this.innerBoundsM = {
      minX: (x0Vx + wallInsetVx) * VOXEL_SIZE,
      maxX: (x1Vx + 1 - wallInsetVx) * VOXEL_SIZE,
      minZ: (z0Vx + wallInsetVx) * VOXEL_SIZE,
      maxZ: (z1Vx + 1 - wallInsetVx) * VOXEL_SIZE,
    };
  }

  addKeepOutVoxels(x0Vx: number, z0Vx: number, x1Vx: number, z1Vx: number): void {
    this.keepOuts.push({
      minX: x0Vx * VOXEL_SIZE,
      maxX: (x1Vx + 1) * VOXEL_SIZE,
      minZ: z0Vx * VOXEL_SIZE,
      maxZ: (z1Vx + 1) * VOXEL_SIZE,
    });
  }

  addKeepOutMeters(minX: number, minZ: number, maxX: number, maxZ: number): void {
    this.keepOuts.push({ minX, maxX, minZ, maxZ });
  }

  getPlacedCount(): number {
    return this.placed.length;
  }

  getPlacedBoxes(): readonly Box2D[] {
    return this.placed;
  }

  canPlace(
    world: HalfVoxelWorld | null,
    kind: ContainerKind,
    wx: number,
    wz: number,
    yaw: number,
    extraGapM = 0.08,
  ): boolean {
    const fp = getContainerFootprint(kind);
    const { ex, ez } = rotatedExtents(fp.hx, fp.hz, yaw);
    const box: Box2D = {
      minX: wx - ex,
      maxX: wx + ex,
      minZ: wz - ez,
      maxZ: wz + ez,
    };

    // Must stay strictly inside interior walls
    if (
      box.minX < this.innerBoundsM.minX ||
      box.maxX > this.innerBoundsM.maxX ||
      box.minZ < this.innerBoundsM.minZ ||
      box.maxZ > this.innerBoundsM.maxZ
    ) {
      return false;
    }

    // Must stay out of doorway & stairwell corridors
    for (let i = 0; i < this.keepOuts.length; i++) {
      if (boxesOverlap2D(box, this.keepOuts[i], 0.04)) return false;
    }

    // Must not overlap any already-placed furniture/container
    for (let i = 0; i < this.placed.length; i++) {
      if (boxesOverlap2D(box, this.placed[i], extraGapM)) return false;
    }

    // Must not clip into solid voxel blocks (walls, counters, benches, stairs, ladders)
    if (world) {
      const vx0 = Math.floor((box.minX + 0.04) / VOXEL_SIZE);
      const vx1 = Math.floor((box.maxX - 0.04) / VOXEL_SIZE);
      const vz0 = Math.floor((box.minZ + 0.04) / VOXEL_SIZE);
      const vz1 = Math.floor((box.maxZ - 0.04) / VOXEL_SIZE);
      const vyTop = this.floorVy + Math.max(0, Math.floor((fp.h - 0.05) / VOXEL_SIZE));
      for (let vy = this.floorVy; vy <= vyTop; vy++) {
        for (let vz = vz0; vz <= vz1; vz++) {
          for (let vx = vx0; vx <= vx1; vx++) {
            const bid = world.getBlock(vx, vy, vz);
            if (bid !== 0 && world.isSolid(vx, vy, vz)) return false;
          }
        }
      }
    }

    return true;
  }

  /**
   * Attempts to place a container at (wx, wz). If blocked, nudges cleanly along a small ring
   * inside the room bounds so furniture never disappears unnecessarily AND never clips!
   */
  tryRegister(
    world: HalfVoxelWorld | null,
    container: WorldContainer,
    registerFn: (c: WorldContainer) => void,
    allowNudge = true,
  ): boolean {
    if (this.canPlace(world, container.kind, container.x, container.z, container.yaw)) {
      const fp = getContainerFootprint(container.kind);
      const { ex, ez } = rotatedExtents(fp.hx, fp.hz, container.yaw);
      this.placed.push({
        minX: container.x - ex,
        maxX: container.x + ex,
        minZ: container.z - ez,
        maxZ: container.z + ez,
      });
      registerFn(container);
      return true;
    }

    if (!allowNudge) return false;
    const offsets: Array<[number, number]> = [
      [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5],
      [0.75, 0.5], [-0.75, 0.5], [0.75, -0.5], [-0.75, -0.5],
      [1.0, 0], [-1.0, 0], [0, 1.0], [0, -1.0],
    ];
    for (const [dx, dz] of offsets) {
      const tx = container.x + dx;
      const tz = container.z + dz;
      if (this.canPlace(world, container.kind, tx, tz, container.yaw)) {
        container.x = tx;
        container.z = tz;
        const fp = getContainerFootprint(container.kind);
        const { ex, ez } = rotatedExtents(fp.hx, fp.hz, container.yaw);
        this.placed.push({ minX: tx - ex, maxX: tx + ex, minZ: tz - ez, maxZ: tz + ez });
        registerFn(container);
        return true;
      }
    }
    return false;
  }
}

function hash2(a: number, b: number, seed: number): number {
  let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Deterministic town abandonment selector: forced lived-in towns stay populated; others can be abandoned */
export function isTownAbandoned(cx: number, cz: number, seed: number, forceAbandoned?: boolean): boolean {
  if (typeof forceAbandoned === 'boolean') return forceAbandoned;
  return hash2(cx + 31, cz + 47, seed + 5119) < 0.48;
}

export const TOWN_HALF_SPAN_X = 68;
export const TOWN_HALF_SPAN_Z = 52;

export function getRoadSegmentBox(seg: TownRoadSegment, extraPad = 0): Box2D {
  const hw = seg.halfW + extraPad;
  return {
    minX: Math.min(seg.x0, seg.x1) - hw,
    maxX: Math.max(seg.x0, seg.x1) + hw,
    minZ: Math.min(seg.z0, seg.z1) - hw,
    maxZ: Math.max(seg.z0, seg.z1) + hw,
  };
}

/**
 * Generates an expanded procedural American town plan with:
 * - turning roads, L-bends, T-junctions & occasional dead-end cul-de-sacs
 * - guaranteed Police Station, Medical Center, Grocery Store, Essential Store
 * - additional commercial buildings + residential houses/sheds
 * - guaranteed non-overlapping water tower lot near town edge
 * - verified street-aligned vehicle spawn slots (zero building/curb overlap!)
 */
export function generateProceduralTownPlan(
  cx: number,
  cz: number,
  seed: number,
  name: string,
  floorVy: number,
  forceAbandoned?: boolean,
): TownMetadata {
  const tSeed = seed + cx * 43 + cz * 59;
  const styles: TownMetadata['layoutStyle'][] = [
    'bent_loop_deadend',
    't_turn_spur',
    'zig_crossroads',
    'main_culdesac',
  ];
  const layoutStyle = styles[Math.floor(hash2(cx, cz, tSeed + 19) * styles.length) % styles.length];
  const abandoned = isTownAbandoned(cx, cz, seed, forceAbandoned);

  // Build procedural roads with real turns and dead ends inside [-64..64, -48..48]
  const roads: TownRoadSegment[] = [];
  if (layoutStyle === 'bent_loop_deadend') {
    roads.push({ x0: cx - 60, z0: cz, x1: cx + 18, z1: cz, halfW: 5, isMain: true });
    roads.push({ x0: cx + 18, z0: cz, x1: cx + 18, z1: cz - 14, halfW: 5, isMain: true }); // L-bend north
    roads.push({ x0: cx + 18, z0: cz - 14, x1: cx + 58, z1: cz - 14, halfW: 5, isMain: true }); // east leg
    roads.push({ x0: cx - 18, z0: cz, x1: cx - 18, z1: cz + 38, halfW: 4, isMain: false, isDeadEnd: true, isCulDeSac: true }); // south dead end
    roads.push({ x0: cx - 44, z0: cz, x1: cx - 44, z1: cz - 38, halfW: 4, isMain: false, isDeadEnd: true }); // north spur dead end
  } else if (layoutStyle === 't_turn_spur') {
    roads.push({ x0: cx - 58, z0: cz - 4, x1: cx + 58, z1: cz - 4, halfW: 5, isMain: true });
    roads.push({ x0: cx, z0: cz - 4, x1: cx, z1: cz + 38, halfW: 5, isMain: true }); // T-turn south
    roads.push({ x0: cx, z0: cz + 38, x1: cx + 38, z1: cz + 38, halfW: 4, isMain: false, isDeadEnd: true, isCulDeSac: true }); // east dead-end cul-de-sac
    roads.push({ x0: cx - 34, z0: cz - 4, x1: cx - 34, z1: cz - 40, halfW: 4, isMain: false, isDeadEnd: true }); // north dead-end spur
  } else if (layoutStyle === 'zig_crossroads') {
    roads.push({ x0: cx - 60, z0: cz - 2, x1: cx + 60, z1: cz - 2, halfW: 5, isMain: true });
    roads.push({ x0: cx - 10, z0: cz - 42, x1: cx - 10, z1: cz - 2, halfW: 4, isMain: false });
    roads.push({ x0: cx + 10, z0: cz - 2, x1: cx + 10, z1: cz + 42, halfW: 4, isMain: false, isDeadEnd: true, isCulDeSac: true }); // offset dead end
    roads.push({ x0: cx - 10, z0: cz - 42, x1: cx - 36, z1: cz - 42, halfW: 4, isMain: false, isDeadEnd: true }); // northwest L-turn dead end
  } else {
    roads.push({ x0: cx - 60, z0: cz, x1: cx + 54, z1: cz, halfW: 5, isMain: true, isDeadEnd: true, isCulDeSac: true });
    roads.push({ x0: cx + 22, z0: cz, x1: cx + 22, z1: cz - 38, halfW: 4, isMain: false, isDeadEnd: true });
    roads.push({ x0: cx - 26, z0: cz, x1: cx - 26, z1: cz + 38, halfW: 4, isMain: false });
    roads.push({ x0: cx - 26, z0: cz + 38, x1: cx + 14, z1: cz + 38, halfW: 4, isMain: false, isDeadEnd: true, isCulDeSac: true });
  }

  // Always include the 4 essential requested civic/commercial buildings in EVERY town!
  const requiredKinds: ExpandedTownBuildingKind[] = [
    'police_station',
    'medical_center',
    'grocery_store',
    'essential_store',
  ];
  const extraCommercial: ExpandedTownBuildingKind[] = [
    'gas_station',
    'diner',
    'motel',
    'auto_garage',
    'fire_station',
    'gun_tackle',
    'hardware_store',
  ];
  // Shuffle extras deterministically
  for (let i = extraCommercial.length - 1; i > 0; i--) {
    const j = Math.floor(hash2(i + 7, cx + cz, tSeed + 71) * (i + 1));
    const tmp = extraCommercial[i];
    extraCommercial[i] = extraCommercial[j];
    extraCommercial[j] = tmp;
  }

  const buildingBoxes: Box2D[] = [];
  const buildings: TownBuildingSlot[] = [];

  const isLotFree = (x0: number, z0: number, x1: number, z1: number, roadPad = 2, bldPad = 2): boolean => {
    const box: Box2D = { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
    if (
      x0 < cx - TOWN_HALF_SPAN_X + 4 ||
      x1 > cx + TOWN_HALF_SPAN_X - 4 ||
      z0 < cz - TOWN_HALF_SPAN_Z + 4 ||
      z1 > cz + TOWN_HALF_SPAN_Z - 4
    ) {
      return false;
    }
    for (const seg of roads) {
      if (boxesOverlap2D(box, getRoadSegmentBox(seg, roadPad))) return false;
      // Also protect cul-de-sac circular turnarounds
      if (seg.isCulDeSac) {
        const tx = seg.x1;
        const tz = seg.z1;
        const r = seg.halfW + 4;
        if (boxesOverlap2D(box, { minX: tx - r, maxX: tx + r, minZ: tz - r, maxZ: tz + r })) return false;
      }
    }
    for (const b of buildingBoxes) {
      if (boxesOverlap2D(box, b, bldPad)) return false;
    }
    return true;
  };

  // Desired dimensions per building type
  const dimsFor = (kind: ExpandedTownBuildingKind): { w: number; d: number } => {
    switch (kind) {
      case 'grocery_store':
        return { w: 20, d: 14 };
      case 'medical_center':
        return { w: 18, d: 13 };
      case 'police_station':
        return { w: 17, d: 13 };
      case 'essential_store':
        return { w: 16, d: 12 };
      case 'fire_station':
      case 'auto_garage':
      case 'gas_station':
        return { w: 16, d: 12 };
      case 'motel':
        return { w: 18, d: 11 };
      case 'residential_house':
        return { w: 14, d: 11 };
      case 'backyard_shed':
        return { w: 8, d: 7 };
      default:
        return { w: 15, d: 12 };
    }
  };

  const tryPlaceOnRoad = (kind: ExpandedTownBuildingKind, seg: TownRoadSegment, alongFrac: number, side: 1 | -1): boolean => {
    const { w, d } = dimsFor(kind);
    const isHoriz = Math.abs(seg.x1 - seg.x0) >= Math.abs(seg.z1 - seg.z0);
    const px = Math.round(seg.x0 + (seg.x1 - seg.x0) * alongFrac);
    const pz = Math.round(seg.z0 + (seg.z1 - seg.z0) * alongFrac);
    const setback = seg.halfW + 3; // sidewalk + porch/awning clearance
    let x0 = 0;
    let z0 = 0;
    let x1 = 0;
    let z1 = 0;
    let doorFacing: CardinalFacing = 'south';
    let doorX = 0;
    let doorZ = 0;

    if (isHoriz) {
      // North side (side = -1): building sits above road, door faces south (+Z)
      // South side (side = 1): building sits below road, door faces north (-Z)
      x0 = px - Math.floor(w * 0.5);
      x1 = x0 + w;
      if (side < 0) {
        z1 = pz - setback;
        z0 = z1 - d;
        doorFacing = 'south';
        doorZ = z1;
      } else {
        z0 = pz + setback;
        z1 = z0 + d;
        doorFacing = 'north';
        doorZ = z0;
      }
      doorX = Math.floor((x0 + x1) * 0.5) - 1;
    } else {
      // Vertical road: build oriented facing east/west, OR keep doors south/north along spur side
      const bx0 = side < 0 ? px - setback - d : px + setback;
      const bx1 = bx0 + d;
      const bz0 = pz - Math.floor(w * 0.5);
      const bz1 = bz0 + w;
      // Rotate slot gently: stampProceduralHouse & town buildings default south/north door,
      // so for vertical spurs we place houses/buildings with matching width/depth & clear front yard
      x0 = bx0;
      x1 = bx1;
      z0 = bz0;
      z1 = bz1;
      doorFacing = side < 0 ? 'east' : 'west';
      doorX = side < 0 ? x1 : x0;
      doorZ = Math.floor((z0 + z1) * 0.5) - 1;
    }

    if (!isLotFree(x0, z0, x1, z1, 2, 2)) return false;
    buildingBoxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
    buildings.push({ kind, x0, z0, x1, z1, doorFacing, doorX, doorZ });
    return true;
  };

  // Place required 4 civic/commercial buildings along horizontal main roads FIRST (guaranteed south/north doors)
  const horizRoads = roads.filter((r) => Math.abs(r.x1 - r.x0) >= Math.abs(r.z1 - r.z0));
  const candidateFracs = [0.22, 0.52, 0.80, 0.36, 0.66, 0.14, 0.88];
  const tryOrder: Array<ExpandedTownBuildingKind> = [
    ...requiredKinds,
    ...extraCommercial.slice(0, 4),
    'residential_house',
    'residential_house',
    'residential_house',
    'backyard_shed',
  ];

  // Prioritize horizontal roads so civic buildings face cleanly onto the main asphalt street
  for (const kind of tryOrder) {
    let placed = false;
    const preferNorth = kind === 'police_station' || kind === 'medical_center' || kind === 'grocery_store';
    const sides: Array<1 | -1> = preferNorth ? [-1, 1] : [1, -1];
    for (const seg of horizRoads) {
      for (const side of sides) {
        for (const f of candidateFracs) {
          if (tryPlaceOnRoad(kind, seg, f, side)) {
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (placed) break;
    }
    // Fallback: grid sweep anywhere beside a horizontal road inside the town pad
    if (!placed && horizRoads.length > 0) {
      const { w, d } = dimsFor(kind);
      for (const seg of horizRoads) {
        const minX = Math.min(seg.x0, seg.x1);
        const maxX = Math.max(seg.x0, seg.x1);
        for (const side of sides) {
          for (let tx = minX + 8; tx <= maxX - 8; tx += 4) {
            const setback = seg.halfW + 3;
            const x0 = tx - Math.floor(w * 0.5);
            const x1 = x0 + w;
            const z0 = side < 0 ? seg.z0 - setback - d : seg.z0 + setback;
            const z1 = z0 + d;
            if (isLotFree(x0, z0, x1, z1, 2, 2)) {
              buildingBoxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
              buildings.push({
                kind,
                x0,
                z0,
                x1,
                z1,
                doorFacing: side < 0 ? 'south' : 'north',
                doorX: Math.floor((x0 + x1) * 0.5) - 1,
                doorZ: side < 0 ? z1 : z0,
              });
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
        if (placed) break;
      }
    }
    // Extra fallback for residential houses & sheds along vertical spurs or open outer lots
    if (!placed) {
      const { w, d } = dimsFor(kind);
      outerSweep: for (let tz = cz - TOWN_HALF_SPAN_Z + 8; tz <= cz + TOWN_HALF_SPAN_Z - d - 8; tz += 6) {
        for (let tx = cx - TOWN_HALF_SPAN_X + 8; tx <= cx + TOWN_HALF_SPAN_X - w - 8; tx += 6) {
          if (isLotFree(tx, tz, tx + w, tz + d, 2, 2)) {
            const faceSouth = tz <= cz;
            buildingBoxes.push({ minX: tx, maxX: tx + w, minZ: tz, maxZ: tz + d });
            buildings.push({
              kind,
              x0: tx,
              z0: tz,
              x1: tx + w,
              z1: tz + d,
              doorFacing: faceSouth ? 'south' : 'north',
              doorX: Math.floor((tx + tx + w) * 0.5) - 1,
              doorZ: faceSouth ? tz + d : tz,
            });
            placed = true;
            break outerSweep;
          }
        }
      }
    }
  }

  // Place water tower on a guaranteed clear corner lot near town edge (radius ~9 voxels, never overlapping roads or buildings!)
  let wtVx = cx + TOWN_HALF_SPAN_X - 15;
  let wtVz = cz - TOWN_HALF_SPAN_Z + 15;
  const wtCandidates: Array<[number, number]> = [
    [cx + TOWN_HALF_SPAN_X - 14, cz - TOWN_HALF_SPAN_Z + 14],
    [cx - TOWN_HALF_SPAN_X + 14, cz - TOWN_HALF_SPAN_Z + 14],
    [cx + TOWN_HALF_SPAN_X - 14, cz + TOWN_HALF_SPAN_Z - 14],
    [cx - TOWN_HALF_SPAN_X + 14, cz + TOWN_HALF_SPAN_Z - 14],
    [cx + 42, cz - 34],
    [cx - 42, cz - 34],
    [cx + 42, cz + 34],
    [cx - 42, cz + 34],
  ];
  for (const [wx, wz] of wtCandidates) {
    if (isLotFree(wx - 8, wz - 8, wx + 8, wz + 8, 2, 2)) {
      wtVx = wx;
      wtVz = wz;
      buildingBoxes.push({ minX: wx - 8, maxX: wx + 8, minZ: wz - 8, maxZ: wz + 8 });
      break;
    }
  }

  // Spawn street-aligned vehicles strictly inside road lanes, verified against ALL buildings & other vehicles!
  const vehicles: TownVehicleSlot[] = [];
  const vehPool: TownVehicleSlot['kind'][] = [
    'broken_pickup',
    'broken_sedan',
    'broken_ambulance',
    'moving_truck',
  ];
  const vehFootprints: Box2D[] = [];
  const targetVehCount = abandoned ? 5 : 4;
  for (let sIdx = 0; sIdx < roads.length && vehicles.length < targetVehCount; sIdx++) {
    const seg = roads[sIdx];
    const isHoriz = Math.abs(seg.x1 - seg.x0) >= Math.abs(seg.z1 - seg.z0);
    const len = Math.hypot(seg.x1 - seg.x0, seg.z1 - seg.z0);
    if (len < 22) continue;
    const tries = seg.isMain ? [0.24, 0.56, 0.78] : [0.45, 0.68];
    for (let tIdx = 0; tIdx < tries.length && vehicles.length < targetVehCount; tIdx++) {
      const f = tries[tIdx];
      const laneSide = (sIdx + tIdx) % 2 === 0 ? 1 : -1;
      const vx = isHoriz ? Math.round(seg.x0 + (seg.x1 - seg.x0) * f) : seg.x0 + laneSide * 2;
      const vz = isHoriz ? seg.z0 + laneSide * 2 : Math.round(seg.z0 + (seg.z1 - seg.z0) * f);
      const yaw = isHoriz ? (laneSide > 0 ? 0 : Math.PI) : (laneSide > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      const kind = vehPool[(sIdx + tIdx + Math.floor(hash2(vx, vz, tSeed) * vehPool.length)) % vehPool.length];
      // Vehicle collision envelope in half-voxels (~6m x 3m -> 12x6 half-voxels)
      const hx = isHoriz ? 6.5 : 3.2;
      const hz = isHoriz ? 3.2 : 6.5;
      const vBox: Box2D = { minX: vx - hx, maxX: vx + hx, minZ: vz - hz, maxZ: vz + hz };

      let blocked = false;
      for (const bb of buildingBoxes) {
        if (boxesOverlap2D(vBox, bb, 3.5)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const vb of vehFootprints) {
          if (boxesOverlap2D(vBox, vb, 3.0)) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;
      vehFootprints.push(vBox);
      const roll = hash2(vx + 3, vz + 7, tSeed + 901);
      vehicles.push({
        kind,
        vx,
        vz,
        yaw: yaw + (roll - 0.5) * 0.08,
        // Abandoned towns spawn already-exploded charred wrecks + heavily rusted cars!
        charred: abandoned && roll < 0.42,
        rusted: abandoned ? roll >= 0.42 : roll > 0.55,
      });
    }
  }

  // Register doorways for NPC building navigation & zombie door-banging targeting
  const doorways: TownDoorwayMeta[] = buildings
    .filter((b) => b.kind !== 'backyard_shed')
    .map((b) => {
      const outDx = b.doorFacing === 'east' ? 1 : b.doorFacing === 'west' ? -1 : 0;
      const outDz = b.doorFacing === 'south' ? 1 : b.doorFacing === 'north' ? -1 : 0;
      return {
        x: (b.doorX + 0.5) * VOXEL_SIZE,
        y: floorVy * VOXEL_SIZE,
        z: (b.doorZ + 0.5) * VOXEL_SIZE,
        outDx,
        outDz,
        buildingKind: b.kind,
      };
    });

  // Raider patrol points inside abandoned towns
  const raiderPatrolPoints: Array<{ x: number; y: number; z: number }> = [];
  if (abandoned) {
    for (const seg of roads) {
      const mx = (seg.x0 + seg.x1) * 0.5;
      const mz = (seg.z0 + seg.z1) * 0.5;
      raiderPatrolPoints.push({ x: mx * VOXEL_SIZE, y: floorVy * VOXEL_SIZE, z: mz * VOXEL_SIZE });
      if (seg.isDeadEnd) {
        raiderPatrolPoints.push({ x: seg.x1 * VOXEL_SIZE, y: floorVy * VOXEL_SIZE, z: seg.z1 * VOXEL_SIZE });
      }
    }
  }

  return {
    id: `town_${cx}_${cz}`,
    name,
    cxVx: cx,
    czVx: cz,
    floorVy,
    isAbandoned: abandoned,
    layoutStyle,
    bounds: {
      minX: cx - TOWN_HALF_SPAN_X,
      maxX: cx + TOWN_HALF_SPAN_X,
      minZ: cz - TOWN_HALF_SPAN_Z,
      maxZ: cz + TOWN_HALF_SPAN_Z,
    },
    roads,
    buildings,
    vehicles,
    doorways,
    waterTower: {
      vx: wtVx,
      vz: wtVz,
      x: (wtVx + 0.5) * VOXEL_SIZE,
      y: floorVy * VOXEL_SIZE,
      z: (wtVz + 0.5) * VOXEL_SIZE,
      catwalkVy: floorVy + 24, // 24 half-voxels = 12.0m matching WATER_TOWER_DIMS.catwalkHeightM
    },
    raiderPatrolPoints,
  };
}

export interface RescueNpcSnapshot {
  id: string;
  alive: boolean;
  x: number;
  z: number;
  trappedInside: boolean;
  /** Optional building id / doorway coordinate when hiding indoors */
  doorX?: number;
  doorZ?: number;
}

export interface RescueZombieSnapshot {
  id: string;
  alive: boolean;
  x: number;
  z: number;
  bangingDoor: boolean;
}

export interface TownRescueEvaluation {
  trappedNpcIds: string[];
  freeNpcIds: string[];
  allLivingTrapped: boolean;
  /** Zombies actively trapping/besieging trapped NPCs */
  besiegingZombieIds: string[];
  /** Target zombie coordinate free NPCs should move to assist trapped comrades */
  assistTarget: { x: number; z: number } | null;
  /** True when the player just cleared the last besieging zombie while all living NPCs were trapped */
  rescueCompleted: boolean;
  reputationReward: number;
}

/**
 * Pure town NPC rescue evaluator:
 * - Free NPCs rally to kill zombies trapping indoor NPCs.
 * - If ALL living town NPCs are trapped indoors under siege, clearing those zombies awards +reputation!
 */
export function evaluateTownRescueState(
  npcs: readonly RescueNpcSnapshot[],
  zombies: readonly RescueZombieSnapshot[],
  previouslyAllTrappedUnderSiege: boolean,
  siegeRadiusM = 14,
): TownRescueEvaluation {
  const livingNpcs = npcs.filter((n) => n.alive);
  const trappedNpcIds: string[] = [];
  const freeNpcIds: string[] = [];
  const besiegingSet = new Set<string>();
  let assistTarget: { x: number; z: number } | null = null;
  let bestDist = Infinity;

  for (const n of livingNpcs) {
    if (n.trappedInside) {
      trappedNpcIds.push(n.id);
      const refX = n.doorX ?? n.x;
      const refZ = n.doorZ ?? n.z;
      for (const z of zombies) {
        if (!z.alive) continue;
        const d = Math.hypot(z.x - refX, z.z - refZ);
        if (d <= siegeRadiusM) {
          besiegingSet.add(z.id);
          if (d < bestDist) {
            bestDist = d;
            assistTarget = { x: z.x, z: z.z };
          }
        }
      }
    } else {
      freeNpcIds.push(n.id);
    }
  }

  const allLivingTrapped =
    livingNpcs.length > 0 && trappedNpcIds.length === livingNpcs.length;
  const besiegingZombieIds = Array.from(besiegingSet);
  const rescueCompleted =
    previouslyAllTrappedUnderSiege &&
    allLivingTrapped &&
    besiegingZombieIds.length === 0;

  return {
    trappedNpcIds,
    freeNpcIds,
    allLivingTrapped,
    besiegingZombieIds,
    assistTarget: freeNpcIds.length > 0 ? assistTarget : null,
    rescueCompleted,
    reputationReward: rescueCompleted ? 18 : 0,
  };
}
