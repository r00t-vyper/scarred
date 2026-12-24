/**
 * Bitwise Binary Greedy Mesher (zero heap allocations in hot loop):
 * - Packs axis occupancy into native Uint32 bitmasks (32 bits per row)
 * - Face culling via single bitwise shifts:
 *     posMask = occ & ~(occ >>> 1)
 *     negMask = occ & ~(occ << 1)
 * - Fast set-bit extraction using Math.clz32
 * - 2D greedy rectangle merging into pre-allocated 2 x Uint32 packed quad arena
 * - Output partitioned cleanly into 18 contiguous buckets (3 passes x 6 face dirs)
 * - Optional 1-subvoxel edge skirt quads to mask LOD T-junctions
 *
 * Strictly zero BigInt, zero closures, zero object allocations in meshing loops.
 */

import {
  BLOCK_EMISSIVE,
  BLOCK_LIGHT,
  BLOCK_OPAQUE,
  BLOCK_PASS,
  BUCKET_COUNT,
  BlockId,
  CHUNK_AREA,
  CHUNK_SIZE,
  FaceDir,
  PassKind,
  packQuadHi,
  packQuadLo,
} from '../world-contract.ts';

/** Max quads per single chunk in pre-allocated scratch arena (65K quads = 512 KB). */
export const MAX_SCRATCH_QUADS = 65536;

/** Pre-allocated thread-local scratch arena for BinaryGreedyMesher. */
export class MesherScratch {
  /** 2D slice of packed face keys for the current axis/slice: (blockId | aoCorners<<10 | light<<18). */
  public readonly sliceKeys = new Uint32Array(CHUNK_AREA);
  /** 2D merged visited mask per row (bit j marks column j consumed). */
  public readonly sliceMask = new Uint32Array(CHUNK_SIZE);
  /** 1D occupancy columns per axis sweep (32-bit column word). */
  public readonly occCols = new Uint32Array(CHUNK_AREA);
  /** Temporary per-bucket dynamic arrays (allocated once in constructor). */
  public readonly bucketQuads: Uint32Array[];
  public readonly bucketCounts = new Int32Array(BUCKET_COUNT);
  public readonly bucketOffsets = new Int32Array(BUCKET_COUNT);
  /** Compact packed output arena (lo, hi interleaved). */
  public readonly outQuads = new Uint32Array(MAX_SCRATCH_QUADS * 2);

  constructor() {
    this.bucketQuads = [];
    const perBucketCap = 16384; // quads per bucket (8 bytes each)
    for (let b = 0; b < BUCKET_COUNT; b++) {
      this.bucketQuads.push(new Uint32Array(perBucketCap * 2));
    }
  }
}

/** Compute 2-bit vertex AO (0..3) from side1, side2, corner solidity flags. */
function vertexAo(s1: number, s2: number, c: number): number {
  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + c);
}

/** Fast lookup into voxel buffer with boundary safety (air outside). */
function sampleSolid(voxels: Uint16Array, x: number, y: number, z: number): number {
  if (x < 0 || x >= CHUNK_SIZE || y < 0 || y >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) {
    return 0;
  }
  return BLOCK_OPAQUE[voxels[(y * CHUNK_SIZE + z) * CHUNK_SIZE + x]!]!;
}

