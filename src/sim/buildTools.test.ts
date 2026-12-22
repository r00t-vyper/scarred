import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeVoxelFloor, computeVoxelLine, computeVoxelWall } from './buildTools';
import { computeWandPreviewCoords } from './worldRules';
import { validateClientMessage } from './netProtocol';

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

  it('locks computeVoxelFloor to start Y even when end Y differs', () => {
    const floor = computeVoxelFloor([2, 7, 3], [4, 15, 6]);
    assert.equal(floor.length, 3 * 4);
    assert.ok(floor.every(([, y]) => y === 7));
  });

  it('extrudes flat wall_drag to minWallHeight when dragged across flat ground', () => {
    const wall = computeVoxelWall([0, 4, 0], [3, 4, 0], [0, 1, 0], 128, 3);
    assert.equal(wall.length, 4 * 3);
    assert.ok(wall.some(([, y]) => y === 4));
    assert.ok(wall.some(([, y]) => y === 6));
    assert.ok(wall.every(([, , z]) => z === 0));
  });

  it('computes full untruncated hollow_box, fill_box, and yaw-aligned ground walls', () => {
    const hollow3 = computeWandPreviewCoords('hollow_box', [0, 0, 0], [0, 1, 0], undefined, 128, 3);
    assert.equal(hollow3.length, 26); // 3x3x3 minus center voxel

    const hollow4 = computeWandPreviewCoords('hollow_box', [0, 0, 0], [0, 1, 0], undefined, 128, 4);
    assert.equal(hollow4.length, 82); // 5x4x5 minus 3x2x3 interior

    const fill3 = computeWandPreviewCoords('fill_box', [0, 0, 0], [0, 1, 0], undefined, 128, 3);
    assert.equal(fill3.length, 27);

    const fill4 = computeWandPreviewCoords('fill_box', [0, 0, 0], [0, 1, 0], undefined, 128, 4);
    assert.equal(fill4.length, 64);

    // Facing North/South (yaw = 0) -> wall spreads along X
    const wallNS = computeWandPreviewCoords('wall', [10, 5, 10], [0, 1, 0], undefined, 128, 3, 0);
    assert.equal(wallNS.length, 9);
    assert.ok(wallNS.every(([, , z]) => z === 10));
    assert.ok(wallNS.some(([x]) => x === 9) && wallNS.some(([x]) => x === 11));

    // Facing East/West (yaw = PI/2) -> wall spreads along Z
    const wallEW = computeWandPreviewCoords('wall', [10, 5, 10], [0, 1, 0], undefined, 128, 3, Math.PI / 2);
    assert.equal(wallEW.length, 9);
    assert.ok(wallEW.every(([x]) => x === 10));
    assert.ok(wallEW.some(([, , z]) => z === 9) && wallEW.some(([, , z]) => z === 11));
  });

  it('respects maxBlocks cap', () => {
    const longLine = computeVoxelLine([0, 0, 0], [100, 0, 0], 16);
    assert.equal(longLine.length, 16);
  });

  it('validates multiplayer car_alarm and town_event messages strictly', () => {
    const validAlarm = validateClientMessage(JSON.stringify({
      type: 'car_alarm',
      propId: 'truck_12',
      x: 10,
      y: 25,
      z: -4,
      remaining: 99,
    }));
    assert.ok(validAlarm && validAlarm.type === 'car_alarm');
    assert.equal(validAlarm.remaining, 30);

    assert.equal(
      validateClientMessage(JSON.stringify({ type: 'car_alarm', propId: 'bad id!!', x: 0, y: 0, z: 0, remaining: 10 })),
      null,
    );

    const validTown = validateClientMessage(JSON.stringify({
      type: 'town_event',
      townName: 'Redrock',
      status: 'victory',
      threatKind: 'mixed',
      repDelta: 90,
      scripDelta: 150,
    }));
    assert.ok(validTown && validTown.type === 'town_event');
    assert.equal(validTown.townName, 'Redrock');
    assert.equal(validTown.repDelta, 90);
    assert.equal(validTown.scripDelta, 150);

    assert.equal(
      validateClientMessage(JSON.stringify({ type: 'town_event', townName: '   ', status: 'started', threatKind: 'zombies' })),
      null,
    );
    assert.equal(
      validateClientMessage(JSON.stringify({ type: 'town_event', townName: 'Redrock', status: 'bogus', threatKind: 'zombies' })),
      null,
    );
  });
});
