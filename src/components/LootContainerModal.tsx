import React, { useEffect, useState } from 'react';
import { Package, ArrowRightLeft, Backpack, X, CheckCheck } from 'lucide-react';
import { InventorySlotItem } from '../sim/inventory';
import { getItemIconUrl } from '../sim/itemIcons';
import {
  getIsometricItemIconUrl,
  getIsometricModelIconUrl,
  resolveIsoShapeForBlockName,
  subscribeIsoIconReady,
} from '../sim/isoIcons';
import { getExpansionIconDataUrl } from '../engine/proceduralAssets';
import { OpenLootTarget } from '../sim/uiTypes';
import { BACKPACK_TIERS, BackpackTierId } from '../sim/progression';

interface LootContainerModalProps {
  openTarget: OpenLootTarget;
  playerSlots: Array<InventorySlotItem | null>;
  playerCapacity: number;
  backpackTier: BackpackTierId;
  tilePreviews: string[];
  onDragTransfer: (
    fromSide: 'player' | 'container',
    fromIdx: number,
    toSide: 'player' | 'container',
    toIdx: number,
  ) => void;
  onQuickTransfer: (fromSide: 'player' | 'container', idx: number) => void;
  onUsePlayerSlot: (idx: number) => void;
  onDropPlayerSlot: (idx: number) => void;
  onTakeAll: () => void;
  onQuickStackToContainer?: () => void;
  onSortContainer?: () => void;
  onClose: () => void;
}

interface DragPayload {
  side: 'player' | 'container';
  index: number;
}

function getItemDurabilityPct(item: InventorySlotItem): number | null {
  const cur = item.conditionMeta?.durability ?? item.durability;
  const max = item.conditionMeta?.maxDurability ?? item.maxDurability;
  if (typeof cur !== 'number' || typeof max !== 'number' || max <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((cur / max) * 100)));
}

function getItemSharpnessPct(item: InventorySlotItem): number | null {
  const edge = item.conditionMeta?.edgeSharpness;
  if (typeof edge !== 'number' || !Number.isFinite(edge)) return null;
  return Math.max(0, Math.min(100, Math.round(edge * 100)));
}

function getItemWeightKg(item: InventorySlotItem): number {
  const unit =
    typeof item.weightKg === 'number' && Number.isFinite(item.weightKg)
      ? item.weightKg
      : item.category === 'ammo'
        ? 0.02
        : item.category === 'block'
          ? 0.6
          : item.category === 'weapon'
            ? 3.2
            : item.category === 'melee'
              ? 1.5
              : item.category === 'medical'
                ? 0.25
                : item.category === 'food'
                  ? 0.35
                  : 0.4;
  return Math.max(0, unit * Math.max(1, item.quantity));
}

function conditionBarColor(pct: number): string {
  if (pct >= 65) return '#6f9c65';
  if (pct >= 35) return '#c99a45';
  return '#b8493c';
}

