/**
 * Split-Grid Inventory & Block Stack System
 *
 * - Dynamic slot capacity driven by equipped Backpack Tier (12 / 18 / 20 / 24 / 32 slots).
 * - 1-slot-per-block-type stackable block inventory (broken/crafted blocks stack up to 64 in one slot).
 * - Supports drag-and-drop swap, stack-merging, and quick-transfer between backpack and ANY container/corpse.
 * - Starts the player after the Plane Crash with ONLY a Crowbar (Empty Hand is always slot 0 on hotbar).
 * - Includes surface footprint eligibility check (`blockLeavesFootprint`).
 */

import { BLOCK_IDS, getBlockCatalogItem, MeleeWeaponId } from './catalog';
import {
  computeGearStats,
  EquipmentPaneSlot,
  EquippedGearLoadout,
  findPreferredPaneSlotForGear,
  GearInstance,
  getGearItem,
  legacyArmorTierToGearId,
  legacyBackpackTierToGearId,
  makeGearInstance,
} from './gearRegistry';
import { ArmorTierId, BackpackTierId, HandheldLightId } from './progression';
import {
  EXPANSION_BLOCK_REGISTRY,
  EXPANSION_ITEM_REGISTRY,
  type ItemConditionMeta,
  type ModularToolBuild,
} from './ironAshfallRegistry';

import { ATTACHMENT_REGISTRY, getAttachmentDef } from './attachments';
import { COOKWARE_REGISTRY, CookwareId, FOOD_COOK_PROFILES, FoodDoneness, FoodFreshness } from './cooking';

export type InventoryItemCategory =
  | 'weapon'
  | 'melee'
  | 'ammo'
  | 'block'
  | 'food'
  | 'medical'
  | 'material'
  | 'equipable'
  | 'quest'
  | 'attachment'
  | 'cookware';

export type EquipableItemKind = 'watch' | 'backpack' | 'armor' | 'light';

export interface InventorySlotItem {
  id: string;
  code: string;
  name: string;
  category: InventoryItemCategory;
  quantity: number;
  maxStack: number;
  iconColor: string;
  iconGlyph: string;
  summary: string;
  blockId?: number;
  wytexTileId?: number;
  weaponCode?: string;
  meleeId?: MeleeWeaponId;
  ammoKey?: 'rifle3006' | 'carbine300blk' | 'shotgun12ga' | 'pistol9mm' | 'rimfire22' | 'arrows' | 'rocks';
  equipKind?: EquipableItemKind;
  equipValue?: BackpackTierId | ArmorTierId | HandheldLightId | 'watch';
  gearId?: string;
  attachmentId?: string;
  cookwareId?: CookwareId;
  vehicleKind?: string;
  durability?: number;
  maxDurability?: number;
  weightKg?: number;
  effectKind?:
    | 'bandage'
    | 'splint'
    | 'ki_tablet'
    | 'painkillers'
    | 'cbd_oil'
    | 'rolled_joint'
    | 'psilocybin_mushroom'
    | 'lions_mane_mushroom'
    | 'reishi_mushroom'
    | 'amanita_mushroom'
    | 'ration'
    | 'huckleberries'
    | 'cooked_meat'
    | 'roast_elk_steak'
    | 'bear_medallion'
    | 'smoked_rabbit'
    | 'venison_stew'
    | 'water_bottle'
    | 'raw_venison'
    | 'raw_poultry'
    | 'murky_water'
    | 'charcoal'
    | 'antibiotics'
    | 'antiseptic'
    | 'electrolytes'
    | 'herbal_tea'
    | 'suture_kit'
    | 'stim_injector'
    | 'empty_can'
    | 'empty_bottle'
    | 'apple_red'
    | 'apple_green'
    | 'apple_gold'
    | 'apple_spoiled'
    | 'dynamite'
    | 'frag_grenade';
  foodItemKey?: string;
  foodDoneness?: FoodDoneness;
  foodFreshness?: FoodFreshness;
  foodProgress?: number;
  foodTempC?: number;
  foodPurified?: boolean;
  foodSalted?: boolean;
  foodFatAdded?: boolean;
  foodSmoked?: boolean;
  foodAgeHours?: number;
  resourceKey?:
    | 'wood'
    | 'lumber'
    | 'stone'
    | 'iron'
    | 'coal'
    | 'lead'
    | 'brass'
    | 'cloth'
    | 'hemp'
    | 'yarrowHerbs'
    | 'berries'
    | 'rawVenison'
    | 'hide'
    | 'feathers'
    | 'mushrooms'
    | 'sticks'
    | 'thatch'
    | 'flint'
    | 'fat'
    | 'bone'
    | 'seasonedWood'
    | 'glassPanes'
    | 'rawPoultry'
    | 'cookedMeat'
    | 'copper'
    | 'tin'
    | 'sulfur'
    | 'silver'
    | 'gold'
    | 'uranium'
    | 'coyotePelt'
    | 'bearPelt'
    | 'bearClaw';
  expansionItemId?: string;
  conditionMeta?: ItemConditionMeta;
  modularTool?: ModularToolBuild;
  /** Persistent items stored inside this backpack when unequipped (never dropped on ground!). */
  containedItems?: Array<InventorySlotItem | null>;
  /** Extra slot capacity provided when this item is a backpack. */
  backpackBonusSlots?: number;
  /** True for placeable Territory Flag banners. */
  isTerritoryFlag?: boolean;
}

export interface InventoryState {
  capacity: number;
  slots: Array<InventorySlotItem | null>;
}

let nextSlotItemUid = 1;

export function makeSlotItemUid(prefix = 'itm'): string {
  return `${prefix}_${nextSlotItemUid++}`;
}

export function createEmptyGrid(capacity: number): Array<InventorySlotItem | null> {
  return Array.from({ length: Math.max(1, capacity) }, () => null);
}

/**
 * Plane crash starter inventory: Crowbar + 1 emergency bandage + Field PDA device (map & event pings).
 */
export function makePdaInventoryItem(): InventorySlotItem {
  return {
    id: makeSlotItemUid('pda'),
    code: 'pda_device',
    name: 'Field PDA',
    category: 'equipable',
    quantity: 1,
    maxStack: 1,
    iconColor: '#4c7c96',
    iconGlyph: 'PDA',
    summary: 'Ruggedized tactical PDA terminal — press [M] to open the map and track live airdrop/ambush pings.',
  };
}

export const STARTER_MELEE_POOL: ReadonlyArray<MeleeWeaponId> = [
  'crowbar',
  'hatchet',
  'machete',
  'spiked_bat',
  'fire_axe',
  'copper_pipe_club',
];

export const STARTER_MP_LOW_CALIBER_PISTOLS: ReadonlyArray<{
  code: string;
  ammoKey: 'pistol9mm' | 'rimfire22';
  ammoCount: number;
}> = [
  { code: 'wpn_9mm_pistol', ammoKey: 'pistol9mm', ammoCount: 45 },
  { code: 'wpn_22lr_trail', ammoKey: 'rimfire22', ammoCount: 60 },
  { code: 'wpn_22lr_plinking_pistol', ammoKey: 'rimfire22', ammoCount: 60 },
  { code: 'wpn_1911_45_acp', ammoKey: 'pistol9mm', ammoCount: 35 },
  { code: 'wpn_357_revolver', ammoKey: 'pistol9mm', ammoCount: 30 },
];

export function pickRandomStarterMelee(rng: () => number = Math.random): MeleeWeaponId {
  return STARTER_MELEE_POOL[Math.floor(rng() * STARTER_MELEE_POOL.length) % STARTER_MELEE_POOL.length];
}

export function pickRandomStarterPistol(rng: () => number = Math.random) {
  return STARTER_MP_LOW_CALIBER_PISTOLS[Math.floor(rng() * STARTER_MP_LOW_CALIBER_PISTOLS.length) % STARTER_MP_LOW_CALIBER_PISTOLS.length];
}

export function createStarterInventory(capacity = 12): InventoryState {
  const slots = createEmptyGrid(capacity);
  slots[0] = makeMeleeInventoryItem(pickRandomStarterMelee());
  slots[1] = makeMedicalInventoryItem('bandage', 1);
  slots[2] = makePdaInventoryItem();
  return { capacity, slots };
}

