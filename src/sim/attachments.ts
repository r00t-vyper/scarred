/**
 * Weapon Attachment Registry, Compatibility Matrix, Stat Modifiers & MP Sanitization
 *
 * Covers all 13 Hero Firearms + Compound Hunting Bow across 6 real 3D mount slots:
 * - optic: irons / red dot / holographic / 2x prism / 4x patrol / 8x sniper / NV ranger
 * - muzzle: compensator / flash hider / muzzle brake / oil-can suppressor / machined suppressor / shotgun choke
 * - underbarrel: angled grip / vertical grip / folding bipod / tactical sling / bow stabilizer
 * - rail: weapon flashlight / red laser / green laser / rangefinder
 * - mag: extended mag / quickdraw mag / drum mag / saddle quiver
 * - stock: cheek riser / folding stock / camo wrap / ghillie wrap
 */

import { FirearmTrait, ScopeType } from './catalog';
import { isUniversalOrBowAttachmentAllowed } from './polishRules';

export type AttachmentSlot =
  | 'optic'
  | 'muzzle'
  | 'underbarrel'
  | 'rail'
  | 'mag'
  | 'stock';

export const ATTACHMENT_SLOTS: readonly AttachmentSlot[] = [
  'optic',
  'muzzle',
  'underbarrel',
  'rail',
  'mag',
  'stock',
];

export const ATTACHMENT_SLOT_LABELS: Record<AttachmentSlot, string> = {
  optic: 'Optic / Sight',
  muzzle: 'Muzzle / Choke',
  underbarrel: 'Underbarrel',
  rail: 'Side Rail',
  mag: 'Magazine / Quiver',
  stock: 'Stock / Wrap',
};

export type AttachmentScopeVisual =
  | 'none'
  | 'red_dot'
  | 'holo'
  | 'reflex_green'
  | 'dot_amber'
  | 'holo_cyan'
  | 'reflex_tpost'
  | 'holo_delta'
  | 'scrap_red_dot'
  | 'prism_2x'
  | 'acog_4x'
  | 'hunting_6x'
  | 'sniper_8x'
  | 'nv_ranger'
  | 'thermal_ir';

export interface WeaponAttachmentDef {
  id: string;
  name: string;
  shortTag: string;
  slot: AttachmentSlot;
  rarity: 'common' | 'uncommon' | 'rare' | 'military';
  weightKg: number;
  colorHex: string;
  accentHex: string;
  description: string;
  // Stat multipliers / deltas
  recoilMult?: number;
  spreadMult?: number;
  swayMult?: number;
  velocityMult?: number;
  adsSpeedMult?: number;
  reloadSpeedMult?: number; // < 1.0 = faster
  adsFovOverride?: number;
  scopeType?: ScopeType;
  scopeVisual?: AttachmentScopeVisual;
  soundDbDelta?: number; // negative = quieter
  suppressesShot?: boolean;
  muzzleFlashMult?: number;
  magBonus?: number; // flat rounds added
  magMult?: number; // multiplier on base mag
  chokeSpreadMult?: number; // shotgun-specific tightening
  wearPerShot?: number; // e.g., improvised oil-can suppressor wears down
  maxDurability?: number;
  laserColor?: number; // 0xff2828 or 0x2cff6e
  providesFlashlight?: boolean;
  providesRangefinder?: boolean;
  providesNightVision?: boolean;
  penBonus?: number; // subtle velocity/pen bonus
  hipfireSpreadMult?: number;
  crouchSwayMult?: number;
  compatibleWeapons: 'all' | 'firearms' | 'rifles' | 'shotguns' | 'pistols' | 'smg' | 'bow' | string[];
}

export type WeaponAttachmentLoadout = Partial<Record<AttachmentSlot, string>>;

export type NetWeaponAttachments = Partial<Record<AttachmentSlot, string>>;

const RIFLE_CODES = [
  'wpn_ranch_3006_bolt',
  'wpn_300blk_suppressed',
  'wpn_3030_lever',
  'wpn_ar15_556',
  'wpn_22lr_trail',
  'wpn_akm_762',
];
const SHOTGUN_CODES = ['wpn_12ga_pump', 'wpn_dbl_12ga', 'wpn_trench_1897'];
const PISTOL_CODES = ['wpn_9mm_pistol', 'wpn_357_revolver'];
const SMG_CODES = ['wpn_mp5_smg'];
const BOW_CODES = ['wpn_hunting_bow'];
const CROSSBOW_CODES = ['wpn_crossbow_tactical'];
const CROSSBOW_ALLOWED_SLOTS: ReadonlySet<string> = new Set(['optic', 'stock', 'underbarrel', 'mag']);

