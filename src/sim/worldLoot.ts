/**
 * Ground Firearms, EFT Container & Corpse Loot Grids (All 13 Hero Weapons)
 *
 * - Supports all 13 flagship Wyoming firearms + compound bow from the 2,000-item Master Catalog.
 * - Generates Unturned/EFT grid loot arrays for every container tier (crash luggage, house dresser,
 *   gun shop rack, vault locker, ambulance cabinet, weed farm stash, campsite pack) AND fallen corpses
 *   (zombies, uranium ghouls, raiders, deer, elk, cows, wolves, spiders).
 */

import { BLOCK_IDS, MeleeWeaponId } from './catalog';
import { InfectedArchetypeId, ZOMBIE_OUTFITS, ZombieOutfitId } from './infected';
import {
  addItemToGrid,
  createEmptyGrid,
  InventorySlotItem,
  makeAmmoInventoryItem,
  makeAttachmentInventoryItem,
  makeBlockInventoryItem,
  makeCookwareInventoryItem,
  makeEquipableInventoryItem,
  makeFoodInventoryItem,
  makeGearInventoryItem,
  makeMaterialInventoryItem,
  makeMedicalInventoryItem,
  makeMeleeInventoryItem,
  makeQuestInventoryItem,
  makeWeaponInventoryItem,
  mapExpansionItemFields,
} from './inventory';
import { rollLootAttachmentId, type WeaponAttachmentLoadout } from './attachments';
import type { CookwareId, FoodDoneness } from './cooking';
import type { LootDifficultyMode } from './uiTypes';
import {
  computeDismantleYield,
  EXPANSION_ITEM_REGISTRY,
  ExpansionBiomeId,
  rollExpansionBiomeLoot,
} from './ironAshfallRegistry';

export type WorldLootKind =
  | 'gun'
  | 'ammo'
  | 'medkit'
  | 'bandage'
  | 'ration'
  | 'scrap'
  | 'attachment'
  | 'cookware'
  | 'melee'
  | 'gear'
  | 'light'
  | 'drink'
  | 'meat'
  | 'tool'
  | 'material'
  | 'block';

export interface WorldLootItem {
  id: number;
  kind: WorldLootKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
  blockId?: number;
  quantity?: number;
  vy?: number;
  vx?: number;
  vz?: number;
  groundY?: number;
  weaponCode?: string;
  attachments?: WeaponAttachmentLoadout;
  attachmentId?: string;
  cookwareId?: CookwareId;
  foodItemKey?: string;
  foodDoneness?: FoodDoneness;
  meleeId?: MeleeWeaponId;
  gearId?: string;
  ammoKey?: string;
  subKind?: string;
  colorHex?: string;
  ammoInMag?: number;
  reserveAmmo?: number;
  ammoAmount?: number;
  expansionItemId?: string;
  expansionQty?: number;
  pickedUp: boolean;
  /** True only for ground loot spilled from an expired dead NPC/raider/infected corpse. */
  fromNpcDeath?: boolean;
  /** Sim-time expiry timestamp in seconds; only evaluated when fromNpcDeath === true. */
  npcDropExpiresAtSec?: number;
}

export const NPC_DEATH_GROUND_LOOT_TTL_SEC = 180;

export function getLootDifficultyChanceMult(lootDifficulty: LootDifficultyMode = 'balanced'): number {
  if (lootDifficulty === 'hardcore') return 0.52;
  if (lootDifficulty === 'scarce') return 0.72;
  if (lootDifficulty === 'plentiful') return 1.48;
  return 1.0;
}

export function getLootDifficultyQtyMult(lootDifficulty: LootDifficultyMode = 'balanced'): number {
  if (lootDifficulty === 'hardcore') return 0.65;
  if (lootDifficulty === 'scarce') return 0.85;
  if (lootDifficulty === 'plentiful') return 1.45;
  return 1.0;
}

let nextLootId = 1;

export function createWorldLootItem(params: Omit<WorldLootItem, 'id' | 'pickedUp'>): WorldLootItem {
  return {
    id: nextLootId++,
    pickedUp: false,
    ...params,
  };
}

/** Converts an unlooted InventorySlotItem from an expiring corpse into a scattered ground loot drop. */
export function inventorySlotToCorpseGroundLoot(
  slot: InventorySlotItem,
  cx: number,
  cy: number,
  cz: number,
  idx: number,
  simTimeSec: number,
  groundY?: number,
  ttlSec = NPC_DEATH_GROUND_LOOT_TTL_SEC,
): WorldLootItem {
  const angle = idx * 2.3999632 + 0.45;
  const dist = 0.28 + (idx % 4) * 0.22;
  const sx = cx + Math.cos(angle) * dist;
  const sz = cz + Math.sin(angle) * dist;
  const sy = (groundY !== undefined && Number.isFinite(groundY) ? groundY : cy) + 0.14;
  let kind: WorldLootKind = 'scrap';
  const eff = slot.effectKind ?? '';
  const code = slot.code ?? '';
  if (slot.category === 'weapon') kind = 'gun';
  else if (slot.category === 'ammo') kind = 'ammo';
  else if (slot.category === 'medical') kind = eff === 'suture_kit' || eff === 'stim_injector' || code.includes('medkit') ? 'medkit' : 'bandage';
  else if (slot.category === 'food') {
    kind =
      eff === 'water_bottle' || eff === 'murky_water' || eff === 'herbal_tea' || eff === 'electrolytes'
        ? 'drink'
        : eff === 'cooked_meat' || eff === 'roast_elk_steak' || eff === 'bear_medallion' || eff === 'smoked_rabbit' || eff === 'raw_venison' || eff === 'raw_poultry'
          ? 'meat'
          : 'ration';
  } else if (slot.category === 'attachment') kind = 'attachment';
  else if (slot.category === 'cookware') kind = 'cookware';
  else if (slot.category === 'melee') kind = 'melee';
  else if (slot.category === 'equipable' || slot.gearId) kind = slot.equipKind === 'light' ? 'light' : 'gear';
  else if (slot.category === 'material') kind = 'material';
  else if (slot.category === 'block') kind = 'block';
  return createWorldLootItem({
    kind,
    x: sx,
    y: sy,
    z: sz,
    yaw: ((idx * 1.17) % (Math.PI * 2)),
    label: slot.name,
    quantity: Math.max(1, slot.quantity ?? 1),
    groundY: groundY !== undefined && Number.isFinite(groundY) ? groundY : cy,
    blockId: slot.blockId,
    weaponCode: slot.weaponCode,
    attachmentId: slot.attachmentId,
    cookwareId: slot.cookwareId,
    foodItemKey: slot.foodItemKey,
    foodDoneness: slot.foodDoneness,
    meleeId: slot.meleeId,
    gearId: slot.gearId,
    ammoKey: slot.ammoKey,
    ammoAmount: slot.category === 'ammo' ? Math.max(1, slot.quantity ?? 1) : undefined,
    expansionItemId: slot.expansionItemId,
    fromNpcDeath: true,
    npcDropExpiresAtSec: simTimeSec + Math.max(1, ttlSec),
  });
}

/** Spills every unlooted slot from a disappearing corpse loot grid onto the ground with a scoped despawn timer. */
export function spillCorpseLootToGround(
  slots: ReadonlyArray<InventorySlotItem | null> | undefined,
  cx: number,
  cy: number,
  cz: number,
  simTimeSec: number,
  sampleGroundY?: (x: number, z: number) => number,
  ttlSec = NPC_DEATH_GROUND_LOOT_TTL_SEC,
): WorldLootItem[] {
  if (!slots || slots.length === 0) return [];
  const drops: WorldLootItem[] = [];
  let idx = 0;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (!slot || (slot.quantity !== undefined && slot.quantity <= 0)) continue;
    const angle = idx * 2.3999632 + 0.45;
    const dist = 0.28 + (idx % 4) * 0.22;
    const gY = sampleGroundY ? sampleGroundY(cx + Math.cos(angle) * dist, cz + Math.sin(angle) * dist) : cy;
    drops.push(inventorySlotToCorpseGroundLoot(slot, cx, cy, cz, idx, simTimeSec, gY, ttlSec));
    idx++;
  }
  return drops;
}

