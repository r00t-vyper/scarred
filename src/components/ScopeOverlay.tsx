import React from 'react';
import { ScopeType } from '../sim/catalog';
import { isPipScopeVisual } from '../sim/gunplayMetrics';

interface ScopeOverlayProps {
  scopeType: ScopeType;
  scopeVisual?:
    | 'none'
    | 'red_dot'
    | 'holo'
    | 'reflex_green'
    | 'dot_amber'
    | 'holo_cyan'
    | 'reflex_tpost'
    | 'holo_delta'
    | 'scrap_red_dot'
    | 'prism_2x'
    | 'acog_4x'
    | 'hunting_6x'
    | 'sniper_8x'
    | 'nv_ranger'
    | 'thermal_ir';
  isAiming: boolean;
  swayFactor?: number;
  swayOffsetX?: number;
  swayOffsetY?: number;
  rangefinderDistM?: number | null;
  pipActive?: boolean;
  binocularsActive?: boolean;
  binocularsZoom?: number;
  scopeRenderMode?: 'pip' | 'overlay';
  nvgOn?: boolean;
  ambientLux?: number;
}

/**
 * Tactical Scope Overlays.
 * When live 3D Picture-in-Picture scopes or collimated 3D reflex optics are active ('pip' mode),
 * renders ZERO 2D lens/vignette/reticle overlay — strictly one or the other, never both.
 */
