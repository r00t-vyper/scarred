import React, { useMemo } from 'react';
import {
  Smartphone,
  Backpack,
  Grid2x2,
  Flashlight,
  Maximize2,
  Volume2,
  VolumeX,
  Pause,
  Watch,
  Wind,
  Thermometer,
  Droplets,
  AlertTriangle,
  Radio,
  Camera,
} from 'lucide-react';
import { GameSettings, HudSnapshot } from '../sim/uiTypes';
import { getOverallHealthPercent } from '../sim/character';
import { getPingColorCss } from '../sim/teams';
import { getItemIconUrl } from '../sim/itemIcons';
import {
  getIsometricItemIconUrl,
  getIsometricModelIconUrl,
  resolveIsoShapeForBlockName,
  resolveIsoShapeForModelKind,
  resolveIsoStyleForItem,
  subscribeIsoIconReady,
} from '../sim/isoIcons';
import { HANDHELD_LIGHTS } from '../sim/progression';
import { createPixelBloodOverlayDataUrl, createPixelGoreSplashDataUrl } from '../engine/decals';
import { subscribeHudPulse, type HudPulseState } from '../engine/hudPulseBus';
import {
  COMPASS_VISIBLE_HALF_ARC_DEG,
  SUPPLY_DROP_MARKER_CSS,
  WAYPOINT_MARKER_CSS,
  formatCardinalHeading,
  getClampedCompassOffsetDeg,
  getVisibleCompassOffsetDeg,
} from '../sim/teams';
import { ControllerLegendBar, XboxGlyph } from './XboxGlyph';
import { formatKeyCode, resolveKeybindings } from '../sim/keybindings';

interface PlayingHudProps {
  hud: HudSnapshot;
  settings: GameSettings;
  muted: boolean;
  tilePreviews: string[];
  onToggleMap: () => void;
  onToggleNotepad: () => void;
  onTogglePda?: () => void;
  onToggleDrawer: () => void;
  onToggleBlockPicker: () => void;
  onToggleLight: () => void;
  onToggleFullscreen: () => void;
  onToggleMute: () => void;
  onCycleCameraMode?: () => void;
  onPause: () => void;
  onSelectHotbarIndex: (index: number) => void;
  chatOpen?: boolean;
  chatDraft?: string;
  onOpenChat?: () => void;
  onCloseChat?: () => void;
  onChatDraftChange?: (val: string) => void;
  onSubmitChat?: () => void;
}

const COMPASS_LABELS: Array<{ deg: number; label: string }> = [
  { deg: 0, label: 'N' },
  { deg: 45, label: 'NE' },
  { deg: 90, label: 'E' },
  { deg: 135, label: 'SE' },
  { deg: 180, label: 'S' },
  { deg: 225, label: 'SW' },
  { deg: 270, label: 'W' },
  { deg: 315, label: 'NW' },
];

const COMPASS_TICKS: number[] = Array.from({ length: 72 }, (_, i) => i * 5);

function zoneColor(hpPct: number, bleeding: boolean): string {
  if (bleeding) return '#e04f46';
  if (hpPct < 0.35) return '#d95848';
  if (hpPct < 0.72) return '#d99e48';
  return '#74a86e';
}

function renderPromptWithGlyphs(prompt: string, isController: boolean): React.ReactNode {
  if (!isController || !prompt.includes('[F]')) return prompt;
  const parts = prompt.split('[F]');
  return (
    <span className="inline-flex items-center gap-1">
      {parts.map((part, idx) => (
        <React.Fragment key={idx}>
          {part}
          {idx < parts.length - 1 && <XboxGlyph glyph="X" size={14} />}
        </React.Fragment>
      ))}
    </span>
  );
}

const PIXELATED_STYLE: React.CSSProperties = { imageRendering: 'pixelated' };
const TEXT_SHADOW_SOFT: React.CSSProperties = { textShadow: '0 1px 4px rgba(0,0,0,0.98)' };
const TEXT_SHADOW_STRONG: React.CSSProperties = {
  textShadow: '0 2px 10px rgba(0,0,0,0.98), 0 0 18px rgba(240,200,120,0.3)',
};
const HITMARKER_POS_STYLE: React.CSSProperties = { left: -14, top: -14 };

const HudPulseLayers = React.memo<{ goreSplashUrls: string[] }>(({ goreSplashUrls }) => {
  const shotRef = React.useRef<HTMLDivElement | null>(null);
  const adsRef = React.useRef<HTMLDivElement | null>(null);
  const chromWrapRef = React.useRef<HTMLDivElement | null>(null);
  const chromRedRef = React.useRef<HTMLDivElement | null>(null);
  const chromCyanRef = React.useRef<HTMLDivElement | null>(null);
  const chromVigRef = React.useRef<HTMLDivElement | null>(null);
  const bloodRef = React.useRef<HTMLDivElement | null>(null);
  const lastVariantRef = React.useRef<number>(-1);

  React.useEffect(() => {
    const apply = (s: HudPulseState) => {
      const shotEl = shotRef.current;
      if (shotEl) {
        if (s.shotVignetteTimer > 0.005) {
          const a = Math.min(0.42, (s.shotVignetteTimer / 0.22) * s.shotVignetteIntensity);
          shotEl.style.display = 'block';
          shotEl.style.opacity = a.toFixed(3);
        } else {
          shotEl.style.display = 'none';
        }
      }
      const adsEl = adsRef.current;
      if (adsEl) {
        if (s.adsFireVignette > 0.008) {
          const av = Math.min(0.62, Math.max(0, s.adsFireVignette));
          adsEl.style.display = 'block';
          adsEl.style.opacity = (av * 0.92).toFixed(3);
          adsEl.style.transform = `scale(${(1.16 - av * 0.16).toFixed(3)})`;
        } else {
          adsEl.style.display = 'none';
        }
      }
      const cw = chromWrapRef.current;
      if (cw) {
        if (s.chromaticAberration > 0.015) {
          const ca = Math.min(1, s.chromaticAberration);
          const shiftPx = (ca * 5.0).toFixed(1);
          const shiftY = (ca * 1.1).toFixed(1);
          cw.style.display = 'block';
          cw.style.opacity = ca.toFixed(3);
          if (chromRedRef.current) {
            chromRedRef.current.style.transform = `translate3d(-${shiftPx}px, ${shiftY}px, 0)`;
          }
          if (chromCyanRef.current) {
            chromCyanRef.current.style.transform = `translate3d(${shiftPx}px, -${shiftY}px, 0)`;
          }
        } else {
          cw.style.display = 'none';
        }
      }
      const bloodEl = bloodRef.current;
      if (bloodEl) {
        if (s.bloodSplashAlpha > 0.01) {
          const variant = (s.bloodSplashVariant ?? 0) % 3;
          if (variant !== lastVariantRef.current) {
            lastVariantRef.current = variant;
            bloodEl.style.backgroundImage = `url(${goreSplashUrls[variant]})`;
          }
          bloodEl.style.display = 'block';
          bloodEl.style.opacity = String(Math.max(0, Math.min(0.92, s.bloodSplashAlpha)));
          bloodEl.style.transform = `translate3d(0, ${s.bloodSplashSlidePx.toFixed(1)}px, 0)`;
        } else {
          bloodEl.style.display = 'none';
        }
      }
    };
    return subscribeHudPulse(apply);
  }, [goreSplashUrls]);

  return (
    <>
      <div
        ref={shotRef}
        className="pointer-events-none fixed inset-0 will-change-[opacity]"
        style={{
          display: 'none',
          background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 56%, rgba(10,12,15,1) 100%)',
        }}
      />
      <div
        ref={adsRef}
        className="pointer-events-none fixed inset-0 will-change-[opacity,transform]"
        style={{
          display: 'none',
          background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 42%, rgba(6,8,11,0.32) 78%, rgba(4,5,8,1) 100%)',
        }}
      />
      <div ref={chromWrapRef} className="pointer-events-none fixed inset-0 overflow-hidden will-change-[opacity]" style={{ display: 'none' }}>
        <div
          ref={chromRedRef}
          className="absolute inset-0 will-change-transform"
          style={{
            mixBlendMode: 'screen',
            boxShadow: 'inset 18px 0 64px rgba(255, 48, 68, 0.17), inset -8px 0 42px rgba(255, 48, 68, 0.055)',
          }}
        />
        <div
          ref={chromCyanRef}
          className="absolute inset-0 will-change-transform"
          style={{
            mixBlendMode: 'screen',
            boxShadow: 'inset -18px 0 64px rgba(56, 218, 255, 0.17), inset 8px 0 42px rgba(56, 218, 255, 0.055)',
          }}
        />
        <div
          ref={chromVigRef}
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(12,8,18,0.16) 100%)',
          }}
        />
      </div>
      <div
        ref={bloodRef}
        className="pointer-events-none fixed -inset-y-12 inset-x-0 bg-cover bg-center"
        style={{ display: 'none', imageRendering: 'pixelated' }}
      />
    </>
  );
});

