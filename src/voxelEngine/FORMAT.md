# Voxel Engine Binary Formats & Allocator Architecture

## 1. Packed Quad Format (`2 × Uint32` = 8 bytes per quad)

Every greedy-meshed quad emitted by `binaryGreedyMesher.ts` is stored as a contiguous pair of 32-bit unsigned integers (`lo`, `hi`) inside an interleaved `Uint32Array` (stride = 2 `uint32`s per quad). No `BigInt` is used anywhere; all pack/unpack operations use native 32-bit bitwise shifts and masks identically in TypeScript and GLSL ES 3.00 (`uvec2`).

### `lo` (`uint32` — geometry, face, size, AO)
| Bits | Width | Field | Range | Notes |
| --- | --- | --- | --- | --- |
| `0..4` | 5 | `x` | `0..31` | Chunk-local quad origin X (in LOD-unit coordinates) |
| `5..9` | 5 | `y` | `0..31` | Chunk-local quad origin Y |
| `10..14` | 5 | `z` | `0..31` | Chunk-local quad origin Z |
| `15..19` | 5 | `wMinus1` | `0..31` | Greedy quad width minus 1 (`width = wMinus1 + 1`, `1..32`) |
| `20..24` | 5 | `hMinus1` | `0..31` | Greedy quad height minus 1 (`height = hMinus1 + 1`, `1..32`) |
| `25..27` | 3 | `face` | `0..5` | `0=+X, 1=-X, 2=+Y, 3=-Y, 4=+Z, 5=-Z` |
| `28..31` | 4 | `aoPacked` | `0..15` | 4-bit corner AO summary (2 bits high/low pair or uniform AO level) |

> **Full 8-bit AO note:** Per-corner 2-bit AO (`c00, c10, c01, c11`) is packed across `hi` bits `24..31` (or synthesized from `aoPacked` in the vertex shader). Here we place **exact 4 × 2-bit corner AO** in `hi[24..31]` so greedy merges only fuse quads sharing identical AO signatures, eliminating diagonal anisotropy artifacts.

### `hi` (`uint32` — material, lighting, pass, AO corners, flags)
| Bits | Width | Field | Range | Notes |
| --- | --- | --- | --- | --- |
| `0..9` | 10 | `blockId` | `0..1023` | Material palette index (`DataTexture` lookup) |
| `10..13` | 4 | `skyLight` | `0..15` | Chunk-quantized sky light level |
| `14..17` | 4 | `blockLight` | `0..15` | Emissive / local block light level |
| `18..19` | 2 | `pass` | `0..2` | `0=Opaque, 1=Cutout, 2=Translucent (Water)` |
| `20..21` | 2 | `rotFlip` | `0..3` | UV / texture orientation / biome tint selector |
| `22` | 1 | `emissive` | `0..1` | Emissive preservation flag (beacons, lanterns, windows) |
| `23` | 1 | `skirt` | `0..1` | `1` if quad is an anti-crack edge skirt |
| `24..31` | 8 | `aoCorners` | `0..255` | `c00` (2b) | `c10<<2` | `c01<<4` | `c11<<6` |

## 2. Vertex Pulling Layout (WebGL2 GLSL ES 3.00)

The GPU binds a single static 4-vertex quad strip/indexed unit template (`gl_VertexID` ∈ `{0,1,2,3}` with indices `[0,1,2, 2,1,3]` or flipped diagonal `[1,3,0, 0,3,2]` when `c00 + c11 < c10 + c01`). Each quad in the `MegaBuffer` is consumed as one `divisor = 1` instanced `uvec2` attribute:

- **Quad size:** 8 bytes / quad (vs. 128–192 bytes for uncompressed 4-vertex `pos+normal+uv+color` + index buffer) → **16×–24× VRAM reduction**.
- **6-Bucket Contiguous Face Partition:** Within every chunk's allocated slice in `MegaBuffer`, quads are emitted sequentially grouped by `(pass, faceDir)`:
  `bucketIndex = pass * 6 + faceDir` (`0..17`).
  Each chunk stores a compact `Int32Array(18)` offset table and `Int32Array(18)` quad count table.
- **CPU 6-Way Directional Back-Face Bucket Culling:** Before submitting draws, if the camera is strictly on the negative side of a chunk's `+X` face plane (plus margin), the entire `+X` bucket is skipped with zero vertex shader work.

## 3. MegaBuffer Slab / Free-List Allocator

`MegaBuffer` pre-allocates a single large `GL_ARRAY_BUFFER` (`uvec2` quads, default `32 MB` = `4,194,304` quads) and manages byte/quad ranges using a pure **flat TypedArray segregated free-list + linear bump cursor** (zero heap allocations on alloc/free):

- **Alignment:** Every allocation is rounded up to the nearest power-of-2 / size class or `16`-quad (`128`-byte) block granularity across **20 segregated size classes** (`16, 32, 64, ..., 16 * 2^19` quads).
- **O(1) Alloc (`alloc(quadCount)`):**
  1. Compute size class `cls = classOf(quadCount)` via `31 - Math.clz32(...)`.
  2. Pop head slot from `freeHead[cls]` in O(1) if non-empty.
  3. Otherwise advance `bumpCursor` by `alignedQuads` in O(1).
  4. If exhausted, scan larger free-list heads and split remainder into its exact size class (O(1) bounded by 20 classes).
- **O(1) Free (`free(handle)`):**
  1. Look up `(offset, capacity)` in flat `slotOffset[]` / `slotCap[]` arrays.
  2. Push slot back onto `freeHead[slotClass[handle]]` in O(1).
  3. Maintain `freeQuads`, `usedQuads`, and `highWaterMark` for live **VRAM usage %** and **external fragmentation %** metrics.
- **Upload Budgeting:** `StreamingScheduler` enforces both `maxUploadBytesPerFrame` (`6 MB` default) and `maxMainThreadMsPerFrame` (`1.5 ms`). Chunks swap atomically only after `gl.bufferSubData` completes.
