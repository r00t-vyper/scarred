/**
 * Toggleable debug overlay controller + live telemetry HUD for the voxel LOD engine.
 * Supports all 6 visualization modes:
 *   0 = Standard, 1 = LOD Tier, 2 = Uniform Skip, 3 = Face-Bucket Culled,
 *   4 = Dirty / Uploading, 5 = Structure Bounds
 * Zero dependencies on React; mounts cleanly in any browser DOM.
 */

import { DebugMode, type TelemetrySnapshot } from '../world-contract.ts';

export const DEBUG_MODE_LABELS: readonly string[] = [
  'Standard',
  'LOD Tier',
  'Uniform Skip',
  'Face-Bucket Culled',
  'Dirty / Uploading',
  'Structure Bounds',
];

/** Rolling 120-frame percentile tracker (zero allocation on record). */
export class FrameTimeHistogram {
  private readonly samples = new Float32Array(120);
  private readonly sorted = new Float32Array(120);
  private cursor = 0;
  private filled = 0;

  record(ms: number): void {
    this.samples[this.cursor] = ms;
    this.cursor = (this.cursor + 1) % this.samples.length;
    if (this.filled < this.samples.length) this.filled++;
  }

  getPercentiles(): { fps: number; p50: number; p95: number; p99: number } {
    const n = this.filled;
    if (n === 0) return { fps: 0, p50: 0, p95: 0, p99: 0 };
    for (let i = 0; i < n; i++) this.sorted[i] = this.samples[i]!;
    // Simple insertion sort on <=120 floats (zero GC)
    for (let i = 1; i < n; i++) {
      const key = this.sorted[i]!;
      let j = i - 1;
      while (j >= 0 && this.sorted[j]! > key) {
        this.sorted[j + 1] = this.sorted[j]!;
        j--;
      }
      this.sorted[j + 1] = key;
    }
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.sorted[i]!;
    const avg = sum / n;
    return {
      fps: avg > 0.01 ? 1000 / avg : 0,
      p50: this.sorted[Math.min(n - 1, Math.floor(n * 0.5))]!,
      p95: this.sorted[Math.min(n - 1, Math.floor(n * 0.95))]!,
      p99: this.sorted[Math.min(n - 1, Math.floor(n * 0.99))]!,
    };
  }
}

export class DebugOverlayHUD {
  private root: HTMLDivElement | null = null;
  private body: HTMLPreElement | null = null;
  private visible = false;
  private mode: DebugMode = DebugMode.Standard;
  private readonly onModeChange: (mode: DebugMode) => void;
  private readonly onRunTests?: () => void;

  constructor(
    onModeChange: (mode: DebugMode) => void,
    onRunTests?: () => void,
  ) {
    this.onModeChange = onModeChange;
    this.onRunTests = onRunTests;
  }

  mount(parent: HTMLElement): void {
    if (this.root || typeof document === 'undefined') return;
    const div = document.createElement('div');
    div.className = 'fixed top-3 right-3 z-50 w-72 rounded border border-emerald-500/40 bg-zinc-950/90 p-2.5 font-mono text-[11px] text-emerald-100 shadow-xl backdrop-blur-sm';
    div.style.display = this.visible ? 'block' : 'none';

    const header = document.createElement('div');
    header.className = 'mb-1.5 flex items-center justify-between border-b border-emerald-500/25 pb-1 font-bold text-emerald-300';
    header.textContent = 'LOD ENGINE TELEMETRY';
    div.appendChild(header);

    const btnRow = document.createElement('div');
    btnRow.className = 'mb-2 grid grid-cols-2 gap-1';
    for (let m = 0; m < DEBUG_MODE_LABELS.length; m++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = DEBUG_MODE_LABELS[m]!;
      btn.className = 'rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-left text-[10px] hover:border-emerald-400';
      btn.addEventListener('click', () => {
        this.mode = m as DebugMode;
        this.onModeChange(this.mode);
      });
      btnRow.appendChild(btn);
    }
    div.appendChild(btnRow);

    const pre = document.createElement('pre');
    pre.className = 'whitespace-pre-wrap leading-tight text-zinc-200';
    div.appendChild(pre);
    this.body = pre;

    if (this.onRunTests) {
      const runBtn = document.createElement('button');
      runBtn.type = 'button';
      runBtn.textContent = 'Run 6 Stress Tests';
      runBtn.className = 'mt-2 w-full rounded border border-amber-500/60 bg-amber-950/70 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-900/80';
      runBtn.addEventListener('click', this.onRunTests);
      div.appendChild(runBtn);
    }

    parent.appendChild(div);
    this.root = div;
  }

  toggle(force?: boolean): void {
    this.visible = force ?? !this.visible;
    if (this.root) this.root.style.display = this.visible ? 'block' : 'none';
  }

  update(snap: TelemetrySnapshot): void {
    if (!this.visible || !this.body) return;
    this.body.textContent = [
      `Backend: ${snap.backendName}`,
      `Mode:    ${DEBUG_MODE_LABELS[snap.debugMode] ?? snap.debugMode}`,
      `FPS:     ${snap.fps.toFixed(1)}  (p50 ${snap.frameP50Ms.toFixed(2)} | p95 ${snap.frameP95Ms.toFixed(2)} | p99 ${snap.frameP99Ms.toFixed(2)} ms)`,
      `Draws:   ${snap.drawCalls}  Quads: ${snap.quadsDrawn.toLocaleString()} (${snap.quadsCulledPct.toFixed(1)}% culled)`,
      `VRAM:    ${snap.vramUsedMB.toFixed(2)} / ${snap.vramTotalMB.toFixed(0)} MB  Frag: ${snap.fragmentationPct.toFixed(1)}%`,
      `Workers: Q=${snap.workerQueueDepth}  Cancelled=${snap.workerCancelled}`,
      `Upload:  ${snap.uploadMBPerFrame.toFixed(2)} MB/frame`,
      `Cache:   ${snap.regionCacheHitPct.toFixed(1)}% hit`,
    ].join('\n');
  }

  dispose(): void {
    if (this.root && this.root.parentElement) {
      this.root.parentElement.removeChild(this.root);
    }
    this.root = null;
    this.body = null;
  }
}
