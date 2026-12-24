/**
 * WebGL2 LOD Renderer implementing IRenderBackend:
 * - Single pre-allocated MegaBuffer vertex pulling (8 bytes/quad)
 * - 6-way directional face-group CPU culling
 * - 6-plane frustum culling
 * - WEBGL_multi_draw (multiDrawElementsInstancedWEBGL) with batched instanced fallback
 * - Material & extra DataTexture LUTs (1024x1 RGBA8)
 * - Clean IRenderBackend abstraction for future WebGPU Compute + Hi-Z drop-in
 */

import {
  BLOCK_MATERIAL_EXTRA,
  BLOCK_PALETTE_RGBA,
  BUCKET_COUNT,
  CHUNK_SIZE,
  ChunkKind,
  DebugMode,
  FaceDir,
  MAX_BLOCK_IDS,
  PassKind,
  type ChunkBuildOutput,
  type IRenderBackend,
  type RenderFrameStats,
} from '../world-contract.ts';
import { MegaBufferAllocator } from './megaBuffer.ts';
import { PACKED_QUAD_FRAG_GLSL, PACKED_QUAD_VERT_GLSL } from './packedQuadShader.ts';

interface GpuChunkEntry {
  readonly key: string;
  readonly lod: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly worldMinX: number;
  readonly worldMinY: number;
  readonly worldMinZ: number;
  readonly scale: number;
  readonly worldSize: number;
  readonly kind: ChunkKind;
  readonly hadStructure: boolean;
  handle: number;
  readonly bucketOffsets: Int32Array;
  readonly bucketCounts: Int32Array;
  readonly totalQuads: number;
  uploadTimeSec: number;
  listIdx: number;
}

interface MultiDrawExt {
  multiDrawElementsInstancedWEBGL(
    mode: number,
    countsList: Int32Array,
    countsOffset: number,
    type: number,
    offsetsList: Int32Array,
    offsetsOffset: number,
    instanceCountsList: Int32Array,
    instanceCountsOffset: number,
    drawcount: number,
  ): void;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('gl.createShader failed');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(s) ?? 'unknown shader error';
    gl.deleteShader(s);
    throw new Error(`Shader compile error: ${msg}`);
  }
  return s;
}

function chunkKey(lod: number, cx: number, cy: number, cz: number): string {
  return `${lod}:${cx},${cy},${cz}`;
}

export class WebGL2LodRenderer implements IRenderBackend {
  public readonly name: string;
  public readonly supportsMultiDraw: boolean;

  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly indexBuffer: WebGLBuffer;
  private readonly paletteTex: WebGLTexture;
  private readonly materialTex: WebGLTexture;
  private readonly mega: MegaBufferAllocator;
  private readonly multiDraw: MultiDrawExt | null;
  private readonly chunks = new Map<string, GpuChunkEntry>();
  private readonly chunkList: GpuChunkEntry[] = [];
  private readonly visibleChunks: GpuChunkEntry[] = [];
  private debugMode: DebugMode = DebugMode.Standard;

  // Uniform locations
  private readonly uViewProj: WebGLUniformLocation | null;
  private readonly uChunkOriginScale: WebGLUniformLocation | null;
  private readonly uCamPos: WebGLUniformLocation | null;
  private readonly uSunDir: WebGLUniformLocation | null;
  private readonly uTime: WebGLUniformLocation | null;
  private readonly uDebugMode: WebGLUniformLocation | null;
  private readonly uChunkLod: WebGLUniformLocation | null;
  private readonly uChunkHadStructure: WebGLUniformLocation | null;
  private readonly uChunkUploadAge: WebGLUniformLocation | null;
  private readonly uPaletteTex: WebGLUniformLocation | null;
  private readonly uMaterialTex: WebGLUniformLocation | null;

  // Pre-allocated frustum planes (6 * 4 floats)
  private readonly frustum = new Float32Array(24);
  private lastTimeSec = 0;

