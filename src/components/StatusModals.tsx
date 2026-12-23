import React from 'react';
import {
  Play,
  RotateCcw,
  Home,
  Save,
  Maximize2,
  Eye,
  Volume2,
  MessageSquare,
  CheckCircle2,
  X,
  Copy,
  Check,
  Wifi,
  Settings,
  ArrowLeft,
  Shield,
} from 'lucide-react';
import { ControlsModal } from './ControlsModal';
import { SettingsPanel } from './SettingsPanel';
import { GameSettings, HudSnapshot, NpcDialogueState, RuntimeGraphicsInfo } from '../sim/uiTypes';
import { FrontierQuest } from '../sim/npcs';

interface PauseModalProps {
  hud: HudSnapshot;
  settings: GameSettings;
  onResume: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onToggleFullscreen: () => void;
  onRelaunch?: () => void;
  runtimeInfo?: RuntimeGraphicsInfo | null;
  onSaveCharacter: () => void;
  onSaveWorld: () => void;
  onReturnToTitle: () => void;
  onDisconnectMultiplayer?: () => void;
  onSetCombatDifficulty?: (diff: 'scavenger' | 'frontier' | 'hardcore') => void;
  onOpenAdmin?: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  settings,
  onResume,
  onUpdateSettings,
  onToggleFullscreen,
  onRelaunch,
  runtimeInfo,
  onSaveCharacter,
  onSaveWorld,
  onReturnToTitle,
  onDisconnectMultiplayer,
  onSetCombatDifficulty,
  onOpenAdmin,
}) => {
  const [copiedAddr, setCopiedAddr] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [controlsOpen, setControlsOpen] = React.useState(false);
  const handleCopyJoin = () => {
    if (!hud.mpJoinAddress) return;
    navigator.clipboard?.writeText(hud.mpJoinAddress).then(() => {
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1600);
    }).catch(() => {});
  };

  if (!settingsOpen) {
    const canOpenAdmin = Boolean(onOpenAdmin && (hud.playMode === 'creative' || !hud.mpConnected || hud.mpIsOwner));
    return (
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-45 flex items-center justify-center bg-[#090706]/84 p-4">
        <div className="scarred-panel w-full max-w-[350px] p-5 text-[#ebe2d3]">
          <div className="mb-3 text-center">
            <div className="relative mx-auto mb-2 inline-flex items-center justify-center px-5 py-1.5">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{ background: 'radial-gradient(ellipse at center, rgba(18,12,8,0.92) 0%, rgba(18,12,8,0.45) 55%, rgba(0,0,0,0) 78%)' }}
              />
              <img
                src="./assets/scarred-logo.png"
                alt="SCARRED"
                className="relative h-16 w-auto object-contain [image-rendering:pixelated]"
                style={{ filter: 'drop-shadow(0 3px 0 rgba(0,0,0,0.98)) drop-shadow(0 0 12px rgba(215,105,40,0.32)) drop-shadow(0 8px 20px rgba(0,0,0,0.95))' }}
              />
            </div>
            <div className="scarred-slash-bar mb-2 w-full" />
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#9d9286]">
              {hud.characterName} &middot; {hud.worldName} &middot; Day {hud.dayCount}
            </p>
          </div>

          {hud.mpConnected && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-[2px] border border-[#4e6138] bg-[#1a2213] px-3 py-2 font-mono text-[11px] text-[#cfe4b7]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Wifi className="h-3.5 w-3.5 shrink-0 text-[#8ab85c]" />
                <span className="truncate font-mono-tabular">
                  {hud.mpPlayerCount ?? 1}P · {hud.mpPingMs ?? 0}ms · {hud.mpJoinAddress || 'Connected'}
                </span>
              </div>
              {hud.mpJoinAddress && (
                <button
                  type="button"
                  onClick={handleCopyJoin}
                  className="flex shrink-0 items-center gap-1 rounded-[2px] border border-[#617a45] bg-[#24301a] px-2 py-0.5 text-[10px] uppercase text-[#e6f5d5] hover:bg-[#2d3c21] cursor-pointer"
                >
                  {copiedAddr ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedAddr ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onResume}
              className="scarred-primary-btn flex items-center justify-center gap-2 py-2.5 font-display text-base font-bold uppercase tracking-[0.2em] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Resume [Esc]
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onSaveCharacter}
                className="flex items-center justify-center gap-1.5 rounded-[2px] border border-[#52693b] bg-[#1c2614] py-2 font-mono text-[10px] font-bold uppercase text-[#d8ecc3] hover:bg-[#25331b] active:translate-y-[1px] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                Save Char
              </button>
              <button
                type="button"
                onClick={onSaveWorld}
                className="scarred-bevel-btn flex items-center justify-center gap-1.5 py-2 font-mono text-[10px] font-bold uppercase text-[#f0dfb8] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5 text-[#d97646]" />
                Save World
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="scarred-bevel-btn flex items-center justify-center gap-2 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#ebe2d3] cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-[#d97646]" />
              Settings
            </button>

            {canOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="flex items-center justify-center gap-2 rounded-[2px] border border-[#6e5232] bg-[#241b11] py-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#f0d192] hover:border-[#c98b3e] hover:bg-[#2f2316] cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5 text-[#e3a84f]" />
                Admin Panel
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={hud.mpConnected && onDisconnectMultiplayer ? onDisconnectMultiplayer : onReturnToTitle}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-[2px] border border-[#6b2a22] bg-[#241311] py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#e5a9a2] hover:border-[#9e241b] hover:bg-[#311714] cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" />
            {hud.mpConnected ? 'Disconnect & Title' : 'Return to Title'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-45 flex items-center justify-center bg-[#090706]/84 p-4">
      <div className="scarred-panel w-full max-w-[460px] max-h-[88vh] overflow-y-auto scarred-scroll p-5 text-[#ebe2d3]">
        <div className="mb-3 flex items-center justify-between border-b border-[#3f352d] pb-2.5">
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-[#e6e1d7] cursor-pointer"
          >
            <ArrowLeft className="h-3 w-3" />
            Back
          </button>
          <h2 className="font-display text-xl font-bold uppercase tracking-[0.2em] text-[#f3ede2]">
            Settings
          </h2>
          <div className="w-[54px]" />
        </div>
        <div className="scarred-slash-bar mb-3 w-full" />

        <SettingsPanel
          idPrefix="pause"
          settings={settings}
          isFullscreen={hud.isFullscreen}
          onUpdateSettings={onUpdateSettings}
          onToggleFullscreen={onToggleFullscreen}
          onOpenControls={() => setControlsOpen(true)}
          onRelaunch={onRelaunch}
          runtimeInfo={runtimeInfo}
          combatDifficulty={hud.combatDifficulty ?? hud.difficulty}
          onSetCombatDifficulty={onSetCombatDifficulty}
          activeInputLabel={hud.activeInputMode === 'controller' ? 'XInput Pad' : 'KB + Mouse'}
        />

        <button
          type="button"
          onClick={() => setSettingsOpen(false)}
          className="scarred-primary-btn mt-4 flex w-full items-center justify-center gap-2 py-2 font-display text-base font-bold uppercase tracking-[0.2em] cursor-pointer"
        >
          Done
        </button>
      </div>

      {controlsOpen && (
        <ControlsModal
          settings={settings}
          controllerConnected={hud.controllerConnected}
          activeInputMode={hud.activeInputMode}
          onApply={(patch) => onUpdateSettings(patch)}
          onClose={() => setControlsOpen(false)}
        />
      )}
    </div>
  );
};

interface DeathModalProps {
  hud: HudSnapshot;
  onRespawn: () => void;
  onReturnToTitle: () => void;
}

export const DeathModal: React.FC<DeathModalProps> = ({
  hud,
  onRespawn,
  onReturnToTitle,
}) => {
  const hasBed = Boolean(hud.hasRespawnBed);
  const buttonLabel = hasBed
    ? 'Respawn'
    : hud.mpConnected
      ? 'Parachute Drop'
      : 'Wake At Crash Clearing';
  return (
    <div className="scarred-death-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#140707]/62 p-4 backdrop-blur-[2px]">
      <div className="scarred-death-card scarred-panel w-full max-w-md border-[#8f443d] p-6 text-center text-[#f4ebe8]">
        <div className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#db6a5e]">
          Vital Signs Lost
        </div>
        <div className="scarred-slash-bar my-2.5 w-full" />
        <h2 className="font-display text-4xl font-bold uppercase tracking-[0.18em]">
          Claimed By The Wastes
        </h2>
        {hud.deathMessage && (
          <p className="mt-2 font-mono text-xs font-bold text-[#f09d8e]">
            {hud.deathMessage}
          </p>
        )}
        <p className="mt-2.5 font-mono-tabular text-xs text-[#c2b2ae]">
          Survived {hud.dayCount} day(s) in {hud.biomeLabel} &middot; Eliminated {hud.infectedEliminated} infected.
        </p>
        {hasBed && hud.respawnBedLabel && (
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#9be88c]">
            Bed Respawn Ready &middot; {hud.respawnBedLabel}
          </p>
        )}
        {!hasBed && hud.respawnBedDestroyed && (
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#e89d6b]">
            {hud.mpConnected
              ? 'Bed destroyed — respawning via parachute drop'
              : 'Bed destroyed — returning to Crash Clearing'}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRespawn}
            className="scarred-primary-btn flex items-center justify-center gap-2 py-2.5 font-display text-base font-bold uppercase tracking-[0.2em] cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            {buttonLabel}
          </button>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="scarred-bevel-btn py-2 font-mono text-xs uppercase text-[#d8b8b4] cursor-pointer"
          >
            Title Menu
          </button>
        </div>
      </div>
    </div>
  );
};

interface NpcDialogueModalProps {
  dialogue: NpcDialogueState;
  onAcceptQuest: (questId: string) => void;
  onCompleteQuest: (questId: string) => void;
  onBuyOffer?: (offerId: string) => void;
  onDoctorTreat?: (treatmentId: 'full_heal' | 'suture_bleed' | 'splint_fracture' | 'detox_cure') => void;
  onClose: () => void;
}

export const NpcDialogueModal: React.FC<NpcDialogueModalProps> = ({
  dialogue,
  onAcceptQuest,
  onCompleteQuest,
  onBuyOffer,
  onDoctorTreat,
  onClose,
}) => {
  const canTurnIn = (q: FrontierQuest) => q.status === 'active' && q.currentCount >= q.targetCount;
  const offers = dialogue.shopOffers ?? [];
  const treatments = dialogue.doctorTreatments ?? [];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090706]/76 p-4">
      <div className="scarred-panel max-h-[86vh] w-full max-w-2xl overflow-y-auto scarred-scroll text-[#f0ebe2]">
        <div className="flex items-center justify-between border-b border-[#3d332c] bg-[#120f0d] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="h-4 w-4 text-[#d97544]" />
            <div>
              <h3 className="font-display text-lg font-bold uppercase tracking-[0.16em]">
                {dialogue.npcName}
              </h3>
              <p className="font-mono text-[10px] text-[#9d9286]">
                {dialogue.npcRole}
                {dialogue.townReputation !== undefined && (
                  <span className="ml-2" style={{ color: dialogue.repTierColor ?? '#d97646' }}>
                    &bull; Rep {dialogue.townReputation} ({dialogue.repTierLabel})
                    {(dialogue.repDiscountPct ?? 0) > 0 ? ` [-${dialogue.repDiscountPct}% barter]` : ''}
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] uppercase text-[#d4cabd] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Leave [Esc]
          </button>
        </div>
        <div className="scarred-slash-bar w-full" />

        <div className="space-y-4 p-5">
          <p className="border border-[#3d332c] bg-[#14110f] px-3.5 py-3 font-mono text-xs leading-relaxed text-[#e6dfd2]">
            &ldquo;{dialogue.text}&rdquo;
          </p>

          {dialogue.isDoctor && treatments.length > 0 && (
            <div className="space-y-2 border border-[#3f6458] bg-[#111917] p-3">
              <div className="flex items-center justify-between">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#7ed6b0]">
                  Medical Center Treatments
                </div>
                <div className="font-mono-tabular text-[10px] text-[#d9a459]">
                  Scrip: {dialogue.scripWallet ?? 0}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {treatments.map((tr) => {
                  const canAfford = (dialogue.scripWallet ?? 0) >= tr.costScrip;
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onDoctorTreat?.(tr.id)}
                      className={`flex flex-col items-start gap-0.5 border p-2 text-left transition cursor-pointer ${
                        canAfford
                          ? 'border-[#3d6f5c] bg-[#16231f] hover:border-[#7ed6b0] text-[#e6f3ec]'
                          : 'border-[#35302c] bg-[#141210] text-[#766e66] cursor-not-allowed'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold uppercase tracking-[0.1em]">
                          {tr.label}
                        </span>
                        <span className="font-mono-tabular text-[10px] font-bold text-[#e6b35a]">
                          {tr.costScrip} SC
                        </span>
                      </div>
                      <span className="font-mono text-[9.5px] text-[#a5b5ad]">{tr.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {dialogue.quests.length > 0 && (
            <div className="space-y-2.5">
              {dialogue.quests.map((q) => (
                <div
                  key={q.id}
                  className="border border-[#4b3e34] bg-[#1a1614] p-3.5 font-mono"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#f3ece0]">{q.title}</span>
                    <span className="text-[9px] uppercase text-[#c95a2e]">{q.status}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#a5b0b9]">{q.objectiveText}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#8cb888]">Reward: {q.rewardText} (+25 Rep)</span>
                    {q.status === 'available' && (
                      <button
                        type="button"
                        onClick={() => onAcceptQuest(q.id)}
                        className="scarred-primary-btn px-3 py-1 text-[10px] font-bold uppercase cursor-pointer"
                      >
                        Accept Quest
                      </button>
                    )}
                    {canTurnIn(q) && (
                      <button
                        type="button"
                        onClick={() => onCompleteQuest(q.id)}
                        className="flex items-center gap-1 rounded-[2px] border border-[#7bb872] bg-[#2a5427] px-3 py-1 text-[10px] font-bold uppercase text-[#e6f7e4] hover:bg-[#366b33] cursor-pointer"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Claim Reward
                      </button>
                    )}
                    {q.status === 'active' && !canTurnIn(q) && (
                      <span className="font-mono-tabular text-[10px] text-[#9d9286]">
                        {q.currentCount}/{q.targetCount}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {offers.length > 0 && onBuyOffer && (
            <div className="space-y-2 border-t border-[#3d332c] pt-3 font-mono">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold uppercase tracking-[0.18em] text-[#e08253]">
                  Town Barter &amp; Trade
                </h4>
                <span className="text-[9px] text-[#8f8479]">Complete quests to unlock gear &amp; discounts</span>
              </div>
              <div className="space-y-2">
                {offers.map((offer) => (
                  <div
                    key={offer.id}
                    className={`border p-3 ${
                      offer.unlocked
                        ? 'border-[#3d332c] bg-[#14110f]'
                        : 'border-[#2c2521] bg-[#100e0d] opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#f3ece0]">{offer.label}</span>
                          {!offer.unlocked && (
                            <span className="border border-[#6e463a] bg-[#281915] px-1.5 py-0.5 text-[9px] uppercase text-[#e0a08e]">
                              Requires Rep {offer.minRep}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[10px] text-[#9d9286]">{offer.summary}</p>
                        <div className="mt-1.5 flex flex-wrap gap-2 font-mono-tabular text-[9px]">
                          {offer.costs.map((c) => (
                            <span
                              key={c.key}
                              className={`border px-1.5 py-0.5 ${
                                c.have >= c.required
                                  ? 'border-[#4a6338] bg-[#182213] text-[#c2dfa7]'
                                  : 'border-[#6b332c] bg-[#241311] text-[#ebb0a8]'
                              }`}
                            >
                              {c.label}: {c.have}/{c.required}
                            </span>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!offer.canAfford}
                        onClick={() => onBuyOffer(offer.id)}
                        className={`shrink-0 px-3 py-1.5 text-[10px] font-bold uppercase ${
                          offer.canAfford
                            ? 'scarred-primary-btn cursor-pointer'
                            : 'cursor-not-allowed rounded-[2px] border border-[#3a3029] bg-[#1c1816] text-[#756a60]'
                        }`}
                      >
                        {!offer.unlocked ? 'Locked' : offer.canAfford ? 'Trade' : 'Short'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
