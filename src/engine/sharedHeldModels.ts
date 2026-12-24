/**
 * Shared Cached 3D Held Weapon & Melee Models (3P Local, MP Remote, Raiders & AI NPCs)
 *
 * Ensures third-person players, multiplayer peers, raiders, and friendly NPCs all hold
 * the EXACT SAME upgraded bow/crossbow-grade guns, attachments, and melee weapons
 * as first-person view — reusing shared geometries & crisp NearestFilter pixel materials!
 */

import * as THREE from 'three';
import { AttachmentSlot } from '../sim/attachments';
import {
  applyWeaponTreeUVs,
  buildAttachmentMeshGroup,
  buildDetailedMeleeGroup,
  buildNewFirearmModels,
  DetailedMeleeId,
  WeaponMaterialBank,
} from './weaponModels';
import { makePixelatedRoughnessMapFromCanvas } from './pixelMaterials';

function makeSharedTexPair(
  baseHex: number,
  accentHex: number,
  kind: 'steel' | 'wood' | 'polymer' | 'rubber' | 'brass' | 'carbon' | 'bakelite' | 'glove',
  baseRough: number,
  seed: number,
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const br = (baseHex >> 16) & 255;
    const bg = (baseHex >> 8) & 255;
    const bb = baseHex & 255;
    const ar = (accentHex >> 16) & 255;
    const ag = (accentHex >> 8) & 255;
    const ab = accentHex & 255;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const h = (((x * 73 + y * 139) ^ (x * y * 17)) & 31) / 31;
        let mix = h * 0.16;
        if (kind === 'wood') {
          const wave = Math.sin(x * 0.34 + Math.sin(y * 0.19) * 1.4) * 2.2;
          mix = (y + Math.floor(wave) + size) % 5 === 0 ? 0.48 : h * 0.16;
        } else if (kind === 'steel') {
          mix = (y % 3 === 0 ? 0.2 : 0.05) + (h > 0.88 ? 0.32 : 0);
        } else if (kind === 'rubber') {
          mix = ((x + y) % 4 === 0 || (x - y + size) % 4 === 0 ? 0.4 : 0.08) + h * 0.08;
        } else if (kind === 'carbon') {
          mix = (((x >> 1) + (y >> 1)) % 2 === 0 ? 0.52 : 0.14);
        } else if (kind === 'brass') {
          mix = (y % 4 === 0 ? 0.22 : 0.05) + h * 0.16;
        }
        const r = Math.min(255, Math.max(0, Math.round(br * (1 - mix) + ar * mix + (h - 0.5) * 12)));
        const g = Math.min(255, Math.max(0, Math.round(bg * (1 - mix) + ag * mix + (h - 0.5) * 12)));
        const b = Math.min(255, Math.max(0, Math.round(bb * (1 - mix) + ab * mix + (h - 0.5) * 12)));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  const roughnessMap = makePixelatedRoughnessMapFromCanvas(c, baseRough, 0.2, seed, 5);
  return { map, roughnessMap };
}

let cachedMats: WeaponMaterialBank | null = null;
let cachedNewModels: Record<string, THREE.Group> | null = null;
let cachedNewSockets: Record<string, { muzzleZ: number; muzzleY: number; optic?: [number, number, number]; muzzle?: [number, number, number]; underbarrel?: [number, number, number]; rail?: [number, number, number]; mag?: [number, number, number]; stock?: [number, number, number] }> | null = null;
const cachedProtos = new Map<string, THREE.Group>();
let firstPersonModelProvider: ((mode: string) => THREE.Group | null) | null = null;

/**
 * Registers the active Viewmodel's exact 1P weapon/bow/crossbow/melee clone provider
 * so 3P local players, MP remote peers, raiders, and NPCs ALL render the exact 1P models.
 */
export function registerFirstPersonModelProvider(
  provider: (mode: string) => THREE.Group | null,
): void {
  firstPersonModelProvider = provider;
  cachedProtos.clear();
}

