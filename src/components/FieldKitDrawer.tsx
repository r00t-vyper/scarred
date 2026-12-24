import React, { useMemo, useState } from 'react';
import {
  Backpack,
  Hammer,
  Save,
  BookOpen,
  X,
  Watch,
  Shield,
  Flashlight,
} from 'lucide-react';
import {
  CRAFTING_RECIPES,
  RESOURCE_LABELS,
  ResourceKey,
  WorkstationKind,
  canAffordRecipe,
} from '../sim/crafting';
import { MASTER_CATALOG } from '../sim/catalog';
import {
  ARMOR_TIERS,
  BACKPACK_TIERS,
  HANDHELD_LIGHTS,
} from '../sim/progression';
import { getItemIconUrl } from '../sim/itemIcons';
import {
  getIsometricItemIconUrl,
  getIsometricModelIconUrl,
  resolveIsoShapeForBlockName,
  subscribeIsoIconReady,
} from '../sim/isoIcons';
import { HudSnapshot } from '../sim/uiTypes';
import { DecodedWytexArchive } from '../sim/wytex';

interface FieldKitDrawerProps {
  hud: HudSnapshot;
  wytexArchive: DecodedWytexArchive | null;
  tilePreviews: string[];
  onCraft: (recipeId: string) => void;
  onUseInventorySlot: (slotIdx: number) => void;
  onDropInventorySlot: (slotIdx: number) => void;
  onSaveCharacter: () => void;
  onSaveWorld: () => void;
  onClose: () => void;
}

type DrawerTab = 'backpack' | 'crafting' | 'catalog';