export const ATTACHMENT_REGISTRY: Record<string, WeaponAttachmentDef> = {
  // ── OPTICS ──
  opt_red_dot: {
    id: 'opt_red_dot',
    name: 'Compact Red Dot Sight',
    shortTag: 'RDS',
    slot: 'optic',
    rarity: 'common',
    weightKg: 0.18,
    colorHex: '#2f353b',
    accentHex: '#ff3b30',
    description: 'Clean 1× parallax-free reflex dot for rapid close-to-mid target acquisition.',
    adsFovOverride: 50,
    adsSpeedMult: 1.12,
    swayMult: 0.94,
    scopeType: 'red_dot',
    scopeVisual: 'red_dot',
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_12ga_pump', 'wpn_trench_1897', 'wpn_3030_lever', 'wpn_22lr_trail', 'wpn_9mm_pistol'],
  },
  opt_t1_red_dot: {
    id: 'opt_t1_red_dot',
    name: 'T1 Micro Red Dot',
    shortTag: 'T1',
    slot: 'optic',
    rarity: 'uncommon',
    weightKg: 0.14,
    colorHex: '#262b30',
    accentHex: '#ff3b30',
    description: 'Rugged 2-MOA enclosed T1 micro dot on a crisp mid-height mount clearing front sight posts.',
    adsFovOverride: 49,
    adsSpeedMult: 1.16,
    swayMult: 0.92,
    scopeType: 'red_dot',
    scopeVisual: 'red_dot',
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_12ga_pump', 'wpn_trench_1897', 'wpn_3030_lever', 'wpn_22lr_trail', 'wpn_scar_h_308', 'wpn_aug_a3_556', 'wpn_famas_f1_556', 'wpn_galil_ace_762', 'wpn_p90_pdw_57', 'wpn_vector_45_smg', 'wpn_ump45_smg', 'wpn_benelli_m4_12ga', 'wpn_ksg_12ga_bullpup', 'wpn_saiga_12ga_auto', 'wpn_mk14_ebr_762'],
  },
  opt_t1_raised: {
    id: 'opt_t1_raised',
    name: 'Raised T1 Micro Red Dot (1.93")',
    shortTag: 'T1-R',
    slot: 'optic',
    rarity: 'rare',
    weightKg: 0.17,
    colorHex: '#2b3036',
    accentHex: '#ff4232',
    description: 'Tall 1.93-inch high-rise T1 micro dot clearing ironsights, front posts, and top-mounted lasers with heads-up speed.',
    adsFovOverride: 49,
    adsSpeedMult: 1.2,
    swayMult: 0.9,
    scopeType: 'red_dot',
    scopeVisual: 'red_dot',
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_12ga_pump', 'wpn_trench_1897', 'wpn_3030_lever', 'wpn_22lr_trail', 'wpn_scar_h_308', 'wpn_aug_a3_556', 'wpn_famas_f1_556', 'wpn_galil_ace_762', 'wpn_p90_pdw_57', 'wpn_vector_45_smg', 'wpn_ump45_smg', 'wpn_benelli_m4_12ga', 'wpn_ksg_12ga_bullpup', 'wpn_saiga_12ga_auto', 'wpn_mk14_ebr_762'],
  },
  opt_holo: {
    id: 'opt_holo',
    name: 'Frontier Holo-Ring Sight',
    shortTag: 'HOLO',
    slot: 'optic',
    rarity: 'uncommon',
    weightKg: 0.28,
    colorHex: '#3c4036',
    accentHex: '#ff5232',
    description: 'Wide armored holographic window with crisp 65-MOA ring reticle and fast snap ADS.',
    adsFovOverride: 48,
    adsSpeedMult: 1.16,
    recoilMult: 0.96,
    swayMult: 0.9,
    scopeType: 'red_dot',
    scopeVisual: 'holo',
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_12ga_pump', 'wpn_trench_1897', 'wpn_3030_lever'],
  },
  opt_prism_2x: {
    id: 'opt_prism_2x',
    name: '2× Etched Prism Optic',
    shortTag: '2X',
    slot: 'optic',
    rarity: 'uncommon',
    weightKg: 0.34,
    colorHex: '#363b3e',
    accentHex: '#ff8a2b',
    description: 'Compact fixed 2× etched glass optic tuned for timberline patrols and carbines.',
    adsFovOverride: 40,
    swayMult: 0.92,
    spreadMult: 0.92,
    scopeType: 'scout_3x',
    scopeVisual: 'prism_2x',
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_3030_lever', 'wpn_22lr_trail', 'wpn_ranch_3006_bolt', 'wpn_hunting_bow'],
  },
  opt_acog_4x: {
    id: 'opt_acog_4x',
    name: '4× Patrol Combat Optic',
    shortTag: '4X',
    slot: 'optic',
    rarity: 'rare',
    weightKg: 0.44,
    colorHex: '#2f3430',
    accentHex: '#f5b342',
    description: 'Fiber-illuminated 4× BDC reticle with crisp mid-long range holdovers.',
    adsFovOverride: 28,
    adsSpeedMult: 0.92,
    swayMult: 0.96,
    spreadMult: 0.85,
    scopeType: 'hunting_4x',
    scopeVisual: 'acog_4x',
    compatibleWeapons: ['wpn_ranch_3006_bolt', 'wpn_ar15_556', 'wpn_akm_762', 'wpn_300blk_suppressed', 'wpn_3030_lever', 'wpn_22lr_trail'],
  },
  opt_sniper_8x: {
    id: 'opt_sniper_8x',
    name: '8× Basin Marksman Scope',
    shortTag: '8X',
    slot: 'optic',
    rarity: 'military',
    weightKg: 0.68,
    colorHex: '#24292e',
    accentHex: '#7ad7f0',
    description: 'Long-range mil-dot scope built for ridge overwatch and precise elk/raider headshots.',
    adsFovOverride: 18,
    adsSpeedMult: 0.82,
    swayMult: 1.08,
    spreadMult: 0.72,
    scopeType: 'hunting_4x',
    scopeVisual: 'sniper_8x',
    compatibleWeapons: ['wpn_ranch_3006_bolt', 'wpn_ar15_556', 'wpn_akm_762', 'wpn_300blk_suppressed', 'wpn_3030_lever', 'wpn_22lr_trail'],
  },
  opt_nv_ranger: {
    id: 'opt_nv_ranger',
    name: 'Gen-2 Night Vision Optic',
    shortTag: 'NV',
    slot: 'optic',
    rarity: 'military',
    weightKg: 0.76,
    colorHex: '#232c25',
    accentHex: '#3dff7d',
    description: 'Phosphor-green intensified 3.5× sight enabling clean target ID under moonless skies.',
    adsFovOverride: 30,
    adsSpeedMult: 0.84,
    swayMult: 1.04,
    spreadMult: 0.84,
    scopeType: 'hunting_4x',
    scopeVisual: 'nv_ranger',
    providesNightVision: true,
    compatibleWeapons: ['wpn_ranch_3006_bolt', 'wpn_ar15_556', 'wpn_akm_762', 'wpn_300blk_suppressed', 'wpn_mp5_smg', 'wpn_3030_lever'],
  },

  // ── MUZZLES / CHOKES ──
  muz_comp: {
    id: 'muz_comp',
    name: 'Tactical Compensator',
    shortTag: 'CMP',
    slot: 'muzzle',
    rarity: 'common',
    weightKg: 0.11,
    colorHex: '#43484e',
    accentHex: '#8a949e',
    description: 'Upward gas ports cut muzzle climb and keep rapid follow-up shots on target.',
    recoilMult: 0.78,
    soundDbDelta: 2,
    muzzleFlashMult: 1.12,
    compatibleWeapons: [...RIFLE_CODES, ...SMG_CODES, 'wpn_9mm_pistol'],
  },
  muz_flash_hider: {
    id: 'muz_flash_hider',
    name: '3-Prong Flash Hider',
    shortTag: 'FLH',
    slot: 'muzzle',
    rarity: 'common',
    weightKg: 0.09,
    colorHex: '#33373c',
    accentHex: '#6c737a',
    description: 'Disperses burning gases to mask muzzle signature during dusk/night firefights.',
    recoilMult: 0.92,
    muzzleFlashMult: 0.25,
    soundDbDelta: -2,
    compatibleWeapons: [...RIFLE_CODES, ...SMG_CODES],
  },
  muz_brake: {
    id: 'muz_brake',
    name: 'Heavy Muzzle Brake',
    shortTag: 'BRK',
    slot: 'muzzle',
    rarity: 'uncommon',
    weightKg: 0.22,
    colorHex: '#3e4247',
    accentHex: '#b4bcc2',
    description: 'Aggressive side-baffle brake slashes kick by 32% at the cost of a louder crack.',
    recoilMult: 0.68,
    swayMult: 1.03,
    soundDbDelta: 6,
    muzzleFlashMult: 1.35,
    compatibleWeapons: RIFLE_CODES,
  },
  muz_oil_can_supp: {
    id: 'muz_oil_can_supp',
    name: 'Improvised Oil-Can Suppressor',
    shortTag: 'OCN',
    slot: 'muzzle',
    rarity: 'common',
    weightKg: 0.34,
    colorHex: '#4f6270',
    accentHex: '#e08b3a',
    description: 'Garage-threaded spin-on filter. Cuts gunshot noise sharply, wears down with use.',
    soundDbDelta: -18,
    suppressesShot: true,
    muzzleFlashMult: 0.18,
    recoilMult: 0.91,
    velocityMult: 0.95,
    swayMult: 1.06,
    wearPerShot: 0.04,
    maxDurability: 25,
    compatibleWeapons: ['wpn_9mm_pistol', 'wpn_mp5_smg', 'wpn_22lr_trail', 'wpn_ar15_556', 'wpn_akm_762', 'wpn_3030_lever'],
  },
  muz_machined_supp: {
    id: 'muz_machined_supp',
    name: 'Machined Titanium Suppressor',
    shortTag: 'SUP',
    slot: 'muzzle',
    rarity: 'rare',
    weightKg: 0.42,
    colorHex: '#2e3338',
    accentHex: '#69727a',
    description: 'Precision baffled suppressor slashing acoustic signature, recoil, and muzzle flash.',
    soundDbDelta: -26,
    suppressesShot: true,
    muzzleFlashMult: 0.08,
    recoilMult: 0.84,
    spreadMult: 0.94,
    velocityMult: 1.02,
    swayMult: 1.04,
    wearPerShot: 0.008,
    maxDurability: 120,
    compatibleWeapons: [...RIFLE_CODES, ...SMG_CODES, 'wpn_9mm_pistol'],
  },
  muz_choke: {
    id: 'muz_choke',
    name: 'Full Hunting Choke Tube',
    shortTag: 'CHK',
    slot: 'muzzle',
    rarity: 'uncommon',
    weightKg: 0.12,
    colorHex: '#3a3d40',
    accentHex: '#b89455',
    description: 'Tapered steel choke tube tightens 00 buckshot pattern by 35% for longer reach.',
    chokeSpreadMult: 0.65,
    spreadMult: 0.68,
    velocityMult: 1.05,
    recoilMult: 0.96,
    compatibleWeapons: SHOTGUN_CODES,
  },

  // ── UNDERBARREL ──
  und_angled_grip: {
    id: 'und_angled_grip',
    name: 'Angled Foregrip',
    shortTag: 'AFG',
    slot: 'underbarrel',
    rarity: 'common',
    weightKg: 0.12,
    colorHex: '#3b3f44',
    accentHex: '#6a7076',
    description: 'Natural wrist angle accelerates ADS transitions and steadies lateral sway.',
    adsSpeedMult: 1.18,
    swayMult: 0.82,
    recoilMult: 0.9,
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_12ga_pump', 'wpn_trench_1897', 'wpn_22lr_trail'],
  },
  und_vertical_grip: {
    id: 'und_vertical_grip',
    name: 'Vertical Combat Foregrip',
    shortTag: 'VFG',
    slot: 'underbarrel',
    rarity: 'uncommon',
    weightKg: 0.17,
    colorHex: '#2f3337',
    accentHex: '#596066',
    description: 'Tactile checkered vertical grip sharply reduces climb during rapid fire.',
    recoilMult: 0.78,
    hipfireSpreadMult: 0.84,
    swayMult: 0.9,
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_12ga_pump', 'wpn_trench_1897'],
  },
  und_bipod: {
    id: 'und_bipod',
    name: 'Folding Field Bipod',
    shortTag: 'BIP',
    slot: 'underbarrel',
    rarity: 'rare',
    weightKg: 0.45,
    colorHex: '#2b2f33',
    accentHex: '#868d94',
    description: 'Dramatically cuts sway and recoil while crouched or prone on ridgelines.',
    crouchSwayMult: 0.45,
    swayMult: 0.72,
    recoilMult: 0.74,
    adsSpeedMult: 0.88,
    compatibleWeapons: ['wpn_ranch_3006_bolt', 'wpn_ar15_556', 'wpn_akm_762', 'wpn_300blk_suppressed', 'wpn_3030_lever', 'wpn_22lr_trail'],
  },
  und_sling: {
    id: 'und_sling',
    name: 'Two-Point Canvas Sling',
    shortTag: 'SLG',
    slot: 'underbarrel',
    rarity: 'common',
    weightKg: 0.15,
    colorHex: '#6c6148',
    accentHex: '#433c2e',
    description: 'Tensioned frontier rifle sling calms breathing sway and speeds reload recovery.',
    swayMult: 0.85,
    reloadSpeedMult: 0.9,
    adsSpeedMult: 1.08,
    compatibleWeapons: [...RIFLE_CODES, ...SHOTGUN_CODES, ...SMG_CODES, ...BOW_CODES],
  },
  und_bow_stab: {
    id: 'und_bow_stab',
    name: 'Carbon Bow Stabilizer',
    shortTag: 'STB',
    slot: 'underbarrel',
    rarity: 'uncommon',
    weightKg: 0.24,
    colorHex: '#272c2a',
    accentHex: '#6b9459',
    description: 'Weighted harmonic damper slashes full-draw bow sway and boosts arrow speed.',
    swayMult: 0.58,
    spreadMult: 0.76,
    velocityMult: 1.12,
    compatibleWeapons: BOW_CODES,
  },

  // ── SIDE RAIL ──
  rail_flashlight: {
    id: 'rail_flashlight',
    name: 'Rail-Mounted Tactical Light',
    shortTag: 'LGT',
    slot: 'rail',
    rarity: 'common',
    weightKg: 0.16,
    colorHex: '#33383d',
    accentHex: '#f6e7b8',
    description: 'High-lumen directional SpotLight cone toggled with [L] for dark vaults & mines.',
    providesFlashlight: true,
    compatibleWeapons: [...RIFLE_CODES, ...SHOTGUN_CODES, ...SMG_CODES, 'wpn_9mm_pistol'],
  },
  rail_laser_red: {
    id: 'rail_laser_red',
    name: 'Red Laser Designator',
    shortTag: 'LRD',
    slot: 'rail',
    rarity: 'uncommon',
    weightKg: 0.13,
    colorHex: '#2d3136',
    accentHex: '#ff2b2b',
    description: 'Projects a tight red aiming beam & dot, improving hipfire precision by 35%.',
    laserColor: 0xff2828,
    hipfireSpreadMult: 0.65,
    spreadMult: 0.92,
    compatibleWeapons: [...RIFLE_CODES, ...SHOTGUN_CODES, ...SMG_CODES, 'wpn_9mm_pistol', ...BOW_CODES],
  },
  rail_laser_green: {
    id: 'rail_laser_green',
    name: 'Green Daylight Laser',
    shortTag: 'LGR',
    slot: 'rail',
    rarity: 'rare',
    weightKg: 0.14,
    colorHex: '#28302c',
    accentHex: '#2cff6e',
    description: 'High-visibility 532nm beam easy to track in daylight snow & sagebrush.',
    laserColor: 0x2cff6e,
    hipfireSpreadMult: 0.58,
    spreadMult: 0.9,
    swayMult: 0.94,
    compatibleWeapons: [...RIFLE_CODES, ...SHOTGUN_CODES, ...SMG_CODES, 'wpn_9mm_pistol', ...BOW_CODES],
  },
  rail_rangefinder: {
    id: 'rail_rangefinder',
    name: 'Laser Rangefinder Module',
    shortTag: 'RNG',
    slot: 'rail',
    rarity: 'military',
    weightKg: 0.21,
    colorHex: '#353c34',
    accentHex: '#63d6ff',
    description: 'Live HUD target distance readout & zeroing stabilization for long-range shots.',
    providesRangefinder: true,
    swayMult: 0.9,
    spreadMult: 0.88,
    compatibleWeapons: [...RIFLE_CODES, ...BOW_CODES],
  },

  // ── MAGAZINES / QUIVERS ──
  mag_extended: {
    id: 'mag_extended',
    name: 'Extended Capacity Mag',
    shortTag: 'EXT',
    slot: 'mag',
    rarity: 'uncommon',
    weightKg: 0.24,
    colorHex: '#3a3f45',
    accentHex: '#c69e56',
    description: 'Increases magazine or tube capacity (+50% rounded up, +2 shells on shotguns).',
    magMult: 1.5,
    reloadSpeedMult: 1.12,
    swayMult: 1.03,
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_9mm_pistol', 'wpn_22lr_trail', 'wpn_12ga_pump', 'wpn_trench_1897', 'wpn_ranch_3006_bolt', 'wpn_3030_lever'],
  },
  mag_quickdraw: {
    id: 'mag_quickdraw',
    name: 'Quickdraw Stippled Mag',
    shortTag: 'QDR',
    slot: 'mag',
    rarity: 'uncommon',
    weightKg: 0.12,
    colorHex: '#30343a',
    accentHex: '#7db4e0',
    description: 'Flared floorplate & grip tape speed up reload cycles by 28%.',
    reloadSpeedMult: 0.72,
    adsSpeedMult: 1.06,
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_9mm_pistol', 'wpn_22lr_trail', 'wpn_357_revolver'],
  },
  mag_drum: {
    id: 'mag_drum',
    name: '50-Round Drum Magazine',
    shortTag: 'DRM',
    slot: 'mag',
    rarity: 'military',
    weightKg: 0.85,
    colorHex: '#25292e',
    accentHex: '#c44b3d',
    description: 'Massive sustained-fire drum capacity at the cost of weight & slower reload.',
    magBonus: 20,
    reloadSpeedMult: 1.38,
    adsSpeedMult: 0.86,
    swayMult: 1.09,
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed'],
  },
  mag_saddle_quiver: {
    id: 'mag_saddle_quiver',
    name: 'Riser Saddle Quiver',
    shortTag: 'QVR',
    slot: 'mag',
    rarity: 'common',
    weightKg: 0.22,
    colorHex: '#5c4632',
    accentHex: '#d4b483',
    description: 'Keep broadheads at your fingertips for 32% faster arrow nocking.',
    reloadSpeedMult: 0.68,
    swayMult: 0.94,
    compatibleWeapons: [...BOW_CODES, ...CROSSBOW_CODES],
  },
  mag_xbow_quiver: {
    id: 'mag_xbow_quiver',
    name: 'Tactical 4-Bolt Side Quiver',
    shortTag: 'BQT',
    slot: 'mag',
    rarity: 'uncommon',
    weightKg: 0.24,
    colorHex: '#2f353b',
    accentHex: '#c8d64a',
    description: 'Quick-detach composite bolt quiver mounted parallel to the rail for 40% faster reloads.',
    reloadSpeedMult: 0.6,
    swayMult: 0.92,
    adsSpeedMult: 1.05,
    compatibleWeapons: [...BOW_CODES, ...CROSSBOW_CODES],
  },

  // ── STOCKS / WRAPS ──
  stk_cheek_riser: {
    id: 'stk_cheek_riser',
    name: 'Leather Cheek Riser',
    shortTag: 'CHK',
    slot: 'stock',
    rarity: 'common',
    weightKg: 0.14,
    colorHex: '#6c4930',
    accentHex: '#9c714a',
    description: 'Proper weld height steadies scoped sight picture and cuts breathing sway.',
    swayMult: 0.82,
    adsSpeedMult: 1.08,
    compatibleWeapons: [...RIFLE_CODES, ...SHOTGUN_CODES],
  },
  stk_folding: {
    id: 'stk_folding',
    name: 'Skeleton Folding Stock',
    shortTag: 'FLD',
    slot: 'stock',
    rarity: 'rare',
    weightKg: 0.26,
    colorHex: '#353a40',
    accentHex: '#8d969e',
    description: 'Lighter agile shoulder rig speeds up ADS and reload handling.',
    adsSpeedMult: 1.22,
    reloadSpeedMult: 0.92,
    recoilMult: 1.08,
    compatibleWeapons: ['wpn_ar15_556', 'wpn_akm_762', 'wpn_mp5_smg', 'wpn_300blk_suppressed', 'wpn_12ga_pump', 'wpn_trench_1897'],
  },
  stk_camo_wrap: {
    id: 'stk_camo_wrap',
    name: 'Sagebrush Camo Tape Wrap',
    shortTag: 'CMO',
    slot: 'stock',
    rarity: 'common',
    weightKg: 0.08,
    colorHex: '#6a7456',
    accentHex: '#4f5240',
    description: 'Self-clinging matte cloth cuts recoil slip & silences rattling metal.',
    recoilMult: 0.94,
    swayMult: 0.9,
    compatibleWeapons: 'all',
  },
  stk_ghillie_wrap: {
    id: 'stk_ghillie_wrap',
    name: 'Alpine Ghillie Burlap Wrap',
    shortTag: 'GHL',
    slot: 'stock',
    rarity: 'rare',
    weightKg: 0.19,
    colorHex: '#596146',
    accentHex: '#7d8060',
    description: 'Shredded timberline scrim softens weapon glint and steadies long holds.',
    swayMult: 0.78,
    crouchSwayMult: 0.76,
    soundDbDelta: -2,
    compatibleWeapons: 'all',
  },
  // ── UNIVERSAL EXPANSION ATTACHMENTS ──
  opt_lpvo_6x: {
    id: 'opt_lpvo_6x',
    name: 'Rancher 1-6x LPVO Scope',
    shortTag: '6XL',
    slot: 'optic',
    rarity: 'rare',
    weightKg: 0.48,
    colorHex: '#2f353b',
    accentHex: '#e0a952',
    description: 'Variable low-power scope bridging brush shots and ridge-line engagements.',
    adsFovOverride: 28,
    scopeType: 'hunting_4x',
    scopeVisual: 'sniper_8x',
    swayMult: 0.9,
    adsSpeedMult: 0.94,
    compatibleWeapons: 'all',
  },
  opt_reflex_rmr: {
    id: 'opt_reflex_rmr',
    name: 'Micro Open Reflex Sight',
    shortTag: 'MRD',
    slot: 'optic',
    rarity: 'uncommon',
    weightKg: 0.08,
    colorHex: '#23282d',
    accentHex: '#35e06d',
    description: 'Featherweight open-emitter micro optic for instant target acquisition.',
    adsFovOverride: 54,
    scopeType: 'red_dot',
    scopeVisual: 'red_dot',
    adsSpeedMult: 1.2,
    compatibleWeapons: 'all',
  },
  muz_pbs1_supp: {
    id: 'muz_pbs1_supp',
    name: 'Surplus Baffle Suppressor',
    shortTag: 'PBS',
    slot: 'muzzle',
    rarity: 'military',
    weightKg: 0.56,
    colorHex: '#383d36',
    accentHex: '#7d836f',
    description: 'Heavy-walled stamped steel suppressor rated for universal field threading.',
    suppressesShot: true,
    soundDbDelta: -31,
    muzzleFlashMult: 0.14,
    recoilMult: 0.86,
    velocityMult: 1.02,
    compatibleWeapons: 'all',
  },
  muz_comp_heavy: {
    id: 'muz_comp_heavy',
    name: '3-Chamber Tactical Comp',
    shortTag: 'CMP',
    slot: 'muzzle',
    rarity: 'uncommon',
    weightKg: 0.14,
    colorHex: '#31363c',
    accentHex: '#9ba5b0',
    description: 'Aggressive side-ported compensator that keeps muzzle climb nearly flat.',
    recoilMult: 0.72,
    spreadMult: 0.92,
    soundDbDelta: 5,
    muzzleFlashMult: 1.25,
    compatibleWeapons: 'all',
  },
  opt_bm_holo_thermal: {
    id: 'opt_bm_holo_thermal',
    name: 'Black-Market Thermal Holo',
    shortTag: 'THM',
    slot: 'optic',
    rarity: 'military',
    weightKg: 0.38,
    colorHex: '#1e2126',
    accentHex: '#ff6e2a',
    description: 'Unmarked subterranean thermal-overlay holographic sight for pitch-black vault corridors.',
    adsFovOverride: 44,
    adsSpeedMult: 1.12,
    swayMult: 0.84,
    spreadMult: 0.86,
    scopeType: 'red_dot',
    scopeVisual: 'thermal_ir',
    providesNightVision: true,
    compatibleWeapons: 'all',
  },
  muz_bm_titanium_can: {
    id: 'muz_bm_titanium_can',
    name: 'Black-Market Titanium Suppressor',
    shortTag: 'TI-S',
    slot: 'muzzle',
    rarity: 'military',
    weightKg: 0.28,
    colorHex: '#2c3138',
    accentHex: '#7ad7f0',
    description: 'Featherweight CNC-milled titanium baffle stack delivering whisper-quiet signatures.',
    suppressesShot: true,
    soundDbDelta: -36,
    muzzleFlashMult: 0.08,
    recoilMult: 0.78,
    velocityMult: 1.05,
    compatibleWeapons: 'all',
  },
  und_bm_carbon_grip: {
    id: 'und_bm_carbon_grip',
    name: 'Black-Market Carbon Angled Grip',
    shortTag: 'CBG',
    slot: 'underbarrel',
    rarity: 'military',
    weightKg: 0.12,
    colorHex: '#1e2226',
    accentHex: '#d9a441',
    description: 'Skimmed composite foregrip cutting muzzle climb and speeding ADS transition.',
    recoilMult: 0.76,
    swayMult: 0.82,
    adsSpeedMult: 1.18,
    hipfireSpreadMult: 0.82,
    compatibleWeapons: 'all',
  },
  mag_bm_quad_drum: {
    id: 'mag_bm_quad_drum',
    name: 'Black-Market Quad-Stack Mag',
    shortTag: 'Q60',
    slot: 'mag',
    rarity: 'military',
    weightKg: 0.42,
    colorHex: '#23262b',
    accentHex: '#c073e8',
    description: 'High-capacity clandestine drum assembly extending sustained firefights.',
    magBonus: 18,
    reloadSpeedMult: 0.94,
    compatibleWeapons: 'all',
  },
  und_laser_grip: {
    id: 'und_laser_grip',
    name: 'Stubby Grip & Light Pod',
    shortTag: 'GRP',
    slot: 'underbarrel',
    rarity: 'rare',
    weightKg: 0.24,
    colorHex: '#2d3238',
    accentHex: '#4f7a5a',
    description: 'Compact vertical foregrip integrated with a close-quarters weapon light.',
    recoilMult: 0.82,
    hipfireSpreadMult: 0.82,
    adsSpeedMult: 1.06,
    providesFlashlight: true,
    compatibleWeapons: 'all',
  },
  rail_thermal_peq: {
    id: 'rail_thermal_peq',
    name: 'Dual Laser & Flood Module',
    shortTag: 'DLF',
    slot: 'rail',
    rarity: 'military',
    weightKg: 0.21,
    colorHex: '#4a4537',
    accentHex: '#34ff66',
    description: 'Military aiming module combining a bright green laser and illuminator.',
    laserColor: 0x2cff6e,
    providesFlashlight: true,
    hipfireSpreadMult: 0.76,
    crouchSwayMult: 0.9,
    compatibleWeapons: 'all',
  },
  mag_coupled_dual: {
    id: 'mag_coupled_dual',
    name: 'Taped Dual Quick-Mag',
    shortTag: 'DUL',
    slot: 'mag',
    rarity: 'uncommon',
    weightKg: 0.31,
    colorHex: '#3b4248',
    accentHex: '#c8a85c',
    description: 'Universal cinched reserve magazine rig for blazing-fast reloads.',
    reloadSpeedMult: 0.72,
    magBonus: 4,
    compatibleWeapons: 'all',
  },
  stk_heavy_cheeks: {
    id: 'stk_heavy_cheeks',
    name: 'Padded Marksman Recoil Pad',
    shortTag: 'PAD',
    slot: 'stock',
    rarity: 'uncommon',
    weightKg: 0.22,
    colorHex: '#593b26',
    accentHex: '#b38a5e',
    description: 'Shock-absorbing leather cheek riser & buttpad fitted for steady follow-ups.',
    recoilMult: 0.84,
    swayMult: 0.84,
    crouchSwayMult: 0.8,
    compatibleWeapons: 'all',
  },
  // ── 20 NEW TACTICAL & FRONTIER UNIVERSAL ATTACHMENTS ──
  opt_thermal_flir: {
    id: 'opt_thermal_flir',
    name: 'Thermal Imaging Scope',
    shortTag: 'THR',
    slot: 'optic',
    rarity: 'military',
    weightKg: 0.82,
    colorHex: '#2f2926',
    accentHex: '#ff9233',
    description: 'Heat-signature 4× thermal optic cutting through fog, dust storms, and pitch-black nights.',
    adsFovOverride: 26,
    adsSpeedMult: 0.82,
    swayMult: 1.04,
    spreadMult: 0.82,
    scopeType: 'hunting_4x',
    scopeVisual: 'thermal_ir',
    providesNightVision: true,
    compatibleWeapons: 'all',
  },
  opt_reflex_green: {
    id: 'opt_reflex_green',
    name: 'Open Green Reflex Sight',
    shortTag: 'GRN',
    slot: 'optic',
    rarity: 'uncommon',
    weightKg: 0.16,
    colorHex: '#2c3330',
    accentHex: '#4eff8a',
    description: 'Low-profile emerald chevron reflex lens with wide peripheral clarity.',
    adsFovOverride: 52,
    adsSpeedMult: 1.18,
    swayMult: 0.9,
    scopeType: 'red_dot',
    scopeVisual: 'reflex_green',
    compatibleWeapons: 'all',
  },
  opt_hunting_scope_6x: {
    id: 'opt_hunting_scope_6x',
    name: '6× Rangefinder Hunting Scope',
    shortTag: '6X',
    slot: 'optic',
    rarity: 'rare',
    weightKg: 0.56,
    colorHex: '#2a2e2a',
    accentHex: '#d8c57c',
    description: 'Precision 6× duplex stadiametric scope tuned for timberline shots with integrated range bars.',
    adsFovOverride: 22,
    adsSpeedMult: 0.86,
    swayMult: 1.02,
    spreadMult: 0.78,
    scopeType: 'hunting_4x',
    scopeVisual: 'hunting_6x',
    providesRangefinder: true,
    compatibleWeapons: 'all',
  },
  opt_canted_irons: {
    id: 'opt_canted_irons',
    name: '45° Canted Backup Irons',
    shortTag: 'CNT',
    slot: 'optic',
    rarity: 'common',
    weightKg: 0.09,
    colorHex: '#33383d',
    accentHex: '#d9c68f',
    description: 'Angled high-speed iron aperture for instantaneous close-quarters snap aiming.',
    adsFovOverride: 60,
    adsSpeedMult: 1.25,
    swayMult: 0.9,
    scopeType: 'iron',
    scopeVisual: 'none',
    compatibleWeapons: 'all',
  },
  opt_scout_3x_long: {
    id: 'opt_scout_3x_long',
    name: '3× Scout Long-Eye Scope',
    shortTag: '3XS',
    slot: 'optic',
    rarity: 'uncommon',
    weightKg: 0.36,
    colorHex: '#383d42',
    accentHex: '#c9a354',
    description: 'Forward-mounted brass-trimmed 3× scout optic giving crisp situational awareness.',
    adsFovOverride: 34,
    adsSpeedMult: 1.04,
    spreadMult: 0.88,
    swayMult: 0.92,
    scopeType: 'scout_3x',
    scopeVisual: 'prism_2x',
    compatibleWeapons: 'all',
  },
  opt_sniper_12x_mil: {
    id: 'opt_sniper_12x_mil',
    name: '12× Extreme Mil-Dot Scope',
    shortTag: '12X',
    slot: 'optic',
    rarity: 'military',
    weightKg: 0.86,
    colorHex: '#202428',
    accentHex: '#59d2f5',
    description: 'Extended sunshade sniper glass engineered for pinpoint extreme-distance shots.',
    adsFovOverride: 14,
    adsSpeedMult: 0.78,
    swayMult: 1.1,
    spreadMult: 0.64,
    scopeType: 'hunting_4x',
    scopeVisual: 'sniper_8x',
    compatibleWeapons: 'all',
  },
  muz_linear_comp: {
    id: 'muz_linear_comp',
    name: 'Linear Blast Compensator',
    shortTag: 'LCP',
    slot: 'muzzle',
    rarity: 'uncommon',
    weightKg: 0.16,
    colorHex: '#373c42',
    accentHex: '#8d99a6',
    description: 'Forward-ported sleeve directs blast downrange, taming recoil and side flash.',
    recoilMult: 0.8,
    soundDbDelta: -4,
    muzzleFlashMult: 0.45,
    compatibleWeapons: 'all',
  },
  muz_monolithic_supp: {
    id: 'muz_monolithic_supp',
    name: 'Monolithic Integral Suppressor',
    shortTag: 'MON',
    slot: 'muzzle',
    rarity: 'military',
    weightKg: 0.62,
    colorHex: '#23282c',
    accentHex: '#63707a',
    description: 'Extra-long ribbed titanium monolithic can delivering whisper-quiet precision shots.',
    suppressesShot: true,
    soundDbDelta: -34,
    muzzleFlashMult: 0.06,
    recoilMult: 0.8,
    spreadMult: 0.9,
    velocityMult: 1.05,
    compatibleWeapons: 'all',
  },
  muz_breach_spike: {
    id: 'muz_breach_spike',
    name: 'CQB Breaching Muzzle Device',
    shortTag: 'BRC',
    slot: 'muzzle',
    rarity: 'uncommon',
    weightKg: 0.19,
    colorHex: '#2b2e33',
    accentHex: '#b36b4c',
    description: 'Crown-toothed steel standoff muzzle cutting kick and punching through light armor.',
    recoilMult: 0.84,
    penBonus: 1,
    muzzleFlashMult: 1.15,
    compatibleWeapons: 'all',
  },
  muz_duckbill_choke: {
    id: 'muz_duckbill_choke',
    name: 'Wide Duckbill Spread Choke',
    shortTag: 'DKB',
    slot: 'muzzle',
    rarity: 'rare',
    weightKg: 0.15,
    colorHex: '#3b4046',
    accentHex: '#c49d56',
    description: 'Flattened steel horizontal spreader maximizing trench and corridor buckshot coverage.',
    chokeSpreadMult: 0.78,
    spreadMult: 0.82,
    recoilMult: 0.92,
    compatibleWeapons: 'all',
  },
  und_stubby_grip: {
    id: 'und_stubby_grip',
    name: 'Stubby Tactical Handgrip',
    shortTag: 'STB',
    slot: 'underbarrel',
    rarity: 'common',
    weightKg: 0.11,
    colorHex: '#2c3035',
    accentHex: '#6e7680',
    description: 'Ultra-short knurled foregrip built for rapid snap aiming and crisp burst control.',
    adsSpeedMult: 1.14,
    recoilMult: 0.86,
    hipfireSpreadMult: 0.88,
    compatibleWeapons: 'all',
  },
  und_handstop_rail: {
    id: 'und_handstop_rail',
    name: 'Skeletonized Rail Handstop',
    shortTag: 'HST',
    slot: 'underbarrel',
    rarity: 'common',
    weightKg: 0.06,
    colorHex: '#3d4248',
    accentHex: '#9ba3ad',
    description: 'Featherweight curved finger-stop allowing lightning-fast ADS transitions.',
    adsSpeedMult: 1.24,
    swayMult: 0.88,
    recoilMult: 0.94,
    compatibleWeapons: 'all',
  },
  und_heavy_monopod: {
    id: 'und_heavy_monopod',
    name: 'Rear-Braced Field Monopod',
    shortTag: 'MNP',
    slot: 'underbarrel',
    rarity: 'rare',
    weightKg: 0.38,
    colorHex: '#2d3236',
    accentHex: '#7d8791',
    description: 'Adjustable micro-elevation leg locking sight picture rock-steady when crouched.',
    crouchSwayMult: 0.38,
    swayMult: 0.76,
    recoilMult: 0.82,
    compatibleWeapons: 'all',
  },
  rail_strobe_light: {
    id: 'rail_strobe_light',
    name: 'Strobe Tactical Weapon Light',
    shortTag: 'STR',
    slot: 'rail',
    rarity: 'uncommon',
    weightKg: 0.19,
    colorHex: '#2d3338',
    accentHex: '#fffae0',
    description: 'Flared-bezel high-candela rail illuminator toggled with [L] for vault clearing.',
    providesFlashlight: true,
    hipfireSpreadMult: 0.86,
    compatibleWeapons: 'all',
  },
  rail_ir_illuminator: {
    id: 'rail_ir_illuminator',
    name: 'IR Laser & Flood Box',
    shortTag: 'IRL',
    slot: 'rail',
    rarity: 'military',
    weightKg: 0.25,
    colorHex: '#3b3c33',
    accentHex: '#42ff8a',
    description: 'Compact infrared designator paired with night-capable low-visibility laser beam.',
    laserColor: 0x38ff7d,
    providesNightVision: true,
    hipfireSpreadMult: 0.62,
    spreadMult: 0.9,
    compatibleWeapons: 'all',
  },
  rail_ballistic_calc: {
    id: 'rail_ballistic_calc',
    name: 'Ballistic Windage Computer',
    shortTag: 'BLC',
    slot: 'rail',
    rarity: 'military',
    weightKg: 0.22,
    colorHex: '#2a3036',
    accentHex: '#52caff',
    description: 'Rail-mounted OLED solver displaying live range and tightening long-range dispersion.',
    providesRangefinder: true,
    spreadMult: 0.8,
    swayMult: 0.88,
    compatibleWeapons: 'all',
  },
  mag_casket_60: {
    id: 'mag_casket_60',
    name: '60-Round Quad Casket Mag',
    shortTag: 'CSK',
    slot: 'mag',
    rarity: 'military',
    weightKg: 0.92,
    colorHex: '#262b30',
    accentHex: '#c9a354',
    description: 'Wide quad-stack steel casket magazine delivering colossal sustained firepower.',
    magBonus: 30,
    reloadSpeedMult: 1.42,
    adsSpeedMult: 0.84,
    swayMult: 1.1,
    compatibleWeapons: 'all',
  },
  mag_skeleton_light: {
    id: 'mag_skeleton_light',
    name: 'Skeletonized Polymer Mag',
    shortTag: 'SKL',
    slot: 'mag',
    rarity: 'uncommon',
    weightKg: 0.1,
    colorHex: '#3d454c',
    accentHex: '#7fd1e8',
    description: 'Cutaway lightweight magazine speeding both reload swaps and aim handling.',
    reloadSpeedMult: 0.78,
    adsSpeedMult: 1.12,
    swayMult: 0.95,
    compatibleWeapons: 'all',
  },
  mag_speedloader_strip: {
    id: 'mag_speedloader_strip',
    name: 'Brass Speedloader Strip Rig',
    shortTag: 'SPD',
    slot: 'mag',
    rarity: 'common',
    weightKg: 0.14,
    colorHex: '#7d6237',
    accentHex: '#e3c06f',
    description: 'Frontier brass-clipped speedloader pouch shaving 36% off reload downtime.',
    reloadSpeedMult: 0.64,
    compatibleWeapons: 'all',
  },
  stk_precision_chassis: {
    id: 'stk_precision_chassis',
    name: 'Adjustable Sniper Chassis Stock',
    shortTag: 'CHS',
    slot: 'stock',
    rarity: 'military',
    weightKg: 0.54,
    colorHex: '#30363c',
    accentHex: '#9aa7b5',
    description: 'Machined aluminum buttstock with locking cheek comb and rear recoil pad.',
    recoilMult: 0.78,
    swayMult: 0.76,
    crouchSwayMult: 0.68,
    adsSpeedMult: 0.96,
    compatibleWeapons: 'all',
  },
  stk_wire_collapse: {
    id: 'stk_wire_collapse',
    name: 'Collapsible Steel Wire Stock',
    shortTag: 'WIR',
    slot: 'stock',
    rarity: 'uncommon',
    weightKg: 0.2,
    colorHex: '#464d54',
    accentHex: '#9fa9b3',
    description: 'Twin-rod sliding wire buttstock built for lightning-fast CQB mobility.',
    adsSpeedMult: 1.26,
    reloadSpeedMult: 0.9,
    recoilMult: 1.06,
    compatibleWeapons: 'all',
  },
  stk_paracord_wrap: {
    id: 'stk_paracord_wrap',
    name: 'OD Paracord Survival Wrap',
    shortTag: 'PCR',
    slot: 'stock',
    rarity: 'common',
    weightKg: 0.09,
    colorHex: '#505e42',
    accentHex: '#84966e',
    description: 'Tightly braided olive 550-cord wrap giving dry grip and balanced recoil dampening.',
    recoilMult: 0.92,
    swayMult: 0.88,
    adsSpeedMult: 1.04,
    compatibleWeapons: 'all',
  },
  // ── NEW OPTICS & RETICLES ──
  opt_dot_amber: {
    id: 'opt_dot_amber',
    name: 'Amber Stadia Micro Dot',
    shortTag: 'AMB',
    slot: 'optic',
    rarity: 'uncommon',
    weightKg: 0.14,
    colorHex: '#313438',
    accentHex: '#ffb340',
    description: 'Open-frame micro reflex optic projecting a high-contrast amber dot with fine horizontal stadia wings.',
    adsFovOverride: 49,
    adsSpeedMult: 1.15,
    swayMult: 0.91,
    scopeType: 'red_dot',
    scopeVisual: 'dot_amber',
    compatibleWeapons: 'all',
  },
  opt_holo_cyan: {
    id: 'opt_holo_cyan',
    name: 'Diamond Cyan Holo Sight',
    shortTag: 'DCY',
    slot: 'optic',
    rarity: 'rare',
    weightKg: 0.27,
    colorHex: '#283038',
    accentHex: '#45f0ff',
    description: 'Armored holographic sight with dual-ring cyan diamond reticle engineered for fast low-light tracking.',
    adsFovOverride: 48,
    adsSpeedMult: 1.14,
    recoilMult: 0.95,
    swayMult: 0.88,
    scopeType: 'red_dot',
    scopeVisual: 'holo_cyan',
    compatibleWeapons: 'all',
  },
  opt_reflex_tpost: {
    id: 'opt_reflex_tpost',
    name: 'T-Post Green Reflex Sight',
    shortTag: 'TPS',
    slot: 'optic',
    rarity: 'uncommon',
    weightKg: 0.19,
    colorHex: '#2e3530',
    accentHex: '#5dff7d',
    description: 'Wide-window green reflex optic with precision German T-post reticle for crisp headshot holds.',
    adsFovOverride: 49,
    adsSpeedMult: 1.13,
    swayMult: 0.90,
    scopeType: 'red_dot',
    scopeVisual: 'reflex_tpost',
    compatibleWeapons: 'all',
  },
  opt_holo_delta: {
    id: 'opt_holo_delta',
    name: 'Delta Triangle Tan Holo',
    shortTag: 'DLT',
    slot: 'optic',
    rarity: 'rare',
    weightKg: 0.29,
    colorHex: '#7a6850',
    accentHex: '#ffd25a',
    description: 'Desert-tan armored holosight featuring an illuminated delta triangle reticle with top tick stadia.',
    adsFovOverride: 48,
    adsSpeedMult: 1.15,
    recoilMult: 0.94,
    swayMult: 0.89,
    scopeType: 'red_dot',
    scopeVisual: 'holo_delta',
    compatibleWeapons: 'all',
  },
  opt_scrap_red_dot: {
    id: 'opt_scrap_red_dot',
    name: 'Makeshift Tin-Can Red Dot',
    shortTag: 'SRD',
    slot: 'optic',
    rarity: 'common',
    weightKg: 0.21,
    colorHex: '#5a5248',
    accentHex: '#ff5230',
    description: 'Bent sheet-metal hood taped over a salvaged laser diode — crude but genuinely collimated.',
    adsFovOverride: 51,
    adsSpeedMult: 1.08,
    swayMult: 0.96,
    scopeType: 'red_dot',
    scopeVisual: 'scrap_red_dot',
    compatibleWeapons: 'all',
  },
  // ── NEW MAKESHIFT ATTACHMENTS ──
  muz_scrap_pipe_brake: {
    id: 'muz_scrap_pipe_brake',
    name: 'Welded Slotted Pipe Brake',
    shortTag: 'SPB',
    slot: 'muzzle',
    rarity: 'common',
    weightKg: 0.22,
    colorHex: '#524d47',
    accentHex: '#9a704a',
    description: 'Grinder-slotted iron pipe fitting welded to tame heavy muzzle rise at the cost of extra blast.',
    recoilMult: 0.80,
    soundDbDelta: 4,
    compatibleWeapons: 'all',
  },
  muz_tin_can_supp: {
    id: 'muz_tin_can_supp',
    name: 'Taped Soup-Can Suppressor',
    shortTag: 'TCS',
    slot: 'muzzle',
    rarity: 'common',
    weightKg: 0.28,
    colorHex: '#69645d',
    accentHex: '#a59f92',
    description: 'Baffled food tin hose-clamped onto the muzzle. Cuts signature sharply until worn out.',
    soundDbDelta: -18,
    suppressesShot: true,
    muzzleFlashMult: 0.3,
    wearPerShot: 0.055,
    maxDurability: 1.0,
    compatibleWeapons: 'all',
  },
  und_rebar_grip: {
    id: 'und_rebar_grip',
    name: 'Taped Rebar Vertical Grip',
    shortTag: 'RBG',
    slot: 'underbarrel',
    rarity: 'common',
    weightKg: 0.26,
    colorHex: '#5a4638',
    accentHex: '#8e6f52',
    description: 'Short length of ribbed rebar wrapped in cloth tape and bolted beneath the handguard.',
    recoilMult: 0.86,
    hipfireSpreadMult: 0.88,
    compatibleWeapons: 'all',
  },
  rail_taped_light: {
    id: 'rail_taped_light',
    name: 'Duct-Taped Work Flashlight',
    shortTag: 'TFL',
    slot: 'rail',
    rarity: 'common',
    weightKg: 0.18,
    colorHex: '#707478',
    accentHex: '#ffe69c',
    description: 'Salvaged hardware torch bound tight with silver duct tape to illuminate dark interiors.',
    providesFlashlight: true,
    compatibleWeapons: 'all',
  },
  stk_wire_scrap_stock: {
    id: 'stk_wire_scrap_stock',
    name: 'Bent Rebar & Tape Stock',
    shortTag: 'RSS',
    slot: 'stock',
    rarity: 'common',
    weightKg: 0.32,
    colorHex: '#4e4944',
    accentHex: '#8a6d52',
    description: 'Hand-bent rebar loop buttstock welded to the receiver tang for steadier bursts.',
    recoilMult: 0.88,
    swayMult: 0.90,
    adsSpeedMult: 1.06,
    compatibleWeapons: 'all',
  },
  mag_taped_ext_mag: {
    id: 'mag_taped_ext_mag',
    name: 'Scrap-Welded Extended Mag',
    shortTag: 'SEM',
    slot: 'mag',
    rarity: 'common',
    weightKg: 0.24,
    colorHex: '#534e48',
    accentHex: '#999287',
    description: 'Two scavenged magazines spot-welded end-to-end and reinforced with silver tape.',
    magMult: 1.4,
    reloadSpeedMult: 1.1,
    compatibleWeapons: 'all',
  },
  // ── 12 HIGH-QUALITY EXPANDED ATTACHMENTS (2 PER SLOT) ──
  opt_cobra_reflex: {
    id: 'opt_cobra_reflex',
    name: 'Cobra Open-Frame Reflex',
    shortTag: 'CBR',
    slot: 'optic',
    rarity: 'rare',
    weightKg: 0.24,
    colorHex: '#2c3034',
    accentHex: '#ff4838',
    description: 'Rugged eastern-bloc open-frame reflex sight offering crisp peripheral tracking and fast ADS.',
    adsFovOverride: 49,
    adsSpeedMult: 1.16,
    swayMult: 0.89,
    scopeType: 'red_dot',
    scopeVisual: 'dot_amber',
    compatibleWeapons: 'all',
  },
  opt_elcan_1_4x: {
    id: 'opt_elcan_1_4x',
    name: 'Specter 1-4× Dual-Role Optic',
    shortTag: 'SPC',
    slot: 'optic',
    rarity: 'military',
    weightKg: 0.48,
    colorHex: '#6c5a3e',
    accentHex: '#ffd166',
    description: 'Bronze-anodized armored prism optic delivering crisp 4× clarity with quick throw-lever handling.',
    adsFovOverride: 24,
    adsSpeedMult: 1.04,
    swayMult: 0.84,
    spreadMult: 0.86,
    scopeType: 'acog_4x',
    scopeVisual: 'acog_4x',
    compatibleWeapons: 'all',
  },
  muz_tank_brake: {
    id: 'muz_tank_brake',
    name: 'Chevron Dual-Chamber Brake',
    shortTag: 'TNK',
    slot: 'muzzle',
    rarity: 'rare',
    weightKg: 0.34,
    colorHex: '#373b40',
    accentHex: '#d4a34a',
    description: 'Oversized angled-baffle brake slashing heavy recoil 34% while venting fierce side blast.',
    recoilMult: 0.66,
    muzzleFlashMult: 1.18,
    soundDbDelta: 7,
    compatibleWeapons: 'all',
  },
  muz_osprey_can: {
    id: 'muz_osprey_can',
    name: 'Osprey Eccentric Suppressor',
    shortTag: 'OSP',
    slot: 'muzzle',
    rarity: 'military',
    weightKg: 0.31,
    colorHex: '#25292d',
    accentHex: '#8da0b0',
    description: 'Offset rectangular baffle suppressor clearing iron sights while cutting flash 92% and signature sharply.',
    soundDbDelta: -26,
    suppressesShot: true,
    muzzleFlashMult: 0.08,
    recoilMult: 0.88,
    velocityMult: 1.03,
    compatibleWeapons: 'all',
  },
  und_wood_dong_grip: {
    id: 'und_wood_dong_grip',
    name: 'Carved Walnut Dong Grip',
    shortTag: 'DNG',
    slot: 'underbarrel',
    rarity: 'uncommon',
    weightKg: 0.24,
    colorHex: '#6c4327',
    accentHex: '#a36b3e',
    description: 'Classic frontier-carved laminate foregrip steadying rapid fire and tightening hipfire bloom.',
    recoilMult: 0.83,
    hipfireSpreadMult: 0.84,
    adsSpeedMult: 0.98,
    compatibleWeapons: 'all',
  },
  und_tac_bipod_grip: {
    id: 'und_tac_bipod_grip',
    name: 'QD Grip-Pod Combo',
    shortTag: 'GPD',
    slot: 'underbarrel',
    rarity: 'rare',
    weightKg: 0.39,
    colorHex: '#33393e',
    accentHex: '#929fa8',
    description: 'Vertical foregrip hiding spring-loaded twin bipod legs for dead-steady crouched holds.',
    recoilMult: 0.78,
    swayMult: 0.85,
    crouchSwayMult: 0.62,
    adsSpeedMult: 0.94,
    compatibleWeapons: 'all',
  },
  rail_dual_laser_light: {
    id: 'rail_dual_laser_light',
    name: 'Compact Laser / Light Combo',
    shortTag: 'CLL',
    slot: 'rail',
    rarity: 'rare',
    weightKg: 0.21,
    colorHex: '#2b3036',
    accentHex: '#52ff8d',
    description: 'Micro rail-mounted LED weapon light stacked beneath a crisp green hipfire targeting laser.',
    providesFlashlight: true,
    laserColor: 0x4dff82,
    hipfireSpreadMult: 0.68,
    compatibleWeapons: 'all',
  },
  rail_amber_beacon: {
    id: 'rail_amber_beacon',
    name: 'Low-Glare Amber Task Light',
    shortTag: 'AMT',
    slot: 'rail',
    rarity: 'uncommon',
    weightKg: 0.16,
    colorHex: '#463f33',
    accentHex: '#ffbe66',
    description: 'Warm amber-filtered rail beam giving soft interior illumination without harsh glare.',
    providesFlashlight: true,
    swayMult: 0.96,
    compatibleWeapons: 'all',
  },
  mag_beta_drum_100: {
    id: 'mag_beta_drum_100',
    name: 'Twin-Saddle 100rd Drum',
    shortTag: 'BTA',
    slot: 'mag',
    rarity: 'military',
    weightKg: 1.18,
    colorHex: '#23272b',
    accentHex: '#cca24c',
    description: 'Dual-drum steel saddle magazine engineered for relentless suppressive fire.',
    magBonus: 50,
    reloadSpeedMult: 1.48,
    adsSpeedMult: 0.82,
    swayMult: 1.14,
    compatibleWeapons: 'all',
  },
  mag_bakelite_45: {
    id: 'mag_bakelite_45',
    name: 'Ribbed Bakelite 45rd Mag',
    shortTag: 'BKL',
    slot: 'mag',
    rarity: 'rare',
    weightKg: 0.29,
    colorHex: '#a14c22',
    accentHex: '#d87a40',
    description: 'Lightweight burnt-orange ribbed polymer extended magazine built for rapid reloads.',
    magBonus: 15,
    reloadSpeedMult: 0.88,
    adsSpeedMult: 1.04,
    compatibleWeapons: 'all',
  },
  stk_skeleton_dmr: {
    id: 'stk_skeleton_dmr',
    name: 'CNC Skeleton Marksman Stock',
    shortTag: 'SKD',
    slot: 'stock',
    rarity: 'military',
    weightKg: 0.42,
    colorHex: '#343a40',
    accentHex: '#aeb8c2',
    description: 'Open-truss billet aluminum buttstock pairing ultra-low sway with crisp shoulder indexing.',
    recoilMult: 0.82,
    swayMult: 0.78,
    crouchSwayMult: 0.7,
    adsSpeedMult: 1.05,
    compatibleWeapons: 'all',
  },
  stk_leather_wrap: {
    id: 'stk_leather_wrap',
    name: 'Saddle Leather Cartridge Cuff',
    shortTag: 'LTH',
    slot: 'stock',
    rarity: 'uncommon',
    weightKg: 0.17,
    colorHex: '#6b4228',
    accentHex: '#d6ae63',
    description: 'Stitched bison-leather butt cuff holding brass shells on-gun for brisk reloads and soft recoil.',
    reloadSpeedMult: 0.86,
    recoilMult: 0.91,
    swayMult: 0.9,
    compatibleWeapons: 'all',
  },
};

