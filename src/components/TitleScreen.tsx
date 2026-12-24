import React, { useEffect, useState } from 'react';
import {
  Play,
  Users,
  Settings,
  Power,
  ChevronLeft,
  Trash2,
  Maximize2,
  Volume2,
  Eye,
  Shield,
  Compass,
  CloudSun,
  User,
  Globe,
  Server,
  Copy,
  Check,
  RefreshCw,
  Wifi,
  AlertCircle,
  Lock,
  ShieldCheck,
  Dices,
} from 'lucide-react';
import { ControlsModal } from './ControlsModal';
import { SettingsPanel } from './SettingsPanel';
import {
  BIOME_LABELS,
  BiomeId,
  StartingBiomeChoice,
  StartingTimeChoice,
  StartingWeatherChoice,
  WeatherPreset,
  resolveStartingBiome,
  resolveStartingTime,
  resolveStartingWeather,
} from '../sim/worldGen';
import { SavedCharacterProfile, SavedWorldSlot } from '../sim/saves';
import { DifficultyMode, GameSettings, PlayMode, RuntimeGraphicsInfo } from '../sim/uiTypes';
import { PLAYER_OUTFIT_COLORS } from '../sim/netProtocol';
import { DEFAULT_APPEARANCE, sanitizeAppearance, type CharacterAppearance } from '../sim/appearance';
import { AppearancePicker } from './AppearancePicker';
import { generateRoomCode, isRoomCodeFormat, normalizeRoomCode } from '../sim/roomCode';
import { ScarredP2pHost } from '../engine/p2pBridge';
import { getElectronBridge } from '../engine/electronBridge';
import {
  loadMpProfile,
  pushRecentAddress,
  saveMpProfile,
  type MpConnectionStatus,
} from '../engine/mpClient';

export interface MultiplayerConnectRequest {
  address: string;
  password?: string;
  playerName: string;
  outfitHex: number;
  appearance?: CharacterAppearance;
  playMode: PlayMode;
  joinLabel?: string;
}

export interface StartDeploymentConfig {
  playMode: PlayMode;
  difficulty: DifficultyMode;
  lootDifficulty?: 'scarce' | 'balanced' | 'plentiful' | 'hardcore';
  weatherPreset: WeatherPreset;
  startingTime?: StartingTimeChoice;
  startingBiome: BiomeId;
  characterProfileId: string | null;
  worldSlotId: string | null;
  characterName: string;
  worldName: string;
  outfitHex?: number;
  appearance?: CharacterAppearance;
}

interface TitleScreenProps {
  settings: GameSettings;
  savedCharacters: SavedCharacterProfile[];
  savedWorlds: SavedWorldSlot[];
  mpStatus: MpConnectionStatus;
  mpStatusDetail: string;
  mpJoinAddress: string;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onToggleFullscreen: () => void;
  onRelaunch?: () => void;
  runtimeInfo?: RuntimeGraphicsInfo | null;
  onDeleteCharacter: (id: string) => void;
  onDeleteWorld: (id: string) => void;
  onStartGame: (config: StartDeploymentConfig) => void;
  onConnectMultiplayer: (req: MultiplayerConnectRequest) => void;
  onCancelMultiplayer: () => void;
  onRegisterP2pHost?: (host: ScarredP2pHost | null) => void;
  onPreviewEnvironmentChange?: (biome: BiomeId, weatherPreset: WeatherPreset) => void;
  envPreviewProgress?: { pct: number; label: string } | null;
}

type MenuView = 'main' | 'singleplayer' | 'multiplayer' | 'settings' | 'quit';

const WEATHER_OPTIONS: Array<{ value: StartingWeatherChoice; label: string }> = [
  { value: 'random', label: 'Random Weather' },
  { value: 'sunny', label: 'Sunny — Bright & Vibrant' },
  { value: 'clear', label: 'Clear Skies — Light Fog' },
  { value: 'fog', label: 'Timber Fog — Dense Haze' },
  { value: 'chinook', label: 'Dry Gale — High Crosswinds' },
  { value: 'squall', label: 'Rain Squall — Stormfront' },
  { value: 'blizzard', label: 'Ridge Blizzard — Whiteout Snow' },
];

const TIME_OPTIONS: Array<{ value: StartingTimeChoice; label: string }> = [
  { value: 'random', label: 'Random Time' },
  { value: 'dawn', label: 'Dawn (06:12)' },
  { value: 'morning', label: 'Morning (09:00)' },
  { value: 'noon', label: 'Noon (12:36)' },
  { value: 'afternoon', label: 'Afternoon (15:00)' },
  { value: 'dusk', label: 'Dusk (19:12)' },
  { value: 'night', label: 'Night (22:48)' },
  { value: 'full_moon', label: 'Full Moon (23:24)' },
];

