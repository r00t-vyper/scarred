/**
 * Dynamic Station-Based Crafting & Field Resource Inventory
 *
 * Supports 4 specialized physical workstations placed in the world (or buildable):
 * - Carpentry Bench (doors, timber walls, glass panes, crates, workbenches)
 * - Smithing Forge (iron bunker doors, corrugated steel, brass/lead ingots, glass smelting)
 * - Reloading Bench (hand-loaded .30-06, .300 BLK subsonic, 12ga buckshot shells)
 * - Cooking & Herbal Bench (roasted venison, roast fowl, chokecherry pemmican, yarrow bandages)
 * Plus pocket Field Crafting ('hand') available anywhere.
 */

import { BLOCK_IDS, MeleeWeaponId } from './catalog';
import { ArmorTierId, BackpackTierId, HandheldLightId } from './progression';

export type WorkstationKind = 'hand' | 'campfire' | 'stove' | 'carpentry' | 'smithing' | 'reloading' | 'cooking';

export interface ResourcePouch {
  wood: number;
  lumber: number;
  stone: number;
  iron: number;
  coal: number;
  lead: number;
  brass: number;
  copper?: number;
  tin?: number;
  sulfur?: number;
  silver?: number;
  gold?: number;
  uranium?: number;
  glassPanes: number;
  berries: number;
  rawVenison: number;
  rawPoultry: number;
  cookedMeat: number;
  yarrowHerbs: number;
  hemp: number;
  mushrooms: number;
  hide: number;
  coyotePelt?: number;
  bearPelt?: number;
  bearClaw?: number;
  feathers: number;
  cloth: number;
  sticks: number;
  thatch: number;
  flint: number;
  fat: number;
  bone: number;
  seasonedWood: number;
  dollars: number;
}

export type ResourceKey = keyof ResourcePouch;

export interface CraftingRecipe {
  id: string;
  name: string;
  station: WorkstationKind;
  description: string;
  cost: Partial<Record<ResourceKey, number>>;
  output:
    | { kind: 'resource'; resource: ResourceKey; amount: number }
    | { kind: 'ammo'; ammoKey: 'rifle3006' | 'carbine300blk' | 'shotgun12ga' | 'pistol9mm' | 'rimfire22' | 'arrows' | 'rocks'; amount: number }
    | { kind: 'block'; blockId: number; amount: number }
    | { kind: 'heal'; hp: number; calories: number; hydration: number; warmthC: number }
    | { kind: 'tool'; meleeId: MeleeWeaponId }
    | { kind: 'weapon'; weaponCode: string }
    | { kind: 'armor'; armorTier: ArmorTierId }
    | { kind: 'gear'; gearId: string }
    | { kind: 'attachment'; attachmentId: string }
    | { kind: 'cookware'; cookwareId: 'cooking_pot' | 'frying_pan' | 'tin_can_pot' | 'canteen' }
    | { kind: 'backpack'; backpackTier: BackpackTierId }
    | { kind: 'light'; lightId: HandheldLightId }
    | { kind: 'medical_item'; effectKind: 'cbd_oil' | 'rolled_joint' | 'painkillers' | 'bandage' | 'splint' | 'ki_tablet' | 'water_bottle' | 'cooked_meat' | 'roast_elk_steak' | 'bear_medallion' | 'smoked_rabbit' | 'venison_stew' | 'ration' | 'charcoal' | 'antibiotics' | 'antiseptic' | 'electrolytes' | 'herbal_tea' | 'suture_kit'; amount: number };
}

export const WORKSTATION_LABELS: Record<WorkstationKind, string> = {
  hand: 'Field Pocket Craft',
  campfire: 'Campfire Hearth',
  stove: 'Wood-Fired Stove',
  carpentry: 'Carpentry Workbench',
  smithing: 'Smithing Forge',
  reloading: 'Ammo Reloading Bench',
  cooking: 'Cooking & Herbal Bench',
};

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  wood: 'Timber Logs',
  lumber: 'Milled Lumber',
  stone: 'Stone',
  iron: 'Iron Scrap',
  coal: 'Coal',
  lead: 'Lead',
  brass: 'Brass',
  copper: 'Copper',
  tin: 'Tin',
  sulfur: 'Sulfur',
  silver: 'Silver',
  gold: 'Gold',
  uranium: 'Uranium Ore',
  glassPanes: 'Glass Pane',
  berries: 'Huckleberries',
  rawVenison: 'Raw Venison',
  rawPoultry: 'Raw Fowl',
  cookedMeat: 'Cooked Rations',
  yarrowHerbs: 'Yarrow Herb',
  hemp: 'Wild Hemp',
  mushrooms: 'Meadow Caps',
  hide: 'Animal Hide',
  coyotePelt: 'Coyote Pelt',
  bearPelt: 'Black Bear Pelt',
  bearClaw: 'Bear Claws',
  feathers: 'Feathers',
  cloth: 'Woven Cloth',
  sticks: 'Green Sticks',
  thatch: 'Thatch / Fiber',
  flint: 'Sharp Flint',
  fat: 'Animal Fat',
  bone: 'Bone',
  seasonedWood: 'Seasoned Wood',
  dollars: 'Frontier $',
};

