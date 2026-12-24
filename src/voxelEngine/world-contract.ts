/**
 * Core shared contract, constants, packed quad bit-layout helpers,
 * and interfaces for the deterministic voxel & multi-tier LOD engine.
 *
 * Strictly zero Node-only imports, zero BigInt in hot loops, zero stubs.
 */

// ---------------------------------------------------------------------------
// World & LOD Pyramid Constants
// ---------------------------------------------------------------------------

/** 1 voxel at LOD0 = 1.0 meter. */
export const VOXEL_SCALE_M = 1.0;

/** LOD0 chunk edge dimension in voxels (32 x 32 x 32 = 32,768). */
export const CHUNK_SIZE = 32;
export const CHUNK_SHIFT = 5;
export const CHUNK_MASK = 31;
export const CHUNK_AREA = CHUNK_SIZE * CHUNK_SIZE; // 1024
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE; // 32768

/** Padded volume edge for neighbor-aware meshing (34 x 34 x 34). */
export const PADDED_SIZE = 34;

/** World Y bounds in meters/voxels (inclusive min, exclusive max). */
export const WORLD_MIN_Y = -64;
export const WORLD_MAX_Y = 320;
export const WORLD_HEIGHT = WORLD_MAX_Y - WORLD_MIN_Y; // 384 = 12 chunks tall
export const CHUNK_MIN_Y_IDX = WORLD_MIN_Y >> CHUNK_SHIFT; // -2
export const CHUNK_MAX_Y_IDX = (WORLD_MAX_Y >> CHUNK_SHIFT) - 1; // 9

/** Coarse superchunk region size (blocks). */
export const REGION_SIZE = 256;
export const REGION_SHIFT = 8;

/** Multi-tier LOD pyramid (LOD0..LOD5 = 1x to 32x). */
export const LOD_COUNT = 6;
export const LOD_DISTANCES: readonly number[] = [
  192,  // LOD0: 1x1x1  (0–192m, full detail + collision)
  448,  // LOD1: 2x2x2  (192–448m)
  960,  // LOD2: 4x4x4  (448–960m)
  2048, // LOD3: 8x8x8  (960–2048m)
  4096, // LOD4: 16x16x16 (2048–4096m)
  8192, // LOD5: 32x32x32 (4096–8192m+ skyline)
];
export const LOD_HYSTERESIS_MARGIN = 24; // meters

// ---------------------------------------------------------------------------
// Enums (numeric for flat TypedArray storage)
// ---------------------------------------------------------------------------

export const enum ChunkKind {
  EmptyUniformAir = 0,
  UniformSolid = 1,
  Mixed = 2,
}

export const enum FaceDir {
  PosX = 0,
  NegX = 1,
  PosY = 2,
  NegY = 3,
  PosZ = 4,
  NegZ = 5,
}

export const enum PassKind {
  Opaque = 0,
  Cutout = 1,
  Translucent = 2,
}

export const BUCKET_COUNT = 18; // 3 passes * 6 face directions

export const enum WriteMode {
  ReplaceAll = 0,
  KeepExistingSolid = 1,
  CarveAir = 2,
  OnlyIfAir = 3,
  ReplaceTerrainOnly = 4,
}

export const enum TerrainAdaptation {
  None = 0,
  BeardThin = 1,
  BeardBox = 2,
  Bury = 3,
  Encapsulate = 4,
}

/** 8-entry dihedral symmetry index: rot (0..3) | (flipX << 2). */
export const enum SymmetryIndex {
  Rot0 = 0,
  Rot90 = 1,
  Rot180 = 2,
  Rot270 = 3,
  FlipXRot0 = 4,
  FlipXRot90 = 5,
  FlipXRot180 = 6,
  FlipXRot270 = 7,
}

export const enum DebugMode {
  Standard = 0,
  LodTier = 1,
  UniformSkip = 2,
  FaceBucketCulled = 3,
  DirtyUploading = 4,
  StructureBounds = 5,
}

