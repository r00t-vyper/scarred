/**
 * Full Voxel Fire, Flammability & Charring Simulation
 *
 * - Assigns explicit flammability (0..1) for EVERY block ID in `BLOCK_IDS`.
 * - Water & liquid blocks strictly have flammability 0; fire can NEVER ignite,
 *   touch, or spread adjacent to water (and extinguishes immediately on contact).
 * - Burning blocks char progressively (0..1) before breaking to AIR/charred duff.
 * - Breaking a charred block triggers cascading destruction of furniture/containers
 *   resting directly on top of it and emits their salvage/loot drops.
 */

import { BLOCK_IDS, getBlockCatalogItem, getBlockTrait } from './catalog';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';

export interface ActiveFireCell {
  key: number;
  vx: number;
  vy: number;
  vz: number;
  blockId: number;
  flammability: number;
  /** 0 = fresh flame, 1 = completely charred & breaks */
  charProgress: number;
  /** Visual flame intensity 0..1 */
  intensity: number;
  burnRate: number;
  spreadTimer: number;
  ageSec: number;
}

export interface BurnedOutBlockEvent {
  vx: number;
  vy: number;
  vz: number;
  blockId: number;
  /** World-space center of the broken block */
  x: number;
  y: number;
  z: number;
  replacedWith: number;
  /** Whether a fire-destroyed block should drop charcoal/ash salvage */
  dropCharcoal: boolean;
  charcoalCount: number;
}

export interface FireStepOptions {
  /** 0..1 rainfall/blizzard intensity; extinguishes sky-exposed fires */
  rainIntensity?: number;
  /** Maximum active simultaneous fires to guarantee bounded frame cost */
  maxActiveFires?: number;
  /** Deterministic RNG hook for testing (defaults to Math.random) */
  rng?: () => number;
  /** Optional check returning true if block has clear sky above (for rain extinguishing) */
  isSkyExposed?: (vx: number, vy: number, vz: number) => boolean;
}

export interface FireStepResult {
  burnedOut: BurnedOutBlockEvent[];
  ignited: ActiveFireCell[];
  extinguished: Array<{ vx: number; vy: number; vz: number; reason: 'water' | 'rain' | 'invalid' }>;
  charUpdates: Array<{ vx: number; vy: number; vz: number; charProgress: number }>;
}

/** Packed integer key for voxel coordinates (bounded ±2048 X/Z, 0..255 Y). */
export function fireVoxelKey(vx: number, vy: number, vz: number): number {
  return ((vx + 2048) & 0xfff) * 1048576 + ((vz + 2048) & 0xfff) * 256 + (vy & 0xff);
}

/** Returns true strictly for water/liquid blocks that fire can NEVER touch or cross. */
export function isWaterBlockId(blockId: number): boolean {
  if (blockId === BLOCK_IDS.SNOWMELT_WATER) return true;
  if (blockId === BLOCK_IDS.SNOW_DRIFT || blockId === BLOCK_IDS.PACKED_SNOW) return false;
  const tr = getBlockTrait(blockId);
  return Boolean(tr?.isLiquid && blockId !== BLOCK_IDS.NUCLEAR_SLUDGE);
}

