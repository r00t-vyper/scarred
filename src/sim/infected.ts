/**
 * Grounded Infected System — All 10 Realistic DayZ-Style Types (Zero Sci-Fi Specials)
 *
 * Every infected uses the same human skeletal hitboxes (Head / Torso / Limbs) & worn catalog armor,
 * differentiated strictly by biomechanics, physical mass, cold stiffness, and worn clothing/armor.
 * Perception is strictly physical: line-of-sight occluded by 0.5m cover, voxel-occluded sound
 * propagation, and downwind blood scent trails.
 */

import { BLOCK_IDS, getBlockCatalogItem, getBlockTrait } from './catalog';
import { CharacterState, HitZoneId, applyPlayerTrauma } from './character';
import { InventorySlotItem } from './inventory';
import { HalfVoxelWorld, VOXEL_SIZE, packedVoxelKey } from './voxelWorld';
import { ClimateState, getBiomeAt } from './worldGen';
import { sharedInfectedTrappedRegister } from './aiTrappedRegister';
import { sharedInfectedPathCache, resolveEntityVerticalMove } from './aiPathfinding';
import { computeStealthDetectionRate } from './stealthRules';
import { computeStuckBlockJump, resolveMeleeArmorMitigation } from './tacticsRules';

export type InfectedArchetypeId =
  | 'fresh_sprinter'
  | 'feral_runner'
  | 'shambler'
  | 'brisk_jogger'
  | 'crawler'
  | 'frail_exposed'
  | 'ranch_heavy'
  | 'logger_brute'
  | 'winter_trapper'
  | 'miner_industrial'
  | 'hazmat_bio'
  | 'ash_walker'
  | 'county_sheriff'
  | 'riot_officer'
  | 'national_guard'
  | 'uranium_ghoul';

export interface InfectedArchetypeSpec {
  id: InfectedArchetypeId;
  label: string;
  bodyMassKg: number;
  baseSpeedMs: number;
  chaseSpeedMs: number;
  maxHp: number;
  headArmorClass: number; // 0=none, 2=hard hat, 4=ACH ballistic helmet
  torsoArmorClass: number; // 0=none, 1=heavy parka/leather, 3=IIIA Kevlar, 4=Level IV ceramic plate
  bluntMitigation: number; // 0..0.6
  staggerResistance: number; // 0..1
  coldSensitivity: number; // 0=immune (trapper), 1.0=frail exposed stiffens sharply in cold
  breachesWood: boolean; // Heavy archetypes batter through 0.5m wooden doors/walls faster
  gearNoiseDb: number;
  meleeDamage: number;
  bleedChance: number;
  // Grounded Wyoming palette hex colors (no neon)
  shirtColor: number;
  pantsColor: number;
  gearAccentColor: number;
  hasHelmet?: 'hardhat' | 'ballistic' | 'riot' | 'hazmat';
  hasVest?: 'hivis' | 'kevlar' | 'plate' | 'parka' | 'hazmat';
  notes: string;
}

export type ZombieOutfitId =
  | 'red_flannel'
  | 'forest_flannel'
  | 'logger_flannel'
  | 'work_tunic'
  | 'ranch_duster'
  | 'trapper_parka'
  | 'miner_jacket'
  | 'hazmat_yellow'
  | 'ash_burnt'
  | 'sheriff_kevlar'
  | 'riot_gear'
  | 'guard_plate'
  | 'vault_hazmat'
  | 'flannel_blue'
  | 'denim_trucker'
  | 'emt_bloodied'
  | 'mechanic_grease'
  | 'ranger_green'
  | 'hoodie_charcoal'
  | 'overalls_tan'
  | 'sweater_rust';

export interface ZombieOutfitSpec {
  id: ZombieOutfitId;
  label: string;
  summary: string;
  armorTier: 'flannel' | 'hemp_tunic' | 'leather_duster' | 'kevlar_vest' | 'plate_carrier' | 'hazmat_suit';
  shirtColor: number;
  pantsColor: number;
  gearAccentColor: number;
  pattern: 'flannel' | 'plain' | 'coat' | 'hivis' | 'uniform' | 'camo' | 'denim' | 'sweater' | 'overalls' | 'mechanic' | 'hoodie';
}

export const ZOMBIE_OUTFITS: Record<ZombieOutfitId, ZombieOutfitSpec> = {
  red_flannel: {
    id: 'red_flannel',
    label: 'Red Plaid Flannel Shirt',
    summary: 'Heavy frontier wool flannel salvaged from an infected traveler.',
    armorTier: 'flannel',
    shirtColor: 0x8a3d34,
    pantsColor: 0x3b495c,
    gearAccentColor: 0x6b2f28,
    pattern: 'flannel',
  },
  forest_flannel: {
    id: 'forest_flannel',
    label: 'Timberline Green Flannel',
    summary: 'Warm checkered woodsman flannel offering light scratch protection.',
    armorTier: 'flannel',
    shirtColor: 0x3f5e42,
    pantsColor: 0x453e34,
    gearAccentColor: 0x304732,
    pattern: 'flannel',
  },
  work_tunic: {
    id: 'work_tunic',
    label: 'Woven Frontier Work Tunic',
    summary: 'Sturdy hand-stitched utility tunic worn across frontier ranches.',
    armorTier: 'hemp_tunic',
    shirtColor: 0x7c7058,
    pantsColor: 0x3f3c36,
    gearAccentColor: 0x91846b,
    pattern: 'plain',
  },
  ranch_duster: {
    id: 'ranch_duster',
    label: 'Ridge Leather Duster',
    summary: 'Tough oiled saddle-leather coat that resists bites and cold wind.',
    armorTier: 'leather_duster',
    shirtColor: 0x6b472d,
    pantsColor: 0x354354,
    gearAccentColor: 0x523520,
    pattern: 'coat',
  },
  trapper_parka: {
    id: 'trapper_parka',
    label: 'Insulated Trapper Parka',
    summary: 'Thick alpine down coat lined with shearling for blizzard survival.',
    armorTier: 'leather_duster',
    shirtColor: 0x584d3f,
    pantsColor: 0x383631,
    gearAccentColor: 0xa69b86,
    pattern: 'coat',
  },
  miner_jacket: {
    id: 'miner_jacket',
    label: 'Hi-Vis Mine Work Jacket',
    summary: 'Reinforced industrial canvas jacket with reflective safety stripes.',
    armorTier: 'flannel',
    shirtColor: 0x46525e,
    pantsColor: 0x34383d,
    gearAccentColor: 0xb88b2e,
    pattern: 'hivis',
  },
  sheriff_kevlar: {
    id: 'sheriff_kevlar',
    label: 'County Sheriff Kevlar Vest',
    summary: 'NIJ IIIA soft ballistic vest stripped from a fallen deputy.',
    armorTier: 'kevlar_vest',
    shirtColor: 0x6d614c,
    pantsColor: 0x2c3036,
    gearAccentColor: 0x2b3036,
    pattern: 'uniform',
  },
  guard_plate: {
    id: 'guard_plate',
    label: 'National Guard Plate Carrier',
    summary: 'Level IV ceramic plate carrier & camo fatigues built for rifle fire.',
    armorTier: 'plate_carrier',
    shirtColor: 0x525846,
    pantsColor: 0x454a3b,
    gearAccentColor: 0x3f4437,
    pattern: 'camo',
  },
  vault_hazmat: {
    id: 'vault_hazmat',
    label: 'NBC Lead-Lined Hazmat Suit',
    summary: 'Lead-lined protective suit blocking Vault Reactor radiation.',
    armorTier: 'hazmat_suit',
    shirtColor: 0x586b4a,
    pantsColor: 0x394234,
    gearAccentColor: 0x79d858,
    pattern: 'plain',
  },
  hazmat_yellow: {
    id: 'hazmat_yellow',
    label: 'Field Biohazard Suit',
    summary: 'Weathered yellow containment coveralls from a quarantine crew.',
    armorTier: 'hazmat_suit',
    shirtColor: 0xc29e2f,
    pantsColor: 0x9c7f24,
    gearAccentColor: 0x2f3338,
    pattern: 'hivis',
  },
  riot_gear: {
    id: 'riot_gear',
    label: 'Tactical Riot Armor',
    summary: 'Heavy slate polycarbonate riot pads & reinforced shoulder guards.',
    armorTier: 'plate_carrier',
    shirtColor: 0x282d34,
    pantsColor: 0x1f2329,
    gearAccentColor: 0x4b5563,
    pattern: 'uniform',
  },
  logger_flannel: {
    id: 'logger_flannel',
    label: 'Timberjack Plaid Coat',
    summary: 'Thick oiled wool plaid built for felling pines in freezing gusts.',
    armorTier: 'flannel',
    shirtColor: 0x9e3226,
    pantsColor: 0x353b42,
    gearAccentColor: 0xc8a432,
    pattern: 'flannel',
  },
  ash_burnt: {
    id: 'ash_burnt',
    label: 'Scorched Ash Rag',
    summary: 'Charred, soot-blackened remnants from a ridge wildfire victim.',
    armorTier: 'hemp_tunic',
    shirtColor: 0x2f2c2b,
    pantsColor: 0x242120,
    gearAccentColor: 0xa84824,
    pattern: 'plain',
  },
  flannel_blue: {
    id: 'flannel_blue',
    label: 'Slate Blue Plaid Flannel',
    summary: 'Faded mountain-blue plaid flannel stiff with dust and dried grime.',
    armorTier: 'flannel',
    shirtColor: 0x3b5875,
    pantsColor: 0x4b443b,
    gearAccentColor: 0x24384a,
    pattern: 'flannel',
  },
  denim_trucker: {
    id: 'denim_trucker',
    label: 'Worn Denim Trucker Jacket',
    summary: 'Stiff indigo ranch denim jacket with brass rivets and frayed cuffs.',
    armorTier: 'flannel',
    shirtColor: 0x3e546d,
    pantsColor: 0x2c343d,
    gearAccentColor: 0x8f7754,
    pattern: 'denim',
  },
  emt_bloodied: {
    id: 'emt_bloodied',
    label: 'Stained Paramedic Shirt',
    summary: 'Torn white-and-navy emergency responder shirt marked with dark stains.',
    armorTier: 'hemp_tunic',
    shirtColor: 0xb8b2a6,
    pantsColor: 0x262f3b,
    gearAccentColor: 0x8f2c28,
    pattern: 'uniform',
  },
  mechanic_grease: {
    id: 'mechanic_grease',
    label: 'Grease-Stained Shop Coveralls',
    summary: 'Heavy slate-blue garage jumpsuit caked in motor oil and road grit.',
    armorTier: 'flannel',
    shirtColor: 0x394b52,
    pantsColor: 0x324147,
    gearAccentColor: 0x8c5532,
    pattern: 'mechanic',
  },
  ranger_green: {
    id: 'ranger_green',
    label: 'Park Service Field Shirt',
    summary: 'Olive-drab ranger uniform shirt with faded shoulder patches.',
    armorTier: 'flannel',
    shirtColor: 0x4f6142,
    pantsColor: 0x3c3830,
    gearAccentColor: 0x8a7446,
    pattern: 'uniform',
  },
  hoodie_charcoal: {
    id: 'hoodie_charcoal',
    label: 'Frayed Charcoal Hoodie',
    summary: 'Heavy cotton pullover hoodie with tattered pockets and damp sleeves.',
    armorTier: 'hemp_tunic',
    shirtColor: 0x414448,
    pantsColor: 0x333b4a,
    gearAccentColor: 0x62666b,
    pattern: 'hoodie',
  },
  overalls_tan: {
    id: 'overalls_tan',
    label: 'Canvas Ranch Overalls',
    summary: 'Duck-canvas work overalls strapped over a faded cotton undershirt.',
    armorTier: 'flannel',
    shirtColor: 0x8d724c,
    pantsColor: 0x6d5739,
    gearAccentColor: 0xa49988,
    pattern: 'overalls',
  },
  sweater_rust: {
    id: 'sweater_rust',
    label: 'Ribbed Rust Wool Sweater',
    summary: 'Coarse knit rust-orange frontier sweater frayed at the elbows.',
    armorTier: 'flannel',
    shirtColor: 0x8b4c30,
    pantsColor: 0x35373b,
    gearAccentColor: 0x5c311f,
    pattern: 'sweater',
  },
};

