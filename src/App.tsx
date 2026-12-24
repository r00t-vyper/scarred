import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BlockPickerModal, prewarmCreativeCatalogIsoIcons } from './components/BlockPickerModal';
import { CreativeAdminModal } from './components/CreativeAdminModal';
import { EquipmentModal } from './components/EquipmentModal';
import { LoadingOverlay } from './components/LoadingOverlay';
import { LootContainerModal } from './components/LootContainerModal';
import { PerfOverlay } from './components/PerfOverlay';
import { PlayingHud } from './components/PlayingHud';
import { BuildRadialWheel } from './components/BuildRadialWheel';
import { BuildWandMode } from './sim/worldRules';
import { FieldPdaModal } from './components/FieldPdaModal';
import { ScopeOverlay } from './components/ScopeOverlay';
import { DeathModal, NpcDialogueModal, PauseModal } from './components/StatusModals';
import { StartDeploymentConfig, TitleScreen, type MultiplayerConnectRequest } from './components/TitleScreen';
import { WeaponCustomizerModal } from './components/WeaponCustomizerModal';
import { CookingModal } from './components/CookingModal';
import { VirtualKeyboardModal } from './components/VirtualKeyboardModal';
import { sharedControllerInput } from './engine/controllerInput';
import { getElectronBridge } from './engine/electronBridge';
import { HighlineGameEngine } from './engine/gameEngine';
import type { MpConnectionStatus } from './engine/mpClient';
import type { ScarredP2pHost } from './engine/p2pBridge';
import { useControllerMenuNav } from './engine/useControllerMenuNav';
import { SavedCharacterProfile, SavedWorldSlot } from './sim/saves';
import {
  getColorLutOption,
  GameSettings,
  HudSnapshot,
  LoadingProgress,
  PerfStats,
  RuntimeGraphicsInfo,
  DEFAULT_GAME_SETTINGS,
} from './sim/uiTypes';

type OverlayKind = 'none' | 'map' | 'notepad' | 'pda' | 'drawer' | 'blocks' | 'admin';

const TITLE_UI_PRELOAD_URLS = [
  './assets/scarred-logo.png',
  '/assets/ui/tex-rust.png',
  '/assets/ui/tex-iron.png',
  '/assets/ui/tex-diamond-tread.png',
  '/assets/ui/tex-woven-mesh.png',
  '/assets/ui/tex-corrugated-rust.png',
  '/assets/ui/tex-brushed-steel.png',
  '/assets/ui/hud-bar-fill-rust.png',
  '/assets/ui/hud-bar-fill-hp.png',
  '/assets/ui/hud-bar-fill-stm.png',
  '/assets/ui/hud-bar-fill-h2o.png',
  '/assets/ui/hud-bar-fill-kcal.png',
  '/assets/ui/hud-bar-fill-rad.png',
] as const;