/** Compute packed 8-bit AO corners for a voxel face at (x, y, z) facing `face`. */
function computeFaceAo(voxels: Uint16Array, x: number, y: number, z: number, face: number): number {
  let nx = x, ny = y, nz = z;
  let ux = 0, uy = 0, uz = 0;
  let vx = 0, vy = 0, vz = 0;
  if (face === FaceDir.PosX) { nx++; uy = 1; vz = 1; }
  else if (face === FaceDir.NegX) { nx--; uy = 1; vz = 1; }
  else if (face === FaceDir.PosY) { ny++; ux = 1; vz = 1; }
  else if (face === FaceDir.NegY) { ny--; ux = 1; vz = 1; }
  else if (face === FaceDir.PosZ) { nz++; ux = 1; uy = 1; }
  else { nz--; ux = 1; uy = 1; }

  const mU = sampleSolid(voxels, nx - ux, ny - uy, nz - uz);
  const pU = sampleSolid(voxels, nx + ux, ny + uy, nz + uz);
  const mV = sampleSolid(voxels, nx - vx, ny - vy, nz - vz);
  const pV = sampleSolid(voxels, nx + vx, ny + vy, nz + vz);

  const c00 = vertexAo(mU, mV, sampleSolid(voxels, nx - ux - vx, ny - uy - vy, nz - uz - vz));
  const c10 = vertexAo(pU, mV, sampleSolid(voxels, nx + ux - vx, ny + uy - vy, nz + uz - vz));
  const c01 = vertexAo(mU, pV, sampleSolid(voxels, nx - ux + vx, ny - uy + vy, nz - uz + vz));
  const c11 = vertexAo(pU, pV, sampleSolid(voxels, nx + ux + vx, ny + uy + vy, nz + uz + vz));

  return (c00 | (c10 << 2) | (c01 << 4) | (c11 << 6)) & 255;
}

/** Check if neighbor occludes the current voxel for a given pass. */
function isFaceVisible(curId: number, curPass: number, nId: number): boolean {
  if (curId === BlockId.Air) return false;
  if (nId === BlockId.Air) return true;
  if (curPass === PassKind.Opaque) {
    return BLOCK_OPAQUE[nId] === 0;
  }
  if (curPass === PassKind.Translucent) {
    // Hide internal faces between identical translucent blocks (e.g. water-water)
    return nId !== curId && BLOCK_OPAQUE[nId] === 0;
  }
  // Cutout: cull against opaque neighbors only
  return BLOCK_OPAQUE[nId] === 0;
}

/** Push a packed quad into its exact (pass * 6 + face) contiguous bucket. */
function emitQuadToBucket(
  scratch: MesherScratch,
  pass: number,
  face: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  blockId: number,
  skyLight: number,
  blockLight: number,
  aoCorners: number,
  skirt: number,
): void {
  const bucketIdx = pass * 6 + face;
  const count = scratch.bucketCounts[bucketIdx]!;
  const dst = scratch.bucketQuads[bucketIdx]!;
  if ((count + 1) * 2 > dst.length) return;

  const aoAvg =
    (((aoCorners & 3) + ((aoCorners >>> 2) & 3) + ((aoCorners >>> 4) & 3) + ((aoCorners >>> 6) & 3)) + 2) >>> 2;
  const em = BLOCK_EMISSIVE[blockId]!;

  dst[count * 2] = packQuadLo(x, y, z, w - 1, h - 1, face, aoAvg);
  dst[count * 2 + 1] = packQuadHi(blockId, skyLight, blockLight, pass, 0, em, skirt, aoCorners);
  scratch.bucketCounts[bucketIdx] = count + 1;
}

/**
 * Greedy-merge a 32x32 slice of packed face keys (`sliceKeys`, 0 = empty)
 * and emit merged quads for the specified (face, pass, sliceD).
 * Uses native 32-bit bitmasks & Math.clz32 for fast run extraction.
 */
