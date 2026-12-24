/**
 * Stage 1: Deterministic Noise & Shaping Primitives
 *
 * Pure, stateless, seed-salted mathematical toolkit designed for lock-free
 * deterministic voxel world generation:
 *  - OpenSimplex2-style 2D & 3D isotropic gradient noise
 *  - Fractal Brownian Motion (fBM)
 *  - Ridged Multifractal Noise ((1 - |n|)^p with octave weighting)
 *  - Billow Noise (|n|)
 *  - Domain Warping (2D & 3D coordinate advection)
 *  - Piecewise Smooth Monotonic Cubic Hermite & Catmull-Rom Spline Evaluators
 *  - ID-scoped deterministic seed derivation: hashBiomeSeed(worldSeed, biomeId)
 */

export interface SplinePoint {
  readonly x: number;
  readonly y: number;
}

/** Deterministic FNV-1a 32-bit string hash combined with a world seed. */
export function hashString32(str: string, seed = 0): number {
  let h = (2166136261 ^ (seed | 0)) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * ID-scoped deterministic biome seed derivation.
 * Hashing `(worldSeed, biomeStringId)` instead of array index guarantees inserting
 * new biomes in future updates NEVER scrambles seeds of existing biomes.
 */
export function hashBiomeSeed(worldSeed: number, biomeId: string, salt = 0): number {
  const s1 = hashString32(biomeId, worldSeed ^ Math.imul(salt | 0, 0x9e3779b1));
  return mix32(s1 ^ Math.imul(worldSeed | 0, 0x85ebca6b));
}

/** Decorator seed derived purely from (worldSeed, biomeId, decoratorId, cellX, cellZ). */
export function hashDecoratorSeed(
  worldSeed: number,
  biomeId: string,
  decoratorId: string,
  cellX: number,
  cellZ: number,
): number {
  let h = hashBiomeSeed(worldSeed, biomeId, 0x51f1);
  h = mix32(h ^ hashString32(decoratorId, h));
  h = mix32(h ^ Math.imul(cellX | 0, 374761393));
  h = mix32(h ^ Math.imul(cellZ | 0, 668265263));
  return h >>> 0;
}

export function mix32(x: number): number {
  let n = x >>> 0;
  n ^= n >>> 16;
  n = Math.imul(n, 0x7feb352d) >>> 0;
  n ^= n >>> 15;
  n = Math.imul(n, 0x846ca68b) >>> 0;
  n ^= n >>> 16;
  return n >>> 0;
}

export function hash01(x: number, y: number, seed: number): number {
  return mix32(Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) / 4294967295;
}

export function hash3D01(x: number, y: number, z: number, seed: number): number {
  return (
    mix32(
      Math.imul(x | 0, 374761393) +
        Math.imul(y | 0, 668265263) +
        Math.imul(z | 0, 2147483647) +
        Math.imul(seed | 0, 1442695041),
    ) / 4294967295
  );
}

// 12 isotropic 2D gradient directions (normalized unit circle)
const GRAD2: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0.8660254, 0.5],
  [0.5, 0.8660254],
  [0, 1],
  [-0.5, 0.8660254],
  [-0.8660254, 0.5],
  [-1, 0],
  [-0.8660254, -0.5],
  [-0.5, -0.8660254],
  [0, -1],
  [0.5, -0.8660254],
  [0.8660254, -0.5],
];

// 12 isotropic 3D cube-edge gradient directions
const GRAD3: ReadonlyArray<readonly [number, number, number]> = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
];

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const F3 = 1 / 3;
const G3 = 1 / 6;

function gradHash2(ix: number, iy: number, seed: number): number {
  return mix32(Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) % GRAD2.length;
}

function gradHash3(ix: number, iy: number, iz: number, seed: number): number {
  return (
    mix32(
      Math.imul(ix | 0, 0x27d4eb2d) ^
        Math.imul(iy | 0, 0x165667b1) ^
        Math.imul(iz | 0, 0x85ebca6b) ^
        Math.imul(seed | 0, 0x9e3779b1),
    ) % GRAD3.length
  );
}

/**
 * OpenSimplex2-style isotropic 2D simplex gradient noise returning values in [-1, 1].
 * Free of axis-aligned square artifacts typical of value noise.
 */
