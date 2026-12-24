/**
 * Persistence adapter implementing IWorldStorage:
 * - IndexedDBWorldStorage (default browser persistence)
 * - MemoryWorldStorage (zero-dependency adapter for Node/CLI stress tests)
 * - RLE compression/decompression helpers for mip tiles
 */

import type {
  IWorldStorage,
  StoredChunkDelta,
  StoredMipTile,
} from '../world-contract.ts';

export function chunkDeltaKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

export function mipTileKey(lod: number, cx: number, cy: number, cz: number): string {
  return `${lod}:${cx},${cy},${cz}`;
}

/** Run-length encode a Uint16Array into (runLength, value) uint16 pairs. */
export function rleEncodeU16(src: Uint16Array): Uint16Array {
  if (src.length === 0) return new Uint16Array(0);
  const tmp = new Uint16Array(src.length * 2);
  let out = 0;
  let prev = src[0]!;
  let run = 1;
  for (let i = 1; i < src.length; i++) {
    const v = src[i]!;
    if (v === prev && run < 65535) {
      run++;
    } else {
      tmp[out++] = run;
      tmp[out++] = prev;
      prev = v;
      run = 1;
    }
  }
  tmp[out++] = run;
  tmp[out++] = prev;
  return tmp.subarray(0, out).slice();
}

/** Decode RLE (runLength, value) pairs into a newly allocated Uint16Array of expectedLen. */
export function rleDecodeU16(rle: Uint16Array, expectedLen: number): Uint16Array {
  const dst = new Uint16Array(expectedLen);
  let out = 0;
  for (let i = 0; i + 1 < rle.length && out < expectedLen; i += 2) {
    const count = rle[i]!;
    const val = rle[i + 1]!;
    const end = Math.min(expectedLen, out + count);
    dst.fill(val, out, end);
    out = end;
  }
  return dst;
}

/** In-memory IWorldStorage implementation for headless tests & fallback. */
export class MemoryWorldStorage implements IWorldStorage {
  private readonly deltas = new Map<string, StoredChunkDelta>();
  private readonly mips = new Map<string, StoredMipTile>();

  async init(): Promise<void> {
    // No-op for memory backend.
  }

  async getChunkDelta(cx: number, cy: number, cz: number): Promise<StoredChunkDelta | null> {
    return this.deltas.get(chunkDeltaKey(cx, cy, cz)) ?? null;
  }

  async putChunkDelta(delta: StoredChunkDelta): Promise<void> {
    this.deltas.set(delta.key, {
      key: delta.key,
      cx: delta.cx,
      cy: delta.cy,
      cz: delta.cz,
      indices: new Uint16Array(delta.indices),
      values: new Uint16Array(delta.values),
      version: delta.version,
    });
  }

  async getMipTile(lod: number, cx: number, cy: number, cz: number): Promise<StoredMipTile | null> {
    return this.mips.get(mipTileKey(lod, cx, cy, cz)) ?? null;
  }

  async putMipTile(tile: StoredMipTile): Promise<void> {
    this.mips.set(tile.key, {
      key: tile.key,
      lod: tile.lod,
      cx: tile.cx,
      cy: tile.cy,
      cz: tile.cz,
      rleData: new Uint16Array(tile.rleData),
      version: tile.version,
    });
  }

  async listAllDeltas(): Promise<readonly StoredChunkDelta[]> {
    return Array.from(this.deltas.values());
  }

  async clear(): Promise<void> {
    this.deltas.clear();
    this.mips.clear();
  }
}

/** Browser IndexedDB implementation (swappable to Tauri/Electron FS). */
export class IndexedDBWorldStorage implements IWorldStorage {
  private db: IDBDatabase | null = null;
  private readonly dbName: string;
  private readonly fallback = new MemoryWorldStorage();

  constructor(dbName = 'scarred_voxy_world_v1') {
    this.dbName = dbName;
  }