export function makeMeleeInventoryItem(meleeId: MeleeWeaponId): InventorySlotItem {
  const defs: Record<
    MeleeWeaponId,
    { name: string; glyph: string; color: string; summary: string }
  > = {
    empty_hand: {
      name: 'Empty Hands',
      glyph: 'HND',
      color: '#c7a484',
      summary: 'Bare survival hands — fastest sprint & clean interaction.',
    },
    crowbar: {
      name: 'Salvaged Steel Crowbar',
      glyph: 'BAR',
      color: '#a35645',
      summary: 'Pries open crash luggage, breaks planks, and cleaves infected.',
    },
    hatchet: {
      name: 'Camp Hatchet',
      glyph: 'HAT',
      color: '#8c694a',
      summary: 'Fast chopping hatchet for pine logs and close-quarters defense.',
    },
    fire_axe: {
      name: 'Firefighter Axe',
      glyph: 'AXE',
      color: '#b64638',
      summary: 'Heavy two-handed timber axe with devastating charged cleave.',
    },
    spiked_bat: {
      name: 'Spiked Ranch Bat',
      glyph: 'BAT',
      color: '#9c7848',
      summary: 'High-stagger barbed timber bat for crowd control.',
    },
    machete: {
      name: 'Brush Machete',
      glyph: 'MCH',
      color: '#7c8b8e',
      summary: 'Rapid slash blade for tall foliage, hemp, and close defense.',
    },
    pickaxe: {
      name: 'Miner Pickaxe',
      glyph: 'PCK',
      color: '#7c8594',
      summary: 'Fast stone, ore, brick, cinderblock, and vault mining tool.',
    },
    shovel: {
      name: 'Trench Shovel',
      glyph: 'SHV',
      color: '#857463',
      summary: 'Rapidly digs dirt, loam, mud, clay, gravel, and snowdrifts.',
    },
    handsaw: {
      name: 'Carpenter Handsaw',
      glyph: 'SAW',
      color: '#a89268',
      summary: 'Rhythmic push-pull saw that mills logs & planks into extra Milled Lumber.',
    },
    stone_knife: {
      name: 'Knapped Stone Knife',
      glyph: 'KNV',
      color: '#8d8f86',
      summary: 'Crude flint blade lashed to greenwood. Skins hides and cuts tall grass for thatch.',
    },
    stone_hatchet: {
      name: 'Lashed Stone Hatchet',
      glyph: 'SHT',
      color: '#827664',
      summary: 'River-stone head lashed with plant fiber. Reliable early timber chopper.',
    },
    stone_pickaxe: {
      name: 'Lashed Stone Pickaxe',
      glyph: 'SPK',
      color: '#7c7b72',
      summary: 'Chipped flint pick lashed to a straight branch for breaking stone.',
    },
    wooden_spear: {
      name: 'Sharpened Wooden Spear',
      glyph: 'SPR',
      color: '#9c7448',
      summary: 'Fire-hardened thrusting spear with extended reach against infected.',
    },
    copper_pipe_club: {
      name: 'Flanged Copper Pipe Club',
      glyph: 'CPC',
      color: '#b87344',
      summary: 'Heavy salvaged copper plumbing pipe capped with brass fittings.',
    },
    copper_blade: {
      name: 'Hammered Copper Blade',
      glyph: 'CBL',
      color: '#c47b47',
      summary: 'Hand-forged makeshift copper knife blade lashed to a leather grip.',
    },
  };
  const d = defs[meleeId];
  return {
    id: makeSlotItemUid('melee'),
    code: `tool_${meleeId}`,
    name: d.name,
    category: 'melee',
    quantity: 1,
    maxStack: 1,
    iconColor: d.color,
    iconGlyph: d.glyph,
    summary: d.summary,
    meleeId,
  };
}

export function makeWeaponInventoryItem(weaponCode: string, displayName: string): InventorySlotItem {
  const isBow = weaponCode === 'wpn_hunting_bow';
  return {
    id: makeSlotItemUid('wpn'),
    code: weaponCode,
    name: displayName,
    category: 'weapon',
    quantity: 1,
    maxStack: 1,
    iconColor: isBow ? '#6b7e5c' : '#5e6b74',
    iconGlyph: isBow ? 'BOW' : 'GUN',
    summary: isBow
      ? 'Silent compound hunting bow with draw tension & recoverable arrows.'
      : 'Frontier firearm — click Equip or keep in backpack to load into hotbar.',
    weaponCode,
  };
}

export function makeBlockInventoryItem(blockId: number, quantity = 1): InventorySlotItem {
  const cat = getBlockCatalogItem(blockId);
  const name = cat?.name ?? `Block #${blockId}`;
  return {
    id: makeSlotItemUid('blk'),
    code: `block_${blockId}`,
    name,
    category: 'block',
    quantity: Math.max(1, quantity),
    maxStack: 64,
    iconColor: '#6d7768',
    iconGlyph: 'BLK',
    summary: `Placeable building block (1 slot per block type, stacks to 64).`,
    blockId,
    wytexTileId: cat?.voxelBlock?.wytexTileId ?? 0,
  };
}

export function makeMedicalInventoryItem(
  effectKind: NonNullable<InventorySlotItem['effectKind']>,
  quantity = 1,
): InventorySlotItem {
  const table: Record<
    typeof effectKind,
    {
      name: string;
      category: InventoryItemCategory;
      maxStack: number;
      color: string;
      glyph: string;
      summary: string;
    }
  > = {
    bandage: {
      name: 'Hemostatic Bandage',
      category: 'medical',
      maxStack: 8,
      color: '#c75a4e',
      glyph: 'BND',
      summary: 'Stops bleeding across hit zones and restores +420 mL blood.',
    },
    splint: {
      name: 'SAM Field Splint',
      category: 'medical',
      maxStack: 4,
      color: '#c98842',
      glyph: 'SPL',
      summary: 'Stabilizes fractured limbs and restores mobility.',
    },
    ki_tablet: {
      name: 'KI Anti-Rad Tablets',
      category: 'medical',
      maxStack: 8,
      color: '#86b562',
      glyph: 'RAD',
      summary: 'Clears 28 mSv of Continuity Vault reactor & underground radiation.',
    },
    painkillers: {
      name: 'Frontier Painkillers',
      category: 'medical',
      maxStack: 8,
      color: '#d49d56',
      glyph: 'PNK',
      summary: 'Masks limb pain, boosts stamina regen & steadies aim for 60s.',
    },
    cbd_oil: {
      name: 'Hemp CBD Tincture Oil',
      category: 'medical',
      maxStack: 6,
      color: '#6ea86a',
      glyph: 'CBD',
      summary: 'Steady gentle healing (+32 HP over time), lowers heart rate & calms tremors.',
    },
    rolled_joint: {
      name: 'Rolled Hemp Joint',
      category: 'medical',
      maxStack: 8,
      color: '#7da260',
      glyph: 'JNT',
      summary: 'Calms nerves, cuts aim sway & warms morale (-adrenaline, +calm).',
    },
    psilocybin_mushroom: {
      name: 'Psilocybin Meadow Cap',
      category: 'food',
      maxStack: 8,
      color: '#d4a048',
      glyph: 'PSI',
      summary: 'Golden-cap meadow mushroom. Heightens perception/focus and grants +Perception.',
    },
    lions_mane_mushroom: {
      name: "Lion's Mane Mushroom",
      category: 'food',
      maxStack: 8,
      color: '#efe8d8',
      glyph: 'LNM',
      summary: 'Shaggy ivory forest fungus. Restores calories, stamina recovery & steady focus.',
    },
    reishi_mushroom: {
      name: 'Reishi Shelf Fungus',
      category: 'medical',
      maxStack: 8,
      color: '#a32e1e',
      glyph: 'RSH',
      summary: 'Medicinal lacquered polypore. Boosts immunity, calms sickness & restores vitality.',
    },
    amanita_mushroom: {
      name: 'Amanita Fly Agaric',
      category: 'food',
      maxStack: 8,
      color: '#c92e26',
      glyph: 'AMN',
      summary: 'Scarlet white-spotted woodland mushroom. Highly toxic if eaten raw!',
    },
    ration: {
      name: 'Canned Ranch Stew',
      category: 'food',
      maxStack: 6,
      color: '#b87f4a',
      glyph: 'STW',
      summary: 'Hearty frontier ration (+580 kcal, +26% hydration, +0.9°C warmth).',
    },
    huckleberries: {
      name: 'Wild Ridge Huckleberries',
      category: 'food',
      maxStack: 16,
      color: '#6b5da8',
      glyph: 'BRY',
      summary: 'Fresh alpine berries (+160 kcal, +18% hydration, +8 HP).',
    },
    cooked_meat: {
      name: 'Seared Venison Jerky',
      category: 'food',
      maxStack: 10,
      color: '#9e533c',
      glyph: 'JKY',
      summary: 'Smoked backcountry meat (+640 kcal, +24 HP, +0.7°C warmth).',
    },
    roast_elk_steak: {
      name: 'Roast Elk Steak',
      category: 'food',
      maxStack: 6,
      color: '#964234',
      glyph: 'ELK',
      summary: 'Thick campfire-seared elk steak (+740 kcal, +34 HP, +1.0°C warmth).',
    },
    bear_medallion: {
      name: 'Glazed Bear Medallion',
      category: 'food',
      maxStack: 6,
      color: '#8f442c',
      glyph: 'BRM',
      summary: 'Rich fat-glazed bear cut (+860 kcal, +42 HP, +1.2°C warmth).',
    },
    smoked_rabbit: {
      name: 'Smoked Trail Rabbit',
      category: 'food',
      maxStack: 8,
      color: '#a66240',
      glyph: 'RBT',
      summary: 'Crisp wood-smoked rabbit (+490 kcal, +26 HP, +12% hydration).',
    },
    venison_stew: {
      name: 'Hearty Venison Stew',
      category: 'food',
      maxStack: 4,
      color: '#8a4224',
      glyph: 'STW',
      summary: 'Simmered pot stew (+680 kcal, +42% hydration, +38 HP, +1.6°C warmth).',
    },
    water_bottle: {
      name: 'Snowmelt Canteen',
      category: 'food',
      maxStack: 4,
      color: '#4e8bb0',
      glyph: 'H2O',
      summary: 'Clean mountain water (+42% hydration).',
    },
    raw_venison: {
      name: 'Raw Venison Steak',
      category: 'food',
      maxStack: 6,
      color: '#8e3b38',
      glyph: 'RAW',
      summary: 'Uncooked game meat. Cook over campfire or stove before eating!',
    },
    raw_poultry: {
      name: 'Raw Game Bird Breast',
      category: 'food',
      maxStack: 6,
      color: '#c98e7c',
      glyph: 'PLT',
      summary: 'Uncooked poultry. High parasite risk if eaten raw — roast thoroughly.',
    },
    murky_water: {
      name: 'Murky Creek Water',
      category: 'food',
      maxStack: 4,
      color: '#5a6e4b',
      glyph: 'MRK',
      summary: 'Untreated water. Boil in a pot or tin can over heat before drinking.',
    },
    charcoal: {
      name: 'Activated Charcoal Tabs',
      category: 'medical',
      maxStack: 8,
      color: '#3e4246',
      glyph: 'CHR',
      summary: 'Neutralizes food poisoning & waterborne toxins quickly.',
    },
    antibiotics: {
      name: 'Broad-Spectrum Antibiotics',
      category: 'medical',
      maxStack: 6,
      color: '#d9c484',
      glyph: 'ABX',
      summary: 'Clears wound infection, reduces food sickness, supports thorax recovery.',
    },
    antiseptic: {
      name: 'Antiseptic Tincture',
      category: 'medical',
      maxStack: 6,
      color: '#6e9ac4',
      glyph: 'ATS',
      summary: 'Disinfects open bleeds and cuts wound infection risk sharply.',
    },
    electrolytes: {
      name: 'Electrolyte Salt Packet',
      category: 'medical',
      maxStack: 8,
      color: '#68b4a4',
      glyph: 'ELY',
      summary: 'Rapidly restores hydration (+52%) and stamina (+35%).',
    },
    herbal_tea: {
      name: 'Pine-Needle Herbal Tea',
      category: 'food',
      maxStack: 4,
      color: '#a87d46',
      glyph: 'TEA',
      summary: 'Warm alpine brew (+32% H2O, +0.85°C core temp, 90s stamina boost).',
    },
    suture_kit: {
      name: 'Field Suture Kit',
      category: 'medical',
      maxStack: 3,
      color: '#b84b45',
      glyph: 'SUT',
      summary: 'Stops all heavy bleeds, restores +650 mL blood, reduces infection.',
    },
    stim_injector: {
      name: 'Epinephrine Autoinjector',
      category: 'medical',
      maxStack: 3,
      color: '#d6a43e',
      glyph: 'STM',
      summary: 'Emergency surge: full stamina, adrenaline & pain masking (crash after 90s).',
    },
    empty_can: {
      name: 'Empty Tin Can',
      category: 'material',
      maxStack: 8,
      color: '#8e969e',
      glyph: 'CAN',
      summary: 'Salvageable steel tin — craft into an improvised tin cooking pot.',
    },
    empty_bottle: {
      name: 'Empty Canteen Bottle',
      category: 'material',
      maxStack: 4,
      color: '#7f9aa8',
      glyph: 'BTL',
      summary: 'Reusable bottle — refill at creeks or ponds and boil to purify.',
    },
    apple_red: {
      name: 'Crisp Red Apple',
      category: 'food',
      maxStack: 10,
      color: '#b83c36',
      glyph: 'APR',
      summary: 'Fresh orchard apple (+180 kcal, +14% hydration, +6 HP).',
    },
    apple_green: {
      name: 'Tart Green Apple',
      category: 'food',
      maxStack: 10,
      color: '#73a84a',
      glyph: 'APG',
      summary: 'Crisp Granny Smith apple (+165 kcal, +18% hydration, +5 HP).',
    },
    apple_gold: {
      name: 'Golden Honey Apple',
      category: 'food',
      maxStack: 10,
      color: '#d9b44a',
      glyph: 'APY',
      summary: 'Sweet wild-grafted apple (+220 kcal, +16% hydration, +12 HP).',
    },
    apple_spoiled: {
      name: 'Spoiled Rotten Apple',
      category: 'material',
      maxStack: 10,
      color: '#5a4636',
      glyph: 'ROT',
      summary: 'Soft brown and bruised — cannot be eaten. Useful as compost or bait.',
    },
    dynamite: {
      name: 'Dynamite Stick Bundle',
      category: 'medical',
      maxStack: 8,
      color: '#c9382e',
      glyph: 'DYN',
      summary: 'Heavy mining explosive. Carves real blast craters through rock, ore, terrain & walls. [LMB] to light & throw.',
    },
    frag_grenade: {
      name: 'M67 Frag Grenade',
      category: 'medical',
      maxStack: 6,
      color: '#526640',
      glyph: 'FRG',
      summary: 'Military fragmentation grenade. Wide lethal shrapnel blast with minimal terrain cratering. [LMB] to pull pin & throw.',
    },
  };
  const d = table[effectKind];
  return {
    id: makeSlotItemUid('med'),
    code: `use_${effectKind}`,
    name: d.name,
    category: d.category,
    quantity: Math.max(1, quantity),
    maxStack: d.maxStack,
    iconColor: d.color,
    iconGlyph: d.glyph,
    summary: d.summary,
    effectKind,
  };
}

