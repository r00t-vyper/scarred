/**
 * Frontier Structures & Survival Landmarks Generator
 *
 * Stamps grounded, original frontier survival POIs:
 * - Smoking Plane Crash Opening Site (crashed bush plane + skeletons + crackable luggage)
 * - Flammable Weed Farms (cannabis rows, drying shed, torch post, explosive fuel barrel, raider turf)
 * - Abandoned Campsites (campfire, crates, log benches)
 * - Galvanized Grain Silos (tall metal cylinder, ladder shaft, loot)
 * - Mobile-Home Trailer Parks (weathered aluminum trailers, broken cars, loot)
 * - Run-Down Suburban Neighborhoods (multiple furnished houses with boarded windows & sheds)
 * - Rare Doomsday Vault Bunkers (underground steel bunker with hatch OR shed+trapdoor+ladder shaft,
 *   fluorescent lights, blast door, and vault-tier military equipment!)
 * - Underground Continuity Vault Reactor Shelters (armored containment hall, coolant sumps, waste drums, ghoul security wing)
 */

import { BLOCK_IDS } from './catalog';
import {
  PrefabCallbacks,
  clearDoorApproach,
  makeContainer,
  makeProp,
  stampBackyardShed,
} from './prefabs';
import { stampProceduralHouse } from './americanBuildings';
import { HalfVoxelWorld, VOXEL_SIZE, WORLD_VY } from './voxelWorld';
import { FIREARM_DISPLAY_LABELS, WorldLootItem, createWorldLootItem } from './worldLoot';
import { generateProceduralCampLayout, generateVaultDungeonLayout } from './worldPolish';
import { InteriorPlacementGuard, boxesOverlap2D, type Box2D, type TownMetadata } from './townLayout';

export interface StructureContext extends PrefabCallbacks {
  world: HalfVoxelWorld;
  seed: number;
  sampleHeight: (vx: number, vz: number) => number;
  sampleSurfaceBlock?: (vx: number, vz: number) => number;
  sampleBiome?: (vx: number, vz: number) => string;
  levelPad: (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    floorY: number,
    clearHeight?: number,
    footingBlock?: number,
    apronOverride?: number,
  ) => void;
  registerLoot: (item: WorldLootItem) => void;
  registerPoi: (poi: {
    name: string;
    x: number;
    y: number;
    z: number;
    role: string;
    kind:
      | 'ranch'
      | 'watchtower'
      | 'town'
      | 'mine'
      | 'farm'
      | 'checkpoint'
      | 'crash'
      | 'weed_farm'
      | 'campsite'
      | 'silo'
      | 'trailer_park'
      | 'suburb'
      | 'vault'
      | 'raider_camp'
      | 'ambulance';
  }) => void;
  registerRaiderCamp: (x: number, y: number, z: number, label: string) => void;
  registerSuburbZone: (x: number, y: number, z: number) => void;
  registerGhoulCave: (x: number, y: number, z: number) => void;
  registerTownMetadata?: (town: TownMetadata) => void;
}

/**
 * 1. Plane Crash Opening Site:
 * Smoking crashed bush plane beside the player's starting clearing, 3 ground skeletons,
 * 5 crackable luggage containers (including Field Wristwatch, med supplies, food, clothing),
 * scorched dirt furrow, and subtle ELT cockpit beacon!
 */
export function stampPlaneCrashSite(ctx: StructureContext, cx: number, cz: number): {
  wakeX: number;
  wakeY: number;
  wakeZ: number;
  beaconX: number;
  beaconY: number;
  beaconZ: number;
} {
  const { world } = ctx;
  // Sample a grid across the fuselage footprint and pick the median height so hills/gullies never create unnatural shelves
  const sampleHeights: number[] = [];
  for (let gx = -10; gx <= 10; gx += 5) {
    for (let gz = -8; gz <= 8; gz += 4) {
      sampleHeights.push(ctx.sampleHeight(cx + gx, cz + gz));
    }
  }
  sampleHeights.sort((a, b) => a - b);
  const baseY = sampleHeights[Math.floor(sampleHeights.length * 0.5)] + 1;
  const naturalGround = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.HIGH_PLAINS_LOAM;

  // Inner flat ellipse directly under fuselage + smooth radial hill-blending skirt (no harsh rectangular cliff cut!)
  const innerRx = 9.5;
  const innerRz = 7.5;
  const outerRx = 18.0;
  const outerRz = 14.5;
  for (let dz = -Math.ceil(outerRz); dz <= Math.ceil(outerRz); dz++) {
    for (let dx = -Math.ceil(outerRx); dx <= Math.ceil(outerRx); dx++) {
      const ex = dx / outerRx;
      const ez = dz / outerRz;
      const dOuter = Math.hypot(ex, ez);
      if (dOuter > 1.0) continue;
      const dInner = Math.hypot(dx / innerRx, dz / innerRz);
      const wx = cx + dx;
      const wz = cz + dz;
      const natH = ctx.sampleHeight(wx, wz) + 1;
      let targetY = baseY;
      if (dInner > 1.0) {
        const t = Math.max(0, Math.min(1, (dOuter - (innerRx / outerRx)) / (1.0 - (innerRx / outerRx))));
        const smooth = t * t * (3 - 2 * t);
        targetY = Math.round(baseY + (natH - baseY) * smooth);
      }
      const surfBlk = dInner <= 1.0 ? naturalGround : (ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(wx, wz) : naturalGround);
      if (targetY > natH) {
        for (let y = natH - 1; y < targetY - 1; y++) {
          world.setBlock(wx, y, wz, BLOCK_IDS.DRY_BENTONITE_CLAY, false);
        }
        world.setBlock(wx, targetY - 1, wz, surfBlk, false);
      } else if (targetY < natH) {
        world.setBlock(wx, targetY - 1, wz, surfBlk, false);
      }
      const clearMax = dInner <= 1.0 ? 12 : 6;
      for (let y = targetY; y < targetY + clearMax; y++) {
        world.setBlock(wx, y, wz, BLOCK_IDS.AIR, false);
      }
    }
  }

  const getGroundYAtWorld = (wx: number, wz: number): number => {
    const vx = Math.round(wx / VOXEL_SIZE);
    const vz = Math.round(wz / VOXEL_SIZE);
    const dInner = Math.hypot((vx - cx) / innerRx, (vz - cz) / innerRz);
    if (dInner <= 1.0) return baseY * VOXEL_SIZE;
    const dOuter = Math.hypot((vx - cx) / outerRx, (vz - cz) / outerRz);
    const natH = ctx.sampleHeight(vx, vz) + 1;
    if (dOuter >= 1.0) return natH * VOXEL_SIZE;
    const t = Math.max(0, Math.min(1, (dOuter - (innerRx / outerRx)) / (1.0 - (innerRx / outerRx))));
    const smooth = t * t * (3 - 2 * t);
    return Math.round(baseY + (natH - baseY) * smooth) * VOXEL_SIZE;
  };

  // Carved impact skid trench along -X approach (snapped trees + scorched furrow into forward fuselage!)
  for (let i = -16; i <= 5; i++) {
    const halfW = i < -10 ? 2 : 3;
    const localBaseY = Math.round(getGroundYAtWorld((cx + i) * VOXEL_SIZE, cz * VOXEL_SIZE) / VOXEL_SIZE);
    for (let w = -halfW; w <= halfW; w++) {
      const distEdge = Math.abs(w);
      if (distEdge <= 1 && i >= -14 && i <= 3) {
        world.setBlock(cx + i, localBaseY - 1, cz + w, BLOCK_IDS.AIR, false);
        world.setBlock(cx + i, localBaseY - 2, cz + w, i > -8 ? BLOCK_IDS.CHARRED_DUFF : BLOCK_IDS.PACKED_RANCH_DIRT, false);
      } else {
        world.setBlock(
          cx + i,
          localBaseY - 1,
          cz + w,
          i > -6 && distEdge <= 2 ? BLOCK_IDS.CHARRED_DUFF : BLOCK_IDS.PACKED_RANCH_DIRT,
          false,
        );
        world.setBlock(cx + i, localBaseY, cz + w, BLOCK_IDS.AIR, false);
      }
    }
  }
  // Snapped pine stumps & fallen trunks flanking the crash approach
  const snappedTrees: Array<[number, number, number]> = [
    [-15, -4, 3],
    [-12, 4, 2],
    [-9, -5, 2],
  ];
  for (const [tx, tz, stumpH] of snappedTrees) {
    const ty = Math.round(getGroundYAtWorld((cx + tx) * VOXEL_SIZE, (cz + tz) * VOXEL_SIZE) / VOXEL_SIZE);
    for (let y = 0; y < stumpH; y++) {
      world.setBlock(cx + tx, ty + y, cz + tz, BLOCK_IDS.LODGEPOLE_LOG, false);
    }
    const btz = tz + (tz < 0 ? 1 : -1);
    const bty = Math.round(getGroundYAtWorld((cx + tx + 1) * VOXEL_SIZE, (cz + btz) * VOXEL_SIZE) / VOXEL_SIZE);
    world.setBlock(cx + tx + 1, bty, cz + btz, BLOCK_IDS.FALLEN_BRANCH_NODE, false);
  }
  // Broken timber debris, loose rocks, scorched impact ring & makeshift SOS rock marker
  const placeOnBlend = (dx: number, dz: number, blk: number) => {
    const py = Math.round(getGroundYAtWorld((cx + dx) * VOXEL_SIZE, (cz + dz) * VOXEL_SIZE) / VOXEL_SIZE);
    world.setBlock(cx + dx, py, cz + dz, blk, false);
  };
  placeOnBlend(-5, 5, BLOCK_IDS.FALLEN_BRANCH_NODE);
  placeOnBlend(4, -6, BLOCK_IDS.GROUND_ROCK_NODE);
  placeOnBlend(-7, -4, BLOCK_IDS.RUBBLE_DEBRIS);
  placeOnBlend(-11, 2, BLOCK_IDS.RUBBLE_DEBRIS);
  placeOnBlend(-13, -2, BLOCK_IDS.RUBBLE_DEBRIS);
  placeOnBlend(-14, 3, BLOCK_IDS.FALLEN_BRANCH_NODE);
  placeOnBlend(-9, 8, BLOCK_IDS.LODGEPOLE_LOG);
  placeOnBlend(-8, 9, BLOCK_IDS.GROUND_ROCK_NODE);
  placeOnBlend(-6, 9, BLOCK_IDS.GROUND_ROCK_NODE);
  placeOnBlend(-8, 7, BLOCK_IDS.MILITARY_SUPPLY_CRATE);
  for (const [rx, rz] of [
    [6, -7],
    [7, -6],
    [8, -7],
    [7, -5],
  ]) {
    placeOnBlend(rx, rz, BLOCK_IDS.GROUND_ROCK_NODE);
  }

  const planeX = cx * VOXEL_SIZE;
  const planeY = baseY * VOXEL_SIZE;
  const planeZ = cz * VOXEL_SIZE;
  ctx.registerProp(makeProp('crashed_plane', planeX, planeY, planeZ, 0.25, 'Crashed Bush Plane SC-482'));

  // 3 Ground Skeleton Meshes seated flush on blended ground height
  const skelPositions: Array<[number, number, number]> = [
    [-4.2, 2.8, 0.8],
    [3.6, -3.6, 2.3],
    [-1.8, -4.4, -1.1],
  ];
  for (const [sdx, sdz, syaw] of skelPositions) {
    const sx = planeX + sdx;
    const sz = planeZ + sdz;
    ctx.registerProp(makeProp('skeleton', sx, getGroundYAtWorld(sx, sz), sz, syaw));
  }

  // Interactive cockpit black box & emergency kit right beside forward cockpit nose
  const boxX = planeX + 2.6;
  const boxZ = planeZ + 1.5;
  ctx.registerContainer(
    makeContainer(
      'footlocker',
      'SC-482 Cockpit Black Box & Flight Kit',
      boxX,
      getGroundYAtWorld(boxX, boxZ),
      boxZ,
      0.25,
      'crash',
    ),
  );

  // Scattered varied suitcases & duffle bags with scarce crash-tier survival gear
  const luggageOffsets: Array<[number, number, string, string, 'luggage' | 'duffle_bag']> = [
    [-2.8, 3.8, 'Cracked Hard-Shell Suitcase', 'burgundy', 'luggage'],
    [2.4, 4.0, 'Rolling Carry-On Case', 'navy', 'luggage'],
    [-4.2, -1.6, 'Scuffed Leather Valise', 'tan', 'luggage'],
    [1.2, -3.9, 'Charcoal Business Trunk', 'charcoal', 'luggage'],
    [-0.9, 4.6, 'Teal Airline Suitcase', 'teal', 'luggage'],
    [4.1, -1.4, 'Olive Expedition Case', 'olive', 'luggage'],
    [-5.0, 2.6, 'Pilot Flight Duffle Bag', 'od_green', 'duffle_bag'],
    [3.8, 2.2, 'Torn Canvas Duffle Bag', 'crimson_gym', 'duffle_bag'],
  ];
  for (let i = 0; i < luggageOffsets.length; i++) {
    const [dx, dz, label, variant, kind] = luggageOffsets[i];
    const lx = planeX + dx;
    const lz = planeZ + dz;
    const ly = getGroundYAtWorld(lx, lz);
    ctx.registerContainer(makeContainer(kind, label, lx, ly, lz, i * 1.15, 'crash', true, variant));
  }

  // Scarce emergency crash-site pickups (NO free firearms or bikes at spawn!)
  const crashPickups: Array<{ dx: number; dz: number; kind: 'ration' | 'bandage' | 'medkit'; label: string }> = [
    { dx: -3.2, dz: 4.5, kind: 'bandage', label: 'Emergency Gauze Roll' },
    { dx: 3.1, dz: 3.1, kind: 'ration', label: 'Airline Emergency Ration Bar' },
    { dx: -4.4, dz: 1.5, kind: 'ration', label: 'Trail Ration Pack' },
  ];
  for (let i = 0; i < crashPickups.length; i++) {
    const p = crashPickups[i];
    ctx.registerLoot(
      createWorldLootItem({
        kind: p.kind,
        x: planeX + p.dx,
        y: planeY,
        z: planeZ + p.dz,
        yaw: i * 0.9,
        label: p.label,
      }),
    );
  }

  ctx.registerPoi({
    name: 'SC-482 Plane Crash Site',
    x: planeX,
    y: planeY,
    z: planeZ,
    role: 'Crash Wreckage, ELT Beacon & Luggage',
    kind: 'crash',
  });

  const wakeVx = cx - 4;
  const wakeVz = cz + 6;
  const wakeY = baseY * VOXEL_SIZE;
  return {
    wakeX: wakeVx * VOXEL_SIZE,
    wakeY,
    wakeZ: wakeVz * VOXEL_SIZE,
    beaconX: planeX + 1.5,
    beaconY: planeY + 0.8,
    beaconZ: planeZ,
  };
}

/**
 * 2. Flammable Backcountry Weed Farm (with crops that burn into persistent smoldering BURNT_CROP + Raider turf!)
 */
export function stampWeedFarm(ctx: StructureContext, cx: number, cz: number, title: string): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const naturalGround = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.HIGH_PLAINS_LOAM;
  ctx.levelPad(cx - 12, cz - 10, cx + 12, cz + 10, baseY, 16, naturalGround);

  // Split-rail fenced crop plot
  for (let x = cx - 10; x <= cx + 10; x++) {
    if (Math.abs(x - cx) > 1) {
      world.setBlock(x, baseY, cz - 8, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
      world.setBlock(x, baseY, cz + 8, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    }
  }
  for (let z = cz - 8; z <= cz + 8; z++) {
    world.setBlock(cx - 10, baseY, z, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    world.setBlock(cx + 10, baseY, z, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
  }

  // Rows of flammable Wild Hemp / Cannabis crops
  for (let x = cx - 8; x <= cx + 4; x += 2) {
    for (let z = cz - 6; z <= cz + 6; z += 2) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.HIGH_PLAINS_LOAM, false);
      world.setBlock(x, baseY, z, BLOCK_IDS.CANNABIS_CROP, false);
    }
  }

  // Drying shed + V10 greenhouse glass frame, irrigation trough, sandbag lookout & explosive barrel
  stampBackyardShed(world, cx + 5, cz - 5, baseY, ctx, false, naturalGround);
  world.setBlock(cx + 5, baseY, cz + 5, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
  world.setBlock(cx + 3, baseY, cz + 6, BLOCK_IDS.TORCH_POST, false);
  // Simple timber & glass lean-to greenhouse frame sheltering west crop row
  for (let gz = cz - 6; gz <= cz - 2; gz++) {
    world.setBlock(cx - 8, baseY + 2, gz, BLOCK_IDS.GLASS_CLEAR, false);
    world.setBlock(cx - 6, baseY + 2, gz, BLOCK_IDS.GLASS_CLEAR, false);
    world.setBlock(cx - 7, baseY + 3, gz, BLOCK_IDS.GLASS_CLEAR, false);
  }
  world.setBlock(cx - 8, baseY, cz - 6, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx - 8, baseY + 1, cz - 6, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx - 6, baseY, cz - 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx - 6, baseY + 1, cz - 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  // Rainwater irrigation trough + raider sandbag defensive line
  world.setBlock(cx - 2, baseY, cz + 5, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx - 1, baseY, cz + 5, BLOCK_IDS.SNOWMELT_WATER, false);
  world.setBlock(cx, baseY, cz + 5, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx + 2, baseY, cz + 7, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(cx + 3, baseY, cz + 7, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(cx + 4, baseY, cz + 7, BLOCK_IDS.SANDBAG_BARRICADE, false);

  ctx.registerContainer(
    makeContainer(
      'crate',
      'Hemp Harvest Stash Crate',
      (cx + 7.5) * VOXEL_SIZE,
      baseY * VOXEL_SIZE,
      (cz - 2.5) * VOXEL_SIZE,
      0.5,
      'military',
    ),
  );
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'gun',
      x: (cx + 7.2) * VOXEL_SIZE,
      y: baseY * VOXEL_SIZE,
      z: (cz + 3.0) * VOXEL_SIZE,
      yaw: 0.7,
      label: FIREARM_DISPLAY_LABELS.wpn_dbl_12ga,
      weaponCode: 'wpn_dbl_12ga',
    }),
  );

  ctx.registerRaiderCamp(cx * VOXEL_SIZE, baseY * VOXEL_SIZE, cz * VOXEL_SIZE, title);
  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: 'Flammable Hemp Farm & Raider Outpost',
    kind: 'weed_farm',
  });
}