export const INFECTED_ARCHETYPES: Record<InfectedArchetypeId, InfectedArchetypeSpec> = {
  fresh_sprinter: {
    id: 'fresh_sprinter',
    label: 'Fresh Sprinter',
    bodyMassKg: 74,
    baseSpeedMs: 1.28,
    chaseSpeedMs: 4.18,
    maxHp: 90,
    headArmorClass: 0,
    torsoArmorClass: 0,
    bluntMitigation: 0.05,
    staggerResistance: 0.15,
    coldSensitivity: 0.35,
    breachesWood: false,
    gearNoiseDb: 38,
    meleeDamage: 15,
    bleedChance: 0.35,
    shirtColor: 0x6e5d4f,
    pantsColor: 0x3b444f,
    gearAccentColor: 0x8f7a66,
    notes: 'Rare urgent runner; slightly faster than player walk speed; zero ballistic protection.',
  },
  feral_runner: {
    id: 'feral_runner',
    label: 'Feral Runner',
    bodyMassKg: 66,
    baseSpeedMs: 1.40,
    chaseSpeedMs: 4.65,
    maxHp: 75,
    headArmorClass: 0,
    torsoArmorClass: 0,
    bluntMitigation: 0.0,
    staggerResistance: 0.08,
    coldSensitivity: 0.2,
    breachesWood: false,
    gearNoiseDb: 32,
    meleeDamage: 14,
    bleedChance: 0.48,
    shirtColor: 0x7c746d,
    pantsColor: 0x3d3834,
    gearAccentColor: 0x9c4138,
    notes: 'Rare frenzied sprinter; faster than walking pace, ferocious bleed chance, fragile frame.',
  },
  shambler: {
    id: 'shambler',
    label: 'Shambler',
    bodyMassKg: 78,
    baseSpeedMs: 1.05,
    chaseSpeedMs: 3.45,
    maxHp: 115,
    headArmorClass: 0,
    torsoArmorClass: 0,
    bluntMitigation: 0.1,
    staggerResistance: 0.3,
    coldSensitivity: 0.25,
    breachesWood: false,
    gearNoiseDb: 34,
    meleeDamage: 16,
    bleedChance: 0.3,
    shirtColor: 0x5c584e,
    pantsColor: 0x3d3b37,
    gearAccentColor: 0x736b5e,
    notes: 'High joint stiffness, heavy gait, relentless endurance.',
  },
  brisk_jogger: {
    id: 'brisk_jogger',
    label: 'Brisk Walker / Jogger',
    bodyMassKg: 76,
    baseSpeedMs: 1.28,
    chaseSpeedMs: 3.92,
    maxHp: 100,
    headArmorClass: 0,
    torsoArmorClass: 0,
    bluntMitigation: 0.1,
    staggerResistance: 0.25,
    coldSensitivity: 0.3,
    breachesWood: false,
    gearNoiseDb: 40,
    meleeDamage: 16,
    bleedChance: 0.32,
    shirtColor: 0x4e5c4a,
    pantsColor: 0x3f434a,
    gearAccentColor: 0x7c674f,
    notes: 'Steady patrol pace; keeps right behind a walking survivor on sight.',
  },
  crawler: {
    id: 'crawler',
    label: 'Crawler / Crippled',
    bodyMassKg: 68,
    baseSpeedMs: 0.85,
    chaseSpeedMs: 2.35,
    maxHp: 85,
    headArmorClass: 0,
    torsoArmorClass: 0,
    bluntMitigation: 0.08,
    staggerResistance: 0.2,
    coldSensitivity: 0.45,
    breachesWood: false,
    gearNoiseDb: 26,
    meleeDamage: 14,
    bleedChance: 0.4,
    shirtColor: 0x6b6154,
    pantsColor: 0x423a33,
    gearAccentColor: 0x5c4f43,
    notes: 'Lower-limb trauma; 0.5m low silhouette hides inside tall grass & sagebrush.',
  },
  frail_exposed: {
    id: 'frail_exposed',
    label: 'Frail / Exposed',
    bodyMassKg: 54,
    baseSpeedMs: 1.12,
    chaseSpeedMs: 3.62,
    maxHp: 65,
    headArmorClass: 0,
    torsoArmorClass: 0,
    bluntMitigation: 0.0,
    staggerResistance: 0.05,
    coldSensitivity: 1.0,
    breachesWood: false,
    gearNoiseDb: 22,
    meleeDamage: 11,
    bleedChance: 0.25,
    shirtColor: 0x877f72,
    pantsColor: 0x524c44,
    gearAccentColor: 0x9c9284,
    notes: 'Lightweight, nearly silent steps; easily staggered and slowed sharply by freezing weather.',
  },
  ranch_heavy: {
    id: 'ranch_heavy',
    label: 'Ranch Hand / Heavy',
    bodyMassKg: 118,
    baseSpeedMs: 1.02,
    chaseSpeedMs: 3.18,
    maxHp: 135,
    headArmorClass: 0,
    torsoArmorClass: 1,
    bluntMitigation: 0.28,
    staggerResistance: 0.78,
    coldSensitivity: 0.15,
    breachesWood: true,
    gearNoiseDb: 48,
    meleeDamage: 24,
    bleedChance: 0.35,
    shirtColor: 0x7a4b36,
    pantsColor: 0x3a4759,
    gearAccentColor: 0x6b4b2c,
    notes: 'High mass (118 kg); stagger-resistant; batters down wooden doors & barricades.',
  },
  logger_brute: {
    id: 'logger_brute',
    label: 'Timberjack Brute',
    bodyMassKg: 112,
    baseSpeedMs: 1.06,
    chaseSpeedMs: 3.36,
    maxHp: 132,
    headArmorClass: 2,
    torsoArmorClass: 1,
    bluntMitigation: 0.34,
    staggerResistance: 0.72,
    coldSensitivity: 0.05,
    breachesWood: true,
    gearNoiseDb: 52,
    meleeDamage: 25,
    bleedChance: 0.38,
    shirtColor: 0x9e3226,
    pantsColor: 0x353b42,
    gearAccentColor: 0xc8a432,
    hasHelmet: 'hardhat',
    notes: 'Broad-shouldered lumberjack in wool plaid & hard hat; smashes through wooden doors fast.',
  },
  winter_trapper: {
    id: 'winter_trapper',
    label: 'Winter-Clad / Trapper',
    bodyMassKg: 94,
    baseSpeedMs: 1.08,
    chaseSpeedMs: 3.52,
    maxHp: 135,
    headArmorClass: 1,
    torsoArmorClass: 1,
    bluntMitigation: 0.45,
    staggerResistance: 0.48,
    coldSensitivity: 0.0,
    breachesWood: false,
    gearNoiseDb: 44,
    meleeDamage: 18,
    bleedChance: 0.28,
    shirtColor: 0x594d3f,
    pantsColor: 0x3b3833,
    gearAccentColor: 0xa69b86,
    hasVest: 'parka',
    notes: 'Heavy down parka & wool layers absorb birdshot, blunt strikes, and blizzard cold.',
  },
  miner_industrial: {
    id: 'miner_industrial',
    label: 'Miner / Industrial',
    bodyMassKg: 92,
    baseSpeedMs: 1.12,
    chaseSpeedMs: 3.58,
    maxHp: 130,
    headArmorClass: 2,
    torsoArmorClass: 1,
    bluntMitigation: 0.3,
    staggerResistance: 0.5,
    coldSensitivity: 0.2,
    breachesWood: false,
    gearNoiseDb: 58,
    meleeDamage: 20,
    bleedChance: 0.3,
    shirtColor: 0x454f59,
    pantsColor: 0x373c42,
    gearAccentColor: 0xb88b2e,
    hasHelmet: 'hardhat',
    hasVest: 'hivis',
    notes: 'ANSI hard hat deflects weak head hits; loud steel-toe boots & weathered reflective vest.',
  },
  hazmat_bio: {
    id: 'hazmat_bio',
    label: 'Quarantine Hazmat',
    bodyMassKg: 86,
    baseSpeedMs: 1.14,
    chaseSpeedMs: 3.64,
    maxHp: 120,
    headArmorClass: 1,
    torsoArmorClass: 1,
    bluntMitigation: 0.18,
    staggerResistance: 0.35,
    coldSensitivity: 0.05,
    breachesWood: false,
    gearNoiseDb: 46,
    meleeDamage: 17,
    bleedChance: 0.32,
    shirtColor: 0xc29e2f,
    pantsColor: 0x9c7f24,
    gearAccentColor: 0x2f3338,
    hasHelmet: 'hazmat',
    hasVest: 'hazmat',
    notes: 'Containment responder in yellow biohazard suit and respirator hood.',
  },
  ash_walker: {
    id: 'ash_walker',
    label: 'Ash Walker',
    bodyMassKg: 72,
    baseSpeedMs: 1.24,
    chaseSpeedMs: 3.86,
    maxHp: 110,
    headArmorClass: 0,
    torsoArmorClass: 0,
    bluntMitigation: 0.14,
    staggerResistance: 0.38,
    coldSensitivity: 0.0,
    breachesWood: false,
    gearNoiseDb: 28,
    meleeDamage: 18,
    bleedChance: 0.36,
    shirtColor: 0x2f2c2b,
    pantsColor: 0x242120,
    gearAccentColor: 0xa84824,
    notes: 'Soot-blackened wildfire infected immune to freezing cold with quiet charred footing.',
  },
  county_sheriff: {
    id: 'county_sheriff',
    label: 'County Sheriff / Deputy',
    bodyMassKg: 88,
    baseSpeedMs: 1.2,
    chaseSpeedMs: 3.82,
    maxHp: 125,
    headArmorClass: 0,
    torsoArmorClass: 3,
    bluntMitigation: 0.32,
    staggerResistance: 0.45,
    coldSensitivity: 0.2,
    breachesWood: false,
    gearNoiseDb: 54,
    meleeDamage: 19,
    bleedChance: 0.32,
    shirtColor: 0x70634e,
    pantsColor: 0x2f3338,
    gearAccentColor: 0x2b3036,
    hasVest: 'kevlar',
    notes: 'Soft Kevlar NIJ IIIA vest stops handgun & buckshot torso hits; head & limbs exposed.',
  },
  riot_officer: {
    id: 'riot_officer',
    label: 'Riot Officer',
    bodyMassKg: 108,
    baseSpeedMs: 1.04,
    chaseSpeedMs: 3.32,
    maxHp: 142,
    headArmorClass: 4,
    torsoArmorClass: 4,
    bluntMitigation: 0.52,
    staggerResistance: 0.76,
    coldSensitivity: 0.1,
    breachesWood: true,
    gearNoiseDb: 68,
    meleeDamage: 23,
    bleedChance: 0.34,
    shirtColor: 0x282d34,
    pantsColor: 0x1f2329,
    gearAccentColor: 0x4b5563,
    hasHelmet: 'riot',
    hasVest: 'plate',
    notes: 'Heavily armored tactical riot responder with polycarbonate visor; batters down doors aggressively.',
  },
  national_guard: {
    id: 'national_guard',
    label: 'National Guard / Military',
    bodyMassKg: 102,
    baseSpeedMs: 1.06,
    chaseSpeedMs: 3.36,
    maxHp: 122,
    headArmorClass: 4,
    torsoArmorClass: 4,
    bluntMitigation: 0.42,
    staggerResistance: 0.65,
    coldSensitivity: 0.1,
    breachesWood: true,
    gearNoiseDb: 66,
    meleeDamage: 22,
    bleedChance: 0.35,
    shirtColor: 0x575b49,
    pantsColor: 0x4b4f40,
    gearAccentColor: 0x3f4437,
    hasHelmet: 'ballistic',
    hasVest: 'plate',
    notes: 'Level IV ceramic plates & ACH helmet stop standard rifle rounds on protected zones; loud gear rattle.',
  },
  uranium_ghoul: {
    id: 'uranium_ghoul',
    label: 'Vault Security Ghoul',
    bodyMassKg: 80,
    baseSpeedMs: 1.24,
    chaseSpeedMs: 4.02,
    maxHp: 145,
    headArmorClass: 0,
    torsoArmorClass: 1,
    bluntMitigation: 0.22,
    staggerResistance: 0.45,
    coldSensitivity: 0.0,
    breachesWood: false,
    gearNoiseDb: 30,
    meleeDamage: 21,
    bleedChance: 0.42,
    shirtColor: 0x4b5c44,
    pantsColor: 0x353b32,
    gearAccentColor: 0x79d858,
    notes: 'Irradiated subterranean ghoul dwelling exclusively inside Continuity Vault Reactor Shelters.',
  },
};

export const SURFACE_INFECTED_ARCHETYPES: readonly InfectedArchetypeId[] = (
  Object.keys(INFECTED_ARCHETYPES) as InfectedArchetypeId[]
).filter((id) => id !== 'uranium_ghoul');

export const ALL_INFECTED_ARCHETYPES: readonly InfectedArchetypeId[] = Object.keys(
  INFECTED_ARCHETYPES,
) as InfectedArchetypeId[];

export interface SoundStimulus {
  x: number;
  y: number;
  z: number;
  db: number;
  age: number;
}

export interface ScentNode {
  x: number;
  z: number;
  intensity: number; // 0..1
  age: number;
}

export interface InfectedEntity {
  id: number;
  archetype: InfectedArchetypeId;
  outfitId: ZombieOutfitId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy?: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  koTimer: number; // 0..0.55s KO topple transition before settling
  hitFlashTimer: number;
  staggerTimer: number;
  stumbleTimer?: number;
  stumbleMaxTimer?: number;
  stumbleDirX?: number;
  stumbleDirZ?: number;
  stumbleZone?: 'head' | 'torso' | 'limbs';
  woundedArm?: 'none' | 'left' | 'right';
  woundedLeg?: 'none' | 'left' | 'right';
  state: 'idle' | 'investigate' | 'chase' | 'windup' | 'recover' | 'eat';
  targetX: number;
  targetZ: number;
  alertTimer: number;
  detectionMeter?: number;
  attackWindupTimer: number;
  attackCooldown: number;
  breachCooldown: number;
  /** True when a zombie is clawing/banging outside a closed door (never opens or breaks doors). */
  bangingDoor?: boolean;
  bangingDoorTimer?: number;
  stridePhase: number;
  homeX: number;
  homeZ: number;
  wanderTimer: number;
  groundPitch: number;
  steerBias: number; // +1 or -1 obstacle-avoidance hysteresis so zombies never oscillate left/right!
  steerHoldTimer: number;
  looted: boolean;
  lootGrid?: Array<InventorySlotItem | null>;
  isSubterranean?: boolean;
  baseMaxHp: number;
  hordeId?: number;
  eatTimer?: number;
  eatTargetX?: number;
  eatTargetZ?: number;
  isSwimming?: boolean;
  /** Last fatal impact direction (used to seed physics-based topple direction on death). */
  deathImpulseX?: number;
  deathImpulseZ?: number;
  deathZone?: 'head' | 'torso' | 'limb';
  severedLimbs?: {
    head?: boolean;
    leftArm?: boolean;
    rightArm?: boolean;
    leftLeg?: boolean;
    rightLeg?: boolean;
  };
  /** Per-leg structural HP; hitting 0 converts the zombie in-place to a crawler on the same model. */
  legHp?: { leftLeg: number; rightLeg: number };
  /** True when a walking zombie has been crippled into a prone crawler (retains exact same mesh/model). */
  isCrawler?: boolean;
  /** Stepped 8fps crawler animation state for renderer driver. */
  crawlerAnimState?: 'crawl_idle' | 'crawl_move' | 'crawl_hit' | 'crawl_death' | 'crawl_attack_ankle';
  /** Remaining timer for stepped crawl_hit reaction pose. */
  crawlerHitTimer?: number;
  /** Brief ankle-attack slow applied to player on hit (handled by gameEngine if desired). */
  lastAnkleAttackAt?: number;
  /** Seconds since death (used for corpse cleanup TTL). */
  deadAgeSec?: number;
}

export function isInfectedCrawling(inf: Pick<InfectedEntity, 'archetype' | 'isCrawler' | 'severedLimbs'>): boolean {
  return (
    inf.archetype === 'crawler' ||
    Boolean(inf.isCrawler) ||
    Boolean(inf.severedLimbs?.leftLeg || inf.severedLimbs?.rightLeg)
  );
}

/**
 * Converts a walking zombie into a prone crawler on the EXACT SAME model/entity.
 * Does NOT kill it or swap meshes; severs the damaged leg and lowers profile.
 */
export function convertInfectedToCrawler(
  inf: InfectedEntity,
  severedLeg: 'leftLeg' | 'rightLeg',
): void {
  const sev = (inf.severedLimbs ??= {});
  sev[severedLeg] = true;
  if (inf.legHp) {
    inf.legHp[severedLeg] = 0;
  } else {
    inf.legHp = {
      leftLeg: severedLeg === 'leftLeg' ? 0 : 28,
      rightLeg: severedLeg === 'rightLeg' ? 0 : 28,
    };
  }
  inf.isCrawler = true;
  inf.crawlerAnimState = 'crawl_hit';
  inf.crawlerHitTimer = 0.45;
  inf.groundPitch = 0;
  // Keep alive when crippled by leg loss so player faces a crawling threat
  if (inf.alive && inf.hp <= 0) {
    inf.hp = Math.max(12, Math.round(inf.maxHp * 0.35));
  }
  inf.staggerTimer = Math.max(inf.staggerTimer, 0.38);
  inf.vx *= 0.25;
  inf.vz *= 0.25;
}

let nextInfectedId = 1;
let nextHordeId = 1;
let infectedAiTick = 0;
const lastLosRaider = new Map<number, boolean>();
const lastLosRaiderId = new Map<number, number>();
const lastLosNpc = new Map<number, boolean>();
const lastLosNpcId = new Map<number, string>();
const lastLosPlayer = new Map<number, boolean>();
const windupTargets = new Map<number, { kind: 'player' | 'raider' | 'npc' | 'wildlife'; id?: number | string }>();
const infectedSimpleGroundCache = new Map<number, { standFloor: number; waterY: number }>();
const _infRaiderById = new Map<number, InfectedFoeRaider>();
const _infNpcById = new Map<string, InfectedFoeNpc>();
const _infWildlifeById = new Map<number, InfectedFoeWildlife>();
const _infHordeLeaders = new Map<number, InfectedEntity>();
const INF_STEER_EMPTY: readonly number[] = [];
const INF_STEER_POS: readonly number[] = [0, 0.45, -0.45, 0.95, -0.95, 1.45, -1.45];
const INF_STEER_NEG: readonly number[] = [0, -0.45, 0.45, -0.95, 0.95, -1.45, 1.45];

export function resetInfectedAiCaches(): void {
  infectedAiTick = 0;
  lastLosRaider.clear();
  lastLosRaiderId.clear();
  lastLosNpc.clear();
  lastLosNpcId.clear();
  lastLosPlayer.clear();
  windupTargets.clear();
  infectedSimpleGroundCache.clear();
  _infRaiderById.clear();
  _infNpcById.clear();
  _infWildlifeById.clear();
  _infHordeLeaders.clear();
  sharedInfectedTrappedRegister.resetAll();
  sharedInfectedPathCache.resetAll();
}

function clearInfectedEntityCaches(id: number): void {
  lastLosPlayer.delete(id);
  infectedSimpleGroundCache.delete(id);
  lastLosRaider.delete(id);
  lastLosRaiderId.delete(id);
  lastLosNpc.delete(id);
  lastLosNpcId.delete(id);
  windupTargets.delete(id);
  sharedInfectedTrappedRegister.clear(id);
  sharedInfectedPathCache.clear(id);
}

