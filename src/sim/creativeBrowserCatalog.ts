/**
 * Unified Creative Item Browser Catalog (Minecraft-style Category Index)
 *
 * Merges EVERY block, firearm, ammo variant, attachment, melee weapon, utility tool,
 * armor/clothing piece, trinket, medical item, food/drink, raw material, cookware,
 * handheld light, 3D world model/vehicle/furniture/workbench, AND all 2,000
 * MASTER_CATALOG entries into cohesive player-facing categories.
 *
 * Zero separate "expansion" tab: every Iron & Ashfall item and block sits right
 * alongside base game content in its natural category.
 */

import { ATTACHMENT_REGISTRY } from './attachments';
import {
  BLOCK_IDS,
  CatalogCategory,
  MASTER_CATALOG,
  MELEE_WEAPONS,
  MeleeWeaponId,
  getBlockCatalogItem,
} from './catalog';
import { COOKWARE_REGISTRY, CookwareId } from './cooking';
import { GEAR_REGISTRY } from './gearRegistry';
import { getMappedExpansionBlockId } from './inventory';
import {
  EXPANSION_BLOCK_REGISTRY,
  EXPANSION_ITEM_REGISTRY,
} from './ironAshfallRegistry';
import { ItemIconKey } from './itemIcons';
import { HANDHELD_LIGHTS, HandheldLightId } from './progression';
import { FIREARM_DISPLAY_LABELS } from './worldLoot';

export type BrowserTabId =
  // Page 1
  | 'building_blocks'
  | 'natural_ores'
  | 'caves_ores'
  | 'defense_traps'
  | 'workstations'
  | 'food_drink'
  | 'models_vehicles'
  | 'search'
  | 'firearms'
  | 'ammunition'
  | 'weapon_mods'
  | 'explosives'
  | 'melee_tools'
  | 'armor_gear'
  | 'medical'
  | 'materials'
  // Page 2 (complete 2K archive views + models + live hotbar)
  | 'cat_natural'
  | 'cat_architectural'
  | 'cat_weapons_ammo'
  | 'cat_clothing'
  | 'cat_materials'
  | 'cat_vehicle_parts'
  | 'cat_tools'
  | 'cat_food'
  | 'cat_medical'
  | 'cat_furniture'
  | 'all_blocks'
  | 'live_hotbar';

export interface BrowserTabDef {
  id: BrowserTabId;
  label: string;
  page: 0 | 1;
  row: 'top' | 'bottom';
  separated?: boolean; // adds crisp Minecraft tab gap before this tab
  iconKey: ItemIconKey;
  iconBlockId?: number;
}

export const BROWSER_TABS: BrowserTabDef[] = [
  // ── PAGE 1: Top row (World, Nature, Caves, Defense, Workstations + Models + Search) ──
  { id: 'building_blocks', label: 'Building Blocks', page: 0, row: 'top', iconKey: 'generic_crate', iconBlockId: BLOCK_IDS.TOWN_BRICK_WALL },
  { id: 'natural_ores', label: 'Nature & Flora', page: 0, row: 'top', iconKey: 'mat_herb', iconBlockId: BLOCK_IDS.MEADOW_SOD },
  { id: 'caves_ores', label: 'Caves & Ores', page: 0, row: 'top', iconKey: 'mat_stone', iconBlockId: BLOCK_IDS.HEMATITE_IRON_ORE },
  { id: 'defense_traps', label: 'Defense & Traps', page: 0, row: 'top', iconKey: 'mat_iron', iconBlockId: BLOCK_IDS.BARBED_WIRE_TRAP },
  { id: 'workstations', label: 'Workstations', page: 0, row: 'top', iconKey: 'mat_lumber', iconBlockId: BLOCK_IDS.CARPENTRY_BENCH },
  { id: 'models_vehicles', label: 'Models & Vehicles', page: 0, row: 'top', separated: true, iconKey: 'eq_bedroll' },
  { id: 'search', label: 'Search Items', page: 0, row: 'top', separated: true, iconKey: 'trinket_compass' },

  // ── PAGE 1: Bottom row (Combat + Survival & Crafting) ──
  { id: 'firearms', label: 'Firearms', page: 0, row: 'bottom', iconKey: 'wpn_ranch_3006_bolt' },
  { id: 'ammunition', label: 'Ammunition', page: 0, row: 'bottom', iconKey: 'ammo_rifle3006' },
  { id: 'weapon_mods', label: 'Weapon Mods', page: 0, row: 'bottom', iconKey: 'att_optic' },
  { id: 'explosives', label: 'Explosives & Throw', page: 0, row: 'bottom', iconKey: 'throw_dynamite' },
  { id: 'melee_tools', label: 'Melee & Tools', page: 0, row: 'bottom', iconKey: 'fire_axe' },
  { id: 'armor_gear', label: 'Armor & Gear', page: 0, row: 'bottom', iconKey: 'eq_armor_plate' },
  { id: 'food_drink', label: 'Food & Drink', page: 0, row: 'bottom', separated: true, iconKey: 'food_cooked_meat' },
  { id: 'medical', label: 'Medical & Chem', page: 0, row: 'bottom', iconKey: 'med_bandage' },
  { id: 'materials', label: 'Materials & Salvage', page: 0, row: 'bottom', iconKey: 'mat_iron' },

  // ── PAGE 2: Top row (Complete Registry Archive) ──
  { id: 'all_blocks', label: 'All Blocks', page: 1, row: 'top', iconKey: 'mat_lumber', iconBlockId: BLOCK_IDS.COBBLESTONE_WALL },
  { id: 'cat_natural', label: 'Natural Voxels', page: 1, row: 'top', iconKey: 'mat_herb', iconBlockId: BLOCK_IDS.MEADOW_SOD },
  { id: 'cat_architectural', label: 'Architectural Archive', page: 1, row: 'top', iconKey: 'mat_stone', iconBlockId: BLOCK_IDS.REINFORCED_CONCRETE },
  { id: 'cat_weapons_ammo', label: 'Weapons Archive', page: 1, row: 'top', iconKey: 'wpn_akm_762' },
  { id: 'cat_clothing', label: 'Clothing Archive', page: 1, row: 'top', iconKey: 'eq_armor_duster' },
  { id: 'cat_vehicle_parts', label: 'Vehicle Parts', page: 1, row: 'top', separated: true, iconKey: 'mat_brass' },
  { id: 'search', label: 'Search Items', page: 1, row: 'top', separated: true, iconKey: 'trinket_compass' },

  // ── PAGE 2: Bottom row ──
  { id: 'cat_tools', label: 'Tools Archive', page: 1, row: 'bottom', iconKey: 'crowbar' },
  { id: 'cat_food', label: 'Food & Herbs Archive', page: 1, row: 'bottom', iconKey: 'food_huckleberries' },
  { id: 'cat_medical', label: 'Medical Archive', page: 1, row: 'bottom', iconKey: 'med_ki_tablet' },
  { id: 'cat_materials', label: 'Raw Materials Archive', page: 1, row: 'bottom', iconKey: 'mat_sulfur' },
  { id: 'cat_furniture', label: 'Furniture Archive', page: 1, row: 'bottom', iconKey: 'cw_cooking_pot' },
  { id: 'models_vehicles', label: '3D Models & Props', page: 1, row: 'bottom', separated: true, iconKey: 'quest_case' },
  { id: 'live_hotbar', label: 'Saved Backpack', page: 1, row: 'bottom', iconKey: 'eq_pack_tactical' },
];