function greedyMergeSlice(
  scratch: MesherScratch,
  face: number,
  pass: number,
  sliceD: number,
  addSkirt: boolean,
): void {
  const keys = scratch.sliceKeys;
  const rowMasks = scratch.sliceMask;

  for (let v = 0; v < CHUNK_SIZE; v++) {
    let mask = rowMasks[v]!;
    while (mask !== 0) {
      // Lowest set bit index via Math.clz32 on isolated LSB
      const lsb = mask & -mask;
      const u = 31 - Math.clz32(lsb);
      const key = keys[v * CHUNK_SIZE + u]!;
      if (key === 0) {
        mask &= ~lsb;
        continue;
      }

      // Expand width along +u while matching key & unconsumed
      let w = 1;
      while (u + w < CHUNK_SIZE) {
        const bit = (1 << (u + w)) >>> 0;
        if ((mask & bit) === 0 || keys[v * CHUNK_SIZE + u + w] !== key) break;
        w++;
      }

      // Build run bitmask for columns [u .. u + w - 1]
      const runMask = w === 32 ? 0xffffffff : (((1 << w) - 1) << u) >>> 0;

      // Expand height along +v while entire row span matches key
      let h = 1;
      while (v + h < CHUNK_SIZE) {
        const nextRowMask = rowMasks[v + h]!;
        if ((nextRowMask & runMask) !== runMask) break;
        const rowOff = (v + h) * CHUNK_SIZE;
        let match = true;
        for (let k = 0; k < w; k++) {
          if (keys[rowOff + u + k] !== key) {
            match = false;
            break;
          }
        }
        if (!match) break;
        rowMasks[v + h] = (nextRowMask & ~runMask) >>> 0;
        h++;
      }

      // Clear consumed bits in current row
      mask = (mask & ~runMask) >>> 0;
      rowMasks[v] = mask;

      // Decode packed key: blockId(10) | aoCorners(8)<<10 | sky(4)<<18 | blockLight(4)<<22
      const blockId = key & 1023;
      const aoCorners = (key >>> 10) & 255;
      const sky = (key >>> 18) & 15;
      const bl = (key >>> 22) & 15;

      // Map (u, v, sliceD) -> chunk-local (x, y, z) matching face orientation
      let qx = 0, qy = 0, qz = 0;
      if (face === FaceDir.PosX || face === FaceDir.NegX) {
        // u=y, v=z, d=x
        qx = sliceD; qy = u; qz = v;
      } else if (face === FaceDir.PosY || face === FaceDir.NegY) {
        // u=x, v=z, d=y
        qx = u; qy = sliceD; qz = v;
      } else {
        // u=x, v=y, d=z
        qx = u; qy = v; qz = sliceD;
      }

      emitQuadToBucket(scratch, pass, face, qx, qy, qz, w, h, blockId, sky, bl, aoCorners, 0);

      // Optional 1-subvoxel edge skirt for chunk boundary LOD cracks
      if (
        addSkirt &&
        pass === PassKind.Opaque &&
        face === FaceDir.PosY &&
        (qx === 0 || qz === 0 || qx + w === CHUNK_SIZE || qz + h === CHUNK_SIZE)
      ) {
        emitQuadToBucket(scratch, pass, FaceDir.PosX, Math.min(31, qx + w - 1), qy, qz, 1, h, blockId, sky, bl, aoCorners, 1);
      }
    }
  }
}

export interface BinaryMeshResult {
  totalQuads: number;
}

/**
 * Mesh a 32x32x32 voxel chunk into contiguous packed 2 x Uint32 quads inside `scratch.outQuads`.
 * Partitioned into 18 buckets (pass * 6 + faceDir).
 *
 * Returns total emitted quad count.
 */