/**
 * 3. Abandoned Backcountry Campsite
 * Spawns naturally on the local biome's real ground block (desert sand in badlands, pine duff in forest, etc.)
 * with a pitched Canvas Survival Tent housing a sleepable & pickupable Bedroll.
 */
export function stampCampsite(ctx: StructureContext, cx: number, cz: number, title: string): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const existingSurface = world.getBlock(cx, baseY - 2, cz);
  const naturalGround = ctx.sampleSurfaceBlock
    ? ctx.sampleSurfaceBlock(cx, cz)
    : existingSurface !== BLOCK_IDS.AIR && existingSurface !== BLOCK_IDS.SNOWMELT_WATER
      ? existingSurface
      : BLOCK_IDS.HIGH_PLAINS_LOAM;
  const plan = generateProceduralCampLayout(cx, cz, 'survivor');
  ctx.levelPad(cx - 8, cz - 8, cx + 8, cz + 8, baseY, 12, naturalGround);

  // Central campfire with milled timber seating oriented around it
  world.setBlock(cx, baseY, cz, BLOCK_IDS.CAMPFIRE_HEARTH, false);
  const fireWx = cx * VOXEL_SIZE;
  const fireWz = cz * VOXEL_SIZE;
  const seatOff = (plan.seed % 2 === 0 ? 2 : -2);
  world.setBlock(cx + seatOff, baseY, cz - 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx - seatOff, baseY, cz + 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx + 3, baseY, cz + (plan.seed % 3) - 1, BLOCK_IDS.TORCH_POST, false);
  world.setBlock(cx - 3, baseY, cz + 3, BLOCK_IDS.FALLEN_BRANCH_NODE, false);
  world.setBlock(cx + 4, baseY, cz - 2, BLOCK_IDS.GROUND_ROCK_NODE, false);
  // Stacked spare cribbing timber
  world.setBlock(cx - 4, baseY, cz + 1, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
  if (plan.seed % 3 !== 0) {
    world.setBlock(cx - 4, baseY + 1, cz + 1, BLOCK_IDS.PINE_LUMBER_WALL, false);
  }

  // Procedurally positioned tents (varied A-frame, tan, pup/dome, lean-to tarp, or worn torn variant!)
  for (let i = 0; i < plan.tents.length; i++) {
    const t = plan.tents[i];
    const tx = fireWx + t.dxM;
    const tz = fireWz + t.dzM;
    const ty = baseY * VOXEL_SIZE;
    const tyaw = Math.atan2(fireWx - tx, fireWz - tz) + t.yawOffset;
    const tentProp = makeProp('canvas_tent', tx, ty, tz, tyaw, 'Canvas Survival Tent');
    tentProp.meta = t.style;
    ctx.registerProp(tentProp);
    // Spawn single loose items inside the tent (never containers clipping tent walls!)
    const itemKinds: Array<'ration' | 'bandage' | 'ammo' | 'medkit' | 'water'> = ['ration', 'bandage', 'ammo', 'water', 'medkit'];
    const kPick = itemKinds[(plan.seed + i * 2) % itemKinds.length];
    ctx.registerLoot(
      createWorldLootItem({
        kind: kPick === 'water' ? 'ration' : kPick,
        x: tx + (i === 0 ? 0.25 : -0.2),
        y: ty + 0.04,
        z: tz + 0.15,
        yaw: tyaw + 0.4,
        label:
          kPick === 'bandage'
            ? 'Field Gauze Roll'
            : kPick === 'medkit'
              ? 'Trail First Aid Kit'
              : kPick === 'ammo'
                ? 'Loose Cartridges'
                : 'Trail Ration Pack',
      }),
    );
    if (i === 0 && (plan.seed % 3 === 0)) {
      ctx.registerLoot(
        createWorldLootItem({
          kind: 'bandage',
          x: tx - 0.32,
          y: ty + 0.04,
          z: tz - 0.25,
          yaw: tyaw - 0.5,
          label: 'Sterile Bandage',
        }),
      );
    }
  }

  // Varied camp crates/packs
  for (let i = 0; i < plan.crates.length; i++) {
    const cr = plan.crates[i];
    ctx.registerContainer(
      makeContainer(
        cr.containerKind,
        cr.containerKind === 'footlocker' ? 'Camp Supply Footlocker' : 'Abandoned Hiker Pack',
        fireWx + cr.dxM,
        baseY * VOXEL_SIZE,
        fireWz + cr.dzM,
        cr.yaw,
        cr.containerKind === 'footlocker' ? 'civilian' : 'crash',
      ),
    );
  }

  if (plan.seed % 2 === 0) {
    ctx.registerLoot(
      createWorldLootItem({
        kind: 'gun',
        x: fireWx + 0.85,
        y: baseY * VOXEL_SIZE,
        z: fireWz + 1.2,
        yaw: (plan.seed % 10) * 0.3,
        label: FIREARM_DISPLAY_LABELS.wpn_22lr_trail,
        weaponCode: 'wpn_22lr_trail',
      }),
    );
  }

  ctx.registerPoi({
    name: title,
    x: fireWx,
    y: baseY * VOXEL_SIZE,
    z: fireWz,
    role: 'Backcountry Tent & Campfire',
    kind: 'campsite',
  });
}

/**
 * 3b. Dirty, Violent Procedural Raider Camp
 * Surrounded by rusted barbed wire barricades and impaled survivor heads on sticks,
 * with torn see-through pixel tents, campfire, charred clutter, and mediocre salvage loot.
 */
export function stampRaiderCamp(ctx: StructureContext, cx: number, cz: number, title: string): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const plan = generateProceduralCampLayout(cx, cz, 'raider');
  const fireWx = cx * VOXEL_SIZE;
  const fireWz = cz * VOXEL_SIZE;

  // Dirty trampled mud/dirt center pad
  ctx.levelPad(cx - 10, cz - 10, cx + 10, cz + 10, baseY, 12, BLOCK_IDS.PACKED_RANCH_DIRT);
  for (let dx = -5; dx <= 5; dx++) {
    for (let dz = -5; dz <= 5; dz++) {
      if (dx * dx + dz * dz <= 24 && Math.abs((dx * 17 + dz * 31 + plan.seed) % 5) === 0) {
        world.setBlock(cx + dx, baseY - 1, cz + dz, BLOCK_IDS.RUBBLE_DEBRIS, false);
      }
    }
  }

  // Raider campfire + junk barricades
  world.setBlock(cx, baseY, cz, BLOCK_IDS.CAMPFIRE_HEARTH, false);
  world.setBlock(cx + 2, baseY, cz + 2, BLOCK_IDS.TORCH_POST, false);
  world.setBlock(cx - 3, baseY, cz - 2, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
  world.setBlock(cx + 4, baseY, cz - 3, BLOCK_IDS.RUBBLE_DEBRIS, false);
  world.setBlock(cx - 4, baseY, cz + 3, BLOCK_IDS.SANDBAG_BARRICADE, false);

  // Torn & salvaged tents (mostly alpha-cutout torn holes & patched tarps!) with loose single items inside
  for (let ri = 0; ri < plan.tents.length; ri++) {
    const t = plan.tents[ri];
    const tx = fireWx + t.dxM;
    const tz = fireWz + t.dzM;
    const tyaw = Math.atan2(fireWx - tx, fireWz - tz) + t.yawOffset;
    const tentProp = makeProp('canvas_tent', tx, baseY * VOXEL_SIZE, tz, tyaw, 'Torn Raider Tent');
    tentProp.meta = t.style;
    ctx.registerProp(tentProp);
    ctx.registerLoot(
      createWorldLootItem({
        kind: ri % 2 === 0 ? 'ammo' : 'ration',
        x: tx,
        y: baseY * VOXEL_SIZE + 0.04,
        z: tz,
        yaw: tyaw,
        label: ri % 2 === 0 ? 'Salvaged Ammo Box' : 'Canned Ration',
      }),
    );
  }

  // Impaled survivor heads on sticks (exact same pixel texture as dead body heads!)
  for (let i = 0; i < plan.headStakes.length; i++) {
    const st = plan.headStakes[i];
    const p = makeProp('head_on_stake', fireWx + st.dxM, baseY * VOXEL_SIZE, fireWz + st.dzM, st.yaw, 'Impaled Survivor Head');
    p.meta = String(st.variant);
    ctx.registerProp(p);
  }

  // Rusted barbed wire cheval-de-frise perimeter
  for (const bw of plan.barbedWire) {
    ctx.registerProp(
      makeProp('barbed_wire', fireWx + bw.dxM, baseY * VOXEL_SIZE, fireWz + bw.dzM, bw.yaw, 'Barbed Wire'),
    );
  }

  // Lootable fallen bodies & weathered skeletons around the raider camp
  const bodySpecs: Array<{ kind: 'corpse_survivor' | 'corpse_worker' | 'skeleton'; dx: number; dz: number; yaw: number; label: string }> = [
    { kind: 'corpse_survivor', dx: -2.4, dz: 1.9, yaw: 0.85 + (plan.seed % 5) * 0.2, label: 'Fallen Survivor' },
    { kind: 'skeleton', dx: 2.8, dz: -2.1, yaw: -1.1 + (plan.seed % 3) * 0.4, label: 'Bleached Skeleton' },
    { kind: 'corpse_worker', dx: 1.9, dz: 3.1, yaw: 2.15 - (plan.seed % 4) * 0.25, label: 'Fallen Worker' },
  ];
  for (let i = 0; i < bodySpecs.length; i++) {
    const b = bodySpecs[i];
    if (i === 2 && Math.abs(plan.seed) % 2 === 1) continue;
    ctx.registerProp(
      makeProp(b.kind, fireWx + b.dx, baseY * VOXEL_SIZE, fireWz + b.dz, b.yaw, b.label),
    );
  }

  // Mostly mediocre ("eh") salvage loot crates
  for (const cr of plan.crates) {
    ctx.registerContainer(
      makeContainer(
        cr.containerKind,
        'Raider Scrap Stash',
        fireWx + cr.dxM,
        baseY * VOXEL_SIZE,
        fireWz + cr.dzM,
        cr.yaw,
        'civilian',
      ),
    );
  }

  ctx.registerRaiderCamp(fireWx, baseY * VOXEL_SIZE, fireWz, title);
  ctx.registerPoi({
    name: title,
    x: fireWx,
    y: baseY * VOXEL_SIZE,
    z: fireWz,
    role: 'Hostile Raider Camp',
    kind: 'raider_camp',
  });
}

/**
 * 4. Galvanized Grain Silo (cylindrical metal tower + interior vertical metal ladder + explosive barrel)
 */
export function stampGrainSilo(ctx: StructureContext, cx: number, cz: number, title: string): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const naturalGround = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.HIGH_PLAINS_LOAM;
  ctx.levelPad(cx - 7, cz - 7, cx + 7, cz + 7, baseY, 24, naturalGround);
  // Concrete slab strictly under the circular silo base (never spilling across yard!)
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      if (Math.hypot(dx, dz) <= 4.5) {
        world.setBlock(cx + dx, baseY - 1, cz + dz, BLOCK_IDS.POURED_CONCRETE, false);
      }
    }
  }

  const siloH = 16;
  const r = 4;
  for (let y = 0; y <= siloH; y++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dz);
        if (d >= r - 0.7 && d <= r + 0.45) {
          // Ground doorway on south wall
          if (dz > 2 && Math.abs(dx) <= 1 && y <= 3) continue;
          world.setBlock(cx + dx, baseY + y, cz + dz, BLOCK_IDS.SILO_GALVANIZED_WALL, false);
        }
      }
    }
  }
  // Conical roof dome
  for (let ry = 1; ry <= 4; ry++) {
    const rr = Math.max(0.5, r - ry * 0.9);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.hypot(dx, dz) <= rr + 0.3) {
          world.setBlock(cx + dx, baseY + siloH + ry, cz + dz, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
        }
      }
    }
  }
  // Interior metal ladder mounted flush on north silo wall facing south (+Z, facing=2) with clear headroom hatch
  const ladderZ = cz - 3;
  for (let y = 0; y <= siloH - 2; y++) {
    world.setBlock(cx, baseY + y, ladderZ, BLOCK_IDS.METAL_LADDER, false);
    world.setBlockFacing(cx, baseY + y, ladderZ, 2);
    // Keep climb shaft directly in front of ladder clear up through catwalk height
    world.setBlock(cx, baseY + y, ladderZ + 1, BLOCK_IDS.AIR, false);
  }
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (Math.hypot(dx, dz) <= 2.75) {
        // Leave clear 1x2 entry hatch above ladder so player exits cleanly onto the catwalk
        if (dx === 0 && (dz === -2 || dz === -3)) continue;
        world.setBlock(cx + dx, baseY + siloH - 3, cz + dz, BLOCK_IDS.PINE_FLOOR_PLANK, false);
      }
    }
  }
  // Ensure top landing directly behind/next to ladder is solid and clear overhead
  for (let y = siloH - 2; y <= siloH + 1; y++) {
    world.setBlock(cx, baseY + y, cz - 1, BLOCK_IDS.AIR, false);
    world.setBlock(cx - 1, baseY + y, cz - 2, BLOCK_IDS.AIR, false);
    world.setBlock(cx + 1, baseY + y, cz - 2, BLOCK_IDS.AIR, false);
  }
  // Explosive red barrel outside silo door, V10 auger loading chute & concrete apron, safety posts & hemp bales
  clearDoorApproach(world, cx, baseY, cz + r, 0, 1, 2, 5, naturalGround);
  world.setBlock(cx + 5, baseY, cz + 3, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
  world.setBlock(cx - 5, baseY, cz + 1, BLOCK_IDS.MILITARY_SUPPLY_CRATE, false);
  world.setBlock(cx - 5, baseY, cz + 2, BLOCK_IDS.MILITARY_SUPPLY_CRATE, false);
  world.setBlock(cx + 5, baseY + 1, cz, BLOCK_IDS.SILO_GALVANIZED_WALL, false);
  world.setBlock(cx + 5, baseY + 2, cz, BLOCK_IDS.SILO_GALVANIZED_WALL, false);
  world.setBlock(cx + 6, baseY, cz, BLOCK_IDS.MILITARY_SUPPLY_CRATE, false);
  for (let fx = -2; fx <= 2; fx += 2) {
    world.setBlock(cx + fx, baseY + siloH - 2, cz + 2, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
  }
  // Park truck cleanly clear of the r=4 silo wall & doorway steps, parallel along the south gravel apron
  ctx.registerProp(makeProp('broken_pickup', (cx + 6.5) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 11.4) * VOXEL_SIZE, 0.12, 'Grain Hauler Pickup'));

  ctx.registerContainer(
    makeContainer('crate', 'Silo Feed & Hardware Crate', (cx - 1.5) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 0.5) * VOXEL_SIZE, 0.2, 'civilian'),
  );
  ctx.registerContainer(
    makeContainer('footlocker', 'Rancher Stash Box', (cx + 1.5) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 0.5) * VOXEL_SIZE, 1.3, 'military'),
  );
  ctx.registerRaiderCamp(cx * VOXEL_SIZE, baseY * VOXEL_SIZE, cz * VOXEL_SIZE, title);
  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: 'Galvanized Grain Silo & Overlook',
    kind: 'silo',
  });
}

function parkDetHash(a: number, b: number, seed: number): number {
  let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Places a compact, grounded voxel tree strictly inside its own clear lot (trunk + roots + layered canopy). */
function stampClearLotParkTree(
  world: HalfVoxelWorld,
  tx: number,
  baseY: number,
  tz: number,
  species: 'ponderosa' | 'spruce' | 'aspen',
  height: number,
): void {
  const logId =
    species === 'spruce'
      ? BLOCK_IDS.ENGELMANN_SPRUCE_LOG
      : species === 'aspen'
        ? BLOCK_IDS.QUAKING_ASPEN_LOG
        : BLOCK_IDS.PONDEROSA_LOG;
  const leafId =
    species === 'spruce'
      ? BLOCK_IDS.ENGELMANN_SPRUCE_NEEDLES
      : species === 'aspen'
        ? BLOCK_IDS.QUAKING_ASPEN_LEAVES
        : BLOCK_IDS.PONDEROSA_NEEDLES;

  // Grounded root flare collar on soil ring
  for (const [rx, rz] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    if (world.getBlock(tx + rx, baseY - 1, tz + rz) !== BLOCK_IDS.AIR) {
      world.setBlock(tx + rx, baseY, tz + rz, logId, false);
    }
  }
  // Trunk column
  for (let y = 0; y < height; y++) {
    world.setBlock(tx, baseY + y, tz, logId, false);
  }
  if (species === 'aspen') {
    // Rounded golden-green aspen crown, radius <= 3
    const crownBase = Math.max(4, height - 4);
    for (let dy = 0; dy <= 5; dy++) {
      const r = dy === 0 ? 2 : dy <= 3 ? 3 : dy === 4 ? 2 : 1;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx === 0 && dz === 0 && dy < 4) continue;
          const dist2 = dx * dx + dz * dz;
          if (dist2 > r * r + (dy === 1 || dy === 2 ? 0 : -1)) continue;
          if (Math.abs(dx) === r && Math.abs(dz) === r && (dx + dz + dy) % 2 === 0) continue;
          world.setBlock(tx + dx, baseY + crownBase + dy, tz + dz, leafId, false);
        }
      }
    }
  } else {
    // Layered conical conifer crown, max radius <= 3
    const startY = Math.max(4, Math.floor(height * 0.34));
    const topY = height + 1;
    for (let y = startY; y <= topY; y++) {
      const t = (y - startY) / Math.max(1, topY - startY);
      const layerMod = (y - startY) % 2 === 0 ? 0.5 : -0.35;
      const r = y === topY ? 0 : Math.max(1, Math.min(3, Math.round((1 - t) * 2.8 + layerMod * 0.6)));
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx === 0 && dz === 0 && y < height) continue;
          if (Math.abs(dx) + Math.abs(dz) > r + (r >= 3 ? 1 : 0)) continue;
          world.setBlock(tx + dx, baseY + y, tz + dz, leafId, false);
        }
      }
    }
  }
}