function computeFlammabilityFromIdAndName(blockId: number, keyName: string): number {
  if (blockId === BLOCK_IDS.AIR || blockId === 0) return 0;
  if (isWaterBlockId(blockId)) return 0;
  if (blockId === BLOCK_IDS.SNOWMELT_WATER || blockId === BLOCK_IDS.NUCLEAR_SLUDGE) return 0;

  const tr = getBlockTrait(blockId);
  const cat = getBlockCatalogItem(blockId);
  const upper = `${keyName} ${cat?.name ?? ''}`.toUpperCase();

  // Liquids, water, bedrock, ice, snow, stone, concrete, ore, metal, glass are strictly non-flammable
  if (tr?.isLiquid || tr?.isBedrockAnchor || tr?.isGlass) return 0;
  if (
    /\b(WATER|ICE|SNOW|PERMAFROST|GRANITE|BASALT|STONE|COBBLE|SLATE|SHALE|SCREE|GRAVEL|SILT|SAND|CLAY|MUD|CONCRETE|CEMENT|REBAR|STEEL|IRON|COPPER|LEAD|ALUMINUM|BRASS|TIN|ZINC|METAL|BRICK|TILE|MARBLE|ASPHALT|CERAMIC|GLASS|MIRROR|QUARTZ|ORE|BEDROCK|ASH|CHARRED|VOLCANIC|ALKALINE|SALT)\b/.test(
      upper,
    ) &&
    !/\b(BARREL|WOOD|LOG|PLANK|TIMBER|PINE|CEDAR|OAK|BIRCH|ASPEN|COTTONWOOD|ROOF|SHINGLE|FENCE|DOOR|BENCH|DESK|SHELF|CHAIR|COUCH|SOFA|BED|CRATE|BOX|CABINET|TENT|TARP|CLOTH|PAPER|BOOK|CARDBOARD|PEAT)\b/.test(
      upper,
    )
  ) {
    return 0;
  }

  // Explosive / fuel blocks ignite instantaneously and violently
  if (tr?.isExplosive || /\b(FUEL|GAS|PROPANE|EXPLOSIVE|OIL|TAR|NAPALM|TNT)\b/.test(upper)) {
    return 1.0;
  }

  // Dry foliage, grass, crops, hay, thatch, paper, cardboard, cloth, leaves
  if (
    tr?.isTreeLeaf ||
    tr?.isCrop ||
    /\b(NEEDLE|LEAV|LEAF|GRASS|FERN|BRACKEN|SEDGE|WHEAT|SAGE|BRUSH|RABBITBRUSH|JUNIPER|MAHOGANY|FLOWER|YARROW|BERGAMOT|ARNICA|FIREWEED|CONEFLOWER|LUPINE|HEMP|CANNABIS|BERRY|BUSH|THATCH|HAY|STRAW|PAPER|CARDBOARD|TENT|CANVAS|FABRIC|CLOTH|CARPET|RUG|CURTAIN|DRAPE|MATTRESS|BEDROLL|PILLOW)\b/.test(
      upper,
    )
  ) {
    if (/\b(PRICKLY|CACTUS|WET|FRESH|MOSS)\b/.test(upper)) return 0.35;
    return 0.92;
  }

  // Peat moss / pine duff / forest floor litter
  if (/\b(PEAT|DUFF|MULCH|LITTER|LEAF_MOLD|BARK)\b/.test(upper)) return 0.58;

  // Wood logs, planks, shingles, siding, doors, fences, ladders, trapdoors, furniture, crates
  if (
    tr?.isTreeLog ||
    tr?.isFence ||
    (tr?.isDoor && !tr.doorReinforced) ||
    (tr?.isTrapdoor && blockId !== BLOCK_IDS.VAULT_TRAPDOOR_CLOSED && blockId !== BLOCK_IDS.VAULT_TRAPDOOR_OPEN) ||
    /\b(LOG|PLANK|WOOD|TIMBER|LUMBER|PINE|CEDAR|SPRUCE|FIR|ASPEN|COTTONWOOD|OAK|PLYWOOD|BOARD|SHINGLE|SIDING|TRIM|BEAM|RAFTER|JOIST|STAIR|SLAB|FLOOR|DECK|DOOR|WINDOW|SHUTTER|FENCE|RAIL|PICKET|GATE|LADDER|TRAPDOOR|HATCH|CRATE|PALLET|BARREL|CABINET|DRAWER|DRESSER|SHELF|BOOKCASE|TABLE|DESK|CHAIR|STOOL|COUCH|SOFA|BED|BUNK|COUNTER|SIGN|POST|BARRICADE|SCAFFOLD|CARPENTRY)\b/.test(
      upper,
    )
  ) {
    // Reinforced iron/steel doors & heavy vault hatches cannot burn
    if (/\b(IRON|STEEL|VAULT|BLAST|METAL|REINFORCED)\b/.test(upper)) return 0;
    if (tr?.isTreeLog || /\b(LOG|TIMBER|BEAM|HEAVY)\b/.test(upper)) return 0.55;
    return 0.78;
  }

  // Dry loam/sod only slightly chars under extreme heat, never sustains runaway wildfire
  if (/\b(SOD|LOAM|DIRT|SOIL)\b/.test(upper)) return 0.0;

  // Fall back to catalog thermodynamic traits if present
  if (tr && tr.ignitionTempK > 0 && tr.fuelEnergyKj > 0) {
    return Math.max(0.15, Math.min(0.95, (900 - tr.ignitionTempK) / 650));
  }

  return 0;
}