export function getSharedWeaponMaterialBank(): WeaponMaterialBank {
  if (cachedMats) return cachedMats;
  const steel = makeSharedTexPair(0x3f4650, 0x22262c, 'steel', 0.42, 101);
  const dark = makeSharedTexPair(0x272b30, 0x15181c, 'steel', 0.38, 103);
  const alloy = makeSharedTexPair(0x7c827e, 0x525753, 'steel', 0.48, 107);
  const stainless = makeSharedTexPair(0xcad1d8, 0x949ea8, 'steel', 0.26, 109);
  const walnut = makeSharedTexPair(0x754a2c, 0x472a16, 'wood', 0.72, 113);
  const hickory = makeSharedTexPair(0x9a734c, 0x67472a, 'wood', 0.76, 127);
  const brass = makeSharedTexPair(0xcfa85a, 0x8f6e2d, 'brass', 0.34, 131);
  const olive = makeSharedTexPair(0x525d43, 0x363e2c, 'polymer', 0.78, 137);
  const fdeTan = makeSharedTexPair(0xab946e, 0x7f6b4a, 'polymer', 0.72, 139);
  const bakelite = makeSharedTexPair(0xa04f24, 0x662a10, 'bakelite', 0.5, 149);
  const polymer = makeSharedTexPair(0x2d3136, 0x1b1e22, 'polymer', 0.76, 151);
  const carbon = makeSharedTexPair(0x2c3035, 0x14171a, 'carbon', 0.42, 157);
  const rubber = makeSharedTexPair(0x232528, 0x131517, 'rubber', 0.88, 163);
  const orangeOil = makeSharedTexPair(0xb85e2a, 0x843e16, 'steel', 0.44, 167);
  const camo = makeSharedTexPair(0x646e50, 0x444b36, 'polymer', 0.88, 173);
  const leather = makeSharedTexPair(0x523420, 0x2e1b0f, 'glove', 0.74, 179);

  cachedMats = {
    steel: new THREE.MeshStandardMaterial({ map: steel.map, roughnessMap: steel.roughnessMap, roughness: 1.0, metalness: 0.48 }),
    dark: new THREE.MeshStandardMaterial({ map: dark.map, roughnessMap: dark.roughnessMap, roughness: 1.0, metalness: 0.56 }),
    alloy: new THREE.MeshStandardMaterial({ map: alloy.map, roughnessMap: alloy.roughnessMap, roughness: 1.0, metalness: 0.36 }),
    stainless: new THREE.MeshStandardMaterial({ map: stainless.map, roughnessMap: stainless.roughnessMap, roughness: 1.0, metalness: 0.8 }),
    walnut: new THREE.MeshStandardMaterial({ map: walnut.map, roughnessMap: walnut.roughnessMap, roughness: 1.0, metalness: 0.04 }),
    hickory: new THREE.MeshStandardMaterial({ map: hickory.map, roughnessMap: hickory.roughnessMap, roughness: 1.0, metalness: 0.02 }),
    brass: new THREE.MeshStandardMaterial({ map: brass.map, roughnessMap: brass.roughnessMap, roughness: 1.0, metalness: 0.64 }),
    olive: new THREE.MeshStandardMaterial({ map: olive.map, roughnessMap: olive.roughnessMap, roughness: 1.0, metalness: 0.06 }),
    fdeTan: new THREE.MeshStandardMaterial({ map: fdeTan.map, roughnessMap: fdeTan.roughnessMap, roughness: 1.0, metalness: 0.08 }),
    bakelite: new THREE.MeshStandardMaterial({ map: bakelite.map, roughnessMap: bakelite.roughnessMap, roughness: 1.0, metalness: 0.08 }),
    polymer: new THREE.MeshStandardMaterial({ map: polymer.map, roughnessMap: polymer.roughnessMap, roughness: 1.0, metalness: 0.1 }),
    carbon: new THREE.MeshStandardMaterial({ map: carbon.map, roughnessMap: carbon.roughnessMap, roughness: 1.0, metalness: 0.38 }),
    rubber: new THREE.MeshStandardMaterial({ map: rubber.map, roughnessMap: rubber.roughnessMap, roughness: 1.0, metalness: 0.04 }),
    camo: new THREE.MeshStandardMaterial({ map: camo.map, roughnessMap: camo.roughnessMap, roughness: 1.0, metalness: 0.02 }),
    orangeOil: new THREE.MeshStandardMaterial({ map: orangeOil.map, roughnessMap: orangeOil.roughnessMap, roughness: 1.0, metalness: 0.36 }),
    leather: new THREE.MeshStandardMaterial({ map: leather.map, roughnessMap: leather.roughnessMap, roughness: 1.0, metalness: 0.04 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x3b8ea5, emissive: 0x0c2430, emissiveIntensity: 0.28, transparent: true, opacity: 0.35, roughness: 0.08, metalness: 0.65, depthWrite: false }),
    redDot: new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
    greenDot: new THREE.MeshBasicMaterial({ color: 0x3dff7d }),
    amberGlow: new THREE.MeshBasicMaterial({ color: 0xffaa2a }),
    cyanOled: new THREE.MeshBasicMaterial({ color: 0x3ef0ff }),
    bore: new THREE.MeshBasicMaterial({ color: 0x0b0c0d }),
  };
  return cachedMats;
}

