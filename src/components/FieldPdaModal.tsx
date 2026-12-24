import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { FRONTIER_PLANT_GUIDE } from '../sim/npcs';
import { HudSnapshot } from '../sim/uiTypes';
import { WorldMapModal } from './WorldMapModal';

export type FieldPdaTab = 'map' | 'status' | 'journal' | 'database';

interface FieldPdaModalProps {
  hud: HudSnapshot;
  initialTab?: FieldPdaTab;
  onSetWaypoint: (x: number, z: number, label: string) => void;
  onClearWaypoint: () => void;
  onFastTravel: (poiId: string) => void;
  onClose: () => void;
}

const QUEST_LEADS_PER_PAGE = 4;
const ACTIVE_PER_PAGE = 2;
const PLANTS_PER_PAGE = 4;
const DB_SITES_PER_PAGE = 6;

const BAR_FILL_CLASS = {
  green: 'pda-bar-fill-green',
  amber: 'pda-bar-fill-amber',
  red: 'pda-bar-fill-red',
} as const;

function SpriteMeterBar({
  label,
  value,
  unit = '%',
  iconSrc,
}: {
  label: string;
  value: number;
  unit?: string;
  iconSrc?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const barTone = pct >= 55 ? 'green' : pct >= 28 ? 'amber' : 'red';
  const textTone =
    barTone === 'green' ? 'text-[#86efac]' : barTone === 'amber' ? 'text-[#fcd34d]' : 'text-[#fca5a5]';
  return (
    <div className="pda-crt-panel min-w-0 px-2.5 py-2">
      <div className="mb-1.5 flex items-center justify-between gap-1 font-mono text-[10px] tracking-wider">
        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[#9ae6b4]">
          {iconSrc && (
            <img
              src={iconSrc}
              alt=""
              className="pda-pixel h-3.5 w-3.5 shrink-0 object-contain opacity-90"
            />
          )}
          <span className="truncate">{label}</span>
        </span>
        <span className={`shrink-0 font-bold tabular-nums ${textTone}`}>
          {pct}
          {unit}
        </span>
      </div>
      <div className="pda-bar-trough relative h-3.5 w-full overflow-hidden p-[1px]">
        <div
          className={`h-full transition-[width] duration-150 ${BAR_FILL_CLASS[barTone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function AnalogGauge({
  label,
  valueText,
  fraction,
  subText,
}: {
  label: string;
  valueText: string;
  fraction: number;
  subText: string;
}) {
  const clamped = Math.max(0, Math.min(1, fraction));
  const deg = -118 + clamped * 236;
  return (
    <div className="pda-crt-panel flex min-w-0 flex-col items-center justify-center px-2 py-2">
      <div className="relative h-[64px] w-[74px] shrink-0">
        <img
          src="/assets/ui/pda/gauge_blank.png"
          alt=""
          className="pda-pixel h-full w-full object-contain opacity-95"
        />
        <svg
          viewBox="0 0 100 88"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <g transform={`rotate(${deg} 50 56)`}>
            <line
              x1="50"
              y1="56"
              x2="50"
              y2="18"
              stroke={clamped > 0.78 ? '#f87171' : clamped > 0.52 ? '#fbbf24' : '#4ade80'}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </g>
          <circle cx="50" cy="56" r="6" fill="#3a332d" stroke="#86efac" strokeWidth="1.8" />
        </svg>
      </div>
      <div className="mt-1 whitespace-nowrap font-mono text-xs font-bold tabular-nums text-[#ecfdf5]">{valueText}</div>
      <div className="max-w-full truncate font-mono text-[9px] tracking-wider text-[#6ec992]">
        {label} ({subText})
      </div>
    </div>
  );
}

/**
 * Industrial Rust/Steel & Phosphor-Green CRT Field PDA
 * Sliced directly from local pixel-art UI sprite sheet (`/assets/ui/pda/*`).
 * Unified zero-scroll handheld terminal hosting Map, Status, Journal, and Database.
 */
export const FieldPdaModal: React.FC<FieldPdaModalProps> = ({
  hud,
  initialTab = 'journal',
  onSetWaypoint,
  onClearWaypoint,
  onFastTravel,
  onClose,
}) => {
  const [tab, setTab] = useState<FieldPdaTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [scanlinesOn, setScanlinesOn] = useState(true);
  const [journalSub, setJournalSub] = useState<'quests' | 'plants'>('quests');
  const [activePage, setActivePage] = useState(0);
  const [leadPage, setLeadPage] = useState(0);
  const [plantPage, setPlantPage] = useState(0);
  const [dbSub, setDbSub] = useState<'flora' | 'sites'>('flora');
  const [dbSitePage, setDbSitePage] = useState(0);

  const activeQuests = useMemo(() => hud.quests.filter((q) => q.status === 'active'), [hud.quests]);
  const availableQuests = useMemo(() => hud.quests.filter((q) => q.status === 'available'), [hud.quests]);
  const completedQuests = useMemo(() => hud.quests.filter((q) => q.status === 'completed'), [hud.quests]);
  const discoveredPois = useMemo(() => hud.worldMap.pois.filter((p) => p.discovered), [hud.worldMap.pois]);

  const ambTemp = Math.round(hud.ambientTempC ?? 16);
  const coreTemp = hud.bio?.coreTempC ?? 37;
  const heartRate = Math.round(hud.bio?.heartRateBpm ?? 72);
  const clockStr = hud.timeOfDayStr || '15:11';
  const bloodPct = Math.max(0, Math.min(100, Math.round(((hud.bio?.bloodMl ?? 5000) / 5000) * 100)));
  const caloriesPct = Math.max(0, Math.min(100, Math.round(((hud.bio?.calories ?? 2200) / 2500) * 100)));

  const totalActivePages = Math.max(1, Math.ceil(activeQuests.length / ACTIVE_PER_PAGE));
  const clampedActivePage = Math.min(activePage, totalActivePages - 1);
  const visibleActive = activeQuests.slice(
    clampedActivePage * ACTIVE_PER_PAGE,
    (clampedActivePage + 1) * ACTIVE_PER_PAGE,
  );

  const totalLeadPages = Math.max(1, Math.ceil(availableQuests.length / QUEST_LEADS_PER_PAGE));
  const clampedLeadPage = Math.min(leadPage, totalLeadPages - 1);
  const visibleLeads = availableQuests.slice(
    clampedLeadPage * QUEST_LEADS_PER_PAGE,
    (clampedLeadPage + 1) * QUEST_LEADS_PER_PAGE,
  );

  const totalPlantPages = Math.max(1, Math.ceil(FRONTIER_PLANT_GUIDE.length / PLANTS_PER_PAGE));
  const clampedPlantPage = Math.min(plantPage, totalPlantPages - 1);
  const visiblePlants = FRONTIER_PLANT_GUIDE.slice(
    clampedPlantPage * PLANTS_PER_PAGE,
    (clampedPlantPage + 1) * PLANTS_PER_PAGE,
  );

  const totalDbSitePages = Math.max(1, Math.ceil(discoveredPois.length / DB_SITES_PER_PAGE));
  const clampedDbSitePage = Math.min(dbSitePage, totalDbSitePages - 1);
  const visibleDbSites = discoveredPois.slice(
    clampedDbSitePage * DB_SITES_PER_PAGE,
    (clampedDbSitePage + 1) * DB_SITES_PER_PAGE,
  );

  const tabs: Array<{ id: FieldPdaTab; label: string; iconSrc: string }> = [
    { id: 'map', label: 'Map', iconSrc: '/assets/ui/pda/icon_target.png' },
    { id: 'status', label: 'Status', iconSrc: '/assets/ui/pda/icon_heart.png' },
    { id: 'journal', label: 'Journal', iconSrc: '/assets/ui/pda/icon_pack.png' },
    { id: 'database', label: 'Database', iconSrc: '/assets/ui/pda/icon_signal.png' },
  ];

  const activeEffects: string[] = [];
  if (hud.psilocybinActive) activeEffects.push(`Psilocybin ${Math.ceil(hud.psilocybinSec)}s`);
  if (hud.hempCalmSec > 0) activeEffects.push(`Calm ${Math.ceil(hud.hempCalmSec)}s`);
  if (hud.painkillerSec > 0) activeEffects.push(`Analgesic ${Math.ceil(hud.painkillerSec)}s`);
  if (hud.cbdHealSec > 0) activeEffects.push(`Recovery ${Math.ceil(hud.cbdHealSec)}s`);
  if ((hud.hotMealBuffSec ?? 0) > 0) activeEffects.push(`Warm Meal ${Math.ceil(hud.hotMealBuffSec ?? 0)}s`);
  if ((hud.foodPoisoning ?? 0) > 5) activeEffects.push(`Food Poisoning ${Math.round(hud.foodPoisoning ?? 0)}%`);
  if ((hud.infection ?? 0) > 5) activeEffects.push(`Infection ${Math.round(hud.infection ?? 0)}%`);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Field PDA"
      data-testid="field-pda-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060504]/85 p-3 sm:p-5"
    >
      {/* Heavy Riveted Steel & Diamond-Tread Handheld Chassis */}
      <div className="pda-chassis flex h-[min(90vh,700px)] w-full max-w-[1060px] flex-col overflow-visible p-3 sm:p-4">
        {/* Authentic Rust Riveted Corner Brackets */}
        <img
          src="/assets/ui/pda/rust_corner_tl.png"
          alt=""
          className="pda-pixel pointer-events-none absolute -left-2 -top-2 z-20 h-9 w-8 select-none"
        />
        <img
          src="/assets/ui/pda/rust_corner_tr.png"
          alt=""
          className="pda-pixel pointer-events-none absolute -right-2 -top-2 z-20 h-9 w-8 select-none"
        />
        <img
          src="/assets/ui/pda/rust_corner_bl.png"
          alt=""
          className="pda-pixel pointer-events-none absolute -bottom-2 -left-2 z-20 h-9 w-8 select-none"
        />
        <img
          src="/assets/ui/pda/rust_corner_br.png"
          alt=""
          className="pda-pixel pointer-events-none absolute -bottom-2 -right-2 z-20 h-9 w-8 select-none"
        />

        {/* Top Chassis Hardware Header */}
        <div className="pda-header-plate relative z-10 flex shrink-0 items-center justify-between gap-3 rounded-t px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/assets/ui/pda/led_on.png"
              alt=""
              className="pda-pixel h-5 w-5 shrink-0"
            />
            <div className="pda-plate-rust flex h-8 shrink-0 items-center px-5">
              <span className="font-mono text-xs font-bold tracking-[0.16em] text-[#f5ece0] whitespace-nowrap">
                Field PDA
              </span>
            </div>
            <div className="hidden min-w-0 items-center gap-2 font-mono text-[10.5px] text-[#cbbca9] sm:flex">
              <span className="truncate">{hud.worldName}</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="shrink-0 tabular-nums">{ambTemp}°C</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="shrink-0 whitespace-nowrap">Day {hud.dayCount ?? 1}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] text-[#d6cab9]">
            <img
              src="/assets/ui/pda/signal_full.png"
              alt="Signal"
              className="pda-pixel hidden h-5 w-6 object-contain sm:block"
            />
            <img
              src="/assets/ui/pda/battery_full.png"
              alt="Battery"
              className="pda-pixel hidden h-5 w-10 object-contain sm:block"
            />
            <img
              src="/assets/ui/pda/icon_radio.png"
              alt=""
              className="pda-pixel hidden h-4 w-5 object-contain opacity-85 md:block"
            />
            <span className="pda-steel-slot px-2.5 py-1 text-[10.5px] font-bold tabular-nums tracking-widest text-[#86efac]">
              {clockStr}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Field PDA"
              data-testid="pda-close-btn"
              className="pda-btn-steel flex h-8 w-8 items-center justify-center cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4ade80]"
            >
              <X className="h-4 w-4 text-[#f5ece0]" />
            </button>
          </div>
        </div>

        {/* Corrugated Rust Seam */}
        <div className="pda-rust-trim shrink-0" />

        {/* Beveled Steel & Phosphor CRT Button Strip */}
        <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 bg-[#1c1916] px-3 py-2">
          <div className="flex items-center gap-2">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`pda-tab-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={`${
                    active ? 'pda-btn-crt' : 'pda-btn-steel'
                  } flex h-9 items-center gap-1.5 px-4 font-mono text-[11px] font-bold tracking-[0.12em] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4ade80]`}
                >
                  <img
                    src={t.iconSrc}
                    alt=""
                    className={`pda-pixel h-3.5 w-3.5 object-contain ${active ? 'brightness-125' : 'opacity-80'}`}
                  />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 font-mono text-[10px] text-[#b8aa98]">
            <button
              type="button"
              onClick={() => setScanlinesOn((v) => !v)}
              aria-pressed={scanlinesOn}
              className="flex items-center gap-1.5 cursor-pointer hover:text-[#ecfdf5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4ade80]"
            >
              <span className="hidden sm:inline whitespace-nowrap">CRT Lines</span>
              <img
                src={scanlinesOn ? '/assets/ui/pda/toggle_on.png' : '/assets/ui/pda/toggle_off.png'}
                alt=""
                className="pda-pixel h-5 w-11 object-contain"
              />
            </button>
            <img
              src="/assets/ui/pda/vent_plate.png"
              alt=""
              className="pda-pixel hidden h-5 w-16 object-contain opacity-80 lg:block"
            />
          </div>
        </div>

        {/* Recessed Phosphor-Green CRT Viewport */}
        <div className="pda-crt-screen relative flex min-h-0 flex-1 flex-col overflow-hidden p-3.5 sm:p-4 text-[#d1fae5]">
          {/* Glowing Green CRT Frame Corner Brackets */}
          <img
            src="/assets/ui/pda/crt_corner_tl.png"
            alt=""
            className="pda-pixel pointer-events-none absolute left-0 top-0 z-20 h-9 w-9 opacity-90"
          />
          <img
            src="/assets/ui/pda/crt_corner_tr.png"
            alt=""
            className="pda-pixel pointer-events-none absolute right-0 top-0 z-20 h-9 w-9 opacity-90"
          />
          <img
            src="/assets/ui/pda/crt_corner_bl.png"
            alt=""
            className="pda-pixel pointer-events-none absolute bottom-0 left-0 z-20 h-9 w-9 opacity-90"
          />
          <img
            src="/assets/ui/pda/crt_corner_br.png"
            alt=""
            className="pda-pixel pointer-events-none absolute bottom-0 right-0 z-20 h-9 w-9 opacity-90"
          />

          {/* Toggleable Scanline Sheen */}
          {scanlinesOn && (
            <div className="pda-scanlines pointer-events-none absolute inset-0 z-10 opacity-[0.18]" />
          )}

          <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
            {tab === 'map' && (
              <WorldMapModal
                embedded
                map={hud.worldMap}
                onSetWaypoint={onSetWaypoint}
                onClearWaypoint={onClearWaypoint}
                onFastTravel={onFastTravel}
                onClose={onClose}
              />
            )}

            {tab === 'status' && (
              <div className="grid h-full min-h-0 grid-cols-1 gap-3 overflow-y-auto md:grid-cols-2">
                <div className="pda-crt-panel flex flex-col justify-between p-3.5">
                  <div>
                    <div className="mb-3 flex items-center justify-between border-b border-[#1c5c36] pb-1.5 font-mono">
                      <span className="text-xs font-bold tracking-[0.12em] text-[#86efac]">
                        Survivor Vitals
                      </span>
                      <span className="text-[10.5px] text-[#6ec992]">{hud.characterName}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <SpriteMeterBar
                        label="Blood"
                        value={bloodPct}
                        iconSrc="/assets/ui/pda/icon_heart.png"
                      />
                      <SpriteMeterBar
                        label="Stamina"
                        value={hud.bio?.stamina ?? 100}
                        iconSrc="/assets/ui/pda/icon_bolt.png"
                      />
                      <SpriteMeterBar
                        label="Nutrition"
                        value={caloriesPct}
                        iconSrc="/assets/ui/pda/icon_pack.png"
                      />
                      <SpriteMeterBar
                        label="Hydration"
                        value={hud.bio?.hydration ?? 100}
                        iconSrc="/assets/ui/pda/icon_drop.png"
                      />
                      <SpriteMeterBar label="Oxygen" value={hud.oxygenPct ?? 100} />
                      <div className="pda-crt-panel flex min-w-0 flex-col justify-center px-2.5 py-2">
                        <div className="mb-1.5 flex items-center justify-between gap-1 font-mono text-[10px]">
                          <span className="truncate text-[#9ae6b4]">Pulse Strip</span>
                          <span className="shrink-0 font-bold tabular-nums text-[#86efac]">{bloodPct}%</span>
                        </div>
                        <div className="flex h-3.5 items-center justify-between gap-1">
                          {Array.from({ length: 10 }, (_, idx) => {
                            const lit = (idx + 1) * 10 <= bloodPct;
                            const col = bloodPct >= 45 ? 'bg-[#4ade80] border-[#86efac]' : 'bg-[#f87171] border-[#fecaca]';
                            return (
                              <span
                                key={idx}
                                className={`h-full flex-1 rounded-[1px] border ${
                                  lit ? col : 'bg-[#102418] border-[#1f4d32]'
                                }`}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pda-crt-panel p-2.5 font-mono text-[10.5px]">
                    <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#86efac]">
                      <img src="/assets/ui/pda/icon_warn.png" alt="" className="pda-pixel h-3.5 w-3.5" />
                      Active Conditions
                    </div>
                    {activeEffects.length === 0 ? (
                      <div className="text-[#6ec992]">No active injuries or status modifiers.</div>
                    ) : (
                      <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[#d1fae5]">
                        {activeEffects.map((eff, i) => (
                          <span key={eff}>
                            {i > 0 && <span aria-hidden="true" className="mr-2.5 text-[#3b8a5b]">·</span>}
                            {eff}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pda-crt-panel flex flex-col justify-between p-3.5">
                  <div>
                    <div className="mb-3 flex items-center justify-between border-b border-[#1c5c36] pb-1.5 font-mono">
                      <span className="text-xs font-bold tracking-[0.12em] text-[#86efac]">
                        Gauges &amp; Sector Readings
                      </span>
                      <span className="text-[10.5px] text-[#6ec992]">{hud.weatherLabel ?? 'Clear'}</span>
                    </div>

                    <div className="mb-2.5 grid grid-cols-2 gap-2">
                      <AnalogGauge
                        label="Heart Rate"
                        valueText={`${heartRate} bpm`}
                        fraction={(heartRate - 45) / 145}
                        subText="Pulse"
                      />
                      <AnalogGauge
                        label="Core Temp"
                        valueText={`${coreTemp.toFixed(1)}°C`}
                        fraction={(coreTemp - 33) / 8}
                        subText="Body"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 font-mono text-[10.5px]">
                      <div className="pda-crt-panel p-2">
                        <div className="text-[9.5px] text-[#6ec992]">Region</div>
                        <div className="mt-0.5 truncate font-bold text-[#ecfdf5]">
                          {hud.biomeLabel ?? 'Wyoming Basin'}
                        </div>
                      </div>
                      <div className="pda-crt-panel p-2">
                        <div className="text-[9.5px] text-[#6ec992]">Position</div>
                        <div className="mt-0.5 font-bold tabular-nums text-[#ecfdf5]">
                          {Math.round(hud.playerX)}, {Math.round(hud.playerY)}, {Math.round(hud.playerZ)}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 font-mono">
                    <div className="pda-crt-panel flex items-center justify-between px-2.5 py-2">
                      <img src="/assets/ui/pda/icon_skull.png" alt="" className="pda-pixel h-4 w-4 opacity-90" />
                      <div className="text-right">
                        <div className="text-[9px] text-[#6ec992]">Infected</div>
                        <div className="text-sm font-bold tabular-nums text-[#d1fae5]">{hud.infectedAlive}</div>
                      </div>
                    </div>
                    <div className="pda-crt-panel flex items-center justify-between px-2.5 py-2">
                      <img src="/assets/ui/pda/icon_crosshair.png" alt="" className="pda-pixel h-4 w-4 opacity-90" />
                      <div className="text-right">
                        <div className="text-[9px] text-[#6ec992]">Raiders</div>
                        <div className="text-sm font-bold tabular-nums text-[#d1fae5]">{hud.raidersAlive}</div>
                      </div>
                    </div>
                    <div className="pda-crt-panel flex items-center justify-between px-2.5 py-2">
                      <img src="/assets/ui/pda/icon_pin.png" alt="" className="pda-pixel h-4 w-4 opacity-90" />
                      <div className="text-right">
                        <div className="text-[9px] text-[#6ec992]">Wildlife</div>
                        <div className="text-sm font-bold tabular-nums text-[#d1fae5]">{hud.wildlifeAlive}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'journal' && (
              <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden">
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#1c5c36] pb-2">
                  <div className="flex items-center gap-3">
                    <div className="pda-ribbon flex h-9 items-center px-5">
                      <h2 className="font-mono text-xs font-bold tracking-[0.14em] text-[#f5ece0] whitespace-nowrap">
                        Field Journal
                      </h2>
                    </div>
                    <span className="hidden font-mono text-[10.5px] text-[#7ed6a1] sm:inline">
                      {completedQuests.length} Completed · {activeQuests.length} Active
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="pda-journal-quests"
                      onClick={() => setJournalSub('quests')}
                      className={`${
                        journalSub === 'quests' ? 'pda-btn-crt' : 'pda-btn-steel'
                      } h-8 px-3.5 font-mono text-[10.5px] font-bold whitespace-nowrap cursor-pointer`}
                    >
                      Quests ({activeQuests.length})
                    </button>
                    <button
                      type="button"
                      data-testid="pda-journal-plants"
                      onClick={() => setJournalSub('plants')}
                      className={`${
                        journalSub === 'plants' ? 'pda-btn-crt' : 'pda-btn-steel'
                      } h-8 px-3.5 font-mono text-[10.5px] font-bold whitespace-nowrap cursor-pointer`}
                    >
                      Flora ({FRONTIER_PLANT_GUIDE.length})
                    </button>
                  </div>
                </div>

                {journalSub === 'quests' ? (
                  <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
                    <div className="shrink-0">
                      <div className="mb-1.5 flex items-center justify-between font-mono text-[10.5px] font-semibold text-[#86efac]">
                        <span>Active Assignments</span>
                        {totalActivePages > 1 && (
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <button
                              type="button"
                              aria-label="Previous active quest page"
                              disabled={clampedActivePage <= 0}
                              onClick={() => setActivePage((p) => Math.max(0, p - 1))}
                              className="pda-btn-steel flex h-6 w-7 items-center justify-center disabled:opacity-35 cursor-pointer"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <span className="tabular-nums">
                              {clampedActivePage + 1}/{totalActivePages}
                            </span>
                            <button
                              type="button"
                              aria-label="Next active quest page"
                              disabled={clampedActivePage >= totalActivePages - 1}
                              onClick={() => setActivePage((p) => Math.min(totalActivePages - 1, p + 1))}
                              className="pda-btn-steel flex h-6 w-7 items-center justify-center disabled:opacity-35 cursor-pointer"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      {activeQuests.length === 0 ? (
                        <div className="pda-crt-panel px-3 py-2.5 font-mono text-[11px] text-[#78c898]">
                          No active assignments yet. Visit Randy, Carol, or Dale in Outpost Town and press F to talk.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {visibleActive.map((q) => {
                            const pct = Math.min(
                              100,
                              Math.round((q.currentCount / Math.max(1, q.targetCount)) * 100),
                            );
                            return (
                              <div key={q.id} className="pda-crt-panel p-2.5">
                                <div className="flex items-baseline justify-between gap-2 font-mono">
                                  <span className="truncate text-[11.5px] font-bold text-[#ecfdf5]">
                                    {q.title}
                                  </span>
                                  <span className="shrink-0 text-[9.5px] text-[#86efac]">
                                    {q.giverName}
                                  </span>
                                </div>
                                <p className="mt-1 font-mono text-[10px] leading-snug text-[#9ae6b4]">
                                  {q.objectiveText}
                                </p>
                                <div className="pda-bar-trough relative mt-2 h-3 w-full overflow-hidden p-[1px]">
                                  <div
                                    className="pda-bar-fill-green h-full transition-[width] duration-150"
                                    style={{ width: `${Math.max(4, pct)}%` }}
                                  />
                                </div>
                                <div className="mt-1 flex items-center justify-between font-mono text-[9.5px]">
                                  <span className="font-bold tabular-nums text-[#86efac]">
                                    {q.currentCount} / {q.targetCount}
                                  </span>
                                  <span className="ml-2 truncate text-[#a7f3d0]">{q.rewardText}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                      <div className="mb-1.5 flex shrink-0 items-center justify-between font-mono text-[10.5px] font-semibold text-[#86efac]">
                        <span>Town Leads</span>
                        {totalLeadPages > 1 && (
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <button
                              type="button"
                              aria-label="Previous leads page"
                              disabled={clampedLeadPage <= 0}
                              onClick={() => setLeadPage((p) => Math.max(0, p - 1))}
                              className="pda-btn-steel flex h-6 w-7 items-center justify-center disabled:opacity-35 cursor-pointer"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <span className="tabular-nums">
                              {clampedLeadPage + 1}/{totalLeadPages}
                            </span>
                            <button
                              type="button"
                              aria-label="Next leads page"
                              disabled={clampedLeadPage >= totalLeadPages - 1}
                              onClick={() => setLeadPage((p) => Math.min(totalLeadPages - 1, p + 1))}
                              className="pda-btn-steel flex h-6 w-7 items-center justify-center disabled:opacity-35 cursor-pointer"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                        {visibleLeads.map((q) => (
                          <div key={q.id} className="pda-crt-panel flex min-w-0 flex-col justify-between p-2.5">
                            <div className="flex items-baseline justify-between gap-2 font-mono">
                              <span className="min-w-0 truncate text-[11px] font-bold text-[#ecfdf5]">
                                {q.title}
                              </span>
                              <span className="shrink-0 whitespace-nowrap text-[9.5px] text-[#6ec992]">
                                {q.giverName}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-[10px] leading-snug text-[#8ed8ad]">
                              {q.summary}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {completedQuests.length > 0 && (
                      <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-[#184f2f] pt-1.5 font-mono text-[10px] text-[#86efac]">
                        <span className="font-semibold text-[#6ec992]">Completed:</span>
                        {completedQuests.slice(0, 4).map((q, i) => (
                          <span key={q.id}>
                            {i > 0 && <span aria-hidden="true" className="mr-2.5 text-[#357c52]">·</span>}
                            {q.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
                    <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                      {visiblePlants.map((plant) => (
                        <div key={plant.id} className="pda-crt-panel flex min-w-0 flex-col justify-between gap-1 p-2.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 font-mono">
                            <span className="text-[11.5px] font-bold text-[#ecfdf5]">{plant.name}</span>
                            <span className="text-[9.5px] italic text-[#6ec992]">{plant.latinName}</span>
                          </div>
                          <p className="font-mono text-[9.5px] leading-snug text-[#9ae6b4]">
                            Habitat: {plant.habitat}
                          </p>
                          <p className="font-mono text-[9.5px] leading-snug text-[#d1fae5]">
                            Uses: {plant.uses}
                          </p>
                          <p className="font-mono text-[9px] leading-snug text-[#fcd34d]">
                            Caution: {plant.caution}
                          </p>
                        </div>
                      ))}
                    </div>
                    {totalPlantPages > 1 && (
                      <div className="flex shrink-0 items-center justify-end gap-2 font-mono text-[10.5px] text-[#9ae6b4]">
                        <button
                          type="button"
                          disabled={clampedPlantPage <= 0}
                          onClick={() => setPlantPage((p) => Math.max(0, p - 1))}
                          className="pda-btn-steel flex h-8 items-center gap-1 px-3 disabled:opacity-35 cursor-pointer"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                          Prev
                        </button>
                        <span className="tabular-nums">
                          {clampedPlantPage + 1} / {totalPlantPages}
                        </span>
                        <button
                          type="button"
                          disabled={clampedPlantPage >= totalPlantPages - 1}
                          onClick={() => setPlantPage((p) => Math.min(totalPlantPages - 1, p + 1))}
                          className="pda-btn-steel flex h-8 items-center gap-1 px-3 disabled:opacity-35 cursor-pointer"
                        >
                          Next
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {tab === 'database' && (
              <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden">
                <div className="grid shrink-0 grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDbSub('flora')}
                    className={`${
                      dbSub === 'flora' ? 'pda-btn-crt' : 'pda-btn-steel'
                    } flex h-9 items-center justify-center gap-2 font-mono text-[11px] font-bold whitespace-nowrap cursor-pointer`}
                  >
                    <img src="/assets/ui/pda/icon_gear.png" alt="" className="pda-pixel h-3.5 w-3.5" />
                    Flora Index ({FRONTIER_PLANT_GUIDE.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDbSub('sites')}
                    className={`${
                      dbSub === 'sites' ? 'pda-btn-crt' : 'pda-btn-steel'
                    } flex h-9 items-center justify-center gap-2 font-mono text-[11px] font-bold whitespace-nowrap cursor-pointer`}
                  >
                    <img src="/assets/ui/pda/icon_pin.png" alt="" className="pda-pixel h-3.5 w-3.5" />
                    Discovered Sites ({discoveredPois.length})
                  </button>
                </div>

                {dbSub === 'flora' ? (
                  <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
                    <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                      {visiblePlants.map((plant) => (
                        <div key={plant.id} className="pda-crt-panel flex min-w-0 flex-col justify-between gap-1 p-2.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 font-mono">
                            <span className="text-[11.5px] font-bold text-[#ecfdf5]">{plant.name}</span>
                            <span className="text-[9.5px] italic text-[#6ec992]">{plant.latinName}</span>
                          </div>
                          <p className="font-mono text-[9.5px] leading-snug text-[#9ae6b4]">{plant.habitat}</p>
                          <p className="font-mono text-[9.5px] leading-snug text-[#d1fae5]">{plant.uses}</p>
                        </div>
                      ))}
                    </div>
                    {totalPlantPages > 1 && (
                      <div className="flex shrink-0 items-center justify-end gap-2 font-mono text-[10.5px] text-[#9ae6b4]">
                        <button
                          type="button"
                          disabled={clampedPlantPage <= 0}
                          onClick={() => setPlantPage((p) => Math.max(0, p - 1))}
                          className="pda-btn-steel flex h-8 items-center gap-1 px-3 disabled:opacity-35 cursor-pointer"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                          Prev
                        </button>
                        <span className="tabular-nums">
                          {clampedPlantPage + 1} / {totalPlantPages}
                        </span>
                        <button
                          type="button"
                          disabled={clampedPlantPage >= totalPlantPages - 1}
                          onClick={() => setPlantPage((p) => Math.min(totalPlantPages - 1, p + 1))}
                          className="pda-btn-steel flex h-8 items-center gap-1 px-3 disabled:opacity-35 cursor-pointer"
                        >
                          Next
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
                    {discoveredPois.length === 0 ? (
                      <div className="pda-crt-panel p-4 font-mono text-[11px] text-[#78c898]">
                        No sites catalogued yet. Explore the basin or tag landmarks with X.
                      </div>
                    ) : (
                      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {visibleDbSites.map((poi) => (
                          <button
                            key={poi.id}
                            type="button"
                            onClick={() => {
                              onSetWaypoint(Math.round(poi.x), Math.round(poi.z), poi.name);
                              setTab('map');
                            }}
                            className="pda-crt-panel flex flex-col justify-between p-3 text-left transition-colors hover:border-[#4ade80] cursor-pointer"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 font-mono">
                                <span className="truncate text-[11.5px] font-bold text-[#ecfdf5]">
                                  {poi.name}
                                </span>
                                <img
                                  src="/assets/ui/pda/icon_pin.png"
                                  alt=""
                                  className="pda-pixel h-3.5 w-3 shrink-0 opacity-85"
                                />
                              </div>
                              <div className="mt-0.5 font-mono text-[9.5px] text-[#6ec992]">{poi.role}</div>
                            </div>
                            <div className="mt-2 flex items-center justify-between font-mono text-[9.5px] tabular-nums text-[#a7f3d0]">
                              <span>
                                {Math.round(poi.x)}, {Math.round(poi.z)}
                              </span>
                              <span>
                                {Math.round(
                                  Math.hypot(poi.x - hud.worldMap.playerX, poi.z - hud.worldMap.playerZ),
                                )}
                                m
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                    {totalDbSitePages > 1 && (
                      <div className="flex shrink-0 items-center justify-end gap-2 font-mono text-[10.5px] text-[#9ae6b4]">
                        <button
                          type="button"
                          disabled={clampedDbSitePage <= 0}
                          onClick={() => setDbSitePage((p) => Math.max(0, p - 1))}
                          className="pda-btn-steel flex h-8 items-center gap-1 px-3 disabled:opacity-35 cursor-pointer"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                          Prev
                        </button>
                        <span className="tabular-nums">
                          {clampedDbSitePage + 1} / {totalDbSitePages}
                        </span>
                        <button
                          type="button"
                          disabled={clampedDbSitePage >= totalDbSitePages - 1}
                          onClick={() => setDbSitePage((p) => Math.min(totalDbSitePages - 1, p + 1))}
                          className="pda-btn-steel flex h-8 items-center gap-1 px-3 disabled:opacity-35 cursor-pointer"
                        >
                          Next
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
