/**
 * Browser Web Worker pool sized to navigator.hardwareConcurrency using
 * zero-copy Transferable ArrayBuffers (NO mandatory SharedArrayBuffer / COOP-COEP!).
 * Automatically feature-detects SAB availability and exposes it cleanly.
 * Falls back cleanly to synchronous/microtask ChunkBuildContext in Node/headless.
 */

import type { ChunkBuildOutput, ChunkBuildRequest } from '../world-contract.ts';
import { ChunkBuildContext } from './chunkWorker.ts';

export class ChunkWorkerPool {
  public readonly workerCount: number;
  public readonly hasSharedArrayBuffer: boolean;
  private readonly workers: Worker[] = [];
  private readonly busy: boolean[] = [];
  private readonly queue: ChunkBuildRequest[] = [];
  private readonly onComplete: (output: ChunkBuildOutput) => void;
  private currentEpoch = 1;
  private cancelledCount = 0;
  private fallbackCtx: ChunkBuildContext | null = null;
  private disposed = false;

  constructor(
    seed: number,
    onComplete: (output: ChunkBuildOutput) => void,
    requestedWorkers?: number,
  ) {
    this.onComplete = onComplete;
    this.hasSharedArrayBuffer =
      typeof SharedArrayBuffer !== 'undefined' &&
      typeof crossOriginIsolated !== 'undefined' &&
      crossOriginIsolated === true;

    const hw = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4;
    this.workerCount = Math.max(1, Math.min(8, requestedWorkers ?? Math.max(2, hw - 1)));

    const canSpawnWorkers = typeof Worker !== 'undefined' && typeof window !== 'undefined';
    if (canSpawnWorkers) {
      for (let i = 0; i < this.workerCount; i++) {
        try {
          const w = new Worker(new URL('./chunkWorker.ts', import.meta.url), {
            type: 'module',
          });
          w.onmessage = (ev: MessageEvent<ChunkBuildOutput>) => {
            this.busy[i] = false;
            const out = ev.data;
            if (out.epoch !== this.currentEpoch) {
              this.cancelledCount++;
            } else if (!this.disposed) {
              this.onComplete(out);
            }
            this.pump();
          };
          w.onerror = () => {
            this.busy[i] = false;
            this.pump();
          };
          this.workers.push(w);
          this.busy.push(false);
        } catch {
          // Graceful fallback if worker bundling is blocked in sandboxed preview
          break;
        }
      }
    }

    if (this.workers.length === 0) {
      this.fallbackCtx = new ChunkBuildContext(seed);
    }
  }

  setEpoch(epoch: number): void {
    this.currentEpoch = epoch;
    // Prune stale jobs immediately from pending queue
    let keep = 0;
    for (let i = 0; i < this.queue.length; i++) {
      const j = this.queue[i]!;
      if (j.epoch === epoch) {
        this.queue[keep++] = j;
      } else {
        this.cancelledCount++;
      }
    }
    this.queue.length = keep;
  }

  enqueue(req: ChunkBuildRequest): void {
    if (this.disposed) return;
    if (req.epoch !== this.currentEpoch) {
      this.cancelledCount++;
      return;
    }
    this.queue.push(req);
    this.pump();
  }

  getQueueDepth(): number {
    return this.queue.length;
  }

  getCancelledCount(): number {
    return this.cancelledCount;
  }

  /** Process up to `maxSyncJobs` when running in single-thread fallback mode. */
  pumpSync(maxSyncJobs = 2): number {
    if (!this.fallbackCtx || this.disposed) return 0;
    let done = 0;
    while (done < maxSyncJobs && this.queue.length > 0) {
      this.sortHighestPriorityFirst();
      const job = this.queue.pop()!;
      if (job.epoch !== this.currentEpoch) {
        this.cancelledCount++;
        continue;
      }
      const out = this.fallbackCtx.build(job, false);
      this.onComplete(out);
      done++;
    }
    return done;
  }

  private sortHighestPriorityFirst(): void {
    // Small insertion / pop max to keep lowest priority at back
    let bestIdx = 0;
    let bestPrio = this.queue[0]!.priority;
    for (let i = 1; i < this.queue.length; i++) {
      const p = this.queue[i]!.priority;
      if (p < bestPrio) {
        bestPrio = p;
        bestIdx = i;
      }
    }
    const last = this.queue.length - 1;
    if (bestIdx !== last) {
      const tmp = this.queue[bestIdx]!;
      this.queue[bestIdx] = this.queue[last]!;
      this.queue[last] = tmp;
    }
  }

  private pump(): void {
    if (this.workers.length === 0 || this.disposed) return;
    for (let i = 0; i < this.workers.length && this.queue.length > 0; i++) {
      if (this.busy[i]) continue;
      this.sortHighestPriorityFirst();
      const job = this.queue.pop()!;
      if (job.epoch !== this.currentEpoch) {
        this.cancelledCount++;
        i--;
        continue;
      }
      this.busy[i] = true;
      const transfers: Transferable[] = [];
      if (job.editIndices) transfers.push(job.editIndices.buffer);
      if (job.editValues) transfers.push(job.editValues.buffer);
      this.workers[i]!.postMessage(job, transfers);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.queue.length = 0;
    for (let i = 0; i < this.workers.length; i++) {
      this.workers[i]!.terminate();
    }
    this.workers.length = 0;
    this.busy.length = 0;
  }
}
