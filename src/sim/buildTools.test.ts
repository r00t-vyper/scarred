import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeVoxelLine, computeVoxelWall } from './buildTools';

describe('buildTools', () => {
  it('computes exact straight and 45-degree diagonal 3D lines', () => {
    const straightX = computeVoxelLine([0, 4, 2], [4, 4, 2]);
    assert.deepEqual(straightX, [
      [0, 4, 2],
      [1, 4, 2],
      [2, 4, 2],
      [3, 4, 2],
      [4, 4, 2],
    ]);

    const diagXZ = computeVoxelLine([1, 2, 1], [4, 2, 4]);
    assert.equal(diagXZ.length, 4);
    assert.deepEqual(diagXZ[0], [1, 2, 1]);
    assert.deepEqual(diagXZ[3], [4, 2, 4]);

    const ramp3D = computeVoxelLine([0, 0, 0], [3, 3, 3]);
    assert.equal(ramp3D.length, 4);
    assert.deepEqual(ramp3D, [
      [0, 0, 0],
      [1, 1, 1],
      [2, 2, 2],
      [3, 3, 3],
    ]);
  });

  it('computes flat floor slabs, straight vertical walls, and diagonal walls', () => {
    const slab = computeVoxelWall([0, 5, 0], [2, 5, 1]);
    assert.equal(slab.length, 6);
    assert.ok(slab.every(([, y]) => y === 5));

    const wall = computeVoxelWall([0, 0, 0], [3, 2, 0]);
    assert.equal(wall.length, 12);
    assert.ok(wall.every(([, , z]) => z === 0));

    const diagWall = computeVoxelWall([0, 0, 0], [3, 1, 3]);
    assert.equal(diagWall.length, 8);
    assert.ok(diagWall.some(([x, y, z]) => x === 2 && y === 1 && z === 2));

    const column = computeVoxelWall([2, 1, 2], [2, 4, 2]);
    assert.equal(column.length, 4);
  });

  it('respects maxBlocks cap', () => {
    const longLine = computeVoxelLine([0, 0, 0], [100, 0, 0], 16);
    assert.equal(longLine.length, 16);
  });
});