/** Removes ONLY expired ground loot spawned from NPC/raider/infected deaths; regular world loot is preserved. */
export function pruneExpiredNpcDeathLoot(items: WorldLootItem[], simTimeSec: number): number {
  let removed = 0;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (
      item.fromNpcDeath === true &&
      item.npcDropExpiresAtSec !== undefined &&
      simTimeSec >= item.npcDropExpiresAtSec
    ) {
      items.splice(i, 1);
      removed++;
    }
  }
  return removed;
}

export const HERO_WEAPON_CODES: readonly string[] = [
  'wpn_ranch_3006_bolt',
  'wpn_300blk_suppressed',
  'wpn_12ga_pump',
  'wpn_3030_lever',
  'wpn_357_revolver',
  'wpn_ar15_556',
  'wpn_9mm_pistol',
  'wpn_mp5_smg',
  'wpn_dbl_12ga',
  'wpn_22lr_trail',
  'wpn_trench_1897',
  'wpn_akm_762',
  'wpn_hunting_bow',
  'wpn_slingshot',
];

export const LOOTABLE_FIREARM_CODES: readonly string[] = [
  ...HERO_WEAPON_CODES,
  'wpn_ridgeback_700_270_std',
  'wpn_creekline_243_bolt_std',
  'wpn_apex_t3_308_bolt_std',
  'wpn_summit_mk5_300_mag_std',
  'wpn_timber_110_6_5mm_std',
  'wpn_ironwood_45_70_lever_std',
  'wpn_ranch_boss_44_mag_std',
  'wpn_drifter_1873_357_std',
  'wpn_fieldmaster_12ga_pump_std',
  'wpn_upland_20ga_pump_std',
  'wpn_stage_coach_12ga_sxs_std',
  'wpn_timberline_22_lr_ranch_std',
  'wpn_ranch_carbine_223_std',
  'wpn_scout_m14_308_std',
  'wpn_marshal_12ga_riot_std',
  'wpn_deputy_p17_9mm_std',
  'wpn_sheriff_p22_40_cal_std',
  'wpn_trailhawk_44_mag_std',
  'wpn_frontier_wheelgun_45_std',
  'wpn_trail_kit_22_revolver_std',
  'wpn_guard_dmr_7_62_std',
  'wpn_guard_sidearm_9mm_std',
  'wpn_m24_sniper_308',
  'wpn_barrett_50_amr',
  'wpn_svd_dragunov_762',
  'wpn_mk14_ebr_762',
  'wpn_scar_h_308',
  'wpn_aug_a3_556',
  'wpn_famas_f1_556',
  'wpn_galil_ace_762',
  'wpn_sks_classic_762',
  'wpn_p90_pdw_57',
  'wpn_vector_45_smg',
  'wpn_ump45_smg',
  'wpn_uzi_micro_9mm',
  'wpn_saiga_12ga_auto',
  'wpn_benelli_m4_12ga',
  'wpn_ksg_12ga_bullpup',
  'wpn_1911_45_acp',
  'wpn_deagle_50_ae',
  'wpn_mac10_9mm_machine',
  'wpn_crossbow_tactical',
];

export const FIREARM_DISPLAY_LABELS: Record<string, string> = {
  wpn_ranch_3006_bolt: 'Basin .30-06 Bolt Rifle',
  wpn_300blk_suppressed: '.300 BLK Carbine',
  wpn_12ga_pump: 'Ranchhand 12ga Pump Shotgun',
  wpn_3030_lever: 'Saddleline .30-30 Lever Carbine',
  wpn_357_revolver: 'Trailwatch .357 Revolver',
  wpn_ar15_556: 'Guardline 5.56mm Carbine',
  wpn_9mm_pistol: 'Marshal 9mm Service Pistol',
  wpn_mp5_smg: 'Bunker 9mm Submachine Gun',
  wpn_dbl_12ga: 'Coach 12ga Double-Barrel',
  wpn_22lr_trail: '.22 LR Trail Carbine',
  wpn_trench_1897: 'Ironline Trench 12ga',
  wpn_akm_762: 'Redrock 7.62×39mm Rifle',
  wpn_hunting_bow: 'Compound Hunting Bow',
  wpn_slingshot: 'Frontier Pocket Slingshot',
  wpn_ridgeback_700_270_std: 'Ridgeback .270 Bolt',
  wpn_creekline_243_bolt_std: 'Creekline .243 Bolt Rifle',
  wpn_apex_t3_308_bolt_std: 'Apex T3 .308 Bolt Rifle',
  wpn_summit_mk5_300_mag_std: 'Summit Mk5 .300 Mag Rifle',
  wpn_timber_110_6_5mm_std: 'Timber 110 6.5mm Bolt',
  wpn_ironwood_45_70_lever_std: 'Ironwood .45-70 Lever Rifle',
  wpn_ranch_boss_44_mag_std: 'Ranch Boss .44 Mag Lever',
  wpn_drifter_1873_357_std: 'Drifter .357 Lever',
  wpn_fieldmaster_12ga_pump_std: 'Fieldmaster 12ga Pump',
  wpn_upland_20ga_pump_std: 'Upland 20ga Pump Shotgun',
  wpn_stage_coach_12ga_sxs_std: 'Stage Coach 12ga SxS',
  wpn_timberline_22_lr_ranch_std: 'Timberline .22 LR Ranch',
  wpn_ranch_carbine_223_std: 'Ranch Carbine .223',
  wpn_scout_m14_308_std: 'Scout .308 Battle Rifle',
  wpn_marshal_12ga_riot_std: 'Marshal 12ga Riot Shotgun',
  wpn_deputy_p17_9mm_std: 'Deputy P17 9mm Pistol',
  wpn_sheriff_p22_40_cal_std: 'Sheriff P22 .40 Pistol',
  wpn_trailhawk_44_mag_std: 'Trailhawk .44 Mag Revolver',
  wpn_frontier_wheelgun_45_std: 'Frontier .45 Revolver',
  wpn_trail_kit_22_revolver_std: 'Trail Kit .22 Revolver',
  wpn_guard_dmr_7_62_std: 'Guard DMR 7.62×51 Rifle',
  wpn_guard_sidearm_9mm_std: 'Guard Sidearm 9mm',
  wpn_m24_sniper_308: 'Longshot 7.62mm Bolt Sniper',
  wpn_barrett_50_amr: 'Anvil .50 Anti-Materiel Rifle',
  wpn_svd_dragunov_762: 'Steppe 7.62×54R Marksman Rifle',
  wpn_mk14_ebr_762: 'Chassis 7.62mm Battle Rifle',
  wpn_scar_h_308: 'Modular .308 Battle Rifle',
  wpn_aug_a3_556: 'Alpine 5.56mm Bullpup',
  wpn_famas_f1_556: 'Burst 5.56mm Bullpup',
  wpn_galil_ace_762: 'Frontier 7.62×39mm Carbine',
  wpn_sks_classic_762: 'Surplus 7.62×39mm Carbine',
  wpn_p90_pdw_57: 'Top-Fed 5.7mm Personal Defense',
  wpn_vector_45_smg: 'Recoil-Drop .45 ACP SMG',
  wpn_ump45_smg: 'Heavy .45 ACP Tactical SMG',
  wpn_uzi_micro_9mm: 'Compact 9mm Micro SMG',
  wpn_saiga_12ga_auto: 'Box-Fed 12ga Auto Shotgun',
  wpn_benelli_m4_12ga: 'Tactical Semi-Auto 12ga',
  wpn_ksg_12ga_bullpup: 'Twin-Tube 12ga Bullpup',
  wpn_1911_45_acp: 'Classic .45 ACP Service Pistol',
  wpn_deagle_50_ae: 'Magnum .50 AE Heavy Pistol',
  wpn_mac10_9mm_machine: 'Boxy 9mm Machine Pistol',
  wpn_crossbow_tactical: 'Compound Tactical Crossbow',
  wpn_pipe_shotgun: 'Scrap 12ga Pipe Shotgun',
  wpn_pipe_smg: 'Scrap 9mm Pipe SMG',
  wpn_pipe_pistol: 'Scrap 9mm Pipe Pistol',
  wpn_pipe_revolver: 'Scrap .357 Pipe Revolver',
  wpn_pipe_rifle: 'Scrap .308 Bolt Pipe Rifle',
  wpn_pipe_auto_carbine: 'Scrap 5.56 Auto Pipe Carbine',
  wpn_black_powder_musket: 'Black-Powder .50 Musket',
  wpn_22lr_plinking_pistol: '.22 LR Plinking Pistol',
  wpn_semi_field_shotgun: 'Semi-Auto Field 12ga',
  wpn_bolt_308_rifle: 'Bolt-Action .308 Rifle',
  wpn_dmr_marksman_rifle: 'DMR 7.62mm Marksman Rifle',
  wpn_vault_carbine: 'Vault 5.56mm Carbine',
  wpn_vault_pdw: 'Vault 5.7mm PDW',
  wpn_slingshot_pro: 'Pro Hunter Slingshot',
};

