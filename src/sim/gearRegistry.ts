/**
 * Data-Driven Layered Gear, Armor, Backpack, Watch & Trinket Registry
 *
 * Single source of truth for EVERY equipable wearable & accessory in Highline.
 * Adding a new armor piece, clothing layer, backpack, watch, or trinket requires ONLY
 * adding one object entry to `GEAR_REGISTRY` below — the Equipment UI, stats aggregator,
 * inventory bridge, loot drops, multiplayer sync, and 3D layered PlayerRig all read it directly!
 */

import { ArmorTierId, BackpackTierId, EquipablesState } from './progression';

export type GearSlot =
  | 'head'
  | 'face'
  | 'vest'
  | 'jacket'
  | 'undersuit'
  | 'pants'
  | 'boots'
  | 'backpack'
  | 'watch'
  | 'trinket';

export type EquipmentPaneSlot =
  | 'head'
  | 'face'
  | 'vest'
  | 'jacket'
  | 'undersuit'
  | 'pants'
  | 'boots'
  | 'backpack'
  | 'watch'
  | 'trinket1'
  | 'trinket2'
  | 'trinket3'
  | 'trinket4';

export type RigBodyPart =
  | 'head'
  | 'torso'
  | 'armL'
  | 'armR'
  | 'legL'
  | 'legR'
  | 'wristL'
  | 'back';

export type GearTexturePattern =
  | 'flannel_plaid'
  | 'denim_jeans'
  | 'work_boots'
  | 'tattered_shirt'
  | 'hemp_weave'
  | 'leather_duster'
  | 'kevlar_rig'
  | 'plate_carrier'
  | 'hazmat_suit'
  | 'helmet_shell'
  | 'knit_beanie'
  | 'face_mask'
  | 'cargo_pants'
  | 'combat_boots'
  | 'backpack_shell'
  | 'wristwatch'
  | 'trinket_charm'
  | 'riot_plate'
  | 'riveted_steel'
  | 'tire_tread'
  | 'brigandine_stud'
  | 'quilted_diamond'
  | 'ghillie_camo'
  | 'parka_insulated'
  | 'welding_visor'
  | 'kettle_helm'
  | 'moto_shell'
  | 'ceramic_hex'
  | 'exclusion_gold'
  | 'rain_shell';

export interface GearModifiers {
  speedMult?: number;
  staminaRegenMult?: number;
  bleedResist?: number;
  radResist?: number;
  coldResist?: number;
  stealthMult?: number;
  infectionResist?: number;
  miningSpeedMult?: number;
  healBonusMult?: number;
  reloadSpeedMult?: number;
  lootLuckBonus?: number;
  predatorWardMult?: number;
  fireCraftSpeedMult?: number;
  dosimeter?: boolean;
  compassAssist?: boolean;
}

export interface GearTextureSpec {
  pattern: GearTexturePattern;
  baseHex: string;
  accentHex: string;
  detailHex?: string;
  trimHex?: string;
}

export interface GearItemDef {
  id: string;
  name: string;
  shortTag: string;
  slot: GearSlot;
  layer: 0 | 1 | 2;
  offset: number;
  affectedParts: readonly RigBodyPart[];
  texture: GearTextureSpec;
  tintColor: string;
  armor: number; // additive protection contribution, capped cleanly at 0.78 total
  radProtection: number; // 0..0.95
  cloBonus: number;
  durability: number;
  maxDurability: number;
  weight: number; // kg
  storageBonus: number; // additional inventory slots above base 12 pockets
  modifiers: GearModifiers;
  summary: string;
  legacyArmorTier?: ArmorTierId;
  legacyBackpackTier?: BackpackTierId;
  backpackVisualTier?: 'daypack' | 'hemp_rucksack' | 'tactical_pack' | 'alpine_pack';
  armorClass?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  waterproof?: boolean;
  noisePenaltyDb?: number;
  zoneCoverage?: readonly ('head' | 'thorax' | 'abdomen' | 'arms' | 'legs')[];
  requiresFilter?: boolean;
}

export interface GearInstance {
  gearId: string;
  durability: number;
  maxDurability: number;
  wetnessPct?: number;
  filterChargePct?: number;
}

export interface EquippedGearLoadout {
  head: GearInstance | null;
  face: GearInstance | null;
  vest: GearInstance | null;
  jacket: GearInstance | null;
  undersuit?: GearInstance | null;
  pants: GearInstance | null;
  boots: GearInstance | null;
  backpack: GearInstance | null;
  watch: GearInstance | null;
  trinket1: GearInstance | null;
  trinket2: GearInstance | null;
  trinket3: GearInstance | null;
  trinket4: GearInstance | null;
}