export function simplex2D(x: number, y: number, seed: number): number {
  const s = (x + y) * F2;
  const i = Math.floor(x + s);
  const j = Math.floor(y + s);
  const t = (i + j) * G2;
  const x0 = x - (i - t);
  const y0 = y - (j - t);
  const i1 = x0 > y0 ? 1 : 0;
  const j1 = x0 > y0 ? 0 : 1;
  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2;
  const y2 = y0 - 1 + 2 * G2;

  let n = 0;
  let t0 = 0.5 - x0 * x0 - y0 * y0;
  if (t0 > 0) {
    t0 *= t0;
    const g = GRAD2[gradHash2(i, j, seed)];
    n += t0 * t0 * (g[0] * x0 + g[1] * y0);
  }
  let t1 = 0.5 - x1 * x1 - y1 * y1;
  if (t1 > 0) {
    t1 *= t1;
    const g = GRAD2[gradHash2(i + i1, j + j1, seed)];
    n += t1 * t1 * (g[0] * x1 + g[1] * y1);
  }
  let t2 = 0.5 - x2 * x2 - y2 * y2;
  if (t2 > 0) {
    t2 *= t2;
    const g = GRAD2[gradHash2(i + 1, j + 1, seed)];
    n += t2 * t2 * (g[0] * x2 + g[1] * y2);
  }
  return Math.max(-1, Math.min(1, 70 * n));
}

/**
 * OpenSimplex2-style isotropic 3D simplex gradient noise returning values in [-1, 1].
 */
export function simplex3D(x: number, y: number, z: number, seed: number): number {
  const s = (x + y + z) * F3;
  const i = Math.floor(x + s);
  const j = Math.floor(y + s);
  const k = Math.floor(z + s);
  const t = (i + j + k) * G3;
  const x0 = x - (i - t);
  const y0 = y - (j - t);
  const z0 = z - (k - t);

  let i1 = 0, j1 = 0, k1 = 0, i2 = 0, j2 = 0, k2 = 0;
  if (x0 >= y0) {
    if (y0 >= z0) { i1 = 1; i2 = 1; j2 = 1; }
    else if (x0 >= z0) { i1 = 1; i2 = 1; k2 = 1; }
    else { k1 = 1; i2 = 1; k2 = 1; }
  } else {
    if (y0 < z0) { k1 = 1; j2 = 1; k2 = 1; }
    else if (x0 < z0) { j1 = 1; j2 = 1; k2 = 1; }
    else { j1 = 1; i2 = 1; j2 = 1; }
  }

  const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
  const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
  const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;

  let n = 0;
  let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
  if (t0 > 0) {
    t0 *= t0;
    const g = GRAD3[gradHash3(i, j, k, seed)];
    n += t0 * t0 * (g[0] * x0 + g[1] * y0 + g[2] * z0);
  }
  let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
  if (t1 > 0) {
    t1 *= t1;
    const g = GRAD3[gradHash3(i + i1, j + j1, k + k1, seed)];
    n += t1 * t1 * (g[0] * x1 + g[1] * y1 + g[2] * z1);
  }
  let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
  if (t2 > 0) {
    t2 *= t2;
    const g = GRAD3[gradHash3(i + i2, j + j2, k + k2, seed)];
    n += t2 * t2 * (g[0] * x2 + g[1] * y2 + g[2] * z2);
  }
  let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
  if (t3 > 0) {
    t3 *= t3;
    const g = GRAD3[gradHash3(i + 1, j + 1, k + 1, seed)];
    n += t3 * t3 * (g[0] * x3 + g[1] * y3 + g[2] * z3);
  }
  return Math.max(-1, Math.min(1, 32 * n));
}

