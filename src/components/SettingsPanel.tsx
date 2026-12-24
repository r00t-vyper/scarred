import React, { useState } from 'react';
import {
  Monitor,
  Sliders,
  Gamepad2,
  Keyboard,
  Volume2,
  VolumeX,
  Maximize2,
  Eye,
  AlertTriangle,
  RotateCw,
  Cloud,
  Save,
  Trash2,
} from 'lucide-react';
import {
  CUSTOM_PRESET_ID,
  DEFAULT_PRESET_ID,
  SavedSettingsPreset,
  applySettingsPreset,
  deleteCustomSettingsPreset,
  getAllSettingsPresets,
  loadCustomSettingsPresets,
  persistCustomSettingsPresets,
  resolveActiveSettingsPresetId,
  saveCustomSettingsPreset,
} from '../sim/settingsPresets';
import {
  AA_MODE_OPTIONS,
  AO_MODE_OPTIONS,
  CLOUD_QUALITY_OPTIONS,
  DLSS_MFG_OPTIONS,
  FRAME_GEN_OPTIONS,
  FRAME_LIMIT_OPTIONS,
  GRAPHICS_BACKEND_OPTIONS,
  LEAF_QUALITY_OPTIONS,
  NVIDIA_REFLEX_OPTIONS,
  REFLECTION_QUALITY_OPTIONS,
  RESOLUTION_OPTIONS,
  RTGI_QUALITY_OPTIONS,
  SHADOW_QUALITY_OPTIONS,
  TEXTURE_FILTERING_OPTIONS,
  UPSCALER_MODE_OPTIONS,
  UPSCALER_QUALITY_OPTIONS,
  WEATHER_QUALITY_OPTIONS,
  resolveUpscalerScale,
} from '../sim/settingsConfig';
import {
  AmbientOcclusionMode,
  AntiAliasingMode,
  COLOR_LUT_OPTIONS,
  CloudQualitySetting,
  ColorLutPreset,
  DisplayResolutionPreset,
  DlssMultiFrameGenMode,
  FrameGenMode,
  FrameLimitOption,
  GameSettings,
  GraphicsBackendApi,
  LeafQuality,
  NvidiaReflexMode,
  ReflectionQuality,
  RtgiQuality,
  RuntimeGraphicsInfo,
  WeatherQuality,
  ShadowQuality,
  TextureFilteringMode,
  UpscalerMode,
  UpscalerQuality,
} from '../sim/uiTypes';

export type SettingsTabId = 'display' | 'graphics' | 'gameplay' | 'controls' | 'audio';

interface SettingsPanelProps {
  idPrefix: string;
  settings: GameSettings;
  isFullscreen: boolean;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onToggleFullscreen: () => void;
  onOpenControls: () => void;
  onRelaunch?: () => void;
  runtimeInfo?: RuntimeGraphicsInfo | null;
  combatDifficulty?: 'scavenger' | 'frontier' | 'hardcore';
  onSetCombatDifficulty?: (diff: 'scavenger' | 'frontier' | 'hardcore') => void;
  activeInputLabel?: string;
}