export const GEAR_REGISTRY: Record<string, GearItemDef> = {
  // ---- JACKET / SHIRT LAYER (Layer 1 clothing) ----
  torn_flight_shirt: {
    id: 'torn_flight_shirt',
    name: 'Torn Flight Shirt',
    shortTag: 'SHRT',
    slot: 'jacket',
    layer: 1,
    offset: 0.026,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: {
      pattern: 'tattered_shirt',
      baseHex: '#7e7363',
      accentHex: '#594e40',
      detailHex: '#b49e84',
    },
    tintColor: '#7e7363',
    armor: 0.02,
    radProtection: 0,
    cloBonus: 0.15,
    durability: 60,
    maxDurability: 60,
    weight: 0.5,
    storageBonus: 0,
    modifiers: {},
    summary: 'Frayed bush-plane flight shirt salvaged from the wreck.',
    legacyArmorTier: 'none',
  },
  red_flannel: {
    id: 'red_flannel',
    name: 'Heavy Wool Flannel',
    shortTag: 'FLNL',
    slot: 'jacket',
    layer: 1,
    offset: 0.028,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: {
      pattern: 'flannel_plaid',
      baseHex: '#8d2f2b',
      accentHex: '#251c1d',
      detailHex: '#d3b27e',
    },
    tintColor: '#8d2f2b',
    armor: 0.08,
    radProtection: 0.04,
    cloBonus: 0.55,
    durability: 100,
    maxDurability: 100,
    weight: 0.9,
    storageBonus: 0,
    modifiers: { coldResist: 0.14 },
    summary: 'Warm high-country ranch wool plaid; mild scratch resistance & cold buffer.',
    legacyArmorTier: 'flannel',
  },
  forest_flannel: {
    id: 'forest_flannel',
    name: 'Pinewood Wool Overshirt',
    shortTag: 'PINE',
    slot: 'jacket',
    layer: 1,
    offset: 0.028,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: {
      pattern: 'flannel_plaid',
      baseHex: '#355640',
      accentHex: '#1d2420',
      detailHex: '#92a884',
    },
    tintColor: '#355640',
    armor: 0.09,
    radProtection: 0.04,
    cloBonus: 0.55,
    durability: 105,
    maxDurability: 105,
    weight: 0.9,
    storageBonus: 0,
    modifiers: { coldResist: 0.14, stealthMult: 0.92 },
    summary: 'Muted timberline plaid blending neatly into conifer brush.',
    legacyArmorTier: 'flannel',
  },
  hemp_tunic: {
    id: 'hemp_tunic',
    name: 'Woven Hemp Field Tunic',
    shortTag: 'HEMP',
    slot: 'jacket',
    layer: 1,
    offset: 0.03,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: {
      pattern: 'hemp_weave',
      baseHex: '#6c7a4d',
      accentHex: '#4f5a37',
      detailHex: '#a3a87b',
    },
    tintColor: '#6c7a4d',
    armor: 0.16,
    radProtection: 0.08,
    cloBonus: 0.65,
    durability: 120,
    maxDurability: 120,
    weight: 1.2,
    storageBonus: 0,
    modifiers: { bleedResist: 0.1, coldResist: 0.15 },
    summary: 'Tough multi-ply hand-loomed hemp coat crafted at Carpentry.',
    legacyArmorTier: 'hemp_tunic',
  },
  leather_duster: {
    id: 'leather_duster',
    name: 'Ridge Saddle Duster',
    shortTag: 'DUST',
    slot: 'jacket',
    layer: 1,
    offset: 0.032,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: {
      pattern: 'leather_duster',
      baseHex: '#593b27',
      accentHex: '#3c2618',
      detailHex: '#b28749',
      trimHex: '#765035',
    },
    tintColor: '#593b27',
    armor: 0.24,
    radProtection: 0.12,
    cloBonus: 0.95,
    durability: 150,
    maxDurability: 150,
    weight: 1.9,
    storageBonus: 0,
    modifiers: { bleedResist: 0.22, coldResist: 0.22 },
    summary: 'Thick oiled saddle leather repelling bites, wind chill, and brush.',
    legacyArmorTier: 'leather_duster',
  },
  vault_hazmat: {
    id: 'vault_hazmat',
    name: 'NBC Lead-Lined Hazmat Suit',
    shortTag: 'HZMT',
    slot: 'jacket',
    layer: 2,
    offset: 0.058,
    affectedParts: ['head', 'torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'hazmat_suit',
      baseHex: '#d4aa38',
      accentHex: '#2a2e33',
      detailHex: '#79b8d4',
      trimHex: '#9c7822',
    },
    tintColor: '#d4aa38',
    armor: 0.34,
    radProtection: 0.94,
    cloBonus: 0.85,
    durability: 160,
    maxDurability: 160,
    weight: 3.4,
    storageBonus: 0,
    modifiers: { coldResist: 0.18, speedMult: 0.96 },
    summary: 'Sealed yellow lead-lined shell blocking 94% of Continuity Vault radiation.',
    legacyArmorTier: 'hazmat_suit',
  },
  hazmat_undersuit: {
    id: 'hazmat_undersuit',
    name: 'Standard Hazmat Undersuit',
    shortTag: 'HZUN',
    slot: 'undersuit',
    layer: 0,
    offset: 0.014,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'hazmat_suit',
      baseHex: '#c8a23e',
      accentHex: '#2c3036',
      detailHex: '#6cb0cf',
      trimHex: '#8d6c1e',
    },
    tintColor: '#c8a23e',
    armor: 0.1,
    radProtection: 0.92,
    cloBonus: 0.35,
    durability: 145,
    maxDurability: 145,
    weight: 1.4,
    storageBonus: 0,
    modifiers: { coldResist: 0.12, infectionResist: 0.35, speedMult: 1.0 },
    summary: 'Sealed membrane undersuit (92% rad protection, bio-seal) worn under outer vests.',
    legacyArmorTier: 'hazmat_suit',
  },
  hazmat_undersuit_lead: {
    id: 'hazmat_undersuit_lead',
    name: 'Heavy Lead-Lined Hazmat Suit',
    shortTag: 'LZUN',
    slot: 'undersuit',
    layer: 0,
    offset: 0.018,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'hazmat_suit',
      baseHex: '#7d6e42',
      accentHex: '#3b3e42',
      detailHex: '#8da4b8',
      trimHex: '#52482a',
    },
    tintColor: '#7d6e42',
    armor: 0.22,
    radProtection: 0.96,
    cloBonus: 0.8,
    durability: 190,
    maxDurability: 190,
    weight: 4.8,
    storageBonus: 0,
    modifiers: { coldResist: 0.22, infectionResist: 0.45, speedMult: 0.96 },
    summary: 'Lead-foil inner containment layer blocking 96% radiation at high weight.',
    legacyArmorTier: 'hazmat_suit',
  },
  thermal_longjohns: {
    id: 'thermal_longjohns',
    name: 'Merino Thermal Longjohns',
    shortTag: 'THRM',
    slot: 'undersuit',
    layer: 0,
    offset: 0.011,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'hemp_weave',
      baseHex: '#b9aa96',
      accentHex: '#847664',
      detailHex: '#cfc3b0',
    },
    tintColor: '#b9aa96',
    armor: 0.02,
    radProtection: 0.05,
    cloBonus: 1.15,
    durability: 100,
    maxDurability: 100,
    weight: 0.5,
    storageBonus: 0,
    modifiers: { coldResist: 0.28, staminaRegenMult: 1.04 },
    summary: 'Soft merino wool base layer (+1.15 warmth, +28% cold resist) for alpine nights.',
  },
  biomesh_liner: {
    id: 'biomesh_liner',
    name: 'Bio-Mesh Compression Liner',
    shortTag: 'BIOM',
    slot: 'undersuit',
    layer: 0,
    offset: 0.012,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'cargo_pants',
      baseHex: '#355c5a',
      accentHex: '#1f3636',
      detailHex: '#6eb3a6',
    },
    tintColor: '#355c5a',
    armor: 0.06,
    radProtection: 0.3,
    cloBonus: 0.4,
    durability: 130,
    maxDurability: 130,
    weight: 0.9,
    storageBonus: 0,
    modifiers: { infectionResist: 0.5, bleedResist: 0.08, stealthMult: 0.95, staminaRegenMult: 1.06 },
    summary: 'Breathable antimicrobial base liner blocking spores, scratches, and noise.',
  },
  kevlar_weave_liner: {
    id: 'kevlar_weave_liner',
    name: 'Aramid Cut-Resistant Liner',
    shortTag: 'ARAM',
    slot: 'undersuit',
    layer: 0,
    offset: 0.013,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'kevlar_rig',
      baseHex: '#4b5057',
      accentHex: '#2b2f35',
      detailHex: '#8d969f',
    },
    tintColor: '#4b5057',
    armor: 0.14,
    radProtection: 0.08,
    cloBonus: 0.32,
    durability: 165,
    maxDurability: 165,
    weight: 1.8,
    storageBonus: 0,
    modifiers: { bleedResist: 0.2, speedMult: 0.99 },
    summary: 'Flexible aramid mesh worn under clothing (+14% armor, -20% bleed chance).',
  },
  neoprene_dive_skin: {
    id: 'neoprene_dive_skin',
    name: 'Neoprene Wet-Weather Skinsuit',
    shortTag: 'NEOP',
    slot: 'undersuit',
    layer: 0,
    offset: 0.013,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'hazmat_suit',
      baseHex: '#263842',
      accentHex: '#18242b',
      detailHex: '#3fa3a8',
    },
    tintColor: '#263842',
    armor: 0.05,
    radProtection: 0.18,
    cloBonus: 0.72,
    durability: 120,
    maxDurability: 120,
    weight: 1.3,
    storageBonus: 0,
    modifiers: { coldResist: 0.24, stealthMult: 0.94 },
    summary: 'Closed-cell waterproof skinsuit keeping body heat intact across creeks and rain.',
  },
  fleece_base_layer: {
    id: 'fleece_base_layer',
    name: 'Backcountry Fleece Base Layer',
    shortTag: 'FLCE',
    slot: 'undersuit',
    layer: 0,
    offset: 0.012,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'hemp_weave',
      baseHex: '#5a634c',
      accentHex: '#3f4535',
      detailHex: '#8d967b',
    },
    tintColor: '#5a634c',
    armor: 0.03,
    radProtection: 0.04,
    cloBonus: 0.85,
    durability: 105,
    maxDurability: 105,
    weight: 0.75,
    storageBonus: 0,
    modifiers: { coldResist: 0.18, staminaRegenMult: 1.07, stealthMult: 0.96 },
    summary: 'Warm breathable fleece improving endurance recovery in cool ridge air.',
  },
  nomex_flight_liner: {
    id: 'nomex_flight_liner',
    name: 'Nomex Fire-Retardant Undersuit',
    shortTag: 'NOMX',
    slot: 'undersuit',
    layer: 0,
    offset: 0.013,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'cargo_pants',
      baseHex: '#545f50',
      accentHex: '#2f362c',
      detailHex: '#d49448',
    },
    tintColor: '#545f50',
    armor: 0.09,
    radProtection: 0.22,
    cloBonus: 0.55,
    durability: 155,
    maxDurability: 155,
    weight: 1.5,
    storageBonus: 0,
    modifiers: { bleedResist: 0.1, coldResist: 0.14, speedMult: 1.02 },
    summary: 'Aviation flame-barrier undersuit offering durable heat, ash, and abrasion protection.',
  },
  hemp_base_garment: {
    id: 'hemp_base_garment',
    name: 'Woven Hemp Field Liner',
    shortTag: 'HMPU',
    slot: 'undersuit',
    layer: 0,
    offset: 0.011,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'hemp_weave',
      baseHex: '#8d8462',
      accentHex: '#635c43',
      detailHex: '#aba078',
    },
    tintColor: '#8d8462',
    armor: 0.03,
    radProtection: 0.06,
    cloBonus: 0.45,
    durability: 85,
    maxDurability: 85,
    weight: 0.6,
    storageBonus: 0,
    modifiers: { coldResist: 0.1, bleedResist: 0.05 },
    summary: 'Early-game hand-woven hemp undersuit adding light warmth and scratch protection.',
  },
  rad_scrub_suit: {
    id: 'rad_scrub_suit',
    name: 'Lead-Apron Clinical Scrubs',
    shortTag: 'SCRB',
    slot: 'undersuit',
    layer: 0,
    offset: 0.012,
    affectedParts: ['torso', 'armL', 'armR', 'legL', 'legR'],
    texture: {
      pattern: 'hazmat_suit',
      baseHex: '#68989c',
      accentHex: '#3f5f63',
      detailHex: '#d9dfe0',
    },
    tintColor: '#68989c',
    armor: 0.06,
    radProtection: 0.55,
    cloBonus: 0.3,
    durability: 115,
    maxDurability: 115,
    weight: 2.1,
    storageBonus: 0,
    modifiers: { infectionResist: 0.32, bleedResist: 0.1, healBonusMult: 1.1 },
    summary: 'Hospital X-ray lead apron & scrubs blocking 55% radiation and aiding sterile care.',
  },

  // ---- OUTER ARMOR / VEST LAYER (Layer 2 armor) ----
  sheriff_kevlar: {
    id: 'sheriff_kevlar',
    name: 'County Sheriff Kevlar Vest',
    shortTag: 'KVLR',
    slot: 'vest',
    layer: 2,
    offset: 0.062,
    affectedParts: ['torso'],
    texture: {
      pattern: 'kevlar_rig',
      baseHex: '#283447',
      accentHex: '#1a2230',
      detailHex: '#d4b45e',
      trimHex: '#42526b',
    },
    tintColor: '#283447',
    armor: 0.34,
    radProtection: 0.12,
    cloBonus: 0.35,
    durability: 180,
    maxDurability: 180,
    weight: 3.2,
    storageBonus: 2,
    modifiers: { bleedResist: 0.25 },
    summary: 'Ballistic sheriff vest with brass badge & front mag pouches (+2 slots).',
    legacyArmorTier: 'kevlar_vest',
  },
  guard_plate: {
    id: 'guard_plate',
    name: 'Vault Ceramic Plate Carrier',
    shortTag: 'PLTE',
    slot: 'vest',
    layer: 2,
    offset: 0.068,
    affectedParts: ['torso'],
    texture: {
      pattern: 'plate_carrier',
      baseHex: '#475240',
      accentHex: '#293024',
      detailHex: '#8d9276',
      trimHex: '#63705a',
    },
    tintColor: '#475240',
    armor: 0.48,
    radProtection: 0.22,
    cloBonus: 0.45,
    durability: 240,
    maxDurability: 240,
    weight: 5.1,
    storageBonus: 2,
    modifiers: { bleedResist: 0.38, speedMult: 0.96 },
    summary: 'Heavy military ceramic plate rig from doomsday bunkers (+2 chest rig slots).',
    legacyArmorTier: 'plate_carrier',
  },

  // ---- HEAD & FACE ----
  wool_beanie: {
    id: 'wool_beanie',
    name: 'Alpine Knit Beanie',
    shortTag: 'BNIE',
    slot: 'head',
    layer: 1,
    offset: 0.032,
    affectedParts: ['head'],
    texture: {
      pattern: 'knit_beanie',
      baseHex: '#7d4935',
      accentHex: '#5a3324',
      detailHex: '#a3684c',
    },
    tintColor: '#7d4935',
    armor: 0.03,
    radProtection: 0,
    cloBonus: 0.35,
    durability: 80,
    maxDurability: 80,
    weight: 0.2,
    storageBonus: 0,
    modifiers: { coldResist: 0.2 },
    summary: 'Thick ribbed winter watch cap keeping head heat locked in blizzards.',
  },
  hard_hat: {
    id: 'hard_hat',
    name: 'Miner Safety Helmet',
    shortTag: 'HLMT',
    slot: 'head',
    layer: 2,
    offset: 0.068,
    affectedParts: ['head'],
    texture: {
      pattern: 'helmet_shell',
      baseHex: '#d49a2a',
      accentHex: '#946515',
      detailHex: '#e6ecf2',
    },
    tintColor: '#d49a2a',
    armor: 0.14,
    radProtection: 0.04,
    cloBonus: 0.15,
    durability: 140,
    maxDurability: 140,
    weight: 0.8,
    storageBonus: 0,
    modifiers: {},
    summary: 'High-impact yellow mine helmet protecting cranium from cave falls & blows.',
  },
  ballistic_helmet: {
    id: 'ballistic_helmet',
    name: 'Guardline PASGT Helmet',
    shortTag: 'KVLH',
    slot: 'head',
    layer: 2,
    offset: 0.072,
    affectedParts: ['head'],
    texture: {
      pattern: 'helmet_shell',
      baseHex: '#3e4a38',
      accentHex: '#252e22',
      detailHex: '#63725a',
    },
    tintColor: '#3e4a38',
    armor: 0.22,
    radProtection: 0.1,
    cloBonus: 0.2,
    durability: 190,
    maxDurability: 190,
    weight: 1.3,
    storageBonus: 0,
    modifiers: { bleedResist: 0.12 },
    summary: 'Kevlar combat helmet worn by National Guard containment patrols.',
  },
  bandana_mask: {
    id: 'bandana_mask',
    name: 'Sagebrush Face Bandana',
    shortTag: 'BNDA',
    slot: 'face',
    layer: 1,
    offset: 0.025,
    affectedParts: ['head'],
    texture: {
      pattern: 'face_mask',
      baseHex: '#82342e',
      accentHex: '#dcd3c0',
      detailHex: '#59201c',
    },
    tintColor: '#82342e',
    armor: 0.02,
    radProtection: 0.06,
    cloBonus: 0.18,
    durability: 70,
    maxDurability: 70,
    weight: 0.15,
    storageBonus: 0,
    modifiers: { stealthMult: 0.92, coldResist: 0.08 },
    summary: 'Folded cotton kerchief cutting ash, dust, and wind chill.',
  },
  respirator_mask: {
    id: 'respirator_mask',
    name: 'Continuity Filter Respirator',
    shortTag: 'RESP',
    slot: 'face',
    layer: 2,
    offset: 0.056,
    affectedParts: ['head'],
    texture: {
      pattern: 'face_mask',
      baseHex: '#2c3138',
      accentHex: '#7da864',
      detailHex: '#87939e',
    },
    tintColor: '#2c3138',
    armor: 0.06,
    radProtection: 0.42,
    cloBonus: 0.22,
    durability: 140,
    maxDurability: 140,
    weight: 0.65,
    storageBonus: 0,
    modifiers: {},
    summary: 'Dual-cartridge half-mask scrubbing uranium spore & reactor particulate (-42% rad).',
  },

  // ---- PANTS & BOOTS (Layer 1 clothing) ----
  worn_jeans: {
    id: 'worn_jeans',
    name: 'Worn Ranch Jeans',
    shortTag: 'JEAN',
    slot: 'pants',
    layer: 1,
    offset: 0.024,
    affectedParts: ['legL', 'legR'],
    texture: {
      pattern: 'denim_jeans',
      baseHex: '#3c526e',
      accentHex: '#2b3b52',
      detailHex: '#b48f5a',
    },
    tintColor: '#3c526e',
    armor: 0.03,
    radProtection: 0,
    cloBonus: 0.25,
    durability: 90,
    maxDurability: 90,
    weight: 0.7,
    storageBonus: 0,
    modifiers: {},
    summary: 'Sturdy faded indigo denim worn through mountain brush.',
  },
  cargo_pants: {
    id: 'cargo_pants',
    name: 'Frontier Cargo Trousers',
    shortTag: 'CRGO',
    slot: 'pants',
    layer: 1,
    offset: 0.028,
    affectedParts: ['legL', 'legR'],
    texture: {
      pattern: 'cargo_pants',
      baseHex: '#525946',
      accentHex: '#393f30',
      detailHex: '#79826a',
    },
    tintColor: '#525946',
    armor: 0.09,
    radProtection: 0.06,
    cloBonus: 0.4,
    durability: 140,
    maxDurability: 140,
    weight: 0.95,
    storageBonus: 2,
    modifiers: { bleedResist: 0.08, coldResist: 0.1 },
    summary: 'Ripstop field trousers with bellows thigh pockets (+2 grid slots).',
  },
  canvas_trousers: {
    id: 'canvas_trousers',
    name: 'Slate Canvas Trousers',
    shortTag: 'CNVS',
    slot: 'pants',
    layer: 1,
    offset: 0.025,
    affectedParts: ['legL', 'legR'],
    texture: {
      pattern: 'cargo_pants',
      baseHex: '#3f454c',
      accentHex: '#2c3036',
      detailHex: '#6c737c',
    },
    tintColor: '#3f454c',
    armor: 0.04,
    radProtection: 0,
    cloBonus: 0.28,
    durability: 100,
    maxDurability: 100,
    weight: 0.72,
    storageBonus: 0,
    modifiers: {},
    summary: 'Heavy slate duck-canvas utility pants worn by rail crews.',
  },
  work_khakis: {
    id: 'work_khakis',
    name: 'Ranch Khaki Work Pants',
    shortTag: 'KHKI',
    slot: 'pants',
    layer: 1,
    offset: 0.025,
    affectedParts: ['legL', 'legR'],
    texture: {
      pattern: 'denim_jeans',
      baseHex: '#7c6a4d',
      accentHex: '#5c4d36',
      detailHex: '#a38d68',
    },
    tintColor: '#7c6a4d',
    armor: 0.03,
    radProtection: 0,
    cloBonus: 0.24,
    durability: 92,
    maxDurability: 92,
    weight: 0.68,
    storageBonus: 0,
    modifiers: {},
    summary: 'Sun-faded tan field trousers suited for dry plains and scrub.',
  },
  trail_boots: {
    id: 'trail_boots',
    name: 'Laced Trail Boots',
    shortTag: 'BOOT',
    slot: 'boots',
    layer: 1,
    offset: 0.028,
    affectedParts: ['legL', 'legR'],
    texture: {
      pattern: 'work_boots',
      baseHex: '#573d29',
      accentHex: '#312115',
      detailHex: '#a38057',
    },
    tintColor: '#573d29',
    armor: 0.03,
    radProtection: 0,
    cloBonus: 0.25,
    durability: 110,
    maxDurability: 110,
    weight: 1.1,
    storageBonus: 0,
    modifiers: { speedMult: 1.02 },
    summary: 'Scuffed leather hiking boots built for loose scree & creek crossings.',
  },
  combat_boots: {
    id: 'combat_boots',
    name: 'Reinforced Combat Boots',
    shortTag: 'CMBT',
    slot: 'boots',
    layer: 2,
    offset: 0.038,
    affectedParts: ['legL', 'legR'],
    texture: {
      pattern: 'combat_boots',
      baseHex: '#232629',
      accentHex: '#131517',
      detailHex: '#5d6369',
    },
    tintColor: '#232629',
    armor: 0.08,
    radProtection: 0.04,
    cloBonus: 0.35,
    durability: 180,
    maxDurability: 180,
    weight: 1.5,
    storageBonus: 0,
    modifiers: { speedMult: 1.05, staminaRegenMult: 1.06 },
    summary: 'Steel-shank tactical boots improving stride stability and sprint efficiency.',
  },

  // ---- BACKPACKS (3D torso-back prop) ----
  daypack: {
    id: 'daypack',
    name: 'Canvas Trail Daypack',
    shortTag: 'DYPK',
    slot: 'backpack',
    layer: 0,
    offset: 0,
    affectedParts: ['back'],
    texture: {
      pattern: 'backpack_shell',
      baseHex: '#7d6847',
      accentHex: '#4f3f29',
      detailHex: '#b39562',
    },
    tintColor: '#7d6847',
    armor: 0.02,
    radProtection: 0,
    cloBonus: 0.05,
    durability: 120,
    maxDurability: 120,
    weight: 0.9,
    storageBonus: 6,
    modifiers: {},
    summary: 'Waxed Ridge canvas pack adding +6 grid slots (18 base total).',
    legacyBackpackTier: 'daypack',
    backpackVisualTier: 'daypack',
  },
  hemp_rucksack: {
    id: 'hemp_rucksack',
    name: 'Woven Hemp Rucksack',
    shortTag: 'RUCK',
    slot: 'backpack',
    layer: 0,
    offset: 0,
    affectedParts: ['back'],
    texture: {
      pattern: 'backpack_shell',
      baseHex: '#6c794c',
      accentHex: '#485231',
      detailHex: '#a19d70',
    },
    tintColor: '#6c794c',
    armor: 0.03,
    radProtection: 0,
    cloBonus: 0.08,
    durability: 135,
    maxDurability: 135,
    weight: 1.1,
    storageBonus: 8,
    modifiers: {},
    summary: 'Hand-stitched hemp frame sack expanding backpack storage by +8 slots.',
    legacyBackpackTier: 'hemp_rucksack',
    backpackVisualTier: 'hemp_rucksack',
  },
  tactical_pack: {
    id: 'tactical_pack',
    name: 'Guard Tactical Pack',
    shortTag: 'TACT',
    slot: 'backpack',
    layer: 0,
    offset: 0,
    affectedParts: ['back'],
    texture: {
      pattern: 'backpack_shell',
      baseHex: '#48543d',
      accentHex: '#283021',
      detailHex: '#8a9276',
    },
    tintColor: '#48543d',
    armor: 0.05,
    radProtection: 0.04,
    cloBonus: 0.1,
    durability: 180,
    maxDurability: 180,
    weight: 1.5,
    storageBonus: 12,
    modifiers: { staminaRegenMult: 1.04 },
    summary: 'Modular olive drab patrol pack with padded hip belt (+12 slots).',
    legacyBackpackTier: 'tactical_pack',
    backpackVisualTier: 'tactical_pack',
  },
  alpine_pack: {
    id: 'alpine_pack',
    name: 'Expedition Alpine Pack',
    shortTag: 'ALPN',
    slot: 'backpack',
    layer: 0,
    offset: 0,
    affectedParts: ['back'],
    texture: {
      pattern: 'backpack_shell',
      baseHex: '#a34a2d',
      accentHex: '#40342e',
      detailHex: '#d4a652',
    },
    tintColor: '#a34a2d',
    armor: 0.06,
    radProtection: 0.05,
    cloBonus: 0.15,
    durability: 220,
    maxDurability: 220,
    weight: 2.0,
    storageBonus: 20,
    modifiers: { staminaRegenMult: 1.06 },
    summary: 'High-capacity ridge frame pack salvaged from vaults (+20 slots!).',
    legacyBackpackTier: 'alpine_pack',
    backpackVisualTier: 'alpine_pack',
  },

  // ---- WATCH (3D wristwatch + HUD clock unlock) ----
  field_wristwatch: {
    id: 'field_wristwatch',
    name: 'Field Wristwatch',
    shortTag: 'WTCH',
    slot: 'watch',
    layer: 0,
    offset: 0,
    affectedParts: ['wristL'],
    texture: {
      pattern: 'wristwatch',
      baseHex: '#2e2b26',
      accentHex: '#d4b262',
      detailHex: '#f2e8cf',
    },
    tintColor: '#d4b262',
    armor: 0,
    radProtection: 0,
    cloBonus: 0,
    durability: 200,
    maxDurability: 200,
    weight: 0.1,
    storageBonus: 0,
    modifiers: {},
    summary: 'Luminous tritium frontier watch — shows exact time, day & moon phase on your HUD & wrist.',
  },

  // ---- TERRARIA-STYLE TRINKETS (4 equipable accessory slots, unique active/passive perks) ----
  brass_compass: {
    id: 'brass_compass',
    name: 'Surveyor Brass Compass',
    shortTag: 'CMPS',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#c89b44',
      accentHex: '#7c5c20',
      detailHex: '#e66348',
    },
    tintColor: '#c89b44',
    armor: 0,
    radProtection: 0,
    cloBonus: 0,
    durability: 100,
    maxDurability: 100,
    weight: 0.15,
    storageBonus: 0,
    modifiers: { speedMult: 1.05, staminaRegenMult: 1.08, compassAssist: true },
    summary: 'Pocket brass transit (+5% speed, +8% stamina regen, unlocks compass heading readout).',
  },
  elk_talisman: {
    id: 'elk_talisman',
    name: 'Carved Elk Antler Charm',
    shortTag: 'ELK',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#cfc3ad',
      accentHex: '#6b533b',
      detailHex: '#7ea86e',
    },
    tintColor: '#cfc3ad',
    armor: 0.02,
    radProtection: 0,
    cloBonus: 0.2,
    durability: 100,
    maxDurability: 100,
    weight: 0.1,
    storageBonus: 0,
    modifiers: { bleedResist: 0.18, stealthMult: 0.88, coldResist: 0.1, predatorWardMult: 0.82 },
    summary: 'Hand-carved antler charm (+2% armor, -18% bleed, -12% noise, calmer predators).',
  },
  miners_charm: {
    id: 'miners_charm',
    name: "Silver Miner's Belt Pouch",
    shortTag: 'POCH',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#73654e',
      accentHex: '#b2b8c0',
      detailHex: '#d4b464',
    },
    tintColor: '#98a1ab',
    armor: 0,
    radProtection: 0,
    cloBonus: 0,
    durability: 100,
    maxDurability: 100,
    weight: 0.25,
    storageBonus: 2,
    modifiers: { staminaRegenMult: 1.1, miningSpeedMult: 1.15 },
    summary: 'Clip-on canvas utility pouch (+2 slots, +10% stamina regen, +15% mining speed).',
  },
  lead_locket: {
    id: 'lead_locket',
    name: 'Lead-Lined Dosimeter Locket',
    shortTag: 'DOSI',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#5c6670',
      accentHex: '#92c96b',
      detailHex: '#d4d8dc',
    },
    tintColor: '#769182',
    armor: 0.02,
    radProtection: 0.18,
    cloBonus: 0.1,
    durability: 100,
    maxDurability: 100,
    weight: 0.25,
    storageBonus: 0,
    modifiers: { coldResist: 0.08, dosimeter: true },
    summary: 'Vault dosimeter locket (-18% rad, +2% armor, live ambient rad readout without Geiger).',
  },
  rabbit_foot_charm: {
    id: 'rabbit_foot_charm',
    name: "Lucky Rabbit's Foot",
    shortTag: 'LUCK',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#ccbda5',
      accentHex: '#8d6e4c',
      detailHex: '#c8a23e',
    },
    tintColor: '#ccbda5',
    armor: 0,
    radProtection: 0,
    cloBonus: 0.05,
    durability: 90,
    maxDurability: 90,
    weight: 0.08,
    storageBonus: 0,
    modifiers: { speedMult: 1.04, staminaRegenMult: 1.08, lootLuckBonus: 0.18 },
    summary: 'Bound fur talisman (+4% speed, +8% stamina regen, +18% rare loot find chance).',
  },
  bone_whistle: {
    id: 'bone_whistle',
    name: 'Carved Bone Trail Whistle',
    shortTag: 'WHSL',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#dcd3bf',
      accentHex: '#7d694f',
      detailHex: '#4f6343',
    },
    tintColor: '#dcd3bf',
    armor: 0,
    radProtection: 0,
    cloBonus: 0.05,
    durability: 100,
    maxDurability: 100,
    weight: 0.08,
    storageBonus: 0,
    modifiers: { stealthMult: 0.9, predatorWardMult: 0.72, staminaRegenMult: 1.06 },
    summary: 'High-pitch antler whistle warding wolves/spiders (-28% aggro range, -10% noise).',
  },
  copper_ground_strap: {
    id: 'copper_ground_strap',
    name: 'Copper Grounding Bracelet',
    shortTag: 'COPR',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#b87346',
      accentHex: '#6c4023',
      detailHex: '#6eb3a6',
    },
    tintColor: '#b87346',
    armor: 0.01,
    radProtection: 0.06,
    cloBonus: 0,
    durability: 120,
    maxDurability: 120,
    weight: 0.14,
    storageBonus: 0,
    modifiers: { infectionResist: 0.18, miningSpeedMult: 1.08 },
    summary: 'Braided copper band reducing infection risk (-18%) and rad (-6%) with +8% swing speed.',
  },
  triage_dog_tag: {
    id: 'triage_dog_tag',
    name: 'Ranger Medic Dog Tag',
    shortTag: 'MDIC',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#9ba6b0',
      accentHex: '#b83c3c',
      detailHex: '#e8edf0',
    },
    tintColor: '#9ba6b0',
    armor: 0.01,
    radProtection: 0,
    cloBonus: 0,
    durability: 120,
    maxDurability: 120,
    weight: 0.09,
    storageBonus: 0,
    modifiers: { bleedResist: 0.16, healBonusMult: 1.25 },
    summary: 'Stamped field-medic tag (+25% bandage/medical healing potency, -16% bleed).',
  },
  flint_striker_fob: {
    id: 'flint_striker_fob',
    name: 'Brass Flint Striker Fob',
    shortTag: 'STRK',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#b08e3e',
      accentHex: '#3c4045',
      detailHex: '#e07a32',
    },
    tintColor: '#b08e3e',
    armor: 0,
    radProtection: 0,
    cloBonus: 0.25,
    durability: 110,
    maxDurability: 110,
    weight: 0.16,
    storageBonus: 0,
    modifiers: { coldResist: 0.15, fireCraftSpeedMult: 1.25 },
    summary: 'Keychain ferro-rod striker (+15% cold resist, +0.25 warmth, +25% faster hearth warmth).',
  },
  watchmakers_loupe: {
    id: 'watchmakers_loupe',
    name: "Brass Watchmaker's Loupe",
    shortTag: 'LOUP',
    slot: 'trinket',
    layer: 0,
    offset: 0,
    affectedParts: [],
    texture: {
      pattern: 'trinket_charm',
      baseHex: '#c4a152',
      accentHex: '#333b42',
      detailHex: '#92d2f0',
    },
    tintColor: '#c4a152',
    armor: 0,
    radProtection: 0,
    cloBonus: 0,
    durability: 100,
    maxDurability: 100,
    weight: 0.12,
    storageBonus: 0,
    modifiers: { reloadSpeedMult: 1.2, lootLuckBonus: 0.08 },
    summary: 'Precision jewelers lens (+20% reload speed, +8% rare salvage find chance).',
  },

  // ── EXTENDED IRON ASHFALL ARMOR, CLOTHING, HELMETS & PACKS (UNIQUE TEXTURES) ──
  work_shirt: {
    id: 'work_shirt', name: 'Canvas Work Shirt', shortTag: 'WSH', slot: 'jacket', layer: 1, offset: 0.004,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: { pattern: 'hemp_weave', baseHex: '#5c6b78', accentHex: '#38424a', detailHex: '#8d9aa4' },
    tintColor: '#5c6b78', armor: 0.05, radProtection: 0.02, cloBonus: 0.35, durability: 90, maxDurability: 90, weight: 0.55, storageBonus: 0,
    modifiers: { coldResist: 0.05 }, summary: 'Breathable cotton work shirt with light abrasion protection.',
  },
  quilted_jacket: {
    id: 'quilted_jacket', name: 'Quilted Jacket', shortTag: 'QJK', slot: 'jacket', layer: 1, offset: 0.008,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: { pattern: 'quilted_diamond', baseHex: '#4c5942', accentHex: '#2e3628', detailHex: '#6c7c5e' },
    tintColor: '#4c5942', armor: 0.12, radProtection: 0.04, cloBonus: 0.65, durability: 120, maxDurability: 120, weight: 1.15, storageBonus: 0,
    modifiers: { coldResist: 0.18, bleedResist: 0.08 }, summary: 'Diamond-stitched padded jacket insulating against wind and slashes.',
  },
  insulated_parka: {
    id: 'insulated_parka', name: 'Insulated Alpine Parka', shortTag: 'PRK', slot: 'jacket', layer: 1, offset: 0.012,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: { pattern: 'parka_insulated', baseHex: '#7d3a2c', accentHex: '#422018', detailHex: '#d8d0be' },
    tintColor: '#7d3a2c', armor: 0.11, radProtection: 0.05, cloBonus: 1.05, durability: 130, maxDurability: 130, weight: 1.5, storageBonus: 0,
    modifiers: { coldResist: 0.34, speedMult: 0.98 }, summary: 'Heavy fur-trimmed crimson parka built for high-altitude freezes.',
  },
  rain_poncho: {
    id: 'rain_poncho', name: 'Waterproof Rain Poncho', shortTag: 'PNC', slot: 'jacket', layer: 1, offset: 0.01,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: { pattern: 'rain_shell', baseHex: '#596b59', accentHex: '#333d33', detailHex: '#849e84' },
    tintColor: '#596b59', armor: 0.04, radProtection: 0.08, cloBonus: 0.28, durability: 85, maxDurability: 85, weight: 0.45, storageBonus: 0,
    modifiers: { stealthMult: 0.95, infectionResist: 0.1 }, waterproof: true, summary: 'Rubberized weather shell shedding cold rain and ash.',
  },
  ghillie_brush_wrap: {
    id: 'ghillie_brush_wrap', name: 'Ghillie Brush Wrap', shortTag: 'GHL', slot: 'jacket', layer: 1, offset: 0.014,
    affectedParts: ['torso', 'armL', 'armR'],
    texture: { pattern: 'ghillie_camo', baseHex: '#4f5e3e', accentHex: '#303b25', detailHex: '#7c8755' },
    tintColor: '#4f5e3e', armor: 0.05, radProtection: 0.02, cloBonus: 0.38, durability: 80, maxDurability: 80, weight: 0.95, storageBonus: 0,
    modifiers: { stealthMult: 0.72 }, summary: 'Layered burlap & pine-brush camo dramatically lowering visibility.',
  },
  leather_chaps: {
    id: 'leather_chaps', name: 'Reinforced Leather Chaps', shortTag: 'CHP', slot: 'pants', layer: 1, offset: 0.008,
    affectedParts: ['legL', 'legR'],
    texture: { pattern: 'brigandine_stud', baseHex: '#6e452b', accentHex: '#3f2718', detailHex: '#b39562' },
    tintColor: '#6e452b', armor: 0.12, radProtection: 0.04, cloBonus: 0.42, durability: 140, maxDurability: 140, weight: 1.4, storageBonus: 0,
    modifiers: { bleedResist: 0.18, coldResist: 0.12 }, summary: 'Heavy saddle-leather leg guards stopping bites and brush cuts.',
  },
  padded_rawhide_vest: {
    id: 'padded_rawhide_vest', name: 'Padded Rawhide Vest', shortTag: 'RHV', slot: 'vest', layer: 2, offset: 0.022,
    affectedParts: ['torso'],
    texture: { pattern: 'leather_duster', baseHex: '#8d6448', accentHex: '#4f3726', detailHex: '#c49d74' },
    tintColor: '#8d6448', armor: 0.14, radProtection: 0.03, cloBonus: 0.35, durability: 120, maxDurability: 120, weight: 1.8, storageBonus: 0,
    modifiers: { bleedResist: 0.12 }, armorClass: 1, summary: 'Laced rawhide vest offering Class 1 bite and slash mitigation.',
  },
  quilted_gambeson: {
    id: 'quilted_gambeson', name: 'Quilted Gambeson', shortTag: 'GMB', slot: 'vest', layer: 2, offset: 0.024,
    affectedParts: ['torso'],
    texture: { pattern: 'quilted_diamond', baseHex: '#635c4d', accentHex: '#38342b', detailHex: '#948b76' },
    tintColor: '#635c4d', armor: 0.18, radProtection: 0.04, cloBonus: 0.55, durability: 145, maxDurability: 145, weight: 2.3, storageBonus: 0,
    modifiers: { bleedResist: 0.16, coldResist: 0.14 }, armorClass: 2, summary: 'Multi-ply stuffed linen gambeson built to absorb blunt blows.',
  },
  scrap_tire_cuirass: {
    id: 'scrap_tire_cuirass', name: 'Scrap Tire Cuirass', shortTag: 'STC', slot: 'vest', layer: 2, offset: 0.028,
    affectedParts: ['torso'],
    texture: { pattern: 'tire_tread', baseHex: '#33363b', accentHex: '#595f66', detailHex: '#8f6b49' },
    tintColor: '#33363b', armor: 0.22, radProtection: 0.06, cloBonus: 0.22, durability: 165, maxDurability: 165, weight: 3.1, storageBonus: 0,
    modifiers: { bleedResist: 0.2, speedMult: 0.98 }, armorClass: 2, summary: 'Bolted radial-tire armor plates with rough serrated grip.',
  },
  leather_brigandine: {
    id: 'leather_brigandine', name: 'Riveted Leather Brigandine', shortTag: 'BRG', slot: 'vest', layer: 2, offset: 0.028,
    affectedParts: ['torso'],
    texture: { pattern: 'brigandine_stud', baseHex: '#5c3c28', accentHex: '#332015', detailHex: '#a5b0b8' },
    tintColor: '#5c3c28', armor: 0.28, radProtection: 0.06, cloBonus: 0.34, durability: 190, maxDurability: 190, weight: 3.6, storageBonus: 0,
    modifiers: { bleedResist: 0.26, speedMult: 0.97 }, armorClass: 3, summary: 'Steel-studded brigandine balancing strong Class 3 defense with mobility.',
  },
  riot_vest: {
    id: 'riot_vest', name: 'Riot Control Vest', shortTag: 'ROT', slot: 'vest', layer: 2, offset: 0.03,
    affectedParts: ['torso'],
    texture: { pattern: 'riot_plate', baseHex: '#2c3238', accentHex: '#59636c', detailHex: '#92a2b0' },
    tintColor: '#2c3238', armor: 0.31, radProtection: 0.08, cloBonus: 0.25, durability: 210, maxDurability: 210, weight: 4.1, storageBonus: 0,
    modifiers: { bleedResist: 0.28, speedMult: 0.95 }, armorClass: 3, summary: 'Ribbed polycarbonate law-enforcement torso shell with shoulder tabs.',
  },
  boiler_plate_rig: {
    id: 'boiler_plate_rig', name: 'Boiler-Plate Rig', shortTag: 'BPR', slot: 'vest', layer: 2, offset: 0.032,
    affectedParts: ['torso'],
    texture: { pattern: 'riveted_steel', baseHex: '#524f4c', accentHex: '#8d6447', detailHex: '#b8b2a6' },
    tintColor: '#524f4c', armor: 0.34, radProtection: 0.14, cloBonus: 0.18, durability: 230, maxDurability: 230, weight: 5.2, storageBonus: 0,
    modifiers: { bleedResist: 0.32, speedMult: 0.92 }, armorClass: 3, summary: 'Salvaged furnace steel riveted over heavy harness straps.',
  },
  ceramic_plate_carrier: {
    id: 'ceramic_plate_carrier', name: 'Ceramic Plate Carrier', shortTag: 'CPC', slot: 'vest', layer: 2, offset: 0.03,
    affectedParts: ['torso'],
    texture: { pattern: 'ceramic_hex', baseHex: '#565c48', accentHex: '#2e3326', detailHex: '#9fa888' },
    tintColor: '#565c48', armor: 0.38, radProtection: 0.08, cloBonus: 0.22, durability: 220, maxDurability: 220, weight: 4.5, storageBonus: 0,
    modifiers: { bleedResist: 0.34, speedMult: 0.95 }, armorClass: 4, summary: 'NIJ Level IV silicon-carbide chest rig in olive tactical webbing.',
  },
  welded_steel_breastplate: {
    id: 'welded_steel_breastplate', name: 'Welded Steel Breastplate', shortTag: 'WSB', slot: 'vest', layer: 2, offset: 0.034,
    affectedParts: ['torso'],
    texture: { pattern: 'riveted_steel', baseHex: '#464d54', accentHex: '#737d85', detailHex: '#d2dae0' },
    tintColor: '#464d54', armor: 0.41, radProtection: 0.16, cloBonus: 0.12, durability: 260, maxDurability: 260, weight: 6.2, storageBonus: 0,
    modifiers: { bleedResist: 0.38, speedMult: 0.9 }, armorClass: 4, summary: 'Brushed seam-welded armor plate stopping high-velocity rifle rounds.',
  },
  composite_patrol_armor: {
    id: 'composite_patrol_armor', name: 'Composite Patrol Armor', shortTag: 'CPA', slot: 'vest', layer: 2, offset: 0.034,
    affectedParts: ['torso'],
    texture: { pattern: 'ceramic_hex', baseHex: '#3f474d', accentHex: '#6c757d', detailHex: '#74a8c4' },
    tintColor: '#3f474d', armor: 0.46, radProtection: 0.14, cloBonus: 0.24, durability: 270, maxDurability: 270, weight: 5.4, storageBonus: 0,
    modifiers: { bleedResist: 0.42, speedMult: 0.92 }, armorClass: 5, summary: 'Slate-blue ballistic laminate patrol rig with high-tier trauma backing.',
  },
  exclusion_hardplate_rig: {
    id: 'exclusion_hardplate_rig', name: 'Exclusion Hard-Plate Rig', shortTag: 'EHP', slot: 'vest', layer: 2, offset: 0.036,
    affectedParts: ['torso'],
    texture: { pattern: 'exclusion_gold', baseHex: '#3b3d38', accentHex: '#b89438', detailHex: '#f0d67a' },
    tintColor: '#3b3d38', armor: 0.52, radProtection: 0.32, cloBonus: 0.28, durability: 310, maxDurability: 310, weight: 6.8, storageBonus: 0,
    modifiers: { bleedResist: 0.48, infectionResist: 0.2, speedMult: 0.89 }, armorClass: 6, summary: 'Class 6 tungsten-ceramic Ashfall containment rig with gold hazard trim.',
  },
  cloth_cap: {
    id: 'cloth_cap', name: 'Cloth Cap', shortTag: 'CAP', slot: 'head', layer: 2, offset: 0.02,
    affectedParts: ['head'],
    texture: { pattern: 'knit_beanie', baseHex: '#5c584f', accentHex: '#38352f', detailHex: '#8d887b' },
    tintColor: '#5c584f', armor: 0.02, radProtection: 0.01, cloBonus: 0.14, durability: 60, maxDurability: 60, weight: 0.18, storageBonus: 0,
    modifiers: { coldResist: 0.08 }, summary: 'Lightweight canvas field cap shielding eyes from sun glare.',
  },
  welding_mask: {
    id: 'welding_mask', name: 'Welding Mask', shortTag: 'WLM', slot: 'face', layer: 2, offset: 0.032,
    affectedParts: ['head'],
    texture: { pattern: 'welding_visor', baseHex: '#383c40', accentHex: '#1f2326', detailHex: '#528099' },
    tintColor: '#383c40', armor: 0.12, radProtection: 0.08, cloBonus: 0.12, durability: 160, maxDurability: 160, weight: 1.15, storageBonus: 0,
    modifiers: { bleedResist: 0.1 }, armorClass: 2, summary: 'Flip-down steel visor protecting the face from sparks and shrapnel.',
  },
  motorcycle_helmet: {
    id: 'motorcycle_helmet', name: 'Motorcycle Helmet', shortTag: 'MCH', slot: 'head', layer: 2, offset: 0.038,
    affectedParts: ['head'],
    texture: { pattern: 'moto_shell', baseHex: '#3b4248', accentHex: '#8d362c', detailHex: '#d9dfe6' },
    tintColor: '#3b4248', armor: 0.16, radProtection: 0.06, cloBonus: 0.24, durability: 170, maxDurability: 170, weight: 1.45, storageBonus: 0,
    modifiers: { coldResist: 0.14, bleedResist: 0.12 }, armorClass: 2, summary: 'Red-striped full-shell highway helmet with tinted visor band.',
  },
  steel_kettle_helm: {
    id: 'steel_kettle_helm', name: 'Steel Kettle Helm', shortTag: 'KTH', slot: 'head', layer: 2, offset: 0.04,
    affectedParts: ['head'],
    texture: { pattern: 'kettle_helm', baseHex: '#596066', accentHex: '#33383d', detailHex: '#b8c2cc' },
    tintColor: '#596066', armor: 0.21, radProtection: 0.06, cloBonus: 0.1, durability: 200, maxDurability: 200, weight: 1.75, storageBonus: 0,
    modifiers: { bleedResist: 0.14 }, armorClass: 3, summary: 'Wide-brimmed hammered steel pot helm deflecting overhead strikes.',
  },
  ballistic_highcut_helmet: {
    id: 'ballistic_highcut_helmet', name: 'Ballistic High-Cut Helmet', shortTag: 'BHC', slot: 'head', layer: 2, offset: 0.042,
    affectedParts: ['head'],
    texture: { pattern: 'ceramic_hex', baseHex: '#4f5646', accentHex: '#2c3027', detailHex: '#98a686' },
    tintColor: '#4f5646', armor: 0.25, radProtection: 0.1, cloBonus: 0.25, durability: 220, maxDurability: 220, weight: 1.4, storageBonus: 0,
    modifiers: { bleedResist: 0.18, infectionResist: 0.08 }, armorClass: 4, summary: 'High-cut ranger ballistic helmet with NVG shroud mount.',
  },
  dual_filter_respirator: {
    id: 'dual_filter_respirator', name: 'Dual-Filter Respirator', shortTag: 'RSP', slot: 'face', layer: 2, offset: 0.03,
    affectedParts: ['head'],
    texture: { pattern: 'face_mask', baseHex: '#353a3e', accentHex: '#737d85', detailHex: '#47b8c4' },
    tintColor: '#353a3e', armor: 0.06, radProtection: 0.55, cloBonus: 0.2, durability: 130, maxDurability: 130, weight: 0.75, storageBonus: 0,
    modifiers: { infectionResist: 0.55 }, requiresFilter: true, summary: 'Twin-canister sealed mask blocking ashfall dust and rad particulates.',
  },
  tactical_gasmask: {
    id: 'tactical_gasmask', name: 'Tactical Field Gas Mask', shortTag: 'MSK', slot: 'face', layer: 2, offset: 0.034,
    affectedParts: ['head'],
    texture: { pattern: 'face_mask', baseHex: '#232724', accentHex: '#4e5946', detailHex: '#7aa6b8' },
    tintColor: '#232724', armor: 0.09, radProtection: 0.68, cloBonus: 0.24, durability: 165, maxDurability: 165, weight: 0.85, storageBonus: 0,
    modifiers: { infectionResist: 0.68, bleedResist: 0.04 }, requiresFilter: true, summary: 'Full-face rubber gas mask with tinted polycarbonate lenses (-68% rad).',
  },
  vault_gasmask_cbrn: {
    id: 'vault_gasmask_cbrn', name: 'CBRN Vault Respirator', shortTag: 'CBRN', slot: 'face', layer: 2, offset: 0.036,
    affectedParts: ['head'],
    texture: { pattern: 'face_mask', baseHex: '#1d2226', accentHex: '#d49a2a', detailHex: '#5be0e8' },
    tintColor: '#1d2226', armor: 0.12, radProtection: 0.88, cloBonus: 0.3, durability: 220, maxDurability: 220, weight: 0.95, storageBonus: 0,
    modifiers: { infectionResist: 0.85, bleedResist: 0.06 }, requiresFilter: true, summary: 'Sealed subterranean CBRN gas mask with dual scrubbers (-88% rad).',
  },
  nvg_goggles: {
    id: 'nvg_goggles', name: 'PVS-31 Night Vision Goggles', shortTag: 'NVG', slot: 'face', layer: 2, offset: 0.036,
    affectedParts: ['head'],
    texture: { pattern: 'helmet_shell', baseHex: '#1f2622', accentHex: '#3f4a43', detailHex: '#46ff87' },
    tintColor: '#23382a', armor: 0.05, radProtection: 0.0, cloBonus: 0.12, durability: 180, maxDurability: 180, weight: 0.55, storageBonus: 0,
    modifiers: { stealthMult: 0.94 }, summary: 'Dual-tube Gen-3 phosphor NVGs. Press [N] or hold [Y] to toggle.',
  },
  hiking_boots: {
    id: 'hiking_boots', name: 'Hiking Boots', shortTag: 'HKB', slot: 'boots', layer: 1, offset: 0.008,
    affectedParts: ['legL', 'legR'],
    texture: { pattern: 'work_boots', baseHex: '#6e4e35', accentHex: '#38291d', detailHex: '#b38b59' },
    tintColor: '#6e4e35', armor: 0.05, radProtection: 0.04, cloBonus: 0.35, durability: 135, maxDurability: 135, weight: 1.1, storageBonus: 0,
    modifiers: { speedMult: 1.04, staminaRegenMult: 1.05 }, summary: 'Ankle-support ridge boots built for long talus approaches.',
  },
  steel_toe_boots: {
    id: 'steel_toe_boots', name: 'Steel-Toe Industrial Boots', shortTag: 'STB', slot: 'boots', layer: 1, offset: 0.01,
    affectedParts: ['legL', 'legR'],
    texture: { pattern: 'riveted_steel', baseHex: '#3b3835', accentHex: '#73797e', detailHex: '#c2cbd4' },
    tintColor: '#3b3835', armor: 0.1, radProtection: 0.08, cloBonus: 0.3, durability: 190, maxDurability: 190, weight: 1.75, storageBonus: 0,
    modifiers: { bleedResist: 0.1, infectionResist: 0.12 }, summary: 'Armored-toe industrial boots with loud metallic footfalls.',
  },
  rubber_marsh_boots: {
    id: 'rubber_marsh_boots', name: 'Rubber Marsh Boots', shortTag: 'RMB', slot: 'boots', layer: 1, offset: 0.01,
    affectedParts: ['legL', 'legR'],
    texture: { pattern: 'rain_shell', baseHex: '#424d3e', accentHex: '#252b23', detailHex: '#6d8267' },
    tintColor: '#424d3e', armor: 0.05, radProtection: 0.14, cloBonus: 0.28, durability: 145, maxDurability: 145, weight: 1.45, storageBonus: 0,
    modifiers: { infectionResist: 0.35, stealthMult: 0.96 }, waterproof: true, summary: 'Knee-high waterproof boots blocking bog rot and toxic puddles.',
  },
  bandolier: {
    id: 'bandolier', name: 'Leather Bandolier', shortTag: 'BND', slot: 'backpack', layer: 2, offset: 0.02,
    affectedParts: ['back'],
    texture: { pattern: 'leather_duster', baseHex: '#6c482e', accentHex: '#c49d4b', detailHex: '#e6c873' },
    tintColor: '#6c482e', armor: 0.03, radProtection: 0, cloBonus: 0.08, durability: 120, maxDurability: 120, weight: 0.55, storageBonus: 4,
    modifiers: { reloadSpeedMult: 1.08 }, backpackVisualTier: 'daypack', summary: 'Cross-chest brass-loop bandolier adding +4 slots and brisk reloads.',
  },
  scrap_chest_rig: {
    id: 'scrap_chest_rig', name: 'Scrap Chest Rig', shortTag: 'SCR', slot: 'backpack', layer: 2, offset: 0.02,
    affectedParts: ['back'],
    texture: { pattern: 'backpack_shell', baseHex: '#595e4c', accentHex: '#33362b', detailHex: '#8f967a' },
    tintColor: '#595e4c', armor: 0.06, radProtection: 0.02, cloBonus: 0.15, durability: 130, maxDurability: 130, weight: 1.2, storageBonus: 6,
    modifiers: {}, backpackVisualTier: 'daypack', summary: 'Stitched field harness adding +6 inventory slots.',
  },
  leather_satchel: {
    id: 'leather_satchel', name: 'Leather Satchel', shortTag: 'STC', slot: 'backpack', layer: 2, offset: 0.022,
    affectedParts: ['back'],
    texture: { pattern: 'leather_duster', baseHex: '#7d4f30', accentHex: '#4a2e1c', detailHex: '#bd9253' },
    tintColor: '#7d4f30', armor: 0.03, radProtection: 0, cloBonus: 0.1, durability: 135, maxDurability: 135, weight: 0.9, storageBonus: 8,
    modifiers: {}, backpackVisualTier: 'daypack', summary: 'Weatherproof courier bag adding +8 inventory slots.',
  },
  hiking_pack: {
    id: 'hiking_pack', name: 'Trail Hiking Pack', shortTag: 'HPK', slot: 'backpack', layer: 2, offset: 0.024,
    affectedParts: ['back'],
    texture: { pattern: 'backpack_shell', baseHex: '#4c6659', accentHex: '#2c3d35', detailHex: '#7fa893' },
    tintColor: '#4c6659', armor: 0.04, radProtection: 0, cloBonus: 0.15, durability: 150, maxDurability: 150, weight: 1.7, storageBonus: 12,
    modifiers: { staminaRegenMult: 1.02 }, backpackVisualTier: 'tactical_pack', summary: 'Internal-frame expedition pack adding +12 inventory slots.',
  },
  military_frame_pack: {
    id: 'military_frame_pack', name: 'Military Frame Pack', shortTag: 'MFP', slot: 'backpack', layer: 2, offset: 0.028,
    affectedParts: ['back'],
    texture: { pattern: 'ceramic_hex', baseHex: '#4a5242', accentHex: '#292e25', detailHex: '#8d9c7e' },
    tintColor: '#4a5242', armor: 0.08, radProtection: 0.04, cloBonus: 0.2, durability: 200, maxDurability: 200, weight: 2.8, storageBonus: 20,
    modifiers: { speedMult: 0.97 }, backpackVisualTier: 'alpine_pack', summary: 'External-frame ruck adding +20 slots for heavy salvage hauls.',
  },
};

