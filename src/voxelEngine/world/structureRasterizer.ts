/**
 * Chunk-space clipped structure rasterizer enforcing strict deterministic write order:
 *   1. BaseTerrain (already written)
 *   2. TerrainPad (fused inside terrainGen)
 *   3. Shell (solid walls/floors)
 *   4. CarveInterior (air carving inside rooms/tunnels)
 *   5. FoundationSkirts (downward solid extrusion from piece base to terrain column)
 *   6. Trim / Stairs / Doors / Roofs
 *   7. Props / Lighting / Emissives
 *   8. PlayerEditDeltaOverlay (applied strictly last)
 *
 * ZERO heap allocations inside the voxel stamping loop.
 */

import {
  BLOCK_EMISSIVE,
  BLOCK_MAT_CLASS,
  CHUNK_MASK,
  CHUNK_SIZE,
  MaterialClass,
  TerrainAdaptation,
  WORLD_MIN_Y,
  WriteMode,
  type PieceDef,
  type SparsePieceVoxels,
  type StructureInstance,
  type StructurePiece,
} from '../world-contract.ts';
import { transformLocalX, transformLocalZ } from './structureSchema.ts';
import type { TerrainScratch } from './terrainGen.ts';

/** Compiled template registry holding cached SparsePieceVoxels keyed by `${defId}:${pieceId}`. */
export class CompiledPieceLibrary {
  private readonly cache = new Map<string, SparsePieceVoxels>();
  private readonly pieceDefs = new Map<string, PieceDef>();

  register(defId: string, piece: PieceDef): void {
    const key = `${defId}:${piece.id}`;
    this.pieceDefs.set(key, piece);
    this.cache.set(key, piece.build());
  }

  getVoxels(defId: string, pieceId: string): SparsePieceVoxels | undefined {
    return this.cache.get(`${defId}:${pieceId}`);
  }

  getDef(defId: string, pieceId: string): PieceDef | undefined {
    return this.pieceDefs.get(`${defId}:${pieceId}`);
  }
}

/** Decide whether a voxel write is permitted under the specified WriteMode. */
function applyWriteMode(existing: number, blockId: number, mode: number): number {
  switch (mode) {
    case WriteMode.ReplaceAll:
      return blockId;
    case WriteMode.KeepExistingSolid:
      return existing !== 0 ? existing : blockId;
    case WriteMode.CarveAir:
      return 0;
    case WriteMode.OnlyIfAir:
      return existing === 0 ? blockId : existing;
    case WriteMode.ReplaceTerrainOnly:
      // Replace non-emissive natural/air blocks without breaking structural lamps/beacons
      return BLOCK_EMISSIVE[existing] === 1 ? existing : blockId;
    default:
      return blockId;
  }
}

function classifyPassPriority(blockId: number, mode: number): number {
  if (mode === WriteMode.CarveAir) return 1; // CarveInterior
  const mc = BLOCK_MAT_CLASS[blockId]!;
  if (mc === MaterialClass.Emissive) return 3; // Props / Lighting
  if (mc === MaterialClass.RoofTrim || mc === MaterialClass.DecorFoliage || mc === MaterialClass.Glass) {
    return 2; // Trim / Stairs / Doors / Roofs
  }
  return 0; // Shell
}

/** Stamp a single pass (0=Shell, 1=Carve, 2=Trim, 3=Lighting) of one piece clipped to chunk bounds. */
function stampPiecePass(
  voxels: Uint16Array,
  originX: number,
  originY: number,
  originZ: number,
  piece: StructurePiece,
  pDef: PieceDef,
  sparse: SparsePieceVoxels,
  pass: number,
): number {
  const words = sparse.words;
  const count = sparse.count;
  const sym = piece.symmetry;
  const sx = pDef.sizeX;
  const sz = pDef.sizeZ;
  const px = piece.worldX;
  const py = piece.worldY;
  const pz = piece.worldZ;
  const cMaxX = originX + CHUNK_SIZE;
  const cMaxY = originY + CHUNK_SIZE;
  const cMaxZ = originZ + CHUNK_SIZE;

  let wrote = 0;

  for (let i = 0; i < count; i++) {
    const w = words[i]!;
    const bid = (w >>> 18) & 1023;
    const wMode = (w >>> 28) & 7;
    if (classifyPassPriority(bid, wMode) !== pass) continue;

    const lxRaw = w & 63;
    const lyRaw = (w >>> 6) & 63;
    const lzRaw = (w >>> 12) & 63;

    const wx = px + transformLocalX(lxRaw, lzRaw, sx, sz, sym);
    if (wx < originX || wx >= cMaxX) continue;
    const wy = py + lyRaw;
    if (wy < originY || wy >= cMaxY) continue;
    const wz = pz + transformLocalZ(lxRaw, lzRaw, sx, sz, sym);
    if (wz < originZ || wz >= cMaxZ) continue;

    const cx = wx - originX;
    const cy = wy - originY;
    const cz = wz - originZ;
    const outIdx = (cy * CHUNK_SIZE + cz) * CHUNK_SIZE + cx;
    const next = applyWriteMode(voxels[outIdx]!, bid, wMode);
    if (next !== voxels[outIdx]!) {
      voxels[outIdx] = next;
      wrote++;
    }
  }
  return wrote;
}

