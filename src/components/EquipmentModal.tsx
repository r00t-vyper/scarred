import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Award,
  Backpack,
  Flag,
  Hammer,
  HeartPulse,
  RotateCw,
  Save,
  Watch,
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
import { getBackpackStorageInfo, resolveItemGearId } from '../sim/inventory';
import { getExpansionIconDataUrl } from '../engine/proceduralAssets';
import { PLAYER_OUTFIT_COLORS } from '../sim/netProtocol';
import { TEAM_DEFINITIONS, getTeamColorHex, type CustomTeamDef, type TeamId } from '../sim/teams';
import { SKILL_META, SkillId, getMaterialDiscoveryTier } from '../sim/progression';
import { HudSnapshot } from '../sim/uiTypes';
import { UI_ASSETS } from '../sim/uiAssetPaths';
import { DecodedWytexArchive } from '../sim/wytex';
import { PlayerRig } from '../engine/playerRig';
import { TeamFlagEditorModal } from './TeamFlagEditorModal';

const EQUIP_SLOT_SILHOUETTE: Record<EquipmentPaneSlot, string> = {
  head: UI_ASSETS.eqHead,
  face: UI_ASSETS.eqFace,
  vest: UI_ASSETS.eqVest,
  jacket: UI_ASSETS.eqJacket,
  undersuit: UI_ASSETS.eqUndersuit,
  pants: UI_ASSETS.eqPants,
  boots: UI_ASSETS.eqBoots,
  backpack: UI_ASSETS.eqBackpack,
  watch: UI_ASSETS.eqWatch,
  trinket1: UI_ASSETS.eqTrinket,
  trinket2: UI_ASSETS.eqTrinket,
  trinket3: UI_ASSETS.eqTrinket,
  trinket4: UI_ASSETS.eqTrinket,
};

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
  onSelectHotbarIndex?: (idx: number) => void;
  onOpenMoreItems?: () => void;
  onCreateCustomTeam?: (team: CustomTeamDef) => void;
  onJoinCustomTeam?: (teamId: string | null) => void;
  onUpdateCustomTeam?: (team: CustomTeamDef) => void;
  onSaveCharacter: () => void;
  onSaveWorld: () => void;
  onSortInventory?: () => void;
  onAutoStackInventory?: () => void;
  onSplitInventorySlot?: (slotIdx: number) => void;
  onClose: () => void;
}

type ModalTab = 'equipment' | 'skills' | 'crafting' | 'medical' | 'team';

const SKILL_ORDER: SkillId[] = [
  'endurance',
  'zombies',
  'hunting',
  'woodcutting',
  'crafting',
  'cooking',
  'perception',
];

const LEFT_GEAR_ORDER: EquipmentPaneSlot[] = [
  'head',
  'face',
  'vest',
  'jacket',
  'pants',
  'undersuit',
  'boots',
  'backpack',
];

