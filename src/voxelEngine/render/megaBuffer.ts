/**
 * O(1) segregated free-list / slab sub-allocator over a pre-allocated GPU MegaBuffer
 * (plus headless CPU-only mode when gl === null for Node unit tests & telemetry).
 *
 * Each quad = 2 x Uint32 = 8 bytes.
 * Alignment = 16 quads (128 bytes).
 * Zero heap allocations on alloc() / free().
 */

export const BYTES_PER_QUAD = 8;
export const U32_PER_QUAD = 2;
const MIN_ALIGN_QUADS = 16;
const SIZE_CLASSES = 22; // 16 * 2^0 .. 16 * 2^21 quads
const MAX_SLOTS = 32768;

export class MegaBufferAllocator {
  public readonly capacityQuads: number;
  public readonly capacityBytes: number;
  private bumpCursor = 0;
  private usedQuads = 0;
  private freeQuads = 0;
  private allocCount = 0;
  private freeCount = 0;

  // Flat slot descriptor pools (handle = 1..MAX_SLOTS-1; 0 = invalid)
  private readonly slotOffset = new Int32Array(MAX_SLOTS);
  private readonly slotCap = new Int32Array(MAX_SLOTS);
  private readonly slotClass = new Int8Array(MAX_SLOTS);
  private readonly slotNext = new Int32Array(MAX_SLOTS);
  private readonly slotPrev = new Int32Array(MAX_SLOTS);
  private readonly slotPrevPhys = new Int32Array(MAX_SLOTS);
  private readonly slotNextPhys = new Int32Array(MAX_SLOTS);
  private readonly slotAlive = new Uint8Array(MAX_SLOTS);
  private lastPhysHandle = 0;

  // Segregated free-list heads per size class (-1 = empty)
  private readonly freeHeads = new Int32Array(SIZE_CLASSES);
  // Recycled handle stack
  private readonly recycledHandles = new Int32Array(MAX_SLOTS);
  private recycledTop = 0;
  private nextFreshHandle = 1;

  // Optional WebGL2 buffer handle
  private gl: WebGL2RenderingContext | null = null;
  private buffer: WebGLBuffer | null = null;

  constructor(capacityBytes = 32 * 1024 * 1024, gl: WebGL2RenderingContext | null = null) {
    this.capacityQuads = Math.floor(capacityBytes / BYTES_PER_QUAD);
    this.capacityBytes = this.capacityQuads * BYTES_PER_QUAD;
    this.freeHeads.fill(-1);
    this.gl = gl;

    if (gl) {
      const buf = gl.createBuffer();
      if (!buf) throw new Error('MegaBuffer: gl.createBuffer failed');
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, this.capacityBytes, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      this.buffer = buf;
    }
  }

  getBuffer(): WebGLBuffer | null {
    return this.buffer;
  }

  /** Compute segregated size class index for `quadCount` using native Math.clz32. */
  private classOf(quadCount: number): number {
    const q = quadCount <= MIN_ALIGN_QUADS ? MIN_ALIGN_QUADS : quadCount;
    const rounded = (q - 1) >>> 0;
    const log2 = 31 - Math.clz32(rounded);
    const cls = Math.max(0, log2 - 3); // 16 -> cls 0, 32 -> cls 1, ...
    return Math.min(SIZE_CLASSES - 1, cls);
  }

  private capForClass(cls: number): number {
    return MIN_ALIGN_QUADS << cls;
  }

  private acquireHandle(): number {
    if (this.recycledTop > 0) {
      return this.recycledHandles[--this.recycledTop]!;
    }
    if (this.nextFreshHandle >= MAX_SLOTS) return 0;
    return this.nextFreshHandle++;
  }

  private floorClassOf(cap: number): number {
    return Math.min(SIZE_CLASSES - 1, Math.max(0, 27 - Math.clz32(cap)));
  }

  private pushFreeList(h: number): void {
    const cls = this.floorClassOf(this.slotCap[h]!);
    this.slotClass[h] = cls;
    this.slotAlive[h] = 0;
    const oldHead = this.freeHeads[cls]!;
    this.slotPrev[h] = -1;
    this.slotNext[h] = oldHead;
    if (oldHead > 0) this.slotPrev[oldHead] = h;
    this.freeHeads[cls] = h;
    this.freeQuads += this.slotCap[h]!;
  }