export const enum MaterialClass {
  Air = 0,
  Water = 1,
  DecorFoliage = 2,
  Glass = 3,
  RoofTrim = 4,
  SolidStructural = 5,
  Emissive = 6,
}

// ---------------------------------------------------------------------------
// Block IDs & Metadata Table (compact 0..63 palette, expandable to 1024)
// ---------------------------------------------------------------------------

export const enum BlockId {
  Air = 0,
  Bedrock = 1,
  Stone = 2,
  Granite = 3,
  Slate = 4,
  Dirt = 5,
  Grass = 6,
  Sand = 7,
  Gravel = 8,
  Snow = 9,
  Water = 10,
  TimberLog = 11,
  TimberPlanks = 12,
  Cobble = 13,
  StoneBrick = 14,
  CutSandstone = 15,
  IronBlock = 16,
  RoofShingle = 17,
  ClayTile = 18,
  Glass = 19,
  Leaves = 20,
  Torch = 21,
  Lantern = 22,
  BeaconCrystal = 23,
  DungeonBrick = 24,
  MossyCobble = 25,
  BridgeArch = 26,
  StairStone = 27,
  StairWood = 28,
  DoorWood = 29,
  Ladder = 30,
  Crate = 31,
  Marble = 32,
  GoldTrim = 33,
  Basalt = 34,
  Obsidian = 35,
  Ice = 36,
  TorchLit = 37,
  IronBars = 38,
  CarvedStone = 39,
  Banner = 40,
  CopperRoof = 41,
}

export interface BlockMeta {
  readonly id: number;
  readonly name: string;
  readonly pass: PassKind;
  readonly matClass: MaterialClass;
  readonly opaque: boolean;
  readonly emissive: boolean;
  readonly light: number; // 0..15
  readonly r: number; // 0..255
  readonly g: number;
  readonly b: number;
  readonly roughness: number; // 0..255
  readonly directional: boolean;
}

export const MAX_BLOCK_IDS = 1024;

export const BLOCK_OPAQUE = new Uint8Array(MAX_BLOCK_IDS);
export const BLOCK_PASS = new Uint8Array(MAX_BLOCK_IDS);
export const BLOCK_MAT_CLASS = new Uint8Array(MAX_BLOCK_IDS);
export const BLOCK_EMISSIVE = new Uint8Array(MAX_BLOCK_IDS);
export const BLOCK_LIGHT = new Uint8Array(MAX_BLOCK_IDS);
export const BLOCK_DIRECTIONAL = new Uint8Array(MAX_BLOCK_IDS);
/** RGBA8 palette for WebGL2 DataTexture (1024 x 1). */
export const BLOCK_PALETTE_RGBA = new Uint8Array(MAX_BLOCK_IDS * 4);
/** Extra material byte table (roughness, emissive, metallic). */
export const BLOCK_MATERIAL_EXTRA = new Uint8Array(MAX_BLOCK_IDS * 4);