export type BrowserItemAction =
  | { kind: 'voxel_block'; blockId: number }
  | { kind: 'expansion'; expansionId: string; qty: number; mappedBlockId?: number }
  | { kind: 'weapon'; weaponCode: string; label: string }
  | { kind: 'melee'; meleeId: MeleeWeaponId }
  | { kind: 'gear'; gearId: string }
  | { kind: 'attachment'; attachmentId: string }
  | { kind: 'cookware'; cookwareId: CookwareId }
  | { kind: 'light'; lightId: HandheldLightId }
  | { kind: 'ammo'; ammoKey: 'rifle3006' | 'carbine300blk' | 'shotgun12ga' | 'pistol9mm' | 'rimfire22' | 'arrows'; qty: number }
  | { kind: 'medical'; effectKind: 'bandage' | 'splint' | 'ki_tablet' | 'painkillers' | 'cbd_oil' | 'rolled_joint' | 'psilocybin_mushroom' | 'lions_mane_mushroom' | 'reishi_mushroom' | 'amanita_mushroom' | 'ration' | 'huckleberries' | 'cooked_meat' | 'water_bottle' | 'raw_venison' | 'raw_poultry' | 'murky_water' | 'charcoal' | 'antibiotics' | 'antiseptic' | 'electrolytes' | 'herbal_tea' | 'suture_kit' | 'stim_injector' | 'apple_red' | 'apple_green' | 'apple_gold' | 'apple_spoiled' | 'dynamite' | 'frag_grenade'; qty: number }
  | { kind: 'bedroll' }
  | { kind: 'model'; modelGroup: 'prop' | 'furniture' | 'workbench' | 'vehicle'; modelKind: string; label: string }
  | { kind: 'catalog'; catalogId: number };

export interface BrowserEntry {
  uid: string;
  name: string;
  subtitle: string;
  summary: string;
  searchText: string;
  tab: BrowserTabId;
  // Icon resolution descriptors
  wytexTileId?: number;
  expansionIconId?: string;
  itemIconKey?: ItemIconKey;
  badgeColor?: string;
  action: BrowserItemAction;
}