/**
 * 5. Upgraded Mobile-Home Trailer Park
 * - Procedural turning gravel/cracked-asphalt lane with dead-end turnaround spur
 * - Park Office / Laundromat building near the entrance
 * - 5–6 varied single-wide and double-wide trailers with skirting, porches, outward stairs, AC units & pitched tin roofs
 * - Guarded interior furniture (zero wall/overlap/doorway clipping)
 * - Parked weathered/rusted/charred vehicles strictly aligned on driveways
 * - 4–6 scattered clear-lot voxel trees strictly outside all structures, roads & vehicles
 * - Optional abandoned variant with plank barricades & slumped corpses
 */
export function stampTrailerPark(
  ctx: StructureContext,
  cx: number,
  cz: number,
  title: string,
  forceAbandoned?: boolean,
): void {
  const { world } = ctx;
  const seed = ctx.seed;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const naturalGround = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.PACKED_RANCH_DIRT;
  const abandoned =
    typeof forceAbandoned === 'boolean'
      ? forceAbandoned
      : parkDetHash(cx + 19, cz + 29, seed + 6221) < 0.42;
  const layoutVariant = Math.floor(parkDetHash(cx + 7, cz + 13, seed + 3011) * 2);

  // Expanded leveled pad with smooth 14-voxel terrain ramp
  ctx.levelPad(cx - 40, cz - 32, cx + 40, cz + 32, baseY, 22, naturalGround, 14);

  const roadBoxes: Box2D[] = [];
  const buildingBoxes: Box2D[] = [];
  const vehicleBoxes: Box2D[] = [];
  const placedTreeBoxes: Box2D[] = [];

  const paintRoadRect = (x0: number, z0: number, x1: number, z1: number, isGravel = false): void => {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    roadBoxes.push({ minX, maxX, minZ, maxZ });
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        const edge = x === minX || x === maxX || z === minZ || z === maxZ;
        const r = parkDetHash(x, z, seed + 911);
        const id = isGravel
          ? r > 0.35
            ? BLOCK_IDS.CREEK_GRAVEL
            : BLOCK_IDS.PACKED_RANCH_DIRT
          : edge && r > 0.55
            ? BLOCK_IDS.CREEK_GRAVEL
            : r > 0.18
              ? BLOCK_IDS.CRACKED_ASPHALT
              : BLOCK_IDS.PACKED_RANCH_DIRT;
        world.setBlock(x, baseY - 1, z, id, false);
        // Ensure no stray debris/foliage sits on road surface
        world.setBlock(x, baseY, z, BLOCK_IDS.AIR, false);
      }
    }
  };

  interface TrailerSpec {
    x0: number;
    z0: number;
    w: number;
    d: number;
    doorSide: 'south' | 'north';
    doubleWide: boolean;
    hasPorch: boolean;
    drivewayX: number; // relative to x0 for side parking apron (or -999 if none)
    drivewaySide: 'west' | 'east' | 'none';
  }

  const trailerSpecs: TrailerSpec[] = [];
  let officeSpec: { x0: number; z0: number; w: number; d: number; doorSide: 'south' | 'north' };
  let signPos: [number, number];
  let lampPositions: Array<[number, number, number]> = [];
  let mailboxPos: [number, number];
  let dumpsterPos: [number, number];
  let campfirePos: [number, number];
  let treeCandidates: Array<[number, number]> = [];

  if (layoutVariant === 0) {
    // Variant 0: South entrance turning into main E-W lane + west bend north + east dead-end turnaround spur
    paintRoadRect(cx - 3, cz + 12, cx + 3, cz + 30, false); // South entry road
    paintRoadRect(cx - 28, cz + 6, cx + 26, cz + 12, false); // Main south cross lane
    paintRoadRect(cx - 28, cz - 14, cx - 22, cz + 12, true); // West bend turning north
    paintRoadRect(cx - 28, cz - 14, cx + 20, cz - 8, true); // North back lane (gravel)
    paintRoadRect(cx + 20, cz - 16, cx + 32, cz - 6, true); // East dead-end cul-de-sac turnaround

    // Office / Laundromat right by the south entry road (east side)
    officeSpec = { x0: cx + 7, z0: cz + 15, w: 12, d: 8, doorSide: 'north' };

    // 6 varied mobile homes arranged around the turning lanes with generous spacing
    trailerSpecs.push(
      { x0: cx - 18, z0: cz - 27, w: 14, d: 9, doorSide: 'south', doubleWide: true, hasPorch: true, drivewayX: 16, drivewaySide: 'east' },
      { x0: cx + 5, z0: cz - 26, w: 13, d: 6, doorSide: 'south', doubleWide: false, hasPorch: true, drivewayX: 15, drivewaySide: 'east' },
      { x0: cx - 16, z0: cz - 4, w: 13, d: 6, doorSide: 'south', doubleWide: false, hasPorch: false, drivewayX: -5, drivewaySide: 'west' },
      { x0: cx + 4, z0: cz - 4, w: 14, d: 6, doorSide: 'north', doubleWide: false, hasPorch: true, drivewayX: 16, drivewaySide: 'east' },
      { x0: cx - 22, z0: cz + 16, w: 14, d: 8, doorSide: 'north', doubleWide: true, hasPorch: true, drivewayX: -6, drivewaySide: 'west' },
      { x0: cx + 23, z0: cz + 15, w: 13, d: 6, doorSide: 'north', doubleWide: false, hasPorch: false, drivewayX: 0, drivewaySide: 'none' },
    );

    signPos = [cx - 5, cz + 27];
    mailboxPos = [cx + 5, cz + 14];
    dumpsterPos = [cx + 33, cz - 12];
    campfirePos = [cx - 33, cz + 1];
    lampPositions = [
      [cx - 4.2, cz + 13.5, Math.PI * 0.5],
      [cx - 21.0, cz + 4.8, -Math.PI * 0.5],
      [cx + 12.0, cz + 4.8, -Math.PI * 0.5],
      [cx - 10.0, cz - 7.0, Math.PI * 0.5],
      [cx + 21.0, cz - 7.0, -Math.PI * 0.5],
    ];
    treeCandidates = [
      [cx - 33, cz - 23],
      [cx - 33, cz + 23],
      [cx + 33, cz + 3],
      [cx + 33, cz - 24],
      [cx + 1, cz - 24],
      [cx - 12, cz + 29],
      [cx + 18, cz + 28],
      [cx - 34, cz - 7],
    ];
  } else {
    // Variant 1: East-west park drive curving into north spur + west dead-end turnaround bulb
    paintRoadRect(cx - 28, cz - 3, cx + 24, cz + 3, false); // Central park street
    paintRoadRect(cx - 36, cz - 8, cx - 26, cz + 8, true); // West dead-end cul-de-sac
    paintRoadRect(cx - 4, cz - 26, cx + 2, cz + 3, true); // North dead-end spur
    paintRoadRect(cx + 18, cz - 3, cx + 24, cz + 29, false); // East entrance leg south

    officeSpec = { x0: cx + 27, z0: cz + 10, w: 10, d: 8, doorSide: 'north' };

    trailerSpecs.push(
      { x0: cx - 23, z0: cz - 19, w: 14, d: 9, doorSide: 'south', doubleWide: true, hasPorch: true, drivewayX: -5, drivewaySide: 'west' },
      { x0: cx + 7, z0: cz - 20, w: 13, d: 6, doorSide: 'south', doubleWide: false, hasPorch: true, drivewayX: 15, drivewaySide: 'east' },
      { x0: cx + 25, z0: cz - 19, w: 12, d: 6, doorSide: 'south', doubleWide: false, hasPorch: false, drivewayX: 0, drivewaySide: 'none' },
      { x0: cx - 22, z0: cz + 10, w: 13, d: 6, doorSide: 'north', doubleWide: false, hasPorch: true, drivewayX: -5, drivewaySide: 'west' },
      { x0: cx - 2, z0: cz + 10, w: 14, d: 9, doorSide: 'north', doubleWide: true, hasPorch: true, drivewayX: -5, drivewaySide: 'west' },
    );

    signPos = [cx + 16, cz + 26];
    mailboxPos = [cx + 16, cz + 12];
    dumpsterPos = [cx - 34, cz - 11];
    campfirePos = [cx - 32, cz + 18];
    lampPositions = [
      [cx + 16.8, cz + 18.0, -Math.PI * 0.5],
      [cx - 10.0, cz - 4.2, -Math.PI * 0.5],
      [cx + 12.0, cz - 4.2, -Math.PI * 0.5],
      [cx - 5.2, cz - 18.0, 0],
      [cx - 25.0, cz + 4.2, Math.PI * 0.5],
    ];
    treeCandidates = [
      [cx - 33, cz - 23],
      [cx - 13, cz - 27],
      [cx + 13, cz - 27],
      [cx + 33, cz - 27],
      [cx - 33, cz + 25],
      [cx - 14, cz + 25],
      [cx + 8, cz + 26],
      [cx + 33, cz + 25],
    ];
  }

  // Paint driveway pads & register vehicle parking spots clear of roads/trailers
  const trailerSidingVariants = [
    BLOCK_IDS.TRAILER_SIDING,
    BLOCK_IDS.HOUSE_SIDING_CREAM,
    BLOCK_IDS.HOUSE_SIDING_SAGE,
    BLOCK_IDS.HOUSE_SIDING_SAND,
    BLOCK_IDS.HOUSE_SIDING_SLATE,
  ];

  // Helper to stamp optional plank barricades flush on exterior face
  const barricadeOpening = (vx: number, vy: number, vz: number, facing: 0 | 1): void => {
    world.setBlock(vx, vy, vz, BLOCK_IDS.PLANK_BARRICADE, false);
    world.setBlockFacing(vx, vy, vz, facing);
  };

  // --- Stamp Park Office / Laundromat ---
  {
    const { x0, z0, w, d, doorSide } = officeSpec;
    const x1 = x0 + w - 1;
    const z1 = z0 + d - 1;
    buildingBoxes.push({ minX: x0 - 1, maxX: x1 + 1, minZ: z0 - 2, maxZ: z1 + 2 });
    const doorZ = doorSide === 'south' ? z1 : z0;
    const doorOut = doorSide === 'south' ? 1 : -1;
    const doorX = Math.floor((x0 + x1) * 0.5);
    const guard = new InteriorPlacementGuard(x0, z0, x1, z1, baseY, 1.05);
    guard.addKeepOutVoxels(doorX - 1, Math.min(doorZ, doorZ - doorOut * 2), doorX + 2, Math.max(doorZ, doorZ - doorOut * 2));

    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        world.setBlock(x, baseY - 1, z, BLOCK_IDS.POURED_CONCRETE, false);
        for (let y = 0; y <= 5; y++) {
          const onWall = x === x0 || x === x1 || z === z0 || z === z1;
          if (y === 5) {
            if (z === z0 || z === z1) {
              world.setBlock(x, baseY + y, z, BLOCK_IDS.SLATE_ROOF_SLAB, false);
              world.setSlabHalf(x, baseY + y, z, 'top');
            } else {
              world.setBlock(x, baseY + y, z, BLOCK_IDS.SLATE_ROOF_SLAB, false);
              world.setSlabHalf(x, baseY + y, z, 'bottom');
            }
          } else if (onWall) {
            const isCorner = (x === x0 || x === x1) && (z === z0 || z === z1);
            const isDoor = z === doorZ && (x === doorX || x === doorX + 1) && y <= 3;
            const isWindow =
              y === 2 &&
              (z === z0 || z === z1) &&
              (x === x0 + 2 || x === x0 + 3 || x === x1 - 3 || x === x1 - 2);
            if (isDoor) {
              world.setBlock(x, baseY + y, z, BLOCK_IDS.IRON_DOOR_CLOSED, false);
            } else if (isWindow) {
              world.setBlock(x, baseY + y, z, BLOCK_IDS.GLASS_CLEAR, false);
            } else if (isCorner) {
              world.setBlock(x, baseY + y, z, BLOCK_IDS.REINFORCED_CONCRETE, false);
            } else {
              world.setBlock(x, baseY + y, z, BLOCK_IDS.HOUSE_SIDING_CREAM, false);
            }
          } else {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
          }
        }
      }
    }
    world.setBlock(doorX, baseY + 4, doorZ, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    world.setBlock(doorX, baseY + 4, Math.floor((z0 + z1) * 0.5), BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    clearDoorApproach(world, doorX, baseY, doorZ, 0, doorOut, 2, 4, BLOCK_IDS.CREEK_GRAVEL);
    // Small roof vent pipe
    world.setBlock(x0 + 2, baseY + 6, z0 + 2, BLOCK_IDS.WATER_TOWER_PIPE, false);

    // Guarded office/laundromat furniture
    const backZ = doorSide === 'south' ? z0 + 1.8 : z1 - 1.8;
    const offItems = [
      makeContainer('dresser', 'Park Office Counter', (x0 + 2.4) * VOXEL_SIZE, baseY * VOXEL_SIZE, backZ * VOXEL_SIZE, 0, 'civilian'),
      makeContainer('grocery_shelf', 'Laundromat Supply Rack', (x1 - 2.6) * VOXEL_SIZE, baseY * VOXEL_SIZE, backZ * VOXEL_SIZE, 0, 'grocery'),
      makeContainer('ambulance_med', 'Park First-Aid Cabinet', (x0 + 5.2) * VOXEL_SIZE, baseY * VOXEL_SIZE, backZ * VOXEL_SIZE, 0, 'medical'),
      makeContainer('crate', 'Maintenance Crate', (x0 + 2.4) * VOXEL_SIZE, baseY * VOXEL_SIZE, ((z0 + z1) * 0.5) * VOXEL_SIZE, 0, 'civilian'),
    ];
    for (const c of offItems) {
      guard.tryRegister(world, c, ctx.registerContainer);
    }
    if (abandoned) {
      const outZ = doorZ + doorOut;
      const bFace: 0 | 1 = doorOut > 0 ? 0 : 1;
      for (let by = 0; by <= 2; by++) {
        barricadeOpening(doorX, baseY + by, outZ, bFace);
        barricadeOpening(doorX + 1, baseY + by, outZ, bFace);
      }
      barricadeOpening(x0 + 2, baseY + 2, outZ, bFace);
      barricadeOpening(x1 - 2, baseY + 2, outZ, bFace);
      ctx.registerProp(
        makeProp(
          parkDetHash(x0, z0, seed + 88) > 0.68 ? 'skeleton' : 'corpse_survivor',
          (x0 + 2.4) * VOXEL_SIZE,
          baseY * VOXEL_SIZE,
          (doorSide === 'south' ? z0 + 1.6 : z1 - 1.6) * VOXEL_SIZE,
          doorSide === 'south' ? 0 : Math.PI,
          undefined,
          'slumped_wall',
        ),
      );
    }
    ctx.registerProp(makeProp('street_sign', doorX * VOXEL_SIZE, baseY * VOXEL_SIZE, (doorZ + doorOut * 2) * VOXEL_SIZE, 0, 'OFFICE'));
  }

  // --- Stamp 5–6 Varied Mobile-Home Trailers ---
  const vehicleChoices: Array<'broken_pickup' | 'broken_sedan'> = ['broken_pickup', 'broken_sedan'];
  for (let t = 0; t < trailerSpecs.length; t++) {
    const spec = trailerSpecs[t];
    const tx0 = spec.x0;
    const tz0 = spec.z0;
    const tx1 = tx0 + spec.w - 1;
    const tz1 = tz0 + spec.d - 1;
    const doorZ = spec.doorSide === 'south' ? tz1 : tz0;
    const doorOut = spec.doorSide === 'south' ? 1 : -1;
    const stairFacing: 0 | 1 = spec.doorSide === 'south' ? 0 : 1;
    const doorX = tx0 + Math.floor(spec.w * 0.42);
    const sidingBlock =
      trailerSidingVariants[((Math.abs(tx0 * 7 + tz0 * 13) + t * 3 + seed) >>> 0) % trailerSidingVariants.length];
    const wallTopY = spec.doubleWide ? 5 : 4;

    buildingBoxes.push({
      minX: tx0 - 1,
      maxX: tx1 + 1,
      minZ: tz0 - (spec.doorSide === 'north' && spec.hasPorch ? 3 : 2),
      maxZ: tz1 + (spec.doorSide === 'south' && spec.hasPorch ? 3 : 2),
    });

    const guard = new InteriorPlacementGuard(tx0, tz0, tx1, tz1, baseY + 1, 1.05);
    guard.addKeepOutVoxels(doorX - 1, Math.min(doorZ, doorZ - doorOut * 2), doorX + 2, Math.max(doorZ, doorZ - doorOut * 2));

    for (let x = tx0; x <= tx1; x++) {
      for (let z = tz0; z <= tz1; z++) {
        // Skirting / cinderblock foundation plinth
        world.setBlock(x, baseY, z, BLOCK_IDS.CINDERBLOCK_WALL, false);
        for (let y = 1; y <= wallTopY; y++) {
          const onWall = x === tx0 || x === tx1 || z === tz0 || z === tz1;
          if (!onWall) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
            continue;
          }
          const isCorner = (x === tx0 || x === tx1) && (z === tz0 || z === tz1);
          const isDoor = z === doorZ && (x === doorX || x === doorX + 1) && y <= 4;
          const isWinFrontBack =
            y === 3 &&
            (z === tz0 || z === tz1) &&
            (x === tx0 + 2 || x === tx1 - 2 || (spec.doubleWide && x === tx1 - 3));
          const isWinEnd = y === 3 && (x === tx0 || x === tx1) && z === Math.floor((tz0 + tz1) * 0.5);
          if (isDoor) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.PINE_DOOR_PANEL, false);
          } else if (isWinFrontBack || isWinEnd) {
            const boarded = abandoned || (t === 1 && parkDetHash(x, z, seed + 55) > 0.5);
            world.setBlock(x, baseY + y, z, boarded ? BLOCK_IDS.BOARDED_WINDOW : BLOCK_IDS.GLASS_CLEAR, false);
          } else if (isCorner && spec.doubleWide) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.PINE_TIMBER_POST, false);
          } else {
            world.setBlock(x, baseY + y, z, sidingBlock, false);
          }
        }
        // Pitched roof with top-half eaves & bottom-half inner cap slabs
        const roofY = baseY + wallTopY + 1;
        if (z === tz0 || z === tz1) {
          world.setBlock(x, roofY, z, BLOCK_IDS.SLATE_ROOF_SLAB, false);
          world.setSlabHalf(x, roofY, z, 'top');
        } else if (spec.doubleWide && Math.abs(z - (tz0 + tz1) * 0.5) <= 1.1) {
          world.setBlock(x, roofY, z, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
          world.setBlock(x, roofY + 1, z, BLOCK_IDS.SLATE_ROOF_SLAB, false);
          world.setSlabHalf(x, roofY + 1, z, 'bottom');
        } else {
          world.setBlock(x, roofY, z, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
        }
      }
    }

    // Small roof AC unit + interior ceiling light
    world.setBlock(tx0 + 3, baseY + wallTopY + 2, Math.floor((tz0 + tz1) * 0.5), BLOCK_IDS.CINDERBLOCK_WALL, false);
    world.setBlock(doorX, baseY + wallTopY, Math.floor((tz0 + tz1) * 0.5), BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);

    // Front porch deck + awning + outward-facing stairs
    if (spec.hasPorch) {
      const porchZ = doorZ + doorOut;
      const stairZ = doorZ + doorOut * 2;
      for (let px = doorX - 1; px <= doorX + 2; px++) {
        world.setBlock(px, baseY, porchZ, BLOCK_IDS.PINE_FLOOR_PLANK, false);
        // Porch awning overhang above doorway
        world.setBlock(px, baseY + wallTopY, porchZ, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
      }
      world.setBlock(doorX - 1, baseY + 1, porchZ, BLOCK_IDS.PINE_TIMBER_POST, false);
      world.setBlock(doorX - 1, baseY + 2, porchZ, BLOCK_IDS.PINE_TIMBER_POST, false);
      world.setBlock(doorX - 1, baseY + 3, porchZ, BLOCK_IDS.PINE_TIMBER_POST, false);
      world.setBlock(doorX + 2, baseY + 1, porchZ, BLOCK_IDS.PINE_TIMBER_POST, false);
      world.setBlock(doorX + 2, baseY + 2, porchZ, BLOCK_IDS.PINE_TIMBER_POST, false);
      world.setBlock(doorX + 2, baseY + 3, porchZ, BLOCK_IDS.PINE_TIMBER_POST, false);
      world.setBlock(doorX, baseY, stairZ, BLOCK_IDS.PINE_STAIRS, false);
      world.setBlockFacing(doorX, baseY, stairZ, stairFacing);
      world.setBlock(doorX + 1, baseY, stairZ, BLOCK_IDS.PINE_STAIRS, false);
      world.setBlockFacing(doorX + 1, baseY, stairZ, stairFacing);
      clearDoorApproach(world, doorX, baseY + 1, porchZ, 0, doorOut, 2, 5, BLOCK_IDS.CREEK_GRAVEL);
    } else {
      const stairZ = doorZ + doorOut;
      world.setBlock(doorX, baseY, stairZ, BLOCK_IDS.CONCRETE_STAIRS, false);
      world.setBlockFacing(doorX, baseY, stairZ, stairFacing);
      world.setBlock(doorX + 1, baseY, stairZ, BLOCK_IDS.CONCRETE_STAIRS, false);
      world.setBlockFacing(doorX + 1, baseY, stairZ, stairFacing);
      clearDoorApproach(world, doorX, baseY + 1, doorZ, 0, doorOut, 2, 4, BLOCK_IDS.CREEK_GRAVEL);
    }

    // Small propane tank behind the trailer (strictly outside wall)
    const tankZ = spec.doorSide === 'south' ? tz0 - 1 : tz1 + 1;
    world.setBlock(tx0 + 1, baseY, tankZ, BLOCK_IDS.WATER_TOWER_PIPE, false);

    // Guarded interior trailer furniture (zero clipping into walls or each other!)
    const fY = (baseY + 1) * VOXEL_SIZE;
    const midZ = (tz0 + tz1) * 0.5;
    const candidatesFurn = [
      makeContainer('dresser', `Trailer #${t + 1} Dresser`, (tx0 + 2.1) * VOXEL_SIZE, fY, (midZ - (spec.doubleWide ? 1.2 : 0.2)) * VOXEL_SIZE, 0, 'civilian'),
      makeContainer('bed', `Trailer #${t + 1} Bunk`, (tx1 - 2.3) * VOXEL_SIZE, fY, midZ * VOXEL_SIZE, 0, 'civilian', false),
    ];
    if (spec.doubleWide) {
      candidatesFurn.push(
        makeContainer('couch', `Trailer #${t + 1} Sofa`, (tx0 + 3.4) * VOXEL_SIZE, fY, (midZ + 1.8) * VOXEL_SIZE, spec.doorSide === 'south' ? Math.PI : 0, 'civilian', false),
        makeContainer('crate', `Trailer #${t + 1} Supply Crate`, (tx1 - 5.2) * VOXEL_SIZE, fY, (midZ - 1.6) * VOXEL_SIZE, 0, 'grocery'),
      );
    }
    for (const c of candidatesFurn) {
      guard.tryRegister(world, c, ctx.registerContainer);
    }

    // Abandoned barricades & slumped corpses
    if (abandoned) {
      const bOutZ = doorZ + doorOut;
      if (!spec.hasPorch) {
        for (let by = 1; by <= 3; by++) {
          barricadeOpening(doorX, baseY + by, bOutZ, stairFacing);
          barricadeOpening(doorX + 1, baseY + by, bOutZ, stairFacing);
        }
      }
      if (parkDetHash(tx0, tz0, seed + 412) > 0.52) {
        ctx.registerProp(
          makeProp(
            parkDetHash(tx0 + 3, tz0, seed + 99) > 0.72 ? 'skeleton' : 'corpse_survivor',
            (tx0 + 2.4) * VOXEL_SIZE,
            fY,
            (spec.doorSide === 'south' ? tz0 + 1.6 : tz1 - 1.6) * VOXEL_SIZE,
            spec.doorSide === 'south' ? 0 : Math.PI,
            undefined,
            'slumped_wall',
          ),
        );
      }
    }

    // Parked weathered/rusted/charred vehicle strictly on gravel driveway beside trailer
    if (spec.drivewaySide !== 'none') {
      const vx = spec.drivewaySide === 'east' ? tx1 + 4 : tx0 - 4;
      const vz = Math.floor((tz0 + tz1) * 0.5);
      const vehBox: Box2D = { minX: vx - 2.4, maxX: vx + 2.4, minZ: vz - 3.6, maxZ: vz + 3.6 };
      const hitsRoad = roadBoxes.some((r) => boxesOverlap2D(vehBox, r, 0));
      const hitsBldg = buildingBoxes.some((b) => boxesOverlap2D(vehBox, b, 0));
      const hitsVeh = vehicleBoxes.some((v) => boxesOverlap2D(vehBox, v, 0.5));
      if (!hitsRoad && !hitsBldg && !hitsVeh) {
        vehicleBoxes.push(vehBox);
        for (let px = Math.floor(vx - 2); px <= Math.ceil(vx + 2); px++) {
          for (let pz = Math.floor(vz - 3); pz <= Math.ceil(vz + 3); pz++) {
            world.setBlock(px, baseY - 1, pz, BLOCK_IDS.CREEK_GRAVEL, false);
          }
        }
        const vKind = vehicleChoices[t % vehicleChoices.length];
        const charred = abandoned && t % 3 === 1;
        const rusted = !charred && (abandoned || t % 2 === 0);
        ctx.registerProp(
          makeProp(
            vKind,
            vx * VOXEL_SIZE,
            baseY * VOXEL_SIZE,
            vz * VOXEL_SIZE,
            spec.doorSide === 'south' ? 0.04 : Math.PI - 0.04,
            charred ? 'Burned-Out Wreck' : rusted ? 'Rusted Park Vehicle' : 'Parked Compact',
            charred ? 'charred' : rusted ? 'rusted' : undefined,
          ),
        );
      }
    }
  }

  // --- Shared Park Props (sign, lamps, mailbox cluster, dumpster, campfire ring, fuel barrel) ---
  ctx.registerProp(makeProp('street_sign', signPos[0] * VOXEL_SIZE, baseY * VOXEL_SIZE, signPos[1] * VOXEL_SIZE, 0, 'TRAILER CT'));
  for (const [lx, lz, yaw] of lampPositions) {
    ctx.registerProp(makeProp('street_lamp', lx * VOXEL_SIZE, baseY * VOXEL_SIZE, lz * VOXEL_SIZE, yaw));
  }
  // Mailbox cluster on wooden post
  world.setBlock(mailboxPos[0], baseY, mailboxPos[1], BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(mailboxPos[0] + 1, baseY, mailboxPos[1], BLOCK_IDS.CINDERBLOCK_WALL, false);
  // Dumpster / salvage corner
  world.setBlock(dumpsterPos[0], baseY, dumpsterPos[1], BLOCK_IDS.STRUCTURAL_STEEL_BEAM, false);
  world.setBlock(dumpsterPos[0] + 1, baseY, dumpsterPos[1], BLOCK_IDS.MILITARY_SUPPLY_CRATE, false);
  world.setBlock(dumpsterPos[0] + 1, baseY, dumpsterPos[1] + 1, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
  // Courtyard campfire & log benches
  world.setBlock(campfirePos[0], baseY, campfirePos[1], BLOCK_IDS.CAMPFIRE_HEARTH, false);
  world.setBlock(campfirePos[0] - 2, baseY, campfirePos[1], BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(campfirePos[0] - 2, baseY, campfirePos[1] + 1, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(campfirePos[0] + 2, baseY, campfirePos[1], BLOCK_IDS.PINE_TIMBER_POST, false);

  // Grounded survival loot around park courtyard
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'ration',
      x: (campfirePos[0] + 1.4) * VOXEL_SIZE,
      y: baseY * VOXEL_SIZE,
      z: (campfirePos[1] + 1.6) * VOXEL_SIZE,
      yaw: 0.4,
      label: 'Canned Trail Ration',
    }),
  );
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'drink',
      x: (campfirePos[0] - 1.2) * VOXEL_SIZE,
      y: baseY * VOXEL_SIZE,
      z: (campfirePos[1] + 1.8) * VOXEL_SIZE,
      yaw: 1.2,
      label: 'Purified Water Bottle',
    }),
  );
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'bandage',
      x: (officeSpec.x0 + 3.0) * VOXEL_SIZE,
      y: baseY * VOXEL_SIZE,
      z: (officeSpec.z0 + 3.0) * VOXEL_SIZE,
      yaw: 0.3,
      label: 'Gauze Bandage',
    }),
  );

  // --- Scattered Clear-Lot Voxel Trees (strictly outside ALL roads, trailers, office, porches & vehicles!) ---
  const speciesOrder: Array<'ponderosa' | 'spruce' | 'aspen'> = ['ponderosa', 'aspen', 'spruce'];
  let treesPlaced = 0;
  for (let i = 0; i < treeCandidates.length && treesPlaced < 6; i++) {
    const [tx, tz] = treeCandidates[i];
    const clearBox: Box2D = { minX: tx - 4, maxX: tx + 4, minZ: tz - 4, maxZ: tz + 4 };
    if (roadBoxes.some((r) => boxesOverlap2D(clearBox, r, 1))) continue;
    if (buildingBoxes.some((b) => boxesOverlap2D(clearBox, b, 1))) continue;
    if (vehicleBoxes.some((v) => boxesOverlap2D(clearBox, v, 1))) continue;
    if (placedTreeBoxes.some((prev) => boxesOverlap2D(clearBox, prev, 1))) continue;
    if (Math.hypot(tx - campfirePos[0], tz - campfirePos[1]) < 6) continue;
    if (Math.hypot(tx - dumpsterPos[0], tz - dumpsterPos[1]) < 5) continue;

    placedTreeBoxes.push(clearBox);
    const sp = speciesOrder[((i + layoutVariant + Math.abs(cx + cz)) >>> 0) % speciesOrder.length];
    const h = 9 + Math.floor(parkDetHash(tx, tz, seed + 4441) * 4);
    stampClearLotParkTree(world, tx, baseY, tz, sp, h);
    treesPlaced++;
  }

  ctx.registerSuburbZone(cx * VOXEL_SIZE, baseY * VOXEL_SIZE, cz * VOXEL_SIZE);
  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: abandoned
      ? 'Abandoned Mobile-Home Park (Barricaded Trailers & Salvage)'
      : 'Weathered Mobile-Home Park & Laundromat',
    kind: 'trailer_park',
  });
}

