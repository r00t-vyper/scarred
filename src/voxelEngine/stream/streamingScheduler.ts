/**
 * Coarse-first, velocity-aware Streaming Scheduler with:
 * - Single-owner hierarchical LOD partition (ZERO dual-LOD overlap!)
 * - Hysteresis bands (split at R - margin, merge at R + margin) eliminating thrashing
 * - Generation-epoch cancellation on fast flythroughs
 * - Strict per-frame GPU upload budget (<= 1.5 ms AND <= 6 MB/frame)
 * - Live persistence sync with IWorldStorage on player edits
 */

import {
  CHUNK_SIZE,
  LOD_COUNT,
  LOD_DISTANCES,
  LOD_HYSTERESIS_MARGIN,
  type ChunkBuildOutput,
  type IRenderBackend,
  type IWorldStorage,
  type WorldEditEvent,
} from '../world-contract.ts';
import { chunkDeltaKey } from '../storage/worldStorage.ts';
import { ChunkWorkerPool } from './workerPool.ts';

function nodeKey(lod: number, cx: number, cy: number, cz: number): string {
  return `${lod}:${cx},${cy},${cz}`;
}

export interface StreamingConfig {
  readonly seed: number;
  readonly maxUploadBytesPerFrame?: number;
  readonly maxUploadMsPerFrame?: number;
  readonly maxConcurrentRequests?: number;
}

/**
 * Pure hierarchical LOD decision with hysteresis.
 * Returns whether node at `lod` with distance `distM` should split into finer children.
 */
export function shouldSplitWithHysteresis(
  lod: number,
  distM: number,
  currentlySplit: boolean,
  marginM = LOD_HYSTERESIS_MARGIN,
): boolean {
  if (lod <= 0) return false;
  const threshold = LOD_DISTANCES[lod - 1]!;
  if (currentlySplit) {
    // Only merge back when strictly beyond threshold + margin
    return distM < threshold + marginM;
  }
  // Only split when strictly inside threshold - margin
  return distM < threshold - marginM;
}

/**
 * Compute desired LOD tier (0..LOD_COUNT-1) for a world-space point distance.
 */
export function pickLodForDistance(distM: number): number {
  for (let l = 0; l < LOD_COUNT - 1; l++) {
    if (distM < LOD_DISTANCES[l]!) return l;
  }
  return LOD_COUNT - 1;
}

export class StreamingScheduler {
  public readonly seed: number;
  public readonly maxUploadBytesPerFrame: number;
  public readonly maxUploadMsPerFrame: number;
  public readonly pool: ChunkWorkerPool;

  private readonly backend: IRenderBackend;
  private readonly storage: IWorldStorage;
  private readonly pendingUploads: ChunkBuildOutput[] = [];
  private readonly resident = new Map<string, { lod: number; cx: number; cy: number; cz: number }>();
  private readonly requested = new Set<string>();
  private readonly editCache = new Map<string, Map<number, number>>();
  private readonly splitState = new Map<string, boolean>();

  private epoch = 1;
  private nextJobId = 1;
  private lastCamX = 0;
  private lastCamY = 0;
  private lastCamZ = 0;
  public lastUploadBytes = 0;
  public lastUploadMs = 0;

  constructor(
    cfg: StreamingConfig,
    backend: IRenderBackend,
    storage: IWorldStorage,
  ) {
    this.seed = cfg.seed | 0;
    this.maxUploadBytesPerFrame = cfg.maxUploadBytesPerFrame ?? 6 * 1024 * 1024;
    this.maxUploadMsPerFrame = cfg.maxUploadMsPerFrame ?? 1.5;
    this.backend = backend;
    this.storage = storage;
    this.pool = new ChunkWorkerPool(this.seed, (out) => {
      if (out.epoch === this.epoch) {
        this.pendingUploads.push(out);
      }
    });
  }

  /** Record a world edit, persist delta to IWorldStorage, and schedule immediate rebuild. */
  async applyWorldEdit(ev: WorldEditEvent): Promise<void> {
    const cx = ev.wx >> 5;
    const cy = ev.wy >> 5;
    const cz = ev.wz >> 5;
    const lIdx = (((ev.wy & 31) * CHUNK_SIZE) + (ev.wz & 31)) * CHUNK_SIZE + (ev.wx & 31);
    const dk = chunkDeltaKey(cx, cy, cz);

    let map = this.editCache.get(dk);
    if (!map) {
      map = new Map<number, number>();
      this.editCache.set(dk, map);
    }
    map.set(lIdx, ev.blockId);

    const indices = new Uint16Array(map.size);
    const values = new Uint16Array(map.size);
    let i = 0;
    map.forEach((v, k) => {
      indices[i] = k;
      values[i] = v;
      i++;
    });

    await this.storage.putChunkDelta({
      key: dk,
      cx,
      cy,
      cz,
      indices,
      values,
      version: this.epoch,
    });

    // Invalidate LOD0 chunk so it rebuilds with edit overlay applied strictly last
    const rk = nodeKey(0, cx, cy, cz);
    this.requested.delete(rk);
    this.pool.enqueue({
      jobId: this.nextJobId++,
      epoch: this.epoch,
      seed: this.seed,
      lod: 0,
      cx,
      cy,
      cz,
      priority: -1000, // immediate priority
      hasSkirt: false,
      editIndices: indices.slice(),
      editValues: values.slice(),
    });
  }

