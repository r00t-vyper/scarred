import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Award,
  Backpack,
  Hammer,
  HeartPulse,
  RotateCw,
  Save,
  Shield,
  Watch,
  X,
} from 'lucide-react';
import {
  CRAFTING_RECIPES,
  RESOURCE_LABELS,
  ResourceKey,
  WorkstationKind,
  canAffordRecipe,
  countMaterialAvailable,
  isStationUnlocked,
} from '../sim/crafting';
import {
  EQUIPMENT_PANE_SLOT_META,
  EquipmentPaneSlot,
  getGearItem,
  serializeNetGearSignature,
} from '../sim/gearRegistry';
import { getItemIconUrl } from '../sim/itemIcons';
import {
  getIsometricItemIconUrl,
  getIsometricModelIconUrl,
  resolveIsoShapeForBlockName,
  resolveIsoShapeForModelKind,
  resolveIsoStyleForItem,
  subscribeIsoIconReady,
} from '../sim/isoIcons';
import { resolveItemGearId } from '../sim/inventory';
import { getExpansionIconDataUrl } from '../engine/proceduralAssets';
import { PLAYER_OUTFIT_COLORS } from '../sim/netProtocol';
import { TEAM_DEFINITIONS, getTeamColorHex, type TeamId } from '../sim/teams';
import { SKILL_META, SkillId, getMaterialDiscoveryTier } from '../sim/progression';
import { HudSnapshot } from '../sim/uiTypes';
import { DecodedWytexArchive } from '../sim/wytex';
import { PlayerRig } from '../engine/playerRig';

interface EquipmentModalProps {
  hud: HudSnapshot;
  wytexArchive: DecodedWytexArchive | null;
  tilePreviews: string[];
  initialTab?: ModalTab;
  onCraft: (recipeId: string) => void;
  onUseInventorySlot: (slotIdx: number) => void;
  onDropInventorySlot: (slotIdx: number) => void;
  onEquipGear: (invIdx: number, targetSlot?: EquipmentPaneSlot) => void;
  onUnequipGear: (paneSlot: EquipmentPaneSlot, preferredInvIdx?: number) => void;
  onMoveInventorySlot: (fromIdx: number, toIdx: number) => void;
  onSelectOutfitHex: (hex: number) => void;
  onSelectTeam: (team: TeamId | null) => void;
  onSaveCharacter: () => void;
  onSaveWorld: () => void;
  onClose: () => void;
}

type ModalTab = 'equipment' | 'skills' | 'crafting' | 'medical';

const SKILL_ORDER: SkillId[] = [
  'endurance',
  'zombies',
  'hunting',
  'woodcutting',
  'crafting',
  'cooking',
  'perception',
];

const PANE_SLOT_ORDER: EquipmentPaneSlot[] = [
  'head',
  'face',
  'vest',
  'jacket',
  'undersuit',
  'pants',
  'boots',
  'backpack',
  'watch',
  'trinket1',
  'trinket2',
  'trinket3',
  'trinket4',
];

