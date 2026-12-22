/**
 * Direct DOM transform registry for zero-lag 3D world-space HUD markers
 * (waypoints, supply drops, distress beacons, lost packs, teammates).
 *
 * React mounts/unmounts marker elements and handles static styling/labels;
 * the GameEngine render loop writes GPU-accelerated `translate3d(...)` directly
 * every rendered frame after camera projection — zero React re-render lag.
 */

interface MarkerEntry {
  el: HTMLDivElement;
  distEl: HTMLSpanElement | null;
  lastDistText: string;
  lastOffscreen: boolean;
}

const entries = new Map<string, MarkerEntry>();

export function registerWorldMarkerEl(id: string, el: HTMLDivElement | null): void {
  if (!el) {
    entries.delete(id);
    return;
  }
  const existing = entries.get(id);
  if (existing) {
    existing.el = el;
  } else {
    entries.set(id, { el, distEl: null, lastDistText: '', lastOffscreen: false });
  }
}

export function registerWorldMarkerDistEl(id: string, el: HTMLSpanElement | null): void {
  const existing = entries.get(id);
  if (existing) {
    existing.distEl = el;
  }
}

export function updateWorldMarkerDom(
  id: string,
  screenXNorm: number,
  screenYNorm: number,
  viewportW: number,
  viewportH: number,
  offscreen: boolean,
  distM: number,
  label?: string,
): void {
  const entry = entries.get(id);
  if (!entry) return;
  const px = (screenXNorm * 0.01) * viewportW;
  const py = (screenYNorm * 0.01) * viewportH;
  entry.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
  if (entry.lastOffscreen !== offscreen) {
    entry.lastOffscreen = offscreen;
    entry.el.style.opacity = offscreen ? '0.8' : '0.96';
  }
  if (entry.distEl) {
    const distLabel = distM >= 1000 ? `${(distM / 1000).toFixed(1)}km` : `${Math.round(distM)}m`;
    const full = label ? `${label} · ${distLabel}` : distLabel;
    if (entry.lastDistText !== full) {
      entry.lastDistText = full;
      entry.distEl.textContent = full;
    }
  }
}

export function getRegisteredMarkerCount(): number {
  return entries.size;
}
