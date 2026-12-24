/**
 * Pure stateless deterministic PRNGs, integer hashers, and allocation-free
 * 2D/3D gradient/value noise routines using native 32-bit bitwise ops only.
 * Zero BigInt, zero heap allocations.
 */

const HASH_PRIME_1 = 0x9e3779b1;
const HASH_PRIME_2 = 0x85ebca77;
const HASH_PRIME_3 = 0xc2b2ae3d;
const HASH_PRIME_4 = 0x27d4eb2f;
const HASH_PRIME_5 = 0x165667b1;

function rotl32(v: number, r: number): number {
  return ((v << r) | (v >>> (32 - r))) >>> 0;
}

/** Stateless xxHash32 avalanche of a single 32-bit integer. */
export function hash1(seed: number, x: number): number {
  let h = (Math.imul(seed | 0, HASH_PRIME_5) + 374761393) | 0;
  h = (h + Math.imul(x | 0, HASH_PRIME_3)) | 0;
  h = Math.imul(rotl32(h, 17), HASH_PRIME_4) | 0;
  h ^= h >>> 15;
  h = Math.imul(h, HASH_PRIME_2) | 0;
  h ^= h >>> 13;
  h = Math.imul(h, HASH_PRIME_3) | 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Stateless xxHash32 integer hash for 2D coordinates. */
export function hash2(seed: number, x: number, z: number): number {
  let h = (seed + HASH_PRIME_5 + 8) | 0;
  h = (h + Math.imul(x | 0, HASH_PRIME_3)) | 0;
  h = Math.imul(rotl32(h, 17), HASH_PRIME_4) | 0;
  h = (h + Math.imul(z | 0, HASH_PRIME_3)) | 0;
  h = Math.imul(rotl32(h, 17), HASH_PRIME_4) | 0;
  h ^= h >>> 15;
  h = Math.imul(h, HASH_PRIME_2) | 0;
  h ^= h >>> 13;
  h = Math.imul(h, HASH_PRIME_3) | 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Stateless xxHash32 integer hash for 3D coordinates. */
export function hash3(seed: number, x: number, y: number, z: number): number {
  let h = (seed + HASH_PRIME_5 + 12) | 0;
  h = (h + Math.imul(x | 0, HASH_PRIME_3)) | 0;
  h = Math.imul(rotl32(h, 17), HASH_PRIME_4) | 0;
  h = (h + Math.imul(y | 0, HASH_PRIME_3)) | 0;
  h = Math.imul(rotl32(h, 17), HASH_PRIME_4) | 0;
  h = (h + Math.imul(z | 0, HASH_PRIME_3)) | 0;
  h = Math.imul(rotl32(h, 17), HASH_PRIME_4) | 0;
  h ^= h >>> 15;
  h = Math.imul(h, HASH_PRIME_2) | 0;
  h ^= h >>> 13;
  h = Math.imul(h, HASH_PRIME_3) | 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Map 32-bit uint hash to [0, 1). */
export function hashToUnit(h: number): number {
  return (h >>> 8) * (1.0 / 16777216.0);
}

/** Map 32-bit uint hash to [-1, 1]. */
export function hashToSigned(h: number): number {
  return (h >>> 8) * (2.0 / 16777216.0) - 1.0;
}

/** Derive a deterministic 32-bit structure ID from (seed, regionX, regionZ, salt). */
export function deriveStructureId(seed: number, rx: number, rz: number, salt: number): number {
  return hash3(hash1(seed, salt), rx, rz, 0x51a7c3) >>> 0;
}

/**
 * Pure Mulberry32 mutable state container (one integer slot)
 * for zero-allocation deterministic sequences.
 */
export class Mulberry32 {
  public state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  reset(seed: number): void {
    this.state = seed >>> 0;
  }

  nextUint(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  nextFloat(): number {
    return this.nextUint() * (1.0 / 4294967296.0);
  }

  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    return this.nextUint() % maxExclusive;
  }
}

/**
 * Zero-allocation PCG32 stream using two 32-bit words (approximate LCG+XSH-RR)
 * kept strictly within 32-bit integer arithmetic (no BigInt).
 */
export function pcgMix(state: number, seq: number): number {
  const s = (Math.imul(state | 0, 747796405) + ((seq | 1) | 0)) | 0;
  const word = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) | 0, 277803737) | 0;
  return ((word >>> 22) ^ word) >>> 0;
}

/** Combine two hashes order-independently for chunk checksum tests (FNV-style mix). */
export function mixChunkHash(acc: number, x: number, y: number, z: number, blockId: number): number {
  let h = acc >>> 0;
  h = Math.imul(h ^ (x + 17), HASH_PRIME_1) >>> 0;
  h = Math.imul(h ^ (y + 131), HASH_PRIME_2) >>> 0;
  h = Math.imul(h ^ (z + 521), HASH_PRIME_3) >>> 0;
  h = Math.imul(h ^ (blockId + 1), 0x01000193) >>> 0;
  return h;
}

// ---------------------------------------------------------------------------
// Fast 2D/3D Value & Smoothstep Noise (Allocation-Free)
// ---------------------------------------------------------------------------

function smooth(t: number): number {
  return t * t * (3.0 - 2.0 * t);
}

/** Deterministic 2D value noise in [-1, 1]. */
export function valueNoise2D(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);

  const v00 = hashToSigned(hash2(seed, ix, iz));
  const v10 = hashToSigned(hash2(seed, ix + 1, iz));
  const v01 = hashToSigned(hash2(seed, ix, iz + 1));
  const v11 = hashToSigned(hash2(seed, ix + 1, iz + 1));

  const a = v00 + (v10 - v00) * fx;
  const b = v01 + (v11 - v01) * fx;
  return a + (b - a) * fz;
}

/** Deterministic 3D value noise in [-1, 1]. */
export function valueNoise3D(seed: number, x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const fz = smooth(z - iz);

  const v000 = hashToSigned(hash3(seed, ix, iy, iz));
  const v100 = hashToSigned(hash3(seed, ix + 1, iy, iz));
  const v010 = hashToSigned(hash3(seed, ix, iy + 1, iz));
  const v110 = hashToSigned(hash3(seed, ix + 1, iy + 1, iz));
  const v001 = hashToSigned(hash3(seed, ix, iy, iz + 1));
  const v101 = hashToSigned(hash3(seed, ix + 1, iy, iz + 1));
  const v011 = hashToSigned(hash3(seed, ix, iy + 1, iz + 1));
  const v111 = hashToSigned(hash3(seed, ix + 1, iy + 1, iz + 1));

  const x00 = v000 + (v100 - v000) * fx;
  const x10 = v010 + (v110 - v010) * fx;
  const x01 = v001 + (v101 - v001) * fx;
  const x11 = v011 + (v111 - v011) * fx;

  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

/** Fast unrolled 4-octave FBM in [-1, 1]. */
export function fbm2D(seed: number, x: number, z: number, octaves: number): number {
  let sum = 0.0;
  let amp = 0.5;
  let norm = 0.0;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(seed + i * 1013, x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return norm > 0.0 ? sum / norm : 0.0;
}

/** Ridged multifractal 2D noise in [0, 1]. */
export function ridged2D(seed: number, x: number, z: number, octaves: number): number {
  let sum = 0.0;
  let amp = 0.5;
  let norm = 0.0;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(valueNoise2D(seed + i * 2029, x * freq, z * freq));
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return norm > 0.0 ? sum / norm : 0.0;
}