export function getGearItem(id: string | null | undefined): GearItemDef | null {
  if (!id) return null;
  return GEAR_REGISTRY[id] ?? null;
}

export function getAllGearItems(): GearItemDef[] {
  return Object.values(GEAR_REGISTRY);
}

export function makeGearInstance(gearId: string, durabilityOverride?: number): GearInstance | null {
  const def = getGearItem(gearId);
  if (!def) return null;
  const maxD = def.maxDurability;
  const dur =
    typeof durabilityOverride === 'number'
      ? Math.max(1, Math.min(maxD, Math.round(durabilityOverride)))
      : def.durability;
  return {
    gearId: def.id,
    durability: dur,
    maxDurability: maxD,
  };
}

export const STARTER_SHIRT_POOL: ReadonlyArray<string> = [
  'torn_flight_shirt',
  'red_flannel',
  'forest_flannel',
  'hemp_tunic',
  'work_shirt',
  'quilted_jacket',
];

export const STARTER_PANTS_POOL: ReadonlyArray<string> = [
  'worn_jeans',
  'cargo_pants',
  'canvas_trousers',
  'work_khakis',
];

export function createInitialEquippedGear(randomizeClothing = false, rng: () => number = Math.random): EquippedGearLoadout {
  const shirtId = randomizeClothing
    ? STARTER_SHIRT_POOL[Math.floor(rng() * STARTER_SHIRT_POOL.length) % STARTER_SHIRT_POOL.length]
    : 'torn_flight_shirt';
  const pantsId = randomizeClothing
    ? STARTER_PANTS_POOL[Math.floor(rng() * STARTER_PANTS_POOL.length) % STARTER_PANTS_POOL.length]
    : 'worn_jeans';
  return {
    head: null,
    face: null,
    vest: null,
    jacket: makeGearInstance(shirtId),
    undersuit: null,
    pants: makeGearInstance(pantsId),
    boots: makeGearInstance('trail_boots'),
    backpack: null,
    watch: null,
    trinket1: null,
    trinket2: null,
    trinket3: null,
    trinket4: null,
  };
}