const MIN_TITLE_LOAD_MS = 1800;

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HighlineGameEngine | null>(null);
  const appMountTimeRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : Date.now());
  const isAutostart = useMemo(() => new URLSearchParams(window.location.search).get('autostart') === '1', []);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_GAME_SETTINGS);
  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeGraphicsInfo | null>(null);
  const [activeOverlay, setActiveOverlay] = useState<OverlayKind>('none');
  const [adminReturnOverlay, setAdminReturnOverlay] = useState<'blocks' | 'pause'>('blocks');
  const [savedCharacters, setSavedCharacters] = useState<SavedCharacterProfile[]>([]);
  const [savedWorlds, setSavedWorlds] = useState<SavedWorldSlot[]>([]);
  const [muted, setMuted] = useState(false);
  const [loading, setLoading] = useState<LoadingProgress>({
    stage: 'Engine & shaders',
    detail: 'Initializing SCARRED systems...',
    progress: 5,
    done: false,
  });
  const [titleAssetsDecoded, setTitleAssetsDecoded] = useState<boolean>(isAutostart);
  const [titleAssetsReady, setTitleAssetsReady] = useState<boolean>(isAutostart);
  const [titleLoadPct, setTitleLoadPct] = useState<number>(isAutostart ? 100 : 12);
  const [titleLoadDetail, setTitleLoadDetail] = useState<string>('Preloading textured UI, buttons & fonts...');
  const [perfStats, setPerfStats] = useState<PerfStats | null>(null);
  const [mpStatus, setMpStatus] = useState<MpConnectionStatus>('idle');
  const [mpStatusDetail, setMpStatusDetail] = useState('');
  const [mpJoinAddress, setMpJoinAddress] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [envPreviewProgress, setEnvPreviewProgress] = useState<{ pct: number; label: string } | null>(null);
  const envPreviewTimerRef = useRef<number>(0);
  useEffect(() => {
    return () => {
      if (envPreviewTimerRef.current) {
        window.clearTimeout(envPreviewTimerRef.current);
        envPreviewTimerRef.current = 0;
      }
    };
  }, []);
  const handlePreviewEnvironmentChange = useCallback(
    (biome: import('./sim/worldGen').BiomeId, weatherPreset: import('./sim/worldGen').WeatherPreset) => {
      const engine = engineRef.current;
      if (!engine) return;
      void engine.previewTitleEnvironment(biome, weatherPreset, (pct, label) => {
        if (envPreviewTimerRef.current) {
          window.clearTimeout(envPreviewTimerRef.current);
          envPreviewTimerRef.current = 0;
        }
        if (pct >= 100) {
          setEnvPreviewProgress({ pct: 100, label: label || 'Environment ready' });
          envPreviewTimerRef.current = window.setTimeout(() => {
            envPreviewTimerRef.current = 0;
            setEnvPreviewProgress((cur) => (cur && cur.pct >= 100 ? null : cur));
          }, 180);
        } else {
          setEnvPreviewProgress({ pct, label });
        }
      });
    },
    [],
  );
  const [vkState, setVkState] = useState<{
    open: boolean;
    title: string;
    initialValue: string;
    maxLength: number;
    placeholder?: string;
    onSubmit: ((val: string) => void) | null;
  }>({ open: false, title: 'Virtual Keyboard', initialValue: '', maxLength: 120, onSubmit: null });
  const [buildRadial, setBuildRadial] = useState<{ open: boolean; mode: BuildWandMode; hoverIndex: number; wallScale: number }>({
    open: false,
    mode: 'single',
    hoverIndex: 0,
    wallScale: 3,
  });

  const refreshSaveLists = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setSavedCharacters(engine.getSavedCharacters());
    setSavedWorlds(engine.getSavedWorlds());
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new HighlineGameEngine(
      mount,
      (snap) => {
        setHud(snap);
      },
      (action) => {
        if (action === 'close_modals') {
          setActiveOverlay('none');
          return;
        }
        const mapKind: Record<
          'toggle_map' | 'toggle_notepad' | 'toggle_pda' | 'toggle_drawer' | 'toggle_blocks',
          Exclude<OverlayKind, 'none'>
        > = {
          toggle_map: 'map',
          toggle_notepad: 'notepad',
          toggle_pda: 'pda',
          toggle_drawer: 'drawer',
          toggle_blocks: 'blocks',
        };
        const target = mapKind[action];
        setActiveOverlay((prev) => {
          let next: OverlayKind;
          if (target === 'pda' && (prev === 'pda' || prev === 'map' || prev === 'notepad')) {
            next = 'none';
          } else {
            next = prev === target ? 'none' : target;
          }
          engineRef.current?.setExternalModalOpen(next !== 'none');
          return next;
        });
      },
      autostart,
      (p) => setLoading(p),
      (s) => setPerfStats(s.fps < 0 ? null : s),
    );

    engineRef.current = engine;
    engine.setRuntimeInfoCallback((info) => setRuntimeInfo(info));
    engine.setBuildRadialListener((state) => setBuildRadial(state));
    setSettings(engine.getSettings());
    setRuntimeInfo(engine.getRuntimeGraphicsInfo());
    setSavedCharacters(engine.getSavedCharacters());
    setSavedWorlds(engine.getSavedWorlds());
    setMuted(engine.isMuted());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Preload & decode all title-screen textured UI assets and web fonts before revealing TitleScreen
  useEffect(() => {
    if (isAutostart) return;
    let cancelled = false;
    let completed = 0;
    const total = TITLE_UI_PRELOAD_URLS.length;

    const loadImage = (url: string) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          completed += 1;
          if (!cancelled) {
            const frac = completed / Math.max(1, total);
            setTitleLoadPct((prev) => Math.max(prev, Math.round(18 + frac * 68)));
            setTitleLoadDetail(
              completed >= total
                ? 'Finalizing title buttons & interface textures...'
                : `Loading textured UI (${completed}/${total})...`,
            );
          }
          resolve();
        };
        img.onload = () => {
          if (typeof img.decode === 'function') {
            img.decode().catch(() => undefined).finally(finish);
          } else {
            finish();
          }
        };
        img.onerror = finish;
        img.src = url;
      });

    const fontsPromise =
      typeof document !== 'undefined' && document.fonts && document.fonts.ready
        ? document.fonts.ready.catch(() => undefined)
        : Promise.resolve();

    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) {
        setTitleLoadPct((prev) => Math.max(prev, 94));
        setTitleAssetsDecoded(true);
      }
    }, 4500);

    Promise.all([
      ...TITLE_UI_PRELOAD_URLS.map(loadImage),
      fontsPromise,
    ]).finally(() => {
      window.clearTimeout(safetyTimer);
      if (!cancelled) {
        setTitleLoadPct((prev) => Math.max(prev, 94));
        setTitleLoadDetail('Rendering title screen buttons & frames...');
        setTitleAssetsDecoded(true);
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
    };
  }, [isAutostart]);

  // Keep the start loading screen active until assets, fonts, mounted button images, minimum settle time, and paint frames finish
  useEffect(() => {
    if (isAutostart || titleAssetsReady) return;
    if (!titleAssetsDecoded || !loading.done) return;
    if (hud && hud.mode !== 'title') {
      setTitleAssetsReady(true);
      return;
    }

    let cancelled = false;
    let settleTimer = 0;
    let imgPollTimer = 0;
    let raf1 = 0;
    let raf2 = 0;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const elapsed = now - appMountTimeRef.current;
    const waitMs = Math.max(250, MIN_TITLE_LOAD_MS - elapsed);

    const revealAfterPaint = () => {
      if (cancelled) return;
      const gate = document.querySelector('[data-title-screen-gate]');
      const imgs = gate ? Array.from(gate.querySelectorAll('img')) : [];
      const pendingImg = imgs.some((img) => !img.complete);
      if (pendingImg && (typeof performance !== 'undefined' ? performance.now() : Date.now()) - appMountTimeRef.current < 4800) {
        imgPollTimer = window.setTimeout(revealAfterPaint, 80);
        return;
      }
      setTitleLoadPct(98);
      setTitleLoadDetail('Ready');
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          if (!cancelled) {
            setTitleLoadPct(100);
            setTitleAssetsReady(true);
          }
        });
      });
    };

    settleTimer = window.setTimeout(revealAfterPaint, waitMs);

    return () => {
      cancelled = true;
      if (settleTimer) window.clearTimeout(settleTimer);
      if (imgPollTimer) window.clearTimeout(imgPollTimer);
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [isAutostart, titleAssetsReady, titleAssetsDecoded, loading.done, hud?.mode]);

  // Keep engine's externalModalOpen synced whenever overlay, chat, or virtual keyboard changes
  useEffect(() => {
    engineRef.current?.setExternalModalOpen(activeOverlay !== 'none' || chatOpen || vkState.open);
    engineRef.current?.setMapModalOpen(activeOverlay === 'map');
  }, [activeOverlay, chatOpen, vkState.open]);

  // Register controller gameplay modal toggles (Y=Inventory, DPad Left=Craft, DPad Right/Back=Map, Start=Pause)
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setUiToggleCallbacks({
      toggleInventory: () => setActiveOverlay((prev) => (prev === 'drawer' ? 'none' : 'drawer')),
      toggleCraft: () => setActiveOverlay((prev) => (prev === 'drawer' ? 'none' : 'drawer')),
      toggleMap: () => setActiveOverlay((prev) => (prev === 'map' ? 'none' : 'map')),
      toggleChat: () => setChatOpen((prev) => !prev),
      togglePause: () => engineRef.current?.pauseGame(),
    });
  }, []);

  const isPlayingMode = hud?.mode === 'playing';
  const hasLootPromptOpen = Boolean(hud?.openLootTarget);
  const hasNpcDialogueOpen = Boolean(hud?.activeNpcDialogue);
  const hasWeaponCustomizerOpen = Boolean(hud?.weaponCustomizerOpen);
  const hasCookingStationOpen = Boolean(hud?.activeCookingStationKey);
  const isMpConnected = Boolean(hud?.mpConnected);

  // Global [T] hotkey to open left-side chat box during active gameplay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyT' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (!isPlayingMode) return;
      if (
        activeOverlay !== 'none' ||
        hasLootPromptOpen ||
        hasNpcDialogueOpen ||
        hasWeaponCustomizerOpen ||
        hasCookingStationOpen ||
        chatOpen ||
        vkState.open
      ) return;
      e.preventDefault();
      if (sharedControllerInput.getActiveMode() === 'controller') {
        setVkState({
          open: true,
          title: isMpConnected ? 'Multiplayer Chat' : 'Survivor Log Chat',
          initialValue: '',
          maxLength: 180,
          placeholder: 'Type message…',
          onSubmit: (val) => {
            if (val.trim()) engineRef.current?.sendChatMessage(val);
            setChatOpen(false);
            setChatDraft('');
            engineRef.current?.resumeFromModal();
          },
        });
      } else {
        setChatOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isPlayingMode,
    isMpConnected,
    hasLootPromptOpen,
    hasNpcDialogueOpen,
    hasWeaponCustomizerOpen,
    hasCookingStationOpen,
    activeOverlay,
    chatOpen,
    vkState.open,
  ]);

  // Mirror game state onto document.body.dataset.state for shell consistency & testability
  useEffect(() => {
    const mode = hud?.mode ?? 'title';
    document.body.dataset.state = mode === 'dead' ? 'gameover' : mode;
    if (mode === 'dead') {
      setActiveOverlay('none');
      setChatOpen(false);
      setChatDraft('');
      setVkState((prev) => (prev.open ? { ...prev, open: false, onSubmit: null } : prev));
      setBuildRadial((prev) => (prev.open ? { ...prev, open: false } : prev));
    }
  }, [hud?.mode]);

  const toggleOverlay = useCallback((target: Exclude<OverlayKind, 'none'>) => {
    setActiveOverlay((prev) => (prev === target ? 'none' : target));
  }, []);

  const closeOverlayAndResume = useCallback(() => {
    setActiveOverlay('none');
    setChatOpen(false);
    engineRef.current?.resumeFromModal();
  }, []);

  const handleOpenChat = useCallback(() => {
    if (sharedControllerInput.getActiveMode() === 'controller') {
      setVkState({
        open: true,
        title: hud?.mpConnected ? 'Multiplayer Chat' : 'Survivor Log Chat',
        initialValue: chatDraft,
        maxLength: 180,
        placeholder: 'Type message…',
        onSubmit: (val) => {
          if (val.trim()) engineRef.current?.sendChatMessage(val);
          setChatOpen(false);
          setChatDraft('');
          engineRef.current?.resumeFromModal();
        },
      });
    } else {
      setChatOpen(true);
    }
  }, [chatDraft, hud?.mpConnected]);

  const handleCloseChat = useCallback(() => {
    setChatOpen(false);
    setChatDraft('');
    engineRef.current?.resumeFromModal();
  }, []);

  const handleSubmitChat = useCallback(() => {
    const trimmed = chatDraft.trim();
    if (trimmed) engineRef.current?.sendChatMessage(trimmed);
    setChatDraft('');
    setChatOpen(false);
    engineRef.current?.resumeFromModal();
  }, [chatDraft]);

  const openVirtualKeyboardForElement = useCallback((el: HTMLInputElement | HTMLTextAreaElement) => {
    const labelText =
      el.getAttribute('aria-label') ||
      el.placeholder ||
      el.name ||
      'Text Entry';
    const maxLen = el.maxLength > 0 ? el.maxLength : 120;
    setVkState({
      open: true,
      title: labelText,
      initialValue: el.value,
      maxLength: maxLen,
      placeholder: el.placeholder || 'Type here…',
      onSubmit: (val) => {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.focus();
      },
    });
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.updateSettings(patch);
    setSettings(engine.getSettings());
    setRuntimeInfo(engine.getRuntimeGraphicsInfo());
  }, []);

  const handleRelaunchForGraphics = useCallback(() => {
    engineRef.current?.relaunchForGraphicsBackend();
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    engineRef.current?.toggleFullscreen();
  }, []);

  const handleDeleteCharacter = useCallback((id: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    setSavedCharacters(engine.deleteSavedCharacter(id));
  }, []);

  const handleDeleteWorld = useCallback((id: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    setSavedWorlds(engine.deleteSavedWorld(id));
  }, []);

  const handleStartGame = useCallback((config: StartDeploymentConfig) => {
    setActiveOverlay('none');
    engineRef.current?.startFromDeployment(config);
  }, []);

  const handleSaveCharacter = useCallback(() => {
    engineRef.current?.saveCurrentCharacter();
    refreshSaveLists();
  }, [refreshSaveLists]);

  const handleBuildUndo = useCallback(() => {
    engineRef.current?.undoBuildEdit();
  }, []);

  const handleBuildRedo = useCallback(() => {
    engineRef.current?.redoBuildEdit();
  }, []);

  const handleSaveWorld = useCallback(() => {
    engineRef.current?.saveCurrentWorld();
    refreshSaveLists();
  }, [refreshSaveLists]);

  const p2pHostRef = useRef<ScarredP2pHost | null>(null);

  const stopHostedRoom = useCallback(() => {
    const activeHost = p2pHostRef.current;
    p2pHostRef.current = null;
    if (activeHost) {
      try { activeHost.stop(); } catch { /* ignore */ }
    }
    try { void getElectronBridge()?.stopHostServer?.(); } catch { /* ignore */ }
  }, []);

  const handleRegisterP2pHost = useCallback((host: ScarredP2pHost | null) => {
    if (p2pHostRef.current && p2pHostRef.current !== host) {
      try { p2pHostRef.current.stop(); } catch { /* ignore */ }
    }
    p2pHostRef.current = host;
  }, []);

  useEffect(() => {
    return () => {
      stopHostedRoom();
    };
  }, [stopHostedRoom]);

  const handleReturnToTitle = useCallback(() => {
    setActiveOverlay('none');
    setMpStatus('idle');
    setMpStatusDetail('');
    stopHostedRoom();
    engineRef.current?.returnToTitle();
    refreshSaveLists();
  }, [refreshSaveLists, stopHostedRoom]);

  const handleConnectMultiplayer = useCallback((req: MultiplayerConnectRequest) => {
    const engine = engineRef.current;
    if (!engine) return;
    setMpJoinAddress(req.joinLabel || req.address);
    engine.connectMultiplayer({
      address: req.address,
      password: req.password,
      playerName: req.playerName,
      outfitHex: req.outfitHex,
      playMode: req.playMode,
      joinLabel: req.joinLabel,
      onStatus: (status, detail) => {
        setMpStatus(status);
        setMpStatusDetail(detail ?? '');
        if (status === 'connected') {
          setActiveOverlay('none');
        }
      },
    });
  }, []);

  const handleCancelMultiplayer = useCallback(() => {
    stopHostedRoom();
    engineRef.current?.disconnectMultiplayer(false);
    setMpStatus('idle');
    setMpStatusDetail('');
  }, [stopHostedRoom]);

  const handleToggleMute = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.toggleMute();
    setMuted(engine.isMuted());
  }, []);

  const handleToggleMap = useCallback(() => toggleOverlay('map'), [toggleOverlay]);
  const handleToggleNotepad = useCallback(() => toggleOverlay('notepad'), [toggleOverlay]);
  const handleTogglePda = useCallback(() => toggleOverlay('pda'), [toggleOverlay]);
  const handleToggleDrawer = useCallback(() => toggleOverlay('drawer'), [toggleOverlay]);
  const handleToggleBlockPicker = useCallback(() => toggleOverlay('blocks'), [toggleOverlay]);
  const handleCycleCameraMode = useCallback(() => {
    engineRef.current?.cycleCameraMode();
  }, []);

  const handleToggleLight = useCallback(() => {
    engineRef.current?.toggleLight();
  }, []);
  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);
  const handleSelectHotbarIndex = useCallback((idx: number) => {
    engineRef.current?.selectHotbarIndex(idx);
  }, []);
  const handleSetWaypoint = useCallback((x: number, z: number, label: string) => {
    engineRef.current?.setWaypoint(x, z, label);
  }, []);
  const handleClearWaypoint = useCallback(() => {
    engineRef.current?.clearWaypoint();
  }, []);
  const handleFastTravel = useCallback((poiId: string) => {
    setActiveOverlay('none');
    engineRef.current?.fastTravelToPoi(poiId);
  }, []);

  const wytexArchive = engineRef.current?.getWytexArchive() ?? null;
  const tilePreviews = useMemo(() => engineRef.current?.getTilePreviews() ?? [], [hud?.mode]);
  useEffect(() => {
    if (tilePreviews.length === 0) return;
    const t = window.setTimeout(() => {
      prewarmCreativeCatalogIsoIcons(tilePreviews);
    }, 60);
    return () => window.clearTimeout(t);
  }, [tilePreviews]);
  const inspectedNote = hud?.mode === 'playing' ? engineRef.current?.getInspectedNote() ?? null : null;

  const hasLootModal = Boolean(hud?.openLootTarget);
  const hasDialogueModal = Boolean(hud?.activeNpcDialogue);
  const hasCustomizerModal = Boolean(hud?.weaponCustomizerOpen);
  const hasCookingModal = Boolean(hud?.activeCookingStationKey);
  const anySubModalOpen =
    activeOverlay !== 'none' ||
    hasLootModal ||
    hasDialogueModal ||
    hasCustomizerModal ||
    hasCookingModal ||
    inspectedNote !== null;

  const menuNavActive =
    !hud ||
    hud.mode === 'title' ||
    hud.mode === 'paused' ||
    Boolean(hud.mpPauseOpen) ||
    hud.mode === 'dead' ||
    anySubModalOpen ||
    chatOpen;

  useControllerMenuNav({
    enabled: menuNavActive,
    virtualKeyboardOpen: vkState.open,
    onClose: () => {
      if (chatOpen) {
        handleCloseChat();
      } else if (activeOverlay === 'admin') {
        setActiveOverlay(adminReturnOverlay === 'pause' ? 'none' : 'blocks');
      } else if (anySubModalOpen) {
        if (hasCustomizerModal) engineRef.current?.toggleWeaponCustomizer(false);
        if (hasCookingModal) engineRef.current?.closeCookingStation();
        closeOverlayAndResume();
      } else if (hud?.mode === 'paused' || hud?.mpPauseOpen) {
        engineRef.current?.resumeFromModal();
      }
    },
    onOpenVirtualKeyboardForInput: openVirtualKeyboardForElement,
  });

  const activeLut = useMemo(() => getColorLutOption(settings.colorLut), [settings.colorLut]);
  const displayFilter = useMemo(() => {
    const b = settings.brightness ?? 1;
    const c = settings.contrast ?? 1;
    const s = settings.saturation ?? 1;
    if (Math.abs(b - 1) < 0.005 && Math.abs(c - 1) < 0.005 && Math.abs(s - 1) < 0.005) {
      return undefined;
    }
    return `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)})`;
  }, [settings.brightness, settings.contrast, settings.saturation]);
  const handleVkSubmit = useCallback((val: string) => {
    setVkState((prev) => {
      const cb = prev.onSubmit;
      if (cb) queueMicrotask(() => cb(val));
      return { ...prev, open: false, onSubmit: null };
    });
  }, []);
  const handleVkCancel = useCallback(() => {
    setVkState((prev) => ({ ...prev, open: false, onSubmit: null }));
  }, []);

  return (
    <main
      data-low-fx={settings.graphicsPreset === 'low' ? 'true' : 'false'}
      data-color-lut={activeLut.id}
      className="relative h-screen w-screen overflow-hidden bg-[#0c1014] select-none"
    >
      {/* Three.js First-Person / Orbital Canvas (only applies CSS filter when user adjusts B/C/S) */}
      <div
        ref={canvasMountRef}
        data-testid="scarred-canvas-mount"
        className="fixed inset-0 h-full w-full"
        style={displayFilter ? { filter: displayFilter } : undefined}
      />

      {/* Subtle LUT Atmospheric Color Wash (strictly below HUD/modals so UI stays crisp) */}
      {activeLut.id !== 'default' && activeLut.tintOpacity > 0 && (
        <div
          aria-hidden="true"
          data-testid="color-lut-wash"
          className="pointer-events-none fixed inset-0 z-[2]"
          style={{
            backgroundColor: activeLut.tintColor,
            opacity: activeLut.tintOpacity,
            mixBlendMode: activeLut.tintBlend,
          }}
        />
      )}

      {/* Peripheral DOF / Psilocybin / Joint edge softness ring (never uses backdrop-blur over WebGL) */}
      {hud?.mode === 'playing' && (hud.psilocybinActive || hud.jointActive || (settings.normalDofEnabled && hud.isAiming)) && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            background: hud.psilocybinActive || hud.jointActive
              ? 'radial-gradient(circle at 50% 50%, rgba(168,85,247,0.03) 44%, rgba(36,12,56,0.34) 100%)'
              : 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 58%, rgba(6,9,12,0.32) 100%)',
          }}
        />
      )}

      {/* Terraria-Style Centered Title Menu (stays invisible until textured UI & buttons are fully loaded) */}
      {hud && hud.mode === 'title' && (
        <div
          data-title-screen-gate
          className={titleAssetsReady || isAutostart ? 'contents' : 'invisible pointer-events-none select-none'}
        >
          <TitleScreen
            settings={settings}
            savedCharacters={savedCharacters}
            savedWorlds={savedWorlds}
            mpStatus={mpStatus}
            mpStatusDetail={mpStatusDetail}
            mpJoinAddress={mpJoinAddress}
            onUpdateSettings={handleUpdateSettings}
            onToggleFullscreen={handleToggleFullscreen}
            onRelaunch={handleRelaunchForGraphics}
            runtimeInfo={runtimeInfo}
            onDeleteCharacter={handleDeleteCharacter}
            onDeleteWorld={handleDeleteWorld}
            onStartGame={handleStartGame}
            onConnectMultiplayer={handleConnectMultiplayer}
            onCancelMultiplayer={handleCancelMultiplayer}
            onRegisterP2pHost={handleRegisterP2pHost}
            onPreviewEnvironmentChange={handlePreviewEnvironmentChange}
            envPreviewProgress={envPreviewProgress}
          />
        </div>
      )}

      {/* Optical Scopes (Red Dot / Holo / 2x Prism / 4x ACOG / 8x Sniper / NV Ranger) */}
      {hud && hud.mode === 'playing' && !anySubModalOpen && (
        <ScopeOverlay
          scopeType={hud.scopeType}
          scopeVisual={hud.scopeVisual}
          isAiming={hud.isAiming}
          swayFactor={hud.swayFactor ?? hud.accuracyBloomPx / 10}
          swayOffsetX={hud.scopeSwayX}
          swayOffsetY={hud.scopeSwayY}
          rangefinderDistM={hud.hasRangefinder || hud.binocularsActive ? hud.rangefinderDistM ?? null : null}
          pipActive={Boolean(hud.pipScopeActive)}
          binocularsActive={Boolean(hud.binocularsActive)}
          binocularsZoom={hud.binocularsZoom ?? 4}
          scopeRenderMode={settings.scopeRenderMode ?? 'pip'}
          nvgOn={Boolean(hud.nvgOn)}
          ambientLux={hud.ambientLux ?? 0.5}
        />
      )}

      {/* Clean In-Game HUD */}
      {hud && hud.mode === 'playing' && !anySubModalOpen && (
        <PlayingHud
          hud={hud}
          settings={settings}
          muted={muted}
          tilePreviews={tilePreviews}
          onToggleMap={handleToggleMap}
          onToggleNotepad={handleToggleNotepad}
          onTogglePda={handleTogglePda}
          onToggleDrawer={handleToggleDrawer}
          onToggleBlockPicker={handleToggleBlockPicker}
          onToggleLight={handleToggleLight}
          onCycleCameraMode={handleCycleCameraMode}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onSelectHotbarIndex={handleSelectHotbarIndex}
          chatOpen={chatOpen}
          chatDraft={chatDraft}
          onOpenChat={handleOpenChat}
          onCloseChat={handleCloseChat}
          onChatDraftChange={setChatDraft}
          onSubmitChat={handleSubmitChat}
        />
      )}

      {/* Alt Radial Building Tools Wheel (Better Builder's Wands style) */}
      {hud && hud.mode === 'playing' && !anySubModalOpen && (
        <BuildRadialWheel
          open={buildRadial.open}
          activeMode={buildRadial.mode}
          hoverIndex={buildRadial.hoverIndex}
          wallScale={buildRadial.wallScale}
          undoCount={hud.buildUndoCount ?? 0}
          redoCount={hud.buildRedoCount ?? 0}
          onUndo={handleBuildUndo}
          onRedo={handleBuildRedo}
        />
      )}

      {/* EFT Split-Grid Drag & Drop Container / Corpse Looting */}
      {hud && hud.mode === 'playing' && hud.openLootTarget && (
        <LootContainerModal
          openTarget={hud.openLootTarget}
          playerSlots={hud.inventorySlots}
          playerCapacity={hud.inventoryCapacity}
          backpackTier={hud.equipables.backpackTier}
          tilePreviews={tilePreviews}
          onDragTransfer={(fromSide, fromIdx, toSide, toIdx) =>
            engineRef.current?.dragTransferLoot(fromSide, fromIdx, toSide, toIdx)
          }
          onQuickTransfer={(fromSide, idx) =>
            engineRef.current?.quickTransferLoot(fromSide, idx)
          }
          onUsePlayerSlot={(idx) => engineRef.current?.useInventorySlot(idx)}
          onDropPlayerSlot={(idx) => engineRef.current?.dropInventorySlot(idx)}
          onTakeAll={() => engineRef.current?.takeAllLoot()}
          onClose={closeOverlayAndResume}
        />
      )}

      {/* FIELD PDA v4.2 — Sector Map [M], Journal [J], & PDA [P] */}
      {hud && hud.mode === 'playing' && (activeOverlay === 'notepad' || activeOverlay === 'map' || activeOverlay === 'pda') && (
        <FieldPdaModal
          hud={hud}
          initialTab={activeOverlay === 'map' ? 'map' : activeOverlay === 'pda' ? 'status' : 'journal'}
          onSetWaypoint={handleSetWaypoint}
          onClearWaypoint={handleClearWaypoint}
          onFastTravel={handleFastTravel}
          onCreateCustomTeam={(t) => engineRef.current?.createCustomTeam(t)}
          onJoinCustomTeam={(id) => engineRef.current?.joinCustomTeam(id)}
          onUpdateCustomTeam={(t) => engineRef.current?.updateCustomTeam(t)}
          onClose={closeOverlayAndResume}
        />
      )}

      {/* Equipment & Field Kit Modal: 3D Preview / 12 Gear Slots / Backpack / Skills / Craft / Vitals [Tab] / [I] */}
      {hud && hud.mode === 'playing' && activeOverlay === 'drawer' && (
        <EquipmentModal
          hud={hud}
          wytexArchive={wytexArchive}
          tilePreviews={tilePreviews}
          initialTab={hud.preferredDrawerTab}
          onCraft={(recipeId) => engineRef.current?.craftRecipeById(recipeId)}
          onUseInventorySlot={(idx) => engineRef.current?.useInventorySlot(idx)}
          onDropInventorySlot={(idx) => engineRef.current?.dropInventorySlot(idx)}
          onEquipGear={(idx, targetSlot) => engineRef.current?.equipInventoryGearSlot(idx, targetSlot)}
          onUnequipGear={(paneSlot, targetInvIdx) =>
            engineRef.current?.unequipGearPaneSlot(paneSlot, targetInvIdx)
          }
          onMoveInventorySlot={(fromIdx, toIdx) => engineRef.current?.moveInventorySlot(fromIdx, toIdx)}
          onSelectOutfitHex={(hex) => engineRef.current?.setPlayerOutfitHex(hex)}
          onSelectTeam={(team) => engineRef.current?.setPlayerTeam(team)}
          onSelectHotbarIndex={(idx) => engineRef.current?.selectHotbarIndex(idx)}
          onOpenMoreItems={() => setActiveOverlay('blocks')}
          onCreateCustomTeam={(t) => engineRef.current?.createCustomTeam(t)}
          onJoinCustomTeam={(id) => engineRef.current?.joinCustomTeam(id)}
          onUpdateCustomTeam={(t) => engineRef.current?.updateCustomTeam(t)}
          onSaveCharacter={handleSaveCharacter}
          onSaveWorld={handleSaveWorld}
          onClose={closeOverlayAndResume}
        />
      )}

      {/* Minecraft-Style Creative Item Browser & Block Palette [B] */}
      {hud && hud.mode === 'playing' && activeOverlay === 'blocks' && (
        <BlockPickerModal
          hud={hud}
          wytexArchive={wytexArchive}
          tilePreviews={tilePreviews}
          selectedBlockId={hud.selectedBlockId}
          onSelectBlock={(bId) => {
            engineRef.current?.selectBuildBlock(bId);
            closeOverlayAndResume();
          }}
          onGrantCatalogItem={(id) => engineRef.current?.grantCatalogItem(id)}
          onGrantExpansionItem={(id, qty) => engineRef.current?.grantExpansionItem(id, qty)}
          onGrantDirectItem={(payload) => engineRef.current?.grantCreativeDirectItem(payload)}
          onSpawnModel={(group, kind, label) => engineRef.current?.spawnCreativeModel(group, kind, label)}
          onUseInventorySlot={(idx) => engineRef.current?.useInventorySlot(idx)}
          onRemoveInventorySlot={(idx) => engineRef.current?.removeInventorySlot(idx)}
          onRemoveHotbarItem={(idx) => engineRef.current?.removeHotbarItem(idx)}
          onOpenAdmin={() => {
            setAdminReturnOverlay('blocks');
            setActiveOverlay('admin');
          }}
          onMenuClick={(variant) => engineRef.current?.playUiMenuClick(variant)}
          onClose={closeOverlayAndResume}
        />
      )}

      {/* Owner / Host & Creative Admin Panel (Time, Weather, Teleport, Godmode, Invisibility, World Events) */}
      {hud && (hud.mode === 'playing' || hud.mode === 'paused') && activeOverlay === 'admin' && engineRef.current && (
        <CreativeAdminModal
          timeOfDayHours={hud.timeOfDayStr ? (Number(hud.timeOfDayStr.split(':')[0]) || 12) + (Number(hud.timeOfDayStr.split(':')[1]) || 0) / 60 : 12}
          weatherPreset={hud.weatherPreset}
          mpConnected={Boolean(hud.mpConnected)}
          players={engineRef.current.getAdminPlayerRoster()}
          onSetTime={(h) => engineRef.current?.setTimeOfDay(h)}
          onSetWeather={(w) => engineRef.current?.setWeather(w)}
          onToggleGodMode={(id, nextVal) => engineRef.current?.setAdminGodMode(id, nextVal)}
          onToggleInvisible={(id, nextVal) => engineRef.current?.setAdminInvisible(id, nextVal)}
          onSetPlayMode={(id, mode) => engineRef.current?.setAdminPlayMode(id, mode)}
          onHealPlayer={(id) => engineRef.current?.healAdminPlayer(id)}
          onClearInventory={(id) => engineRef.current?.clearAdminInventory(id)}
          onTeleportToPlayer={(id) => engineRef.current?.teleportToPlayer(id)}
          onTeleportPlayerToMe={(id) => engineRef.current?.teleportPlayerToMe(id)}
          onTriggerEvent={(kind) => engineRef.current?.triggerWorldEvent(kind)}
          onClose={() => setActiveOverlay(adminReturnOverlay === 'pause' ? 'none' : 'blocks')}
        />
      )}

      {/* Townsfolk NPC Quest & Lore Dialogue */}
      {hud && hud.mode === 'playing' && hud.activeNpcDialogue && (
        <NpcDialogueModal
          dialogue={hud.activeNpcDialogue}
          onAcceptQuest={(qId) => engineRef.current?.acceptNpcQuest(qId)}
          onCompleteQuest={(qId) => engineRef.current?.completeNpcQuest(qId)}
          onBuyOffer={(offerId) => engineRef.current?.purchaseShopOffer(offerId)}
          onDoctorTreat={(trId) => engineRef.current?.applyDoctorTreatment(trId)}
          onClose={closeOverlayAndResume}
        />
      )}

      {/* Pinned Wall Note / Poster Reader */}
      {hud && hud.mode === 'playing' && inspectedNote && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#080a0d]/78 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={inspectedNote.title}
            className="w-full max-w-md border-4 border-[#5a452e] bg-[#dfd3b4] p-6 text-[#231d16] shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-[#5a452e]/30 pb-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#6b4826]">
                Pinned Wall {inspectedNote.kind}
              </span>
              <button
                type="button"
                onClick={closeOverlayAndResume}
                className="bg-[#2b231a] px-2.5 py-1 font-mono text-xs font-medium text-[#ede3cc] cursor-pointer"
              >
                Close [Esc]
              </button>
            </div>
            <h3 className="mb-2.5 font-display text-2xl font-bold tracking-wide">
              {inspectedNote.title}
            </h3>
            <p className="whitespace-pre-line font-serif text-sm leading-relaxed">
              {inspectedNote.body}
            </p>
          </div>
        </div>
      )}

      {/* On-the-Fly Weapon Customization Modal [V] */}
      {hud && hud.mode === 'playing' && hud.weaponCustomizerOpen && hud.weaponCode && (
        <WeaponCustomizerModal
          hud={hud}
          effectiveStats={engineRef.current?.getEffectiveFirearmStats(hud.weaponCode) ?? null}
          loadout={engineRef.current?.getWeaponAttachments(hud.weaponCode) ?? {}}
          onEquipAttachment={(wCode, slot, invIdx) =>
            engineRef.current?.equipWeaponAttachment(wCode, slot, invIdx)
          }
          onUnequipAttachment={(wCode, slot) =>
            engineRef.current?.unequipWeaponAttachment(wCode, slot)
          }
          onToggleWeaponLight={() => engineRef.current?.toggleWeaponLight()}
          onClose={() => engineRef.current?.toggleWeaponCustomizer(false)}
        />
      )}

      {/* DayZ × Unturned Interactive Cooking Station Modal [F] */}
      {hud && hud.mode === 'playing' && hud.activeCookingStationKey && (
        <CookingModal
          hud={hud}
          station={engineRef.current?.getCookingStation(hud.activeCookingStationKey) ?? null}
          onToggleLit={(k) => engineRef.current?.toggleCookingStationLit(k)}
          onAddFuel={(k, kind) => engineRef.current?.addFuelToCookingStation(k, kind)}
          onAddWater={(k) => engineRef.current?.addWaterToCookingStation(k)}
          onCollectWater={(k) => engineRef.current?.collectWaterFromCookingStation(k)}
          onAddItemFromBag={(k, idx) => engineRef.current?.addItemToCookingStation(k, idx)}
          onTakeSlot={(k, idx) => engineRef.current?.takeFromCookingStation(k, idx)}
          onToggleFat={(k, idx) => engineRef.current?.toggleCookingSlotFat(k, idx)}
          onToggleSalt={(k, idx) => engineRef.current?.toggleCookingSlotSalt(k, idx)}
          onJumpToCraft={() => engineRef.current?.jumpToCookingCraftTab()}
          onClose={() => engineRef.current?.closeCookingStation()}
        />
      )}

      {/* Pause Overlay [Esc] — in MP, opens as non-blocking menu so time & character keep running */}
      {hud && (hud.mode === 'paused' || hud.mpPauseOpen) && activeOverlay !== 'admin' && (
        <PauseModal
          hud={hud}
          settings={settings}
          onResume={() => engineRef.current?.resumeFromModal()}
          onUpdateSettings={handleUpdateSettings}
          onToggleFullscreen={handleToggleFullscreen}
          onRelaunch={handleRelaunchForGraphics}
          runtimeInfo={runtimeInfo}
          onSaveCharacter={handleSaveCharacter}
          onSaveWorld={handleSaveWorld}
          onReturnToTitle={handleReturnToTitle}
          onDisconnectMultiplayer={handleReturnToTitle}
          onSetCombatDifficulty={(diff) => engineRef.current?.setCombatDifficulty(diff)}
          onOpenAdmin={() => {
            setAdminReturnOverlay('pause');
            setActiveOverlay('admin');
          }}
        />
      )}

      {/* Death Screen */}
      {hud && hud.mode === 'dead' && (
        <DeathModal
          hud={hud}
          onRespawn={() => engineRef.current?.respawnAtCrash()}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

      {/* Toggleable F3 Performance Diagnostics */}
      <PerfOverlay stats={perfStats} />

      {/* On-Screen Virtual Keyboard for XInput Controller Text Entry */}
      <VirtualKeyboardModal
        open={vkState.open}
        title={vkState.title}
        initialValue={vkState.initialValue}
        maxLength={vkState.maxLength}
        placeholder={vkState.placeholder}
        onSubmit={handleVkSubmit}
        onCancel={handleVkCancel}
      />

      {/* Staged Progress Loading Screen */}
      <LoadingOverlay
        loading={
          !isAutostart && !titleAssetsReady && (!hud || hud.mode === 'title')
            ? {
                stage: loading.done ? 'Loading Title UI' : loading.stage,
                detail: loading.done ? titleLoadDetail : loading.detail,
                progress: loading.done
                  ? Math.min(98, Math.max(25, titleLoadPct))
                  : Math.min(92, loading.progress),
                done: false,
              }
            : loading
        }
        onCancel={() => engineRef.current?.cancelLoadingToTitle()}
      />
    </main>
  );
}