export function makeGearInventoryItem(gearId: string, durabilityOverride?: number): InventorySlotItem {
  const def = getGearItem(gearId);
  if (!def) {
    return makeEquipableInventoryItem('armor', 'flannel', gearId, 'Frontier wearable item.');
  }
  const maxD = def.maxDurability;
  const dur =
    typeof durabilityOverride === 'number'
      ? Math.max(1, Math.min(maxD, Math.round(durabilityOverride)))
      : def.durability;
  const equipKind: EquipableItemKind | undefined =
    def.slot === 'watch'
      ? 'watch'
      : def.slot === 'backpack'
        ? 'backpack'
        : def.legacyArmorTier
          ? 'armor'
          : undefined;
  const equipValue =
    def.slot === 'watch'
      ? 'watch'
      : def.legacyBackpackTier ?? def.legacyArmorTier;
  return {
    id: makeSlotItemUid('gear'),
    code: `gear_${def.id}`,
    name: def.name,
    category: 'equipable',
    quantity: 1,
    maxStack: 1,
    iconColor: def.tintColor,
    iconGlyph: def.shortTag,
    summary: def.summary,
    equipKind,
    equipValue,
    gearId: def.id,
    durability: dur,
    maxDurability: maxD,
    weightKg: def.weight,
  };
}

export function makeEquipableInventoryItem(
  equipKind: EquipableItemKind,
  equipValue: BackpackTierId | ArmorTierId | HandheldLightId | 'watch',
  name: string,
  summary: string,
): InventorySlotItem {
  const colorMap: Record<EquipableItemKind, string> = {
    watch: '#d1b262',
    backpack: '#7c6a4a',
    armor: '#5b6e66',
    light: '#64c27c',
  };
  const glyphMap: Record<EquipableItemKind, string> = {
    watch: 'CLK',
    backpack: 'PAK',
    armor: 'ARM',
    light: 'LGT',
  };
  const gearId =
    equipKind === 'watch'
      ? 'field_wristwatch'
      : equipKind === 'backpack'
        ? legacyBackpackTierToGearId(equipValue as BackpackTierId) ?? undefined
        : equipKind === 'armor'
          ? legacyArmorTierToGearId(equipValue as ArmorTierId)
          : undefined;
  const gearDef = gearId ? getGearItem(gearId) : null;
  return {
    id: makeSlotItemUid('eq'),
    code: gearDef ? `gear_${gearDef.id}` : `eq_${equipKind}_${equipValue}`,
    name,
    category: 'equipable',
    quantity: 1,
    maxStack: 1,
    iconColor: gearDef ? gearDef.tintColor : colorMap[equipKind],
    iconGlyph: gearDef ? gearDef.shortTag : glyphMap[equipKind],
    summary,
    equipKind,
    equipValue,
    gearId: gearDef?.id,
    durability: gearDef?.durability,
    maxDurability: gearDef?.maxDurability,
    weightKg: gearDef?.weight,
  };
}

export function makeBedrollInventoryItem(): InventorySlotItem {
  return {
    id: makeSlotItemUid('bedroll'),
    code: 'deploy_bedroll',
    name: 'Canvas Survival Bedroll',
    category: 'material',
    quantity: 1,
    maxStack: 1,
    iconColor: '#5e704c',
    iconGlyph: 'BED',
    summary: 'Portable canvas sleeping bag. Select and Right-Click/Use to pitch on the ground, [F] to sleep, [G] to roll back up.',
  };
}

export function makeAmmoInventoryItem(
  ammoKey: 'rifle3006' | 'carbine300blk' | 'shotgun12ga' | 'pistol9mm' | 'rimfire22' | 'arrows' | 'rocks',
  quantity: number,
): InventorySlotItem {
  const labels: Record<typeof ammoKey, { name: string; glyph: string; color: string }> = {
    rifle3006: { name: '.30-06 / 7.62 Rifle Rounds', glyph: '306', color: '#c49d56' },
    carbine300blk: { name: '5.56 / .300 Carbine Rounds', glyph: '556', color: '#a89652' },
    shotgun12ga: { name: '12ga Buckshot Shells', glyph: '12G', color: '#b84c3c' },
    pistol9mm: { name: '9mm / .357 Sidearm Rounds', glyph: '9MM', color: '#ba8c52' },
    rimfire22: { name: '.22 LR Trail Rounds', glyph: '.22', color: '#9c9264' },
    arrows: { name: 'Broadhead Hunting Arrows', glyph: 'ARW', color: '#6b8e5e' },
    rocks: { name: 'Pocket Sling Rocks', glyph: 'RCK', color: '#8f9396' },
  };
  const d = labels[ammoKey];
  return {
    id: makeSlotItemUid('ammo'),
    code: `ammo_${ammoKey}`,
    name: d.name,
    category: 'ammo',
    quantity: Math.max(1, quantity),
    maxStack: 60,
    iconColor: d.color,
    iconGlyph: d.glyph,
    summary:
      ammoKey === 'rocks'
        ? 'Smooth creek stones gathered from the ground — load straight into the Frontier Slingshot!'
        : `Ammunition stack — click Use or drag into backpack to add to ammo reserves.`,
    ammoKey,
  };
}