  async init(): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      await this.fallback.init();
      return;
    }
    if (this.db) return;
    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('deltas')) {
          db.createObjectStore('deltas', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('mips')) {
          db.createObjectStore('mips', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    });
  }

  async getChunkDelta(cx: number, cy: number, cz: number): Promise<StoredChunkDelta | null> {
    if (!this.db) return this.fallback.getChunkDelta(cx, cy, cz);
    const key = chunkDeltaKey(cx, cy, cz);
    return new Promise((resolve, reject) => {
      const tx = this.db!.transaction('deltas', 'readonly');
      const req = tx.objectStore('deltas').get(key);
      req.onsuccess = () => {
        const res = req.result as
          | { key: string; cx: number; cy: number; cz: number; indices: ArrayBuffer; values: ArrayBuffer; version: number }
          | undefined;
        if (!res) return resolve(null);
        resolve({
          key: res.key,
          cx: res.cx,
          cy: res.cy,
          cz: res.cz,
          indices: new Uint16Array(res.indices),
          values: new Uint16Array(res.values),
          version: res.version,
        });
      };
      req.onerror = () => reject(req.error);
    });
  }

  async putChunkDelta(delta: StoredChunkDelta): Promise<void> {
    if (!this.db) return this.fallback.putChunkDelta(delta);
    return new Promise((resolve, reject) => {
      const tx = this.db!.transaction('deltas', 'readwrite');
      const req = tx.objectStore('deltas').put({
        key: delta.key,
        cx: delta.cx,
        cy: delta.cy,
        cz: delta.cz,
        indices: delta.indices.slice().buffer,
        values: delta.values.slice().buffer,
        version: delta.version,
      });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async getMipTile(lod: number, cx: number, cy: number, cz: number): Promise<StoredMipTile | null> {
    if (!this.db) return this.fallback.getMipTile(lod, cx, cy, cz);
    const key = mipTileKey(lod, cx, cy, cz);
    return new Promise((resolve, reject) => {
      const tx = this.db!.transaction('mips', 'readonly');
      const req = tx.objectStore('mips').get(key);
      req.onsuccess = () => {
        const res = req.result as
          | { key: string; lod: number; cx: number; cy: number; cz: number; rleData: ArrayBuffer; version: number }
          | undefined;
        if (!res) return resolve(null);
        resolve({
          key: res.key,
          lod: res.lod,
          cx: res.cx,
          cy: res.cy,
          cz: res.cz,
          rleData: new Uint16Array(res.rleData),
          version: res.version,
        });
      };
      req.onerror = () => reject(req.error);
    });
  }

  async putMipTile(tile: StoredMipTile): Promise<void> {
    if (!this.db) return this.fallback.putMipTile(tile);
    return new Promise((resolve, reject) => {
      const tx = this.db!.transaction('mips', 'readwrite');
      const req = tx.objectStore('mips').put({
        key: tile.key,
        lod: tile.lod,
        cx: tile.cx,
        cy: tile.cy,
        cz: tile.cz,
        rleData: tile.rleData.slice().buffer,
        version: tile.version,
      });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async listAllDeltas(): Promise<readonly StoredChunkDelta[]> {
    if (!this.db) return this.fallback.listAllDeltas();
    return new Promise((resolve, reject) => {
      const tx = this.db!.transaction('deltas', 'readonly');
      const req = tx.objectStore('deltas').getAll();
      req.onsuccess = () => {
        const rows = (req.result ?? []) as Array<{
          key: string; cx: number; cy: number; cz: number; indices: ArrayBuffer; values: ArrayBuffer; version: number;
        }>;
        resolve(
          rows.map((r) => ({
            key: r.key,
            cx: r.cx,
            cy: r.cy,
            cz: r.cz,
            indices: new Uint16Array(r.indices),
            values: new Uint16Array(r.values),
            version: r.version,
          })),
        );
      };
      req.onerror = () => reject(req.error);
    });
  }

  async clear(): Promise<void> {
    if (!this.db) return this.fallback.clear();
    return new Promise((resolve, reject) => {
      const tx = this.db!.transaction(['deltas', 'mips'], 'readwrite');
      tx.objectStore('deltas').clear();
      tx.objectStore('mips').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}