function addB(g: THREE.Group, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  g.add(m);
}

function addC(g: THREE.Group, rt: number, rb: number, len: number, seg: number, mat: THREE.Material, x: number, y: number, z: number, rx = Math.PI / 2): void {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, seg), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  g.add(m);
}

function ensureNewRegistry(): void {
  if (cachedNewModels) return;
  const built = buildNewFirearmModels(getSharedWeaponMaterialBank());
  cachedNewModels = built.models;
  cachedNewSockets = built.sockets as typeof cachedNewSockets;
}

export function normalizeHeldWeaponKey(raw: string): string {
  const k = raw.toLowerCase().replace(/^wpn_/, '');
  // Exact modern/expansion mappings (matching gameEngine getWeaponViewmodelMode)
  const exact: Record<string, string> = {
    ranch_3006_bolt: 'rifle_3006',
    '300blk_suppressed': 'carbine_300blk',
    '12ga_pump': 'shotgun_12ga',
    '3030_lever': 'lever_3030',
    '357_revolver': 'revolver_357',
    ar15_556: 'carbine_556',
    '9mm_pistol': 'pistol_9mm',
    mp5_smg: 'mp5_smg',
    dbl_12ga: 'dbl_12ga',
    '22lr_trail': 'trail_22lr',
    trench_1897: 'trench_1897',
    akm_762: 'akm_762',
    hunting_bow: 'hunting_bow',
    slingshot: 'slingshot',
    slingshot_pro: 'slingshot_pro',
    m24_sniper_308: 'm24_sniper',
    barrett_50_amr: 'barrett_50',
    svd_dragunov_762: 'svd_dragunov',
    mk14_ebr_762: 'mk14_ebr',
    scar_h_308: 'scar_h',
    aug_a3_556: 'aug_a3',
    famas_f1_556: 'famas_f1',
    galil_ace_762: 'galil_ace',
    sks_classic_762: 'sks_classic',
    p90_pdw_57: 'p90_pdw',
    vector_45_smg: 'vector_45',
    ump45_smg: 'ump45_smg',
    uzi_micro_9mm: 'uzi_micro',
    saiga_12ga_auto: 'saiga_12',
    benelli_m4_12ga: 'benelli_m4',
    ksg_12ga_bullpup: 'ksg_12',
    '1911_45_acp': 'pistol_1911',
    deagle_50_ae: 'deagle_50',
    mac10_9mm_machine: 'mac10_9mm',
    crossbow_tactical: 'crossbow_tac',
    pipe_shotgun: 'pipe_shotgun',
    pipe_smg: 'pipe_smg',
    pipe_pistol: 'pipe_pistol',
    pipe_revolver: 'pipe_revolver',
    pipe_rifle: 'pipe_rifle',
    pipe_auto_carbine: 'pipe_auto_carbine',
    black_powder_musket: 'black_powder_musket',
    '22lr_plinking_pistol': 'trail_22lr',
    semi_field_shotgun: 'benelli_m4',
    bolt_308_rifle: 'm24_sniper',
    dmr_marksman_rifle: 'mk14_ebr',
    vault_carbine: 'carbine_556',
    vault_pdw: 'p90_pdw',
    ridgeback_700_270_std: 'rifle_3006',
    creekline_243_bolt_std: 'rifle_3006',
    apex_t3_308_bolt_std: 'm24_sniper',
    summit_mk5_300_mag_std: 'm24_sniper',
    timber_110_6_5mm_std: 'rifle_3006',
    ironwood_45_70_lever_std: 'lever_3030',
    ranch_boss_44_mag_std: 'lever_3030',
    drifter_1873_357_std: 'lever_3030',
    fieldmaster_12ga_pump_std: 'shotgun_12ga',
    upland_20ga_pump_std: 'shotgun_12ga',
    stage_coach_12ga_sxs_std: 'dbl_12ga',
    timberline_22_lr_ranch_std: 'trail_22lr',
    ranch_carbine_223_std: 'carbine_556',
    scout_m14_308_std: 'mk14_ebr',
    marshal_12ga_riot_std: 'trench_1897',
    deputy_p17_9mm_std: 'pistol_9mm',
    sheriff_p22_40_cal_std: 'pistol_9mm',
    trailhawk_44_mag_std: 'revolver_44mag',
    frontier_wheelgun_45_std: 'revolver_45_wheelgun',
    trail_kit_22_revolver_std: 'revolver_22_kit',
    guard_dmr_7_62_std: 'mk14_ebr',
    guard_sidearm_9mm_std: 'pistol_9mm',
    // Short aliases
    akm: 'akm_762',
    ak47: 'akm_762',
    lever: 'lever_3030',
    shotgun: 'shotgun_12ga',
    smg: 'mp5_smg',
    pistol: 'pistol_9mm',
    rifle: 'rifle_3006',
    bat: 'spiked_bat',
    bow: 'hunting_bow',
    pipe: 'copper_pipe_club',
    fireaxe: 'fire_axe',
    fire_axe: 'fire_axe',
  };
  if (exact[k]) return exact[k];
  if (k.includes('saiga')) return 'saiga_12';
  if (k.includes('benelli')) return 'benelli_m4';
  if (k.includes('ksg')) return 'ksg_12';
  if (k.includes('barrett') || k.includes('50_amr')) return 'barrett_50';
  if (k.includes('svd') || k.includes('dragunov')) return 'svd_dragunov';
  if (k.includes('mk14') || k.includes('dmr') || k.includes('m14')) return 'mk14_ebr';
  if (k.includes('scar')) return 'scar_h';
  if (k.includes('aug')) return 'aug_a3';
  if (k.includes('famas')) return 'famas_f1';
  if (k.includes('galil')) return 'galil_ace';
  if (k.includes('sks')) return 'sks_classic';
  if (k.includes('p90') || k.includes('pdw')) return 'p90_pdw';
  if (k.includes('vector')) return 'vector_45';
  if (k.includes('ump')) return 'ump45_smg';
  if (k.includes('uzi')) return 'uzi_micro';
  if (k.includes('mac10')) return 'mac10_9mm';
  if (k.includes('1911')) return 'pistol_1911';
  if (k.includes('deagle')) return 'deagle_50';
  if (k.includes('crossbow')) return 'crossbow_tac';
  if (k.includes('slingshot_pro')) return 'slingshot_pro';
  if (k.includes('slingshot')) return 'slingshot';
  if (k.includes('hunting_bow') || k.includes('bow')) return 'hunting_bow';
  if (k.includes('pipe_pistol')) return 'pipe_pistol';
  if (k.includes('pipe_revolver')) return 'pipe_revolver';
  if (k.includes('pipe_rifle')) return 'pipe_rifle';
  if (k.includes('pipe_auto_carbine')) return 'pipe_auto_carbine';
  if (k.includes('pipe_shotgun')) return 'pipe_shotgun';
  if (k.includes('pipe_smg')) return 'pipe_smg';
  if (k.includes('musket') || k.includes('black_powder')) return 'black_powder_musket';
  if (k.includes('sxs') || k.includes('dbl') || k.includes('double')) return 'dbl_12ga';
  if (k.includes('riot') || k.includes('trench')) return 'trench_1897';
  if (k.includes('12ga') || k.includes('20ga') || k.includes('shotgun')) return 'shotgun_12ga';
  if (k.includes('lever') || k.includes('3030')) return 'lever_3030';
  if (k.includes('akm') || k.includes('ak47')) return 'akm_762';
  if (k.includes('300blk')) return 'carbine_300blk';
  if (k.includes('556') || k.includes('223') || k.includes('ar15') || k.includes('carbine')) return 'carbine_556';
  if (k.includes('smg') || k.includes('mp5')) return 'mp5_smg';
  if (k.includes('trailhawk') || k.includes('44mag') || k.includes('44_mag')) return 'revolver_44mag';
  if (k.includes('wheelgun') || k.includes('frontier') || k.includes('45_wheel')) return 'revolver_45_wheelgun';
  if (k.includes('22_kit')) return 'revolver_22_kit';
  if (k.includes('revolver') || k.includes('357')) return 'revolver_357';
  if (k.includes('p17') || k.includes('p22') || k.includes('sidearm') || k.includes('pistol') || k.includes('9mm')) return 'pistol_9mm';
  if (k.includes('22lr') || k.includes('22_lr') || k.includes('trail')) return 'trail_22lr';
  if (k.includes('bolt_308') || k.includes('sniper') || k.includes('m24')) return 'm24_sniper';
  if (k.includes('3006') || k.includes('rifle') || k.includes('bolt')) return 'rifle_3006';
  if (k.includes('machete')) return 'machete';
  if (k.includes('hatchet')) return 'hatchet';
  if (k.includes('pickaxe')) return 'pickaxe';
  if (k.includes('shovel')) return 'shovel';
  if (k.includes('handsaw')) return 'handsaw';
  if (k.includes('crowbar')) return 'crowbar';
  if (k.includes('fire_axe') || k.includes('fireaxe')) return 'fire_axe';
  if (k.includes('axe')) return 'axe';
  if (k.includes('bat')) return 'spiked_bat';
  if (k.includes('knife') || k.includes('blade')) return 'stone_knife';
  if (k.includes('spear')) return 'wooden_spear';
  return k;
}

