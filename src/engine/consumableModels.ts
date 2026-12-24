/**
 * High-Detail Procedural Multi-Part 3D Models for All Food, Water, Medical & Consumable Items
 *
 * - Every consumable has a bespoke multi-part composite PBR silhouette (matching firearm craft quality).
 * - Uses physical world-space UVs (zero stretching) and zero Z-fighting offsets.
 * - Shares materials across models for fast draw calls and low GPU memory overhead.
 */

import * as THREE from 'three';
import { ConsumableVisualKey } from '../sim/consumablesMeta';
import { applyWeaponTreeUVs } from './weaponModels';

function addBox(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}

function addCyl(
  g: THREE.Group,
  rt: number,
  rb: number,
  h: number,
  _seg: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  // Crisp voxel-faithful 6/8-sided geometry instead of smooth high-poly cylinders (better style + faster GPU!)
  const voxelSeg = Math.max(4, Math.min(8, Math.round(Math.max(rt, rb) > 0.028 ? 6 : 4)));
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, voxelSeg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}

function addSphere(
  g: THREE.Group,
  r: number,
  _wSeg: number,
  _hSeg: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Mesh {
  // Crisp chunky voxel block cube instead of smooth spheres (matches the voxel world & slashes vertex count!)
  const s = r * 1.72;
  const m = new THREE.Mesh(new THREE.BoxGeometry(s * sx, s * sy, s * sz), mat);
  m.position.set(x, y, z);
  g.add(m);
  return m;
}

function makeLabelTex(bg: string, stripe: string, accent: string, text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 64, 32);
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 0, 64, 6);
    ctx.fillRect(0, 26, 64, 6);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 6, 64, 2);
    ctx.fillRect(0, 24, 64, 2);
    ctx.fillStyle = '#f4efe2';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 32, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function makeMeatTex(base: string, fat: string, sear: string, cooked: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 32, 32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const h = ((x * 59 + y * 131) ^ (x * y * 19)) & 31;
        if (h < 4) {
          ctx.fillStyle = fat;
          ctx.fillRect(x, y, 2, 1);
        } else if (cooked && ((x + y) % 7 === 0 || (x + y) % 7 === 1)) {
          ctx.fillStyle = sear;
          ctx.fillRect(x, y, 1, 1);
        } else if (h > 25) {
          ctx.fillStyle = sear;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

export interface ConsumableModelBank {
  root: THREE.Group;
  models: Partial<Record<ConsumableVisualKey, THREE.Group>>;
  jointEmber?: THREE.Mesh;
  dispose: () => void;
}

export function buildConsumableModelBank(): ConsumableModelBank {
  const root = new THREE.Group();
  const models: Partial<Record<ConsumableVisualKey, THREE.Group>> = {};
  const textures: THREE.Texture[] = [];
  const mats: THREE.Material[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const std = (color: number, roughness: number, metalness = 0.04, opts?: Partial<THREE.MeshStandardMaterialParameters>) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts }));

  // Shared core materials
  const tin = std(0x9ca4ab, 0.34, 0.86);
  const darkSteel = std(0x3a4046, 0.44, 0.82);
  const brass = std(0xc49c48, 0.32, 0.86);
  const wood = std(0x6e472a, 0.78, 0.04);
  const stemBrown = std(0x523620, 0.88, 0.02);
  const leafGreen = std(0x4b7838, 0.72, 0.02);
  const pouchCanvas = std(0x7c6e56, 0.92, 0.02);
  const gauzeWhite = std(0xece6d8, 0.94, 0.01);
  const medRed = std(0xc23832, 0.56, 0.05);
  const plasticWhite = std(0xe8e4dc, 0.48, 0.04);
  const amberGlass = std(0x8c4a1c, 0.18, 0.06, { transparent: true, opacity: 0.84 });
  const emeraldGlass = std(0x1f5e3e, 0.16, 0.06, { transparent: true, opacity: 0.86 });
  const cobaltGlass = std(0x26548a, 0.22, 0.08, { transparent: true, opacity: 0.84 });
  const clearWater = std(0x5ba8d4, 0.12, 0.08, { transparent: true, opacity: 0.74 });
  const murkyLiquid = std(0x5d6e44, 0.26, 0.04, { transparent: true, opacity: 0.84 });
  const teaAmber = std(0xa86826, 0.2, 0.05, { transparent: true, opacity: 0.88 });
  const blackRubber = std(0x242628, 0.88, 0.04);
  const foilSilver = std(0xc6cdd4, 0.28, 0.88);
  const paperCream = std(0xe6dcbe, 0.92, 0.0);
  const pillYellow = std(0xdca93c, 0.46, 0.06);
  const pillGreen = std(0x6fa856, 0.48, 0.04);
  const charcoalMat = std(0x262a2e, 0.92, 0.05);

  const labelRation = trackTex(makeLabelTex('#6c4c2f', '#3d2a1b', '#d4a652', 'STEW'));
  const labelPain = trackTex(makeLabelTex('#e8e2d2', '#c85a32', '#332e28', 'PAIN'));
  const labelAbx = trackTex(makeLabelTex('#efe8d6', '#3c7a9c', '#22323d', 'ABX'));
  const labelKi = trackTex(makeLabelTex('#e6edd8', '#528c44', '#2a3824', 'KI'));
  const labelChar = trackTex(makeLabelTex('#383d42', '#1d2024', '#c9a64c', 'CHAR'));
  const labelCbd = trackTex(makeLabelTex('#2b4a34', '#86b562', '#e8e2ce', 'CBD'));
  const labelAts = trackTex(makeLabelTex('#dce8f4', '#2c6aa8', '#c83c36', 'WASH'));
  const labelEly = trackTex(makeLabelTex('#d6eef0', '#2b8f8c', '#f0a638', 'SALT'));

  const cookedMeatTex = trackTex(makeMeatTex('#7d3524', '#b88565', '#2a1610', true));
  const rawMeatTex = trackTex(makeMeatTex('#9e2c2e', '#e0c6be', '#661a1b', false));
  const poultryTex = trackTex(makeMeatTex('#d6a28e', '#f0dad0', '#b57b66', false));
  const stewTex = trackTex(makeMeatTex('#5a321b', '#8d5c32', '#c97d36', true));

  const cookedMeatMat = trackMat(new THREE.MeshStandardMaterial({ map: cookedMeatTex, roughness: 0.56, metalness: 0.04 }));
  const rawMeatMat = trackMat(new THREE.MeshStandardMaterial({ map: rawMeatTex, roughness: 0.36, metalness: 0.05 }));
  const poultryMat = trackMat(new THREE.MeshStandardMaterial({ map: poultryTex, roughness: 0.42, metalness: 0.04 }));
  const stewMat = trackMat(new THREE.MeshStandardMaterial({ map: stewTex, roughness: 0.3, metalness: 0.04 }));

  const register = (key: ConsumableVisualKey, g: THREE.Group) => {
    g.visible = false;
    applyWeaponTreeUVs(g, null, 0.1);
    root.add(g);
    models[key] = g;
  };

  // --- APPLES (chunky stepped voxel apple + dimple + woody stem + crisp leaf) ---
  const buildApple = (skinHex: number, roughness: number, leafHex: number, bruiseHex?: number): THREE.Group => {
    const g = new THREE.Group();
    const skin = std(skinHex, roughness, 0.04);
    const leafMat = std(leafHex, 0.78, 0.02);
    // Chunky voxel core + stepped shoulders
    addBox(g, 0.068, 0.060, 0.068, skin, 0, 0, 0);
    addBox(g, 0.056, 0.012, 0.056, skin, 0, 0.032, 0);
    addBox(g, 0.050, 0.010, 0.050, skin, 0, -0.031, 0);
    // Stem pit + base calyx + woody stem + crisp flat leaf
    addBox(g, 0.014, 0.008, 0.014, stemBrown, 0, 0.036, 0);
    addBox(g, 0.012, 0.006, 0.012, stemBrown, 0, -0.036, 0);
    addBox(g, 0.008, 0.026, 0.008, stemBrown, 0.003, 0.049, 0.002, 0.1, 0, -0.2);
    addBox(g, 0.028, 0.006, 0.016, leafMat, 0.018, 0.051, 0.004, 0.14, 0.35, -0.25);
    if (bruiseHex !== undefined) {
      const bruise = std(bruiseHex, 0.92, 0.0);
      addBox(g, 0.024, 0.022, 0.010, bruise, 0.020, 0.004, 0.032);
      addBox(g, 0.018, 0.018, 0.010, bruise, -0.022, -0.010, 0.032);
    }
    return g;
  };
  register('apple_red', buildApple(0xb62b26, 0.34, 0x4b7e34));
  register('apple_green', buildApple(0x74aa3e, 0.32, 0x4d7830));
  register('apple_gold', buildApple(0xdfb43e, 0.3, 0x5c8432));
  register('apple_spoiled', buildApple(0x5e4633, 0.9, 0x4c422c, 0x2e2319));

  // --- HUCKLEBERRIES (foraging cup/pouch overflowing with glossy dark violet berries & twig) ---
  {
    const g = new THREE.Group();
    const berryMat = std(0x4b387d, 0.24, 0.08);
    const berryHi = std(0x6e54a8, 0.26, 0.06);
    addCyl(g, 0.044, 0.036, 0.058, 12, pouchCanvas, 0, -0.012, 0);
    addCyl(g, 0.046, 0.044, 0.01, 12, stemBrown, 0, 0.018, 0);
    const coords = [
      [0, 0.028, 0], [0.018, 0.025, 0.012], [-0.019, 0.024, 0.01], [0.012, 0.026, -0.018],
      [-0.014, 0.027, -0.016], [0.025, 0.021, -0.004], [-0.024, 0.022, -0.003], [0.004, 0.037, 0.008],
      [-0.009, 0.036, -0.006], [0.014, 0.034, 0.002],
    ];
    for (let i = 0; i < coords.length; i++) {
      const [bx, by, bz] = coords[i];
      addSphere(g, 0.0115, 8, 6, i % 2 === 0 ? berryMat : berryHi, bx, by, bz);
    }
    addBox(g, 0.028, 0.0025, 0.012, leafGreen, 0.028, 0.026, 0.016, 0.15, 0.6, -0.3);
    addBox(g, 0.024, 0.0025, 0.012, leafGreen, -0.026, 0.028, 0.014, 0.2, -0.5, 0.32);
    register('huckleberries', g);
  }

  // --- RATION CAN (blocky voxel tin can, crisp label wrap, popped lid + tiny camp spoon!) ---
  {
    const g = new THREE.Group();
    const labelMat = trackMat(new THREE.MeshStandardMaterial({ map: labelRation, roughness: 0.78, metalness: 0.04 }));
    addCyl(g, 0.044, 0.044, 0.094, 6, tin, 0, 0, 0);
    addCyl(g, 0.0455, 0.0455, 0.068, 6, labelMat, 0, 0, 0, 0, Math.PI, 0);
    // Chunky voxel crimped rims
    addCyl(g, 0.047, 0.047, 0.008, 6, tin, 0, 0.045, 0);
    addCyl(g, 0.047, 0.047, 0.008, 6, tin, 0, -0.045, 0);
    // Broth surface inside + hinged peeled lid + spoon sticking out
    addCyl(g, 0.04, 0.04, 0.004, 6, stewMat, 0, 0.043, 0);
    addCyl(g, 0.039, 0.039, 0.004, 6, tin, 0, 0.072, -0.032, 0.92, 0, 0);
    addBox(g, 0.009, 0.098, 0.005, foilSilver, 0.016, 0.068, 0.01, -0.22, 0.1, -0.28);
    register('ration', g);
  }

  // --- VENISON STEW (chunky voxel cast-iron camp bowl with blocky stew chunks & wooden spoon) ---
  {
    const g = new THREE.Group();
    addBox(g, 0.118, 0.046, 0.118, darkSteel, 0, -0.014, 0);
    addBox(g, 0.126, 0.012, 0.126, tin, 0, 0.012, 0);
    addBox(g, 0.106, 0.012, 0.106, stewMat, 0, 0.014, 0);
    // Blocky stew chunks (beef, carrot, potato)
    addBox(g, 0.022, 0.014, 0.022, cookedMeatMat, -0.022, 0.020, 0.012);
    addBox(g, 0.020, 0.014, 0.020, cookedMeatMat, 0.024, 0.020, -0.014);
    addBox(g, 0.016, 0.012, 0.016, std(0xd87a2c, 0.65), 0.008, 0.020, 0.026);
    addBox(g, 0.018, 0.012, 0.016, std(0xdcc998, 0.72), -0.014, 0.020, -0.024);
    // Wooden camp spoon
    addBox(g, 0.012, 0.12, 0.007, wood, 0.032, 0.048, 0.018, -0.25, 0.2, -0.52);
    register('venison_stew', g);
  }

  // --- MEATS / STEAKS / JERKY ---
  const buildSteak = (mat: THREE.Material, bone: boolean, skew = 1.0): THREE.Group => {
    const g = new THREE.Group();
    const slab = addBox(g, 0.095 * skew, 0.022, 0.068, mat, 0, 0, 0, 0.06, 0.12, 0);
    slab.castShadow = false;
    addBox(g, 0.062 * skew, 0.021, 0.042, mat, 0.022, 0.002, 0.016, 0.04, -0.24, 0);
    if (bone) {
      const boneMat = std(0xe6dcc8, 0.72, 0.04);
      addCyl(g, 0.007, 0.007, 0.056, 8, boneMat, -0.028, 0.002, -0.024, 0.15, 0.4, Math.PI / 2);
      addSphere(g, 0.01, 6, 6, boneMat, -0.052, 0.002, -0.032);
    }
    return g;
  };
  register('roast_elk_steak', buildSteak(cookedMeatMat, true, 1.12));
  register('bear_medallion', buildSteak(cookedMeatMat, false, 0.96));
  register('raw_venison', buildSteak(rawMeatMat, true, 1.05));
  register('raw_poultry', buildSteak(poultryMat, false, 0.88));
  {
    const g = new THREE.Group();
    // Bundled smoked jerky strips bound with twine
    addBox(g, 0.026, 0.01, 0.095, cookedMeatMat, -0.018, 0.002, 0, 0.05, 0.08, 0.08);
    addBox(g, 0.026, 0.01, 0.098, cookedMeatMat, 0.004, 0.007, -0.004, -0.03, -0.05, -0.04);
    addBox(g, 0.024, 0.01, 0.09, cookedMeatMat, 0.022, 0.001, 0.004, 0.04, 0.12, -0.1);
    addBox(g, 0.068, 0.022, 0.009, std(0xc4b082, 0.92), 0, 0.004, 0);
    register('cooked_meat', g);
  }
  {
    const g = new THREE.Group();
    // Skewered smoked rabbit haunch
    addCyl(g, 0.0035, 0.0035, 0.17, 6, wood, 0, 0, 0, Math.PI / 2);
    addSphere(g, 0.03, 10, 8, cookedMeatMat, 0, 0, -0.02, 0.82, 0.72, 1.38);
    addCyl(g, 0.007, 0.005, 0.036, 6, std(0xe5dbc6, 0.72), 0, 0, -0.066, Math.PI / 2);
    register('smoked_rabbit', g);
  }

  // --- MUSHROOMS (4 distinct botanical silhouettes!) ---
  {
    // Golden Psilocybin Meadow Cap
    const g = new THREE.Group();
    addCyl(g, 0.0055, 0.0085, 0.078, 8, paperCream, 0, -0.018, 0, 0.06, 0, -0.08);
    addSphere(g, 0.032, 12, 8, std(0xd8a244, 0.42, 0.04), 0.003, 0.022, 0, 1.05, 0.56, 1.05);
    addCyl(g, 0.028, 0.02, 0.008, 10, std(0x6e5438, 0.8), 0.003, 0.015, 0);
    addSphere(g, 0.008, 6, 6, std(0xe8c068, 0.36), 0.003, 0.037, 0, 1.1, 0.5, 1.1); // nipple umbo
    register('psilocybin_mushroom', g);
  }
  {
    // Shaggy Ivory Lion's Mane
    const g = new THREE.Group();
    const mane = std(0xf2ecdd, 0.88, 0.0);
    addSphere(g, 0.036, 10, 8, mane, 0, 0.004, 0, 1.05, 0.92, 0.98);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      addCyl(g, 0.006, 0.002, 0.032, 6, mane, Math.cos(a) * 0.024, -0.016, Math.sin(a) * 0.024, (Math.random() - 0.5) * 0.25);
    }
    register('lions_mane_mushroom', g);
  }
  {
    // Lacquered Crimson Reishi Shelf Fan
    const g = new THREE.Group();
    addCyl(g, 0.008, 0.01, 0.056, 8, std(0x4a1610, 0.34, 0.06), 0, -0.02, 0.014, 0.32);
    addSphere(g, 0.044, 12, 8, std(0xa82e1e, 0.22, 0.1), 0, 0.012, -0.01, 1.12, 0.24, 0.92);
    addSphere(g, 0.036, 10, 6, std(0xe8c87e, 0.52, 0.04), 0, 0.01, -0.014, 1.18, 0.14, 0.98); // pale margin rim
    register('reishi_mushroom', g);
  }
  {
    // Scarlet Amanita Fly Agaric with white spots & skirt ring
    const g = new THREE.Group();
    addCyl(g, 0.009, 0.013, 0.082, 8, plasticWhite, 0, -0.018, 0);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.02, 0.012, 10, 1, true), plasticWhite);
    skirt.position.set(0, 0.002, 0);
    g.add(skirt);
    addSphere(g, 0.04, 14, 8, std(0xc92a22, 0.38, 0.04), 0, 0.022, 0, 1.05, 0.54, 1.05);
    const spots = [[0, 0.043, 0], [0.02, 0.035, 0.012], [-0.022, 0.034, 0.01], [0.01, 0.036, -0.022], [-0.016, 0.033, -0.02], [0.03, 0.026, -0.006], [-0.031, 0.026, 0.004]];
    for (const [sx, sy, sz] of spots) addSphere(g, 0.0055, 6, 5, plasticWhite, sx, sy, sz, 1, 0.45, 1);
    register('amanita_mushroom', g);
  }

  // --- DRINKS (Voxel Water Bottle, Murky Bottle, Camp Mug, Electrolytes Packet) ---
  const buildBottle = (liquidMat: THREE.Material, capColor: number, scuffed: boolean): THREE.Group => {
    const g = new THREE.Group();
    const shell = std(scuffed ? 0x8d958c : 0xc8d8e6, scuffed ? 0.52 : 0.28, 0.06, { transparent: true, opacity: scuffed ? 0.58 : 0.42 });
    addBox(g, 0.056, 0.116, 0.056, shell, 0, -0.005, 0);
    addBox(g, 0.036, 0.024, 0.036, shell, 0, 0.064, 0);
    addBox(g, 0.026, 0.018, 0.026, std(capColor, 0.6, 0.06), 0, 0.084, 0);
    // Visible blocky liquid level inside
    addBox(g, 0.046, 0.086, 0.046, liquidMat, 0, -0.016, 0);
    // Grippy label waist band
    addBox(g, 0.060, 0.024, 0.060, std(capColor, 0.78, 0.04), 0, -0.002, 0);
    return g;
  };
  register('water_bottle', buildBottle(clearWater, 0x2c6e9c, false));
  register('murky_water', buildBottle(murkyLiquid, 0x565c48, true));
  {
    // Chunky Voxel Enameled Camp Mug with steaming amber pine-needle tea & blocky handle
    const g = new THREE.Group();
    const mugMat = std(0x3a5e52, 0.44, 0.3);
    addBox(g, 0.072, 0.074, 0.072, mugMat, 0, 0, 0);
    addBox(g, 0.076, 0.008, 0.076, tin, 0, 0.038, 0);
    // Blocky C-handle
    addBox(g, 0.022, 0.009, 0.012, mugMat, 0.044, 0.020, 0);
    addBox(g, 0.022, 0.009, 0.012, mugMat, 0.044, -0.020, 0);
    addBox(g, 0.010, 0.048, 0.012, mugMat, 0.052, 0, 0);
    addBox(g, 0.062, 0.008, 0.062, teaAmber, 0, 0.036, 0);
    addBox(g, 0.006, 0.006, 0.040, leafGreen, -0.008, 0.041, 0, 0, 0.55);
    register('herbal_tea', g);
  }
  {
    // Tear-open Electrolyte Salt Foil Packet
    const g = new THREE.Group();
    const labelMat = trackMat(new THREE.MeshStandardMaterial({ map: labelEly, roughness: 0.34, metalness: 0.56 }));
    addBox(g, 0.068, 0.098, 0.014, foilSilver, 0, 0, 0);
    addBox(g, 0.069, 0.076, 0.0155, labelMat, 0, -0.004, 0);
    // Crimped tear notches
    addBox(g, 0.07, 0.01, 0.006, foilSilver, 0, 0.052, 0);
    addBox(g, 0.07, 0.01, 0.006, foilSilver, 0, -0.052, 0);
    register('electrolytes', g);
  }

  // --- MEDICAL / HEALTH / CONSUMABLES ---
  {
    // Rolled Hemostatic Bandage + red medical cross strap + loose tail
    const g = new THREE.Group();
    addCyl(g, 0.032, 0.032, 0.068, 16, gauzeWhite, 0, 0, 0, 0, 0, Math.PI / 2);
    addCyl(g, 0.012, 0.012, 0.07, 10, stemBrown, 0, 0, 0, 0, 0, Math.PI / 2); // hollow cardboard core
    addCyl(g, 0.0332, 0.0332, 0.022, 16, medRed, 0, 0, 0, 0, 0, Math.PI / 2);
    // Cross emblem on band
    addBox(g, 0.014, 0.005, 0.004, plasticWhite, 0, 0.0345, 0);
    addBox(g, 0.005, 0.005, 0.014, plasticWhite, 0, 0.0345, 0);
    // Trailing loose bandage flap
    addBox(g, 0.064, 0.003, 0.048, gauzeWhite, 0, -0.03, 0.024, 0.14);
    register('bandage', g);
  }
  {
    // Curved SAM Field Splint (orange foam over aluminum core + velcro straps)
    const g = new THREE.Group();
    const orangeFoam = std(0xd97a32, 0.84, 0.04);
    addBox(g, 0.062, 0.145, 0.016, orangeFoam, 0, 0, 0);
    addBox(g, 0.046, 0.138, 0.008, foilSilver, 0, 0, 0.01);
    addBox(g, 0.066, 0.018, 0.024, blackRubber, 0, 0.032, 0.002);
    addBox(g, 0.066, 0.018, 0.024, blackRubber, 0, -0.034, 0.002);
    register('splint', g);
  }
  const buildPillBottle = (tex: THREE.CanvasTexture, bottleMat: THREE.Material, capHex: number, pillColor?: THREE.Material): THREE.Group => {
    const g = new THREE.Group();
    const labelMat = trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.02 }));
    addCyl(g, 0.025, 0.025, 0.076, 14, bottleMat, 0, -0.004, 0);
    addCyl(g, 0.0258, 0.0258, 0.048, 14, labelMat, 0, -0.006, 0, 0, Math.PI, 0);
    addCyl(g, 0.0275, 0.0275, 0.02, 14, std(capHex, 0.56, 0.06), 0, 0.042, 0);
    // Ribbed cap notches
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addBox(g, 0.004, 0.018, 0.004, plasticWhite, Math.cos(a) * 0.027, 0.042, Math.sin(a) * 0.027);
    }
    if (pillColor) {
      addCyl(g, 0.007, 0.007, 0.006, 8, pillColor, 0.028, -0.038, 0.018, 0.3);
      addCyl(g, 0.007, 0.007, 0.006, 8, pillColor, 0.018, -0.04, 0.03, 0.1, 0, 0.4);
    }
    return g;
  };
  register('painkillers', buildPillBottle(labelPain, amberGlass, 0xe8e2d2, pillYellow));
  register('antibiotics', buildPillBottle(labelAbx, plasticWhite, 0x3c7a9c, pillYellow));
  register('ki_tablet', buildPillBottle(labelKi, plasticWhite, 0x528c44, pillGreen));
  register('charcoal', buildPillBottle(labelChar, darkSteel, 0x222528, charcoalMat));
  {
    // Hemp CBD Tincture Glass Dropper Bottle
    const g = new THREE.Group();
    const labelMat = trackMat(new THREE.MeshStandardMaterial({ map: labelCbd, roughness: 0.72, metalness: 0.04 }));
    addCyl(g, 0.021, 0.021, 0.066, 14, emeraldGlass, 0, -0.016, 0);
    addCyl(g, 0.0218, 0.0218, 0.038, 14, labelMat, 0, -0.018, 0, 0, Math.PI, 0);
    addCyl(g, 0.012, 0.021, 0.018, 12, emeraldGlass, 0, 0.024, 0);
    addCyl(g, 0.013, 0.013, 0.014, 10, brass, 0, 0.038, 0);
    addCyl(g, 0.008, 0.01, 0.028, 10, blackRubber, 0, 0.056, 0); // dropper squeeze bulb
    register('cbd_oil', g);
  }
  let jointEmber: THREE.Mesh | undefined;
  {
    // Hand-rolled Hemp Joint with crutch tip, twisted paper & live glowing ember
    const g = new THREE.Group();
    addCyl(g, 0.0055, 0.0042, 0.026, 8, std(0xc9b48a, 0.92), 0, -0.048, 0); // cardboard crutch filter
    addCyl(g, 0.0078, 0.0055, 0.088, 10, paperCream, 0, 0.008, 0); // tapered rolled cone
    // Ash ring + glowing ember tip
    addCyl(g, 0.0076, 0.0078, 0.009, 10, std(0x4a4d4e, 0.95), 0, 0.055, 0);
    jointEmber = addSphere(g, 0.0068, 8, 6, trackMat(new THREE.MeshBasicMaterial({ color: 0xff6b22 })), 0, 0.06, 0, 1, 0.55, 1);
    g.rotation.set(0.32, 0, -0.22);
    register('rolled_joint', g);
  }
  {
    // Cobalt Antiseptic Wash Squeeze Bottle with angled flip nozzle
    const g = new THREE.Group();
    const labelMat = trackMat(new THREE.MeshStandardMaterial({ map: labelAts, roughness: 0.62, metalness: 0.04 }));
    addCyl(g, 0.03, 0.03, 0.095, 14, cobaltGlass, 0, -0.008, 0);
    addCyl(g, 0.031, 0.031, 0.052, 14, labelMat, 0, -0.01, 0, 0, Math.PI, 0);
    addCyl(g, 0.014, 0.03, 0.022, 12, cobaltGlass, 0, 0.048, 0);
    addCyl(g, 0.011, 0.011, 0.014, 10, plasticWhite, 0, 0.064, 0);
    addCyl(g, 0.0035, 0.008, 0.026, 8, plasticWhite, 0.006, 0.078, 0, 0, 0, -0.35); // squirt nozzle
    register('antiseptic', g);
  }
  {
    // Field Suture Kit (zippered steel/olive pouch, hemostat clamp, coiled silk thread & needle)
    const g = new THREE.Group();
    addBox(g, 0.088, 0.024, 0.068, std(0x4f5c48, 0.88), 0, -0.01, 0);
    addBox(g, 0.078, 0.006, 0.056, plasticWhite, 0, 0.003, 0); // sterile tray
    const thread = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0022, 6, 14), blackRubber);
    thread.rotation.x = Math.PI / 2;
    thread.position.set(-0.018, 0.008, 0);
    const needle = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0014, 6, 10, Math.PI * 1.25), foilSilver);
    needle.rotation.x = Math.PI / 2;
    needle.position.set(0.014, 0.009, -0.01);
    g.add(thread, needle);
    addBox(g, 0.006, 0.006, 0.052, foilSilver, 0.024, 0.009, 0.004, 0, 0.25); // hemostat
    addBox(g, 0.018, 0.004, 0.008, medRed, 0, 0.006, 0.024); // red cross tab
    register('suture_kit', g);
  }
  {
    // Epinephrine Autoinjector Pen (yellow/black military barrel, clear drug window, orange needle guard, safety cap)
    const g = new THREE.Group();
    addCyl(g, 0.012, 0.012, 0.132, 12, pillYellow, 0, 0, 0);
    addCyl(g, 0.0128, 0.0128, 0.024, 12, std(0xd85a24, 0.56), 0, -0.058, 0); // orange needle tip shroud
    addCyl(g, 0.0135, 0.0135, 0.026, 12, std(0x305e9c, 0.54), 0, 0.068, 0); // blue safety cap
    addBox(g, 0.025, 0.028, 0.01, clearWater, 0, 0.008, 0); // visible drug window
    addBox(g, 0.018, 0.01, 0.005, medRed, 0, 0.036, 0.011); // band stripe
    register('stim_injector', g);
  }
  {
    // Dynamite Stick Bundle (3 crimson waxed paper sticks, black tape straps, blasting cap, braided fuse & glowing ember)
    const g = new THREE.Group();
    const dynRed = std(0xb82822, 0.62, 0.06);
    const dynDark = std(0x232224, 0.85, 0.12);
    const dynCord = std(0xc9b482, 0.94, 0.0);
    const dynLabel = trackMat(new THREE.MeshStandardMaterial({ map: makeLabelTex('#c42b24', '#1d1c1d', '#f0cf5b', 'TNT'), roughness: 0.68, metalness: 0.05 }));
    addCyl(g, 0.022, 0.022, 0.165, 8, dynRed, 0, 0, 0.016);
    addCyl(g, 0.022, 0.022, 0.165, 8, dynRed, -0.021, 0, -0.014);
    addCyl(g, 0.022, 0.022, 0.165, 8, dynRed, 0.021, 0, -0.014);
    // Straps & printed warning collar
    addBox(g, 0.088, 0.018, 0.078, dynDark, 0, 0.044, 0);
    addBox(g, 0.088, 0.018, 0.078, dynDark, 0, -0.046, 0);
    addBox(g, 0.089, 0.042, 0.079, dynLabel, 0, 0.0, 0);
    // Top crimps + brass blasting cap + arched burning fuse
    addCyl(g, 0.01, 0.012, 0.024, 6, foilSilver, 0, 0.092, 0.012);
    addCyl(g, 0.0045, 0.0045, 0.045, 6, dynCord, 0.006, 0.118, 0.012, 0.25, 0, -0.45);
    addCyl(g, 0.0045, 0.0045, 0.036, 6, dynCord, 0.022, 0.145, 0.018, 0.18, 0, -0.95);
    addSphere(g, 0.009, 6, 6, trackMat(new THREE.MeshBasicMaterial({ color: 0xff8a22 })), 0.037, 0.155, 0.022, 1.0, 1.0, 1.0);
    g.rotation.set(0.18, 0.1, -0.14);
    register('dynamite', g);
  }
  {
    // M67 Frag Grenade (olive-drab ribbed steel sphere body, yellow hazard band, brass fuze collar, spoon lever & pull ring)
    const g = new THREE.Group();
    const odGreen = std(0x465438, 0.56, 0.28);
    const hazYellow = std(0xd9b32b, 0.52, 0.18);
    const brass = std(0xb89648, 0.36, 0.72);
    addSphere(g, 0.056, 8, 8, odGreen, 0, -0.008, 0, 0.96, 1.06, 0.96);
    addBox(g, 0.102, 0.012, 0.102, hazYellow, 0, 0.006, 0);
    // Horizontal/vertical fragmentation seam ridges
    addBox(g, 0.098, 0.012, 0.022, odGreen, 0, -0.018, 0);
    addBox(g, 0.022, 0.012, 0.098, odGreen, 0, -0.018, 0);
    // Fuze neck collar + steel safety lever spoon + brass pull ring
    addCyl(g, 0.022, 0.026, 0.026, 6, brass, 0, 0.056, 0);
    addCyl(g, 0.016, 0.018, 0.022, 6, foilSilver, 0, 0.075, 0);
    // Curved striker spoon hugging one side
    addBox(g, 0.018, 0.012, 0.044, odGreen, 0, 0.074, -0.018, 0.15, 0, 0);
    addBox(g, 0.016, 0.088, 0.008, odGreen, 0, 0.028, -0.048, -0.22, 0, 0);
    // Pull pin ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0028, 6, 12), foilSilver);
    ring.position.set(0.024, 0.072, 0.008);
    ring.rotation.y = Math.PI * 0.45;
    g.add(ring);
    register('frag_grenade', g);
  }

  return {
    root,
    models,
    jointEmber,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      for (const t of textures) t.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
