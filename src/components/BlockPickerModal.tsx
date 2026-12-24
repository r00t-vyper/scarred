import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BROWSER_TABS,
  BrowserEntry,
  BrowserTabDef,
  BrowserTabId,
  buildUnifiedCreativeCatalog,
} from '../sim/creativeBrowserCatalog';
import { getBlockCatalogItem } from '../sim/catalog';
import {
  getIsometricItemIconUrl,
  getIsometricModelIconUrl,
  prewarmIsometricItemIcons,
  resolveIsoShapeForBlockName,
  resolveIsoShapeForModelKind,
  resolveIsoStyleForItem,
  subscribeIsoIconReady,
} from '../sim/isoIcons';
import { getItemIconUrl } from '../sim/itemIcons';
import { getExpansionIconDataUrl } from '../engine/proceduralAssets';
import { HudSnapshot } from '../sim/uiTypes';
import { DecodedWytexArchive } from '../sim/wytex';

const COLS = 9;
const ROWS = 6;
const PAGE_SLOTS = COLS * ROWS; // 54 visible slots per viewport, matching Minecraft 9×6 grid

export interface BlockPickerModalProps {
  hud: HudSnapshot;
  wytexArchive: DecodedWytexArchive | null;
  tilePreviews: string[];
  selectedBlockId: number;
  onSelectBlock: (blockId: number) => void;
  onGrantCatalogItem: (catalogItemId: number) => void;
  onGrantExpansionItem: (expansionId: string, quantity?: number) => void;
  onGrantDirectItem: (payload:
    | { kind: 'block'; blockId: number; qty?: number }
    | { kind: 'weapon'; weaponCode: string; label?: string }
    | { kind: 'melee'; meleeId: any }
    | { kind: 'gear'; gearId: string }
    | { kind: 'attachment'; attachmentId: string }
    | { kind: 'cookware'; cookwareId: any }
    | { kind: 'light'; lightId: any }
    | { kind: 'ammo'; ammoKey: any; qty?: number }
    | { kind: 'medical'; effectKind: any; qty?: number }
    | { kind: 'bedroll' }
  ) => void;
  onSpawnModel: (modelGroup: 'prop' | 'furniture' | 'workbench' | 'vehicle', modelKind: string, label: string) => void;
  onUseInventorySlot: (slotIdx: number) => void;
  onRemoveInventorySlot?: (slotIdx: number) => void;
  onRemoveHotbarItem?: (hotbarIdx: number) => void;
  onOpenAdmin?: () => void;
  onMenuClick?: (variant: 'category' | 'tab' | 'page') => void;
  onClose: () => void;
}

const iconCache = new Map<string, string>();

function resolveBrowserIcon(
  entry: BrowserEntry,
  tilePreviews: string[],
): string {
  // 1. Isometric diagonal 3D icons for all spawned models (doors, trapdoors, vehicles, props, furniture, workbenches)
  if (entry.action.kind === 'model') {
    const isoShape = resolveIsoShapeForModelKind(entry.action.modelKind);
    if (isoShape) {
      return getIsometricModelIconUrl(entry.uid, isoShape, { baseHex: entry.badgeColor });
    }
  }

  // 2. Isometric diagonal 3D block cube icons (warps real block texture tile onto 3 shaded faces)
  //    Do NOT cache in outer iconCache because tile Image decoding is async on first frame.
  if (entry.action.kind === 'voxel_block') {
    const isoShape = resolveIsoShapeForBlockName(entry.name);
    const tileUrl = entry.wytexTileId !== undefined ? tilePreviews[entry.wytexTileId] : undefined;
    return getIsometricModelIconUrl(entry.uid, isoShape, {
      tileDataUrl: tileUrl,
      baseHex: entry.badgeColor,
    });
  }

  const cached = iconCache.get(entry.uid);
  if (cached) return cached;

  let url = '';
  if (entry.expansionIconId) {
    url = getExpansionIconDataUrl(entry.expansionIconId);
  } else if (entry.wytexTileId !== undefined && tilePreviews[entry.wytexTileId]) {
    url = tilePreviews[entry.wytexTileId];
  }

  if (!url) {
    if (entry.action.kind === 'gear') {
      url = getItemIconUrl({ gearId: entry.action.gearId, code: entry.action.gearId, category: 'equipable' }, entry.action.gearId);
    } else if (entry.action.kind === 'attachment') {
      url = getItemIconUrl(entry.itemIconKey ?? 'att_optic', entry.action.attachmentId);
    } else if (entry.action.kind === 'weapon') {
      url = getItemIconUrl({ kind: 'weapon', weaponCode: entry.action.weaponCode, code: entry.action.weaponCode }, entry.action.weaponCode);
    } else if (entry.itemIconKey) {
      url = getItemIconUrl(entry.itemIconKey, entry.action.kind === 'catalog' ? entry.uid : undefined);
    } else {
      url = getItemIconUrl({ code: entry.name.toLowerCase().replace(/\s+/g, '_') }, entry.uid);
    }
  }

  if (url) {
    const isoUrl = getIsometricItemIconUrl(
      url,
      resolveIsoStyleForItem({
        category:
          entry.action.kind === 'gear'
            ? 'equipable'
            : entry.action.kind === 'attachment'
              ? 'attachment'
              : entry.action.kind === 'weapon'
                ? 'weapon'
                : entry.tab === 'food_drink'
                  ? 'food'
                  : undefined,
        gearId: entry.action.kind === 'gear' ? entry.action.gearId : undefined,
        weaponCode: entry.action.kind === 'weapon' ? entry.action.weaponCode : undefined,
        attachmentId: entry.action.kind === 'attachment' ? entry.action.attachmentId : undefined,
        code: entry.itemIconKey ?? entry.uid,
        name: entry.name,
      }),
    );
    if (isoUrl !== url) iconCache.set(entry.uid, isoUrl);
    return isoUrl;
  }
  return url;
}