function getClassicFirearmProto(key: string): THREE.Group | null {
  const M = getSharedWeaponMaterialBank();
  const g = new THREE.Group();
  const rubber = M.rubber ?? M.polymer;

  if (key === 'akm_762' || key === 'saiga_12' || key === 'galil_ace' || key === 'sks_classic') {
    addB(g, 0.048, 0.088, 0.3, M.walnut, 0, -0.02, 0.2);
    addB(g, 0.05, 0.068, 0.28, M.dark, 0, 0.014, -0.03);
    addB(g, 0.046, 0.018, 0.22, M.steel, 0, 0.05, -0.02);
    addB(g, 0.052, 0.056, 0.22, key === 'saiga_12' ? M.polymer : M.walnut, 0, 0.012, -0.26);
    addC(g, key === 'saiga_12' ? 0.015 : 0.011, key === 'saiga_12' ? 0.015 : 0.012, 0.32, 10, M.dark, 0, 0.02, -0.5);
    addC(g, 0.01, 0.01, 0.22, 8, M.steel, 0, 0.042, -0.34);
    addC(g, 0.013, 0.013, 0.042, 8, M.alloy, 0, 0.02, -0.66);
    addB(g, key === 'saiga_12' ? 0.04 : 0.028, 0.18, key === 'saiga_12' ? 0.086 : 0.064, key === 'saiga_12' ? M.polymer : M.bakelite, 0, -0.1, -0.11, 0.34);
    addB(g, 0.028, 0.095, 0.044, key === 'saiga_12' ? rubber : M.walnut, 0, -0.055, 0.065, 0.28);
    addB(g, 0.048, 0.088, 0.016, rubber, 0, -0.02, 0.355);
  } else if (key === 'rifle_3006' || key === 'trail_22lr' || key === 'm24_sniper' || key === 'svd_dragunov' || key === 'barrett_50' || key === 'mk14_ebr' || key === 'black_powder_musket') {
    const is22 = key === 'trail_22lr';
    addB(g, 0.044, 0.082, 0.36, is22 ? M.hickory : M.walnut, 0, -0.02, 0.15);
    addB(g, 0.042, 0.044, 0.32, is22 ? M.hickory : M.walnut, 0, -0.008, -0.22);
    addB(g, 0.044, 0.052, 0.2, M.steel, 0, 0.016, -0.04);
    addC(g, is22 ? 0.009 : 0.011, is22 ? 0.01 : 0.013, 0.56, 10, M.dark, 0, 0.024, -0.4);
    addB(g, 0.044, 0.086, 0.016, rubber, 0, -0.02, 0.335);
    if (!is22) {
      addC(g, 0.008, 0.008, 0.04, 8, M.alloy, 0.032, 0.02, 0.01, 0);
    }
  } else if (key === 'shotgun_12ga' || key === 'trench_1897' || key === 'dbl_12ga' || key === 'benelli_m4' || key === 'ksg_12') {
    addB(g, 0.048, 0.088, 0.34, M.walnut, 0, -0.025, 0.15);
    addB(g, 0.052, 0.062, 0.2, key === 'dbl_12ga' ? M.brass : M.dark, 0, 0.014, -0.04);
    addC(g, 0.015, 0.016, 0.52, 10, M.steel, 0, 0.03, -0.38);
    if (key !== 'dbl_12ga') {
      addC(g, 0.013, 0.013, 0.42, 8, M.alloy, 0, 0.002, -0.32);
      addC(g, 0.023, 0.023, 0.18, 10, key === 'trench_1897' ? M.hickory : M.walnut, 0, 0.002, -0.3);
    } else {
      addC(g, 0.014, 0.015, 0.48, 10, M.steel, 0.015, 0.028, -0.35);
      addC(g, 0.014, 0.015, 0.48, 10, M.steel, -0.015, 0.028, -0.35);
    }
    addB(g, 0.048, 0.09, 0.016, rubber, 0, -0.025, 0.325);
  } else if (key === 'lever_3030') {
    addB(g, 0.046, 0.082, 0.34, M.walnut, 0, -0.025, 0.15);
    addB(g, 0.046, 0.06, 0.19, M.brass, 0, 0.014, -0.03);
    addB(g, 0.04, 0.048, 0.26, M.walnut, 0, -0.006, -0.25);
    addC(g, 0.011, 0.012, 0.52, 10, M.steel, 0, 0.026, -0.38);
    addC(g, 0.01, 0.01, 0.44, 8, M.steel, 0, 0.002, -0.34);
    addB(g, 0.016, 0.052, 0.11, M.dark, 0, -0.046, 0.01);
  } else if (key === 'carbine_556' || key === 'carbine_300blk' || key === 'vault_carbine' || key === 'scar_h' || key === 'aug_a3' || key === 'famas_f1' || key === 'pipe_rifle' || key === 'pipe_auto_carbine') {
    addB(g, 0.052, 0.07, 0.28, key === 'carbine_300blk' ? M.alloy : key === 'scar_h' ? M.fdeTan : M.dark, 0, 0.015, -0.02);
    addB(g, 0.046, 0.09, 0.22, rubber, 0, -0.012, 0.22);
    addB(g, 0.05, 0.054, 0.26, key === 'carbine_300blk' ? M.olive : M.alloy, 0, 0.018, -0.28);
    addC(g, 0.011, 0.012, 0.22, 10, M.dark, 0, 0.022, -0.49);
    addB(g, 0.026, 0.16, 0.062, key === 'carbine_556' ? M.olive : M.dark, 0, -0.088, -0.09, 0.18);
    addB(g, 0.03, 0.095, 0.046, rubber, 0, -0.055, 0.07, 0.3);
  } else if (key === 'mp5_smg' || key === 'vault_pdw' || key === 'pipe_smg' || kIsSmg(key)) {
    addB(g, 0.046, 0.064, 0.32, M.dark, 0, 0.014, -0.08);
    addB(g, 0.046, 0.048, 0.16, key === 'pipe_smg' ? M.orangeOil : M.alloy, 0, 0.002, -0.25);
    addC(g, 0.012, 0.012, 0.14, 10, M.dark, 0, 0.018, -0.38);
    addB(g, 0.024, 0.18, 0.042, M.dark, 0, -0.095, -0.15, 0.22);
    addB(g, 0.038, 0.068, 0.18, M.polymer, 0, -0.008, 0.16);
  } else if (key === 'pistol_9mm' || key === 'pistol_1911' || key === 'deagle_50' || key === 'pipe_pistol') {
    addB(g, 0.032, 0.115, 0.054, rubber, 0, -0.054, -0.02, 0.24);
    addB(g, 0.034, 0.024, 0.2, key === 'deagle_50' ? M.stainless : M.alloy, 0, 0, -0.1);
    addB(g, 0.038, 0.04, 0.24, key === 'pipe_pistol' ? M.orangeOil : M.steel, 0, 0.022, -0.12);
    addC(g, 0.009, 0.009, 0.03, 8, M.stainless, 0, 0.026, -0.245);
  } else if (key.startsWith('revolver_')) {
    const is44 = key === 'revolver_44mag';
    const is45 = key === 'revolver_45_wheelgun';
    addB(g, 0.036, 0.118, 0.052, is45 ? M.walnut : rubber, 0, -0.058, -0.015, 0.28);
    addB(g, 0.04, 0.062, 0.14, is44 ? M.stainless : is45 ? M.brass : M.alloy, 0, 0.016, -0.09);
    addC(g, is44 ? 0.028 : 0.024, is44 ? 0.028 : 0.024, 0.072, 10, is44 ? M.stainless : M.steel, 0, 0.018, -0.1);
    addB(g, 0.024, 0.032, is44 ? 0.28 : 0.22, is44 ? M.stainless : M.steel, 0, 0.026, is44 ? -0.28 : -0.24);
  } else if (key === 'pipe_shotgun') {
    addC(g, 0.02, 0.02, 0.42, 10, M.orangeOil, 0, 0.02, -0.22);
    addB(g, 0.044, 0.06, 0.14, M.dark, 0, 0.012, -0.02);
    addB(g, 0.03, 0.11, 0.048, M.walnut, 0, -0.055, 0.02, 0.26);
  } else {
    return null;
  }

  applyWeaponTreeUVs(g, null, 0.14);
  return g;
}