export function meshChunkBinaryGreedy(
  voxels: Uint16Array,
  scratch: MesherScratch,
  addSkirt: boolean,
  result: BinaryMeshResult,
): number {
  scratch.bucketCounts.fill(0);
  scratch.bucketOffsets.fill(0);

  const sliceKeys = scratch.sliceKeys;
  const rowMasks = scratch.sliceMask;
  const occCols = scratch.occCols;

  // Single fast pre-pass: detect which of the 3 render passes actually have voxels in this chunk
  let presentPasses = 0;
  const totalVox = voxels.length;
  for (let i = 0; i < totalVox; i++) {
    const b = voxels[i]!;
    if (b !== 0) {
      presentPasses |= 1 << BLOCK_PASS[b]!;
      if (presentPasses === 7) break;
    }
  }
  if (presentPasses === 0) {
    result.totalQuads = 0;
    return 0;
  }

  // Sweep all 6 face directions across present render passes
  for (let pass = 0; pass < 3; pass++) {
    if ((presentPasses & (1 << pass)) === 0) continue;
    const isOpaquePass = pass === PassKind.Opaque;

    // 1) +X / -X sweep (d = x, u = y, v = z)
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let y = 0; y < CHUNK_SIZE; y++) {
        let occ = 0;
        const base = (y * CHUNK_SIZE + z) * CHUNK_SIZE;
        for (let x = 0; x < CHUNK_SIZE; x++) {
          const b = voxels[base + x]!;
          if (b !== 0 && BLOCK_PASS[b] === pass) occ |= 1 << x;
        }
        occCols[z * CHUNK_SIZE + y] = occ >>> 0;
      }
    }

    for (let face = FaceDir.PosX; face <= FaceDir.NegX; face++) {
      const dx = face === FaceDir.PosX ? 1 : -1;
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const bit = (1 << x) >>> 0;
        let anyInSlice = false;
        for (let z = 0; z < CHUNK_SIZE; z++) {
          let rm = 0;
          const rowOff = z * CHUNK_SIZE;
          for (let y = 0; y < CHUNK_SIZE; y++) {
            const colOcc = occCols[rowOff + y]!;
            if (colOcc === 0) {
              sliceKeys[rowOff + y] = 0;
              continue;
            }
            // True binary face culling via single shift: buried opaque voxel skipped immediately
            const exposedMask = isOpaquePass
              ? (dx === 1 ? (colOcc & ~(colOcc >>> 1)) : (colOcc & ~(colOcc << 1))) >>> 0
              : colOcc;
            if ((exposedMask & bit) === 0) {
              sliceKeys[rowOff + y] = 0;
              continue;
            }
            const cur = voxels[(y * CHUNK_SIZE + z) * CHUNK_SIZE + x]!;
            if (!isOpaquePass) {
              const nx = x + dx;
              const nId = nx >= 0 && nx < CHUNK_SIZE ? voxels[(y * CHUNK_SIZE + z) * CHUNK_SIZE + nx]! : 0;
              if (!isFaceVisible(cur, pass, nId)) {
                sliceKeys[rowOff + y] = 0;
                continue;
              }
            }
            const ao = isOpaquePass ? computeFaceAo(voxels, x, y, z, face) : 0xff;
            const sky = 15;
            const bl = BLOCK_LIGHT[cur]!;
            sliceKeys[rowOff + y] = (cur | (ao << 10) | (sky << 18) | (bl << 22)) >>> 0;
            rm |= 1 << y;
            anyInSlice = true;
          }
          rowMasks[z] = rm >>> 0;
        }
        if (anyInSlice) greedyMergeSlice(scratch, face, pass, x, addSkirt);
      }
    }

    // 2) +Y / -Y sweep (d = y, u = x, v = z)
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        let occ = 0;
        for (let y = 0; y < CHUNK_SIZE; y++) {
          const b = voxels[(y * CHUNK_SIZE + z) * CHUNK_SIZE + x]!;
          if (b !== 0 && BLOCK_PASS[b] === pass) occ |= 1 << y;
        }
        occCols[z * CHUNK_SIZE + x] = occ >>> 0;
      }
    }

    for (let face = FaceDir.PosY; face <= FaceDir.NegY; face++) {
      const dy = face === FaceDir.PosY ? 1 : -1;
      for (let y = 0; y < CHUNK_SIZE; y++) {
        const bit = (1 << y) >>> 0;
        let anyInSlice = false;
        const yOff = y * CHUNK_AREA;
        for (let z = 0; z < CHUNK_SIZE; z++) {
          let rm = 0;
          const rowOff = z * CHUNK_SIZE;
          for (let x = 0; x < CHUNK_SIZE; x++) {
            const colOcc = occCols[rowOff + x]!;
            if (colOcc === 0) {
              sliceKeys[rowOff + x] = 0;
              continue;
            }
            const exposedMask = isOpaquePass
              ? (dy === 1 ? (colOcc & ~(colOcc >>> 1)) : (colOcc & ~(colOcc << 1))) >>> 0
              : colOcc;
            if ((exposedMask & bit) === 0) {
              sliceKeys[rowOff + x] = 0;
              continue;
            }
            const cur = voxels[yOff + rowOff + x]!;
            if (!isOpaquePass) {
              const ny = y + dy;
              const nId = ny >= 0 && ny < CHUNK_SIZE ? voxels[(ny * CHUNK_SIZE + z) * CHUNK_SIZE + x]! : 0;
              if (!isFaceVisible(cur, pass, nId)) {
                sliceKeys[rowOff + x] = 0;
                continue;
              }
            }
            const ao = isOpaquePass ? computeFaceAo(voxels, x, y, z, face) : 0xff;
            const sky = face === FaceDir.PosY ? 15 : 10;
            const bl = BLOCK_LIGHT[cur]!;
            sliceKeys[rowOff + x] = (cur | (ao << 10) | (sky << 18) | (bl << 22)) >>> 0;
            rm |= 1 << x;
            anyInSlice = true;
          }
          rowMasks[z] = rm >>> 0;
        }
        if (anyInSlice) greedyMergeSlice(scratch, face, pass, y, addSkirt);
      }
    }

    // 3) +Z / -Z sweep (d = z, u = x, v = y)
    for (let y = 0; y < CHUNK_SIZE; y++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        let occ = 0;
        for (let z = 0; z < CHUNK_SIZE; z++) {
          const b = voxels[(y * CHUNK_SIZE + z) * CHUNK_SIZE + x]!;
          if (b !== 0 && BLOCK_PASS[b] === pass) occ |= 1 << z;
        }
        occCols[y * CHUNK_SIZE + x] = occ >>> 0;
      }
    }

    for (let face = FaceDir.PosZ; face <= FaceDir.NegZ; face++) {
      const dz = face === FaceDir.PosZ ? 1 : -1;
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const bit = (1 << z) >>> 0;
        let anyInSlice = false;
        for (let y = 0; y < CHUNK_SIZE; y++) {
          let rm = 0;
          const rowOff = y * CHUNK_SIZE;
          for (let x = 0; x < CHUNK_SIZE; x++) {
            const colOcc = occCols[rowOff + x]!;
            if (colOcc === 0) {
              sliceKeys[rowOff + x] = 0;
              continue;
            }
            const exposedMask = isOpaquePass
              ? (dz === 1 ? (colOcc & ~(colOcc >>> 1)) : (colOcc & ~(colOcc << 1))) >>> 0
              : colOcc;
            if ((exposedMask & bit) === 0) {
              sliceKeys[rowOff + x] = 0;
              continue;
            }
            const cur = voxels[(y * CHUNK_SIZE + z) * CHUNK_SIZE + x]!;
            if (!isOpaquePass) {
              const nz = z + dz;
              const nId = nz >= 0 && nz < CHUNK_SIZE ? voxels[(y * CHUNK_SIZE + nz) * CHUNK_SIZE + x]! : 0;
              if (!isFaceVisible(cur, pass, nId)) {
                sliceKeys[rowOff + x] = 0;
                continue;
              }
            }
            const ao = isOpaquePass ? computeFaceAo(voxels, x, y, z, face) : 0xff;
            const sky = 13;
            const bl = BLOCK_LIGHT[cur]!;
            sliceKeys[rowOff + x] = (cur | (ao << 10) | (sky << 18) | (bl << 22)) >>> 0;
            rm |= 1 << x;
            anyInSlice = true;
          }
          rowMasks[y] = rm >>> 0;
        }
        if (anyInSlice) greedyMergeSlice(scratch, face, pass, z, addSkirt);
      }
    }
  }

  // Compact all 18 contiguous buckets into scratch.outQuads
  let cursor = 0;
  const out = scratch.outQuads;
  for (let b = 0; b < BUCKET_COUNT; b++) {
    const cnt = scratch.bucketCounts[b]!;
    scratch.bucketOffsets[b] = cursor;
    if (cnt === 0) continue;
    const room = Math.min(cnt, MAX_SCRATCH_QUADS - cursor);
    if (room <= 0) {
      scratch.bucketCounts[b] = 0;
      continue;
    }
    const src = scratch.bucketQuads[b]!;
    const srcLen = room * 2;
    const dstOff = cursor * 2;
    for (let i = 0; i < srcLen; i++) {
      out[dstOff + i] = src[i]!;
    }
    scratch.bucketCounts[b] = room;
    cursor += room;
  }

  result.totalQuads = cursor;
  return cursor;
}
