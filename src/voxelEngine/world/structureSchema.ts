/**
 * Unified 8-entry dihedral symmetry LUT (Rot0/90/180/270 x FlipX)
 * transforming BOTH local piece coordinates AND directional block states
 * (stairs, doors, ladders, torches, logs, banners) without heap allocations.
 */

import {
  FaceDir,
  SymmetryIndex,
  WriteMode,
  type SparsePieceVoxels,
} from '../world-contract.ts';

/**
 * Face rotation LUT: FACE_ROT_LUT[sym * 6 + face] -> transformed FaceDir (0..5).
 * Order of FaceDir: 0=+X, 1=-X, 2=+Y, 3=-Y, 4=+Z, 5=-Z.
 */
export const FACE_ROT_LUT = new Uint8Array(8 * 6);

// Base 90-deg CW around +Y: (x, z) -> (z, -x) => +X->-Z, -X->+Z, +Z->+X, -Z->-X
function rotY90Face(f: number): number {
  switch (f) {
    case FaceDir.PosX: return FaceDir.NegZ;
    case FaceDir.NegZ: return FaceDir.NegX;
    case FaceDir.NegX: return FaceDir.PosZ;
    case FaceDir.PosZ: return FaceDir.PosX;
    default: return f;
  }
}

function flipXFace(f: number): number {
  if (f === FaceDir.PosX) return FaceDir.NegX;
  if (f === FaceDir.NegX) return FaceDir.PosX;
  return f;
}

for (let sym = 0; sym < 8; sym++) {
  const flip = (sym & 4) !== 0;
  const rot = sym & 3;
  for (let f = 0; f < 6; f++) {
    let nf = flip ? flipXFace(f) : f;
    for (let r = 0; r < rot; r++) nf = rotY90Face(nf);
    FACE_ROT_LUT[sym * 6 + f] = nf;
  }
}

/**
 * Inverse symmetry LUT: INV_SYM_LUT[sym] gives the exact symmetry index
 * that maps transformed coordinates & directional states back to identity.
 */
export const INV_SYM_LUT = new Uint8Array(8);
for (let sym = 0; sym < 8; sym++) {
  const flip = (sym & 4) !== 0;
  const rot = sym & 3;
  if (!flip) {
    INV_SYM_LUT[sym] = (4 - rot) & 3;
  } else {
    // FlipX * Rot_r is an involution (self-inverse).
    INV_SYM_LUT[sym] = sym;
  }
}

/** Opposite face LUT: OPPOSITE_FACE[face]. */
export const OPPOSITE_FACE = new Uint8Array([
  FaceDir.NegX,
  FaceDir.PosX,
  FaceDir.NegY,
  FaceDir.PosY,
  FaceDir.NegZ,
  FaceDir.PosZ,
]);

/** Face unit offset vectors. */
export const FACE_DX = new Int8Array([1, -1, 0, 0, 0, 0]);
export const FACE_DY = new Int8Array([0, 0, 1, -1, 0, 0]);
export const FACE_DZ = new Int8Array([0, 0, 0, 0, 1, -1]);

/**
 * Directional state encoding (4 bits, 0..15):
 *   bits 0..2: facing FaceDir (0..5)
 *   bit  3:    hinge/half flag (0 = left/bottom, 1 = right/top)
 * Flattened LUT: ROTATED_STATE_LUT[sym * 16 + state] -> rotated state.
 */
export const ROTATED_STATE_LUT = new Uint8Array(8 * 16);
for (let sym = 0; sym < 8; sym++) {
  const flip = (sym & 4) !== 0;
  for (let st = 0; st < 16; st++) {
    const face = st & 7;
    const flag = (st >>> 3) & 1;
    const nf = face < 6 ? FACE_ROT_LUT[sym * 6 + face]! : face;
    // Flipping X mirrors door hinges.
    const nFlag = flip ? (flag ^ 1) : flag;
    ROTATED_STATE_LUT[sym * 16 + st] = (nf & 7) | (nFlag << 3);
  }
}

/** Return rotated bounding box X/Z dimensions (Y is invariant under horizontal dihedral group). */
export function rotatedSizeX(sizeX: number, sizeZ: number, sym: number): number {
  return (sym & 1) === 1 ? sizeZ : sizeX;
}

export function rotatedSizeZ(sizeX: number, sizeZ: number, sym: number): number {
  return (sym & 1) === 1 ? sizeX : sizeZ;
}

/**
 * Transform local (lx, ly, lz) inside [0..sizeX-1, 0..sizeY-1, 0..sizeZ-1]
 * using symmetry `sym` into destination buffers `out[0..2]`.
 * Strictly zero allocations.
 */
