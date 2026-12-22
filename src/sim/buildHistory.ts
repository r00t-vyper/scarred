/**
 * Pure 10-step Building Undo / Redo History Stack
 *
 * Groups single placements and radial-tool shapes (wall, floor, column, line, hollow box, etc.)
 * into atomic edit batches so Ctrl+Z restores the entire operation cleanly.
 * Computes exact Survival material deltas (refunds placed blocks, re-consumes on redo).
 */

export const MAX_BUILD_HISTORY = 10;

export interface BlockEditEntry {
  vx: number;
  vy: number;
  vz: number;
  prevBlockId: number;
  nextBlockId: number;
}

export interface BuildEditBatch {
  label: string;
  entries: BlockEditEntry[];
  /** Optional item code consumed by this edit (for Survival refund/re-consume). */
  materialBlockId?: number;
}

export interface BuildHistoryState {
  undoStack: BuildEditBatch[];
  redoStack: BuildEditBatch[];
}

export function createBuildHistoryState(): BuildHistoryState {
  return { undoStack: [], redoStack: [] };
}

export function recordBuildBatch(
  state: BuildHistoryState,
  entries: BlockEditEntry[],
  label = 'Build Edit',
  materialBlockId?: number,
): boolean {
  const filtered = entries.filter((e) => e.prevBlockId !== e.nextBlockId);
  if (filtered.length === 0) return false;

  // Deduplicate identical voxel coordinates inside one batch (keep earliest prev -> latest next)
  const byKey = new Map<string, BlockEditEntry>();
  for (const e of filtered) {
    const k = `${e.vx},${e.vy},${e.vz}`;
    const existing = byKey.get(k);
    if (existing) {
      existing.nextBlockId = e.nextBlockId;
    } else {
      byKey.set(k, { ...e });
    }
  }
  const deduped = Array.from(byKey.values()).filter((e) => e.prevBlockId !== e.nextBlockId);
  if (deduped.length === 0) return false;

  state.undoStack.push({ label, entries: deduped, materialBlockId });
  if (state.undoStack.length > MAX_BUILD_HISTORY) {
    state.undoStack.splice(0, state.undoStack.length - MAX_BUILD_HISTORY);
  }
  state.redoStack.length = 0;
  return true;
}

export interface UndoRedoResult {
  batch: BuildEditBatch;
  /** Blocks to write right now (vx, vy, vz -> blockId). */
  writes: Array<{ vx: number; vy: number; vz: number; blockId: number }>;
  /** Net blocks to refund (positive) or consume (negative) per blockId in Survival. */
  materialDeltas: Map<number, number>;
}

/**
 * Pops the latest batch from undoStack and pushes it onto redoStack.
 * In Survival, placed blocks (prev===0, next!==0) refund +1 of nextBlockId;
 * removed blocks (prev!==0, next===0) re-place prevBlockId (-1 delta).
 */
export function popUndoBatch(state: BuildHistoryState): UndoRedoResult | null {
  const batch = state.undoStack.pop();
  if (!batch) return null;
  state.redoStack.push(batch);
  if (state.redoStack.length > MAX_BUILD_HISTORY) {
    state.redoStack.splice(0, state.redoStack.length - MAX_BUILD_HISTORY);
  }

  const writes: UndoRedoResult['writes'] = [];
  const materialDeltas = new Map<number, number>();
  for (let i = batch.entries.length - 1; i >= 0; i--) {
    const e = batch.entries[i];
    writes.push({ vx: e.vx, vy: e.vy, vz: e.vz, blockId: e.prevBlockId });
    if (e.nextBlockId !== 0 && e.prevBlockId === 0) {
      const id = batch.materialBlockId ?? e.nextBlockId;
      materialDeltas.set(id, (materialDeltas.get(id) ?? 0) + 1);
    } else if (e.prevBlockId !== 0 && e.nextBlockId === 0) {
      materialDeltas.set(e.prevBlockId, (materialDeltas.get(e.prevBlockId) ?? 0) - 1);
    }
  }
  return { batch, writes, materialDeltas };
}

/**
 * Pops the latest batch from redoStack and pushes it back onto undoStack.
 */
export function popRedoBatch(state: BuildHistoryState): UndoRedoResult | null {
  const batch = state.redoStack.pop();
  if (!batch) return null;
  state.undoStack.push(batch);
  if (state.undoStack.length > MAX_BUILD_HISTORY) {
    state.undoStack.splice(0, state.undoStack.length - MAX_BUILD_HISTORY);
  }

  const writes: UndoRedoResult['writes'] = [];
  const materialDeltas = new Map<number, number>();
  for (let i = 0; i < batch.entries.length; i++) {
    const e = batch.entries[i];
    writes.push({ vx: e.vx, vy: e.vy, vz: e.vz, blockId: e.nextBlockId });
    if (e.nextBlockId !== 0 && e.prevBlockId === 0) {
      const id = batch.materialBlockId ?? e.nextBlockId;
      materialDeltas.set(id, (materialDeltas.get(id) ?? 0) - 1);
    } else if (e.prevBlockId !== 0 && e.nextBlockId === 0) {
      materialDeltas.set(e.prevBlockId, (materialDeltas.get(e.prevBlockId) ?? 0) + 1);
    }
  }
  return { batch, writes, materialDeltas };
}

export function clearBuildHistory(state: BuildHistoryState): void {
  state.undoStack.length = 0;
  state.redoStack.length = 0;
}

/** Checks if two players should block friendly fire (ONLY true when BOTH share a real joined team). */
export function areSameJoinedTeam(
  teamA: string | null | undefined,
  teamB: string | null | undefined,
): boolean {
  const norm = (t: string | null | undefined) => {
    if (!t) return '';
    const v = t.trim().toLowerCase();
    if (!v || v === 'none' || v === 'solo' || v === 'unassigned') return '';
    return v;
  };
  const a = norm(teamA);
  const b = norm(teamB);
  return a.length > 0 && a === b;
}