export const FIREARM_HOTBAR_LABELS: Record<string, string> = {
  wpn_ranch_3006_bolt: '.30-06 Bolt',
  wpn_300blk_suppressed: '.300 BLK',
  wpn_12ga_pump: '12ga Pump',
  wpn_3030_lever: '.30-30 Lever',
  wpn_357_revolver: '.357 Rev',
  wpn_ar15_556: '5.56 Guard',
  wpn_9mm_pistol: '9mm Pistol',
  wpn_mp5_smg: '9mm SMG',
  wpn_dbl_12ga: 'Coach 12ga',
  wpn_22lr_trail: '.22 Trail',
  wpn_trench_1897: 'Trench 12ga',
  wpn_akm_762: '7.62 Rifle',
  wpn_hunting_bow: 'Hunting Bow',
  wpn_slingshot: 'Slingshot',
  wpn_ridgeback_700_270_std: '.270 Bolt',
  wpn_creekline_243_bolt_std: '.243 Bolt',
  wpn_apex_t3_308_bolt_std: '.308 Apex',
  wpn_summit_mk5_300_mag_std: '.300 Mag',
  wpn_timber_110_6_5mm_std: '6.5mm Bolt',
  wpn_ironwood_45_70_lever_std: '.45-70 Lev',
  wpn_ranch_boss_44_mag_std: '.44 Lever',
  wpn_drifter_1873_357_std: '.357 Lever',
  wpn_fieldmaster_12ga_pump_std: '12ga Field',
  wpn_upland_20ga_pump_std: '20ga Pump',
  wpn_stage_coach_12ga_sxs_std: '12ga SxS',
  wpn_timberline_22_lr_ranch_std: '.22 Ranch',
  wpn_ranch_carbine_223_std: '.223 Carb',
  wpn_scout_m14_308_std: '.308 Battle',
  wpn_marshal_12ga_riot_std: '12ga Riot',
  wpn_deputy_p17_9mm_std: 'P17 9mm',
  wpn_sheriff_p22_40_cal_std: 'P22 .40',
  wpn_trailhawk_44_mag_std: '.44 Rev',
  wpn_frontier_wheelgun_45_std: '.45 Rev',
  wpn_trail_kit_22_revolver_std: '.22 Rev',
  wpn_guard_dmr_7_62_std: 'DMR 7.62',
  wpn_guard_sidearm_9mm_std: 'Guard 9mm',
  wpn_m24_sniper_308: '7.62 Sniper',
  wpn_barrett_50_amr: '.50 AMR',
  wpn_svd_dragunov_762: '7.62 DMR',
  wpn_mk14_ebr_762: '7.62 EBR',
  wpn_scar_h_308: '.308 Heavy',
  wpn_aug_a3_556: '5.56 Bullpup',
  wpn_famas_f1_556: '5.56 Burst',
  wpn_galil_ace_762: '7.62 Carbine',
  wpn_sks_classic_762: '7.62 Surplus',
  wpn_p90_pdw_57: '5.7 PDW',
  wpn_vector_45_smg: '.45 SMG',
  wpn_ump45_smg: '.45 Tact',
  wpn_uzi_micro_9mm: '9mm Micro',
  wpn_saiga_12ga_auto: '12ga Box',
  wpn_benelli_m4_12ga: '12ga Tact',
  wpn_ksg_12ga_bullpup: '12ga Twin',
  wpn_1911_45_acp: '.45 Pistol',
  wpn_deagle_50_ae: '.50 Pistol',
  wpn_mac10_9mm_machine: '9mm Auto',
  wpn_crossbow_tactical: 'Crossbow',
  wpn_pipe_shotgun: 'Pipe 12ga',
  wpn_pipe_smg: 'Pipe SMG',
  wpn_pipe_pistol: 'Pipe 9mm',
  wpn_pipe_revolver: 'Pipe .357',
  wpn_pipe_rifle: 'Pipe .308',
  wpn_pipe_auto_carbine: 'Pipe 5.56',
  wpn_black_powder_musket: 'Musket',
  wpn_22lr_plinking_pistol: '.22 Pistol',
  wpn_semi_field_shotgun: 'Field 12ga',
  wpn_bolt_308_rifle: 'Bolt .308',
  wpn_dmr_marksman_rifle: 'DMR .308',
  wpn_vault_carbine: 'Vault 5.56',
  wpn_vault_pdw: 'Vault PDW',
  wpn_slingshot_pro: 'Pro Sling',
};