export function transformLocalCoord(
  lx: number,
  ly: number,
  lz: number,
  sizeX: number,
  sizeZ: number,
  sym: number,
  out: Int32Array,
  outOffset: number,
): void {
  const flip = (sym & 4) !== 0;
  const rot = sym & 3;
  let x = flip ? (sizeX - 1 - lx) : lx;
  let z = lz;
  let nx = x;
  let nz = z;
  // Matches rotY90Face: +X -> -Z, +Z -> +X => (x, z) -> (z, sizeX - 1 - x)
  if (rot === 1) {
    nx = z;
    nz = sizeX - 1 - x;
  } else if (rot === 2) {
    nx = sizeX - 1 - x;
    nz = sizeZ - 1 - z;
  } else if (rot === 3) {
    nx = sizeZ - 1 - z;
    nz = x;
  }
  out[outOffset] = nx;
  out[outOffset + 1] = ly;
  out[outOffset + 2] = nz;
}

/** Convenience scalar transform helpers (zero allocation). */
export function transformLocalX(lx: number, lz: number, sizeX: number, sizeZ: number, sym: number): number {
  const x = (sym & 4) !== 0 ? (sizeX - 1 - lx) : lx;
  const rot = sym & 3;
  if (rot === 1) return lz;
  if (rot === 2) return sizeX - 1 - x;
  if (rot === 3) return sizeZ - 1 - lz;
  return x;
}

export function transformLocalZ(lx: number, lz: number, sizeX: number, sizeZ: number, sym: number): number {
  const x = (sym & 4) !== 0 ? (sizeX - 1 - lx) : lx;
  const rot = sym & 3;
  if (rot === 1) return sizeX - 1 - x;
  if (rot === 2) return sizeZ - 1 - lz;
  if (rot === 3) return x;
  return lz;
}

/**
 * Pack a single sparse piece voxel entry into 1 Uint32 word:
 *   x(6) | y(6)<<6 | z(6)<<12 | blockId(10)<<18 | writeMode(3)<<28 | hasState(1)<<31
 */
export function packPieceWord(
  x: number,
  y: number,
  z: number,
  blockId: number,
  writeMode: WriteMode,
  hasState: boolean,
): number {
  return (
    (x & 63) |
    ((y & 63) << 6) |
    ((z & 63) << 12) |
    ((blockId & 1023) << 18) |
    ((writeMode & 7) << 28) |
    ((hasState ? 1 : 0) << 31)
  ) >>> 0;
}

/**
 * Builder used strictly at template-compile time (startup), NOT inside worker hot loops.
 * Emits tightly packed flat Uint32Array + Uint8Array SparsePieceVoxels.
 */
export class SparsePieceBuilder {
  private readonly words: number[] = [];
  private readonly states: number[] = [];
  public readonly sizeX: number;
  public readonly sizeY: number;
  public readonly sizeZ: number;

  constructor(sizeX: number, sizeY: number, sizeZ: number) {
    this.sizeX = sizeX;
    this.sizeY = sizeY;
    this.sizeZ = sizeZ;
  }

  set(
    x: number,
    y: number,
    z: number,
    blockId: number,
    writeMode: WriteMode = WriteMode.ReplaceAll,
    state = 0,
  ): void {
    const ix = x | 0;
    const iy = y | 0;
    const iz = z | 0;
    if (ix < 0 || ix >= this.sizeX || iy < 0 || iy >= this.sizeY || iz < 0 || iz >= this.sizeZ) {
      return;
    }
    this.words.push(packPieceWord(ix, iy, iz, blockId, writeMode, state !== 0));
    this.states.push(state & 15);
  }

  fillBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    blockId: number,
    writeMode: WriteMode = WriteMode.ReplaceAll,
    state = 0,
  ): void {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          this.set(x, y, z, blockId, writeMode, state);
        }
      }
    }
  }

  hollowBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    wallBlock: number,
    interiorMode: WriteMode = WriteMode.CarveAir,
  ): void {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const isEdge = x === x0 || x === x1 || y === y0 || y === y1 || z === z0 || z === z1;
          if (isEdge) {
            this.set(x, y, z, wallBlock, WriteMode.ReplaceAll);
          } else {
            this.set(x, y, z, 0, interiorMode);
          }
        }
      }
    }
  }

  build(): SparsePieceVoxels {
    return {
      count: this.words.length,
      words: Uint32Array.from(this.words),
      states: Uint8Array.from(this.states),
    };
  }
}

/** Verify symmetry round-trip for a SymmetryIndex value. */
export function getInverseSymmetry(sym: SymmetryIndex): SymmetryIndex {
  return INV_SYM_LUT[sym] as SymmetryIndex;
}