const BLOCK_DEFS: readonly BlockMeta[] = [
  { id: BlockId.Air, name: 'air', pass: PassKind.Opaque, matClass: MaterialClass.Air, opaque: false, emissive: false, light: 0, r: 0, g: 0, b: 0, roughness: 255, directional: false },
  { id: BlockId.Bedrock, name: 'bedrock', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 34, g: 34, b: 38, roughness: 240, directional: false },
  { id: BlockId.Stone, name: 'stone', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 120, g: 122, b: 126, roughness: 225, directional: false },
  { id: BlockId.Granite, name: 'granite', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 138, g: 112, b: 102, roughness: 220, directional: false },
  { id: BlockId.Slate, name: 'slate', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 78, g: 84, b: 92, roughness: 210, directional: false },
  { id: BlockId.Dirt, name: 'dirt', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 118, g: 86, b: 58, roughness: 245, directional: false },
  { id: BlockId.Grass, name: 'grass', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 92, g: 126, b: 64, roughness: 235, directional: false },
  { id: BlockId.Sand, name: 'sand', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 194, g: 174, b: 126, roughness: 240, directional: false },
  { id: BlockId.Gravel, name: 'gravel', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 128, g: 124, b: 118, roughness: 245, directional: false },
  { id: BlockId.Snow, name: 'snow', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 228, g: 234, b: 242, roughness: 210, directional: false },
  { id: BlockId.Water, name: 'water', pass: PassKind.Translucent, matClass: MaterialClass.Water, opaque: false, emissive: false, light: 0, r: 44, g: 108, b: 158, roughness: 24, directional: false },
  { id: BlockId.TimberLog, name: 'timber_log', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 104, g: 76, b: 48, roughness: 225, directional: true },
  { id: BlockId.TimberPlanks, name: 'timber_planks', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 148, g: 112, b: 74, roughness: 215, directional: false },
  { id: BlockId.Cobble, name: 'cobble', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 110, g: 108, b: 104, roughness: 235, directional: false },
  { id: BlockId.StoneBrick, name: 'stone_brick', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 132, g: 130, b: 122, roughness: 215, directional: false },
  { id: BlockId.CutSandstone, name: 'cut_sandstone', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 196, g: 170, b: 128, roughness: 205, directional: false },
  { id: BlockId.IronBlock, name: 'iron_block', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 134, g: 140, b: 148, roughness: 95, directional: false },
  { id: BlockId.RoofShingle, name: 'roof_shingle', pass: PassKind.Opaque, matClass: MaterialClass.RoofTrim, opaque: true, emissive: false, light: 0, r: 96, g: 58, b: 48, roughness: 220, directional: false },
  { id: BlockId.ClayTile, name: 'clay_tile', pass: PassKind.Opaque, matClass: MaterialClass.RoofTrim, opaque: true, emissive: false, light: 0, r: 158, g: 82, b: 56, roughness: 210, directional: false },
  { id: BlockId.Glass, name: 'glass', pass: PassKind.Translucent, matClass: MaterialClass.Glass, opaque: false, emissive: false, light: 0, r: 168, g: 212, b: 232, roughness: 16, directional: false },
  { id: BlockId.Leaves, name: 'leaves', pass: PassKind.Cutout, matClass: MaterialClass.DecorFoliage, opaque: false, emissive: false, light: 0, r: 58, g: 98, b: 52, roughness: 230, directional: false },
  { id: BlockId.Torch, name: 'torch', pass: PassKind.Cutout, matClass: MaterialClass.Emissive, opaque: false, emissive: true, light: 13, r: 255, g: 178, b: 74, roughness: 160, directional: true },
  { id: BlockId.Lantern, name: 'lantern', pass: PassKind.Opaque, matClass: MaterialClass.Emissive, opaque: true, emissive: true, light: 14, r: 255, g: 196, b: 102, roughness: 120, directional: false },
  { id: BlockId.BeaconCrystal, name: 'beacon_crystal', pass: PassKind.Opaque, matClass: MaterialClass.Emissive, opaque: true, emissive: true, light: 15, r: 112, g: 244, b: 255, roughness: 20, directional: false },
  { id: BlockId.DungeonBrick, name: 'dungeon_brick', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 72, g: 76, b: 82, roughness: 235, directional: false },
  { id: BlockId.MossyCobble, name: 'mossy_cobble', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 84, g: 104, b: 76, roughness: 235, directional: false },
  { id: BlockId.BridgeArch, name: 'bridge_arch', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 148, g: 138, b: 124, roughness: 210, directional: false },
  { id: BlockId.StairStone, name: 'stair_stone', pass: PassKind.Opaque, matClass: MaterialClass.RoofTrim, opaque: true, emissive: false, light: 0, r: 138, g: 136, b: 128, roughness: 220, directional: true },
  { id: BlockId.StairWood, name: 'stair_wood', pass: PassKind.Opaque, matClass: MaterialClass.RoofTrim, opaque: true, emissive: false, light: 0, r: 144, g: 106, b: 68, roughness: 215, directional: true },
  { id: BlockId.DoorWood, name: 'door_wood', pass: PassKind.Cutout, matClass: MaterialClass.RoofTrim, opaque: false, emissive: false, light: 0, r: 112, g: 74, b: 44, roughness: 210, directional: true },
  { id: BlockId.Ladder, name: 'ladder', pass: PassKind.Cutout, matClass: MaterialClass.DecorFoliage, opaque: false, emissive: false, light: 0, r: 132, g: 98, b: 62, roughness: 220, directional: true },
  { id: BlockId.Crate, name: 'crate', pass: PassKind.Opaque, matClass: MaterialClass.DecorFoliage, opaque: true, emissive: false, light: 0, r: 138, g: 100, b: 60, roughness: 225, directional: false },
  { id: BlockId.Marble, name: 'marble', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 218, g: 214, b: 204, roughness: 120, directional: false },
  { id: BlockId.GoldTrim, name: 'gold_trim', pass: PassKind.Opaque, matClass: MaterialClass.RoofTrim, opaque: true, emissive: false, light: 0, r: 216, g: 172, b: 68, roughness: 65, directional: false },
  { id: BlockId.Basalt, name: 'basalt', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 58, g: 58, b: 64, roughness: 235, directional: false },
  { id: BlockId.Obsidian, name: 'obsidian', pass: PassKind.Opaque, matClass: MaterialClass.SolidStructural, opaque: true, emissive: false, light: 0, r: 28, g: 22, b: 36, roughness: 55, directional: false },
  { id: BlockId.Ice, name: 'ice', pass: PassKind.Translucent, matClass: MaterialClass.Glass, opaque: false, emissive: false, light: 0, r: 178, g: 218, b: 244, roughness: 32, directional: false },
  { id: BlockId.TorchLit, name: 'torch_lit', pass: PassKind.Cutout, matClass: MaterialClass.Emissive, opaque: false, emissive: true, light: 15, r: 255, g: 210, b: 96, roughness: 140, directional: true },
  { id: BlockId.IronBars, name: 'iron_bars', pass: PassKind.Cutout, matClass: MaterialClass.DecorFoliage, opaque: false, emissive: false, light: 0, r: 78, g: 82, b: 88, roughness: 110, directional: false },
  { id: BlockId.CarvedStone, name: 'carved_stone', pass: PassKind.Opaque, matClass: MaterialClass.RoofTrim, opaque: true, emissive: false, light: 0, r: 154, g: 148, b: 136, roughness: 205, directional: false },
  { id: BlockId.Banner, name: 'banner', pass: PassKind.Cutout, matClass: MaterialClass.DecorFoliage, opaque: false, emissive: false, light: 0, r: 164, g: 46, b: 42, roughness: 230, directional: true },
  { id: BlockId.CopperRoof, name: 'copper_roof', pass: PassKind.Opaque, matClass: MaterialClass.RoofTrim, opaque: true, emissive: false, light: 0, r: 96, g: 158, b: 136, roughness: 145, directional: false },
];