const TABS: Array<{ id: SettingsTabId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'display', label: 'Display', icon: Monitor },
  { id: 'graphics', label: 'Graphics', icon: Sliders },
  { id: 'gameplay', label: 'Gameplay', icon: Gamepad2 },
  { id: 'controls', label: 'Controls', icon: Keyboard },
  { id: 'audio', label: 'Audio', icon: Volume2 },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  idPrefix,
  settings,
  isFullscreen,
  onUpdateSettings,
  onToggleFullscreen,
  onOpenControls,
  onRelaunch,
  runtimeInfo,
  combatDifficulty,
  onSetCombatDifficulty,
  activeInputLabel,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('display');
  const [customPresets, setCustomPresets] = useState<SavedSettingsPreset[]>(() => loadCustomSettingsPresets());
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [presetError, setPresetError] = useState('');

  const allPresets = getAllSettingsPresets(customPresets);
  const activePresetId = resolveActiveSettingsPresetId(settings, customPresets);
  const isCustomSelected = activePresetId === CUSTOM_PRESET_ID;
  const isDefaultSelected = activePresetId === DEFAULT_PRESET_ID;
  const canDeleteSelected = !isDefaultSelected && !isCustomSelected;

  const handleSelectPreset = (nextId: string) => {
    setPresetError('');
    if (nextId === CUSTOM_PRESET_ID) return;
    const nextSettings = applySettingsPreset(nextId, customPresets);
    if (nextSettings) onUpdateSettings(nextSettings);
  };

  const handleConfirmSavePreset = () => {
    const result = saveCustomSettingsPreset(customPresets, presetNameDraft, settings);
    if (!result) {
      setPresetError('Enter a unique name (not "Default" or "Custom").');
      return;
    }
    setCustomPresets(result.nextPresets);
    persistCustomSettingsPresets(result.nextPresets);
    setPresetNameDraft('');
    setSavingPreset(false);
    setPresetError('');
  };

  const handleDeleteSelectedPreset = () => {
    if (!canDeleteSelected) return;
    const next = deleteCustomSettingsPreset(customPresets, activePresetId);
    setCustomPresets(next);
    persistCustomSettingsPresets(next);
    setPresetError('');
  };

  const btnActive = 'border-[#d15a2d] bg-[#2e1c14] text-[#f6ead9]';
  const btnIdle = 'border-[#3a3029] bg-[#14110f] text-[#9d9286] hover:border-[#6e5847]';
  const greenActive = 'border-[#6f8c4f] bg-[#1e2715] text-[#dcecc8]';
  const selectCls =
    'w-full rounded-[2px] border border-[#4d4036] bg-[#14110f] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#f2e8d9] outline-none transition-colors hover:border-[#786352] focus:border-[#d15a2d] cursor-pointer';

  const currentLut =
    COLOR_LUT_OPTIONS.find((o) => o.id === (settings.colorLut ?? 'default')) ?? COLOR_LUT_OPTIONS[0];

  return (
    <div className="font-mono text-xs text-[#ebe2d3]">
      {/* Global Master Settings Preset Bar (Affects ALL settings) */}
      <div className="mb-2.5 rounded-[2px] border border-[#43372e] bg-[#13100e] p-2">
        <div className="mb-1 flex items-center justify-between gap-2">
          <label
            htmlFor={`${idPrefix}-settings-preset`}
            className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#e0b272]"
          >
            Settings Preset
          </label>
          <span className="text-[9px] text-[#8f8479]">Applies to all tabs</span>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            id={`${idPrefix}-settings-preset`}
            data-testid="settings-preset-select"
            value={activePresetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            className={selectCls}
          >
            <option value={DEFAULT_PRESET_ID} className="bg-[#14110f] text-[#f2e8d9]">
              Default (Built-in)
            </option>
            {allPresets
              .filter((p) => !p.builtIn)
              .map((p) => (
                <option key={p.id} value={p.id} className="bg-[#14110f] text-[#f2e8d9]">
                  {p.name}
                </option>
              ))}
            {isCustomSelected && (
              <option value={CUSTOM_PRESET_ID} className="bg-[#14110f] text-[#e0b272]">
                Custom (Unsaved)
              </option>
            )}
          </select>
          <button
            type="button"
            data-testid="settings-preset-save-btn"
            onClick={() => {
              setSavingPreset((v) => !v);
              setPresetError('');
            }}
            title="Save current settings as a named preset"
            className="flex shrink-0 items-center gap-1 rounded-[2px] border border-[#6e5847] bg-[#1f1915] px-2 py-1.5 text-[10px] font-bold uppercase text-[#f0e5d5] hover:border-[#d15a2d] cursor-pointer"
          >
            <Save className="h-3 w-3 text-[#e08253]" />
            Save
          </button>
          <button
            type="button"
            data-testid="settings-preset-delete-btn"
            disabled={!canDeleteSelected}
            onClick={handleDeleteSelectedPreset}
            title={canDeleteSelected ? 'Delete selected custom preset' : 'Built-in Default cannot be deleted'}
            className={`flex shrink-0 items-center gap-1 rounded-[2px] border px-2 py-1.5 text-[10px] font-bold uppercase ${
              canDeleteSelected
                ? 'border-[#8c3d35] bg-[#2a1412] text-[#f2b3ac] hover:border-[#d95044] cursor-pointer'
                : 'border-[#2f2822] bg-[#14110f] text-[#5c534b] opacity-60 cursor-not-allowed'
            }`}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
        {savingPreset && (
          <div className="mt-2 flex flex-col gap-1 border-t border-[#2f2822] pt-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid="settings-preset-name-input"
                maxLength={32}
                value={presetNameDraft}
                onChange={(e) => {
                  setPresetNameDraft(e.target.value);
                  setPresetError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConfirmSavePreset();
                  } else if (e.key === 'Escape') {
                    setSavingPreset(false);
                    setPresetError('');
                  }
                }}
                placeholder="Preset name (e.g. Ultra Clean)..."
                className="min-w-0 flex-1 rounded-[2px] border border-[#5a4a3d] bg-[#181411] px-2 py-1 text-[11px] text-[#f3ece2] outline-none focus:border-[#d15a2d]"
              />
              <button
                type="button"
                data-testid="settings-preset-confirm-save"
                onClick={handleConfirmSavePreset}
                className="rounded-[2px] border border-[#6f8c4f] bg-[#1e2715] px-2.5 py-1 text-[10px] font-bold uppercase text-[#dcecc8] hover:border-[#8fb566] cursor-pointer"
              >
                Confirm
              </button>
            </div>
            {presetError && <span className="text-[9.5px] text-[#f0836c]">{presetError}</span>}
          </div>
        )}
      </div>

      {/* 5-Category Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Settings categories"
        className="mb-3 grid grid-cols-5 gap-1 border-b border-[#3a3029] pb-2"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-[2px] border py-1.5 text-[9px] font-bold uppercase tracking-[0.06em] transition-colors cursor-pointer ${
                active
                  ? 'border-[#d15a2d] bg-[#2c1a12] text-[#f6ead9]'
                  : 'border-[#2f2722] bg-[#120f0d] text-[#8f8479] hover:border-[#5e4d41] hover:text-[#d7cbc0]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="max-h-[54vh] space-y-3 overflow-y-auto pr-1 scarred-scroll">
        {/* DISPLAY TAB */}
        {activeTab === 'display' && (
          <>
            <div className="flex items-center justify-between rounded-[2px] border border-[#3a3029] bg-[#14110f] px-3 py-2">
              <div className="flex items-center gap-2 text-[11px]">
                <Maximize2 className="h-3.5 w-3.5 text-[#d15a2d]" />
                <span>Fullscreen [F11]</span>
              </div>
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="scarred-bevel-btn px-3 py-1 text-[10px] font-bold uppercase text-[#ebe2d3] cursor-pointer"
              >
                {isFullscreen ? 'Exit' : 'Enter'}
              </button>
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-resolution`}
                className="mb-1 flex items-center justify-between text-[11px]"
              >
                <span className="text-[#a89d91]">Resolution</span>
                {runtimeInfo && (
                  <span className="tabular-nums text-[10px] text-[#e08253]">
                    {runtimeInfo.bufferWidth}×{runtimeInfo.bufferHeight}
                  </span>
                )}
              </label>
              <select
                id={`${idPrefix}-resolution`}
                value={settings.resolutionPreset}
                onChange={(e) =>
                  onUpdateSettings({ resolutionPreset: e.target.value as DisplayResolutionPreset })
                }
                className={selectCls}
              >
                {RESOLUTION_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#14110f] text-[#f2e8d9]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <span className="text-[#a89d91]">Render Resolution Scale</span>
                <span className="tabular-nums text-[#e08253]">
                  {Math.round((settings.resolutionScale ?? 1) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.05}
                value={settings.resolutionScale ?? 1}
                onChange={(e) => onUpdateSettings({ resolutionScale: Number(e.target.value) })}
                className="w-full accent-[#c95a2e]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ vsyncEnabled: !settings.vsyncEnabled })}
                className={`h-[34px] rounded-[2px] border px-2 text-[10px] font-bold uppercase cursor-pointer ${
                  settings.vsyncEnabled ? greenActive : btnIdle
                }`}
              >
                VSync: {settings.vsyncEnabled ? 'ON' : 'OFF'}
              </button>

              <div>
                <label htmlFor={`${idPrefix}-fps-limit`} className="sr-only">
                  Frame Limit
                </label>
                <select
                  id={`${idPrefix}-fps-limit`}
                  value={settings.frameLimitFps}
                  onChange={(e) =>
                    onUpdateSettings({ frameLimitFps: Number(e.target.value) as FrameLimitOption })
                  }
                  className={`${selectCls} h-[34px] py-0`}
                >
                  {FRAME_LIMIT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-[#14110f] text-[#f2e8d9]">
                      Limit: {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="text-[#a89d91]">NVIDIA Reflex Low Latency</span>
                <span className="text-[9px] uppercase text-[#8f8479]">Windows / Desktop</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {NVIDIA_REFLEX_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ nvidiaReflex: opt.id as NvidiaReflexMode })}
                    className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                      settings.nvidiaReflex === opt.id ? btnActive : btnIdle
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {runtimeInfo && (
                <div className="mt-2 space-y-1.5 rounded-[2px] border border-[#3a3029] bg-[#120f0d] px-2.5 py-2 font-mono text-[9.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="uppercase tracking-wider text-[#b5a898]">
                      Reflex 2 Streamline Binaries
                    </span>
                    <span
                      className={`font-bold uppercase ${
                        runtimeInfo.reflex2Dx12Active
                          ? 'text-[#7ce079]'
                          : runtimeInfo.reflex2Present && runtimeInfo.reflex2InterposerPresent
                            ? 'text-[#8fd48c]'
                            : runtimeInfo.reflex2Compatible
                              ? 'text-[#e6b85c]'
                              : 'text-[#8f8479]'
                      }`}
                    >
                      {runtimeInfo.reflex2Dx12Active
                        ? 'DX12 Active'
                        : runtimeInfo.reflex2Present && runtimeInfo.reflex2InterposerPresent
                          ? 'Installed'
                          : runtimeInfo.reflex2Compatible
                            ? 'Missing (Ready to Download)'
                            : 'Unavailable'}
                    </span>
                  </div>
                  <div className="text-[9px] text-[#8f8479]">
                    {runtimeInfo.reflex2CompatReason ?? 'Requires Windows Electron + NVIDIA GPU + DX12.'}
                  </div>
                  {(runtimeInfo.reflex2DownloadState === 'checking' ||
                    runtimeInfo.reflex2DownloadState === 'downloading') && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[9px] text-[#d9c7ad]">
                        <span>
                          {runtimeInfo.reflex2DownloadState === 'checking'
                            ? 'Checking Reflex 2 binaries...'
                            : `Downloading ${runtimeInfo.reflex2DownloadFile ?? 'Streamline'}...`}
                        </span>
                        <span>{Math.round(runtimeInfo.reflex2DownloadPercent ?? 0)}%</span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-[1px] bg-[#241e1a]">
                        <div
                          className="h-full bg-[#c95a2e] transition-all duration-150"
                          style={{ width: `${Math.max(2, Math.min(100, runtimeInfo.reflex2DownloadPercent ?? 0))}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {runtimeInfo.reflex2DownloadState === 'error' && (
                    <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[#6b2a22] bg-[#1a100e] px-2 py-1 text-[9px] text-[#e5a9a2]">
                      <span className="truncate" title={runtimeInfo.reflex2DownloadError}>
                        Reflex 2 download failed — check connection
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void (window as { scarredElectron?: { ensureReflex2Dlls?: () => Promise<unknown> } }).scarredElectron?.ensureReflex2Dlls?.();
                        }}
                        className="shrink-0 rounded-[2px] border border-[#8c3a30] bg-[#2a1512] px-1.5 py-0.5 font-bold uppercase text-[#f8d0ca] hover:bg-[#3a1d19] cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {runtimeInfo.reflex2Compatible &&
                    (!runtimeInfo.reflex2Present || !runtimeInfo.reflex2InterposerPresent) &&
                    runtimeInfo.reflex2DownloadState !== 'downloading' &&
                    runtimeInfo.reflex2DownloadState !== 'checking' &&
                    runtimeInfo.reflex2DownloadState !== 'error' && (
                      <button
                        type="button"
                        data-testid="reflex2-download-btn"
                        onClick={() => {
                          void (window as { scarredElectron?: { ensureReflex2Dlls?: () => Promise<unknown> } }).scarredElectron?.ensureReflex2Dlls?.();
                        }}
                        className="rounded-[2px] border border-[#4d4036] bg-[#100d0b] px-2 py-1 text-[9px] font-bold uppercase text-[#e0c8a8] hover:border-[#c95a2e] hover:text-[#f5ebdc] cursor-pointer"
                      >
                        Download &amp; Setup Reflex 2
                      </button>
                    )}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="text-[#a89d91]">Renderer API</span>
                <span className="text-[9px] uppercase text-[#8f8479]">
                  Active: {runtimeInfo?.detectedBackend.toUpperCase() ?? 'AUTO'}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {GRAPHICS_BACKEND_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ graphicsBackend: opt.id as GraphicsBackendApi })
                    }
                    className={`rounded-[2px] border py-1.5 text-[9.5px] font-bold uppercase cursor-pointer ${
                      settings.graphicsBackend === opt.id ? btnActive : btnIdle
                    }`}
                  >
                    {opt.id === 'dx12'
                      ? 'DX12'
                      : opt.id === 'dx11'
                        ? 'DX11'
                        : opt.id === 'opengl'
                          ? 'OpenGL'
                          : opt.id}
                  </button>
                ))}
              </div>
            </div>

            {runtimeInfo?.restartRequired && (
              <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[#b87b33] bg-[#2a1d0f] px-2.5 py-2 text-[10px] text-[#f0d098]">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#e8a64d]" />
                  <span>Restart required for {runtimeInfo.restartReasons.join(' & ')}.</span>
                </div>
                {runtimeInfo.isElectron && onRelaunch && (
                  <button
                    type="button"
                    onClick={onRelaunch}
                    className="flex shrink-0 items-center gap-1 rounded-[2px] border border-[#e8a64d] bg-[#3d2814] px-2 py-1 text-[9px] font-bold uppercase text-[#f8e7c2] cursor-pointer"
                  >
                    <RotateCw className="h-3 w-3" />
                    Relaunch
                  </button>
                )}
              </div>
            )}

            {runtimeInfo && (
              <div className="rounded-[2px] border border-[#2f2722] bg-[#100d0b] px-2.5 py-2 text-[9.5px] text-[#8f8479]">
                <div className="truncate">
                  GPU: <span className="text-[#c7bbb0]">{runtimeInfo.rendererName}</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between">
                  <span>
                    Host: <span className="text-[#c7bbb0]">{runtimeInfo.isElectron ? 'Electron (Windows)' : 'Web Browser'}</span>
                  </span>
                  <span className="tabular-nums">
                    DPR {runtimeInfo.pixelRatio.toFixed(2)}×
                  </span>
                </div>
              </div>
            )}
          </>
        )}

        {/* GRAPHICS TAB */}
        {activeTab === 'graphics' && (
          <>
            {/* 1. Brightness / Contrast / Saturation at top */}
            <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold uppercase tracking-wider text-[#e6d6be]">Image Calibration</span>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ brightness: 1.0, contrast: 1.0, saturation: 1.0 })}
                  className="text-[9px] uppercase tracking-wider text-[#d97646] hover:text-[#f5c28d] cursor-pointer"
                >
                  Reset
                </button>
              </div>
              <div className="space-y-1.5">
                <div>
                  <div className="mb-0.5 flex justify-between text-[10.5px]">
                    <span className="text-[#a89d91]">Brightness</span>
                    <span className="tabular-nums text-[#e08253]">
                      {Math.round((settings.brightness ?? 1.0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Brightness"
                    min={0.5}
                    max={1.5}
                    step={0.02}
                    value={settings.brightness ?? 1.0}
                    onChange={(e) => onUpdateSettings({ brightness: Number(e.target.value) })}
                    className="w-full accent-[#c95a2e]"
                  />
                </div>
                <div>
                  <div className="mb-0.5 flex justify-between text-[10.5px]">
                    <span className="text-[#a89d91]">Contrast</span>
                    <span className="tabular-nums text-[#e08253]">
                      {Math.round((settings.contrast ?? 1.0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Contrast"
                    min={0.5}
                    max={1.5}
                    step={0.02}
                    value={settings.contrast ?? 1.0}
                    onChange={(e) => onUpdateSettings({ contrast: Number(e.target.value) })}
                    className="w-full accent-[#c95a2e]"
                  />
                </div>
                <div>
                  <div className="mb-0.5 flex justify-between text-[10.5px]">
                    <span className="text-[#a89d91]">Saturation</span>
                    <span className="tabular-nums text-[#e08253]">
                      {Math.round((settings.saturation ?? 1.0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Saturation"
                    min={0.0}
                    max={2.0}
                    step={0.05}
                    value={settings.saturation ?? 1.0}
                    onChange={(e) => onUpdateSettings({ saturation: Number(e.target.value) })}
                    className="w-full accent-[#c95a2e]"
                  />
                </div>
              </div>
            </div>

            {/* 2. Graphics Preset */}
            <div>
              <div className="mb-1 text-[11px] text-[#a89d91]">Graphics Preset</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(['low', 'medium', 'high', 'ultra'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateSettings({ graphicsPreset: preset })}
                    className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                      (settings.graphicsPreset ?? 'high') === preset ? btnActive : btnIdle
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Render Distance & Shadows (highest visual/perf impact) */}
            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <span className="text-[#a89d91]">Chunk Render Distance</span>
                <span className="tabular-nums text-[#e08253]">
                  {settings.renderDistanceChunks ?? 6} chunks ({(settings.renderDistanceChunks ?? 6) * 8}m)
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={24}
                step={1}
                value={settings.renderDistanceChunks ?? 6}
                onChange={(e) => onUpdateSettings({ renderDistanceChunks: Number(e.target.value) })}
                className="w-full accent-[#c95a2e]"
              />
            </div>

            <div>
              <div className="mb-1 text-[11px] text-[#a89d91]">Shadow Quality</div>
              <div className="grid grid-cols-5 gap-1">
                {SHADOW_QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ shadowQuality: opt.id as ShadowQuality })}
                    className={`rounded-[2px] border py-1.5 text-[9.5px] font-bold uppercase cursor-pointer ${
                      settings.shadowQuality === opt.id ? btnActive : btnIdle
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="mt-2">
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-[#a89d91]">Shadow Distance (Trees &amp; Terrain)</span>
                  <span className="tabular-nums text-[#e08253]">
                    {settings.shadowDistance ?? 120}m
                  </span>
                </div>
                <input
                  type="range"
                  min={48}
                  max={200}
                  step={4}
                  disabled={settings.shadowQuality === 'off'}
                  value={settings.shadowDistance ?? 120}
                  onChange={(e) => onUpdateSettings({ shadowDistance: Number(e.target.value) })}
                  className="w-full accent-[#c95a2e] disabled:opacity-40"
                />
              </div>
              <div className="mt-2 flex items-center justify-between rounded-[2px] border border-[#3a3029] bg-[#14110f] px-3 py-2">
                <div>
                  <div className="text-[11px] font-bold text-[#e6dac8]">First-Person Shadow (Real-Time)</div>
                  <div className="text-[9.5px] text-[#8f8479]">Updates shadow map smoothly every frame while moving</div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ firstPersonShadow: settings.firstPersonShadow === false })
                  }
                  className={`min-w-[60px] rounded-[2px] border px-2.5 py-1 text-[10px] font-bold uppercase cursor-pointer ${
                    settings.firstPersonShadow !== false ? btnActive : btnIdle
                  }`}
                >
                  {settings.firstPersonShadow !== false ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {/* 4. Upscaling & Frame Generation (AMD FSR 3 / NVIDIA DLSS 4) */}
            <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#c7bbb0]">Upscaling &amp; Frame Gen</span>
                <span className="tabular-nums text-[9.5px] text-[#e08253]">
                  {settings.upscalerMode === 'fsr'
                    ? `FSR 3 ${Math.round(resolveUpscalerScale(settings.upscalerQuality) * 100)}%${(settings.fsrFrameGenMode ?? (settings.fsrFrameGen ? '2x' : 'off')) !== 'off' ? ` • FG ${settings.fsrFrameGenMode ?? '2x'}` : ''}`
                    : settings.upscalerMode === 'dlss' && runtimeInfo?.dlssSupported
                      ? `DLSS 4 ${Math.round(resolveUpscalerScale(settings.upscalerQuality) * 100)}%${runtimeInfo.dlss4MfgSupported && settings.dlssMultiFrameGen !== 'off' ? ` • FG ${settings.dlssMultiFrameGen}` : ''}`
                      : 'Native'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {UPSCALER_MODE_OPTIONS.map((opt) => {
                  const isDlss = opt.id === 'dlss';
                  const dlssDisabled = isDlss && !runtimeInfo?.dlssSupported;
                  const active = settings.upscalerMode === opt.id && !dlssDisabled;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={dlssDisabled}
                      title={dlssDisabled ? runtimeInfo?.dlssReason || 'Requires NVIDIA RTX + official nvngx_dlss.dll' : opt.hint}
                      onClick={() => {
                        if (!dlssDisabled) onUpdateSettings({ upscalerMode: opt.id as UpscalerMode });
                      }}
                      className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase transition-colors ${
                        dlssDisabled
                          ? 'border-[#2b241f] bg-[#100d0b] text-[#5c534c] cursor-not-allowed opacity-60'
                          : active
                            ? `${btnActive} cursor-pointer`
                            : `${btnIdle} cursor-pointer`
                      }`}
                    >
                      {opt.label}
                      {dlssDisabled ? ' (N/A)' : ''}
                    </button>
                  );
                })}
              </div>

              {!runtimeInfo?.dlssSupported && (
                <div className="text-[9.5px] leading-snug text-[#8f8479]">
                  {runtimeInfo?.dlssReason || 'DLSS 4 unavailable on this GPU — use FSR 3 Temporal + Frame Gen.'}
                </div>
              )}

              {settings.upscalerMode !== 'off' && (
                <div className="space-y-2 rounded-[2px] border border-[#2f2722] bg-[#100d0b] p-2">
                  <div>
                    <label
                      htmlFor={`${idPrefix}-upscaler-quality`}
                      className="mb-1 flex items-center justify-between text-[10px]"
                    >
                      <span className="font-bold uppercase text-[#c7bbb0]">
                        {settings.upscalerMode === 'dlss' ? 'DLSS 4 Quality Mode' : 'FSR 3 Quality Mode'}
                      </span>
                      <span className="tabular-nums text-[9px] text-[#e08253]">
                        {Math.round(resolveUpscalerScale(settings.upscalerQuality) * 100)}% internal res
                      </span>
                    </label>
                    <select
                      id={`${idPrefix}-upscaler-quality`}
                      value={settings.upscalerQuality}
                      onChange={(e) =>
                        onUpdateSettings({ upscalerQuality: e.target.value as UpscalerQuality })
                      }
                      className={selectCls}
                    >
                      {UPSCALER_QUALITY_OPTIONS.map((q) => (
                        <option key={q.id} value={q.id} className="bg-[#14110f] text-[#f2e8d9]">
                          {q.label} — {q.hint}
                        </option>
                      ))}
                    </select>
                  </div>

                  {settings.upscalerMode === 'fsr' && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-bold uppercase text-[#c7bbb0]">FSR 3 Frame Generation</span>
                        <span className="text-[8.5px] text-[#8f8479]">Optical-flow interpolation</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {FRAME_GEN_OPTIONS.map((fg) => {
                          const currentFg: FrameGenMode =
                            settings.fsrFrameGenMode ?? (settings.fsrFrameGen ? '2x' : 'off');
                          const active = currentFg === fg.id;
                          return (
                            <button
                              key={fg.id}
                              type="button"
                              aria-pressed={active}
                              title={fg.hint}
                              onClick={() =>
                                onUpdateSettings({
                                  fsrFrameGenMode: fg.id,
                                  fsrFrameGen: fg.id !== 'off',
                                })
                              }
                              className={`rounded-[2px] border py-1 text-[9.5px] font-bold uppercase cursor-pointer ${
                                active ? (fg.id === 'off' ? btnActive : greenActive) : btnIdle
                              }`}
                            >
                              {fg.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {settings.upscalerMode === 'dlss' && runtimeInfo?.dlssSupported && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-bold uppercase text-[#c7bbb0]">DLSS 4 Frame Generation</span>
                        <span className="text-[8.5px] text-[#8f8479]">
                          Max {Math.min(3, runtimeInfo.dlss4MaxMfgFactor ?? 1)}×
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {FRAME_GEN_OPTIONS.map((fg) => {
                          const factor = fg.id === 'off' ? 1 : Number(fg.id.replace('x', ''));
                          const allowed =
                            factor === 1 ||
                            (Boolean(runtimeInfo.dlss4MfgSupported) &&
                              factor <= (runtimeInfo.dlss4MaxMfgFactor ?? 1));
                          const active = (settings.dlssMultiFrameGen ?? 'off') === fg.id && allowed;
                          const dlssHint = DLSS_MFG_OPTIONS.find((m) => m.id === fg.id)?.hint ?? fg.hint;
                          return (
                            <button
                              key={fg.id}
                              type="button"
                              disabled={!allowed}
                              aria-pressed={active}
                              title={allowed ? dlssHint : `Requires RTX ${factor >= 3 ? '50' : '40+'} & nvngx_dlssg.dll`}
                              onClick={() => {
                                if (allowed) {
                                  onUpdateSettings({ dlssMultiFrameGen: fg.id as DlssMultiFrameGenMode });
                                }
                              }}
                              className={`rounded-[2px] border py-1 text-[9.5px] font-bold uppercase ${
                                !allowed
                                  ? 'border-[#2b241f] bg-[#0c0a08] text-[#5c534c] cursor-not-allowed opacity-60'
                                  : active
                                    ? `${fg.id === 'off' ? btnActive : greenActive} cursor-pointer`
                                    : `${btnIdle} cursor-pointer`
                              }`}
                            >
                              {fg.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="mb-1 flex justify-between text-[10px]">
                      <span className="text-[#a89d91]">RCAS Sharpness</span>
                      <span className="tabular-nums text-[#e08253]">
                        {Math.round((settings.upscalerSharpness ?? 0.65) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.upscalerSharpness ?? 0.65}
                      onChange={(e) => onUpdateSettings({ upscalerSharpness: Number(e.target.value) })}
                      className="w-full accent-[#c95a2e]"
                    />
                  </div>
                </div>
              )}

              {runtimeInfo?.isElectron && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[8.5px] uppercase tracking-[0.04em]">
                    <span
                      className={`rounded-[2px] border px-1.5 py-0.5 ${
                        runtimeInfo.fsr3NativeDllPresent
                          ? 'border-[#6f8c4f] bg-[#1e2715] text-[#dcecc8]'
                          : 'border-[#4d4036] bg-[#100d0b] text-[#c7bbb0]'
                      }`}
                    >
                      FSR 3: {runtimeInfo.fsr3NativeDllPresent ? 'Native DX12 Ready' : 'WebGL2 Temporal Active'}
                    </span>
                    <span
                      className={`rounded-[2px] border px-1.5 py-0.5 ${
                        runtimeInfo.dlss4NativeDllPresent
                          ? 'border-[#6f8c4f] bg-[#1e2715] text-[#dcecc8]'
                          : 'border-[#3a3029] bg-[#100d0b] text-[#8f8479]'
                      }`}
                    >
                      nvngx_dlss.dll: {runtimeInfo.dlss4NativeDllPresent ? 'Ready' : 'Missing'}
                    </span>
                    <span
                      className={`rounded-[2px] border px-1.5 py-0.5 ${
                        runtimeInfo.dlss4FrameGenDllPresent
                          ? 'border-[#6f8c4f] bg-[#1e2715] text-[#dcecc8]'
                          : 'border-[#3a3029] bg-[#100d0b] text-[#8f8479]'
                      }`}
                    >
                      nvngx_dlssg.dll: {runtimeInfo.dlss4FrameGenDllPresent ? 'Ready' : 'Missing'}
                    </span>
                    <span
                      className={`rounded-[2px] border px-1.5 py-0.5 ${
                        runtimeInfo.dlss4RayReconDllPresent
                          ? 'border-[#6f8c4f] bg-[#1e2715] text-[#dcecc8]'
                          : 'border-[#3a3029] bg-[#100d0b] text-[#8f8479]'
                      }`}
                    >
                      nvngx_dlssd.dll: {runtimeInfo.dlss4RayReconDllPresent ? 'Ready' : 'Missing'}
                    </span>
                    {runtimeInfo.dlss4InterposerPresent && (
                      <span className="rounded-[2px] border border-[#6f8c4f] bg-[#1e2715] px-1.5 py-0.5 text-[#dcecc8]">
                        sl.interposer.dll: Ready
                      </span>
                    )}
                  </div>

                  {(runtimeInfo.upscalerDownloadState === 'checking' ||
                    runtimeInfo.upscalerDownloadState === 'downloading') && (
                    <div className="space-y-1 rounded-[2px] border border-[#4d4036] bg-[#100d0b] px-2 py-1.5 text-[9px] text-[#e6d6be]">
                      <div className="flex items-center justify-between">
                        <span>
                          {runtimeInfo.upscalerDownloadState === 'checking'
                            ? 'Checking NVIDIA DLSS binaries...'
                            : `Downloading ${runtimeInfo.upscalerDownloadFile ?? 'DLSS DLL'}...`}
                        </span>
                        <span className="tabular-nums text-[#e08253]">
                          {Math.max(0, Math.min(100, Math.round(runtimeInfo.upscalerDownloadPercent ?? 0)))}%
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-[1px] bg-[#241e1a]">
                        <div
                          className="h-full bg-[#c95a2e] transition-all duration-150"
                          style={{ width: `${Math.max(2, Math.min(100, runtimeInfo.upscalerDownloadPercent ?? 0))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {runtimeInfo.upscalerDownloadState === 'error' && (
                    <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[#6b2a22] bg-[#1a100e] px-2 py-1 text-[9px] text-[#e5a9a2]">
                      <span className="truncate" title={runtimeInfo.upscalerDownloadError}>
                        DLL download failed — offline or blocked
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void (window as { scarredElectron?: { ensureUpscalerDlls?: () => Promise<unknown> } }).scarredElectron?.ensureUpscalerDlls?.();
                        }}
                        className="shrink-0 rounded-[2px] border border-[#8c3a30] bg-[#2a1512] px-1.5 py-0.5 font-bold uppercase text-[#f8d0ca] hover:bg-[#3a1d19] cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {settings.upscalerMode === 'dlss' && runtimeInfo.dlssSupported && (
                    <div className="text-[9px] text-[#8f8479]">
                      DLSS 4 DLLs verified locally &bull; Active via WebGL2 temporal + forward-order FG backend.
                    </div>
                  )}

                  {(!runtimeInfo.dlss4NativeDllPresent ||
                    !runtimeInfo.dlss4FrameGenDllPresent ||
                    !runtimeInfo.dlss4RayReconDllPresent) &&
                    runtimeInfo.upscalerDownloadState !== 'downloading' &&
                    runtimeInfo.upscalerDownloadState !== 'checking' &&
                    runtimeInfo.upscalerDownloadState !== 'error' && (
                      <button
                        type="button"
                        onClick={() => {
                          void (window as { scarredElectron?: { ensureUpscalerDlls?: () => Promise<unknown> } }).scarredElectron?.ensureUpscalerDlls?.();
                        }}
                        className="rounded-[2px] border border-[#4d4036] bg-[#100d0b] px-2 py-1 text-[9px] font-bold uppercase text-[#e0c8a8] hover:border-[#c95a2e] hover:text-[#f5ebdc] cursor-pointer"
                      >
                        Auto-Download Missing DLSS DLLs
                      </button>
                    )}
                </div>
              )}
            </div>

            {/* 5. Anti-Aliasing & Texture Filtering */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor={`${idPrefix}-aa-mode`} className="mb-1 block text-[11px] text-[#a89d91]">
                  Anti-Aliasing
                </label>
                <select
                  id={`${idPrefix}-aa-mode`}
                  value={settings.antiAliasingMode}
                  onChange={(e) =>
                    onUpdateSettings({ antiAliasingMode: e.target.value as AntiAliasingMode })
                  }
                  className={selectCls}
                >
                  {AA_MODE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-[#14110f] text-[#f2e8d9]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${idPrefix}-tex-filter`} className="mb-1 block text-[11px] text-[#a89d91]">
                  Texture Filtering
                </label>
                <select
                  id={`${idPrefix}-tex-filter`}
                  value={settings.textureFiltering}
                  onChange={(e) =>
                    onUpdateSettings({ textureFiltering: e.target.value as TextureFilteringMode })
                  }
                  className={selectCls}
                >
                  {TEXTURE_FILTERING_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-[#14110f] text-[#f2e8d9]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 6. Lighting & Post-FX */}
            <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f]/80 p-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#e6d6be]">
                  Lighting &amp; Post-FX ({settings.graphicsBackend === 'vulkan' ? 'Vulkan' : settings.graphicsBackend === 'dx11' ? 'DX11' : 'DX11 / Vulkan'})
                </span>
                <span className="text-[9px] uppercase text-[#9a8e82]">
                  {settings.graphicsBackend === 'opengl' ? 'GL' : 'Active'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="mb-1 text-[10.5px] text-[#a89d91]">RTGI (Global Illum.)</div>
                  <div className="grid grid-cols-4 gap-1">
                    {RTGI_QUALITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.hint}
                        onClick={() => onUpdateSettings({ rtgiQuality: opt.id as RtgiQuality })}
                        className={`rounded-[2px] border py-1 text-[8.5px] font-bold uppercase cursor-pointer ${
                          (settings.rtgiQuality ?? 'medium') === opt.id ? btnActive : btnIdle
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[10.5px] text-[#a89d91]">Ambient Occlusion</div>
                  <div className="grid grid-cols-3 gap-1">
                    {AO_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.hint}
                        onClick={() => onUpdateSettings({ ambientOcclusionMode: opt.id as AmbientOcclusionMode })}
                        className={`rounded-[2px] border py-1 text-[8.5px] font-bold uppercase cursor-pointer ${
                          (settings.ambientOcclusionMode ?? 'ssao') === opt.id ? btnActive : btnIdle
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 items-center pt-0.5">
                <button
                  type="button"
                  title="Screen-space reflections for wet ground, puddles, water, and glossy edges (hardware GPU only)"
                  onClick={() => onUpdateSettings({ ssrEnabled: settings.ssrEnabled === false })}
                  className={`rounded-[2px] border px-2 py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                    settings.ssrEnabled !== false ? btnActive : btnIdle
                  }`}
                >
                  SSR Reflections: {settings.ssrEnabled !== false ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  title="Real-time screen-space ray-traced lighting from sun & active world lights when running on a graphics card"
                  onClick={() => onUpdateSettings({ rayTracedLightingEnabled: settings.rayTracedLightingEnabled === false })}
                  className={`rounded-[2px] border px-2 py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                    settings.rayTracedLightingEnabled !== false ? btnActive : btnIdle
                  }`}
                >
                  Ray-Traced Lights: {settings.rayTracedLightingEnabled !== false ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 items-center">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ bloomEnabled: settings.bloomEnabled === false })}
                  className={`rounded-[2px] border px-2 py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                    settings.bloomEnabled !== false ? btnActive : btnIdle
                  }`}
                >
                  Bloom: {settings.bloomEnabled !== false ? 'ON' : 'OFF'}
                </button>
                <div>
                  <div className="mb-0.5 flex justify-between text-[10px]">
                    <span className="text-[#a89d91]">Bloom Strength</span>
                    <span className="tabular-nums text-[#e08253]">
                      {Math.round((settings.bloomIntensity ?? 0.36) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={settings.bloomEnabled === false}
                    value={settings.bloomIntensity ?? 0.36}
                    onChange={(e) => onUpdateSettings({ bloomIntensity: Number(e.target.value) })}
                    className="w-full accent-[#c95a2e] disabled:opacity-40"
                  />
                </div>
              </div>
            </div>

            {/* 7. Environment Detail (Clouds, Reflections, Foliage, Weather) */}
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 text-[#a89d91]">
                  <Cloud className="h-3.5 w-3.5 text-[#d15a2d]" />
                  Cloud Quality
                </span>
                <span className="text-[9.5px] text-[#e08253]">
                  {settings.cloudQuality === 'flat' ? '2D Plane Silhouettes' : settings.cloudQuality.toUpperCase()}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {CLOUD_QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ cloudQuality: opt.id as CloudQualitySetting })
                    }
                    className={`rounded-[2px] border py-1.5 text-[9px] font-bold uppercase cursor-pointer ${
                      settings.cloudQuality === opt.id ? btnActive : btnIdle
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="mb-1 text-[11px] text-[#a89d91]">Reflection Quality</div>
                <div className="grid grid-cols-4 gap-1">
                  {REFLECTION_QUALITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ reflectionQuality: opt.id as ReflectionQuality })
                      }
                      className={`rounded-[2px] border py-1 text-[8.5px] font-bold uppercase cursor-pointer ${
                        settings.reflectionQuality === opt.id ? btnActive : btnIdle
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-[11px] text-[#a89d91]">Leaf Quality</div>
                <div className="grid grid-cols-4 gap-1">
                  {LEAF_QUALITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={
                        opt.id === 'low'
                          ? 'Solid opaque leaf blocks (fastest)'
                          : opt.id === 'medium'
                            ? 'Transparent cutout holes in leaf blocks'
                            : opt.id === 'high'
                              ? 'Cutout holes + outer foliage tufts'
                              : 'Cutout holes + full X-depth foliage + textured colored falling leaves'
                      }
                      onClick={() => onUpdateSettings({ leafQuality: opt.id as LeafQuality })}
                      className={`rounded-[2px] border py-1 text-[8.5px] font-bold uppercase cursor-pointer ${
                        settings.leafQuality === opt.id ? btnActive : btnIdle
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 items-end">
              <div>
                <div className="mb-1 text-[10.5px] text-[#a89d91]">Weather Quality</div>
                <div className="grid grid-cols-4 gap-1">
                  {WEATHER_QUALITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.hint}
                      onClick={() => onUpdateSettings({ weatherQuality: opt.id as WeatherQuality })}
                      className={`rounded-[2px] border py-1 text-[8.5px] font-bold uppercase cursor-pointer ${
                        (settings.weatherQuality ?? 'high') === opt.id ? btnActive : btnIdle
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSettings({ rainPuddlesEnabled: settings.rainPuddlesEnabled === false })}
                className={`rounded-[2px] border px-2 py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                  settings.rainPuddlesEnabled !== false ? btnActive : btnIdle
                }`}
              >
                Rain Puddles: {settings.rainPuddlesEnabled !== false ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* 8. Visual Style (DOF, Color LUT, Cel-Shading) */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ normalDofEnabled: !settings.normalDofEnabled })}
                className={`flex items-center justify-center gap-1 rounded-[2px] border px-2 py-2 text-[10px] font-bold uppercase cursor-pointer ${
                  settings.normalDofEnabled ? btnActive : btnIdle
                }`}
              >
                <Eye className="h-3 w-3" />
                DOF: {settings.normalDofEnabled ? 'ON' : 'OFF'}
              </button>

              <div>
                <label
                  htmlFor={`${idPrefix}-color-lut`}
                  className="sr-only"
                >
                  Color Grading (LUT)
                </label>
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-6 w-3 shrink-0 rounded-[1px] border border-[#f2e8d9]/30"
                    style={{ backgroundColor: currentLut.swatch }}
                    title={`LUT: ${currentLut.label}`}
                  />
                  <select
                    id={`${idPrefix}-color-lut`}
                    value={settings.colorLut ?? 'default'}
                    onChange={(e) => onUpdateSettings({ colorLut: e.target.value as ColorLutPreset })}
                    className={selectCls}
                  >
                    {COLOR_LUT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id} className="bg-[#14110f] text-[#f2e8d9]">
                        LUT: {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f]/70 px-2.5 py-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#e6d6be]">Cel-Shading (Soft Toon)</div>
                <div className="text-[9.5px] text-[#9a8e82]">Subtle stylized shading bands &amp; soft silhouette outlines</div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSettings({ celShadingEnabled: !settings.celShadingEnabled })}
                className={`shrink-0 rounded-[2px] border px-3 py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                  settings.celShadingEnabled ? btnActive : btnIdle
                }`}
              >
                {settings.celShadingEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </>
        )}

        {/* GAMEPLAY TAB */}
        {activeTab === 'gameplay' && (
          <>
            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <span className="text-[#a89d91]">Field of View</span>
                <span className="tabular-nums text-[#e08253]">{settings.fov}°</span>
              </div>
              <input
                type="range"
                min={65}
                max={105}
                step={1}
                value={settings.fov}
                onChange={(e) => onUpdateSettings({ fov: Number(e.target.value) })}
                className="w-full accent-[#c95a2e]"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <span className="text-[#a89d91]">Optic Sight Mode</span>
                <span className="text-[9.5px] text-[#8f8479]">
                  {(settings.scopeRenderMode ?? 'pip') === 'pip' ? '3D PiP + Collimated Dots' : '2D Overlays'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {([
                  ['pip', 'PiP Optics'],
                  ['overlay', 'Scope Overlays'],
                ] as const).map(([modeId, label]) => {
                  const active = (settings.scopeRenderMode ?? 'pip') === modeId;
                  return (
                    <button
                      key={modeId}
                      type="button"
                      onClick={() => onUpdateSettings({ scopeRenderMode: modeId })}
                      className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                        active
                          ? 'border-[#e0a858] bg-[#2b1b13] text-[#f8ecd6]'
                          : btnIdle
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {onSetCombatDifficulty && combatDifficulty && (
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-[#a89d91]">Combat Difficulty</span>
                  <span className="text-[9.5px] text-[#8f8479]">Clientside</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['scavenger', 'frontier', 'hardcore'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onSetCombatDifficulty(d)}
                      className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                        combatDifficulty === d
                          ? 'border-[#e0a858] bg-[#2b1b13] text-[#f8ecd6]'
                          : btnIdle
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-[#a89d91]">HUD Scale</span>
                  <span className="tabular-nums text-[#e08253]">
                    {Math.round((settings.hudScale ?? 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.25}
                  step={0.05}
                  value={settings.hudScale ?? 1}
                  onChange={(e) => onUpdateSettings({ hudScale: Number(e.target.value) })}
                  className="w-full accent-[#c95a2e]"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-[#a89d91]">HUD Opacity</span>
                  <span className="tabular-nums text-[#e08253]">
                    {Math.round((settings.hudOpacity ?? 0.92) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={1.0}
                  step={0.05}
                  value={settings.hudOpacity ?? 0.92}
                  onChange={(e) => onUpdateSettings({ hudOpacity: Number(e.target.value) })}
                  className="w-full accent-[#c95a2e]"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <span className="text-[#a89d91]">HUD Element Size (50% – 100%)</span>
                <span className="tabular-nums text-[#e08253]">
                  {Math.round((settings.hudElementScale ?? 1) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.0}
                step={0.05}
                value={settings.hudElementScale ?? 1}
                onChange={(e) => onUpdateSettings({ hudElementScale: Number(e.target.value) })}
                className="w-full accent-[#c95a2e]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onUpdateSettings({ autoHideVitals: !settings.autoHideVitals })}
                className={`rounded-[2px] border px-2 py-2 text-[10px] font-bold uppercase cursor-pointer ${
                  settings.autoHideVitals ? btnActive : btnIdle
                }`}
              >
                Auto Vitals: {settings.autoHideVitals ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ showWorldMessages: !settings.showWorldMessages })
                }
                className={`rounded-[2px] border px-2 py-2 text-[10px] font-bold uppercase cursor-pointer ${
                  settings.showWorldMessages ? greenActive : btnIdle
                }`}
              >
                World Feed: {settings.showWorldMessages ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Individual HUD & Gameplay Indicator Toggles */}
            <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-2.5">
              <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em] text-[#e0b272]">
                <span>HUD & Indicator Toggles</span>
                <span className="text-[9px] text-[#8f8479]">Optional</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['showGroundItemRings', 'Ground Item Rings'],
                    ['showDamageIndicators', 'Damage Indicators'],
                    ['showSubtitles', 'NPC Subtitles'],
                    ['showDetectionArcs', 'Detection Arcs'],
                    ['showCompass', 'Compass Bar'],
                    ['showWorldMarkers', 'World Markers'],
                    ['showCrosshair', 'Crosshair'],
                    ['showHitMarker', 'Hit Marker'],
                    ['showVitals', 'Vitals & Doll'],
                    ['showStatusChips', 'Status Chips'],
                    ['showHotbar', 'Hotbar & Weapon'],
                    ['showInteractPrompts', 'Interact Prompts'],
                    ['showTopInfoBar', 'Top Info Bar'],
                    ['showBanners', 'Event Banners'],
                    ['showChatBox', 'Chat Box'],
                    ['showLeanIndicator', 'Lean Indicator'],
                    ['showGameplayHints', 'Gameplay Hints'],
                  ] as Array<[keyof GameSettings, string]>
                ).map(([key, label]) => {
                  const enabled = settings[key] !== false;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid={`hud-toggle-${key}`}
                      onClick={() => onUpdateSettings({ [key]: !enabled } as Partial<GameSettings>)}
                      className={`flex items-center justify-between rounded-[2px] border px-2 py-1.5 text-[9.5px] font-bold uppercase cursor-pointer ${
                        enabled ? greenActive : btnIdle
                      }`}
                    >
                      <span className="truncate">{label}</span>
                      <span className="ml-1 shrink-0">{enabled ? 'ON' : 'OFF'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Crosshair Customization + Live Preview */}
            <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-3">
              <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em] text-[#e0b272]">
                <span>Dynamic Crosshair</span>
                <span className="text-[9px] text-[#8f8479]">Live Preview</span>
              </div>
              <div className="mb-3 flex h-24 w-full items-center justify-center rounded-[2px] border border-[#2f2722] bg-[#1c2329]">
                {(() => {
                  const style = settings.crosshairStyle ?? 'cross';
                  const color = settings.crosshairColor ?? '#f5f0e0';
                  const size = settings.crosshairSize ?? 7;
                  const gap = settings.crosshairGap ?? 4;
                  const thick = settings.crosshairThickness ?? 1.5;
                  const opacity = settings.crosshairOpacity ?? 0.85;
                  const showDot = style === 'dot' || style === 'cross_dot' || settings.crosshairCenterDot !== false;
                  const outline = settings.crosshairOutline !== false;
                  const c = 44;
                  const line = (x1: number, y1: number, x2: number, y2: number, k: string) => (
                    <g key={k}>
                      {outline && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#000" strokeWidth={thick + 1.8} opacity={0.72} />}
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={thick} />
                    </g>
                  );
                  return (
                    <svg width="88" height="88" viewBox="0 0 88 88" style={{ opacity }}>
                      {(style === 'cross' || style === 'cross_dot') && (
                        <>
                          {line(c, c - gap - size, c, c - gap, 't')}
                          {line(c, c + gap, c, c + gap + size, 'b')}
                          {line(c - gap - size, c, c - gap, c, 'l')}
                          {line(c + gap, c, c + gap + size, c, 'r')}
                        </>
                      )}
                      {style === 't_shape' && (
                        <>
                          {line(c, c + gap, c, c + gap + size, 'b')}
                          {line(c - gap - size, c, c - gap, c, 'l')}
                          {line(c + gap, c, c + gap + size, c, 'r')}
                        </>
                      )}
                      {style === 'circle' && (
                        <>
                          {outline && <circle cx={c} cy={c} r={gap + size * 0.7} fill="none" stroke="#000" strokeWidth={thick + 1.6} opacity={0.72} />}
                          <circle cx={c} cy={c} r={gap + size * 0.7} fill="none" stroke={color} strokeWidth={thick} />
                        </>
                      )}
                      {style === 'chevron' && (
                        <>
                          {outline && (
                            <path
                              d={`M ${c - size} ${c + gap + size * 0.65} L ${c} ${c + gap * 0.35} L ${c + size} ${c + gap + size * 0.65}`}
                              fill="none"
                              stroke="#000"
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
                          {outline && <circle cx={c} cy={c} r={Math.max(1.5, thick * 0.9) + 0.9} fill="#000" opacity={0.72} />}
                          <circle cx={c} cy={c} r={Math.max(1.5, thick * 0.9)} fill={color} />
                        </>
                      )}
                    </svg>
                  );
                })()}
              </div>

              <div className="mb-2 grid grid-cols-3 gap-1">
                {([
                  ['cross', 'Cross'],
                  ['cross_dot', 'Cross+Dot'],
                  ['dot', 'Dot'],
                  ['t_shape', 'T-Shape'],
                  ['circle', 'Circle'],
                  ['chevron', 'Chevron'],
                ] as const).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onUpdateSettings({ crosshairStyle: st })}
                    className={`rounded-[2px] border py-1 text-[9.5px] font-bold uppercase cursor-pointer ${
                      (settings.crosshairStyle ?? 'cross') === st ? btnActive : btnIdle
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="mb-2 flex items-center gap-1.5">
                <span className="mr-1 text-[10px] text-[#a89d91]">Color</span>
                {['#f5f0e0', '#4eff8a', '#ff4d40', '#58d5ff', '#f7d154', '#ff6de8'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onUpdateSettings({ crosshairColor: hex })}
                    className={`h-5 w-5 rounded-[2px] border cursor-pointer ${
                      (settings.crosshairColor ?? '#f5f0e0') === hex ? 'border-white scale-110' : 'border-[#4a3e36]'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Crosshair color ${hex}`}
                  />
                ))}
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[10px]">
                <label className="flex flex-col gap-0.5 text-[#a89d91]">
                  <span>Size ({settings.crosshairSize ?? 7}px)</span>
                  <input type="range" min={3} max={16} step={1} value={settings.crosshairSize ?? 7} onChange={(e) => onUpdateSettings({ crosshairSize: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
                </label>
                <label className="flex flex-col gap-0.5 text-[#a89d91]">
                  <span>Gap ({settings.crosshairGap ?? 4}px)</span>
                  <input type="range" min={0} max={14} step={1} value={settings.crosshairGap ?? 4} onChange={(e) => onUpdateSettings({ crosshairGap: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
                </label>
                <label className="flex flex-col gap-0.5 text-[#a89d91]">
                  <span>Thickness ({(settings.crosshairThickness ?? 1.5).toFixed(1)})</span>
                  <input type="range" min={1} max={4} step={0.5} value={settings.crosshairThickness ?? 1.5} onChange={(e) => onUpdateSettings({ crosshairThickness: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
                </label>
                <label className="flex flex-col gap-0.5 text-[#a89d91]">
                  <span>Opacity ({Math.round((settings.crosshairOpacity ?? 0.85) * 100)}%)</span>
                  <input type="range" min={0.25} max={1} step={0.05} value={settings.crosshairOpacity ?? 0.85} onChange={(e) => onUpdateSettings({ crosshairOpacity: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
                </label>
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ crosshairDynamic: settings.crosshairDynamic === false })}
                  className={`rounded-[2px] border py-1 text-[9px] font-bold uppercase cursor-pointer ${settings.crosshairDynamic !== false ? btnActive : btnIdle}`}
                >
                  Dynamic: {settings.crosshairDynamic !== false ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ crosshairCenterDot: settings.crosshairCenterDot === false })}
                  className={`rounded-[2px] border py-1 text-[9px] font-bold uppercase cursor-pointer ${settings.crosshairCenterDot !== false ? btnActive : btnIdle}`}
                >
                  Dot: {settings.crosshairCenterDot !== false ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ crosshairOutline: settings.crosshairOutline === false })}
                  className={`rounded-[2px] border py-1 text-[9px] font-bold uppercase cursor-pointer ${settings.crosshairOutline !== false ? btnActive : btnIdle}`}
                >
                  Outline: {settings.crosshairOutline !== false ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </>
        )}

        {/* CONTROLS TAB */}
        {activeTab === 'controls' && (
          <>
            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <span className="text-[#a89d91]">Mouse Sensitivity (Raw)</span>
                <span className="tabular-nums text-[#e08253]">
                  {settings.mouseSensitivity.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.35}
                max={2.4}
                step={0.05}
                value={settings.mouseSensitivity}
                onChange={(e) => onUpdateSettings({ mouseSensitivity: Number(e.target.value) })}
                className="w-full accent-[#c95a2e]"
              />
            </div>

            {activeInputLabel && (
              <div className="flex items-center justify-between rounded-[2px] border border-[#3a3029] bg-[#14110f] px-3 py-2 text-[11px]">
                <span className="text-[#a89d91]">Active Input Device</span>
                <span className="font-bold uppercase text-[#e08253]">{activeInputLabel}</span>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenControls}
              className="scarred-bevel-btn flex w-full items-center justify-center gap-2 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#f2e8d9] cursor-pointer"
            >
              <Keyboard className="h-4 w-4 text-[#d97646]" />
              Configure Keys &amp; Xbox Controller
            </button>
          </>
        )}

        {/* AUDIO TAB */}
        {activeTab === 'audio' && (
          <>
            <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 text-[#c7bbb0]">
                  {settings.masterVolume <= 0.001 ? (
                    <VolumeX className="h-4 w-4 text-[#c25444]" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-[#d97646]" />
                  )}
                  Master Volume
                </span>
                <span className="tabular-nums font-bold text-[#e08253]">
                  {Math.round(settings.masterVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.masterVolume}
                onChange={(e) => onUpdateSettings({ masterVolume: Number(e.target.value) })}
                className="w-full accent-[#c95a2e]"
              />
              <div className="mt-3 flex gap-1.5">
                {[0, 0.25, 0.5, 0.88, 1].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onUpdateSettings({ masterVolume: lvl })}
                    className={`flex-1 rounded-[2px] border py-1 text-[9.5px] font-bold uppercase cursor-pointer ${
                      Math.abs(settings.masterVolume - lvl) < 0.03 ? btnActive : btnIdle
                    }`}
                  >
                    {lvl === 0 ? 'Mute' : `${Math.round(lvl * 100)}%`}
                  </button>
                ))}
              </div>
            </div>

            {/* Output Preset: Headphones (3D Wide) vs TV Speakers (Focused Dynamics) */}
            <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-3">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#e0b272]">
                Spatial Output Preset
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ audioPreset: 'headphones', spatialStrength: 1.0 })}
                  className={`rounded-[2px] border py-2 text-[10px] font-bold uppercase cursor-pointer ${
                    (settings.audioPreset ?? 'headphones') === 'headphones' ? btnActive : btnIdle
                  }`}
                >
                  Headphones (3D Wide)
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ audioPreset: 'tv', spatialStrength: 0.72 })}
                  className={`rounded-[2px] border py-2 text-[10px] font-bold uppercase cursor-pointer ${
                    settings.audioPreset === 'tv' ? btnActive : btnIdle
                  }`}
                >
                  TV Speakers
                </button>
              </div>
            </div>

            {/* Audio Mixer Controls */}
            <div className="flex flex-col gap-2.5 rounded-[2px] border border-[#3a3029] bg-[#14110f] p-3 text-[11px]">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#e0b272]">
                3D Mixer &amp; Acoustics
              </div>
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#a89d91]">Gunfire &amp; Combat</span>
                  <span className="tabular-nums text-[#e08253]">{Math.round((settings.gunfireVolume ?? 1) * 100)}%</span>
                </div>
                <input type="range" min={0} max={1} step={0.05} value={settings.gunfireVolume ?? 1} onChange={(e) => onUpdateSettings({ gunfireVolume: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
              </div>
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#a89d91]">Effects &amp; Foley</span>
                  <span className="tabular-nums text-[#e08253]">{Math.round((settings.sfxVolume ?? 0.9) * 100)}%</span>
                </div>
                <input type="range" min={0} max={1} step={0.05} value={settings.sfxVolume ?? 0.9} onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
              </div>
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#a89d91]">Wind &amp; Ambience</span>
                  <span className="tabular-nums text-[#e08253]">{Math.round((settings.ambienceVolume ?? 0.72) * 100)}%</span>
                </div>
                <input type="range" min={0} max={1} step={0.05} value={settings.ambienceVolume ?? 0.72} onChange={(e) => onUpdateSettings({ ambienceVolume: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
              </div>
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#a89d91]">Reverb / Echo Tail</span>
                  <span className="tabular-nums text-[#e08253]">{Math.round((settings.reverbAmount ?? 0.65) * 100)}%</span>
                </div>
                <input type="range" min={0} max={1} step={0.05} value={settings.reverbAmount ?? 0.65} onChange={(e) => onUpdateSettings({ reverbAmount: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
              </div>
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#a89d91]">Directional Stereo Width</span>
                  <span className="tabular-nums text-[#e08253]">{Math.round((settings.spatialStrength ?? 1) * 100)}%</span>
                </div>
                <input type="range" min={0.2} max={1.5} step={0.05} value={settings.spatialStrength ?? 1} onChange={(e) => onUpdateSettings({ spatialStrength: Number(e.target.value) })} className="w-full accent-[#c95a2e]" />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
