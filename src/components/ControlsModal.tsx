import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  Keyboard,
  Gamepad2,
  RotateCcw,
  Check,
  AlertTriangle,
} from 'lucide-react';
import {
  DEFAULT_CONTROLLER_SETTINGS,
  sharedControllerInput,
  type ControllerSettings,
} from '../engine/controllerInput';
import {
  DEFAULT_KEYBINDINGS,
  KEYBIND_CATEGORIES,
  KEYBIND_META,
  XINPUT_BINDING_MAP,
  findKeyConflicts,
  formatKeyCode,
  resolveKeybindings,
  type KeybindActionId,
  type KeybindMap,
} from '../sim/keybindings';
import type { GameSettings } from '../sim/uiTypes';

interface ControlsModalProps {
  settings: GameSettings;
  controllerConnected?: boolean;
  activeInputMode?: 'keyboard_mouse' | 'controller';
  onApply: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

export const ControlsModal: React.FC<ControlsModalProps> = ({
  settings,
  controllerConnected,
  activeInputMode,
  onApply,
  onClose,
}) => {
  const [tab, setTab] = useState<'keyboard' | 'xinput'>('keyboard');
  const [draftKeys, setDraftKeys] = useState<KeybindMap>(() =>
    resolveKeybindings(settings.keybindings),
  );
  const [draftCtrl, setDraftCtrl] = useState<ControllerSettings>(() => ({
    ...DEFAULT_CONTROLLER_SETTINGS,
    ...(settings.controllerSettings ?? {}),
  }));
  const [capturingId, setCapturingId] = useState<KeybindActionId | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const conflicts = useMemo(() => findKeyConflicts(draftKeys), [draftKeys]);
  const livePadConnected = controllerConnected ?? sharedControllerInput.isConnected();
  const liveMode = activeInputMode ?? sharedControllerInput.getActiveMode();

  const savedKeys = useMemo(() => resolveKeybindings(settings.keybindings), [settings.keybindings]);
  const savedCtrl = useMemo<ControllerSettings>(
    () => ({ ...DEFAULT_CONTROLLER_SETTINGS, ...(settings.controllerSettings ?? {}) }),
    [settings.controllerSettings],
  );

  const isDirty = useMemo(() => {
    for (const k of Object.keys(DEFAULT_KEYBINDINGS) as KeybindActionId[]) {
      if (draftKeys[k] !== savedKeys[k]) return true;
    }
    return JSON.stringify(draftCtrl) !== JSON.stringify(savedCtrl);
  }, [draftKeys, savedKeys, draftCtrl, savedCtrl]);

  useEffect(() => {
    if (!capturingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingId(null);
        return;
      }
      setDraftKeys((prev) => ({ ...prev, [capturingId]: e.code }));
      setCapturingId(null);
      setSavedToast(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturingId]);

  const handleApply = () => {
    onApply({
      keybindings: { ...draftKeys },
      controllerSettings: { ...draftCtrl },
    });
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  const handleReset = () => {
    setCapturingId(null);
    setDraftKeys({ ...DEFAULT_KEYBINDINGS });
    setDraftCtrl({ ...DEFAULT_CONTROLLER_SETTINGS });
    setSavedToast(false);
  };

  const patchCtrl = (p: Partial<ControllerSettings>) => {
    setDraftCtrl((prev) => ({ ...prev, ...p }));
    setSavedToast(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090706]/86 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Controls and Keybindings"
    >
      <div className="scarred-panel flex max-h-[90vh] w-full max-w-4xl flex-col text-[#ebe2d3]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3d332c] bg-[#120f0d] px-5 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#d6cbbd] cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <h2 className="font-display text-xl font-bold uppercase tracking-[0.2em] text-[#f2e8d9]">
              Controls &amp; Keybindings
            </h2>
          </div>

          <div className="flex items-center gap-2 font-mono text-[10px] text-[#9d9286]">
            <span>Active:</span>
            <span className="font-bold uppercase text-[#e08253]">
              {liveMode === 'controller' ? 'XInput Pad' : 'KB + Mouse'}
            </span>
          </div>
        </div>
        <div className="scarred-slash-bar w-full" />

        {/* Tabs */}
        <div className="grid grid-cols-2 border-b border-[#3d332c] bg-[#161311] font-mono text-[11px] font-bold uppercase tracking-[0.14em]">
          <button
            type="button"
            onClick={() => {
              setCapturingId(null);
              setTab('keyboard');
            }}
            className={`flex items-center justify-center gap-2 border-r border-[#332a24] py-2.5 transition-colors cursor-pointer ${
              tab === 'keyboard'
                ? 'border-b-2 border-b-[#d15a2d] bg-[#291b14] text-[#f5ebdc]'
                : 'text-[#9d9286] hover:bg-[#1f1916] hover:text-[#ebe2d3]'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            Keyboard &amp; Mouse
          </button>
          <button
            type="button"
            onClick={() => {
              setCapturingId(null);
              setTab('xinput');
            }}
            className={`flex items-center justify-center gap-2 py-2.5 transition-colors cursor-pointer ${
              tab === 'xinput'
                ? 'border-b-2 border-b-[#d15a2d] bg-[#291b14] text-[#f5ebdc]'
                : 'text-[#9d9286] hover:bg-[#1f1916] hover:text-[#ebe2d3]'
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            XInput Controller
          </button>
        </div>

        {/* Body */}
        <div className="scarred-scroll flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'keyboard' ? (
            <div className="space-y-5">
              {capturingId && (
                <div className="flex items-center justify-between border border-[#d15a2d] bg-[#2c1b13] px-3.5 py-2 font-mono text-[11px] text-[#f6ead9]">
                  <span>
                    Press any key to bind{' '}
                    <strong>{KEYBIND_META.find((m) => m.id === capturingId)?.label}</strong>...
                  </span>
                  <span className="text-[10px] text-[#c7b3a1]">Esc to cancel</span>
                </div>
              )}

              {conflicts.size > 0 && (
                <div className="flex items-center gap-2 border border-[#7c3229] bg-[#241311] px-3.5 py-2 font-mono text-[11px] text-[#f0b4ae]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#d95b4e]" />
                  <span>
                    {conflicts.size} action{conflicts.size === 1 ? '' : 's'} share duplicate key bindings. Check highlighted rows below.
                  </span>
                </div>
              )}

              {KEYBIND_CATEGORIES.map((cat) => {
                const items = KEYBIND_META.filter((m) => m.category === cat.id);
                return (
                  <section key={cat.id}>
                    <h3 className="mb-2 border-b border-[#3a3029] pb-1 font-display text-sm font-bold uppercase tracking-[0.18em] text-[#e08253]">
                      {cat.label}
                    </h3>
                    <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
                      {items.map((item) => {
                        const isCapturing = capturingId === item.id;
                        const conflictList = conflicts.get(item.id);
                        const hasConflict = Boolean(conflictList && conflictList.length > 0);
                        return (
                          <div
                            key={item.id}
                            className={`flex items-center justify-between gap-3 border px-3 py-2 ${
                              isCapturing
                                ? 'border-[#d15a2d] bg-[#2c1b13]'
                                : hasConflict
                                  ? 'border-[#8f382e] bg-[#231412]'
                                  : 'border-[#332a24] bg-[#14110f]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-mono text-[11px] font-semibold text-[#ebe2d3]">
                                {item.label}
                              </div>
                              <div className="truncate font-mono text-[9px] text-[#8a7e73]">
                                {item.description}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setCapturingId(isCapturing ? null : item.id)}
                              className={`shrink-0 min-w-[84px] rounded-[2px] border px-2.5 py-1.5 text-center font-mono-tabular text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                                isCapturing
                                  ? 'border-[#ed9364] bg-[#b84a22] text-[#f8f0e4]'
                                  : hasConflict
                                    ? 'border-[#b5473a] bg-[#361915] text-[#f7c8c2] hover:border-[#e06a5c]'
                                    : 'border-[#4d3f35] bg-[#1f1a17] text-[#ebe2d3] hover:border-[#c95a2e]'
                              }`}
                            >
                              {isCapturing ? 'Press Key' : formatKeyCode(draftKeys[item.id])}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              <p className="border-t border-[#332a24] pt-2.5 font-mono text-[10px] text-[#8a7e73]">
                Mouse Left fires, swings melee, mines blocks, and uses held items. Mouse Right aims down sights or places blocks. Scroll Wheel cycles hotbar slots.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Live Controller Tuning */}
              <section className="border border-[#3a3029] bg-[#14110f] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#332a24] pb-2">
                  <span className="font-display text-sm font-bold uppercase tracking-[0.18em] text-[#e08253]">
                    XInput Tuning
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                    {livePadConnected ? 'Controller Detected' : 'No Controller Detected (Plug in Xbox / XInput pad)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 font-mono text-[11px]">
                  <div className="space-y-2.5">
                    <div>
                      <div className="mb-1 text-[10px] uppercase text-[#9d9286]">Input Mode</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['auto', 'controller', 'keyboard_mouse'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => patchCtrl({ inputModeOverride: mode })}
                            className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                              draftCtrl.inputModeOverride === mode
                                ? 'border-[#d15a2d] bg-[#2e1c14] text-[#f6ead9]'
                                : 'border-[#3d332c] bg-[#1a1614] text-[#9d9286] hover:text-[#ebe2d3]'
                            }`}
                          >
                            {mode === 'keyboard_mouse' ? 'KB/M' : mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="mb-0.5 flex justify-between text-[10px]">
                          <span className="text-[#9d9286]">Left Deadzone</span>
                          <span className="tabular-nums text-[#e08253]">{Math.round(draftCtrl.leftDeadzone * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={0.35}
                          step={0.01}
                          value={draftCtrl.leftDeadzone}
                          onChange={(e) => patchCtrl({ leftDeadzone: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="mb-0.5 flex justify-between text-[10px]">
                          <span className="text-[#9d9286]">Right Deadzone</span>
                          <span className="tabular-nums text-[#e08253]">{Math.round(draftCtrl.rightDeadzone * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={0.35}
                          step={0.01}
                          value={draftCtrl.rightDeadzone}
                          onChange={(e) => patchCtrl({ rightDeadzone: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => patchCtrl({ invertY: !draftCtrl.invertY })}
                        className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                          draftCtrl.invertY
                            ? 'border-[#d15a2d] bg-[#2e1c14] text-[#f6ead9]'
                            : 'border-[#3d332c] bg-[#1a1614] text-[#9d9286]'
                        }`}
                      >
                        Inv Y: {draftCtrl.invertY ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => patchCtrl({ aimSlowdown: !draftCtrl.aimSlowdown })}
                        className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                          draftCtrl.aimSlowdown
                            ? 'border-[#6f8c4f] bg-[#1e2715] text-[#dcecc8]'
                            : 'border-[#3d332c] bg-[#1a1614] text-[#9d9286]'
                        }`}
                      >
                        Assist: {draftCtrl.aimSlowdown ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => patchCtrl({ vibration: !draftCtrl.vibration })}
                        className={`rounded-[2px] border py-1.5 text-[10px] font-bold uppercase cursor-pointer ${
                          draftCtrl.vibration
                            ? 'border-[#6f8c4f] bg-[#1e2715] text-[#dcecc8]'
                            : 'border-[#3d332c] bg-[#1a1614] text-[#9d9286]'
                        }`}
                      >
                        Rumble: {draftCtrl.vibration ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="mb-0.5 flex justify-between text-[10px]">
                          <span className="text-[#9d9286]">Look Sens X</span>
                          <span className="tabular-nums text-[#e08253]">{draftCtrl.lookSensX.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={3.0}
                          step={0.05}
                          value={draftCtrl.lookSensX}
                          onChange={(e) => patchCtrl({ lookSensX: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="mb-0.5 flex justify-between text-[10px]">
                          <span className="text-[#9d9286]">Look Sens Y</span>
                          <span className="tabular-nums text-[#e08253]">{draftCtrl.lookSensY.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={3.0}
                          step={0.05}
                          value={draftCtrl.lookSensY}
                          onChange={(e) => patchCtrl({ lookSensY: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-0.5 flex justify-between text-[10px]">
                        <span className="text-[#9d9286]">ADS Sensitivity Multiplier</span>
                        <span className="tabular-nums text-[#e08253]">{Math.round(draftCtrl.adsSensMult * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={1.0}
                        step={0.02}
                        value={draftCtrl.adsSensMult}
                        onChange={(e) => patchCtrl({ adsSensMult: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => patchCtrl({ sprintMode: draftCtrl.sprintMode === 'toggle' ? 'hold' : 'toggle' })}
                        className="scarred-bevel-btn py-1.5 text-[10px] font-bold uppercase text-[#dfd5c6] cursor-pointer"
                      >
                        Sprint: {draftCtrl.sprintMode}
                      </button>
                      <button
                        type="button"
                        onClick={() => patchCtrl({ leanMode: draftCtrl.leanMode === 'toggle' ? 'hold' : 'toggle' })}
                        className="scarred-bevel-btn py-1.5 text-[10px] font-bold uppercase text-[#dfd5c6] cursor-pointer"
                      >
                        Lean (LT+L3/R3): {draftCtrl.leanMode}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Full XInput Button Map */}
              <section>
                <h3 className="mb-2 border-b border-[#3a3029] pb-1 font-display text-sm font-bold uppercase tracking-[0.18em] text-[#e08253]">
                  Mapped Controller Buttons (XInput Standard)
                </h3>
                <div className="overflow-x-auto border border-[#3a3029]">
                  <table className="w-full border-collapse font-mono text-[11px]">
                    <thead>
                      <tr className="border-b border-[#3a3029] bg-[#1a1614] text-left text-[10px] uppercase tracking-wider text-[#9d9286]">
                        <th className="px-3 py-2 font-semibold">Button / Axis</th>
                        <th className="px-3 py-2 font-semibold">Gameplay Action</th>
                        <th className="px-3 py-2 font-semibold">Menu Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {XINPUT_BINDING_MAP.map((row) => (
                        <tr key={row.control} className="border-b border-[#2a231e] bg-[#14110f] last:border-b-0">
                          <td className="whitespace-nowrap px-3 py-1.5 font-bold text-[#e08253]">{row.control}</td>
                          <td className="px-3 py-1.5 text-[#ebe2d3]">{row.gameplay}</td>
                          <td className="px-3 py-1.5 text-[#9d9286]">{row.menu}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3d332c] bg-[#120f0d] px-5 py-3">
          <button
            type="button"
            onClick={handleReset}
            className="scarred-bevel-btn flex items-center gap-1.5 px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#d6cbbd] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Defaults
          </button>

          <div className="flex items-center gap-2.5">
            {savedToast && (
              <span className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-[#9ec98d]">
                <Check className="h-3.5 w-3.5" />
                Applied
              </span>
            )}
            <button
              type="button"
              onClick={handleApply}
              className={`scarred-primary-btn flex items-center gap-1.5 px-5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] cursor-pointer ${
                isDirty ? '' : 'opacity-90'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              Apply Controls
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