export function cloneEquippedGear(eq: EquippedGearLoadout): EquippedGearLoadout {
  return {
    head: eq.head ? { ...eq.head } : null,
    face: eq.face ? { ...eq.face } : null,
    vest: eq.vest ? { ...eq.vest } : null,
    jacket: eq.jacket ? { ...eq.jacket } : null,
    undersuit: eq.undersuit ? { ...eq.undersuit } : null,
    pants: eq.pants ? { ...eq.pants } : null,
    boots: eq.boots ? { ...eq.boots } : null,
    backpack: eq.backpack ? { ...eq.backpack } : null,
    watch: eq.watch ? { ...eq.watch } : null,
    trinket1: eq.trinket1 ? { ...eq.trinket1 } : null,
    trinket2: eq.trinket2 ? { ...eq.trinket2 } : null,
    trinket3: eq.trinket3 ? { ...eq.trinket3 } : null,
    trinket4: eq.trinket4 ? { ...eq.trinket4 } : null,
  };
}

export const EQUIPMENT_PANE_SLOT_META: Record<
  EquipmentPaneSlot,
  { label: string; acceptSlot: GearSlot }
> = {
  head: { label: 'Head', acceptSlot: 'head' },
  face: { label: 'Face', acceptSlot: 'face' },
  vest: { label: 'Vest', acceptSlot: 'vest' },
  jacket: { label: 'Jacket', acceptSlot: 'jacket' },
  undersuit: { label: 'Undersuit', acceptSlot: 'undersuit' },
  pants: { label: 'Pants', acceptSlot: 'pants' },
  boots: { label: 'Boots', acceptSlot: 'boots' },
  backpack: { label: 'Pack', acceptSlot: 'backpack' },
  watch: { label: 'Watch', acceptSlot: 'watch' },
  trinket1: { label: 'Trinket I', acceptSlot: 'trinket' },
  trinket2: { label: 'Trinket II', acceptSlot: 'trinket' },
  trinket3: { label: 'Trinket III', acceptSlot: 'trinket' },
  trinket4: { label: 'Trinket IV', acceptSlot: 'trinket' },
};