let catalogPrewarmedKey = '';

export function prewarmCreativeCatalogIsoIcons(tilePreviews: string[]): void {
  if (typeof document === 'undefined') return;
  const key = `${tilePreviews.length}`;
  if (catalogPrewarmedKey === key && tilePreviews.length > 0) return;
  catalogPrewarmedKey = key;
  const entries = buildUnifiedCreativeCatalog();
  const pendingItems: Array<{ srcUrl: string; style: ReturnType<typeof resolveIsoStyleForItem> }> = [];
  for (const entry of entries) {
    if (entry.action.kind === 'model' || entry.action.kind === 'voxel_block') {
      resolveBrowserIcon(entry, tilePreviews);
      continue;
    }
    let url = '';
    if (entry.expansionIconId) {
      url = getExpansionIconDataUrl(entry.expansionIconId);
    } else if (entry.wytexTileId !== undefined && tilePreviews[entry.wytexTileId]) {
      url = tilePreviews[entry.wytexTileId];
    }
    if (!url) {
      if (entry.action.kind === 'gear') {
        url = getItemIconUrl({ gearId: entry.action.gearId, code: entry.action.gearId, category: 'equipable' }, entry.action.gearId);
      } else if (entry.action.kind === 'attachment') {
        url = getItemIconUrl(entry.itemIconKey ?? 'att_optic', entry.action.attachmentId);
      } else if (entry.action.kind === 'weapon') {
        url = getItemIconUrl({ kind: 'weapon', weaponCode: entry.action.weaponCode, code: entry.action.weaponCode }, entry.action.weaponCode);
      } else if (entry.itemIconKey) {
        url = getItemIconUrl(entry.itemIconKey, entry.action.kind === 'catalog' ? entry.uid : undefined);
      } else {
        url = getItemIconUrl({ code: entry.name.toLowerCase().replace(/\s+/g, '_') }, entry.uid);
      }
    }
    if (url) {
      pendingItems.push({
        srcUrl: url,
        style: resolveIsoStyleForItem({
          category:
            entry.action.kind === 'gear'
              ? 'equipable'
              : entry.action.kind === 'attachment'
                ? 'attachment'
                : entry.action.kind === 'weapon'
                  ? 'weapon'
                  : entry.tab === 'food_drink'
                    ? 'food'
                    : undefined,
          gearId: entry.action.kind === 'gear' ? entry.action.gearId : undefined,
          weaponCode: entry.action.kind === 'weapon' ? entry.action.weaponCode : undefined,
          attachmentId: entry.action.kind === 'attachment' ? entry.action.attachmentId : undefined,
          code: entry.itemIconKey ?? entry.uid,
          name: entry.name,
        }),
      });
    }
  }
  prewarmIsometricItemIcons(pendingItems);
}

