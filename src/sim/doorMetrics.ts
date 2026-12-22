/**
 * Pure Door Texture & Vault Blast Door Geometry Metrics
 *
 * Ensures crisp 32px/m voxel density across explicit 1×2, 1×3, and 1×4 door textures
 * and mathematically non-clipping vault blast door rings, bolts, and valve handles.
 */

export type DoorHeightClass = 2 | 3 | 4;

export interface DoorTextureMetrics {
  heightBlocks: DoorHeightClass;
  widthBlocks: number;
  texW: number;
  texH: number;
  variant: string;
}

export interface VaultDoorGeometryMetrics {
  centerX: number;
  centerY: number;
  plateW: number;
  plateH: number;
  plateDepth: number;
  plateZ: number;
  discRadius: number;
  discDepth: number;
  discZ: number;
  ringRadius: number;
  ringTube: number;
  ringZ: number;
  boltRadius: number;
  boltSize: number;
  boltDepth: number;
  boltZ: number;
  wheelRadius: number;
  wheelTube: number;
  spokeLen: number;
  spokeThick: number;
  spindleRadius: number;
  spindleLen: number;
  spindleZ: number;
  wheelZ: number;
  hubSize: number;
  hubDepth: number;
  hubZ: number;
  maxOuterX: number;
  minOuterX: number;
}

const VOXEL_SIZE_M = 0.5;
const PX_PER_METER = 32;

/**
 * Returns exact aspect-locked texture dimensions for 1×2, 1×3, and 1×4 doors
 * (and wider twin vault leaves) at 32px/m voxel density.
 */
export function getDoorTextureMetrics(leafW: number, heightM: number): DoorTextureMetrics {
  const heightBlocks = Math.max(2, Math.min(4, Math.round(heightM / VOXEL_SIZE_M))) as DoorHeightClass;
  const widthBlocks = Math.max(1, Math.round(leafW / VOXEL_SIZE_M));
  const texW = Math.max(16, Math.round(leafW * PX_PER_METER));
  const texH = heightBlocks * 16; // 1×2 -> 32px, 1×3 -> 48px, 1×4 -> 64px
  return {
    heightBlocks,
    widthBlocks,
    texW,
    texH,
    variant: `${widthBlocks}x${heightBlocks}`,
  };
}

/**
 * Computes strictly bounded, non-clipping 3D layer offsets and compact valve wheel
 * dimensions for a heavy circular vault blast door leaf on BOTH front and back faces.
 */
export function computeVaultDoorGeometryMetrics(
  leafW: number,
  heightM: number,
  thick = 0.14,
): VaultDoorGeometryMetrics {
  const halfThick = thick * 0.5;
  const centerX = leafW * 0.5;
  const centerY = Math.min(heightM * 0.5, 1.02);

  const plateW = Math.max(0.24, leafW - 0.08);
  const plateH = Math.max(0.32, heightM - 0.1);
  const plateDepth = 0.016;
  const plateZ = halfThick + plateDepth * 0.5;

  // Keep the circular vault disc strictly inside the leaf bounds with clear jamb & seam margin
  const discRadius = Math.max(0.11, Math.min(leafW * 0.36, heightM * 0.22));
  const discDepth = 0.018;
  const discZ = halfThick + plateDepth + discDepth * 0.5;

  const ringTube = Math.min(0.018, discRadius * 0.085);
  const ringRadius = discRadius - ringTube * 0.5;
  const ringZ = halfThick + plateDepth + discDepth + 0.002;

  const boltRadius = discRadius * 0.78;
  const boltSize = Math.max(0.024, Math.min(0.04, discRadius * 0.15));
  const boltDepth = 0.016;
  const boltZ = halfThick + plateDepth + discDepth + boltDepth * 0.5;

  // Compact realistic valve handwheel (diameter ~15–21cm) instead of oversized clipping ring
  const wheelRadius = Math.max(0.06, Math.min(0.105, leafW * 0.15, discRadius * 0.48));
  const wheelTube = Math.max(0.009, wheelRadius * 0.135);
  const spokeLen = wheelRadius * 1.88;
  const spokeThick = Math.max(0.012, wheelTube * 1.05);

  const spindleLen = 0.036;
  const spindleRadius = Math.max(0.014, wheelTube * 1.2);
  const spindleZ = halfThick + plateDepth + discDepth + spindleLen * 0.5;
  const wheelZ = halfThick + plateDepth + discDepth + spindleLen + wheelTube * 0.4;

  const hubSize = Math.max(0.034, wheelRadius * 0.42);
  const hubDepth = wheelTube * 2.2;
  const hubZ = wheelZ + wheelTube * 0.3;

  const outerHalfR = Math.max(discRadius, ringRadius + ringTube);
  return {
    centerX,
    centerY,
    plateW,
    plateH,
    plateDepth,
    plateZ,
    discRadius,
    discDepth,
    discZ,
    ringRadius,
    ringTube,
    ringZ,
    boltRadius,
    boltSize,
    boltDepth,
    boltZ,
    wheelRadius,
    wheelTube,
    spokeLen,
    spokeThick,
    spindleRadius,
    spindleLen,
    spindleZ,
    wheelZ,
    hubSize,
    hubDepth,
    hubZ,
    minOuterX: centerX - outerHalfR,
    maxOuterX: centerX + outerHalfR,
  };
}