export function makeMaterialInventoryItem(
  resourceKey: NonNullable<InventorySlotItem['resourceKey']>,
  name: string,
  quantity: number,
  color = '#8a7a62',
  glyph = 'MAT',
): InventorySlotItem {
  return {
    id: makeSlotItemUid('mat'),
    code: `mat_${resourceKey}`,
    name,
    category: 'material',
    quantity: Math.max(1, quantity),
    maxStack: 48,
    iconColor: color,
    iconGlyph: glyph,
    summary: `Crafting & survival material (${name}).`,
    resourceKey,
  };
}

export function makeQuestInventoryItem(code: string, name: string, summary: string): InventorySlotItem {
  return {
    id: makeSlotItemUid('qst'),
    code,
    name,
    category: 'quest',
    quantity: 1,
    maxStack: 4,
    iconColor: '#d4a84c',
    iconGlyph: 'QST',
    summary,
  };
}

/**
 * Adds an item into a slot grid, stacking with matching `code` up to `maxStack` first,
 * then filling the first empty slot. Returns leftover quantity that could not fit.
 */
export function addItemToGrid(
  slots: Array<InventorySlotItem | null>,
  item: InventorySlotItem,
): number {
  let remaining = item.quantity;
  if (item.maxStack > 1) {
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      const existing = slots[i];
      if (existing && existing.code === item.code && existing.quantity < existing.maxStack) {
        const take = Math.min(remaining, existing.maxStack - existing.quantity);
        existing.quantity += take;
        remaining -= take;
      }
    }
  }
  while (remaining > 0) {
    const emptyIdx = slots.findIndex((s) => s === null);
    if (emptyIdx === -1) break;
    const put = Math.min(remaining, item.maxStack);
    slots[emptyIdx] = {
      ...item,
      id: makeSlotItemUid('itm'),
      quantity: put,
    };
    remaining -= put;
  }
  return remaining;
}

export function removeItemCodeFromGrid(
  slots: Array<InventorySlotItem | null>,
  code: string,
  amount = 1,
): number {
  let needed = amount;
  for (let i = 0; i < slots.length && needed > 0; i++) {
    const s = slots[i];
    if (!s || s.code !== code) continue;
    const take = Math.min(needed, s.quantity);
    s.quantity -= take;
    needed -= take;
    if (s.quantity <= 0) slots[i] = null;
  }
  return amount - needed;
}

/**
 * Unturned / EFT Drag-and-Drop transfer between any two grids (or within the same grid).
 * - If destination is empty -> moves item.
 * - If destination has same `code` and stackable -> merges up to `maxStack`.
 * - Otherwise -> swaps the two slots cleanly.
 */
export function transferBetweenSlotGrids(
  fromGrid: Array<InventorySlotItem | null>,
  fromIdx: number,
  toGrid: Array<InventorySlotItem | null>,
  toIdx: number,
): boolean {
  if (fromIdx < 0 || fromIdx >= fromGrid.length || toIdx < 0 || toIdx >= toGrid.length) {
    return false;
  }
  if (fromGrid === toGrid && fromIdx === toIdx) return false;
  const src = fromGrid[fromIdx];
  if (!src) return false;
  const dst = toGrid[toIdx];

  if (!dst) {
    toGrid[toIdx] = src;
    fromGrid[fromIdx] = null;
    return true;
  }

  if (dst.code === src.code && dst.maxStack > 1 && dst.quantity < dst.maxStack) {
    const room = dst.maxStack - dst.quantity;
    const moved = Math.min(room, src.quantity);
    dst.quantity += moved;
    src.quantity -= moved;
    if (src.quantity <= 0) fromGrid[fromIdx] = null;
    return true;
  }

  // Swap slots
  toGrid[toIdx] = src;
  fromGrid[fromIdx] = dst;
  return true;
}

/**
 * Quick-moves a slot item from one grid to the first stackable/empty slot in the destination grid.
 */
export function quickTransferSlot(
  fromGrid: Array<InventorySlotItem | null>,
  fromIdx: number,
  toGrid: Array<InventorySlotItem | null>,
): boolean {
  const src = fromGrid[fromIdx];
  if (!src) return false;
  const leftover = addItemToGrid(toGrid, src);
  if (leftover === src.quantity) return false;
  if (leftover <= 0) {
    fromGrid[fromIdx] = null;
  } else {
    src.quantity = leftover;
  }
  return true;
}

export function resizeInventoryCapacity(inv: InventoryState, newCapacity: number): InventorySlotItem[] {
  const clamped = Math.max(12, Math.min(40, newCapacity));
  const overflow: InventorySlotItem[] = [];
  if (clamped > inv.slots.length) {
    while (inv.slots.length < clamped) inv.slots.push(null);
  } else if (clamped < inv.slots.length) {
    // First compact any trailing-slot items into open holes within [0 .. clamped - 1]
    for (let i = clamped; i < inv.slots.length; i++) {
      const itm = inv.slots[i];
      if (!itm) continue;
      inv.slots[i] = null;
      const holeIdx = inv.slots.findIndex((s, idx) => idx < clamped && s === null);
      if (holeIdx !== -1) {
        inv.slots[holeIdx] = itm;
      } else {
        overflow.push(itm);
      }
    }
    inv.slots.length = clamped;
  }
  inv.capacity = clamped;
  return overflow;
}

export interface GearSwapResult {
  ok: boolean;
  reason?: string;
  overflow: InventorySlotItem[];
}

export function resolveItemGearId(item: InventorySlotItem): string | null {
  if (item.gearId && getGearItem(item.gearId)) return item.gearId;
  const expId = item.expansionItemId ?? item.code ?? item.id;
  const expGearMap: Record<string, string> = {
    item_hazmat_undersuit_std: 'hazmat_undersuit',
    item_hazmat_undersuit_lead: 'hazmat_undersuit_lead',
    item_thermal_longjohns: 'thermal_longjohns',
    item_biomesh_liner: 'biomesh_liner',
    item_flannel_shirt: 'red_flannel',
    item_leather_duster: 'leather_duster',
    item_kevlar_vest: 'sheriff_kevlar',
    item_plate_carrier: 'guard_plate',
    item_hard_hat: 'hard_hat',
    item_ballistic_helmet: 'ballistic_helmet',
    item_respirator_half: 'respirator_mask',
    item_respirator: 'respirator_mask',
    item_bandana_mask: 'bandana_mask',
    item_cargo_pants: 'cargo_pants',
    item_canvas_cargo_pants: 'cargo_pants',
    item_combat_boots: 'combat_boots',
    item_alpine_pack: 'alpine_pack',
    item_tactical_pack: 'tactical_pack',
    item_daypack: 'daypack',
    item_hemp_rucksack: 'hemp_rucksack',
    // Extended Iron Ashfall armor / clothing / helmets / packs
    item_work_shirt: 'work_shirt',
    item_quilted_jacket: 'quilted_jacket',
    item_insulated_parka: 'insulated_parka',
    item_rain_poncho: 'rain_poncho',
    item_leather_chaps: 'leather_chaps',
    item_ghillie_brush_wrap: 'ghillie_brush_wrap',
    item_padded_rawhide_vest: 'padded_rawhide_vest',
    item_quilted_gambeson: 'quilted_gambeson',
    item_scrap_tire_cuirass: 'scrap_tire_cuirass',
    item_leather_brigandine: 'leather_brigandine',
    item_riot_vest: 'riot_vest',
    item_boiler_plate_rig: 'boiler_plate_rig',
    item_ceramic_plate_carrier: 'ceramic_plate_carrier',
    item_welded_steel_breastplate: 'welded_steel_breastplate',
    item_composite_patrol_armor: 'composite_patrol_armor',
    item_exclusion_hardplate_rig: 'exclusion_hardplate_rig',
    item_cloth_cap: 'cloth_cap',
    item_welding_mask: 'welding_mask',
    item_motorcycle_helmet: 'motorcycle_helmet',
    item_steel_kettle_helm: 'steel_kettle_helm',
    item_ballistic_highcut_helmet: 'ballistic_highcut_helmet',
    item_dual_filter_respirator: 'dual_filter_respirator',
    item_hiking_boots: 'hiking_boots',
    item_steel_toe_boots: 'steel_toe_boots',
    item_rubber_marsh_boots: 'rubber_marsh_boots',
    item_bandolier: 'bandolier',
    item_scrap_chest_rig: 'scrap_chest_rig',
    item_leather_satchel: 'leather_satchel',
    item_hiking_pack: 'hiking_pack',
    item_military_frame_pack: 'military_frame_pack',
  };
  if (expId && expGearMap[expId] && getGearItem(expGearMap[expId])) {
    return expGearMap[expId];
  }
  if (expId?.startsWith('gear_')) {
    const stripped = expId.slice(5);
    if (getGearItem(stripped)) return stripped;
  }
  if (expId?.startsWith('item_')) {
    const stripped = expId.slice(5);
    if (getGearItem(stripped)) return stripped;
  }
  if (expId && getGearItem(expId)) return expId;
  if (item.equipKind === 'watch') return 'field_wristwatch';
  if (item.equipKind === 'backpack' && item.equipValue) {
    return legacyBackpackTierToGearId(item.equipValue as BackpackTierId);
  }
  if (item.equipKind === 'armor' && item.equipValue) {
    return legacyArmorTierToGearId(item.equipValue as ArmorTierId);
  }
  return null;
}

/**
 * Equips a gear item from `inv.slots[invIdx]` into `targetSlot` (or its preferred slot).
 * Compacts items into remaining space cleanly and returns any `overflow` when capacity shrinks
 * so callers can drop overflow on the ground or block instead of deleting items!
 */