const RIGHT_GEAR_ORDER: EquipmentPaneSlot[] = [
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
  onSelectHotbarIndex,
  onOpenMoreItems,
  onCreateCustomTeam,
  onJoinCustomTeam,
  onUpdateCustomTeam,
  onSaveCharacter,
  onSaveWorld,
  onSortInventory,
  onAutoStackInventory,
  onSplitInventorySlot,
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
  const previewYawRef = useRef(0.32);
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
    const width = Math.max(160, mount.clientWidth || 220);
    const height = Math.max(170, mount.clientHeight || 200);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mount.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
    camera.position.set(0, 1.06, 3.45);
    camera.lookAt(0, 0.92, 0);

    const hemi = new THREE.HemisphereLight(0xd9e8f5, 0x3b3228, 1.2);
    const key = new THREE.DirectionalLight(0xffe7c4, 1.7);
    key.position.set(2.2, 3.5, 2.8);
    const rim = new THREE.DirectionalLight(0x88b4db, 0.65);
    rim.position.set(-2.5, 1.8, -2.2);
    scene.add(hemi, key, rim);

    const pedestalGeo = new THREE.CylinderGeometry(0.6, 0.66, 0.07, 20);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x222930,
      roughness: 0.85,
      metalness: 0.15,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.035;
    scene.add(pedestal);

    const rig = new PlayerRig({
      seed: hud.worldSeed || 137,
      outfitHex: hud.playerOutfitHex,
      gear: gearSig,
      showShadow: false,
      appearance: hud.playerAppearance,
    });
    const activeTeamObj = hud.activeCustomTeamId
      ? (hud.customTeams ?? []).find((t) => t.id === hud.activeCustomTeamId)
      : null;
    if (activeTeamObj) {
      rig.setTeamEmblem(activeTeamObj.primaryHex, activeTeamObj.emblemPixels);
    } else {
      rig.setTeamColor(getTeamColorHex(hud.playerTeam));
    }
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
      const h = Math.max(140, Math.round(entry.contentRect.height));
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
        previewYawRef.current += isSoftwareGl ? 0.032 : 0.014;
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

  // Update live equipped gear / outfit color / team emblem / appearance without rebuilding WebGL context
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rig.applyGear(gearSig, hud.playerOutfitHex);
    if (hud.playerAppearance) rig.setAppearance(hud.playerAppearance);
    const activeTeamObj = hud.activeCustomTeamId
      ? (hud.customTeams ?? []).find((t) => t.id === hud.activeCustomTeamId)
      : null;
    if (activeTeamObj) {
      rig.setTeamEmblem(activeTeamObj.primaryHex, activeTeamObj.emblemPixels);
    } else {
      rig.setTeamColor(getTeamColorHex(hud.playerTeam));
    }
    rig.setNvgActive(Boolean(hud.nvgOn));
    rig.setHeldItem(heldItemKey, activeAttachments);
  }, [
    gearSig,
    hud.playerOutfitHex,
    hud.playerAppearance,
    hud.playerTeam,
    hud.activeCustomTeamId,
    hud.customTeams,
    hud.nvgOn,
    heldItemKey,
    activeAttachments,
  ]);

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

  const stealthPct = useMemo(
    () => Math.round((1 - hud.gearStats.stealthMult) * 100),
    [hud.gearStats.stealthMult],
  );

  const renderGearCard = (paneSlot: EquipmentPaneSlot, compact = false) => {
    const meta = EQUIPMENT_PANE_SLOT_META[paneSlot];
    const inst = hud.equippedGear[paneSlot];
    const def = inst ? getGearItem(inst.gearId) : null;
    const durPct =
      inst && inst.maxDurability > 0
        ? Math.max(0, Math.min(1, inst.durability / inst.maxDurability))
        : 1;
    const isDropHighlight = dragOverGearSlot === paneSlot;
    const packInfo =
      paneSlot === 'backpack' && def
        ? getBackpackStorageInfo(
            {
              id: 'eq_bag',
              code: def.id,
              name: def.name,
              category: 'equipable',
              quantity: 1,
              maxStack: 1,
              iconColor: def.tintColor,
              iconGlyph: 'BAG',
              summary: '',
              gearId: def.id,
              backpackBonusSlots: def.storageBonus ?? 12,
              containedItems: hud.inventorySlots.slice(12),
            },
            def.storageBonus ?? 12,
          )
        : null;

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
        className={`scarred-gear-card flex w-full items-center gap-2 text-left cursor-pointer ${
          compact ? 'px-2 py-1.5 min-h-[54px]' : 'px-2 py-1.5 min-h-[62px]'
        } ${isDropHighlight ? 'border-[#f09552]! brightness-125' : ''}`}
      >
        <div
          className={`flex shrink-0 items-center justify-center rounded-[2px] border border-[#564d45] bg-[#161311] shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)] ${
            compact ? 'h-9 w-9' : 'h-11 w-11'
          }`}
        >
          {def ? (
            <img
              src={getIsometricItemIconUrl(
                getItemIconUrl({ gearId: def.id, code: def.id, category: 'equipable' }),
                'armor',
              )}
              alt={def.name}
              className="h-8 w-8 object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
          ) : (
            <img
              src={EQUIP_SLOT_SILHOUETTE[paneSlot]}
              alt={meta.label}
              className={`${compact ? 'h-7 w-7' : 'h-8 w-8'} object-contain opacity-65`}
              style={{ imageRendering: 'pixelated' }}
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono text-[8.5px] font-bold uppercase tracking-[0.12em] text-[#c7b9a6]">
              {meta.label}
            </span>
            {packInfo && (
              <span
                className={`font-mono-tabular text-[8px] font-bold uppercase ${
                  packInfo.isFull
                    ? 'text-[#f06e5c]'
                    : packInfo.isEmpty
                      ? 'text-[#9b9187]'
                      : 'text-[#9fd694]'
                }`}
              >
                {packInfo.label}
              </span>
            )}
          </div>
          <div
            className={`truncate font-sans text-[11px] font-semibold leading-tight ${
              def ? 'text-[#f5ede0]' : 'text-[#8c8175]'
            }`}
          >
            {def ? def.name : 'Empty'}
          </div>
          <div className="mt-1.5 scarred-bar-track h-[6px] w-full">
            {def && (
              <div
                className={`h-full origin-left ${
                  durPct < 0.3
                    ? 'bg-[#c94b3e]'
                    : packInfo
                      ? packInfo.isFull
                        ? 'bg-[#d85545]'
                        : 'scarred-bar-fill-hp'
                      : 'scarred-bar-fill-hp'
                }`}
                style={{
                  transform: `scaleX(${Math.max(0.04, packInfo ? packInfo.pct / 100 : durPct)})`,
                }}
              />
            )}
          </div>
        </div>
      </button>
    );
  };

  const renderHotbarIcon = (slot: HudSnapshot['hotbar'][number]) => {
    if (slot.kind === 'empty_hand') {
      return (
        <img
          src={getItemIconUrl({ category: 'melee', code: 'empty_hand' })}
          alt="Hand"
          className="h-7 w-7 object-contain"
          style={{ imageRendering: 'pixelated' }}
        />
      );
    }
    if (slot.kind === 'block' && slot.blockId !== undefined) {
      const tile =
        typeof slot.wytexTileId === 'number' ? tilePreviews[slot.wytexTileId] : undefined;
      if (tile) {
        return (
          <img
            src={getIsometricModelIconUrl(`hb_blk_${slot.blockId}`, resolveIsoShapeForBlockName(slot.label), {
              tileDataUrl: tile,
            })}
            alt={slot.label}
            className="h-7 w-7 object-contain"
            style={{ imageRendering: 'pixelated' }}
          />
        );
      }
    }
    const code = slot.expansionItemId ?? slot.foodItemKey ?? slot.cookwareId ?? slot.vehicleKind ?? slot.id;
    const url =
      slot.kind === 'weapon' && slot.weaponCode
        ? getItemIconUrl({ weaponCode: slot.weaponCode, category: 'weapon', code: slot.weaponCode })
        : slot.kind === 'melee' && slot.meleeId
          ? getItemIconUrl({ meleeId: slot.meleeId, category: 'melee', code: slot.meleeId })
          : slot.kind === 'medkit'
            ? getItemIconUrl({ category: 'medical', code })
            : slot.kind === 'food'
              ? getItemIconUrl({ category: 'food', code })
              : getItemIconUrl({ category: 'misc', code });
    const isoStyle = slot.kind === 'weapon' ? 'weapon' : slot.kind === 'food' ? 'food' : 'item';
    return (
      <img
        src={getIsometricItemIconUrl(url, isoStyle)}
        alt={slot.label}
        className="h-7 w-7 object-contain"
        style={{ imageRendering: 'pixelated' }}
      />
    );
  };

  const pouchGroups = [
    {
      label: 'TIMBER & STONE',
      rows: [
        ['Wood', hud.pouch.wood],
        ['Stone', hud.pouch.stone],
        ['Sticks', hud.pouch.sticks],
        ['Glass', hud.pouch.glassPanes ?? 0],
      ],
    },
    {
      label: 'ORES & METALS',
      rows: [
        ['Iron', hud.pouch.iron],
        ['Coal', hud.pouch.coal],
        ['Copper', hud.pouch.copper ?? 0],
        ['Lead', hud.pouch.lead],
      ],
    },
    {
      label: 'FORAGE & RATIONS',
      rows: [
        ['Hemp', hud.pouch.hemp],
        ['Venison', hud.pouch.rawVenison],
        ['Berries', hud.pouch.berries],
        ['Cooked', hud.pouch.cookedMeat ?? 0],
      ],
    },
    {
      label: 'SALVAGE & PARTS',
      rows: [
        ['Cloth', hud.pouch.cloth],
        ['Bone', hud.pouch.bone],
        ['Feathers', hud.pouch.feathers],
        ['Hide', hud.pouch.hide],
      ],
    },
  ];

  // Always render full 18x2 (36 slots) matching the reference Survival Kit layout
  const displaySlotCount = Math.max(36, Math.ceil(hud.inventoryCapacity / 18) * 18);

  return (
    <div
      className="fixed inset-0 z-35 flex items-center justify-center bg-[#090706]/82 p-2 sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Survivor Equipment and Field Kit"
    >
      <div className="scarred-kit-frame flex max-h-[calc(100vh-16px)] w-full max-w-[1260px] flex-col overflow-hidden text-[#ebe2d3]">
        {/* TOP WEATHERED STEEL & RUST HEADER */}
        <div className="scarred-kit-header flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
          <div>
            <h2 className="font-display text-2xl sm:text-[28px] font-bold uppercase leading-none tracking-[0.1em] text-[#f5ecd9] hud-text-shadow">
              Survival Kit &amp; Loadout
            </h2>
            <p className="mt-0.5 font-mono-tabular text-[11px] font-medium text-[#d6cab8] hud-text-shadow">
              {hud.characterName} &middot; {hud.worldName} &middot; {packMassKg} / {hud.gearStats.carryCapacityKg} kg
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSaveCharacter}
              className="scarred-btn-iron flex items-center gap-1.5 px-3 py-1.5 font-display text-sm font-bold uppercase tracking-wider text-[#f3eadb] cursor-pointer"
              title="Save Character Profile Separately"
            >
              <Save className="h-3.5 w-3.5 text-[#d4b898]" />
              Save Char
            </button>
            <button
              type="button"
              onClick={onSaveWorld}
              className="scarred-btn-iron flex items-center gap-1.5 px-3 py-1.5 font-display text-sm font-bold uppercase tracking-wider text-[#f3eadb] cursor-pointer"
              title="Save World State Separately"
            >
              <Save className="h-3.5 w-3.5 text-[#d97c44]" />
              Save World
            </button>
            <button
              type="button"
              onClick={onClose}
              className="scarred-btn-iron flex flex-col items-center justify-center px-2.5 py-1 leading-tight font-mono text-[9px] font-bold uppercase text-[#f0e5d4] cursor-pointer"
              title="Close [Tab] / [Esc]"
            >
              <span className="text-[11px] font-black tracking-wider">ESC</span>
              <span className="text-[7.5px] text-[#b8aa98]">[TAB]</span>
            </button>
          </div>
        </div>

        {/* 5-TAB RIVETED NAVIGATION BAR */}
        <div role="tablist" aria-label="Field Kit tabs" className="grid grid-cols-5 gap-1.5 bg-[#24201c] px-3 pt-2 border-b-2 border-[#7b5236]">
          {[
            { id: 'equipment' as const, label: 'Equipment', icon: Backpack },
            { id: 'skills' as const, label: 'Skills', icon: Award },
            { id: 'crafting' as const, label: 'Workbench', icon: Hammer },
            { id: 'medical' as const, label: 'Biometrics', icon: HeartPulse },
            { id: 'team' as const, label: 'Team & Flag', icon: Flag },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`${active ? 'scarred-kit-tab-active -mb-[2px]' : 'scarred-kit-tab'} flex items-center justify-center gap-1.5 py-1.5 font-display text-sm font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-[#ffe6c4]' : 'text-[#b5a799]'}`} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* MAIN CONTENT AREA */}
        <div className="scarred-scroll flex-1 overflow-y-auto bg-[#2a2521] p-2.5 sm:p-3">
          {tab === 'equipment' && (
            <div className="flex flex-col gap-2.5">
              {/* UPPER 4-COLUMN LOADOUT SECTION */}
              <div className="scarred-kit-section grid grid-cols-1 gap-2.5 p-2.5 lg:grid-cols-[minmax(336px,1.42fr)_minmax(240px,1.02fr)_minmax(196px,0.82fr)_minmax(184px,0.74fr)]">
                {/* COL 1: 2x4 Armor & Gear Grid + Dye/Armband Strip */}
                <div className="flex flex-col gap-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    {LEFT_GEAR_ORDER.map((slot) => renderGearCard(slot, false))}
                  </div>
                  <div className="scarred-gear-card mt-0.5 grid grid-cols-2 gap-2 px-2 py-1.5">
                    <div>
                      <div className="font-mono text-[8px] font-bold uppercase tracking-[0.1em] text-[#b8aa98]">
                        Base Shirt Dye
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {PLAYER_OUTFIT_COLORS.slice(0, 5).map((c) => {
                          const active = (hud.playerOutfitHex & 0xffffff) === (c.hex & 0xffffff);
                          return (
                            <button
                              key={`mini_${c.id}`}
                              type="button"
                              title={c.label}
                              aria-label={`Outfit color ${c.label}`}
                              onClick={() => onSelectOutfitHex(c.hex)}
                              className={`h-3.5 w-3.5 rounded-[1px] border cursor-pointer ${
                                active ? 'border-[#fff0cf] ring-1 ring-[#d97c44]' : 'border-[#3a3129]'
                              }`}
                              style={{ backgroundColor: c.css }}
                            />
                          );
                        })}
                      </div>
                    </div>
                    <div className="border-l border-[#473f37] pl-2">
                      <div className="flex items-center justify-between font-mono text-[8px] font-bold uppercase tracking-[0.1em] text-[#b8aa98]">
                        <span>Team Armband</span>
                        <button
                          type="button"
                          onClick={() => setTab('team')}
                          className="text-[#e08a4c] hover:underline cursor-pointer"
                          title="Open 16×16 Team & Flag Editor"
                        >
                          Edit
                        </button>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          data-testid="team-select-none"
                          onClick={() => onSelectTeam(null)}
                          className={`h-3.5 rounded-[1px] border px-1 font-mono text-[7px] font-bold uppercase cursor-pointer ${
                            !hud.playerTeam
                              ? 'border-[#fff0cf] bg-[#3a3028] text-[#f5e3ba]'
                              : 'border-[#3e342c] bg-[#161311] text-[#8d8276]'
                          }`}
                        >
                          None
                        </button>
                        {TEAM_DEFINITIONS.slice(0, 4).map((t) => {
                          const active = hud.playerTeam === t.id;
                          return (
                            <button
                              key={`mini_${t.id}`}
                              type="button"
                              data-testid={`team-select-${t.id}`}
                              title={`Join ${t.label} Team`}
                              onClick={() => onSelectTeam(t.id)}
                              className={`h-3.5 w-3.5 rounded-[1px] border cursor-pointer ${
                                active ? 'border-[#fff0cf] ring-1 ring-white/70' : 'border-[#3a3129]'
                              }`}
                              style={{ backgroundColor: t.css }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* COL 2: Center 3D Loadout Preview */}
                <div className="scarred-gear-card flex flex-col justify-between p-2">
                  <div className="flex items-center justify-between font-mono text-[8.5px] font-bold uppercase tracking-[0.12em] text-[#c7b9a6]">
                    <span>3D Loadout Preview</span>
                    <span className="flex items-center gap-1 text-[#e08a4c]">
                      <RotateCw className="h-2.5 w-2.5" />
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
                    className="my-1 h-[182px] w-full rounded-[2px] border border-[#443b33] bg-[#161311]/70 cursor-grab active:cursor-grabbing"
                  />
                  <div className="border-t border-[#473f37] pt-1.5">
                    <div className="flex items-center justify-between font-mono text-[8px] font-bold uppercase text-[#b8aa98]">
                      <span>Base Shirt Dye</span>
                      <span className="text-[#8d8276]">8 Presets</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      {PLAYER_OUTFIT_COLORS.map((c) => {
                        const active = (hud.playerOutfitHex & 0xffffff) === (c.hex & 0xffffff);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            title={c.label}
                            onClick={() => onSelectOutfitHex(c.hex)}
                            className={`h-4 flex-1 rounded-[1px] border cursor-pointer ${
                              active ? 'border-[#fff0cf] ring-1 ring-[#d97c44]' : 'border-[#3e342c]'
                            }`}
                            style={{ backgroundColor: c.css }}
                          />
                        );
                      })}
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 border-t border-[#3b342d] pt-1.5 font-mono-tabular text-[9.5px]">
                      <div className="flex justify-between">
                        <span className="text-[#a89b8d]">Armor</span>
                        <span className="font-bold text-[#8fc487]">{Math.round(hud.gearStats.totalArmor * 100)}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#a89b8d]">Rad Res</span>
                        <span className="font-bold text-[#96db7b]">{Math.round(hud.gearStats.totalRadProtection * 100)}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#a89b8d]">Warmth</span>
                        <span className="font-bold text-[#e0824c]">+{hud.gearStats.totalCloBonus.toFixed(1)} Clo</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#a89b8d]">Speed</span>
                        <span className="font-bold text-[#ebe4d8]">{Math.round(hud.gearStats.speedMult * 100)}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#a89b8d]">Stealth</span>
                        <span className="font-bold text-[#a2c5db]">
                          {stealthPct >= 0 ? `+${stealthPct}%` : `${stealthPct}%`}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#a89b8d]">Pack Cap</span>
                        <span className="font-bold text-[#f2ece0]">{hud.inventoryCapacity} Slots</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* COL 3: Watch + 4 Stacked Trinket Cards */}
                <div className="flex flex-col gap-1.5">
                  {RIGHT_GEAR_ORDER.map((slot) => renderGearCard(slot, true))}
                </div>

                {/* COL 4: Riveted STATS Summary Plate */}
                <div className="scarred-gear-card flex flex-col justify-between p-2.5">
                  <div>
                    <div className="border-b border-[#4e453d] pb-1 font-display text-sm font-bold uppercase tracking-[0.14em] text-[#e6d9c6]">
                      Stats
                    </div>
                    <div className="mt-2 space-y-1.5 font-mono-tabular text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#b0a395]">Weight</span>
                        <span className="font-bold text-[#f4ede0]">
                          {packMassKg.toFixed(1)} / {hud.gearStats.carryCapacityKg} kg
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#b0a395]">Armor</span>
                        <span className="font-bold text-[#8fc487]">
                          {Math.round(hud.gearStats.totalArmor * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#b0a395]">Rad Res</span>
                        <span className="font-bold text-[#96db7b]">
                          {Math.round(hud.gearStats.totalRadProtection * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#b0a395]">Warmth</span>
                        <span className="font-bold text-[#e0824c]">
                          +{hud.gearStats.totalCloBonus.toFixed(1)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#b0a395]">Speed</span>
                        <span className="font-bold text-[#f4ede0]">
                          {Math.round(hud.gearStats.speedMult * 100)}%
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 border-t border-[#473f37] pt-2">
                    <div className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase text-[#e08a4c]">
                      <Watch className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {hud.equipables.watchEquipped
                          ? `DAY ${hud.dayCount} · ${hud.timeOfDayStr}`
                          : 'NO WRISTWATCH'}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[8.5px] uppercase text-[#a3988c]">
                      {hud.equipables.watchEquipped ? hud.moonPhase.name : 'Equip watch slot'}
                    </div>
                  </div>
                </div>
              </div>

              {/* MIDDLE FULL-WIDTH BACKPACK STORAGE + HOTBAR */}
              <div className="scarred-kit-section px-3 py-2">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display text-sm font-bold uppercase tracking-[0.14em] text-[#e6d9c6]">
                    Backpack Storage{' '}
                    <span className="font-mono-tabular text-xs font-semibold text-[#e08a4c]">
                      ({hud.inventoryUsed} / {hud.inventoryCapacity} SLOTS)
                    </span>
                  </div>
                  {selectedItem && selectedSlotIdx !== null ? (
                    <div className="flex items-center gap-2">
                      <span className="max-w-[220px] truncate font-mono text-[10px] font-bold text-[#f2e8d9]">
                        {selectedItem.name}
                      </span>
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
                            className="scarred-btn-rust px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase cursor-pointer"
                          >
                            {isWearable ? 'Equip' : 'Use'}
                          </button>
                        );
                      })()}
                      {onSplitInventorySlot && selectedItem.quantity > 1 && (
                        <button
                          type="button"
                          onClick={() => onSplitInventorySlot(selectedSlotIdx)}
                          className="scarred-btn-iron px-2 py-0.5 font-mono text-[9px] font-bold uppercase cursor-pointer"
                        >
                          Split
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onDropInventorySlot(selectedSlotIdx);
                          setSelectedSlotIdx(null);
                        }}
                        className="scarred-btn-iron border-[#8c4238]! px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#f0b4ac] cursor-pointer"
                      >
                        Drop
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {onAutoStackInventory && (
                        <button
                          type="button"
                          onClick={onAutoStackInventory}
                          className="scarred-btn-iron px-2 py-0.5 font-mono text-[9px] font-bold uppercase cursor-pointer"
                        >
                          Stack
                        </button>
                      )}
                      {onSortInventory && (
                        <button
                          type="button"
                          onClick={onSortInventory}
                          className="scarred-btn-iron px-2 py-0.5 font-mono text-[9px] font-bold uppercase cursor-pointer"
                        >
                          Sort
                        </button>
                      )}
                      <span className="font-mono text-[9px] text-[#9b8f82]">
                        Double-click or drag gear to equip
                      </span>
                    </div>
                  )}
                </div>

                {/* 18-Column Minecraft-Style Compact Square Grid (2 rows = 36 slots!) */}
                <div className="grid grid-cols-9 gap-1 lg:grid-cols-[repeat(18,minmax(0,1fr))]">
                  {Array.from({ length: displaySlotCount }, (_, idx) => {
                    const locked = idx >= hud.inventoryCapacity;
                    const slot = locked ? null : hud.inventorySlots[idx] ?? null;
                    const isSel = selectedSlotIdx === idx && !locked;
                    const isDrop = dragOverInvIdx === idx && !locked;
                    const blockTile =
                      slot?.category === 'block' && typeof slot.wytexTileId === 'number'
                        ? tilePreviews[slot.wytexTileId]
                        : undefined;
                    const resolvedGearId = slot ? resolveItemGearId(slot) : null;
                    const gearDef = resolvedGearId ? getGearItem(resolvedGearId) : null;
                    const isBackpackItem = Boolean(
                      slot && (slot.equipKind === 'backpack' || gearDef?.slot === 'backpack'),
                    );
                    const bagInfo =
                      isBackpackItem && slot
                        ? getBackpackStorageInfo(slot, gearDef?.storageBonus ?? 12)
                        : null;

                    return (
                      <button
                        key={`inv-${idx}`}
                        type="button"
                        disabled={locked}
                        draggable={Boolean(slot)}
                        onDragStart={(e) => {
                          if (!slot) return;
                          e.dataTransfer.setData('application/x-scarred-inv', String(idx));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          if (locked) return;
                          e.preventDefault();
                          setDragOverInvIdx(idx);
                        }}
                        onDragLeave={() => setDragOverInvIdx((cur) => (cur === idx ? null : cur))}
                        onDrop={(e) => {
                          if (locked) return;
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
                        onClick={() => !locked && setSelectedSlotIdx(idx)}
                        onDoubleClick={() => {
                          if (!slot || locked) return;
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
                        title={
                          locked
                            ? 'Equip a larger backpack to unlock this slot'
                            : bagInfo
                              ? `${slot?.name} · Storage: ${bagInfo.label}`
                              : slot
                                ? `${slot.name}${slot.quantity > 1 ? ` (×${slot.quantity})` : ''}`
                                : `Slot ${idx + 1}`
                        }
                        className={`group relative flex aspect-square items-center justify-center p-0.5 transition-colors ${
                          locked
                            ? 'rounded-[2px] border border-[#3d352e] bg-[#191512]/80 opacity-65 shadow-[inset_0_1px_2px_rgba(0,0,0,0.85)] cursor-not-allowed'
                            : isSel || isDrop
                              ? 'scarred-slot-active cursor-pointer'
                              : 'scarred-slot hover:border-[#d97c44] cursor-pointer'
                        }`}
                      >
                        {slot ? (
                          <>
                            {bagInfo && (
                              <div className="pointer-events-none absolute -top-9 left-1/2 z-30 hidden w-24 -translate-x-1/2 border border-[#6a5b4c] bg-[#120f0d]/95 p-1 text-left shadow-lg group-hover:block">
                                <div className="flex items-center justify-between font-mono text-[8px] font-bold uppercase text-[#d8cbb9]">
                                  <span>Bag</span>
                                  <span
                                    className={
                                      bagInfo.isFull
                                        ? 'text-[#f06e5c]'
                                        : bagInfo.isEmpty
                                          ? 'text-[#9b9187]'
                                          : 'text-[#8fd488]'
                                    }
                                  >
                                    {bagInfo.label}
                                  </span>
                                </div>
                                <div className="mt-0.5 h-1.5 w-full overflow-hidden border border-[#3d332c] bg-[#0a0807]">
                                  <div
                                    className="h-full"
                                    style={{
                                      width: `${bagInfo.pct}%`,
                                      backgroundColor: bagInfo.isFull
                                        ? '#d85545'
                                        : bagInfo.pct > 70
                                          ? '#e0a244'
                                          : '#6cb866',
                                    }}
                                  />
                                </div>
                              </div>
                            )}
                            {slot.vehicleKind && resolveIsoShapeForModelKind(slot.vehicleKind) ? (
                              <img
                                src={getIsometricModelIconUrl(
                                  `inv_veh_${slot.vehicleKind}`,
                                  resolveIsoShapeForModelKind(slot.vehicleKind)!,
                                )}
                                alt={slot.name}
                                className="h-[82%] w-[82%] object-contain"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            ) : blockTile ? (
                              <img
                                src={getIsometricModelIconUrl(
                                  `inv_blk_${slot.blockId ?? slot.wytexTileId}`,
                                  resolveIsoShapeForBlockName(slot.name),
                                  { tileDataUrl: blockTile },
                                )}
                                alt={slot.name}
                                className="h-[82%] w-[82%] object-contain"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            ) : (
                              <img
                                src={getIsometricItemIconUrl(
                                  slot.expansionItemId
                                    ? getExpansionIconDataUrl(slot.expansionItemId)
                                    : getItemIconUrl(slot),
                                  resolveIsoStyleForItem(slot),
                                )}
                                alt={slot.name}
                                className="h-[82%] w-[82%] object-contain"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            )}
                            {slot.quantity > 1 && (
                              <span className="absolute bottom-0 right-0.5 font-mono-tabular text-[9px] font-extrabold leading-none text-[#fff2d6] hud-text-shadow">
                                ×{slot.quantity}
                              </span>
                            )}
                          </>
                        ) : (
                          !locked && (
                            <span className="h-1 w-1 rounded-full bg-[#3f3731]" aria-hidden="true" />
                          )
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Centered Hotbar Row */}
                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 border-t border-[#3b342d] pt-2">
                  <span className="mr-1 font-display text-xs font-bold uppercase tracking-[0.14em] text-[#c9bba8]">
                    Hotbar
                  </span>
                  {Array.from({ length: 9 }, (_, hIdx) => {
                    const hs = hud.hotbar[hIdx];
                    const active = hIdx === hud.activeHotbarIndex;
                    return (
                      <button
                        key={`kit-hb-${hIdx}`}
                        type="button"
                        onClick={() => onSelectHotbarIndex?.(hIdx)}
                        title={hs ? `[${hIdx + 1}] ${hs.label}` : `[${hIdx + 1}] Empty`}
                        className={`${
                          active ? 'scarred-slot-active' : 'scarred-slot hover:border-[#d97c44]'
                        } flex h-10 w-10 items-center justify-center cursor-pointer`}
                      >
                        {hs ? renderHotbarIcon(hs) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* BOTTOM FULL-WIDTH MATERIAL & FORAGE POUCH */}
              <div className="scarred-kit-section px-3 py-2">
                <div className="mb-1.5 flex items-center justify-between font-display text-xs font-bold uppercase tracking-[0.14em]">
                  <span className="text-[#e6d9c6]">
                    Material &amp; Forage Pouch{' '}
                    <span className="text-[#a89b8d]">(Auto-Linked to Workbench)</span>
                  </span>
                  <span className="font-mono text-[9.5px] uppercase text-[#c7b9a6]">
                    {hud.moonPhase.name}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  {pouchGroups.map((group) => (
                    <div
                      key={group.label}
                      className="rounded-[2px] border border-[#4a4138] bg-[#161311]/75 px-2.5 py-1.5 font-mono-tabular text-[10px]"
                    >
                      <div className="mb-1 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#f0dec2]">
                        {group.label}
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                        {group.rows.map(([lbl, val]) => (
                          <div key={String(lbl)} className="flex items-center justify-between">
                            <span className="text-[#a3978a]">{lbl}</span>
                            <span
                              className={
                                Number(val) > 0 ? 'font-bold text-[#f4ede0]' : 'text-[#665c53]'
                              }
                            >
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
          )}

          {/* SKILLS TAB */}
          {tab === 'skills' && (() => {
            const disc = getMaterialDiscoveryTier(hud.skills);
            const discPct = disc.next
              ? Math.min(100, Math.round((disc.score / Math.max(1, disc.next.requiredScore)) * 100))
              : 100;
            return (
              <div className="space-y-3">
                <div className="scarred-kit-section p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#b0a395]">
                        Field Progression &middot; Tier {disc.current.tier}
                      </div>
                      <h3 className="font-display text-2xl font-bold uppercase tracking-[0.14em] text-[#f4eadb]">
                        {disc.current.title}
                      </h3>
                    </div>
                    <span className="font-mono-tabular text-xs font-bold text-[#e08253]">
                      Score {disc.score}
                      {disc.next ? ` / ${disc.next.requiredScore}` : ' · MAX'}
                    </span>
                  </div>
                  <div className="mt-2.5 scarred-bar-track h-2.5 w-full">
                    <div
                      className="scarred-bar-fill-rust h-full origin-left transition-transform"
                      style={{ transform: `scaleX(${discPct / 100})` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#b8aa98]">
                    <span>
                      {disc.current.description}
                      {disc.current.bonusChance > 0
                        ? ` (+${Math.round(disc.current.bonusChance * 100)}% rare discovery)`
                        : ''}
                    </span>
                    {disc.next && (
                      <span className="text-[#e08a4c]">
                        Next: {disc.next.title} ({disc.next.requiredScore})
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {SKILL_ORDER.map((id) => {
                    const meta = SKILL_META[id];
                    const st = hud.skills[id];
                    const pct =
                      st.level >= 10
                        ? 100
                        : Math.min(100, Math.round((st.xp / Math.max(1, st.nextLevelXp)) * 100));
                    return (
                      <div key={id} className="scarred-gear-card p-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display text-lg font-bold uppercase tracking-[0.12em] text-[#f2e8d9]">
                            {meta.label}
                          </span>
                          <span
                            className="font-mono-tabular text-xs font-bold"
                            style={{ color: meta.color }}
                          >
                            Lv. {st.level} / 10
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-[#b0a395]">
                          {meta.description}
                        </p>
                        <div className="mt-2 scarred-bar-track h-2 w-full">
                          <div
                            className="h-full origin-left transition-transform"
                            style={{ transform: `scaleX(${pct / 100})`, backgroundColor: meta.color }}
                          />
                        </div>
                        <div className="mt-1 flex justify-between font-mono-tabular text-[9px] text-[#9b8f82]">
                          <span>
                            {st.level >= 10
                              ? 'Mastered'
                              : `${Math.round(st.xp)} / ${st.nextLevelXp} XP`}
                          </span>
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
            <div className="space-y-3">
              <div className="scarred-kit-section flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div>
                  <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#b0a395]">
                    Active Workstation
                  </div>
                  <div className="font-display text-lg font-bold uppercase tracking-[0.14em] text-[#e08a4c]">
                    {hud.nearCraftingBench ?? 'Field Hands Only'}
                  </div>
                </div>
                <span className="font-mono text-[10px] text-[#a3978a]">
                  {hud.nearCraftingBench
                    ? 'Bench recipes unlocked nearby.'
                    : 'Stand near a Campfire, Carpentry, Smithing, Forge, or Cooking Bench.'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'hand', 'campfire', 'carpentry', 'smithing', 'reloading', 'cooking'] as const).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setCraftFilter(st)}
                      className={`${
                        craftFilter === st ? 'scarred-btn-rust' : 'scarred-btn-iron text-[#c7b9a6]'
                      } px-3 py-1 font-display text-xs font-bold uppercase tracking-wider cursor-pointer`}
                    >
                      {st === 'all' ? 'All Stations' : st}
                    </button>
                  ),
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {CRAFTING_RECIPES.filter((r) => craftFilter === 'all' || r.station === craftFilter).map(
                  (recipe) => {
                    const isCreative = hud.playMode === 'creative';
                    const stationOk =
                      isCreative ||
                      recipe.station === 'hand' ||
                      (hud.nearCraftingBench
                        ? isStationUnlocked(recipe.station, hud.nearCraftingBench)
                        : false);
                    const canAfford =
                      isCreative || canAffordRecipe(hud.pouch, recipe, hud.inventorySlots);
                    const craftable = stationOk && canAfford;
                    return (
                      <div
                        key={recipe.id}
                        className={`scarred-gear-card flex items-center justify-between gap-3 p-3 ${
                          craftable ? 'border-[#6f9447]!' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="truncate font-display text-base font-bold uppercase tracking-[0.1em] text-[#f2e8d9]">
                              {recipe.name}
                            </span>
                            <span className="font-mono text-[9px] uppercase text-[#d9a441]">
                              &middot; {recipe.station}
                            </span>
                          </div>
                          <p className="mt-0.5 font-mono text-[10px] text-[#b0a395]">
                            {recipe.description}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono-tabular text-[10px]">
                            {isCreative ? (
                              <span className="text-[#a5cf8e]">Creative Mode &middot; Free</span>
                            ) : (
                              Object.entries(recipe.cost).map(([k, v]) => {
                                const have = countMaterialAvailable(
                                  hud.pouch,
                                  k as ResourceKey,
                                  hud.inventorySlots,
                                );
                                const need = v ?? 0;
                                const ok = have >= need;
                                return (
                                  <span
                                    key={k}
                                    className={ok ? 'text-[#a5cf8e]' : 'text-[#eb8e85]'}
                                  >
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
                          className={`shrink-0 px-3.5 py-2 font-display text-xs font-bold uppercase tracking-wider ${
                            craftable
                              ? 'scarred-primary-btn cursor-pointer'
                              : 'scarred-btn-iron opacity-50 cursor-not-allowed'
                          }`}
                        >
                          {isCreative ? 'Craft' : !stationOk ? 'Bench' : canAfford ? 'Craft' : 'Missing'}
                        </button>
                      </div>
                    );
                  },
                )}
              </div>
            </div>
          )}

          {/* BIOMETRICS & CONDITION TAB */}
          {tab === 'medical' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                    sub:
                      hud.bio.coreTempC < 35.5
                        ? 'Hypothermic'
                        : hud.bio.coreTempC > 38.2
                          ? 'Hyperthermic'
                          : 'Stable',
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
                  <div key={stat.label} className="scarred-gear-card p-3">
                    <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#b0a395]">
                      {stat.label}
                    </div>
                    <div
                      className="mt-1 font-display text-2xl font-bold tracking-wide"
                      style={{ color: stat.color }}
                    >
                      {stat.value}
                    </div>
                    <div className="mt-2 scarred-bar-track h-1.5 w-full">
                      <div
                        className="h-full origin-left"
                        style={{
                          transform: `scaleX(${Math.max(0.02, Math.min(1, stat.pct))})`,
                          backgroundColor: stat.color,
                        }}
                      />
                    </div>
                    <div className="mt-1 font-mono-tabular text-[9px] text-[#9b8f82]">
                      {stat.sub}
                    </div>
                  </div>
                ))}
              </div>

              <div className="scarred-kit-section p-3.5">
                <div className="mb-2.5 flex items-center justify-between border-b border-[#443b33] pb-1.5">
                  <h3 className="font-display text-lg font-bold uppercase tracking-[0.14em] text-[#f2e8d9]">
                    9-Zone Anatomical Condition
                  </h3>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#b0a395]">
                    Armor Rating:{' '}
                    <strong className="text-[#9ec98d]">
                      {Math.round(hud.gearStats.totalArmor * 100)}%
                    </strong>
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {Object.entries(hud.bio.zones).map(([k, zn]) => {
                    const hp = Math.round(zn.hp);
                    const pct = Math.max(0, Math.min(1, hp / 100));
                    const barColor =
                      zn.bleeding > 0 || hp < 35
                        ? '#d95448'
                        : hp < 70
                          ? '#d99e48'
                          : '#74a86e';
                    return (
                      <div key={k} className="scarred-gear-card p-2.5">
                        <div className="flex items-baseline justify-between">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#d8cbb9]">
                            {k.replace(/([A-Z])/g, ' $1')}
                          </span>
                          <span className="font-mono-tabular text-xs font-bold text-[#f2e8d9]">
                            {hp}/100
                          </span>
                        </div>
                        <div className="mt-1.5 scarred-bar-track h-2 w-full">
                          <div
                            className="h-full origin-left"
                            style={{ transform: `scaleX(${pct})`, backgroundColor: barColor }}
                          />
                        </div>
                        <div className="mt-1 flex items-center gap-3 font-mono text-[9px] uppercase">
                          {zn.bleeding > 0 ? (
                            <span className="font-bold text-[#eb6358]">Bleeding</span>
                          ) : zn.fractured ? (
                            <span className="font-bold text-[#e6a44e]">Fractured</span>
                          ) : (
                            <span className="text-[#8fc487]">Intact</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'team' && (
            <div className="mx-auto max-w-3xl">
              <TeamFlagEditorModal
                embedded
                playerName={hud.characterName}
                playerId={hud.mpJoinAddress ? 'mp_self' : 'local'}
                teams={hud.customTeams ?? []}
                activeTeamId={hud.activeCustomTeamId ?? null}
                onCreateTeam={(t) => onCreateCustomTeam?.(t)}
                onJoinTeam={(id) => onJoinCustomTeam?.(id)}
                onUpdateActiveTeam={(t) => onUpdateCustomTeam?.(t)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