function seededRand(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type ContainerLootTier =
  | 'crash_luggage'
  | 'house_dresser'
  | 'kitchen_fridge'
  | 'shed_toolbox'
  | 'campsite_pack'
  | 'gun_shop'
  | 'grocery_shelf'
  | 'ambulance_med'
  | 'weed_stash'
  | 'silo_crate'
  | 'vault_locker'
  | 'raider_cache'
  | 'car_pickup'
  | 'car_sedan'
  | 'car_ambulance'
  | 'rad_barrel'
  | 'airdrop_supply'
  | 'distress_beacon'
  | 'road_skeleton';

export function generateContainerLootGrid(
  tier: ContainerLootTier,
  seed: number,
  slotsCount = 12,
  lootLuckBonus = 0,
  lootDifficulty: LootDifficultyMode = 'balanced',
): Array<InventorySlotItem | null> {
  const rng = seededRand(seed);
  const grid = createEmptyGrid(slotsCount);

  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
  const luck = Math.max(0, Math.min(0.45, lootLuckBonus));
  const diffChance = getLootDifficultyChanceMult(lootDifficulty);
  const diffQty = getLootDifficultyQtyMult(lootDifficulty);
  const roll = (baseChance: number, rare = false) =>
    rng() < Math.min(0.96, baseChance * diffChance * (rare ? 1 + luck : 1 + luck * 0.35));
  const scaledQty = (base: number) => Math.max(1, Math.round(base * diffQty));

  if (tier === 'rad_barrel') {
    if (roll(0.32)) addItemToGrid(grid, makeMaterialInventoryItem('lead', 'Shielding Lead Scrap', 1 + (rng() < 0.3 ? 1 : 0), '#5c6670', 'LED'));
    if (roll(0.28)) addItemToGrid(grid, makeMaterialInventoryItem('uranium', 'Raw Uranium Ore', 1, '#6eb85f', 'URN'));
    if (roll(0.2)) addItemToGrid(grid, makeMedicalInventoryItem('ki_tablet', 1));
    if (roll(0.14, true)) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.65 ? 'rad_scrub_suit' : 'hazmat_undersuit'));
    if (roll(0.1, true)) addItemToGrid(grid, makeGearInventoryItem('lead_locket'));
    return grid;
  }

  if (tier === 'crash_luggage') {
    // Lean scarce crash luggage: modest starter essentials, NO easy firearms/packs (slingshot spawns deterministically in one crash crate!)
    if (roll(0.18)) {
      addItemToGrid(grid, makeGearInventoryItem('field_wristwatch'));
    }
    if (roll(0.18)) {
      addItemToGrid(
        grid,
        makeEquipableInventoryItem(
          'light',
          rng() < 0.5 ? 'flashlight' : 'glowstick_green',
          rng() < 0.5 ? 'Field Flashlight' : 'Chem-Light Glowstick (Green)',
          'Press [L] to walk around illuminating dark nights, caves, and vaults.',
        ),
      );
    }
    if (roll(0.10, true)) {
      addItemToGrid(grid, makeGearInventoryItem('daypack'));
    }
    if (roll(0.14, true)) {
      addItemToGrid(grid, makeGearInventoryItem(pick(['wool_beanie', 'bandana_mask', 'fleece_base_layer'])));
    }
    if (roll(0.08, true)) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.55 ? 'brass_compass' : 'flint_striker_fob'));
    if (roll(0.42)) addItemToGrid(grid, makeMedicalInventoryItem('ration', 1));
    if (roll(0.36)) addItemToGrid(grid, makeMedicalInventoryItem('water_bottle', 1));
    if (roll(0.24)) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1));
    if (roll(0.08, true)) addItemToGrid(grid, makeMeleeInventoryItem('hatchet'));
    if (roll(0.03, true)) {
      const wpn = 'wpn_22lr_trail';
      addItemToGrid(grid, makeWeaponInventoryItem(wpn, FIREARM_DISPLAY_LABELS[wpn]));
      addItemToGrid(grid, makeAmmoInventoryItem('rimfire22', 3 + Math.floor(rng() * 4)));
    }
    return grid;
  }

  if (tier === 'ambulance_med') {
    addItemToGrid(
      grid,
      makeQuestInventoryItem(
        'quest_carol_medcase',
        'Sealed Trauma Medcase',
        "Carol's clinic insulin & antibiotics salvaged from the roadside ambulance.",
      ),
    );
    addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1 + (roll(0.45) ? 1 : 0)));
    if (roll(0.6)) addItemToGrid(grid, makeMedicalInventoryItem('splint', 1));
    if (roll(0.5)) addItemToGrid(grid, makeMedicalInventoryItem('painkillers', 1));
    if (roll(0.35)) addItemToGrid(grid, makeMedicalInventoryItem('ki_tablet', 1));
    if (roll(0.28, true)) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.5 ? 'rad_scrub_suit' : 'triage_dog_tag'));
    if (roll(0.35)) {
      addItemToGrid(
        grid,
        makeEquipableInventoryItem(
          'light',
          'glowstick_amber',
          'Chem-Light Glowstick (Amber)',
          'Emergency amber chem-light for [L] walk-around illumination.',
        ),
      );
    }
    return grid;
  }

  if (tier === 'airdrop_supply') {
    const milWeapons = [
      'wpn_akm_762',
      'wpn_ar15_556',
      'wpn_300blk_suppressed',
      'wpn_mp5_smg',
      'wpn_scar_h_308',
      'wpn_mk14_ebr_762',
      'wpn_aug_a3_556',
      'wpn_m24_sniper_308',
      'wpn_svd_dragunov_762',
      'wpn_benelli_m4_12ga',
      'wpn_saiga_12ga_auto',
      'wpn_vector_45_smg',
      'wpn_ump45_smg',
      'wpn_p90_pdw_57',
      'wpn_trench_1897',
    ];
    const wpn = pick(milWeapons);
    const validCode = FIREARM_DISPLAY_LABELS[wpn] ? wpn : 'wpn_ar15_556';
    addItemToGrid(grid, makeWeaponInventoryItem(validCode, FIREARM_DISPLAY_LABELS[validCode] ?? validCode));
    addItemToGrid(grid, makeAmmoInventoryItem(pick(['rifle3006', 'carbine300blk', 'shotgun12ga', 'pistol9mm']), scaledQty(14 + Math.floor(rng() * 14))));
    if (roll(0.85)) addItemToGrid(grid, makeAmmoInventoryItem(pick(['pistol9mm', 'rifle3006', 'carbine300blk']), scaledQty(10 + Math.floor(rng() * 12))));
    const att1 = makeAttachmentInventoryItem(rollLootAttachmentId('military', rng));
    if (att1) addItemToGrid(grid, att1);
    if (roll(0.68, true)) {
      const att2 = makeAttachmentInventoryItem(rollLootAttachmentId('rare', rng));
      if (att2) addItemToGrid(grid, att2);
    }
    if (roll(0.82, true)) {
      addItemToGrid(grid, makeGearInventoryItem(pick(['guard_plate', 'ballistic_helmet', 'tactical_pack', 'alpine_pack', 'kevlar_weave_liner', 'respirator_mask', 'dual_filter_respirator', 'tactical_gasmask', 'vault_gasmask_cbrn', 'nvg_goggles'])));
    }
    addItemToGrid(grid, makeMedicalInventoryItem(pick(['bandage', 'painkillers', 'ki_tablet']), 2));
    if (roll(0.75)) addItemToGrid(grid, makeMedicalInventoryItem('splint', 1));
    if (roll(0.82)) addItemToGrid(grid, makeFoodInventoryItem('ration_can', 2));
    if (roll(0.55, true)) addItemToGrid(grid, makeEquipableInventoryItem('light', 'glowstick_green', 'Chem-Light Glowstick (Green)', 'Press [L] to carry bright green emergency light.'));
    if (roll(0.45, true)) addItemToGrid(grid, makeGearInventoryItem(pick(['brass_compass', 'lead_locket', 'watchmakers_loupe'])));
    return grid;
  }

  if (tier === 'distress_beacon') {
    // Emergency trail patrol pack: reliable meds, rations, lighting, navigation & modest sidearm chance
    addItemToGrid(grid, makeFoodInventoryItem('ration_can', 1 + (roll(0.55) ? 1 : 0)));
    addItemToGrid(grid, makeMedicalInventoryItem('water_bottle', 1 + (roll(0.5) ? 1 : 0)));
    addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1 + (roll(0.65) ? 1 : 0)));
    if (roll(0.72)) addItemToGrid(grid, makeMedicalInventoryItem(rng() < 0.5 ? 'splint' : 'painkillers', 1));
    if (roll(0.55)) addItemToGrid(grid, makeMedicalInventoryItem('ki_tablet', 1));
    addItemToGrid(
      grid,
      makeEquipableInventoryItem(
        'light',
        rng() < 0.55 ? 'glowstick_amber' : 'flashlight',
        rng() < 0.55 ? 'Chem-Light Glowstick (Amber)' : 'Patrol Field Flashlight',
        'Press [L] to illuminate trails, caves, and dark interiors.',
      ),
    );
    if (roll(0.48, true)) addItemToGrid(grid, makeGearInventoryItem(pick(['brass_compass', 'flint_striker_fob', 'wool_beanie', 'fleece_base_layer', 'daypack'])));
    if (roll(0.36, true)) addItemToGrid(grid, makeMeleeInventoryItem(pick(['hatchet', 'machete', 'wooden_spear', 'crowbar'])));
    if (roll(0.28, true)) {
      const wpn = pick(['wpn_9mm_pistol', 'wpn_357_revolver', 'wpn_3030_lever', 'wpn_22lr_trail', 'wpn_1911_45_acp']);
      addItemToGrid(grid, makeWeaponInventoryItem(wpn, FIREARM_DISPLAY_LABELS[wpn] ?? wpn));
      addItemToGrid(grid, makeAmmoInventoryItem(wpn === 'wpn_22lr_trail' ? 'rimfire22' : wpn === 'wpn_3030_lever' ? 'rifle3006' : 'pistol9mm', scaledQty(6 + Math.floor(rng() * 8))));
    }
    if (roll(0.42, true)) {
      const att = makeAttachmentInventoryItem(rollLootAttachmentId('uncommon', rng));
      if (att) addItemToGrid(grid, att);
    }
    if (roll(0.5)) addItemToGrid(grid, makeMaterialInventoryItem('iron', 'Radio Chassis Scrap', 2, '#7a828a', 'IRN'));
    return grid;
  }

  if (tier === 'vault_locker') {
    const midTierWeapons = [
      'wpn_3030_lever',
      'wpn_12ga_pump',
      'wpn_9mm_pistol',
      'wpn_357_revolver',
      'wpn_1911_45_acp',
      'wpn_ranch_3006_bolt',
      'wpn_trench_1897',
      'wpn_mp5_smg',
      'wpn_akm_762',
    ];
    // Balanced security locker loot: useful mid-tier firearms & modest supplies instead of endgame arsenal dumps
    if (roll(0.42, true)) {
      const wpn = pick(midTierWeapons);
      const validCode = FIREARM_DISPLAY_LABELS[wpn] ? wpn : pick(['wpn_12ga_pump', 'wpn_9mm_pistol', 'wpn_3030_lever']);
      addItemToGrid(grid, makeWeaponInventoryItem(validCode, FIREARM_DISPLAY_LABELS[validCode] ?? validCode));
    }
    addItemToGrid(grid, makeAmmoInventoryItem(pick(['pistol9mm', 'shotgun12ga', 'rifle3006']), scaledQty(4 + Math.floor(rng() * 6))));
    if (roll(0.32)) addItemToGrid(grid, makeAmmoInventoryItem(pick(['pistol9mm', 'shotgun12ga']), scaledQty(3 + Math.floor(rng() * 4))));
    if (roll(0.28, true)) {
      addItemToGrid(grid, makeGearInventoryItem(pick(['hazmat_undersuit_lead', 'respirator_mask', 'combat_boots', 'cargo_pants'])));
    }
    if (roll(0.22, true)) addItemToGrid(grid, makeGearInventoryItem('tactical_pack'));
    if (roll(0.35, true)) {
      const att1 = makeAttachmentInventoryItem(rollLootAttachmentId('uncommon', rng));
      if (att1) addItemToGrid(grid, att1);
    }
    if (roll(0.24, true)) addItemToGrid(grid, makeGearInventoryItem(pick(['lead_locket', 'miners_charm'])));
    addItemToGrid(grid, makeMedicalInventoryItem('ki_tablet', 1 + (roll(0.35) ? 1 : 0)));
    if (roll(0.45)) addItemToGrid(grid, makeMedicalInventoryItem('painkillers', 1));
    if (roll(0.5)) addItemToGrid(grid, makeFoodInventoryItem('ration_can', 1));
    if (roll(0.24, true)) addItemToGrid(grid, makeMedicalInventoryItem('frag_grenade', 1 + (roll(0.22) ? 1 : 0)));
    if (roll(0.28, true)) addItemToGrid(grid, makeMedicalInventoryItem('dynamite', 1 + (roll(0.30) ? 1 : 0)));
    return grid;
  }

  if (tier === 'gun_shop') {
    const gunPool = [
      'wpn_ranch_3006_bolt',
      'wpn_3030_lever',
      'wpn_12ga_pump',
      'wpn_dbl_12ga',
      'wpn_357_revolver',
      'wpn_22lr_trail',
      'wpn_trench_1897',
      'wpn_hunting_bow',
      'wpn_ar15_556',
      'wpn_9mm_pistol',
      'wpn_sks_classic_762',
      'wpn_1911_45_acp',
      'wpn_ump45_smg',
      'wpn_uzi_micro_9mm',
      'wpn_mac10_9mm_machine',
      'wpn_crossbow_tactical',
      'wpn_benelli_m4_12ga',
    ];
    if (roll(0.46, true)) {
      const wpn = pick(gunPool);
      addItemToGrid(grid, makeWeaponInventoryItem(wpn, FIREARM_DISPLAY_LABELS[wpn]));
    }
    if (roll(0.6)) addItemToGrid(grid, makeAmmoInventoryItem(pick(['rifle3006', 'shotgun12ga', 'pistol9mm', 'arrows']), scaledQty(5 + Math.floor(rng() * 8))));
    if (roll(0.32)) addItemToGrid(grid, makeAmmoInventoryItem('arrows', scaledQty(4 + Math.floor(rng() * 5))));
    if (roll(0.58, true)) {
      const att = makeAttachmentInventoryItem(rollLootAttachmentId(rng() < 0.4 ? 'rare' : 'uncommon', rng));
      if (att) addItemToGrid(grid, att);
    }
    if (roll(0.24, true)) {
      const att2 = makeAttachmentInventoryItem(rollLootAttachmentId('common', rng));
      if (att2) addItemToGrid(grid, att2);
    }
    if (roll(0.2, true)) {
      addItemToGrid(grid, makeGearInventoryItem(rng() < 0.65 ? 'sheriff_kevlar' : 'kevlar_weave_liner'));
    }
    if (roll(0.18, true)) addItemToGrid(grid, makeMedicalInventoryItem('frag_grenade', 1));
    return grid;
  }

  if (tier === 'weed_stash') {
    addItemToGrid(grid, makeMaterialInventoryItem('hemp', 'Wild Hemp Fiber', scaledQty(2 + Math.floor(rng() * 3)), '#6b9452', 'HMP'));
    if (roll(0.55)) addItemToGrid(grid, makeMedicalInventoryItem('rolled_joint', 1));
    if (roll(0.38)) addItemToGrid(grid, makeMedicalInventoryItem('cbd_oil', 1));
    if (roll(0.28, true)) addItemToGrid(grid, makeMedicalInventoryItem('psilocybin_mushroom', 1));
    if (roll(0.18, true)) {
      const wpn = rng() < 0.6 ? 'wpn_dbl_12ga' : 'wpn_akm_762';
      addItemToGrid(grid, makeWeaponInventoryItem(wpn, FIREARM_DISPLAY_LABELS[wpn]));
      addItemToGrid(grid, makeAmmoInventoryItem(wpn === 'wpn_dbl_12ga' ? 'shotgun12ga' : 'rifle3006', scaledQty(4 + Math.floor(rng() * 4))));
    }
    return grid;
  }

  if (tier === 'shed_toolbox' || tier === 'silo_crate') {
    const tools: MeleeWeaponId[] = ['pickaxe', 'shovel', 'handsaw', 'hatchet', 'fire_axe', 'machete', 'wooden_spear', 'crowbar', 'spiked_bat'];
    if (roll(0.42, true)) addItemToGrid(grid, makeMeleeInventoryItem(pick(tools)));
    if (roll(0.6)) addItemToGrid(grid, makeMaterialInventoryItem('iron', 'Iron Scrap', scaledQty(1 + Math.floor(rng() * 2)), '#7a828a', 'IRN'));
    if (roll(0.55)) addItemToGrid(grid, makeMaterialInventoryItem('lumber', 'Milled Lumber', scaledQty(2 + Math.floor(rng() * 2)), '#a38258', 'LMB'));
    if (roll(0.25)) addItemToGrid(grid, makeBlockInventoryItem(BLOCK_IDS.WOOD_LADDER, 1 + (rng() < 0.4 ? 1 : 0)));
    if (roll(0.32, true)) {
      const att = makeAttachmentInventoryItem(rng() < 0.45 ? 'muz_oil_can_supp' : rollLootAttachmentId('uncommon', rng));
      if (att) addItemToGrid(grid, att);
    }
    if (roll(0.2, true)) {
      addItemToGrid(grid, makeCookwareInventoryItem(rng() < 0.55 ? 'tin_can_pot' : 'frying_pan'));
    }
    if (roll(0.22, true)) addItemToGrid(grid, makeMedicalInventoryItem('dynamite', 1 + (roll(0.25) ? 1 : 0)));
    if (roll(0.24, true)) {
      addItemToGrid(
        grid,
        makeEquipableInventoryItem(
          'light',
          rng() < 0.5 ? 'flashlight' : 'hand_torch',
          rng() < 0.5 ? 'Field Flashlight' : 'Pitch Pine Hand Torch',
          'Press [L] to carry handheld illumination.',
        ),
      );
    }
    if (roll(0.18, true)) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.6 ? 'hard_hat' : 'copper_ground_strap'));
    return grid;
  }

  if (tier === 'kitchen_fridge') {
    if (roll(0.45)) addItemToGrid(grid, makeFoodInventoryItem('raw_venison', 1, { freshness: rng() < 0.7 ? 'fresh' : 'stale' }));
    if (roll(0.35)) addItemToGrid(grid, makeFoodInventoryItem('raw_poultry', 1, { freshness: rng() < 0.65 ? 'fresh' : 'stale' }));
    if (roll(0.5)) addItemToGrid(grid, makeFoodInventoryItem('murky_water', 1, { purified: rng() < 0.55 }));
    if (roll(0.34)) addItemToGrid(grid, makeFoodInventoryItem('huckleberries', 1 + (rng() < 0.35 ? 1 : 0)));
    if (roll(0.26, true)) addItemToGrid(grid, makeCookwareInventoryItem(rng() < 0.5 ? 'frying_pan' : 'cooking_pot'));
    if (roll(0.22)) addItemToGrid(grid, makeMaterialInventoryItem('fat', 'Tallow Fat', 1, '#d9c698', 'FAT'));
    return grid;
  }

  if (tier === 'grocery_shelf') {
    if (roll(0.58)) addItemToGrid(grid, makeFoodInventoryItem('ration_can', 1));
    if (roll(0.52)) addItemToGrid(grid, makeMedicalInventoryItem('water_bottle', 1));
    if (roll(0.36)) addItemToGrid(grid, makeMedicalInventoryItem('huckleberries', 1 + (rng() < 0.4 ? 1 : 0)));
    if (roll(0.28)) addItemToGrid(grid, makeCookwareInventoryItem(pick(['cooking_pot', 'frying_pan', 'tin_can_pot', 'canteen'])));
    if (roll(0.18)) addItemToGrid(grid, makeMedicalInventoryItem('painkillers', 1));
    if (roll(0.2, true)) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1));
    return grid;
  }

  if (tier === 'raider_cache' || tier === 'campsite_pack') {
    if (roll(tier === 'raider_cache' ? 0.34 : 0.18, true)) {
      const wpn = pick(['wpn_3030_lever', 'wpn_hunting_bow', 'wpn_9mm_pistol', 'wpn_trench_1897', 'wpn_mp5_smg']);
      addItemToGrid(grid, makeWeaponInventoryItem(wpn, FIREARM_DISPLAY_LABELS[wpn]));
    }
    if (roll(0.62)) addItemToGrid(grid, makeAmmoInventoryItem(pick(['rifle3006', 'pistol9mm', 'shotgun12ga', 'arrows']), scaledQty(3 + Math.floor(rng() * 6))));
    if (roll(0.45)) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1));
    if (roll(0.42, true)) {
      const att = makeAttachmentInventoryItem(rollLootAttachmentId(tier === 'raider_cache' ? 'rare' : 'common', rng));
      if (att) addItemToGrid(grid, att);
    }
    if (tier === 'campsite_pack' && roll(0.48)) {
      addItemToGrid(grid, makeCookwareInventoryItem(rng() < 0.55 ? 'cooking_pot' : 'canteen'));
    }
    if (roll(0.32)) addItemToGrid(grid, makeFoodInventoryItem(rng() < 0.5 ? 'raw_venison' : 'ration_can', 1));
    if (roll(0.18, true)) {
      addItemToGrid(grid, makeGearInventoryItem(tier === 'raider_cache' ? 'tactical_pack' : 'daypack'));
    }
    if (roll(0.22, true)) {
      const pool =
        tier === 'raider_cache'
          ? ['ballistic_helmet', 'kevlar_weave_liner', 'copper_ground_strap']
          : ['elk_talisman', 'bone_whistle', 'fleece_base_layer', 'thermal_longjohns'];
      addItemToGrid(grid, makeGearInventoryItem(pick(pool)));
    }
    if (tier === 'raider_cache' && roll(0.26, true)) {
      addItemToGrid(grid, makeMedicalInventoryItem(rng() < 0.55 ? 'dynamite' : 'frag_grenade', 1));
    } else if (tier === 'campsite_pack' && roll(0.10, true)) {
      addItemToGrid(grid, makeMedicalInventoryItem('dynamite', 1));
    }
    return grid;
  }

  if (tier === 'car_pickup' || tier === 'car_sedan' || tier === 'car_ambulance') {
    if (tier === 'car_ambulance') {
      if (roll(0.65)) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1 + (roll(0.35) ? 1 : 0)));
      if (roll(0.4)) addItemToGrid(grid, makeMedicalInventoryItem('splint', 1));
      if (roll(0.35)) addItemToGrid(grid, makeMedicalInventoryItem('painkillers', 1));
      if (roll(0.24)) addItemToGrid(grid, makeMedicalInventoryItem('ki_tablet', 1));
      if (roll(0.2, true)) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.5 ? 'rad_scrub_suit' : 'triage_dog_tag'));
      if (roll(0.42)) addItemToGrid(grid, makeMaterialInventoryItem('iron', 'Salvaged Auto Scrap', 1 + (rng() < 0.4 ? 1 : 0), '#7a828a', 'IRN'));
      if (roll(0.25)) {
        addItemToGrid(
          grid,
          makeEquipableInventoryItem('light', 'flashlight', 'EMT Field Flashlight', 'Press [L] to illuminate dark nights and caves.'),
        );
      }
      return grid;
    }
    if (tier === 'car_pickup') {
      if (roll(0.65)) addItemToGrid(grid, makeMaterialInventoryItem('iron', 'Truck Scrap & Bolts', scaledQty(1 + Math.floor(rng() * 2)), '#7a828a', 'IRN'));
      if (roll(0.26, true)) addItemToGrid(grid, makeMeleeInventoryItem(rng() < 0.5 ? 'crowbar' : 'hatchet'));
      if (roll(0.32)) addItemToGrid(grid, makeMedicalInventoryItem('ration', 1));
      if (roll(0.28)) addItemToGrid(grid, makeMedicalInventoryItem('water_bottle', 1));
      if (roll(0.22)) addItemToGrid(grid, makeAmmoInventoryItem(rng() < 0.5 ? 'shotgun12ga' : 'rifle3006', scaledQty(3 + Math.floor(rng() * 4))));
      if (roll(0.08, true)) {
        const wpn = rng() < 0.5 ? 'wpn_3030_lever' : 'wpn_12ga_pump';
        addItemToGrid(grid, makeWeaponInventoryItem(wpn, FIREARM_DISPLAY_LABELS[wpn]));
      }
      return grid;
    }
    // car_sedan
    if (roll(0.55)) addItemToGrid(grid, makeMaterialInventoryItem('cloth', 'Seat Upholstery Cloth', 1 + (rng() < 0.4 ? 1 : 0), '#a89c88', 'CLT'));
    if (roll(0.45)) addItemToGrid(grid, makeMaterialInventoryItem('iron', 'Car Trunk Scrap', 1, '#7a828a', 'IRN'));
    if (roll(0.3)) addItemToGrid(grid, makeMedicalInventoryItem('water_bottle', 1));
    if (roll(0.25)) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1));
    if (roll(0.2)) addItemToGrid(grid, makeMedicalInventoryItem('ration', 1));
    if (roll(0.18)) addItemToGrid(grid, makeAmmoInventoryItem('pistol9mm', scaledQty(3 + Math.floor(rng() * 5))));
    if (roll(0.06, true)) {
      addItemToGrid(grid, makeWeaponInventoryItem('wpn_9mm_pistol', FIREARM_DISPLAY_LABELS.wpn_9mm_pistol));
    }
    return grid;
  }

  if (tier === 'road_skeleton') {
    // Very little realistic loot on roadside / crash remains
    if (roll(0.45)) addItemToGrid(grid, makeMaterialInventoryItem('cloth', 'Tattered Cloth Rag', 1, '#9d927e', 'CLT'));
    if (roll(0.26)) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1));
    if (roll(0.18)) addItemToGrid(grid, makeAmmoInventoryItem('pistol9mm', Math.max(1, scaledQty(2 + Math.floor(rng() * 3)))));
    if (roll(0.12)) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.5 ? 'field_wristwatch' : 'triage_dog_tag'));
    if (roll(0.16)) addItemToGrid(grid, makeMedicalInventoryItem('water_bottle', 1));
    return grid;
  }

  // Default house_dresser / household crate (scarce, authentic scavenging!)
  if (roll(0.62)) addItemToGrid(grid, makeMaterialInventoryItem('cloth', 'Clean Cloth', 1 + (rng() < 0.4 ? 1 : 0), '#b5a894', 'CLT'));
  if (roll(0.26)) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1));
  if (roll(0.2)) addItemToGrid(grid, makeMedicalInventoryItem('painkillers', 1));
  if (roll(0.14, true)) addItemToGrid(grid, makeGearInventoryItem('field_wristwatch'));
  if (roll(0.2, true)) {
    addItemToGrid(
      grid,
      makeGearInventoryItem(pick(['red_flannel', 'forest_flannel', 'leather_duster', 'thermal_longjohns', 'neoprene_dive_skin', 'fleece_base_layer', 'hemp_base_garment'])),
    );
  }
  if (roll(0.12, true)) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.5 ? 'rabbit_foot_charm' : 'watchmakers_loupe'));
  if (roll(0.16)) addItemToGrid(grid, makeAmmoInventoryItem('pistol9mm', scaledQty(3 + Math.floor(rng() * 4))));
  return grid;
}