function isNaturalGroundBlock(id: number): boolean {
  if (id === BLOCK_IDS.AIR || id === BLOCK_IDS.SNOWMELT_WATER || id === BLOCK_IDS.NUCLEAR_SLUDGE) return false;
  if (
    id === BLOCK_IDS.CEDAR_SHINGLE_ROOF ||
    id === BLOCK_IDS.SLATE_ROOF_TILE ||
    id === BLOCK_IDS.CEDAR_ROOF_STAIRS ||
    id === BLOCK_IDS.SLATE_ROOF_STAIRS ||
    id === BLOCK_IDS.CORRUGATED_TIN_SHEET ||
    id === BLOCK_IDS.PINE_LUMBER_WALL ||
    id === BLOCK_IDS.BARN_WOOD_WALL ||
    id === BLOCK_IDS.TOWN_BRICK_WALL ||
    id === BLOCK_IDS.PINE_FLOOR_PLANK ||
    id === BLOCK_IDS.PINE_TIMBER_POST ||
    id === BLOCK_IDS.PINE_STAIRS ||
    id === 177 ||
    id === 178 ||
    id === 179 ||
    (id >= BLOCK_IDS.HOUSE_SIDING_SAGE && id <= BLOCK_IDS.HOUSE_SIDING_CHARCOAL)
  ) {
    return false;
  }
  const tr = getBlockTrait(id);
  return Boolean(tr && tr.isSolid && !tr.isLiquid && !tr.isDoor && !tr.isTreeLog && !tr.isGlass && !tr.isFoliage && !tr.isStair);
}

function findGroundedNpcSpot(
  world: HalfVoxelWorld,
  baseX: number,
  baseZ: number,
  radius: number,
  height: number,
  allowEnsure = false,
): { x: number; y: number; z: number } | null {
  // Support bare unit-test worlds without a procedural column generator
  if (!world.columnGenerator) {
    const gy = world.getGroundHeightAt(baseX, baseZ);
    return { x: baseX, y: gy, z: baseZ };
  }

  for (let r = 0; r <= 10; r += 2.0) {
    const steps = r === 0 ? 1 : 8;
    for (let k = 0; k < steps; k++) {
      const ang = (k / steps) * Math.PI * 2;
      const tx = baseX + Math.cos(ang) * r;
      const tz = baseZ + Math.sin(ang) * r;
      const cx = Math.floor(tx / 8);
      const cz = Math.floor(tz / 8);
      if (allowEnsure) {
        world.ensureColumn(cx, cz);
      } else if (!world.isColumnGenerated(cx, cz)) {
        continue;
      }
      const gy = world.getStandableTerrainHeightAt(tx, tz);
      const vx = Math.floor(tx / VOXEL_SIZE);
      const vy = Math.max(0, Math.floor((gy - 0.1) / VOXEL_SIZE));
      const vz = Math.floor(tz / VOXEL_SIZE);
      const floorId = world.getBlock(vx, vy, vz);
      if (!isNaturalGroundBlock(floorId)) continue;
      if (vy > 3 && !world.isSolid(vx, vy - 1, vz)) continue;
      if (world.getBlock(vx, vy + 1, vz) === BLOCK_IDS.SNOWMELT_WATER) continue;
      if (!world.collidesBox(tx, gy + 0.06, tz, Math.min(0.24, radius), height)) {
        return { x: tx, y: gy, z: tz };
      }
    }
  }
  return null;
}

export function pickArchetypeForCoord(vx: number, vz: number, r: number): InfectedArchetypeId {
  const biome = getBiomeAt(vx, vz);
  // Deterministic biome-flavored archetype pools (fast sprinters/feral runners kept rare!)
  if (biome === 'ashfall_exclusion_zone') {
    if (r < 0.28) return 'hazmat_bio';
    if (r < 0.56) return 'uranium_ghoul';
    if (r < 0.78) return 'ash_walker';
    if (r < 0.90) return 'national_guard';
    if (r < 0.96) return 'miner_industrial';
    return 'feral_runner';
  }
  if (biome === 'scorched_timber_burn') {
    if (r < 0.34) return 'ash_walker';
    if (r < 0.58) return 'logger_brute';
    if (r < 0.74) return 'hazmat_bio';
    if (r < 0.86) return 'shambler';
    if (r < 0.95) return 'crawler';
    return 'fresh_sprinter';
  }
  if (biome === 'alpine_ridge' || biome === 'alpine_talus_ridge') {
    if (r < 0.34) return 'winter_trapper';
    if (r < 0.54) return 'miner_industrial';
    if (r < 0.70) return 'ranch_heavy';
    if (r < 0.84) return 'brisk_jogger';
    if (r < 0.94) return 'shambler';
    return 'feral_runner';
  }
  if (biome === 'frontier_town') {
    if (r < 0.18) return 'county_sheriff';
    if (r < 0.34) return 'riot_officer';
    if (r < 0.46) return 'national_guard';
    if (r < 0.64) return 'shambler';
    if (r < 0.78) return 'brisk_jogger';
    if (r < 0.90) return 'frail_exposed';
    if (r < 0.96) return 'crawler';
    return 'fresh_sprinter';
  }
  if (biome === 'flooded_quarry_flats') {
    if (r < 0.34) return 'miner_industrial';
    if (r < 0.54) return 'hazmat_bio';
    if (r < 0.72) return 'ranch_heavy';
    if (r < 0.86) return 'shambler';
    if (r < 0.95) return 'crawler';
    return 'fresh_sprinter';
  }
  if (biome === 'peat_bog_mire' || biome === 'river_meadow') {
    if (r < 0.24) return 'shambler';
    if (r < 0.42) return 'crawler';
    if (r < 0.58) return 'logger_brute';
    if (r < 0.72) return 'frail_exposed';
    if (r < 0.84) return 'ranch_heavy';
    if (r < 0.94) return 'brisk_jogger';
    return 'fresh_sprinter';
  }
  if (biome === 'alkali_salt_flats' || biome === 'red_badlands') {
    if (r < 0.24) return 'ash_walker';
    if (r < 0.44) return 'frail_exposed';
    if (r < 0.60) return 'ranch_heavy';
    if (r < 0.74) return 'miner_industrial';
    if (r < 0.84) return 'hazmat_bio';
    if (r < 0.93) return 'brisk_jogger';
    return 'feral_runner';
  }
  // Conifer forest & sage plains fallback + rich mixed frontier distribution
  if (r < 0.14) return 'shambler';
  if (r < 0.25) return 'brisk_jogger';
  if (r < 0.34) return 'crawler';
  if (r < 0.43) return 'ranch_heavy';
  if (r < 0.50) return 'frail_exposed';
  if (r < 0.58) return 'winter_trapper';
  if (r < 0.66) return 'miner_industrial';
  if (r < 0.72) return 'logger_brute';
  if (r < 0.78) return 'hazmat_bio';
  if (r < 0.84) return 'ash_walker';
  if (r < 0.89) return 'county_sheriff';
  if (r < 0.93) return 'riot_officer';
  if (r < 0.96) return 'national_guard';
  if (r < 0.985) return 'fresh_sprinter';
  return 'feral_runner';
}

function pickOutfitForArchetype(arch: InfectedArchetypeId, id: number): ZombieOutfitId {
  if (arch === 'county_sheriff') return 'sheriff_kevlar';
  if (arch === 'riot_officer') return 'riot_gear';
  if (arch === 'national_guard') return 'guard_plate';
  if (arch === 'miner_industrial') return 'miner_jacket';
  if (arch === 'hazmat_bio') return 'hazmat_yellow';
  if (arch === 'logger_brute') return 'logger_flannel';
  if (arch === 'ash_walker') return 'ash_burnt';
  if (arch === 'winter_trapper') return 'trapper_parka';
  if (arch === 'ranch_heavy') {
    const heavyPool: ZombieOutfitId[] = ['ranch_duster', 'red_flannel', 'overalls_tan', 'denim_trucker', 'mechanic_grease'];
    return heavyPool[Math.abs(id) % heavyPool.length];
  }
  if (arch === 'uranium_ghoul') return 'vault_hazmat';
  const civilianPool: ZombieOutfitId[] = [
    'red_flannel',
    'forest_flannel',
    'flannel_blue',
    'work_tunic',
    'ranch_duster',
    'denim_trucker',
    'emt_bloodied',
    'mechanic_grease',
    'ranger_green',
    'hoodie_charcoal',
    'overalls_tan',
    'sweater_rust',
  ];
  return civilianPool[Math.abs(id) % civilianPool.length];
}

function makeInfectedEntity(
  arch: InfectedArchetypeId,
  x: number,
  y: number,
  z: number,
  yaw: number,
  hpMult = 1.0,
  isSubterranean = false,
): InfectedEntity {
  const spec = INFECTED_ARCHETYPES[arch];
  const scaledHp = Math.round(spec.maxHp * hpMult);
  const id = nextInfectedId++;
  return {
    id,
    archetype: arch,
    outfitId: pickOutfitForArchetype(arch, id),
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    hp: scaledHp,
    maxHp: scaledHp,
    baseMaxHp: spec.maxHp,
    alive: true,
    koTimer: 0,
    hitFlashTimer: 0,
    staggerTimer: 0,
    state: 'idle',
    targetX: x,
    targetZ: z,
    alertTimer: 0,
    attackWindupTimer: 0,
    attackCooldown: 0,
    breachCooldown: 0,
    stridePhase: Math.random() * Math.PI * 2,
    homeX: x,
    homeZ: z,
    wanderTimer: 2 + Math.random() * 5,
    groundPitch: 0,
    steerBias: Math.random() < 0.5 ? 1 : -1,
    steerHoldTimer: 0,
    looted: false,
    isSubterranean,
  };
}

/**
 * Spawns a pack of alerted surface zombies grounded around `(cx, cz)` that immediately
 * investigate/converge toward `(targetX, targetZ)` (e.g., car alarm or vehicle explosion).
 */
export function spawnAlertedInfectedPack(
  world: HalfVoxelWorld,
  cx: number,
  cz: number,
  count: number,
  targetX: number,
  targetZ: number,
  hpMult = 1.0,
): InfectedEntity[] {
  const spawned: InfectedEntity[] = [];
  const arches: InfectedArchetypeId[] = ['shambler', 'brisk_jogger', 'fresh_sprinter', 'shambler', 'ranch_heavy'];
  for (let i = 0; i < count; i++) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.45;
    const spread = 1.6 + Math.random() * 3.8;
    const rx = cx + Math.cos(ang) * spread;
    const rz = cz + Math.sin(ang) * spread;
    world.ensureColumn(Math.floor(rx / 8), Math.floor(rz / 8));
    const spot = findGroundedNpcSpot(world, rx, rz, 0.3, 1.68, true);
    if (!spot) continue;
    const arch = arches[(i + Math.floor(Math.random() * arches.length)) % arches.length];
    const yawToTarget = Math.atan2(targetX - spot.x, targetZ - spot.z);
    const z = makeInfectedEntity(arch, spot.x, spot.y, spot.z, yawToTarget, hpMult, false);
    z.state = 'investigate';
    z.targetX = targetX;
    z.targetZ = targetZ;
    z.alertTimer = 42 + Math.random() * 18;
    spawned.push(z);
  }
  return spawned;
}

/**
 * Actively directs living surface infected within `maxDistM` of an alarming car to
 * switch into `investigate` mode and walk directly toward `(alarmX, alarmZ)`.
 * Zombies actively chasing/attacking the player at very close range (`<= playerProtectDistM`)
 * keep fighting the player instead of breaking off unrealistically.
 */
export function attractInfectedToAlarm(
  infectedList: InfectedEntity[],
  alarmX: number,
  alarmZ: number,
  maxDistM = 85,
  alertDurationSec = 24,
  playerX?: number,
  playerZ?: number,
  playerProtectDistM = 11,
): number {
  const maxD2 = maxDistM * maxDistM;
  const protectD2 = playerProtectDistM * playerProtectDistM;
  let attracted = 0;
  for (let i = 0; i < infectedList.length; i++) {
    const inf = infectedList[i];
    if (!inf.alive || inf.isSubterranean) continue;
    const dx = inf.x - alarmX;
    const dz = inf.z - alarmZ;
    if (dx * dx + dz * dz > maxD2) continue;
    if (inf.state === 'windup') continue;
    if (inf.state === 'chase' && playerX !== undefined && playerZ !== undefined) {
      const pdx = inf.x - playerX;
      const pdz = inf.z - playerZ;
      if (pdx * pdx + pdz * pdz <= protectD2) continue;
    }
    inf.state = 'investigate';
    inf.targetX = alarmX;
    inf.targetZ = alarmZ;
    inf.alertTimer = Math.max(inf.alertTimer, alertDurationSec);
    attracted++;
  }
  return attracted;
}

/**
 * Scales living infected HP cleanly when entering or leaving a Full Moon (1.5x HP on Full Moon!).
 */
export function applyMoonPhaseHpScaling(infectedList: InfectedEntity[], hpMult: number): void {
  for (const inf of infectedList) {
    if (!inf.alive) continue;
    const ratio = inf.maxHp > 0 ? inf.hp / inf.maxHp : 1;
    const nextMax = Math.round(inf.baseMaxHp * hpMult);
    if (nextMax !== inf.maxHp) {
      inf.maxHp = nextMax;
      inf.hp = Math.max(1, Math.round(nextMax * ratio));
    }
  }
}

/**
 * Spawns well-spaced Wyoming infected strictly outside a 65m safe buffer around player crash spawn,
 * spaced >= 22m apart on verified natural terrain with full mesh clearance (never on roofs or in walls!).
 */