function kIsSmg(key: string): boolean {
  return key === 'p90_pdw' || key === 'vector_45' || key === 'ump45_smg' || key === 'uzi_micro' || key === 'mac10_9mm';
}

const MELEE_KEYS = new Set<string>([
  'crowbar', 'axe', 'hatchet', 'fire_axe', 'spiked_bat', 'machete', 'pickaxe',
  'shovel', 'handsaw', 'stone_knife', 'stone_hatchet', 'stone_pickaxe',
  'wooden_spear', 'copper_pipe_club', 'copper_blade',
]);

/**
 * Replaces 1P viewmodel material references on a cloned 3P weapon with isolated
 * material instances so effects (like Thermal FLIR emissive heat highlights on
 * remote players/AI) NEVER bleed back onto the local player's 1P viewmodel gun!
 */
const isolatedMatCache = new WeakMap<THREE.Material, THREE.Material>();
function isolateThirdPersonMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => {
        if (!m) return m;
        const cached = isolatedMatCache.get(m);
        if (cached) return cached;
        const cloned = m.clone();
        isolatedMatCache.set(m, cloned);
        return cloned;
      });
    } else if (obj.material) {
      const mat = obj.material;
      const cached = isolatedMatCache.get(mat);
      if (cached) {
        obj.material = cached;
      } else {
        const cloned = mat.clone();
        isolatedMatCache.set(mat, cloned);
        obj.material = cloned;
      }
    }
  });
}