export interface AggregatedGearStats {
  totalArmor: number; // 0..0.78
  totalRadProtection: number; // 0..0.95
  totalCloBonus: number;
  totalWeightKg: number;
  inventoryCapacity: number; // base 12 + storageBonus (clamped 12..40)
  carryCapacityKg: number; // base 24 + storageBonus * 1.15
  speedMult: number;
  staminaRegenMult: number;
  bleedResist: number;
  coldResist: number;
  stealthMult: number;
  infectionResist: number;
  miningSpeedMult: number;
  healBonusMult: number;
  reloadSpeedMult: number;
  lootLuckBonus: number;
  predatorWardMult: number;
  fireCraftSpeedMult: number;
  dosimeterEquipped: boolean;
  compassAssistEquipped: boolean;
  watchEquipped: boolean;
  effectiveArmorTier: ArmorTierId;
  effectiveBackpackTier: BackpackTierId;
}

export function computeGearStats(
  equipped: EquippedGearLoadout,
  enduranceLevel = 0,
): AggregatedGearStats {
  let rawArmor = 0;
  let radSum = 0;
  let cloSum = 0;
  let weightKg = 0;
  let storageBonus = 0;
  let speedMult = 1;
  let staminaRegenMult = 1;
  let bleedResist = 0;
  let coldResist = 0;
  let stealthMult = 1;
  let infectionResist = 0;
  let miningSpeedMult = 1;
  let healBonusMult = 1;
  let reloadSpeedMult = 1;
  let lootLuckBonus = 0;
  let predatorWardMult = 1;
  let fireCraftSpeedMult = 1;
  let dosimeterEquipped = false;
  let compassAssistEquipped = false;

  const entries: Array<GearInstance | null> = [
    equipped.head,
    equipped.face,
    equipped.vest,
    equipped.jacket,
    equipped.undersuit ?? null,
    equipped.pants,
    equipped.boots,
    equipped.backpack,
    equipped.watch,
    equipped.trinket1,
    equipped.trinket2,
    equipped.trinket3,
    equipped.trinket4,
  ];

  let bestArmorTier: ArmorTierId = 'none';
  let bestArmorScore = -1;
  const armorTierRank: Record<ArmorTierId, number> = {
    none: 0,
    flannel: 1,
    hemp_tunic: 2,
    leather_duster: 3,
    kevlar_vest: 4,
    hazmat_suit: 5,
    plate_carrier: 6,
  };

  for (const inst of entries) {
    if (!inst) continue;
    const def = getGearItem(inst.gearId);
    if (!def) continue;
    const durFactor = inst.maxDurability > 0 ? Math.max(0.25, inst.durability / inst.maxDurability) : 1;
    rawArmor += def.armor * (0.55 + 0.45 * durFactor);
    radSum = 1 - (1 - radSum) * (1 - Math.min(0.96, def.radProtection));
    cloSum += def.cloBonus;
    weightKg += def.weight;
    storageBonus += def.storageBonus;

    if (def.modifiers.speedMult) speedMult *= def.modifiers.speedMult;
    if (def.modifiers.staminaRegenMult) staminaRegenMult *= def.modifiers.staminaRegenMult;
    if (def.modifiers.bleedResist) bleedResist += def.modifiers.bleedResist;
    if (def.modifiers.radResist) radSum = 1 - (1 - radSum) * (1 - Math.min(0.96, def.modifiers.radResist));
    if (def.modifiers.coldResist) coldResist += def.modifiers.coldResist;
    if (def.modifiers.stealthMult) stealthMult *= def.modifiers.stealthMult;
    if (def.modifiers.infectionResist) infectionResist += def.modifiers.infectionResist;
    if (def.modifiers.miningSpeedMult) miningSpeedMult *= def.modifiers.miningSpeedMult;
    if (def.modifiers.healBonusMult) healBonusMult *= def.modifiers.healBonusMult;
    if (def.modifiers.reloadSpeedMult) reloadSpeedMult *= def.modifiers.reloadSpeedMult;
    if (def.modifiers.lootLuckBonus) lootLuckBonus += def.modifiers.lootLuckBonus;
    if (def.modifiers.predatorWardMult) predatorWardMult *= def.modifiers.predatorWardMult;
    if (def.modifiers.fireCraftSpeedMult) fireCraftSpeedMult *= def.modifiers.fireCraftSpeedMult;
    if (def.modifiers.dosimeter) dosimeterEquipped = true;
    if (def.modifiers.compassAssist) compassAssistEquipped = true;

    if (def.legacyArmorTier && armorTierRank[def.legacyArmorTier] > bestArmorScore) {
      bestArmorScore = armorTierRank[def.legacyArmorTier];
      bestArmorTier = def.legacyArmorTier;
    }
  }

  const invCap = Math.max(12, Math.min(40, 12 + storageBonus));
  const packDef = equipped.backpack ? getGearItem(equipped.backpack.gearId) : null;
  const bpTier: BackpackTierId = packDef?.legacyBackpackTier ?? 'pockets';

  return {
    totalArmor: Math.min(0.78, rawArmor),
    totalRadProtection: Math.min(0.96, radSum),
    totalCloBonus: cloSum,
    totalWeightKg: Math.round(weightKg * 10) / 10,
    inventoryCapacity: invCap,
    carryCapacityKg: Math.round((24 + storageBonus * 1.15 + Math.max(0, enduranceLevel) * 1.2) * 10) / 10,
    speedMult: Math.max(0.78, Math.min(1.25, speedMult)),
    staminaRegenMult: Math.max(0.75, Math.min(1.45, staminaRegenMult)),
    bleedResist: Math.min(0.75, bleedResist),
    coldResist: Math.min(0.75, coldResist),
    stealthMult: Math.max(0.6, Math.min(1.15, stealthMult)),
    infectionResist: Math.min(0.85, infectionResist),
    miningSpeedMult: Math.max(0.8, Math.min(1.65, miningSpeedMult)),
    healBonusMult: Math.max(0.8, Math.min(1.6, healBonusMult)),
    reloadSpeedMult: Math.max(0.8, Math.min(1.5, reloadSpeedMult)),
    lootLuckBonus: Math.min(0.45, lootLuckBonus),
    predatorWardMult: Math.max(0.5, Math.min(1.0, predatorWardMult)),
    fireCraftSpeedMult: Math.max(0.8, Math.min(1.6, fireCraftSpeedMult)),
    dosimeterEquipped,
    compassAssistEquipped,
    watchEquipped: Boolean(equipped.watch),
    effectiveArmorTier: bestArmorTier,
    effectiveBackpackTier: bpTier,
  };
}