export function spawnWyomingInfected(
  world: HalfVoxelWorld,
  spawnX = 60,
  spawnZ = 60,
  seed = 430720,
  hpMult = 1.0,
): InfectedEntity[] {
  const list: InfectedEntity[] = [];
  const targetCount = 52; // Zombies are the primary frontier threat (clearly outnumbering sparse wildlife)

  // Deterministic pseudo-random generator
  let s = (seed ^ 0x9e3779b9) >>> 0;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Spawn 3 cohesive roaming 4-5 zombie mini-hordes outside the 66m crash safe buffer
  for (let hIdx = 0; hIdx < 3; hIdx++) {
    const hordeAng = rand() * Math.PI * 2 + (hIdx * Math.PI * 2) / 3;
    const hordeDist = 72 + rand() * 34;
    const hordeCenterX = spawnX + Math.cos(hordeAng) * hordeDist;
    const hordeCenterZ = spawnZ + Math.sin(hordeAng) * hordeDist;
    const hordeGroupId = nextHordeId++;
    const packSize = 4 + (hIdx === 1 ? 1 : 0);
    for (let m = 0; m < packSize; m++) {
      const ox = (m - 1) * 2.2 + (rand() - 0.5) * 1.4;
      const oz = ((m % 2) - 0.5) * 2.3 + (rand() - 0.5) * 1.4;
      const arch: InfectedArchetypeId = m === 0 ? 'ranch_heavy' : m === 1 ? 'shambler' : m === 2 ? 'brisk_jogger' : 'fresh_sprinter';
      const spot = findGroundedNpcSpot(world, hordeCenterX + ox, hordeCenterZ + oz, 0.3, 1.68, true);
      if (spot && (spot.x - spawnX) * (spot.x - spawnX) + (spot.z - spawnZ) * (spot.z - spawnZ) >= 4356) {
        const z = makeInfectedEntity(arch, spot.x, spot.y, spot.z, hordeAng + 0.6, hpMult, false);
        z.hordeId = hordeGroupId;
        z.homeX = hordeCenterX;
        z.homeZ = hordeCenterZ;
        list.push(z);
      }
    }
  }

  // Enforce >= 12m spacing with a coarse 16m spatial cell map instead of O(n^2) scans
  const spawnCellMap = new Map<number, InfectedEntity[]>();
  const cellKey = (x: number, z: number) => (Math.floor(x / 16) + 2048) * 4096 + (Math.floor(z / 16) + 2048);
  const addToCellMap = (ent: InfectedEntity) => {
    const k = cellKey(ent.x, ent.z);
    let arr = spawnCellMap.get(k);
    if (!arr) { arr = []; spawnCellMap.set(k, arr); }
    arr.push(ent);
  };
  const hasWithinSq = (x: number, z: number, minDistSq: number): boolean => {
    const gcx = Math.floor(x / 16);
    const gcz = Math.floor(z / 16);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const arr = spawnCellMap.get((gcx + dx + 2048) * 4096 + (gcz + dz + 2048));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const o = arr[i];
          const ox = o.x - x;
          const oz = o.z - z;
          if (ox * ox + oz * oz < minDistSq) return true;
        }
      }
    }
    return false;
  };
  for (let i = 0; i < list.length; i++) addToCellMap(list[i]);

  for (let attempt = 0; attempt < 680 && list.length < targetCount; attempt++) {
    const angle = (list.length / targetCount) * Math.PI * 2 + (rand() - 0.5) * 0.65;
    const dist = 68 + rand() * 54; // Strictly outside 65m crash safe buffer with higher outer frontier density
    const candX = spawnX + Math.cos(angle) * dist;
    const candZ = spawnZ + Math.sin(angle) * dist;

    // Enforce >= 12m spacing for solo roamers so the frontier feels zombie-dominated
    if (hasWithinSq(candX, candZ, 144)) continue;

    const arch =
      list.length < SURFACE_INFECTED_ARCHETYPES.length
        ? SURFACE_INFECTED_ARCHETYPES[(list.length * 2) % SURFACE_INFECTED_ARCHETYPES.length]
        : pickArchetypeForCoord(Math.floor(candX / VOXEL_SIZE), Math.floor(candZ / VOXEL_SIZE), rand());
    const height = arch === 'crawler' ? 0.55 : 1.68;
    const spot = findGroundedNpcSpot(world, candX, candZ, 0.3, height, true);
    if (!spot) continue;
    if ((spot.x - spawnX) * (spot.x - spawnX) + (spot.z - spawnZ) * (spot.z - spawnZ) < 4356) continue;
    if (hasWithinSq(spot.x, spot.z, 144)) continue;

    // Face them naturally away/perpendicular to spawn on start so player can observe & use stealth!
    const awayYaw = Math.atan2(spot.x - spawnX, spot.z - spawnZ) + (rand() - 0.5) * 1.4;
    const ent = makeInfectedEntity(arch, spot.x, spot.y, spot.z, awayYaw, hpMult, false);
    list.push(ent);
    addToCellMap(ent);
  }

  return list;
}

/**
 * Spawns Uranium Sludge Ghouls strictly underground inside nuclear sludge caves.
 */
export function spawnUndergroundGhouls(
  ghoulCaves: Array<{ x: number; y: number; z: number }>,
  hpMult = 1.0,
): InfectedEntity[] {
  const ghouls: InfectedEntity[] = [];
  for (let i = 0; i < ghoulCaves.length; i++) {
    const c = ghoulCaves[i];
    for (let k = 0; k < 2; k++) {
      const ox = (k === 0 ? -1.4 : 1.5);
      const oz = (k === 0 ? 1.0 : -1.2);
      ghouls.push(makeInfectedEntity('uranium_ghoul', c.x + ox, c.y, c.z + oz, k * 2.4, hpMult, true));
    }
  }
  return ghouls;
}

/**
 * Spawns setting-matched denser infected inside run-down suburb neighborhoods.
 */
export function spawnSuburbInfected(
  world: HalfVoxelWorld,
  suburbZones: Array<{ x: number; z: number; radius: number }>,
  hpMult = 1.0,
): InfectedEntity[] {
  const out: InfectedEntity[] = [];
  const suburbPool: InfectedArchetypeId[] = ['shambler', 'brisk_jogger', 'crawler', 'fresh_sprinter', 'county_sheriff'];
  for (let i = 0; i < suburbZones.length; i++) {
    const z = suburbZones[i];
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2 + i * 0.6;
      const sx = z.x + Math.cos(ang) * (z.radius * 0.55);
      const sz = z.z + Math.sin(ang) * (z.radius * 0.55);
      const arch = suburbPool[(i + k) % suburbPool.length];
      const spot = findGroundedNpcSpot(world, sx, sz, 0.3, arch === 'crawler' ? 0.55 : 1.68, true);
      if (spot) {
        out.push(makeInfectedEntity(arch, spot.x, spot.y, spot.z, ang + 1.5, hpMult, false));
      }
    }
  }
  return out;
}

/**
 * Infinite-world infected streamer: despawns distant/stale infected beyond 112m and
 * maintains a sparse, atmospheric cap of 7 active roamers 46m..82m ahead.
 */
export function maintainInfiniteInfected(
  infectedList: InfectedEntity[],
  world: HalfVoxelWorld,
  playerX: number,
  playerZ: number,
  targetAlive = 38,
  hpMult = 1.0,
): void {
  // Despawn very distant surface zombies (preserve subterranean cave ghouls)
  for (let i = infectedList.length - 1; i >= 0; i--) {
    const inf = infectedList[i];
    if (inf.isSubterranean) continue;
    const d = Math.hypot(inf.x - playerX, inf.z - playerZ);
    if (d > 118 || (!inf.alive && inf.looted && d > 48) || (!inf.alive && d > 76)) {
      clearInfectedEntityCaches(inf.id);
      infectedList.splice(i, 1);
    }
  }

  let aliveCount = 0;
  for (const inf of infectedList) if (inf.alive && !inf.isSubterranean) aliveCount++;
  if (aliveCount >= targetAlive) return;

  const cellMap = new Map<number, InfectedEntity[]>();
  const cKey = (x: number, z: number) => (Math.floor(x / 16) + 2048) * 4096 + (Math.floor(z / 16) + 2048);
  const addCell = (o: InfectedEntity) => {
    const k = cKey(o.x, o.z);
    let arr = cellMap.get(k);
    if (!arr) { arr = []; cellMap.set(k, arr); }
    arr.push(o);
  };
  const anyNearSq = (x: number, z: number, distSq: number): boolean => {
    const gcx = Math.floor(x / 16);
    const gcz = Math.floor(z / 16);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const arr = cellMap.get((gcx + dx + 2048) * 4096 + (gcz + dz + 2048));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const o = arr[i];
          const ox = o.x - x;
          const oz = o.z - z;
          if (ox * ox + oz * oz < distSq) return true;
        }
      }
    }
    return false;
  };
  for (let i = 0; i < infectedList.length; i++) addCell(infectedList[i]);

  // Periodically spawn a cohesive 3-4 zombie roaming mini-horde when room exists
  if (targetAlive - aliveCount >= 3 && Math.random() < 0.55) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 50 + Math.random() * 32;
    const hcx = playerX + Math.cos(ang) * dist;
    const hcz = playerZ + Math.sin(ang) * dist;
    if (!anyNearSq(hcx, hcz, 169)) {
      const hordeGroupId = nextHordeId++;
      const packSize = 3 + (Math.random() < 0.45 ? 1 : 0);
      const hordeYaw = Math.random() * Math.PI * 2;
      for (let m = 0; m < packSize && aliveCount < targetAlive; m++) {
        const ox = (m - 1) * 2.2 + (Math.random() - 0.5) * 1.2;
        const oz = ((m % 2) - 0.5) * 2.2 + (Math.random() - 0.5) * 1.2;
        const arch = pickArchetypeForCoord(Math.floor((hcx + ox) / VOXEL_SIZE), Math.floor((hcz + oz) / VOXEL_SIZE), Math.random());
        const spot = findGroundedNpcSpot(world, hcx + ox, hcz + oz, 0.24, arch === 'crawler' ? 0.55 : 1.68);
        if (!spot) continue;
        const z = makeInfectedEntity(arch, spot.x, spot.y, spot.z, hordeYaw, hpMult, false);
        z.hordeId = hordeGroupId;
        z.homeX = hcx;
        z.homeZ = hcz;
        infectedList.push(z);
        addCell(z);
        aliveCount++;
      }
      if (aliveCount >= targetAlive) return;
    }
  }

  for (let attempt = 0; attempt < 14 && aliveCount < targetAlive; attempt++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 38 + Math.random() * 44;
    const cx = playerX + Math.cos(ang) * dist;
    const cz = playerZ + Math.sin(ang) * dist;
    if (anyNearSq(cx, cz, 144)) continue;

    const arch = pickArchetypeForCoord(Math.floor(cx / VOXEL_SIZE), Math.floor(cz / VOXEL_SIZE), Math.random());
    const height = arch === 'crawler' ? 0.55 : 1.68;
    const spot = findGroundedNpcSpot(world, cx, cz, 0.24, height);
    if (!spot) continue;
    const z = makeInfectedEntity(arch, spot.x, spot.y, spot.z, Math.random() * Math.PI * 2, hpMult, false);
    infectedList.push(z);
    addCell(z);
    aliveCount++;
  }
}

/**
 * Computes voxel-occluded sound level arriving at listener (lx, ly, lz) from source (sx, sy, sz),
 * accounting for inverse-square attenuation, solid block acousticLossDb, and downwind carry.
 */
export function sampleOccludedSoundDb(
  world: HalfVoxelWorld,
  sx: number,
  sy: number,
  sz: number,
  sourceDb: number,
  lx: number,
  ly: number,
  lz: number,
  windX: number,
  windZ: number,
): number {
  const dx = lx - sx;
  const dy = ly - sy;
  const dz = lz - sz;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.8) return sourceDb;

  // Inverse-square free-field decay
  let db = sourceDb - 20 * Math.log10(dist);

  // Downwind acoustic carry bonus / upwind loss
  const windAlong = (dx * windX + dz * windZ) / dist;
  db += Math.max(-8, Math.min(10, windAlong * 0.55));

  // March through intervening 0.5m voxels subtracting each solid wall's acousticLossDb
  const steps = Math.min(160, Math.max(2, Math.ceil(dist / 0.45)));
  let wallLoss = 0;
  let lastKey = -1;
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const vx = Math.floor((sx + dx * t) / VOXEL_SIZE);
    const vy = Math.floor((sy + dy * t) / VOXEL_SIZE);
    const vz = Math.floor((sz + dz * t) / VOXEL_SIZE);
    const k = packedVoxelKey(vx, vy, vz);
    if (k === lastKey) continue;
    lastKey = k;
    const bId = world.getBlock(vx, vy, vz);
    if (bId === BLOCK_IDS.AIR) continue;
    const item = getBlockCatalogItem(bId);
    if (item && item.acousticLossDb > 0) {
      wallLoss += item.acousticLossDb * 0.75;
      if (wallLoss > 65) break;
    }
  }
  return db - wallLoss;
}

/**
 * Immediately triggers retaliation aggro when a zombie is shot or struck in melee,
 * locking onto the attacker's position and alerting nearby infected within 11m.
 */
export function alertInfectedOnAttack(
  inf: InfectedEntity,
  attackerX: number,
  attackerZ: number,
  allInfected?: InfectedEntity[],
): void {
  if (inf.alive) {
    inf.state = 'chase';
    inf.targetX = attackerX;
    inf.targetZ = attackerZ;
    inf.alertTimer = Math.max(inf.alertTimer, 20);
    inf.yaw = Math.atan2(attackerX - inf.x, attackerZ - inf.z);
  }
  if (allInfected) {
    for (const peer of allInfected) {
      if (!peer.alive || peer.id === inf.id) continue;
      const pdx = peer.x - inf.x;
      const pdz = peer.z - inf.z;
      if (pdx * pdx + pdz * pdz <= 132.25) {
        peer.state = 'chase';
        peer.targetX = attackerX;
        peer.targetZ = attackerZ;
        peer.alertTimer = Math.max(peer.alertTimer, 15);
      }
    }
  }
}

/**
 * Resolves a ballistic impact against an infected entity's exact anatomical zone & worn armor.
 */
