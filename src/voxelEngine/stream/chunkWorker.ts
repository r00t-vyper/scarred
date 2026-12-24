/**
 * Chunk build worker pipeline (runs identically inside Web Worker OR synchronously on Node/headless).
 * Uses thread-local pre-allocated scratch arenas for ZERO per-chunk GC allocations.
 */

import {
  CHUNK_SIZE,
  CHUNK_VOLUME,
  ChunkKind,
  type ChunkBuildOutput,
  type ChunkBuildRequest,
  type StructureInstance,
  type TerrainPadField,
} from '../world-contract.ts';
import { mixChunkHash } from '../math/rng.ts';
import {
  TerrainScratch,
  generateTerrainChunk,
  type TerrainFillResult,
} from '../world/terrainGen.ts';
import { RegionStructureCache } from '../world/regionPlanner.ts';
import {
  applyPlayerEditOverlay,
  rasterizeStructuresIntoChunk,
} from '../world/structureRasterizer.ts';
import { ALL_STRUCTURE_TEMPLATES, buildCompiledTemplateLibrary } from '../world/templates/index.ts';
import {
  MesherScratch,
  meshChunkBinaryGreedy,
  type BinaryMeshResult,
} from '../lod/binaryGreedyMesher.ts';

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Thread-local reusable worker pipeline context (zero heap churn). */
export class ChunkBuildContext {
  public readonly seed: number;
  public readonly voxels = new Uint16Array(CHUNK_VOLUME);
  public readonly terrainScratch = new TerrainScratch();
  public readonly mesherScratch = new MesherScratch();
  public readonly regionCache: RegionStructureCache;
  public readonly pieceLib = buildCompiledTemplateLibrary(ALL_STRUCTURE_TEMPLATES);
  private readonly overlapInstances: StructureInstance[] = [];
  private readonly overlapPads: TerrainPadField[] = [];
  private readonly terrainResult: TerrainFillResult = {
    kind: ChunkKind.EmptyUniformAir,
    uniformBlockId: 0,
    minHeight: 0,
    maxHeight: 0,
  };
  private readonly meshResult: BinaryMeshResult = { totalQuads: 0 };

  constructor(seed: number, maxCachedRegions = 128) {
    this.seed = seed | 0;
    this.regionCache = new RegionStructureCache(this.seed, ALL_STRUCTURE_TEMPLATES, maxCachedRegions);
  }

  /** Build one chunk deterministically (terrain + structures + edits + binary greedy mesh). */
  build(req: ChunkBuildRequest, computeHash = false): ChunkBuildOutput {
    const step = 1 << req.lod;
    const worldSize = CHUNK_SIZE * step;
    const originX = req.cx * worldSize;
    const originY = req.cy * worldSize;
    const originZ = req.cz * worldSize;

    // 1) Fast O(1) region query for overlapping structures & TerrainPadFields
    const tStructStart = nowMs();
    this.regionCache.queryOverlapping(
      originX,
      originY,
      originZ,
      originX + worldSize,
      originY + worldSize,
      originZ + worldSize,
      this.overlapInstances,
      this.overlapPads,
    );
    const hasPads = this.overlapPads.length > 0;
    const hasStructures = this.overlapInstances.length > 0;
    const structQueryMs = nowMs() - tStructStart;

    // 2) Terrain generation with fused pad blending & uniform early-out
    const tTerrainStart = nowMs();
    generateTerrainChunk(
      req.seed,
      req.lod,
      req.cx,
      req.cy,
      req.cz,
      this.voxels,
      this.terrainScratch,
      hasPads ? this.overlapPads : null,
      this.overlapPads.length,
      this.terrainResult,
    );
    const terrainMs = nowMs() - tTerrainStart;

    let kind = this.terrainResult.kind;
    let uniformBlockId = this.terrainResult.uniformBlockId;

    // 3) Structure rasterization (only when overlapping LOD0; far LODs sample structure proxy at coarser scale)
    const tStampStart = nowMs();
    let structureWrote = 0;
    if (hasStructures && req.lod === 0) {
      structureWrote = rasterizeStructuresIntoChunk(
        this.voxels,
        originX,
        originY,
        originZ,
        this.overlapInstances,
        this.overlapInstances.length,
        this.pieceLib,
        this.terrainScratch,
      );
      if (structureWrote > 0) kind = ChunkKind.Mixed;
    }
    const structureMs = structQueryMs + (nowMs() - tStampStart);

    // 4) Player edit delta overlay applied strictly LAST
    if (req.lod === 0 && req.editIndices && req.editIndices.length > 0) {
      applyPlayerEditOverlay(this.voxels, req.editIndices, req.editValues);
      kind = ChunkKind.Mixed;
    }

    // 5) Optional deterministic checksum
    let voxelHash = 0;
    if (computeHash) {
      voxelHash = 0x811c9dc5;
      for (let y = 0; y < CHUNK_SIZE; y++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
          const base = (y * CHUNK_SIZE + z) * CHUNK_SIZE;
          for (let x = 0; x < CHUNK_SIZE; x++) {
            const b = this.voxels[base + x]!;
            if (b !== 0) {
              voxelHash = mixChunkHash(voxelHash, x, y, z, b);
            }
          }
        }
      }
    }