const WORLD_MODELS_LIST: Array<{
  group: 'prop' | 'furniture' | 'workbench' | 'vehicle';
  kind: string;
  name: string;
  summary: string;
  iconKey: ItemIconKey;
}> = [
  // Rideable Vehicles & Wrecks
  { group: 'vehicle', kind: 'bicycle', name: 'Mountain Bicycle', summary: 'Rideable 3D pedal bicycle with steering, lean physics, spoke rotation & bell.', iconKey: 'mat_iron' },
  { group: 'vehicle', kind: 'moped', name: 'Frontier Moped Scooter', summary: 'Rideable 2-seat motorized moped with rear cargo crate support & headlight.', iconKey: 'mat_iron' },
  { group: 'vehicle', kind: 'kayak', name: 'Tandem River Kayak', summary: 'Rideable 2-person river kayak with buoyancy physics & paddle propulsion.', iconKey: 'mat_lumber' },
  { group: 'vehicle', kind: 'broken_pickup', name: 'Abandoned Pickup Truck', summary: 'Full-scale 3D weathered pickup wreck with cargo bed, cab glass & headlights.', iconKey: 'mat_iron' },
  { group: 'vehicle', kind: 'broken_sedan', name: 'Abandoned Sedan', summary: 'Full-scale 3D sedan wreck with bumper, trunk & interior greenhouse.', iconKey: 'mat_iron' },
  { group: 'vehicle', kind: 'broken_ambulance', name: 'Emergency Ambulance Wreck', summary: '3D medical ambulance with red cross livery, rear double doors & roof lightbar.', iconKey: 'med_bandage' },
  { group: 'prop', kind: 'crashed_plane', name: 'Crashed Bush Plane', summary: 'Large 3D bush plane wreck with transparent cockpit canopy, pilot seat, yoke & bent prop.', iconKey: 'mat_brass' },
  // Structure Doors (1×1×4) & Trapdoors (2×2)
  { group: 'workbench', kind: 'pine_door_1x4', name: 'Pine Structure Door (1×1×4)', summary: 'Full-height 1×1×4 hinged pine doorway found in cabins and town buildings. Press [F] to open/close.', iconKey: 'mat_lumber' },
  { group: 'workbench', kind: 'iron_door_1x4', name: 'Iron Bunker Door (1×1×4)', summary: 'Full-height 1×1×4 reinforced steel door that blocks all zombies. Press [F] to open/close.', iconKey: 'mat_iron' },
  { group: 'workbench', kind: 'vault_blast_door_1x4', name: 'Vault Blast Door (1×1×4)', summary: 'Heavy subterranean 1×1×4 bulkhead blast door from bunkers. Press [F] to open/close.', iconKey: 'mat_iron' },
  { group: 'workbench', kind: 'wood_trapdoor_2x2', name: 'Wood Hatch Trapdoor (2×2)', summary: 'Full 2×2 hinged timber floor hatch found in watchtowers & attics. Press [F] to open/close.', iconKey: 'mat_lumber' },
  { group: 'workbench', kind: 'vault_trapdoor_2x2', name: 'Steel Vault Trapdoor (2×2)', summary: 'Full 2×2 reinforced bunker hatch found in sheds & subterranean entries. Press [F] to open/close.', iconKey: 'mat_iron' },
  // Camp & World Props
  { group: 'prop', kind: 'canvas_tent', name: 'A-Frame Canvas Tent', summary: 'Walk-in 3D survival canvas tent with ridge beam & open entrance flaps.', iconKey: 'eq_bedroll' },
  { group: 'prop', kind: 'street_lamp', name: 'Cast-Iron Street Lamp', summary: 'Frontier streetlamp that glows warm amber at night in settled towns.', iconKey: 'eq_light_torch' },
  { group: 'prop', kind: 'street_sign', name: 'Highway Road Sign', summary: 'Bent weathered highway sign post for marking camps and roads.', iconKey: 'mat_brass' },
  { group: 'prop', kind: 'skeleton', name: 'Survivor Skeleton', summary: 'Anatomically joined 3D ground skeleton with pilot jacket scraps & goggles.', iconKey: 'mat_bone' },
  // Workbenches & Built-in Furniture
  { group: 'workbench', kind: 'carpentry', name: 'Carpentry Bench', summary: '3D woodworking station unlocking lumber, doors, stairs & structural recipes.', iconKey: 'mat_lumber' },
  { group: 'workbench', kind: 'smithing', name: 'Smithing Forge', summary: '3D anvil & hearth forge unlocking ingots, steel tools & plate armor.', iconKey: 'mat_iron' },
  { group: 'workbench', kind: 'reloading', name: 'Reloading Bench', summary: '3D brass press & die station unlocking ammunition casting & reloading.', iconKey: 'ammo_rifle3006' },
  { group: 'workbench', kind: 'cooking', name: 'Cooking & Herbal Bench', summary: '3D butcher-block stove & drying rack unlocking stews, teas & poultices.', iconKey: 'cw_cooking_pot' },
  { group: 'workbench', kind: 'bookshelf', name: 'Bookshelf Cabinet', summary: 'Voxel timber library shelf unit for cabin & town interiors.', iconKey: 'mat_lumber' },
  { group: 'workbench', kind: 'store_counter', name: 'Shop Display Counter', summary: 'Frontier mercantile wood counter for stores & trading posts.', iconKey: 'mat_lumber' },
  // Furniture & Loot Containers
  { group: 'furniture', kind: 'bedroll', name: 'Frontier Bedroll', summary: 'Sleepable canvas bedroll to advance night & recover warmth.', iconKey: 'eq_bedroll' },
  { group: 'furniture', kind: 'bed', name: 'Timber Bed Frame', summary: 'Full-size frontier bed with mattress & pillow.', iconKey: 'eq_bedroll' },
  { group: 'furniture', kind: 'couch', name: 'Upholstered Couch', summary: 'Sit-able frontier sofa with backrest, armrests & throw cushion.', iconKey: 'mat_cloth' },
  { group: 'furniture', kind: 'coffee_table', name: 'Coffee Table', summary: 'Low timber living-room table with four legs.', iconKey: 'mat_lumber' },
  { group: 'furniture', kind: 'table', name: 'Utility Table', summary: 'Sturdy timber frontier table.', iconKey: 'mat_lumber' },
  { group: 'furniture', kind: 'crate', name: 'Supply Crate', summary: 'Searchable wooden storage crate for frontier loot.', iconKey: 'generic_crate' },
  { group: 'furniture', kind: 'duffle_bag', name: 'Canvas Duffle Bag', summary: 'Searchable heavy-duty canvas duffle bag.', iconKey: 'eq_pack_day' },
  { group: 'furniture', kind: 'backpack_loot', name: 'Survivor Pack Drop', summary: 'Searchable weathered trail backpack container.', iconKey: 'eq_pack_tactical' },
  { group: 'furniture', kind: 'luggage', name: 'Crash Luggage Case', summary: 'Searchable strapped leather suitcase from the plane wreck.', iconKey: 'eq_pack_day' },
  { group: 'furniture', kind: 'ambulance_med', name: 'Ambulance Med Cabinet', summary: 'Searchable crimson-cross medical trauma cabinet.', iconKey: 'med_bandage' },
  { group: 'furniture', kind: 'grocery_shelf', name: 'Grocery Shelf', summary: 'Searchable stocked store shelf for food & rations.', iconKey: 'food_ration' },
  { group: 'furniture', kind: 'gun_case', name: 'Gun Shop Display Case', summary: 'Glass-topped firearm cabinet stocking rifles & ammo.', iconKey: 'wpn_ranch_3006_bolt' },
  { group: 'furniture', kind: 'dresser', name: 'Wooden Dresser', summary: 'Three-drawer cabin dresser holding clothes & tools.', iconKey: 'mat_lumber' },
  { group: 'furniture', kind: 'footlocker', name: 'Military Footlocker', summary: 'Olive-drab steel footlocker stocking tactical gear.', iconKey: 'eq_armor_kevlar' },
  { group: 'furniture', kind: 'vault_locker', name: 'Vault Security Locker', summary: 'Heavy steel locker found inside bunker installations.', iconKey: 'eq_armor_plate' },
  { group: 'furniture', kind: 'airdrop_pallet', name: 'Airdrop Supply Pallet', summary: 'Parachute-dropped military supply crate with balanced loot.', iconKey: 'generic_crate' },
  { group: 'furniture', kind: 'distress_cache', name: 'Distress Beacon Cache', summary: 'Emergency orange supply case linked to distress beacons.', iconKey: 'quest_case' },
  { group: 'furniture', kind: 'rad_barrel', name: 'Radiation Hazard Barrel', summary: 'Sealed radioactive steel waste drum.', iconKey: 'mat_uranium' },
];

