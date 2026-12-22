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
  scopeRenderMode?: 'pip' | 'overlay';
}

/**
 * CoD-style Tactical Scope Overlays with matte-black blocked surroundings,
 * glass vignette, boxed stadia bars, stadiametric rangefinder, voxel grain,
 * coupled reticle/bullet sway, Night Vision phosphor tube, and Thermal/IR FLIR mode.
 * When live 3D Picture-in-Picture scopes are active, defers lens/vignette/reticle
 * directly to the 3D ocular glass shader and renders only the rangefinder pill.
 */
export const ScopeOverlay: React.FC<ScopeOverlayProps> = ({
  scopeType,
  scopeVisual,
  isAiming,
  swayFactor = 1,
  swayOffsetX,
  swayOffsetY,
  rangefinderDistM = null,
  pipActive = false,
  scopeRenderMode = 'pip',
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

  // Animate subtle blocky voxel grain on NV / Thermal optics
  React.useEffect(() => {
    if (!isAiming || (visual !== 'nv_ranger' && visual !== 'thermal_ir')) return;
    const id = window.setInterval(() => {
      if (grainRef.current) {
        const ox = Math.floor(Math.random() * 64);
        const oy = Math.floor(Math.random() * 64);
        grainRef.current.style.backgroundPosition = `${ox}px ${oy}px`;
      }
    }, 65);
    return () => window.clearInterval(id);
  }, [isAiming, visual]);

  if (!isAiming || visual === 'none') return null;

  // Live 3D Picture-in-Picture scope renders real magnified view, black vignette & reticle directly on the optic lens!
  // Strictly enforce ONE or the OTHER: never fall through to the 2D overlay scope while pipActive ramps up.
  if (scopeRenderMode === 'pip' && isPipScopeVisual(visual)) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        <div
          className="fixed inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, transparent 0%, transparent 32%, rgba(6,8,10,0.22) 54%, rgba(3,4,6,0.58) 100%)',
          }}
        />
        {rangefinderDistM !== null && pipActive && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 border border-[#6e523a] bg-[#120f0d]/92 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.18em] text-[#e6be75]">
            {rangefinderDistM.toFixed(1)}m
          </div>
        )}
      </div>
    );
  }

  // Non-magnified reflex/holo sights:
  // - In 'pip' mode, use the realistic 3D collimated reticle rendered right inside the weapon optic glass (no 2D overlay!).
  // - In 'overlay' mode, render the classic 2D SVG sight overlay.
  if (visual === 'red_dot' || visual === 'holo' || visual === 'reflex_green') {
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
    const isHolo = visual === 'holo';
    const isGreen = visual === 'reflex_green';
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        <svg ref={redDotRef} width="240" height="240" viewBox="0 0 240 240" className="opacity-95 will-change-transform">
          {isHolo ? (
            <>
              <circle cx="120" cy="120" r="28" fill="none" stroke="#ff453a" strokeWidth="1.9" opacity="0.82" />
              <line x1="120" y1="84" x2="120" y2="95" stroke="#ff453a" strokeWidth="1.8" opacity="0.9" />
              <line x1="120" y1="145" x2="120" y2="156" stroke="#ff453a" strokeWidth="1.8" opacity="0.9" />
              <line x1="84" y1="120" x2="95" y2="120" stroke="#ff453a" strokeWidth="1.8" opacity="0.9" />
              <line x1="145" y1="120" x2="156" y2="120" stroke="#ff453a" strokeWidth="1.8" opacity="0.9" />
              <circle cx="120" cy="120" r="2.2" fill="#ff6658" />
            </>
          ) : isGreen ? (
            <>
              <path d="M 120 112 L 111 127 L 120 123 L 129 127 Z" fill="#4eff8a" stroke="#113d20" strokeWidth="0.8" />
              <circle cx="120" cy="120" r="24" fill="none" stroke="#4eff8a" strokeWidth="1.0" opacity="0.34" />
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
    ? '4.0× FLIR'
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

  // Crisp blocky voxel-grain SVG data pattern for NV & Thermal optics
  const voxelGrainBg =
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' shape-rendering='crispEdges'%3E%3Crect x='1' y='2' width='2' height='2' fill='%23fff' fill-opacity='0.14'/%3E%3Crect x='9' y='1' width='2' height='2' fill='%23000' fill-opacity='0.22'/%3E%3Crect x='5' y='7' width='2' height='2' fill='%23fff' fill-opacity='0.12'/%3E%3Crect x='12' y='10' width='2' height='2' fill='%23000' fill-opacity='0.18'/%3E%3Crect x='2' y='13' width='2' height='2' fill='%23fff' fill-opacity='0.10'/%3E%3Crect x='13' y='4' width='2' height='2' fill='%23fff' fill-opacity='0.09'/%3E%3C/svg%3E\")";

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Real Night Vision / Thermal optical glass filter + blocky voxel grain */}
      {isNv && (
        <>
          <div
            className="fixed inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(62, 232, 118, 0.16) 0%, rgba(16, 86, 40, 0.34) 56%, rgba(3, 12, 6, 0.96) 100%)',
            }}
          />
          <div
            ref={grainRef}
            className="fixed inset-0 opacity-60"
            style={{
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
  );
};