for (let i = 0; i < BLOCK_DEFS.length; i++) {
  const b = BLOCK_DEFS[i]!;
  BLOCK_OPAQUE[b.id] = b.opaque ? 1 : 0;
  BLOCK_PASS[b.id] = b.pass;
  BLOCK_MAT_CLASS[b.id] = b.matClass;
  BLOCK_EMISSIVE[b.id] = b.emissive ? 1 : 0;
  BLOCK_LIGHT[b.id] = b.light;
  BLOCK_DIRECTIONAL[b.id] = b.directional ? 1 : 0;
  const o = b.id * 4;
  BLOCK_PALETTE_RGBA[o] = b.r;
  BLOCK_PALETTE_RGBA[o + 1] = b.g;
  BLOCK_PALETTE_RGBA[o + 2] = b.b;
  BLOCK_PALETTE_RGBA[o + 3] = b.pass === PassKind.Translucent ? (b.id === BlockId.Water ? 175 : 140) : 255;
  BLOCK_MATERIAL_EXTRA[o] = b.roughness;
  BLOCK_MATERIAL_EXTRA[o + 1] = b.emissive ? 255 : 0;
  BLOCK_MATERIAL_EXTRA[o + 2] = b.id === BlockId.IronBlock || b.id === BlockId.GoldTrim || b.id === BlockId.CopperRoof ? 210 : 0;
  BLOCK_MATERIAL_EXTRA[o + 3] = b.pass;
}