const BASE_AMMO_ENTRIES: Array<{
  ammoKey: 'rifle3006' | 'carbine300blk' | 'shotgun12ga' | 'pistol9mm' | 'rimfire22' | 'arrows';
  name: string;
  summary: string;
  qty: number;
  iconKey: ItemIconKey;
}> = [
  { ammoKey: 'rifle3006', name: '.30-06 Rifle Cartridges', summary: 'Full-power hunting & marksman rifle cartridges (×40).', qty: 40, iconKey: 'ammo_rifle3006' },
  { ammoKey: 'carbine300blk', name: '.300 BLK / 5.56 Carbine Ammo', summary: 'Intermediate carbine rounds for AR & suppressed platforms (×60).', qty: 60, iconKey: 'ammo_carbine300blk' },
  { ammoKey: 'shotgun12ga', name: '12-Gauge Shotgun Shells', summary: 'Heavy buckshot & field shells for pump/coach/trench shotguns (×32).', qty: 32, iconKey: 'ammo_shotgun12ga' },
  { ammoKey: 'pistol9mm', name: '9mm / .357 Sidearm Ammo', summary: 'Standard pistol & revolver cartridges (×60).', qty: 60, iconKey: 'ammo_pistol9mm' },
  { ammoKey: 'rimfire22', name: '.22 LR Rimfire Ammo', summary: 'Quiet low-recoil small-game rimfire rounds (×80).', qty: 80, iconKey: 'ammo_rimfire22' },
  { ammoKey: 'arrows', name: 'Fletched Hunting Arrows', summary: 'Reusable cedar shaft arrows for the Hunting Bow (×30).', qty: 30, iconKey: 'ammo_arrows' },
];

