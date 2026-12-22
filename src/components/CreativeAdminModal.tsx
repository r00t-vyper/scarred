import React, { useState } from 'react';
import type { WeatherPreset } from '../sim/worldGen';

const HL_FRAME_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(20, 17, 15, 0.97)',
  border: '1px solid #4d4036',
  boxShadow: '0 24px 60px rgba(0, 0, 0, 0.76), inset 0 1px 0 rgba(212, 162, 89, 0.14)',
};

const HL_ARROW_BTN_STYLE: React.CSSProperties = {
  backgroundColor: '#211c19',
  border: '1px solid #4d4036',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
};

export interface AdminPlayerEntry {
  id: string;
  name: string;
  isSelf: boolean;
  godMode: boolean;
  invisible: boolean;
  playMode?: 'survival' | 'creative';
  x: number;
  y: number;
  z: number;
}

export interface CreativeAdminModalProps {
  timeOfDayHours: number;
  weatherPreset: WeatherPreset;
  mpConnected: boolean;
  players: AdminPlayerEntry[];
  onSetTime: (hours: number) => void;
  onSetWeather: (preset: WeatherPreset) => void;
  onToggleGodMode: (targetId: string, nextVal: boolean) => void;
  onToggleInvisible: (targetId: string, nextVal: boolean) => void;
  onSetPlayMode?: (targetId: string, mode: 'survival' | 'creative') => void;
  onHealPlayer?: (targetId: string) => void;
  onClearInventory?: (targetId: string) => void;
  onTeleportToPlayer: (targetId: string) => void;
  onTeleportPlayerToMe: (targetId: string) => void;
  onTriggerEvent?: (eventKind: 'airdrop' | 'raider_ambush') => void;
  onClose: () => void;
}

const WEATHER_OPTIONS: Array<{ id: WeatherPreset; label: string }> = [
  { id: 'sunny', label: 'Sunny' },
  { id: 'clear', label: 'Clear Autumn' },
  { id: 'cloudy', label: 'Cloudy' },
  { id: 'rain', label: 'Rain' },
  { id: 'thunder', label: 'Thunderstorm' },
  { id: 'dawn', label: 'Dawn' },
  { id: 'noon', label: 'Noon' },
  { id: 'chinook', label: 'Chinook' },
  { id: 'fog', label: 'Fog' },
  { id: 'squall', label: 'Squall' },
  { id: 'blizzard', label: 'Blizzard' },
  { id: 'night', label: 'Night' },
  { id: 'full_moon', label: 'Full Moon' },
];