  private unlinkFreeList(h: number): void {
    const cls = this.slotClass[h]!;
    const p = this.slotPrev[h]!;
    const n = this.slotNext[h]!;
    if (p > 0) {
      this.slotNext[p] = n;
    } else if (this.freeHeads[cls] === h) {
      this.freeHeads[cls] = n;
    }
    if (n > 0) this.slotPrev[n] = p;
    this.slotPrev[h] = -1;
    this.slotNext[h] = -1;
    this.freeQuads -= this.slotCap[h]!;
  }

  private recycleHandle(h: number): void {
    this.slotOffset[h] = 0;
    this.slotCap[h] = 0;
    this.slotClass[h] = 0;
    this.slotNext[h] = -1;
    this.slotPrev[h] = -1;
    this.slotPrevPhys[h] = 0;
    this.slotNextPhys[h] = 0;
    this.slotAlive[h] = 0;
    if (this.recycledTop < MAX_SLOTS) {
      this.recycledHandles[this.recycledTop++] = h;
    }
  }

  /** Allocate a contiguous GPU quad slice and return its opaque handle (0 if full). */
  alloc(quadCount: number): number {
    if (quadCount <= 0) return 0;
    const cls = this.classOf(quadCount);
    const needCap = this.capForClass(cls);

    // 1) O(1) exact free-list pop (floorClass guarantees cap >= capForClass(cls) >= quadCount)
    const head = this.freeHeads[cls]!;
    if (head > 0) {
      this.unlinkFreeList(head);
      this.slotAlive[head] = 1;
      this.usedQuads += this.slotCap[head]!;
      this.allocCount++;
      return head;
    }

    // 2) O(1) linear bump allocation
    if (this.bumpCursor + needCap <= this.capacityQuads) {
      const h = this.acquireHandle();
      if (h === 0) return 0;
      const off = this.bumpCursor;
      this.bumpCursor += needCap;
      this.slotOffset[h] = off;
      this.slotCap[h] = needCap;
      this.slotClass[h] = cls;
      this.slotNext[h] = -1;
      this.slotPrev[h] = -1;
      this.slotPrevPhys[h] = this.lastPhysHandle;
      this.slotNextPhys[h] = 0;
      if (this.lastPhysHandle > 0) {
        this.slotNextPhys[this.lastPhysHandle] = h;
      }
      this.lastPhysHandle = h;
      this.slotAlive[h] = 1;
      this.usedQuads += needCap;
      this.allocCount++;
      return h;
    }

    // 3) Bounded scan of larger free classes and split remainder
    for (let c = cls + 1; c < SIZE_CLASSES; c++) {
      const larger = this.freeHeads[c]!;
      if (larger > 0) {
        this.unlinkFreeList(larger);
        const off = this.slotOffset[larger]!;
        const totalCap = this.slotCap[larger]!;
        let remCap = totalCap - needCap;
        if (remCap >= MIN_ALIGN_QUADS) {
          const rh = this.acquireHandle();
          if (rh !== 0) {
            // Shrink popped handle and insert remainder right after it in physical chain
            this.slotCap[larger] = needCap;
            this.slotClass[larger] = cls;
            this.slotOffset[rh] = off + needCap;
            this.slotCap[rh] = remCap;
            const after = this.slotNextPhys[larger]!;
            this.slotPrevPhys[rh] = larger;
            this.slotNextPhys[rh] = after;
            this.slotNextPhys[larger] = rh;
            if (after > 0) {
              this.slotPrevPhys[after] = rh;
            } else {
              this.lastPhysHandle = rh;
            }
            this.pushFreeList(rh);
            remCap = 0;
          }
        }
        this.slotAlive[larger] = 1;
        this.usedQuads += this.slotCap[larger]!;
        this.allocCount++;
        return larger;
      }
    }

    return 0;
  }

