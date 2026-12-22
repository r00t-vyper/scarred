import React, { useEffect, useMemo, useRef } from 'react';
import { Compass, MapPin, Navigation, X, Trash2 } from 'lucide-react';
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
  onSetWaypoint: (x: number, z: number, label: string) => void;
  onClearWaypoint: () => void;
  onFastTravel: (poiId: string) => void;
  onClose: () => void;
}

const MAP_WORLD_HALF_SPAN = 220; // +/- 220m centered on player/origin window
const SVG_SIZE = 540;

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
  onSetWaypoint,
  onClearWaypoint,
  onFastTravel,
  onClose,
}) => {
  const fogCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Center map around player rounded to 32m steps so panning feels steady
  const centerX = Math.round(map.playerX / 32) * 32;
  const centerZ = Math.round(map.playerZ / 32) * 32;

  const toSvg = (wx: number, wz: number) => ({
    sx: ((wx - (centerX - MAP_WORLD_HALF_SPAN)) / (MAP_WORLD_HALF_SPAN * 2)) * SVG_SIZE,
    sy: ((wz - (centerZ - MAP_WORLD_HALF_SPAN)) / (MAP_WORLD_HALF_SPAN * 2)) * SVG_SIZE,
  });

  useEffect(() => {
    const canvas = fogCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, SVG_SIZE, SVG_SIZE);
    const cellMeters = 16;
    const invSpan = SVG_SIZE / (MAP_WORLD_HALF_SPAN * 2);
    const cellPx = cellMeters * invSpan + 0.8;
    const minX = centerX - MAP_WORLD_HALF_SPAN;
    const minZ = centerZ - MAP_WORLD_HALF_SPAN;
    ctx.fillStyle = 'rgba(41, 54, 43, 0.9)';
    for (let i = 0; i < map.discoveredCells.length; i++) {
      const key = map.discoveredCells[i];
      const comma = key.indexOf(',');
      if (comma <= 0) continue;
      const sx = (Number(key.slice(0, comma)) * cellMeters - minX) * invSpan;
      const sy = (Number(key.slice(comma + 1)) * cellMeters - minZ) * invSpan;
      if (sx + cellPx < 0 || sx > SVG_SIZE || sy + cellPx < 0 || sy > SVG_SIZE) continue;
      ctx.fillRect(sx, sy, cellPx, cellPx);
    }
  }, [map.discoveredCells, centerX, centerZ]);

  const discoveredPois = useMemo(() => map.pois.filter((p) => p.discovered), [map.pois]);
  const taggedPois = useMemo(() => map.pois.filter((p) => !p.discovered && p.tagged), [map.pois]);
  const fastTravelTowns = useMemo(() => discoveredPois.filter((p) => p.canFastTravel), [discoveredPois]);
  const playerSvg = toSvg(map.playerX, map.playerZ);
  const waypointSvg = map.waypoint ? toSvg(map.waypoint.x, map.waypoint.z) : null;

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = centerX - MAP_WORLD_HALF_SPAN + nx * MAP_WORLD_HALF_SPAN * 2;
    const wz = centerZ - MAP_WORLD_HALF_SPAN + ny * MAP_WORLD_HALF_SPAN * 2;
    onSetWaypoint(Math.round(wx), Math.round(wz), `WP (${Math.round(wx)}, ${Math.round(wz)})`);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#080706]/86 p-4">
      <div className="scarred-panel flex max-h-[88vh] w-full max-w-5xl flex-col text-[#ebe2d3]">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#3d332c] bg-[#14110f] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Compass className="h-4 w-4 text-[#d15a2d]" />
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-[0.16em] text-[#f3eadb]">
                Sector Survey Map
              </h2>
              <p className="font-mono text-[10px] text-[#9a8f83]">
                Aim at distant sites &amp; press [X] to tag &bull; Walk closer to identify &bull; Click map for Waypoint
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {map.waypoint && (
              <button
                type="button"
                onClick={onClearWaypoint}
                className="flex items-center gap-1 rounded-[2px] border border-[#7c3229] bg-[#2a1513] px-2.5 py-1 font-mono text-[10px] uppercase text-[#ebb2a8] hover:bg-[#3a1d19] cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                Clear Waypoint
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="scarred-bevel-btn flex items-center gap-1 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-[#dfd5c6] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Close [M]
            </button>
          </div>
        </div>

        {/* Main Content */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[1fr_280px]">
          {/* Interactive Fog-of-War Map Canvas */}
          <div className="flex flex-col items-center justify-center border border-[#40362e] bg-[#100d0c] p-2">
            <div className="relative aspect-square w-full max-w-[540px] border border-[#3e342c] bg-[#191513]">
              <canvas
                ref={fogCanvasRef}
                width={SVG_SIZE}
                height={SVG_SIZE}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />
              <svg
                viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
                onClick={handleSvgClick}
                className="relative h-full w-full cursor-crosshair bg-transparent"
              >
                {/* Unexplored fog grid lines */}
                {[1, 2, 3, 4, 5, 6, 7].map((i) => {
                  const pos = (i / 8) * SVG_SIZE;
                  return (
                    <g key={i}>
                      <line x1={pos} y1={0} x2={pos} y2={SVG_SIZE} stroke="#192128" strokeWidth="1" />
                      <line x1={0} y1={pos} x2={SVG_SIZE} y2={pos} stroke="#192128" strokeWidth="1" />
                    </g>
                  );
                })}

                {/* Faction Hexagon Territory Overlay */}
                {(map.factionHexes ?? []).map((hx) => {
                  const centerWorld = territoryHexToWorld(hx.q, hx.r, TERRITORY_HEX_RADIUS_M);
                  const corners = getHexCorners(centerWorld.x, centerWorld.z, TERRITORY_HEX_RADIUS_M - 0.8);
                  const svgPts = corners.map(([wx, wz]) => toSvg(wx, wz));
                  const inView = svgPts.some(
                    (p) => p.sx >= -36 && p.sx <= SVG_SIZE + 36 && p.sy >= -36 && p.sy <= SVG_SIZE + 36,
                  );
                  if (!inView) return null;
                  const cSvg = toSvg(centerWorld.x, centerWorld.z);
                  const polyStr = svgPts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ');
                  const fillOp = hx.level >= 3 ? 0.34 : hx.level === 2 ? 0.25 : 0.18;
                  return (
                    <g key={`hex_${hx.q}_${hx.r}`}>
                      <polygon
                        points={polyStr}
                        fill={hx.colorCss}
                        fillOpacity={fillOp}
                        stroke={hx.contested ? '#f5b041' : hx.colorCss}
                        strokeWidth={hx.contested ? 1.8 : hx.level >= 3 ? 1.6 : 1.05}
                        strokeOpacity={hx.contested ? 0.92 : 0.72}
                        strokeDasharray={hx.contested ? '4 2.5' : undefined}
                      />
                      {hx.level >= 3 && (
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

              {/* Spotted / Tagged uncharted POIs (press [X] at distance!) */}
              {taggedPois.map((poi) => {
                const { sx, sy } = toSvg(poi.x, poi.z);
                if (sx < 6 || sx > SVG_SIZE - 6 || sy < 6 || sy > SVG_SIZE - 6) return null;
                return (
                  <g key={`tag_${poi.id}`}>
                    <polygon
                      points={`${sx},${sy - 6} ${sx + 6},${sy} ${sx},${sy + 6} ${sx - 6},${sy}`}
                      fill="#1d2b30"
                      stroke="#6fd4e8"
                      strokeWidth="1.5"
                    />
                    <text
                      x={sx + 8}
                      y={sy + 3}
                      fill="#8ee0f0"
                      fontSize="9"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      ??? [Tagged]
                    </text>
                  </g>
                );
              })}

              {/* Discovered POIs */}
              {discoveredPois.map((poi) => {
                const { sx, sy } = toSvg(poi.x, poi.z);
                if (sx < 6 || sx > SVG_SIZE - 6 || sy < 6 || sy > SVG_SIZE - 6) return null;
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
                    >
                      {poi.name}
                    </text>
                  </g>
                );
              })}

              {/* NPCs inside discovered areas */}
              {map.npcs.map((npc) => {
                const { sx, sy } = toSvg(npc.x, npc.z);
                if (sx < 6 || sx > SVG_SIZE - 6 || sy < 6 || sy > SVG_SIZE - 6) return null;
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

              {/* Live PDA Event Pings (Airdrops as cyan diamonds, Raider Ambushes, Distress) */}
              {(map.eventPings ?? []).map((ev) => {
                const { sx, sy } = toSvg(ev.x, ev.z);
                if (sx < -24 || sx > SVG_SIZE + 24 || sy < -24 || sy > SVG_SIZE + 24) return null;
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

              {/* Waypoint marker (Unified yellow diamond) */}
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
              <text x={SVG_SIZE / 2 - 4} y="14" fill="#9ba6b0" fontSize="11" fontFamily="monospace" fontWeight="bold">
                N
              </text>
              <text x={SVG_SIZE / 2 - 4} y={SVG_SIZE - 6} fill="#76818a" fontSize="10" fontFamily="monospace">
                S
              </text>
              <text x="8" y={SVG_SIZE / 2 + 4} fill="#76818a" fontSize="10" fontFamily="monospace">
                W
              </text>
              <text x={SVG_SIZE - 16} y={SVG_SIZE / 2 + 4} fill="#76818a" fontSize="10" fontFamily="monospace">
                E
              </text>
            </svg>
            </div>
            <div className="mt-2 flex w-full max-w-[540px] items-center justify-between font-mono text-[10px] text-[#8f8479]">
              <span>
                POS: {Math.round(map.playerX)}E, {Math.round(map.playerZ)}S
              </span>
              {map.currentFactionName ? (
                <span className="text-[#e6cf9f]">SECTOR: {map.currentFactionName.toUpperCase()}</span>
              ) : (
                <span>UNCLAIMED FRONTIER</span>
              )}
              <span>EXPLORED: {map.discoveredCells.length}</span>
            </div>
          </div>

          {/* Right Sidebar: Factions, Discovered Landmarks & Fast Travel */}
          <div className="flex flex-col gap-3">
            {(map.factionLegend ?? []).length > 0 && (
              <div className="border border-[#3f352d] bg-[#13100e] p-3">
                <div className="mb-2 flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-wider text-[#d4cabd]">
                  <span>Faction Sectors</span>
                  <span className="text-[9px] font-normal text-[#8f8479]">Hex Grid</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(map.factionLegend ?? []).map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between border border-[#2c2520] bg-[#1a1613] px-2 py-1 font-mono text-[9.5px]"
                    >
                      <span className="flex items-center gap-1.5 truncate text-[#e5dccb]">
                        <span
                          className="inline-block h-2.5 w-2.5 shrink-0 border border-black/40"
                          style={{ backgroundColor: f.colorCss }}
                        />
                        <span className="truncate">{f.name}</span>
                      </span>
                      <span className="ml-1 text-[#9e9386]">{f.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="border border-[#3f352d] bg-[#13100e] p-3">
              <div className="mb-2 flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#e6b85c]">
                <Navigation className="h-3.5 w-3.5" />
                Town Fast Travel
              </div>
              {fastTravelTowns.length === 0 ? (
                <p className="font-mono text-[10px] text-[#8f8479]">
                  Discover an Outpost Town on foot to unlock fast travel between towns.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {fastTravelTowns.map((town) => (
                    <button
                      key={town.id}
                      type="button"
                      onClick={() => onFastTravel(town.id)}
                      className="flex w-full items-center justify-between border border-[#4c5b48] bg-[#1a261b] px-2.5 py-2 text-left font-mono text-[11px] text-[#dff0d9] hover:border-[#c95a2e] hover:bg-[#233325]"
                    >
                      <span className="font-bold">{town.name}</span>
                      <span className="text-[9px] uppercase text-[#a8c49f]">Travel</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto border border-[#3f352d] bg-[#13100e] p-3">
              <div className="mb-2 flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#d4cabd]">
                <MapPin className="h-3.5 w-3.5 text-[#8cc2d4]" />
                Discovered Sites ({discoveredPois.length})
              </div>
              <div className="space-y-1.5">
                {discoveredPois.map((poi) => (
                  <button
                    key={poi.id}
                    type="button"
                    onClick={() => onSetWaypoint(Math.round(poi.x), Math.round(poi.z), poi.name)}
                    className="flex w-full items-center justify-between border border-[#2e2621] bg-[#1e1916] px-2.5 py-1.5 text-left hover:border-[#c95a2e]"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#e8dfd0]">
                        <span
                          className="inline-block h-2 w-2"
                          style={{ backgroundColor: POI_COLORS[poi.kind] ?? '#c95a2e' }}
                        />
                        {poi.name}
                      </div>
                      <div className="font-mono text-[9px] text-[#7e8a94]">{poi.role}</div>
                    </div>
                    <span className="font-mono text-[9px] text-[#96a2ac]">
                      {Math.round(Math.hypot(poi.x - map.playerX, poi.z - map.playerZ))}m
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const WorldMapModal = React.memo(WorldMapModalInner);
