/**
 * Voxel building shape calculators for responsive Minecraft-style placement:
 *   - 3D Bresenham line (straight axis-aligned, 2D diagonal, or 3D ramp/slope)
 *   - Smart rectangular wall / floor slab spanning start -> end
 */

export type VoxelCoord = [number, number, number];
export type BuildDragMode = 'none' | 'wall' | 'line' | 'floor';

export const MAX_BUILD_DRAG_BLOCKS = 128;

/**
 * Strictly flat horizontal floor/ceiling slab locked to `start[1]` (never tilts into a wall!).
 */
export function computeVoxelFloor(
  start: VoxelCoord,
  end: VoxelCoord,
  maxBlocks = MAX_BUILD_DRAG_BLOCKS,
): VoxelCoord[] {
  const x1 = Math.trunc(start[0]);
  const y1 = Math.trunc(start[1]);
  const z1 = Math.trunc(start[2]);
  const x2 = Math.trunc(end[0]);
  const z2 = Math.trunc(end[2]);
  const dx = Math.abs(x2 - x1);
  const dz = Math.abs(z2 - z1);
  const sx = x2 >= x1 ? 1 : -1;
  const sz = z2 >= z1 ? 1 : -1;
  const out: VoxelCoord[] = [];
  for (let ix = 0; ix <= dx && out.length < maxBlocks; ix++) {
    for (let iz = 0; iz <= dz && out.length < maxBlocks; iz++) {
      out.push([x1 + ix * sx, y1, z1 + iz * sz]);
    }
  }
  return out;
}

/**
 * Exact 3D Bresenham voxel line from `start` to `end` (inclusive).
 * Produces clean, gap-free straight, 45° diagonal, or arbitrary 3D sloped lines.
 */
export function computeVoxelLine(
  start: VoxelCoord,
  end: VoxelCoord,
  maxBlocks = MAX_BUILD_DRAG_BLOCKS,
): VoxelCoord[] {
  let x1 = Math.trunc(start[0]);
  let y1 = Math.trunc(start[1]);
  let z1 = Math.trunc(start[2]);
  const x2 = Math.trunc(end[0]);
  const y2 = Math.trunc(end[1]);
  const z2 = Math.trunc(end[2]);

  const out: VoxelCoord[] = [[x1, y1, z1]];
  if (x1 === x2 && y1 === y2 && z1 === z2) return out;

  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  const dz = Math.abs(z2 - z1);
  const xs = x2 > x1 ? 1 : -1;
  const ys = y2 > y1 ? 1 : -1;
  const zs = z2 > z1 ? 1 : -1;

  if (dx >= dy && dx >= dz) {
    let p1 = 2 * dy - dx;
    let p2 = 2 * dz - dx;
    while (x1 !== x2 && out.length < maxBlocks) {
      x1 += xs;
      if (p1 >= 0) {
        y1 += ys;
        p1 -= 2 * dx;
      }
      if (p2 >= 0) {
        z1 += zs;
        p2 -= 2 * dx;
      }
      p1 += 2 * dy;
      p2 += 2 * dz;
      out.push([x1, y1, z1]);
    }
  } else if (dy >= dx && dy >= dz) {
    let p1 = 2 * dx - dy;
    let p2 = 2 * dz - dy;
    while (y1 !== y2 && out.length < maxBlocks) {
      y1 += ys;
      if (p1 >= 0) {
        x1 += xs;
        p1 -= 2 * dy;
      }
      if (p2 >= 0) {
        z1 += zs;
        p2 -= 2 * dy;
      }
      p1 += 2 * dx;
      p2 += 2 * dz;
      out.push([x1, y1, z1]);
    }
  } else {
    let p1 = 2 * dy - dz;
    let p2 = 2 * dx - dz;
    while (z1 !== z2 && out.length < maxBlocks) {
      z1 += zs;
      if (p1 >= 0) {
        y1 += ys;
        p1 -= 2 * dz;
      }
      if (p2 >= 0) {
        x1 += xs;
        p2 -= 2 * dz;
      }
      p1 += 2 * dy;
      p2 += 2 * dx;
      out.push([x1, y1, z1]);
    }
  }

  return out;
}

/**
 * Smart rectangular wall or floor slab between `start` and `end`:
 * - When `minWallHeight > 1` (e.g. radial `wall_drag` mode), even a flat horizontal drag
 *   extrudes upward into a true wall panel of at least `minWallHeight` blocks tall.
 * - Otherwise if dragging purely horizontally (`y1 === y2`), builds a flat floor/roof slab.
 * - If dragging with vertical delta (`y1 !== y2`), builds a vertical wall spanning
 *   height (dy) × the horizontal span line.
 */
export function computeVoxelWall(
  start: VoxelCoord,
  end: VoxelCoord,
  faceNormal: VoxelCoord = [0, 1, 0],
  maxBlocks = MAX_BUILD_DRAG_BLOCKS,
  minWallHeight = 0,
): VoxelCoord[] {
  const x1 = Math.trunc(start[0]);
  const y1 = Math.trunc(start[1]);
  const z1 = Math.trunc(start[2]);
  const x2 = Math.trunc(end[0]);
  const y2 = Math.trunc(end[1]);
  const z2 = Math.trunc(end[2]);

  const dx = Math.abs(x2 - x1);
  let dy = Math.abs(y2 - y1);
  const dz = Math.abs(z2 - z1);
  const sx = x2 >= x1 ? 1 : -1;
  let sy = y2 >= y1 ? 1 : -1;
  const sz = z2 >= z1 ? 1 : -1;

  const out: VoxelCoord[] = [];

  if (dy === 0 && minWallHeight > 1) {
    dy = Math.min(8, Math.round(minWallHeight) - 1);
    sy = 1;
  } else if (dy === 0) {
    // Pure horizontal drag (Shift-drag fallback): floor / ceiling / platform slab (dx × dz)
    for (let ix = 0; ix <= dx && out.length < maxBlocks; ix++) {
      for (let iz = 0; iz <= dz && out.length < maxBlocks; iz++) {
        out.push([x1 + ix * sx, y1, z1 + iz * sz]);
      }
    }
    return out;
  }

  if (dx === 0 && dz === 0) {
    // Straight vertical column
    for (let iy = 0; iy <= dy && out.length < maxBlocks; iy++) {
      out.push([x1, y1 + iy * sy, z1]);
    }
    return out;
  }

  // Vertical wall along the horizontal line from (x1, z1) to (x2, z2) — handles both
  // straight axis-aligned walls and angled diagonal walls seamlessly!
  const baseLine = computeVoxelLine([x1, y1, z1], [x2, y1, z2], maxBlocks);
  // If user dragged slightly off-axis off a vertical wall face, keep straight along dominant axis
  let cols: VoxelCoord[] = baseLine;
  if (Math.abs(faceNormal[0]) > 0 && dx <= 1 && dz > 1) {
    cols = [];
    for (let iz = 0; iz <= dz; iz++) cols.push([x1, y1, z1 + iz * sz]);
  } else if (Math.abs(faceNormal[2]) > 0 && dz <= 1 && dx > 1) {
    cols = [];
    for (let ix = 0; ix <= dx; ix++) cols.push([x1 + ix * sx, y1, z1]);
  }

  for (let iy = 0; iy <= dy && out.length < maxBlocks; iy++) {
    for (let i = 0; i < cols.length && out.length < maxBlocks; i++) {
      out.push([cols[i][0], y1 + iy * sy, cols[i][2]]);
    }
  }
  return out;
}