/**
 * Returns a fresh cloned 3D weapon/melee Group oriented with barrel/blade facing +Z
 * (matching PlayerRig / RaiderRenderer / NpcRenderer world forward convention!).
 * Materials are isolated from the 1P viewmodel bank so thermal/hit-flash effects never leak.
 */
export interface SharedBlockAtlasInfo {
  albedoTexture: THREE.Texture;
  normalTexture: THREE.Texture;
  roughnessTexture: THREE.Texture;
  atlasCols: number;
  atlasRows: number;
  resolveBlockTile: (blockId: number) => { tileId: number; isGlass: boolean };
}

let sharedBlockAtlas: SharedBlockAtlasInfo | null = null;

/** Registers the active .wytex atlas so every PlayerRig (local 3P, MP peers, previews) renders real block textures. */
export function registerSharedBlockAtlas(info: SharedBlockAtlasInfo | null): void {
  sharedBlockAtlas = info;
}

export function getSharedBlockAtlas(): SharedBlockAtlasInfo | null {
  return sharedBlockAtlas;
}

/** Returns true for handguns (pistols & revolvers) whose grip sits near (0, -0.055, -0.018) in 1P space. */
export function isHandgunHeldKey(rawKey: string): boolean {
  const key = normalizeHeldWeaponKey(rawKey);
  return (
    key === 'pistol_9mm' ||
    key === 'pistol_1911' ||
    key === 'deagle_50' ||
    key === 'pipe_pistol' ||
    key.startsWith('revolver_') ||
    key === 'pipe_revolver'
  );
}

