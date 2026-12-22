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
  if (k === 'akm' || k === 'ak47' || k.includes('akm')) return 'akm_762';
  if (k === 'lever' || k.includes('3030')) return 'lever_3030';
  if (k === 'shotgun' || k.includes('pump_12')) return 'shotgun_12ga';
  if (k === 'smg' || k.includes('mp5')) return 'mp5_smg';
  if (k === 'pistol' || k.includes('9mm_m9') || k.includes('pistol_9')) return 'pistol_9mm';
  if (k === 'rifle' || k.includes('3006')) return 'rifle_3006';
  if (k.includes('300blk')) return 'carbine_300blk';
  if (k.includes('556')) return 'carbine_556';
  if (k.includes('trench')) return 'trench_1897';
  if (k.includes('dbl') || k.includes('double')) return 'dbl_12ga';
  if (k.includes('trail') || k.includes('22lr')) return 'trail_22lr';
  if (k.includes('44mag')) return 'revolver_44mag';
  if (k.includes('45_wheel') || k.includes('frontier')) return 'revolver_45_wheelgun';
  if (k.includes('22_kit')) return 'revolver_22_kit';
  if (k.includes('revolver') || k.includes('357')) return 'revolver_357';
  if (k === 'bat') return 'spiked_bat';
  if (k === 'pipe') return 'copper_pipe_club';
  if (k === 'fire_axe' || k === 'fireaxe') return 'fire_axe';
  return k;
}

function getClassicFirearmProto(key: string): THREE.Group | null {
  const M = getSharedWeaponMaterialBank();
  const g = new THREE.Group();
  const rubber = M.rubber ?? M.polymer;

  if (key === 'akm_762') {
    addB(g, 0.048, 0.088, 0.3, M.walnut, 0, -0.02, 0.2);
    addB(g, 0.05, 0.068, 0.28, M.dark, 0, 0.014, -0.03);
    addB(g, 0.046, 0.018, 0.22, M.steel, 0, 0.05, -0.02);
    addB(g, 0.052, 0.056, 0.22, M.walnut, 0, 0.012, -0.26);
    addC(g, 0.011, 0.012, 0.32, 10, M.dark, 0, 0.02, -0.5);
    addC(g, 0.01, 0.01, 0.22, 8, M.steel, 0, 0.042, -0.34);
    addC(g, 0.013, 0.013, 0.042, 8, M.alloy, 0, 0.02, -0.66);
    addB(g, 0.028, 0.18, 0.064, M.bakelite, 0, -0.1, -0.11, 0.34);
    addB(g, 0.028, 0.095, 0.044, M.walnut, 0, -0.055, 0.065, 0.28);
    addB(g, 0.048, 0.088, 0.016, rubber, 0, -0.02, 0.355);
  } else if (key === 'rifle_3006' || key === 'trail_22lr') {
    const is22 = key === 'trail_22lr';
    addB(g, 0.044, 0.082, 0.36, is22 ? M.hickory : M.walnut, 0, -0.02, 0.15);
    addB(g, 0.042, 0.044, 0.32, is22 ? M.hickory : M.walnut, 0, -0.008, -0.22);
    addB(g, 0.044, 0.052, 0.2, M.steel, 0, 0.016, -0.04);
    addC(g, is22 ? 0.009 : 0.011, is22 ? 0.01 : 0.013, 0.56, 10, M.dark, 0, 0.024, -0.4);
    addB(g, 0.044, 0.086, 0.016, rubber, 0, -0.02, 0.335);
    if (!is22) {
      addC(g, 0.008, 0.008, 0.04, 8, M.alloy, 0.032, 0.02, 0.01, 0);
    }
  } else if (key === 'shotgun_12ga' || key === 'trench_1897' || key === 'dbl_12ga') {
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
  } else if (key === 'carbine_556' || key === 'carbine_300blk' || key === 'vault_carbine') {
    addB(g, 0.052, 0.07, 0.28, key === 'carbine_300blk' ? M.alloy : M.dark, 0, 0.015, -0.02);
    addB(g, 0.046, 0.09, 0.22, rubber, 0, -0.012, 0.22);
    addB(g, 0.05, 0.054, 0.26, key === 'carbine_300blk' ? M.olive : M.alloy, 0, 0.018, -0.28);
    addC(g, 0.011, 0.012, 0.22, 10, M.dark, 0, 0.022, -0.49);
    addB(g, 0.026, 0.16, 0.062, key === 'carbine_556' ? M.olive : M.dark, 0, -0.088, -0.09, 0.18);
    addB(g, 0.03, 0.095, 0.046, rubber, 0, -0.055, 0.07, 0.3);
  } else if (key === 'mp5_smg' || key === 'vault_pdw' || key === 'pipe_smg') {
    addB(g, 0.046, 0.064, 0.32, M.dark, 0, 0.014, -0.08);
    addB(g, 0.046, 0.048, 0.16, key === 'pipe_smg' ? M.orangeOil : M.alloy, 0, 0.002, -0.25);
    addC(g, 0.012, 0.012, 0.14, 10, M.dark, 0, 0.018, -0.38);
    addB(g, 0.024, 0.18, 0.042, M.dark, 0, -0.095, -0.15, 0.22);
    addB(g, 0.038, 0.068, 0.18, M.polymer, 0, -0.008, 0.16);
  } else if (key === 'pistol_9mm') {
    addB(g, 0.032, 0.115, 0.054, rubber, 0, -0.054, -0.02, 0.24);
    addB(g, 0.034, 0.024, 0.2, M.alloy, 0, 0, -0.1);
    addB(g, 0.038, 0.04, 0.24, M.steel, 0, 0.022, -0.12);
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

const MELEE_KEYS = new Set<string>([
  'crowbar', 'axe', 'hatchet', 'fire_axe', 'spiked_bat', 'machete', 'pickaxe',
  'shovel', 'handsaw', 'stone_knife', 'stone_hatchet', 'stone_pickaxe',
  'wooden_spear', 'copper_pipe_club', 'copper_blade',
]);

/**
 * Returns a fresh cloned 3D weapon/melee Group oriented with barrel/blade facing +Z
 * (matching PlayerRig / RaiderRenderer / NpcRenderer world forward convention!).
 * Geometries & materials are shared across all instances for ultra-low memory & fast draw!
 */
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
    } else {
      built = getClassicFirearmProto(key);
    }
    if (!built) return null;
    proto = built;
    cachedProtos.set(protoKey, proto);
  }

  const wrap = new THREE.Group();
  const modelClone = proto.clone(true);
  // Flip -Z (1P forward) -> +Z (3P/AI rig forward!)
  modelClone.rotation.y = Math.PI;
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

  wrap.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.userData.ignoreRaycast = true;
    }
  });
  return wrap;
}