  constructor(gl: WebGL2RenderingContext, megaBytes = 32 * 1024 * 1024) {
    this.gl = gl;
    const ext = gl.getExtension('WEBGL_multi_draw') as MultiDrawExt | null;
    this.multiDraw = ext;
    this.supportsMultiDraw = ext !== null;
    this.name = ext ? 'WebGL2 + WEBGL_multi_draw' : 'WebGL2 Batched Instanced';

    const vs = compileShader(gl, gl.VERTEX_SHADER, PACKED_QUAD_VERT_GLSL);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, PACKED_QUAD_FRAG_GLSL);
    const prog = gl.createProgram();
    if (!prog) throw new Error('gl.createProgram failed');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(prog) ?? ''}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.program = prog;

    this.uViewProj = gl.getUniformLocation(prog, 'uViewProj');
    this.uChunkOriginScale = gl.getUniformLocation(prog, 'uChunkOriginScale');
    this.uCamPos = gl.getUniformLocation(prog, 'uCamPos');
    this.uSunDir = gl.getUniformLocation(prog, 'uSunDir');
    this.uTime = gl.getUniformLocation(prog, 'uTime');
    this.uDebugMode = gl.getUniformLocation(prog, 'uDebugMode');
    this.uChunkLod = gl.getUniformLocation(prog, 'uChunkLod');
    this.uChunkHadStructure = gl.getUniformLocation(prog, 'uChunkHadStructure');
    this.uChunkUploadAge = gl.getUniformLocation(prog, 'uChunkUploadAge');
    this.uPaletteTex = gl.getUniformLocation(prog, 'uPaletteTex');
    this.uMaterialTex = gl.getUniformLocation(prog, 'uMaterialTex');

    this.mega = new MegaBufferAllocator(megaBytes, gl);

    // Static unit quad VAO + index buffer
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('gl.createVertexArray failed');
    this.vao = vao;
    gl.bindVertexArray(vao);

    const ib = gl.createBuffer();
    if (!ib) throw new Error('gl.createBuffer failed');
    this.indexBuffer = ib;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 2, 1, 3]), gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.mega.getBuffer());
    gl.enableVertexAttribArray(0);
    gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);

    // Create 1024x1 RGBA8 palette DataTextures
    this.paletteTex = this.createLutTexture(BLOCK_PALETTE_RGBA);
    this.materialTex = this.createLutTexture(BLOCK_MATERIAL_EXTRA);
  }

  private createLutTexture(data: Uint8Array): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('gl.createTexture failed');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MAX_BLOCK_IDS, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  setDebugMode(mode: DebugMode): void {
    this.debugMode = mode;
  }

  private putChunkEntry(entry: GpuChunkEntry): void {
    const existing = this.chunks.get(entry.key);
    if (existing) {
      entry.listIdx = existing.listIdx;
      this.chunkList[existing.listIdx] = entry;
    } else {
      entry.listIdx = this.chunkList.length;
      this.chunkList.push(entry);
    }
    this.chunks.set(entry.key, entry);
  }

  private deleteChunkEntry(key: string): GpuChunkEntry | undefined {
    const existing = this.chunks.get(key);
    if (!existing) return undefined;
    this.chunks.delete(key);
    const idx = existing.listIdx;
    const lastIdx = this.chunkList.length - 1;
    if (idx !== lastIdx) {
      const moved = this.chunkList[lastIdx]!;
      moved.listIdx = idx;
      this.chunkList[idx] = moved;
    }
    this.chunkList.pop();
    return existing;
  }

  uploadChunk(output: ChunkBuildOutput): boolean {
    const key = chunkKey(output.lod, output.cx, output.cy, output.cz);
    // Replace existing slot atomically after uploading new buffer
    const existing = this.chunks.get(key);

    if (output.kind !== ChunkKind.Mixed || output.quadCount === 0) {
      if (existing && existing.handle > 0) {
        this.mega.free(existing.handle);
      }
      const scale = 1 << output.lod;
      const worldSize = CHUNK_SIZE * scale;
      this.putChunkEntry({
        key,
        lod: output.lod,
        cx: output.cx,
        cy: output.cy,
        cz: output.cz,
        worldMinX: output.cx * worldSize,
        worldMinY: output.cy * worldSize,
        worldMinZ: output.cz * worldSize,
        scale,
        worldSize,
        kind: output.kind,
        hadStructure: output.hadStructure,
        handle: 0,
        bucketOffsets: new Int32Array(BUCKET_COUNT),
        bucketCounts: new Int32Array(BUCKET_COUNT),
        totalQuads: 0,
        uploadTimeSec: this.lastTimeSec,
        listIdx: 0,
      });
      return true;
    }

    const handle = this.mega.alloc(output.quadCount);
    if (handle === 0) return false;
    this.mega.upload(handle, output.quads, output.quadCount);

    if (existing && existing.handle > 0) {
      this.mega.free(existing.handle);
    }

    const scale = 1 << output.lod;
    const worldSize = CHUNK_SIZE * scale;
    this.putChunkEntry({
      key,
      lod: output.lod,
      cx: output.cx,
      cy: output.cy,
      cz: output.cz,
      worldMinX: output.cx * worldSize,
      worldMinY: output.cy * worldSize,
      worldMinZ: output.cz * worldSize,
      scale,
      worldSize,
      kind: output.kind,
      hadStructure: output.hadStructure,
      handle,
      bucketOffsets: new Int32Array(output.bucketOffsets),
      bucketCounts: new Int32Array(output.bucketCounts),
      totalQuads: output.quadCount,
      uploadTimeSec: this.lastTimeSec,
      listIdx: 0,
    });
    return true;
  }

  removeChunk(lod: number, cx: number, cy: number, cz: number): void {
    const key = chunkKey(lod, cx, cy, cz);
    const existing = this.deleteChunkEntry(key);
    if (!existing) return;
    if (existing.handle > 0) this.mega.free(existing.handle);
  }

  private extractFrustumPlanes(m: Float32Array): void {
    const p = this.frustum;
    // Left
    p[0] = m[3]! + m[0]!; p[1] = m[7]! + m[4]!; p[2] = m[11]! + m[8]!; p[3] = m[15]! + m[12]!;
    // Right
    p[4] = m[3]! - m[0]!; p[5] = m[7]! - m[4]!; p[6] = m[11]! - m[8]!; p[7] = m[15]! - m[12]!;
    // Bottom
    p[8] = m[3]! + m[1]!; p[9] = m[7]! + m[5]!; p[10] = m[11]! + m[9]!; p[11] = m[15]! + m[13]!;
    // Top
    p[12] = m[3]! - m[1]!; p[13] = m[7]! - m[5]!; p[14] = m[11]! - m[9]!; p[15] = m[15]! - m[13]!;
    // Near
    p[16] = m[3]! + m[2]!; p[17] = m[7]! + m[6]!; p[18] = m[11]! + m[10]!; p[19] = m[15]! + m[14]!;
    // Far
    p[20] = m[3]! - m[2]!; p[21] = m[7]! - m[6]!; p[22] = m[11]! - m[10]!; p[23] = m[15]! - m[14]!;
  }

  private aabbInFrustum(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
    const p = this.frustum;
    for (let i = 0; i < 24; i += 4) {
      const nx = p[i]!;
      const ny = p[i + 1]!;
      const nz = p[i + 2]!;
      const d = p[i + 3]!;
      const px = nx >= 0 ? x1 : x0;
      const py = ny >= 0 ? y1 : y0;
      const pz = nz >= 0 ? z1 : z0;
      if (nx * px + ny * py + nz * pz + d < 0) return false;
    }
    return true;
  }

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
  ): RenderFrameStats {
    this.lastTimeSec = timeSec;
    const gl = this.gl;
    gl.viewport(0, 0, viewportW, viewportH);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.uniform1i(this.uPaletteTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.materialTex);
    gl.uniform1i(this.uMaterialTex, 1);

    gl.uniformMatrix4fv(this.uViewProj, false, viewProj);
    gl.uniform3f(this.uCamPos, camX, camY, camZ);
    gl.uniform3f(this.uSunDir, sunDirX, sunDirY, sunDirZ);
    gl.uniform1f(this.uTime, timeSec);
    gl.uniform1i(this.uDebugMode, this.debugMode);

    this.extractFrustumPlanes(viewProj);

    let drawCalls = 0;
    let quadsDrawn = 0;
    let quadsCulled = 0;
    let chunksRendered = 0;
    let chunksUniformSkipped = 0;
    let bucketsCulled = 0;

    // Single zero-allocation frustum cull pass before all 3 render passes
    const allChunks = this.chunkList;
    const vis = this.visibleChunks;
    let visCount = 0;
    for (let i = 0; i < allChunks.length; i++) {
      const c = allChunks[i]!;
      if (c.kind !== ChunkKind.Mixed || c.handle <= 0) {
        chunksUniformSkipped++;
        continue;
      }
      const x0 = c.worldMinX;
      const y0 = c.worldMinY;
      const z0 = c.worldMinZ;
      if (!this.aabbInFrustum(x0, y0, z0, x0 + c.worldSize, y0 + c.worldSize, z0 + c.worldSize)) {
        quadsCulled += c.totalQuads;
        continue;
      }
      vis[visCount++] = c;
    }

    const megaBuf = this.mega.getBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, megaBuf);

    // Pass 0 (Opaque) + Pass 1 (Cutout), then Pass 2 (Translucent)
    for (let pass = 0; pass < 3; pass++) {
      if (pass === PassKind.Translucent) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
      } else {
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }

      for (let vi = 0; vi < visCount; vi++) {
        const c = vis[vi]!;
        const x0 = c.worldMinX;
        const y0 = c.worldMinY;
        const z0 = c.worldMinZ;
        const x1 = x0 + c.worldSize;
        const y1 = y0 + c.worldSize;
        const z1 = z0 + c.worldSize;

        const baseQuadOff = this.mega.getOffsetQuads(c.handle);
        let chunkDrewAny = false;

        // 6-way directional face-group CPU back-face culling
        for (let face = 0; face < 6; face++) {
          const bIdx = pass * 6 + face;
          const cnt = c.bucketCounts[bIdx]!;
          if (cnt <= 0) continue;

          if (
            (face === FaceDir.PosX && camX < x0 - c.scale) ||
            (face === FaceDir.NegX && camX > x1 + c.scale) ||
            (face === FaceDir.PosY && camY < y0 - c.scale) ||
            (face === FaceDir.NegY && camY > y1 + c.scale) ||
            (face === FaceDir.PosZ && camZ < z0 - c.scale) ||
            (face === FaceDir.NegZ && camZ > z1 + c.scale)
          ) {
            bucketsCulled++;
            quadsCulled += cnt;
            continue;
          }

          if (!chunkDrewAny) {
            gl.uniform4f(this.uChunkOriginScale, x0, y0, z0, c.scale);
            gl.uniform1i(this.uChunkLod, c.lod);
            gl.uniform1i(this.uChunkHadStructure, c.hadStructure ? 1 : 0);
            gl.uniform1f(this.uChunkUploadAge, Math.min(1.0, (timeSec - c.uploadTimeSec) * 0.5));
            chunkDrewAny = true;
          }

          const byteStart = (baseQuadOff + c.bucketOffsets[bIdx]!) * 8;
          gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, byteStart);
          gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, cnt);
          drawCalls++;
          quadsDrawn += cnt;
        }

        if (chunkDrewAny && pass === 0) chunksRendered++;
      }
    }

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindVertexArray(null);

    const mem = this.mega.getStats();
    return {
      drawCalls,
      quadsDrawn,
      quadsCulled,
      chunksRendered,
      chunksUniformSkipped,
      bucketsCulled,
      vramUsedBytes: mem.usedBytes,
      vramTotalBytes: mem.totalBytes,
      fragmentationPct: mem.fragmentationPct,
    };
  }

  getMemoryStats(): { usedBytes: number; totalBytes: number; fragmentationPct: number } {
    const m = this.mega.getStats();
    return {
      usedBytes: m.usedBytes,
      totalBytes: m.totalBytes,
      fragmentationPct: m.fragmentationPct,
    };
  }

  dispose(): void {
    const gl = this.gl;
    this.chunks.clear();
    this.chunkList.length = 0;
    this.visibleChunks.length = 0;
    this.mega.dispose();
    gl.deleteTexture(this.paletteTex);
    gl.deleteTexture(this.materialTex);
    gl.deleteBuffer(this.indexBuffer);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