export function applyInfectedBallisticHit(
  inf: InfectedEntity,
  zone: 'head' | 'torso' | 'limbs',
  kineticEnergyJ: number,
  armorPenClass: number,
  dirX: number,
  dirZ: number,
  attackerX?: number,
  attackerZ?: number,
  allInfected?: InfectedEntity[],
  allowGore = true,
  specificLimb?: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg',
): {
  stoppedByArmor: boolean;
  damageDealt: number;
  killed: boolean;
  remainingEnergyJ: number;
  goreLimb?: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
  convertedToCrawler?: boolean;
} {
  const spec = INFECTED_ARCHETYPES[inf.archetype];
  const zoneArmor = zone === 'head' ? spec.headArmorClass : zone === 'torso' ? spec.torsoArmorClass : 0;

  // Compute attacker fallback direction if caller didn't pass explicit coordinates
  const aggroX = attackerX ?? inf.x - dirX * 14;
  const aggroZ = attackerZ ?? inf.z - dirZ * 14;

  // Armor check: torso vests/plates stop lower AP rounds as designed.
  // For headshots, any real firearm/ballistic shot hits the exposed face/jaw or punches through helmets
  // so armored zombies never feel invincible to clean face/head shots.
  const isWeakPelletOnHelmet = zone === 'head' && armorPenClass === 0 && kineticEnergyJ < 120;
  if (zoneArmor >= 2 && armorPenClass < zoneArmor && (zone !== 'head' || isWeakPelletOnHelmet)) {
    // Stopped by ceramic plate, Kevlar vest, or deflected weak stone! Minor blunt backface trauma only
    const bluntDmg = Math.max(4, (kineticEnergyJ * 0.008) * (1 - spec.bluntMitigation));
    inf.hp = Math.max(1, inf.hp - bluntDmg); // armor stop doesn't instantly one-shot
    inf.hitFlashTimer = 0.08;
    inf.staggerTimer = Math.max(inf.staggerTimer, 0.25 * (1 - spec.staggerResistance));
    const stDur = zone === 'head' ? 0.28 : 0.22;
    inf.stumbleTimer = stDur;
    inf.stumbleMaxTimer = stDur;
    inf.stumbleDirX = dirX;
    inf.stumbleDirZ = dirZ;
    inf.stumbleZone = zone;
    alertInfectedOnAttack(inf, aggroX, aggroZ, allInfected);
    return {
      stoppedByArmor: true,
      damageDealt: bluntDmg,
      killed: false,
      remainingEnergyJ: 0,
    };
  }

  // Winter-Clad / Ranch heavy soft layer absorption against low-energy buckshot/pistol
  const softFactor = zone === 'torso' && zoneArmor === 1 && kineticEnergyJ < 650 ? 1 - spec.bluntMitigation : 1;
  const zoneMult = zone === 'head' ? 3.6 : zone === 'torso' ? 1.15 : 0.72;
  let dmg = Math.min(280, (kineticEnergyJ * 0.048) * zoneMult * softFactor);
  // Crisp lethal headshot guarantee for real ballistic rounds (even against helmeted National Guard / Construction zombies)
  if (zone === 'head' && (kineticEnergyJ >= 220 || armorPenClass >= 1)) {
    dmg = Math.max(dmg, inf.maxHp);
  }

  // Per-leg HP tracking: hitting a leg depletes its HP and converts walker -> crawler in-place instead of killing
  let convertedToCrawler = false;
  let goreLimb: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' | undefined;
  const wasCrawling = isInfectedCrawling(inf);
  const legTarget: 'leftLeg' | 'rightLeg' | null =
    specificLimb === 'leftLeg' || specificLimb === 'rightLeg'
      ? specificLimb
      : null;

  if (zone === 'limbs' && inf.alive) {
    if (specificLimb === 'leftArm') inf.woundedArm = 'left';
    else if (specificLimb === 'rightArm') inf.woundedArm = 'right';
    else if (specificLimb === 'leftLeg') inf.woundedLeg = 'left';
    else if (specificLimb === 'rightLeg') inf.woundedLeg = 'right';
  }

  if (zone === 'limbs' && legTarget && inf.alive) {
    inf.legHp ??= {
      leftLeg: Math.max(20, Math.round(inf.maxHp * 0.34)),
      rightLeg: Math.max(20, Math.round(inf.maxHp * 0.34)),
    };
    inf.legHp[legTarget] = Math.max(0, inf.legHp[legTarget] - dmg);
    if (inf.legHp[legTarget] <= 0 && !(inf.severedLimbs?.[legTarget])) {
      // Cripple into crawler on the exact same model rather than killing on a leg shot
      inf.hp = Math.max(Math.min(inf.hp, Math.max(12, Math.round(inf.maxHp * 0.42))), inf.hp - dmg * 0.65);
      convertInfectedToCrawler(inf, legTarget);
      goreLimb = legTarget;
      convertedToCrawler = true;
    } else {
      inf.hp = Math.max(0, inf.hp - dmg);
    }
  } else {
    inf.hp = Math.max(0, inf.hp - dmg);
  }

  inf.hitFlashTimer = 0.06;
  if (isInfectedCrawling(inf)) {
    inf.crawlerHitTimer = 0.38;
    inf.crawlerAnimState = 'crawl_hit';
  }
  inf.staggerTimer = Math.max(inf.staggerTimer, 0.22 * (1 - spec.staggerResistance));
  const stDur = zone === 'head' ? 0.36 : zone === 'limbs' ? 0.26 : 0.30;
  inf.stumbleTimer = stDur;
  inf.stumbleMaxTimer = stDur;
  inf.stumbleDirX = dirX;
  inf.stumbleDirZ = dirZ;
  inf.stumbleZone = zone;
  inf.vx += dirX * (2.6 * (1 - spec.staggerResistance * 0.55));
  inf.vz += dirZ * (2.6 * (1 - spec.staggerResistance * 0.55));

  let killed = false;
  if (inf.hp <= 0 && inf.alive) {
    inf.alive = false;
    inf.koTimer = 0.01;
    inf.deathImpulseX = dirX;
    inf.deathImpulseZ = dirZ;
    inf.deathZone = zone === 'head' ? 'head' : zone === 'limbs' ? 'limb' : 'torso';
    if (isInfectedCrawling(inf)) inf.crawlerAnimState = 'crawl_death';
    killed = true;
    // Alert nearby peers even on kill!
    alertInfectedOnAttack(inf, aggroX, aggroZ, allInfected);
  } else {
    alertInfectedOnAttack(inf, aggroX, aggroZ, allInfected);
  }

  // Satisfying gore dismemberment ONLY when damage comes from a gore-capable weapon
  if (allowGore && !goreLimb) {
    const sev = (inf.severedLimbs ??= {});
    if (zone === 'head' && !sev.head && (killed || dmg >= 70)) {
      sev.head = true;
      goreLimb = 'head';
    } else if (zone === 'limbs' && dmg >= 18) {
      const allLimbs: Array<'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'> = [
        'leftArm',
        'rightArm',
        'leftLeg',
        'rightLeg',
      ];
      const preferred = specificLimb && specificLimb !== 'head' && !sev[specificLimb] ? specificLimb : null;
      const candidates = allLimbs.filter((k) => !sev[k]);
      if (preferred && (killed || Math.random() < 0.82)) {
        goreLimb = preferred;
        if ((preferred === 'leftLeg' || preferred === 'rightLeg') && !killed && !wasCrawling) {
          convertInfectedToCrawler(inf, preferred);
          convertedToCrawler = true;
        } else {
          sev[preferred] = true;
        }
      } else if (candidates.length > 0 && (killed || Math.random() < 0.72)) {
        goreLimb = candidates[Math.floor(Math.random() * candidates.length)];
        if ((goreLimb === 'leftLeg' || goreLimb === 'rightLeg') && !killed && !wasCrawling) {
          convertInfectedToCrawler(inf, goreLimb);
          convertedToCrawler = true;
        } else {
          sev[goreLimb] = true;
        }
      }
    } else if (killed && dmg >= 42 && Math.random() < 0.58) {
      const armKeys: Array<'leftArm' | 'rightArm'> = ['leftArm', 'rightArm'];
      const candidates = armKeys.filter((k) => !sev[k]);
      if (candidates.length > 0) {
        goreLimb = candidates[Math.floor(Math.random() * candidates.length)];
        sev[goreLimb] = true;
      }
    }
  }

  return {
    stoppedByArmor: false,
    damageDealt: dmg,
    killed,
    remainingEnergyJ: Math.max(0, kineticEnergyJ - 950),
    goreLimb,
    convertedToCrawler,
  };
}

export interface InfectedFoeRaider {
  id: number;
  x: number;
  y: number;
  z: number;
  hp: number;
  alive: boolean;
  koTimer: number;
  hitFlashTimer: number;
  detectionMeter: number;
  state: 'patrol' | 'suspicious' | 'investigate' | 'combat';
  alertTimer: number;
}

export interface InfectedFoeNpc {
  id: string;
  x: number;
  y: number;
  z: number;
  hp?: number;
  maxHp?: number;
  alive?: boolean;
  hitFlashTimer?: number;
}

export interface InfectedFoeWildlife {
  id: number;
  species: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  alive: boolean;
  hitFlashTimer: number;
  fallTimer: number;
  state: string;
}

/**
 * Steps sensory perception (LOS, voxel-occluded sound, downwind blood scent),
 * biomechanical cold stiffness, wooden barricade breaching, attack telegraphing, crowd token pool,
 * carcass feeding ('eat'), mini-horde cohesion, and combat against Raiders, Townsfolk NPCs, and Wildlife!
 */