export function createStartingPouch(): ResourcePouch {
  return {
    wood: 4,
    lumber: 4,
    stone: 4,
    iron: 1,
    coal: 1,
    lead: 0,
    brass: 0,
    copper: 0,
    tin: 0,
    sulfur: 0,
    silver: 0,
    gold: 0,
    uranium: 0,
    glassPanes: 0,
    berries: 1,
    rawVenison: 0,
    rawPoultry: 0,
    cookedMeat: 0,
    yarrowHerbs: 1,
    hemp: 1,
    mushrooms: 0,
    hide: 0,
    coyotePelt: 0,
    bearPelt: 0,
    bearClaw: 0,
    feathers: 0,
    cloth: 1,
    sticks: 3,
    thatch: 2,
    flint: 2,
    fat: 0,
    bone: 0,
    seasonedWood: 1,
    dollars: 0,
  };
}

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  // Pocket field crafts
  {
    id: 'hand_yarrow_wrap',
    name: 'Yarrow Field Bandage',
    station: 'hand',
    description: 'Crush wild highland yarrow into cloth to stem bleeding and restore +24 HP.',
    cost: { yarrowHerbs: 1, cloth: 1 },
    output: { kind: 'heal', hp: 24, calories: 20, hydration: 0, warmthC: 0.2 },
  },
  {
    id: 'hand_hemp_cloth',
    name: 'Weave Hemp Cloth (×3)',
    station: 'hand',
    description: 'Ret and twist wild frontier hemp fibers into rugged cloth.',
    cost: { hemp: 2 },
    output: { kind: 'resource', resource: 'cloth', amount: 3 },
  },
  {
    id: 'hand_rolled_joint',
    name: 'Roll Frontier Hemp Joint (×2)',
    station: 'hand',
    description: 'Calms nerves, lowers heart rate, and cuts weapon sway during long hunts.',
    cost: { hemp: 2, cloth: 1 },
    output: { kind: 'medical_item', effectKind: 'rolled_joint', amount: 2 },
  },
  {
    id: 'hand_torch',
    name: 'Pitch Pine Hand Torch',
    station: 'hand',
    description: 'Equip for [L] walk-around firelight & warmth; also ignites dry crops.',
    cost: { sticks: 2, wood: 1, cloth: 1, coal: 1 },
    output: { kind: 'light', lightId: 'hand_torch' },
  },
  {
    id: 'hand_berry_snack',
    name: 'Eat Fresh Huckleberries',
    station: 'hand',
    description: 'Tart native berries harvested from highland shrubs (+14% hydration, +140 kcal).',
    cost: { berries: 2 },
    output: { kind: 'heal', hp: 6, calories: 140, hydration: 14, warmthC: 0.1 },
  },
  {
    id: 'hand_carpentry_bench',
    name: 'Build Carpentry Workbench',
    station: 'hand',
    description: 'Equip a placeable Carpentry Bench for doors, stairs, ladders, and hemp gear.',
    cost: { wood: 6, iron: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.CARPENTRY_BENCH, amount: 1 },
  },
  {
    id: 'hand_cooking_bench',
    name: 'Build Cooking & Herbal Bench',
    station: 'hand',
    description: 'Equip a placeable cook-table for venison, CBD tinctures, and herbal salves.',
    cost: { wood: 4, stone: 4 },
    output: { kind: 'block', blockId: BLOCK_IDS.COOKING_HERBAL_BENCH, amount: 1 },
  },

  // Carpentry Bench
  {
    id: 'carp_wood_ladder',
    name: 'Pine Climbing Ladder (×4)',
    station: 'carpentry',
    description: 'Vertical climbable ladder rungs for watchtowers, lofts, and mine shafts.',
    cost: { wood: 4, lumber: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.WOOD_LADDER, amount: 4 },
  },
  {
    id: 'carp_pine_stairs',
    name: 'Stepped Pine Stairs (×4)',
    station: 'carpentry',
    description: 'True 3D stepped timber stair blocks for cabins and watchtowers.',
    cost: { lumber: 4, wood: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.PINE_STAIRS, amount: 4 },
  },
  {
    id: 'carp_hemp_tunic',
    name: 'Woven Hemp Field Tunic',
    station: 'carpentry',
    description: 'Sturdy multi-ply hemp coat (+16% armor protection, +0.65 clo warmth).',
    cost: { hemp: 4, cloth: 4 },
    output: { kind: 'armor', armorTier: 'hemp_tunic' },
  },
  {
    id: 'carp_hemp_rucksack',
    name: 'Woven Hemp Rucksack (20 Slots)',
    station: 'carpentry',
    description: 'Hand-stitched hemp backpack expanding inventory capacity to 20 slots.',
    cost: { hemp: 5, hide: 2, cloth: 3 },
    output: { kind: 'backpack', backpackTier: 'hemp_rucksack' },
  },
  {
    id: 'carp_hunting_bow',
    name: 'Craft Compound Hunting Bow',
    station: 'carpentry',
    description: 'Silent backcountry bow with smooth draw tension and zero gunshot noise.',
    cost: { lumber: 4, hemp: 3, iron: 2 },
    output: { kind: 'weapon', weaponCode: 'wpn_hunting_bow' },
  },
  {
    id: 'carp_arrows',
    name: 'Fletch Broadhead Arrows (×8)',
    station: 'carpentry',
    description: 'Steel-tipped pine shafts fletched with frontier bird feathers.',
    cost: { wood: 2, feathers: 2, iron: 1 },
    output: { kind: 'ammo', ammoKey: 'arrows', amount: 8 },
  },
  {
    id: 'carp_handsaw',
    name: 'Carpenter Handsaw',
    station: 'carpentry',
    description: 'Milling saw with push-pull sawing animation that yields extra Milled Lumber.',
    cost: { wood: 2, iron: 3 },
    output: { kind: 'tool', meleeId: 'handsaw' },
  },
  {
    id: 'carp_pine_door',
    name: 'Hinged Pine Door (1×1×4)',
    station: 'carpentry',
    description: 'Complete 4-high functional hinged door ([F] to open/close). Keeps non-heavy infected out.',
    cost: { lumber: 4, wood: 2, iron: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.PINE_DOOR_PANEL, amount: 1 },
  },
  {
    id: 'carp_spike_trap',
    name: 'Timber Spike Trap (×2)',
    station: 'carpentry',
    description: 'Sharpened lodgepole stakes that impale and slow pursuing infected.',
    cost: { wood: 4, iron: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.SPIKE_TRAP, amount: 2 },
  },
  {
    id: 'carp_window_clear',
    name: 'Clear Glass Pane Block',
    station: 'carpentry',
    description: 'Transparent 0.5m window pane — lets light through while keeping cold wind out.',
    cost: { wood: 1, glassPanes: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.GLASS_CLEAR, amount: 1 },
  },
  {
    id: 'carp_window_amber',
    name: 'Amber Prairie Stained Glass',
    station: 'carpentry',
    description: 'Warm amber translucent glass block for cabins and watch towers.',
    cost: { wood: 1, glassPanes: 2, berries: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.GLASS_AMBER, amount: 1 },
  },
  {
    id: 'carp_reloading_bench',
    name: 'Build Ammo Reloading Bench',
    station: 'carpentry',
    description: 'Placeable reloading press for crafting rifle, carbine, and shotgun ammo.',
    cost: { wood: 6, iron: 3, brass: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.RELOADING_BENCH, amount: 1 },
  },
  {
    id: 'carp_smithing_forge',
    name: 'Build Smithing Forge',
    station: 'carpentry',
    description: 'Placeable stone & brick smithing forge for iron doors, tools, and smelting glass.',
    cost: { stone: 8, iron: 3, coal: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.SMITHING_FORGE, amount: 1 },
  },

  // Smithing Forge
  {
    id: 'smith_pickaxe',
    name: 'Forged Miner Pickaxe',
    station: 'smithing',
    description: 'High-speed stone, ore, cinderblock, and concrete mining pickaxe.',
    cost: { wood: 2, iron: 4, coal: 1 },
    output: { kind: 'tool', meleeId: 'pickaxe' },
  },
  {
    id: 'smith_shovel',
    name: 'Forged Trench Shovel',
    station: 'smithing',
    description: 'Fast earth-moving shovel for loam, snow, clay, and river sand.',
    cost: { wood: 2, iron: 3 },
    output: { kind: 'tool', meleeId: 'shovel' },
  },
  {
    id: 'smith_barbed_wire',
    name: 'Barbed Wire Defense Coil (×2)',
    station: 'smithing',
    description: 'Placeable razor fence that shreds and slows zombies & raiders.',
    cost: { iron: 4, wood: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.BARBED_WIRE_TRAP, amount: 2 },
  },
  {
    id: 'smith_hazmat_suit',
    name: 'NBC Lead-Lined Hazmat Suit',
    station: 'smithing',
    description: 'Blocks 94% of Continuity Vault reactor & ghoul radiation.',
    cost: { cloth: 5, lead: 5, glassPanes: 2, iron: 3 },
    output: { kind: 'armor', armorTier: 'hazmat_suit' },
  },
  {
    id: 'smith_hazmat_undersuit',
    name: 'Lead-Lined Hazmat Undersuit',
    station: 'smithing',
    description: 'Sealed rad-liner worn in the Undersuit slot under jackets & armor plates (92% rad protection).',
    cost: { cloth: 4, lead: 4, glassPanes: 1, iron: 2 },
    output: { kind: 'gear', gearId: 'hazmat_undersuit' },
  },
  {
    id: 'smith_iron_door',
    name: 'Reinforced Iron Bunker Door (1×1×4)',
    station: 'smithing',
    description: 'Complete 4-high bolted iron door ([F] toggle) that stops ALL infected archetypes.',
    cost: { iron: 5, coal: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.IRON_DOOR_CLOSED, amount: 1 },
  },
  {
    id: 'smith_smelt_glass',
    name: 'Smelt Clear Glass Panes (×4)',
    station: 'smithing',
    description: 'Fire river sand & stone grit over coal to cast 4 transparent glass panes.',
    cost: { stone: 3, coal: 1 },
    output: { kind: 'resource', resource: 'glassPanes', amount: 4 },
  },
  {
    id: 'smith_forge_block',
    name: 'Build Smithing Forge',
    station: 'smithing',
    description: 'Placeable coal-fired brick smithing forge.',
    cost: { stone: 8, iron: 4, coal: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.SMITHING_FORGE, amount: 1 },
  },

  // Ammo Reloading Bench
  {
    id: 'reload_3006',
    name: 'Hand-Load .30-06 / 7.62 (×12)',
    station: 'reloading',
    description: '180gr Spitzer rifle rounds for Basin Bolt, .30-30 Lever, and 7.62 Rifle.',
    cost: { brass: 3, lead: 3, coal: 1 },
    output: { kind: 'ammo', ammoKey: 'rifle3006', amount: 12 },
  },
  {
    id: 'reload_300blk',
    name: 'Hand-Load 5.56 / .300 Carbine (×18)',
    station: 'reloading',
    description: 'Tactical carbine rounds for Guardline 5.56 and suppressed .300 BLK.',
    cost: { brass: 3, lead: 4, coal: 1 },
    output: { kind: 'ammo', ammoKey: 'carbine300blk', amount: 18 },
  },
  {
    id: 'reload_12ga',
    name: 'Load 12ga 00 Buckshot (×10)',
    station: 'reloading',
    description: '8-pellet buckshot shells for Ranchhand Pump, Trench 12ga, and Coach 12ga.',
    cost: { brass: 2, lead: 4, cloth: 1 },
    output: { kind: 'ammo', ammoKey: 'shotgun12ga', amount: 10 },
  },
  {
    id: 'reload_9mm',
    name: 'Press 9mm / .357 Sidearm (×20)',
    station: 'reloading',
    description: 'Clean jacketed rounds for Marshal 9mm, Bunker SMG, and .357 Revolver.',
    cost: { brass: 2, lead: 3, coal: 1 },
    output: { kind: 'ammo', ammoKey: 'pistol9mm', amount: 20 },
  },

  // Cooking & Herbal Bench
  {
    id: 'cook_cbd_oil',
    name: 'Distill Hemp CBD Oil (×2)',
    station: 'cooking',
    description: 'Slow-infused hemp tincture for steady healing, calm heart rate & pain relief.',
    cost: { hemp: 3, yarrowHerbs: 1, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'cbd_oil', amount: 2 },
  },
  {
    id: 'cook_painkillers',
    name: 'Frontier Willow & Herb Painkillers (×2)',
    station: 'cooking',
    description: 'Alleviates limb pain and sharpens stamina recovery in tough fights.',
    cost: { yarrowHerbs: 2, berries: 2, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'painkillers', amount: 2 },
  },
  {
    id: 'cook_glowstick',
    name: 'Chem-Light Glowstick (Green)',
    station: 'cooking',
    description: 'Bioluminescent cave & night light carried via [L].',
    cost: { glassPanes: 1, mushrooms: 1, coal: 1 },
    output: { kind: 'light', lightId: 'glowstick_green' },
  },
  {
    id: 'cook_venison',
    name: 'Seared Basin Venison',
    station: 'cooking',
    description: 'Hot skillet-seared elk or deer loin (+38 HP, +650 kcal, +1.2°C warmth).',
    cost: { rawVenison: 1, wood: 1 },
    output: { kind: 'heal', hp: 38, calories: 650, hydration: 4, warmthC: 1.2 },
  },
  {
    id: 'cook_fowl',
    name: 'Roasted Wild Fowl & Feathers',
    station: 'cooking',
    description: 'Spit-roasted hawk, raven, or mallard (+28 HP, +480 kcal, +0.9°C warmth).',
    cost: { rawPoultry: 1, wood: 1 },
    output: { kind: 'heal', hp: 28, calories: 480, hydration: 5, warmthC: 0.9 },
  },
  {
    id: 'cook_pemmican',
    name: 'Huckleberry & Venison Pemmican',
    station: 'cooking',
    description: 'Classic frontier high-energy trail ration (+50 HP, +920 kcal, +18% hydration).',
    cost: { rawVenison: 1, berries: 3 },
    output: { kind: 'heal', hp: 50, calories: 920, hydration: 18, warmthC: 0.8 },
  },
  {
    id: 'cook_herbal_tea',
    name: 'Hot Yarrow & Berry Tonic',
    station: 'cooking',
    description: 'Steaming medicinal alpine brew (+42 HP, +35% hydration, +1.8°C core warmth).',
    cost: { yarrowHerbs: 2, berries: 2, wood: 1 },
    output: { kind: 'heal', hp: 42, calories: 160, hydration: 35, warmthC: 1.8 },
  },

  // === TIER 0 PRIMITIVE, SCAVENGE & SURVIVAL RECIPES ===
  {
    id: 'hand_stone_knife',
    name: 'Knapped Stone Knife',
    station: 'hand',
    description: 'Essential early blade for skinning carcasses, cutting tall grass for thatch, and close defense.',
    cost: { flint: 1, sticks: 1, thatch: 1 },
    output: { kind: 'tool', meleeId: 'stone_knife' },
  },
  {
    id: 'hand_stone_hatchet',
    name: 'Lashed Stone Hatchet',
    station: 'hand',
    description: 'Primitive river-stone axe lashed with plant fiber for felling timber.',
    cost: { stone: 2, sticks: 2, thatch: 2 },
    output: { kind: 'tool', meleeId: 'stone_hatchet' },
  },
  {
    id: 'hand_stone_pickaxe',
    name: 'Lashed Stone Pickaxe',
    station: 'hand',
    description: 'Chipped flint pick lashed to a branch for breaking stone and ore nodes.',
    cost: { flint: 2, sticks: 2, thatch: 2 },
    output: { kind: 'tool', meleeId: 'stone_pickaxe' },
  },
  {
    id: 'hand_wooden_spear',
    name: 'Sharpened Wooden Spear',
    station: 'hand',
    description: 'Fire-hardened pine spear with long reach to keep infected at bay.',
    cost: { sticks: 3, flint: 1, thatch: 1 },
    output: { kind: 'tool', meleeId: 'wooden_spear' },
  },
  {
    id: 'hand_flint_knap',
    name: 'Knap Sharp Flint (×2)',
    station: 'hand',
    description: 'Strike river stone to flake off sharp flint blades and arrow tips.',
    cost: { stone: 2 },
    output: { kind: 'resource', resource: 'flint', amount: 2 },
  },
  {
    id: 'hand_dry_sticks',
    name: 'Season Green Sticks (×3)',
    station: 'hand',
    description: 'Bundle and dry green sticks near shelter or fire for longer-burning Seasoned Wood.',
    cost: { sticks: 3 },
    output: { kind: 'resource', resource: 'seasonedWood', amount: 3 },
  },
  {
    id: 'hand_throwing_rock',
    name: 'Flint Sling Stones (×4)',
    station: 'hand',
    description: 'Chipped stone projectiles usable with bows or to distract patrols.',
    cost: { stone: 1 },
    output: { kind: 'ammo', ammoKey: 'rocks', amount: 4 },
  },
  {
    id: 'hand_tripwire_alarm',
    name: 'Tin Can Wire Entanglement (×2)',
    station: 'hand',
    description: 'Improvised fiber trip-line strung with cans and jagged wire to slow intruders.',
    cost: { sticks: 2, thatch: 2, iron: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.BARBED_WIRE_TRAP, amount: 2 },
  },
  {
    id: 'hand_trail_cairn',
    name: 'Roadside Trail Cairn (×2)',
    station: 'hand',
    description: 'Stacked stone navigation marker for fog and deep forest routes.',
    cost: { stone: 4 },
    output: { kind: 'block', blockId: BLOCK_IDS.COBBLESTONE_WALL, amount: 2 },
  },
  {
    id: 'cook_boil_water',
    name: 'Boil Clean Water Canteen',
    station: 'cooking',
    description: 'Purifies snowmelt over coals (+42% hydration) and eliminates waterborne risk.',
    cost: { wood: 1, berries: 1 },
    output: { kind: 'medical_item', effectKind: 'water_bottle', amount: 1 },
  },
  {
    id: 'cook_sterile_bandage',
    name: 'Boil & Sterilize Bandage (×2)',
    station: 'cooking',
    description: 'Boil cloth rags in clean water to craft infection-safe sterile bandages.',
    cost: { cloth: 2, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'bandage', amount: 2 },
  },
  {
    id: 'cook_bone_broth',
    name: 'Simmered Bone Broth Stew',
    station: 'cooking',
    description: 'Slow-cooked bone & fat frontier broth (+44 HP, +720 kcal, +28% hydration, +1.8°C warmth).',
    cost: { bone: 2, fat: 1, wood: 1 },
    output: { kind: 'heal', hp: 44, calories: 720, hydration: 28, warmthC: 1.8 },
  },
  {
    id: 'cook_smoked_jerky',
    name: 'Smoked Trail Jerky (×3)',
    station: 'cooking',
    description: 'Dry-cured venison & fat rations that pack cleanly for long expeditions.',
    cost: { rawVenison: 1, seasonedWood: 1 },
    output: { kind: 'medical_item', effectKind: 'cooked_meat', amount: 3 },
  },
  {
    id: 'cook_roast_elk_steak',
    name: 'Roast Elk Steak (×2)',
    station: 'cooking',
    description: 'Seared thick-cut elk loin restoring health (+34 HP, +740 kcal).',
    cost: { rawVenison: 2, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'roast_elk_steak', amount: 2 },
  },
  {
    id: 'cook_bear_medallion',
    name: 'Glazed Bear Medallion (×2)',
    station: 'cooking',
    description: 'Fat-glazed hearty meat restoring major health (+42 HP, +860 kcal).',
    cost: { rawVenison: 2, fat: 1, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'bear_medallion', amount: 2 },
  },
  {
    id: 'cook_smoked_rabbit',
    name: 'Smoked Trail Rabbit (×2)',
    station: 'cooking',
    description: 'Light smoked game cut restoring health & moisture (+26 HP, +12% hyd).',
    cost: { rawPoultry: 1, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'smoked_rabbit', amount: 2 },
  },
  {
    id: 'cook_venison_stew',
    name: 'Hearty Venison Stew (×2)',
    station: 'cooking',
    description: 'Rich cooking-pot stew (+38 HP, +680 kcal, +42% hydration).',
    cost: { rawVenison: 1, bone: 1, berries: 1, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'venison_stew', amount: 2 },
  },
  {
    id: 'carp_window_slats',
    name: 'Window Barricade Slats (×4)',
    station: 'carpentry',
    description: 'Horizontal timber defense slats leaving firing slits over windows.',
    cost: { lumber: 2, sticks: 3 },
    output: { kind: 'block', blockId: BLOCK_IDS.BOARDED_WINDOW, amount: 4 },
  },
  {
    id: 'carp_punji_trap',
    name: 'Sharpened Punji Stake Trap (×4)',
    station: 'carpentry',
    description: 'Hardened stakes driven upright to cripple sprinters into crawlers.',
    cost: { seasonedWood: 2, sticks: 4, thatch: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.SPIKE_TRAP, amount: 4 },
  },
  {
    id: 'smith_rain_runoff',
    name: 'Sloped Tin Rain Runoff (×4)',
    station: 'smithing',
    description: 'Angled sheet-metal rain guttering and siding panels.',
    cost: { iron: 3, lumber: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.CORRUGATED_TIN_SHEET, amount: 4 },
  },

  // === EXPANDED STICK, STONE, TOOL & ARCHITECTURAL RECIPES ===
  {
    id: 'hand_split_sticks',
    name: 'Whittle Timber into Sticks (×4)',
    station: 'hand',
    description: 'Split a timber log into 4 sturdy crafting sticks for torches, fences, arrows, and tools.',
    cost: { wood: 1 },
    output: { kind: 'resource', resource: 'sticks', amount: 4 },
  },
  {
    id: 'hand_campfire',
    name: 'Stone-Ring Campfire',
    station: 'hand',
    description: 'Placeable campfire hearth for cooking warmth and night visibility.',
    cost: { sticks: 3, stone: 4, wood: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.CAMPFIRE_HEARTH, amount: 1 },
  },
  {
    id: 'hand_shovel',
    name: 'Trench Spade Shovel',
    station: 'hand',
    description: 'Craft a sturdy terraforming shovel — RMB reshapes dirt, sand, gravel & snow.',
    cost: { sticks: 2, iron: 2 },
    output: { kind: 'tool', meleeId: 'shovel' },
  },
  {
    id: 'hand_hatchet_sticks',
    name: 'Camp Hatchet (Field Lash)',
    station: 'hand',
    description: 'Quick-lashed timber hatchet for felling pines and gathering branches.',
    cost: { sticks: 2, stone: 2, cloth: 1 },
    output: { kind: 'tool', meleeId: 'hatchet' },
  },
  {
    id: 'hand_splint',
    name: 'Field Limb Splint (×2)',
    station: 'hand',
    description: 'Brace fractures using lashed timber sticks and woven cloth.',
    cost: { sticks: 2, cloth: 2 },
    output: { kind: 'medical_item', effectKind: 'splint', amount: 2 },
  },
  {
    id: 'hand_torch_posts',
    name: 'Perimeter Torch Posts (×4)',
    station: 'hand',
    description: 'Standing pine torches to mark cave tunnels and camp boundaries.',
    cost: { sticks: 4, coal: 2, cloth: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.TORCH_POST, amount: 4 },
  },
  {
    id: 'hand_arrows_quick',
    name: 'Fletch Flint Broadheads (×8)',
    station: 'hand',
    description: 'Tie stone chips and feathers onto straight branch sticks.',
    cost: { sticks: 4, stone: 2, feathers: 2 },
    output: { kind: 'ammo', ammoKey: 'arrows', amount: 8 },
  },
  {
    id: 'hand_picket_fence',
    name: 'White Picket Fence (×6)',
    station: 'hand',
    description: 'Crisp frontier yard fencing built from split sticks and lumber.',
    cost: { sticks: 4, lumber: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.WHITE_PICKET_FENCE, amount: 6 },
  },
  {
    id: 'hand_split_rail',
    name: 'Split-Rail Ranch Fence (×6)',
    station: 'hand',
    description: 'Low vaultable boundary rails for camps and pasture pens.',
    cost: { sticks: 4, wood: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.SPLIT_RAIL_FENCE, amount: 6 },
  },
  {
    id: 'carp_cedar_roof_stairs',
    name: 'Slanted Cedar Roof Stairs (×6)',
    station: 'carpentry',
    description: 'Directional cedar shingle slope blocks for pitched cabin roofs.',
    cost: { lumber: 4, wood: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.CEDAR_ROOF_STAIRS, amount: 6 },
  },
  {
    id: 'carp_slate_roof_stairs',
    name: 'Slanted Slate Roof Stairs (×6)',
    station: 'carpentry',
    description: 'Snow-shedding dark slate roof stairs for masonry homes.',
    cost: { stone: 4, lumber: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.SLATE_ROOF_STAIRS, amount: 6 },
  },
  {
    id: 'carp_shiplap_wall',
    name: 'Weathered Shiplap Siding (×8)',
    station: 'carpentry',
    description: 'Horizontal frontier clapboard wall panels.',
    cost: { lumber: 4, sticks: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.WEATHERED_SHIPLAP, amount: 8 },
  },
  {
    id: 'carp_barn_siding',
    name: 'Red Barn Siding (×8)',
    station: 'carpentry',
    description: 'Iron-oxide painted timber barn planks.',
    cost: { lumber: 4, wood: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.BARN_WOOD_WALL, amount: 8 },
  },
  {
    id: 'carp_bookshelf',
    name: 'Frontier Bookshelf Cabinet (×2)',
    station: 'carpentry',
    description: 'Timber shelving cabinet for homestead interiors.',
    cost: { lumber: 4, sticks: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.BOOKSHELF_CABINET, amount: 2 },
  },
  {
    id: 'carp_store_counter',
    name: 'Trading Post Counter (×4)',
    station: 'carpentry',
    description: 'Finished oak counter slabs for frontier outposts.',
    cost: { lumber: 4, wood: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.STORE_COUNTER, amount: 4 },
  },
  {
    id: 'carp_boarded_window',
    name: 'Boarded Defense Window (×4)',
    station: 'carpentry',
    description: 'Nailed plank barricades over window apertures.',
    cost: { lumber: 3, sticks: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.BOARDED_WINDOW, amount: 4 },
  },
  {
    id: 'carp_wood_trapdoor',
    name: 'Timber Hatch Trapdoor (×4)',
    station: 'carpentry',
    description: 'Enough hatches to frame a full 2×2 cellar entrance.',
    cost: { lumber: 4, iron: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.WOOD_TRAPDOOR_CLOSED, amount: 4 },
  },
  {
    id: 'carp_pine_door_bundle',
    name: 'Double Hinged Pine Door Bundle (×2)',
    station: 'carpentry',
    description: 'Pair of complete 1×1×4 hinged pine doors that swing open with [F].',
    cost: { lumber: 6, iron: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.PINE_DOOR_PANEL, amount: 2 },
  },
  {
    id: 'carp_timber_post',
    name: 'Timber Load Post (×8)',
    station: 'carpentry',
    description: 'Heavy structural upright posts preventing roof collapse.',
    cost: { wood: 4, sticks: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.PINE_TIMBER_POST, amount: 8 },
  },
  {
    id: 'carp_supply_crate',
    name: 'Reinforced Supply Crate (×2)',
    station: 'carpentry',
    description: 'Durable wooden storage crates for base gear.',
    cost: { lumber: 4, iron: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.MILITARY_SUPPLY_CRATE, amount: 2 },
  },
  {
    id: 'carp_stake_bundle',
    name: 'Sharpened Stake Trap Bundle (×4)',
    station: 'carpentry',
    description: 'Defensive wooden punji stakes that shred charging infected.',
    cost: { sticks: 6, wood: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.SPIKE_TRAP, amount: 4 },
  },
  {
    id: 'carp_mine_cribbing',
    name: 'Mine Tunnel Cribbing (×6)',
    station: 'carpentry',
    description: 'Heavy braced timbers built for deep cave shoring.',
    cost: { wood: 4, lumber: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.MINE_CRIBBING_TIMBER, amount: 6 },
  },
  {
    id: 'smith_vault_steel',
    name: 'Vault Steel Plating (×6)',
    station: 'smithing',
    description: 'Armored subterranean bulkhead plating resistant to blasts.',
    cost: { iron: 5, coal: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.VAULT_STEEL_WALL, amount: 6 },
  },
  {
    id: 'smith_vault_trapdoor',
    name: 'Armored 2×2 Vault Hatch (×4)',
    station: 'smithing',
    description: 'Heavy steel hatch set for a full 2×2 underground bunker shaft.',
    cost: { iron: 6, coal: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.VAULT_TRAPDOOR_CLOSED, amount: 4 },
  },
  {
    id: 'smith_blast_door',
    name: 'Vault Blast Door Leaf (×2)',
    station: 'smithing',
    description: 'Symmetrical heavy vault door leaves for bunker corridors.',
    cost: { iron: 8, lead: 2, coal: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED, amount: 2 },
  },
  {
    id: 'smith_metal_ladder',
    name: 'Steel Bunker Ladder (×6)',
    station: 'smithing',
    description: 'Flush wall-mounted steel rungs for vertical vault shafts.',
    cost: { iron: 4, coal: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.METAL_LADDER, amount: 6 },
  },
  {
    id: 'smith_barbed_wire_bulk',
    name: 'Barbed Perimeter Wire Roll (×6)',
    station: 'smithing',
    description: 'Tangled iron coils that bleed and slow raiders & infected.',
    cost: { iron: 4, sticks: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.BARBED_WIRE_TRAP, amount: 6 },
  },
  {
    id: 'smith_cinderblock',
    name: 'Masonry Cinderblocks (×8)',
    station: 'smithing',
    description: 'Fireproof concrete-ash masonry blocks for sturdy walls.',
    cost: { stone: 4, coal: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.CINDERBLOCK_WALL, amount: 8 },
  },
  {
    id: 'smith_cobble_wall',
    name: 'Dressed Cobblestone (×8)',
    station: 'smithing',
    description: 'Heavy fitted foundation stone for hills and retaining aprons.',
    cost: { stone: 6 },
    output: { kind: 'block', blockId: BLOCK_IDS.COBBLESTONE_WALL, amount: 8 },
  },
  {
    id: 'smith_cobble_stairs',
    name: 'Cobblestone Steps (×6)',
    station: 'smithing',
    description: 'Low-lip exterior foundation steps leading cleanly to cabin doors.',
    cost: { stone: 4 },
    output: { kind: 'block', blockId: BLOCK_IDS.COBBLESTONE_STAIRS, amount: 6 },
  },
  {
    id: 'smith_concrete_stairs',
    name: 'Concrete Entry Steps (×6)',
    station: 'smithing',
    description: 'Poured concrete porch stair transitions.',
    cost: { stone: 4, coal: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.CONCRETE_STAIRS, amount: 6 },
  },
  {
    id: 'smith_fluorescent',
    name: 'Bunker Ceiling Light (×2)',
    station: 'smithing',
    description: 'Battery-backed cool fluorescent fixture for underground rooms.',
    cost: { glassPanes: 2, iron: 2, coal: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, amount: 2 },
  },
  {
    id: 'smith_lead_shield',
    name: 'Lead Radiation Block (×4)',
    station: 'smithing',
    description: 'Dense gamma-attenuating shielding for reactor zones.',
    cost: { lead: 6, iron: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.LEAD_SHIELDING_BLOCK, amount: 4 },
  },
  {
    id: 'smith_brick_wall',
    name: 'Kiln-Fired Brick Wall (×8)',
    station: 'smithing',
    description: 'Weathered red brick masonry for town buildings.',
    cost: { stone: 5, coal: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.TOWN_BRICK_WALL, amount: 8 },
  },
  {
    id: 'smith_brick_stairs',
    name: 'Kiln Brick Steps (×6)',
    station: 'smithing',
    description: 'Matching brick porch steps.',
    cost: { stone: 4, coal: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.BRICK_STAIRS, amount: 6 },
  },
  {
    id: 'smith_reinf_concrete',
    name: 'Rebar Concrete Wall (×8)',
    station: 'smithing',
    description: 'Steel-reinforced concrete bunker footings and retaining slabs.',
    cost: { stone: 6, iron: 2 },
    output: { kind: 'block', blockId: BLOCK_IDS.REINFORCED_CONCRETE, amount: 8 },
  },
  {
    id: 'smith_chainlink',
    name: 'Chainlink Perimeter Fence (×6)',
    station: 'smithing',
    description: 'See-through steel fence allowing gunfire while blocking walkers.',
    cost: { iron: 4 },
    output: { kind: 'block', blockId: BLOCK_IDS.CHAINLINK_FENCE, amount: 6 },
  },
  {
    id: 'reload_22lr',
    name: 'Press .22 LR Rimfire (×24)',
    station: 'reloading',
    description: 'Quiet small-game rimfire rounds for Trail Carbine & Kit Revolver.',
    cost: { brass: 1, lead: 2, coal: 1 },
    output: { kind: 'ammo', ammoKey: 'rimfire22', amount: 24 },
  },
  {
    id: 'cook_mushroom_stew',
    name: 'Roasted Cap & Venison Broth',
    station: 'cooking',
    description: 'Hearty cave-forager meal restoring HP, warmth & focus.',
    cost: { mushrooms: 1, rawVenison: 1, wood: 1 },
    output: { kind: 'heal', hp: 46, calories: 580, hydration: 22, warmthC: 1.5 },
  },
  {
    id: 'cook_ki_tablet',
    name: 'Lead-Ash Rad Neutralizer (×2)',
    station: 'cooking',
    description: 'Herbal mineral tablets reducing absorbed radiation dose.',
    cost: { yarrowHerbs: 2, coal: 2, berries: 1 },
    output: { kind: 'medical_item', effectKind: 'ki_tablet', amount: 2 },
  },
  // === MINECRAFT-LIKE TIMBER, SMELTING, UNDERSUIT & TRINKET RECIPES ===
  {
    id: 'hand_logs_to_planks',
    name: 'Split Timber Log → Lumber Planks (×4)',
    station: 'hand',
    description: 'Hew raw tree logs into 4 milled lumber planks for framing, tools, and doors.',
    cost: { wood: 1 },
    output: { kind: 'resource', resource: 'lumber', amount: 4 },
  },
  {
    id: 'hand_planks_to_sticks',
    name: 'Craft Lumber Planks → Sticks (×4)',
    station: 'hand',
    description: 'Whittle 2 lumber planks into 4 sturdy crafting sticks.',
    cost: { lumber: 2 },
    output: { kind: 'resource', resource: 'sticks', amount: 4 },
  },
  {
    id: 'hand_hemp_undersuit',
    name: 'Woven Hemp Field Liner',
    station: 'hand',
    description: 'Hand-woven Tier 0 undersuit worn under coats for light warmth and scratch defense.',
    cost: { hemp: 3, cloth: 2 },
    output: { kind: 'gear', gearId: 'hemp_base_garment' },
  },
  {
    id: 'hand_bone_whistle',
    name: 'Carved Bone Trail Whistle',
    station: 'hand',
    description: 'Functional trinket (-28% wolf/spider aggro range, -10% noise).',
    cost: { bone: 2, thatch: 1 },
    output: { kind: 'gear', gearId: 'bone_whistle' },
  },
  {
    id: 'hand_rabbit_foot',
    name: "Lucky Rabbit's Foot Charm",
    station: 'hand',
    description: 'Functional trinket (+4% speed, +8% stamina regen, +18% rare loot find chance).',
    cost: { hide: 1, cloth: 1, bone: 1 },
    output: { kind: 'gear', gearId: 'rabbit_foot_charm' },
  },
  {
    id: 'campfire_roast_venison',
    name: 'Campfire Roasted Venison',
    station: 'campfire',
    description: 'Grill raw venison over campfire coals into packable Cooked Rations.',
    cost: { rawVenison: 1, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'cooked_meat', amount: 1 },
  },
  {
    id: 'campfire_roast_fowl',
    name: 'Campfire Roasted Fowl',
    station: 'campfire',
    description: 'Roast wild poultry over open flames into packable Cooked Rations.',
    cost: { rawPoultry: 1, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'cooked_meat', amount: 1 },
  },
  {
    id: 'campfire_boil_water',
    name: 'Campfire Boiled Water',
    station: 'campfire',
    description: 'Purify snowmelt over a campfire into a clean water bottle.',
    cost: { wood: 1, berries: 1 },
    output: { kind: 'medical_item', effectKind: 'water_bottle', amount: 1 },
  },
  {
    id: 'campfire_smoked_jerky',
    name: 'Campfire Trail Jerky (×2)',
    station: 'campfire',
    description: 'Smoke-cure venison strips over glowing embers.',
    cost: { rawVenison: 1, sticks: 2 },
    output: { kind: 'medical_item', effectKind: 'cooked_meat', amount: 2 },
  },
  {
    id: 'carp_fleece_undersuit',
    name: 'Backcountry Fleece Base Layer',
    station: 'carpentry',
    description: 'Tailored fleece undersuit (+0.85 warmth, +7% stamina recovery).',
    cost: { cloth: 4, hide: 1, hemp: 2 },
    output: { kind: 'gear', gearId: 'fleece_base_layer' },
  },
  {
    id: 'carp_thermal_longjohns',
    name: 'Merino Thermal Longjohns',
    station: 'carpentry',
    description: 'Alpine wool undersuit (+1.15 warmth, +28% cold resist).',
    cost: { cloth: 5, hide: 2 },
    output: { kind: 'gear', gearId: 'thermal_longjohns' },
  },
  {
    id: 'carp_neoprene_skin',
    name: 'Neoprene Wet-Weather Skinsuit',
    station: 'carpentry',
    description: 'Waterproof thermal undersuit for rain and creek crossings.',
    cost: { cloth: 4, fat: 2, hide: 2 },
    output: { kind: 'gear', gearId: 'neoprene_dive_skin' },
  },
  {
    id: 'carp_elk_talisman',
    name: 'Carved Elk Antler Charm',
    station: 'carpentry',
    description: 'Functional trinket (+2% armor, -18% bleed, -12% noise, calmer predators).',
    cost: { bone: 3, hide: 1, cloth: 1 },
    output: { kind: 'gear', gearId: 'elk_talisman' },
  },
  {
    id: 'carp_miners_charm',
    name: "Silver Miner's Belt Pouch",
    station: 'carpentry',
    description: 'Functional trinket (+2 backpack slots, +15% mining speed, +10% stamina regen).',
    cost: { hide: 2, cloth: 3, silver: 1, iron: 1 },
    output: { kind: 'gear', gearId: 'miners_charm' },
  },
  {
    id: 'smith_smelt_iron_bulk',
    name: 'Smelt Ore → Iron Ingots (×3)',
    station: 'smithing',
    description: 'Refine mined iron ore or scrap blocks over coal into usable forged iron.',
    cost: { stone: 2, coal: 1, iron: 1 },
    output: { kind: 'resource', resource: 'iron', amount: 3 },
  },
  {
    id: 'smith_alloy_brass',
    name: 'Alloy Copper + Tin → Brass (×4)',
    station: 'smithing',
    description: 'Smelt copper and tin with coal to cast brass shell casing stock.',
    cost: { copper: 2, tin: 1, coal: 1 },
    output: { kind: 'resource', resource: 'brass', amount: 4 },
  },
  {
    id: 'smith_sulfur_powder',
    name: 'Enrich Coal Charge (×3)',
    station: 'smithing',
    description: 'Blend native sulfur with coal to stretch high-energy furnace & reloading coal stock.',
    cost: { sulfur: 1, coal: 1 },
    output: { kind: 'resource', resource: 'coal', amount: 3 },
  },
  {
    id: 'smith_kevlar_liner',
    name: 'Aramid Cut-Resistant Liner',
    station: 'smithing',
    description: 'Armored undersuit (+14% armor, -20% bleed) worn beneath outer gear.',
    cost: { cloth: 5, iron: 3, hide: 2 },
    output: { kind: 'gear', gearId: 'kevlar_weave_liner' },
  },
  {
    id: 'smith_hazmat_undersuit_lead',
    name: 'Heavy Lead-Lined Hazmat Suit',
    station: 'smithing',
    description: 'Top-tier 96% rad-shielding undersuit forged with lead lining.',
    cost: { cloth: 5, lead: 7, glassPanes: 2, iron: 3 },
    output: { kind: 'gear', gearId: 'hazmat_undersuit_lead' },
  },
  {
    id: 'smith_nomex_liner',
    name: 'Nomex Fire-Retardant Undersuit',
    station: 'smithing',
    description: 'Heat & ash barrier undersuit (+9% armor, +22% rad, +0.55 warmth).',
    cost: { cloth: 5, coal: 2, iron: 2, copper: 1 },
    output: { kind: 'gear', gearId: 'nomex_flight_liner' },
  },
  {
    id: 'smith_copper_strap',
    name: 'Copper Grounding Bracelet',
    station: 'smithing',
    description: 'Functional trinket (-18% infection, -6% rad, +8% mining swing speed).',
    cost: { copper: 2, cloth: 1 },
    output: { kind: 'gear', gearId: 'copper_ground_strap' },
  },
  {
    id: 'smith_flint_striker',
    name: 'Brass Flint Striker Fob',
    station: 'smithing',
    description: 'Functional trinket (+15% cold resist, +0.25 warmth, +25% hearth warmth bonus).',
    cost: { flint: 2, brass: 1, iron: 1 },
    output: { kind: 'gear', gearId: 'flint_striker_fob' },
  },
  {
    id: 'smith_lead_locket',
    name: 'Lead-Lined Dosimeter Locket',
    station: 'smithing',
    description: 'Functional trinket (-18% rad + live ambient radiation readout without Geiger).',
    cost: { lead: 3, glassPanes: 1, iron: 1 },
    output: { kind: 'gear', gearId: 'lead_locket' },
  },
  {
    id: 'cook_biomesh_liner',
    name: 'Bio-Mesh Compression Liner',
    station: 'cooking',
    description: 'Antimicrobial undersuit (-50% infection, +30% rad, quiet stealth).',
    cost: { cloth: 4, hemp: 3, yarrowHerbs: 2, copper: 1 },
    output: { kind: 'gear', gearId: 'biomesh_liner' },
  },
  {
    id: 'cook_rad_scrubs',
    name: 'Lead-Apron Clinical Scrubs',
    station: 'cooking',
    description: 'Sterile clinical undersuit (-55% rad, -32% infection, +10% heal bonus).',
    cost: { cloth: 4, lead: 2, yarrowHerbs: 2 },
    output: { kind: 'gear', gearId: 'rad_scrub_suit' },
  },
  {
    id: 'smith_tin_siding_sheet',
    name: 'Corrugated Tin Sheet (×4)',
    station: 'smithing',
    description: 'Hammered galvanized sheet metal for barns, roofs, and rain runoff.',
    cost: { iron: 2, tin: 1 },
    output: { kind: 'block', blockId: BLOCK_IDS.CORRUGATED_TIN_SHEET, amount: 4 },
  },
  {
    id: 'carp_wood_floor_planks',
    name: 'Milled Pine Floor Planks (×8)',
    station: 'carpentry',
    description: 'Convert lumber planks into 8 placeable floor deck blocks.',
    cost: { lumber: 4 },
    output: { kind: 'block', blockId: BLOCK_IDS.PINE_FLOOR_PLANK, amount: 8 },
  },
  // ── Cookware & DayZ Food/Medical ──
  {
    id: 'hand_tin_can_pot',
    name: 'Salvaged Tin-Can Boiler',
    station: 'hand',
    description: 'Bend scrap iron & wire into a compact fire-safe water boiler.',
    cost: { iron: 1, sticks: 1 },
    output: { kind: 'cookware', cookwareId: 'tin_can_pot' },
  },
  {
    id: 'smith_cooking_pot',
    name: 'Enamel Camping Cooking Pot',
    station: 'smithing',
    description: 'Boils murky water safe and holds 4 food slots with slow burn grace.',
    cost: { iron: 3, tin: 1 },
    output: { kind: 'cookware', cookwareId: 'cooking_pot' },
  },
  {
    id: 'smith_frying_pan',
    name: 'Cast-Iron Frying Pan',
    station: 'smithing',
    description: 'Fast-searing skillet — pairs with animal fat for crispy high-calorie steaks.',
    cost: { iron: 4, coal: 1 },
    output: { kind: 'cookware', cookwareId: 'frying_pan' },
  },
  {
    id: 'smith_canteen',
    name: 'Insulated Frontier Canteen',
    station: 'smithing',
    description: 'Refillable steel field canteen for creek water & hot tea.',
    cost: { iron: 2, cloth: 1 },
    output: { kind: 'cookware', cookwareId: 'canteen' },
  },
  {
    id: 'camp_herbal_tea',
    name: 'Pine-Needle & Yarrow Tea',
    station: 'campfire',
    description: 'Restores warmth & hydration, calms mild nausea, grants stamina boost.',
    cost: { yarrowHerbs: 1, berries: 1, sticks: 1 },
    output: { kind: 'medical_item', effectKind: 'herbal_tea', amount: 1 },
  },
  {
    id: 'camp_charcoal_tabs',
    name: 'Activated Charcoal Tablets (×2)',
    station: 'campfire',
    description: 'Purifies food poisoning & parasite nausea from raw meat or bad water.',
    cost: { coal: 1, wood: 1 },
    output: { kind: 'medical_item', effectKind: 'charcoal', amount: 2 },
  },
  {
    id: 'cook_electrolytes',
    name: 'Berry Electrolyte Salts (×2)',
    station: 'cooking',
    description: 'Rapidly restores hydration and stamina after fever or heavy travel.',
    cost: { berries: 2, yarrowHerbs: 1, bone: 1 },
    output: { kind: 'medical_item', effectKind: 'electrolytes', amount: 2 },
  },
  {
    id: 'cook_antiseptic',
    name: 'Herbal Antiseptic Rinse',
    station: 'cooking',
    description: 'Sterilizes infected bites and lacerations before applying gauze.',
    cost: { yarrowHerbs: 2, hemp: 1, coal: 1 },
    output: { kind: 'medical_item', effectKind: 'antiseptic', amount: 1 },
  },
  // ── Weapon Attachments (Craftable Frontier & Reloading Bench Mods) ──
  {
    id: 'hand_camo_wrap',
    name: 'Sagebrush Camo Wrap',
    station: 'hand',
    description: 'Matte rifle/bow wrap cutting weapon sway by 10% and recoil slip.',
    cost: { cloth: 2, thatch: 2, hemp: 1 },
    output: { kind: 'attachment', attachmentId: 'stk_camo_wrap' },
  },
  {
    id: 'carp_two_point_sling',
    name: 'Two-Point Canvas Sling',
    station: 'carpentry',
    description: 'Calms breathing sway and speeds reload recovery on long guns.',
    cost: { cloth: 3, hide: 1, iron: 1 },
    output: { kind: 'attachment', attachmentId: 'und_sling' },
  },
  {
    id: 'carp_cheek_riser',
    name: 'Leather Cheek Riser',
    station: 'carpentry',
    description: 'Proper cheek weld cuts scoped sway by 18% and speeds ADS.',
    cost: { hide: 2, cloth: 1, lumber: 1 },
    output: { kind: 'attachment', attachmentId: 'stk_cheek_riser' },
  },
  {
    id: 'carp_saddle_quiver',
    name: 'Bow Saddle Quiver',
    station: 'carpentry',
    description: 'Holds broadheads on the riser for 32% faster arrow nocking.',
    cost: { hide: 2, seasonedWood: 1, thatch: 2 },
    output: { kind: 'attachment', attachmentId: 'mag_saddle_quiver' },
  },
  {
    id: 'reload_oil_can_supp',
    name: 'Improvised Oil-Can Suppressor',
    station: 'reloading',
    description: 'Threaded salvage filter cutting shot noise by 18 dB (wears down per shot).',
    cost: { iron: 3, cloth: 2, lead: 1 },
    output: { kind: 'attachment', attachmentId: 'muz_oil_can_supp' },
  },
  {
    id: 'reload_compensator',
    name: 'Tactical Muzzle Compensator',
    station: 'reloading',
    description: 'Ported steel compensator cutting recoil climb by 22%.',
    cost: { iron: 3, brass: 1 },
    output: { kind: 'attachment', attachmentId: 'muz_comp' },
  },
  {
    id: 'reload_shotgun_choke',
    name: 'Full Hunting Choke Tube',
    station: 'reloading',
    description: 'Tightens 12ga buckshot pattern by 35% for longer hunting range.',
    cost: { iron: 2, brass: 2 },
    output: { kind: 'attachment', attachmentId: 'muz_choke' },
  },
  {
    id: 'reload_bow_stabilizer',
    name: 'Carbon Bow Stabilizer',
    station: 'reloading',
    description: 'Slashes bow draw sway by 42% and boosts arrow velocity +12%.',
    cost: { iron: 2, lead: 1, cloth: 1 },
    output: { kind: 'attachment', attachmentId: 'und_bow_stab' },
  },
];