export function equipGearFromInventorySlot(
  inv: InventoryState,
  equipped: EquippedGearLoadout,
  invIdx: number,
  targetSlot?: EquipmentPaneSlot,
  enduranceLevel = 0,
): GearSwapResult {
  if (invIdx < 0 || invIdx >= inv.slots.length) {
    return { ok: false, reason: 'Invalid slot.', overflow: [] };
  }
  const src = inv.slots[invIdx];
  if (!src) return { ok: false, reason: 'Empty slot.', overflow: [] };
  const gearId = resolveItemGearId(src);
  const def = getGearItem(gearId);
  if (!def) return { ok: false, reason: 'Item is not wearable gear.', overflow: [] };

  const isTrinketDef = def.slot === 'trinket';
  const trinketSlots: EquipmentPaneSlot[] = ['trinket1', 'trinket2', 'trinket3', 'trinket4'];
  const paneSlot = targetSlot ?? findPreferredPaneSlotForGear(equipped, def.id);
  if (!paneSlot) {
    if (isTrinketDef) {
      const alreadyWorn = trinketSlots.some((ts) => equipped[ts]?.gearId === def.id);
      return {
        ok: false,
        reason: alreadyWorn
          ? `${def.name} is already equipped.`
          : 'All 4 trinket slots are full — drag onto a slot to swap.',
        overflow: [],
      };
    }
    return { ok: false, reason: 'No compatible gear slot.', overflow: [] };
  }
  const isTrinketPane =
    paneSlot === 'trinket1' || paneSlot === 'trinket2' || paneSlot === 'trinket3' || paneSlot === 'trinket4';
  if (isTrinketPane ? def.slot !== 'trinket' : def.slot !== paneSlot) {
    return { ok: false, reason: `${def.name} cannot be worn in ${paneSlot}.`, overflow: [] };
  }
  if (isTrinketPane && trinketSlots.some((ts) => ts !== paneSlot && equipped[ts]?.gearId === def.id)) {
    return { ok: false, reason: `${def.name} is already equipped in another trinket slot.`, overflow: [] };
  }

  const prevInst = equipped[paneSlot];
  const nextInst = makeGearInstance(def.id, src.durability);
  if (!nextInst) return { ok: false, reason: 'Invalid gear definition.', overflow: [] };

  // Put displaced gear item back cleanly without wiping stacked gear items
  const displacedItem = prevInst ? makeGearInventoryItem(prevInst.gearId, prevInst.durability) : null;
  if (src.quantity > 1) {
    let destIdx = -1;
    if (displacedItem) {
      for (let i = 0; i < Math.min(inv.capacity, inv.slots.length); i++) {
        if (!inv.slots[i]) {
          destIdx = i;
          break;
        }
      }
      if (destIdx === -1) {
        return {
          ok: false,
          reason: 'Make room in backpack to swap stacked gear.',
          overflow: [],
        };
      }
    }
    src.quantity -= 1;
    if (displacedItem && destIdx >= 0) {
      inv.slots[destIdx] = displacedItem;
    }
  } else {
    inv.slots[invIdx] = displacedItem;
  }
  equipped[paneSlot] = nextInst;

  const stats = computeGearStats(equipped, enduranceLevel);
  const overflow = resizeInventoryCapacity(inv, stats.inventoryCapacity);
  return { ok: true, overflow };
}

/**
 * Moves worn gear from `equipped[paneSlot]` back into `inv`.
 * Handles backpack downsizing safely: moves displaced items into open holes first and returns any genuine overflow.
 */
export function unequipGearSlotToInventory(
  inv: InventoryState,
  equipped: EquippedGearLoadout,
  paneSlot: EquipmentPaneSlot,
  preferredInvIdx?: number,
  enduranceLevel = 0,
): GearSwapResult {
  const prevInst = equipped[paneSlot];
  if (!prevInst) return { ok: false, reason: 'Slot already empty.', overflow: [] };
  const gearInvItem = makeGearInventoryItem(prevInst.gearId, prevInst.durability);

  // Simulate post-unequip capacity first so we don't trap an item beyond the shrunk grid
  equipped[paneSlot] = null;
  const stats = computeGearStats(equipped, enduranceLevel);
  const targetCap = stats.inventoryCapacity;

  // Try placing into preferred slot if within targetCap, else first free hole inside [0..targetCap-1]
  let placed = false;
  if (
    typeof preferredInvIdx === 'number' &&
    preferredInvIdx >= 0 &&
    preferredInvIdx < targetCap &&
    inv.slots[preferredInvIdx] === null
  ) {
    inv.slots[preferredInvIdx] = gearInvItem;
    placed = true;
  } else {
    for (let i = 0; i < targetCap; i++) {
      if (inv.slots[i] === null) {
        inv.slots[i] = gearInvItem;
        placed = true;
        break;
      }
    }
  }

  const overflow = resizeInventoryCapacity(inv, targetCap);
  if (!placed) {
    overflow.unshift(gearInvItem);
  }
  return { ok: true, overflow };
}

export function getBlockInventoryStacks(inv: InventoryState): InventorySlotItem[] {
  return inv.slots.filter(
    (s): s is InventorySlotItem => s !== null && s.category === 'block' && typeof s.blockId === 'number',
  );
}

/**
 * Only soft/deformable outdoor terrain blocks leave visible footprints!
 * Hard stone, concrete, planks, metal, and asphalt never leave bootprints.
 */
export function blockLeavesFootprint(blockId: number): boolean {
  return (
    blockId === BLOCK_IDS.HIGH_PLAINS_LOAM ||
    blockId === BLOCK_IDS.SANDY_SAGE_SOIL ||
    blockId === BLOCK_IDS.MEADOW_SOD ||
    blockId === BLOCK_IDS.PINE_DUFF ||
    blockId === BLOCK_IDS.WET_BENTONITE_CLAY ||
    blockId === BLOCK_IDS.DRY_BENTONITE_CLAY ||
    blockId === BLOCK_IDS.RIVER_SILT ||
    blockId === BLOCK_IDS.RED_DESERT_SAND ||
    blockId === BLOCK_IDS.CREEK_GRAVEL ||
    blockId === BLOCK_IDS.SNOW_DRIFT ||
    blockId === BLOCK_IDS.PACKED_SNOW ||
    blockId === BLOCK_IDS.VOLCANIC_ASH ||
    blockId === BLOCK_IDS.CHARRED_DUFF ||
    blockId === BLOCK_IDS.PEAT_MOSS ||
    blockId === BLOCK_IDS.PACKED_RANCH_DIRT
  );
}

export function makeAttachmentInventoryItem(attachmentId: string, durability?: number): InventorySlotItem | null {
  const def = getAttachmentDef(attachmentId);
  if (!def) return null;
  return {
    id: makeSlotItemUid('att'),
    code: `att_${def.id}`,
    name: def.name,
    category: 'attachment',
    quantity: 1,
    maxStack: 1,
    iconColor: def.colorHex,
    iconGlyph: def.shortTag,
    summary: def.description,
    weightKg: def.weightKg,
    attachmentId: def.id,
    durability: def.maxDurability ? (durability ?? def.maxDurability) : undefined,
    maxDurability: def.maxDurability,
  };
}

export function makeCookwareInventoryItem(cookwareId: CookwareId): InventorySlotItem {
  const def = COOKWARE_REGISTRY[cookwareId];
  return {
    id: makeSlotItemUid('ckw'),
    code: `cw_${def.id}`,
    name: def.name,
    category: 'cookware',
    quantity: 1,
    maxStack: 1,
    iconColor: def.colorHex,
    iconGlyph: def.shortTag,
    summary: def.description,
    weightKg: def.weightKg,
    cookwareId: def.id,
  };
}

export function makeFoodInventoryItem(
  itemKey: string,
  quantity = 1,
  opts?: {
    doneness?: FoodDoneness;
    freshness?: FoodFreshness;
    progress?: number;
    tempC?: number;
    purified?: boolean;
    salted?: boolean;
    fatAdded?: boolean;
    smoked?: boolean;
    ageHours?: number;
  },
): InventorySlotItem {
  const profile = FOOD_COOK_PROFILES[itemKey] ?? FOOD_COOK_PROFILES.raw_venison;
  const doneness: FoodDoneness =
    opts?.doneness ?? (itemKey === 'cooked_meat' ? 'cooked' : itemKey === 'ration_can' || itemKey === 'huckleberries' ? 'cooked' : 'raw');
  const freshness: FoodFreshness = opts?.freshness ?? 'fresh';
  const progress = opts?.progress ?? (doneness === 'cooked' ? 0.78 : doneness === 'crispy' ? 1.05 : doneness === 'burnt' ? 1.35 : 0);
  const effectKind: InventorySlotItem['effectKind'] =
    itemKey === 'murky_water'
      ? opts?.purified ? 'water_bottle' : 'murky_water'
      : itemKey === 'raw_venison'
        ? doneness === 'raw' || doneness === 'warm' ? 'raw_venison' : 'cooked_meat'
        : itemKey === 'raw_poultry'
          ? doneness === 'raw' || doneness === 'warm' ? 'raw_poultry' : 'cooked_meat'
          : itemKey === 'huckleberries'
            ? 'huckleberries'
            : itemKey === 'cooked_meat'
              ? 'cooked_meat'
              : itemKey === 'roast_elk_steak'
                ? 'roast_elk_steak'
                : itemKey === 'bear_medallion'
                  ? 'bear_medallion'
                  : itemKey === 'smoked_rabbit'
                    ? 'smoked_rabbit'
                    : itemKey === 'venison_stew'
                      ? 'venison_stew'
                      : 'ration';
  const colorMap: Record<FoodDoneness, string> = {
    raw: '#b84b4b',
    warm: '#c9814a',
    seared: '#c89b44',
    cooked: '#6f9b53',
    crispy: '#cfa23a',
    burnt: '#463f3a',
  };
  const prefix = profile.isDrink ? (opts?.purified ? 'Purified ' : 'Unboiled ') : `${doneness.charAt(0).toUpperCase() + doneness.slice(1)} `;
  const glyphMap: Record<string, string> = {
    raw_venison: doneness === 'raw' ? 'RVM' : 'STK',
    raw_poultry: doneness === 'raw' ? 'RFL' : 'FWT',
    murky_water: opts?.purified ? 'H2O' : 'MRK',
    ration_can: 'CAN',
    huckleberries: 'BRY',
    raw_mushrooms: 'MSH',
    cooked_meat: 'CKM',
    roast_elk_steak: 'ELK',
    bear_medallion: 'BRM',
    smoked_rabbit: 'RBT',
    venison_stew: 'STW',
  };
  return {
    id: makeSlotItemUid('food'),
    code: `food_${itemKey}_${doneness}${opts?.purified ? '_pure' : ''}${opts?.salted ? '_salt' : ''}`,
    name: itemKey === 'ration_can' && doneness === 'raw' ? profile.label : `${prefix}${profile.label}${opts?.salted ? ' (Salted)' : ''}`,
    category: 'food',
    quantity: Math.max(1, Math.min(8, quantity)),
    maxStack: 8,
    iconColor: profile.isDrink ? (opts?.purified ? '#5fa8c9' : '#6c7a5c') : colorMap[doneness],
    iconGlyph: glyphMap[itemKey] ?? 'FD',
    summary: profile.isDrink
      ? opts?.purified ? 'Boiled safe drinking water.' : 'Murky creek water — boil at a fire before drinking!'
      : `${doneness.toUpperCase()} · ${freshness.toUpperCase()}${opts?.fatAdded ? ' · Fat-Seared' : ''}${opts?.smoked ? ' · Smoked' : ''}${opts?.salted ? ' · Salted' : ''}`,
    weightKg: profile.isDrink ? 0.6 : 0.35,
    effectKind,
    foodItemKey: itemKey,
    foodDoneness: doneness,
    foodFreshness: freshness,
    foodProgress: progress,
    foodTempC: opts?.tempC ?? 22,
    foodPurified: Boolean(opts?.purified),
    foodSalted: Boolean(opts?.salted),
    foodFatAdded: Boolean(opts?.fatAdded),
    foodSmoked: Boolean(opts?.smoked),
    foodAgeHours: opts?.ageHours ?? 0,
  };
}