/**
 * 6. Run-Down Suburban Neighborhood (well-spaced houses with picket fences, couches, streetlights & sheds)
 */
export function stampSuburbNeighborhood(ctx: StructureContext, cx: number, cz: number, title: string): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const naturalGround = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.HIGH_PLAINS_LOAM;
  ctx.levelPad(cx - 32, cz - 26, cx + 32, cz + 26, baseY, 16, naturalGround);

  // Crisp continuous concrete sidewalks bordering both sides of the suburban avenue
  for (let x = cx - 31; x <= cx + 31; x++) {
    for (const sz of [cz - 6, cz - 5, cz + 5, cz + 6]) {
      world.setBlock(x, baseY - 1, sz, BLOCK_IDS.POURED_CONCRETE, false);
    }
  }
  // Cracked suburban avenue
  for (let x = cx - 31; x <= cx + 31; x++) {
    for (let z = cz - 4; z <= cz + 4; z++) {
      world.setBlock(x, baseY - 1, z, (x + z) % 5 === 0 ? BLOCK_IDS.CRACKED_ASPHALT : BLOCK_IDS.ASPHALT_HIGHWAY, false);
    }
  }

  const biomeId = ctx.sampleBiome ? ctx.sampleBiome(cx, cz) : 'sage_plains';
  const houseSeed = Math.abs(cx * 31 + cz * 17 + ctx.seed);
  const h1 = stampProceduralHouse(ctx, cx - 28, cz - 22, baseY, houseSeed, biomeId, undefined, naturalGround);
  const h2 = stampProceduralHouse(ctx, cx + 8, cz - 22, baseY, houseSeed + 1, biomeId, undefined, naturalGround);
  stampProceduralHouse(ctx, cx - 28, cz + 9, baseY, houseSeed + 2, biomeId, undefined, naturalGround);
  stampBackyardShed(world, cx + 13, cz + 12, baseY, ctx, false, naturalGround);

  // Clean flush suburban front walkways & driveways connecting BOTH north houses straight to the sidewalk (zero gaps/pits!)
  const connectWalkwayToSidewalk = (hx0: number, hz1: number) => {
    const midDoorX = hx0 + 5; // aligned to front double door / porch center
    for (let dz = hz1 + 1; dz <= cz - 5; dz++) {
      for (let dx = midDoorX; dx <= midDoorX + 1; dx++) {
        const curAtBase = world.getBlock(dx, baseY, dz);
        const keepStairOrDoor =
          curAtBase === BLOCK_IDS.PINE_STAIRS ||
          curAtBase === BLOCK_IDS.PINE_DOOR_PANEL ||
          curAtBase === BLOCK_IDS.PINE_TIMBER_POST;
        for (let py = baseY - 1; py >= Math.max(2, baseY - 4); py--) {
          world.setBlock(dx, py, dz, py === baseY - 1 ? BLOCK_IDS.POURED_CONCRETE : BLOCK_IDS.DRY_BENTONITE_CLAY, false);
        }
        if (!keepStairOrDoor) {
          world.setBlock(dx, baseY, dz, BLOCK_IDS.AIR, false);
        }
        world.setBlock(dx, baseY + 1, dz, BLOCK_IDS.AIR, false);
      }
    }
  };
  connectWalkwayToSidewalk(cx - 28, h1.z1);
  connectWalkwayToSidewalk(cx + 8, h2.z1);

  // Survivor sandbag defense line clear of house doorways & walkways
  world.setBlock(cx - 4, baseY, cz - 7, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(cx - 3, baseY, cz - 7, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(cx - 2, baseY, cz - 7, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(cx - 19, baseY, cz + 6, BLOCK_IDS.RUBBLE_DEBRIS, false);
  world.setBlock(cx + 12, baseY, cz + 10, BLOCK_IDS.MILITARY_SUPPLY_CRATE, false);

  ctx.registerProp(makeProp('broken_sedan', (cx - 6) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 1.6) * VOXEL_SIZE, 0.06, 'Abandoned Sedan'));
  ctx.registerProp(makeProp('broken_pickup', (cx + 14) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 1.6) * VOXEL_SIZE, Math.PI - 0.08, 'Stalled 4x4 Pickup'));
  ctx.registerProp(makeProp('street_sign', (cx - 28) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 5) * VOXEL_SIZE, 0, 'PINE ST'));
  // Orient curb lamps toward the road centerline (north curb -> -PI/2 faces +Z, south curb -> +PI/2 faces -Z)
  ctx.registerProp(makeProp('street_lamp', (cx - 10) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 4.4) * VOXEL_SIZE, -Math.PI * 0.5));
  ctx.registerProp(makeProp('street_lamp', (cx + 4) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 4.4) * VOXEL_SIZE, Math.PI * 0.5));
  ctx.registerProp(makeProp('street_lamp', (cx + 24) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 4.4) * VOXEL_SIZE, -Math.PI * 0.5));
  world.setBlock(cx + 21, baseY, cz - 6, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);

  ctx.registerLoot(
    createWorldLootItem({
      kind: 'gun',
      x: (cx + 16) * VOXEL_SIZE,
      y: baseY * VOXEL_SIZE,
      z: (cz + 15) * VOXEL_SIZE,
      yaw: 0.4,
      label: FIREARM_DISPLAY_LABELS.wpn_trench_1897,
      weaponCode: 'wpn_trench_1897',
    }),
  );

  ctx.registerSuburbZone(cx * VOXEL_SIZE, baseY * VOXEL_SIZE, cz * VOXEL_SIZE);
  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: 'Abandoned Suburb Block (High Infected Density)',
    kind: 'suburb',
  });
}