/** Per-class mount offset inside PlayerRig's heldGun group (long guns keep +0.14 Z; handguns are already palm-centered). */
export function resolvePlayerRigGunOffset(rawKey: string): { x: number; y: number; z: number } {
  return isHandgunHeldKey(rawKey)
    ? { x: 0, y: 0.0, z: 0.0 }
    : { x: 0, y: 0.0, z: 0.14 };
}

export function instantiateSharedHeldModel(
  rawKey: string,
  attachments?: Record<string, string>,
): THREE.Group | null {
  ensureNewRegistry();
  const key = normalizeHeldWeaponKey(rawKey);
  const protoKey = key;
  let proto = cachedProtos.get(protoKey);

  if (!proto) {
    let built: THREE.Group | null = null;
    if (MELEE_KEYS.has(key)) {
      built = buildDetailedMeleeGroup(key as DetailedMeleeId, getSharedWeaponMaterialBank());
    } else if (cachedNewModels && cachedNewModels[key]) {
      built = cachedNewModels[key];
    } else if (firstPersonModelProvider) {
      built = firstPersonModelProvider(key);
    }
    if (!built) {
      built = getClassicFirearmProto(key);
    }
    // Ultimate safety fallback for any unknown firearm key: render a real rifle/carbine, never null/black cube!
    if (!built && rawKey.toLowerCase().startsWith('wpn_')) {
      built = getClassicFirearmProto('carbine_556');
    }
    if (!built) return null;
    proto = built;
    cachedProtos.set(protoKey, proto);
  }

  const wrap = new THREE.Group();
  const modelClone = proto.clone(true);
  // Flip -Z (1P forward) -> +Z (3P/AI rig forward!)
  modelClone.rotation.y = Math.PI;
  if (MELEE_KEYS.has(key)) {
    // Under Y=PI flip, local grip (gx, gy, gz) maps to (-gx, gy, -gz); shift by (+gx, -gy, +gz)
    // so EVERY melee weapon's handle sits squarely inside the player's closed hand at (0,0,0).
    const MELEE_GRIP_OFFSETS: Record<string, readonly [number, number, number]> = {
      copper_pipe_club: [0, -0.04, 0],
      copper_blade: [0, -0.04, 0],
      crowbar: [0, 0.10, -0.175],
      axe: [0, 0.19, -0.128],
      fire_axe: [0, 0.20, -0.134],
      hatchet: [0, 0.152, -0.102],
      spiked_bat: [0, 0.18, -0.143],
      machete: [0, 0.125, -0.178],
      pickaxe: [0, 0.19, -0.132],
      shovel: [0, 0.18, -0.14],
      handsaw: [0, 0.04, -0.085],
      stone_knife: [0, 0.08, -0.16],
      stone_hatchet: [0, 0.16, -0.14],
      stone_pickaxe: [0, 0.18, -0.14],
      wooden_spear: [0.02, 0.037, -0.22],
    };
    const off = MELEE_GRIP_OFFSETS[key] ?? [0, 0.15, -0.15];
    modelClone.position.set(off[0], off[1], off[2]);
  } else if (isHandgunHeldKey(key)) {
    // Pistol & revolver grips sit around (0, -0.055, -0.018) in 1P space; after Y=PI flip
    // that becomes (0, -0.055, +0.018), so shift so the grip seats squarely inside the palm.
    modelClone.position.set(0, 0.055, -0.018);
  }
  wrap.add(modelClone);

  // Attach real 3D weapon attachments on firearms when provided!
  if (attachments && !MELEE_KEYS.has(key)) {
    const M = getSharedWeaponMaterialBank();
    const sock = cachedNewSockets?.[key];
    const slots: AttachmentSlot[] = ['optic', 'muzzle', 'underbarrel', 'rail', 'mag', 'stock'];
    for (const slot of slots) {
      const id = attachments[slot];
      if (!id) continue;
      const att = buildAttachmentMeshGroup(slot, id, M);
      if (sock?.[slot]) {
        const p = sock[slot]!;
        att.position.set(p[0], p[1], p[2]);
      } else {
        if (slot === 'optic') att.position.set(0, 0.056, -0.05);
        else if (slot === 'muzzle') att.position.set(0, 0.022, -0.58);
        else if (slot === 'underbarrel') att.position.set(0, -0.022, -0.28);
        else if (slot === 'rail') att.position.set(0.028, 0.02, -0.3);
        else if (slot === 'mag') att.position.set(0, -0.09, -0.1);
        else if (slot === 'stock') att.position.set(0, 0, 0.18);
      }
      modelClone.add(att);
    }
  }

  // Isolate materials so remote hit-flash or thermal highlights NEVER mutate 1P viewmodel!
  isolateThirdPersonMaterials(wrap);

  wrap.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.userData.ignoreRaycast = true;
      obj.userData.isHeldWeapon = true;
    }
  });
  wrap.userData.isHeldWeapon = true;
  return wrap;
}