export const ALL_ATTACHMENT_IDS: string[] = Object.keys(ATTACHMENT_REGISTRY);

export function getAttachmentDef(id: string | undefined | null): WeaponAttachmentDef | null {
  if (!id) return null;
  return ATTACHMENT_REGISTRY[id] ?? null;
}

export function isAttachmentCompatible(weaponCode: string, attachmentId: string): boolean {
  const def = getAttachmentDef(attachmentId);
  if (!def) return false;
  return isUniversalOrBowAttachmentAllowed(
    weaponCode,
    attachmentId,
    CROSSBOW_ALLOWED_SLOTS,
    def.slot,
  );
}

export function getCompatibleAttachments(weaponCode: string, slot?: AttachmentSlot): WeaponAttachmentDef[] {
  return ALL_ATTACHMENT_IDS
    .map((id) => ATTACHMENT_REGISTRY[id])
    .filter((def) => (!slot || def.slot === slot) && isAttachmentCompatible(weaponCode, def.id));
}

export interface EffectiveFirearmStats {
  magCapacity: number;
  muzzleVelocityMs: number;
  recoilImpulseNs: number;
  spreadRad: number;
  hipfireSpreadMult: number;
  baseSway: number;
  crouchSwayMult: number;
  adsFov: number;
  adsSpeedMult: number;
  reloadSpeedMult: number;
  scopeType: ScopeType;
  scopeVisual: AttachmentScopeVisual;
  suppressed: boolean;
  soundDbDelta: number;
  muzzleFlashMult: number;
  laserColor: number | null;
  hasFlashlight: boolean;
  hasRangefinder: boolean;
  hasNightVision: boolean;
  penBonus: number;
  extraWeightKg: number;
  equippedIds: string[];
}