  /** Return handle slice to its segregated free-list with boundary-tag coalescing and handle recycling. */
  free(handle: number): void {
    if (handle <= 0 || handle >= MAX_SLOTS || this.slotAlive[handle] === 0) return;
    const origCap = this.slotCap[handle]!;
    this.slotAlive[handle] = 0;
    this.usedQuads -= origCap;
    this.freeCount++;

    // Coalesce with free physical predecessor
    const prev = this.slotPrevPhys[handle]!;
    if (prev > 0 && this.slotAlive[prev] === 0) {
      this.unlinkFreeList(prev);
      this.slotOffset[handle] = this.slotOffset[prev]!;
      this.slotCap[handle] = this.slotCap[prev]! + this.slotCap[handle]!;
      const prevPrev = this.slotPrevPhys[prev]!;
      this.slotPrevPhys[handle] = prevPrev;
      if (prevPrev > 0) this.slotNextPhys[prevPrev] = handle;
      this.recycleHandle(prev);
    }

    // Coalesce with free physical successor
    const next = this.slotNextPhys[handle]!;
    if (next > 0 && this.slotAlive[next] === 0) {
      this.unlinkFreeList(next);
      this.slotCap[handle] = this.slotCap[handle]! + this.slotCap[next]!;
      const nextNext = this.slotNextPhys[next]!;
      this.slotNextPhys[handle] = nextNext;
      if (nextNext > 0) {
        this.slotPrevPhys[nextNext] = handle;
      } else {
        this.lastPhysHandle = handle;
      }
      this.recycleHandle(next);
    }

    // If coalesced block sits at bumpCursor tail, reclaim cursor and recycle handle directly
    if (this.slotOffset[handle]! + this.slotCap[handle]! === this.bumpCursor) {
      this.bumpCursor -= this.slotCap[handle]!;
      const tailPrev = this.slotPrevPhys[handle]!;
      if (tailPrev > 0) {
        this.slotNextPhys[tailPrev] = 0;
      }
      this.lastPhysHandle = tailPrev;
      this.recycleHandle(handle);
      return;
    }

    this.pushFreeList(handle);
  }

  /** Get start offset (in quads, NOT bytes) of an allocated handle. */
  getOffsetQuads(handle: number): number {
    return this.slotOffset[handle]!;
  }

  getCapacityQuads(handle: number): number {
    return this.slotCap[handle]!;
  }

  /** Upload packed quad Uint32Array into the allocated GPU region via WebGL2 5-arg bufferSubData. */
  upload(handle: number, data: Uint32Array, quadCount: number): void {
    if (!this.gl || !this.buffer || handle <= 0 || handle >= MAX_SLOTS || this.slotAlive[handle] === 0) return;
    const cap = this.slotCap[handle]!;
    const count = quadCount > cap ? cap : quadCount;
    if (count <= 0) return;
    const offQuads = this.slotOffset[handle]!;
    const byteOffset = offQuads * BYTES_PER_QUAD;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, byteOffset, data, 0, count * U32_PER_QUAD);
  }

  /** Live VRAM & fragmentation metrics. */
  getStats(): {
    usedBytes: number;
    totalBytes: number;
    freeListBytes: number;
    fragmentationPct: number;
    allocCount: number;
    freeCount: number;
  } {
    const usedBytes = this.usedQuads * BYTES_PER_QUAD;
    const freeListBytes = this.freeQuads * BYTES_PER_QUAD;
    const highWaterBytes = this.bumpCursor * BYTES_PER_QUAD;
    const fragPct = this.capacityBytes > 0 ? Math.min(100, (freeListBytes * 100) / this.capacityBytes) : 0;
    return {
      usedBytes,
      totalBytes: this.capacityBytes,
      freeListBytes,
      fragmentationPct: fragPct,
      allocCount: this.allocCount,
      freeCount: this.freeCount,
    };
  }

  dispose(): void {
    if (this.gl && this.buffer) {
      this.gl.deleteBuffer(this.buffer);
      this.buffer = null;
    }
    this.freeHeads.fill(-1);
    this.bumpCursor = 0;
    this.usedQuads = 0;
    this.freeQuads = 0;
    this.lastPhysHandle = 0;
    this.recycledTop = 0;
    this.nextFreshHandle = 1;
  }
}