// ---------------------------------------------------------------------------
// 2 x Uint32 Packed Quad Bit-Layout Helpers (NO BigInt)
// ---------------------------------------------------------------------------

/** Pack low 32-bit word: x(5), y(5), z(5), w-1(5), h-1(5), face(3), aoSummary(4). */
export function packQuadLo(
  x: number,
  y: number,
  z: number,
  wMinus1: number,
  hMinus1: number,
  face: number,
  aoSummary: number,
): number {
  return (
    (x & 31) |
    ((y & 31) << 5) |
    ((z & 31) << 10) |
    ((wMinus1 & 31) << 15) |
    ((hMinus1 & 31) << 20) |
    ((face & 7) << 25) |
    ((aoSummary & 15) << 28)
  ) >>> 0;
}

/** Pack high 32-bit word: blockId(10), skyLight(4), blockLight(4), pass(2), rotFlip(2), emissive(1), skirt(1), aoCorners(8). */
export function packQuadHi(
  blockId: number,
  skyLight: number,
  blockLight: number,
  pass: number,
  rotFlip: number,
  emissive: number,
  skirt: number,
  aoCorners: number,
): number {
  return (
    (blockId & 1023) |
    ((skyLight & 15) << 10) |
    ((blockLight & 15) << 14) |
    ((pass & 3) << 18) |
    ((rotFlip & 3) << 20) |
    ((emissive & 1) << 22) |
    ((skirt & 1) << 23) |
    ((aoCorners & 255) << 24)
  ) >>> 0;
}

export function unpackQuadX(lo: number): number { return lo & 31; }
export function unpackQuadY(lo: number): number { return (lo >>> 5) & 31; }
export function unpackQuadZ(lo: number): number { return (lo >>> 10) & 31; }
export function unpackQuadW(lo: number): number { return ((lo >>> 15) & 31) + 1; }
export function unpackQuadH(lo: number): number { return ((lo >>> 20) & 31) + 1; }
export function unpackQuadFace(lo: number): number { return (lo >>> 25) & 7; }
export function unpackQuadBlockId(hi: number): number { return hi & 1023; }
export function unpackQuadSkyLight(hi: number): number { return (hi >>> 10) & 15; }
export function unpackQuadBlockLight(hi: number): number { return (hi >>> 14) & 15; }
export function unpackQuadPass(hi: number): number { return (hi >>> 18) & 3; }
export function unpackQuadEmissive(hi: number): number { return (hi >>> 22) & 1; }
export function unpackQuadSkirt(hi: number): number { return (hi >>> 23) & 1; }
export function unpackQuadAoCorners(hi: number): number { return (hi >>> 24) & 255; }

// ---------------------------------------------------------------------------
// Structure Schema & Planning Contracts
// ---------------------------------------------------------------------------

export interface SocketDef {
  readonly id: string;
  readonly tag: string;
  /** Local position inside piece bounding box (0..size-1). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Outward facing direction of the socket. */
  readonly face: FaceDir;
  /** Socket pool allowed to attach here. */
  readonly poolId: string;
  /** Whether a terminator piece must seal this socket if expansion stops. */
  readonly required: boolean;
}

/**
 * Compiled sparse voxel payload for a structure piece.
 * Every voxel entry is packed into 2 Uint32 words or 1 Uint32 word:
 * - word: x(6) | y(6)<<6 | z(6)<<12 | blockId(10)<<18 | writeMode(3)<<28 | (rotMeta1Bit)<<31
 * Supports piece sizes up to 64x64x64.
 * For directional state (0..15), we keep a parallel Uint8Array `states`.
 */