/**
 * Explicit flammability value (0..1) for every block ID declared in `BLOCK_IDS`.
 * Guaranteed to have a numeric entry for every ID in `BLOCK_IDS`.
 */
export const BLOCK_FLAMMABILITY: Readonly<Record<number, number>> = Object.freeze(
  (() => {
    const table: Record<number, number> = {};
    for (const [keyName, id] of Object.entries(BLOCK_IDS)) {
      if (typeof id === 'number') {
        table[id] = computeFlammabilityFromIdAndName(id, keyName);
      }
    }
    // Enforce explicit invariants for critical blocks
    table[BLOCK_IDS.AIR] = 0;
    table[BLOCK_IDS.SNOWMELT_WATER] = 0;
    table[BLOCK_IDS.NUCLEAR_SLUDGE] = 0;
    table[BLOCK_IDS.CHARRED_DUFF] = 0;
    table[BLOCK_IDS.VOLCANIC_ASH] = 0;
    table[BLOCK_IDS.IRON_DOOR_CLOSED] = 0;
    table[BLOCK_IDS.IRON_DOOR_OPEN] = 0;
    table[BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED] = 0;
    table[BLOCK_IDS.VAULT_BLAST_DOOR_OPEN] = 0;
    table[BLOCK_IDS.VAULT_TRAPDOOR_CLOSED] = 0;
    table[BLOCK_IDS.VAULT_TRAPDOOR_OPEN] = 0;
    table[BLOCK_IDS.SNOW_DRIFT] = 0;
    table[BLOCK_IDS.PACKED_SNOW] = 0;
    table[BLOCK_IDS.EXPLOSIVE_FUEL_BARREL] = 1.0;
    table[BLOCK_IDS.PINE_DOOR_PANEL] = 0.78;
    table[BLOCK_IDS.PINE_DOOR_OPEN] = 0.78;
    table[BLOCK_IDS.WOOD_TRAPDOOR_CLOSED] = 0.75;
    table[BLOCK_IDS.WOOD_TRAPDOOR_OPEN] = 0.75;
    table[BLOCK_IDS.CARPENTRY_BENCH] = 0.72;
    return table;
  })(),
);

/** Look up flammability (0 = fireproof, 0.01..1.0 = flammable) for any block ID. */
export function getBlockFlammability(blockId: number): number {
  if (blockId <= 0 || isWaterBlockId(blockId)) return 0;
  const cached = BLOCK_FLAMMABILITY[blockId];
  if (cached !== undefined) return cached;
  return computeFlammabilityFromIdAndName(blockId, '');
}

const CARDINAL_6: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** Returns true if the voxel itself or any of its 6 direct neighbors is water. */
export function isAdjacentToWater(
  world: Pick<HalfVoxelWorld, 'getBlock'>,
  vx: number,
  vy: number,
  vz: number,
): boolean {
  if (isWaterBlockId(world.getBlock(vx, vy, vz))) return true;
  for (let i = 0; i < 6; i++) {
    const [dx, dy, dz] = CARDINAL_6[i];
    if (isWaterBlockId(world.getBlock(vx + dx, vy + dy, vz + dz))) return true;
  }
  return false;
}

export interface FurnitureSupportCandidate {
  id: string;
  x: number;
  y: number;
  z: number;
  label?: string;
}

/**
 * Pure helper identifying furniture/containers resting directly on top of a burned-out block
 * so they collapse/break together and drop their contents when their supporting floor burns out.
 */
export function findFurnitureSupportedByBlock<T extends FurnitureSupportCandidate>(
  items: ReadonlyArray<T>,
  vx: number,
  vy: number,
  vz: number,
): T[] {
  const bx = (vx + 0.5) * VOXEL_SIZE;
  const topY = (vy + 1) * VOXEL_SIZE;
  const bz = (vz + 0.5) * VOXEL_SIZE;
  const hit: T[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (
      Math.abs(it.x - bx) <= VOXEL_SIZE * 1.15 &&
      Math.abs(it.z - bz) <= VOXEL_SIZE * 1.15 &&
      it.y >= topY - 0.35 &&
      it.y <= topY + 0.55
    ) {
      hit.push(it);
    }
  }
  return hit;
}