export const ScopeOverlay: React.FC<ScopeOverlayProps> = React.memo(({
  scopeType,
  scopeVisual,
  isAiming,
  swayFactor = 1,
  swayOffsetX,
  swayOffsetY,
  rangefinderDistM = null,
  pipActive = false,
  binocularsActive = false,
  binocularsZoom = 4,
  scopeRenderMode = 'pip',
  nvgOn = false,
  ambientLux = 0.5,
}) => {
  const redDotRef = React.useRef<SVGSVGElement | null>(null);
  const reticleRef = React.useRef<SVGGElement | null>(null);
  const grainRef = React.useRef<HTMLDivElement | null>(null);

  const visual =
    scopeVisual && scopeVisual !== 'none'
      ? scopeVisual
      : scopeType === 'red_dot'
        ? 'red_dot'
        : scopeType === 'scout_3x'
          ? 'prism_2x'
          : scopeType === 'hunting_4x'
            ? 'acog_4x'
            : 'none';

  // Apply authoritative coupled sway directly from ScopeSwayController (matching bullet ray!).
  // Zero competing RAF oscillation, zero residual drift on exit.
  React.useEffect(() => {
    if (!isAiming || visual === 'none') {
      if (redDotRef.current) redDotRef.current.style.transform = 'translate(0px, 0px)';
      if (reticleRef.current) reticleRef.current.style.transform = 'translate(0px, 0px)';
      return;
    }
    const sx = Number.isFinite(swayOffsetX) ? (swayOffsetX as number) : 0;
    const sy = Number.isFinite(swayOffsetY) ? (swayOffsetY as number) : 0;
    const tr = `translate(${sx.toFixed(2)}px, ${sy.toFixed(2)}px)`;
    if (redDotRef.current) redDotRef.current.style.transform = tr;
    if (reticleRef.current) reticleRef.current.style.transform = tr;
  }, [isAiming, visual, swayOffsetX, swayOffsetY]);

  // Animate subtle blocky voxel grain on NV / Thermal optics & NVG goggles
  React.useEffect(() => {
    const activeGrain = (isAiming && (visual === 'nv_ranger' || visual === 'thermal_ir')) || nvgOn;
    if (!activeGrain) return;
    const id = window.setInterval(() => {
      if (document.hidden || !grainRef.current) return;
      const ox = (Math.random() * 64) | 0;
      const oy = (Math.random() * 64) | 0;
      grainRef.current.style.backgroundPosition = `${ox}px ${oy}px`;
    }, 75);
    return () => window.clearInterval(id);
  }, [isAiming, visual, nvgOn]);

  const voxelGrainBg =
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' shape-rendering='crispEdges'%3E%3Crect x='1' y='2' width='2' height='2' fill='%23fff' fill-opacity='0.14'/%3E%3Crect x='9' y='1' width='2' height='2' fill='%23000' fill-opacity='0.22'/%3E%3Crect x='5' y='7' width='2' height='2' fill='%23fff' fill-opacity='0.12'/%3E%3Crect x='12' y='10' width='2' height='2' fill='%23000' fill-opacity='0.18'/%3E%3Crect x='2' y='13' width='2' height='2' fill='%23fff' fill-opacity='0.10'/%3E%3Crect x='13' y='4' width='2' height='2' fill='%23fff' fill-opacity='0.09'/%3E%3C/svg%3E\")";

  const clampedLux = Math.max(0, Math.min(1, ambientLux));
  const dayWashAlpha = Math.max(0, (clampedLux - 0.35) / 0.65);

  const renderNvgGoggles = () => {
    if (!nvgOn) return null;
    return (
      <div className="pointer-events-none fixed inset-0 z-19 select-none overflow-hidden" data-testid="nvg-overlay">
        {/* Green phosphor intensifier tint + realistic daylight overexposure washout */}
        <div
          className="fixed inset-0"
          style={{
            background: `radial-gradient(circle at 50% 50%, rgba(${Math.round(70 + dayWashAlpha * 145)}, ${Math.round(235 + dayWashAlpha * 20)}, ${Math.round(115 + dayWashAlpha * 105)}, ${(0.18 + dayWashAlpha * 0.42).toFixed(3)}) 0%, rgba(20, 108, 46, ${(0.28 + dayWashAlpha * 0.2).toFixed(3)}) 58%, rgba(3, 14, 7, 0.88) 100%)`,
          }}
        />
        <div
          ref={!isAiming ? grainRef : undefined}
          className="fixed inset-0"
          style={{
            opacity: 0.48 - dayWashAlpha * 0.25,
            backgroundImage: voxelGrainBg,
            backgroundSize: '30px 30px',
            imageRendering: 'pixelated',
          }}
        />
        {/* Dual-tube overlapping PVS-31 binocular vignette mask */}
        <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="fixed inset-0 h-full w-full">
          <defs>
            <mask id="nvg-binocular-mask">
              <rect width="1600" height="900" fill="white" />
              <circle cx="585" cy="450" r="395" fill="black" />
              <circle cx="1015" cy="450" r="395" fill="black" />
            </mask>
            <radialGradient id="nvg-tube-l" cx="50%" cy="50%" r="50%">
              <stop offset="76%" stopColor="rgba(0,0,0,0)" />
              <stop offset="93%" stopColor="rgba(2,12,5,0.58)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.98)" />
            </radialGradient>
            <radialGradient id="nvg-tube-r" cx="50%" cy="50%" r="50%">
              <stop offset="76%" stopColor="rgba(0,0,0,0)" />
              <stop offset="93%" stopColor="rgba(2,12,5,0.58)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.98)" />
            </radialGradient>
          </defs>
          <rect width="1600" height="900" fill="rgba(2,5,3,0.95)" mask="url(#nvg-binocular-mask)" />
          <circle cx="585" cy="450" r="395" fill="url(#nvg-tube-l)" />
          <circle cx="1015" cy="450" r="395" fill="url(#nvg-tube-r)" />
        </svg>
        {/* Subtle bottom-left mode tag */}
        <div className="fixed bottom-4 left-4 flex items-center gap-2 border border-[#245934]/80 bg-[#07140c]/85 px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] text-[#7dff9f]">
          <span>PVS-31 NVG</span>
          <span className="text-[#3e7d50]">|</span>
          <span>{clampedLux > 0.6 ? 'HI-LUX' : 'GAIN MAX'}</span>
          <span className="text-[#3e7d50]">|</span>
          <span className="text-[#b8f7c8]">[N]</span>
        </div>
      </div>
    );
  };

  if (binocularsActive) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden" data-testid="binoculars-overlay">
        {/* Subtle etched mil-dot rangefinder reticle centered inside the magnified PiP lenses */}
        <svg viewBox="0 0 1000 562" className="fixed inset-0 h-full w-full">
          <g stroke="rgba(22, 26, 22, 0.85)" strokeWidth="1.4" fill="none">
            <line x1="408" y1="281" x2="482" y2="281" />
            <line x1="518" y1="281" x2="592" y2="281" />
            <line x1="500" y1="210" x2="500" y2="263" />
            <line x1="500" y1="299" x2="500" y2="352" />
            {[-64, -42, -20, 20, 42, 64].map((ox) => (
              <line key={`bx${ox}`} x1={500 + ox} y1={ox % 42 === 0 ? 275 : 277} x2={500 + ox} y2={ox % 42 === 0 ? 287 : 285} />
            ))}
            {[-52, -32, 32, 52].map((oy) => (
              <line key={`by${oy}`} x1={oy % 52 === 0 ? 494 : 496} y1={281 + oy} x2={oy % 52 === 0 ? 506 : 504} y2={281 + oy} />
            ))}
          </g>
          <g stroke="rgba(242, 202, 118, 0.9)" strokeWidth="1.1" fill="none">
            <circle cx="500" cy="281" r="2.2" fill="rgba(242, 202, 118, 0.85)" />
            <line x1="487" y1="281" x2="495" y2="281" />
            <line x1="505" y1="281" x2="513" y2="281" />
            <line x1="500" y1="268" x2="500" y2="276" />
            <line x1="500" y1="286" x2="500" y2="294" />
          </g>
        </svg>
        {/* Crisp top-center optical readout & live laser rangefinder */}
        <div className="fixed top-6 left-1/2 flex -translate-x-1/2 items-center gap-3 border border-[#5e5642]/80 bg-[#0d100e]/88 px-3 py-1 font-mono text-[11px] tracking-[0.18em] text-[#e6c885]">
          <span>BINO {binocularsZoom}×</span>
          <span className="text-[#4a544a]">|</span>
          <span>{rangefinderDistM !== null ? `${rangefinderDistM.toFixed(1)}m` : '---.-m'}</span>
          <span className="text-[#4a544a]">|</span>
          <span className="text-[10px] text-[#aeb8ae]">SCROLL ZOOM</span>
        </div>
        {renderNvgGoggles()}
      </div>
    );
  }

  if (!isAiming || visual === 'none') return renderNvgGoggles();

  // Live 3D Picture-in-Picture scope renders real magnified view, black vignette & reticle directly on the optic lens!
  // Strictly ONE or the OTHER: ZERO 2D vignette/overlay ever draws in 'pip' mode.
  if (scopeRenderMode === 'pip' && isPipScopeVisual(visual)) {
    if (rangefinderDistM === null || !pipActive) return null;
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 border border-[#6e523a] bg-[#120f0d]/92 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.18em] text-[#e6be75]">
          {rangefinderDistM.toFixed(1)}m
        </div>
      </div>
    );
  }

  // Non-magnified reflex/holo sights:
  // - In 'pip' mode, use the realistic 3D collimated reticle rendered right inside the weapon optic glass (no 2D overlay!).
  // - In 'overlay' mode, render the classic 2D SVG sight overlay.
  const isReflexOrHolo =
    visual === 'red_dot' ||
    visual === 'holo' ||
    visual === 'reflex_green' ||
    visual === 'dot_amber' ||
    visual === 'holo_cyan' ||
    visual === 'reflex_tpost' ||
    visual === 'holo_delta' ||
    visual === 'scrap_red_dot';
  if (isReflexOrHolo) {
    if (scopeRenderMode === 'pip') {
      if (rangefinderDistM === null) return null;
      return (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 border border-[#6e523a] bg-[#120f0d]/92 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.18em] text-[#e6be75]">
            {rangefinderDistM.toFixed(1)}m
          </div>
        </div>
      );
    }
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        <svg ref={redDotRef} width="240" height="240" viewBox="0 0 240 240" className="opacity-95 will-change-transform">
          {visual === 'holo' ? (
            <>
              <circle cx="120" cy="120" r="28" fill="none" stroke="#ff453a" strokeWidth="1.9" opacity="0.82" />
              <line x1="120" y1="84" x2="120" y2="95" stroke="#ff453a" strokeWidth="1.8" opacity="0.9" />
              <line x1="120" y1="145" x2="120" y2="156" stroke="#ff453a" strokeWidth="1.8" opacity="0.9" />
              <line x1="84" y1="120" x2="95" y2="120" stroke="#ff453a" strokeWidth="1.8" opacity="0.9" />
              <line x1="145" y1="120" x2="156" y2="120" stroke="#ff453a" strokeWidth="1.8" opacity="0.9" />
              <circle cx="120" cy="120" r="2.2" fill="#ff6658" />
            </>
          ) : visual === 'reflex_green' ? (
            <>
              <path d="M 120 112 L 111 127 L 120 123 L 129 127 Z" fill="#4eff8a" stroke="#113d20" strokeWidth="0.8" />
              <circle cx="120" cy="120" r="24" fill="none" stroke="#4eff8a" strokeWidth="1.0" opacity="0.34" />
            </>
          ) : visual === 'dot_amber' ? (
            <>
              <line x1="94" y1="120" x2="111" y2="120" stroke="#ffb340" strokeWidth="1.5" opacity="0.72" />
              <line x1="129" y1="120" x2="146" y2="120" stroke="#ffb340" strokeWidth="1.5" opacity="0.72" />
              <circle cx="120" cy="120" r="3.0" fill="#ffbf47" />
              <circle cx="120" cy="120" r="7" fill="none" stroke="#ffb340" strokeWidth="0.9" opacity="0.35" />
            </>
          ) : visual === 'holo_cyan' ? (
            <>
              <polygon points="120,90 150,120 120,150 90,120" fill="none" stroke="#45f0ff" strokeWidth="1.5" opacity="0.78" />
              <circle cx="120" cy="120" r="19" fill="none" stroke="#45f0ff" strokeWidth="1.2" opacity="0.62" />
              <circle cx="120" cy="120" r="2.2" fill="#9cf8ff" />
            </>
          ) : visual === 'reflex_tpost' ? (
            <>
              <line x1="96" y1="120" x2="114" y2="120" stroke="#5dff7d" strokeWidth="1.8" opacity="0.88" />
              <line x1="126" y1="120" x2="144" y2="120" stroke="#5dff7d" strokeWidth="1.8" opacity="0.88" />
              <line x1="120" y1="125" x2="120" y2="146" stroke="#5dff7d" strokeWidth="2.0" opacity="0.9" />
              <circle cx="120" cy="120" r="2.3" fill="#8dff9f" />
            </>
          ) : visual === 'holo_delta' ? (
            <>
              <polygon points="120,108 134,132 106,132" fill="none" stroke="#ffd25a" strokeWidth="1.8" opacity="0.88" />
              <line x1="120" y1="88" x2="120" y2="100" stroke="#ffd25a" strokeWidth="1.4" opacity="0.65" />
              <circle cx="120" cy="112" r="2.2" fill="#ffe48c" />
            </>
          ) : visual === 'scrap_red_dot' ? (
            <>
              <circle cx="120" cy="120" r="22" fill="none" stroke="#ff5e3a" strokeWidth="1.1" strokeDasharray="8 6" opacity="0.52" />
              <line x1="115" y1="120" x2="125" y2="120" stroke="#ff5230" strokeWidth="1.2" opacity="0.7" />
              <line x1="120" y1="115" x2="120" y2="125" stroke="#ff5230" strokeWidth="1.2" opacity="0.7" />
              <circle cx="120" cy="120" r="3.4" fill="#ff3e24" />
            </>
          ) : (
            <>
              <circle cx="120" cy="120" r="20" fill="none" stroke="#ff3b30" strokeWidth="1.0" opacity="0.34" />
              <circle cx="120" cy="120" r="2.8" fill="#ff3b30" />
            </>
          )}
        </svg>
        {rangefinderDistM !== null && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 border border-[#6e523a] bg-[#120f0d]/92 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.18em] text-[#e6be75]">
            {rangefinderDistM.toFixed(1)}m
          </div>
        )}
      </div>
    );
  }

  const isNv = visual === 'nv_ranger';
  const isThermal = visual === 'thermal_ir';
  const isSniper = visual === 'sniper_8x';
  const isHunting6x = visual === 'hunting_6x';
  const isAcog = visual === 'acog_4x';
  const isBoxedMil = isSniper || isHunting6x || isAcog;

  const apertureR = isSniper || isHunting6x ? 388 : isAcog || isNv || isThermal ? 372 : 345;
  const magBadge = isThermal
    ? '4.0× THERMAL'
    : isNv
      ? '3.5× NV'
      : isSniper
        ? '8.0×'
        : isHunting6x
          ? '6.0×'
          : isAcog
            ? '4.8×'
            : '2.0×';

  const reticleStroke = isThermal ? '#f2f7ff' : isNv ? '#76ff9c' : '#080b0d';
  const accentColor = isThermal ? '#ff7d3b' : isNv ? '#b2ffc7' : '#e55a3e';

  return (
    <>
      {renderNvgGoggles()}
      <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Real Night Vision / Thermal optical glass filter + blocky voxel grain */}
      {isNv && (
        <>
          <div
            className="fixed inset-0"
            style={{
              background: `radial-gradient(circle at 50% 50%, rgba(${Math.round(62 + dayWashAlpha * 165)}, ${Math.round(232 + dayWashAlpha * 23)}, ${Math.round(118 + dayWashAlpha * 115)}, ${(0.18 + dayWashAlpha * 0.45).toFixed(3)}) 0%, rgba(16, 86, 40, ${(0.34 + dayWashAlpha * 0.22).toFixed(3)}) 56%, rgba(3, 12, 6, 0.96) 100%)`,
            }}
          />
          <div
            ref={grainRef}
            className="fixed inset-0"
            style={{
              opacity: 0.6 - dayWashAlpha * 0.28,
              backgroundImage: voxelGrainBg,
              backgroundSize: '32px 32px',
              imageRendering: 'pixelated',
            }}
          />
        </>
      )}
      {isThermal && (
        <>
          <div
            className="fixed inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(45, 72, 110, 0.16) 0%, rgba(18, 28, 48, 0.42) 56%, rgba(4, 6, 12, 0.97) 100%)',
            }}
          />
          <div
            ref={grainRef}
            className="fixed inset-0 opacity-75"
            style={{
              backgroundImage: voxelGrainBg,
              backgroundSize: '28px 28px',
              imageRendering: 'pixelated',
            }}
          />
        </>
      )}

      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        <defs>
          <mask id="scope-cod-aperture">
            <rect width="1600" height="900" fill="white" />
            <circle cx="800" cy="450" r={apertureR} fill="black" />
          </mask>
          <radialGradient id="scope-cod-vignette" cx="50%" cy="50%" r="50%">
            <stop offset="78%" stopColor="rgba(0,0,0,0)" />
            <stop offset="93%" stopColor="rgba(6,10,12,0.52)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.98)" />
          </radialGradient>
        </defs>

        {/* Full matte-black outer surround (CoD-style scope housing) */}
        <rect width="1600" height="900" fill="#000000" mask="url(#scope-cod-aperture)" />

        {/* Inner lens bevel & glass vignette */}
        <circle
          cx="800"
          cy="450"
          r={apertureR}
          fill="url(#scope-cod-vignette)"
          stroke={isThermal ? '#2d3b4d' : isNv ? '#1c4227' : '#181c20'}
          strokeWidth="8"
        />

        {/* Subtle rangefinder distance tag at top-left outside lens */}
        {rangefinderDistM !== null && (
          <text
            x="210"
            y="88"
            fill={isNv ? '#76ff9c' : isThermal ? '#ffb36e' : '#e6e2d8'}
            fontFamily="monospace"
            fontSize="24"
            fontWeight="700"
            opacity="0.9"
          >
            {Math.round(rangefinderDistM)}m
          </text>
        )}

        {/* Swaying reticle group — matches live bullet direction */}
        <g ref={reticleRef} className="will-change-transform">
          {isBoxedMil ? (
            <>
              {/* CoD-style hollow boxed outer stadia bars */}
              <rect x="445" y="440" width="215" height="20" fill="none" stroke={reticleStroke} strokeWidth="2.4" />
              <rect x="940" y="440" width="215" height="20" fill="none" stroke={reticleStroke} strokeWidth="2.4" />
              <rect x="790" y="128" width="20" height="198" fill="none" stroke={reticleStroke} strokeWidth="2.4" />
              <rect x="790" y="574" width="20" height="198" fill="none" stroke={reticleStroke} strokeWidth="2.4" />

              {/* Top magnification pill box inside scope matching CoD reference */}
              <rect x="760" y="92" width="80" height="30" fill="rgba(16,18,20,0.45)" stroke={reticleStroke} strokeWidth="2.2" />
              <text
                x="800"
                y="114"
                textAnchor="middle"
                fill={reticleStroke}
                fontFamily="monospace"
                fontSize="18"
                fontWeight="700"
              >
                {magBadge}
              </text>

              {/* Center fine crosshairs */}
              <line x1="660" y1="450" x2="940" y2="450" stroke={reticleStroke} strokeWidth="1.9" />
              <line x1="800" y1="326" x2="800" y2="574" stroke={reticleStroke} strokeWidth="1.9" />

              {/* Fine horizontal & vertical mil ticks */}
              {[-112, -84, -56, -28, 28, 56, 84, 112].map((off) => (
                <g key={`mil-${off}`}>
                  <line x1={800 + off} y1="443" x2={800 + off} y2="457" stroke={reticleStroke} strokeWidth="1.8" />
                  <line x1="793" y1={450 + off} x2="807" y2={450 + off} stroke={reticleStroke} strokeWidth="1.8" />
                </g>
              ))}

              {/* Stadiametric Rangefinder curve in lower-left quadrant (2 4 6 8 10) */}
              <g opacity="0.92">
                <line x1="615" y1="704" x2="778" y2="704" stroke={reticleStroke} strokeWidth="2" />
                <line x1="628" y1="600" x2="674" y2="600" stroke={reticleStroke} strokeWidth="2" />
                <line x1="674" y1="646" x2="716" y2="646" stroke={reticleStroke} strokeWidth="2" />
                <line x1="716" y1="668" x2="754" y2="668" stroke={reticleStroke} strokeWidth="2" />
                <line x1="754" y1="680" x2="788" y2="680" stroke={reticleStroke} strokeWidth="2" />
                {([
                  [636, '2'],
                  [676, '4'],
                  [718, '6'],
                  [756, '8'],
                  [790, '10'],
                ] as const).map(([tx, lbl]) => (
                  <text
                    key={lbl}
                    x={tx}
                    y="726"
                    textAnchor="middle"
                    fill={reticleStroke}
                    fontFamily="monospace"
                    fontSize="16"
                    fontWeight="700"
                  >
                    {lbl}
                  </text>
                ))}
              </g>
            </>
          ) : isThermal ? (
            <>
              {/* Thermal FLIR white-hot bracket reticle */}
              <path d="M 735 450 L 778 450 M 822 450 L 865 450 M 800 385 L 800 428 M 800 472 L 800 515" stroke="#f5f8ff" strokeWidth="2.2" />
              <path d="M 650 350 L 650 382 M 650 350 L 682 350 M 950 350 L 950 382 M 950 350 L 918 350 M 650 550 L 650 518 M 650 550 L 682 550 M 950 550 L 950 518 M 950 550 L 918 550" stroke="#9ec0ff" strokeWidth="2" fill="none" opacity="0.72" />
              <circle cx="800" cy="450" r="3" fill="#ff7d3b" />
              <text x="800" y="138" textAnchor="middle" fill="#dcebff" fontFamily="monospace" fontSize="18" fontWeight="700">
                WHOT · {magBadge}
              </text>
            </>
          ) : (
            <>
              {/* Prism 2x / NV Ranger crisp duplex reticle */}
              <line x1={800 - apertureR + 12} y1="450" x2="670" y2="450" stroke={reticleStroke} strokeWidth="4.4" />
              <line x1="930" y1="450" x2={800 + apertureR - 12} y2="450" stroke={reticleStroke} strokeWidth="4.4" />
              <line x1="800" y1={450 - apertureR + 12} x2="800" y2="320" stroke={reticleStroke} strokeWidth="4.4" />
              <line x1="800" y1="580" x2="800" y2={450 + apertureR - 12} stroke={reticleStroke} strokeWidth="4.4" />
              <line x1="670" y1="450" x2="930" y2="450" stroke={reticleStroke} strokeWidth="1.7" />
              <line x1="800" y1="320" x2="800" y2="580" stroke={reticleStroke} strokeWidth="1.7" />
              {[-105, -70, -35, 35, 70, 105].map((off) => (
                <g key={`nv-${off}`}>
                  <circle cx={800 + off} cy="450" r="2.2" fill={reticleStroke} />
                  <line x1="793" y1={450 + off} x2="807" y2={450 + off} stroke={reticleStroke} strokeWidth="1.6" />
                </g>
              ))}
              <text x="800" y="138" textAnchor="middle" fill={reticleStroke} fontFamily="monospace" fontSize="18" fontWeight="700">
                {magBadge}
              </text>
            </>
          )}
          <circle cx="800" cy="450" r="2.4" fill={accentColor} opacity="0.95" />
        </g>
      </svg>

      {/* Bottom slim telemetry strip outside lens */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-4 border border-[#2c2f33] bg-[#0b0d0f]/92 px-3 py-1 font-mono text-[10px] tracking-[0.18em] text-[#c7c2b8]">
        <span className={isNv ? 'text-[#76ff9c]' : isThermal ? 'text-[#ff9c54]' : ''}>{magBadge}</span>
        <span className="text-[#4a5258]">|</span>
        <span>SWAY {(swayFactor * 100).toFixed(0)}%</span>
        {rangefinderDistM !== null && (
          <>
            <span className="text-[#4a5258]">|</span>
            <span className="text-[#8fd3f5]">{rangefinderDistM.toFixed(1)}m</span>
          </>
        )}
      </div>
      </div>
    </>
  );
});