export type CorpseLootKind =
  | 'zombie'
  | 'ghoul'
  | 'raider'
  | 'deer'
  | 'elk'
  | 'wolf'
  | 'coyote'
  | 'black_bear'
  | 'cow'
  | 'spider';

export function generateCorpseLootGrid(
  kind: CorpseLootKind,
  entityId: number,
  archetype?: InfectedArchetypeId,
  outfitId?: ZombieOutfitId,
  lootDifficulty: LootDifficultyMode = 'balanced',
): Array<InventorySlotItem | null> {
  const rng = seededRand(entityId * 7919 + kind.length * 313);
  const grid = createEmptyGrid(8);
  const diffChance = getLootDifficultyChanceMult(lootDifficulty);
  const diffQty = getLootDifficultyQtyMult(lootDifficulty);
  const roll = (p: number) => rng() < Math.min(0.95, p * diffChance);
  const qty = (n: number) => Math.max(1, Math.round(n * diffQty));

  if (kind === 'deer' || kind === 'elk' || kind === 'cow') {
    const meatQty = qty(kind === 'elk' || kind === 'cow' ? 2 : 1 + (rng() < 0.5 ? 1 : 0));
    addItemToGrid(grid, makeFoodInventoryItem('raw_venison', meatQty, { freshness: 'fresh' }));
    addItemToGrid(grid, makeMaterialInventoryItem('hide', 'Thick Animal Hide', kind === 'cow' ? 2 : 1, '#8c6947', 'HDE'));
    addItemToGrid(grid, makeMaterialInventoryItem('bone', 'Animal Bone', 1 + (rng() < 0.45 ? 1 : 0), '#d6cdb8', 'BON'));
    if (roll(0.55)) addItemToGrid(grid, makeMaterialInventoryItem('fat', 'Tallow Fat', 1, '#d9c698', 'FAT'));
    if (kind === 'cow' && roll(0.25)) {
      addItemToGrid(grid, makeMedicalInventoryItem('psilocybin_mushroom', 1));
    }
    return grid;
  }

  if (kind === 'wolf') {
    addItemToGrid(grid, makeMaterialInventoryItem('hide', 'Timber Wolf Pelt', 1, '#696c72', 'PLT'));
    addItemToGrid(grid, makeFoodInventoryItem('raw_venison', 1, { freshness: 'fresh' }));
    addItemToGrid(grid, makeMaterialInventoryItem('bone', 'Wolf Bone', 1, '#d6cdb8', 'BON'));
    return grid;
  }

  if (kind === 'coyote') {
    addItemToGrid(grid, makeMaterialInventoryItem('coyotePelt', 'Coyote Pelt', 1, '#9e825f', 'CPL'));
    addItemToGrid(grid, makeMaterialInventoryItem('hide', 'Scrap Hide', 1, '#8c6947', 'HDE'));
    addItemToGrid(grid, makeFoodInventoryItem('raw_venison', 1, { freshness: 'fresh' }));
    if (roll(0.65)) addItemToGrid(grid, makeMaterialInventoryItem('bone', 'Coyote Bone', 1, '#d6cdb8', 'BON'));
    return grid;
  }

  if (kind === 'black_bear') {
    addItemToGrid(grid, makeMaterialInventoryItem('bearPelt', 'Black Bear Pelt', 1, '#2d2825', 'BPL'));
    addItemToGrid(grid, makeMaterialInventoryItem('bearClaw', 'Black Bear Claws', qty(2), '#d6cdb8', 'CLW'));
    addItemToGrid(grid, makeFoodInventoryItem('raw_venison', qty(3), { freshness: 'fresh' }));
    addItemToGrid(grid, makeMaterialInventoryItem('fat', 'Rich Bear Fat', qty(2), '#e3cea0', 'FAT'));
    addItemToGrid(grid, makeMaterialInventoryItem('hide', 'Heavy Bear Hide', 2, '#5c4734', 'HDE'));
    return grid;
  }

  if (kind === 'spider') {
    addItemToGrid(grid, makeMaterialInventoryItem('cloth', 'Spun Spider Silk', 1 + (rng() < 0.5 ? 1 : 0), '#c8c4b8', 'SLK'));
    if (rng() < 0.4) addItemToGrid(grid, makeMedicalInventoryItem('painkillers', 1));
    if (rng() < 0.25) addItemToGrid(grid, makeMedicalInventoryItem('psilocybin_mushroom', 1));
    return grid;
  }

  if (kind === 'ghoul') {
    if (rng() < 0.55) addItemToGrid(grid, makeMedicalInventoryItem('ki_tablet', 1));
    if (rng() < 0.45) {
      addItemToGrid(
        grid,
        makeEquipableInventoryItem(
          'light',
          'glowstick_green',
          'Chem-Light Glowstick (Green)',
          'Glowing chem-light scavenged from subterranean Continuity Vault reactor shelter.',
        ),
      );
    }
    if (rng() < 0.65) addItemToGrid(grid, makeMaterialInventoryItem('iron', 'Radioactive Scrap', 1 + (rng() < 0.35 ? 1 : 0), '#6da862', 'IRN'));
    if (rng() < 0.14) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.6 ? 'hazmat_undersuit' : 'vault_hazmat'));
    return grid;
  }

  if (kind === 'raider') {
    if (rng() < 0.35) {
      const wpnPool = ['wpn_akm_762', 'wpn_3030_lever', 'wpn_mp5_smg', 'wpn_trench_1897', 'wpn_9mm_pistol'];
      const wpn = wpnPool[Math.floor(rng() * wpnPool.length)];
      addItemToGrid(grid, makeWeaponInventoryItem(wpn, FIREARM_DISPLAY_LABELS[wpn]));
    }
    if (rng() < 0.65) {
      addItemToGrid(grid, makeAmmoInventoryItem(rng() < 0.5 ? 'pistol9mm' : 'rifle3006', 4 + Math.floor(rng() * 7)));
    }
    if (rng() < 0.5) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1));
    if (rng() < 0.3) addItemToGrid(grid, makeMedicalInventoryItem('painkillers', 1));
    if (rng() < 0.25) addItemToGrid(grid, makeMedicalInventoryItem('ration', 1));
    if (rng() < 0.16) addItemToGrid(grid, makeGearInventoryItem(rng() < 0.65 ? 'sheriff_kevlar' : 'kevlar_weave_liner'));
    return grid;
  }

  // Infected zombie corpse: includes worn clothing + scarce scavenged pocket finds
  const outfit = outfitId ? ZOMBIE_OUTFITS[outfitId] : ZOMBIE_OUTFITS.red_flannel;
  addItemToGrid(
    grid,
    makeEquipableInventoryItem('armor', outfit.armorTier, outfit.label, outfit.summary),
  );
  if (rng() < 0.65) addItemToGrid(grid, makeMaterialInventoryItem('cloth', 'Torn Cloth', 1, '#9c9282', 'CLT'));
  if (rng() < 0.28) addItemToGrid(grid, makeAmmoInventoryItem('pistol9mm', 2 + Math.floor(rng() * 4)));
  if (rng() < 0.2) addItemToGrid(grid, makeMedicalInventoryItem('bandage', 1));
  if (rng() < 0.14) addItemToGrid(grid, makeMedicalInventoryItem('ration', 1));
  if (archetype === 'county_sheriff' && rng() < 0.22) {
    addItemToGrid(grid, makeWeaponInventoryItem('wpn_357_revolver', FIREARM_DISPLAY_LABELS.wpn_357_revolver));
  } else if (archetype === 'national_guard' && rng() < 0.2) {
    addItemToGrid(grid, makeWeaponInventoryItem('wpn_ar15_556', FIREARM_DISPLAY_LABELS.wpn_ar15_556));
    if (rng() < 0.28) addItemToGrid(grid, makeGearInventoryItem('ballistic_helmet'));
  } else if (archetype === 'winter_trapper' && rng() < 0.18) {
    addItemToGrid(grid, makeWeaponInventoryItem('wpn_3030_lever', FIREARM_DISPLAY_LABELS.wpn_3030_lever));
    if (rng() < 0.3) addItemToGrid(grid, makeGearInventoryItem('wool_beanie'));
  } else if (archetype === 'miner_industrial' && rng() < 0.28) {
    addItemToGrid(grid, makeMeleeInventoryItem('pickaxe'));
    if (rng() < 0.3) addItemToGrid(grid, makeGearInventoryItem('hard_hat'));
  }
  return grid;
}