export function mapExpansionItemFields(itemId: string): {
  category: InventoryItemCategory;
  gearId?: string;
  weaponCode?: string;
  meleeId?: MeleeWeaponId;
  ammoKey?: InventorySlotItem['ammoKey'];
  effectKind?: InventorySlotItem['effectKind'];
  resourceKey?: InventorySlotItem['resourceKey'];
  attachmentId?: string;
  cookwareId?: CookwareId;
  conditionMeta?: ItemConditionMeta;
} | null {
  const def = EXPANSION_ITEM_REGISTRY[itemId];
  if (!def) return null;
  const catMap: Record<string, InventoryItemCategory> = {
    raw_material: 'material',
    medical: 'medical',
    food_water: 'food',
    tool_utility: itemId.includes('pot') || itemId.includes('pan') || itemId.includes('canteen') ? 'cookware' : 'equipable',
    armor_clothing: 'equipable',
    melee_weapon: 'melee',
    firearm: 'weapon',
    ammo_variant: 'ammo',
    attachment: 'attachment',
  };
  const gearMap: Record<string, string> = {
    // Undersuits & base layers
    item_hazmat_undersuit_std: 'hazmat_undersuit',
    item_hazmat_undersuit_lead: 'hazmat_undersuit_lead',
    item_thermal_longjohns: 'thermal_longjohns',
    item_biomesh_liner: 'biomesh_liner',
    // Shirts, jackets, coats & outer wraps
    item_work_shirt: 'forest_flannel',
    item_quilted_jacket: 'forest_flannel',
    item_insulated_parka: 'leather_duster',
    item_rain_poncho: 'leather_duster',
    item_ghillie_brush_wrap: 'leather_duster',
    item_flannel_shirt: 'red_flannel',
    item_leather_duster: 'leather_duster',
    // Pants & leg gear
    item_canvas_cargo_pants: 'cargo_pants',
    item_leather_chaps: 'cargo_pants',
    item_cargo_pants: 'cargo_pants',
    // Vests, rigs & armor plates
    item_padded_rawhide_vest: 'sheriff_kevlar',
    item_quilted_gambeson: 'sheriff_kevlar',
    item_scrap_tire_cuirass: 'sheriff_kevlar',
    item_leather_brigandine: 'sheriff_kevlar',
    item_riot_vest: 'guard_plate',
    item_boiler_plate_rig: 'guard_plate',
    item_ceramic_plate_carrier: 'guard_plate',
    item_welded_steel_breastplate: 'guard_plate',
    item_composite_patrol_armor: 'guard_plate',
    item_exclusion_hardplate_rig: 'guard_plate',
    item_bandolier: 'sheriff_kevlar',
    item_scrap_chest_rig: 'sheriff_kevlar',
    item_kevlar_vest: 'sheriff_kevlar',
    item_plate_carrier: 'guard_plate',
    // Headgear & face protection
    item_cloth_cap: 'wool_beanie',
    item_hard_hat: 'hard_hat',
    item_welding_mask: 'respirator_mask',
    item_motorcycle_helmet: 'hard_hat',
    item_steel_kettle_helm: 'ballistic_helmet',
    item_ballistic_highcut_helmet: 'ballistic_helmet',
    item_ballistic_helmet: 'ballistic_helmet',
    item_dual_filter_respirator: 'respirator_mask',
    item_respirator_half: 'respirator_mask',
    item_respirator: 'respirator_mask',
    item_bandana_mask: 'bandana_mask',
    // Gloves & utility trinket/belt mappings
    item_work_gloves: 'flint_striker_fob',
    item_leather_gauntlets: 'copper_ground_strap',
    item_insulated_mittens: 'elk_talisman',
    // Footwear
    item_hiking_boots: 'trail_boots',
    item_steel_toe_boots: 'combat_boots',
    item_rubber_marsh_boots: 'combat_boots',
    item_combat_boots: 'combat_boots',
    // Backpacks & satchels
    item_leather_satchel: 'hemp_rucksack',
    item_hiking_pack: 'daypack',
    item_military_frame_pack: 'alpine_pack',
    item_alpine_pack: 'alpine_pack',
    item_tactical_pack: 'tactical_pack',
    item_daypack: 'daypack',
    item_hemp_rucksack: 'hemp_rucksack',
  };
  const weaponCodeMap: Record<string, string> = {
    item_pipe_pistol: 'wpn_pipe_pistol',
    item_pipe_shotgun: 'wpn_pipe_shotgun',
    item_black_powder_musket: 'wpn_black_powder_musket',
    item_22lr_plinking_pistol: 'wpn_22lr_plinking_pistol',
    item_357_wheel_revolver: 'wpn_357_revolver',
    item_semi_field_shotgun: 'wpn_semi_field_shotgun',
    item_bolt_308_rifle: 'wpn_bolt_308_rifle',
    item_dmr_marksman_rifle: 'wpn_dmr_marksman_rifle',
  };
  const meleeIdMap: Record<string, MeleeWeaponId> = {
    item_bone_shiv: 'stone_knife',
    item_heavy_club: 'spiked_bat',
    item_rebar_pipe: 'crowbar',
    item_broken_bottle_shank: 'stone_knife',
    item_nail_studded_bat: 'spiked_bat',
    item_pocket_knife: 'stone_knife',
    item_hunting_knife: 'machete',
    item_butcher_knife: 'machete',
    item_survival_machete: 'machete',
    item_combat_trench_knife: 'machete',
    item_framing_hammer: 'hatchet',
    item_wood_splitting_axe: 'fire_axe',
    item_sledgehammer: 'pickaxe',
    item_miners_pickaxe: 'pickaxe',
    item_wrench: 'crowbar',
    item_pitchfork: 'wooden_spear',
    item_scrap_halberd: 'wooden_spear',
    item_boar_spear: 'wooden_spear',
  };
  const ammoKey: InventorySlotItem['ammoKey'] =
    def.category === 'ammo_variant'
      ? itemId.includes('308') || itemId.includes('3006') || itemId.includes('762')
        ? 'rifle3006'
        : itemId.includes('556') || itemId.includes('300')
          ? 'carbine300blk'
          : itemId.includes('12g') || itemId.includes('slug') || itemId.includes('buck')
            ? 'shotgun12ga'
            : itemId.includes('22')
              ? 'rimfire22'
              : itemId.includes('arrow') || itemId.includes('bolt')
                ? 'arrows'
                : 'pistol9mm'
      : undefined;
  const effectKind: InventorySlotItem['effectKind'] =
    def.category === 'medical'
      ? itemId.includes('electrolyte')
        ? 'electrolytes'
        : itemId.includes('tea')
          ? 'herbal_tea'
          : itemId.includes('iodide') || itemId.includes('ki')
            ? 'ki_tablet'
            : itemId.includes('splint')
              ? 'splint'
              : itemId.includes('charcoal')
                ? 'charcoal'
                : itemId.includes('antibiotic')
                  ? 'antibiotics'
                  : itemId.includes('antiseptic') || itemId.includes('alcohol')
                    ? 'antiseptic'
                    : itemId.includes('suture')
                      ? 'suture_kit'
                      : itemId.includes('stim')
                        ? 'stim_injector'
                        : itemId.includes('pain')
                          ? 'painkillers'
                          : itemId.includes('salve') || itemId.includes('poultice')
                            ? 'cbd_oil'
                            : 'bandage'
      : def.category === 'food_water'
        ? itemId.includes('electrolyte')
          ? 'electrolytes'
          : itemId.includes('tea')
            ? 'herbal_tea'
            : itemId.includes('dirty') || itemId.includes('murky')
              ? 'murky_water'
              : itemId.includes('water')
                ? 'water_bottle'
                : itemId.includes('raw') && (itemId.includes('poultry') || itemId.includes('fowl'))
                  ? 'raw_poultry'
                  : itemId.includes('raw')
                    ? 'raw_venison'
                    : itemId.includes('meat') || itemId.includes('jerky') || itemId.includes('stew') || itemId.includes('cut') || itemId.includes('broth')
                      ? 'cooked_meat'
                      : itemId.includes('berry') || itemId.includes('berries')
                        ? 'huckleberries'
                        : 'ration'
        : undefined;
  const resourceKey: InventorySlotItem['resourceKey'] =
    def.category === 'raw_material'
      ? itemId.includes('charcoal') || itemId.includes('coal')
        ? 'coal'
        : itemId.includes('sulfur') || itemId.includes('saltpeter')
          ? 'sulfur'
          : itemId.includes('copper')
            ? 'copper'
            : itemId.includes('tin')
              ? 'tin'
              : itemId.includes('lead')
                ? 'lead'
                : itemId.includes('iron') || itemId.includes('steel')
                  ? 'iron'
                  : itemId.includes('thatch')
                    ? 'thatch'
                    : itemId.includes('wood') || itemId.includes('pitchwood')
                      ? 'wood'
                      : itemId.includes('limestone') || itemId.includes('stone') || itemId.includes('salt')
                        ? 'stone'
                        : undefined
      : undefined;
  // Map expansion attachments cleanly into our live ATTACHMENT_REGISTRY
  let attachmentId: string | undefined;
  if (def.category === 'attachment') {
    if (ATTACHMENT_REGISTRY[itemId]) attachmentId = itemId;
    else if (itemId.includes('suppress') || itemId.includes('silenc')) attachmentId = itemId.includes('oil') ? 'muz_oil_can_supp' : 'muz_machined_supp';
    else if (itemId.includes('comp')) attachmentId = 'muz_comp';
    else if (itemId.includes('brake')) attachmentId = 'muz_brake';
    else if (itemId.includes('choke')) attachmentId = 'muz_choke';
    else if (itemId.includes('holo')) attachmentId = 'opt_holo';
    else if (itemId.includes('8x') || itemId.includes('sniper')) attachmentId = 'opt_sniper_8x';
    else if (itemId.includes('4x') || itemId.includes('acog') || itemId.includes('scope')) attachmentId = 'opt_acog_4x';
    else if (itemId.includes('2x') || itemId.includes('prism')) attachmentId = 'opt_prism_2x';
    else if (itemId.includes('nv') || itemId.includes('night')) attachmentId = 'opt_nv_ranger';
    else if (itemId.includes('dot') || itemId.includes('optic') || itemId.includes('sight')) attachmentId = 'opt_red_dot';
    else if (itemId.includes('bipod')) attachmentId = 'und_bipod';
    else if (itemId.includes('vertical')) attachmentId = 'und_vertical_grip';
    else if (itemId.includes('grip')) attachmentId = 'und_angled_grip';
    else if (itemId.includes('sling')) attachmentId = 'und_sling';
    else if (itemId.includes('laser')) attachmentId = itemId.includes('green') ? 'rail_laser_green' : 'rail_laser_red';
    else if (itemId.includes('light')) attachmentId = 'rail_flashlight';
    else if (itemId.includes('drum')) attachmentId = 'mag_drum';
    else if (itemId.includes('mag')) attachmentId = 'mag_extended';
    else if (itemId.includes('stock')) attachmentId = 'stk_folding';
    else if (itemId.includes('wrap')) attachmentId = 'stk_camo_wrap';
  }
  const cookwareId: CookwareId | undefined = itemId.includes('frying') || itemId.includes('skillet')
    ? 'frying_pan'
    : itemId.includes('tin_can')
      ? 'tin_can_pot'
      : itemId.includes('pot')
        ? 'cooking_pot'
        : itemId.includes('canteen')
          ? 'canteen'
          : undefined;
  const conditionMeta: ItemConditionMeta | undefined = def.meleeStats
    ? { durability: def.meleeStats.maxDurability, maxDurability: def.meleeStats.maxDurability, edgeSharpness: 1.0 }
    : def.spoilageModel
      ? { freshnessState: 'fresh', ageHours: 0, saltPreserved: false }
      : def.firearmStats
        ? { jammed: false, chamberedRound: false, attachments: [] }
        : undefined;
  return {
    category: catMap[def.category] ?? 'material',
    gearId: gearMap[itemId],
    weaponCode: weaponCodeMap[itemId],
    meleeId: meleeIdMap[itemId],
    ammoKey,
    effectKind,
    resourceKey,
    attachmentId,
    cookwareId,
    conditionMeta,
  };
}