export function isStationUnlocked(
  required: WorkstationKind,
  activeStation: WorkstationKind,
): boolean {
  if (required === 'hand') return true;
  if (required === activeStation) return true;
  // Wood-fired stove & full Cooking & Herbal Bench include every Campfire Hearth recipe
  if (required === 'campfire' && (activeStation === 'cooking' || activeStation === 'stove')) return true;
  if (required === 'stove' && activeStation === 'cooking') return true;
  return false;
}

/**
 * Maps voxel block items in inventory slots to crafting resource equivalents (Minecraft-style!):
 * mining real logs, stone, granite, ores, sand, etc. gives the real block AND feeds crafting directly.
 */
export function blockIdToResourceKey(blockId: number | undefined): ResourceKey | null {
  if (!blockId) return null;
  if (
    (blockId >= BLOCK_IDS.LODGEPOLE_LOG && blockId <= BLOCK_IDS.PLAINS_COTTONWOOD_LOG) ||
    blockId === BLOCK_IDS.SILVER_BIRCH_LOG ||
    blockId === BLOCK_IDS.RED_CEDAR_LOG ||
    (blockId >= BLOCK_IDS.LODGEPOLE_LOG_SLAB && blockId <= BLOCK_IDS.ENGELMANN_SPRUCE_LOG_SLAB)
  ) {
    return 'wood';
  }
  if (
    blockId === BLOCK_IDS.PINE_LUMBER_WALL ||
    blockId === BLOCK_IDS.PINE_FLOOR_PLANK ||
    blockId === BLOCK_IDS.WEATHERED_SHIPLAP ||
    blockId === BLOCK_IDS.BARN_WOOD_WALL ||
    (blockId >= BLOCK_IDS.HOUSE_SIDING_SAGE && blockId <= BLOCK_IDS.HOUSE_SIDING_CHARCOAL)
  ) {
    return 'lumber';
  }
  if (
    (blockId >= BLOCK_IDS.WIND_RIVER_GRANITE && blockId <= BLOCK_IDS.POWDER_RIVER_SCORIA) ||
    blockId === BLOCK_IDS.COBBLESTONE_WALL ||
    blockId === BLOCK_IDS.MOSSY_COBBLESTONE ||
    blockId === BLOCK_IDS.CAVE_STONE ||
    blockId === BLOCK_IDS.MOSSY_CAVE_STONE ||
    blockId === BLOCK_IDS.WET_LIMESTONE ||
    blockId === BLOCK_IDS.GROUND_ROCK_NODE
  ) {
    return 'stone';
  }
  if (blockId === BLOCK_IDS.HEMATITE_IRON_ORE || blockId === BLOCK_IDS.MAGNETITE_IRON_ORE) return 'iron';
  if (blockId === BLOCK_IDS.CHALCOPYRITE_COPPER_ORE || blockId === BLOCK_IDS.MALACHITE_COPPER_ORE) return 'copper';
  if (blockId === BLOCK_IDS.CASSITERITE_TIN_ORE) return 'tin';
  if (blockId === BLOCK_IDS.BITUMINOUS_COAL_SEAM) return 'coal';
  if (blockId === BLOCK_IDS.NATIVE_SULFUR_VENT) return 'sulfur';
  if (blockId === BLOCK_IDS.GALENA_LEAD_ORE) return 'lead';
  if (blockId === BLOCK_IDS.NATIVE_SILVER_VEIN) return 'silver';
  if (blockId === BLOCK_IDS.NATIVE_GOLD_QUARTZ) return 'gold';
  if (blockId === BLOCK_IDS.ROLL_FRONT_URANIUM_ORE) return 'uranium';
  if (blockId === BLOCK_IDS.FALLEN_BRANCH_NODE || blockId === BLOCK_IDS.TREE_SIDE_BRANCH) return 'sticks';
  if (blockId >= BLOCK_IDS.GLASS_CLEAR && blockId <= BLOCK_IDS.GLASS_SMOKED) return 'glassPanes';
  return null;
}