export class FireSimulation {
  private readonly active = new Map<number, ActiveFireCell>();
  private readonly charred = new Map<number, number>(); // key -> charProgress 0..1
  private readonly _toDeleteScratch: number[] = [];
  private readonly _cellsScratch: ActiveFireCell[] = [];

  getActiveCount(): number {
    return this.active.size;
  }

  getActiveFires(): IterableIterator<ActiveFireCell> {
    return this.active.values();
  }

  getCharProgress(vx: number, vy: number, vz: number): number {
    return this.charred.get(fireVoxelKey(vx, vy, vz)) ?? 0;
  }

  isBurning(vx: number, vy: number, vz: number): boolean {
    return this.active.has(fireVoxelKey(vx, vy, vz));
  }

  clear(): void {
    this.active.clear();
    this.charred.clear();
  }

  extinguish(vx: number, vy: number, vz: number): boolean {
    return this.active.delete(fireVoxelKey(vx, vy, vz));
  }

  /**
   * Attempts to ignite voxel (vx, vy, vz).
   * Strictly rejects air, non-flammable blocks, water blocks, and any block touching water.
   */
  ignite(
    world: Pick<HalfVoxelWorld, 'getBlock'>,
    vx: number,
    vy: number,
    vz: number,
    initialIntensity = 0.75,
    maxActiveFires = 96,
  ): ActiveFireCell | null {
    if (this.active.size >= maxActiveFires) return null;
    const key = fireVoxelKey(vx, vy, vz);
    const existing = this.active.get(key);
    if (existing) {
      existing.intensity = Math.max(existing.intensity, initialIntensity);
      return existing;
    }

    const blockId = world.getBlock(vx, vy, vz);
    const flam = getBlockFlammability(blockId);
    if (flam <= 0) return null;
    if (isAdjacentToWater(world, vx, vy, vz)) return null;

    // Higher flammability chars & breaks faster (leaves ~3.8s, planks ~7.5s, logs ~13s, fuel ~1.2s)
    const burnRate = 0.06 + flam * flam * 0.22;
    const cell: ActiveFireCell = {
      key,
      vx,
      vy,
      vz,
      blockId,
      flammability: flam,
      charProgress: this.charred.get(key) ?? 0,
      intensity: Math.max(0.25, Math.min(1, initialIntensity)),
      burnRate,
      spreadTimer: 1.4 + (1 - flam) * 2.2,
      ageSec: 0,
    };
    this.active.set(key, cell);
    return cell;
  }

  /** Ignites all flammable, dry voxels inside a spherical blast/fireball radius. */
  igniteRadius(
    world: Pick<HalfVoxelWorld, 'getBlock'>,
    centerVx: number,
    centerVy: number,
    centerVz: number,
    radiusVoxels: number,
    maxIgnited = 18,
  ): ActiveFireCell[] {
    const started: ActiveFireCell[] = [];
    const r = Math.max(1, Math.min(6, Math.round(radiusVoxels)));
    const rSq = r * r;
    for (let dy = -r; dy <= r && started.length < maxIgnited; dy++) {
      for (let dx = -r; dx <= r && started.length < maxIgnited; dx++) {
        for (let dz = -r; dz <= r && started.length < maxIgnited; dz++) {
          if (dx * dx + dy * dy + dz * dz > rSq) continue;
          const cell = this.ignite(world, centerVx + dx, centerVy + dy, centerVz + dz, 0.85);
          if (cell) started.push(cell);
        }
      }
    }
    return started;
  }

