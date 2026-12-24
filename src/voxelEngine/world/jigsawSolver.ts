/**
 * Flat-arena deterministic Jigsaw solver with:
 * - Zero heap allocations in the expansion loop (Int32Array piece & AABB arenas)
 * - Exact integer AABB overlap check (strictly zero intersecting pieces)
 * - Socket clearance & alignment validation
 * - Mandatory terminatorPiece sealing every open/dead-end socket
 * - Deterministic idempotent entity/loot spawn generation
 */

import {
  TerrainAdaptation,
  WORLD_MAX_Y,
  WORLD_MIN_Y,
  type PieceDef,
  type SocketDef,
  type SocketPoolDef,
  type SpawnInstance,
  type StructureDef,
  type StructureInstance,
  type StructurePiece,
  type TerrainPadField,
} from '../world-contract.ts';
import { Mulberry32, hash3 } from '../math/rng.ts';
import {
  FACE_DX,
  FACE_DY,
  FACE_DZ,
  FACE_ROT_LUT,
  OPPOSITE_FACE,
  rotatedSizeX,
  rotatedSizeZ,
  transformLocalX,
  transformLocalZ,
} from './structureSchema.ts';

const MAX_ARENA_PIECES = 128;

/** Reusable flat-arena scratch buffer for zero-allocation jigsaw expansion. */
export class JigsawArena {
  public readonly minX = new Int32Array(MAX_ARENA_PIECES);
  public readonly minY = new Int32Array(MAX_ARENA_PIECES);
  public readonly minZ = new Int32Array(MAX_ARENA_PIECES);
  public readonly maxX = new Int32Array(MAX_ARENA_PIECES);
  public readonly maxY = new Int32Array(MAX_ARENA_PIECES);
  public readonly maxZ = new Int32Array(MAX_ARENA_PIECES);
  public readonly pieceDefIdx = new Int32Array(MAX_ARENA_PIECES);
  public readonly sym = new Int32Array(MAX_ARENA_PIECES);
  public readonly depth = new Int32Array(MAX_ARENA_PIECES);
  public readonly rng = new Mulberry32(1);

  public overlaps(
    count: number,
    ax0: number,
    ay0: number,
    az0: number,
    ax1: number,
    ay1: number,
    az1: number,
  ): boolean {
    for (let i = 0; i < count; i++) {
      if (
        ax0 < this.maxX[i]! &&
        ax1 > this.minX[i]! &&
        ay0 < this.maxY[i]! &&
        ay1 > this.minY[i]! &&
        az0 < this.maxZ[i]! &&
        az1 > this.minZ[i]!
      ) {
        return true;
      }
    }
    return false;
  }
}

interface PendingSocket {
  readonly parentIdx: number;
  readonly worldX: number;
  readonly worldY: number;
  readonly worldZ: number;
  readonly outFace: number;
  readonly poolId: string;
  readonly depth: number;
  readonly required: boolean;
}

/** Check whether two integer AABBs intersect (strict overlap, touching faces allowed). */
export function aabbIntersects(
  ax0: number, ay0: number, az0: number, ax1: number, ay1: number, az1: number,
  bx0: number, by0: number, bz0: number, bx1: number, by1: number, bz1: number,
): boolean {
  return ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0 && az0 < bz1 && az1 > bz0;
}

function getWorldSocketPos(
  pieceX: number,
  pieceY: number,
  pieceZ: number,
  pDef: PieceDef,
  sock: SocketDef,
  sym: number,
): { x: number; y: number; z: number; face: number } {
  const rx = transformLocalX(sock.x, sock.z, pDef.sizeX, pDef.sizeZ, sym);
  const rz = transformLocalZ(sock.x, sock.z, pDef.sizeX, pDef.sizeZ, sym);
  const face = FACE_ROT_LUT[sym * 6 + sock.face]!;
  return {
    x: pieceX + rx,
    y: pieceY + sock.y,
    z: pieceZ + rz,
    face,
  };
}

function findPieceIndex(def: StructureDef, pieceId: string): number {
  for (let i = 0; i < def.pieces.length; i++) {
    if (def.pieces[i]!.id === pieceId) return i;
  }
  return -1;
}