export const PlayingHud: React.FC<PlayingHudProps> = React.memo(({
  hud,
  settings,
  muted,
  tilePreviews,
  onToggleMap,
  onToggleNotepad,
  onTogglePda,
  onToggleDrawer,
  onToggleBlockPicker,
  onToggleLight,
  onToggleFullscreen,
  onToggleMute,
  onCycleCameraMode,
  onPause,
  onSelectHotbarIndex,
  chatOpen = false,
  chatDraft = '',
  onOpenChat,
  onCloseChat,
  onChatDraftChange,
  onSubmitChat,
}) => {
  const { bio, equipables, moonPhase, hotbar, activeHotbarIndex } = hud;
  const activeSlot = hotbar[activeHotbarIndex];
  const [isoTick, setIsoTick] = React.useState(0);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeIsoIconReady(() => {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        setIsoTick((t) => t + 1);
      }, 150);
    });
    return () => {
      unsub();
      if (timer !== null) clearTimeout(timer);
    };
  }, []);

  const vitalPct = Math.round(getOverallHealthPercent(bio));
  const staminaPct = Math.round(bio.stamina);
  const showOxygen = hud.isUnderwater || hud.oxygenPct < 99;
  const lightDef = HANDHELD_LIGHTS[equipables.activeLight];
  const showHints = settings.showGameplayHints !== false;
  const kb = useMemo(() => resolveKeybindings(settings.keybindings), [settings.keybindings]);
  const kPda = formatKeyCode(kb.pda).toUpperCase();
  const kInv = formatKeyCode(kb.inventory).toUpperCase();
  const kBlock = formatKeyCode(kb.blockPicker).toUpperCase();
  const kLight = formatKeyCode(kb.toggleLight).toUpperCase();
  const kThird = formatKeyCode(kb.toggleThirdPerson).toUpperCase();
  const kFull = formatKeyCode(kb.fullscreen).toUpperCase();
  const kCustom = formatKeyCode(kb.toggleCustom).toUpperCase();
  const kReload = formatKeyCode(kb.reload).toUpperCase();
  const kFireMode = formatKeyCode(kb.switchFireMode).toUpperCase();
  const kNvg = formatKeyCode(kb.toggleNvg).toUpperCase();
  const kInteract = formatKeyCode(kb.interact).toUpperCase();
  const kFwd = formatKeyCode(kb.moveForward).toUpperCase();
  const kBack = formatKeyCode(kb.moveBack).toUpperCase();
  const bloodOverlayUrl = React.useMemo(() => createPixelBloodOverlayDataUrl(), []);
  const goreSplashUrls = React.useMemo(
    () => [createPixelGoreSplashDataUrl(0), createPixelGoreSplashDataUrl(1), createPixelGoreSplashDataUrl(2)],
    [],
  );

  // Compact sliding window of hotbar slots centered on activeHotbarIndex
  const visibleCount = Math.min(hotbar.length, 7);
  const half = Math.floor(visibleCount / 2);
  const startIdx = Math.max(0, Math.min(hotbar.length - visibleCount, activeHotbarIndex - half));
  const visibleHotbar = useMemo(
    () => hotbar.slice(startIdx, startIdx + visibleCount),
    [hotbar, startIdx, visibleCount],
  );
  const visibleHotbarIcons = useMemo(() => {
    return visibleHotbar.map((slot) => {
      const blockTile =
        slot.kind === 'block' && typeof slot.wytexTileId === 'number'
          ? tilePreviews[slot.wytexTileId]
          : undefined;
      const vehIso = slot.kind === 'vehicle' && slot.vehicleKind ? resolveIsoShapeForModelKind(slot.vehicleKind) : null;
      return vehIso
        ? getIsometricModelIconUrl(`hud_veh_${slot.vehicleKind}`, vehIso)
        : slot.kind === 'block'
          ? getIsometricModelIconUrl(`hud_blk_${slot.blockId ?? slot.id}`, resolveIsoShapeForBlockName(slot.label), { tileDataUrl: blockTile })
          : getIsometricItemIconUrl(
              getItemIconUrl(slot),
              resolveIsoStyleForItem({
                category: slot.kind === 'weapon' || slot.kind === 'throwable' ? 'weapon' : slot.kind === 'food' ? 'food_water' : undefined,
                weaponCode: slot.weaponCode,
                code: slot.id,
                name: slot.label,
              }),
            );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleHotbar, tilePreviews, isoTick]);

  // Compass bearing math — cardinal labels cull outside arc; directional markers clamp radially to nearest side edge
  const compassOffset = (targetDeg: number) =>
    getVisibleCompassOffsetDeg(targetDeg, hud.compassDeg, COMPASS_VISIBLE_HALF_ARC_DEG);
  const compassClamped = (targetDeg: number) =>
    getClampedCompassOffsetDeg(targetDeg, hud.compassDeg, COMPASS_VISIBLE_HALF_ARC_DEG);

  const z = bio.zones;
  const hudScale = Math.max(0.8, Math.min(1.25, settings.hudScale ?? 1));
  const hudOpacity = Math.max(0.35, Math.min(1, settings.hudOpacity ?? 0.92));
  const anyZoneDamaged =
    z.head.hp < 98 || z.head.bleeding > 0 || z.head.fractured ||
    z.neck.hp < 98 || z.neck.bleeding > 0 || z.neck.fractured ||
    z.thorax.hp < 98 || z.thorax.bleeding > 0 || z.thorax.fractured ||
    z.abdomen.hp < 98 || z.abdomen.bleeding > 0 || z.abdomen.fractured ||
    z.pelvis.hp < 98 || z.pelvis.bleeding > 0 || z.pelvis.fractured ||
    z.leftArm.hp < 98 || z.leftArm.bleeding > 0 || z.leftArm.fractured ||
    z.rightArm.hp < 98 || z.rightArm.bleeding > 0 || z.rightArm.fractured ||
    z.leftLeg.hp < 98 || z.leftLeg.bleeding > 0 || z.leftLeg.fractured ||
    z.rightLeg.hp < 98 || z.rightLeg.bleeding > 0 || z.rightLeg.fractured;
  const vitalsCalm =
    Boolean(settings.autoHideVitals) &&
    vitalPct >= 99 &&
    staminaPct >= 96 &&
    !showOxygen &&
    !anyZoneDamaged &&
    hud.damageFlashTimer <= 0.01 &&
    !hud.psilocybinActive &&
    (hud.foodPoisoning ?? 0) < 0.05 &&
    (hud.infection ?? 0) < 0.05 &&
    bio.calories > 850 &&
    bio.radiationMsv < 1 &&
    !hud.isSprinting &&
    !hud.onBicycle;

  const hudElementScale = Math.max(0.5, Math.min(1.0, settings.hudElementScale ?? 1.0));

  // Pre-load multiplayer staging menu: rendered BEFORE the character & HUD enter the world
  if (hud.mpStagingActive) {
    return (
      <div
        data-testid="mp-staging-overlay"
        className="pointer-events-auto fixed inset-0 z-[45] flex flex-col items-center justify-center bg-[#0d0b09]/72"
      >
        <div className="scarred-panel flex flex-col items-center gap-3 px-10 py-8 text-center">
          <div className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#e0b892]">
            Multiplayer Server Ready
          </div>
          <div className="font-display text-2xl font-bold uppercase tracking-wider text-[#fff6ea] hud-text-shadow">
            {hud.mpWorldName || 'SCARRED FRONTIER'}
          </div>
          <div className="font-mono text-[11px] text-[#c7b8a6]">
            {hud.mpPlayerCount ? `${hud.mpPlayerCount} Survivor${hud.mpPlayerCount === 1 ? '' : 's'} Connected` : 'Parachute Drop Standing By'}
          </div>
          <button
            type="button"
            data-testid="mp-start-drop-btn"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('scarred:start-mp-drop'));
            }}
            className="scarred-btn-rust pointer-events-auto mt-3 px-12 py-3 font-display text-base font-bold uppercase tracking-[0.22em] cursor-pointer"
          >
            Deploy Drop
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none overflow-hidden text-[#ebe2d3]">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          transform: `scale(${hudElementScale})`,
          transformOrigin: 'top left',
          width: `${100 / hudElementScale}%`,
          height: `${100 / hudElementScale}%`,
        }}
      >
      {hud.hudMinimalF1 && (
        <div className="scarred-hud-plate fixed bottom-3 right-3 px-2.5 py-1 font-mono text-[9px] uppercase tracking-wider text-[#e2d6c6] hud-text-shadow">
          [F1] Restore HUD
        </div>
      )}
      {/* Subtle Normal Depth-of-Field peripheral focus framing (zero backdrop-blur) */}
      {settings.normalDofEnabled && !hud.psilocybinActive && !hud.jointActive && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(0,0,0,0) 62%, rgba(8,11,14,0.22) 88%, rgba(6,8,10,0.44) 100%)',
          }}
        />
      )}

      {/* Psilocybin / Rolled Joint Pushed DOF & Psychedelic Peripheral Focus Ring */}
      {(hud.psilocybinActive || hud.jointActive) && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background: hud.jointActive && !hud.psilocybinActive
              ? 'radial-gradient(ellipse at center, rgba(110,231,183,0.03) 40%, rgba(126,34,206,0.18) 74%, rgba(16,42,32,0.50) 100%)'
              : 'radial-gradient(ellipse at center, rgba(0,0,0,0) 44%, rgba(62,28,96,0.16) 76%, rgba(16,10,28,0.52) 100%)',
          }}
        />
      )}

      {/* First-Person Gas Mask / Respirator Subtle Rubber Lens Vignette */}
      {hud.wearingGasMask && (hud.cameraMode ?? 'first') === 'first' && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              hud.gasMaskKind === 'respirator_mask' || hud.gasMaskKind === 'dual_filter_respirator'
                ? 'radial-gradient(ellipse at 50% 42%, rgba(0,0,0,0) 58%, rgba(8,10,12,0.28) 84%, rgba(4,6,8,0.68) 100%)'
                : 'radial-gradient(ellipse at 32% 48%, rgba(18,28,26,0.04) 28%, rgba(6,8,9,0.58) 72%, rgba(2,4,5,0.88) 100%), radial-gradient(ellipse at 68% 48%, rgba(18,28,26,0.04) 28%, rgba(6,8,9,0.58) 72%, rgba(2,4,5,0.88) 100%)',
          }}
        />
      )}

      {/* Damage Flash Vignette */}
      {hud.damageFlashTimer > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background: `radial-gradient(circle at center, rgba(0,0,0,0) 48%, rgba(175,32,26,${Math.min(
              0.55,
              hud.damageFlashTimer * 0.7,
            )}) 100%)`,
          }}
        />
      )}

      {/* High-frequency recoil vignette, ADS fire tunnel, chromatic edge shift & gore splash driven via DOM refs */}
      <HudPulseLayers goreSplashUrls={goreSplashUrls} />

      {/* Low-HP / Active Bleeding Pixel Blood Overlay & Sickness Tint */}
      {(vitalPct < 45 ||
        z.head.bleeding > 0.12 ||
        z.neck.bleeding > 0.12 ||
        z.thorax.bleeding > 0.12 ||
        z.abdomen.bleeding > 0.12 ||
        z.pelvis.bleeding > 0.12 ||
        z.leftArm.bleeding > 0.12 ||
        z.rightArm.bleeding > 0.12 ||
        z.leftLeg.bleeding > 0.12 ||
        z.rightLeg.bleeding > 0.12) && (
        <div
          className="pointer-events-none fixed inset-0 bg-cover bg-center"
          style={{
            backgroundImage: `url(${bloodOverlayUrl})`,
            imageRendering: 'pixelated',
            opacity: Math.min(0.62, Math.max(vitalPct < 45 ? (45 - vitalPct) / 55 : 0, 0.24)),
          }}
        />
      )}
      {((hud.foodPoisoning ?? 0) > 0.12 || (hud.infection ?? 0) > 0.18) && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(84,116,42,${Math.min(
              0.38,
              Math.max(hud.foodPoisoning ?? 0, hud.infection ?? 0) * 0.42,
            )}) 100%)`,
          }}
        />
      )}

      {/* TOP-LEFT: Biome, Watch-Gated Clock & Moon Phase, Environment */}
      {!hud.hudMinimalF1 && settings.showTopInfoBar !== false && (
      <div
        className="fixed left-3.5 top-3 flex max-w-[calc(50vw-165px)] flex-col gap-1.5"
        style={{
          opacity: hudOpacity,
          transform: `scale(${hudScale})`,
          transformOrigin: 'top left',
        }}
      >
        <div className="scarred-hud-strip flex min-w-0 items-center gap-2.5 px-3 py-1.5 font-mono text-[11px] hud-text-shadow">
          <span className="truncate font-bold uppercase tracking-wider text-[#ef9658]">
            {hud.biomeLabel}
          </span>
          <span className="text-[#786556]">|</span>
          {equipables.watchEquipped ? (
            <span className="flex shrink-0 items-center gap-1.5 text-[#f6eee2]">
              <Watch className="h-3.5 w-3.5 text-[#e27a42]" />
              <span>
                DAY {hud.dayCount} · {hud.timeOfDayStr}
              </span>
              <span
                className={`border px-1 text-[9px] font-bold uppercase ${
                  moonPhase.isFullMoon
                    ? 'border-[#e08c5c] bg-[#361d14] text-[#ffd4a6]'
                    : 'border-[#5a656e] bg-[#161e26] text-[#c7d5e0]'
                }`}
              >
                {moonPhase.name}
              </span>
            </span>
          ) : (
            <span className="flex shrink-0 items-center gap-1 text-[#b2a89c]" title="Find a Field Wristwatch to unlock Time & Moon Phase">
              <Watch className="h-3 w-3 opacity-80" />
              NO WATCH
            </span>
          )}
        </div>

        <div className="scarred-hud-plate flex min-w-0 items-center gap-2.5 px-3 py-1 font-mono text-[10px] text-[#e0d4c6] hud-text-shadow">
          <span className="flex shrink-0 items-center gap-1">
            <Thermometer className="h-3 w-3 text-[#7fb2cf]" />
            {hud.ambientTempC.toFixed(0)}°C
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <Wind className="h-3 w-3 text-[#9eb5a8]" />
            {hud.windSpeedMs.toFixed(0)} m/s · {hud.weatherLabel}
          </span>
          {hud.nearestPoi && (
            <span className="truncate text-[#c95a2e]">{hud.nearestPoi}</span>
          )}
          <span className="ml-auto shrink-0 uppercase text-[#88949e]">{hud.difficulty}</span>
        </div>

        {hud.mpConnected && (
          <div className="flex items-center gap-2 border border-[#3a4d3c]/85 bg-[#101812]/84 px-3 py-1 font-mono text-[10px] text-[#cfe3cd]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#7ed175]" />
            <span className="font-bold uppercase tracking-wider">CO-OP {hud.mpPlayerCount ?? 1}P</span>
            <span className="text-[#4c614d]">|</span>
            <span
              className="tabular-nums font-bold"
              style={{ color: getPingColorCss(hud.mpPingMs ?? 0) }}
            >
              {Math.round(hud.mpPingMs ?? 0)} ms
            </span>
            {hud.mpSleepStatus && hud.mpSleepStatus.sleeping > 0 && (
              <>
                <span className="text-[#4c614d]">|</span>
                <span className="font-bold text-[#f3d492]">
                  {hud.mpSleepStatus.sleeping}/{hud.mpSleepStatus.total} players sleeping
                </span>
              </>
            )}
          </div>
        )}
      </div>
      )}

      {/* Tiny top-right MP ping badge (visible even on minimal HUD when connected) */}
      {hud.mpConnected && (
        <div
          className="fixed right-3 top-3 z-20 flex items-center gap-1.5 border border-[#2f2924]/90 bg-[#0d0b09]/82 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums"
          style={{ color: getPingColorCss(hud.mpPingMs ?? 0) }}
          title="Multiplayer Ping"
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: getPingColorCss(hud.mpPingMs ?? 0) }}
          />
          {Math.round(hud.mpPingMs ?? 0)} ms
        </div>
      )}

      {/* TOP-CENTER: Compass Ribbon + Waypoint & Teammate Pips + Raider Detection Meter */}
      {!hud.hudMinimalF1 && (
      <div
        className="fixed left-1/2 top-3 flex flex-col items-center gap-1.5"
        style={{
          opacity: hudOpacity,
          transform: `translateX(-50%) scale(${hudScale})`,
          transformOrigin: 'top center',
        }}
      >
        {settings.showCompass !== false && (
        <div className="flex flex-col items-center gap-0.5">
          <div
            className={`scarred-compass-strip relative h-10 w-[380px] overflow-hidden ${
              hud.compassAssistActive ? 'border-[#e0864c]' : ''
            }`}
          >
            {/* Soft left/right fade masks so labels & ticks glide in smoothly instead of popping */}
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[#14110f]/95 to-transparent" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[#14110f]/95 to-transparent" />

            {/* Graduation ticks every 5° (minor), 15° (mid + degree number), 45° (major) */}
            {COMPASS_TICKS.map((deg) => {
              const d = compassOffset(deg);
              if (d === null) return null;
              const leftPct = 50 + (d / COMPASS_VISIBLE_HALF_ARC_DEG) * 48;
              const isMajor = deg % 45 === 0;
              const isMid = !isMajor && deg % 15 === 0;
              return (
                <React.Fragment key={`tick-${deg}`}>
                  <div
                    className={`pointer-events-none absolute top-0 -translate-x-1/2 ${
                      isMajor
                        ? 'h-2.5 w-[1.5px] bg-[#c9956b]/85'
                        : isMid
                          ? 'h-1.5 w-[1px] bg-[#8f7c6d]/70'
                          : 'h-1 w-[1px] bg-[#4e4238]/55'
                    }`}
                    style={{ left: `${leftPct}%` }}
                  />
                  {isMid && (
                    <span
                      className="pointer-events-none absolute top-[11px] -translate-x-1/2 font-mono text-[8px] font-medium tabular-nums leading-none text-[#8e867c]/85"
                      style={{ left: `${leftPct}%` }}
                    >
                      {String(deg).padStart(3, '0')}
                    </span>
                  )}
                </React.Fragment>
              );
            })}

            {/* Center heading caret & hairline */}
            <div className="pointer-events-none absolute left-1/2 top-0 z-20 -translate-x-1/2 border-x-[4px] border-t-[5px] border-x-transparent border-t-[#e87c5d]" />
            <div className="pointer-events-none absolute bottom-0 left-1/2 z-10 h-1.5 w-[1px] -translate-x-1/2 bg-[#e87c5d]/65" />

            {/* Cardinal & Intercardinal labels seated cleanly below major ticks */}
            {COMPASS_LABELS.map((c) => {
              const d = compassOffset(c.deg);
              if (d === null) return null;
              const leftPct = 50 + (d / COMPASS_VISIBLE_HALF_ARC_DEG) * 48;
              const isCardinal = c.label.length === 1;
              return (
                <span
                  key={c.label}
                  data-compass-label={c.label}
                  className={`pointer-events-none absolute top-[11px] -translate-x-1/2 font-mono leading-none tracking-tight ${
                    c.label === 'N'
                      ? 'text-[11px] font-black text-[#e87c5d]'
                      : isCardinal
                        ? 'text-[11px] font-extrabold text-[#f0e8de]'
                        : 'text-[9px] font-bold text-[#9fb0bf]'
                  }`}
                  style={{ left: `${leftPct}%` }}
                >
                  {c.label}
                </span>
              );
            })}

            {/* Supply Drop & Distress Pips — clamped radially to nearest side edge when off-arc or 180° behind */}
            {hud.compassPings?.map((ping) => {
              const info = compassClamped(ping.bearingDeg);
              const posStyle: React.CSSProperties = info.clamped
                ? info.side === -1
                  ? { left: '4px', color: ping.colorCss }
                  : { right: '4px', color: ping.colorCss }
                : { left: `${50 + (info.offsetDeg / COMPASS_VISIBLE_HALF_ARC_DEG) * 46}%`, transform: 'translateX(-50%)', color: ping.colorCss };
              const distLabel = ping.distM >= 1000 ? `${(ping.distM / 1000).toFixed(1)}k` : `${Math.round(ping.distM)}m`;
              return (
                <span
                  key={ping.id}
                  data-compass-ping={ping.kind}
                  data-compass-clamped={info.clamped ? String(info.side) : '0'}
                  title={`${ping.label} (${Math.round(ping.distM)}m)`}
                  className={`pointer-events-none absolute bottom-0.5 z-10 font-mono text-[8px] font-black leading-none whitespace-nowrap ${
                    info.clamped ? 'opacity-90' : 'opacity-100'
                  }`}
                  style={posStyle}
                >
                  {info.side === -1 ? '‹ ' : ''}◆ {distLabel}{info.side === 1 ? ' ›' : ''}
                </span>
              );
            })}

            {/* Teammate Pips — clamped radially to nearest side edge */}
            {hud.compassTeammates?.map((tm) => {
              const info = compassClamped(tm.bearingDeg);
              const posStyle: React.CSSProperties = info.clamped
                ? info.side === -1
                  ? { left: '4px', color: tm.colorCss }
                  : { right: '4px', color: tm.colorCss }
                : { left: `${50 + (info.offsetDeg / COMPASS_VISIBLE_HALF_ARC_DEG) * 46}%`, transform: 'translateX(-50%)', color: tm.colorCss };
              const distLabel = tm.distM >= 1000 ? `${(tm.distM / 1000).toFixed(1)}k` : `${Math.round(tm.distM)}m`;
              return (
                <span
                  key={tm.id}
                  data-compass-teammate={tm.id}
                  data-compass-clamped={info.clamped ? String(info.side) : '0'}
                  title={`${tm.name} (${Math.round(tm.distM)}m)`}
                  className="pointer-events-none absolute bottom-0.5 z-10 font-mono text-[8px] font-bold leading-none whitespace-nowrap"
                  style={posStyle}
                >
                  {info.side === -1 ? '‹ ' : ''}● {distLabel}{info.side === 1 ? ' ›' : ''}
                </span>
              );
            })}

            {/* Death Backpack Voxel Skull Marker — clamped radially to nearest edge */}
            {hud.deathPackBearingDeg !== null &&
              hud.deathPackBearingDeg !== undefined &&
              (() => {
                const info = compassClamped(hud.deathPackBearingDeg);
                const posStyle: React.CSSProperties = info.clamped
                  ? info.side === -1
                    ? { left: '4px' }
                    : { right: '4px' }
                  : { left: `${50 + (info.offsetDeg / COMPASS_VISIBLE_HALF_ARC_DEG) * 46}%`, transform: 'translateX(-50%)' };
                const distM = hud.deathPackDistM ?? 0;
                const distLabel = distM >= 1000 ? `${(distM / 1000).toFixed(1)}k` : `${Math.round(distM)}m`;
                return (
                  <div
                    data-compass-death="true"
                    data-compass-clamped={info.clamped ? String(info.side) : '0'}
                    title={`Lost Gear Backpack (${Math.round(distM)}m)`}
                    className="pointer-events-none absolute bottom-0.5 z-10 inline-flex items-center gap-0.5 font-mono text-[8px] font-black leading-none whitespace-nowrap text-[#f2ede0]"
                    style={posStyle}
                  >
                    {info.side === -1 && <span className="text-[#e05252]">‹</span>}
                    <svg width="9" height="9" viewBox="0 0 8 8" style={PIXELATED_STYLE} aria-hidden="true">
                      <rect x="1" y="1" width="6" height="5" fill="#ede6d6" />
                      <rect x="2" y="6" width="4" height="1" fill="#d8cfc0" />
                      <rect x="2" y="3" width="1" height="2" fill="#181210" />
                      <rect x="5" y="3" width="1" height="2" fill="#181210" />
                      <rect x="3" y="5" width="1" height="1" fill="#181210" />
                      <rect x="4" y="6" width="1" height="1" fill="#181210" />
                    </svg>
                    <span className="text-[#f0b4a8]">{distLabel}</span>
                    {info.side === 1 && <span className="text-[#e05252]">›</span>}
                  </div>
                );
              })()}

            {/* Nearby Discovered Structure / Town Icons on Compass */}
            {hud.compassPois?.map((poi) => {
              const d = compassOffset(poi.bearingDeg);
              if (d === null) return null;
              const leftPct = 50 + (d / COMPASS_VISIBLE_HALF_ARC_DEG) * 48;
              const distLabel = `${Math.round(poi.distanceM)}m`;
              const iconColor =
                poi.kind === 'town' ? '#e6b85c'
                : poi.kind === 'raider_camp' ? '#e05848'
                : poi.kind === 'watchtower' ? '#8cc2d4'
                : poi.kind === 'vault' ? '#b87ce0'
                : poi.kind === 'ambulance' ? '#e05858'
                : poi.kind === 'mine' ? '#7ee072'
                : poi.kind === 'campsite' ? '#d99852'
                : '#d8cfc0';
              return (
                <div
                  key={poi.id}
                  data-compass-poi={poi.kind}
                  title={`${poi.name} (${distLabel})`}
                  className="pointer-events-none absolute top-[1px] -translate-x-1/2 flex items-center gap-[2px] font-mono text-[8px] font-bold leading-none whitespace-nowrap"
                  style={{ left: `${leftPct}%`, color: iconColor }}
                >
                  <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
                    {poi.kind === 'town' ? (
                      <path d="M1 9V4l2.5-2.5L6 4v5H1zm4.5 0V2.5L9 4v5H5.5z" fill={iconColor} />
                    ) : poi.kind === 'watchtower' ? (
                      <path d="M2 1h6v3H2V1zm1.5 3h3l1 5h-5l1-5z" fill={iconColor} />
                    ) : poi.kind === 'campsite' || poi.kind === 'raider_camp' ? (
                      <polygon points="5,1 9,9 1,9" fill={iconColor} />
                    ) : poi.kind === 'vault' || poi.kind === 'mine' ? (
                      <path d="M1 9V5a4 4 0 0 1 8 0v4H1z" fill={iconColor} />
                    ) : (
                      <polygon points="5,1 9,5 5,9 1,5" fill={iconColor} />
                    )}
                  </svg>
                  <span className="opacity-85">{distLabel}</span>
                </div>
              );
            })}

            {/* Waypoint Pip — clamped radially to nearest side edge without overlapping center */}
            {hud.waypointBearingDeg !== null &&
              (() => {
                const info = compassClamped(hud.waypointBearingDeg);
                const posStyle: React.CSSProperties = info.clamped
                  ? info.side === -1
                    ? { left: '4px', color: WAYPOINT_MARKER_CSS }
                    : { right: '4px', color: WAYPOINT_MARKER_CSS }
                  : {
                      left: `${50 + (info.offsetDeg / COMPASS_VISIBLE_HALF_ARC_DEG) * 46}%`,
                      transform: 'translateX(-50%)',
                      color: WAYPOINT_MARKER_CSS,
                    };
                const distM = hud.waypointDistM ?? 0;
                const distLabel = distM >= 1000 ? `${(distM / 1000).toFixed(1)}k` : `${Math.round(distM)}m`;
                return (
                  <div
                    data-compass-waypoint="true"
                    data-compass-clamped={info.clamped ? String(info.side) : '0'}
                    className="pointer-events-none absolute bottom-0.5 z-10 font-mono text-[8px] font-black leading-none whitespace-nowrap"
                    style={posStyle}
                  >
                    {info.side === -1 ? '‹ ' : ''}◆ {distLabel}{info.side === 1 ? ' ›' : ''}
                  </div>
                );
              })()}
          </div>
          <div
            data-testid="compass-heading-readout"
            className={`scarred-ne-badge px-2.5 py-[2px] font-mono text-[9px] font-bold tabular-nums leading-tight hud-text-shadow ${
              hud.compassAssistActive
                ? 'border-[#e0864c] text-[#ffc08c]'
                : 'text-[#f2e8d9]'
            }`}
          >
            {formatCardinalHeading(hud.compassDeg)}
          </div>

          {/* Dynamic Town / Structure Discovery Popup right below compass */}
          {hud.discoveryBanner && hud.discoveryBanner.alpha > 0.02 && (
            <div
              data-testid="discovery-banner"
              className="pointer-events-none mt-2 flex flex-col items-center px-8 py-1.5 text-center transition-opacity duration-150"
              style={{
                opacity: Math.max(0, Math.min(1, hud.discoveryBanner.alpha)),
                background: 'radial-gradient(ellipse at center, rgba(16,13,10,0.72) 0%, rgba(16,13,10,0.34) 55%, rgba(16,13,10,0) 80%)',
              }}
            >
              <div
                className="font-mono text-[10px] font-bold uppercase tracking-[0.3em] text-[#f0c878]"
                style={TEXT_SHADOW_SOFT}
              >
                Discovered
              </div>
              <div
                className="mt-0.5 font-serif text-xl sm:text-2xl font-bold tracking-[0.05em] text-[#fff6e2]"
                style={TEXT_SHADOW_STRONG}
              >
                {hud.discoveryBanner.title}
              </div>
              <div className="mt-1 h-[1px] w-44 bg-gradient-to-r from-transparent via-[#f0c878]/90 to-transparent" />
              <div
                className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.18em] text-[#e6dac6]"
                style={TEXT_SHADOW_SOFT}
              >
                {hud.discoveryBanner.role}
              </div>
            </div>
          )}
        </div>
        )}

        {/* Raider Stealth Detection Meter */}
        {hud.raiderDetection > 0.04 && (
          <div className="flex w-64 items-center gap-2 border border-[#a85546] bg-[#1e100e]/92 px-2.5 py-1">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#f0836c]" />
            <div className="flex-1">
              <div className="mb-0.5 flex justify-between font-mono text-[9px] font-bold uppercase tracking-wider text-[#f2b5a8]">
                <span>{hud.raiderAlerted ? 'RAIDER HOSTILE' : 'RAIDER SPOTTING'}</span>
                <span>{Math.round(hud.raiderDetection * 100)}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden bg-[#361c19]">
                <div
                  className="h-full origin-left bg-[#e85f48] transition-transform"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.raiderDetection))})` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Active Banner Notification */}
        {settings.showBanners !== false &&
          hud.activeBanner &&
          !(hud.townDefense && hud.activeBanner.startsWith('DEFEND ')) && (
          <div className="scarred-hud-strip-rust max-w-md px-3.5 py-1 text-center font-mono text-[10px] font-semibold tracking-wider text-[#fff2d8] hud-text-shadow">
            {hud.activeBanner}
          </div>
        )}

        {/* Active Town Defense Event Card */}
        {hud.townDefense && (
          <div
            data-testid="town-defense-card"
            className="scarred-hud-strip-rust mt-1 flex items-center gap-3 px-3.5 py-1.5 font-mono text-[10px] tracking-wider text-[#fff2d8] hud-text-shadow"
          >
            <span className="font-bold text-[#e87f4d]">
              DEFEND &ldquo;{hud.townDefense.townName.toUpperCase()}&rdquo;
            </span>
            <span className="text-[#c7b393]">
              {hud.townDefense.threatKind === 'mixed'
                ? 'ZOMBIES & RAIDERS'
                : hud.townDefense.threatKind.toUpperCase()}
              : {hud.townDefense.remaining}
            </span>
            <span className="text-[#91b87a]">+{hud.townDefense.repReward} REP</span>
          </div>
        )}
      </div>
      )}

      {/* Terraria-Style Floating 3D World Icons (rendered outside transformed compass so fixed inset-0 spans the full viewport!) */}
      {!hud.hudMinimalF1 && settings.showWorldMarkers !== false && hud.worldMarkers && hud.worldMarkers.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-[15] overflow-hidden" style={{ opacity: hudOpacity }}>
          {hud.worldMarkers.map((m) => {
            const distLabel = m.distM >= 1000 ? `${(m.distM / 1000).toFixed(1)}km` : `${Math.round(m.distM)}m`;
            return (
              <div
                key={m.id}
                data-testid={`world-marker-${m.kind}`}
                className={`absolute left-0 top-0 flex flex-col items-center gap-0.5 will-change-transform ${
                  m.offscreen ? 'opacity-80' : 'opacity-95'
                }`}
                style={{
                  transform: `translate3d(${m.screenX.toFixed(2)}vw, ${m.screenY.toFixed(2)}vh, 0) translate(-50%, -50%)`,
                }}
              >
                {m.kind === 'airdrop' ? (
                  <span
                    className="flex h-5 w-5 rotate-45 items-center justify-center border-2 bg-[#0b151d]/90 shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
                    style={{ borderColor: SUPPLY_DROP_MARKER_CSS }}
                  >
                    <span
                      className="h-2 w-2"
                      style={{ backgroundColor: SUPPLY_DROP_MARKER_CSS }}
                    />
                  </span>
                ) : m.kind === 'waypoint' ? (
                  <span
                    className="flex h-4 w-4 rotate-45 items-center justify-center border-2 bg-[#1a1608]/90 shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
                    style={{ borderColor: WAYPOINT_MARKER_CSS }}
                  >
                    <span
                      className="h-1.5 w-1.5"
                      style={{ backgroundColor: WAYPOINT_MARKER_CSS }}
                    />
                  </span>
                ) : m.kind === 'death' ? (
                  <span className="flex h-6 w-6 items-center justify-center border border-[#d65a52] bg-[#1a0f0f]/92 shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                    <svg width="14" height="14" viewBox="0 0 8 8" style={PIXELATED_STYLE} aria-hidden="true">
                      <rect x="1" y="1" width="6" height="5" fill="#ede6d6" />
                      <rect x="2" y="6" width="4" height="1" fill="#d8cfc0" />
                      <rect x="2" y="3" width="1" height="2" fill="#181210" />
                      <rect x="5" y="3" width="1" height="2" fill="#181210" />
                      <rect x="3" y="5" width="1" height="1" fill="#181210" />
                      <rect x="4" y="6" width="1" height="1" fill="#181210" />
                    </svg>
                  </span>
                ) : m.kind === 'teammate' ? (
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full border-2 bg-[#101418]/90 font-mono text-[9px] font-black shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
                    style={{ borderColor: m.colorCss, color: m.colorCss }}
                  >
                    {m.label.trim().charAt(0).toUpperCase() || 'P'}
                  </span>
                ) : (
                  <span
                    className="flex h-4 w-4 rotate-45 items-center justify-center border bg-[#1b120b]/90"
                    style={{ borderColor: m.colorCss }}
                  >
                    <span className="h-1.5 w-1.5" style={{ backgroundColor: m.colorCss }} />
                  </span>
                )}
                <span
                  className="whitespace-nowrap rounded-[1px] bg-[#0a0c0e]/85 px-1 py-0.5 font-mono text-[9px] font-bold leading-none tracking-tight shadow"
                  style={{ color: m.colorCss }}
                >
                  {`${m.label} · ${distLabel}`}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* TOP-RIGHT: Compact Icon Action Bar */}
      {!hud.hudMinimalF1 && (
      <div
        className="pointer-events-auto fixed right-3.5 top-3 flex items-center gap-1.5"
        style={{
          opacity: hudOpacity,
          transform: `scale(${hudScale})`,
          transformOrigin: 'top right',
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            if (onTogglePda) onTogglePda();
            else onToggleMap();
            void onToggleNotepad;
          }}
          title={showHints ? `Field PDA [${kPda}] — Map, Journal & Status` : 'Field PDA'}
          aria-label="Field PDA"
          data-testid="hud-pda-btn"
          className="flex items-center gap-1.5 border border-[#1d6b3e] bg-[#040c07]/95 px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-[0.12em] text-[#4ade80] shadow-[inset_0_0_0_1px_rgba(52,211,153,0.18),0_0_10px_rgba(16,185,129,0.22)] transition-colors hover:border-[#34d399] hover:bg-[#071a0e] hover:text-[#86efac] cursor-pointer"
        >
          <Smartphone className="h-3.5 w-3.5 text-[#4ade80]" />
          {showHints && <span className="hidden sm:inline">{kPda}</span>}
          {hud.activeQuestsCount > 0 && (
            <span className="border border-[#34d399]/60 bg-[#103821] px-1 text-[9px] font-black text-[#86efac]">
              {hud.activeQuestsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleDrawer();
          }}
          title={showHints ? `Equipment, Armor & Backpack [${kInv}]` : 'Equipment and Backpack'}
          aria-label="Equipment and Backpack"
          className="scarred-tile-iron flex items-center gap-1 px-2 py-1.5 font-mono text-[10px] font-bold text-[#f2e8d9] hud-text-shadow cursor-pointer"
        >
          <Backpack className="h-3.5 w-3.5 text-[#94cf8a]" />
          {showHints && <span className="hidden sm:inline">{kInv}</span>}
        </button>
        {hud.playMode === 'creative' && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleBlockPicker();
            }}
            title={showHints ? `Block Palette [${kBlock}]` : 'Block Palette'}
            aria-label="Block Palette"
            className="scarred-tile-iron flex items-center gap-1 px-2 py-1.5 font-mono text-[10px] font-bold text-[#f2e8d9] hud-text-shadow cursor-pointer"
          >
            <Grid2x2 className="h-3.5 w-3.5 text-[#b5cbda]" />
            {showHints && <span className="hidden sm:inline">{kBlock}</span>}
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleLight();
          }}
          title={showHints ? `Cycle / Toggle Handheld Light [${kLight}]` : 'Toggle Handheld Light'}
          aria-label="Toggle Handheld Light"
          className={`flex items-center gap-1 px-2 py-1.5 font-mono text-[10px] font-bold hud-text-shadow cursor-pointer ${
            equipables.lightOn
              ? 'scarred-tile-rust text-[#fff2d2]'
              : 'scarred-tile-iron text-[#d2d7dc]'
          }`}
        >
          <Flashlight className="h-3.5 w-3.5" />
          {showHints && <span className="hidden sm:inline">{kLight}</span>}
        </button>
        {onCycleCameraMode && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCameraMode();
            }}
            title={showHints ? `Cycle Camera Mode [${kThird}]` : 'Cycle Camera Mode'}
            aria-label="Cycle Camera Mode"
            className="scarred-tile-iron flex items-center gap-1 px-2 py-1.5 font-mono text-[10px] font-bold text-[#e8ecef] hud-text-shadow cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5" />
            {showHints && <span className="hidden sm:inline">{kThird}</span>}
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleFullscreen();
          }}
          title={showHints ? `Toggle Fullscreen [${kFull}]` : 'Toggle Fullscreen'}
          aria-label="Toggle Fullscreen"
          className={`p-1.5 cursor-pointer ${
            hud.isFullscreen
              ? 'scarred-tile-rust text-[#fff0ca]'
              : 'scarred-tile-iron text-[#e8ecef]'
          }`}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          title="Mute / Unmute Audio"
          aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
          className="scarred-tile-iron p-1.5 text-[#e8ecef] cursor-pointer"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5 text-[#ee7c72]" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          title="Pause & Settings [Esc]"
          aria-label="Pause Expedition"
          className="scarred-tile-rust p-1.5 text-[#fff5e4] cursor-pointer"
        >
          <Pause className="h-3.5 w-3.5" />
        </button>
      </div>
      )}

      {/* CENTER: Directional Raider Detection Arcs */}
      {settings.showDetectionArcs !== false && hud.detectionArcs && hud.detectionArcs.length > 0 && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2">
          <svg width="256" height="256" viewBox="-128 -128 256 256" className="h-full w-full overflow-visible">
            {hud.detectionArcs.map((arc) => {
              const alpha = Math.max(0.2, Math.min(1, arc.intensity));
              const fillLen = 28 + arc.intensity * 48;
              const strokeCol = arc.alerted ? '#f04b3c' : '#f2c15e';
              const deg = (arc.bearingRad * 180) / Math.PI;
              return (
                <g key={arc.id} transform={`rotate(${deg})`}>
                  <path
                    d={`M ${-fillLen * 0.5} ${-92} A 92 92 0 0 1 ${fillLen * 0.5} ${-92}`}
                    fill="none"
                    stroke="rgba(14,18,22,0.55)"
                    strokeWidth="7"
                    strokeLinecap="round"
                  />
                  <path
                    d={`M ${-fillLen * 0.5} ${-92} A 92 92 0 0 1 ${fillLen * 0.5} ${-92}`}
                    fill="none"
                    stroke={strokeCol}
                    strokeOpacity={alpha}
                    strokeWidth={arc.alerted ? 5 : 4}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* CENTER: Universal Directional Incoming Attack Arrows (Raiders, Infected & Wildlife) */}
      {settings.showDamageIndicators !== false && hud.attackIndicators && hud.attackIndicators.length > 0 && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2">
          <svg width="224" height="224" viewBox="-112 -112 224 224" className="h-full w-full overflow-visible">
            {hud.attackIndicators.map((ind) => {
              const strokeCol = ind.isNearMiss ? '#e8d49c' : '#e05344';
              return (
                <g key={ind.id} transform={`rotate(${ind.bearingDeg})`} opacity={ind.alpha}>
                  <path
                    d="M -7 -70 L 0 -80 L 7 -70"
                    fill="none"
                    stroke="rgba(10,12,15,0.45)"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M -7 -70 L 0 -80 L 7 -70"
                    fill="none"
                    stroke={strokeCol}
                    strokeWidth={ind.isNearMiss ? 1.8 : 2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* CENTER: Timed Search / Eat / Mining Bars & Crosshair-Only Interact Prompt */}
      <div className="pointer-events-none fixed left-1/2 top-1/2 h-0 w-0">

        {/* Timed Container / Vehicle Search Bar — sleek, minimal hairline indicator */}
        {hud.searchLabel && (hud.searchProgress ?? 0) > 0.005 && (
          <div className="pointer-events-none absolute -top-16 left-1/2 w-48 -translate-x-1/2 px-1 py-0.5">
            <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.1em] text-[#e6ddd0]/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              <span className="truncate uppercase">{hud.searchLabel}</span>
              <span className="font-mono-tabular text-[#cbb17d]">{Math.round((hud.searchProgress ?? 0) * 100)}%</span>
            </div>
            <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#1a1816]/80 ring-1 ring-[#3d362f]/60">
              <div
                className="h-full w-full origin-left rounded-full bg-[#c9a96e]"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.searchProgress ?? 0))})` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-center gap-1 font-mono text-[8px] uppercase tracking-[0.16em] text-[#b4aa9c]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              {hud.activeInputMode === 'controller' ? (
                <>
                  <XboxGlyph glyph="B" size={11} />
                  <span>Cancel</span>
                </>
              ) : (
                <span>Esc to cancel</span>
              )}
            </div>
          </div>
        )}

        {/* Timed Hold-to-Eat / Drink Bar — exact same sleek hairline style as looting */}
        {hud.eatLabel && (hud.eatProgress ?? 0) > 0.005 && !(hud.searchLabel && (hud.searchProgress ?? 0) > 0.005) && (
          <div className="pointer-events-none absolute -top-16 left-1/2 w-48 -translate-x-1/2 px-1 py-0.5">
            <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.1em] text-[#e6ddd0]/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              <span className="truncate uppercase">{hud.eatLabel}</span>
              <span className="font-mono-tabular text-[#cbb17d]">{Math.round((hud.eatProgress ?? 0) * 100)}%</span>
            </div>
            <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#1a1816]/80 ring-1 ring-[#3d362f]/60">
              <div
                className="h-full w-full origin-left rounded-full bg-[#c9a96e]"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.eatProgress ?? 0))})` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-center gap-1 font-mono text-[8px] uppercase tracking-[0.16em] text-[#b4aa9c]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              {hud.activeInputMode === 'controller' ? (
                <span>Release RT to cancel</span>
              ) : (
                <span>Release LMB to cancel</span>
              )}
            </div>
          </div>
        )}

        {/* Progressive Block Mining Bar */}
        {hud.miningProgress > 0.01 && !(hud.searchLabel && (hud.searchProgress ?? 0) > 0.005) && (
          <div className="pointer-events-none absolute -top-14 left-1/2 w-40 -translate-x-1/2 border border-[#4a3d33] bg-[#191513]/92 px-2 py-1">
            <div className="mb-0.5 flex justify-between font-mono text-[9px] text-[#ebe2d3]">
              <span className="truncate">{hud.miningBlockName ?? 'Breaking'}</span>
              <span>{Math.round(hud.miningProgress * 100)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden bg-[#2e2621]">
              <div
                className="h-full origin-left bg-[#d9a452]"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.miningProgress))})` }}
              />
            </div>
          </div>
        )}

        {/* Charge & reload % bars removed — viewmodel animations and camera pull communicate both cleanly */}

        {/* STRICT CROSSHAIR-ONLY INTERACT PROMPT ([F] on KB/M, Xbox [X] on controller) */}
        {settings.showInteractPrompts !== false && hud.interactPrompt && (
          <div className="scarred-hud-strip absolute left-1/2 top-14 -translate-x-1/2 whitespace-nowrap border-[#d9743c] px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-[#fff3de] hud-text-shadow">
            {renderPromptWithGlyphs(hud.interactPrompt, hud.activeInputMode === 'controller')}
          </div>
        )}
      </div>

      {/* BOTTOM-LEFT: Compact 9-Zone Doll, Vitals, Stamina, Underwater Oxygen & Active Buff Chips */}
      {!hud.hudMinimalF1 && (settings.showVitals !== false || settings.showStatusChips !== false) && (
      <div
        className="fixed bottom-3.5 left-3.5 flex flex-col gap-2 transition-opacity duration-500"
        style={{
          opacity: vitalsCalm ? Math.min(hudOpacity, 0.34) : hudOpacity,
          transform: `scale(${hudScale})`,
          transformOrigin: 'bottom left',
        }}
      >
        {/* Active Status Chips (Light / Psilocybin / Joint / CBD / Painkillers / Calm / Ladder) */}
        {settings.showStatusChips !== false && (
        <div className="mb-0.5 flex max-w-[360px] flex-wrap gap-1.5">
          {equipables.lightOn && equipables.activeLight !== 'none' && (
            <span className="border border-[#d9a85a]/80 bg-[#241c11]/90 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#fae2b0]">
              {lightDef.name}
            </span>
          )}
          {hud.playMode === 'creative' && (
            <span
              className={`border px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                hud.creativeFlying
                  ? 'border-[#6ec4e8] bg-[#102633]/92 text-[#d4f2ff]'
                  : 'border-[#5a7585] bg-[#131d24]/90 text-[#b4cddb]'
              }`}
            >
              {hud.creativeFlying
                ? (showHints ? `CREATIVE NOCLIP FLIGHT [${kCustom}]` : 'CREATIVE NOCLIP FLIGHT')
                : (showHints ? `CREATIVE GODMODE · [${kCustom}] FLY` : 'CREATIVE GODMODE')}
            </span>
          )}
          {hud.onLadder && (
            <span className="border border-[#7aa2bd] bg-[#13202a]/90 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#cde5f5]">
              {showHints ? `LADDER [${kFwd}/${kBack}]` : 'LADDER'}
            </span>
          )}
          {hud.onBicycle && (
            <span className="inline-flex items-center gap-1 border border-[#c95a2e] bg-[#241c11]/90 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#f5dcb3]">
              {hud.vehicleKind === 'moped' ? (
                hud.vehicleSeat === 1 ? (
                  hud.activeInputMode === 'controller' ? (
                    <>
                      MOPED PASSENGER · AIM &amp; SHOOT{showHints && <> · <XboxGlyph glyph="X" size={11} /> GET OFF</>}
                    </>
                  ) : (
                    showHints ? `MOPED PASSENGER · AIM & SHOOT · [${kInteract}] GET OFF` : 'MOPED PASSENGER'
                  )
                ) : hud.activeInputMode === 'controller' ? (
                  <>
                    MOPED{showHints && <> · <XboxGlyph glyph="X" size={11} /> GET OFF</>}
                  </>
                ) : (
                  showHints ? `MOPED · NO STAMINA · [${kInteract}] GET OFF` : 'MOPED'
                )
              ) : hud.activeInputMode === 'controller' ? (
                <>
                  TRAIL BIKE{showHints && <> · <XboxGlyph glyph="X" size={11} /> DISMOUNT</>}
                </>
              ) : (
                showHints ? `TRAIL BIKE · LOOK L/R · [${kInteract}] DISMOUNT` : 'TRAIL BIKE'
              )}
            </span>
          )}
          {hud.inCave && (
            <span className="border border-[#6a8194] bg-[#1e1916]/90 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#b8cbd9]">
              LIMESTONE CAVE
            </span>
          )}
          {hud.psilocybinActive && (
            <span className="border border-[#a87cd8] bg-[#251733]/92 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#e6d0ff]">
              FOCUS +PERC ({Math.ceil(hud.psilocybinSec)}s)
            </span>
          )}
          {hud.cbdHealSec > 0.5 && (
            <span className="border border-[#6ea86a] bg-[#162617]/92 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#d2f0cf]">
              CBD HEAL ({Math.ceil(hud.cbdHealSec)}s)
            </span>
          )}
          {hud.painkillerSec > 0.5 && (
            <span className="border border-[#d49d56] bg-[#2a1f12]/92 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#f5dcb3]">
              PAINKILLER ({Math.ceil(hud.painkillerSec)}s)
            </span>
          )}
          {hud.hempCalmSec > 0.5 && (
            <span className="border border-[#7da260] bg-[#182414]/92 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#d5ebc4]">
              CALM ({Math.ceil(hud.hempCalmSec)}s)
            </span>
          )}
          {hud.jointActive && (hud.jointSec ?? 0) > 0.5 && (
            <span className="border border-[#a855f7] bg-[#241236]/92 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#e9d5ff]">
              HIGH · +22% DMG RES · -END ({Math.ceil(hud.jointSec ?? 0)}s)
            </span>
          )}
        </div>
        )}

        {settings.showVitals !== false && (
        <div className="scarred-hud-plate flex items-center gap-2.5 px-3 py-2">
          {/* 9-Zone Anatomical Silhouette inside dark recessed bezel */}
          <div className="scarred-bar-track shrink-0 p-1">
            <svg width="32" height="50" viewBox="0 0 34 54">
              <circle cx="17" cy="6.5" r="4.5" fill={zoneColor(z.head.hp / 100, z.head.bleeding > 0)} />
              <rect x="14.5" y="11" width="5" height="2.5" rx="0.6" fill={zoneColor(z.neck.hp / 100, z.neck.bleeding > 0)} />
              <rect x="12" y="14" width="10" height="9.5" rx="1" fill={zoneColor(z.thorax.hp / 100, z.thorax.bleeding > 0)} />
              <rect x="13" y="24.2" width="8" height="7" rx="1" fill={zoneColor(z.abdomen.hp / 100, z.abdomen.bleeding > 0)} />
              <rect x="12" y="32" width="10" height="3" rx="0.8" fill={zoneColor(z.pelvis.hp / 100, z.pelvis.bleeding > 0)} />
              <rect x="6" y="14" width="4.5" height="15" rx="1" fill={zoneColor(z.leftArm.hp / 100, z.leftArm.bleeding > 0)} />
              <rect x="23.5" y="14" width="4.5" height="15" rx="1" fill={zoneColor(z.rightArm.hp / 100, z.rightArm.bleeding > 0)} />
              <rect x="11.5" y="36" width="4.5" height="16" rx="1" fill={zoneColor(z.leftLeg.hp / 100, z.leftLeg.bleeding > 0)} />
              <rect x="18" y="36" width="4.5" height="16" rx="1" fill={zoneColor(z.rightLeg.hp / 100, z.rightLeg.bleeding > 0)} />
            </svg>
          </div>

          <div className="flex w-52 flex-col gap-1 font-mono hud-text-shadow">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold tabular-nums text-[#f7efe2]">VITAL {vitalPct}%</span>
              <span className="text-[10px] text-[#cbbca9]">
                END Lv.{hud.skills.endurance.level} · {hud.stealthLabel}
              </span>
            </div>

            {/* Health bar (textured pixel-art gauge) */}
            <div className="scarred-bar-track h-2.5 w-full">
              <div
                className={`h-full origin-left ${vitalPct < 35 ? 'scarred-bar-fill-rad' : 'scarred-bar-fill-hp'}`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, vitalPct / 100))})` }}
              />
            </div>

            {/* Stamina bar (textured pixel-art gauge) */}
            <div className="flex items-center gap-1.5">
              <span className="w-7 text-[9px] font-bold text-[#c7d0d6]">STM</span>
              <div className="scarred-bar-track h-2 flex-1">
                <div
                  className="scarred-bar-fill-rust h-full origin-left"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, staminaPct / 100))})` }}
                />
              </div>
            </div>

            {/* Underwater Oxygen Bar */}
            {showOxygen && (
              <div className="flex items-center gap-1.5">
                <Droplets className="h-3 w-3 text-[#6cc8f5]" />
                <div className="scarred-bar-track h-2 flex-1">
                  <div
                    className={`h-full origin-left ${hud.oxygenPct < 25 ? 'scarred-bar-fill-rad' : 'scarred-bar-fill-h2o'}`}
                    style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.oxygenPct / 100))})` }}
                  />
                </div>
                <span className="text-[9px] font-bold text-[#a4dcf8]">{Math.round(hud.oxygenPct)}%</span>
              </div>
            )}

            {/* Compact Nutrition / Temp / Rad */}
            <div className="flex items-center justify-between text-[9px] text-[#9d9286]">
              <span className={bio.calories < 350 ? 'font-bold text-[#e37d62]' : ''}>
                KCAL {Math.round(bio.calories)}
              </span>
              <span className={bio.hydration < 25 ? 'font-bold text-[#e37d62]' : ''}>
                H2O {Math.round(bio.hydration)}%
              </span>
              <span className={bio.coreTempC < 35.2 ? 'font-bold text-[#6bc4f5]' : ''}>
                {bio.coreTempC.toFixed(1)}°C
              </span>
              <span className={bio.radiationMsv > 4 ? 'font-bold text-[#89e66c]' : ''}>
                {bio.radiationMsv.toFixed(0)}mSv
              </span>
            </div>

            {/* Active Status / Sickness / Hot Meal Buff Badges */}
            {(((hud.foodPoisoning ?? 0) > 0.08) ||
              ((hud.infection ?? 0) > 0.08) ||
              ((hud.hotMealBuffSec ?? 0) > 1)) && (
              <div className="flex flex-wrap gap-1 pt-0.5 text-[8px] font-bold uppercase tracking-wider">
                {(hud.foodPoisoning ?? 0) > 0.08 && (
                  <span className="border border-[#7b9444] bg-[#212b11] px-1.5 py-0.5 text-[#c8eb78]">
                    SICK {Math.round((hud.foodPoisoning ?? 0) * 100)}%
                  </span>
                )}
                {(hud.infection ?? 0) > 0.08 && (
                  <span className="border border-[#9e4741] bg-[#2c1412] px-1.5 py-0.5 text-[#f29d96]">
                    INFECT {Math.round((hud.infection ?? 0) * 100)}%
                  </span>
                )}
                {(hud.hotMealBuffSec ?? 0) > 1 && (
                  <span className="border border-[#b5873e] bg-[#2b2010] px-1.5 py-0.5 text-[#f2cd83]">
                    WARM {Math.round(hud.hotMealBuffSec ?? 0)}s
                  </span>
                )}
              </div>
            )}

            {/* Geiger Counter / Dosimeter Readout Widget when held or trinket-equipped */}
            {(hud.holdingGeiger || hud.dosimeterActive) && (
              <div className="flex items-center gap-1.5 rounded-[2px] border border-[#b88635]/70 bg-[#1a1510]/95 px-2 py-1 font-mono-tabular text-[10px] text-[#e0b25c]">
                <Radio className="h-3 w-3 text-[#d97646]" />
                <span>
                  {hud.holdingGeiger ? 'GEIGER' : 'DOSIMETER'}: {(hud.radiationRateMsvH ?? 0).toFixed(2)} mSv/h
                </span>
              </div>
            )}

            {/* Active Trinket Badges */}
            {hud.activeTrinkets && hud.activeTrinkets.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {hud.activeTrinkets.map((tr) => (
                  <span
                    key={tr.id}
                    title={`${tr.name}: ${tr.summary}`}
                    className="border border-[#38434c] bg-[#191513]/90 px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-wider text-[#e8e3d8]"
                    style={{ borderLeftColor: tr.color, borderLeftWidth: '3px' }}
                  >
                    {tr.shortTag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        )}
      </div>
      )}

      {/* BOTTOM-RIGHT: Active Equipment Card + Smooth Mouse-Wheel Sliding Hotbar Strip */}
      {!hud.hudMinimalF1 && settings.showHotbar !== false && (
      <div
        className="pointer-events-auto fixed bottom-3.5 right-3.5 flex flex-col items-end gap-1.5"
        style={{
          opacity: hudOpacity,
          transform: `scale(${hudScale})`,
          transformOrigin: 'bottom right',
        }}
      >
        {/* Active Weapon / Tool / Block Detail */}
        <div className="scarred-hud-plate flex items-center gap-3 px-3.5 py-2 font-mono hud-text-shadow">
          <div className="text-right">
            <div className="flex items-center justify-end gap-2 text-xs font-bold uppercase tracking-wider text-[#f8efe0]">
              {hud.cameraMode && hud.cameraMode !== 'first' && (
                <span className="border border-[#6a7a5c] bg-[#192016] px-1.5 py-0.5 text-[9px] text-[#c4e6a4]">
                  {hud.cameraMode === 'free'
                    ? (showHints ? `FREECAM [${kThird}]` : 'FREECAM')
                    : (showHints ? `3P CAM [${kThird}]` : '3P CAM')}
                </span>
              )}
              {hud.nvgEquipped && (
                <span className={`border px-1.5 py-0.5 text-[9px] ${hud.nvgOn ? 'border-[#5ef28f] bg-[#0e2a17] text-[#86ffae]' : 'border-[#4d5950] bg-[#141a16] text-[#a5b8aa]'}`}>
                  NVG {hud.nvgOn ? 'ON' : 'OFF'}{showHints ? ` [${kNvg}]` : ''}
                </span>
              )}
              {activeSlot?.kind === 'weapon' && hud.fireMode && hud.weaponCode !== 'wpn_hunting_bow' && hud.weaponCode !== 'wpn_slingshot' && (
                <span className="border border-[#8c6942] bg-[#261c12] px-1.5 py-0.5 text-[9px] text-[#f5c874]">
                  {hud.fireMode.toUpperCase()}{hud.canSwitchFireMode && showHints ? ` [${kFireMode}]` : ''}
                </span>
              )}
              {activeSlot?.kind === 'weapon' && hud.hasRangefinder && hud.rangefinderDistM !== null && (
                <span className="border border-[#4c7e91] bg-[#132229] px-1.5 py-0.5 text-[9px] text-[#98dbf8]">
                  {hud.rangefinderDistM?.toFixed(0)}m
                </span>
              )}
              <span>{activeSlot?.label ?? hud.weaponName}</span>
            </div>
            <div className="text-[10px] text-[#c8b9a6]">
              {activeSlot?.kind === 'weapon'
                ? hud.weaponCode === 'wpn_hunting_bow'
                  ? (showHints ? `DRAW [LMB] · ARROWS ${hud.ammoReserve} · [${kCustom}] MODS` : `ARROWS ${hud.ammoReserve}`)
                  : (showHints
                    ? `MAG ${hud.ammoInMag}/${hud.magCapacity} · RES ${hud.ammoReserve} · [${kReload}] · [${kCustom}] MODS${hud.canSwitchFireMode ? ` · [${kFireMode}] MODE` : ''}`
                    : `MAG ${hud.ammoInMag}/${hud.magCapacity} · RES ${hud.ammoReserve}`)
                : activeSlot?.kind === 'block'
                  ? (showHints ? `STOCK ×${activeSlot.count ?? 0} · [RMB] PLACE · [${kBlock}] PALETTE` : `STOCK ×${activeSlot.count ?? 0}`)
                  : activeSlot?.kind === 'empty_hand'
                    ? hud.activeInputMode === 'controller'
                      ? (
                        <span className="inline-flex items-center gap-1">
                          BARE HANDS{showHints && <> · <XboxGlyph glyph="X" size={11} /> INTERACT</>}
                        </span>
                      )
                      : (showHints ? `BARE HANDS · FAST SPRINT · [${kInteract}] INTERACT` : 'BARE HANDS')
                    : (showHints ? 'MELEE / TOOL · HOLD [LMB] CLEAVE OR MINE' : 'MELEE / TOOL')}
            </div>
            {activeSlot?.kind === 'weapon' && hud.activeAttachments && (
              <ActiveAttachmentChips attachments={hud.activeAttachments} />
            )}
          </div>
          {activeSlot?.kind === 'weapon' && (
            <div className="border-l border-[#3f352d] pl-3 text-right">
              <div className="text-xl font-black leading-none text-[#e07d4c]">
                {hud.weaponCode === 'wpn_hunting_bow' ? hud.ammoReserve : hud.ammoInMag}
              </div>
              <div className="text-[9px] text-[#8f8479]">
                /{hud.weaponCode === 'wpn_hunting_bow' ? 'ARW' : hud.ammoReserve}
              </div>
            </div>
          )}
        </div>

        {/* Smooth Sliding Weapon/Tool/Block Wheel Strip (with rusted pixel-art slots + isometric icons) */}
        <div className="scarred-hud-plate flex items-center gap-1.5 p-1.5">
          {visibleHotbar.map((slot, i) => {
            const realIndex = startIdx + i;
            const isActive = realIndex === activeHotbarIndex;
            const iconSrc = visibleHotbarIcons[i];

            const hasDur =
              typeof slot.durability === 'number' &&
              typeof slot.maxDurability === 'number' &&
              slot.maxDurability > 0;
            const durRatio = hasDur ? Math.max(0, Math.min(1, slot.durability! / slot.maxDurability!)) : 1;

            return (
              <button
                key={slot.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectHotbarIndex(realIndex);
                }}
                title={`${slot.label} (Mouse Wheel or ${realIndex + 1})`}
                className={`relative flex h-12 w-12 flex-col items-center justify-center transition-transform duration-150 cursor-pointer ${
                  isActive
                    ? 'scarred-slot-active scale-105 text-[#fff6e5]'
                    : 'scarred-slot text-[#c4bbb0] opacity-90 hover:opacity-100'
                }`}
              >
                <span className="absolute left-1 top-0.5 font-mono text-[8px] font-bold text-[#c7b9a6] hud-text-shadow">
                  {realIndex + 1}
                </span>
                <img
                  src={iconSrc}
                  alt={slot.label}
                  className="h-8 w-8 object-contain pointer-events-none"
                  style={PIXELATED_STYLE}
                  draggable={false}
                />
                {typeof slot.count === 'number' && slot.kind === 'block' && (
                  <span className="absolute bottom-0.5 right-1 font-mono text-[8px] font-bold text-[#f4a064] hud-text-shadow">
                    {slot.count}
                  </span>
                )}
                {hasDur && (
                  <span className="scarred-bar-track absolute bottom-0.5 left-1 right-1 h-[3px]">
                    <span
                      className={`block h-full origin-left ${durRatio < 0.25 ? 'scarred-bar-fill-rad' : 'scarred-bar-fill-hp'}`}
                      style={{ transform: `scaleX(${durRatio})` }}
                    />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* Directional NPC Subtitles (raider subtitles permanently disabled) */}
      {!hud.hudMinimalF1 && settings.showSubtitles !== false && hud.chatterLines && hud.chatterLines.some((l) => l.tone === 'npc') && (
        <div className="fixed bottom-32 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
          {hud.chatterLines
            .filter((line) => line.tone === 'npc')
            .slice(0, 2)
            .map((line) => {
              const dir = line.bearingDeg < -30 ? '← ' : line.bearingDeg > 30 ? ' →' : '';
              return (
                <div
                  key={line.id}
                  className="border border-[#9a7b4f]/80 bg-[#181410]/90 px-3 py-1 font-mono text-[11px] text-[#efe3cd]"
                  style={{ opacity: Math.max(0.15, Math.min(1, line.alpha)) }}
                >
                  <span className="font-bold uppercase text-[#e2b45a]">{line.speaker}:</span>{' '}
                  “{line.text}”{' '}
                  <span className="text-[9px] text-[#b4a07e]">
                    ({Math.round(line.distanceM)}m{dir})
                  </span>
                </div>
              );
            })}
        </div>
      )}

      {/* Left-Side Chat Box (supports Singleplayer + Multiplayer typing & World Messages toggle) */}
      {!hud.hudMinimalF1 && settings.showChatBox !== false && (() => {
        const showWorld = Boolean(settings.showWorldMessages);
        const chatLog = hud.chatLog ?? [];
        const entries: typeof chatLog = [];
        for (let i = chatLog.length - 1; i >= 0 && entries.length < 6; i--) {
          const e = chatLog[i];
          if (e.kind === 'chat' || showWorld) entries.push(e);
        }
        entries.reverse();
        const showPanel = chatOpen || entries.length > 0;
        if (!showPanel && !onOpenChat) return null;
        return (
          <div
            className="fixed bottom-[142px] left-3.5 flex w-80 max-w-[42vw] flex-col gap-1"
            style={{ opacity: chatOpen ? 1 : hudOpacity * 0.92 }}
          >
            {entries.length > 0 && (
              <div className="flex flex-col gap-0.5 border border-[#40362e]/75 bg-[#14110f]/72 px-2 py-1.5 font-mono text-[10px] leading-snug">
                {entries.map((entry) => (
                  <div key={entry.id} className="break-words">
                    {entry.kind === 'chat' ? (
                      <>
                        <span className="font-bold text-[#de7a48]">{entry.sender ?? 'You'}:</span>{' '}
                        <span className="text-[#f3efe6]">{entry.text}</span>
                      </>
                    ) : (
                      <span className="text-[#b8c1c8]">{entry.text}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {chatOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSubmitChat?.();
                }}
                className="pointer-events-auto flex items-center gap-1 border border-[#c95a2e]/85 bg-[#14110f]/94 px-2 py-1"
              >
                <input
                  type="text"
                  autoFocus
                  maxLength={180}
                  value={chatDraft}
                  placeholder={hud.mpConnected ? 'Message co-op chat…' : 'Type local chat…'}
                  onChange={(e) => onChatDraftChange?.(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      onCloseChat?.();
                    }
                  }}
                  className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-[#f3efe6] outline-none placeholder:text-[#6f7b85]"
                />
                <button
                  type="submit"
                  className="border border-[#8c6b35] bg-[#2a2114] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#f3dca8] hover:border-[#c95a2e] cursor-pointer"
                >
                  Send
                </button>
              </form>
            )}
            {!chatOpen && onOpenChat && (
              <button
                type="button"
                onClick={onOpenChat}
                className="scarred-tile-iron pointer-events-auto self-start px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#e4d8c8] hud-text-shadow cursor-pointer"
              >
                {showHints ? '[T] Chat' : 'Chat'}
              </button>
            )}
          </div>
        );
      })()}

      {/* Minimal Tactical Lean Indicator */}
      {!hud.hudMinimalF1 && settings.showLeanIndicator !== false && hud.leanSide !== undefined && hud.leanSide !== 0 && (
        <div className="fixed left-1/2 top-[56%] -translate-x-1/2 border border-[#c95a2e]/75 bg-[#161311]/75 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-widest text-[#f3dca8]">
          {hud.leanSide < 0 ? '◄ LEAN L' : 'LEAN R ►'}
        </div>
      )}

      {/* Controller-Only Subtle Bottom Action Legend Bar */}
      {!hud.hudMinimalF1 && hud.activeInputMode === 'controller' && (
        <div className="pointer-events-none fixed bottom-1 left-1/2 flex max-w-[96vw] -translate-x-1/2 flex-wrap justify-center">
          <ControllerLegendBar
            items={[
              { glyph: 'LS', label: 'Move' },
              { glyph: 'A', label: 'Jump' },
              { glyph: 'X', label: 'Interact/Reload' },
              { glyph: 'Y', label: 'Inventory' },
              { glyph: 'LT', label: hud.isAiming ? 'ADS' : 'Aim/Place' },
              { glyph: 'RT', label: 'Fire/Mine' },
              { glyph: 'LB', label: 'Slot' },
              { glyph: 'RB', label: 'Slot' },
              ...(hud.isAiming
                ? [
                    { glyph: 'L3' as const, label: 'Lean L' },
                    { glyph: 'R3' as const, label: 'Lean R' },
                  ]
                : []),
              { glyph: 'START', label: 'Pause' },
            ]}
          />
        </div>
      )}

      {/* Active Controller Badge Top-Center Helper */}
      {!hud.hudMinimalF1 && hud.activeInputMode === 'controller' && (
        <div className="pointer-events-none fixed right-3.5 bottom-[112px] flex items-center gap-1 border border-[#4e4137]/75 bg-[#191513]/80 px-2 py-0.5 font-mono text-[9px] text-[#9eb1bf]">
          <XboxGlyph glyph="DPAD_LEFT" size={12} /> Craft
          <span className="text-[#615043]">|</span>
          <XboxGlyph glyph="DPAD_RIGHT" size={12} /> Map
          <span className="text-[#615043]">|</span>
          <XboxGlyph glyph="DPAD_UP" size={12} /> Light
        </div>
      )}

      {/* Bed Sleep Fade-to-Black Overlay */}
      {hud.sleepFadeAlpha !== undefined && hud.sleepFadeAlpha > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#090706]"
          style={{ opacity: Math.max(0, Math.min(1, hud.sleepFadeAlpha)) }}
        >
          <span className="font-mono text-sm uppercase tracking-[0.35em] text-[#e6d7bd]">
            RESTING UNTIL MORNING…
          </span>
        </div>
      )}

      {/* Sleep Deprivation Involuntary Pass-Out Blackout Overlay */}
      {(hud.sleepPassOutAlpha ?? 0) > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-[#060504]"
          style={{ opacity: Math.max(0, Math.min(1, hud.sleepPassOutAlpha ?? 0)) }}
        >
          <span className="font-mono text-sm uppercase tracking-[0.32em] text-[#e69a5c]">
            {(hud.hoursWithoutSleep ?? 0) >= 72 ? 'CRITICAL EXHAUSTION — COLLAPSING' : 'PASSED OUT FROM EXHAUSTION'}
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#9b8d79]">
            {Math.floor((hud.hoursWithoutSleep ?? 0) / 24)}d {Math.floor((hud.hoursWithoutSleep ?? 0) % 24)}h awake — find a bedroll to sleep
          </span>
        </div>
      )}
      </div>

      {/* UNSCALED EXACT-CENTER CROSSHAIR & HITMARKER (locked to viewport 50%, 50%) */}
      <div
        data-testid="hud-crosshair"
        className="pointer-events-none fixed left-1/2 top-1/2 z-20 h-0 w-0"
        style={
          hud.cameraMode === 'third' && (hud.crosshairOffsetX || hud.crosshairOffsetY)
            ? {
                transform: `translate(${hud.crosshairOffsetX ?? 0}px, ${hud.crosshairOffsetY ?? 0}px)`,
              }
            : undefined
        }
      >
        {settings.showCrosshair !== false && hud.cameraMode !== 'free' && !(hud.isAiming && ((hud.scopeVisual && hud.scopeVisual !== 'none') || hud.scopeType !== 'iron')) && (!hud.isAiming || hud.cameraMode === 'third') && (() => {
          const style = settings.crosshairStyle ?? 'cross';
          const color = hud.cameraMode === 'third' && hud.isAiming ? '#f5be4f' : (settings.crosshairColor ?? '#f5f0e0');
          const size = Math.max(3, Math.min(16, settings.crosshairSize ?? 7));
          const baseGap = Math.max(0, Math.min(14, settings.crosshairGap ?? 4));
          const bloomAdd = settings.crosshairDynamic !== false ? Math.max(0, (hud.accuracyBloomPx - 8) * 0.65) : 0;
          const gap = baseGap + bloomAdd;
          const thick = Math.max(1, Math.min(4, settings.crosshairThickness ?? 1.5));
          const opacity = Math.max(0.25, Math.min(1, settings.crosshairOpacity ?? 0.85));
          const showDot = style === 'dot' || style === 'cross_dot' || settings.crosshairCenterDot !== false;
          const outline = settings.crosshairOutline !== false;
          const c = 48;
          const drawLine = (x1: number, y1: number, x2: number, y2: number, key: string) => (
            <g key={key}>
              {outline && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#000000" strokeWidth={thick + 1.8} strokeLinecap="square" opacity={0.72} />}
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={thick} strokeLinecap="square" />
            </g>
          );
          return (
            <svg
              width="96"
              height="96"
              viewBox="0 0 96 96"
              className="pointer-events-none absolute"
              style={{ left: -48, top: -48, opacity }}
            >
              {(style === 'cross' || style === 'cross_dot') && (
                <>
                  {drawLine(c, c - gap - size, c, c - gap, 't')}
                  {drawLine(c, c + gap, c, c + gap + size, 'b')}
                  {drawLine(c - gap - size, c, c - gap, c, 'l')}
                  {drawLine(c + gap, c, c + gap + size, c, 'r')}
                </>
              )}
              {style === 't_shape' && (
                <>
                  {drawLine(c, c + gap, c, c + gap + size, 'b')}
                  {drawLine(c - gap - size, c, c - gap, c, 'l')}
                  {drawLine(c + gap, c, c + gap + size, c, 'r')}
                </>
              )}
              {style === 'circle' && (
                <>
                  {outline && <circle cx={c} cy={c} r={gap + size * 0.7} fill="none" stroke="#000000" strokeWidth={thick + 1.6} opacity={0.7} />}
                  <circle cx={c} cy={c} r={gap + size * 0.7} fill="none" stroke={color} strokeWidth={thick} />
                </>
              )}
              {style === 'chevron' && (
                <>
                  {outline && (
                    <path
                      d={`M ${c - size} ${c + gap + size * 0.65} L ${c} ${c + gap * 0.35} L ${c + size} ${c + gap + size * 0.65}`}
                      fill="none"
                      stroke="#000000"
                      strokeWidth={thick + 1.8}
                      opacity={0.72}
                    />
                  )}
                  <path
                    d={`M ${c - size} ${c + gap + size * 0.65} L ${c} ${c + gap * 0.35} L ${c + size} ${c + gap + size * 0.65}`}
                    fill="none"
                    stroke={color}
                    strokeWidth={thick}
                  />
                </>
              )}
              {showDot && (
                <>
                  {outline && <circle cx={c} cy={c} r={Math.max(1.5, thick * 0.9) + 0.9} fill="#000000" opacity={0.72} />}
                  <circle cx={c} cy={c} r={Math.max(1.5, thick * 0.9)} fill={color} />
                </>
              )}
              {hud.cameraMode === 'third' && (
                <rect x={c - 15} y={c - 15} width="30" height="30" fill="none" stroke="#f5f1e8" strokeWidth="1" opacity="0.28" />
              )}
            </svg>
          );
        })()}

        {/* Hitmarker (color-coded: white hit, red kill, amber headshot, blue armor stop) */}
        {settings.showHitMarker !== false && hud.hitMarkerTimer > 0.01 && (() => {
          const hmColor =
            hud.hitMarkerKind === 'kill'
              ? '#eb4c3b'
              : hud.hitMarkerKind === 'headshot'
                ? '#f5be4f'
                : hud.hitMarkerKind === 'armor'
                  ? '#6bc4f5'
                  : '#efe6d8';
          return (
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              className="pointer-events-none absolute"
              style={HITMARKER_POS_STYLE}
            >
              <line x1="5" y1="5" x2="10" y2="10" stroke={hmColor} strokeWidth={hud.hitMarkerKind === 'kill' ? 2.8 : 2.1} />
              <line x1="23" y1="5" x2="18" y2="10" stroke={hmColor} strokeWidth={hud.hitMarkerKind === 'kill' ? 2.8 : 2.1} />
              <line x1="5" y1="23" x2="10" y2="18" stroke={hmColor} strokeWidth={hud.hitMarkerKind === 'kill' ? 2.8 : 2.1} />
              <line x1="23" y1="23" x2="18" y2="18" stroke={hmColor} strokeWidth={hud.hitMarkerKind === 'kill' ? 2.8 : 2.1} />
            </svg>
          );
        })()}
      </div>
    </div>
  );
});

const ActiveAttachmentChips = React.memo<{ attachments: Record<string, string> }>(({ attachments }) => {
  const entries = useMemo(() => Object.entries(attachments), [attachments]);
  if (entries.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap justify-end gap-1">
      {entries.map(([slotKey, attId]) => (
        <span
          key={slotKey}
          className="border border-[#473c2c] bg-[#1c1710] px-1 py-0.5 text-[8px] uppercase text-[#e6bd78]"
        >
          {attId.replace(/^(opt|muz|und|ub|rail|mag|stk)_/, '').replace(/_/g, ' ')}
        </span>
      ))}
    </div>
  );
});
