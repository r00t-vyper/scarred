import React from 'react';
import { Droplets, Flame, Hammer, Power, Thermometer, X } from 'lucide-react';
import {
  COOKWARE_REGISTRY,
  CookingStationState,
  DONENESS_COLORS,
  DONENESS_LABELS,
  FOOD_COOK_PROFILES,
} from '../sim/cooking';
import { getItemIconUrl } from '../sim/itemIcons';
import { getIsometricItemIconUrl } from '../sim/isoIcons';
import { HudSnapshot } from '../sim/uiTypes';

interface CookingModalProps {
  hud: HudSnapshot;
  station: CookingStationState | null;
  onToggleLit: (key: string) => void;
  onAddFuel: (key: string, kind: 'wood' | 'coal') => void;
  onAddWater: (key: string) => void;
  onCollectWater: (key: string) => void;
  onAddItemFromBag: (key: string, invSlotIdx: number) => void;
  onTakeSlot: (key: string, slotIdx: number) => void;
  onToggleFat: (key: string, slotIdx: number) => void;
  onToggleSalt: (key: string, slotIdx: number) => void;
  onJumpToCraft: () => void;
  onClose: () => void;
}

export const CookingModal: React.FC<CookingModalProps> = ({
  hud,
  station,
  onToggleLit,
  onAddFuel,
  onAddWater,
  onCollectWater,
  onAddItemFromBag,
  onTakeSlot,
  onToggleFat,
  onToggleSalt,
  onJumpToCraft,
  onClose,
}) => {
  if (!station) return null;

  const cookware = station.cookwareId ? COOKWARE_REGISTRY[station.cookwareId] : null;
  const fuelPct = Math.round((station.fuelSec / Math.max(1, station.maxFuelSec)) * 100);
  const stationLabel =
    station.kind === 'stove'
      ? 'Wood-Burning Stove'
      : station.kind === 'cooking'
        ? 'Camp Cooking Bench'
        : 'Campfire Hearth';

  const cookableBagItems = hud.inventorySlots
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => {
      if (!item) return false;
      if (item.category === 'cookware' && item.cookwareId) return true;
      if (item.foodItemKey && FOOD_COOK_PROFILES[item.foodItemKey]) return true;
      return (
        item.effectKind === 'raw_venison' ||
        item.effectKind === 'raw_poultry' ||
        item.effectKind === 'huckleberries' ||
        item.effectKind === 'ration' ||
        item.effectKind === 'murky_water' ||
        item.effectKind === 'cooked_meat' ||
        item.effectKind === 'psilocybin_mushroom' ||
        item.effectKind === 'lions_mane_mushroom' ||
        item.effectKind === 'reishi_mushroom' ||
        item.effectKind === 'amanita_mushroom' ||
        item.resourceKey === 'mushrooms'
      );
    });

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090706]/82 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={stationLabel}
        className="w-full max-w-3xl border border-[#6e5235] bg-[#12100e] text-[#f2ece0] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3a2d21] bg-[#1a1511] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Flame className={`h-5 w-5 ${station.lit ? 'text-[#f29b41]' : 'text-[#6c645d]'}`} />
            <div>
              <h2 className="font-display text-base font-bold uppercase tracking-[0.14em] text-[#ebe2d3]">
                {stationLabel}
              </h2>
              <div className="flex items-center gap-3 font-mono text-[10px] text-[#b09f8d]">
                <span className="flex items-center gap-1">
                  <Thermometer className="h-3 w-3 text-[#e08c46]" />
                  {Math.round(station.fireTempC)}°C
                </span>
                {station.burning && <span className="font-bold text-[#eb5c4b]">BURNING</span>}
                {!station.burning && station.steaming && <span className="text-[#8ad0f0]">STEAMING</span>}
                {!station.burning && station.sizzling && <span className="text-[#f0bc68]">SIZZLING</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleLit(station.stationKey)}
              className={`flex items-center gap-1 border px-2.5 py-1 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                station.lit
                  ? 'border-[#db8c3d] bg-[#3a2310] text-[#ffd194]'
                  : 'border-[#4a433d] bg-[#1f1b18] text-[#b0a89f]'
              }`}
            >
              <Power className="h-3 w-3" />
              {station.lit ? 'Extinguish' : 'Ignite'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1 border border-[#4a3e34] bg-[#211b16] px-2.5 py-1 font-mono text-[10px] uppercase text-[#ede5d8] hover:border-[#db8c3d] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Close [Esc]
            </button>
          </div>
        </div>

        {/* Fuel & Cookware Strip */}
        <div className="grid grid-cols-1 gap-3 border-b border-[#2e241b] bg-[#15120f] p-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
              <span className="text-[#a89888]">Fuel · {Math.round(station.fuelSec)}s</span>
              <span className="text-[#f2bc79]">{fuelPct}%</span>
            </div>
            <div className="mb-2 h-2 w-full overflow-hidden bg-[#29211a]">
              <div
                className="h-full origin-left bg-[#d98438]"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, fuelPct / 100))})` }}
              />
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onAddFuel(station.stationKey, 'wood')}
                className="flex-1 border border-[#59432d] bg-[#261c14] py-1 font-mono text-[10px] text-[#f0d9bc] hover:border-[#d98438] cursor-pointer"
              >
                +Wood ({hud.pouch.wood ?? 0})
              </button>
              <button
                type="button"
                onClick={() => onAddFuel(station.stationKey, 'coal')}
                className="flex-1 border border-[#4d4a47] bg-[#211f1d] py-1 font-mono text-[10px] text-[#dfd9d3] hover:border-[#d98438] cursor-pointer"
              >
                +Coal ({hud.pouch.coal ?? 0})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 md:col-span-4 border-l border-[#2e241b] pl-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-[#47382b] bg-[#1e1813]">
              {cookware ? (
                <img
                  src={getIsometricItemIconUrl(getItemIconUrl({ cookwareId: cookware.id }), 'item')}
                  alt={cookware.name}
                  className="h-9 w-9 object-contain"
                  style={{ imageRendering: 'pixelated' }}
                />
              ) : (
                <Flame className="h-5 w-5 text-[#665648]" />
              )}
            </div>
            <div className="min-w-0 font-mono">
              <div className="text-[9px] uppercase tracking-wider text-[#9c8b79]">Cookware</div>
              <div className="truncate text-xs font-bold text-[#f2ece0]">
                {cookware ? cookware.name : 'Direct Open Flame'}
              </div>
              <div className="text-[9px] text-[#a99886]">
                {cookware
                  ? `${cookware.cookSpeedMult.toFixed(1)}× speed · +${cookware.burnGraceSec}s burn buffer`
                  : 'Place Pot/Pan/Tin from bag to boil or sear cleanly'}
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between md:col-span-3 border-l border-[#2e241b] pl-3 font-mono">
            <div className="flex items-center justify-between text-[10px]">
              <span className="flex items-center gap-1 text-[#89c4e6]">
                <Droplets className="h-3 w-3" />
                Water
              </span>
              <span className={station.waterBoiled ? 'font-bold text-[#7fd184]' : 'text-[#b5c299]'}>
                {station.waterLevel01 < 0.05
                  ? 'Empty'
                  : station.waterBoiled
                    ? 'PURIFIED'
                    : `${Math.round(station.waterLevel01 * 100)}%`}
              </span>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onAddWater(station.stationKey)}
                disabled={!cookware?.canBoilWater}
                className="flex-1 border border-[#3d5b6e] bg-[#14232c] py-1 text-[9px] uppercase text-[#a3d8f5] disabled:opacity-35 hover:border-[#6fb9e6] cursor-pointer"
              >
                +Pour
              </button>
              <button
                type="button"
                onClick={() => onCollectWater(station.stationKey)}
                disabled={station.waterLevel01 < 0.45}
                className="flex-1 border border-[#446b4b] bg-[#152618] py-1 text-[9px] uppercase text-[#a8ebb0] disabled:opacity-35 hover:border-[#7fd184] cursor-pointer"
              >
                Fill
              </button>
            </div>
          </div>
        </div>

        {/* Main Grid: Grate Slots + Backpack Cookables */}
        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-12">
          <div className="md:col-span-7">
            <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#b09f8d]">
              Cooking Grate ({station.slots.filter(Boolean).length}/{station.slots.length})
            </div>
            <div className="grid grid-cols-2 gap-2">
              {station.slots.map((slot, idx) => {
                if (!slot) {
                  return (
                    <div
                      key={`empty_${idx}`}
                      className="flex h-28 flex-col items-center justify-center border border-dashed border-[#3b2f24] bg-[#0e0c0a] font-mono text-[10px] text-[#5e5246]"
                    >
                      Slot {idx + 1} · Open
                    </div>
                  );
                }
                const pct = Math.max(0, Math.min(100, (slot.progress / 1.35) * 100));
                const col = DONENESS_COLORS[slot.doneness];
                return (
                  <div
                    key={slot.id}
                    className="flex flex-col justify-between border border-[#473829] bg-[#1a1510] p-2.5 font-mono"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-bold text-[#f5efe4]">
                          {slot.label}
                        </div>
                        <div className="flex items-center gap-1.5 text-[9px]">
                          <span style={{ color: col }} className="font-bold uppercase">
                            {DONENESS_LABELS[slot.doneness]}
                          </span>
                          <span className="text-[#8a7d6f]">{Math.round(slot.tempC)}°C</span>
                          {slot.purified && <span className="text-[#7fd184]">PURE</span>}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onTakeSlot(station.stationKey, idx)}
                        className="shrink-0 border border-[#5c4c38] bg-[#2a2117] px-2 py-0.5 text-[9px] uppercase text-[#f0dab8] hover:border-[#db8c3d] cursor-pointer"
                      >
                        Pull
                      </button>
                    </div>

                    {/* Doneness progress meter */}
                    <div className="my-2">
                      <div className="relative h-2 w-full overflow-hidden bg-[#2b231b]">
                        {/* Sweet-spot cooked marker */}
                        <div
                          className="absolute top-0 bottom-0 left-[53%] right-[27%] border-x border-[#7fd184]/40 bg-[#7fd184]/12"
                          title="Cooked sweet spot"
                        />
                        <div
                          className="h-full origin-left"
                          style={{
                            transform: `scaleX(${pct / 100})`,
                            backgroundColor: col,
                          }}
                        />
                      </div>
                    </div>

                    {/* DayZ seasoning/fat controls */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleFat(station.stationKey, idx)}
                        disabled={slot.fatAdded}
                        className={`flex-1 border py-0.5 text-[8px] uppercase cursor-pointer ${
                          slot.fatAdded
                            ? 'border-[#7a6439] bg-[#2c2313] text-[#f0cb78]'
                            : 'border-[#3a2f25] bg-[#14100d] text-[#a39484] hover:border-[#db8c3d]'
                        }`}
                      >
                        {slot.fatAdded ? 'Fat ✓' : `+Fat (${hud.pouch.fat ?? 0})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSalt(station.stationKey, idx)}
                        disabled={slot.salted}
                        className={`flex-1 border py-0.5 text-[8px] uppercase cursor-pointer ${
                          slot.salted
                            ? 'border-[#4a6b52] bg-[#162619] text-[#9de6aa]'
                            : 'border-[#3a2f25] bg-[#14100d] text-[#a39484] hover:border-[#7fd184]'
                        }`}
                      >
                        {slot.salted ? 'Salted ✓' : '+Salt Cure'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col md:col-span-5">
            <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#b09f8d]">
              Backpack Food &amp; Cookware
            </div>
            <div className="flex-1 space-y-1.5 overflow-y-auto border border-[#30261d] bg-[#0c0a09] p-2 max-h-[260px]">
              {cookableBagItems.length === 0 ? (
                <div className="flex h-full min-h-[120px] items-center justify-center text-center font-mono text-[10px] text-[#6d6054]">
                  Hunt game, forage berries/mushrooms, or bring cookware &amp; murky creek water.
                </div>
              ) : (
                cookableBagItems.map(({ item, idx }) => (
                  <button
                    key={`${item!.id}_${idx}`}
                    type="button"
                    onClick={() => onAddItemFromBag(station.stationKey, idx)}
                    className="flex w-full items-center justify-between gap-2 border border-[#362b21] bg-[#16120e] px-2.5 py-1.5 text-left hover:border-[#db8c3d] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono text-[11px] font-bold text-[#f2ece0]">
                        {item!.name} {item!.quantity > 1 ? `×${item!.quantity}` : ''}
                      </div>
                      <div className="font-mono text-[9px] text-[#9a8b7b]">
                        {item!.category === 'cookware'
                          ? 'Equip cookware on hearth'
                          : item!.foodDoneness
                            ? `${DONENESS_LABELS[item!.foodDoneness]} · ${item!.foodFreshness ?? 'fresh'}`
                            : 'Click to place on grate'}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[9px] uppercase text-[#e6ad63]">
                      {item!.category === 'cookware' ? 'Equip' : 'Cook'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#2e241b] bg-[#15120f] px-4 py-2.5 font-mono text-[10px]">
          <span className="text-[#8e7f70]">
            Tip: Sweet spot is <span className="text-[#7fd184]">Cooked / Crispy</span> — pull food before it burns!
          </span>
          <button
            type="button"
            onClick={onJumpToCraft}
            className="flex items-center gap-1.5 border border-[#5e4a33] bg-[#261c12] px-3 py-1 font-bold uppercase text-[#f0d6b1] hover:border-[#db8c3d] cursor-pointer"
          >
            <Hammer className="h-3.5 w-3.5" />
            Fast-Craft Recipes
          </button>
        </div>
      </div>
    </div>
  );
};