export interface CorpseLootBundle {
  ammoRounds: number;
  bandages: number;
  rations: number;
  ironScrap: number;
  gunpowder: number;
  droppedWeaponCode?: string;
  summary: string;
}

export function rollInfectedCorpseLoot(archetype: InfectedArchetypeId, entityId: number): CorpseLootBundle {
  const h = ((entityId * 2654435761) >>> 0) % 100;
  let ammoRounds = h < 35 ? 2 + (h % 4) : 0;
  let bandages = h > 72 ? 1 : 0;
  let rations = h % 5 === 0 ? 1 : 0;
  let ironScrap = h < 50 ? 1 : 0;
  let gunpowder = h > 65 ? 1 : 0;
  let droppedWeaponCode: string | undefined;

  if (archetype === 'county_sheriff') {
    ammoRounds = h < 65 ? 4 + (h % 5) : 0;
    bandages = h > 55 ? 1 : 0;
    if (h > 78) droppedWeaponCode = 'wpn_357_revolver';
  } else if (archetype === 'national_guard') {
    ammoRounds = h < 70 ? 6 + (h % 8) : 0;
    bandages = h > 45 ? 1 : 0;
    gunpowder = h > 55 ? 2 : 0;
    if (h > 76) droppedWeaponCode = 'wpn_ar15_556';
  } else if (archetype === 'winter_trapper') {
    ammoRounds = h < 55 ? 3 + (h % 5) : 0;
    rations = h % 3 === 0 ? 1 : 0;
    if (h > 80) droppedWeaponCode = 'wpn_3030_lever';
  } else if (archetype === 'ranch_heavy') {
    ammoRounds = h < 45 ? 2 + (h % 4) : 0;
    ironScrap = 1 + (h % 2);
    if (h > 82) droppedWeaponCode = 'wpn_12ga_pump';
  } else if (archetype === 'miner_industrial') {
    ironScrap = 1 + (h % 2);
    gunpowder = h > 55 ? 1 : 0;
  }

  const parts: string[] = [];
  if (ammoRounds > 0) parts.push(`+${ammoRounds} Ammo`);
  if (bandages > 0) parts.push(`+${bandages} Bandage`);
  if (rations > 0) parts.push(`+${rations} Ration`);
  if (ironScrap > 0) parts.push(`+${ironScrap} Scrap`);
  if (gunpowder > 0) parts.push(`+${gunpowder} Powder`);
  if (droppedWeaponCode) {
    parts.push(`Dropped ${FIREARM_DISPLAY_LABELS[droppedWeaponCode] ?? 'Firearm'}`);
  }

  return {
    ammoRounds,
    bandages,
    rations,
    ironScrap,
    gunpowder,
    droppedWeaponCode,
    summary: parts.length > 0 ? parts.join(', ') : 'Empty pockets',
  };
}