/** Fractal Brownian Motion (2D), returning roughly [-1, 1]. */
export function fbm2D(
  x: number,
  z: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.04,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += simplex2D(x * freq, z * freq, seed + i * 1013) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Fractal Brownian Motion (3D), returning roughly [-1, 1]. */
export function fbm3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  octaves = 3,
  lacunarity = 2.05,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += simplex3D(x * freq, y * freq, z * freq, seed + i * 1361) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Ridged Multifractal Noise (2D) returning [0, 1].
 * Forms long continuous sharp spine lines and valleys instead of polka-dot domes.
 */
export function ridgedMultifractal2D(
  x: number,
  z: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.1,
  gain = 0.52,
  sharpness = 2.0,
): number {
  let sum = 0;
  let weight = 1;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = simplex2D(x * freq, z * freq, seed + i * 1747);
    let signal = Math.max(0, 1 - Math.abs(n));
    signal = Math.pow(signal, sharpness) * weight;
    weight = Math.max(0, Math.min(1, signal * 1.9));
    sum += signal * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? Math.max(0, Math.min(1, sum / norm)) : 0;
}

/** Billow Noise (2D) returning [0, 1] for rounded foothills, boulders & weathered domes. */
export function billow2D(
  x: number,
  z: number,
  seed: number,
  octaves = 3,
  lacunarity = 2.02,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += Math.abs(simplex2D(x * freq, z * freq, seed + i * 1559)) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? Math.max(0, Math.min(1, sum / norm)) : 0;
}

/** 2D Domain Warping offsetting coordinates with low-frequency fBM vectors. */
export function warp2D(
  x: number,
  z: number,
  seed: number,
  freq: number,
  amp: number,
  octaves = 2,
): [number, number] {
  const dx = fbm2D(x * freq + 17.3, z * freq - 9.1, seed + 313, octaves) * amp;
  const dz = fbm2D(x * freq - 21.7, z * freq + 14.9, seed + 727, octaves) * amp;
  return [x + dx, z + dz];
}

/** 3D Domain Warping for overhangs, warped geological strata, and sinuous cave tunnels. */
export function warp3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  freq: number,
  amp: number,
): [number, number, number] {
  const dx = simplex3D(x * freq + 13.1, y * freq - 7.3, z * freq + 5.9, seed + 409) * amp;
  const dy = simplex3D(x * freq - 9.7, y * freq + 19.3, z * freq - 11.1, seed + 613) * amp;
  const dz = simplex3D(x * freq + 23.5, y * freq + 3.7, z * freq - 17.9, seed + 887) * amp;
  return [x + dx, y + dy, z + dz];
}

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Monotonic Cubic Hermite Spline (Fritsch-Carlson) evaluator.
 * Produces smooth, overshoot-free non-linear elevation responses:
 * vast flat plains/ocean floors separated by sudden steep escarpments and tall alpine ranges.
 */
export function evalMonotonicSpline(points: ReadonlyArray<SplinePoint>, x: number): number {
  const n = points.length;
  if (n === 0) return 0;
  if (n === 1 || x <= points[0].x) return points[0].y;
  if (x >= points[n - 1].x) return points[n - 1].y;

  // Locate segment
  let i = 0;
  while (i < n - 2 && x > points[i + 1].x) i++;

  const secant = (k: number): number => {
    const dx = Math.max(1e-6, points[k + 1].x - points[k].x);
    return (points[k + 1].y - points[k].y) / dx;
  };

  const tangent = (k: number): number => {
    if (k === 0) return secant(0);
    if (k === n - 1) return secant(n - 2);
    const d0 = secant(k - 1);
    const d1 = secant(k);
    if (d0 * d1 <= 0) return 0;
    return (d0 + d1) * 0.5;
  };

  const p0 = points[i];
  const p1 = points[i + 1];
  const h = Math.max(1e-6, p1.x - p0.x);
  const d = (p1.y - p0.y) / h;
  let m0 = tangent(i);
  let m1 = tangent(i + 1);

  if (Math.abs(d) < 1e-9) {
    m0 = 0;
    m1 = 0;
  } else {
    const a = m0 / d;
    const b = m1 / d;
    const s = a * a + b * b;
    if (s > 9) {
      const tScale = 3 / Math.sqrt(s);
      m0 = tScale * a * d;
      m1 = tScale * b * d;
    }
  }

  const t = (x - p0.x) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * p0.y +
    (t3 - 2 * t2 + t) * h * m0 +
    (-2 * t3 + 3 * t2) * p1.y +
    (t3 - t2) * h * m1
  );
}
