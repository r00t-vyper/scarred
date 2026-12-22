import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBedSupportedByBlock,
  isRespawnBedValid,
  resolveRespawnDecision,
  type BedRespawnPoint,
} from './respawn';

const SPAWN = { x: 10, y: 12, z: 20, yaw: 0.5 };
const BED: BedRespawnPoint = {
  bedId: 'bed_cabin_1',
  label: 'Quilted Twin Bed',
  x: 42,
  y: 16,
  z: -18,
  yaw: 1.2,
};

test('isRespawnBedValid returns true only while matching bed or bedroll exists', () => {
  assert.equal(isRespawnBedValid(null, []), false);
  assert.equal(
    isRespawnBedValid(BED, [{ id: 'bed_cabin_1', kind: 'bed', x: 42, y: 16, z: -18 }]),
    true,
  );
  assert.equal(
    isRespawnBedValid(BED, [{ id: 'bed_cabin_1', kind: 'bedroll', x: 42, y: 16, z: -18 }]),
    true,
  );
  assert.equal(
    isRespawnBedValid(BED, [{ id: 'bed_cabin_1', kind: 'crate', x: 42, y: 16, z: -18 }]),
    false,
  );
  assert.equal(
    isRespawnBedValid(BED, [{ id: 'other_bed', kind: 'bed', x: 0, y: 0, z: 0 }]),
    false,
  );
});

test('single-player with valid bed shows Respawn and spawns at bed without parachute', () => {
  const res = resolveRespawnDecision({
    bed: BED,
    containers: [{ id: BED.bedId, kind: 'bed', x: BED.x, y: BED.y, z: BED.z }],
    isMultiplayer: false,
    worldSpawn: SPAWN,
  });
  assert.equal(res.usedBed, true);
  assert.equal(res.parachute, false);
  assert.equal(res.buttonLabel, 'Respawn');
  assert.equal(res.x, BED.x);
  assert.equal(res.z, BED.z);
  assert.ok(res.y >= BED.y);
});

test('single-player with destroyed or missing bed falls back to crash clearing', () => {
  const destroyed = resolveRespawnDecision({
    bed: BED,
    containers: [],
    isMultiplayer: false,
    worldSpawn: SPAWN,
  });
  assert.equal(destroyed.usedBed, false);
  assert.equal(destroyed.clearedDestroyedBed, true);
  assert.equal(destroyed.parachute, false);
  assert.equal(destroyed.buttonLabel, 'Wake At Crash Clearing');
  assert.equal(destroyed.x, SPAWN.x);
  assert.match(destroyed.banner, /destroyed/i);

  const none = resolveRespawnDecision({
    bed: null,
    containers: [],
    isMultiplayer: false,
    worldSpawn: SPAWN,
  });
  assert.equal(none.usedBed, false);
  assert.equal(none.clearedDestroyedBed, false);
  assert.equal(none.buttonLabel, 'Wake At Crash Clearing');
});

test('multiplayer with valid bed shows Respawn and skips parachute', () => {
  const res = resolveRespawnDecision({
    bed: BED,
    containers: [{ id: BED.bedId, kind: 'bedroll', x: BED.x, y: BED.y, z: BED.z }],
    isMultiplayer: true,
    worldSpawn: SPAWN,
  });
  assert.equal(res.usedBed, true);
  assert.equal(res.parachute, false);
  assert.equal(res.buttonLabel, 'Respawn');
  assert.equal(res.x, BED.x);
});

test('multiplayer without bed or with destroyed bed parachutes again', () => {
  const noBed = resolveRespawnDecision({
    bed: null,
    containers: [],
    isMultiplayer: true,
    worldSpawn: SPAWN,
  });
  assert.equal(noBed.usedBed, false);
  assert.equal(noBed.parachute, true);
  assert.equal(noBed.buttonLabel, 'Parachute Drop');
  assert.ok(noBed.y > SPAWN.y + 30);

  const brokenBed = resolveRespawnDecision({
    bed: BED,
    containers: [],
    isMultiplayer: true,
    worldSpawn: SPAWN,
  });
  assert.equal(brokenBed.usedBed, false);
  assert.equal(brokenBed.clearedDestroyedBed, true);
  assert.equal(brokenBed.parachute, true);
  assert.match(brokenBed.banner, /destroyed/i);
});

test('isBedSupportedByBlock detects supporting voxel directly under bed', () => {
  const voxelSize = 0.5;
  const bed: BedRespawnPoint = {
    bedId: 'b1',
    label: 'Camp Bedroll',
    x: 2.25,
    y: 2.5,
    z: 3.25,
    yaw: 0,
  };
  assert.equal(isBedSupportedByBlock(bed, 4, 4, 6, voxelSize), true);
  assert.equal(isBedSupportedByBlock(bed, 4, 1, 6, voxelSize), false);
  assert.equal(isBedSupportedByBlock(bed, 12, 4, 6, voxelSize), false);
});