/**
 * Extrude solid foundation skirts downward from BeardBox / BeardThin pieces
 * down to the memoized 2D terrain column array so structures never float on slopes.
 */
function stampFoundationSkirt(
  voxels: Uint16Array,
  originX: number,
  originY: number,
  originZ: number,
  piece: StructurePiece,
  scratch: TerrainScratch,
): number {
  if (
    piece.adaptation !== TerrainAdaptation.BeardBox &&
    piece.adaptation !== TerrainAdaptation.BeardThin
  ) {
    return 0;
  }
  const fBlock = piece.foundationBlockId;
  if (fBlock <= 0) return 0;

  const minX = Math.max(originX, piece.worldX);
  const maxX = Math.min(originX + CHUNK_SIZE - 1, piece.worldX + piece.sizeX - 1);
  const minZ = Math.max(originZ, piece.worldZ);
  const maxZ = Math.min(originZ + CHUNK_SIZE - 1, piece.worldZ + piece.sizeZ - 1);
  if (minX > maxX || minZ > maxZ) return 0;

  const topY = Math.min(originY + CHUNK_SIZE - 1, piece.worldY - 1);
  if (topY < originY) return 0;

  const rawHeights = scratch.rawHeightCol;
  let wrote = 0;

  for (let wz = minZ; wz <= maxZ; wz++) {
    const cz = wz - originZ;
    const rowOff = cz * CHUNK_SIZE;
    for (let wx = minX; wx <= maxX; wx++) {
      const cx = wx - originX;
      const colH = Math.max(WORLD_MIN_Y + 2, Math.floor(rawHeights[rowOff + cx]!) - 2);
      const botY = Math.max(originY, colH);
      if (botY > topY) continue;
      // Only extrude downward when terrain drops below the piece footprint
      for (let wy = topY; wy >= botY; wy--) {
        const cy = wy - originY;
        const idx = (cy * CHUNK_SIZE + cz) * CHUNK_SIZE + cx;
        if (voxels[idx] === 0 || voxels[idx] === 10 /* Water */) {
          voxels[idx] = fBlock;
          wrote++;
        }
      }
    }
  }
  return wrote;
}

/**
 * Rasterize all overlapping StructureInstances into the LOD0 chunk buffer
 * in strictly deterministic order. Returns total modified voxel count.
 */
export function rasterizeStructuresIntoChunk(
  voxels: Uint16Array,
  originX: number,
  originY: number,
  originZ: number,
  instances: readonly StructureInstance[],
  instanceCount: number,
  lib: CompiledPieceLibrary,
  scratch: TerrainScratch,
): number {
  if (instanceCount === 0) return 0;
  const cMaxX = originX + CHUNK_SIZE;
  const cMaxY = originY + CHUNK_SIZE;
  const cMaxZ = originZ + CHUNK_SIZE;

  // Deterministic sort by structure ID when multiple overlap the same chunk
  let totalWrote = 0;

  // Collect overlapping pieces once (avoid iterating non-overlapping pieces 5 times)
  for (let pass = 0; pass < 5; pass++) {
    // pass 0: Shell
    // pass 1: CarveInterior
    // pass 2: FoundationSkirts
    // pass 3: Trim / Stairs / Doors / Roofs
    // pass 4: Props / Lighting
    for (let s = 0; s < instanceCount; s++) {
      const inst = instances[s]!;
      const pieces = inst.pieces;
      for (let pi = 0; pi < pieces.length; pi++) {
        const piece = pieces[pi]!;
        if (
          piece.worldX + piece.sizeX <= originX ||
          piece.worldX >= cMaxX ||
          piece.worldZ + piece.sizeZ <= originZ ||
          piece.worldZ >= cMaxZ
        ) {
          continue;
        }
        if (pass === 2) {
          totalWrote += stampFoundationSkirt(voxels, originX, originY, originZ, piece, scratch);
          continue;
        }
        if (piece.worldY + piece.sizeY <= originY || piece.worldY >= cMaxY) continue;
        const pDef = lib.getDef(inst.defId, piece.pieceId);
        const sparse = lib.getVoxels(inst.defId, piece.pieceId);
        if (!pDef || !sparse) continue;
        const mappedPass = pass >= 3 ? pass - 1 : pass;
        totalWrote += stampPiecePass(voxels, originX, originY, originZ, piece, pDef, sparse, mappedPass);
      }
    }
  }

  return totalWrote;
}

/**
 * Apply player edit delta overrides strictly LAST (highest write priority).
 * Guarantees destruction persists across structure re-generations & reloads.
 */
export function applyPlayerEditOverlay(
  voxels: Uint16Array,
  editIndices: Uint16Array | undefined,
  editValues: Uint16Array | undefined,
): void {
  if (!editIndices || !editValues) return;
  const n = Math.min(editIndices.length, editValues.length);
  for (let i = 0; i < n; i++) {
    const idx = editIndices[i]! & (CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE - 1);
    voxels[idx] = editValues[i]!;
  }
}

/** Convert world coordinates (wx, wy, wz) into chunk-local linear index. */
export function localVoxelIndex(wx: number, wy: number, wz: number): number {
  return (((wy & CHUNK_MASK) * CHUNK_SIZE) + (wz & CHUNK_MASK)) * CHUNK_SIZE + (wx & CHUNK_MASK);
}