function resolveTabIcon(
  tab: BrowserTabDef,
  tilePreviews: string[],
): string {
  if (tab.id === 'models_vehicles') {
    return getIsometricModelIconUrl('tab_models_vehicles', 'vehicle_moped');
  }
  if (tab.iconBlockId !== undefined) {
    const catItem = getBlockCatalogItem(tab.iconBlockId);
    const tileId = catItem?.voxelBlock?.wytexTileId;
    const tileUrl = tileId !== undefined ? tilePreviews[tileId] : undefined;
    if (tileUrl) {
      const shape = catItem?.name ? resolveIsoShapeForBlockName(catItem.name) : 'block';
      return getIsometricModelIconUrl(`tab_blk_${tab.iconBlockId}`, shape, { tileDataUrl: tileUrl });
    }
    return getIsometricItemIconUrl(getItemIconUrl(tab.iconKey), 'item');
  }
  const tabStyle =
    tab.id === 'firearms' ||
    tab.id === 'ammunition' ||
    tab.id === 'explosives' ||
    tab.id === 'melee_tools' ||
    tab.id === 'cat_weapons_ammo' ||
    tab.id === 'cat_tools'
      ? 'weapon'
      : tab.id === 'food_drink' || tab.id === 'cat_food'
        ? 'food'
        : tab.id === 'armor_gear' || tab.id === 'cat_clothing'
          ? 'armor'
          : tab.id === 'weapon_mods'
            ? 'mod'
            : 'item';
  return getIsometricItemIconUrl(getItemIconUrl(tab.iconKey), tabStyle);
}

/** SCARRED pixel-art rust / steel / iron utility helpers (zero CSS blur). */
const HL_PANEL_CLASS = 'scarred-panel';
const HL_SLOT_CLASS = 'scarred-slot';
const HL_SLOT_SELECTED_CLASS = 'scarred-slot-active';
const HL_ARROW_BTN_CLASS = 'scarred-btn-iron';