/**
 * 7. Rare Doomsday Vault Bunker (high-tier military/survival gear underground!)
 * Supports 2 distinct entrance styles:
 * - 'surface_hatch': concrete bunker cap & heavy VAULT_TRAPDOOR directly on the ground
 * - 'hidden_shed': weathered backyard shed concealing a VAULT_TRAPDOOR inside the floor
 */
export function stampVaultBunker(
  ctx: StructureContext,
  cx: number,
  cz: number,
  title: string,
  entranceStyle: 'surface_hatch' | 'hidden_shed',
): void {
  const { world } = ctx;
  const surfY = Math.max(22, ctx.sampleHeight(cx, cz) + 1);
  const layout = generateVaultDungeonLayout(cx, cz, surfY, entranceStyle);
  const naturalGround = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.HIGH_PLAINS_LOAM;

  let entryVx = cx;
  let entryVz = cz;
  if (entranceStyle === 'hidden_shed') {
    ctx.levelPad(cx - 5, cz - 5, cx + 6, cz + 6, surfY, 12, naturalGround);
    const res = stampBackyardShed(world, cx - 3, cz - 3, surfY, ctx, true, naturalGround);
    entryVx = res.hatchVx;
    entryVz = res.hatchVz;
  } else {
    ctx.levelPad(cx - 5, cz - 5, cx + 5, cz + 5, surfY, 10, naturalGround);
    for (let dx = -2; dx <= 3; dx++) {
      for (let dz = -2; dz <= 3; dz++) {
        world.setBlock(cx + dx, surfY - 1, cz + dz, BLOCK_IDS.REINFORCED_CONCRETE, false);
      }
    }
    world.setBlock(cx - 2, surfY, cz - 2, BLOCK_IDS.SANDBAG_BARRICADE, false);
    world.setBlock(cx - 1, surfY, cz - 2, BLOCK_IDS.SANDBAG_BARRICADE, false);
    world.setBlock(cx + 2, surfY, cz - 2, BLOCK_IDS.SANDBAG_BARRICADE, false);
    world.setBlock(cx + 3, surfY, cz - 2, BLOCK_IDS.SANDBAG_BARRICADE, false);
    world.setBlock(cx + 3, surfY, cz + 2, BLOCK_IDS.MILITARY_SUPPLY_CRATE, false);
    world.setBlock(cx - 2, surfY, cz + 2, BLOCK_IDS.TORCH_POST, false);
  }

  // Seal entrance shaft top hatch cleanly & guarantee clear headroom above surface hatch
  for (let dx = 0; dx <= 1; dx++) {
    for (let dz = 0; dz <= 1; dz++) {
      world.setBlock(entryVx + dx, surfY - 1, entryVz + dz, BLOCK_IDS.VAULT_TRAPDOOR_CLOSED, false);
      for (let hy = surfY; hy <= surfY + 3; hy++) {
        const cur = world.getBlock(entryVx + dx, hy, entryVz + dz);
        if (cur !== BLOCK_IDS.AIR && cur !== BLOCK_IDS.PINE_DOOR_PANEL && cur !== BLOCK_IDS.WOOD_TRAPDOOR_CLOSED) {
          world.setBlock(entryVx + dx, hy, entryVz + dz, BLOCK_IDS.AIR, false);
        }
      }
    }
  }

  // Enclosed 2x2 vertical ladder shaft strictly UNDERGROUND (y <= surfY - 2) so the shed above
  // (floor, walls, doorway, roof, porch) AND surface bunker cap remain 100% intact!
  const shaftFloorY = Math.max(layout.floorY, surfY - 7);
  for (let y = shaftFloorY; y <= surfY - 2; y++) {
    for (let dx = -1; dx <= 2; dx++) {
      for (let dz = -1; dz <= 2; dz++) {
        const insideShaft = dx >= 0 && dx <= 1 && dz >= 0 && dz <= 1;
        world.setBlock(
          entryVx + dx,
          y,
          entryVz + dz,
          insideShaft ? BLOCK_IDS.AIR : BLOCK_IDS.VAULT_STEEL_WALL,
          false,
        );
      }
    }
    world.setBlock(entryVx, y, entryVz, BLOCK_IDS.METAL_LADDER, false);
    world.setBlockFacing(entryVx, y, entryVz, 0);
  }

  // Subterranean concrete landing vestibule directly beneath the hatch (ceiling capped at surfY - 2, shaft hole kept open!)
  for (let y = shaftFloorY - 1; y <= Math.min(surfY - 2, shaftFloorY + 5); y++) {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -1; dz <= 2; dz++) {
        const isFloor = y === shaftFloorY - 1;
        const isCeil = y === Math.min(surfY - 2, shaftFloorY + 5);
        const inShaftHole = dx >= 0 && dx <= 1 && dz >= 0 && dz <= 1;
        const isWall = dx === -2 || dx === 2 || dz === -1;
        if (isCeil && inShaftHole) {
          world.setBlock(entryVx + dx, y, entryVz + dz, BLOCK_IDS.AIR, false);
        } else if (isFloor || isCeil) {
          world.setBlock(entryVx + dx, y, entryVz + dz, BLOCK_IDS.REINFORCED_CONCRETE, false);
        } else if (isWall) {
          world.setBlock(entryVx + dx, y, entryVz + dz, BLOCK_IDS.VAULT_STEEL_WALL, false);
        } else if (y === shaftFloorY && dx === 0 && dz === 0) {
          world.setBlock(entryVx, y, entryVz, BLOCK_IDS.METAL_LADDER, false);
          world.setBlockFacing(entryVx, y, entryVz, 0);
        } else {
          world.setBlock(entryVx + dx, y, entryVz + dz, BLOCK_IDS.AIR, false);
        }
      }
    }
  }
  world.setBlock(entryVx + 1, Math.min(surfY - 3, shaftFloorY + 4), entryVz + 1, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);

  // Re-ensure ladder climbs cleanly right up to the underside of the 2x2 vault trapdoor hatch
  for (let y = shaftFloorY; y < surfY - 1; y++) {
    world.setBlock(entryVx, y, entryVz, BLOCK_IDS.METAL_LADDER, false);
    world.setBlockFacing(entryVx, y, entryVz, 0);
  }

  // Wide concrete staircase descending STRICTLY underground (ceiling stays <= surfY - 2, zero breach into shed!)
  const stairs = Math.max(0, shaftFloorY - layout.floorY);
  const stairOriginZ = entryVz + 2;
  for (let s = 0; s <= stairs; s++) {
    const sy = Math.max(layout.floorY, shaftFloorY - s);
    const sz = stairOriginZ + s;
    const ceilY = Math.min(surfY - 2, sy + 5);
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === -2 || dx === 2) {
        for (let dy = -1; dy <= ceilY - sy; dy++) {
          world.setBlock(entryVx + dx, sy + dy, sz, BLOCK_IDS.VAULT_STEEL_WALL, false);
        }
      } else {
        for (let dy = 0; dy < ceilY - sy; dy++) {
          world.setBlock(entryVx + dx, sy + dy, sz, BLOCK_IDS.AIR, false);
        }
        world.setBlock(entryVx + dx, ceilY, sz, BLOCK_IDS.REINFORCED_CONCRETE, false);
        if (s < stairs) {
          world.setBlock(entryVx + dx, sy - 1, sz, BLOCK_IDS.COBBLESTONE_STAIRS, false);
          world.setBlockFacing(entryVx + dx, sy - 1, sz, 0); // descends +Z deeper underground
        } else {
          world.setBlock(entryVx + dx, sy - 1, sz, BLOCK_IDS.REINFORCED_CONCRETE, false);
        }
      }
    }
    if (s % 4 === 2 && ceilY - 1 > sy) {
      world.setBlock(entryVx, ceilY - 1, sz, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    }
  }

  // 1) Carve & texture EVERY procedural dungeon room shell FIRST so corridors always cut cleanly through walls!
  for (const rm of layout.rooms) {
    for (let y = rm.floorY - 1; y <= rm.ceilY + 1; y++) {
      for (let x = rm.x0 - 1; x <= rm.x1 + 1; x++) {
        for (let z = rm.z0 - 1; z <= rm.z1 + 1; z++) {
          const isShell =
            y === rm.floorY - 1 || y === rm.ceilY + 1 ||
            x === rm.x0 - 1 || x === rm.x1 + 1 ||
            z === rm.z0 - 1 || z === rm.z1 + 1;
          if (!isShell) {
            world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
            continue;
          }
          if (rm.hasSludge && y === rm.floorY - 1 && Math.abs(x - rm.centerX) <= 1 && Math.abs(z - rm.centerZ) <= 1) {
            world.setBlock(x, y, z, BLOCK_IDS.NUCLEAR_SLUDGE, false);
          } else if (y === rm.floorY - 1) {
            // Subtle architectural concrete floor pattern with recessed guide runner strip
            const isStrip = x === rm.centerX || z === rm.centerZ;
            world.setBlock(
              x,
              y,
              z,
              isStrip
                ? BLOCK_IDS.REINFORCED_CONCRETE
                : (x + z) % 2 === 0
                  ? BLOCK_IDS.VAULT_STEEL_WALL
                  : BLOCK_IDS.POURED_CONCRETE,
              false,
            );
          } else if (y === rm.ceilY + 1) {
            world.setBlock(x, y, z, BLOCK_IDS.REINFORCED_CONCRETE, false);
          } else {
            // Ribbed bulkhead steel walls with horizontal concrete band trim
            const isRib = (y === rm.floorY + 1 || y === rm.floorY + 4);
            world.setBlock(x, y, z, isRib ? BLOCK_IDS.REINFORCED_CONCRETE : BLOCK_IDS.VAULT_STEEL_WALL, false);
          }
        }
      }
    }
  }

  // 2) Carve EVERY connecting underground corridor AFTER rooms, punching +2 voxels deeper into both ends so ZERO walls ever block entry!
  for (const corr of layout.corridors) {
    const alongX = (corr.x1 - corr.x0) >= (corr.z1 - corr.z0);
    const padX0 = alongX ? corr.x0 - 2 : corr.x0;
    const padX1 = alongX ? corr.x1 + 2 : corr.x1;
    const padZ0 = alongX ? corr.z0 : corr.z0 - 2;
    const padZ1 = alongX ? corr.z1 : corr.z1 + 2;

    for (let y = corr.floorY - 1; y <= corr.ceilY + 1; y++) {
      for (let x = corr.x0 - 1; x <= corr.x1 + 1; x++) {
        for (let z = corr.z0 - 1; z <= corr.z1 + 1; z++) {
          const inside = x >= corr.x0 && x <= corr.x1 && z >= corr.z0 && z <= corr.z1 && y >= corr.floorY && y <= corr.ceilY;
          if (!inside) {
            if (y === corr.floorY - 1) {
              world.setBlock(x, y, z, BLOCK_IDS.REINFORCED_CONCRETE, false);
            } else if (y >= corr.floorY && y <= corr.ceilY && world.getBlock(x, y, z) !== BLOCK_IDS.AIR) {
              world.setBlock(x, y, z, BLOCK_IDS.VAULT_STEEL_WALL, false);
            } else if (y === corr.ceilY + 1) {
              world.setBlock(x, y, z, BLOCK_IDS.REINFORCED_CONCRETE, false);
            }
          }
        }
      }
    }
    // Guarantee wide 3x4 walkable air bore through BOTH corridor mouths & room walls
    for (let y = corr.floorY; y <= Math.max(corr.ceilY, corr.floorY + 3); y++) {
      for (let x = padX0; x <= padX1; x++) {
        for (let z = padZ0; z <= padZ1; z++) {
          world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
        }
      }
    }
    for (let x = padX0; x <= padX1; x++) {
      for (let z = padZ0; z <= padZ1; z++) {
        world.setBlock(x, corr.floorY - 1, z, BLOCK_IDS.REINFORCED_CONCRETE, false);
      }
    }
    const midX = Math.round((corr.x0 + corr.x1) * 0.5);
    const midZ = Math.round((corr.z0 + corr.z1) * 0.5);
    world.setBlock(midX, corr.ceilY, midZ, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
  }

  // 3) Punch grand entrance tunnel & mount true realistic Vault Blast Door at bottom of descending stairs!
  const hub = layout.rooms[0];
  if (hub) {
    const stairEndZ = stairOriginZ + stairs;
    const minEntryZ = Math.min(stairEndZ - 2, hub.z0 - 2);
    const maxEntryZ = hub.z0 + 2;
    for (let y = hub.floorY; y <= hub.floorY + 4; y++) {
      for (let x = entryVx - 1; x <= entryVx + 1; x++) {
        for (let z = minEntryZ; z <= maxEntryZ; z++) {
          world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
        }
      }
    }
    for (let x = entryVx - 1; x <= entryVx + 1; x++) {
      for (let z = minEntryZ; z <= maxEntryZ; z++) {
        world.setBlock(x, hub.floorY - 1, z, BLOCK_IDS.REINFORCED_CONCRETE, false);
      }
    }
    // Mount 3-wide x 4-tall circular heavy vault blast door cleanly inside hub bulkhead wall
    const doorZ = hub.z0 - 1;
    for (let y = hub.floorY; y <= hub.floorY + 3; y++) {
      for (let x = entryVx - 1; x <= entryVx + 1; x++) {
        world.setBlock(x, y, doorZ, BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED, false);
        world.setBlockFacing(x, y, doorZ, 0);
      }
    }
    // Concrete bulkhead arch collar around the circular vault door, sealed cleanly up to hub ceiling
    const collarTop = Math.max(hub.floorY + 4, hub.ceilY);
    for (let y = hub.floorY + 4; y <= collarTop; y++) {
      for (let x = entryVx - 2; x <= entryVx + 2; x++) {
        world.setBlock(x, y, doorZ, BLOCK_IDS.REINFORCED_CONCRETE, false);
      }
    }
  }

  // Final vault entrance clearance pass: guarantee ZERO terrain/shell blocks obstruct the hatch, ladder shaft, or descending stairs
  for (let dx = 0; dx <= 1; dx++) {
    for (let dz = 0; dz <= 1; dz++) {
      for (let y = shaftFloorY; y <= surfY - 2; y++) {
        if (dx === 0 && dz === 0 && y < surfY - 1) continue; // preserve metal ladder spine
        world.setBlock(entryVx + dx, y, entryVz + dz, BLOCK_IDS.AIR, false);
      }
    }
  }
  for (let s = 0; s <= stairs; s++) {
    const sy = Math.max(layout.floorY, shaftFloorY - s);
    const sz = stairOriginZ + s;
    const ceilY = Math.min(surfY - 2, sy + 5);
    for (let dx = -1; dx <= 1; dx++) {
      for (let y = sy; y < ceilY; y++) {
        const cur = world.getBlock(entryVx + dx, y, sz);
        if (cur !== BLOCK_IDS.AIR && cur !== BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED && cur !== BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK) {
          world.setBlock(entryVx + dx, y, sz, BLOCK_IDS.AIR, false);
        }
      }
    }
  }

  // 4) Furnish every room strictly in corners/walls (zero furniture ever blocks doors or corridors!)
  const isClearOfDoors = (rm: (typeof layout.rooms)[number], x: number, z: number): boolean => {
    const ddx = Math.abs(x - rm.doorX);
    const ddz = Math.abs(z - rm.doorZ);
    if (ddx <= 2 && ddz <= 2) return false;
    for (const corr of layout.corridors) {
      if (x >= corr.x0 - 2 && x <= corr.x1 + 2 && z >= corr.z0 - 2 && z <= corr.z1 + 2) return false;
    }
    return true;
  };
  const placePropSafe = (
    rm: (typeof layout.rooms)[number],
    vx: number,
    vz: number,
    kind: Parameters<typeof makeContainer>[0],
    label: string,
    yaw: number,
    pool: Parameters<typeof makeContainer>[6],
    lootable = true,
  ) => {
    if (!isClearOfDoors(rm, vx, vz)) return;
    ctx.registerContainer(
      makeContainer(kind, label, (vx + 0.5) * VOXEL_SIZE, rm.floorY * VOXEL_SIZE, (vz + 0.5) * VOXEL_SIZE, yaw, pool, lootable),
    );
  };

  for (let rIdx = 0; rIdx < layout.rooms.length; rIdx++) {
    const rm = layout.rooms[rIdx];
    const isFinalWing = rIdx === layout.rooms.length - 1;

    // Bright clean fluorescent strip lighting down center & corners
    world.setBlock(rm.centerX, rm.ceilY, rm.centerZ, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    world.setBlock(rm.x0 + 1, rm.ceilY, rm.z0 + 1, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
    world.setBlock(rm.x1 - 1, rm.ceilY, rm.z1 - 1, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);

    // Mount openable interior vault blast doors ONLY on high-security rooms (armory / reactor / final wing)
    if (rIdx > 0 && (rm.kind === 'armory' || rm.kind === 'reactor' || isFinalWing)) {
      const dxMin = rm.doorAxis === 'z' ? rm.doorX - 1 : rm.doorX;
      const dxMax = rm.doorAxis === 'z' ? rm.doorX + 1 : rm.doorX;
      const dzMin = rm.doorAxis === 'x' ? rm.doorZ - 1 : rm.doorZ;
      const dzMax = rm.doorAxis === 'x' ? rm.doorZ + 1 : rm.doorZ;
      const doorFace = rm.doorAxis === 'x' ? 1 : 0;
      for (let y = rm.floorY; y <= rm.floorY + 3; y++) {
        for (let x = dxMin; x <= dxMax; x++) {
          for (let z = dzMin; z <= dzMax; z++) {
            world.setBlock(x, y, z, BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED, false);
            world.setBlockFacing(x, y, z, doorFace);
          }
        }
      }
      // Seal the lintel above interior vault blast doors up to ceiling (fills 1-block jump-over gap)
      for (let y = rm.floorY + 4; y <= Math.max(rm.ceilY, rm.floorY + 5); y++) {
        for (let x = dxMin; x <= dxMax; x++) {
          for (let z = dzMin; z <= dzMax; z++) {
            if (world.getBlock(x, y, z) === BLOCK_IDS.AIR) {
              world.setBlock(x, y, z, BLOCK_IDS.REINFORCED_CONCRETE, false);
            }
          }
        }
      }
    }

    const wy = rm.floorY * VOXEL_SIZE;
    const wx = (rm.centerX + 0.5) * VOXEL_SIZE;
    const wz = (rm.centerZ + 0.5) * VOXEL_SIZE;

    if (rm.kind === 'reactor') {
      world.setBlock(rm.centerX, rm.floorY, rm.centerZ, BLOCK_IDS.ROLL_FRONT_URANIUM_ORE, false);
      if (isClearOfDoors(rm, rm.x0 + 1, rm.z0 + 1)) world.setBlock(rm.x0 + 1, rm.floorY, rm.z0 + 1, BLOCK_IDS.URANIUM_WASTE_DRUM, false);
      if (isClearOfDoors(rm, rm.x1 - 1, rm.z1 - 1)) world.setBlock(rm.x1 - 1, rm.floorY, rm.z1 - 1, BLOCK_IDS.URANIUM_WASTE_DRUM, false);
      placePropSafe(rm, rm.x0 + 1, rm.z1 - 1, 'rad_barrel', 'Reactor Coolant Barrel', 0, 'nuclear');
      placePropSafe(rm, rm.x1 - 1, rm.z0 + 1, 'vault_locker', 'Reactor Hazmat Locker', -Math.PI * 0.5, 'vault');
    } else if (rm.kind === 'armory') {
      if (isClearOfDoors(rm, rm.x0 + 1, rm.z1 - 1)) world.setBlock(rm.x0 + 1, rm.floorY, rm.z1 - 1, BLOCK_IDS.RELOADING_BENCH, false);
      if (isClearOfDoors(rm, rm.x0 + 1, rm.z0 + 1)) world.setBlock(rm.x0 + 1, rm.floorY, rm.z0 + 1, BLOCK_IDS.SMITHING_FORGE, false);
      placePropSafe(rm, rm.x1 - 1, rm.z1 - 1, 'vault_locker', 'Black-Market Vault Locker', Math.PI, 'vault');
      placePropSafe(rm, rm.x1 - 1, rm.z0 + 1, 'gun_case', 'Vault Experimental Weapons Case', -Math.PI * 0.5, 'vault');
      placePropSafe(rm, rm.centerX, rm.z1 - 1, 'footlocker', 'SWAT Tactical Footlocker', Math.PI, 'military');
      ctx.registerLoot(
        createWorldLootItem({
          kind: 'gun',
          x: wx - 0.5,
          y: wy + 0.05,
          z: wz,
          yaw: 0.25,
          label: FIREARM_DISPLAY_LABELS.wpn_vault_pdw,
          weaponCode: 'wpn_vault_pdw',
        }),
      );
    } else if (rm.kind === 'medbay') {
      placePropSafe(rm, rm.x1 - 1, rm.z0 + 1, 'ambulance_med', 'Vault Triage Med Cabinet', -Math.PI * 0.5, 'medical');
      placePropSafe(rm, rm.x1 - 1, rm.z1 - 1, 'vault_locker', 'Quarantine Mask Locker', Math.PI, 'vault');
      placePropSafe(rm, rm.x0 + 1, rm.z1 - 1, 'bed', 'Clinic Recovery Cot', Math.PI * 0.5, 'civilian', false);
    } else if (rm.kind === 'barracks') {
      placePropSafe(rm, rm.x0 + 1, rm.z0 + 1, 'bed', 'Vault Crew Bunk', Math.PI * 0.5, 'civilian', false);
      placePropSafe(rm, rm.x0 + 1, rm.z1 - 1, 'bed', 'Security Officer Bunk', Math.PI * 0.5, 'civilian', false);
      placePropSafe(rm, rm.x1 - 1, rm.z1 - 1, 'footlocker', 'Crew Footlocker', 0, 'military');
      placePropSafe(rm, rm.x1 - 1, rm.z0 + 1, 'vault_locker', 'SWAT Gear Locker', -Math.PI * 0.5, 'vault');
    } else if (rm.kind === 'lab') {
      if (isClearOfDoors(rm, rm.x0 + 1, rm.z0 + 1)) world.setBlock(rm.x0 + 1, rm.floorY, rm.z0 + 1, BLOCK_IDS.SMITHING_FORGE, false);
      placePropSafe(rm, rm.x1 - 1, rm.z0 + 1, 'vault_locker', 'Bio-Lab Containment Locker', -Math.PI * 0.5, 'nuclear');
      placePropSafe(rm, rm.x1 - 1, rm.z1 - 1, 'crate', 'Black-Market Optic Case', Math.PI, 'vault');
      placePropSafe(rm, rm.x0 + 1, rm.z1 - 1, 'rad_barrel', 'Coolant Isotope Drum', 0, 'nuclear');
    } else if (rm.kind === 'storage') {
      placePropSafe(rm, rm.x0 + 1, rm.z0 + 1, 'crate', 'Vault Supply Crate', 0, 'vault');
      placePropSafe(rm, rm.x0 + 1, rm.z1 - 1, 'crate', 'Salvage Hardware Crate', 0, 'military');
      placePropSafe(rm, rm.x1 - 1, rm.z0 + 1, 'grocery_shelf', 'Vault Ration Shelf', 0, 'grocery');
      placePropSafe(rm, rm.x1 - 1, rm.z1 - 1, 'footlocker', 'Sealed Vault Footlocker', Math.PI, 'vault');
    } else {
      // Main Security Hub (clear walkway directly south from Vault Blast Door!)
      placePropSafe(rm, rm.x0 + 1, rm.z0 + 1, 'crate', 'Security Checkpoint Crate', 0, 'military');
      placePropSafe(rm, rm.x1 - 1, rm.z0 + 1, 'footlocker', 'Guard Duty Locker', 0, 'vault');
      placePropSafe(rm, rm.x0 + 1, rm.z1 - 1, 'ambulance_med', 'Entry Decontam Med Kit', Math.PI * 0.5, 'medical');
      placePropSafe(rm, rm.x1 - 1, rm.z1 - 1, 'vault_locker', 'Intake Locker', Math.PI, 'vault');
    }

    // Guaranteed High-Value End-of-Vault Cache in the final deepest room!
    if (isFinalWing) {
      placePropSafe(rm, rm.centerX - 1, rm.z1 - 1, 'gun_case', 'Prototype Vault Armory Case', Math.PI, 'vault');
      placePropSafe(rm, rm.centerX + 1, rm.z1 - 1, 'vault_locker', 'Sealed Vault Director Safe', Math.PI, 'vault');
      ctx.registerLoot(
        createWorldLootItem({
          kind: 'gun',
          x: wx,
          y: wy + 0.05,
          z: wz + 0.4,
          yaw: Math.PI * 0.15,
          label: FIREARM_DISPLAY_LABELS.wpn_vault_carbine,
          weaponCode: 'wpn_vault_carbine',
        }),
      );
    }
  }

  // Register EVERY dungeon ghoul/vault-zombie spawn point
  for (const gs of layout.ghoulSpawnsVx) {
    ctx.registerGhoulCave(gs.vx * VOXEL_SIZE, gs.vy * VOXEL_SIZE, gs.vz * VOXEL_SIZE);
  }

  ctx.registerPoi({
    name: title,
    x: entryVx * VOXEL_SIZE,
    y: surfY * VOXEL_SIZE,
    z: entryVz * VOXEL_SIZE,
    role: 'Deep Underground Vault Facility (Armory, Prototypes & Infected)',
    kind: 'vault',
  });
}

/**
 * 8. Underground Continuity Vault Reactor Shelter (Armored Bulkhead, Coolant Containment & Security Wing)
 */
export function stampUraniumSludgeCave(ctx: StructureContext, mX: number, mZ: number, mY: number): void {
  const { world } = ctx;
  const vaultY = Math.max(4, mY - 7);

  // Clear adit entrance mouth directly into the armored stairwell (mZ - 2 .. mZ - 3)
  for (let ez = mZ - 3; ez <= mZ - 1; ez++) {
    for (let dx = -2; dx <= 2; dx++) {
      world.setBlock(mX + dx, mY - 1, ez, BLOCK_IDS.POURED_CONCRETE, false);
      for (let dy = 0; dy <= 5; dy++) {
        world.setBlock(mX + dx, mY + dy, ez, BLOCK_IDS.AIR, false);
      }
      if (dx === -2 || dx === 2) {
        for (let dy = 0; dy <= 5; dy++) {
          world.setBlock(mX + dx, mY + dy, ez, BLOCK_IDS.VAULT_STEEL_WALL, false);
        }
      }
    }
    for (let dx = -2; dx <= 2; dx++) {
      world.setBlock(mX + dx, mY + 6, ez, BLOCK_IDS.REINFORCED_CONCRETE, false);
    }
  }

  // Armored concrete stairwell descending north from the adit entrance into the Continuity Vault Shelter
  for (let step = 0; step < 8; step++) {
    const ty = Math.max(vaultY, mY - step);
    const tz = mZ - 4 - step;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = 0; dy <= 5; dy++) {
        world.setBlock(mX + dx, ty + dy, tz, BLOCK_IDS.AIR, false);
      }
      if (dx === -2 || dx === 2) {
        for (let dy = -1; dy <= 6; dy++) {
          world.setBlock(mX + dx, ty + dy, tz, BLOCK_IDS.VAULT_STEEL_WALL, false);
        }
        continue;
      }
      world.setBlock(mX + dx, ty + 6, tz, BLOCK_IDS.REINFORCED_CONCRETE, false);
      world.setBlock(mX + dx, ty - 1, tz, BLOCK_IDS.COBBLESTONE_STAIRS, false);
      world.setBlockFacing(mX + dx, ty - 1, tz, 1); // rises +Z back toward surface adit
    }
  }

  // Flat landing directly outside the blast door at vaultY - 1 with generous headroom so player walks straight in!
  const cz = mZ - 17;
  const vx0 = mX - 6;
  const vx1 = mX + 6;
  const vz0 = cz - 5;
  const vz1 = cz + 5;
  for (let lz = vz1 + 1; lz <= vz1 + 2; lz++) {
    for (let dx = -2; dx <= 2; dx++) {
      world.setBlock(mX + dx, vaultY - 1, lz, BLOCK_IDS.POURED_CONCRETE, false);
      for (let hy = 0; hy <= 5; hy++) {
        world.setBlock(mX + dx, vaultY + hy, lz, BLOCK_IDS.AIR, false);
      }
    }
  }

  // Subterranean Continuity Vault Reactor Containment Hall
  for (let y = vaultY - 1; y <= vaultY + 6; y++) {
    for (let x = vx0; x <= vx1; x++) {
      for (let z = vz0; z <= vz1; z++) {
        const isShell = y === vaultY - 1 || y === vaultY + 6 || x === vx0 || x === vx1 || z === vz0 || z === vz1;
        if (!isShell) {
          world.setBlock(x, y, z, BLOCK_IDS.AIR, false);
          continue;
        }
        // Symmetrical 3-wide x 4-tall blast doorway with sealed steel lintel above (no jump-over gap)
        if (z === vz1 && Math.abs(x - mX) <= 1 && y >= vaultY && y <= vaultY + 3) {
          world.setBlock(x, y, z, BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED, false);
          continue;
        }
        const isCoolantBasin = y === vaultY - 1 && Math.abs(x - mX) <= 2 && Math.abs(z - cz) <= 2 && !(x === mX && z === cz);
        world.setBlock(
          x,
          y,
          z,
          isCoolantBasin ? BLOCK_IDS.NUCLEAR_SLUDGE : BLOCK_IDS.VAULT_STEEL_WALL,
          false,
        );
      }
    }
  }

  // Reactor core column, V10 structural support arches, containment drums, lighting & vault equipment
  for (const az of [cz - 3, cz + 3]) {
    for (let ay = vaultY; ay <= vaultY + 5; ay++) {
      world.setBlock(vx0 + 1, ay, az, BLOCK_IDS.REINFORCED_CONCRETE, false);
      world.setBlock(vx1 - 1, ay, az, BLOCK_IDS.REINFORCED_CONCRETE, false);
    }
  }
  world.setBlock(mX, vaultY, cz, BLOCK_IDS.ROLL_FRONT_URANIUM_ORE, false);
  world.setBlock(mX - 4, vaultY, cz - 3, BLOCK_IDS.URANIUM_WASTE_DRUM, false);
  world.setBlock(mX + 4, vaultY, cz + 2, BLOCK_IDS.URANIUM_WASTE_DRUM, false);
  world.setBlock(mX + 4, vaultY, cz - 3, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
  world.setBlock(mX - 4, vaultY, cz + 3, BLOCK_IDS.RELOADING_BENCH, false);
  world.setBlockFacing(mX - 4, vaultY, cz + 3, 2);
  world.setBlock(mX - 2, vaultY + 5, cz - 2, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
  world.setBlock(mX + 2, vaultY + 5, cz + 2, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
  world.setBlock(mX, vaultY + 5, cz, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);

  ctx.registerContainer(
    makeContainer('vault_locker', 'Reactor Continuity Supply Locker', (mX - 4) * VOXEL_SIZE, vaultY * VOXEL_SIZE, (cz + 1) * VOXEL_SIZE, Math.PI * 0.5, 'vault'),
  );
  ctx.registerContainer(
    makeContainer('rad_barrel', 'Sealed Reactor Coolant Core Crate', (mX + 4) * VOXEL_SIZE, vaultY * VOXEL_SIZE, (cz - 1) * VOXEL_SIZE, 0.3, 'nuclear'),
  );
  ctx.registerGhoulCave(mX * VOXEL_SIZE, vaultY * VOXEL_SIZE, cz * VOXEL_SIZE);
}

/**
 * 9. Roadside Broken Ambulance (for Carol's Medicine Quest & trauma medical looting!)
 */
export function stampRoadsideAmbulance(ctx: StructureContext, ax: number, az: number): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(ax, az) + 1;
  ctx.levelPad(ax - 5, az - 5, ax + 5, az + 5, baseY, 10, BLOCK_IDS.CRACKED_ASPHALT);
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      world.setBlock(ax + dx, baseY - 1, az + dz, BLOCK_IDS.CRACKED_ASPHALT, false);
    }
  }
  // V10 pullout shoulder barricade, medical triage supply crate & rubble
  world.setBlock(ax - 4, baseY, az + 2, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(ax - 3, baseY, az + 2, BLOCK_IDS.SANDBAG_BARRICADE, false);
  world.setBlock(ax + 4, baseY, az - 2, BLOCK_IDS.RUBBLE_DEBRIS, false);
  world.setBlock(ax + 3, baseY, az + 2, BLOCK_IDS.TORCH_POST, false);
  const wx = ax * VOXEL_SIZE;
  const wy = baseY * VOXEL_SIZE;
  const wz = az * VOXEL_SIZE;
  ctx.registerProp(makeProp('broken_ambulance', wx, wy, wz, 0.35, 'Wrecked County Ambulance #4'));
  ctx.registerContainer(
    makeContainer('ambulance_med', 'Ambulance Trauma Med Cabinet', wx + 2.4, wy, wz - 1.9, 0.35, 'medical'),
  );
  ctx.registerContainer(
    makeContainer('crate', 'Emergency Triage Supply Crate', wx - 2.3, wy, wz + 2.0, -0.25, 'medical'),
  );
  ctx.registerProp(makeProp('street_sign', wx - 3.2, wy, wz - 2.0, 0.1, 'RT 9'));
  ctx.registerPoi({
    name: 'Wrecked County Ambulance #4',
    x: wx,
    y: wy,
    z: wz,
    role: 'Roadside Emergency Medical Supplies',
    kind: 'ambulance',
  });
}

/**
 * 10. Revamped Ridge Weather Station
 * - Gravel & poured-concrete compound pad with full 4-sided chainlink perimeter & south gate
 * - Insulated pitched-roof monitoring house with corner pilasters, framed glass windows, steel door, awning, steps & rooftop dish/vent
 * - Tall tapered 4-leg steel lattice anemometer tower with cross-braces, catwalk service platform, climbable rusted metal ladder & beacon
 * - Exterior Stevenson screen louvered shelter, rain gauge, tilted solar panel rack & guarded interior telemetry furniture
 */
export function stampWeatherStation(ctx: StructureContext, cx: number, cz: number, title = 'Ridge Weather Station'): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const ground = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.ALPINE_SCREE;
  ctx.levelPad(cx - 14, cz - 12, cx + 14, cz + 12, baseY, 24, ground, 12);

  // Gravel service yard inside perimeter fence
  for (let x = cx - 12; x <= cx + 12; x++) {
    for (let z = cz - 10; z <= cz + 10; z++) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.CREEK_GRAVEL, false);
    }
  }
  // Poured concrete aprons under monitoring building, tower piers & central walkway from south gate
  for (let x = cx - 11; x <= cx - 1; x++) {
    for (let z = cz - 8; z <= cz + 5; z++) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.POURED_CONCRETE, false);
    }
  }
  for (let x = cx + 2; x <= cx + 10; x++) {
    for (let z = cz - 8; z <= cz; z++) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.POURED_CONCRETE, false);
    }
  }
  for (let x = cx - 6; x <= cx + 2; x++) {
    for (let z = cz + 3; z <= cz + 10; z++) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.POURED_CONCRETE, false);
    }
  }
  for (let x = cx - 1; x <= cx + 5; x++) {
    for (let z = cz - 2; z <= cz + 3; z++) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.POURED_CONCRETE, false);
    }
  }

  // 4-sided chainlink perimeter fence with reinforced corner posts & south vehicle/entry gate
  const fMinX = cx - 12;
  const fMaxX = cx + 12;
  const fMinZ = cz - 10;
  const fMaxZ = cz + 10;
  for (let x = fMinX; x <= fMaxX; x++) {
    for (let y = 0; y <= 1; y++) {
      world.setBlock(x, baseY + y, fMinZ, BLOCK_IDS.CHAINLINK_FENCE, false);
      if (x < cx - 2 || x > cx + 2) {
        world.setBlock(x, baseY + y, fMaxZ, BLOCK_IDS.CHAINLINK_FENCE, false);
      }
    }
  }
  for (let z = fMinZ; z <= fMaxZ; z++) {
    for (let y = 0; y <= 1; y++) {
      world.setBlock(fMinX, baseY + y, z, BLOCK_IDS.CHAINLINK_FENCE, false);
      world.setBlock(fMaxX, baseY + y, z, BLOCK_IDS.CHAINLINK_FENCE, false);
    }
  }
  for (const [px, pz] of [
    [fMinX, fMinZ],
    [fMaxX, fMinZ],
    [fMinX, fMaxZ],
    [fMaxX, fMaxZ],
    [cx - 3, fMaxZ],
    [cx + 3, fMaxZ],
  ]) {
    for (let y = 0; y <= 2; y++) {
      world.setBlock(px, baseY + y, pz, BLOCK_IDS.REINFORCED_CONCRETE, false);
    }
  }

  // Monitoring building (west side: 9 × 11 half-voxels, pitched corrugated roof)
  const hx0 = cx - 10;
  const hx1 = cx - 2;
  const hz0 = cz - 7;
  const hz1 = cz + 3;
  const doorX = cx - 6;
  const guard = new InteriorPlacementGuard(hx0, hz0, hx1, hz1, baseY + 1, 1.05);
  guard.addKeepOutVoxels(doorX - 1, hz1 - 2, doorX + 2, hz1);

  for (let x = hx0; x <= hx1; x++) {
    for (let z = hz0; z <= hz1; z++) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.POURED_CONCRETE, false);
      world.setBlock(x, baseY, z, BLOCK_IDS.CINDERBLOCK_WALL, false);
      for (let y = 1; y <= 5; y++) {
        const isWall = x === hx0 || x === hx1 || z === hz0 || z === hz1;
        if (!isWall) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
          continue;
        }
        const isCorner = (x === hx0 || x === hx1) && (z === hz0 || z === hz1);
        const isDoor = z === hz1 && (x === doorX || x === doorX + 1) && y <= 3;
        const isWinN = z === hz0 && x >= cx - 8 && x <= cx - 4 && y === 3;
        const isWinW = x === hx0 && z >= cz - 4 && z <= cz - 1 && y === 3;
        const isWinE = x === hx1 && z >= cz - 4 && z <= cz - 2 && y === 3;
        if (isDoor) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.IRON_DOOR_CLOSED, false);
        } else if (isWinN || isWinW || isWinE) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.GLASS_CLEAR, false);
        } else if (isCorner) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.REINFORCED_CONCRETE, false);
        } else if (y === 1) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.CINDERBLOCK_WALL, false);
        } else {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.HOUSE_SIDING_SLATE, false);
        }
      }
      // Pitched metal roof: eaves slope south/north, raised center ridge
      if (z === hz0) {
        world.setBlock(x, baseY + 6, z, BLOCK_IDS.SLATE_ROOF_STAIRS, false);
        world.setBlockFacing(x, baseY + 6, z, 1);
      } else if (z === hz1) {
        world.setBlock(x, baseY + 6, z, BLOCK_IDS.SLATE_ROOF_STAIRS, false);
        world.setBlockFacing(x, baseY + 6, z, 0);
      } else if (z >= cz - 4 && z <= cz) {
        world.setBlock(x, baseY + 6, z, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
        if (z === cz - 2) {
          world.setBlock(x, baseY + 7, z, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
        }
      } else {
        world.setBlock(x, baseY + 6, z, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
      }
    }
  }
  // Door awning overhang & outward concrete entry steps
  for (let ax = doorX - 1; ax <= doorX + 2; ax++) {
    world.setBlock(ax, baseY + 4, hz1 + 1, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
  }
  world.setBlock(doorX, baseY, hz1 + 1, BLOCK_IDS.CONCRETE_STAIRS, false);
  world.setBlockFacing(doorX, baseY, hz1 + 1, 0);
  world.setBlock(doorX + 1, baseY, hz1 + 1, BLOCK_IDS.CONCRETE_STAIRS, false);
  world.setBlockFacing(doorX + 1, baseY, hz1 + 1, 0);
  clearDoorApproach(world, doorX, baseY + 1, hz1, 0, 1, 2, 5, BLOCK_IDS.POURED_CONCRETE);

  // Rooftop exhaust pipe & compact telemetry dish mast
  world.setBlock(hx0 + 2, baseY + 7, hz0 + 2, BLOCK_IDS.WATER_TOWER_PIPE, false);
  world.setBlock(hx0 + 2, baseY + 8, hz0 + 2, BLOCK_IDS.WATER_TOWER_PIPE, false);
  world.setBlock(hx1 - 1, baseY + 7, hz0 + 2, BLOCK_IDS.WATER_TOWER_STRUT, false);
  world.setBlock(hx1 - 1, baseY + 8, hz0 + 2, BLOCK_IDS.WATER_TOWER_STRUT, false);
  world.setBlock(hx1 - 1, baseY + 9, hz0 + 2, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
  world.setBlock(hx1, baseY + 9, hz0 + 2, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
  // Interior ceiling lighting
  world.setBlock(doorX, baseY + 5, cz - 2, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);

  // Tall tapered 4-leg steel lattice anemometer & radio tower (northeast quadrant)
  const tx = cx + 6;
  const tz = cz - 4;
  // Base concrete piers
  for (const [dx, dz] of [
    [-2, -2],
    [2, -2],
    [-2, 2],
    [2, 2],
  ]) {
    world.setBlock(tx + dx, baseY, tz + dz, BLOCK_IDS.REINFORCED_CONCRETE, false);
  }
  // Tapered lattice legs: outer 5×5 frame y=1..7 -> inner 3×3 frame y=8..14
  for (let y = 1; y <= 7; y++) {
    for (const [dx, dz] of [
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2],
    ]) {
      world.setBlock(tx + dx, baseY + y, tz + dz, BLOCK_IDS.WATER_TOWER_STRUT, false);
    }
    if (y === 4 || y === 7) {
      for (let d = -1; d <= 1; d++) {
        world.setBlock(tx + d, baseY + y, tz - 2, BLOCK_IDS.CHAINLINK_FENCE, false);
        world.setBlock(tx + d, baseY + y, tz + 2, BLOCK_IDS.CHAINLINK_FENCE, false);
        world.setBlock(tx - 2, baseY + y, tz + d, BLOCK_IDS.CHAINLINK_FENCE, false);
        world.setBlock(tx + 2, baseY + y, tz + d, BLOCK_IDS.CHAINLINK_FENCE, false);
      }
    }
  }
  for (let y = 8; y <= 13; y++) {
    for (const [dx, dz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      world.setBlock(tx + dx, baseY + y, tz + dz, BLOCK_IDS.WATER_TOWER_STRUT, false);
    }
    if (y === 10) {
      world.setBlock(tx, baseY + y, tz - 1, BLOCK_IDS.CHAINLINK_FENCE, false);
      world.setBlock(tx, baseY + y, tz + 1, BLOCK_IDS.CHAINLINK_FENCE, false);
      world.setBlock(tx - 1, baseY + y, tz, BLOCK_IDS.CHAINLINK_FENCE, false);
      world.setBlock(tx + 1, baseY + y, tz, BLOCK_IDS.CHAINLINK_FENCE, false);
    }
  }
  // Elevated steel catwalk maintenance deck at y=12 with safety railings (south ladder hatch kept open)
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (dx === 0 && dz === 2) continue;
      world.setBlock(tx + dx, baseY + 12, tz + dz, BLOCK_IDS.WATER_TOWER_CATWALK, false);
      const onRail = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      if (onRail && !(dx === 0 && dz === 2)) {
        world.setBlock(tx + dx, baseY + 13, tz + dz, BLOCK_IDS.CHAINLINK_FENCE, false);
      }
    }
  }
  // Climbable rusted metal ladder ascending south side straight onto the catwalk
  for (let y = 0; y <= 12; y++) {
    world.setBlock(tx, baseY + y, tz + 2, BLOCK_IDS.RUSTED_METAL_LADDER, false);
    world.setBlockFacing(tx, baseY + y, tz + 2, 0);
  }
  // Central anemometer mast + orthogonal cross-arms + aviation beacon
  for (let y = 13; y <= 17; y++) {
    world.setBlock(tx, baseY + y, tz, BLOCK_IDS.WATER_TOWER_STRUT, false);
  }
  for (let d = -2; d <= 2; d++) {
    if (d === 0) continue;
    world.setBlock(tx + d, baseY + 16, tz, BLOCK_IDS.CHAINLINK_FENCE, false);
    world.setBlock(tx, baseY + 15, tz + d, BLOCK_IDS.CHAINLINK_FENCE, false);
  }
  world.setBlock(tx, baseY + 18, tz, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);

  // Exterior Meteorological Yard (southeast quadrant)
  // 1) White louvered Stevenson Screen instrument shelter on timber legs
  const sx = cx + 4;
  const sz = cz + 5;
  world.setBlock(sx, baseY, sz, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(sx + 1, baseY, sz, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(sx, baseY + 1, sz, BLOCK_IDS.HOUSE_SIDING_CREAM, false);
  world.setBlock(sx + 1, baseY + 1, sz, BLOCK_IDS.HOUSE_SIDING_CREAM, false);
  world.setBlock(sx, baseY + 2, sz, BLOCK_IDS.SLATE_ROOF_STAIRS, false);
  world.setBlockFacing(sx, baseY + 2, sz, 0);
  world.setBlock(sx + 1, baseY + 2, sz, BLOCK_IDS.SLATE_ROOF_STAIRS, false);
  world.setBlockFacing(sx + 1, baseY + 2, sz, 0);
  // 2) Rain gauge cylinder stand
  world.setBlock(cx + 2, baseY, cz + 7, BLOCK_IDS.CINDERBLOCK_WALL, false);
  world.setBlock(cx + 2, baseY + 1, cz + 7, BLOCK_IDS.GLASS_CLEAR, false);
  // 3) Tilted dual solar panel rack facing south
  for (let px = cx + 7; px <= cx + 10; px++) {
    world.setBlock(px, baseY, cz + 4, BLOCK_IDS.WATER_TOWER_STRUT, false);
    world.setBlock(px, baseY + 1, cz + 4, BLOCK_IDS.GLASS_COBALT, false);
    world.setBlock(px, baseY, cz + 5, BLOCK_IDS.GLASS_COBALT, false);
  }
  // Backup generator fuel barrel beside south-west wall
  world.setBlock(cx - 11, baseY, cz + 2, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);

  // Exterior sign & gate lamp
  ctx.registerProp(makeProp('street_sign', (cx - 3.6) * VOXEL_SIZE, baseY * VOXEL_SIZE, (fMaxZ + 1) * VOXEL_SIZE, 0, 'NOAA STA'));
  ctx.registerProp(makeProp('street_lamp', (cx + 3.6) * VOXEL_SIZE, baseY * VOXEL_SIZE, (fMaxZ - 1.2) * VOXEL_SIZE, Math.PI * 0.5));

  // Guarded interior furniture inside monitoring building
  const floorY = (baseY + 1) * VOXEL_SIZE;
  const interiorItems = [
    makeContainer('vault_locker', 'NOAA Telemetry Locker', (hx0 + 2.2) * VOXEL_SIZE, floorY, (hz0 + 2.2) * VOXEL_SIZE, 0, 'military'),
    makeContainer('ambulance_med', 'Station First-Aid Box', (hx1 - 2.0) * VOXEL_SIZE, floorY, (hz0 + 2.2) * VOXEL_SIZE, 0, 'medical'),
    makeContainer('table', 'Weather Radio Desk', (cx - 6.0) * VOXEL_SIZE, floorY, (hz0 + 3.0) * VOXEL_SIZE, 0, 'civilian', false),
    makeContainer('footlocker', 'Field Logbook Case', (hx0 + 2.2) * VOXEL_SIZE, floorY, (hz1 - 2.4) * VOXEL_SIZE, 0, 'civilian'),
  ];
  for (const c of interiorItems) {
    guard.tryRegister(world, c, ctx.registerContainer);
  }
  // Exterior instrument crate in open yard
  ctx.registerContainer(
    makeContainer('crate', 'Weather Instrument Crate', (cx + 8.5) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 7.5) * VOXEL_SIZE, 0.15, 'civilian'),
  );
  // Grounded survival supplies
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'drink',
      x: (cx - 5.2) * VOXEL_SIZE,
      y: floorY,
      z: (cz - 2.0) * VOXEL_SIZE,
      yaw: 0.6,
      label: 'Purified Water Bottle',
    }),
  );
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'bandage',
      x: (cx - 3.8) * VOXEL_SIZE,
      y: floorY,
      z: (cz - 1.5) * VOXEL_SIZE,
      yaw: 1.4,
      label: 'Gauze Bandage',
    }),
  );

  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: 'Meteorological Weather Station (Optics, Meds & Telemetry)',
    kind: 'checkpoint',
  });
}