export function stepInfectedAI(
  infectedList: InfectedEntity[],
  player: CharacterState,
  world: HalfVoxelWorld,
  climate: ClimateState,
  sounds: SoundStimulus[],
  scents: ScentNode[],
  dt: number,
  playerVulnerable = true,
  damageMult = 1.0,
  raiders: InfectedFoeRaider[] = [],
  npcs: InfectedFoeNpc[] = [],
  extraPlayers: CharacterState[] = [],
  wildlife: InfectedFoeWildlife[] = [],
  playerArmorRatio = 0,
  detectMult = 1.0,
  playerBlockingMelee = false,
): {
  playerHit?: { zone: HitZoneId; damage: number; attackerLabel: string; victimChar?: CharacterState; attackerX?: number; attackerZ?: number; blocked?: boolean };
  playerHits?: Array<{ zone: HitZoneId; damage: number; attackerLabel: string; victimChar?: CharacterState; attackerX?: number; attackerZ?: number; blocked?: boolean }>;
  raiderKilledId?: number;
  raiderKilledIds?: number[];
  wildlifeKilledId?: number;
  wildlifeKilledIds?: number[];
  npcKilledId?: string;
  npcKilledIds?: string[];
  telegraphTriggered: boolean;
  eatingTriggered: boolean;
  woodBreached?: { vx: number; vy: number; vz: number };
  woodBreachedList?: Array<{ vx: number; vy: number; vz: number }>;
  doorBeatenList: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; isMetal: boolean; broken: boolean }>;
} {
  infectedAiTick = (infectedAiTick + 1) | 0;
  let playerHit: { zone: HitZoneId; damage: number; attackerLabel: string; victimChar?: CharacterState; attackerX?: number; attackerZ?: number; blocked?: boolean } | undefined;
  const playerHits: Array<{ zone: HitZoneId; damage: number; attackerLabel: string; victimChar?: CharacterState; attackerX?: number; attackerZ?: number; blocked?: boolean }> = [];
  let raiderKilledId: number | undefined;
  const raiderKilledIds: number[] = [];
  let wildlifeKilledId: number | undefined;
  const wildlifeKilledIds: number[] = [];
  let npcKilledId: string | undefined;
  const npcKilledIds: string[] = [];
  let telegraphTriggered = false;
  let eatingTriggered = false;
  let woodBreached: { vx: number; vy: number; vz: number } | undefined;
  const woodBreachedList: Array<{ vx: number; vy: number; vz: number }> = [];
  const doorBeatenList: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; isMetal: boolean; broken: boolean }> = [];

  // Helper: quick voxel line-of-sight check between two world positions
  const hasLosBetween = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
  ): boolean => {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.35) return true;
    return !world.raycast(ax, ay, az, dx / len, dy / len, dz / len, Math.max(0.15, len - 0.25), false);
  };

  _infRaiderById.clear();
  const raiderById = _infRaiderById;
  for (let i = 0; i < raiders.length; i++) raiderById.set(raiders[i].id, raiders[i]);
  _infNpcById.clear();
  const npcById = _infNpcById;
  for (let i = 0; i < npcs.length; i++) npcById.set(npcs[i].id, npcs[i]);
  _infWildlifeById.clear();
  const wildlifeById = _infWildlifeById;
  for (let i = 0; i < wildlife.length; i++) wildlifeById.set(wildlife[i].id, wildlife[i]);

  // Helper: settle gravity on non-moving states (eat, windup, recover, stagger, close idle)
  const applySimpleGravity = (inf: InfectedEntity, npcRadius: number) => {
    if (world.hasColumnGenerator && !world.isColumnGenerated(Math.floor(inf.x / 8), Math.floor(inf.z / 8))) {
      infectedSimpleGroundCache.delete(inf.id);
      inf.vy = 0;
      return;
    }
    const distSq = (inf.x - player.x) * (inf.x - player.x) + (inf.z - player.z) * (inf.z - player.z);
    let cached = infectedSimpleGroundCache.get(inf.id);
    if (!cached || distSq <= 1600 || ((inf.id + infectedAiTick) & 3) === 0) {
      const standFloor = world.getSupportFloorY(inf.x, inf.y + 0.06, inf.z, npcRadius * 0.72, 0.54);
      const waterY = world.getWaterSurfaceY(inf.x, inf.y + 0.35, inf.z, 2.2, true);
      cached = { standFloor, waterY };
      infectedSimpleGroundCache.set(inf.id, cached);
    }
    const swimFloor = cached.waterY > 0 ? cached.waterY - (isInfectedCrawling(inf) ? 0.35 : 1.0) : -1;
    const targetFloor = swimFloor > cached.standFloor ? swimFloor : cached.standFloor;
    resolveEntityVerticalMove(inf, targetFloor, 0.54, cached.waterY > 0 && swimFloor >= cached.standFloor, dt);
  };

  // Crowd attack token pool (max 3 simultaneous melee windups for fair readability)
  let activeWindups = 0;
  for (const inf of infectedList) {
    if (inf.alive && inf.state === 'windup') activeWindups++;
  }

  const allCandidatePlayers: CharacterState[] =
    extraPlayers.length > 0 ? [player, ...extraPlayers] : [player];

  _infHordeLeaders.clear();
  const hordeLeaders = _infHordeLeaders;
  for (const inf of infectedList) {
    if (inf.alive && inf.hordeId !== undefined && !hordeLeaders.has(inf.hordeId)) {
      hordeLeaders.set(inf.hordeId, inf);
    }
  }
  for (const inf of infectedList) {
    if (inf.hitFlashTimer > 0) inf.hitFlashTimer = Math.max(0, inf.hitFlashTimer - dt);

    if (!inf.alive) {
      if (inf.koTimer < 1.0) inf.koTimer = Math.min(1.0, inf.koTimer + dt * 2.2);
      inf.deadAgeSec = (inf.deadAgeSec ?? 0) + dt;
      if (
        lastLosPlayer.has(inf.id) ||
        lastLosRaiderId.has(inf.id) ||
        lastLosNpcId.has(inf.id) ||
        windupTargets.has(inf.id) ||
        infectedSimpleGroundCache.has(inf.id)
      ) {
        clearInfectedEntityCaches(inf.id);
      }
      continue;
    }

    const spec = INFECTED_ARCHETYPES[inf.archetype];
    if (inf.staggerTimer > 0) inf.staggerTimer = Math.max(0, inf.staggerTimer - dt);
    if (inf.stumbleTimer && inf.stumbleTimer > 0) inf.stumbleTimer = Math.max(0, inf.stumbleTimer - dt);
    if (inf.attackCooldown > 0) inf.attackCooldown = Math.max(0, inf.attackCooldown - dt);
    if (inf.breachCooldown > 0) inf.breachCooldown = Math.max(0, inf.breachCooldown - dt);
    if (inf.bangingDoorTimer && inf.bangingDoorTimer > 0) {
      inf.bangingDoorTimer = Math.max(0, inf.bangingDoorTimer - dt);
      if (inf.bangingDoorTimer <= 0) inf.bangingDoor = false;
    } else if (inf.bangingDoor) {
      inf.bangingDoor = false;
    }

    // Pick nearest alive player target when multiple players exist (retargets cleanly on death/disconnect)
    let activePlayer = player;
    if (allCandidatePlayers.length > 1) {
      let bestPScore2 = Infinity;
      for (const cp of allCandidatePlayers) {
        if (!cp.bio.alive) continue;
        const cdx = cp.x - inf.x;
        const cdz = cp.z - inf.z;
        const invVis = 1 / Math.max(0.4, cp.stealthVisibility || 1);
        const eff2 = (cdx * cdx + cdz * cdz) * invVis * invVis;
        if (eff2 < bestPScore2) {
          bestPScore2 = eff2;
          activePlayer = cp;
        }
      }
    }

    const dxP = activePlayer.x - inf.x;
    const dzP = activePlayer.z - inf.z;
    const distP = Math.hypot(dxP, dzP);
    const pEyeY = activePlayer.y + activePlayer.eyeHeight;

    // Handle active carcass-feeding state unless interrupted by close threat
    if (inf.state === 'eat') {
      inf.eatTimer = (inf.eatTimer ?? 0) - dt;
      inf.vx = 0;
      inf.vz = 0;
      if (inf.eatTargetX !== undefined && inf.eatTargetZ !== undefined) {
        const eyaw = Math.atan2(inf.eatTargetX - inf.x, inf.eatTargetZ - inf.z);
        let dyaw = eyaw - inf.yaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        inf.yaw += dyaw * Math.min(1, dt * 6);
      }
      const interruptedByPlayer = playerVulnerable && activePlayer.bio.alive && distP < 5.5;
      if (interruptedByPlayer || (inf.eatTimer ?? 0) <= 0) {
        inf.eatTimer = 0;
        inf.state = interruptedByPlayer ? 'chase' : 'idle';
        if (interruptedByPlayer) {
          inf.targetX = activePlayer.x;
          inf.targetZ = activePlayer.z;
          inf.alertTimer = 8.0;
        }
      } else {
        applySimpleGravity(inf, isInfectedCrawling(inf) ? 0.24 : 0.21);
        continue;
      }
    }

    const isCrawlingNow = isInfectedCrawling(inf);
    if (inf.crawlerHitTimer && inf.crawlerHitTimer > 0) {
      inf.crawlerHitTimer = Math.max(0, inf.crawlerHitTimer - dt);
    }
    const npcRadius = isCrawlingNow ? 0.24 : inf.archetype === 'ranch_heavy' ? 0.24 : 0.21;
    const npcHeight = isCrawlingNow ? 0.56 : 1.72;

    // Find nearest living hostile non-player targets (Raider, Frontier NPC, or Wildlife prey)
    let nearestFoeRaider: InfectedFoeRaider | null = null;
    let nearestFoeDist2 = 484; // 22m^2
    for (const r of raiders) {
      if (!r.alive) continue;
      const rdx = r.x - inf.x;
      const rdz = r.z - inf.z;
      const d2 = rdx * rdx + rdz * rdz;
      if (d2 < nearestFoeDist2) {
        nearestFoeDist2 = d2;
        nearestFoeRaider = r;
      }
    }
    const nearestFoeDist = nearestFoeRaider ? Math.sqrt(nearestFoeDist2) : Infinity;

    let nearestNpc: InfectedFoeNpc | null = null;
    let nearestNpcDist2 = 324; // 18m^2
    for (const n of npcs) {
      if (n.alive === false) continue;
      const ndx = n.x - inf.x;
      const ndz = n.z - inf.z;
      const d2 = ndx * ndx + ndz * ndz;
      if (d2 < nearestNpcDist2) {
        nearestNpcDist2 = d2;
        nearestNpc = n;
      }
    }
    const nearestNpcDist = nearestNpc ? Math.sqrt(nearestNpcDist2) : Infinity;

    let nearestWildlife: InfectedFoeWildlife | null = null;
    let nearestWildDist2 = 256; // 16m^2
    for (const w of wildlife) {
      if (!w.alive) continue;
      if (
        w.species === 'giant_spider' ||
        w.species === 'bark_scorpion' ||
        w.species === 'darkling_beetle' ||
        w.species === 'dragonfly'
      ) {
        continue;
      }
      const wdx = w.x - inf.x;
      const wdz = w.z - inf.z;
      const d2 = wdx * wdx + wdz * wdz;
      if (d2 < nearestWildDist2 && Math.abs(w.y - inf.y) < 4.0) {
        nearestWildDist2 = d2;
        nearestWildlife = w;
      }
    }
    const nearestWildDist = nearestWildlife ? Math.sqrt(nearestWildDist2) : Infinity;

    // 1. Strictly Physical Sensory Perception (Directional FOV Vision Cone + Occluded Sound + Downwind Blood Scent)
    let perceived = false;
    let chaseTargetKind: 'player' | 'raider' | 'npc' | 'wildlife' = 'player';
    let chaseTargetId: number | string | undefined;

    const infEyeY = inf.y + (isCrawlingNow ? 0.36 : 1.55);
    const fwdX = Math.sin(inf.yaw);
    const fwdZ = Math.cos(inf.yaw);

    // Prioritize Raiders / NPCs if closer and visibly seen (no wallhack!)
    if (nearestFoeRaider && (!playerVulnerable || nearestFoeDist < distP * 0.9 || distP > 26)) {
      const rdx = nearestFoeRaider.x - inf.x;
      const rdz = nearestFoeRaider.z - inf.z;
      const cosR = nearestFoeDist > 0.05 ? (rdx * fwdX + rdz * fwdZ) / nearestFoeDist : 1;
      const canLookR = inf.state === 'chase' || cosR >= -0.05 || nearestFoeDist < 4.0;
      if (canLookR) {
        const needCastR =
          ((inf.id + infectedAiTick) & 3) === 0 ||
          nearestFoeDist < 8 ||
          lastLosRaiderId.get(inf.id) !== nearestFoeRaider.id;
        let hasLosR: boolean;
        if (needCastR) {
          hasLosR = hasLosBetween(inf.x, infEyeY, inf.z, nearestFoeRaider.x, nearestFoeRaider.y + 1.4, nearestFoeRaider.z);
          lastLosRaiderId.set(inf.id, nearestFoeRaider.id);
          lastLosRaider.set(inf.id, hasLosR);
        } else {
          hasLosR = lastLosRaider.get(inf.id) ?? false;
        }
        if (hasLosR) {
          perceived = true;
          chaseTargetKind = 'raider';
          chaseTargetId = nearestFoeRaider.id;
          inf.targetX = nearestFoeRaider.x;
          inf.targetZ = nearestFoeRaider.z;
          inf.alertTimer = 8.0;
          if (inf.state === 'idle' || inf.state === 'investigate') inf.state = 'chase';
        }
      }
    }

    if (!perceived && nearestNpc && (!playerVulnerable || nearestNpcDist < distP * 0.85)) {
      const ndx = nearestNpc.x - inf.x;
      const ndz = nearestNpc.z - inf.z;
      const cosN = nearestNpcDist > 0.05 ? (ndx * fwdX + ndz * fwdZ) / nearestNpcDist : 1;
      const canLookN = inf.state === 'chase' || cosN >= -0.05 || nearestNpcDist < 4.0;
      if (canLookN) {
        const needCastN =
          ((inf.id + infectedAiTick) & 3) === 0 ||
          nearestNpcDist < 8 ||
          lastLosNpcId.get(inf.id) !== nearestNpc.id;
        let hasLosN: boolean;
        if (needCastN) {
          hasLosN = hasLosBetween(inf.x, infEyeY, inf.z, nearestNpc.x, nearestNpc.y + 1.4, nearestNpc.z);
          lastLosNpcId.set(inf.id, nearestNpc.id);
          lastLosNpc.set(inf.id, hasLosN);
        } else {
          hasLosN = lastLosNpc.get(inf.id) ?? false;
        }
        if (hasLosN) {
          perceived = true;
          chaseTargetKind = 'npc';
          chaseTargetId = nearestNpc.id;
          inf.targetX = nearestNpc.x;
          inf.targetZ = nearestNpc.z;
          inf.alertTimer = 6.5;
          if (inf.state === 'idle' || inf.state === 'investigate') inf.state = 'chase';
        }
      }
    }

    if (!perceived && playerVulnerable && activePlayer.bio.alive) {
      // Directional Field-of-View Check: zombies ONLY see you inside their forward FOV cone!
      const cosFov = distP > 0.05 ? (dxP * fwdX + dzP * fwdZ) / distP : 1;
      const fovMult =
        inf.state === 'chase'
          ? cosFov >= -0.45 ? 1.0 : 0.72
          : cosFov >= 0.15
            ? 1.0
            : cosFov >= -0.18
              ? 0.72
              : distP < 3.8
                ? 1.0
                : 0.0;

      const baseVis = activePlayer.stance === 'prone' ? 16 : activePlayer.stance === 'crouch' ? 25 : 38;
      const visRange =
        fovMult <= 0
          ? 0
          : Math.max(3.6, Math.min(climate.visibilityM * 0.68, baseVis * activePlayer.stealthVisibility * fovMult * Math.max(0.75, detectMult)));

      if (visRange > 0 && distP < visRange) {
        const needCastP =
          ((inf.id + infectedAiTick) & 3) === 0 ||
          distP < 12 ||
          (inf.state === 'chase' && ((inf.id + infectedAiTick) & 1) === 0) ||
          !lastLosPlayer.has(inf.id);
        let hasLosP: boolean;
        if (needCastP) {
          const dyP = pEyeY - infEyeY;
          const dirLen = Math.sqrt(dxP * dxP + dyP * dyP + dzP * dzP) || 1;
          const losHit = world.raycast(
            inf.x,
            infEyeY,
            inf.z,
            dxP / dirLen,
            dyP / dirLen,
            dzP / dirLen,
            Math.max(0.2, distP - 0.35),
            true,
          );
          hasLosP = !losHit;
          lastLosPlayer.set(inf.id, hasLosP);
        } else {
          hasLosP = lastLosPlayer.get(inf.id) ?? false;
        }
        if (hasLosP) {
          const isPlayerMoving = activePlayer.vx * activePlayer.vx + activePlayer.vz * activePlayer.vz > 0.1225;
          const prevDet = inf.detectionMeter ?? 0;
          const rate = computeStealthDetectionRate({
            distM: distP,
            maxVisRangeM: visRange,
            cosFov,
            stance: activePlayer.stance,
            hasLos: true,
            isMoving: isPlayerMoving,
            alreadyAlerted: inf.state === 'chase',
          });
          const nextDet = Math.max(0, Math.min(1, prevDet + rate * dt));
          inf.detectionMeter = nextDet;
          if (nextDet >= 1.0 || inf.state === 'chase') {
            perceived = true;
            chaseTargetKind = 'player';
            inf.targetX = activePlayer.x;
            inf.targetZ = activePlayer.z;
            inf.alertTimer = 15.0;
            if (inf.state === 'idle' || inf.state === 'investigate') {
              inf.state = 'chase';
              // Aggressive pack scream & horde cascade alert spread
              for (const peer of infectedList) {
                if (!peer.alive || peer.id === inf.id || peer.state === 'eat' || peer.state === 'chase') continue;
                const sameHorde = inf.hordeId !== undefined && peer.hordeId === inf.hordeId;
                const alertRange = sameHorde ? 28.0 : 18.0;
                const pdx = peer.x - inf.x;
                const pdz = peer.z - inf.z;
                if (pdx * pdx + pdz * pdz < alertRange * alertRange && Math.abs(peer.y - inf.y) < 5.5) {
                  peer.state = sameHorde || pdx * pdx + pdz * pdz < 121 ? 'chase' : 'investigate';
                  peer.targetX = activePlayer.x;
                  peer.targetZ = activePlayer.z;
                  peer.alertTimer = Math.max(peer.alertTimer, sameHorde ? 13.5 : 10.0);
                }
              }
            }
          } else if (nextDet >= 0.42 && inf.state === 'idle') {
            inf.state = 'investigate';
            inf.targetX = activePlayer.x;
            inf.targetZ = activePlayer.z;
            inf.alertTimer = Math.max(inf.alertTimer, 4.5);
          }
        }
      } else {
        inf.detectionMeter = Math.max(0, (inf.detectionMeter ?? 0) - 0.3 * dt);
      }

      if (!perceived) {
        for (const snd of sounds) {
          const heardDb = sampleOccludedSoundDb(
            world,
            snd.x,
            snd.y,
            snd.z,
            snd.db,
            inf.x,
            inf.y + 1.4,
            inf.z,
            climate.windX,
            climate.windZ,
          );
          if (heardDb > 30) {
            inf.targetX = snd.x;
            inf.targetZ = snd.z;
            inf.alertTimer = Math.max(inf.alertTimer, 8.5);
            if (inf.state === 'idle') inf.state = 'investigate';
            break;
          }
        }
      }

      if (!perceived && inf.state === 'idle') {
        const windLen = Math.hypot(climate.windX, climate.windZ);
        for (const sc of scents) {
          if (sc.intensity <= 0.15) continue;
          const sdx = inf.x - sc.x;
          const sdz = inf.z - sc.z;
          const sd2 = sdx * sdx + sdz * sdz;
          if (sd2 > 144) continue;
          const sd = Math.sqrt(sd2);
          const downwindAlign = windLen > 0.2 && sd > 0.5 ? (sdx * climate.windX + sdz * climate.windZ) / (sd * windLen) : 0;
          const maxScentRange = 7.0 + downwindAlign * 4.5;
          if (sd < maxScentRange && hasLosBetween(inf.x, infEyeY, inf.z, sc.x, inf.y + 0.8, sc.z)) {
            inf.targetX = sc.x;
            inf.targetZ = sc.z;
            inf.alertTimer = 4.5;
            inf.state = 'investigate';
            break;
          }
        }
      }

      // Realistic muffled indoor awareness: only nearby MOVING players draw zombies to investigate
      // (no psychic wallhacks on silent crouched survivors hiding behind closed walls!)
      if (!perceived && activePlayer.underRoof && distP < 8.5 && Math.abs(activePlayer.y - inf.y) < 3.5) {
        const isMovingAudibly = activePlayer.vx * activePlayer.vx + activePlayer.vz * activePlayer.vz > 0.36;
        const indoorDetectRange =
          activePlayer.stance === 'prone'
            ? 0
            : activePlayer.stance === 'crouch'
              ? isMovingAudibly ? 4.2 : 0
              : isMovingAudibly ? 7.8 : 2.8;
        if (indoorDetectRange > 0 && distP < indoorDetectRange * Math.max(0.8, detectMult)) {
          inf.targetX = activePlayer.x;
          inf.targetZ = activePlayer.z;
          inf.alertTimer = Math.max(inf.alertTimer, 6.5);
          if (inf.state === 'idle') {
            inf.state = 'investigate';
          }
        }
      }
    }

    // Hunt nearby visible wildlife prey if no hostile humanoid target was perceived
    if (
      !perceived &&
      nearestWildlife &&
      (!playerVulnerable || distP > 14) &&
      hasLosBetween(inf.x, infEyeY, inf.z, nearestWildlife.x, nearestWildlife.y + 0.6, nearestWildlife.z)
    ) {
      perceived = true;
      chaseTargetKind = 'wildlife';
      chaseTargetId = nearestWildlife.id;
      inf.targetX = nearestWildlife.x;
      inf.targetZ = nearestWildlife.z;
      inf.alertTimer = Math.max(inf.alertTimer, 4.5);
      if (inf.state === 'idle' || inf.state === 'investigate') inf.state = 'chase';
    } else if (!perceived && !playerVulnerable) {
      // Creative mode: immediately drop any lingering player aggro
      if (inf.state === 'chase' || inf.state === 'windup' || inf.state === 'investigate') {
        if (inf.state === 'windup') {
          activeWindups = Math.max(0, activeWindups - 1);
          windupTargets.delete(inf.id);
        }
        inf.state = 'idle';
        inf.alertTimer = 0;
      }
    }

    if (inf.alertTimer > 0) {
      inf.alertTimer = Math.max(0, inf.alertTimer - dt);
      if (inf.alertTimer <= 0 && inf.state !== 'windup') {
        inf.state = 'idle';
      }
    }

    // 2. Attack Telegraph Windup -> Active Strike -> Recovery (or Carcass Feeding 'eat')
    if (inf.state === 'windup') {
      applySimpleGravity(inf, npcRadius);
      inf.attackWindupTimer -= dt;
      // Forward lunge rush during telegraph so zombie strikes feel fast and dangerous!
      const locked = windupTargets.get(inf.id);
      if (!locked || locked.kind === 'player') {
        const dxL = activePlayer.x - inf.x;
        const dzL = activePlayer.z - inf.z;
        const dL = Math.hypot(dxL, dzL);
        if (dL > 0.72 && dL < 3.0) {
          const lungeStep = (inf.archetype === 'fresh_sprinter' ? 3.2 : 2.15) * dt;
          const nx = inf.x + (dxL / dL) * lungeStep;
          const nz = inf.z + (dzL / dL) * lungeStep;
          if (!world.collidesBox(nx, inf.y, nz, npcRadius, isCrawlingNow ? 0.56 : 1.56)) {
            inf.x = nx;
            inf.z = nz;
          }
        }
      }
      const tgtKind = locked?.kind ?? chaseTargetKind;
      const rCand = tgtKind === 'raider' && locked?.id !== undefined ? raiderById.get(locked.id as number) : undefined;
      const lockedRaider = tgtKind === 'raider' ? (rCand && rCand.alive ? rCand : nearestFoeRaider) : null;
      const nCand = tgtKind === 'npc' && locked?.id !== undefined ? npcById.get(locked.id as string) : undefined;
      const lockedNpc = tgtKind === 'npc' ? (nCand && nCand.alive !== false ? nCand : nearestNpc) : null;
      const wCand = tgtKind === 'wildlife' && locked?.id !== undefined ? wildlifeById.get(locked.id as number) : undefined;
      const lockedWild = tgtKind === 'wildlife' ? (wCand && wCand.alive ? wCand : nearestWildlife) : null;

      const strikeX =
        lockedRaider ? lockedRaider.x
          : lockedNpc ? lockedNpc.x
            : lockedWild ? lockedWild.x
              : activePlayer.x;
      const strikeZ =
        lockedRaider ? lockedRaider.z
          : lockedNpc ? lockedNpc.z
            : lockedWild ? lockedWild.z
              : activePlayer.z;
      const strikeYaw = Math.atan2(strikeX - inf.x, strikeZ - inf.z);
      const strikeDy = Math.atan2(Math.sin(strikeYaw - inf.yaw), Math.cos(strikeYaw - inf.yaw));
      const windupTurnRate = inf.archetype === 'fresh_sprinter' ? 11.5 : inf.archetype === 'ranch_heavy' ? 6.2 : 8.5;
      inf.yaw = (Number.isFinite(inf.yaw) ? inf.yaw : 0) + strikeDy * (1 - Math.exp(-windupTurnRate * dt));
      if (inf.attackWindupTimer <= 0) {
        let enteredEat = false;
        const vReach = isCrawlingNow ? 0.95 : 1.35;
        if (
          tgtKind === 'raider' &&
          lockedRaider &&
          Math.abs(lockedRaider.y - inf.y) <= vReach &&
          (lockedRaider.x - inf.x) ** 2 + (lockedRaider.z - inf.z) ** 2 < 4.6225 &&
          hasLosBetween(inf.x, infEyeY, inf.z, lockedRaider.x, lockedRaider.y + 1.1, lockedRaider.z)
        ) {
          lockedRaider.hp = Math.max(0, lockedRaider.hp - spec.meleeDamage);
          lockedRaider.hitFlashTimer = 0.14;
          lockedRaider.detectionMeter = 1.0;
          lockedRaider.state = 'combat';
          lockedRaider.alertTimer = 14;
          if (lockedRaider.hp <= 0) {
            lockedRaider.alive = false;
            lockedRaider.koTimer = 0.01;
            raiderKilledId = lockedRaider.id;
            raiderKilledIds.push(lockedRaider.id);
            if (!playerVulnerable || distP > 6.5) {
              inf.state = 'eat';
              inf.eatTimer = 3.5;
              inf.eatTargetX = lockedRaider.x;
              inf.eatTargetZ = lockedRaider.z;
              eatingTriggered = true;
              enteredEat = true;
            }
          }
        } else if (
          tgtKind === 'npc' &&
          lockedNpc &&
          lockedNpc.alive !== false &&
          Math.abs(lockedNpc.y - inf.y) <= vReach &&
          (lockedNpc.x - inf.x) ** 2 + (lockedNpc.z - inf.z) ** 2 < 4.2025 &&
          hasLosBetween(inf.x, infEyeY, inf.z, lockedNpc.x, lockedNpc.y + 1.1, lockedNpc.z)
        ) {
          const prevHp = lockedNpc.hp ?? 120;
          lockedNpc.hp = Math.max(0, prevHp - spec.meleeDamage);
          lockedNpc.hitFlashTimer = 0.16;
          if (lockedNpc.hp <= 0) {
            lockedNpc.alive = false;
            npcKilledId = lockedNpc.id;
            npcKilledIds.push(lockedNpc.id);
            if (!playerVulnerable || distP > 6.5) {
              inf.state = 'eat';
              inf.eatTimer = 3.6;
              inf.eatTargetX = lockedNpc.x;
              inf.eatTargetZ = lockedNpc.z;
              eatingTriggered = true;
              enteredEat = true;
            }
          }
        } else if (
          tgtKind === 'wildlife' &&
          lockedWild &&
          lockedWild.alive &&
          Math.abs(lockedWild.y - inf.y) <= vReach &&
          (lockedWild.x - inf.x) ** 2 + (lockedWild.z - inf.z) ** 2 < 4.41 &&
          hasLosBetween(inf.x, infEyeY, inf.z, lockedWild.x, lockedWild.y + 0.45, lockedWild.z)
        ) {
          lockedWild.hp = Math.max(0, lockedWild.hp - spec.meleeDamage * 1.45);
          lockedWild.hitFlashTimer = 0.16;
          if (lockedWild.hp <= 0) {
            lockedWild.alive = false;
            lockedWild.fallTimer = 0;
            wildlifeKilledId = lockedWild.id;
            wildlifeKilledIds.push(lockedWild.id);
            inf.state = 'eat';
            inf.eatTimer = 3.8;
            inf.eatTargetX = lockedWild.x;
            inf.eatTargetZ = lockedWild.z;
            eatingTriggered = true;
            enteredEat = true;
          }
        } else if (
          tgtKind === 'player' &&
          playerVulnerable &&
          distP < 1.98 &&
          Math.abs(activePlayer.y - inf.y) <= vReach &&
          activePlayer.bio.alive &&
          hasLosBetween(inf.x, infEyeY, inf.z, activePlayer.x, activePlayer.y + Math.min(1.1, activePlayer.eyeHeight), activePlayer.z)
        ) {
          const zones: HitZoneId[] =
            isInfectedCrawling(inf)
              ? ['leftLeg', 'rightLeg']
              : ['thorax', 'leftArm', 'rightArm', 'abdomen', 'head'];
          const hitZone = zones[Math.floor(Math.random() * zones.length)];
          const armorMult = 1 - Math.max(0, Math.min(0.78, playerArmorRatio));
          const bleedChance = (isInfectedCrawling(inf) ? Math.max(spec.bleedChance, 0.35) : spec.bleedChance) * (1 - Math.max(0, Math.min(0.6, playerArmorRatio * 0.65)));
          const rawBleed = Math.random() < bleedChance ? 0.38 : 0;
          const rawFinalDmg = Math.max(2, Math.round((isInfectedCrawling(inf) ? Math.min(spec.meleeDamage, 10) : spec.meleeDamage) * damageMult * armorMult));
          const blocked = Boolean(playerBlockingMelee);
          const finalDmg = blocked ? Math.max(1, Math.round(rawFinalDmg * 0.35)) : rawFinalDmg;
          const bleed = blocked ? rawBleed * 0.2 : rawBleed;
          const fracChance = blocked
            ? 0
            : inf.archetype === 'ranch_heavy' || inf.archetype === 'national_guard'
              ? 0.16
              : 0;
          if (isInfectedCrawling(inf)) {
            inf.crawlerAnimState = 'crawl_attack_ankle';
            inf.lastAnkleAttackAt = Date.now();
          }
          applyPlayerTrauma(activePlayer, hitZone, finalDmg, bleed, fracChance);
          const hitRec = { zone: hitZone, damage: finalDmg, attackerLabel: isInfectedCrawling(inf) ? 'Crawler (Ankle Bite)' : spec.label, victimChar: activePlayer, attackerX: inf.x, attackerZ: inf.z, blocked };
          playerHit = hitRec;
          playerHits.push(hitRec);
        }
        windupTargets.delete(inf.id);
        if (!enteredEat) {
          inf.state = 'recover';
        }
        inf.attackCooldown =
          isInfectedCrawling(inf)
            ? 0.92
            : inf.archetype === 'fresh_sprinter' || inf.archetype === 'brisk_jogger'
              ? 0.56
              : inf.archetype === 'ranch_heavy' || inf.archetype === 'national_guard'
                ? 1.04
                : 0.78;
        activeWindups = Math.max(0, activeWindups - 1);
      }
      continue;
    }

    if (inf.state === 'recover') {
      applySimpleGravity(inf, npcRadius);
      if (inf.attackCooldown <= 0.25) {
        inf.state = perceived || inf.alertTimer > 0 ? 'chase' : 'idle';
      }
      continue;
    }

    if (inf.staggerTimer > 0) {
      const nX = inf.x + inf.vx * dt;
      const nZ = inf.z + inf.vz * dt;
      const floorN = world.getSupportFloorY(nX, inf.y + 0.06, nZ, npcRadius * 0.72, 0.54);
      if (floorN - inf.y <= 0.54 && !world.collidesBox(nX, Math.max(inf.y, floorN) + 0.03, nZ, npcRadius, npcHeight)) {
        inf.x = nX;
        inf.z = nZ;
      } else {
        inf.vx *= 0.2;
        inf.vz *= 0.2;
      }
      inf.vx *= Math.exp(-8 * dt);
      inf.vz *= Math.exp(-8 * dt);
      applySimpleGravity(inf, npcRadius);
      continue;
    }

    // Trigger telegraphed melee windup if in reach AND has clear LOS!
    const inRaiderReach = Boolean(
      nearestFoeRaider &&
      nearestFoeDist < 1.8 &&
      Math.abs(nearestFoeRaider.y - inf.y) < 1.4 &&
      hasLosBetween(inf.x, infEyeY, inf.z, nearestFoeRaider.x, nearestFoeRaider.y + 1.1, nearestFoeRaider.z),
    );
    const inNpcReach = Boolean(
      nearestNpc &&
      nearestNpc.alive !== false &&
      nearestNpcDist < 1.75 &&
      Math.abs(nearestNpc.y - inf.y) < 1.4 &&
      hasLosBetween(inf.x, infEyeY, inf.z, nearestNpc.x, nearestNpc.y + 1.1, nearestNpc.z),
    );
    const inWildReach = Boolean(
      nearestWildlife &&
      nearestWildlife.alive &&
      nearestWildDist < 1.85 &&
      Math.abs(nearestWildlife.y - inf.y) < 1.4 &&
      hasLosBetween(inf.x, infEyeY, inf.z, nearestWildlife.x, nearestWildlife.y + 0.45, nearestWildlife.z),
    );
    const inPlayerReach = Boolean(
      playerVulnerable &&
      activePlayer.bio.alive &&
      distP < 1.68 &&
      Math.abs(activePlayer.y - inf.y) <= (isCrawlingNow ? 0.95 : 1.35) &&
      hasLosBetween(inf.x, infEyeY, inf.z, activePlayer.x, activePlayer.y + Math.min(1.1, activePlayer.eyeHeight), activePlayer.z),
    );
    if (
      inf.state === 'chase' &&
      (inRaiderReach || inNpcReach || inWildReach || inPlayerReach) &&
      inf.attackCooldown <= 0 &&
      activeWindups < 5
    ) {
      inf.state = 'windup';
      inf.attackWindupTimer =
        isCrawlingNow
          ? 0.28
          : inf.archetype === 'fresh_sprinter'
            ? 0.21
            : inf.archetype === 'brisk_jogger'
              ? 0.25
              : inf.archetype === 'ranch_heavy' || inf.archetype === 'national_guard'
                ? 0.42
                : 0.32;
      if (inRaiderReach && nearestFoeRaider) {
        windupTargets.set(inf.id, { kind: 'raider', id: nearestFoeRaider.id });
      } else if (inNpcReach && nearestNpc) {
        windupTargets.set(inf.id, { kind: 'npc', id: nearestNpc.id });
      } else if (inWildReach && nearestWildlife) {
        windupTargets.set(inf.id, { kind: 'wildlife', id: nearestWildlife.id });
      } else {
        windupTargets.set(inf.id, { kind: 'player' });
      }
      activeWindups++;
      telegraphTriggered = true;
      continue;
    }

    // 3. Biomechanical Movement + 2.5D A* Pathfinding
    const coldPenalty =
      climate.ambientTempC < 0
        ? Math.max(0.42, 1 - Math.abs(climate.ambientTempC) * 0.032 * spec.coldSensitivity)
        : 1.0;

    let desiredX = inf.targetX;
    let desiredZ = inf.targetZ;
    const zLegMult = !isCrawlingNow && (inf.woundedLeg === 'left' || inf.woundedLeg === 'right') ? 0.52 : 1.0;
    let moveSpeed = (isCrawlingNow ? Math.min(spec.baseSpeedMs, 0.92) : spec.baseSpeedMs) * coldPenalty * zLegMult;

    if (inf.state === 'chase') {
      moveSpeed = (isCrawlingNow ? Math.min(spec.chaseSpeedMs, 1.45) : spec.chaseSpeedMs) * coldPenalty * zLegMult;
      if (inf.archetype === 'brisk_jogger' && distP < 10) moveSpeed *= 1.15;
      // Pack flanking slots so hordes surround rather than stacking in one line
      if (perceived && chaseTargetKind === 'player' && distP > 2.2 && distP < 12) {
        const slotAng = ((inf.id % 5) - 2) * 0.62;
        const baseTo = Math.atan2(inf.x - activePlayer.x, inf.z - activePlayer.z);
        const flankR = Math.min(2.0, distP * 0.3);
        desiredX = activePlayer.x + Math.sin(baseTo + slotAng) * flankR;
        desiredZ = activePlayer.z + Math.cos(baseTo + slotAng) * flankR;
      }
    } else if (inf.state === 'investigate') {
      moveSpeed = spec.baseSpeedMs * 1.25 * coldPenalty;
    } else {
      inf.wanderTimer -= dt;
      if (inf.wanderTimer <= 0) {
        inf.wanderTimer = 3.5 + Math.random() * 5;
        if (inf.hordeId !== undefined) {
          const leader = hordeLeaders.get(inf.hordeId);
          const anchorX = leader ? leader.x : inf.homeX;
          const anchorZ = leader ? leader.z : inf.homeZ;
          // Loose cohesive pack drift following the horde leader's heading when roaming
          const driftAng = leader && leader.id !== inf.id ? leader.yaw + (Math.random() - 0.5) * 1.4 : Math.random() * Math.PI * 2;
          const r = 1.6 + Math.random() * 3.8;
          inf.targetX = anchorX + Math.sin(driftAng) * r;
          inf.targetZ = anchorZ + Math.cos(driftAng) * r;
        } else {
          const ang = Math.random() * Math.PI * 2;
          const r = 2 + Math.random() * 5;
          inf.targetX = inf.homeX + Math.cos(ang) * r;
          inf.targetZ = inf.homeZ + Math.sin(ang) * r;
        }
      }
      desiredX = inf.targetX;
      desiredZ = inf.targetZ;
      moveSpeed = spec.baseSpeedMs * 0.55 * coldPenalty;
    }

    const toTx = desiredX - inf.x;
    const toTz = desiredZ - inf.z;
    const toDist = Math.hypot(toTx, toTz);

    // Y-aware NPC-to-NPC separation so floor 2 zombies never shove floor 1 zombies
    let sepX = 0;
    let sepZ = 0;
    for (let j = 0; j < infectedList.length; j++) {
      const other = infectedList[j];
      if (other.id === inf.id || !other.alive) continue;
      if (Math.abs(other.y - inf.y) > 1.75) continue;
      const sx = inf.x - other.x;
      const sz = inf.z - other.z;
      const sd2 = sx * sx + sz * sz;
      if (sd2 > 0.0001 && sd2 < 1.1) {
        const sd = Math.sqrt(sd2);
        const push = (1.05 - sd) / 1.05;
        sepX += (sx / sd) * push * 0.7;
        sepZ += (sz / sd) * push * 0.7;
      }
    }

    if (toDist > 0.55) {
      const maxStep = 0.54;
      const maxJump = isCrawlingNow ? 0.54 : 1.08;
      const infTrap = sharedInfectedTrappedRegister.get(inf.id);
      const isBreachingChase = spec.breachesWood && inf.state === 'chase';
      const isRelaxingTrapped = Boolean(infTrap?.trapped && infTrap.relaxTimerSec > 0 && !isBreachingChase);

      // Query cached 2.5D A* path for smooth corner/doorway/slab/stair/block navigation!
      const wp = isRelaxingTrapped || (infTrap?.trapped && !isBreachingChase)
        ? { x: desiredX, z: desiredZ }
        : sharedInfectedPathCache.getNextWaypoint(
            inf.id,
            world,
            inf.x,
            inf.y,
            inf.z,
            desiredX,
            desiredZ,
            dt,
            {
              radius: npcRadius,
              height: npcHeight,
              maxStepM: maxStep,
              maxJumpM: maxJump,
              maxDropM: 3.6,
              allowWater: true,
              avoidSludge: false,
              breachWood: inf.state === 'chase',
              maxExpansions: inf.state === 'chase' ? 260 : 100,
              maxRadiusM: inf.state === 'chase' ? 24 : 12,
            },
          );

      const wpDx = wp.x - inf.x;
      const wpDz = wp.z - inf.z;
      const wpDist = Math.hypot(wpDx, wpDz) || 1;
      const baseDirX = wpDx / wpDist + sepX * 0.35;
      const baseDirZ = wpDz / wpDist + sepZ * 0.35;
      const baseAngle = Math.atan2(baseDirX, baseDirZ);

      const curVx = Math.floor(inf.x / VOXEL_SIZE);
      const curVy = Math.floor((inf.y + 0.08) / VOXEL_SIZE);
      const curVz = Math.floor(inf.z / VOXEL_SIZE);
      const curBlock = world.getBlock(curVx, curVy, curVz);
      const curTr = getBlockTrait(curBlock);
      const terrainSlow =
        curBlock === BLOCK_IDS.SNOWMELT_WATER
          ? 0.54
          : curTr?.isWalkThrough && curTr?.isFoliage
            ? 0.78
            : 1.0;

      const activeBaseAngle = infTrap?.trapped && !(spec.breachesWood && inf.state === 'chase') ? infTrap.paceAngleRad : baseAngle;
      const effMoveSpeed = infTrap?.trapped && !(spec.breachesWood && inf.state === 'chase') ? Math.min(moveSpeed, 0.68) : moveSpeed;
      if (inf.steerHoldTimer > 0) inf.steerHoldTimer = Math.max(0, inf.steerHoldTimer - dt);
      const b = inf.steerBias >= 0 ? 1 : -1;
      const steerAngles = isRelaxingTrapped
        ? INF_STEER_EMPTY
        : inf.steerBias >= 0
          ? INF_STEER_POS
          : INF_STEER_NEG;
      let moved = false;
      let blockedDoorInfo: { vx: number; vy: number; vz: number; reinforced: boolean; isBreachable: boolean; isClosedDoor: boolean } | null = null;
      const lastChunkX = Math.floor(inf.x / (16 * VOXEL_SIZE));
      const lastChunkZ = Math.floor(inf.z / (16 * VOXEL_SIZE));

      // Direct closed-door detection toward target: when a player or NPC is right behind a closed door,
      // zombies press up to the door and bang/claw on it instead of detouring away sideways!
      if ((inf.state === 'chase' || inf.state === 'investigate') && toDist > 0.2) {
        const directDirX = toTx / toDist;
        const directDirZ = toTz / toDist;
        const footVyDirect = Math.floor((inf.y + 0.08) / VOXEL_SIZE);
        for (const probeDist of [npcRadius + 0.22, npcRadius + 0.48]) {
          const dvx = Math.floor((inf.x + directDirX * probeDist) / VOXEL_SIZE);
          const dvz = Math.floor((inf.z + directDirZ * probeDist) / VOXEL_SIZE);
          for (let ci = 0; ci < 2; ci++) {
            const dvy = ci === 0 ? footVyDirect + 1 : footVyDirect;
            const dId = world.getBlock(dvx, dvy, dvz);
            const dTr = getBlockTrait(dId);
            if (dTr?.isDoor && !dTr.doorOpen) {
              blockedDoorInfo = {
                vx: dvx,
                vy: dvy,
                vz: dvz,
                reinforced: Boolean(dTr.doorReinforced),
                isBreachable: false,
                isClosedDoor: true,
              };
              break;
            }
          }
          if (blockedDoorInfo) break;
        }
      }

      const skipSteerForClosedDoor = Boolean(blockedDoorInfo?.isClosedDoor);
      for (let sIdx = 0; sIdx < (skipSteerForClosedDoor ? 0 : steerAngles.length); sIdx++) {
        const offsetAng = steerAngles[sIdx];
        const ang = activeBaseAngle + offsetAng;
        const dirX = Math.sin(ang);
        const dirZ = Math.cos(ang);
        const targetSpeed = effMoveSpeed * terrainSlow;
        const stepDist = targetSpeed * dt;
        const stepX = inf.x + dirX * stepDist;
        const stepZ = inf.z + dirZ * stepDist;
        const stepCx = Math.floor(stepX / (16 * VOXEL_SIZE));
        const stepCz = Math.floor(stepZ / (16 * VOXEL_SIZE));
        if ((stepCx !== lastChunkX || stepCz !== lastChunkZ) && world.hasColumnGenerator && !world.isColumnGenerated(stepCx, stepCz)) continue;

        // Breach check strictly for doors/barricades/fences (never arbitrary solid walls!)
        if (Math.abs(offsetAng) <= 0.5 && !blockedDoorInfo) {
          const probeX = inf.x + dirX * (npcRadius + 0.34);
          const probeZ = inf.z + dirZ * (npcRadius + 0.34);
          const nextVx = Math.floor(probeX / VOXEL_SIZE);
          const nextVz = Math.floor(probeZ / VOXEL_SIZE);
          const footVy = Math.floor((inf.y + 0.08) / VOXEL_SIZE);
          for (let ci = 0; ci < 2; ci++) {
            const checkVy = ci === 0 ? footVy + 1 : footVy;
            const checkId = world.getBlock(nextVx, checkVy, nextVz);
            if (checkId !== BLOCK_IDS.AIR) {
              const tr = getBlockTrait(checkId);
              const isClosedDoor = Boolean(tr?.isDoor && !tr.doorOpen);
              const isDoorOrBarricade = Boolean(
                isClosedDoor ||
                  checkId === BLOCK_IDS.PLANK_BARRICADE ||
                  checkId === BLOCK_IDS.BOARDED_WINDOW ||
                  checkId === BLOCK_IDS.WHITE_PICKET_FENCE ||
                  checkId === BLOCK_IDS.SPLIT_RAIL_FENCE,
              );
              if (tr && isDoorOrBarricade) {
                blockedDoorInfo = {
                  vx: nextVx,
                  vy: checkVy,
                  vz: nextVz,
                  reinforced: Boolean(tr.doorReinforced),
                  // Zombies bang and claw at closed doors but NEVER open or break them; barricades/fences remain breakable.
                  isBreachable: !isClosedDoor && !tr.doorReinforced,
                  isClosedDoor,
                };
                break;
              }
            }
          }
        }

        const curInWater =
          Boolean(inf.isSwimming) ||
          curBlock === BLOCK_IDS.SNOWMELT_WATER ||
          curBlock === BLOCK_IDS.NUCLEAR_SLUDGE;
        const exitAllowedJump = curInWater ? Math.max(maxJump, 1.72) : maxJump;
        let localFloor = world.getSupportFloorY(stepX, inf.y + 0.14, stepZ, npcRadius * 0.72, exitAllowedJump);
        const solidFloor = localFloor;
        const waterY = world.getWaterSurfaceY(stepX, inf.y + 0.45, stepZ, 2.8, true);
        const swimDepth = isCrawlingNow ? 0.28 : 0.74;
        const inWater = waterY > 0 && waterY - solidFloor > (isCrawlingNow ? 0.25 : 0.62);
        if (inWater) {
          const swimFloor = waterY - swimDepth;
          if (swimFloor > localFloor) localFloor = swimFloor;
        }
        const drop = inf.y - localFloor;
        const climb = localFloor - inf.y;
        const localMaxJump = (curInWater && !inWater) ? Math.max(maxJump, 1.72) : maxJump;

        if (climb <= localMaxJump && (drop <= 3.6 || inWater)) {
          const destCheckY = climb > maxStep ? localFloor + 0.03 : Math.max(inf.y, localFloor) + 0.03;
          if (!world.collidesBox(stepX, destCheckY, stepZ, npcRadius, npcHeight)) {
            const vBlend = 1 - Math.exp(-10.5 * dt);
            inf.vx += (dirX * targetSpeed - inf.vx) * vBlend;
            inf.vz += (dirZ * targetSpeed - inf.vz) * vBlend;
            const tryX = inf.x + inf.vx * dt;
            const tryZ = inf.z + inf.vz * dt;
            let tryFloor = world.getSupportFloorY(tryX, inf.y + 0.12, tryZ, npcRadius * 0.72, exitAllowedJump);
            const tryWaterY = world.getWaterSurfaceY(tryX, inf.y + 0.45, tryZ, 2.8, true);
            const tryInWater = tryWaterY > 0 && tryWaterY - tryFloor > (isCrawlingNow ? 0.25 : 0.62);
            if (tryInWater) {
              const trySwimFloor = tryWaterY - swimDepth;
              if (trySwimFloor > tryFloor) tryFloor = trySwimFloor;
            }
            const tryDrop = inf.y - tryFloor;
            const tryMaxJump = (curInWater && !tryInWater) ? Math.max(maxJump, 1.72) : maxJump;
            const useTry =
              tryFloor - inf.y <= tryMaxJump &&
              (tryDrop <= 3.6 || tryInWater) &&
              !world.collidesBox(tryX, tryFloor - inf.y > maxStep ? tryFloor + 0.03 : Math.max(inf.y, tryFloor) + 0.03, tryZ, npcRadius, npcHeight);
            const activeFloor = useTry ? tryFloor : localFloor;
            const activeInWater = useTry ? tryInWater : inWater;
            const candX = useTry ? tryX : stepX;
            const candZ = useTry ? tryZ : stepZ;

            inf.isSwimming = activeInWater;
            const vRes = resolveEntityVerticalMove(inf, activeFloor, maxStep, activeInWater, dt);
            if (vRes.horizontalAllowed) {
              inf.x = candX;
              inf.z = candZ;
              if (!useTry) {
                inf.vx = dirX * targetSpeed;
                inf.vz = dirZ * targetSpeed;
              }
            }
            if (Math.abs(offsetAng) > 0.35) {
              inf.steerBias = offsetAng > 0 ? 1 : -1;
              inf.steerHoldTimer = 0.65;
            }
            const velSpd = Math.hypot(inf.vx, inf.vz);
            const moveAng = velSpd > 0.15 ? Math.atan2(inf.vx, inf.vz) : ang;
            const rawDyaw = moveAng - inf.yaw;
            const dyaw = Number.isFinite(rawDyaw) ? Math.atan2(Math.sin(rawDyaw), Math.cos(rawDyaw)) : 0;
            // Momentum-based archetype turning speed: heavies lumber, sprinters react faster
            const turnRate =
              inf.archetype === 'fresh_sprinter'
                ? 9.5
                : inf.archetype === 'brisk_jogger'
                  ? 7.8
                  : inf.archetype === 'ranch_heavy' || inf.archetype === 'national_guard'
                    ? 4.6
                    : 6.2;
            inf.yaw = (Number.isFinite(inf.yaw) ? inf.yaw : 0) + dyaw * (1 - Math.exp(-turnRate * dt));
            inf.stridePhase += (vRes.horizontalAllowed ? velSpd : targetSpeed * 0.4) * dt * 2.4;
            moved = vRes.horizontalAllowed || Boolean(vRes.jumping);
            break;
          }
        }
      }

      if (!moved) {
        inf.vx *= Math.exp(-10 * dt);
        inf.vz *= Math.exp(-10 * dt);
        if (!isRelaxingTrapped) {
          if (inf.steerHoldTimer <= 0) {
            inf.steerBias *= -1;
            inf.steerHoldTimer = 1.2;
            sharedInfectedPathCache.clear(inf.id);
          }
        }
        applySimpleGravity(inf, npcRadius);
      }

      const bangingClosedDoorNow = Boolean(
        blockedDoorInfo && blockedDoorInfo.isClosedDoor && (inf.state === 'chase' || inf.state === 'investigate'),
      );
      const breachingWoodNow = Boolean(
        blockedDoorInfo && blockedDoorInfo.isBreachable && !blockedDoorInfo.reinforced && spec.breachesWood && inf.state === 'chase',
      );
      if (bangingClosedDoorNow && blockedDoorInfo) {
        inf.bangingDoor = true;
        inf.bangingDoorTimer = 0.85;
        const dcx = (blockedDoorInfo.vx + 0.5) * VOXEL_SIZE;
        const dcz = (blockedDoorInfo.vz + 0.5) * VOXEL_SIZE;
        const faceAng = Math.atan2(dcx - inf.x, dcz - inf.z);
        const fdy = Math.atan2(Math.sin(faceAng - inf.yaw), Math.cos(faceAng - inf.yaw));
        inf.yaw = (Number.isFinite(inf.yaw) ? inf.yaw : 0) + fdy * (1 - Math.exp(-10 * dt));
        inf.stridePhase += dt * 4.5;
      }
      sharedInfectedTrappedRegister.update(inf.id, inf.x, inf.z, !breachingWoodNow && !isRelaxingTrapped, moved, dt, 4.1);

      // Smooth crawler terrain-slope pitch conformance
      if (isCrawlingNow) {
        const fwdX2 = inf.x + Math.sin(inf.yaw) * 0.42;
        const fwdZ2 = inf.z + Math.cos(inf.yaw) * 0.42;
        const bckX2 = inf.x - Math.sin(inf.yaw) * 0.42;
        const bckZ2 = inf.z - Math.cos(inf.yaw) * 0.42;
        const fH = world.getSupportFloorY(fwdX2, inf.y + 0.06, fwdZ2, 0.1, 0.5);
        const bH = world.getSupportFloorY(bckX2, inf.y + 0.06, bckZ2, 0.1, 0.5);
        const targetPitch = Math.max(-0.42, Math.min(0.42, Math.atan2(bH - fH, 0.84)));
        inf.groundPitch += (targetPitch - inf.groundPitch) * Math.min(1, dt * 8);
      } else {
        inf.groundPitch = 0;
      }

      // Zombies bang/claw loudly on closed doors (never opening or breaking them!),
      // and break through plank barricades, boarded windows, and wooden fences.
      if (
        blockedDoorInfo &&
        (inf.state === 'chase' || (inf.state === 'investigate' && (activePlayer.underRoof || blockedDoorInfo.isClosedDoor))) &&
        inf.breachCooldown <= 0
      ) {
        inf.breachCooldown = inf.archetype === 'feral_runner' || inf.archetype === 'fresh_sprinter' ? 0.95 : spec.breachesWood ? 1.15 : 1.45;
        let broken = false;
        if (!blockedDoorInfo.isClosedDoor && blockedDoorInfo.isBreachable && !blockedDoorInfo.reinforced) {
          const doorDmg = spec.breachesWood ? 38 : 14;
          const res = world.damageBlock(blockedDoorInfo.vx, blockedDoorInfo.vy, blockedDoorInfo.vz, doorDmg);
          broken = res.broken;
          if (res.broken) {
            const ev = { vx: blockedDoorInfo.vx, vy: blockedDoorInfo.vy, vz: blockedDoorInfo.vz };
            woodBreached = ev;
            woodBreachedList.push(ev);
            sharedInfectedPathCache.clear(inf.id);
          }
        }
        doorBeatenList.push({
          x: (blockedDoorInfo.vx + 0.5) * VOXEL_SIZE,
          y: (blockedDoorInfo.vy + 0.5) * VOXEL_SIZE,
          z: (blockedDoorInfo.vz + 0.5) * VOXEL_SIZE,
          vx: blockedDoorInfo.vx,
          vy: blockedDoorInfo.vy,
          vz: blockedDoorInfo.vz,
          isMetal: Boolean(blockedDoorInfo.reinforced),
          broken,
        });
      }
    } else {
      // Settling / close range: still run gravity and scan smoothly left-right when searching last-known position
      inf.vx *= Math.exp(-10 * dt);
      inf.vz *= Math.exp(-10 * dt);
      applySimpleGravity(inf, npcRadius);
      if (inf.state === 'investigate' && !perceived) {
        const sweepRate = inf.archetype === 'fresh_sprinter' ? 2.4 : 1.45;
        const sweepAmp = 1.25;
        inf.yaw = (Number.isFinite(inf.yaw) ? inf.yaw : 0) + Math.sin(infectedAiTick * 0.08 * sweepRate + inf.id * 1.7) * sweepAmp * dt;
        inf.alertTimer = Math.max(0, inf.alertTimer - dt * 0.35);
      } else if (toDist > 0.08) {
        const targetYaw = Math.atan2(toTx, toTz);
        const rawDyaw = targetYaw - inf.yaw;
        const dyaw = Number.isFinite(rawDyaw) ? Math.atan2(Math.sin(rawDyaw), Math.cos(rawDyaw)) : 0;
        inf.yaw = (Number.isFinite(inf.yaw) ? inf.yaw : 0) + dyaw * (1 - Math.exp(-7.5 * dt));
      }
      if (inf.archetype !== 'crawler') inf.groundPitch = 0;
    }
    void chaseTargetId;
  }

  return {
    playerHit,
    playerHits,
    raiderKilledId,
    raiderKilledIds,
    wildlifeKilledId,
    wildlifeKilledIds,
    npcKilledId,
    npcKilledIds,
    telegraphTriggered,
    eatingTriggered,
    woodBreached,
    woodBreachedList,
    doorBeatenList,
  };
}