export function computeEffectiveFirearmStats(
  weaponCode: string,
  base: FirearmTrait,
  loadout?: WeaponAttachmentLoadout | null,
  condition01 = 1.0,
): EffectiveFirearmStats {
  let magBonus = 0;
  let magMult = 1;
  let velMult = 1;
  let recoilMult = 1;
  let spreadMult = 1;
  let hipfireSpreadMult = 1;
  let swayMult = 1;
  let crouchSwayMult = 1;
  let adsSpeedMult = 1;
  let reloadSpeedMult = 1;
  const hasAttachedOptic = Boolean(
    loadout?.optic &&
      isAttachmentCompatible(weaponCode, loadout.optic) &&
      ATTACHMENT_REGISTRY[loadout.optic]?.slot === 'optic',
  );
  // Strictly derive ADS optic, reticle overlay, and FOV zoom from the attached optic
  // when a loadout object is provided; removing the optic restores clean iron sights.
  let adsFov =
    hasAttachedOptic || !loadout
      ? base.adsFov
      : Math.max(54, Math.min(64, base.adsFov >= 50 ? base.adsFov : 58));
  let scopeType: ScopeType = hasAttachedOptic || !loadout ? base.scopeType ?? 'iron' : 'iron';
  let scopeVisual: AttachmentScopeVisual =
    !loadout && base.scopeType
      ? base.scopeType === 'red_dot'
        ? 'red_dot'
        : base.scopeType === 'scout_3x'
          ? 'prism_2x'
          : base.scopeType === 'hunting_4x'
            ? 'acog_4x'
            : 'none'
      : 'none';
  let suppressed = base.suppressed;
  let soundDbDelta = 0;
  let muzzleFlashMult = base.suppressed ? 0.2 : 1.0;
  let laserColor: number | null = null;
  let hasFlashlight = false;
  let hasRangefinder = false;
  let hasNightVision = false;
  let penBonus = 0;
  let extraWeightKg = 0;
  const equippedIds: string[] = [];

  if (loadout) {
    for (const slot of ATTACHMENT_SLOTS) {
      const id = loadout[slot];
      if (!id || !isAttachmentCompatible(weaponCode, id)) continue;
      const def = ATTACHMENT_REGISTRY[id];
      if (!def) continue;
      equippedIds.push(def.id);
      extraWeightKg += def.weightKg;
      if (def.recoilMult) recoilMult *= def.recoilMult;
      if (def.spreadMult) spreadMult *= def.spreadMult;
      if (def.chokeSpreadMult && (SHOTGUN_CODES.includes(weaponCode) || base.caliber.includes('12ga') || base.caliber.includes('20ga'))) {
        spreadMult *= def.chokeSpreadMult;
      }
      if (def.hipfireSpreadMult) hipfireSpreadMult *= def.hipfireSpreadMult;
      if (def.swayMult) swayMult *= def.swayMult;
      if (def.crouchSwayMult) crouchSwayMult *= def.crouchSwayMult;
      if (def.velocityMult) velMult *= def.velocityMult;
      if (def.adsSpeedMult) adsSpeedMult *= def.adsSpeedMult;
      if (def.reloadSpeedMult) reloadSpeedMult *= def.reloadSpeedMult;
      if (def.adsFovOverride !== undefined) adsFov = def.adsFovOverride;
      if (def.scopeType) scopeType = def.scopeType;
      if (def.scopeVisual) scopeVisual = def.scopeVisual;
      if (def.soundDbDelta) soundDbDelta += def.soundDbDelta;
      if (def.suppressesShot) suppressed = true;
      if (def.muzzleFlashMult !== undefined) muzzleFlashMult *= def.muzzleFlashMult;
      if (def.magBonus) magBonus += def.magBonus;
      if (def.magMult) magMult *= def.magMult;
      if (def.laserColor !== undefined) laserColor = def.laserColor;
      if (def.providesFlashlight) hasFlashlight = true;
      if (def.providesRangefinder) hasRangefinder = true;
      if (def.providesNightVision) hasNightVision = true;
      if (def.penBonus) penBonus += def.penBonus;
    }
  }

  // Condition affects accuracy gently without feeling frustrating
  const condClamped = Math.max(0.25, Math.min(1, condition01));
  const condSpreadFactor = 1 + (1 - condClamped) * 0.45;
  const computedMag = Math.max(1, Math.round(base.magCapacity * magMult) + magBonus);
  // Coach double-barrel & revolver keep fixed chamber/cylinder counts unless explicit
  const finalMag =
    weaponCode === 'wpn_dbl_12ga' || weaponCode === 'wpn_357_revolver' || weaponCode === 'wpn_hunting_bow'
      ? base.magCapacity
      : computedMag;

  return {
    magCapacity: finalMag,
    muzzleVelocityMs: base.muzzleVelocityMs * velMult,
    recoilImpulseNs: Math.max(0.5, base.recoilImpulseNs * recoilMult),
    spreadRad: Math.max(0.0004, base.spreadRad * spreadMult * condSpreadFactor),
    hipfireSpreadMult,
    baseSway: Math.max(0.0008, base.baseSway * swayMult),
    crouchSwayMult,
    adsFov: Math.max(16, Math.min(68, adsFov)),
    adsSpeedMult: Math.max(0.65, Math.min(1.6, adsSpeedMult)),
    reloadSpeedMult: Math.max(0.55, Math.min(1.6, reloadSpeedMult)),
    scopeType,
    scopeVisual,
    suppressed,
    soundDbDelta,
    muzzleFlashMult,
    laserColor,
    hasFlashlight,
    hasRangefinder,
    hasNightVision,
    penBonus,
    extraWeightKg,
    equippedIds,
  };
}