/**
 * 11. Outfitter Hunting Lodge (timber cabin with wrap porch, gun cases, hearth & bunks)
 */
export function stampOutfitterLodge(ctx: StructureContext, cx: number, cz: number, title = 'Ridge Outfitter Lodge'): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const ground = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.HIGH_PLAINS_LOAM;
  ctx.levelPad(cx - 10, cz - 9, cx + 10, cz + 9, baseY, 12, ground);
  const lodgeWallChoices = [
    BLOCK_IDS.WEATHERED_SHIPLAP,
    BLOCK_IDS.PINE_LUMBER_WALL,
    BLOCK_IDS.HOUSE_SIDING_SAGE,
    BLOCK_IDS.HOUSE_SIDING_SAND,
    BLOCK_IDS.HOUSE_SIDING_SLATE,
    BLOCK_IDS.BARN_WOOD_WALL,
    BLOCK_IDS.HOUSE_SIDING_CREAM,
    BLOCK_IDS.HOUSE_SIDING_CHARCOAL,
  ];
  const lodgeHash = Math.abs(Math.imul(cx, 374761393) + Math.imul(cz, 668265263));
  const lodgeWall = lodgeWallChoices[lodgeHash % lodgeWallChoices.length];
  const lodgeRoof = lodgeHash % 2 === 0 ? BLOCK_IDS.CEDAR_ROOF_STAIRS : BLOCK_IDS.SLATE_ROOF_STAIRS;
  // Porch & floor deck
  for (let x = cx - 7; x <= cx + 7; x++) {
    for (let z = cz - 5; z <= cz + 6; z++) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
    }
  }
  // Framed architectural cabin walls with corner timber pilasters & stone base trim
  for (let y = 0; y <= 6; y++) {
    for (let x = cx - 6; x <= cx + 6; x++) {
      for (let z = cz - 4; z <= cz + 3; z++) {
        const isWall = x === cx - 6 || x === cx + 6 || z === cz - 4 || z === cz + 3;
        const isCorner = (x === cx - 6 || x === cx + 6) && (z === cz - 4 || z === cz + 3);
        if (y === 6) {
          world.setBlock(x, baseY + y, z, lodgeRoof, false);
        } else if (isWall) {
          if (z === cz + 3 && x >= cx - 1 && x <= cx && y <= 3) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.PINE_DOOR_PANEL, false);
          } else if ((z === cz + 3 || z === cz - 4) && Math.abs(x - cx) === 4 && y === 2) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.GLASS_CLEAR, false);
          } else if (isCorner || y === 5) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.PINE_TIMBER_POST, false);
          } else if (y === 0) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.COBBLESTONE_WALL, false);
          } else {
            world.setBlock(x, baseY + y, z, lodgeWall, false);
          }
        } else {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
        }
      }
    }
  }
  // Stone chimney on east wall
  for (let y = 0; y <= 9; y++) {
    world.setBlock(cx + 6, baseY + y, cz - 1, BLOCK_IDS.COBBLESTONE_WALL, false);
    world.setBlock(cx + 7, baseY + y, cz - 1, BLOCK_IDS.COBBLESTONE_WALL, false);
  }
  // Porch awning posts
  for (const px of [cx - 6, cx - 2, cx + 2, cx + 6]) {
    world.setBlock(px, baseY, cz + 6, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    world.setBlock(px, baseY + 1, cz + 6, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    world.setBlock(px, baseY + 2, cz + 6, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    world.setBlock(px, baseY + 3, cz + 6, BLOCK_IDS.PINE_TIMBER_POST, false);
  }
  for (let x = cx - 6; x <= cx + 6; x++) {
    for (let z = cz + 4; z <= cz + 6; z++) {
      world.setBlock(x, baseY + 4, z, BLOCK_IDS.WEATHERED_SHIPLAP, false);
    }
  }
  world.setBlock(cx - 4, baseY, cz - 3, BLOCK_IDS.CARPENTRY_BENCH, false);
  world.setBlock(cx + 4, baseY, cz + 1, BLOCK_IDS.COOKING_HERBAL_BENCH, false);
  world.setBlock(cx - 1, baseY, cz + 6, BLOCK_IDS.TORCH_POST, false);
  ctx.registerContainer(
    makeContainer('gun_case', 'Outfitter Rifle Cabinet', (cx + 1.0) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 2.8) * VOXEL_SIZE, 0, 'gunshop'),
  );
  ctx.registerContainer(
    makeContainer('bed', 'Lodge Guide Bunk', (cx - 3.1) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 0.5) * VOXEL_SIZE, Math.PI * 0.5, 'civilian', false),
  );
  ctx.registerContainer(
    makeContainer('crate', 'Hunting Supplies & Ammo Crate', (cx + 4.2) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 2.2) * VOXEL_SIZE, 0, 'military'),
  );
  ctx.registerLoot(
    createWorldLootItem({
      kind: 'gun',
      x: (cx + 1.2) * VOXEL_SIZE,
      y: baseY * VOXEL_SIZE,
      z: (cz - 1.6) * VOXEL_SIZE,
      yaw: 0.4,
      label: FIREARM_DISPLAY_LABELS.wpn_3030_lever,
      weaponCode: 'wpn_3030_lever',
    }),
  );
  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: 'Hunting Outfitter Lodge (Rifles, Ammo & Camp Gear)',
    kind: 'campsite',
  });
}