/**
 * Maps legacy `armorTier` / `backpackTier` / `watchEquipped` to `GEAR_REGISTRY` IDs so old crafting recipes,
 * saves, and container tiers work natively with the new Equipment slot system.
 */
export function legacyArmorTierToGearId(tier: ArmorTierId): string {
  switch (tier) {
    case 'none':
      return 'torn_flight_shirt';
    case 'flannel':
      return 'red_flannel';
    case 'hemp_tunic':
      return 'hemp_tunic';
    case 'leather_duster':
      return 'leather_duster';
    case 'kevlar_vest':
      return 'sheriff_kevlar';
    case 'plate_carrier':
      return 'guard_plate';
    case 'hazmat_suit':
      return 'vault_hazmat';
  }
}

export function legacyBackpackTierToGearId(tier: BackpackTierId): string | null {
  switch (tier) {
    case 'pockets':
      return null;
    case 'daypack':
      return 'daypack';
    case 'hemp_rucksack':
      return 'hemp_rucksack';
    case 'tactical_pack':
      return 'tactical_pack';
    case 'alpine_pack':
      return 'alpine_pack';
  }
}

export function syncLegacyEquipablesFromGear(
  eq: EquipablesState,
  equipped: EquippedGearLoadout,
  enduranceLevel = 0,
): AggregatedGearStats {
  const stats = computeGearStats(equipped, enduranceLevel);
  eq.watchEquipped = stats.watchEquipped;
  eq.armorTier = stats.effectiveArmorTier;
  eq.backpackTier = stats.effectiveBackpackTier;
  return stats;
}