export const LootContainerModal: React.FC<LootContainerModalProps> = ({
  openTarget,
  playerSlots,
  playerCapacity,
  backpackTier,
  tilePreviews,
  onDragTransfer,
  onQuickTransfer,
  onUsePlayerSlot,
  onDropPlayerSlot,
  onTakeAll,
  onQuickStackToContainer,
  onSortContainer,
  onClose,
}) => {
  const [dragInfo, setDragInfo] = useState<DragPayload | null>(null);
  const [hoveredRef, setHoveredRef] = useState<{
    side: 'player' | 'container';
    idx: number;
  } | null>(null);

  const [, setIsoTick] = useState(0);
  useEffect(() => subscribeIsoIconReady(() => setIsoTick((t) => t + 1)), []);

  const packMeta = BACKPACK_TIERS[backpackTier];
  const carriedWeightKg = playerSlots
    .slice(0, playerCapacity)
    .reduce((sum, s) => (s ? sum + getItemWeightKg(s) : sum), 0);
  const hoveredLiveItem = hoveredRef
    ? (hoveredRef.side === 'player'
        ? playerSlots[hoveredRef.idx]
        : openTarget.slots[hoveredRef.idx]) ?? null
    : null;

  const handleDropOn = (toSide: 'player' | 'container', toIdx: number) => {
    if (!dragInfo) return;
    if (dragInfo.side === toSide && dragInfo.index === toIdx) {
      setDragInfo(null);
      return;
    }
    onDragTransfer(dragInfo.side, dragInfo.index, toSide, toIdx);
    setDragInfo(null);
  };

  const renderSlot = (
    item: InventorySlotItem | null,
    side: 'player' | 'container',
    idx: number,
  ) => {
    const isDragging = dragInfo?.side === side && dragInfo?.index === idx;
    const blockTile =
      item?.category === 'block' && typeof item.wytexTileId === 'number'
        ? tilePreviews[item.wytexTileId]
        : undefined;

    return (
      <div
        key={`${side}-${idx}`}
        draggable={Boolean(item)}
        onDragStart={() => {
          if (item) setDragInfo({ side, index: idx });
        }}
        onDragEnd={() => setDragInfo(null)}
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDropOn(side, idx);
        }}
        onClick={(e) => {
          if (!item) return;
          if (e.shiftKey) {
            onQuickTransfer(side, idx);
          } else {
            setHoveredRef({ side, idx });
          }
        }}
        onDoubleClick={() => {
          if (!item) return;
          if (side === 'player') {
            onUsePlayerSlot(idx);
          } else {
            onQuickTransfer('container', idx);
          }
        }}
        onMouseEnter={() => {
          if (item) setHoveredRef({ side, idx });
        }}
        className={`relative flex h-16 w-full select-none flex-col items-center justify-center border transition-colors ${
          isDragging
            ? 'border-[#c95a2e] bg-[#2a241b]'
            : item
              ? 'cursor-grab border-[#3d474f] bg-[#161c21] hover:border-[#c95a2e]'
              : 'border-[#252c32] bg-[#161311]/90 hover:border-[#414c55]'
        }`}
        title={
          item
            ? side === 'container'
              ? `${item.name} — Double-Click to loot, Shift+Click to transfer, Drag to move/swap`
              : `${item.name} — Double-Click to use/equip, Shift+Click to store, Drag to move/swap`
            : 'Empty Grid Slot'
        }
      >
        {item ? (
          <>
            {blockTile ? (
              <img
                src={getIsometricModelIconUrl(`loot_blk_${item.blockId ?? item.code}`, resolveIsoShapeForBlockName(item.name), { tileDataUrl: blockTile })}
                alt={item.name}
                className="h-9 w-9 object-contain"
                style={{ imageRendering: 'pixelated' }}
              />
            ) : (
              <img
                src={getIsometricItemIconUrl(
                  item.expansionItemId ? getExpansionIconDataUrl(item.expansionItemId) : getItemIconUrl(item),
                  item.category === 'weapon' ? 'weapon' : item.category === 'food' ? 'food' : item.category === 'equipable' ? 'armor' : 'item',
                )}
                alt={item.name}
                className="h-9 w-9 object-contain"
                style={{ imageRendering: 'pixelated' }}
              />
            )}
            <span className="mt-1 max-w-[92%] truncate font-mono text-[9px] text-[#d4cabd]">
              {item.name}
            </span>
            {item.quantity > 1 && (
              <span className="absolute right-1 top-0.5 bg-[#120f0d]/92 px-1 font-mono text-[9px] font-bold text-[#e5be78]">
                ×{item.quantity}
              </span>
            )}
            {(() => {
              const dur = getItemDurabilityPct(item);
              const edge = getItemSharpnessPct(item);
              if (dur === null && edge === null) return null;
              return (
                <div className="pointer-events-none absolute inset-x-1 bottom-[2px] flex flex-col gap-[1px]">
                  {dur !== null && (
                    <div className="h-[2px] w-full bg-[#0b0d0f]">
                      <div
                        className="h-full"
                        style={{ width: `${dur}%`, backgroundColor: conditionBarColor(dur) }}
                      />
                    </div>
                  )}
                  {edge !== null && (
                    <div className="h-[2px] w-full bg-[#0b0d0f]">
                      <div
                        className="h-full"
                        style={{
                          width: `${edge}%`,
                          backgroundColor: edge < 35 ? '#c45b4d' : '#9ec2cf',
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        ) : (
          <span className="font-mono text-[9px] text-[#303940]">{idx + 1}</span>
        )}
      </div>
    );
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-40 flex items-center justify-center bg-[#090706]/82 p-4">
      <div className="scarred-panel flex max-h-[88vh] w-full max-w-5xl flex-col text-[#ebe2d3]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#594435] bg-[#14110f]/80 px-5 py-3">
          <div className="flex items-center gap-3">
            <ArrowRightLeft className="h-4 w-4 text-[#ee8d4e]" />
            <div>
              <h2 className="font-display text-base font-bold uppercase tracking-[0.14em] text-[#f5ece0] hud-text-shadow">
                Field Looting — {openTarget.title}
              </h2>
              <p className="font-mono text-[10px] text-[#baa995]">
                Drag & drop items between grids • Click container item to loot • Double-click pack item to use/equip
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onQuickStackToContainer && (
              <button
                type="button"
                onClick={onQuickStackToContainer}
                className="scarred-btn-iron px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer"
              >
                Stack
              </button>
            )}
            {onSortContainer && (
              <button
                type="button"
                onClick={onSortContainer}
                className="scarred-btn-iron px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer"
              >
                Sort
              </button>
            )}
            <button
              type="button"
              onClick={onTakeAll}
              className="scarred-btn-rust flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Take All
            </button>
            <button
              type="button"
              onClick={onClose}
              className="scarred-btn-steel flex items-center gap-1 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Close [Esc]
            </button>
          </div>
        </div>
        <div className="scarred-slash-bar w-full" />

        {/* Split Grids */}
        <div className="scarred-scroll grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
          {/* LEFT: Player Backpack */}
          <div className="scarred-hud-plate flex flex-col p-3.5">
            <div className="mb-3 flex items-center justify-between border-b border-[#4d3f34] pb-2">
              <div className="flex items-center gap-2">
                <Backpack className="h-4 w-4 text-[#ee8d4e]" />
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#f3e9db] hud-text-shadow">
                  {packMeta.name}
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#b4bdc4]">
                {playerSlots.slice(0, playerCapacity).filter(Boolean).length} / {playerCapacity} SLOTS
                <span className="ml-2 text-[#e0b86e]">{carriedWeightKg.toFixed(1)} KG</span>
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {playerSlots.slice(0, playerCapacity).map((slot, idx) =>
                renderSlot(slot, 'player', idx),
              )}
            </div>
          </div>

          {/* RIGHT: Open Container or Corpse */}
          <div className="scarred-hud-plate flex flex-col p-3.5">
            <div className="mb-3 flex items-center justify-between border-b border-[#4d3f34] pb-2">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-[#8fb888]" />
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#e8dfd0]">
                  {openTarget.title}
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#8d99a2] uppercase">
                {openTarget.subtitle}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {openTarget.slots.map((slot, idx) => renderSlot(slot, 'container', idx))}
            </div>

            {openTarget.slots.every((s) => s === null) && (
              <div className="mt-4 border border-dashed border-[#2b343c] py-3 text-center font-mono text-[11px] text-[#7c8790]">
                Container is empty.
              </div>
            )}
          </div>
        </div>

        {/* Bottom Item Inspector & Actions */}
        <div className="flex min-h-[68px] items-center justify-between border-t border-[#3f352d] bg-[#110e0d] px-5 py-2.5">
          {hoveredLiveItem && hoveredRef ? (
            <>
              <div className="pr-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#efe6d8]">
                    {hoveredLiveItem.name}
                  </span>
                  <span className="border border-[#39424a] bg-[#181f25] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#c7a162]">
                    {hoveredLiveItem.category}
                  </span>
                  <span className="border border-[#312b26] bg-[#181412] px-1.5 py-0.5 font-mono text-[9px] text-[#b7aa97]">
                    {getItemWeightKg(hoveredLiveItem).toFixed(2)} KG
                  </span>
                  {(() => {
                    const dur = getItemDurabilityPct(hoveredLiveItem);
                    const edge = getItemSharpnessPct(hoveredLiveItem);
                    return (
                      <>
                        {dur !== null && (
                          <span
                            className="border border-[#312b26] bg-[#181412] px-1.5 py-0.5 font-mono text-[9px]"
                            style={{ color: conditionBarColor(dur) }}
                          >
                            COND {dur}%
                          </span>
                        )}
                        {edge !== null && (
                          <span
                            className="border border-[#312b26] bg-[#181412] px-1.5 py-0.5 font-mono text-[9px]"
                            style={{ color: edge < 35 ? '#d97668' : '#9ec2cf' }}
                          >
                            EDGE {edge}%{edge < 35 ? ' (DULL)' : ''}
                          </span>
                        )}
                        {hoveredLiveItem.conditionMeta?.jammed && (
                          <span className="border border-[#7b3730] bg-[#2a1513] px-1.5 py-0.5 font-mono text-[9px] text-[#f09b92]">
                            JAMMED
                          </span>
                        )}
                      </>
                    );
                  })()}
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-[#9aa5ae]">
                  {hoveredLiveItem.summary}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {hoveredRef.side === 'player' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onUsePlayerSlot(hoveredRef.idx)}
                      className="border border-[#c95a2e]/70 bg-[#2a2318] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#f3dca8] hover:bg-[#3a3020]"
                    >
                      Use / Equip
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickTransfer('player', hoveredRef.idx)}
                      className="border border-[#3f4a53] bg-[#26201c] px-2.5 py-1 font-mono text-[10px] uppercase text-[#d4cabd] hover:border-[#8fa0ad]"
                    >
                      Stash
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDropPlayerSlot(hoveredRef.idx);
                        setHoveredRef(null);
                      }}
                      className="border border-[#6e3a36] bg-[#2a1716] px-2.5 py-1 font-mono text-[10px] uppercase text-[#ebb2ac] hover:bg-[#3a1f1d]"
                    >
                      Drop
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onQuickTransfer('container', hoveredRef.idx)}
                    className="border border-[#5f7d57] bg-[#203321] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#d8efd4] hover:bg-[#2a422b]"
                  >
                    Take Item
                  </button>
                )}
              </div>
            </>
          ) : (
            <span className="font-mono text-[11px] text-[#78838c]">
              Hover or select any item to inspect stats, equip, consume, or drag between grids.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