export const EquipmentModal: React.FC<EquipmentModalProps> = ({
  hud,
  tilePreviews,
  initialTab,
  onCraft,
  onUseInventorySlot,
  onDropInventorySlot,
  onEquipGear,
  onUnequipGear,
  onMoveInventorySlot,
  onSelectOutfitHex,
  onSelectTeam,
  onSaveCharacter,
  onSaveWorld,
  onClose,
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab ?? hud.preferredDrawerTab ?? 'equipment');
  const [craftFilter, setCraftFilter] = useState<'all' | WorkstationKind>(
    (initialTab ?? hud.preferredDrawerTab) === 'crafting' && hud.nearCraftingBench
      ? hud.nearCraftingBench
      : 'all',
  );
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [dragOverInvIdx, setDragOverInvIdx] = useState<number | null>(null);
  const [dragOverGearSlot, setDragOverGearSlot] = useState<EquipmentPaneSlot | null>(null);
  const [, setIsoTick] = useState(0);
  const lastEquipActionAtRef = useRef<number>(0);

  useEffect(() => subscribeIsoIconReady(() => setIsoTick((t) => t + 1)), []);

  useEffect(() => {
    const next = initialTab ?? hud.preferredDrawerTab;
    if (next) {
      setTab(next);
      if (next === 'crafting' && hud.nearCraftingBench) {
        setCraftFilter(hud.nearCraftingBench);
      }
    }
  }, [initialTab, hud.preferredDrawerTab, hud.nearCraftingBench]);

  // 3D Player Preview refs
  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<PlayerRig | null>(null);
  const previewYawRef = useRef(0.38);
  const isDraggingPreviewRef = useRef(false);
  const lastDragXRef = useRef(0);

  const gearSig = useMemo(() => serializeNetGearSignature(hud.equippedGear), [hud.equippedGear]);
  const activeSlot = hud.hotbar[hud.activeHotbarIndex];
  const heldItemKey = useMemo(() => {
    if (!activeSlot) return 'empty_hand';
    if (activeSlot.kind === 'weapon' && activeSlot.weaponCode) return activeSlot.weaponCode;
    if (activeSlot.kind === 'block') return `block:${activeSlot.blockId ?? 1}`;
    if (activeSlot.kind === 'melee' && activeSlot.meleeId) return activeSlot.meleeId;
    return 'empty_hand';
  }, [activeSlot]);
  const activeAttachments = useMemo(() => {
    if (activeSlot?.kind !== 'weapon' || !activeSlot.weaponCode) return undefined;
    return hud.activeAttachments;
  }, [activeSlot, hud.activeAttachments]);

  // Mount self-contained 3D PlayerRig preview when Equipment tab is active
  const previewRendererRef = useRef<{ renderer: THREE.WebGLRenderer; isSoftwareGl: boolean } | null>(null);

  useEffect(() => {
    return () => {
      const cached = previewRendererRef.current;
      previewRendererRef.current = null;
      if (cached) {
        cached.renderer.dispose();
        cached.renderer.forceContextLoss();
      }
    };
  }, []);

  useEffect(() => {
    if (tab !== 'equipment') return;
    const mount = previewMountRef.current;
    if (!mount) return;

    let cached = previewRendererRef.current;
    if (!cached) {
      let r: THREE.WebGLRenderer | null = null;
      try {
        r = new THREE.WebGLRenderer({
          antialias: false,
          alpha: true,
          powerPreference: 'high-performance',
        });
      } catch {
        return;
      }
      let soft = false;
      try {
        const gl = r.getContext();
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const rStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
        soft = /swiftshader|llvmpipe|software/i.test(rStr);
      } catch {
        soft = false;
      }
      cached = { renderer: r, isSoftwareGl: soft };
      previewRendererRef.current = cached;
    }

    const { renderer, isSoftwareGl } = cached;
    const width = Math.max(180, mount.clientWidth || 220);
    const height = Math.max(240, mount.clientHeight || 290);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mount.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
    camera.position.set(0, 1.08, 3.15);
    camera.lookAt(0, 0.94, 0);

    const hemi = new THREE.HemisphereLight(0xd9e8f5, 0x3b3228, 1.15);
    const key = new THREE.DirectionalLight(0xffe7c4, 1.65);
    key.position.set(2.2, 3.5, 2.8);
    const rim = new THREE.DirectionalLight(0x88b4db, 0.65);
    rim.position.set(-2.5, 1.8, -2.2);
    scene.add(hemi, key, rim);

    const pedestalGeo = new THREE.CylinderGeometry(0.62, 0.68, 0.08, 20);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x222930,
      roughness: 0.85,
      metalness: 0.15,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.04;
    scene.add(pedestal);

    const rig = new PlayerRig({
      seed: hud.worldSeed || 137,
      outfitHex: hud.playerOutfitHex,
      gear: gearSig,
      showShadow: false,
    });
    rig.setTeamColor(getTeamColorHex(hud.playerTeam));
    rig.setNvgActive(Boolean(hud.nvgOn));
    rig.setHeldItem(heldItemKey, activeAttachments);
    scene.add(rig.root);
    rigRef.current = rig;

    let contextLost = false;
    let needsDraw = true;
    const onLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onRestored = () => {
      contextLost = false;
      needsDraw = true;
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(120, Math.round(entry.contentRect.width));
      const h = Math.max(160, Math.round(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
      needsDraw = true;
    });
    ro.observe(mount);

    let rafId = 0;
    const startMs = performance.now();
    let lastDrawMs = -999;
    const minFrameMs = isSoftwareGl ? 120 : 42;

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      if (contextLost) return;
      const elapsed = nowMs - lastDrawMs;
      if (!needsDraw && !isDraggingPreviewRef.current && elapsed < minFrameMs) return;
      needsDraw = false;
      lastDrawMs = nowMs;

      const t = (nowMs - startMs) * 0.001;
      if (!isDraggingPreviewRef.current) {
        previewYawRef.current += isSoftwareGl ? 0.04 : 0.016;
      }
      rig.root.rotation.y = previewYawRef.current;
      rig.applyAnimation({
        anim: 'idle',
        stridePhase: 0,
        timeSec: t,
        alive: hud.bio.alive,
      });
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      rig.dispose();
      rigRef.current = null;
      pedestalGeo.dispose();
      pedestalMat.dispose();
      mount.replaceChildren();
      const cachedPreview = previewRendererRef.current;
      previewRendererRef.current = null;
      if (cachedPreview) {
        cachedPreview.renderer.dispose();
        cachedPreview.renderer.forceContextLoss();
      }
    };
  }, [tab]);

  // Update live equipped gear / outfit color / held item without rebuilding the renderer
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rig.applyGear(gearSig, hud.playerOutfitHex);
    rig.setTeamColor(getTeamColorHex(hud.playerTeam));
    rig.setNvgActive(Boolean(hud.nvgOn));
    rig.setHeldItem(heldItemKey, activeAttachments);
  }, [gearSig, hud.playerOutfitHex, hud.playerTeam, hud.nvgOn, heldItemKey, activeAttachments]);

  const selectedItem =
    selectedSlotIdx !== null ? hud.inventorySlots[selectedSlotIdx] ?? null : null;

  const packMassKg = useMemo(() => {
    let sum = hud.gearStats.totalWeightKg;
    for (let i = 0; i < hud.inventoryCapacity; i++) {
      const sl = hud.inventorySlots[i];
      if (!sl) continue;
      sum += (sl.weightKg ?? 0.25) * Math.max(1, sl.quantity);
    }
    return Math.round(sum * 10) / 10;
  }, [hud.gearStats.totalWeightKg, hud.inventorySlots, hud.inventoryCapacity]);

  const renderSlotTile = (paneSlot: EquipmentPaneSlot) => {
    const meta = EQUIPMENT_PANE_SLOT_META[paneSlot];
    const inst = hud.equippedGear[paneSlot];
    const def = inst ? getGearItem(inst.gearId) : null;
    const durPct =
      inst && inst.maxDurability > 0 ? Math.max(0, Math.min(1, inst.durability / inst.maxDurability)) : 1;
    const isDropHighlight = dragOverGearSlot === paneSlot;

    return (
      <button
        key={paneSlot}
        type="button"
        draggable={Boolean(inst)}
        onDragStart={(e) => {
          if (!inst) return;
          e.dataTransfer.setData('application/x-scarred-gear', paneSlot);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverGearSlot(paneSlot);
        }}
        onDragLeave={() => setDragOverGearSlot((cur) => (cur === paneSlot ? null : cur))}
        onDrop={(e) => {
          e.preventDefault();
          setDragOverGearSlot(null);
          const invRaw = e.dataTransfer.getData('application/x-scarred-inv');
          if (invRaw !== '') {
            const idx = Number(invRaw);
            if (Number.isInteger(idx)) onEquipGear(idx, paneSlot);
          }
        }}
        onClick={() => {
          if (inst) onUnequipGear(paneSlot);
        }}
        title={
          def
            ? `${def.name} (${Math.round(durPct * 100)}% dur) — Click or drag to backpack to unequip`
            : `${meta.label} slot — Drag or double-click compatible gear from backpack`
        }
        className={`relative flex flex-col justify-between rounded-[2px] border px-2 py-1.5 text-left font-mono transition-colors ${
          isDropHighlight
            ? 'border-[#d97646] bg-[#2e1e15]'
            : def
              ? 'border-[#5c4b3d] bg-[#201a16] hover:border-[#d15a2d] cursor-pointer'
              : 'border-[#332a24] bg-[#13100e] text-[#756a60]'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-[#9d9286]">
            {meta.label}
          </span>
          {def && (
            <span
              className="rounded-[1px] px-1 text-[8px] font-black uppercase text-[#14100e]"
              style={{ backgroundColor: def.tintColor }}
            >
              {def.shortTag}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          {def && (
            <img
              src={getIsometricItemIconUrl(
                getItemIconUrl({ gearId: def.id, code: def.id, category: 'equipable' }),
                'armor',
              )}
              alt={def.name}
              className="h-6 w-6 shrink-0 border border-[#40362e] bg-[#13100e] object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
          )}
          <div className="truncate text-[10px] font-bold text-[#e8dfd0]">
            {def ? def.name : '— Empty —'}
          </div>
        </div>
        {def ? (
          <div className="mt-1 flex items-center gap-1.5">
            <div className="h-1 flex-1 overflow-hidden bg-[#100d0c]">
              <div
                className={`h-full origin-left ${durPct < 0.3 ? 'bg-[#d95848]' : 'bg-[#74a86e]'}`}
                style={{ transform: `scaleX(${durPct})` }}
              />
            </div>
            <span className="text-[8px] tabular-nums text-[#9eb0be]">
              {def.armor > 0
                ? `+${Math.round(def.armor * 100)}%`
                : def.storageBonus > 0
                  ? `+${def.storageBonus}s`
                  : def.radProtection > 0
                    ? `${Math.round(def.radProtection * 100)}%R`
                    : `${def.cloBonus.toFixed(1)}c`}
            </span>
          </div>
        ) : (
          <div className="mt-1 h-1" />
        )}
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-35 flex items-center justify-center bg-[#090706]/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Survivor Equipment and Field Kit"
    >
      <div className="scarred-panel flex h-full max-h-[820px] w-full max-w-6xl flex-col text-[#ebe2d3]">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3e342c] bg-[#120f0d] px-5 py-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-xl font-bold uppercase tracking-[0.2em] text-[#f3eadb]">
                Survival Kit &amp; Loadout
              </h2>
              <span className="h-3.5 w-[2px] bg-[#9e241b] rotate-12" aria-hidden="true" />
              <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#d97646]">
                {hud.inventoryUsed}/{hud.inventoryCapacity} Slots
              </span>
            </div>
            <p className="font-mono-tabular text-[10px] text-[#9d9286]">
              {hud.characterName} &middot; {hud.worldName} &middot; {packMassKg}/{hud.gearStats.carryCapacityKg} kg
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSaveCharacter}
              className="flex items-center gap-1 rounded-[2px] border border-[#52693b] bg-[#1c2614] px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-[#d8ecc3] hover:bg-[#25331b] active:translate-y-[1px] cursor-pointer"
              title="Save Character Profile Separately"
            >
              <Save className="h-3 w-3" />
              Save Char
            </button>
            <button
              type="button"
              onClick={onSaveWorld}
              className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-[#f0dfb8] cursor-pointer"
              title="Save World State Separately"
            >
              <Save className="h-3 w-3 text-[#d97646]" />
              Save World
            </button>
            <button
              type="button"
              onClick={onClose}
              className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-[#dfd5c6] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Close [Tab]
            </button>
          </div>
        </div>
        <div className="scarred-slash-bar w-full" />

        {/* Navigation Tabs */}
        <div className="grid grid-cols-4 border-b border-[#3d332c] bg-[#161311] font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
          {[
            { id: 'equipment' as const, label: 'Loadout', icon: Backpack },
            { id: 'skills' as const, label: 'Skills', icon: Award },
            { id: 'crafting' as const, label: 'Workbench', icon: Hammer },
            { id: 'medical' as const, label: 'Biometrics', icon: HeartPulse },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center justify-center gap-1.5 border-r border-[#332a24] py-2.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2a1d16] text-[#f2e6d5] border-b-2 border-b-[#c95a2e]'
                    : 'text-[#9d9286] hover:bg-[#1f1916] hover:text-[#ebe2d3]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#e07d4c]' : ''}`} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="scarred-scroll flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'equipment' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[276px_284px_1fr]">
              {/* COLUMN 1: 12 Equipment Slots */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between border-b border-[#382e28] pb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#c95a2e]">
                  <span className="flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5" />
                    Equipped Layers
                  </span>
                  <span className="text-[9px] text-[#83909b]">Click / Drag</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-2">
                  {PANE_SLOT_ORDER.map((paneSlot) => renderSlotTile(paneSlot))}
                </div>
              </div>

              {/* COLUMN 2: 3D Survivor Rig Preview + Stats + Outfit Color + Watch Widget */}
              <div className="flex flex-col gap-2.5">
                <div className="relative flex flex-col border border-[#473b32] bg-[#120f0d] p-2">
                  <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-[#909ca7]">
                    <span>3D Loadout Preview</span>
                    <span className="flex items-center gap-1 text-[#c95a2e]">
                      <RotateCw className="h-3 w-3" />
                      Drag to Spin
                    </span>
                  </div>
                  <div
                    ref={previewMountRef}
                    data-testid="equipment-3d-preview"
                    onPointerDown={(e) => {
                      isDraggingPreviewRef.current = true;
                      lastDragXRef.current = e.clientX;
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (!isDraggingPreviewRef.current) return;
                      const dx = e.clientX - lastDragXRef.current;
                      lastDragXRef.current = e.clientX;
                      previewYawRef.current += dx * 0.014;
                    }}
                    onPointerUp={() => {
                      isDraggingPreviewRef.current = false;
                    }}
                    onPointerCancel={() => {
                      isDraggingPreviewRef.current = false;
                    }}
                    className="mt-1 h-[270px] w-full cursor-grab active:cursor-grabbing"
                  />

                  {/* Outfit Color Swatches */}
                  <div className="mt-1.5 border-t border-[#332a24] pt-2">
                    <div className="mb-1 flex items-center justify-between font-mono text-[9px] uppercase text-[#9d9286]">
                      <span>Base Shirt Dye</span>
                      <span>8 Presets</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {PLAYER_OUTFIT_COLORS.map((c) => {
                        const active = (hud.playerOutfitHex & 0xffffff) === (c.hex & 0xffffff);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            title={c.label}
                            aria-label={`Outfit color ${c.label}`}
                            onClick={() => onSelectOutfitHex(c.hex)}
                            className={`h-5 w-5 rounded-[1px] border cursor-pointer ${
                              active ? 'scale-110 border-[#f5e3ba] ring-1 ring-[#d15a2d]' : 'border-[#3e342c]'
                            }`}
                            style={{ backgroundColor: c.css }}
                          />
                        );
                      })}
                    </div>
                  </div>
                  {/* Team Armband Selector (Terraria-style) */}
                  <div className="mt-2 border-t border-[#332a24] pt-2">
                    <div className="mb-1 flex items-center justify-between font-mono text-[9px] uppercase text-[#9d9286]">
                      <span>Team Armband</span>
                      {(() => {
                        const activeTeam = TEAM_DEFINITIONS.find((t) => t.id === hud.playerTeam);
                        return (
                          <span style={{ color: activeTeam?.css ?? '#9d9286' }}>
                            {activeTeam?.label ?? 'Unassigned'}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="team-select-none"
                        title="Unassign Team"
                        aria-label="Unassign team"
                        onClick={() => onSelectTeam(null)}
                        className={`flex h-5 items-center justify-center rounded-[1px] border px-1.5 font-mono text-[8px] font-bold uppercase cursor-pointer ${
                          !hud.playerTeam
                            ? 'border-[#f5e3ba] bg-[#2f2620] text-[#f5e3ba]'
                            : 'border-[#3e342c] bg-[#161311] text-[#8d8276] hover:text-[#c7bbb0]'
                        }`}
                      >
                        None
                      </button>
                      {TEAM_DEFINITIONS.map((t) => {
                        const active = hud.playerTeam === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            data-testid={`team-select-${t.id}`}
                            title={`Join ${t.label} Team`}
                            aria-label={`Join ${t.label} team`}
                            onClick={() => onSelectTeam(t.id)}
                            className={`h-5 w-5 rounded-[1px] border cursor-pointer ${
                              active ? 'scale-110 border-[#f5e3ba] ring-1 ring-white/70' : 'border-[#3e342c]'
                            }`}
                            style={{ backgroundColor: t.css }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Live Aggregated Stats */}
                <div className="grid grid-cols-2 gap-1.5 border border-[#3d332c] bg-[#1d1815] p-2.5 font-mono text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-[#90857a]">Armor</span>
                    <span className="font-bold tabular-nums text-[#8fc487]">
                      {Math.round(hud.gearStats.totalArmor * 100)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#90857a]">Rad Res</span>
                    <span className="font-bold tabular-nums text-[#96db7b]">
                      {Math.round(hud.gearStats.totalRadProtection * 100)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#90857a]">Warmth</span>
                    <span className="font-bold tabular-nums text-[#e07d4c]">
                      +{hud.gearStats.totalCloBonus.toFixed(1)} Clo
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#90857a]">Speed</span>
                    <span className="font-bold tabular-nums text-[#d6e0e8]">
                      {Math.round(hud.gearStats.speedMult * 100)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#90857a]">Stealth</span>
                    <span className="font-bold tabular-nums text-[#a2c5db]">
                      {Math.round((1 / Math.max(0.5, hud.gearStats.stealthMult)) * 100 - 100) >= 0
                        ? `+${Math.round((1 - hud.gearStats.stealthMult) * 100)}%`
                        : `${Math.round((1 - hud.gearStats.stealthMult) * 100)}%`}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#90857a]">Pack Cap</span>
                    <span className="font-bold tabular-nums text-[#f0ece3]">
                      {hud.inventoryCapacity} Slots
                    </span>
                  </div>
                </div>

                {/* Watch-Gated Clock Widget */}
                <div className="flex items-center justify-between border border-[#3d332c] bg-[#191513] px-2.5 py-2 font-mono text-[10px]">
                  <span className="flex items-center gap-1.5 text-[#c95a2e]">
                    <Watch className="h-3.5 w-3.5" />
                    {hud.equipables.watchEquipped ? `DAY ${hud.dayCount} · ${hud.timeOfDayStr}` : 'NO WRISTWATCH'}
                  </span>
                  <span className="text-[9px] uppercase text-[#93a0ab]">
                    {hud.equipables.watchEquipped ? hud.moonPhase.name : 'Find Watch Slot'}
                  </span>
                </div>
              </div>

              {/* COLUMN 3: Backpack Grid + Action Bar + Material Pouch */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[#382e28] pb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#92bd8d]">
                  <span>Backpack Storage ({hud.inventoryUsed}/{hud.inventoryCapacity})</span>
                  <span className="tabular-nums text-[#9d9286]">
                    {packMassKg} / {hud.gearStats.carryCapacityKg} kg
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                  {hud.inventorySlots.slice(0, hud.inventoryCapacity).map((slot, idx) => {
                    const isSel = selectedSlotIdx === idx;
                    const isDrop = dragOverInvIdx === idx;
                    const blockTile =
                      slot?.category === 'block' && typeof slot.wytexTileId === 'number'
                        ? tilePreviews[slot.wytexTileId]
                        : undefined;
                    const resolvedGearId = slot ? resolveItemGearId(slot) : null;
                    const gearDef = resolvedGearId ? getGearItem(resolvedGearId) : null;

                    return (
                      <button
                        key={`inv-${idx}`}
                        type="button"
                        draggable={Boolean(slot)}
                        onDragStart={(e) => {
                          if (!slot) return;
                          e.dataTransfer.setData('application/x-scarred-inv', String(idx));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverInvIdx(idx);
                        }}
                        onDragLeave={() => setDragOverInvIdx((cur) => (cur === idx ? null : cur))}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverInvIdx(null);
                          const fromInvRaw = e.dataTransfer.getData('application/x-scarred-inv');
                          if (fromInvRaw !== '') {
                            const fromIdx = Number(fromInvRaw);
                            if (Number.isInteger(fromIdx) && fromIdx !== idx) {
                              onMoveInventorySlot(fromIdx, idx);
                              setSelectedSlotIdx(idx);
                            }
                            return;
                          }
                          const fromGear = e.dataTransfer.getData('application/x-scarred-gear');
                          if (fromGear) {
                            onUnequipGear(fromGear as EquipmentPaneSlot, idx);
                          }
                        }}
                        onClick={() => setSelectedSlotIdx(idx)}
                        onDoubleClick={() => {
                          if (!slot) return;
                          const now = performance.now();
                          if (now - lastEquipActionAtRef.current < 180) return;
                          lastEquipActionAtRef.current = now;
                          if (gearDef) {
                            onEquipGear(idx);
                            setSelectedSlotIdx(null);
                          } else {
                            onUseInventorySlot(idx);
                          }
                        }}
                        className={`relative flex h-16 flex-col items-center justify-center rounded-[2px] border p-1 transition-colors cursor-pointer ${
                          isDrop
                            ? 'border-[#8ed188] bg-[#1e2f1e]'
                            : isSel
                              ? 'border-[#d97646] bg-[#2c1c14]'
                              : slot
                                ? 'border-[#4a3d33] bg-[#1e1916] hover:border-[#b8673e]'
                                : 'border-[#2c2520] bg-[#120f0d]'
                        }`}
                      >
                        {slot ? (
                          <>
                            {slot.vehicleKind && resolveIsoShapeForModelKind(slot.vehicleKind) ? (
                              <img
                                src={getIsometricModelIconUrl(`inv_veh_${slot.vehicleKind}`, resolveIsoShapeForModelKind(slot.vehicleKind)!)}
                                alt={slot.name}
                                className="h-9 w-9 object-contain"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            ) : blockTile ? (
                              <img
                                src={getIsometricModelIconUrl(`inv_blk_${slot.blockId ?? slot.wytexTileId}`, resolveIsoShapeForBlockName(slot.name), {
                                  tileDataUrl: blockTile,
                                })}
                                alt={slot.name}
                                className="h-9 w-9 object-contain"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            ) : (
                              <img
                                src={getIsometricItemIconUrl(
                                  slot.expansionItemId ? getExpansionIconDataUrl(slot.expansionItemId) : getItemIconUrl(slot),
                                  resolveIsoStyleForItem(slot),
                                )}
                                alt={slot.name}
                                className="h-9 w-9 object-contain"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            )}
                            <span className="mt-1 w-full truncate text-center font-mono text-[8px] text-[#e6dccd]">
                              {slot.name}
                            </span>
                            {slot.quantity > 1 && (
                              <span className="absolute right-1 top-0.5 font-mono-tabular text-[9px] font-bold text-[#e08253]">
                                ×{slot.quantity}
                              </span>
                            )}
                            {gearDef && (
                              <span
                                className="absolute left-1 top-0.5 rounded-[1px] px-1 font-mono text-[7px] font-black uppercase text-[#14100e]"
                                style={{ backgroundColor: gearDef.tintColor }}
                              >
                                {gearDef.slot.slice(0, 3)}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="font-mono-tabular text-[8px] text-[#453a32]">{idx + 1}</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Item Action Panel */}
                <div className="border border-[#44382f] bg-[#13100e] p-3">
                  {selectedItem && selectedSlotIdx !== null ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-xs font-bold text-[#f2ece0]">
                          {selectedItem.name}
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-[#98a4ad]">
                          {selectedItem.summary}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {(() => {
                          const selGearId = resolveItemGearId(selectedItem);
                          const isWearable = Boolean(selGearId && getGearItem(selGearId));
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                if (isWearable) onEquipGear(selectedSlotIdx);
                                else onUseInventorySlot(selectedSlotIdx);
                              }}
                              className="border border-[#c95a2e] bg-[#2c1c14] px-3 py-1.5 font-mono text-[10px] font-bold uppercase text-[#f5dfb0] hover:bg-[#3b2419] cursor-pointer"
                            >
                              {isWearable ? 'Equip Gear' : 'Use / Equip'}
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => {
                            onDropInventorySlot(selectedSlotIdx);
                            setSelectedSlotIdx(null);
                          }}
                          className="border border-[#753d38] bg-[#291615] px-2.5 py-1.5 font-mono text-[10px] uppercase text-[#ebb5af] hover:bg-[#3b201e] cursor-pointer"
                        >
                          Drop
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="font-mono text-[10px] text-[#7f8a94]">
                      Drag gear onto armor slots (or double-click) to equip, drag between backpack cells to organize.
                    </p>
                  )}
                </div>

                {/* Material & Forage Pouch — Grouped Ledger */}
                <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-3">
                  <div className="mb-2 flex items-center justify-between border-b border-[#2e2620] pb-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#d97646]">
                    <span>Material &amp; Forage Pouch</span>
                    <span className="font-mono-tabular text-[9px] text-[#8f8479]">Auto-linked to Workbench</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 font-mono-tabular text-[10px]">
                    {[
                      {
                        label: 'Timber & Stone',
                        rows: [
                          ['Wood', hud.pouch.wood],
                          ['Lumber', hud.pouch.lumber],
                          ['Dry Wood', hud.pouch.seasonedWood],
                          ['Sticks', hud.pouch.sticks],
                          ['Thatch', hud.pouch.thatch],
                          ['Stone', hud.pouch.stone],
                          ['Flint', hud.pouch.flint],
                          ['Glass', hud.pouch.glassPanes ?? 0],
                        ],
                      },
                      {
                        label: 'Ores & Metals',
                        rows: [
                          ['Iron', hud.pouch.iron],
                          ['Coal', hud.pouch.coal],
                          ['Copper', hud.pouch.copper ?? 0],
                          ['Tin', hud.pouch.tin ?? 0],
                          ['Sulfur', hud.pouch.sulfur ?? 0],
                          ['Lead', hud.pouch.lead],
                          ['Brass', hud.pouch.brass],
                          ['Silver', hud.pouch.silver ?? 0],
                          ['Gold', hud.pouch.gold ?? 0],
                          ['Uranium', hud.pouch.uranium ?? 0],
                        ],
                      },
                      {
                        label: 'Forage & Rations',
                        rows: [
                          ['Hemp', hud.pouch.hemp],
                          ['Yarrow', hud.pouch.yarrowHerbs],
                          ['Berries', hud.pouch.berries],
                          ['Mushrooms', hud.pouch.mushrooms],
                          ['Venison', hud.pouch.rawVenison],
                          ['Poultry', hud.pouch.rawPoultry ?? 0],
                          ['Cooked', hud.pouch.cookedMeat ?? 0],
                        ],
                      },
                      {
                        label: 'Salvage & Parts',
                        rows: [
                          ['Cloth', hud.pouch.cloth],
                          ['Hide', hud.pouch.hide],
                          ['Feathers', hud.pouch.feathers],
                          ['Fat', hud.pouch.fat],
                          ['Bone', hud.pouch.bone],
                        ],
                      },
                    ].map((group) => (
                      <div key={group.label} className="border border-[#2e2620] bg-[#181412] p-2">
                        <div className="mb-1 text-[9px] font-bold uppercase tracking-[0.14em] text-[#9d9286]">
                          {group.label}
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[#dfd5c6]">
                          {group.rows.map(([lbl, val]) => (
                            <div key={String(lbl)} className="flex items-center justify-between">
                              <span className="text-[#94887c]">{lbl}</span>
                              <span className={Number(val) > 0 ? 'font-bold text-[#ebe2d3]' : 'text-[#5b5249]'}>
                                {val}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SKILLS TAB */}
          {tab === 'skills' && (() => {
            const disc = getMaterialDiscoveryTier(hud.skills);
            const discPct = disc.next
              ? Math.min(100, Math.round((disc.score / Math.max(1, disc.next.requiredScore)) * 100))
              : 100;
            return (
              <div className="space-y-4">
                <div className="rounded-[2px] border border-[#4a3a2f] bg-[#14110f] p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#9d9286]">
                        Field Progression &middot; Tier {disc.current.tier}
                      </div>
                      <h3 className="font-display text-2xl font-bold uppercase tracking-[0.16em] text-[#f2e8d9]">
                        {disc.current.title}
                      </h3>
                    </div>
                    <span className="font-mono-tabular text-xs font-bold text-[#e08253]">
                      Score {disc.score}{disc.next ? ` / ${disc.next.requiredScore}` : ' · MAX'}
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-[1px] border border-[#3a3029] bg-[#0d0b0a]">
                    <div
                      className="h-full origin-left bg-gradient-to-r from-[#9e241b] via-[#b84a22] to-[#e08253] transition-transform"
                      style={{ transform: `scaleX(${discPct / 100})` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#a5998c]">
                    <span>
                      {disc.current.description}
                      {disc.current.bonusChance > 0 ? ` (+${Math.round(disc.current.bonusChance * 100)}% rare discovery)` : ''}
                    </span>
                    {disc.next && (
                      <span className="text-[#d97646]">
                        Next: {disc.next.title} ({disc.next.requiredScore})
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {SKILL_ORDER.map((id) => {
                    const meta = SKILL_META[id];
                    const st = hud.skills[id];
                    const pct =
                      st.level >= 10 ? 100 : Math.min(100, Math.round((st.xp / Math.max(1, st.nextLevelXp)) * 100));
                    return (
                      <div key={id} className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-3.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display text-lg font-bold uppercase tracking-[0.14em] text-[#f2e8d9]">
                            {meta.label}
                          </span>
                          <span className="font-mono-tabular text-xs font-bold" style={{ color: meta.color }}>
                            Lv. {st.level} / 10
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-[#9d9286]">{meta.description}</p>
                        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-[1px] border border-[#2c2520] bg-[#0c0a09]">
                          <div
                            className="h-full origin-left transition-transform"
                            style={{ transform: `scaleX(${pct / 100})`, backgroundColor: meta.color }}
                          />
                        </div>
                        <div className="mt-1.5 flex justify-between font-mono-tabular text-[9px] text-[#8a7e73]">
                          <span>{st.level >= 10 ? 'Mastered' : `${Math.round(st.xp)} / ${st.nextLevelXp} XP`}</span>
                          <span>{pct}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* WORKBENCH / CRAFTING TAB */}
          {tab === 'crafting' && (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#3d332c] bg-[#14110f] px-4 py-2.5">
                <div>
                  <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#9d9286]">
                    Active Workstation
                  </div>
                  <div className="font-display text-lg font-bold uppercase tracking-[0.16em] text-[#e08253]">
                    {hud.nearCraftingBench ?? 'Field Hands Only'}
                  </div>
                </div>
                <span className="font-mono text-[10px] text-[#8a7e73]">
                  {hud.nearCraftingBench
                    ? 'Bench recipes unlocked nearby.'
                    : 'Stand near a Campfire, Carpentry, Smithing, Forge, or Cooking Bench.'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'hand', 'campfire', 'carpentry', 'smithing', 'reloading', 'cooking'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCraftFilter(st)}
                    className={`rounded-[2px] border px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                      craftFilter === st
                        ? 'border-[#d15a2d] bg-[#2e1c14] text-[#f5ebdc]'
                        : 'border-[#3a3029] bg-[#14110f] text-[#9d9286] hover:border-[#6e5847] hover:text-[#ebe2d3]'
                    }`}
                  >
                    {st === 'all' ? 'All Stations' : st}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {CRAFTING_RECIPES.filter((r) => craftFilter === 'all' || r.station === craftFilter).map((recipe) => {
                  const isCreative = hud.playMode === 'creative';
                  const stationOk =
                    isCreative ||
                    recipe.station === 'hand' ||
                    (hud.nearCraftingBench ? isStationUnlocked(recipe.station, hud.nearCraftingBench) : false);
                  const canAfford = isCreative || canAffordRecipe(hud.pouch, recipe, hud.inventorySlots);
                  const craftable = stationOk && canAfford;
                  return (
                    <div
                      key={recipe.id}
                      className={`flex items-center justify-between gap-3 rounded-[2px] border p-3.5 ${
                        craftable
                          ? 'border-[#4d633b] bg-[#172013]'
                          : 'border-[#332a24] bg-[#14110f]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="truncate font-display text-base font-bold uppercase tracking-[0.1em] text-[#f2e8d9]">
                            {recipe.name}
                          </span>
                          <span className="font-mono text-[9px] uppercase text-[#c7a05d]">
                            &middot; {recipe.station}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-[#9d9286]">{recipe.description}</p>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono-tabular text-[10px]">
                          {isCreative ? (
                            <span className="text-[#a5cf8e]">Creative Mode &middot; Free</span>
                          ) : (
                            Object.entries(recipe.cost).map(([k, v]) => {
                              const have = countMaterialAvailable(hud.pouch, k as ResourceKey, hud.inventorySlots);
                              const need = v ?? 0;
                              const ok = have >= need;
                              return (
                                <span key={k} className={ok ? 'text-[#a5cf8e]' : 'text-[#d9847c]'}>
                                  {RESOURCE_LABELS[k as ResourceKey] ?? k} {have}/{need}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!craftable}
                        onClick={() => onCraft(recipe.id)}
                        className={`shrink-0 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-wider ${
                          craftable
                            ? 'scarred-primary-btn cursor-pointer'
                            : 'cursor-not-allowed rounded-[2px] border border-[#3a3029] bg-[#1c1816] text-[#756a60]'
                        }`}
                      >
                        {isCreative ? 'Craft' : !stationOk ? 'Bench' : canAfford ? 'Craft' : 'Missing'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* BIOMETRICS & CONDITION TAB */}
          {tab === 'medical' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  {
                    label: 'Blood Volume',
                    value: `${Math.round(hud.bio.bloodMl)} mL`,
                    sub: `${Math.round((hud.bio.bloodMl / 5000) * 100)}% capacity`,
                    pct: hud.bio.bloodMl / 5000,
                    color: '#d95448',
                  },
                  {
                    label: 'Core Temperature',
                    value: `${hud.bio.coreTempC.toFixed(1)}°C`,
                    sub: hud.bio.coreTempC < 35.5 ? 'Hypothermic' : hud.bio.coreTempC > 38.2 ? 'Hyperthermic' : 'Stable',
                    pct: (hud.bio.coreTempC - 32) / 9,
                    color: '#89bddb',
                  },
                  {
                    label: 'Radiation Dose',
                    value: `${hud.bio.radiationMsv.toFixed(1)} mSv`,
                    sub: `${Math.round(hud.gearStats.totalRadProtection * 100)}% suit shield`,
                    pct: Math.min(1, hud.bio.radiationMsv / 1000),
                    color: '#86db6c',
                  },
                  {
                    label: 'Energy & Hydration',
                    value: `${Math.round(hud.bio.hydration)}% H2O`,
                    sub: `${Math.round(hud.bio.calories)} kcal reserve`,
                    pct: hud.bio.hydration / 100,
                    color: '#e08253',
                  },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-3.5">
                    <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#9d9286]">
                      {stat.label}
                    </div>
                    <div className="mt-1 font-display text-2xl font-bold tracking-wide" style={{ color: stat.color }}>
                      {stat.value}
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[1px] bg-[#241e1a]">
                      <div
                        className="h-full origin-left"
                        style={{
                          transform: `scaleX(${Math.max(0.02, Math.min(1, stat.pct))})`,
                          backgroundColor: stat.color,
                        }}
                      />
                    </div>
                    <div className="mt-1 font-mono-tabular text-[9px] text-[#8a7e73]">{stat.sub}</div>
                  </div>
                ))}
              </div>

              <div className="rounded-[2px] border border-[#3a3029] bg-[#14110f] p-4">
                <div className="mb-3 flex items-center justify-between border-b border-[#2e2620] pb-1.5">
                  <h3 className="font-display text-lg font-bold uppercase tracking-[0.16em] text-[#f2e8d9]">
                    9-Zone Anatomical Condition
                  </h3>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#9d9286]">
                    Armor Rating: <strong className="text-[#9ec98d]">{Math.round(hud.gearStats.totalArmor * 100)}%</strong>
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {Object.entries(hud.bio.zones).map(([k, zn]) => {
                    const hp = Math.round(zn.hp);
                    const pct = Math.max(0, Math.min(1, hp / 100));
                    const barColor = zn.bleeding > 0 || hp < 35 ? '#d95448' : hp < 70 ? '#d99e48' : '#74a86e';
                    return (
                      <div key={k} className="rounded-[2px] border border-[#332a24] bg-[#191513] p-3">
                        <div className="flex items-baseline justify-between">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#c7bbb0]">
                            {k.replace(/([A-Z])/g, ' $1')}
                          </span>
                          <span className="font-mono-tabular text-xs font-bold text-[#f2e8d9]">{hp}/100</span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-[1px] bg-[#0e0c0b]">
                          <div
                            className="h-full origin-left"
                            style={{ transform: `scaleX(${pct})`, backgroundColor: barColor }}
                          />
                        </div>
                        <div className="mt-1.5 flex items-center gap-3 font-mono text-[9px] uppercase">
                          {zn.bleeding > 0 ? (
                            <span className="font-bold text-[#eb6358]">Bleeding</span>
                          ) : zn.fractured ? (
                            <span className="font-bold text-[#e6a44e]">Fractured</span>
                          ) : (
                            <span className="text-[#789668]">Intact</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