export interface NetGearSignature {
  head?: string;
  face?: string;
  vest?: string;
  jacket?: string;
  undersuit?: string;
  pants?: string;
  boots?: string;
  backpack?: string;
  watch?: string;
  trinket1?: string;
  trinket2?: string;
  trinket3?: string;
  trinket4?: string;
}

export function serializeNetGearSignature(equipped: EquippedGearLoadout): NetGearSignature {
  const sig: NetGearSignature = {};
  if (equipped.head) sig.head = equipped.head.gearId;
  if (equipped.face) sig.face = equipped.face.gearId;
  if (equipped.vest) sig.vest = equipped.vest.gearId;
  if (equipped.jacket) sig.jacket = equipped.jacket.gearId;
  if (equipped.undersuit) sig.undersuit = equipped.undersuit.gearId;
  if (equipped.pants) sig.pants = equipped.pants.gearId;
  if (equipped.boots) sig.boots = equipped.boots.gearId;
  if (equipped.backpack) sig.backpack = equipped.backpack.gearId;
  if (equipped.watch) sig.watch = equipped.watch.gearId;
  if (equipped.trinket1) sig.trinket1 = equipped.trinket1.gearId;
  if (equipped.trinket2) sig.trinket2 = equipped.trinket2.gearId;
  if (equipped.trinket3) sig.trinket3 = equipped.trinket3.gearId;
  if (equipped.trinket4) sig.trinket4 = equipped.trinket4.gearId;
  return sig;
}