const BIOME_OPTIONS: Array<{ value: StartingBiomeChoice; label: string }> = [
  { value: 'random', label: 'Random Biome' },
  { value: 'conifer_forest', label: BIOME_LABELS.conifer_forest },
  { value: 'sage_plains', label: BIOME_LABELS.sage_plains },
  { value: 'river_meadow', label: BIOME_LABELS.river_meadow },
  { value: 'red_badlands', label: BIOME_LABELS.red_badlands },
  { value: 'alpine_ridge', label: BIOME_LABELS.alpine_ridge },
  { value: 'frontier_town', label: BIOME_LABELS.frontier_town },
  { value: 'scorched_timber_burn', label: BIOME_LABELS.scorched_timber_burn },
  { value: 'alkali_salt_flats', label: BIOME_LABELS.alkali_salt_flats },
  { value: 'peat_bog_mire', label: BIOME_LABELS.peat_bog_mire },
  { value: 'alpine_talus_ridge', label: BIOME_LABELS.alpine_talus_ridge },
  { value: 'ashfall_exclusion_zone', label: BIOME_LABELS.ashfall_exclusion_zone },
  { value: 'flooded_quarry_flats', label: BIOME_LABELS.flooded_quarry_flats },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  settings,
  savedCharacters,
  savedWorlds,
  mpStatus,
  mpStatusDetail,
  mpJoinAddress,
  onUpdateSettings,
  onToggleFullscreen,
  onRelaunch,
  runtimeInfo,
  onDeleteCharacter,
  onDeleteWorld,
  onStartGame,
  onConnectMultiplayer,
  onCancelMultiplayer,
  onRegisterP2pHost,
  onPreviewEnvironmentChange,
  envPreviewProgress,
}) => {
  const [view, setView] = useState<MenuView>('main');
  const [controlsOpen, setControlsOpen] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>('survival');
  const [difficulty, setDifficulty] = useState<DifficultyMode>('frontier');
  const [lootDifficulty, setLootDifficulty] = useState<'scarce' | 'balanced' | 'plentiful' | 'hardcore'>('balanced');
  const [pvpEnabled, setPvpEnabled] = useState(false);
  const [weatherPreset, setWeatherPreset] = useState<StartingWeatherChoice>('sunny');
  const [startingTime, setStartingTime] = useState<StartingTimeChoice>('afternoon');
  const [startingBiome, setStartingBiome] = useState<StartingBiomeChoice>('random');
  const [characterProfileId, setCharacterProfileId] = useState<string | null>(null);
  const [worldSlotId, setWorldSlotId] = useState<string | null>(null);
  const [characterName, setCharacterName] = useState('Survivor');
  const [worldName, setWorldName] = useState('Ashfall Sector');
  const [soloOutfitHex, setSoloOutfitHex] = useState<number>(PLAYER_OUTFIT_COLORS[0].hex);
  const [soloAppearance, setSoloAppearance] = useState<CharacterAppearance>(() =>
    sanitizeAppearance(loadMpProfile().appearance ?? DEFAULT_APPEARANCE),
  );

  const [mpProfile, setMpProfile] = useState(() => loadMpProfile());
  const [mpAddress, setMpAddress] = useState(() => {
    const prof = loadMpProfile();
    return prof.recentAddresses[0] ?? '';
  });
  const [mpJoinPassword, setMpJoinPassword] = useState('');
  const [mpHostRoomCode, setMpHostRoomCode] = useState(() => generateRoomCode(4));
  const [mpHostPassword, setMpHostPassword] = useState('');
  const [mpShowDirectLan, setMpShowDirectLan] = useState(false);
  const [mpHostPeerCount, setMpHostPeerCount] = useState(0);
  const [mpHostActiveCode, setMpHostActiveCode] = useState('');
  const [mpP2pHost] = useState(() => new ScarredP2pHost({
    onPeerCountChange: (count) => setMpHostPeerCount(count),
    onError: (msg) => setMpHostError(msg),
  }));
  const [mpHostStarting, setMpHostStarting] = useState(false);
  const [mpHostError, setMpHostError] = useState('');
  const [mpHostedJoin, setMpHostedJoin] = useState('');
  const [mpCopied, setMpCopied] = useState(false);
  const [mpTab, setMpTab] = useState<'connect' | 'host'>('host');

  // Live-render biome / weather changes on the mainscreen backdrop when customizing expedition
  React.useEffect(() => {
    if (view !== 'singleplayer' && view !== 'multiplayer') return;
    const previewBiome: BiomeId = startingBiome === 'random' ? 'conifer_forest' : startingBiome;
    const previewWeather: WeatherPreset = weatherPreset === 'random' ? 'sunny' : weatherPreset;
    onPreviewEnvironmentChange?.(previewBiome, previewWeather);
  }, [view, startingBiome, weatherPreset, onPreviewEnvironmentChange]);

  const updateMpName = (name: string) => {
    const next = { ...mpProfile, playerName: name };
    setMpProfile(next);
    saveMpProfile(next);
  };

  const updateMpOutfit = (hex: number) => {
    const next = { ...mpProfile, outfitHex: hex };
    setMpProfile(next);
    saveMpProfile(next);
  };

  const updateMpAppearance = (app: CharacterAppearance) => {
    const next = { ...mpProfile, appearance: app };
    setMpProfile(next);
    saveMpProfile(next);
    setSoloAppearance(app);
  };

  const handleCopyAddress = (text: string) => {
    if (!text) return;
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setMpCopied(true);
        window.setTimeout(() => setMpCopied(false), 1800);
      })
      .catch(() => {});
  };

  const handleConnectMp = (
    overrideAddress?: string,
    overrideJoinLabel?: string,
    overridePassword?: string,
  ) => {
    setMpHostError('');
    const rawTarget = (overrideAddress ?? mpAddress).trim();
    const target = isRoomCodeFormat(rawTarget) ? normalizeRoomCode(rawTarget) : rawTarget;
    if (!target) {
      setMpHostError('Enter a room code (e.g. key-brown-max-zero) or server address.');
      return;
    }
    const label = overrideJoinLabel || target;
    const updated = pushRecentAddress(mpProfile, label);
    setMpProfile(updated);
    if (!overrideAddress) setMpAddress(target);
    onConnectMultiplayer({
      address: target,
      password: overridePassword ?? mpJoinPassword,
      playerName: mpProfile.playerName.trim() || 'Survivor',
      outfitHex: mpProfile.outfitHex,
      appearance: sanitizeAppearance(mpProfile.appearance ?? soloAppearance),
      playMode,
      joinLabel: label,
    });
  };

  const handleStartHostServer = async () => {
    setMpHostError('');
    setMpHostStarting(true);
    const chosenCode = normalizeRoomCode(mpHostRoomCode) || generateRoomCode(4);
    const chosenPassword = mpHostPassword;
    setMpHostRoomCode(chosenCode);

    try {
      let localWsUrl = '';
      let lanLabel = '';
      const bridge = getElectronBridge();

      // 1. Standalone Windows EXE: launch embedded authoritative server inside Electron (zero Node/npm!)
      if (bridge?.startHostServer) {
        const resolvedBiome = resolveStartingBiome(startingBiome);
        const resolvedWeather = resolveStartingWeather(weatherPreset);
        const resolvedTime = resolveStartingTime(startingTime);
        const res = await bridge.startHostServer({
          worldName: worldName.trim() || 'Scarred Valley',
          startingBiome: resolvedBiome,
          weatherPreset: resolvedWeather,
          startingTime: resolvedTime,
          playMode,
          difficulty,
          lootDifficulty,
          pvpEnabled,
          password: chosenPassword,
        });
        if (!res.ok || !res.wsUrl) {
          setMpHostError(res.error || 'Could not start embedded host server.');
          return;
        }
        localWsUrl = res.wsUrl;
        lanLabel = chosenCode;
      } else {
        // 2. Web / Dev server: configure loopback / same-origin authoritative server
        const resolvedBiome = resolveStartingBiome(startingBiome);
        const resolvedWeather = resolveStartingWeather(weatherPreset);
        const resolvedTime = resolveStartingTime(startingTime);
        const res = await fetch('/api/mp/host', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            worldName: worldName.trim() || 'Scarred Valley',
            startingBiome: resolvedBiome,
            weatherPreset: resolvedWeather,
            startingTime: resolvedTime,
            playMode,
            difficulty,
            lootDifficulty,
            pvpEnabled,
            password: chosenPassword,
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          setMpHostError(
            'Unable to reach the local host module. Run the standalone Scarred.exe to host with zero setup.',
          );
          return;
        }
        const data = (await res.json()) as {
          available?: boolean;
          wsUrl?: string;
          joinAddress?: string;
          lanAddress?: string;
          port?: number;
          error?: string;
        };
        if (!data.available) {
          setMpHostError(data.error || 'Multiplayer host module is unavailable.');
          return;
        }
        lanLabel = data.lanAddress || data.joinAddress || `localhost:${data.port ?? 3000}`;
        localWsUrl =
          data.wsUrl || `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`;
      }

      // 3. Publish encrypted public room code (NO port forwarding / NO IP sharing needed!)
      let activeJoinLabel = lanLabel || 'localhost';
      try {
        await mpP2pHost.start({
          roomCode: chosenCode,
          password: chosenPassword,
          localWsUrl,
        });
        onRegisterP2pHost?.(mpP2pHost);
        setMpHostActiveCode(chosenCode);
        setMpHostedJoin(chosenCode);
        activeJoinLabel = chosenCode;
      } catch (err) {
        onRegisterP2pHost?.(null);
        // Even if public signaling is unreachable on an offline LAN, let host join local server
        const fallbackLabel = bridge?.startHostServer ? 'localhost (Offline)' : (lanLabel || 'localhost');
        setMpHostError(
          err instanceof Error
            ? `${err.message} Hosting locally (${fallbackLabel}).`
            : `Offline mode — hosting locally (${fallbackLabel}).`,
        );
        setMpHostedJoin(fallbackLabel);
        activeJoinLabel = fallbackLabel;
      }

      // Host joins their own authoritative server over loopback WebSocket with matching password
      handleConnectMp(localWsUrl, activeJoinLabel, chosenPassword);
    } catch {
      setMpHostError('Failed to start multiplayer room. Check network connection and try again.');
    } finally {
      setMpHostStarting(false);
    }
  };

  const handleDeploy = () => {
    const resolvedBiome = resolveStartingBiome(startingBiome);
    const resolvedWeather = resolveStartingWeather(weatherPreset);
    const resolvedTime = resolveStartingTime(startingTime);
    onStartGame({
      playMode,
      difficulty,
      lootDifficulty,
      weatherPreset: resolvedWeather,
      startingTime: resolvedTime,
      startingBiome: resolvedBiome,
      characterProfileId,
      worldSlotId,
      characterName: characterName.trim() || 'Survivor',
      worldName: worldName.trim() || 'Ashfall Sector',
      outfitHex: soloOutfitHex,
      appearance: soloAppearance,
    });
  };

  useEffect(() => {
    if (view !== 'main') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleDeploy();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view,
    playMode,
    difficulty,
    lootDifficulty,
    weatherPreset,
    startingBiome,
    characterProfileId,
    worldSlotId,
    characterName,
    worldName,
    soloOutfitHex,
  ]);

  const isSubView = view !== 'main';

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-center overflow-hidden select-none">
      {/* Directional warm-soot wash: keeps live 3D world crisp and open on the right */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background: isSubView
            ? 'radial-gradient(circle at center, rgba(16,13,11,0.58) 0%, rgba(10,8,7,0.84) 100%)'
            : 'linear-gradient(96deg, rgba(14,11,9,0.88) 0%, rgba(14,11,9,0.62) 34%, rgba(14,11,9,0.16) 64%, rgba(10,8,7,0.34) 100%), linear-gradient(0deg, rgba(10,8,7,0.72) 0%, rgba(10,8,7,0) 24%, rgba(10,8,7,0) 78%, rgba(10,8,7,0.45) 100%)',
        }}
      />

      {/* MAIN MENU: Left-anchored SCARRED masthead & stamped steel triggers */}
      {view === 'main' && (
        <div className="relative z-10 flex h-full w-full flex-col justify-between px-6 py-8 sm:px-14 sm:py-12">
          <div />

          <div className="flex max-w-lg flex-col items-start">
            <img
              src="./assets/scarred-logo.png"
              alt="SCARRED"
              className="mb-5 h-auto w-[min(430px,82vw)] object-contain [image-rendering:pixelated] drop-shadow-[0_10px_28px_rgba(0,0,0,0.88)]"
            />

            <div className="scarred-slash-bar mb-6 w-72 sm:w-80" />

            <nav aria-label="Main Menu" className="flex w-full max-w-[296px] flex-col gap-2">
              <button
                type="button"
                data-start="true"
                onClick={handleDeploy}
                className="scarred-primary-btn group flex items-center justify-between px-5 py-3.5 font-display text-xl font-bold uppercase tracking-[0.2em] cursor-pointer"
              >
                <span>Deploy Survival</span>
                <Play className="h-4 w-4 fill-current transition-transform duration-150 group-hover:translate-x-1" />
              </button>

              <button
                type="button"
                onClick={() => setView('singleplayer')}
                className="scarred-bevel-btn flex items-center justify-between px-4 py-2.5 font-mono text-[12px] font-semibold uppercase tracking-[0.16em] text-[#ebe2d3] cursor-pointer"
              >
                <span>Custom Expedition</span>
                <Compass className="h-3.5 w-3.5 text-[#c76438]" />
              </button>

              <button
                type="button"
                onClick={() => setView('multiplayer')}
                className="scarred-bevel-btn flex items-center justify-between px-4 py-2.5 font-mono text-[12px] font-semibold uppercase tracking-[0.16em] text-[#d6cbbd] cursor-pointer"
              >
                <span>Multiplayer</span>
                <Users className="h-3.5 w-3.5 text-[#9d9286]" />
              </button>

              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setView('settings')}
                  className="scarred-bevel-btn flex items-center justify-center gap-1.5 px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d6cbbd] cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5 text-[#c76438]" />
                  Settings
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const bridge = (window as { scarredElectron?: { quitApp?: () => void | Promise<void> } }).scarredElectron;
                    if (bridge?.quitApp) {
                      void bridge.quitApp();
                      return;
                    }
                    try {
                      window.close();
                    } catch {
                      // ignore
                    }
                    setView('quit');
                  }}
                  className="scarred-btn-iron flex items-center justify-center gap-1.5 px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#f0b4ad] cursor-pointer"
                >
                  <Power className="h-3.5 w-3.5" />
                  Quit
                </button>
              </div>
            </nav>
          </div>

          <div className="flex items-center justify-end border-t border-[#3b322b]/45 pt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-[#9b8e80]/90 hud-text-shadow">
            <span className="tabular-nums">
              {savedCharacters.length} Profile{savedCharacters.length === 1 ? '' : 's'} &middot; {savedWorlds.length} World{savedWorlds.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      )}

      {/* SUB-VIEWS: Centered riveted steel frame */}
      {isSubView && (
        <div className="relative z-10 flex w-full flex-col items-center justify-center p-4">
          {view !== 'singleplayer' && view !== 'multiplayer' && (
            <div className="relative mb-4 inline-flex items-center justify-center px-5 py-1.5">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0) 74%)' }}
              />
              <img
                src="./assets/scarred-logo.png"
                alt="SCARRED"
                className="relative h-16 w-auto object-contain [image-rendering:pixelated]"
                style={{ filter: 'drop-shadow(0 3px 0 rgba(0,0,0,0.96)) drop-shadow(0 8px 20px rgba(0,0,0,0.92))' }}
              />
            </div>
          )}

          {/* SINGLEPLAYER EXPEDITION — Left-anchored SCARRED command rail matching Main Menu */}
          {view === 'singleplayer' && (
            <div className="fixed inset-0 z-10 flex flex-col px-4 py-3 sm:px-8 sm:py-4 overflow-hidden">
              <div className="mb-2 flex shrink-0 items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setView('main')}
                    className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#d6cbbd] cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                  <div className="relative inline-flex items-center justify-center px-2">
                    <img
                      src="./assets/scarred-logo.png"
                      alt="SCARRED"
                      className="relative h-9 w-auto object-contain [image-rendering:pixelated]"
                      style={{ filter: 'drop-shadow(0 2px 0 rgba(0,0,0,0.96)) drop-shadow(0 4px 10px rgba(0,0,0,0.9))' }}
                    />
                  </div>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#9d9286]">
                  Custom Expedition &middot; Solo
                </span>
              </div>

              <div className="scarred-panel mx-auto my-auto flex max-h-[calc(100vh-76px)] w-full max-w-[920px] flex-col overflow-hidden p-4 text-[#ebe2d3]">
                <div className="mb-2.5 shrink-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.18em] text-[#f5ebdc]">
                      Custom Expedition
                    </h2>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9d9286]">
                      {playMode === 'creative' ? 'Builder Sandbox' : 'Survival Run'}
                    </span>
                  </div>
                  <div className="scarred-slash-bar mt-1.5 w-full" />
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-1 gap-3.5 overflow-y-auto pr-1 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.92fr)]">
                <div className="flex flex-col gap-2.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-2.5">
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#d97646]">
                    <User className="h-3.5 w-3.5" />
                    Survivor Profile
                  </div>
                  <select
                    aria-label="Character Save"
                    value={characterProfileId ?? '__new__'}
                    onChange={(e) =>
                      setCharacterProfileId(e.target.value === '__new__' ? null : e.target.value)
                    }
                    className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2.5 py-2 font-mono text-xs text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                  >
                    <option value="__new__">+ New Survivor</option>
                    {savedCharacters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (END Lv.{c.skills.endurance.level})
                      </option>
                    ))}
                  </select>
                  {characterProfileId === null ? (
                    <input
                      type="text"
                      value={characterName}
                      onChange={(e) => setCharacterName(e.target.value)}
                      maxLength={24}
                      placeholder="Survivor Name"
                      className="mt-2 w-full rounded-[2px] border border-[#3d332c] bg-[#0c0a09] px-2.5 py-1.5 font-mono text-[11px] text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCharacter(characterProfileId);
                        setCharacterProfileId(null);
                      }}
                      className="mt-2 flex items-center gap-1 font-mono text-[10px] text-[#d87c72] hover:text-[#f5b4ad] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete Selected Character
                    </button>
                  )}
                </div>

                <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-2.5">
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#8fad6d]">
                    <Globe className="h-3.5 w-3.5" />
                    World Slot
                  </div>
                  <select
                    aria-label="World Save"
                    value={worldSlotId ?? '__new__'}
                    onChange={(e) =>
                      setWorldSlotId(e.target.value === '__new__' ? null : e.target.value)
                    }
                    className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2.5 py-2 font-mono text-xs text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                  >
                    <option value="__new__">+ Generate New Sector</option>
                    {savedWorlds.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} (Day {w.dayCount})
                      </option>
                    ))}
                  </select>
                  {worldSlotId === null ? (
                    <input
                      type="text"
                      value={worldName}
                      onChange={(e) => setWorldName(e.target.value)}
                      maxLength={28}
                      placeholder="World Name"
                      className="mt-2 w-full rounded-[2px] border border-[#3d332c] bg-[#0c0a09] px-2.5 py-1.5 font-mono text-[11px] text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteWorld(worldSlotId);
                        setWorldSlotId(null);
                      }}
                      className="mt-2 flex items-center gap-1 font-mono text-[10px] text-[#d87c72] hover:text-[#f5b4ad] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete Selected World
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label className="mb-1 flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                    <Shield className="h-3 w-3 text-[#c95932]" />
                    Mode
                  </label>
                  <div className="grid grid-cols-2 rounded-[2px] border border-[#473b32]">
                    {(['survival', 'creative'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPlayMode(m)}
                        className={`py-2 font-mono text-[11px] font-bold uppercase cursor-pointer ${
                          playMode === m
                            ? 'bg-[#b84a22] text-[#f8f0e4]'
                            : 'bg-[#14110f] text-[#9d9286] hover:text-[#ebe2d3]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="start-climate-select"
                    className="mb-1 flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#9d9286]"
                  >
                    <CloudSun className="h-3 w-3 text-[#c98b5b]" />
                    Starting Weather
                  </label>
                  <select
                    id="start-climate-select"
                    data-testid="start-weather-select"
                    value={weatherPreset}
                    onChange={(e) => setWeatherPreset(e.target.value as StartingWeatherChoice)}
                    className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2 py-2 font-mono text-[11px] text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                  >
                    {WEATHER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="start-biome-select"
                    className="mb-1 flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#9d9286]"
                  >
                    <Compass className="h-3 w-3 text-[#8fad6d]" />
                    Drop Biome
                  </label>
                  <select
                    id="start-biome-select"
                    data-testid="start-biome-select"
                    value={startingBiome}
                    onChange={(e) => setStartingBiome(e.target.value as StartingBiomeChoice)}
                    className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2 py-2 font-mono text-[11px] text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                  >
                    {BIOME_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="start-time-select"
                    className="mb-1 flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#9d9286]"
                  >
                    <CloudSun className="h-3 w-3 text-[#e0b272]" />
                    Starting Time
                  </label>
                  <select
                    id="start-time-select"
                    data-testid="start-time-select"
                    value={startingTime}
                    onChange={(e) => setStartingTime(e.target.value as StartingTimeChoice)}
                    className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2 py-2 font-mono text-[11px] text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                  >
                    {TIME_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <div>
                  <label className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                    <span className="flex items-center gap-1">
                      <Shield className="h-3 w-3 text-[#c9382c]" />
                      Combat Difficulty
                    </span>
                    <span className="text-[9px] text-[#7c7166]">Clientside</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'scavenger', title: 'Scavenger', sub: '-28% Dmg · Mild AI' },
                        { id: 'frontier', title: 'Wasteland', sub: 'Balanced Combat' },
                        { id: 'hardcore', title: 'Brutal', sub: '+45% Dmg · Sharp AI' },
                      ] as const
                    ).map((d) => {
                      const active = difficulty === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setDifficulty(d.id)}
                          className={`rounded-[2px] border px-2.5 py-2 text-left font-mono transition-colors cursor-pointer ${
                            active
                              ? 'border-[#d15a2d] bg-[#2e1c14] text-[#f6ead9]'
                              : 'border-[#3a3029] bg-[#14110f] text-[#9d9286] hover:border-[#6e5847] hover:text-[#ebe2d3]'
                          }`}
                        >
                          <div className="text-[11px] font-bold uppercase">{d.title}</div>
                          <div className="text-[9px] opacity-80">{d.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                    <span>Loot Scarcity</span>
                    <span className="text-[9px] text-[#7c7166]">World / Server</span>
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'hardcore', title: 'Barren' },
                        { id: 'scarce', title: 'Scarce' },
                        { id: 'balanced', title: 'Balanced' },
                        { id: 'plentiful', title: 'Plentiful' },
                      ] as const
                    ).map((ld) => {
                      const active = lootDifficulty === ld.id;
                      return (
                        <button
                          key={ld.id}
                          type="button"
                          onClick={() => setLootDifficulty(ld.id)}
                          className={`rounded-[2px] border px-2 py-1.5 text-center font-mono text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                            active
                              ? 'border-[#7c9e56] bg-[#1f2916] text-[#ddeec9]'
                              : 'border-[#3a3029] bg-[#14110f] text-[#9d9286] hover:border-[#6e5847] hover:text-[#ebe2d3]'
                          }`}
                        >
                          {ld.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

                </div>
                <div className="flex flex-col justify-between gap-2.5">
                  <AppearancePicker
                    appearance={soloAppearance}
                    onChangeAppearance={setSoloAppearance}
                    outfitHex={soloOutfitHex}
                    onChangeOutfitHex={setSoloOutfitHex}
                    outfitLabel="Base Shirt Dye"
                  />
                </div>
                </div>
                <div className="mt-3 shrink-0 border-t border-[#3a3029] pt-2.5">
                  <button
                    type="button"
                    data-start="true"
                    onClick={handleDeploy}
                    className="scarred-primary-btn flex w-full items-center justify-center gap-2 py-2.5 font-display text-base font-bold uppercase tracking-[0.2em] cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {characterProfileId || worldSlotId ? 'Resume Save' : 'Deploy Expedition'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MULTIPLAYER — Left-anchored SCARRED command rail matching Custom Expedition */}
          {view === 'multiplayer' && (
            <div
              data-testid="multiplayer-menu-layout"
              className="fixed inset-0 z-10 flex flex-col px-4 py-3 sm:px-8 sm:py-4 overflow-hidden"
            >
              <div className="mb-2 flex shrink-0 items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onCancelMultiplayer();
                      setView('main');
                    }}
                    className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#d6cbbd] cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                  <div className="relative inline-flex items-center justify-center px-2">
                    <img
                      src="./assets/scarred-logo.png"
                      alt="SCARRED"
                      className="relative h-9 w-auto object-contain [image-rendering:pixelated]"
                      style={{ filter: 'drop-shadow(0 2px 0 rgba(0,0,0,0.96)) drop-shadow(0 4px 10px rgba(0,0,0,0.9))' }}
                    />
                  </div>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8fad6d]">
                  Co-Op Session &middot; 20 Hz
                </span>
              </div>

              <div className="scarred-panel mx-auto my-auto flex max-h-[calc(100vh-76px)] w-full max-w-[920px] flex-col overflow-hidden p-4 text-[#ebe2d3]">
                <div className="mb-2.5 shrink-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.18em] text-[#f5ebdc]">
                      Multiplayer
                    </h2>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8fad6d]">
                      20 Hz Co-Op
                    </span>
                  </div>
                  <div className="scarred-slash-bar mt-1.5 w-full" />
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-1 gap-3.5 overflow-y-auto pr-1 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.92fr)]">
                <div>
              <div className="mb-2 rounded-[2px] border border-[#3a3029] bg-[#14110f] p-2.5">
                <label
                  htmlFor="mp-player-name"
                  className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#d97646]"
                >
                  <User className="h-3.5 w-3.5" />
                  Callsign
                </label>
                <input
                  id="mp-player-name"
                  type="text"
                  maxLength={20}
                  value={mpProfile.playerName}
                  onChange={(e) => updateMpName(e.target.value)}
                  placeholder="Callsign"
                  className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2.5 py-2 font-mono text-xs text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                />
              </div>

              <div className="mb-3 grid grid-cols-2 rounded-[2px] border border-[#473b32]">
                <button
                  type="button"
                  onClick={() => setMpTab('connect')}
                  className={`flex items-center justify-center gap-1.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                    mpTab === 'connect'
                      ? 'bg-[#b84a22] text-[#f8f0e4]'
                      : 'bg-[#14110f] text-[#9d9286] hover:text-[#ebe2d3]'
                  }`}
                >
                  <Wifi className="h-3.5 w-3.5" />
                  Connect
                </button>
                <button
                  type="button"
                  onClick={() => setMpTab('host')}
                  className={`flex items-center justify-center gap-1.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                    mpTab === 'host'
                      ? 'bg-[#b84a22] text-[#f8f0e4]'
                      : 'bg-[#14110f] text-[#9d9286] hover:text-[#ebe2d3]'
                  }`}
                >
                  <Server className="h-3.5 w-3.5" />
                  Host Server
                </button>
              </div>

              {mpTab === 'connect' ? (
                <div className="space-y-3 rounded-[2px] border border-[#3a3029] bg-[#14110f] p-3.5">
                  <div>
                    <label
                      htmlFor="mp-server-addr"
                      className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#9d9286]"
                    >
                      <span>Room Code (no IP or port needed)</span>
                      <span className="flex items-center gap-1 text-[#8fad6d]">
                        <ShieldCheck className="h-3 w-3" />
                        AES-256
                      </span>
                    </label>
                    <input
                      id="mp-server-addr"
                      type="text"
                      value={mpAddress}
                      onChange={(e) => setMpAddress(e.target.value)}
                      placeholder="key-brown-max-zero"
                      className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2.5 py-2 font-mono text-xs text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                    />
                  </div>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Lock className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8f8479]" />
                      <input
                        id="mp-join-password"
                        type="password"
                        value={mpJoinPassword}
                        onChange={(e) => setMpJoinPassword(e.target.value)}
                        placeholder="Room password (optional)"
                        className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] py-2 pl-8 pr-2.5 font-mono text-xs text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={mpStatus === 'connecting'}
                      onClick={() => handleConnectMp()}
                      className="scarred-primary-btn px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-60 cursor-pointer"
                    >
                      {mpStatus === 'connecting' ? 'Joining...' : 'Join'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMpShowDirectLan((v) => !v)}
                    className="font-mono text-[10px] uppercase tracking-wider text-[#8f8479] hover:text-[#d97646] cursor-pointer"
                  >
                    {mpShowDirectLan ? '▾ Hide Direct LAN / IP Help' : '▸ Direct LAN / IP Address Supported'}
                  </button>
                  {mpShowDirectLan && (
                    <div className="rounded-[2px] border border-[#2f2722] bg-[#0e0c0b] px-2.5 py-2 font-mono text-[10px] text-[#9d9286]">
                      Paste a 4-word code like <span className="text-[#ebe2d3]">key-brown-max-zero</span> to join
                      friends over the internet with zero port forwarding, or paste a direct LAN address such as{' '}
                      <span className="text-[#ebe2d3]">192.168.1.50:3000</span> or <span className="text-[#ebe2d3]">wss://...</span>.
                    </div>
                  )}

                  {mpProfile.recentAddresses.length > 0 && (
                    <div>
                      <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-[#8f8479]">
                        Recent Rooms &amp; Servers
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {mpProfile.recentAddresses.map((addr) => (
                          <button
                            key={addr}
                            type="button"
                            onClick={() => setMpAddress(addr)}
                            className="scarred-bevel-btn px-2 py-1 font-mono text-[10px] text-[#d6cbbd] cursor-pointer"
                          >
                            {addr}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2 rounded-[2px] border border-[#3a3029] bg-[#14110f] p-2.5">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                        World Name
                      </label>
                      <input
                        type="text"
                        maxLength={28}
                        value={worldName}
                        onChange={(e) => setWorldName(e.target.value)}
                        className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2.5 py-1.5 font-mono text-xs text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                        Starting Biome
                      </label>
                      <select
                        data-testid="mp-biome-select"
                        value={startingBiome}
                        onChange={(e) => setStartingBiome(e.target.value as StartingBiomeChoice)}
                        className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2 py-1.5 font-mono text-xs text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                      >
                        {BIOME_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                        Starting Weather
                      </label>
                      <select
                        data-testid="mp-weather-select"
                        value={weatherPreset}
                        onChange={(e) => setWeatherPreset(e.target.value as StartingWeatherChoice)}
                        className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2 py-1.5 font-mono text-[11px] text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                      >
                        {WEATHER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                        Starting Time
                      </label>
                      <select
                        data-testid="mp-time-select"
                        value={startingTime}
                        onChange={(e) => setStartingTime(e.target.value as StartingTimeChoice)}
                        className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2 py-1.5 font-mono text-[11px] text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                      >
                        {TIME_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                        Mode
                      </label>
                      <div className="grid grid-cols-2 rounded-[2px] border border-[#473b32]">
                        {(['survival', 'creative'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPlayMode(m)}
                            className={`py-1.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                              playMode === m ? 'bg-[#b84a22] text-[#f8f0e4]' : 'bg-[#0e0c0b] text-[#9d9286]'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                      <span>Server Loot Scarcity</span>
                      <span className="text-[9px] text-[#7c7166]">Serverside</span>
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'hardcore', title: 'Barren' },
                          { id: 'scarce', title: 'Scarce' },
                          { id: 'balanced', title: 'Balanced' },
                          { id: 'plentiful', title: 'Plentiful' },
                        ] as const
                      ).map((ld) => (
                        <button
                          key={ld.id}
                          type="button"
                          onClick={() => setLootDifficulty(ld.id)}
                          className={`rounded-[2px] border py-1 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                            lootDifficulty === ld.id
                              ? 'border-[#7c9e56] bg-[#1f2916] text-[#ddeec9]'
                              : 'border-[#3a3029] bg-[#0e0c0b] text-[#9d9286] hover:border-[#6e5847]'
                          }`}
                        >
                          {ld.title}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                      <span>Player vs Player (PvP)</span>
                      <span className="text-[9px] text-[#7c7166]">Optional · Serverside</span>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="mp-pvp-off"
                        onClick={() => setPvpEnabled(false)}
                        className={`rounded-[2px] border py-1 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                          !pvpEnabled
                            ? 'border-[#5a9e74] bg-[#162920] text-[#c7f2d6]'
                            : 'border-[#3a3029] bg-[#0e0c0b] text-[#9d9286] hover:border-[#6e5847]'
                        }`}
                      >
                        Co-Op (PvP Off)
                      </button>
                      <button
                        type="button"
                        data-testid="mp-pvp-on"
                        onClick={() => setPvpEnabled(true)}
                        className={`rounded-[2px] border py-1 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                          pvpEnabled
                            ? 'border-[#b84a22] bg-[#2e1710] text-[#ffd4c2]'
                            : 'border-[#3a3029] bg-[#0e0c0b] text-[#9d9286] hover:border-[#6e5847]'
                        }`}
                      >
                        PvP Enabled
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                        <span>Online Room Code (Internet)</span>
                        <span className="flex items-center gap-1 text-[#8fad6d]">
                          <ShieldCheck className="h-3 w-3" />
                          Encrypted
                        </span>
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={mpHostRoomCode}
                          onChange={(e) => setMpHostRoomCode(e.target.value.toLowerCase())}
                          className="flex-1 rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2.5 py-1.5 font-mono text-xs text-[#f0caa6] focus:border-[#b84a22] focus:outline-none"
                        />
                        <button
                          type="button"
                          title="Generate new 4-word code"
                          onClick={() => setMpHostRoomCode(generateRoomCode(4))}
                          className="scarred-bevel-btn px-2 text-[#d6cbbd] cursor-pointer"
                        >
                          <Dices className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                        Password (Optional)
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#8f8479]" />
                        <input
                          type="password"
                          maxLength={64}
                          value={mpHostPassword}
                          onChange={(e) => setMpHostPassword(e.target.value)}
                          placeholder="Leave empty for open room"
                          className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] py-1.5 pl-8 pr-2.5 font-mono text-xs text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={mpHostStarting || mpStatus === 'connecting'}
                    onClick={handleStartHostServer}
                    className="scarred-primary-btn flex w-full items-center justify-center gap-2 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.18em] disabled:opacity-60 cursor-pointer"
                  >
                    <Server className="h-4 w-4" />
                    {mpHostStarting ? 'Starting Encrypted Room...' : 'Host Encrypted Room'}
                  </button>

                  {(mpHostActiveCode || mpHostedJoin || mpJoinAddress) && (
                    <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[#4e6138] bg-[#1a2213] px-3 py-2 font-mono text-[11px] text-[#cfe4b7]">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-[#e6f5d5]">
                          Room: {mpHostActiveCode || mpHostedJoin || mpJoinAddress}
                        </div>
                        <div className="text-[9.5px] text-[#9fbc82]">
                          {mpHostPassword ? 'Password Protected · ' : ''}AES-256-GCM · {mpHostPeerCount} remote peer{mpHostPeerCount === 1 ? '' : 's'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyAddress(mpHostActiveCode || mpHostedJoin || mpJoinAddress)}
                        className="flex shrink-0 items-center gap-1 rounded-[2px] border border-[#617a45] bg-[#24301a] px-2 py-0.5 text-[10px] uppercase text-[#e6f5d5] hover:bg-[#2d3c21] cursor-pointer"
                      >
                        {mpCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {mpCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}

                  {mpHostError && (
                    <div className="flex items-start gap-2 rounded-[2px] border border-[#7c3229] bg-[#241311] px-3 py-2 font-mono text-[11px] leading-relaxed text-[#f0b4ae]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#d95b4e]" />
                      <span>{mpHostError}</span>
                    </div>
                  )}

                  <div className="font-mono text-[10px] text-[#8f8479]">
                    Works online over the internet (WebRTC STUN/TURN relay, not just LAN) — no port forwarding or IP sharing required. Share the 4-word code above to invite friends anywhere.
                  </div>
                </div>
              )}

              {(mpStatus !== 'idle' || mpStatusDetail) && (
                <div
                  className={`mt-3 flex items-center justify-between gap-2 rounded-[2px] border px-3 py-2 font-mono text-[11px] ${
                    mpStatus === 'connected'
                      ? 'border-[#5a733f] bg-[#1a2413] text-[#d5e9bf]'
                      : mpStatus === 'error' || mpStatus === 'disconnected'
                        ? 'border-[#7c3229] bg-[#241311] text-[#f0b4ae]'
                        : 'border-[#704628] bg-[#241911] text-[#f0caa6]'
                  }`}
                >
                  <span className="truncate">{mpStatusDetail || mpStatus}</span>
                  {(mpStatus === 'error' || mpStatus === 'disconnected') && (
                    <button
                      type="button"
                      onClick={() => handleConnectMp()}
                      className="flex shrink-0 items-center gap-1 rounded-[2px] border border-[#a34538] bg-[#361915] px-2.5 py-1 text-[10px] font-bold uppercase text-[#fae0dd] hover:bg-[#49221d] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </div>
              )}
                </div>
                <div>
                  <AppearancePicker
                    appearance={sanitizeAppearance(mpProfile.appearance ?? soloAppearance)}
                    onChangeAppearance={updateMpAppearance}
                    outfitHex={mpProfile.outfitHex}
                    onChangeOutfitHex={updateMpOutfit}
                    outfitLabel="Jacket & Helmet Color"
                  />
                </div>
                </div>
              </div>
            </div>
          )}

          {/* SETTINGS */}
          {view === 'settings' && (
            <div className="scarred-panel w-full max-w-[460px] p-5 text-[#ebe2d3]">
              <div className="mb-3 flex items-center justify-between border-b border-[#3a3029] pb-2">
                <button
                  type="button"
                  onClick={() => setView('main')}
                  className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-[#c7bbb0] cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Back
                </button>
                <span className="font-display text-lg font-bold uppercase tracking-[0.2em] text-[#e08253]">
                  Settings
                </span>
                <span className="w-12" />
              </div>

              <SettingsPanel
                idPrefix="title"
                settings={settings}
                isFullscreen={settings.fullscreen}
                onUpdateSettings={onUpdateSettings}
                onToggleFullscreen={onToggleFullscreen}
                onOpenControls={() => setControlsOpen(true)}
                onRelaunch={onRelaunch}
                runtimeInfo={runtimeInfo}
              />
            </div>
          )}

          {/* QUIT */}
          {view === 'quit' && (
            <div className="scarred-panel w-full max-w-sm border-[#6b2a22] p-6 text-center text-[#ebe2d3]">
              <h2 className="font-display text-2xl font-bold uppercase tracking-[0.2em] text-[#e08b80]">
                Close Tab to Exit
              </h2>
              <p className="mt-2 font-mono text-xs text-[#a5998c]">
                Your browser blocked automatic tab closing. Press <span className="text-[#ebe2d3]">Ctrl+W</span> (or close this tab) — your saves are stored safely.
              </p>
              <button
                type="button"
                onClick={() => setView('main')}
                className="scarred-primary-btn mt-5 px-5 py-2 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Return to Title
              </button>
            </div>
          )}
        </div>
      )}

      {envPreviewProgress && envPreviewProgress.pct < 100 && (
        <div
          data-testid="env-preview-loading"
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center"
        >
          <div className="w-72 border border-[#5a4a3a] bg-[#0e0c0b]/92 px-5 py-4 text-center shadow-[0_14px_38px_rgba(0,0,0,0.85)]">
            <div className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#f0caa6]">
              {envPreviewProgress.label || 'Updating environment…'}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden bg-[#241e1a]">
              <div
                className="h-full bg-[#d96c35] transition-all duration-150"
                style={{ width: `${Math.max(8, Math.min(100, envPreviewProgress.pct))}%` }}
              />
            </div>
            <div className="mt-1.5 font-mono text-[10px] tabular-nums text-[#9d9286]">
              {Math.round(envPreviewProgress.pct)}%
            </div>
          </div>
        </div>
      )}

      {controlsOpen && (
        <ControlsModal
          settings={settings}
          onApply={(patch) => onUpdateSettings(patch)}
          onClose={() => setControlsOpen(false)}
        />
      )}
    </div>
  );
};