/**
 * Additive Iron & Ashfall (Phase A) biome-aware loot roll hook producing ready-to-insert
 * `InventorySlotItem` entries linked back to `EXPANSION_ITEM_REGISTRY`.
 */
export function buildExpansionInventoryItem(itemId: string, quantity = 1): InventorySlotItem | null {
  const def = EXPANSION_ITEM_REGISTRY[itemId];
  if (!def) return null;
  const mapped = mapExpansionItemFields(itemId);
  if (!mapped) return null;
  return {
    id: `exp_${itemId}_${Math.floor(Math.random() * 1e9)}`,
    code: itemId,
    name: def.name,
    category: mapped.category,
    quantity: Math.max(1, Math.min(def.stackSize, Math.round(quantity))),
    maxStack: def.stackSize,
    iconColor: def.iconSpec.primaryHex,
    iconGlyph: def.shortTag,
    summary: def.description,
    weightKg: def.weightKg,
    expansionItemId: def.id,
    gearId: mapped.gearId,
    ammoKey: mapped.ammoKey,
    effectKind: mapped.effectKind,
    resourceKey: mapped.resourceKey,
    attachmentId: mapped.attachmentId,
    cookwareId: mapped.cookwareId,
    meleeId: mapped.meleeId,
    weaponCode: mapped.weaponCode,
    conditionMeta: mapped.conditionMeta,
  };
}

export function rollExpansionLootForContainer(
  biomeId: ExpansionBiomeId,
  seed: number,
  maxItems = 3,
): InventorySlotItem[] {
  const rolled = rollExpansionBiomeLoot(biomeId, seed, maxItems);
  const out: InventorySlotItem[] = [];
  for (const drop of rolled) {
    const it = buildExpansionInventoryItem(drop.itemId, drop.count);
    if (it) out.push(it);
  }
  return out;
}

export function dismantleExpansionItemToGrid(
  itemId: string,
  grid: Array<InventorySlotItem | null>,
  toolQualityMult = 1.0,
  seed = 1,
): Array<{ itemId: string; count: number }> {
  const yields = computeDismantleYield(itemId, toolQualityMult, seed);
  for (const y of yields) {
    const it = buildExpansionInventoryItem(y.itemId, y.count);
    if (it) addItemToGrid(grid, it);
  }
  return yields;
}