export interface SparsePieceVoxels {
  readonly count: number;
  readonly words: Uint32Array;
  readonly states: Uint8Array;
}

export interface PieceDef {
  readonly id: string;
  readonly sizeX: number;
  readonly sizeY: number;
  readonly sizeZ: number;
  readonly weight: number;
  readonly maxPerStructure: number;
  readonly minDepth: number;
  readonly maxDepth: number;
  readonly allowRotate: boolean;
  readonly allowFlipX: boolean;
  readonly writeMode: WriteMode;
  readonly adaptation: TerrainAdaptation;
  readonly foundationBlockId: number;
  readonly sockets: readonly SocketDef[];
  readonly isTerminator?: boolean;
  /** Deterministic procedural builder returning sparse voxels. */
  readonly build: () => SparsePieceVoxels;
  /** Idempotent entity/loot spawn offsets relative to piece origin. */
  readonly spawns?: readonly SpawnMarkerDef[];
}

export interface SpawnMarkerDef {
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly tag: string;
}

export interface SocketPoolDef {
  readonly id: string;
  readonly pieceIds: readonly string[];
  readonly terminatorPieceId: string;
}

export interface StructureDef {
  readonly id: string;
  readonly name: string;
  readonly archetype:
    | 'single_monolith_ruin'
    | 'modular_village_settlement'
    | 'subterranean_dungeon_complex'
    | 'cliffside_bridge_or_viaduct'
    | 'mega_citadel_or_castle'
    | 'vertical_spire_or_sanctum';
  readonly weight: number;
  readonly minSpacingM: number;
  readonly maxSlopeY: number;
  readonly allowWater: boolean;
  readonly requireWater: boolean;
  readonly maxDepth: number;
  readonly maxPieces: number;
  readonly maxRadiusM: number;
  readonly rootYOffset: number;
  readonly allowedBiomes: readonly number[]; // 0=plains, 1=forest, 2=mountain, 3=desert, 4=snow, 5=coast
  readonly startPieceId: string;
  readonly pieces: readonly PieceDef[];
  readonly pools: readonly SocketPoolDef[];
}

export interface StructurePiece {
  readonly pieceIndex: number;
  readonly pieceId: string;
  readonly symmetry: SymmetryIndex;
  /** World-space minimum corner of the rotated piece AABB. */
  readonly worldX: number;
  readonly worldY: number;
  readonly worldZ: number;
  /** Rotated world dimensions. */
  readonly sizeX: number;
  readonly sizeY: number;
  readonly sizeZ: number;
  readonly depth: number;
  readonly writeMode: WriteMode;
  readonly adaptation: TerrainAdaptation;
  readonly foundationBlockId: number;
}

export interface TerrainPadField {
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
  readonly targetY: number;
  readonly blendRadius: number;
  readonly adaptation: TerrainAdaptation;
}