function formatHours(h: number): string {
  const norm = ((h % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const CreativeAdminModal: React.FC<CreativeAdminModalProps> = ({
  timeOfDayHours,
  weatherPreset,
  mpConnected,
  players,
  onSetTime,
  onSetWeather,
  onToggleGodMode,
  onToggleInvisible,
  onSetPlayMode,
  onHealPlayer,
  onClearInventory,
  onTeleportToPlayer,
  onTeleportPlayerToMe,
  onTriggerEvent,
  onClose,
}) => {
  const [draftHours, setDraftHours] = useState(timeOfDayHours);
  const selfPlayer = players.find((p) => p.isSelf);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex w-full max-w-[660px] flex-col gap-3 rounded-sm p-4 font-mono text-[#e8dfd0] shadow-2xl"
        style={HL_FRAME_STYLE}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3d332c] pb-2">
          <div className="flex items-center gap-2">
            <span className="text-[15px] text-[#d15a2d]">⚙</span>
            <h2 className="font-display text-[15px] font-bold tracking-[0.14em] uppercase text-[#ebe2d3]">
              Admin Panel
            </h2>
            <span
              className="rounded-sm border px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase"
              style={{
                borderColor: mpConnected ? '#3e7350' : '#6c5a3f',
                color: mpConnected ? '#74d191' : '#d9b571',
                backgroundColor: mpConnected ? 'rgba(30,68,42,0.45)' : 'rgba(68,52,28,0.45)',
              }}
            >
              {mpConnected ? 'Multiplayer' : 'Singleplayer'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer px-2 py-0.5 text-[10px] font-bold text-[#e8dfd0] hover:border-[#c95a2e] hover:text-[#c95a2e]"
            style={HL_ARROW_BTN_STYLE}
          >
            CLOSE
          </button>
        </div>

        {/* Time Control */}
        <section className="rounded-sm border border-[#44382f] bg-[#191513]/90 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider uppercase text-[#c8bba3]">
              Time of Day
            </span>
            <span className="text-[12px] font-bold text-[#c95a2e]">{formatHours(draftHours)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={23.95}
            step={0.05}
            value={draftHours}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setDraftHours(val);
              onSetTime(val);
            }}
            className="mb-2.5 w-full accent-[#c95a2e]"
          />
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { label: 'Dawn (06:00)', h: 6.0 },
              { label: 'Noon (12:00)', h: 12.0 },
              { label: 'Golden (17:15)', h: 17.25 },
              { label: 'Midnight (00:00)', h: 0.0 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setDraftHours(p.h);
                  onSetTime(p.h);
                }}
                className="cursor-pointer border border-[#44382f] bg-[#211c19] px-2 py-1 text-[10px] font-semibold text-[#ebe2d3] hover:border-[#d15a2d] hover:text-[#f0be74]"
              >
                {p.label}
              </button>
            ))}
          </div>
        </section>

        {/* Weather Control */}
        <section className="rounded-sm border border-[#44382f] bg-[#191513]/90 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider uppercase text-[#c8bba3]">
              Weather Preset
            </span>
            <span className="text-[10px] uppercase text-[#8fa0ad]">Active: {weatherPreset}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {WEATHER_OPTIONS.map((w) => {
              const active = w.id === weatherPreset;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSetWeather(w.id)}
                  className="cursor-pointer border px-2 py-1 text-[10px] font-semibold transition-colors"
                  style={{
                    borderColor: active ? '#d15a2d' : '#44382f',
                    backgroundColor: active ? 'rgba(184,74,34,0.28)' : '#211c19',
                    color: active ? '#f6d28b' : '#d5cfc4',
                  }}
                >
                  {w.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Quick Self Mode, Status & Events */}
        <section className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-sm border border-[#44382f] bg-[#191513]/90 p-2">
            <div className="mb-1.5 text-[10px] font-bold tracking-wider uppercase text-[#c8bba3]">
              Game Mode
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => selfPlayer && onSetPlayMode?.(selfPlayer.id, 'survival')}
                className="flex-1 cursor-pointer border px-1.5 py-1 text-[10px] font-bold"
                style={{
                  borderColor: selfPlayer?.playMode !== 'creative' ? '#d4a259' : '#3e4a56',
                  backgroundColor: selfPlayer?.playMode !== 'creative' ? 'rgba(180,126,52,0.3)' : '#171f26',
                  color: selfPlayer?.playMode !== 'creative' ? '#f5d28c' : '#a9b3bd',
                }}
              >
                Survival
              </button>
              <button
                type="button"
                onClick={() => selfPlayer && onSetPlayMode?.(selfPlayer.id, 'creative')}
                className="flex-1 cursor-pointer border px-1.5 py-1 text-[10px] font-bold"
                style={{
                  borderColor: selfPlayer?.playMode === 'creative' ? '#5fa876' : '#3e4a56',
                  backgroundColor: selfPlayer?.playMode === 'creative' ? 'rgba(54,112,72,0.35)' : '#171f26',
                  color: selfPlayer?.playMode === 'creative' ? '#97ebb0' : '#a9b3bd',
                }}
              >
                Creative
              </button>
            </div>
          </div>

          <div className="rounded-sm border border-[#44382f] bg-[#191513]/90 p-2">
            <div className="mb-1.5 text-[10px] font-bold tracking-wider uppercase text-[#c8bba3]">
              Your Status
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => selfPlayer && onToggleGodMode(selfPlayer.id, !selfPlayer.godMode)}
                className="flex-1 cursor-pointer border px-1.5 py-1 text-[10px] font-bold"
                style={{
                  borderColor: selfPlayer?.godMode ? '#5fa876' : '#3e4a56',
                  backgroundColor: selfPlayer?.godMode ? 'rgba(54,112,72,0.35)' : '#171f26',
                  color: selfPlayer?.godMode ? '#97ebb0' : '#d5cfc4',
                }}
              >
                GOD: {selfPlayer?.godMode ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => selfPlayer && onToggleInvisible(selfPlayer.id, !selfPlayer.invisible)}
                className="flex-1 cursor-pointer border px-1.5 py-1 text-[10px] font-bold"
                style={{
                  borderColor: selfPlayer?.invisible ? '#6ca4d9' : '#3e4a56',
                  backgroundColor: selfPlayer?.invisible ? 'rgba(52,88,128,0.35)' : '#171f26',
                  color: selfPlayer?.invisible ? '#a3d1fc' : '#d5cfc4',
                }}
              >
                INVIS: {selfPlayer?.invisible ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => selfPlayer && onHealPlayer?.(selfPlayer.id)}
                className="flex-1 cursor-pointer border border-[#4c6f52] bg-[#1a2b1e] px-1.5 py-1 text-[9px] font-bold text-[#9de6aa] hover:border-[#6fd485]"
              >
                Heal
              </button>
              <button
                type="button"
                onClick={() => selfPlayer && onClearInventory?.(selfPlayer.id)}
                className="flex-1 cursor-pointer border border-[#6b3c35] bg-[#2a1917] px-1.5 py-1 text-[9px] font-bold text-[#f0a599] hover:border-[#d95b50]"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="rounded-sm border border-[#44382f] bg-[#191513]/90 p-2">
            <div className="mb-1.5 text-[10px] font-bold tracking-wider uppercase text-[#c8bba3]">
              PDA World Events
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onTriggerEvent?.('airdrop')}
                className="flex-1 cursor-pointer border border-[#5e4d30] bg-[#241e14] px-1.5 py-1 text-[10px] font-bold text-[#e6c077] hover:border-[#c95a2e]"
              >
                + Airdrop
              </button>
              <button
                type="button"
                onClick={() => onTriggerEvent?.('raider_ambush')}
                className="flex-1 cursor-pointer border border-[#613432] bg-[#261414] px-1.5 py-1 text-[10px] font-bold text-[#ec8e85] hover:border-[#d95b50]"
              >
                + Ambush
              </button>
            </div>
          </div>
        </section>

        {/* Players Roster (Teleport, God, Invisibility for self & others) */}
        <section className="rounded-sm border border-[#44382f] bg-[#191513]/90 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider uppercase text-[#c8bba3]">
              Players ({players.length})
            </span>
            <span className="text-[9px] text-[#7c8c99]">
              {mpConnected ? 'Synced across MP server' : 'Local player controls'}
            </span>
          </div>
          <div className="flex max-h-[168px] flex-col gap-1.5 overflow-y-auto pr-1">
            {players.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[#382e28] bg-[#14110f] px-2.5 py-1.5 text-[10px]"
              >
                <div>
                  <span className="font-bold text-[#e8dfd0]">{p.name}</span>
                  {p.isSelf && <span className="ml-1.5 text-[#c95a2e]">(You)</span>}
                  <div className="text-[9px] text-[#7c8c99]">
                    {Math.round(p.x)}m, {Math.round(p.y)}m, {Math.round(p.z)}m
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {!p.isSelf && (
                    <>
                      <button
                        type="button"
                        onClick={() => onTeleportToPlayer(p.id)}
                        className="cursor-pointer border border-[#445666] bg-[#1b242d] px-1.5 py-0.5 text-[9px] font-semibold text-[#c9deed] hover:border-[#c95a2e]"
                      >
                        TP Me →
                      </button>
                      <button
                        type="button"
                        onClick={() => onTeleportPlayerToMe(p.id)}
                        className="cursor-pointer border border-[#445666] bg-[#1b242d] px-1.5 py-0.5 text-[9px] font-semibold text-[#c9deed] hover:border-[#c95a2e]"
                      >
                        ← TP Here
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onSetPlayMode?.(p.id, p.playMode === 'creative' ? 'survival' : 'creative')
                    }
                    className="cursor-pointer border px-1.5 py-0.5 text-[9px] font-bold"
                    style={{
                      borderColor: p.playMode === 'creative' ? '#5fa876' : '#8c6d3e',
                      color: p.playMode === 'creative' ? '#97ebb0' : '#f0c87d',
                      backgroundColor:
                        p.playMode === 'creative' ? 'rgba(54,112,72,0.3)' : 'rgba(92,68,32,0.3)',
                    }}
                  >
                    {p.playMode === 'creative' ? 'CRV' : 'SRV'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onHealPlayer?.(p.id)}
                    className="cursor-pointer border border-[#4c6f52] bg-[#1a2b1e] px-1.5 py-0.5 text-[9px] font-bold text-[#9de6aa]"
                  >
                    Heal
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleGodMode(p.id, !p.godMode)}
                    className="cursor-pointer border px-1.5 py-0.5 text-[9px] font-bold"
                    style={{
                      borderColor: p.godMode ? '#5fa876' : '#3e4a56',
                      color: p.godMode ? '#97ebb0' : '#a9b3bd',
                      backgroundColor: p.godMode ? 'rgba(54,112,72,0.3)' : '#171f26',
                    }}
                  >
                    God
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleInvisible(p.id, !p.invisible)}
                    className="cursor-pointer border px-1.5 py-0.5 text-[9px] font-bold"
                    style={{
                      borderColor: p.invisible ? '#6ca4d9' : '#3e4a56',
                      color: p.invisible ? '#a3d1fc' : '#a9b3bd',
                      backgroundColor: p.invisible ? 'rgba(52,88,128,0.3)' : '#171f26',
                    }}
                  >
                    Invis
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