const BASE_MED_FOOD_ENTRIES: Array<{
  tab: 'medical' | 'food_drink' | 'explosives';
  effectKind: Extract<BrowserItemAction, { kind: 'medical' }>['effectKind'];
  name: string;
  summary: string;
  qty: number;
  iconKey: ItemIconKey;
}> = [
  { tab: 'explosives', effectKind: 'dynamite', name: 'Dynamite Bundle (TNT)', summary: 'Mining & demolition charge with burning fuse. Carves wide blast craters through stone, ore & cave walls.', qty: 4, iconKey: 'throw_dynamite' },
  { tab: 'explosives', effectKind: 'frag_grenade', name: 'M67 Frag Grenade', summary: 'Anti-personnel fragmentation grenade with wide lethal shrapnel radius and minimal terrain cratering.', qty: 4, iconKey: 'throw_frag_grenade' },
  { tab: 'medical', effectKind: 'bandage', name: 'Sterile Field Bandage', summary: 'Halts bleeding and heals limb trauma.', qty: 6, iconKey: 'med_bandage' },
  { tab: 'medical', effectKind: 'splint', name: 'Field Splint', summary: 'Stabilizes fractured legs or arms immediately.', qty: 4, iconKey: 'med_splint' },
  { tab: 'medical', effectKind: 'ki_tablet', name: 'Potassium Iodide (KI)', summary: 'Shields thyroid and builds radiation buffer.', qty: 6, iconKey: 'med_ki_tablet' },
  { tab: 'medical', effectKind: 'painkillers', name: 'Painkillers', summary: 'Suppresses limb pain and steadies aim.', qty: 6, iconKey: 'med_painkillers' },
  { tab: 'medical', effectKind: 'cbd_oil', name: 'CBD Healing Oil', summary: 'Gentle sustained recovery and calm nerves.', qty: 4, iconKey: 'med_cbd_oil' },
  { tab: 'medical', effectKind: 'rolled_joint', name: 'Rolled Hemp Joint', summary: 'Lowers stress, adrenaline spikes & arm sway.', qty: 4, iconKey: 'med_rolled_joint' },
  { tab: 'medical', effectKind: 'charcoal', name: 'Activated Charcoal', summary: 'Clears food poisoning from bad water or raw meat.', qty: 6, iconKey: 'med_charcoal' },
  { tab: 'medical', effectKind: 'antibiotics', name: 'Broad-Spectrum Antibiotics', summary: 'Cures severe wound infections & sickness.', qty: 4, iconKey: 'med_antibiotics' },
  { tab: 'medical', effectKind: 'antiseptic', name: 'Antiseptic Wash', summary: 'Flushes open wounds and cuts infection risk.', qty: 4, iconKey: 'med_antiseptic' },
  { tab: 'medical', effectKind: 'suture_kit', name: 'Surgical Suture Kit', summary: 'Closes critical deep lacerations & restores HP.', qty: 3, iconKey: 'med_suture_kit' },
  { tab: 'medical', effectKind: 'stim_injector', name: 'Adrenaline Stim Injector', summary: 'Emergency pain override + stamina surge.', qty: 2, iconKey: 'med_stim_injector' },
  { tab: 'food_drink', effectKind: 'electrolytes', name: 'Electrolyte Mix', summary: 'Fast hydration and stamina recovery.', qty: 6, iconKey: 'med_electrolytes' },
  { tab: 'food_drink', effectKind: 'herbal_tea', name: 'Yarrow Herbal Tea', summary: 'Warm infusion restoring hydration & core temp.', qty: 4, iconKey: 'med_herbal_tea' },
  { tab: 'food_drink', effectKind: 'ration', name: 'Emergency Ration Can', summary: 'Calorie-dense shelf-stable survival meal.', qty: 6, iconKey: 'food_ration' },
  { tab: 'food_drink', effectKind: 'cooked_meat', name: 'Seared Venison Steak', summary: 'Hot cooked game steak with stamina boost.', qty: 6, iconKey: 'food_cooked_meat' },
  { tab: 'food_drink', effectKind: 'raw_venison', name: 'Raw Venison', summary: 'Fresh game cut — cook over campfire before eating.', qty: 6, iconKey: 'food_raw_venison' },
  { tab: 'food_drink', effectKind: 'raw_poultry', name: 'Raw Poultry', summary: 'Fresh fowl cut — cook thoroughly to avoid sickness.', qty: 6, iconKey: 'food_raw_poultry' },
  { tab: 'food_drink', effectKind: 'huckleberries', name: 'Wild Huckleberries', summary: 'Foraged mountain berries restoring light calories & water.', qty: 12, iconKey: 'food_huckleberries' },
  { tab: 'food_drink', effectKind: 'psilocybin_mushroom', name: 'Psilocybin Mushroom', summary: 'Rare golden-cap forest mushroom with perception boost.', qty: 4, iconKey: 'food_psilocybin' },
  { tab: 'food_drink', effectKind: 'lions_mane_mushroom', name: "Lion's Mane Mushroom", summary: 'Shaggy ivory edible fungus boosting focus & stamina.', qty: 4, iconKey: 'food_lions_mane' },
  { tab: 'food_drink', effectKind: 'reishi_mushroom', name: 'Reishi Shelf Fungus', summary: 'Medicinal lacquered bracket fungus supporting immunity.', qty: 4, iconKey: 'food_reishi' },
  { tab: 'food_drink', effectKind: 'amanita_mushroom', name: 'Amanita Fly Agaric', summary: 'Toxic scarlet spotted mushroom — dangerous if eaten raw.', qty: 4, iconKey: 'food_amanita' },
  { tab: 'food_drink', effectKind: 'water_bottle', name: 'Purified Water Bottle', summary: 'Clean drinking water restoring hydration.', qty: 6, iconKey: 'food_water_bottle' },
  { tab: 'food_drink', effectKind: 'murky_water', name: 'Murky Creek Water', summary: 'Untreated water — boil at a campfire first!', qty: 6, iconKey: 'food_murky_water' },
  { tab: 'food_drink', effectKind: 'apple_red', name: 'Crisp Red Apple', summary: 'Fresh orchard apple (+180 kcal, +14% hydration, +6 HP).', qty: 6, iconKey: 'food_apple_red' },
  { tab: 'food_drink', effectKind: 'apple_green', name: 'Tart Green Apple', summary: 'Crisp Granny Smith apple (+165 kcal, +18% hydration, +5 HP).', qty: 6, iconKey: 'food_apple_green' },
  { tab: 'food_drink', effectKind: 'apple_gold', name: 'Golden Honey Apple', summary: 'Sweet wild-grafted apple (+220 kcal, +16% hydration, +12 HP).', qty: 6, iconKey: 'food_apple_gold' },
  { tab: 'food_drink', effectKind: 'apple_spoiled', name: 'Spoiled Rotten Apple', summary: 'Bruised rotten apple — cannot be eaten. Useful as compost or bait.', qty: 6, iconKey: 'food_apple_spoiled' },
];

function classifyExpansionBlockTab(id: string): BrowserTabId {
  if (
    id.includes('ore') ||
    id.includes('vein') ||
    id.includes('seam') ||
    id.includes('crust') ||
    id.includes('outcrop') ||
    id.includes('salt')
  ) {
    return 'caves_ores';
  }
  if (
    id.includes('peat') ||
    id.includes('ash') ||
    id.includes('clay') ||
    id.includes('dirt') ||
    id.includes('cairn')
  ) {
    return 'natural_ores';
  }
  if (
    id.includes('spike') ||
    id.includes('wire') ||
    id.includes('glass_sill') ||
    id.includes('tripwire') ||
    id.includes('barricade') ||
    id.includes('slit') ||
    id.includes('murder') ||
    id.includes('vent') ||
    id.includes('blast_door') ||
    id.includes('sandbag') ||
    id.includes('shutter') ||
    id.includes('brace')
  ) {
    return 'defense_traps';
  }
  if (
    id.includes('stove') ||
    id.includes('forge') ||
    id.includes('anvil') ||
    id.includes('bench') ||
    id.includes('press') ||
    id.includes('rack') ||
    id.includes('cask') ||
    id.includes('composter') ||
    id.includes('battery') ||
    id.includes('junction') ||
    id.includes('floodlight') ||
    id.includes('chimney') ||
    id.includes('rain_')
  ) {
    return 'workstations';
  }
  return 'building_blocks';
}

