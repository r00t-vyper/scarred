import React from 'react';
import { BUILD_WAND_MODES, BuildWandMode } from '../sim/worldRules';

interface BuildRadialWheelProps {
  open: boolean;
  activeMode: BuildWandMode;
  hoverIndex: number;
  wallScale?: number;
  undoCount?: number;
  redoCount?: number;
  onUndo?: () => void;
  onRedo?: () => void;
}

const MODE_ICON_PATHS: Record<BuildWandMode, React.ReactNode> = {
  single: <rect x="-7" y="-7" width="14" height="14" rx="1.5" />,
  wand_ext: (
    <>
      <rect x="-8" y="-8" width="7" height="7" rx="1" />
      <rect x="1" y="-8" width="7" height="7" rx="1" />
      <rect x="-8" y="1" width="7" height="7" rx="1" />
      <rect x="1" y="1" width="7" height="7" rx="1" strokeDasharray="2 1.5" />
    </>
  ),
  line: (
    <>
      <line x1="-9" y1="7" x2="9" y2="-7" strokeWidth="2.4" />
      <circle cx="-8" cy="6" r="2.2" fill="currentColor" />
      <circle cx="8" cy="-6" r="2.2" fill="currentColor" />
    </>
  ),
  wall: (
    <>
      <rect x="-8" y="-9" width="16" height="18" rx="1" />
      <line x1="-8" y1="-3" x2="8" y2="-3" />
      <line x1="-8" y1="3" x2="8" y2="3" />
      <line x1="0" y1="-9" x2="0" y2="-3" />
      <line x1="-3" y1="-3" x2="-3" y2="3" />
      <line x1="3" y1="3" x2="3" y2="9" />
    </>
  ),
  wall_drag: (
    <>
      <rect x="-8" y="-8" width="16" height="16" rx="1" strokeDasharray="3 2" />
      <line x1="-6" y1="6" x2="6" y2="-6" strokeWidth="1.8" />
      <circle cx="-6" cy="6" r="1.8" fill="currentColor" />
      <circle cx="6" cy="-6" r="1.8" fill="currentColor" />
    </>
  ),
  floor: (
    <>
      <polygon points="0,-8 10,-2 0,4 -10,-2" />
      <line x1="-5" y1="1" x2="5" y2="-5" opacity="0.7" />
      <line x1="-5" y1="-5" x2="5" y2="1" opacity="0.7" />
    </>
  ),
  floor_drag: (
    <>
      <polygon points="0,-8 10,-2 0,4 -10,-2" strokeDasharray="3 2" />
      <line x1="-6" y1="-2" x2="6" y2="-2" strokeWidth="1.8" />
      <circle cx="-6" cy="-2" r="1.6" fill="currentColor" />
      <circle cx="6" cy="-2" r="1.6" fill="currentColor" />
    </>
  ),
  column: (
    <>
      <rect x="-4" y="-10" width="8" height="20" rx="1" />
      <line x1="-4" y1="-5" x2="4" y2="-5" />
      <line x1="-4" y1="0" x2="4" y2="0" />
      <line x1="-4" y1="5" x2="4" y2="5" />
    </>
  ),
  hollow_box: (
    <>
      <rect x="-8" y="-8" width="16" height="16" rx="1" />
      <rect x="-4" y="-4" width="8" height="8" rx="0.5" strokeDasharray="2 1.5" />
    </>
  ),
  fill_box: (
    <>
      <polygon points="0,-9 9,-4 9,5 0,10 -9,5 -9,-4" />
      <line x1="0" y1="1" x2="0" y2="10" />
      <line x1="0" y1="1" x2="9" y2="-4" />
      <line x1="0" y1="1" x2="-9" y2="-4" />
    </>
  ),
};

