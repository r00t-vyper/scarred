import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, MapPin, Navigation, X, Trash2, Crosshair, Minus, Plus } from 'lucide-react';
import { WorldMapSnapshot } from '../sim/uiTypes';
import {
  DISTRESS_CACHE_MARKER_CSS,
  RAIDER_AMBUSH_MARKER_CSS,
  SUPPLY_DROP_MARKER_CSS,
  WAYPOINT_MARKER_CSS,
} from '../sim/teams';
import { getHexCorners, territoryHexToWorld, TERRITORY_HEX_RADIUS_M } from '../sim/factionTerritory';

interface WorldMapModalProps {
  map: WorldMapSnapshot;
  embedded?: boolean;
  onSetWaypoint: (x: number, z: number, label: string) => void;
  onClearWaypoint: () => void;
  onFastTravel: (poiId: string) => void;
  onClose: () => void;
}

const BASE_HALF_SPAN = 240; // default +/- 240m world view at zoom 1.0
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 3.5;
const CANVAS_SIZE = 540;

const POI_COLORS: Record<string, string> = {
  crash: '#e06d44',
  town: '#e6b85c',
  watchtower: '#8cc2d4',
  weed_farm: '#79b864',
  vault: '#b87ce0',
  ambulance: '#e05858',
  silo: '#c9a679',
  campsite: '#d99852',
  trailer_park: '#a89f8d',
  suburb: '#b5a88f',
  mine: '#7ee072',
  ranch: '#c98e5b',
  farm: '#b8965a',
  checkpoint: '#8c99a6',
  raider_camp: '#d65242',
};

function renderPoiIcon(kind: string, sx: number, sy: number, color: string): React.ReactNode {
  const stroke = '#0a0d10';
  switch (kind) {
    case 'town':
      return (
        <g>
          <rect x={sx - 6} y={sy - 1} width="5" height="6" fill={color} stroke={stroke} strokeWidth="1" />
          <polygon points={`${sx - 7},${sy - 1} ${sx - 3.5},${sy - 5} ${sx},${sy - 1}`} fill={color} stroke={stroke} strokeWidth="1" />
          <rect x={sx} y={sy - 3} width="5" height="8" fill={color} stroke={stroke} strokeWidth="1" />
        </g>
      );
    case 'watchtower':
      return (
        <g>
          <polygon points={`${sx - 4},${sy + 6} ${sx - 2},${sy - 2} ${sx + 2},${sy - 2} ${sx + 4},${sy + 6}`} fill="none" stroke={color} strokeWidth="1.6" />
          <rect x={sx - 4} y={sy - 6} width="8" height="4" fill={color} stroke={stroke} strokeWidth="1" />
        </g>
      );
    case 'ranch':
    case 'farm':
    case 'suburb':
      return (
        <g>
          <polygon points={`${sx - 5.5},${sy - 0.5} ${sx},${sy - 6} ${sx + 5.5},${sy - 0.5}`} fill={color} stroke={stroke} strokeWidth="1" />
          <rect x={sx - 4} y={sy - 0.5} width="8" height="5.5" fill={color} stroke={stroke} strokeWidth="1" />
        </g>
      );
    case 'campsite':
    case 'raider_camp':
      return (
        <polygon points={`${sx},${sy - 6} ${sx + 6},${sy + 5} ${sx - 6},${sy + 5}`} fill={color} stroke={stroke} strokeWidth="1.2" />
      );
    case 'mine':
    case 'vault':
      return (
        <path d={`M ${sx - 5} ${sy + 5} L ${sx - 5} ${sy - 1} A 5 5 0 0 1 ${sx + 5} ${sy - 1} L ${sx + 5} ${sy + 5} Z`} fill={color} stroke={stroke} strokeWidth="1.2" />
      );
    case 'ambulance':
      return (
        <g>
          <circle cx={sx} cy={sy} r="5.5" fill="#181212" stroke={color} strokeWidth="1.4" />
          <rect x={sx - 1.2} y={sy - 3.6} width="2.4" height="7.2" fill={color} />
          <rect x={sx - 3.6} y={sy - 1.2} width="7.2" height="2.4" fill={color} />
        </g>
      );
    case 'crash':
      return (
        <g stroke={color} strokeWidth="2.2">
          <line x1={sx - 5} y1={sy - 5} x2={sx + 5} y2={sy + 5} />
          <line x1={sx + 5} y1={sy - 5} x2={sx - 5} y2={sy + 5} />
        </g>
      );
    case 'checkpoint':
    case 'silo':
      return (
        <rect x={sx - 4.5} y={sy - 4.5} width="9" height="9" fill={color} stroke={stroke} strokeWidth="1.2" />
      );
    case 'weed_farm':
      return (
        <polygon points={`${sx},${sy - 6} ${sx + 5},${sy} ${sx},${sy + 6} ${sx - 5},${sy}`} fill={color} stroke={stroke} strokeWidth="1.2" />
      );
    default:
      return <circle cx={sx} cy={sy} r="5" fill={color} stroke={stroke} strokeWidth="1.4" />;
  }
}

