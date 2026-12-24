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
  private readonly slotAlive = new Uint8Array(MAX_SLOTS);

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

  /** Allocate a contiguous GPU quad slice and return its opaque handle (0 if full). */
  alloc(quadCount: number): number {
    if (quadCount <= 0) return 0;
    const cls = this.classOf(quadCount);
    const needCap = this.capForClass(cls);

    // 1) O(1) exact free-list pop
    const head = this.freeHeads[cls]!;
    if (head > 0) {
      this.freeHeads[cls] = this.slotNext[head]!;
      this.slotNext[head] = -1;
      this.slotAlive[head] = 1;
      this.freeQuads -= this.slotCap[head]!;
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
      this.slotAlive[h] = 1;
      this.usedQuads += needCap;
      this.allocCount++;
      return h;
    }

    // 3) Bounded scan of larger free classes and split remainder
    for (let c = cls + 1; c < SIZE_CLASSES; c++) {
      const larger = this.freeHeads[c]!;
      if (larger > 0) {
        this.freeHeads[c] = this.slotNext[larger]!;
        const off = this.slotOffset[larger]!;
        const totalCap = this.slotCap[larger]!;
        this.freeQuads -= totalCap;

        // Shrink popped handle to needed class
        this.slotCap[larger] = needCap;
        this.slotClass[larger] = cls;
        this.slotNext[larger] = -1;
        this.slotAlive[larger] = 1;
        this.usedQuads += needCap;
        this.allocCount++;

        // Push remainder into largest power-of-2 slabs
        let remOff = off + needCap;
        let remCap = totalCap - needCap;
        while (remCap >= MIN_ALIGN_QUADS) {
          const rCls = Math.min(SIZE_CLASSES - 1, Math.max(0, 27 - Math.clz32(remCap)));
          const rSize = this.capForClass(rCls);
          if (rSize > remCap) {
            break;
          }
          const rh = this.acquireHandle();
          if (rh === 0) break;
          this.slotOffset[rh] = remOff;
          this.slotCap[rh] = rSize;
          this.slotClass[rh] = rCls;
          this.slotAlive[rh] = 0;
          this.slotNext[rh] = this.freeHeads[rCls]!;
          this.freeHeads[rCls] = rh;
          this.freeQuads += rSize;
          remOff += rSize;
          remCap -= rSize;
        }
        return larger;
      }
    }

    return 0;
  }

  /** Return handle slice to its segregated free-list in O(1). */
  free(handle: number): void {
    if (handle <= 0 || handle >= MAX_SLOTS || this.slotAlive[handle] === 0) return;
    const cls = this.slotClass[handle]!;
    const cap = this.slotCap[handle]!;
    this.slotAlive[handle] = 0;
    this.slotNext[handle] = this.freeHeads[cls]!;
    this.freeHeads[cls] = handle;
    this.usedQuads -= cap;
    this.freeQuads += cap;
    this.freeCount++;
  }

  /** Get start offset (in quads, NOT bytes) of an allocated handle. */
  getOffsetQuads(handle: number): number {
    return this.slotOffset[handle]!;
  }

  getCapacityQuads(handle: number): number {
    return this.slotCap[handle]!;
  }

  /** Upload packed quad Uint32Array into the allocated GPU region via bufferSubData. */
  upload(handle: number, data: Uint32Array, quadCount: number): void {
    if (!this.gl || !this.buffer || handle <= 0) return;
    const offQuads = this.slotOffset[handle]!;
    const byteOffset = offQuads * BYTES_PER_QUAD;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, byteOffset, data.subarray(0, quadCount * U32_PER_QUAD));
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
  }
}
