import React from 'react';
import { ScopeType } from '../sim/catalog';

interface ScopeOverlayProps {
  scopeType: ScopeType;
  scopeVisual?: 'none' | 'red_dot' | 'holo' | 'prism_2x' | 'acog_4x' | 'sniper_8x' | 'nv_ranger';
  isAiming: boolean;
  swayFactor?: number;
  rangefinderDistM?: number | null;
}

/**
 * Tactical Scoped Aiming Overlay (Red Dot, Holo, 2x Prism, 4x ACOG, 8x Sniper, NV Ranger)
 * Drives physical subtle breathing/tremor reticle sway from `swayFactor`.
 */
export const ScopeOverlay: React.FC<ScopeOverlayProps> = ({
  scopeType,
  scopeVisual,
  isAiming,
  swayFactor = 1,
  rangefinderDistM = null,
}) => {
  const redDotRef = React.useRef<SVGSVGElement | null>(null);
  const reticleRef = React.useRef<SVGGElement | null>(null);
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

  React.useEffect(() => {
    if (!isAiming || visual === 'none') return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) * 0.001;
      const amp = Math.max(0.5, Math.min(18, swayFactor * 3.2));
      const x = Math.sin(t * 1.37) * amp + Math.sin(t * 2.91) * amp * 0.25;
      const y = Math.cos(t * 1.13) * amp * 0.8 + Math.sin(t * 3.43) * amp * 0.2;
      const tr = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (redDotRef.current) redDotRef.current.style.transform = tr;
      if (reticleRef.current) reticleRef.current.style.transform = tr;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isAiming, visual, swayFactor]);

  if (!isAiming || visual === 'none') return null;

  if (visual === 'red_dot' || visual === 'holo') {
    const isHolo = visual === 'holo';
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        <svg ref={redDotRef} width="240" height="240" viewBox="0 0 240 240" className="opacity-92 will-change-transform">
          {isHolo ? (
            <>
              <circle cx="120" cy="120" r="28" fill="none" stroke="#ff453a" strokeWidth="1.8" opacity="0.78" />
              <line x1="120" y1="84" x2="120" y2="95" stroke="#ff453a" strokeWidth="1.8" opacity="0.88" />
              <line x1="120" y1="145" x2="120" y2="156" stroke="#ff453a" strokeWidth="1.8" opacity="0.88" />
              <line x1="84" y1="120" x2="95" y2="120" stroke="#ff453a" strokeWidth="1.8" opacity="0.88" />
              <line x1="145" y1="120" x2="156" y2="120" stroke="#ff453a" strokeWidth="1.8" opacity="0.88" />
              <circle cx="120" cy="120" r="2.2" fill="#ff5548" />
            </>
          ) : (
            <>
              <circle cx="120" cy="120" r="20" fill="none" stroke="#ff3b30" strokeWidth="1.0" opacity="0.32" />
              <circle cx="120" cy="120" r="2.8" fill="#ff3b30" />
            </>
          )}
        </svg>
        {rangefinderDistM !== null && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 border border-[#6e523a] bg-[#120f0d]/90 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.18em] text-[#e6be75]">
            {rangefinderDistM.toFixed(1)}m
          </div>
        )}
      </div>
    );
  }

  const isNv = visual === 'nv_ranger';
  const isSniper = visual === 'sniper_8x';
  const isAcog = visual === 'acog_4x';
  const apertureR = isSniper ? 372 : isAcog || isNv ? 355 : 326;
  const zoomLabel = isNv
    ? '3.5× NV RANGER OPTIC'
    : isSniper
      ? '8.0× LONG-RANGE MIL-DOT'
      : isAcog
        ? '4.0× MARKSMAN OPTIC'
        : '2.0× PRISM DUPLEX';
  const reticleCol = isNv ? '#76ff9c' : '#090c0f';
  const accentDot = isNv ? '#b2ffc7' : '#e55a3e';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Subtle phosphor green night-vision glass tint */}
      {isNv && (
        <div
          className="fixed inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(74, 214, 114, 0.14) 0%, rgba(16, 78, 38, 0.34) 55%, rgba(4, 12, 7, 0.94) 100%)',
          }}
        />
      )}
      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        <defs>
          <mask id="scope-aperture">
            <rect width="1600" height="900" fill="white" />
            <circle cx="800" cy="450" r={apertureR} fill="black" />
          </mask>
          <radialGradient id="scope-lens-edge" cx="50%" cy="50%" r="50%">
            <stop offset="80%" stopColor="rgba(0,0,0,0)" />
            <stop offset="95%" stopColor="rgba(6,8,10,0.52)" />
            <stop offset="100%" stopColor="rgba(4,6,8,0.96)" />
          </radialGradient>
        </defs>

        {/* Outer scope housing */}
        <rect width="1600" height="900" fill="#050709" mask="url(#scope-aperture)" opacity="0.97" />

        {/* Subtle inner optical tube rim */}
        <circle
          cx="800"
          cy="450"
          r={apertureR}
          fill="url(#scope-lens-edge)"
          stroke={isNv ? '#1c3b24' : '#1b2228'}
          strokeWidth="6"
        />

        {/* Physically swaying reticle group */}
        <g ref={reticleRef} className="will-change-transform">
          {isAcog ? (
            <>
              {/* Chevron BDC ACOG Reticle */}
              <path d="M 800 444 L 788 462 M 800 444 L 812 462" stroke={accentDot} strokeWidth="2.8" fill="none" />
              <line x1="800" y1="464" x2="800" y2="660" stroke={reticleCol} strokeWidth="2.1" />
              <line x1="470" y1="450" x2="770" y2="450" stroke={reticleCol} strokeWidth="2.1" />
              <line x1="830" y1="450" x2="1130" y2="450" stroke={reticleCol} strokeWidth="2.1" />
              {[495, 535, 575, 615].map((y, idx) => (
                <line key={y} x1={800 - (14 + idx * 4)} y1={y} x2={800 + (14 + idx * 4)} y2={y} stroke={reticleCol} strokeWidth="1.6" />
              ))}
            </>
          ) : (
            <>
              {/* Thick outer duplex stadia posts */}
              <line x1={800 - apertureR} y1="450" x2="660" y2="450" stroke={reticleCol} strokeWidth="4.2" />
              <line x1="940" y1="450" x2={800 + apertureR} y2="450" stroke={reticleCol} strokeWidth="4.2" />
              <line x1="800" y1={450 - apertureR} x2="800" y2="310" stroke={reticleCol} strokeWidth="4.2" />
              <line x1="800" y1="590" x2="800" y2={450 + apertureR} stroke={reticleCol} strokeWidth="4.2" />

              {/* Fine center hairlines */}
              <line x1="660" y1="450" x2="940" y2="450" stroke={reticleCol} strokeWidth={isNv ? 1.5 : 1.25} />
              <line x1="800" y1="310" x2="800" y2="590" stroke={reticleCol} strokeWidth={isNv ? 1.5 : 1.25} />

              {/* Mil-dot / range ticks */}
              {(isSniper ? [-140, -105, -70, -35, 35, 70, 105, 140] : [-110, -75, -40, 40, 75, 110]).map((offset) => (
                <g key={`x-${offset}`}>
                  <circle cx={800 + offset} cy="450" r="2.2" fill={reticleCol} />
                  <line x1="793" y1={450 + offset} x2="807" y2={450 + offset} stroke={reticleCol} strokeWidth="1.5" />
                </g>
              ))}
              <circle cx="800" cy="450" r="2.2" fill={accentDot} opacity="0.9" />
            </>
          )}
        </g>
      </svg>

      {/* Bottom scope elevation readout */}
      <div className="absolute bottom-8 left-1/2 flex -translate-x-1/2 items-center gap-4 border border-[#3d332c] bg-[#120f0d]/92 px-3 py-1 font-mono text-[10px] tracking-[0.18em] text-[#c7b9a6]">
        <span className={isNv ? 'text-[#76ff9c]' : ''}>{zoomLabel}</span>
        <span className="text-[#5e6a72]">|</span>
        <span>SWAY {(swayFactor * 100).toFixed(0)}%</span>
        {rangefinderDistM !== null && (
          <>
            <span className="text-[#5e6a72]">|</span>
            <span className="text-[#8fd3f5]">{rangefinderDistM.toFixed(1)}m</span>
          </>
        )}
        <span className="text-[#5e6a72]">|</span>
        <span className="text-[#d4a259]">HOLD RMB</span>
      </div>
    </div>
  );
};