const WorldMapModalInner: React.FC<WorldMapModalProps> = ({
  map,
  embedded = false,
  onSetWaypoint,
  onClearWaypoint,
  onFastTravel,
  onClose,
}) => {
  const fogCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stampCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fogBufRef = useRef<HTMLCanvasElement | null>(null);
  const [panOffset, setPanOffset] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [zoom, setZoom] = useState<number>(1.0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanZ: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanZ: 0,
    moved: false,
  });

  const halfSpan = BASE_HALF_SPAN / zoom;
  const centerX = map.playerX + panOffset.x;
  const centerZ = map.playerZ + panOffset.z;
  const lodRadiusM = map.loadedLodRadiusM ?? 320;
  const activeRadiusM = map.loadedActiveRadiusM ?? 96;

  const toSvg = useCallback(
    (wx: number, wz: number) => ({
      sx: ((wx - (centerX - halfSpan)) / (halfSpan * 2)) * CANVAS_SIZE,
      sy: ((wz - (centerZ - halfSpan)) / (halfSpan * 2)) * CANVAS_SIZE,
    }),
    [centerX, centerZ, halfSpan],
  );

  // Build smooth radial-feathered cell stamp once for zero-blocky fog reveal
  useEffect(() => {
    const stamp = document.createElement('canvas');
    stamp.width = 64;
    stamp.height = 64;
    const sctx = stamp.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(32, 32, 6, 32, 32, 32);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.92)');
      grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.42)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 64, 64);
    }
    stampCanvasRef.current = stamp;
    return () => {
      if (fogBufRef.current) {
        fogBufRef.current.width = 0;
        fogBufRef.current.height = 0;
        fogBufRef.current = null;
      }
    };
  }, []);

  // Pre-parse discovered cell coordinates once per array update for fast panning/zooming
  const parsedCells = useMemo(() => {
    const out: Array<[number, number]> = [];
    const arr = map.discoveredCells;
    for (let i = 0; i < arr.length; i++) {
      const key = arr[i];
      const comma = key.indexOf(',');
      if (comma <= 0) continue;
      const cx = Number(key.slice(0, comma));
      const cz = Number(key.slice(comma + 1));
      if (Number.isFinite(cx) && Number.isFinite(cz)) out.push([cx, cz]);
    }
    return out;
  }, [map.discoveredCells]);

  // 3-Tier Smooth Fog of War:
  //   1. Unloaded map beyond low-LOD horizon -> pure darkness (#07090b)
  //   2. Rendered low-LOD unexplored chunks -> softly faded fog veil softening outward
  //   3. Discovered chunks -> crisp revealed terrain with feathered radial edges (no blocky 16m popping!)
  useEffect(() => {
    const canvas = fogCanvasRef.current;
    const stamp = stampCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const invSpan = CANVAS_SIZE / (halfSpan * 2);
    const minX = centerX - halfSpan;
    const minZ = centerZ - halfSpan;
    const cellMeters = 16;

    // Layer 0: Base pure darkness for unloaded areas
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#07090b';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Layer 1: Rendered low-LOD terrain zone (muted survey parchment/olive fading to dark)
    const pSvgX = (map.playerX - minX) * invSpan;
    const pSvgY = (map.playerZ - minZ) * invSpan;
    const lodPx = lodRadiusM * invSpan;
    const activePx = activeRadiusM * invSpan;

    const lodGrad = ctx.createRadialGradient(pSvgX, pSvgY, Math.max(8, activePx * 0.65), pSvgX, pSvgY, Math.max(32, lodPx));
    lodGrad.addColorStop(0, '#2a382c');
    lodGrad.addColorStop(0.45, '#1d2521');
    lodGrad.addColorStop(0.82, '#101417');
    lodGrad.addColorStop(1, '#07090b');
    ctx.fillStyle = lodGrad;
    ctx.beginPath();
    ctx.arc(pSvgX, pSvgY, Math.max(32, lodPx), 0, Math.PI * 2);
    ctx.fill();

    // Subtle topographic contour rings across rendered LOD area
    ctx.save();
    ctx.beginPath();
    ctx.arc(pSvgX, pSvgY, Math.max(32, lodPx), 0, Math.PI * 2);
    ctx.clip();
    const gridWorld = zoom >= 1.8 ? 32 : 64;
    const startGX = Math.floor(minX / gridWorld) * gridWorld;
    const startGZ = Math.floor(minZ / gridWorld) * gridWorld;
    ctx.strokeStyle = 'rgba(130, 152, 134, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = startGX; gx <= minX + halfSpan * 2; gx += gridWorld) {
      const sx = (gx - minX) * invSpan;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, CANVAS_SIZE);
      ctx.stroke();
    }
    for (let gz = startGZ; gz <= minZ + halfSpan * 2; gz += gridWorld) {
      const sy = (gz - minZ) * invSpan;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(CANVAS_SIZE, sy);
      ctx.stroke();
    }
    ctx.restore();

    // Layer 2: Crisp discovered terrain painted softly into offscreen reveal region
    const revealRadius = cellMeters * 1.48 * invSpan;
    ctx.save();
    const offscreen = fogBufRef.current ?? document.createElement('canvas');
    if (offscreen.width !== CANVAS_SIZE || offscreen.height !== CANVAS_SIZE) {
      offscreen.width = CANVAS_SIZE;
      offscreen.height = CANVAS_SIZE;
    }
    fogBufRef.current = offscreen;
    const octx = offscreen.getContext('2d');
    if (octx) {
      octx.globalCompositeOperation = 'source-over';
      octx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      // Soft mist veil across rendered low-LOD unexplored space
      const mistGrad = octx.createRadialGradient(pSvgX, pSvgY, Math.max(8, activePx * 0.4), pSvgX, pSvgY, Math.max(32, lodPx));
      mistGrad.addColorStop(0, 'rgba(13, 17, 19, 0.68)');
      mistGrad.addColorStop(0.55, 'rgba(10, 13, 16, 0.82)');
      mistGrad.addColorStop(0.88, 'rgba(7, 9, 11, 0.96)');
      mistGrad.addColorStop(1, 'rgba(7, 9, 11, 1)');
      octx.fillStyle = mistGrad;
      octx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      // Erase fog smoothly wherever player has discovered chunks (no square edges!)
      octx.globalCompositeOperation = 'destination-out';
      if (stamp) {
        const size = revealRadius * 2;
        for (let i = 0; i < parsedCells.length; i++) {
          const [cx, cz] = parsedCells[i];
          const wx = (cx + 0.5) * cellMeters;
          const wz = (cz + 0.5) * cellMeters;
          const sx = (wx - minX) * invSpan;
          const sy = (wz - minZ) * invSpan;
          if (sx + revealRadius < 0 || sx - revealRadius > CANVAS_SIZE || sy + revealRadius < 0 || sy - revealRadius > CANVAS_SIZE) {
            continue;
          }
          octx.drawImage(stamp, sx - revealRadius, sy - revealRadius, size, size);
        }
        // Always keep player's immediate active vision bubble softly clear
        const visionR = Math.max(activePx * 0.52, revealRadius * 1.4);
        octx.drawImage(stamp, pSvgX - visionR, pSvgY - visionR, visionR * 2, visionR * 2);
      }

      // Draw revealed rich olive-slate terrain beneath the feathered fog mask
      const discGrad = ctx.createRadialGradient(pSvgX, pSvgY, 0, pSvgX, pSvgY, Math.max(32, lodPx));
      discGrad.addColorStop(0, 'rgba(62, 82, 62, 0.52)');
      discGrad.addColorStop(0.6, 'rgba(46, 62, 48, 0.44)');
      discGrad.addColorStop(1, 'rgba(26, 36, 30, 0.25)');
      ctx.fillStyle = discGrad;
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      // Composite feathered fog-of-war veil over top
      ctx.drawImage(offscreen, 0, 0);

      // Subtle dashed ring indicating low-LOD horizon boundary
      ctx.strokeStyle = 'rgba(130, 152, 134, 0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(pSvgX, pSvgY, Math.max(32, lodPx), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }, [parsedCells, centerX, centerZ, halfSpan, map.playerX, map.playerZ, lodRadiusM, activeRadiusM, zoom]);

  const discoveredPois = useMemo(() => map.pois.filter((p) => p.discovered), [map.pois]);
  const taggedPois = useMemo(() => map.pois.filter((p) => !p.discovered && p.tagged), [map.pois]);
  const fastTravelTowns = useMemo(() => discoveredPois.filter((p) => p.canFastTravel), [discoveredPois]);
  const playerSvg = toSvg(map.playerX, map.playerZ);
  const waypointSvg = map.waypoint ? toSvg(map.waypoint.x, map.waypoint.z) : null;

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: panOffset.x,
      startPanZ: panOffset.z,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragStateRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.hypot(dx, dy) > 4) d.moved = true;
    const rect = e.currentTarget.getBoundingClientRect();
    const metersPerPxX = (halfSpan * 2) / Math.max(1, rect.width);
    const metersPerPxY = (halfSpan * 2) / Math.max(1, rect.height);
    setPanOffset({
      x: d.startPanX - dx * metersPerPxX,
      z: d.startPanZ - dy * metersPerPxY,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragStateRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    d.active = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!d.moved && e.button === 0) {
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const wx = centerX - halfSpan + nx * halfSpan * 2;
      const wz = centerZ - halfSpan + ny * halfSpan * 2;
      onSetWaypoint(Math.round(wx), Math.round(wz), `WP (${Math.round(wx)}, ${Math.round(wz)})`);
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom((prev) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev * factor).toFixed(2)))));
  };

  const handleRecenter = () => {
    setPanOffset({ x: 0, z: 0 });
  };

  const controlsBar = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z / 1.2).toFixed(2))))}
        className={`flex h-6 w-6 items-center justify-center border cursor-pointer ${
          embedded
            ? 'border-[#246640] bg-[#07190e] text-[#86efac] hover:border-[#4ade80]'
            : 'border-[#493d34] bg-[#1d1815] text-[#dfd5c6] hover:border-[#c95a2e]'
        }`}
        title="Zoom Out"
      >
        <Minus className="h-3 w-3" />
      </button>
      <span className={`min-w-[36px] text-center font-mono text-[10px] ${embedded ? 'text-[#86efac]' : 'text-[#c7bcae]'}`}>
        {zoom.toFixed(1)}×
      </span>
      <button
        type="button"
        onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z * 1.2).toFixed(2))))}
        className={`flex h-6 w-6 items-center justify-center border cursor-pointer ${
          embedded
            ? 'border-[#246640] bg-[#07190e] text-[#86efac] hover:border-[#4ade80]'
            : 'border-[#493d34] bg-[#1d1815] text-[#dfd5c6] hover:border-[#c95a2e]'
        }`}
        title="Zoom In"
      >
        <Plus className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={handleRecenter}
        className={`flex items-center gap-1 rounded-[2px] border px-2 py-0.5 font-mono text-[9.5px] uppercase cursor-pointer ${
          embedded
            ? 'border-[#2a7a4b] bg-[#092013] text-[#bbf7d0] hover:border-[#4ade80]'
            : 'border-[#4d594b] bg-[#1a221b] text-[#cde0c8] hover:border-[#9be88c]'
        }`}
      >
        <Crosshair className="h-3 w-3" />
        Center
      </button>
      {map.waypoint && (
        <button
          type="button"
          onClick={onClearWaypoint}
          className="flex items-center gap-1 rounded-[2px] border border-[#7c3229] bg-[#2a1513] px-2 py-0.5 font-mono text-[9.5px] uppercase text-[#ebb2a8] hover:bg-[#3a1d19] cursor-pointer"
        >
          <Trash2 className="h-3 w-3" />
          Clear
        </button>
      )}
      {!embedded && (
        <button
          type="button"
          onClick={onClose}
          className="scarred-bevel-btn flex items-center gap-1 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-[#dfd5c6] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
          Close [M]
        </button>
      )}
    </div>
  );

  const mapAndSidebar = (
    <div className={embedded ? 'grid h-full min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden lg:grid-cols-[1fr_270px]' : 'grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[1fr_280px]'}>
      {/* Interactive Draggable Fog-of-War Map Canvas */}
      <div className={embedded ? 'flex min-h-0 flex-col items-center justify-center border border-[#1d5434] bg-[#030905] p-2' : 'flex flex-col items-center justify-center border border-[#40362e] bg-[#07090b] p-2'}>
        <div className={embedded ? 'relative aspect-square h-full max-h-[468px] max-w-full overflow-hidden border border-[#1c5935] bg-[#030905]' : 'relative aspect-square w-full max-w-[540px] overflow-hidden border border-[#3e342c] bg-[#07090b]'}>
          <canvas
            ref={fogCanvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
              <svg
                viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheel}
                className={`relative h-full w-full bg-transparent select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
                style={{ touchAction: 'none' }}
              >
                {/* Faction Hexagon Territory Overlay */}
                {(map.factionHexes ?? []).map((hx) => {
                  const centerWorld = territoryHexToWorld(hx.q, hx.r, TERRITORY_HEX_RADIUS_M);
                  const corners = getHexCorners(centerWorld.x, centerWorld.z, TERRITORY_HEX_RADIUS_M - 0.8);
                  const svgPts = corners.map(([wx, wz]) => toSvg(wx, wz));
                  const inView = svgPts.some(
                    (p) => p.sx >= -36 && p.sx <= CANVAS_SIZE + 36 && p.sy >= -36 && p.sy <= CANVAS_SIZE + 36,
                  );
                  if (!inView) return null;
                  const cSvg = toSvg(centerWorld.x, centerWorld.z);
                  const polyStr = svgPts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ');
                  const fillOp = hx.teamClaimed ? 0.36 : hx.level >= 3 ? 0.3 : hx.level === 2 ? 0.2 : 0.14;
                  return (
                    <g key={`hex_${hx.q}_${hx.r}`}>
                      <polygon
                        points={polyStr}
                        fill={hx.colorCss}
                        fillOpacity={fillOp}
                        stroke={hx.teamClaimed ? '#fff6e0' : hx.contested ? '#f5b041' : hx.colorCss}
                        strokeWidth={hx.teamClaimed ? 1.85 : hx.contested ? 1.8 : hx.level >= 3 ? 1.4 : 0.95}
                        strokeOpacity={hx.teamClaimed ? 0.92 : hx.contested ? 0.9 : 0.65}
                        strokeDasharray={hx.contested && !hx.teamClaimed ? '4 2.5' : undefined}
                      />
                      {(hx.level >= 3 || hx.teamClaimed) && (
                        <text
                          x={cSvg.sx}
                          y={cSvg.sy + 3}
                          textAnchor="middle"
                          fill="#f0eadf"
                          fillOpacity="0.88"
                          fontSize="7.5"
                          fontFamily="monospace"
                          fontWeight="bold"
                          stroke="#0d0b0a"
                          strokeWidth="2"
                          paintOrder="stroke"
                        >
                          {hx.factionName.toUpperCase()}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Spotted / Tagged uncharted POIs */}
                {taggedPois.map((poi) => {
                  const { sx, sy } = toSvg(poi.x, poi.z);
                  if (sx < -20 || sx > CANVAS_SIZE + 20 || sy < -20 || sy > CANVAS_SIZE + 20) return null;
                  return (
                    <g key={`tag_${poi.id}`}>
                      <polygon
                        points={`${sx},${sy - 6} ${sx + 6},${sy} ${sx},${sy + 6} ${sx - 6},${sy}`}
                        fill="#1d2b30"
                        stroke="#6fd4e8"
                        strokeWidth="1.5"
                      />
                      <text x={sx + 8} y={sy + 3} fill="#8ee0f0" fontSize="9" fontFamily="monospace" fontWeight="bold">
                        ??? [Tagged]
                      </text>
                    </g>
                  );
                })}

                {/* Discovered POIs */}
                {discoveredPois.map((poi) => {
                  const { sx, sy } = toSvg(poi.x, poi.z);
                  if (sx < -30 || sx > CANVAS_SIZE + 30 || sy < -30 || sy > CANVAS_SIZE + 30) return null;
                  const col = POI_COLORS[poi.kind] ?? '#c95a2e';
                  return (
                    <g key={poi.id}>
                      {renderPoiIcon(poi.kind, sx, sy, col)}
                      <text
                        x={sx + 9}
                        y={sy + 3}
                        fill="#e7e1d5"
                        fontSize="9"
                        fontFamily="monospace"
                        fontWeight="bold"
                        stroke="#07090b"
                        strokeWidth="2.4"
                        paintOrder="stroke"
                      >
                        {poi.name}
                      </text>
                    </g>
                  );
                })}

                {/* NPCs inside discovered areas */}
                {map.npcs.map((npc) => {
                  const { sx, sy } = toSvg(npc.x, npc.z);
                  if (sx < -10 || sx > CANVAS_SIZE + 10 || sy < -10 || sy > CANVAS_SIZE + 10) return null;
                  return (
                    <g key={npc.id}>
                      <rect
                        x={sx - 3}
                        y={sy - 3}
                        width="6"
                        height="6"
                        fill={npc.hasQuest ? '#f0c451' : '#8cb6cf'}
                        stroke="#0b0f12"
                        strokeWidth="1"
                      />
                    </g>
                  );
                })}

                {/* Live PDA Event Pings */}
                {(map.eventPings ?? []).map((ev) => {
                  const { sx, sy } = toSvg(ev.x, ev.z);
                  if (sx < -24 || sx > CANVAS_SIZE + 24 || sy < -24 || sy > CANVAS_SIZE + 24) return null;
                  const color =
                    ev.kind === 'airdrop'
                      ? SUPPLY_DROP_MARKER_CSS
                      : ev.kind === 'airdrop_raiders'
                        ? '#f59e42'
                        : ev.kind === 'distress_cache'
                          ? DISTRESS_CACHE_MARKER_CSS
                          : RAIDER_AMBUSH_MARKER_CSS;
                  return (
                    <g key={`ev_${ev.id}`}>
                      {ev.kind === 'airdrop' ? (
                        <>
                          <polygon
                            points={`${sx},${sy - 11} ${sx + 11},${sy} ${sx},${sy + 11} ${sx - 11},${sy}`}
                            fill={color}
                            fillOpacity="0.22"
                            stroke={color}
                            strokeWidth="2"
                          />
                          <polygon
                            points={`${sx},${sy - 4.5} ${sx + 4.5},${sy} ${sx},${sy + 4.5} ${sx - 4.5},${sy}`}
                            fill={color}
                          />
                        </>
                      ) : (
                        <>
                          <circle cx={sx} cy={sy} r="12" fill="none" stroke={color} strokeWidth="1.4" opacity="0.6" />
                          <circle cx={sx} cy={sy} r="6.5" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="1.8" />
                        </>
                      )}
                      <text x={sx + 13} y={sy + 3} fill={color} fontSize="9" fontFamily="monospace" fontWeight="bold">
                        {ev.kind === 'airdrop'
                          ? 'DROP'
                          : ev.kind === 'airdrop_raiders'
                            ? 'RAID'
                            : ev.kind === 'distress_cache'
                              ? 'SOS'
                              : 'AMBUSH'}
                      </text>
                    </g>
                  );
                })}

                {/* Waypoint marker */}
                {waypointSvg && (
                  <g>
                    <line
                      x1={playerSvg.sx}
                      y1={playerSvg.sy}
                      x2={waypointSvg.sx}
                      y2={waypointSvg.sy}
                      stroke={WAYPOINT_MARKER_CSS}
                      strokeWidth="1.2"
                      strokeDasharray="4 4"
                      opacity="0.72"
                    />
                    <polygon
                      points={`${waypointSvg.sx},${waypointSvg.sy - 8} ${waypointSvg.sx + 8},${waypointSvg.sy} ${waypointSvg.sx},${waypointSvg.sy + 8} ${waypointSvg.sx - 8},${waypointSvg.sy}`}
                      fill={WAYPOINT_MARKER_CSS}
                      fillOpacity="0.22"
                      stroke={WAYPOINT_MARKER_CSS}
                      strokeWidth="2"
                    />
                    <circle cx={waypointSvg.sx} cy={waypointSvg.sy} r="2.4" fill={WAYPOINT_MARKER_CSS} />
                  </g>
                )}

                {/* Player directional arrow */}
                <g
                  transform={`translate(${playerSvg.sx}, ${playerSvg.sy}) rotate(${
                    ((-map.playerYaw * 180) / Math.PI) % 360
                  })`}
                >
                  <polygon
                    points="0,-9 6,6 0,3 -6,6"
                    fill="#ffffff"
                    stroke="#120f0d"
                    strokeWidth="1.5"
                  />
                </g>

                {/* Cardinal labels */}
                <text x={CANVAS_SIZE / 2 - 4} y="15" fill="#9ba6b0" fontSize="11" fontFamily="monospace" fontWeight="bold">
                  N
                </text>
                <text x={CANVAS_SIZE / 2 - 4} y={CANVAS_SIZE - 6} fill="#76818a" fontSize="10" fontFamily="monospace">
                  S
                </text>
                <text x="8" y={CANVAS_SIZE / 2 + 4} fill="#76818a" fontSize="10" fontFamily="monospace">
                  W
                </text>
                <text x={CANVAS_SIZE - 16} y={CANVAS_SIZE / 2 + 4} fill="#76818a" fontSize="10" fontFamily="monospace">
                  E
                </text>
              </svg>
            </div>
            <div className={`mt-1.5 flex w-full max-w-[540px] items-center justify-between font-mono text-[9.5px] ${embedded ? 'text-[#5db882]' : 'text-[#8f8479]'}`}>
              <span>
                POS: {Math.round(map.playerX)}E, {Math.round(map.playerZ)}S
              </span>
              <span className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1"><i className={`inline-block h-2 w-2 border ${embedded ? 'border-[#34d399] bg-[#16512f]' : 'border-[#5d795d] bg-[#364b36]'}`} /> Explored</span>
                <span className="inline-flex items-center gap-1"><i className={`inline-block h-2 w-2 border ${embedded ? 'border-[#1d5434] bg-[#0b2316]' : 'border-[#3a423d] bg-[#161c19]'}`} /> Fog</span>
                <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 border border-[#143020] bg-[#040a06]" /> Unloaded</span>
              </span>
              <span>CELLS: {map.discoveredCells.length}</span>
            </div>
          </div>

          {/* Right Sidebar: Factions, Discovered Landmarks & Fast Travel */}
          <div className={`flex min-h-0 flex-col gap-2.5 ${embedded ? 'overflow-hidden' : ''}`}>
            {(map.factionLegend ?? []).length > 0 && (
              <div className={`shrink-0 border p-2.5 ${embedded ? 'border-[#1d5434] bg-[#05110a]' : 'border-[#3f352d] bg-[#13100e]'}`}>
                <div className={`mb-1.5 flex items-center justify-between font-mono text-[10.5px] font-bold uppercase tracking-wider ${embedded ? 'text-[#4ade80]' : 'text-[#d4cabd]'}`}>
                  <span>Faction Sectors</span>
                  <span className={`text-[9px] font-normal ${embedded ? 'text-[#459c69]' : 'text-[#8f8479]'}`}>Hex Grid</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(map.factionLegend ?? []).map((f) => (
                    <div
                      key={f.id}
                      className={`flex items-center justify-between border px-2 py-1 font-mono text-[9px] ${
                        embedded ? 'border-[#164228] bg-[#07160d]' : 'border-[#2c2520] bg-[#1a1613]'
                      }`}
                    >
                      <span className={`flex items-center gap-1.5 truncate ${embedded ? 'text-[#d1fae5]' : 'text-[#e5dccb]'}`}>
                        <span
                          className="inline-block h-2 w-2 shrink-0 border border-black/40"
                          style={{ backgroundColor: f.colorCss }}
                        />
                        <span className="truncate">{f.name}</span>
                      </span>
                      <span className={`ml-1 shrink-0 ${embedded ? 'text-[#6ee7b7]' : 'text-[#9e9386]'}`}>{f.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className={`shrink-0 border p-2.5 ${embedded ? 'border-[#1d5434] bg-[#05110a]' : 'border-[#3f352d] bg-[#13100e]'}`}>
              <div className={`mb-1.5 flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider ${embedded ? 'text-[#4ade80]' : 'text-[#e6b85c]'}`}>
                <Navigation className="h-3 w-3" />
                Town Fast Travel
              </div>
              {fastTravelTowns.length === 0 ? (
                <p className={`font-mono text-[9.5px] ${embedded ? 'text-[#56a877]' : 'text-[#8f8479]'}`}>
                  Discover an Outpost Town on foot to unlock fast travel between towns.
                </p>
              ) : (
                <div className="space-y-1">
                  {fastTravelTowns.slice(0, embedded ? 3 : fastTravelTowns.length).map((town) => (
                    <button
                      key={town.id}
                      type="button"
                      onClick={() => onFastTravel(town.id)}
                      className={`flex w-full items-center justify-between gap-2 border px-2 py-1.5 text-left font-mono text-[10px] cursor-pointer ${
                        embedded
                          ? 'border-[#246b42] bg-[#092013] text-[#dcfce7] hover:border-[#4ade80] hover:bg-[#10331f]'
                          : 'border-[#4c5b48] bg-[#1a261b] text-[#dff0d9] hover:border-[#c95a2e] hover:bg-[#233325]'
                      }`}
                    >
                      <span className="truncate font-bold">{town.name}</span>
                      <span className={`shrink-0 text-[8.5px] uppercase ${embedded ? 'text-[#4ade80]' : 'text-[#a8c49f]'}`}>Travel</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className={`min-h-0 flex-1 border p-2.5 ${embedded ? 'overflow-hidden border-[#1d5434] bg-[#05110a]' : 'overflow-y-auto border-[#3f352d] bg-[#13100e]'}`}>
              <div className={`mb-1.5 flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider ${embedded ? 'text-[#4ade80]' : 'text-[#d4cabd]'}`}>
                <MapPin className={`h-3 w-3 ${embedded ? 'text-[#34d399]' : 'text-[#8cc2d4]'}`} />
                Discovered Sites ({discoveredPois.length})
              </div>
              <div className="space-y-1">
                {discoveredPois.slice(0, embedded ? 4 : discoveredPois.length).map((poi) => (
                  <button
                    key={poi.id}
                    type="button"
                    onClick={() => onSetWaypoint(Math.round(poi.x), Math.round(poi.z), poi.name)}
                    className={`flex w-full items-center justify-between gap-2 border px-2 py-1.5 text-left cursor-pointer ${
                      embedded
                        ? 'border-[#164228] bg-[#07160d] hover:border-[#4ade80]'
                        : 'border-[#2e2621] bg-[#1e1916] hover:border-[#c95a2e]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className={`flex items-center gap-1.5 font-mono text-[10px] font-semibold ${embedded ? 'text-[#dcfce7]' : 'text-[#e8dfd0]'}`}>
                        <span
                          className="inline-block h-2 w-2 shrink-0"
                          style={{ backgroundColor: POI_COLORS[poi.kind] ?? '#c95a2e' }}
                        />
                        <span className="truncate">{poi.name}</span>
                      </div>
                      <div className={`truncate font-mono text-[8.5px] ${embedded ? 'text-[#4da671]' : 'text-[#7e8a94]'}`}>{poi.role}</div>
                    </div>
                    <span className={`shrink-0 font-mono text-[8.5px] ${embedded ? 'text-[#86efac]' : 'text-[#96a2ac]'}`}>
                      {Math.round(Math.hypot(poi.x - map.playerX, poi.z - map.playerZ))}m
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
    </div>
  );

  if (embedded) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
        <div className="flex shrink-0 items-center justify-between border border-[#1d5434] bg-[#06140c] px-3 py-1.5">
          <div className="flex items-center gap-2">
            <Compass className="h-3.5 w-3.5 text-[#4ade80]" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#dcfce7]">
              Sector Survey Map
            </span>
            <span className="hidden font-mono text-[9px] text-[#4da671] sm:inline">
              Drag to pan · Scroll to zoom · Click to set Waypoint
            </span>
          </div>
          {controlsBar}
        </div>
        {mapAndSidebar}
      </div>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Montana Field Map" className="fixed inset-0 z-40 flex items-center justify-center bg-[#080706]/86 p-4">
      <div className="scarred-panel flex max-h-[88vh] w-full max-w-5xl flex-col text-[#ebe2d3]">
        <div className="flex items-center justify-between border-b border-[#3d332c] bg-[#14110f] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Compass className="h-4 w-4 text-[#d15a2d]" />
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-[0.16em] text-[#f3eadb]">
                Sector Survey Map
              </h2>
              <p className="font-mono text-[10px] text-[#9a8f83]">
                Drag to pan &bull; Scroll to zoom &bull; Click to set Waypoint &bull; [X] aims &amp; tags sites
              </p>
            </div>
          </div>
          {controlsBar}
        </div>
        {mapAndSidebar}
      </div>
    </div>
  );
};

export const WorldMapModal = React.memo(WorldMapModalInner);