  /**
   * Per-frame update:
   * 1) Update single-owner LOD partition using hysteresis around camera
   * 2) Dispatch highest-priority missing chunks (coarse-first + velocity bias)
   * 3) Upload completed worker meshes within strict time & byte frame budget
   */
  update(camX: number, camY: number, camZ: number, dtSec: number): void {
    const vx = dtSec > 0.001 ? (camX - this.lastCamX) / dtSec : 0;
    const vy = dtSec > 0.001 ? (camY - this.lastCamY) / dtSec : 0;
    const vz = dtSec > 0.001 ? (camZ - this.lastCamZ) / dtSec : 0;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    this.lastCamX = camX;
    this.lastCamY = camY;
    this.lastCamZ = camZ;

    // Large teleport -> bump epoch to cancel stale in-flight builds
    if (speed > 400) {
      this.epoch++;
      this.pool.setEpoch(this.epoch);
      this.pendingUploads.length = 0;
      this.requested.clear();
    }

    // Coarse-first progressive rings (LOD5 down to LOD0)
    const desiredKeys = new Set<string>();
    const activeSplitKeys = new Set<string>();
    for (let lod = LOD_COUNT - 1; lod >= 0; lod--) {
      const worldSize = CHUNK_SIZE << lod;
      const radiusChunks = lod === 0 ? 5 : lod === 1 ? 4 : 3;
      const cCamX = Math.floor(camX / worldSize);
      const cCamZ = Math.floor(camZ / worldSize);
      const yMin = lod === 0 ? -1 : -1;
      const yMax = lod === 0 ? 3 : 1;

      for (let cz = cCamZ - radiusChunks; cz <= cCamZ + radiusChunks; cz++) {
        for (let cx = cCamX - radiusChunks; cx <= cCamX + radiusChunks; cx++) {
          const midX = (cx + 0.5) * worldSize;
          const midZ = (cz + 0.5) * worldSize;
          const dx = midX - camX;
          const dz = midZ - camZ;
          const dist = Math.sqrt(dx * dx + dz * dz);

          // Single-owner hysteresis check
          const outerDist = LOD_DISTANCES[lod]!;
          const innerDist = lod > 0 ? LOD_DISTANCES[lod - 1]! : 0;
          const keyBase = `${lod}:${cx},${cz}`;
          activeSplitKeys.add(keyBase);
          const wasSplit = this.splitState.get(keyBase) ?? false;
          const split = lod > 0 && shouldSplitWithHysteresis(lod, dist, wasSplit);
          this.splitState.set(keyBase, split);
          if (split || (dist > outerDist + LOD_HYSTERESIS_MARGIN && lod < LOD_COUNT - 1)) {
            continue;
          }
          if (lod > 0 && dist < innerDist - LOD_HYSTERESIS_MARGIN) {
            continue;
          }

          // Velocity-aware priority bias (chunks ahead of camera load first)
          const ahead = speed > 1 ? (dx * vx + dz * vz) / (Math.max(1, dist) * speed) : 0;
          const prio = (LOD_COUNT - lod) * -200 + dist - ahead * 120;

          for (let cy = yMin; cy <= yMax; cy++) {
            const k = nodeKey(lod, cx, cy, cz);
            desiredKeys.add(k);
            if (!this.resident.has(k) && !this.requested.has(k)) {
              this.requested.add(k);
              this.pool.enqueue({
                jobId: this.nextJobId++,
                epoch: this.epoch,
                seed: this.seed,
                lod,
                cx,
                cy,
                cz,
                priority: prio,
                hasSkirt: lod > 0,
              });
            }
          }
        }
      }
    }

    // Evict stale splitState entries no longer in the active ring window
    if (this.splitState.size > activeSplitKeys.size) {
      this.splitState.forEach((_v, k) => {
        if (!activeSplitKeys.has(k)) this.splitState.delete(k);
      });
    }

    // Evict chunks no longer owned by the desired partition
    this.resident.forEach((info, key) => {
      if (!desiredKeys.has(key)) {
        this.backend.removeChunk(info.lod, info.cx, info.cy, info.cz);
        this.resident.delete(key);
        this.requested.delete(key);
      }
    });

    // If running in synchronous fallback mode, pump bounded work
    this.pool.pumpSync(2);

    // Budgeted GPU uploads (<= 1.5ms AND <= 6 MB per frame)
    const uploadStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let bytesUploaded = 0;

    while (this.pendingUploads.length > 0) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - uploadStart;
      if (elapsed >= this.maxUploadMsPerFrame && bytesUploaded > 0) break;

      const out = this.pendingUploads[0]!;
      const bytes = out.quadCount * 8;
      if (bytesUploaded + bytes > this.maxUploadBytesPerFrame && bytesUploaded > 0) break;

      this.pendingUploads.shift();
      const ok = this.backend.uploadChunk(out);
      if (ok) {
        const k = nodeKey(out.lod, out.cx, out.cy, out.cz);
        this.resident.set(k, { lod: out.lod, cx: out.cx, cy: out.cy, cz: out.cz });
        this.requested.delete(k);
        bytesUploaded += bytes;
      } else {
        // MegaBuffer temporarily full; retry next frame
        this.pendingUploads.unshift(out);
        break;
      }
    }

    this.lastUploadBytes = bytesUploaded;
    this.lastUploadMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - uploadStart;
  }

  getResidentCount(): number {
    return this.resident.size;
  }

  dispose(): void {
    this.pool.dispose();
    this.pendingUploads.length = 0;
    this.resident.clear();
    this.requested.clear();
    this.splitState.clear();
  }
}