/**
 * Formats a firearm display name, appending "(Suppressed)" only when a suppressor is actually attached.
 */
export function formatFirearmDisplayName(baseName: string, suppressed: boolean): string {
  const clean = baseName
    .replace(/\s*\(Suppressed\)\s*/gi, ' ')
    .replace(/\bSuppressed\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return suppressed ? `${clean} (Suppressed)` : clean;
}

/**
 * All weapons spawn bare (no pre-mounted optics, suppressors, grips, or bipods).
 */
export function createDefaultWeaponAttachments(_weaponCode: string): WeaponAttachmentLoadout {
  return {};
}

export function sanitizeNetWeaponAttachments(
  raw: unknown,
  weaponCode?: string,
): NetWeaponAttachments {
  const out: NetWeaponAttachments = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const slot of ATTACHMENT_SLOTS) {
    const val = obj[slot];
    if (typeof val !== 'string' || val.length === 0 || val.length > 48) continue;
    if (!ATTACHMENT_REGISTRY[val]) continue;
    if (weaponCode && !isAttachmentCompatible(weaponCode, val)) continue;
    if (ATTACHMENT_REGISTRY[val].slot !== slot) continue;
    out[slot] = val;
  }
  return out;
}

export function rollLootAttachmentId(
  tier: 'common' | 'uncommon' | 'rare' | 'military',
  rand: () => number,
): string {
  const pool = ALL_ATTACHMENT_IDS.filter((id) => {
    const r = ATTACHMENT_REGISTRY[id].rarity;
    if (tier === 'common') return r === 'common';
    if (tier === 'uncommon') return r === 'common' || r === 'uncommon';
    if (tier === 'rare') return r === 'uncommon' || r === 'rare';
    return r === 'rare' || r === 'military';
  });
  if (pool.length === 0) return 'opt_red_dot';
  return pool[Math.floor(rand() * pool.length) % pool.length];
}
