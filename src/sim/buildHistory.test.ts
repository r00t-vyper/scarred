import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areSameJoinedTeam,
  clearBuildHistory,
  createBuildHistoryState,
  MAX_BUILD_HISTORY,
  popRedoBatch,
  popUndoBatch,
  recordBuildBatch,
} from './buildHistory';

test('buildHistory caps undo stack at 10 atomic batches and supports full undo/redo', () => {
  const h = createBuildHistoryState();
  for (let i = 0; i < 14; i++) {
    const ok = recordBuildBatch(
      h,
      [
        { vx: i, vy: 10, vz: 0, prevBlockId: 0, nextBlockId: 5 },
        { vx: i, vy: 11, vz: 0, prevBlockId: 0, nextBlockId: 5 },
      ],
      `Wall ${i}`,
      5,
    );
    assert.equal(ok, true);
  }
  assert.equal(h.undoStack.length, MAX_BUILD_HISTORY);
  assert.equal(h.redoStack.length, 0);

  const u1 = popUndoBatch(h);
  assert.ok(u1);
  assert.equal(u1.batch.label, 'Wall 13');
  assert.equal(u1.writes.length, 2);
  assert.equal(u1.writes[0].blockId, 0);
  assert.equal(u1.materialDeltas.get(5), 2, 'undoing 2 placed blocks refunds +2');

  const r1 = popRedoBatch(h);
  assert.ok(r1);
  assert.equal(r1.batch.label, 'Wall 13');
  assert.equal(r1.writes[0].blockId, 5);
  assert.equal(r1.materialDeltas.get(5), -2, 'redoing 2 placed blocks consumes -2');

  // New edit clears redo stack
  popUndoBatch(h);
  assert.equal(h.redoStack.length, 1);
  recordBuildBatch(h, [{ vx: 99, vy: 10, vz: 0, prevBlockId: 0, nextBlockId: 7 }], 'Floor', 7);
  assert.equal(h.redoStack.length, 0);

  clearBuildHistory(h);
  assert.equal(h.undoStack.length, 0);
  assert.equal(h.redoStack.length, 0);
});

test('buildHistory deduplicates repeated edits to same voxel and ignores no-ops', () => {
  const h = createBuildHistoryState();
  assert.equal(recordBuildBatch(h, [{ vx: 1, vy: 2, vz: 3, prevBlockId: 4, nextBlockId: 4 }]), false);
  assert.equal(
    recordBuildBatch(h, [
      { vx: 1, vy: 2, vz: 3, prevBlockId: 0, nextBlockId: 4 },
      { vx: 1, vy: 2, vz: 3, prevBlockId: 4, nextBlockId: 9 },
    ]),
    true,
  );
  assert.equal(h.undoStack[0].entries.length, 1);
  assert.equal(h.undoStack[0].entries[0].prevBlockId, 0);
  assert.equal(h.undoStack[0].entries[0].nextBlockId, 9);
});

test('areSameJoinedTeam allows PvP before joining a team and blocks same-team friendly fire', () => {
  assert.equal(areSameJoinedTeam(null, null), false);
  assert.equal(areSameJoinedTeam(undefined, 'alpha'), false);
  assert.equal(areSameJoinedTeam('none', 'none'), false);
  assert.equal(areSameJoinedTeam('solo', 'solo'), false);
  assert.equal(areSameJoinedTeam('', ''), false);
  assert.equal(areSameJoinedTeam('alpha', 'bravo'), false);
  assert.equal(areSameJoinedTeam('alpha', 'alpha'), true);
  assert.equal(areSameJoinedTeam('Alpha', ' alpha '), true);
});