function classifyVoxelBlockTab(blockId: number, name: string, isTrap?: boolean, isDoor?: boolean, isFence?: boolean, isLadder?: boolean, isTrapdoor?: boolean, isGlass?: boolean, isWorkstation?: boolean): BrowserTabId {
  const nl = name.toLowerCase();
  if (blockId === BLOCK_IDS.EXPLOSIVE_FUEL_BARREL || blockId === BLOCK_IDS.URANIUM_WASTE_DRUM || nl.includes('explosive') || nl.includes('dynamite') || nl.includes('grenade')) {
    return 'explosives';
  }
  if (isWorkstation || blockId === BLOCK_IDS.CAMPFIRE_HEARTH || blockId === BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK || blockId === BLOCK_IDS.TORCH_POST || blockId === BLOCK_IDS.BOOKSHELF_CABINET || blockId === BLOCK_IDS.STORE_COUNTER || blockId === BLOCK_IDS.MILITARY_SUPPLY_CRATE) {
    return 'workstations';
  }
  if (isTrap || isDoor || isFence || isLadder || isTrapdoor || isGlass || blockId === BLOCK_IDS.BOARDED_WINDOW || blockId === BLOCK_IDS.PLANK_BARRICADE || blockId === BLOCK_IDS.SANDBAG_BARRICADE) {
    return 'defense_traps';
  }
  // Roof & masonry slabs belong in Building Blocks (even if named "Slate Roof Slab")
  if (
    blockId === BLOCK_IDS.CEDAR_SHINGLE_SLAB ||
    blockId === BLOCK_IDS.SLATE_ROOF_SLAB ||
    blockId === BLOCK_IDS.COBBLESTONE_SLAB
  ) {
    return 'building_blocks';
  }
  // All underground cave biome blocks & rock/cave slabs
  if (
    (blockId >= BLOCK_IDS.CAVE_SLATE && blockId <= BLOCK_IDS.MINE_TIMBER_BRACE) ||
    (blockId >= BLOCK_IDS.WIND_RIVER_GRANITE_SLAB && blockId <= BLOCK_IDS.ALPINE_SCREE_SLAB)
  ) {
    return 'caves_ores';
  }
  // Classic cave stone, stalactites, stalagmites, limestone & all mineral ores
  if (
    nl.includes('ore') ||
    nl.includes('cave') ||
    nl.includes('stalactite') ||
    nl.includes('stalagmite') ||
    nl.includes('limestone') ||
    nl.includes('basalt') ||
    nl.includes('slate') ||
    nl.includes('calcite') ||
    nl.includes('amethyst') ||
    nl.includes('sulfur') ||
    nl.includes('magma') ||
    nl.includes('granite') ||
    nl.includes('shale') ||
    nl.includes('quartz')
  ) {
    return 'caves_ores';
  }
  // Keep all painted house siding variants & architectural slabs/stairs in Building Blocks even if named "Sandstone"
  if (blockId >= BLOCK_IDS.HOUSE_SIDING_SAGE && blockId <= BLOCK_IDS.HOUSE_SIDING_CHARCOAL) {
    return 'building_blocks';
  }
  // Wild mushrooms, cactus, shelf fungus & all 1×2 tall flora belong in Nature & Flora
  if (
    (blockId >= BLOCK_IDS.LIONS_MANE_MUSHROOM && blockId <= BLOCK_IDS.TREE_FUNGUS) ||
    blockId === BLOCK_IDS.TALL_YARROW ||
    blockId === BLOCK_IDS.TALL_SAGEBRUSH ||
    blockId === BLOCK_IDS.TALL_RABBITBRUSH ||
    nl.includes('tall ')
  ) {
    return 'natural_ores';
  }
  if (blockId <= 82 || (blockId >= 149 && blockId <= 169 && !nl.includes('stairs') && !nl.includes('fence')) || nl.includes('soil') || nl.includes('snow') || nl.includes('sand') || nl.includes('clay')) {
    return 'natural_ores';
  }
  return 'building_blocks';
}

function catalogCatToTab(cat: CatalogCategory): BrowserTabId {
  switch (cat) {
    case 'natural_blocks': return 'cat_natural';
    case 'architectural_blocks': return 'cat_architectural';
    case 'weapons_ammo': return 'cat_weapons_ammo';
    case 'clothing_armor': return 'cat_clothing';
    case 'raw_materials': return 'cat_materials';
    case 'tools_utilities': return 'cat_tools';
    case 'food_water': return 'cat_food';
    case 'vehicle_parts': return 'cat_vehicle_parts';
    case 'medical_supplies': return 'cat_medical';
    case 'workstations_furniture': return 'cat_furniture';
  }
}