/**
 * 12. Historic Frontier Mine Adit & Assay Office (timbered tunnel portal, rails, ore heap & forge shack)
 */
export function stampMineAdit(ctx: StructureContext, cx: number, cz: number, title = 'Old Iron Mine Adit'): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const ground = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.ALPINE_SCREE;
  ctx.levelPad(cx - 10, cz - 10, cx + 10, cz + 10, baseY, 12, ground);
  // Rock berm mound behind portal
  for (let x = cx - 6; x <= cx + 6; x++) {
    for (let z = cz - 9; z <= cz - 2; z++) {
      const h = Math.max(2, 7 - Math.floor(Math.abs(x - cx) * 0.55));
      for (let y = 0; y < h; y++) {
        world.setBlock(x, baseY + y, z, (x + z + y) % 5 === 0 ? BLOCK_IDS.HEMATITE_IRON_ORE : BLOCK_IDS.CAVE_STONE, false);
      }
    }
  }
  // Carve timber-supported mine tunnel
  for (let z = cz - 8; z <= cz - 1; z++) {
    for (let x = cx - 2; x <= cx + 2; x++) {
      for (let y = 0; y <= 4; y++) {
        world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
      }
    }
    if (z % 2 === 0) {
      for (let y = 0; y <= 4; y++) {
        world.setBlock(cx - 2, baseY + y, z, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
        world.setBlock(cx + 2, baseY + y, z, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
      }
      for (let x = cx - 2; x <= cx + 2; x++) {
        world.setBlock(x, baseY + 4, z, BLOCK_IDS.MINE_CRIBBING_TIMBER, false);
      }
    }
    world.setBlock(cx, baseY - 1, z, BLOCK_IDS.CREEK_GRAVEL, false);
  }
  // Assay shack (east apron)
  for (let y = 0; y <= 4; y++) {
    for (let x = cx + 4; x <= cx + 9; x++) {
      for (let z = cz + 1; z <= cz + 6; z++) {
        const isWall = x === cx + 4 || x === cx + 9 || z === cz + 1 || z === cz + 6;
        if (y === 4) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
        } else if (isWall) {
          if (x === cx + 4 && z >= cz + 3 && z <= cz + 4 && y <= 2) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
          } else {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.WEATHERED_SHIPLAP, false);
          }
        } else {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
        }
      }
    }
  }
  world.setBlock(cx + 7, baseY, cz + 2, BLOCK_IDS.SMITHING_FORGE, false);
  world.setBlock(cx - 4, baseY, cz + 3, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
  world.setBlock(cx - 2, baseY, cz - 1, BLOCK_IDS.TORCH_POST, false);
  ctx.registerContainer(
    makeContainer('crate', 'Assay Ore & Tools Crate', (cx + 7.2) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 4.4) * VOXEL_SIZE, 0, 'civilian'),
  );
  ctx.registerContainer(
    makeContainer('footlocker', 'Prospector Strongbox', (cx + 0.5) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 6.4) * VOXEL_SIZE, 0, 'military'),
  );
  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: 'Historic Mine Adit & Assay Office (Ores, Forge & Tools)',
    kind: 'mine',
  });
}