export interface SpawnInstance {
  readonly key: string; // deterministic: `${structureId}:${pieceId}:${lx},${ly},${lz}`
  readonly kind: string;
  readonly tag: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface StructureInstance {
  readonly id: number; // deterministic 32-bit hash key
  readonly defId: string;
  readonly archetype: StructureDef['archetype'];
  readonly regionX: number;
  readonly regionZ: number;
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
  readonly pieces: readonly StructurePiece[];
  readonly pads: readonly TerrainPadField[];
  readonly spawns: readonly SpawnInstance[];
}

// ---------------------------------------------------------------------------
// Chunk Build & Streaming Output Contracts
// ---------------------------------------------------------------------------

export interface ChunkBuildRequest {
  readonly jobId: number;
  readonly epoch: number;
  readonly seed: number;
  readonly lod: number; // 0..5
  readonly cx: number;  // chunk coordinate at given LOD
  readonly cy: number;
  readonly cz: number;
  readonly priority: number;
  readonly hasSkirt: boolean;
  /** Optional player-edit delta overrides (packed local idx -> blockId). */
  readonly editIndices?: Uint16Array;
  readonly editValues?: Uint16Array;
}

export interface ChunkBuildOutput {
  readonly jobId: number;
  readonly epoch: number;
  readonly lod: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly kind: ChunkKind;
  readonly quadCount: number;
  /** Interleaved 2 x Uint32 per quad (length = quadCount * 2). */
  readonly quads: Uint32Array;
  /** Contiguous offset (in quads) for each of the 18 (pass * 6 + faceDir) buckets. */
  readonly bucketOffsets: Int32Array;
  /** Quad count for each of the 18 buckets. */
  readonly bucketCounts: Int32Array;
  /** Optional compact voxel hash for determinism verification. */
  readonly voxelHash: number;
  /** Worker timings (milliseconds). */
  readonly terrainMs: number;
  readonly structureMs: number;
  readonly meshMs: number;
  /** Whether any structure piece overlapped this chunk. */
  readonly hadStructure: boolean;
  /** Uniform block id when kind === UniformSolid. */
  readonly uniformBlockId: number;
}

export interface WorldEditEvent {
  readonly wx: number;
  readonly wy: number;
  readonly wz: number;
  readonly blockId: number;
  readonly timestamp: number;
}

// ---------------------------------------------------------------------------
// Persistence & Render Backend Interfaces
// ---------------------------------------------------------------------------

export interface StoredChunkDelta {
  readonly key: string;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly indices: Uint16Array;
  readonly values: Uint16Array;
  readonly version: number;
}

export interface StoredMipTile {
  readonly key: string;
  readonly lod: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  /** RLE-compressed (count u16, blockId u16) pairs. */
  readonly rleData: Uint16Array;
  readonly version: number;
}

export interface IWorldStorage {
  init(): Promise<void>;
  getChunkDelta(cx: number, cy: number, cz: number): Promise<StoredChunkDelta | null>;
  putChunkDelta(delta: StoredChunkDelta): Promise<void>;
  getMipTile(lod: number, cx: number, cy: number, cz: number): Promise<StoredMipTile | null>;
  putMipTile(tile: StoredMipTile): Promise<void>;
  listAllDeltas(): Promise<readonly StoredChunkDelta[]>;
  clear(): Promise<void>;
}

export interface RenderFrameStats {
  readonly drawCalls: number;
  readonly quadsDrawn: number;
  readonly quadsCulled: number;
  readonly chunksRendered: number;
  readonly chunksUniformSkipped: number;
  readonly bucketsCulled: number;
  readonly vramUsedBytes: number;
  readonly vramTotalBytes: number;
  readonly fragmentationPct: number;
}

export interface TelemetrySnapshot {
  readonly fps: number;
  readonly frameP50Ms: number;
  readonly frameP95Ms: number;
  readonly frameP99Ms: number;
  readonly drawCalls: number;
  readonly quadsDrawn: number;
  readonly quadsCulledPct: number;
  readonly vramUsedMB: number;
  readonly vramTotalMB: number;
  readonly fragmentationPct: number;
  readonly workerQueueDepth: number;
  readonly workerCancelled: number;
  readonly uploadMBPerFrame: number;
  readonly regionCacheHitPct: number;
  readonly debugMode: DebugMode;
  readonly backendName: string;
}

/**
 * Clean backend abstraction so WebGPU Compute + Hi-Z + DrawIndirect
 * can drop in later without touching world, LOD, or streaming code.
 */
export interface IRenderBackend {
  readonly name: string;
  readonly supportsMultiDraw: boolean;
  setDebugMode(mode: DebugMode): void;
  uploadChunk(output: ChunkBuildOutput): boolean;
  removeChunk(lod: number, cx: number, cy: number, cz: number): void;
  render(
    viewProj: Float32Array,
    camX: number,
    camY: number,
    camZ: number,
    sunDirX: number,
    sunDirY: number,
    sunDirZ: number,
    timeSec: number,
    viewportW: number,
    viewportH: number,
  ): RenderFrameStats;
  getMemoryStats(): { usedBytes: number; totalBytes: number; fragmentationPct: number };
  dispose(): void;
}