export function buildUnifiedCreativeCatalog(): BrowserEntry[] {
  const entries: BrowserEntry[] = [];
  const seenUid = new Set<string>();
  const push = (e: BrowserEntry) => {
    if (seenUid.has(e.uid)) return;
    seenUid.add(e.uid);
    entries.push(e);
  };

  // 1. ALL Placeable Voxel Blocks from BLOCK_IDS (base game blocks + slabs + painted siding + natural flora)
  const blockValues = Object.entries(BLOCK_IDS).filter(([, id]) => id > 0);
  for (const [key, blockId] of blockValues) {
    const cat = getBlockCatalogItem(blockId);
    const vb = cat?.voxelBlock;
    const niceName = cat?.name ?? key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const tab = classifyVoxelBlockTab(
      blockId,
      niceName,
      vb?.isTrap,
      vb?.isDoor,
      vb?.isFence,
      vb?.isLadder,
      vb?.isTrapdoor,
      vb?.isGlass,
      Boolean(vb?.workstationKind),
    );
    const tintCss = vb?.tintHex !== undefined ? `#${(vb.tintHex & 0xffffff).toString(16).padStart(6, '0')}` : undefined;
    const entry: BrowserEntry = {
      uid: `vblk_${blockId}`,
      name: niceName,
      subtitle: `Block #${blockId}${vb?.maxHp ? ` · HP ${vb.maxHp}` : ''}`,
      summary: cat?.summary ?? 'Placeable half-voxel building block.',
      searchText: `${niceName} ${key} block ${tab}`.toLowerCase(),
      tab,
      wytexTileId: vb?.wytexTileId,
      badgeColor: tintCss,
      action: { kind: 'voxel_block', blockId },
    };
    push(entry);
    push({ ...entry, uid: `allblk_v_${blockId}`, tab: 'all_blocks' });
  }

  // 2. ALL Iron & Ashfall Blocks seamlessly merged into Building / Natural / Defense / Workstations + All Blocks
  for (const blk of Object.values(EXPANSION_BLOCK_REGISTRY)) {
    const tab = classifyExpansionBlockTab(blk.id);
    const mappedBlockId = getMappedExpansionBlockId(blk.id);
    const entry: BrowserEntry = {
      uid: `eblk_${blk.id}`,
      name: blk.name,
      subtitle: `Tier ${blk.tier} · HP ${blk.hardnessHp}`,
      summary: blk.description,
      searchText: `${blk.name} ${blk.id} ${blk.description} ${blk.stationRole ?? ''} ${tab}`.toLowerCase(),
      tab,
      expansionIconId: blk.id,
      badgeColor: blk.textureSpec?.baseHex,
      action: { kind: 'expansion', expansionId: blk.id, qty: 64, mappedBlockId },
    };
    push(entry);
    push({ ...entry, uid: `allblk_e_${blk.id}`, tab: 'all_blocks' });
  }

  // 3. ALL Base Firearms (13 hero firearms & bow)
  for (const [code, label] of Object.entries(FIREARM_DISPLAY_LABELS)) {
    push({
      uid: `wpn_${code}`,
      name: label,
      subtitle: 'Firearm · Equipped to Hotbar',
      summary: `Ready-to-fire ${label} with full first-person rig, attachments & ballistics.`,
      searchText: `${label} ${code} firearm gun weapon`.toLowerCase(),
      tab: 'firearms',
      itemIconKey: (code as ItemIconKey),
      action: { kind: 'weapon', weaponCode: code, label },
    });
  }

  // 4. ALL Base Melee Weapons (excluding empty hand)
  for (const m of Object.values(MELEE_WEAPONS)) {
    if (m.id === 'empty_hand') continue;
    push({
      uid: `mel_${m.id}`,
      name: m.name,
      subtitle: `DMG ${m.lightDamage}/${m.heavyDamage} · Reach ${m.reachM}m`,
      summary: m.summary,
      searchText: `${m.name} ${m.id} ${m.toolRole} melee tool weapon`.toLowerCase(),
      tab: 'melee_tools',
      itemIconKey: m.id as ItemIconKey,
      action: { kind: 'melee', meleeId: m.id },
    });
  }

  // 5. ALL Base Ammo, Medical, Food, Attachments, Gear, Cookware, Lights & Bedroll
  for (const a of BASE_AMMO_ENTRIES) {
    push({
      uid: `ammo_b_${a.ammoKey}`,
      name: a.name,
      subtitle: `Stack ×${a.qty}`,
      summary: a.summary,
      searchText: `${a.name} ${a.ammoKey} ammo ammunition`.toLowerCase(),
      tab: 'ammunition',
      itemIconKey: a.iconKey,
      action: { kind: 'ammo', ammoKey: a.ammoKey, qty: a.qty },
    });
  }

  for (const att of Object.values(ATTACHMENT_REGISTRY)) {
    const iconKey: ItemIconKey = att.slot === 'optic'
      ? 'att_optic'
      : att.slot === 'muzzle'
        ? 'att_muzzle'
        : att.slot === 'underbarrel'
          ? 'att_underbarrel'
          : att.slot === 'rail'
            ? 'att_rail'
            : att.slot === 'mag'
              ? 'att_mag'
              : 'att_stock';
    push({
      uid: `att_b_${att.id}`,
      name: att.name,
      subtitle: `${att.slot.toUpperCase()} Attachment`,
      summary: att.description,
      searchText: `${att.name} ${att.id} ${att.slot} attachment mod scope suppressor`.toLowerCase(),
      tab: 'weapon_mods',
      itemIconKey: iconKey,
      action: { kind: 'attachment', attachmentId: att.id },
    });
  }

  for (const g of Object.values(GEAR_REGISTRY)) {
    push({
      uid: `gear_b_${g.id}`,
      name: g.name,
      subtitle: `${g.slot.toUpperCase()} · ${g.weight} kg`,
      summary: g.summary,
      searchText: `${g.name} ${g.id} ${g.slot} armor gear clothing pack`.toLowerCase(),
      tab: 'armor_gear',
      itemIconKey: undefined,
      action: { kind: 'gear', gearId: g.id },
    });
  }

  for (const cw of Object.values(COOKWARE_REGISTRY)) {
    push({
      uid: `cw_b_${cw.id}`,
      name: cw.name,
      subtitle: 'Cookware · Campfire / Stove',
      summary: cw.description,
      searchText: `${cw.name} ${cw.id} cookware pot pan canteen`.toLowerCase(),
      tab: 'melee_tools',
      itemIconKey: `cw_${cw.id}` as ItemIconKey,
      action: { kind: 'cookware', cookwareId: cw.id },
    });
  }

  for (const lt of Object.values(HANDHELD_LIGHTS)) {
    if (lt.id === 'none') continue;
    push({
      uid: `lt_b_${lt.id}`,
      name: lt.name,
      subtitle: 'Handheld Light [L]',
      summary: `Light range ${lt.distance}m · Warmth +${lt.warmthC.toFixed(1)}°C`,
      searchText: `${lt.name} ${lt.id} light flashlight torch glowstick`.toLowerCase(),
      tab: 'melee_tools',
      itemIconKey: lt.id === 'hand_torch' ? 'eq_light_torch' : lt.id === 'glowstick_green' ? 'eq_light_glow_green' : lt.id === 'glowstick_amber' ? 'eq_light_glow_amber' : 'eq_light_flashlight',
      action: { kind: 'light', lightId: lt.id },
    });
  }

  push({
    uid: 'util_bedroll',
    name: 'Deployable Frontier Bedroll',
    subtitle: 'Sleep & Respawn Point',
    summary: 'Unroll anywhere to sleep through night and recover warmth & stamina.',
    searchText: 'bedroll sleeping bag camp tent'.toLowerCase(),
    tab: 'melee_tools',
    itemIconKey: 'eq_bedroll',
    action: { kind: 'bedroll' },
  });

  for (const mf of BASE_MED_FOOD_ENTRIES) {
    push({
      uid: `mf_b_${mf.effectKind}`,
      name: mf.name,
      subtitle: `Stack ×${mf.qty}`,
      summary: mf.summary,
      searchText: `${mf.name} ${mf.effectKind} ${mf.tab}`.toLowerCase(),
      tab: mf.tab,
      itemIconKey: mf.iconKey,
      action: { kind: 'medical', effectKind: mf.effectKind, qty: mf.qty },
    });
  }

  // 6. ALL Iron & Ashfall Items (171 items) merged directly into their REAL natural categories
  for (const it of Object.values(EXPANSION_ITEM_REGISTRY)) {
    const tab: BrowserTabId =
      it.category === 'firearm'
        ? 'firearms'
        : it.category === 'ammo_variant'
          ? 'ammunition'
          : it.category === 'attachment'
            ? 'weapon_mods'
            : it.category === 'melee_weapon' || it.category === 'tool_utility'
              ? 'melee_tools'
              : it.category === 'armor_clothing'
                ? 'armor_gear'
                : it.category === 'medical'
                  ? 'medical'
                  : it.category === 'food_water'
                    ? 'food_drink'
                    : 'materials';
    const qty = it.category === 'ammo_variant' ? Math.min(it.stackSize || 32, 32) : it.category === 'raw_material' ? Math.min(it.stackSize || 16, 16) : Math.min(it.stackSize || 1, it.stackSize > 1 ? 4 : 1);
    const statLine = it.firearmStats
      ? `${it.firearmStats.caliber.toUpperCase()} · Mag ${it.firearmStats.magCapacity} · ${it.firearmStats.loudnessDb} dB`
      : it.meleeStats
        ? `DMG ${it.meleeStats.lightDamage}/${it.meleeStats.heavyDamage} · Reach ${it.meleeStats.reachM}m`
        : it.armorStats
          ? `Class ${it.armorStats.armorClass} · ${it.weightKg} kg`
          : `${it.weightKg} kg · Stack ${it.stackSize}`;
    push({
      uid: `eitm_${it.id}`,
      name: it.name,
      subtitle: statLine,
      summary: it.description,
      searchText: `${it.name} ${it.id} ${it.description} ${it.category} ${it.shortTag}`.toLowerCase(),
      tab,
      expansionIconId: it.id,
      badgeColor: it.iconSpec?.primaryHex,
      action: { kind: 'expansion', expansionId: it.id, qty },
    });
  }

  // 7. ALL 3D World Models, Vehicles, Props, Workbenches & Furniture
  for (const m of WORLD_MODELS_LIST) {
    push({
      uid: `mdl_${m.group}_${m.kind}`,
      name: m.name,
      subtitle: `3D ${m.group.toUpperCase()} · Spawn Ahead`,
      summary: m.summary,
      searchText: `${m.name} ${m.kind} ${m.group} model 3d spawn`.toLowerCase(),
      tab: 'models_vehicles',
      itemIconKey: m.iconKey,
      action: { kind: 'model', modelGroup: m.group, modelKind: m.kind, label: m.name },
    });
  }

  // 8. ALL 2,000 MASTER_CATALOG Archive Entries (for Page 2 tabs & Search)
  for (const cat of MASTER_CATALOG) {
    const tab = catalogCatToTab(cat.category);
    push({
      uid: `cat_${cat.id}`,
      name: cat.name,
      subtitle: `${cat.code} · ${cat.massKg} kg`,
      summary: cat.summary,
      searchText: `${cat.name} ${cat.code} ${cat.category} ${cat.summary}`.toLowerCase(),
      tab,
      wytexTileId: cat.voxelBlock?.wytexTileId,
      action: { kind: 'catalog', catalogId: cat.id },
    });
  }

  return entries;
}