export const BlockPickerModal: React.FC<BlockPickerModalProps> = ({
  hud,
  tilePreviews,
  selectedBlockId,
  onSelectBlock,
  onGrantCatalogItem,
  onGrantExpansionItem,
  onGrantDirectItem,
  onSpawnModel,
  onUseInventorySlot,
  onRemoveInventorySlot,
  onRemoveHotbarItem,
  onOpenAdmin,
  onMenuClick,
  onClose,
}) => {
  const isCreative = hud.playMode === 'creative' && !hud.mpConnected;
  const [page, setPage] = useState<0 | 1>(0);
  const [activeTabId, setActiveTabId] = useState<BrowserTabId>('building_blocks');
  const [searchQuery, setSearchQuery] = useState('');
  const [scrollRow, setScrollRow] = useState(0);
  const [lastActionBanner, setLastActionBanner] = useState<string>('');
  const [, setIsoTick] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeIsoIconReady(() => {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        setIsoTick((t) => t + 1);
      }, 120);
    });
    return () => {
      unsub();
      if (timer !== null) clearTimeout(timer);
    };
  }, []);
  const wheelAccumRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipTitleRef = useRef<HTMLDivElement | null>(null);
  const tooltipSubRef = useRef<HTMLDivElement | null>(null);
  const tooltipDescRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingThumbRef = useRef(false);

  // Build unified index ONCE — zero lag on tab switch or hover
  const allEntries = useMemo(() => buildUnifiedCreativeCatalog(), []);

  // Deduplicated pool for Search tab (no duplicate all_blocks copies)
  const searchPool = useMemo(() => {
    const seen = new Set<string>();
    return allEntries.filter((e) => {
      if (e.tab === 'all_blocks') return false;
      const key = `${e.name.toLowerCase()}|${e.action.kind}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [allEntries]);

  const byTab = useMemo(() => {
    const map = new Map<BrowserTabId, BrowserEntry[]>();
    for (const e of allEntries) {
      let arr = map.get(e.tab);
      if (!arr) {
        arr = [];
        map.set(e.tab, arr);
      }
      arr.push(e);
    }
    return map;
  }, [allEntries]);

  const topTabs = useMemo(() => BROWSER_TABS.filter((t) => t.page === page && t.row === 'top'), [page]);
  const bottomTabs = useMemo(() => BROWSER_TABS.filter((t) => t.page === page && t.row === 'bottom'), [page]);
  const activeTabDef = useMemo(
    () => BROWSER_TABS.find((t) => t.id === activeTabId && t.page === page) ?? BROWSER_TABS.find((t) => t.id === activeTabId) ?? BROWSER_TABS[0],
    [activeTabId, page],
  );

  // Filtered entries for current tab
  const currentEntries = useMemo<BrowserEntry[]>(() => {
    if (activeTabId === 'live_hotbar') {
      return [];
    }
    if (activeTabId === 'search') {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return searchPool;
      return searchPool.filter((e) => e.searchText.includes(q));
    }
    return byTab.get(activeTabId) ?? [];
  }, [activeTabId, searchQuery, searchPool, byTab]);

  const totalRows = Math.max(ROWS, Math.ceil(currentEntries.length / COLS));
  const maxScrollRow = Math.max(0, totalRows - ROWS);
  const clampedScrollRow = Math.min(scrollRow, maxScrollRow);

  // Only render the exact 9×6 visible window (54 DOM nodes!) for 100% locked 60 FPS even over 2,000+ items
  const visibleSlice = useMemo(() => {
    const start = clampedScrollRow * COLS;
    return currentEntries.slice(start, start + PAGE_SLOTS);
  }, [currentEntries, clampedScrollRow]);

  useEffect(() => {
    setScrollRow(0);
    if (activeTabId === 'search') {
      setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [activeTabId, searchQuery]);

  // Zero-rerender floating Minecraft tooltip
  const showTooltip = useCallback((ev: React.MouseEvent, title: string, subtitle: string, desc: string) => {
    const tip = tooltipRef.current;
    if (!tip) return;
    if (tooltipTitleRef.current) tooltipTitleRef.current.textContent = title;
    if (tooltipSubRef.current) tooltipSubRef.current.textContent = subtitle;
    if (tooltipDescRef.current) tooltipDescRef.current.textContent = desc;
    const x = Math.min(window.innerWidth - 260, ev.clientX + 16);
    const y = Math.min(window.innerHeight - 110, ev.clientY + 14);
    tip.style.transform = `translate3d(${Math.max(8, x)}px, ${Math.max(8, y)}px, 0)`;
    tip.style.opacity = '1';
  }, []);

  const hideTooltip = useCallback(() => {
    if (tooltipRef.current) tooltipRef.current.style.opacity = '0';
  }, []);

  const handleEntryClick = useCallback((entry: BrowserEntry) => {
    onMenuClick?.('tab');
    const a = entry.action;
    if (a.kind === 'voxel_block') {
      if (isCreative) {
        onGrantDirectItem({ kind: 'block', blockId: a.blockId, qty: 64 });
      } else {
        onSelectBlock(a.blockId);
      }
      setLastActionBanner(`Selected ${entry.name}${isCreative ? ' (×64 added)' : ''}`);
      return;
    }

    if (a.kind === 'expansion') {
      if (isCreative) {
        onGrantExpansionItem(a.expansionId, a.qty);
        setLastActionBanner(`Added ${entry.name}${a.qty > 1 ? ` ×${a.qty}` : ''}`);
      } else if (a.mappedBlockId !== undefined) {
        onSelectBlock(a.mappedBlockId);
        setLastActionBanner(`Selected ${entry.name}`);
      } else {
        setLastActionBanner(`${entry.name} — craft or scavenge in Survival`);
      }
      return;
    }

    if (!isCreative) {
      setLastActionBanner(`${entry.name} — switch to Creative to spawn items`);
      return;
    }

    if (a.kind === 'model') {
      onSpawnModel(a.modelGroup, a.modelKind, a.label);
      setLastActionBanner(`Spawned 3D model: ${a.label}`);
      return;
    }
    if (a.kind === 'catalog') {
      onGrantCatalogItem(a.catalogId);
      setLastActionBanner(`Added ${entry.name}`);
      return;
    }
    if (a.kind === 'weapon') {
      onGrantDirectItem({ kind: 'weapon', weaponCode: a.weaponCode, label: a.label });
    } else if (a.kind === 'melee') {
      onGrantDirectItem({ kind: 'melee', meleeId: a.meleeId });
    } else if (a.kind === 'gear') {
      onGrantDirectItem({ kind: 'gear', gearId: a.gearId });
    } else if (a.kind === 'attachment') {
      onGrantDirectItem({ kind: 'attachment', attachmentId: a.attachmentId });
    } else if (a.kind === 'cookware') {
      onGrantDirectItem({ kind: 'cookware', cookwareId: a.cookwareId });
    } else if (a.kind === 'light') {
      onGrantDirectItem({ kind: 'light', lightId: a.lightId });
    } else if (a.kind === 'ammo') {
      onGrantDirectItem({ kind: 'ammo', ammoKey: a.ammoKey, qty: a.qty });
    } else if (a.kind === 'medical') {
      onGrantDirectItem({ kind: 'medical', effectKind: a.effectKind, qty: a.qty });
    } else if (a.kind === 'bedroll') {
      onGrantDirectItem({ kind: 'bedroll' });
    }
    setLastActionBanner(`Added ${entry.name}`);
  }, [isCreative, onGrantCatalogItem, onGrantDirectItem, onGrantExpansionItem, onMenuClick, onSelectBlock, onSpawnModel]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.stopPropagation();
    if (maxScrollRow <= 0) return;
    wheelAccumRef.current += e.deltaY;
    const threshold = 36;
    if (Math.abs(wheelAccumRef.current) < threshold) return;
    const steps = Math.trunc(wheelAccumRef.current / threshold);
    wheelAccumRef.current -= steps * threshold;
    if (steps === 0) return;
    setScrollRow((prev) => Math.max(0, Math.min(maxScrollRow, prev + (steps > 0 ? Math.min(3, steps) : Math.max(-3, steps)))));
  }, [maxScrollRow]);

  const updateThumbFromPointer = useCallback((clientY: number) => {
    const track = trackRef.current;
    if (!track || maxScrollRow <= 0) return;
    const rect = track.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    setScrollRow(Math.round(frac * maxScrollRow));
  }, [maxScrollRow]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (draggingThumbRef.current) updateThumbFromPointer(e.clientY);
    };
    const onUp = () => {
      draggingThumbRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [updateThumbFromPointer]);

  const thumbHeightPct = maxScrollRow <= 0 ? 100 : Math.max(14, (ROWS / totalRows) * 100);
  const thumbTopPct = maxScrollRow <= 0 ? 0 : (clampedScrollRow / maxScrollRow) * (100 - thumbHeightPct);

  const renderTabButton = (tab: BrowserTabDef) => {
    const isActive = activeTabId === tab.id;
    const isTop = tab.row === 'top';
    const iconUrl = resolveTabIcon(tab, tilePreviews);
    return (
      <button
        key={`${tab.row}_${tab.id}`}
        type="button"
        title={tab.label}
        aria-label={tab.label}
        aria-pressed={isActive}
        onClick={() => {
          onMenuClick?.('category');
          setActiveTabId(tab.id);
        }}
        onMouseMove={(e) => showTooltip(e, tab.label, `${tab.id === 'search' ? 'Filter everything' : `${(byTab.get(tab.id)?.length ?? 0)} entries`}`, 'Click to browse this category')}
        onMouseLeave={hideTooltip}
        className={`relative flex h-[50px] flex-1 min-w-0 shrink-0 items-center justify-center cursor-pointer select-none transition-transform duration-75 ${
          isActive ? 'scarred-btn-rust' : 'scarred-btn-iron'
        } ${
          isActive && isTop ? '-translate-y-[2px]' : isActive && !isTop ? 'translate-y-[2px]' : ''
        } ${
          tab.separated ? 'ml-[12px]' : ''
        }`}
        style={{
          zIndex: isActive ? 20 : 5,
        }}
      >
        <img
          src={iconUrl}
          alt={tab.label}
          className="h-7 w-7 object-contain pointer-events-none"
          style={{ imageRendering: 'pixelated' }}
          draggable={false}
        />
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090706]/78 p-3 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Creative Item Browser"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex flex-col items-center">
        {/* Top Pagination Bar: <   1 / 2   > */}
        <div className="mb-3 flex w-[548px] max-w-[96vw] items-center justify-between">
          <button
            type="button"
            onClick={() => {
              onMenuClick?.('page');
              setPage(0);
              setActiveTabId('building_blocks');
            }}
            aria-label="Previous Page"
            className={`${HL_ARROW_BTN_CLASS} flex h-10 w-10 items-center justify-center font-mono text-lg font-bold text-[#e8dfd0] cursor-pointer`}
          >
            &lt;
          </button>

          <div
            className="scarred-hud-plate px-4 py-1 font-mono text-base font-bold tracking-[0.22em] text-[#e8dfd0]"
          >
            <span className="text-[#e08253]">{page + 1}</span> / 2
          </div>

          <button
            type="button"
            onClick={() => {
              onMenuClick?.('page');
              setPage(1);
              setActiveTabId('all_blocks');
            }}
            aria-label="Next Page"
            className={`${HL_ARROW_BTN_CLASS} flex h-10 w-10 items-center justify-center font-mono text-lg font-bold text-[#e8dfd0] cursor-pointer`}
          >
            &gt;
          </button>
        </div>

        {/* Top Tab Row (sticks up above panel edge) */}
        <div className="flex w-[548px] max-w-[96vw] items-end gap-[4px] px-0">
          {topTabs.map(renderTabButton)}
        </div>

        {/* Main SCARRED Pixel-Art Rust Inventory Frame */}
        <div
          className={`${HL_PANEL_CLASS} relative w-[548px] max-w-[96vw] p-[14px]`}
          onWheel={handleWheel}
        >
          {/* Category Title & Optional Search Input */}
          <div className="mb-2 flex h-7 items-center justify-between gap-2 px-0.5">
            <h2 className="truncate font-display text-[16px] font-bold uppercase tracking-[0.12em] text-[#ebe2d3]">
              {activeTabDef.label}
              {activeTabId !== 'live_hotbar' && (
                <span className="ml-2 text-[11px] font-normal tracking-normal text-[#90857a]">
                  ({currentEntries.length})
                </span>
              )}
            </h2>

            <div className="flex items-center gap-2">
              {activeTabId === 'search' ? (
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search items & blocks..."
                  className="scarred-bar-track h-6 w-56 px-2 font-mono text-[12px] text-[#f2e8d9] outline-none placeholder:text-[#8f8479] focus:border-[#d97646]"
                />
              ) : (
                <>
                  {lastActionBanner && (
                    <span className="max-w-[155px] truncate font-mono text-[10px] font-semibold text-[#74a86e]">
                      {lastActionBanner}
                    </span>
                  )}
                  {activeTabId !== 'all_blocks' && (
                    <button
                      type="button"
                      onClick={() => {
                        onMenuClick?.('tab');
                        setActiveTabId('all_blocks');
                      }}
                      title="Browse every single placeable block type"
                      className={`${HL_ARROW_BTN_CLASS} shrink-0 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#f0c472] cursor-pointer`}
                    >
                      All ({byTab.get('all_blocks')?.length ?? 0})
                    </button>
                  )}
                </>
              )}
              {hud.playMode === 'creative' && onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  title="Admin Commands (Time, Weather, Teleport, Godmode, Invisibility)"
                  aria-label="Open Creative Admin Commands"
                  className={`${HL_ARROW_BTN_CLASS} flex h-6 w-6 cursor-pointer items-center justify-center font-mono text-[13px] font-bold text-[#f0c472]`}
                >
                  ⚙
                </button>
              )}
              {activeTabId !== 'search' && (
                <button
                  type="button"
                  onClick={onClose}
                  className="scarred-btn-steel px-2 py-0.5 font-mono text-[10px] font-bold text-[#f2ece0] cursor-pointer"
                >
                  ESC
                </button>
              )}
            </div>
          </div>

          {/* 9×6 Slot Grid + Tactical Vertical Scrollbar */}
          {activeTabId === 'live_hotbar' ? (
            <div className="flex gap-2">
              <div className="grid flex-1 grid-cols-9 gap-[3px] border border-[#382e28] bg-[#100d0c] p-[3px]">
                {Array.from({ length: PAGE_SLOTS }).map((_, i) => {
                  const inv = hud.inventorySlots[i] ?? null;
                  const isHand = Boolean(inv && (inv.meleeId === 'empty_hand' || inv.code === 'empty_hand' || inv.code === 'slot_empty_hand'));
                  const canRemove = Boolean(inv && !isHand && onRemoveInventorySlot);
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={!inv}
                      onClick={() => {
                        if (!inv) return;
                        if (canRemove && onRemoveInventorySlot) {
                          onRemoveInventorySlot(i);
                          setLastActionBanner(`Removed ${inv.name}`);
                        } else if (!isHand) {
                          onUseInventorySlot(i);
                          setLastActionBanner(`Used ${inv.name}`);
                        }
                      }}
                      onMouseMove={(e) => {
                        if (inv) {
                          showTooltip(
                            e,
                            inv.name,
                            `Slot ${i + 1} · ×${inv.quantity}`,
                            canRemove ? `${inv.summary} — Click to remove` : inv.summary,
                          );
                        }
                      }}
                      onMouseLeave={hideTooltip}
                      className={`${HL_SLOT_CLASS} group relative flex h-[46px] w-full min-w-0 items-center justify-center overflow-hidden cursor-pointer disabled:cursor-default ${
                        canRemove ? 'hover:border-[#d95848]' : 'hover:border-[#8a6d56]'
                      }`}
                    >
                      {inv && (
                        <>
                          <img
                            src={
                              inv.vehicleKind && resolveIsoShapeForModelKind(inv.vehicleKind)
                                ? getIsometricModelIconUrl(`inv_veh_${inv.vehicleKind}`, resolveIsoShapeForModelKind(inv.vehicleKind)!)
                                : inv.expansionItemId
                                  ? getIsometricItemIconUrl(
                                      getExpansionIconDataUrl(inv.expansionItemId),
                                      inv.category === 'weapon' ? 'weapon' : inv.category === 'food' ? 'food' : inv.category === 'equipable' ? 'armor' : 'item',
                                    )
                                  : inv.category === 'block'
                                    ? getIsometricModelIconUrl(`inv_blk_${inv.blockId ?? inv.code}`, resolveIsoShapeForBlockName(inv.name), { tileDataUrl: inv.wytexTileId !== undefined ? tilePreviews[inv.wytexTileId] : undefined })
                                    : getIsometricItemIconUrl(
                                        getItemIconUrl(inv),
                                        inv.category === 'weapon' ? 'weapon' : inv.category === 'food' ? 'food' : inv.category === 'equipable' ? 'armor' : 'item',
                                      )
                            }
                            alt={inv.name}
                            className="h-9 w-9 object-contain pointer-events-none"
                            style={{ imageRendering: 'pixelated' }}
                            draggable={false}
                          />
                          {canRemove && (
                            <span className="pointer-events-none absolute top-0.5 right-1 font-mono text-[9px] font-bold text-[#d95848] opacity-0 group-hover:opacity-100">
                              ×
                            </span>
                          )}
                          {inv.quantity > 1 && (
                            <span
                              className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[10px] font-bold text-[#e07d4c]"
                              style={{ textShadow: '1px 1px 0 #080a0d' }}
                            >
                              {inv.quantity}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              <div
                className="relative w-[34px] shrink-0"
                style={{
                  backgroundColor: '#13100e',
                  border: '1px solid #382e28',
                }}
              />
            </div>
          ) : (
            <div className="flex gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-9 gap-[3px] border border-[#382e28] bg-[#100d0c] p-[3px]">
                {Array.from({ length: PAGE_SLOTS }).map((_, i) => {
                  const entry = visibleSlice[i];
                  if (!entry) {
                    return <div key={`slot_${i}`} className={`${HL_SLOT_CLASS} h-[46px] w-full min-w-0`} />;
                  }
                  const isSelected =
                    (entry.action.kind === 'voxel_block' && entry.action.blockId === selectedBlockId) ||
                    (entry.action.kind === 'expansion' && entry.action.mappedBlockId === selectedBlockId);
                  const iconUrl = resolveBrowserIcon(entry, tilePreviews);
                  return (
                    <button
                      key={`slot_${i}`}
                      type="button"
                      onClick={() => handleEntryClick(entry)}
                      onMouseMove={(e) => showTooltip(e, entry.name, entry.subtitle, entry.summary)}
                      onMouseLeave={hideTooltip}
                      className={`${isSelected ? HL_SLOT_SELECTED_CLASS : HL_SLOT_CLASS} group relative flex h-[46px] w-full min-w-0 items-center justify-center overflow-hidden active:brightness-95 cursor-pointer`}
                    >
                      <img
                        src={iconUrl}
                        alt={entry.name}
                        width={36}
                        height={36}
                        className="h-8 w-8 object-contain pointer-events-none"
                        style={{ imageRendering: 'pixelated' }}
                        draggable={false}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Tactical Rusted Scrollbar Track & Clamped Draggable Thumb */}
              <div
                ref={trackRef}
                onMouseDown={(e) => {
                  draggingThumbRef.current = true;
                  updateThumbFromPointer(e.clientY);
                }}
                className="scarred-bar-track relative w-[28px] shrink-0 cursor-pointer overflow-hidden"
              >
                <div
                  className="scarred-bar-fill-rust absolute left-[2px] right-[2px] flex flex-col justify-center gap-[3px] px-[4px] border border-[#e0864c]"
                  style={{
                    top: `${thumbTopPct}%`,
                    height: `${Math.max(14, thumbHeightPct)}%`,
                    opacity: maxScrollRow > 0 ? 1 : 0.35,
                  }}
                >
                  <div className="h-[1px] w-full bg-[#ffe6c4]/60" />
                  <div className="h-[1px] w-full bg-[#ffe6c4]/60" />
                  <div className="h-[1px] w-full bg-[#ffe6c4]/60" />
                </div>
              </div>
            </div>
          )}

          {/* Bottom Quick-Hotbar Strip (9 live slots, click any non-hand item to remove it) */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="grid flex-1 grid-cols-9 gap-[3px] border border-[#382e28] bg-[#100d0c] p-[3px]">
              {Array.from({ length: 9 }).map((_, idx) => {
                const hSlot = hud.hotbar[idx];
                const isActiveHot = idx === hud.activeHotbarIndex;
                const isHand = Boolean(
                  hSlot && (hSlot.kind === 'empty_hand' || hSlot.id === 'slot_empty_hand'),
                );
                const hasItem = Boolean(hSlot);
                const canRemoveHot = Boolean(hasItem && !isHand && onRemoveHotbarItem);
                const imgSrc = hSlot
                  ? hSlot.vehicleKind && resolveIsoShapeForModelKind(hSlot.vehicleKind)
                    ? getIsometricModelIconUrl(`hot_veh_${hSlot.vehicleKind}`, resolveIsoShapeForModelKind(hSlot.vehicleKind)!)
                    : hSlot.expansionItemId
                      ? getIsometricItemIconUrl(
                          getExpansionIconDataUrl(hSlot.expansionItemId),
                          hSlot.kind === 'weapon' ? 'weapon' : hSlot.kind === 'food' ? 'food' : 'item',
                        )
                      : hSlot.kind === 'block'
                        ? getIsometricModelIconUrl(`hot_blk_${hSlot.blockId ?? hSlot.id}`, resolveIsoShapeForBlockName(hSlot.label), { tileDataUrl: hSlot.wytexTileId !== undefined ? tilePreviews[hSlot.wytexTileId] : undefined })
                        : getIsometricItemIconUrl(
                            getItemIconUrl(hSlot),
                            hSlot.kind === 'weapon' ? 'weapon' : hSlot.kind === 'food' ? 'food' : 'item',
                          )
                  : '';
                const label = hSlot?.label ?? '';
                const count = hSlot?.count ?? 0;
                return (
                  <button
                    key={`hot_${idx}`}
                    type="button"
                    disabled={!canRemoveHot}
                    onClick={() => {
                      if (!canRemoveHot || !hSlot || !onRemoveHotbarItem) return;
                      onRemoveHotbarItem(idx);
                      setLastActionBanner(`Removed ${hSlot.label}`);
                    }}
                    onMouseMove={(e) => {
                      if (label) {
                        showTooltip(
                          e,
                          label,
                          `Hotbar ${idx + 1}`,
                          isHand
                            ? 'Bare hands (cannot remove)'
                            : canRemoveHot
                              ? `${count > 1 ? `Quantity: ${count} — ` : ''}Click to remove`
                              : count > 1
                                ? `Quantity: ${count}`
                                : 'Active slot',
                        );
                      }
                    }}
                    onMouseLeave={hideTooltip}
                    className={`${isActiveHot ? HL_SLOT_SELECTED_CLASS : HL_SLOT_CLASS} group relative flex h-[48px] w-full items-center justify-center disabled:cursor-default ${
                      canRemoveHot ? 'cursor-pointer hover:border-[#d95848]' : ''
                    }`}
                  >
                    {imgSrc && (
                      <img
                        src={imgSrc}
                        alt={label}
                        className="h-8 w-8 object-contain pointer-events-none"
                        style={{ imageRendering: 'pixelated' }}
                        draggable={false}
                      />
                    )}
                    {canRemoveHot && (
                      <span className="pointer-events-none absolute top-0.5 right-1 font-mono text-[9px] font-bold text-[#d95848] opacity-0 group-hover:opacity-100">
                        ×
                      </span>
                    )}
                    {count > 1 && (
                      <span
                        className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[10px] font-bold text-[#e07d4c]"
                        style={{ textShadow: '1px 1px 0 #080a0d' }}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="w-[34px] shrink-0 text-center font-mono text-[9px] font-bold leading-tight text-[#90857a]">
              {isCreative ? 'CRV' : 'SRV'}
              <br />
              <span className="text-[#c95a2e]">[B]</span>
            </div>
          </div>
        </div>

        {/* Bottom Tab Row (sticks down below panel edge) */}
        <div className="flex w-[548px] max-w-[96vw] items-start gap-[4px] px-0">
          {bottomTabs.map(renderTabButton)}
        </div>
      </div>

      {/* Zero-rerender Floating SCARRED Tooltip */}
      <div
        ref={tooltipRef}
        className="scarred-hud-plate pointer-events-none fixed top-0 left-0 z-50 max-w-[260px] border-[#c95a2e] px-2.5 py-2 font-mono opacity-0"
        style={{
          transition: 'opacity 60ms linear',
        }}
      >
        <div ref={tooltipTitleRef} className="text-[12px] font-bold text-[#ebe2d3]" />
        <div ref={tooltipSubRef} className="text-[10px] text-[#c95a2e]" />
        <div ref={tooltipDescRef} className="mt-0.5 text-[10px] leading-snug text-[#b4a796]" />
      </div>
    </div>
  );
};