/**
 * 13. Frontier Timber Chapel — stone plinth, centered arched double-door portico,
 * pitched slate gable roof with overhanging eaves, stained-glass lancets, open belfry
 * bell tower with brass bell, planked sanctuary with aisle, symmetrical pews & chancel altar.
 */
export function stampPrairieChapel(ctx: StructureContext, cx: number, cz: number, title = 'Old Prairie Chapel'): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  const ground = ctx.sampleSurfaceBlock ? ctx.sampleSurfaceBlock(cx, cz) : BLOCK_IDS.HIGH_PLAINS_LOAM;
  ctx.levelPad(cx - 10, cz - 12, cx + 10, cz + 12, baseY, 14, ground);

  // Footprint: x = cx-5..cx+5 (11 wide, true center = cx!), z = cz-7..cz+5 (13 deep)
  const xMin = cx - 5;
  const xMax = cx + 5;
  const zMin = cz - 7;
  const zMax = cz + 5;
  const wallTop = 7;

  // Stone cobblestone apron & walkway leading up to centered porch
  for (let z = zMax + 1; z <= zMax + 5; z++) {
    for (let x = cx - 2; x <= cx + 2; x++) {
      world.setBlock(x, baseY - 1, z, Math.abs(x - cx) <= 1 ? BLOCK_IDS.COBBLESTONE_WALL : BLOCK_IDS.PACKED_RANCH_DIRT, false);
    }
  }
  // Low welcoming timber porch deck
  for (let x = cx - 3; x <= cx + 3; x++) {
    for (let z = zMax + 1; z <= zMax + 2; z++) {
      world.setBlock(x, baseY - 1, z, BLOCK_IDS.PINE_FLOOR_PLANK, false);
    }
  }

  // Stone plinth foundation + warm oak plank interior floor + central runner aisle
  for (let x = xMin; x <= xMax; x++) {
    for (let z = zMin; z <= zMax; z++) {
      const isEdge = x === xMin || x === xMax || z === zMin || z === zMax;
      world.setBlock(x, baseY - 1, z, isEdge ? BLOCK_IDS.COBBLESTONE_WALL : BLOCK_IDS.PINE_FLOOR_PLANK, false);
      if (!isEdge && x === cx && z >= zMin + 3 && z <= zMax - 1) {
        world.setBlock(x, baseY - 1, z, BLOCK_IDS.TOWN_BRICK_WALL, false); // warm terracotta center aisle
      }
      // Raised chancel altar platform at north end (no door collision!)
      if (!isEdge && z >= zMin + 1 && z <= zMin + 2 && x >= xMin + 1 && x <= xMax - 1) {
        world.setBlock(x, baseY - 1, z, BLOCK_IDS.PINE_LUMBER_WALL, false);
      }
      // Clear full interior air volume
      for (let y = 0; y <= wallTop + 5; y++) {
        world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
      }
    }
  }

  // Timber-framed cream board-and-batten walls with corner pilasters & tall stained glass lancets
  for (let y = 0; y <= wallTop; y++) {
    for (let x = xMin; x <= xMax; x++) {
      for (let z = zMin; z <= zMax; z++) {
        const isWall = x === xMin || x === xMax || z === zMin || z === zMax;
        if (!isWall) continue;
        const isCorner = (x === xMin || x === xMax) && (z === zMin || z === zMax);
        const isLowerPlinth = y === 0;
        const isMidTrim = y === 4 && (z === zMin || z === zMax);
        const isEaveBeam = y === wallTop;

        // Centered single wide double-door entry (2 voxels wide: cx-1 and cx, NOT 3 doors!)
        if (z === zMax && (x === cx - 1 || x === cx) && y >= 0 && y <= 3) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.PINE_DOOR_PANEL, false);
          world.setBlockFacing(x, baseY + y, z, 0);
          continue;
        }
        // Timber arch frame flanking the centered entry door
        if (z === zMax && (x === cx - 2 || x === cx + 1) && y <= 4) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.PINE_TIMBER_POST, false);
          continue;
        }
        if (z === zMax && x >= cx - 2 && x <= cx + 1 && y === 4) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.PINE_TIMBER_POST, false);
          continue;
        }
        // Transom stained glass above the double doors
        if (z === zMax && (x === cx - 1 || x === cx) && y === 5) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.GLASS_COBALT, false);
          continue;
        }
        // Tall recessed stained-glass lancets down both east/west flanks
        const isSideLancet =
          (x === xMin || x === xMax) &&
          (z === cz - 4 || z === cz - 1 || z === cz + 2) &&
          y >= 2 &&
          y <= 5;
        if (isSideLancet) {
          world.setBlock(x, baseY + y, z, y === 5 ? BLOCK_IDS.GLASS_AMBER : BLOCK_IDS.GLASS_COBALT, false);
          continue;
        }
        // Tall luminous stained-glass rose/cross triptych behind the altar
        if (z === zMin && x >= cx - 1 && x <= cx + 1 && y >= 3 && y <= 5) {
          world.setBlock(x, baseY + y, z, x === cx && y === 4 ? BLOCK_IDS.GLASS_AMBER : BLOCK_IDS.GLASS_COBALT, false);
          continue;
        }

        if (isCorner || isEaveBeam || isMidTrim) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.PINE_TIMBER_POST, false);
        } else if (isLowerPlinth) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.COBBLESTONE_WALL, false);
        } else {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.HOUSE_SIDING_CREAM, false);
        }
      }
    }
  }

  // Entry portico porch columns + pitched wooden canopy + warm flanking lanterns
  for (let y = 0; y <= 4; y++) {
    world.setBlock(cx - 3, baseY + y, zMax + 2, BLOCK_IDS.PINE_TIMBER_POST, false);
    world.setBlock(cx + 3, baseY + y, zMax + 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  }
  for (let x = cx - 3; x <= cx + 3; x++) {
    world.setBlock(x, baseY + 5, zMax + 1, BLOCK_IDS.SLATE_ROOF_TILE, false);
    world.setBlock(x, baseY + 4, zMax + 2, BLOCK_IDS.SLATE_ROOF_TILE, false);
  }
  world.setBlock(cx - 2, baseY + 3, zMax + 1, BLOCK_IDS.TORCH_POST, false);
  world.setBlock(cx + 2, baseY + 3, zMax + 1, BLOCK_IDS.TORCH_POST, false);

  // True pitched triangular slate gable roof with 1-voxel overhanging eaves & solid gable ends
  for (let step = 0; step <= 6; step++) {
    const ry = baseY + wallTop + step;
    const lx = xMin - 1 + step;
    const rx = xMax + 1 - step;
    for (let z = zMin - 1; z <= zMax + 1; z++) {
      world.setBlock(lx, ry, z, BLOCK_IDS.SLATE_ROOF_TILE, false);
      world.setBlock(rx, ry, z, BLOCK_IDS.SLATE_ROOF_TILE, false);
      if (z === zMin || z === zMax) {
        for (let fx = lx + 1; fx < rx; fx++) {
          world.setBlock(fx, ry, z, BLOCK_IDS.HOUSE_SIDING_CREAM, false);
        }
      }
    }
    if (lx === rx) {
      for (let z = zMin - 1; z <= zMax + 1; z++) {
        world.setBlock(cx, ry, z, BLOCK_IDS.PINE_TIMBER_POST, false); // milled timber ridge beam
      }
    }
  }

  // Open timber belfry tower sitting cleanly behind front gable (z = cz+1..cz+3)
  const bBaseY = baseY + wallTop + 4;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const isPost = Math.abs(dx) === 1 && Math.abs(dz) === 1;
      for (let y = 0; y <= 2; y++) {
        world.setBlock(cx + dx, bBaseY + y, cz + 2 + dz, y === 0 ? BLOCK_IDS.PINE_TIMBER_POST : isPost ? BLOCK_IDS.PINE_TIMBER_POST : BLOCK_IDS.AIR, false);
      }
      world.setBlock(cx + dx, bBaseY + 3, cz + 2 + dz, BLOCK_IDS.PINE_TIMBER_POST, false);
    }
  }
  // Hanging brass/copper bell inside open belfry
  world.setBlock(cx, bBaseY + 2, cz + 2, BLOCK_IDS.CHALCOPYRITE_COPPER_ORE, false);
  // Peaked slate spire cap + modest timber cross finial
  world.setBlock(cx, bBaseY + 4, cz + 2, BLOCK_IDS.SLATE_ROOF_TILE, false);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (Math.abs(dx) + Math.abs(dz) === 1) world.setBlock(cx + dx, bBaseY + 4, cz + 2 + dz, BLOCK_IDS.SLATE_ROOF_TILE, false);
    }
  }
  world.setBlock(cx, bBaseY + 5, cz + 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx, bBaseY + 6, cz + 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx - 1, bBaseY + 6, cz + 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx + 1, bBaseY + 6, cz + 2, BLOCK_IDS.PINE_TIMBER_POST, false);
  world.setBlock(cx, bBaseY + 7, cz + 2, BLOCK_IDS.PINE_TIMBER_POST, false);

  // Orderly interior pews flanking the wide central aisle (high backrest facing +Z South toward entrance, facing altar!)
  for (const pz of [cz - 3, cz - 1, cz + 1, cz + 3]) {
    for (let dx = 2; dx <= 4; dx++) {
      world.setBlock(cx - dx, baseY, pz, BLOCK_IDS.PINE_STAIRS, false);
      world.setBlockFacing(cx - dx, baseY, pz, 1);
      world.setBlock(cx + dx, baseY, pz, BLOCK_IDS.PINE_STAIRS, false);
      world.setBlockFacing(cx + dx, baseY, pz, 1);
    }
  }
  // Wooden altar table & warm interior ceiling lights
  for (let x = cx - 1; x <= cx + 1; x++) {
    world.setBlock(x, baseY, zMin + 1, BLOCK_IDS.PINE_LUMBER_WALL, false);
  }
  world.setBlock(cx, baseY + 6, cz - 2, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);
  world.setBlock(cx, baseY + 6, cz + 2, BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, false);

  // Crisp welcoming low split-rail garden border (NO graveyard headstones!)
  for (const sx of [xMin - 2, xMax + 2]) {
    for (let z = cz - 4; z <= cz + 4; z += 4) {
      world.setBlock(sx, baseY, z, BLOCK_IDS.SPLIT_RAIL_FENCE, false);
    }
  }

  // Strictly clear full porch + doorway approach
  clearDoorApproach(world, cx - 1, baseY, zMax, 0, 1, 2, 5, ground);
  clearDoorApproach(world, cx, baseY, zMax, 0, 1, 2, 5, ground);

  // Tidy non-blocking loot placement flanking the altar platform
  ctx.registerContainer(
    makeContainer('ambulance_med', 'Chapel Relief Med Case', (cx - 3.0) * VOXEL_SIZE, baseY * VOXEL_SIZE, (zMin + 1.8) * VOXEL_SIZE, 0, 'medical'),
  );
  ctx.registerContainer(
    makeContainer('crate', 'Parish Supply Chest', (cx + 3.0) * VOXEL_SIZE, baseY * VOXEL_SIZE, (zMin + 1.8) * VOXEL_SIZE, 0, 'grocery'),
  );
  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: 'Timber Frontier Chapel (Meds & Rations)',
    kind: 'campsite',
  });
}

/**
 * 14. Abandoned Highway Weigh Station & Fuel Canopy (concrete apron, scale booth, canopy & clean wreck placement)
 */
export function stampWeighStation(ctx: StructureContext, cx: number, cz: number, title = 'Highway Weigh Station'): void {
  const { world } = ctx;
  const baseY = ctx.sampleHeight(cx, cz) + 1;
  ctx.levelPad(cx - 10, cz - 8, cx + 10, cz + 9, baseY, 12, BLOCK_IDS.ASPHALT_HIGHWAY);
  for (let x = cx - 9; x <= cx + 9; x++) {
    for (let z = cz - 6; z <= cz + 6; z++) {
      world.setBlock(x, baseY - 1, z, z >= cz + 1 ? BLOCK_IDS.ASPHALT_HIGHWAY : BLOCK_IDS.POURED_CONCRETE, false);
    }
  }
  // Fuel canopy pillars & corrugated roof
  for (const px of [cx - 6, cx + 2]) {
    for (let y = 0; y <= 6; y++) {
      world.setBlock(px, baseY + y, cz + 3, BLOCK_IDS.REINFORCED_CONCRETE, false);
    }
  }
  for (let x = cx - 7; x <= cx + 3; x++) {
    for (let z = cz + 1; z <= cz + 5; z++) {
      world.setBlock(x, baseY + 6, z, BLOCK_IDS.CORRUGATED_TIN_SHEET, false);
    }
  }
  // Scale house booth (north side)
  for (let y = 0; y <= 4; y++) {
    for (let x = cx - 3; x <= cx + 3; x++) {
      for (let z = cz - 5; z <= cz - 1; z++) {
        const isWall = x === cx - 3 || x === cx + 3 || z === cz - 5 || z === cz - 1;
        if (y === 4) {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.POURED_CONCRETE, false);
        } else if (isWall) {
          if (z === cz - 1 && x === 0 + cx && y <= 2) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.IRON_DOOR_CLOSED, false);
          } else if (z === cz - 1 && y === 2) {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.GLASS_CLEAR, false);
          } else {
            world.setBlock(x, baseY + y, z, BLOCK_IDS.CINDERBLOCK_WALL, false);
          }
        } else {
          world.setBlock(x, baseY + y, z, BLOCK_IDS.AIR, false);
        }
      }
    }
  }
  world.setBlock(cx + 7, baseY, cz - 3, BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, false);
  // Park sedan cleanly in outer lane away from pillars and booth
  ctx.registerProp(makeProp('broken_sedan', (cx - 1.5) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz + 8.5) * VOXEL_SIZE, 0.06, 'Abandoned Weigh Station Sedan'));
  ctx.registerContainer(
    makeContainer('crate', 'DOT Maintenance Crate', (cx + 1.8) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 3.6) * VOXEL_SIZE, 0, 'civilian'),
  );
  ctx.registerContainer(
    makeContainer('footlocker', 'Scale Operator Locker', (cx - 1.8) * VOXEL_SIZE, baseY * VOXEL_SIZE, (cz - 3.6) * VOXEL_SIZE, 0, 'civilian'),
  );
  ctx.registerPoi({
    name: title,
    x: cx * VOXEL_SIZE,
    y: baseY * VOXEL_SIZE,
    z: cz * VOXEL_SIZE,
    role: 'Highway Weigh Station (Fuel, Tools & Salvage)',
    kind: 'checkpoint',
  });
}