export const FieldKitDrawer: React.FC<FieldKitDrawerProps> = ({
  hud,
  tilePreviews,
  onCraft,
  onUseInventorySlot,
  onDropInventorySlot,
  onSaveCharacter,
  onSaveWorld,
  onClose,
}) => {
  const [tab, setTab] = useState<DrawerTab>('backpack');
  const [craftFilter, setCraftFilter] = useState<'all' | WorkstationKind>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [, setIsoTick] = useState(0);
  React.useEffect(() => subscribeIsoIconReady(() => setIsoTick((t) => t + 1)), []);

  const packMeta = BACKPACK_TIERS[hud.equipables.backpackTier];
  const armorMeta = ARMOR_TIERS[hud.equipables.armorTier];
  const lightMeta = HANDHELD_LIGHTS[hud.equipables.activeLight];

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return MASTER_CATALOG.slice(0, 60);
    return MASTER_CATALOG.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    ).slice(0, 80);
  }, [catalogSearch]);

  const selectedItem =
    selectedSlotIdx !== null ? hud.inventorySlots[selectedSlotIdx] ?? null : null;

  return (
    <div className="fixed inset-0 z-35 flex items-center justify-end bg-[#0a0807]/76">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-[#4d4036] bg-[#14110f] text-[#ebe2d3] shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-[#3d332c] bg-[#120f0d] px-5 py-3.5">
          <div>
            <h2 className="font-display text-base font-bold uppercase tracking-[0.16em] text-[#ebe2d3]">
              Field Kit &amp; Survivor Gear
            </h2>
            <p className="font-mono text-[10px] text-[#9b8d7d]">
              {hud.characterName} · {hud.worldName} · {hud.inventoryUsed}/{hud.inventoryCapacity} Pack Slots
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSaveCharacter}
              className="flex items-center gap-1 border border-[#4e6350] bg-[#1a291c] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-[#d2ebd0] hover:bg-[#243826] cursor-pointer"
              title="Save Character Profile Separately"
            >
              <Save className="h-3 w-3" />
              Save Char
            </button>
            <button
              type="button"
              onClick={onSaveWorld}
              className="flex items-center gap-1 border border-[#5c5340] bg-[#262116] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-[#f0dfb8] hover:bg-[#352e1e] cursor-pointer"
              title="Save World State Separately"
            >
              <Save className="h-3 w-3" />
              Save World
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1 border border-[#454f58] bg-[#192026] px-2.5 py-1 font-mono text-[10px] uppercase text-[#cfd7dd] hover:border-[#d4a259] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              [Tab]
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          className={`grid border-b border-[#3d332c] bg-[#120f0d] font-mono text-[10px] font-bold uppercase tracking-wider ${
            hud.playMode === 'creative' && !hud.mpConnected ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {[
            { id: 'backpack' as const, label: 'Pack', icon: Backpack },
            { id: 'crafting' as const, label: 'Craft', icon: Hammer },
            ...(hud.playMode === 'creative' && !hud.mpConnected
              ? [{ id: 'catalog' as const, label: 'Item Search', icon: BookOpen }]
              : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center justify-center gap-1.5 border-r border-[#2e2621] py-2.5 cursor-pointer ${
                  active
                    ? 'bg-[#211c19] text-[#f0be74] border-b-2 border-b-[#d15a2d]'
                    : 'text-[#9b8d7d] hover:text-[#ebe2d3]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* BACKPACK & EQUIPABLES */}
          {tab === 'backpack' && (
            <div className="space-y-4">
              {/* Equipables Bar */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="border border-[#3d332c] bg-[#1b1715] p-2.5">
                  <div className="flex items-center gap-1 font-mono text-[9px] uppercase text-[#8d99a3]">
                    <Watch className="h-3 w-3 text-[#d4a259]" />
                    Wristwatch
                  </div>
                  <div className="mt-1 font-mono text-[11px] font-bold text-[#f0ece3]">
                    {hud.equipables.watchEquipped ? 'Equipped' : 'Missing'}
                  </div>
                </div>
                <div className="border border-[#3d332c] bg-[#1b1715] p-2.5">
                  <div className="flex items-center gap-1 font-mono text-[9px] uppercase text-[#8d99a3]">
                    <Backpack className="h-3 w-3 text-[#9ab888]" />
                    Pack ({packMeta.slots})
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] font-bold text-[#f0ece3]">
                    {packMeta.name}
                  </div>
                </div>
                <div className="border border-[#3d332c] bg-[#1b1715] p-2.5">
                  <div className="flex items-center gap-1 font-mono text-[9px] uppercase text-[#8d99a3]">
                    <Shield className="h-3 w-3 text-[#7da6c7]" />
                    Armor ({Math.round(armorMeta.damageReduction * 100)}%)
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] font-bold text-[#f0ece3]">
                    {armorMeta.name}
                  </div>
                </div>
                <div className="border border-[#3d332c] bg-[#1b1715] p-2.5">
                  <div className="flex items-center gap-1 font-mono text-[9px] uppercase text-[#8d99a3]">
                    <Flashlight className="h-3 w-3 text-[#e0b868]" />
                    Light [L]
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] font-bold text-[#f0ece3]">
                    {lightMeta.name}
                  </div>
                </div>
              </div>

              {/* Grid */}
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {hud.inventorySlots.slice(0, hud.inventoryCapacity).map((slot, idx) => {
                  const isSel = selectedSlotIdx === idx;
                  const blockTile =
                    slot?.category === 'block' && typeof slot.wytexTileId === 'number'
                      ? tilePreviews[slot.wytexTileId]
                      : undefined;
                  return (
                    <button
                      key={`pack-${idx}`}
                      type="button"
                      onClick={() => setSelectedSlotIdx(idx)}
                      onDoubleClick={() => {
                        if (slot) onUseInventorySlot(idx);
                      }}
                      className={`relative flex h-16 flex-col items-center justify-center border p-1 transition-colors cursor-pointer ${
                        isSel
                          ? 'border-[#e6b868] bg-[#2a2216]'
                          : slot
                            ? 'border-[#39424b] bg-[#161c22] hover:border-[#8fa0ad]'
                            : 'border-[#232a30] bg-[#0c1014]'
                      }`}
                    >
                      {slot ? (
                        <>
                          {blockTile ? (
                            <img
                              src={getIsometricModelIconUrl(`fk_blk_${slot.blockId ?? slot.code}`, resolveIsoShapeForBlockName(slot.name), { tileDataUrl: blockTile })}
                              alt={slot.name}
                              className="h-8 w-8 object-contain"
                              style={{ imageRendering: 'pixelated' }}
                            />
                          ) : (
                            <img
                              src={getIsometricItemIconUrl(
                                getItemIconUrl(slot),
                                slot.category === 'weapon' ? 'weapon' : slot.category === 'food' ? 'food' : slot.category === 'equipable' ? 'armor' : 'item',
                              )}
                              alt={slot.name}
                              className="h-8 w-8 object-contain"
                              style={{ imageRendering: 'pixelated' }}
                            />
                          )}
                          <span className="mt-1 w-full truncate text-center font-mono text-[8px] text-[#d5dce2]">
                            {slot.name}
                          </span>
                          {slot.quantity > 1 && (
                            <span className="absolute right-1 top-0.5 font-mono text-[9px] font-bold text-[#e6b868]">
                              ×{slot.quantity}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="font-mono text-[8px] text-[#4a3f36]">{idx + 1}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Item Action Panel */}
              <div className="border border-[#2f3840] bg-[#0c1014] p-3">
                {selectedItem && selectedSlotIdx !== null ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-mono text-xs font-bold text-[#f2ece0]">
                        {selectedItem.name}
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] text-[#98a4ad]">
                        {selectedItem.summary}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onUseInventorySlot(selectedSlotIdx)}
                        className="border border-[#d4a259] bg-[#2a2216] px-3 py-1.5 font-mono text-[10px] font-bold uppercase text-[#f5dfb0] hover:bg-[#3a2f1e] cursor-pointer"
                      >
                        Use / Equip
                      </button>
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
                    Click any backpack item to inspect, double-click to equip/consume. Broken blocks stack 1-slot-per-type up to 64.
                  </p>
                )}
              </div>

              {/* Material Pouch Summary */}
              <div className="border border-[#3d332c] bg-[#120f0d] p-3">
                <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#c5b79c]">
                  Material & Forage Pouch
                </div>
                <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px] text-[#bac4cc] sm:grid-cols-5">
                  <span>Sticks: {hud.pouch.sticks ?? 0}</span>
                  <span>Seasoned: {hud.pouch.seasonedWood ?? 0}</span>
                  <span>Thatch: {hud.pouch.thatch ?? 0}</span>
                  <span>Flint: {hud.pouch.flint ?? 0}</span>
                  <span>Wood: {hud.pouch.wood}</span>
                  <span>Lumber: {hud.pouch.lumber}</span>
                  <span>Stone: {hud.pouch.stone}</span>
                  <span>Iron: {hud.pouch.iron}</span>
                  <span>Coal: {hud.pouch.coal}</span>
                  <span>Cloth: {hud.pouch.cloth}</span>
                  <span>Hemp: {hud.pouch.hemp}</span>
                  <span>Yarrow: {hud.pouch.yarrowHerbs}</span>
                  <span>Berries: {hud.pouch.berries}</span>
                  <span>Venison: {hud.pouch.rawVenison}</span>
                  <span>Hide: {hud.pouch.hide}</span>
                  <span>Fat: {hud.pouch.fat ?? 0}</span>
                  <span>Bone: {hud.pouch.bone ?? 0}</span>
                  <span>Mushr: {hud.pouch.mushrooms}</span>
                  <span>Lead: {hud.pouch.lead}</span>
                  <span>Brass: {hud.pouch.brass}</span>
                  <span>Feath: {hud.pouch.feathers}</span>
                </div>
              </div>
            </div>
          )}

          {/* CRAFTING TAB */}
          {tab === 'crafting' && (
            <div className="space-y-2.5">
              <div className="border border-[#38424b] bg-[#141b21] px-3 py-2 font-mono text-[10px] text-[#c7d1d9]">
                Nearby Workstation:{' '}
                <strong className="uppercase text-[#e5b567]">
                  {hud.nearCraftingBench ?? 'Field Hands Only (Stand near a Carpentry, Gunsmith, Forge, or Cooking Bench for advanced recipes)'}
                </strong>
              </div>
              <div className="flex flex-wrap gap-1">
                {(['all', 'hand', 'carpentry', 'smithing', 'reloading', 'cooking'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCraftFilter(st)}
                    className={`border px-2 py-1 font-mono text-[9px] font-bold uppercase cursor-pointer ${
                      craftFilter === st
                        ? 'border-[#d4a259] bg-[#2a2216] text-[#f5dfb0]'
                        : 'border-[#2f3840] bg-[#10151a] text-[#8d98a1] hover:text-white'
                    }`}
                  >
                    {st === 'all' ? 'All' : st}
                  </button>
                ))}
              </div>
              {CRAFTING_RECIPES.filter((r) => craftFilter === 'all' || r.station === craftFilter).map((recipe) => {
                const isCreative = hud.playMode === 'creative';
                const stationOk =
                  isCreative ||
                  recipe.station === 'hand' ||
                  recipe.station === hud.nearCraftingBench;
                const canAfford = isCreative || canAffordRecipe(hud.pouch, recipe);
                const craftable = stationOk && canAfford;
                return (
                  <div
                    key={recipe.id}
                    className={`flex items-center justify-between gap-3 border p-3 ${
                      craftable
                        ? 'border-[#4a5c46] bg-[#141d15]'
                        : 'border-[#272f36] bg-[#12171c] opacity-85'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 font-mono text-xs font-bold text-[#f2ece0]">
                        <span>{recipe.name}</span>
                        <span className="border border-[#3b454e] bg-[#1a2128] px-1.5 py-0.5 text-[9px] uppercase text-[#c7a05d]">
                          {recipe.station}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] text-[#98a4ad]">{recipe.description}</p>
                      <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[9px]">
                        {isCreative ? (
                          <span className="text-[#9ec98d]">Creative Mode — Free Craft</span>
                        ) : (
                          Object.entries(recipe.cost).map(([k, v]) => {
                            const have = hud.pouch[k as ResourceKey] ?? 0;
                            const need = v ?? 0;
                            const ok = have >= need;
                            return (
                              <span key={k} className={ok ? 'text-[#9ec98d]' : 'text-[#d9847c]'}>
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
                      className={`shrink-0 border px-3 py-1.5 font-mono text-[10px] font-bold uppercase ${
                        craftable
                          ? 'border-[#d15a2d] bg-[#b84a22] text-[#fff6ea] hover:bg-[#cf582b] cursor-pointer'
                          : 'border-[#3d332c] bg-[#1b1715] text-[#7a6d60] cursor-not-allowed'
                      }`}
                    >
                      {isCreative ? 'Craft Free' : !stationOk ? 'Bench' : canAfford ? 'Craft' : 'Missing'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* ITEM SEARCH CATALOG TAB (CREATIVE ONLY) */}
          {tab === 'catalog' && hud.playMode === 'creative' && !hud.mpConnected && (
            <div className="space-y-3">
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder={`Search ${MASTER_CATALOG.length} survivor items, weapons, blocks & consumables...`}
                className="w-full border border-[#3d332c] bg-[#120f0d] px-3 py-2 font-mono text-xs text-[#ebe2d3] focus:border-[#d15a2d] focus:outline-none"
              />
              <div className="space-y-1.5">
                {filteredCatalog.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between border border-[#342c26] bg-[#1b1715] px-3 py-2 font-mono text-[11px]"
                  >
                    <div>
                      <div className="font-bold text-[#ede8de]">{item.name}</div>
                      <div className="text-[9px] text-[#85919b]">{item.code} · {item.category}</div>
                    </div>
                    <span className="text-[10px] text-[#d4a259]">{item.massKg} kg</span>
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