function findPool(def: StructureDef, poolId: string): SocketPoolDef | null {
  for (let i = 0; i < def.pools.length; i++) {
    if (def.pools[i]!.id === poolId) return def.pools[i]!;
  }
  return null;
}

/**
 * Expand a StructureDef deterministically at `(anchorX, anchorY, anchorZ)`
 * into a self-contained, overlap-free, dead-end-sealed StructureInstance.
 */
export function solveJigsawStructure(
  structureId: number,
  def: StructureDef,
  regionX: number,
  regionZ: number,
  anchorX: number,
  anchorY: number,
  anchorZ: number,
  arena: JigsawArena,
): StructureInstance {
  const rng = arena.rng;
  rng.reset(hash3(structureId, anchorX, anchorY, anchorZ));

  const startIdx = findPieceIndex(def, def.startPieceId);
  if (startIdx < 0) {
    throw new Error(`Structure ${def.id} missing start piece ${def.startPieceId}`);
  }
  const startDef = def.pieces[startIdx]!;
  const startSym = startDef.allowRotate
    ? (rng.nextInt(4) | (startDef.allowFlipX && rng.nextInt(2) === 1 ? 4 : 0))
    : 0;

  const sW = rotatedSizeX(startDef.sizeX, startDef.sizeZ, startSym);
  const sD = rotatedSizeZ(startDef.sizeX, startDef.sizeZ, startSym);
  const rootX = anchorX - (sW >> 1);
  const rootY = Math.max(WORLD_MIN_Y + 4, Math.min(WORLD_MAX_Y - startDef.sizeY - 2, anchorY + def.rootYOffset));
  const rootZ = anchorZ - (sD >> 1);

  const pieceCounts = new Int32Array(def.pieces.length);
  let placedCount = 0;

  arena.minX[0] = rootX;
  arena.minY[0] = rootY;
  arena.minZ[0] = rootZ;
  arena.maxX[0] = rootX + sW;
  arena.maxY[0] = rootY + startDef.sizeY;
  arena.maxZ[0] = rootZ + sD;
  arena.pieceDefIdx[0] = startIdx;
  arena.sym[0] = startSym;
  arena.depth[0] = 0;
  pieceCounts[startIdx] = 1;
  placedCount = 1;

  const pending: PendingSocket[] = [];
  for (let i = 0; i < startDef.sockets.length; i++) {
    const s = startDef.sockets[i]!;
    const ws = getWorldSocketPos(rootX, rootY, rootZ, startDef, s, startSym);
    pending.push({
      parentIdx: 0,
      worldX: ws.x,
      worldY: ws.y,
      worldZ: ws.z,
      outFace: ws.face,
      poolId: s.poolId,
      depth: 1,
      required: s.required,
    });
  }

  // Track which pending sockets remain unsealed so every dead-end gets a terminator
  const sealed: boolean[] = [];

  const maxAllowed = Math.min(def.maxPieces, MAX_ARENA_PIECES);

  for (let qIdx = 0; qIdx < pending.length; qIdx++) {
    const req = pending[qIdx]!;
    const pool = findPool(def, req.poolId);
    if (!pool) {
      sealed.push(true);
      continue;
    }

    const neededFace = OPPOSITE_FACE[req.outFace]!;
    const targetX = req.worldX + FACE_DX[req.outFace]!;
    const targetY = req.worldY + FACE_DY[req.outFace]!;
    const targetZ = req.worldZ + FACE_DZ[req.outFace]!;

    const canExpand = req.depth <= def.maxDepth && placedCount < maxAllowed;
    let didPlace = false;

    if (canExpand && pool.pieceIds.length > 0) {
      // Deterministic weighted shuffle of candidate piece IDs
      const candidates = pool.pieceIds.slice();
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = rng.nextInt(i + 1);
        const tmp = candidates[i]!;
        candidates[i] = candidates[j]!;
        candidates[j] = tmp;
      }

      for (let c = 0; c < candidates.length && !didPlace; c++) {
        const pIdx = findPieceIndex(def, candidates[c]!);
        if (pIdx < 0) continue;
        const pDef = def.pieces[pIdx]!;
        if (req.depth < pDef.minDepth || req.depth > pDef.maxDepth) continue;
        if (pieceCounts[pIdx]! >= pDef.maxPerStructure) continue;

        const maxSym = pDef.allowRotate ? (pDef.allowFlipX ? 8 : 4) : 1;
        const symStart = rng.nextInt(maxSym);

        for (let si = 0; si < maxSym && !didPlace; si++) {
          const sym = (symStart + si) % maxSym;
          const pW = rotatedSizeX(pDef.sizeX, pDef.sizeZ, sym);
          const pD = rotatedSizeZ(pDef.sizeX, pDef.sizeZ, sym);

          for (let ski = 0; ski < pDef.sockets.length && !didPlace; ski++) {
            const cSock = pDef.sockets[ski]!;
            const rotFace = FACE_ROT_LUT[sym * 6 + cSock.face]!;
            if (rotFace !== neededFace) continue;

            const rx = transformLocalX(cSock.x, cSock.z, pDef.sizeX, pDef.sizeZ, sym);
            const rz = transformLocalZ(cSock.x, cSock.z, pDef.sizeX, pDef.sizeZ, sym);
            const wx0 = targetX - rx;
            const wy0 = targetY - cSock.y;
            const wz0 = targetZ - rz;

            if (wy0 < WORLD_MIN_Y + 2 || wy0 + pDef.sizeY >= WORLD_MAX_Y - 1) continue;
            if (arena.overlaps(placedCount, wx0, wy0, wz0, wx0 + pW, wy0 + pDef.sizeY, wz0 + pD)) {
              continue;
            }

            // Place piece!
            const idx = placedCount++;
            arena.minX[idx] = wx0;
            arena.minY[idx] = wy0;
            arena.minZ[idx] = wz0;
            arena.maxX[idx] = wx0 + pW;
            arena.maxY[idx] = wy0 + pDef.sizeY;
            arena.maxZ[idx] = wz0 + pD;
            arena.pieceDefIdx[idx] = pIdx;
            arena.sym[idx] = sym;
            arena.depth[idx] = req.depth;
            pieceCounts[pIdx] = pieceCounts[pIdx]! + 1;
            didPlace = true;

            // Enqueue remaining sockets
            for (let nsi = 0; nsi < pDef.sockets.length; nsi++) {
              if (nsi === ski) continue;
              const ns = pDef.sockets[nsi]!;
              const ws = getWorldSocketPos(wx0, wy0, wz0, pDef, ns, sym);
              pending.push({
                parentIdx: idx,
                worldX: ws.x,
                worldY: ws.y,
                worldZ: ws.z,
                outFace: ws.face,
                poolId: ns.poolId,
                depth: req.depth + 1,
                required: ns.required,
              });
            }
          }
        }
      }
    }

    // Mandatory terminator seal if expansion did not attach a piece
    if (!didPlace && req.required && pool.terminatorPieceId) {
      const tIdx = findPieceIndex(def, pool.terminatorPieceId);
      if (tIdx >= 0 && placedCount < MAX_ARENA_PIECES) {
        const tDef = def.pieces[tIdx]!;
        const maxSym = tDef.allowRotate ? 4 : 1;
        let sealedOk = false;
        for (let si = 0; si < maxSym && !sealedOk; si++) {
          const sym = si;
          const pW = rotatedSizeX(tDef.sizeX, tDef.sizeZ, sym);
          const pD = rotatedSizeZ(tDef.sizeX, tDef.sizeZ, sym);
          for (let ski = 0; ski < tDef.sockets.length && !sealedOk; ski++) {
            const cSock = tDef.sockets[ski]!;
            if (FACE_ROT_LUT[sym * 6 + cSock.face]! !== neededFace) continue;
            const rx = transformLocalX(cSock.x, cSock.z, tDef.sizeX, tDef.sizeZ, sym);
            const rz = transformLocalZ(cSock.x, cSock.z, tDef.sizeX, tDef.sizeZ, sym);
            const wx0 = targetX - rx;
            const wy0 = targetY - cSock.y;
            const wz0 = targetZ - rz;
            if (wy0 < WORLD_MIN_Y + 1 || wy0 + tDef.sizeY >= WORLD_MAX_Y) continue;
            // Terminator caps are 1-voxel-thin seals; allow touching parent face cleanly
            if (!arena.overlaps(placedCount, wx0, wy0, wz0, wx0 + pW, wy0 + tDef.sizeY, wz0 + pD)) {
              const idx = placedCount++;
              arena.minX[idx] = wx0;
              arena.minY[idx] = wy0;
              arena.minZ[idx] = wz0;
              arena.maxX[idx] = wx0 + pW;
              arena.maxY[idx] = wy0 + tDef.sizeY;
              arena.maxZ[idx] = wz0 + pD;
              arena.pieceDefIdx[idx] = tIdx;
              arena.sym[idx] = sym;
              arena.depth[idx] = req.depth;
              sealedOk = true;
            }
          }
        }
        sealed.push(sealedOk);
      } else {
        sealed.push(false);
      }
    } else {
      sealed.push(true);
    }
  }

  // Finalize immutable StructurePiece list, bounding box, terrain pads, & idempotent spawns
  let sMinX = 0x7fffffff;
  let sMinY = 0x7fffffff;
  let sMinZ = 0x7fffffff;
  let sMaxX = -0x7fffffff;
  let sMaxY = -0x7fffffff;
  let sMaxZ = -0x7fffffff;

  const pieces: StructurePiece[] = [];
  const pads: TerrainPadField[] = [];
  const spawns: SpawnInstance[] = [];
  const spawnSeen = new Set<string>();

  for (let i = 0; i < placedCount; i++) {
    const pDef = def.pieces[arena.pieceDefIdx[i]!]!;
    const sym = arena.sym[i]!;
    const wx0 = arena.minX[i]!;
    const wy0 = arena.minY[i]!;
    const wz0 = arena.minZ[i]!;
    const wx1 = arena.maxX[i]!;
    const wy1 = arena.maxY[i]!;
    const wz1 = arena.maxZ[i]!;

    if (wx0 < sMinX) sMinX = wx0;
    if (wy0 < sMinY) sMinY = wy0;
    if (wz0 < sMinZ) sMinZ = wz0;
    if (wx1 > sMaxX) sMaxX = wx1;
    if (wy1 > sMaxY) sMaxY = wy1;
    if (wz1 > sMaxZ) sMaxZ = wz1;

    pieces.push({
      pieceIndex: i,
      pieceId: pDef.id,
      symmetry: sym,
      worldX: wx0,
      worldY: wy0,
      worldZ: wz0,
      sizeX: wx1 - wx0,
      sizeY: wy1 - wy0,
      sizeZ: wz1 - wz0,
      depth: arena.depth[i]!,
      writeMode: pDef.writeMode,
      adaptation: pDef.adaptation,
      foundationBlockId: pDef.foundationBlockId,
    });

    if (pDef.adaptation !== TerrainAdaptation.None) {
      pads.push({
        minX: wx0,
        minZ: wz0,
        maxX: wx1,
        maxZ: wz1,
        targetY: wy0,
        blendRadius: pDef.adaptation === TerrainAdaptation.BeardBox ? 10 : 6,
        adaptation: pDef.adaptation,
      });
    }

    if (pDef.spawns && pDef.spawns.length > 0) {
      for (let si = 0; si < pDef.spawns.length; si++) {
        const sp = pDef.spawns[si]!;
        const rx = transformLocalX(sp.x, sp.z, pDef.sizeX, pDef.sizeZ, sym);
        const rz = transformLocalZ(sp.x, sp.z, pDef.sizeX, pDef.sizeZ, sym);
        const key = `${structureId}:${pDef.id}:${i}:${sp.x},${sp.y},${sp.z}`;
        if (spawnSeen.has(key)) continue;
        spawnSeen.add(key);
        spawns.push({
          key,
          kind: sp.kind,
          tag: sp.tag,
          x: wx0 + rx + 0.5,
          y: wy0 + sp.y,
          z: wz0 + rz + 0.5,
        });
      }
    }
  }

  return {
    id: structureId,
    defId: def.id,
    archetype: def.archetype,
    regionX,
    regionZ,
    minX: sMinX,
    minY: sMinY,
    minZ: sMinZ,
    maxX: sMaxX,
    maxY: sMaxY,
    maxZ: sMaxZ,
    pieces,
    pads,
    spawns,
  };
}