export const EXPANSION_BLOCK_TO_VOXEL_ID: Record<string, number> = {
  blk_ash_crust_soil: BLOCK_IDS.VOLCANIC_ASH,
  blk_peat_mud: BLOCK_IDS.PEAT_MOSS,
  blk_wood_lattice_frame: BLOCK_IDS.PINE_WINDOW_FRAME,
  blk_rebar_mesh_frame: BLOCK_IDS.CHAINLINK_FENCE,
  blk_scrap_scaffold: BLOCK_IDS.MINE_CRIBBING_TIMBER,
  blk_mudbrick_adobe: BLOCK_IDS.DRY_BENTONITE_CLAY,
  blk_packed_clay: BLOCK_IDS.WET_BENTONITE_CLAY,
  blk_wattle_daub: BLOCK_IDS.WEATHERED_SHIPLAP,
  blk_stacked_fieldstone: BLOCK_IDS.COBBLESTONE_WALL,
  blk_log_palisade: BLOCK_IDS.PONDEROSA_LOG,
  blk_rough_pine_plank: BLOCK_IDS.PINE_FLOOR_PLANK,
  blk_reinforced_stud_wall: BLOCK_IDS.PINE_LUMBER_WALL,
  blk_plywood_shutter: BLOCK_IDS.BOARDED_WINDOW,
  blk_cedar_shingle_roof: BLOCK_IDS.CEDAR_SHINGLE_ROOF,
  blk_corrugated_tin: BLOCK_IDS.CORRUGATED_TIN_SHEET,
  blk_riveted_scrap_plate: BLOCK_IDS.SILO_GALVANIZED_WALL,
  blk_cinderblock: BLOCK_IDS.CINDERBLOCK_WALL,
  blk_mortared_fieldstone: BLOCK_IDS.MOSSY_COBBLESTONE,
  blk_brick_bond_wall: BLOCK_IDS.TOWN_BRICK_WALL,
  blk_composite_insulated_wall: BLOCK_IDS.TRAILER_SIDING,
  blk_rebar_poured_concrete: BLOCK_IDS.REINFORCED_CONCRETE,
  blk_welded_steel_plate: BLOCK_IDS.VAULT_STEEL_WALL,
  blk_ballistic_sandbag: BLOCK_IDS.SANDBAG_BARRICADE,
  blk_reinforced_blast_door: BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED,
  blk_window_barricade_slats: BLOCK_IDS.BOARDED_WINDOW,
  blk_firing_slit: BLOCK_IDS.PINE_WINDOW_FRAME,
  blk_murder_hole_grate: BLOCK_IDS.VAULT_TRAPDOOR_CLOSED,
  blk_crawler_vent: BLOCK_IDS.WOOD_TRAPDOOR_CLOSED,
  blk_doorframe_brace: BLOCK_IDS.PINE_TIMBER_POST,
  blk_punji_spikes: BLOCK_IDS.SPIKE_TRAP,
  blk_barbed_wire_coil: BLOCK_IDS.BARBED_WIRE_TRAP,
  blk_broken_glass_sill: BLOCK_IDS.GLASS_SMOKED,
  blk_tin_can_tripwire: BLOCK_IDS.BARBED_WIRE_TRAP,
  blk_rain_runoff_gutter: BLOCK_IDS.CORRUGATED_TIN_SHEET,
  blk_rain_collection_barrel: BLOCK_IDS.URANIUM_WASTE_DRUM,
  blk_loose_dirt_cache: BLOCK_IDS.PACKED_RANCH_DIRT,
  blk_wood_fired_stove: BLOCK_IDS.COOKING_HERBAL_BENCH,
  blk_brick_chimney_flue: BLOCK_IDS.TOWN_BRICK_WALL,
  blk_stone_smelting_forge: BLOCK_IDS.SMITHING_FORGE,
  blk_anvil_block: BLOCK_IDS.STRUCTURAL_STEEL_BEAM,
  blk_woodworking_bench: BLOCK_IDS.CARPENTRY_BENCH,
  blk_reloading_press: BLOCK_IDS.RELOADING_BENCH,
  blk_chemistry_bench: BLOCK_IDS.COOKING_HERBAL_BENCH,
  blk_drying_smoking_rack: BLOCK_IDS.MINE_CRIBBING_TIMBER,
  blk_salting_cask: BLOCK_IDS.MILITARY_SUPPLY_CRATE,
  blk_composter: BLOCK_IDS.MILITARY_SUPPLY_CRATE,
  blk_battery_bank: BLOCK_IDS.LEAD_SHIELDING_BLOCK,
  blk_junction_box: BLOCK_IDS.STORE_COUNTER,
  blk_floodlight_pole: BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK,
  blk_trail_cairn: BLOCK_IDS.COBBLESTONE_WALL,
  blk_bog_iron_ore: BLOCK_IDS.HEMATITE_IRON_ORE,
  blk_deep_iron_vein: BLOCK_IDS.MAGNETITE_IRON_ORE,
  blk_coal_seam: BLOCK_IDS.BITUMINOUS_COAL_SEAM,
  blk_lead_galena_seam: BLOCK_IDS.GALENA_LEAD_ORE,
  blk_copper_wire_conduit: BLOCK_IDS.CHALCOPYRITE_COPPER_ORE,
  blk_sulfur_saltpeter_crust: BLOCK_IDS.NATIVE_SULFUR_VENT,
  blk_limestone_outcrop: BLOCK_IDS.MADISON_LIMESTONE,
  blk_gypsum_salt: BLOCK_IDS.TRONA_SODA_ASH_ORE,
  blk_cracked_concrete_rebar: BLOCK_IDS.RUBBLE_DEBRIS,
};