export interface CraftSlotLike {
  category: string;
  quantity: number;
  resourceKey?: string;
  blockId?: number;
}

export function countMaterialAvailable(
  pouch: ResourcePouch,
  key: ResourceKey,
  invSlots?: Array<CraftSlotLike | null>,
): number {
  let total = pouch[key] ?? 0;
  if (invSlots) {
    for (const s of invSlots) {
      if (!s || s.quantity <= 0) continue;
      if (s.category === 'material' && s.resourceKey === key) {
        total += s.quantity;
      } else if (s.category === 'block' && blockIdToResourceKey(s.blockId) === key) {
        total += s.quantity;
      }
    }
  }
  return total;
}

export function canAffordRecipe(
  pouch: ResourcePouch,
  recipe: CraftingRecipe,
  invSlots?: Array<CraftSlotLike | null>,
): boolean {
  for (const [k, qty] of Object.entries(recipe.cost)) {
    if (countMaterialAvailable(pouch, k as ResourceKey, invSlots) < (qty ?? 0)) return false;
  }
  return true;
}

export function deductRecipeCost(
  pouch: ResourcePouch,
  recipe: CraftingRecipe,
  invSlots?: Array<CraftSlotLike | null>,
): boolean {
  if (!canAffordRecipe(pouch, recipe, invSlots)) return false;
  for (const [k, rawQty] of Object.entries(recipe.cost)) {
    const key = k as ResourceKey;
    let remaining = rawQty ?? 0;
    if (remaining <= 0) continue;
    // Draw from pouch first
    const fromPouch = Math.min(pouch[key] ?? 0, remaining);
    if (fromPouch > 0) {
      pouch[key] = (pouch[key] ?? 0) - fromPouch;
      remaining -= fromPouch;
    }
    // Then draw from matching material or raw block slots in inventory
    if (remaining > 0 && invSlots) {
      for (let i = 0; i < invSlots.length && remaining > 0; i++) {
        const s = invSlots[i];
        if (!s || s.quantity <= 0) continue;
        const matches =
          (s.category === 'material' && s.resourceKey === key) ||
          (s.category === 'block' && blockIdToResourceKey(s.blockId) === key);
        if (!matches) continue;
        const take = Math.min(s.quantity, remaining);
        s.quantity -= take;
        remaining -= take;
        if (s.quantity <= 0) invSlots[i] = null;
      }
    }
  }
  return true;
}