export const BuildRadialWheel: React.FC<BuildRadialWheelProps> = ({
  open,
  activeMode,
  hoverIndex,
  wallScale = 3,
  undoCount = 0,
  redoCount = 0,
  onUndo,
  onRedo,
}) => {
  if (!open) return null;

  const size = 436;
  const cx = size / 2;
  const cy = size / 2;
  const innerR = 84;
  const outerR = 188;
  const labelR = (innerR + outerR) / 2;
  const count = BUILD_WAND_MODES.length;
  const step = (Math.PI * 2) / count;
  const hovered = BUILD_WAND_MODES[hoverIndex] ?? BUILD_WAND_MODES[0];

  const wedgePath = (idx: number) => {
    const startAngle = -Math.PI / 2 + idx * step - step / 2 + 0.025;
    const endAngle = -Math.PI / 2 + idx * step + step / 2 - 0.025;
    const x1o = cx + Math.cos(startAngle) * outerR;
    const y1o = cy + Math.sin(startAngle) * outerR;
    const x2o = cx + Math.cos(endAngle) * outerR;
    const y2o = cy + Math.sin(endAngle) * outerR;
    const x2i = cx + Math.cos(endAngle) * innerR;
    const y2i = cy + Math.sin(endAngle) * innerR;
    const x1i = cx + Math.cos(startAngle) * innerR;
    const y1i = cy + Math.sin(startAngle) * innerR;
    return `M ${x1o} ${y1o} A ${outerR} ${outerR} 0 0 1 ${x2o} ${y2o} L ${x2i} ${y2i} A ${innerR} ${innerR} 0 0 0 ${x1i} ${y1i} Z`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none select-none"
      data-testid="build-radial-wheel"
    >
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="drop-shadow-[0_14px_34px_rgba(0,0,0,0.75)]">
          {/* Outer subtle frame ring */}
          <circle cx={cx} cy={cy} r={outerR + 8} fill="none" stroke="rgba(218, 224, 210, 0.2)" strokeWidth="1" />
          <circle cx={cx} cy={cy} r={innerR - 4} fill="rgba(16, 19, 17, 0.88)" stroke="rgba(143, 196, 134, 0.35)" strokeWidth="1.25" />

          {BUILD_WAND_MODES.map((m, idx) => {
            const isHover = idx === hoverIndex;
            const isActive = m.id === activeMode;
            const midAngle = -Math.PI / 2 + idx * step;
            const ix = cx + Math.cos(midAngle) * labelR;
            const iy = cy + Math.sin(midAngle) * labelR;
            return (
              <g key={m.id}>
                <path
                  d={wedgePath(idx)}
                  fill={
                    isHover
                      ? 'rgba(72, 118, 66, 0.9)'
                      : isActive
                        ? 'rgba(42, 62, 42, 0.84)'
                        : 'rgba(20, 23, 21, 0.84)'
                  }
                  stroke={
                    isHover
                      ? '#9be88c'
                      : isActive
                        ? 'rgba(130, 200, 120, 0.65)'
                        : 'rgba(210, 214, 200, 0.22)'
                  }
                  strokeWidth={isHover ? 2 : 1}
                />
                <g
                  transform={`translate(${ix}, ${iy - 9})`}
                  fill="none"
                  stroke={isHover ? '#efffec' : '#c6cec0'}
                  strokeWidth="1.75"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                  className={isHover ? 'text-[#efffec]' : 'text-[#c6cec0]'}
                >
                  {MODE_ICON_PATHS[m.id]}
                </g>
                <text
                  x={ix}
                  y={iy + 17}
                  textAnchor="middle"
                  fill={isHover ? '#f6fff4' : '#b7bfb1'}
                  fontSize="10"
                  fontWeight={isHover ? '700' : '600'}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  letterSpacing="0.06em"
                >
                  {m.shortLabel.toUpperCase()}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Center Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center px-16 text-center pointer-events-none">
          <span className="text-[9px] font-mono tracking-[0.2em] text-emerald-300/80 uppercase">
            Builder Tool
          </span>
          <span className="mt-1 text-sm font-bold tracking-wide text-stone-100 uppercase">
            {hovered.label}
          </span>
          <span className="mt-1 text-[10px] leading-tight text-stone-300/85 max-w-[126px]">
            {hovered.description}
          </span>
          <span className="mt-1.5 inline-flex items-center gap-1 border border-emerald-400/40 bg-emerald-950/60 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-emerald-200 uppercase">
            {hovered.id === 'wall'
              ? `${wallScale}×${wallScale} Panel`
              : hovered.id === 'floor'
                ? `${wallScale}×${wallScale} Deck`
                : hovered.id === 'column'
                  ? `Height ${Math.max(2, wallScale + 1)}`
                  : hovered.id === 'wall_drag'
                    ? `Min H ${Math.max(2, wallScale)}`
                    : hovered.id === 'hollow_box'
                      ? wallScale >= 4
                        ? '5×4×5 Shell'
                        : wallScale === 3
                          ? '3×3×3 Shell'
                          : '3×2×3 Shell'
                      : hovered.id === 'fill_box'
                        ? wallScale >= 4
                          ? '4×4×4 Cube'
                          : wallScale === 3
                            ? '3×3×3 Cube'
                            : '2×2×2 Cube'
                        : hovered.id === 'floor_drag'
                          ? 'Locked Flat'
                          : hovered.id === 'line'
                            ? 'Drag Span'
                            : hovered.id === 'wand_ext'
                              ? 'Match Face'
                              : '1×1 Exact'}
          </span>
          <span className="mt-1.5 text-[7.5px] leading-[1.3] font-mono text-stone-400 tracking-wide uppercase max-w-[120px]">
            Shift+Scroll / [ ] Scale
            <br />
            Release Alt to Select
          </span>
        </div>

        {/* 10-Step Building Undo / Redo Action Strip (also bound to Ctrl+Z / Ctrl+Shift+Z) */}
        <div className="pointer-events-auto absolute -bottom-12 left-1/2 flex -translate-x-1/2 items-center gap-2.5">
          <button
            type="button"
            disabled={undoCount <= 0}
            onMouseDown={(e) => {
              e.stopPropagation();
              onUndo?.();
            }}
            data-testid="build-undo-btn"
            className="flex items-center gap-1.5 whitespace-nowrap border border-[#5a6c56] bg-[#161d17]/95 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#d9f0d4] hover:border-[#9be88c] hover:bg-[#223123] disabled:cursor-not-allowed disabled:border-[#343834] disabled:bg-[#121412]/80 disabled:text-[#666d66] cursor-pointer"
          >
            <span>Undo</span>
            <span className="text-[9px] text-emerald-300/80">Ctrl+Z · {undoCount}/10</span>
          </button>
          <button
            type="button"
            disabled={redoCount <= 0}
            onMouseDown={(e) => {
              e.stopPropagation();
              onRedo?.();
            }}
            data-testid="build-redo-btn"
            className="flex items-center gap-1.5 whitespace-nowrap border border-[#5a6c56] bg-[#161d17]/95 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#d9f0d4] hover:border-[#9be88c] hover:bg-[#223123] disabled:cursor-not-allowed disabled:border-[#343834] disabled:bg-[#121412]/80 disabled:text-[#666d66] cursor-pointer"
          >
            <span>Redo</span>
            <span className="text-[9px] text-emerald-300/80">Ctrl+Shift+Z · {redoCount}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