export function getMappedExpansionBlockId(expansionBlockId: string): number {
  return EXPANSION_BLOCK_TO_VOXEL_ID[expansionBlockId] ?? BLOCK_IDS.PINE_LUMBER_WALL;
}

export function makeExpansionInventoryItem(expansionItemId: string, quantity = 1): InventorySlotItem | null {
  const def = EXPANSION_ITEM_REGISTRY[expansionItemId];
  if (def) {
    const mapped = mapExpansionItemFields(expansionItemId)!;
    return {
      id: makeSlotItemUid('ash'),
      code: def.id,
      name: def.name,
      category: mapped.category,
      quantity: Math.max(1, Math.min(def.stackSize || 1, Math.round(quantity))),
      maxStack: Math.max(1, def.stackSize || 1),
      iconColor: def.iconSpec?.primaryHex ?? '#8b7355',
      iconGlyph: (def.shortTag || 'ASH').slice(0, 4).toUpperCase(),
      summary: def.description,
      weightKg: def.weightKg,
      expansionItemId: def.id,
      gearId: mapped.gearId,
      weaponCode: mapped.weaponCode,
      meleeId: mapped.meleeId,
      ammoKey: mapped.ammoKey,
      effectKind: mapped.effectKind,
      resourceKey: mapped.resourceKey,
      attachmentId: mapped.attachmentId,
      cookwareId: mapped.cookwareId,
      conditionMeta: mapped.conditionMeta,
    };
  }
  const blk = EXPANSION_BLOCK_REGISTRY[expansionItemId];
  if (blk) {
    const voxelBlockId = getMappedExpansionBlockId(blk.id);
    const cat = getBlockCatalogItem(voxelBlockId);
    return {
      id: makeSlotItemUid('ashb'),
      code: blk.id,
      name: blk.name,
      category: 'block',
      quantity: Math.max(1, Math.min(64, quantity)),
      maxStack: 64,
      iconColor: blk.textureSpec?.baseHex ?? '#6d7768',
      iconGlyph: 'BLK',
      summary: blk.description,
      weightKg: 1.5,
      blockId: voxelBlockId,
      wytexTileId: cat?.voxelBlock?.wytexTileId,
      expansionItemId: blk.id,
    };
  }
  return null;
}

/** Creates a placeable Territory Flag item used to claim bases/towns & conquer faction hex areas. */
export function makeTerritoryFlagItem(quantity = 1): InventorySlotItem {
  return {
    id: makeSlotItemUid('flag'),
    code: 'item_territory_flag',
    name: 'Territory Flag',
    category: 'equipable',
    quantity: Math.max(1, Math.min(8, Math.round(quantity))),
    maxStack: 8,
    iconColor: '#c85c28',
    iconGlyph: 'FLG',
    summary: 'Plant to claim a clear area or town (90%+ passive NPCs) for your team. Conquers connected faction hexes.',
    weightKg: 1.2,
    isTerritoryFlag: true,
  };
}

export interface BackpackStorageInfo {
  used: number;
  max: number;
  pct: number;
  isFull: boolean;
  isEmpty: boolean;
  label: string;
}

/** Computes storage fill stats & label ('EMPTY', 'used/max', or 'FULL') for a backpack item. */
export function getBackpackStorageInfo(
  item: InventorySlotItem | null | undefined,
  fallbackCapacity = 12,
): BackpackStorageInfo {
  const max = Math.max(
    1,
    item?.backpackBonusSlots ??
      (item?.gearId ? (getGearItem(item.gearId)?.storageBonus ?? fallbackCapacity) : fallbackCapacity),
  );
  const contents = item?.containedItems ?? [];
  let used = 0;
  for (let i = 0; i < contents.length; i++) {
    if (contents[i]) used++;
  }
  const clamped = Math.min(max, used);
  const isEmpty = clamped === 0;
  const isFull = clamped >= max;
  return {
    used: clamped,
    max,
    pct: Math.round((clamped / max) * 100),
    isFull,
    isEmpty,
    label: isEmpty ? 'EMPTY' : isFull ? 'FULL' : `${clamped}/${max}`,
  };
}

/**
 * Unequips a backpack WITHOUT dropping overflow items onto the ground:
 * any items beyond `baseCapacity` are stored persistently inside `backpackItem.containedItems`.
 */
export function packBackpackOnUnequip(
  invSlots: ReadonlyArray<InventorySlotItem | null>,
  baseCapacity: number,
  backpackItem: InventorySlotItem,
): { updatedBackpack: InventorySlotItem; remainingSlots: Array<InventorySlotItem | null>; packedCount: number } {
  const safeBase = Math.max(1, baseCapacity);
  const remainingSlots: Array<InventorySlotItem | null> = Array.from({ length: safeBase }, (_, i) => invSlots[i] ?? null);
  const stored: Array<InventorySlotItem | null> = Array.isArray(backpackItem.containedItems)
    ? [...backpackItem.containedItems.filter((x): x is InventorySlotItem => Boolean(x))]
    : [];
  let packedCount = 0;
  for (let i = safeBase; i < invSlots.length; i++) {
    const slotItem = invSlots[i];
    if (slotItem) {
      stored.push(slotItem);
      packedCount++;
    }
  }
  const bonusSlots = Math.max(stored.length, invSlots.length - safeBase, backpackItem.backpackBonusSlots ?? 12);
  return {
    updatedBackpack: {
      ...backpackItem,
      backpackBonusSlots: bonusSlots,
      containedItems: stored,
    },
    remainingSlots,
    packedCount,
  };
}

/**
 * Restores any items stored inside a backpack back into the expanded inventory slots on equip.
 */
export function unpackBackpackOnEquip(
  invSlots: ReadonlyArray<InventorySlotItem | null>,
  backpackItem: InventorySlotItem,
  nextCapacity: number,
): { nextSlots: Array<InventorySlotItem | null>; unpackedCount: number; remainingInBag: Array<InventorySlotItem | null> } {
  const safeCap = Math.max(invSlots.length, nextCapacity);
  const nextSlots: Array<InventorySlotItem | null> = Array.from({ length: safeCap }, (_, i) => invSlots[i] ?? null);
  const stored = Array.isArray(backpackItem.containedItems) ? backpackItem.containedItems.filter((x): x is InventorySlotItem => Boolean(x)) : [];
  const remainingInBag: Array<InventorySlotItem | null> = [];
  let unpackedCount = 0;
  for (const s of stored) {
    const emptyIdx = nextSlots.findIndex((x) => x === null);
    if (emptyIdx >= 0) {
      nextSlots[emptyIdx] = s;
      unpackedCount++;
    } else {
      remainingInBag.push(s);
    }
  }
  return { nextSlots, unpackedCount, remainingInBag };
}

/**
 * Returns true if the player already carries a matching stackable item with room left in its stack
 * so walking near a matching world drop should auto-pickup and top it up.
 */
export function findStackableTopUpSlotIndex(
  slots: ReadonlyArray<InventorySlotItem | null>,
  incoming: { code?: string; blockId?: number; weaponCode?: string; expansionItemId?: string; ammoKey?: string },
): number {
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || s.maxStack <= 1 || s.quantity >= s.maxStack) continue;
    if (incoming.code && s.code === incoming.code) return i;
    if (incoming.blockId !== undefined && s.blockId === incoming.blockId) return i;
    if (incoming.expansionItemId && s.expansionItemId === incoming.expansionItemId) return i;
    if (incoming.ammoKey && s.category === 'ammo' && s.ammoKey === incoming.ammoKey) return i;
  }
  return -1;
}

export type HeldItemUsability = {
  kind: 'place' | 'consume' | 'equip' | 'weapon' | 'melee' | 'flag' | 'misc';
  label: string;
  usable: boolean;
};

/** Classifies ANY inventory item so the unified hotbar can hold & activate everything. */
export function resolveHeldItemAction(item: InventorySlotItem | null | undefined): HeldItemUsability {
  if (!item) return { kind: 'misc', label: 'Empty Hand', usable: true };
  if (item.isTerritoryFlag || item.code === 'item_territory_flag') {
    return { kind: 'flag', label: '[LMB] Plant Flag', usable: true };
  }
  if (item.category === 'weapon' || item.weaponCode) {
    return { kind: 'weapon', label: '[LMB] Fire · [R] Reload', usable: true };
  }
  if (item.category === 'melee' || item.meleeId) {
    return { kind: 'melee', label: '[LMB] Swing', usable: true };
  }
  if (item.category === 'block' || item.blockId !== undefined) {
    return { kind: 'place', label: '[RMB] Place Block', usable: true };
  }
  if (item.category === 'food' || item.category === 'medical' || item.effectKind) {
    return { kind: 'consume', label: '[LMB/Hold] Use / Consume', usable: true };
  }
  if (item.category === 'equipable' || item.gearId || item.equipKind) {
    return { kind: 'equip', label: '[LMB/Hold] Equip Gear', usable: true };
  }
  return { kind: 'misc', label: 'Crafting Material', usable: false };
}


