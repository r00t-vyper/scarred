/**
 * Pure bed respawn state & resolution helpers shared between
 * single-player, multiplayer server, and HUD/death modal UI.
 */

export interface BedRespawnPoint {
  bedId: string;
  label: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface BedLookupCandidate {
  id: string;
  kind: string;
  x: number;
  y: number;
  z: number;
}

export interface RespawnDecision {
  usedBed: boolean;
  clearedDestroyedBed: boolean;
  parachute: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  buttonLabel: string;
  banner: string;
}

export const MP_PARACHUTE_DROP_HEIGHT = 52;

/**
 * Returns true if the player's saved respawn bed still exists in the world
 * (as a `bed` or `bedroll` container) with valid finite coordinates.
 */
export function isRespawnBedValid(
  bed: BedRespawnPoint | null | undefined,
  containers: readonly BedLookupCandidate[],
): boolean {
  if (!bed || !bed.bedId) return false;
  if (
    !Number.isFinite(bed.x) ||
    !Number.isFinite(bed.y) ||
    !Number.isFinite(bed.z) ||
    !Number.isFinite(bed.yaw)
  ) {
    return false;
  }
  for (let i = 0; i < containers.length; i++) {
    const c = containers[i];
    if ((c.kind === 'bed' || c.kind === 'bedroll') && c.id === bed.bedId) {
      return true;
    }
  }
  return false;
}

/**
 * Determines whether a bed respawn point is invalidated by removing/breaking
 * a voxel block directly supporting it.
 */
export function isBedSupportedByBlock(
  bed: BedRespawnPoint | null | undefined,
  vx: number,
  vy: number,
  vz: number,
  voxelSize: number,
): boolean {
  if (!bed) return false;
  const bx = (vx + 0.5) * voxelSize;
  const topY = (vy + 1) * voxelSize;
  const bz = (vz + 0.5) * voxelSize;
  return (
    Math.abs(bed.x - bx) <= voxelSize * 1.15 &&
    Math.abs(bed.z - bz) <= voxelSize * 1.15 &&
    bed.y >= topY - 0.35 &&
    bed.y <= topY + 0.55
  );
}

/**
 * Resolves respawn coordinates, parachute usage, DeathModal button label,
 * and feedback banner for both Single-Player and Multiplayer.
 */
export function resolveRespawnDecision(opts: {
  bed: BedRespawnPoint | null | undefined;
  containers: readonly BedLookupCandidate[];
  isMultiplayer: boolean;
  worldSpawn: { x: number; y: number; z: number; yaw: number };
  parachuteDropHeight?: number;
  destroyedByFlag?: boolean;
}): RespawnDecision {
  const validBed = isRespawnBedValid(opts.bed, opts.containers);
  if (validBed && opts.bed) {
    return {
      usedBed: true,
      clearedDestroyedBed: false,
      parachute: false,
      x: opts.bed.x,
      y: opts.bed.y + 0.08,
      z: opts.bed.z,
      yaw: opts.bed.yaw,
      buttonLabel: 'Respawn',
      banner: `Respawned at ${opts.bed.label}`,
    };
  }

  const destroyed = Boolean(opts.bed) || Boolean(opts.destroyedByFlag);
  const dropH = opts.parachuteDropHeight ?? MP_PARACHUTE_DROP_HEIGHT;
  if (opts.isMultiplayer) {
    return {
      usedBed: false,
      clearedDestroyedBed: Boolean(opts.bed),
      parachute: true,
      x: opts.worldSpawn.x,
      y: opts.worldSpawn.y + dropH,
      z: opts.worldSpawn.z,
      yaw: opts.worldSpawn.yaw,
      buttonLabel: 'Parachute Drop',
      banner: destroyed
        ? 'Your bed was destroyed — parachuting back in!'
        : 'Parachuting back into the valley!',
    };
  }

  return {
    usedBed: false,
    clearedDestroyedBed: Boolean(opts.bed),
    parachute: false,
    x: opts.worldSpawn.x,
    y: opts.worldSpawn.y,
    z: opts.worldSpawn.z,
    yaw: opts.worldSpawn.yaw,
    buttonLabel: 'Wake At Crash Clearing',
    banner: destroyed
      ? 'Your bed was destroyed — woke at the Crash Clearing'
      : 'Woke at the Crash Clearing',
  };
}