    // 6) Homogeneous early-out skips meshing entirely!
    if (kind !== ChunkKind.Mixed) {
      return {
        jobId: req.jobId,
        epoch: req.epoch,
        lod: req.lod,
        cx: req.cx,
        cy: req.cy,
        cz: req.cz,
        kind,
        quadCount: 0,
        quads: new Uint32Array(0),
        bucketOffsets: new Int32Array(18),
        bucketCounts: new Int32Array(18),
        voxelHash,
        terrainMs,
        structureMs,
        meshMs: 0,
        hadStructure: hasStructures,
        uniformBlockId,
      };
    }

    // 7) Bitwise Binary Greedy Mesh into 18 contiguous packed buckets
    const tMeshStart = nowMs();
    const quadCount = meshChunkBinaryGreedy(
      this.voxels,
      this.mesherScratch,
      req.hasSkirt,
      this.meshResult,
    );
    const meshMs = nowMs() - tMeshStart;

    // Copy compacted slice into Transferable output buffer
    const outQuads = this.mesherScratch.outQuads.subarray(0, quadCount * 2).slice();
    const outOffsets = new Int32Array(this.mesherScratch.bucketOffsets);
    const outCounts = new Int32Array(this.mesherScratch.bucketCounts);

    return {
      jobId: req.jobId,
      epoch: req.epoch,
      lod: req.lod,
      cx: req.cx,
      cy: req.cy,
      cz: req.cz,
      kind,
      quadCount,
      quads: outQuads,
      bucketOffsets: outOffsets,
      bucketCounts: outCounts,
      voxelHash,
      terrainMs,
      structureMs,
      meshMs,
      hadStructure: hasStructures,
      uniformBlockId,
    };
  }
}

// ---------------------------------------------------------------------------
// Dedicated Web Worker Message Handler (zero-copy Transferables)
// ---------------------------------------------------------------------------

let workerCtx: ChunkBuildContext | null = null;

interface WorkerScopeLike {
  onmessage: ((ev: MessageEvent<ChunkBuildRequest>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
}

const isDedicatedWorker =
  typeof self !== 'undefined' &&
  typeof (self as unknown as { importScripts?: unknown }).importScripts === 'function';

if (isDedicatedWorker) {
  const scope = self as unknown as WorkerScopeLike;
  scope.onmessage = (ev: MessageEvent<ChunkBuildRequest>) => {
    const req = ev.data;
    if (!workerCtx || workerCtx.seed !== (req.seed | 0)) {
      workerCtx = new ChunkBuildContext(req.seed);
    }
    const output = workerCtx.build(req, false);
    const transfers: Transferable[] = [
      output.quads.buffer,
      output.bucketOffsets.buffer,
      output.bucketCounts.buffer,
    ];
    scope.postMessage(output, transfers);
  };
}