export function hydrateEquippedGearFromNetSignature(sig?: NetGearSignature): EquippedGearLoadout {
  const out: EquippedGearLoadout = {
    head: makeGearInstance(sig?.head ?? ''),
    face: makeGearInstance(sig?.face ?? ''),
    vest: makeGearInstance(sig?.vest ?? ''),
    jacket: makeGearInstance(sig?.jacket ?? 'torn_flight_shirt'),
    undersuit: makeGearInstance(sig?.undersuit ?? ''),
    pants: makeGearInstance(sig?.pants ?? 'worn_jeans'),
    boots: makeGearInstance(sig?.boots ?? 'trail_boots'),
    backpack: makeGearInstance(sig?.backpack ?? ''),
    watch: makeGearInstance(sig?.watch ?? ''),
    trinket1: makeGearInstance(sig?.trinket1 ?? ''),
    trinket2: makeGearInstance(sig?.trinket2 ?? ''),
    trinket3: makeGearInstance(sig?.trinket3 ?? ''),
    trinket4: makeGearInstance(sig?.trinket4 ?? ''),
  };
  return out;
}

export function isTrinketEquipped(equipped: EquippedGearLoadout, gearId: string): boolean {
  return (
    equipped.trinket1?.gearId === gearId ||
    equipped.trinket2?.gearId === gearId ||
    equipped.trinket3?.gearId === gearId ||
    equipped.trinket4?.gearId === gearId
  );
}

export function findPreferredPaneSlotForGear(
  equipped: EquippedGearLoadout,
  gearId: string,
): EquipmentPaneSlot | null {
  const def = getGearItem(gearId);
  if (!def) return null;
  if (def.slot === 'trinket') {
    if (isTrinketEquipped(equipped, gearId)) return null;
    const trinketSlots: EquipmentPaneSlot[] = ['trinket1', 'trinket2', 'trinket3', 'trinket4'];
    for (const ts of trinketSlots) {
      if (!equipped[ts]) return ts;
    }
    return null;
  }
  return def.slot as EquipmentPaneSlot;
}