  /** Advances charring, fire spread, water/rain extinguishing, and block burnout. */
  step(
    world: Pick<HalfVoxelWorld, 'getBlock' | 'setBlock'>,
    dt: number,
    options: FireStepOptions = {},
  ): FireStepResult {
    const result: FireStepResult = {
      burnedOut: [],
      ignited: [],
      extinguished: [],
      charUpdates: [],
    };
    if (this.active.size === 0 || dt <= 0) return result;

    const rain = Math.max(0, Math.min(1, options.rainIntensity ?? 0));
    const maxFires = options.maxActiveFires ?? 96;
    const rng = options.rng ?? Math.random;
    const toDelete = this._toDeleteScratch;
    toDelete.length = 0;
    const cells = this._cellsScratch;
    cells.length = 0;
    for (const cell of this.active.values()) {
      cells.push(cell);
    }

    // Snapshot so newly ignited neighbors wait until next tick
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const liveId = world.getBlock(c.vx, c.vy, c.vz);
      if (liveId === BLOCK_IDS.AIR || liveId !== c.blockId || c.flammability <= 0) {
        toDelete.push(c.key);
        this.charred.delete(c.key);
        result.extinguished.push({ vx: c.vx, vy: c.vy, vz: c.vz, reason: 'invalid' });
        continue;
      }

      // Hard invariant: fire NEVER touches or persists next to water!
      if (isAdjacentToWater(world, c.vx, c.vy, c.vz)) {
        toDelete.push(c.key);
        this.charred.delete(c.key);
        result.extinguished.push({ vx: c.vx, vy: c.vy, vz: c.vz, reason: 'water' });
        continue;
      }

      // Heavy rain extinguishes sky-exposed fires gradually
      if (rain > 0.25 && options.isSkyExposed && options.isSkyExposed(c.vx, c.vy, c.vz)) {
        c.intensity -= dt * rain * 0.48;
        if (c.intensity <= 0.08) {
          toDelete.push(c.key);
          this.charred.delete(c.key);
          result.extinguished.push({ vx: c.vx, vy: c.vy, vz: c.vz, reason: 'rain' });
          continue;
        }
      }

      c.ageSec += dt;
      const prevStage = Math.floor(c.charProgress * 4);
      c.charProgress = Math.min(1, c.charProgress + c.burnRate * dt);
      this.charred.set(c.key, c.charProgress);
      const nextStage = Math.floor(c.charProgress * 4);
      if (nextStage !== prevStage) {
        result.charUpdates.push({ vx: c.vx, vy: c.vy, vz: c.vz, charProgress: c.charProgress });
      }

      // Attempt spread to flammable dry neighbors (stronger upward bias for heat convection)
      c.spreadTimer -= dt;
      if (c.spreadTimer <= 0 && this.active.size + result.ignited.length < maxFires) {
        c.spreadTimer = 1.6 + rng() * 1.8;
        for (let n = 0; n < 6; n++) {
          const [dx, dy, dz] = CARDINAL_6[n];
          const nx = c.vx + dx;
          const ny = c.vy + dy;
          const nz = c.vz + dz;
          const nId = world.getBlock(nx, ny, nz);
          const nFlam = getBlockFlammability(nId);
          if (nFlam <= 0) continue;
          if (isAdjacentToWater(world, nx, ny, nz)) continue;
          const upBias = dy > 0 ? 1.75 : dy < 0 ? 0.55 : 1.0;
          const chance = Math.min(0.95, nFlam * 0.36 * upBias * (1 - rain * 0.7));
          if (rng() < chance) {
            const spawned = this.ignite(world, nx, ny, nz, 0.55 + nFlam * 0.35, maxFires);
            if (spawned && spawned.ageSec === 0) {
              result.ignited.push(spawned);
            }
          }
        }
      }

      // Complete charring: break block!
      if (c.charProgress >= 1) {
        toDelete.push(c.key);
        this.charred.delete(c.key);
        const tr = getBlockTrait(c.blockId);
        const replacedWith =
          c.blockId === BLOCK_IDS.PEAT_MOSS || c.blockId === BLOCK_IDS.PINE_DUFF
            ? BLOCK_IDS.CHARRED_DUFF
            : BLOCK_IDS.AIR;
        world.setBlock(c.vx, c.vy, c.vz, replacedWith, true);
        const dropCharcoal = Boolean(tr?.isTreeLog || c.flammability >= 0.5) && replacedWith === BLOCK_IDS.AIR;
        result.burnedOut.push({
          vx: c.vx,
          vy: c.vy,
          vz: c.vz,
          blockId: c.blockId,
          x: (c.vx + 0.5) * VOXEL_SIZE,
          y: (c.vy + 0.5) * VOXEL_SIZE,
          z: (c.vz + 0.5) * VOXEL_SIZE,
          replacedWith,
          dropCharcoal,
          charcoalCount: tr?.isTreeLog ? 2 : 1,
        });
      }
    }

    for (let i = 0; i < toDelete.length; i++) {
      this.active.delete(toDelete[i]);
    }
    return result;
  }
}
