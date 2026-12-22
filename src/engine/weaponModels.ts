/**
 * Detailed Procedural 3D Models & Physical UV Scaling for Firearms & Attachments
 *
 * - Provides aspect-matched physical UV mapping for BOTH BoxGeometry and CylinderGeometry
 *   so textures never stretch across long barrels, stocks, suppressors, or scopes.
 * - Builds all 20 new high-detail firearms with distinct multi-part silhouettes,
 *   full 6-slot attachment sockets, and ergonomic arm poses.
 * - Builds bespoke multi-part 3D models for ALL 51 attachments (31 upgraded + 20 new).
 * - Adds extra mechanical detail (trigger guards, barrel bands, ejection ports, rivets,
 *   charging handles, grip panels, sling swivels, heat-shield screws) to original firearms.
 */

import * as THREE from 'three';

export interface WeaponSocketSpecLike {
  muzzleZ: number;
  muzzleY: number;
  optic?: [number, number, number];
  muzzle?: [number, number, number];
  underbarrel?: [number, number, number];
  rail?: [number, number, number];
  mag?: [number, number, number];
  stock?: [number, number, number];
}

export interface ArmGripPoseLike {
  rightPos: [number, number, number];
  rightRot: [number, number, number];
  leftPos: [number, number, number];
  leftRot: [number, number, number];
  leftVisible: boolean;
  adsY: number;
}

export interface WeaponMaterialBank {
  steel: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  alloy: THREE.MeshStandardMaterial;
  stainless: THREE.MeshStandardMaterial;
  walnut: THREE.MeshStandardMaterial;
  hickory: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  olive: THREE.MeshStandardMaterial;
  fdeTan: THREE.MeshStandardMaterial;
  bakelite: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  camo: THREE.MeshStandardMaterial;
  orangeOil: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  redDot: THREE.MeshBasicMaterial;
  greenDot: THREE.MeshBasicMaterial;
  amberGlow: THREE.MeshBasicMaterial;
  cyanOled: THREE.MeshBasicMaterial;
  bore: THREE.MeshBasicMaterial;
}

export function applyPhysicalBoxUVs(
  geo: THREE.BoxGeometry,
  metersPerTile = 0.14,
): THREE.BoxGeometry {
  const { width: w, height: h, depth: d } = geo.parameters;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const scales: Array<[number, number]> = [
    [d / metersPerTile, h / metersPerTile], // +X
    [d / metersPerTile, h / metersPerTile], // -X
    [w / metersPerTile, d / metersPerTile], // +Y
    [w / metersPerTile, d / metersPerTile], // -Y
    [w / metersPerTile, h / metersPerTile], // +Z
    [w / metersPerTile, h / metersPerTile], // -Z
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = scales[f];
    for (let k = 0; k < 4; k++) {
      const idx = f * 4 + k;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function applyPhysicalCylUVs(
  geo: THREE.CylinderGeometry,
  metersPerTile = 0.14,
): THREE.CylinderGeometry {
  const p = geo.parameters;
  const avgR = Math.max(0.005, (p.radiusTop + p.radiusBottom) * 0.5);
  const circum = Math.PI * 2 * avgR;
  const uScale = Math.max(0.25, circum / metersPerTile);
  const vScale = Math.max(0.25, p.height / metersPerTile);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    // Cap vertices have |ny| > 0.85 -> scale proportionally to radius so caps aren't stretched
    if (Math.abs(norm.getY(i)) > 0.85) {
      const capScale = Math.max(0.25, (avgR * 2) / metersPerTile);
      uv.setXY(i, uv.getX(i) * capScale, uv.getY(i) * capScale);
    } else {
      uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function applyWeaponTreeUVs(
  root: THREE.Object3D,
  skipMesh?: THREE.Object3D | null,
  metersPerTile = 0.14,
  seenSet?: Set<THREE.BufferGeometry>,
): void {
  const seen = seenSet ?? new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj === skipMesh) return;
    if (seen.has(obj.geometry)) return;
    if (obj.geometry instanceof THREE.BoxGeometry) {
      seen.add(obj.geometry);
      applyPhysicalBoxUVs(obj.geometry, metersPerTile);
    } else if (obj.geometry instanceof THREE.CylinderGeometry) {
      seen.add(obj.geometry);
      applyPhysicalCylUVs(obj.geometry, metersPerTile);
    }
  });
}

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
  seg: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}

function addRail(g: THREE.Group, M: WeaponMaterialBank, y: number, z: number, len: number, width = 0.024): void {
  addBox(g, width, 0.008, len, M.dark, 0, y, z);
  // Subtle cross-slot notches so rails read like real Picatinny instead of flat bars
  const count = Math.min(8, Math.max(2, Math.floor(len / 0.055)));
  const step = len / (count + 1);
  for (let i = 1; i <= count; i++) {
    addBox(g, width + 0.002, 0.003, 0.012, M.alloy, 0, y + 0.0045, z - len * 0.5 + i * step);
  }
}

function addTriggerGuard(g: THREE.Group, M: WeaponMaterialBank, y: number, z: number): void {
  addBox(g, 0.012, 0.005, 0.058, M.dark, 0, y - 0.022, z);
  addBox(g, 0.012, 0.026, 0.005, M.dark, 0, y - 0.01, z - 0.027);
  addBox(g, 0.012, 0.026, 0.005, M.dark, 0, y - 0.01, z + 0.027);
  addBox(g, 0.005, 0.016, 0.004, M.brass, 0, y - 0.008, z + 0.006, 0.25);
}

/**
 * Adds extra mechanical detail (trigger guards, barrel bands, ejection ports,
 * charging handles, sling swivels, heat-shield screws, grip panels) to the 14 base weapons.
 */
export function upgradeOriginalFirearmsDetail(
  models: Record<string, THREE.Group>,
  M: WeaponMaterialBank,
): void {
  const r = models.rifle_3006;
  if (r) {
    addTriggerGuard(r, M, -0.024, 0.02);
    addBox(r, 0.052, 0.014, 0.018, M.brass, 0, -0.014, -0.36); // forend cap band
    addBox(r, 0.008, 0.018, 0.068, M.stainless, 0.026, 0.022, -0.04); // bolt body ejection window
    addBox(r, 0.016, 0.016, 0.016, M.alloy, 0, -0.072, 0.28); // rear sling swivel
    addBox(r, 0.016, 0.016, 0.016, M.alloy, 0, -0.044, -0.38); // front sling swivel
    addBox(r, 0.024, 0.005, 0.04, M.dark, 0, 0.036, -0.18); // rear iron sight base
    addBox(r, 0.058, 0.018, 0.24, M.leather, 0, 0.012, 0.16); // subtle cheek comb bevel
  }
  const blk = models.carbine_300blk;
  if (blk) {
    addTriggerGuard(blk, M, -0.022, 0.015);
    addBox(blk, 0.056, 0.016, 0.058, M.dark, 0, 0.018, -0.4); // gas block
    addBox(blk, 0.008, 0.018, 0.058, M.brass, 0.027, 0.018, -0.02); // dust cover port
    addBox(blk, 0.048, 0.016, 0.022, M.olive, 0, -0.018, 0.34); // buttpad rubber
    addBox(blk, 0.014, 0.014, 0.14, M.alloy, -0.027, 0.018, -0.28); // M-LOK side rail strip
    addBox(blk, 0.014, 0.014, 0.14, M.alloy, 0.027, 0.018, -0.28);
  }
  const sg = models.shotgun_12ga;
  if (sg) {
    addTriggerGuard(sg, M, -0.022, 0.015);
    addBox(sg, 0.05, 0.088, 0.022, M.polymer, 0, -0.026, 0.345); // recoil pad
    addBox(sg, 0.012, 0.006, 0.5, M.alloy, 0, 0.047, -0.42); // ventilated top rib
    for (let i = 0; i < 6; i++) {
      addBox(sg, 0.01, 0.008, 0.012, M.dark, 0, 0.042, -0.2 - i * 0.082); // rib pillars
    }
    addBox(sg, 0.036, 0.052, 0.026, M.walnut, 0, -0.038, 0.06, 0.32); // wrist grip contour
  }
  const lv = models.lever_3030;
  if (lv) {
    addBox(lv, 0.048, 0.084, 0.018, M.brass, 0, -0.025, 0.335); // brass buttplate
    addBox(lv, 0.046, 0.052, 0.016, M.brass, 0, 0.008, -0.36); // front barrel band
    addBox(lv, 0.046, 0.046, 0.014, M.brass, 0, 0.008, -0.18); // mid barrel band
    addBox(lv, 0.008, 0.02, 0.026, M.dark, 0, 0.042, 0.045, 0.45); // exposed hammer
    addBox(lv, 0.006, 0.014, 0.032, M.stainless, 0.025, 0.016, -0.02); // loading gate
  }
  const rv = models.revolver_357;
  if (rv) {
    addTriggerGuard(rv, M, -0.018, -0.045);
    addBox(rv, 0.039, 0.018, 0.036, M.brass, 0, -0.052, -0.015, 0.3); // grip medallion band
    addCyl(rv, 0.009, 0.009, 0.012, 8, M.bore, 0, 0.028, -0.352, Math.PI / 2); // muzzle bore
  }
  const ar = models.carbine_556;
  if (ar) {
    addTriggerGuard(ar, M, -0.022, 0.01);
    addBox(ar, 0.024, 0.03, 0.026, M.dark, 0.032, 0.018, 0.03); // brass deflector + forward assist
    addBox(ar, 0.056, 0.014, 0.05, M.dark, 0, 0.018, -0.44); // gas block collar
    addBox(ar, 0.048, 0.098, 0.018, M.polymer, 0, -0.012, 0.355); // stock buttpad
    addCyl(ar, 0.013, 0.012, 0.052, 8, M.dark, 0, 0.022, -0.61, Math.PI / 2); // A2 birdcage flash hider
    addBox(ar, 0.054, 0.008, 0.22, M.alloy, 0, -0.01, -0.28); // bottom handguard rail
  }
  const p9 = models.pistol_9mm;
  if (p9) {
    addTriggerGuard(p9, M, -0.016, -0.068);
    for (let s = 0; s < 5; s++) {
      addBox(p9, 0.04, 0.024, 0.004, M.dark, 0, 0.022, -0.02 - s * 0.012); // slide serrations
    }
    addBox(p9, 0.035, 0.072, 0.034, M.walnut, 0, -0.05, -0.02, 0.24); // walnut grip inlay
    addBox(p9, 0.026, 0.008, 0.056, M.dark, 0, -0.014, -0.16); // under-barrel accessory rail
    addCyl(p9, 0.0065, 0.0065, 0.01, 8, M.bore, 0, 0.026, -0.262, Math.PI / 2);
  }
  const mp = models.mp5_smg;
  if (mp) {
    addTriggerGuard(mp, M, -0.022, -0.035);
    addBox(mp, 0.018, 0.012, 0.028, M.brass, -0.018, 0.044, -0.32); // HK charging handle knob
    addBox(mp, 0.032, 0.088, 0.044, M.polymer, 0, -0.052, 0.045, 0.28); // contoured grip
    addBox(mp, 0.044, 0.078, 0.02, M.polymer, 0, -0.008, 0.285); // buttpad
    addBox(mp, 0.006, 0.016, 0.042, M.dark, 0.026, 0.014, -0.1); // ejection port
  }
  const dbl = models.dbl_12ga;
  if (dbl) {
    addTriggerGuard(dbl, M, -0.024, 0.025);
    addBox(dbl, 0.056, 0.09, 0.02, M.leather, 0, -0.026, 0.325); // leather recoil pad
    addBox(dbl, 0.016, 0.008, 0.055, M.dark, 0, 0.042, 0.03); // break-open top lever
    addBox(dbl, 0.06, 0.012, 0.016, M.brass, 0, 0.004, -0.22); // forend escutcheon band
  }
  const tr = models.trench_1897;
  if (tr) {
    addTriggerGuard(tr, M, -0.022, 0.015);
    addBox(tr, 0.05, 0.09, 0.02, M.dark, 0, -0.026, 0.345); // steel buttplate
    for (let rIdx = 0; rIdx < 4; rIdx++) {
      addCyl(tr, 0.003, 0.003, 0.044, 6, M.brass, 0, 0.034, -0.34 - rIdx * 0.075, 0, 0, Math.PI / 2); // shroud pins
    }
    addBox(tr, 0.008, 0.024, 0.068, M.stainless, 0.028, 0.018, -0.04); // bolt carrier window
  }
  const ak = models.akm_762;
  if (ak) {
    addTriggerGuard(ak, M, -0.022, 0.015);
    addBox(ak, 0.05, 0.09, 0.02, M.dark, 0, -0.02, 0.355); // steel buttplate
    addBox(ak, 0.054, 0.022, 0.036, M.dark, 0, 0.028, -0.44); // angled gas block
    addBox(ak, 0.026, 0.012, 0.018, M.stainless, 0.028, 0.022, -0.08); // charging handle nub
    addCyl(ak, 0.004, 0.004, 0.32, 6, M.alloy, 0, 0.002, -0.46, Math.PI / 2); // cleaning rod!
    for (let rvIdx = 0; rvIdx < 3; rvIdx++) {
      addBox(ak, 0.054, 0.007, 0.007, M.alloy, 0, 0.006, 0.05 - rvIdx * 0.09); // stamped rivets
    }
  }
  const t22 = models.trail_22lr;
  if (t22) {
    addTriggerGuard(t22, M, -0.018, 0.01);
    addBox(t22, 0.044, 0.074, 0.018, M.dark, 0, -0.02, 0.305);
    addBox(t22, 0.042, 0.036, 0.014, M.brass, 0, 0.004, -0.28); // barrel band
    addBox(t22, 0.024, 0.042, 0.032, M.dark, 0, -0.024, -0.085); // flush rimfire mag
  }
  // hunting_bow cams, stabilizer, cable guard, and sight are built integrally in viewmodel.ts (anchored to moving limb pivots).
  const sling = models.slingshot;
  if (sling) {
    addCyl(sling, 0.019, 0.021, 0.022, 8, M.brass, 0, -0.125, -0.18); // brass pommel cap
    addBox(sling, 0.034, 0.012, 0.034, M.leather, 0, -0.04, -0.18); // leather palm wrap
  }
}

export interface NewFirearmBuildResult {
  models: Record<string, THREE.Group>;
  sockets: Record<string, WeaponSocketSpecLike>;
  poses: Record<string, ArmGripPoseLike>;
}

/**
 * Builds all 20 NEW firearms with distinct multi-part silhouettes,
 * full 6-slot attachment sockets, and ergonomic arm poses.
 */
export function buildNewFirearmModels(M: WeaponMaterialBank): NewFirearmBuildResult {
  const models: Record<string, THREE.Group> = {};
  const sockets: Record<string, WeaponSocketSpecLike> = {};
  const poses: Record<string, ArmGripPoseLike> = {};

  const riflePose: ArmGripPoseLike = {
    rightPos: [0.036, -0.072, 0.145],
    rightRot: [0.14, -0.22, 0.06],
    leftPos: [-0.022, -0.056, -0.175],
    leftRot: [0.14, -0.58, 0.14],
    leftVisible: true,
    adsY: -0.064,
  };
  const bullpupPose: ArmGripPoseLike = {
    rightPos: [0.034, -0.072, 0.1],
    rightRot: [0.14, -0.22, 0.06],
    leftPos: [-0.02, -0.058, -0.14],
    leftRot: [0.13, -0.56, 0.13],
    leftVisible: true,
    adsY: -0.062,
  };
  const smgPose: ArmGripPoseLike = {
    rightPos: [0.032, -0.076, 0.115],
    rightRot: [0.16, -0.21, 0.06],
    leftPos: [-0.022, -0.06, -0.12],
    leftRot: [0.15, -0.52, 0.13],
    leftVisible: true,
    adsY: -0.058,
  };
  const shotgunPose: ArmGripPoseLike = {
    rightPos: [0.038, -0.074, 0.155],
    rightRot: [0.13, -0.21, 0.06],
    leftPos: [-0.02, -0.058, -0.22],
    leftRot: [0.13, -0.54, 0.12],
    leftVisible: true,
    adsY: -0.056,
  };
  const pistolPose: ArmGripPoseLike = {
    rightPos: [0.028, -0.082, 0.095],
    rightRot: [0.22, -0.2, 0.06],
    leftPos: [-0.028, -0.092, 0.08],
    leftRot: [0.22, -0.46, 0.12],
    leftVisible: true,
    adsY: -0.048,
  };

  // 1. M24 7.62mm Sniper Rifle (olive chassis, heavy fluted barrel, cheek comb)
  {
    const g = new THREE.Group();
    addBox(g, 0.058, 0.095, 0.42, M.olive, 0, -0.024, 0.17);
    addBox(g, 0.06, 0.102, 0.028, M.polymer, 0, -0.024, 0.39);
    addBox(g, 0.052, 0.026, 0.16, M.dark, 0, 0.028, 0.2); // adjustable cheek rest
    addBox(g, 0.052, 0.05, 0.36, M.olive, 0, -0.018, -0.24);
    addBox(g, 0.052, 0.052, 0.24, M.dark, 0, 0.022, -0.04);
    addBox(g, 0.008, 0.02, 0.072, M.stainless, 0.027, 0.024, -0.04); // bolt port
    addCyl(g, 0.014, 0.018, 0.64, 12, M.steel, 0, 0.026, -0.46, Math.PI / 2); // heavy barrel
    addCyl(g, 0.009, 0.009, 0.012, 8, M.bore, 0, 0.026, -0.78, Math.PI / 2);
    addCyl(g, 0.006, 0.006, 0.07, 8, M.stainless, 0.032, 0.018, 0.02, 0, 0, Math.PI / 2.5);
    addBox(g, 0.028, 0.045, 0.068, M.dark, 0, -0.046, -0.08);
    addTriggerGuard(g, M, -0.024, 0.02);
    addRail(g, M, 0.05, -0.04, 0.2);
    models.m24_sniper = g;
    sockets.m24_sniper = { muzzleZ: -0.8, muzzleY: 0.026, optic: [0, 0.068, -0.045], muzzle: [0, 0.026, -0.78], underbarrel: [0, -0.042, -0.38], rail: [0.032, 0.022, -0.34], mag: [0, -0.064, -0.08], stock: [0, 0.01, 0.24] };
    poses.m24_sniper = { ...riflePose, adsY: -0.068 };
  }

  // 2. M82 .50 Anti-Materiel Rifle (huge boxy receiver, carry handle, arrowhead brake)
  {
    const g = new THREE.Group();
    addBox(g, 0.068, 0.112, 0.28, M.dark, 0, 0.01, 0.22);
    addBox(g, 0.072, 0.118, 0.032, M.polymer, 0, 0.01, 0.37);
    addBox(g, 0.066, 0.092, 0.42, M.steel, 0, 0.022, -0.04); // massive stamped upper
    addBox(g, 0.068, 0.068, 0.38, M.dark, 0, 0.024, -0.38); // vented shroud
    for (let v = 0; v < 5; v++) {
      addBox(g, 0.072, 0.022, 0.022, M.bore, 0, 0.026, -0.25 - v * 0.058);
    }
    addCyl(g, 0.02, 0.023, 0.56, 12, M.steel, 0, 0.026, -0.64, Math.PI / 2); // .50 fluted barrel
    addBox(g, 0.078, 0.046, 0.11, M.dark, 0, 0.026, -0.94); // iconic arrowhead brake
    addBox(g, 0.028, 0.018, 0.09, M.alloy, 0, 0.082, -0.18); // carry handle top bar
    addBox(g, 0.02, 0.028, 0.018, M.dark, 0, 0.066, -0.14);
    addBox(g, 0.02, 0.028, 0.018, M.dark, 0, 0.066, -0.22);
    addBox(g, 0.038, 0.145, 0.11, M.dark, 0, -0.082, -0.1, 0.12); // huge .50 mag
    addBox(g, 0.034, 0.1, 0.052, M.polymer, 0, -0.056, 0.08, 0.28);
    addRail(g, M, 0.07, -0.04, 0.26);
    models.barrett_50 = g;
    sockets.barrett_50 = { muzzleZ: -1.01, muzzleY: 0.026, optic: [0, 0.088, -0.02], muzzle: [0, 0.026, -0.99], underbarrel: [0, -0.02, -0.48], rail: [0.04, 0.024, -0.4], mag: [0, -0.11, -0.1], stock: [0, 0.01, 0.26] };
    poses.barrett_50 = { ...riflePose, leftPos: [-0.024, -0.058, -0.21], adsY: -0.084 };
  }

  // 3. SVD Dragunov 7.62x54R (skeletonized walnut thumbhole stock, long barrel, vented handguard)
  {
    const g = new THREE.Group();
    addBox(g, 0.048, 0.09, 0.024, M.dark, 0, -0.02, 0.34);
    addBox(g, 0.044, 0.026, 0.28, M.walnut, 0, 0.014, 0.2); // upper stock rail
    addBox(g, 0.044, 0.022, 0.26, M.walnut, 0, -0.054, 0.2); // lower stock rail
    addBox(g, 0.046, 0.064, 0.052, M.walnut, 0, -0.026, 0.08, 0.25); // thumbhole grip
    addBox(g, 0.048, 0.036, 0.14, M.leather, 0, 0.034, 0.21); // cheek pad
    addBox(g, 0.048, 0.064, 0.29, M.dark, 0, 0.016, -0.04);
    addBox(g, 0.044, 0.014, 0.22, M.steel, 0, 0.05, -0.03); // dust cover
    addBox(g, 0.05, 0.052, 0.3, M.walnut, 0, 0.014, -0.32); // slender vented handguard
    for (let v = 0; v < 4; v++) addBox(g, 0.053, 0.012, 0.018, M.bore, 0, 0.016, -0.22 - v * 0.062);
    addCyl(g, 0.011, 0.013, 0.56, 10, M.steel, 0, 0.024, -0.58, Math.PI / 2);
    addCyl(g, 0.014, 0.012, 0.08, 8, M.dark, 0, 0.024, -0.84, Math.PI / 2); // slotted flash hider
    addBox(g, 0.028, 0.11, 0.08, M.dark, 0, -0.064, -0.1, 0.2);
    addRail(g, M, 0.06, -0.05, 0.16);
    models.svd_dragunov = g;
    sockets.svd_dragunov = { muzzleZ: -0.89, muzzleY: 0.024, optic: [0, 0.072, -0.05], muzzle: [0, 0.024, -0.86], underbarrel: [0, -0.018, -0.36], rail: [0.032, 0.016, -0.34], mag: [0, -0.085, -0.1], stock: [0, 0.01, 0.22] };
    poses.svd_dragunov = { ...riflePose, adsY: -0.062 };
  }

  // 4. Mk14 EBR 7.62mm (modern aluminum chassis, quad rail, collapsible stock, box mag)
  {
    const g = new THREE.Group();
    addBox(g, 0.044, 0.088, 0.022, M.polymer, 0, -0.008, 0.34);
    addCyl(g, 0.008, 0.008, 0.22, 8, M.stainless, -0.016, 0.012, 0.22, Math.PI / 2);
    addCyl(g, 0.008, 0.008, 0.22, 8, M.stainless, 0.016, 0.012, 0.22, Math.PI / 2);
    addBox(g, 0.058, 0.062, 0.44, M.alloy, 0, 0.012, -0.14); // aluminum chassis
    addBox(g, 0.054, 0.056, 0.28, M.dark, 0, 0.02, -0.32); // handguard shroud
    addCyl(g, 0.012, 0.014, 0.34, 10, M.steel, 0, 0.024, -0.58, Math.PI / 2);
    addBox(g, 0.032, 0.135, 0.072, M.dark, 0, -0.078, -0.1);
    addBox(g, 0.03, 0.095, 0.046, M.polymer, 0, -0.055, 0.08, 0.26);
    addRail(g, M, 0.05, -0.22, 0.34);
    models.mk14_ebr = g;
    sockets.mk14_ebr = { muzzleZ: -0.76, muzzleY: 0.024, optic: [0, 0.066, -0.16], muzzle: [0, 0.024, -0.75], underbarrel: [0, -0.022, -0.32], rail: [0.034, 0.02, -0.34], mag: [0, -0.096, -0.1], stock: [0, 0.01, 0.22] };
    poses.mk14_ebr = { ...riflePose, adsY: -0.064 };
  }

  // 5. SCAR-H .308 Battle Rifle (distinctive FDE tan monolithic receiver + UGG boot stock)
  {
    const g = new THREE.Group();
    addBox(g, 0.052, 0.115, 0.24, M.fdeTan, 0, -0.01, 0.22); // iconic UGG boot stock
    addBox(g, 0.054, 0.118, 0.022, M.polymer, 0, -0.01, 0.345);
    addBox(g, 0.054, 0.068, 0.48, M.fdeTan, 0, 0.02, -0.14); // monolithic upper
    addBox(g, 0.05, 0.038, 0.26, M.fdeTan, 0, -0.024, -0.04); // lower
    addBox(g, 0.02, 0.012, 0.018, M.dark, 0.03, 0.024, -0.2); // side charging knob
    addCyl(g, 0.012, 0.014, 0.28, 10, M.steel, 0, 0.024, -0.5, Math.PI / 2);
    addBox(g, 0.032, 0.145, 0.072, M.fdeTan, 0, -0.088, -0.1, 0.1);
    addBox(g, 0.03, 0.095, 0.046, M.polymer, 0, -0.058, 0.075, 0.28);
    addRail(g, M, 0.058, -0.14, 0.46);
    models.scar_h = g;
    sockets.scar_h = { muzzleZ: -0.66, muzzleY: 0.024, optic: [0, 0.072, -0.04], muzzle: [0, 0.024, -0.64], underbarrel: [0, -0.018, -0.3], rail: [0.035, 0.02, -0.32], mag: [0, -0.1, -0.1], stock: [0, 0.008, 0.22] };
    poses.scar_h = { ...riflePose, adsY: -0.068 };
  }

  // 6. AUG A3 5.56mm Bullpup (olive futuristic bullpup, rear magazine, forward grip)
  {
    const g = new THREE.Group();
    addBox(g, 0.056, 0.108, 0.44, M.olive, 0, 0.0, 0.08); // sleek olive bullpup body
    addBox(g, 0.058, 0.112, 0.024, M.polymer, 0, 0.0, 0.305);
    addBox(g, 0.048, 0.042, 0.24, M.dark, 0, 0.048, -0.08); // high receiver spine
    addBox(g, 0.028, 0.155, 0.06, M.camo, 0, -0.092, 0.15, 0.18); // rear bullpup mag
    addBox(g, 0.032, 0.098, 0.046, M.olive, 0, -0.058, -0.06, 0.26); // grip
    addCyl(g, 0.014, 0.014, 0.095, 8, M.olive, 0, -0.058, -0.22, 0.28); // integrated forward grip
    addCyl(g, 0.011, 0.013, 0.32, 10, M.steel, 0, 0.036, -0.32, Math.PI / 2);
    addRail(g, M, 0.072, -0.08, 0.24);
    models.aug_a3 = g;
    sockets.aug_a3 = { muzzleZ: -0.5, muzzleY: 0.036, optic: [0, 0.086, -0.08], muzzle: [0, 0.036, -0.48], underbarrel: [0, -0.04, -0.22], rail: [0.034, 0.026, -0.22], mag: [0, -0.1, 0.15], stock: [0, 0.008, 0.22] };
    poses.aug_a3 = bullpupPose;
  }

  // 7. FAMAS F1 5.56mm Bullpup (iconic arched carry-handle shroud!)
  {
    const g = new THREE.Group();
    addBox(g, 0.054, 0.102, 0.42, M.polymer, 0, -0.004, 0.08);
    addBox(g, 0.056, 0.108, 0.024, M.dark, 0, -0.004, 0.295);
    addBox(g, 0.034, 0.018, 0.34, M.polymer, 0, 0.088, -0.03); // signature high carry handle
    addBox(g, 0.034, 0.046, 0.026, M.polymer, 0, 0.062, 0.13);
    addBox(g, 0.034, 0.046, 0.026, M.polymer, 0, 0.062, -0.19);
    addBox(g, 0.028, 0.145, 0.056, M.dark, 0, -0.09, 0.16); // straight rear mag
    addBox(g, 0.03, 0.092, 0.044, M.polymer, 0, -0.056, -0.05, 0.22);
    addCyl(g, 0.01, 0.012, 0.3, 10, M.steel, 0, 0.024, -0.32, Math.PI / 2);
    addRail(g, M, 0.101, -0.03, 0.24);
    models.famas_f1 = g;
    sockets.famas_f1 = { muzzleZ: -0.49, muzzleY: 0.024, optic: [0, 0.114, -0.03], muzzle: [0, 0.024, -0.47], underbarrel: [0, -0.032, -0.2], rail: [0.032, 0.02, -0.2], mag: [0, -0.095, 0.16], stock: [0, 0.008, 0.2] };
    poses.famas_f1 = { ...bullpupPose, adsY: -0.096 };
  }

  // 8. Galil ACE 7.62x39mm (modern railed steel/polymer AK evolution)
  {
    const g = new THREE.Group();
    addBox(g, 0.046, 0.088, 0.24, M.polymer, 0, -0.012, 0.22);
    addBox(g, 0.054, 0.072, 0.3, M.dark, 0, 0.016, -0.03);
    addBox(g, 0.056, 0.058, 0.24, M.polymer, 0, 0.016, -0.28);
    addBox(g, 0.024, 0.012, 0.018, M.alloy, -0.03, 0.032, -0.09); // left-side charging handle
    addCyl(g, 0.011, 0.013, 0.28, 10, M.steel, 0, 0.024, -0.48, Math.PI / 2);
    addCyl(g, 0.01, 0.01, 0.2, 8, M.dark, 0, 0.044, -0.34, Math.PI / 2); // gas tube
    addBox(g, 0.028, 0.175, 0.064, M.polymer, 0, -0.095, -0.1, 0.32); // curved AK mag
    addBox(g, 0.028, 0.095, 0.044, M.polymer, 0, -0.055, 0.07, 0.28);
    addRail(g, M, 0.058, -0.14, 0.42);
    models.galil_ace = g;
    sockets.galil_ace = { muzzleZ: -0.64, muzzleY: 0.024, optic: [0, 0.072, -0.04], muzzle: [0, 0.024, -0.62], underbarrel: [0, -0.02, -0.28], rail: [0.034, 0.02, -0.3], mag: [0, -0.11, -0.11], stock: [0, 0.004, 0.22] };
    poses.galil_ace = { ...riflePose, adsY: -0.064 };
  }

  // 9. SKS 7.62x39mm Surplus Carbine (honey-oak wood, sleek profile, bayonet lug)
  {
    const g = new THREE.Group();
    addBox(g, 0.048, 0.084, 0.4, M.hickory, 0, -0.022, 0.15);
    addBox(g, 0.048, 0.088, 0.02, M.dark, 0, -0.022, 0.355);
    addBox(g, 0.044, 0.046, 0.38, M.hickory, 0, -0.012, -0.24);
    addBox(g, 0.046, 0.048, 0.24, M.steel, 0, 0.02, -0.04);
    addBox(g, 0.018, 0.012, 0.052, M.stainless, 0.024, 0.022, -0.04); // silver bolt carrier
    addCyl(g, 0.011, 0.013, 0.54, 10, M.steel, 0, 0.024, -0.44, Math.PI / 2);
    addBox(g, 0.012, 0.016, 0.18, M.stainless, 0, -0.006, -0.52); // folded blade bayonet!
    addBox(g, 0.028, 0.048, 0.095, M.dark, 0, -0.036, -0.12); // internal hinged mag
    addTriggerGuard(g, M, -0.022, 0.02);
    addRail(g, M, 0.048, -0.04, 0.14);
    models.sks_classic = g;
    sockets.sks_classic = { muzzleZ: -0.73, muzzleY: 0.024, optic: [0, 0.064, -0.04], muzzle: [0, 0.024, -0.71], underbarrel: [0, -0.03, -0.28], rail: [0.03, 0.018, -0.32], mag: [0, -0.056, -0.12], stock: [0, 0.005, 0.2] };
    poses.sks_classic = { ...riflePose, adsY: -0.056 };
  }

  // 10. P90 5.7mm PDW (iconic futuristic thumbhole bullpup + top-mounted translucent mag!)
  {
    const g = new THREE.Group();
    addBox(g, 0.054, 0.118, 0.42, M.polymer, 0, -0.004, 0.02);
    addBox(g, 0.056, 0.122, 0.024, M.dark, 0, -0.004, 0.235);
    addBox(g, 0.042, 0.026, 0.26, M.amberGlow, 0, 0.064, 0.02); // glowing translucent 50rd mag!
    addBox(g, 0.046, 0.03, 0.26, M.dark, 0, 0.064, 0.02); // mag frame ribs
    addBox(g, 0.038, 0.042, 0.14, M.dark, 0, 0.072, -0.18); // optic bridge housing
    addCyl(g, 0.011, 0.012, 0.08, 8, M.steel, 0, 0.022, -0.22, Math.PI / 2);
    addRail(g, M, 0.095, -0.18, 0.12);
    models.p90_pdw = g;
    sockets.p90_pdw = { muzzleZ: -0.28, muzzleY: 0.022, optic: [0, 0.108, -0.18], muzzle: [0, 0.022, -0.26], underbarrel: [0, -0.048, -0.16], rail: [0.032, 0.038, -0.18], mag: [0, 0.072, 0.02], stock: [0, 0.01, 0.18] };
    poses.p90_pdw = { ...smgPose, adsY: -0.086 };
  }

  // 11. KRISS Vector .45 ACP (ultra-low angled recoil mitigation shroud)
  {
    const g = new THREE.Group();
    addBox(g, 0.042, 0.082, 0.22, M.fdeTan, 0, 0.0, 0.18);
    addBox(g, 0.052, 0.064, 0.3, M.fdeTan, 0, 0.028, -0.08);
    addBox(g, 0.05, 0.112, 0.088, M.fdeTan, 0, -0.048, -0.16, -0.22); // iconic dropped recoil block!
    addBox(g, 0.026, 0.155, 0.042, M.dark, 0, -0.12, -0.14, 0.28); // angled Glock mag
    addBox(g, 0.03, 0.095, 0.044, M.polymer, 0, -0.048, 0.04, 0.24);
    addCyl(g, 0.011, 0.012, 0.12, 8, M.steel, 0, 0.028, -0.28, Math.PI / 2);
    addRail(g, M, 0.064, -0.08, 0.28);
    models.vector_45 = g;
    sockets.vector_45 = { muzzleZ: -0.36, muzzleY: 0.028, optic: [0, 0.076, -0.06], muzzle: [0, 0.028, -0.34], underbarrel: [0, -0.05, -0.22], rail: [0.034, 0.026, -0.2], mag: [0, -0.135, -0.14], stock: [0, 0.008, 0.18] };
    poses.vector_45 = { ...smgPose, adsY: -0.066 };
  }

  // 12. UMP-45 Tactical SMG (chunky slate polymer upper, long straight .45 mag)
  {
    const g = new THREE.Group();
    addBox(g, 0.042, 0.078, 0.22, M.polymer, 0, -0.004, 0.2);
    addBox(g, 0.054, 0.074, 0.34, M.polymer, 0, 0.022, -0.08);
    for (let s = 0; s < 4; s++) addBox(g, 0.056, 0.012, 0.028, M.bore, 0, 0.02, -0.14 - s * 0.035);
    addBox(g, 0.028, 0.195, 0.044, M.dark, 0, -0.105, -0.14, 0.06); // straight .45 mag
    addBox(g, 0.03, 0.095, 0.044, M.polymer, 0, -0.056, 0.055, 0.28);
    addCyl(g, 0.013, 0.013, 0.12, 8, M.steel, 0, 0.022, -0.3, Math.PI / 2);
    addRail(g, M, 0.064, -0.08, 0.3);
    models.ump45_smg = g;
    sockets.ump45_smg = { muzzleZ: -0.38, muzzleY: 0.022, optic: [0, 0.076, -0.06], muzzle: [0, 0.022, -0.36], underbarrel: [0, -0.022, -0.22], rail: [0.034, 0.022, -0.22], mag: [0, -0.125, -0.14], stock: [0, 0.008, 0.2] };
    poses.ump45_smg = smgPose;
  }

  // 13. UZI 9mm Micro SMG (stamped steel brick, grip-fed mag, wire stock)
  {
    const g = new THREE.Group();
    addBox(g, 0.046, 0.068, 0.26, M.dark, 0, 0.018, -0.06);
    addBox(g, 0.032, 0.12, 0.056, M.polymer, 0, -0.066, -0.04, 0.08); // mag-in-grip!
    addBox(g, 0.026, 0.09, 0.04, M.steel, 0, -0.145, -0.035, 0.08); // protruding stick mag
    addCyl(g, 0.011, 0.012, 0.14, 8, M.steel, 0, 0.022, -0.24, Math.PI / 2);
    addBox(g, 0.016, 0.014, 0.18, M.alloy, 0, 0.026, 0.16); // folded wire stock bar
    addBox(g, 0.024, 0.048, 0.012, M.alloy, 0, 0.008, 0.25);
    addRail(g, M, 0.056, -0.06, 0.14);
    models.uzi_micro = g;
    sockets.uzi_micro = { muzzleZ: -0.33, muzzleY: 0.022, optic: [0, 0.068, -0.06], muzzle: [0, 0.022, -0.31], underbarrel: [0, -0.024, -0.15], rail: [0.03, 0.018, -0.14], mag: [0, -0.16, -0.03], stock: [0, 0.02, 0.18] };
    poses.uzi_micro = { ...smgPose, leftPos: [-0.022, -0.068, -0.09], adsY: -0.052 };
  }

  // 14. Saiga-12 Semi-Auto Shotgun (AK-pattern receiver + hefty 8rd 12ga box mag)
  {
    const g = new THREE.Group();
    addBox(g, 0.048, 0.088, 0.28, M.polymer, 0, -0.018, 0.2);
    addBox(g, 0.054, 0.072, 0.3, M.dark, 0, 0.016, -0.03);
    addBox(g, 0.056, 0.058, 0.24, M.polymer, 0, 0.012, -0.28);
    addCyl(g, 0.016, 0.018, 0.44, 10, M.steel, 0, 0.024, -0.5, Math.PI / 2);
    addCyl(g, 0.012, 0.012, 0.22, 8, M.dark, 0, 0.046, -0.36, Math.PI / 2);
    addBox(g, 0.04, 0.185, 0.082, M.polymer, 0, -0.105, -0.12, 0.2); // massive 12ga box mag
    addBox(g, 0.03, 0.095, 0.046, M.polymer, 0, -0.056, 0.07, 0.28);
    addRail(g, M, 0.062, -0.04, 0.22);
    models.saiga_12 = g;
    sockets.saiga_12 = { muzzleZ: -0.74, muzzleY: 0.024, optic: [0, 0.074, -0.04], muzzle: [0, 0.024, -0.72], underbarrel: [0, -0.022, -0.3], rail: [0.036, 0.02, -0.32], mag: [0, -0.12, -0.12], stock: [0, 0.005, 0.22] };
    poses.saiga_12 = shotgunPose;
  }

  // 15. Benelli M4 Tactical Semi-Auto 12ga (pistol grip, full-length mag tube, ghost-ring rail)
  {
    const g = new THREE.Group();
    addBox(g, 0.044, 0.092, 0.28, M.polymer, 0, -0.016, 0.19);
    addBox(g, 0.034, 0.1, 0.048, M.polymer, 0, -0.06, 0.04, 0.28);
    addBox(g, 0.056, 0.066, 0.26, M.dark, 0, 0.016, -0.05);
    addCyl(g, 0.016, 0.017, 0.54, 10, M.steel, 0, 0.034, -0.42, Math.PI / 2);
    addCyl(g, 0.014, 0.014, 0.5, 10, M.dark, 0, 0.004, -0.4, Math.PI / 2);
    addBox(g, 0.05, 0.044, 0.22, M.polymer, 0, 0.002, -0.3);
    addBox(g, 0.036, 0.05, 0.02, M.alloy, 0, 0.02, -0.56); // clamp
    addRail(g, M, 0.054, -0.05, 0.18);
    models.benelli_m4 = g;
    sockets.benelli_m4 = { muzzleZ: -0.71, muzzleY: 0.034, optic: [0, 0.068, -0.05], muzzle: [0, 0.034, -0.69], underbarrel: [0, -0.026, -0.34], rail: [0.034, 0.018, -0.5], mag: [0, -0.01, -0.44], stock: [0, 0.006, 0.22] };
    poses.benelli_m4 = shotgunPose;
  }

  // 16. KSG 12ga Twin-Tube Bullpup (boxy dual underbarrel tubes!)
  {
    const g = new THREE.Group();
    addBox(g, 0.064, 0.105, 0.44, M.polymer, 0, 0.0, 0.02);
    addBox(g, 0.066, 0.11, 0.026, M.dark, 0, 0.0, 0.245);
    addCyl(g, 0.015, 0.016, 0.42, 10, M.steel, 0, 0.038, -0.18, Math.PI / 2); // barrel
    addCyl(g, 0.013, 0.013, 0.4, 8, M.dark, -0.017, 0.004, -0.17, Math.PI / 2); // twin left tube!
    addCyl(g, 0.013, 0.013, 0.4, 8, M.dark, 0.017, 0.004, -0.17, Math.PI / 2); // twin right tube!
    addBox(g, 0.03, 0.095, 0.046, M.polymer, 0, -0.062, -0.03, 0.26);
    addBox(g, 0.058, 0.042, 0.14, M.dark, 0, -0.004, -0.22); // pump forend
    addRail(g, M, 0.062, -0.12, 0.34);
    models.ksg_12 = g;
    sockets.ksg_12 = { muzzleZ: -0.41, muzzleY: 0.038, optic: [0, 0.074, -0.1], muzzle: [0, 0.038, -0.39], underbarrel: [0, -0.032, -0.22], rail: [0.038, 0.02, -0.2], mag: [0, -0.02, 0.08], stock: [0, 0.01, 0.18] };
    poses.ksg_12 = { ...bullpupPose, adsY: -0.066 };
  }

  // 17. M1911 .45 ACP Service Pistol (blued slide + checkered walnut grip panels)
  {
    const g = new THREE.Group();
    addBox(g, 0.03, 0.116, 0.052, M.steel, 0, -0.055, -0.018, 0.22);
    addBox(g, 0.035, 0.084, 0.038, M.walnut, 0, -0.054, -0.018, 0.22); // walnut grip panels
    addBox(g, 0.032, 0.022, 0.21, M.steel, 0, 0.0, -0.1);
    addBox(g, 0.036, 0.038, 0.235, M.dark, 0, 0.022, -0.12);
    for (let s = 0; s < 5; s++) addBox(g, 0.038, 0.024, 0.004, M.alloy, 0, 0.022, -0.02 - s * 0.011);
    addCyl(g, 0.0095, 0.0095, 0.035, 8, M.stainless, 0, 0.026, -0.242, Math.PI / 2); // .45 bushing barrel
    addBox(g, 0.007, 0.012, 0.012, M.brass, 0, 0.044, -0.225);
    addBox(g, 0.012, 0.024, 0.018, M.dark, 0, 0.036, -0.005, 0.48); // beaver-tail hammer
    addTriggerGuard(g, M, -0.018, -0.068);
    models.pistol_1911 = g;
    sockets.pistol_1911 = { muzzleZ: -0.275, muzzleY: 0.026, optic: [0, 0.05, -0.08], muzzle: [0, 0.026, -0.258], rail: [0, -0.016, -0.16], mag: [0, -0.105, -0.03], stock: [0, -0.05, -0.018] };
    poses.pistol_1911 = pistolPose;
  }

  // 18. Desert Eagle .50 AE (chunky triangular chrome/stainless hand-cannon!)
  {
    const g = new THREE.Group();
    addBox(g, 0.042, 0.128, 0.064, M.polymer, 0, -0.058, -0.015, 0.24);
    addBox(g, 0.046, 0.03, 0.25, M.stainless, 0, 0.002, -0.12);
    addBox(g, 0.048, 0.056, 0.28, M.stainless, 0, 0.03, -0.14); // massive .50 shroud
    addCyl(g, 0.014, 0.014, 0.016, 8, M.bore, 0, 0.032, -0.282, Math.PI / 2); // huge .50 bore!
    addBox(g, 0.036, 0.01, 0.16, M.dark, 0, 0.06, -0.18); // top rib
    addBox(g, 0.014, 0.026, 0.02, M.dark, 0, 0.044, -0.002, 0.45);
    addTriggerGuard(g, M, -0.02, -0.075);
    models.deagle_50 = g;
    sockets.deagle_50 = { muzzleZ: -0.31, muzzleY: 0.032, optic: [0, 0.072, -0.16], muzzle: [0, 0.032, -0.29], rail: [0, -0.02, -0.19], mag: [0, -0.118, -0.03], stock: [0, -0.05, -0.015] };
    poses.deagle_50 = { ...pistolPose, adsY: -0.056 };
  }

  // 19. MAC-10 9mm Machine Pistol (boxy stamped slab + tall stick mag + wire stock)
  {
    const g = new THREE.Group();
    addBox(g, 0.048, 0.076, 0.22, M.dark, 0, 0.018, -0.06);
    addBox(g, 0.034, 0.11, 0.05, M.dark, 0, -0.06, -0.03, 0.04);
    addBox(g, 0.026, 0.125, 0.04, M.steel, 0, -0.16, -0.03, 0.04); // long 30rd stick mag
    addCyl(g, 0.013, 0.013, 0.075, 8, M.alloy, 0, 0.018, -0.2, Math.PI / 2); // threaded stub
    addBox(g, 0.018, 0.014, 0.024, M.alloy, 0, 0.064, -0.02); // top bolt knob
    models.mac10_9mm = g;
    sockets.mac10_9mm = { muzzleZ: -0.26, muzzleY: 0.018, optic: [0, 0.068, -0.08], muzzle: [0, 0.018, -0.24], rail: [0.032, 0.018, -0.12], mag: [0, -0.18, -0.03], stock: [0, 0.01, 0.06] };
    poses.mac10_9mm = { ...pistolPose, adsY: -0.052 };
  }

  // 20. Compound Tactical Crossbow (hunting-bow craft: machined CNC riser, split recurve limbs, dual cams, cables, stirrup, sculpted cheek stock, 3-vane broadhead bolt!)
  {
    const g = new THREE.Group();
    const vaneMat = new THREE.MeshStandardMaterial({ color: 0x3be07d, roughness: 0.52, metalness: 0.1 });
    const vaneRed = new THREE.MeshStandardMaterial({ color: 0xe64538, roughness: 0.52, metalness: 0.1 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xd0c6b0, roughness: 0.72, metalness: 0.15 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.9, metalness: 0.08 });
    const riserCamo = M.olive;

    // Buttplate & contoured ergonomic stock with cheek comb
    addBox(g, 0.044, 0.118, 0.022, gripMat, 0, -0.022, 0.345); // rubber recoil buttpad
    addBox(g, 0.038, 0.056, 0.17, M.polymer, 0, -0.002, 0.255); // upper cheek stock
    addBox(g, 0.036, 0.022, 0.125, gripMat, 0, 0.029, 0.235); // raised cheek comb
    addBox(g, 0.028, 0.026, 0.19, M.polymer, 0, -0.058, 0.24, -0.22); // skeletonized lower strut
    addBox(g, 0.024, 0.048, 0.018, M.steel, 0, -0.036, 0.195); // vertical stock brace
    // Sculpted receiver housing & trigger latch
    addBox(g, 0.046, 0.068, 0.20, M.dark, 0, 0.004, 0.055); // latch box
    addBox(g, 0.05, 0.024, 0.16, M.steel, 0, 0.02, 0.05); // steel latch cheeks
    addBox(g, 0.016, 0.03, 0.012, M.brass, 0, -0.018, 0.012); // brass safety selector
    addBox(g, 0.012, 0.024, 0.008, M.stainless, 0, -0.04, 0.055, 0.28); // curved trigger shoe
    addTriggerGuard(g, M, -0.042, 0.048);
    // Textured pistol grip with pommel cap
    addBox(g, 0.032, 0.112, 0.048, gripMat, 0, -0.072, 0.095, 0.28);
    addBox(g, 0.036, 0.014, 0.052, M.dark, 0, -0.124, 0.11, 0.28);
    // Machined flight rail & finger-guard wings
    addBox(g, 0.044, 0.038, 0.44, M.alloy, 0, 0.022, -0.16); // main aluminum flight deck
    addBox(g, 0.052, 0.012, 0.38, M.dark, 0, 0.002, -0.16); // recessed groove underside
    addBox(g, 0.066, 0.01, 0.28, gripMat, 0, 0.014, -0.18); // rubberized finger-guard flanges
    // Skeletonized handguard forend under rail
    addBox(g, 0.04, 0.032, 0.19, riserCamo, 0, -0.016, -0.18);
    addBox(g, 0.034, 0.016, 0.045, gripMat, 0, -0.034, -0.24); // angled handstop
    // Overhead scope bridge & picatinny rail
    addBox(g, 0.016, 0.028, 0.022, M.dark, 0, 0.046, 0.095);
    addBox(g, 0.016, 0.028, 0.022, M.dark, 0, 0.046, -0.055);
    addRail(g, M, 0.06, 0.01, 0.19);
    // Bolt retention spring clip
    addBox(g, 0.008, 0.004, 0.145, M.stainless, 0, 0.054, -0.095, -0.09);

    // CNC Front Riser Yoke with symmetric cutout struts
    addBox(g, 0.15, 0.032, 0.052, riserCamo, 0, 0.018, -0.375);
    addBox(g, 0.068, 0.018, 0.042, M.dark, -0.088, 0.018, -0.365, 0, -0.28);
    addBox(g, 0.068, 0.018, 0.042, M.dark, 0.088, 0.018, -0.365, 0, 0.28);
    addCyl(g, 0.011, 0.011, 0.04, 8, M.brass, -0.062, 0.018, -0.382, Math.PI / 2); // limb pocket bolt L
    addCyl(g, 0.011, 0.011, 0.04, 8, M.brass, 0.062, 0.018, -0.382, Math.PI / 2); // limb pocket bolt R

    // Steel foot stirrup projecting forward of riser
    addCyl(g, 0.006, 0.006, 0.095, 8, M.steel, -0.052, -0.006, -0.442, Math.PI / 2, 0.18);
    addCyl(g, 0.006, 0.006, 0.095, 8, M.steel, 0.052, -0.006, -0.442, Math.PI / 2, -0.18);
    addCyl(g, 0.007, 0.007, 0.135, 8, gripMat, 0, -0.006, -0.492, 0, 0, Math.PI / 2);

    // Split laminated recurve prod limbs (upper + lower pairs, swept gracefully)
    for (const side of [-1, 1] as const) {
      for (const yOff of [-0.014, 0.014]) {
        // Inner limb section
        addBox(g, 0.14, 0.011, 0.026, M.dark, side * 0.145, 0.02 + yOff, -0.34, 0, -side * 0.34);
        // Mid limb taper with olive accent wrap
        addBox(g, 0.13, 0.009, 0.022, riserCamo, side * 0.255, 0.02 + yOff, -0.292, 0, -side * 0.44);
        // Outer limb tip
        addBox(g, 0.072, 0.008, 0.018, M.dark, side * 0.335, 0.02 + yOff, -0.252, 0, -side * 0.52);
      }
      // Limb dampener rubber biscuit
      addCyl(g, 0.016, 0.016, 0.028, 10, gripMat, side * 0.21, 0.02, -0.315);
      // Machined brass compound cam wheel + axle bolt + hub cutout
      addCyl(g, 0.032, 0.032, 0.022, 14, M.dark, side * 0.358, 0.02, -0.236);
      addCyl(g, 0.025, 0.025, 0.024, 10, M.brass, side * 0.358, 0.02, -0.236);
      addCyl(g, 0.008, 0.008, 0.032, 8, M.stainless, side * 0.358, 0.02, -0.236);
    }

    // Drawn taut bowstring (V-geometry meeting the latch!) + dual buss cables
    const strLen = Math.hypot(0.355, 0.285);
    const strAng = Math.atan2(0.285, 0.355);
    addBox(g, strLen, 0.0045, 0.0045, cableMat, -0.178, 0.044, -0.092, 0, -strAng);
    addBox(g, strLen, 0.0045, 0.0045, cableMat, 0.178, 0.044, -0.092, 0, strAng);
    addBox(g, 0.695, 0.0032, 0.0032, cableMat, 0, 0.012, -0.235); // lower buss cable
    addBox(g, 0.695, 0.0032, 0.0032, cableMat, 0, 0.028, -0.228); // upper buss cable

    // Loaded carbon crossbow bolt with moon nock, 3 fletching vanes & razor 3-blade broadhead
    addCyl(g, 0.0052, 0.0052, 0.44, 8, M.dark, 0, 0.044, -0.225, Math.PI / 2);
    addCyl(g, 0.0062, 0.0062, 0.02, 8, M.brass, 0, 0.044, -0.438, Math.PI / 2); // ferrule insert
    addBox(g, 0.0022, 0.016, 0.056, vaneRed, 0, 0.053, -0.042); // top cock vane
    addBox(g, 0.014, 0.0022, 0.056, vaneMat, -0.009, 0.041, -0.042, 0, 0, 0.35);
    addBox(g, 0.014, 0.0022, 0.056, vaneMat, 0.009, 0.041, -0.042, 0, 0, -0.35);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.05, 3), M.stainless);
    tip.rotation.x = -Math.PI / 2;
    tip.position.set(0, 0.044, -0.466);
    g.add(tip);
    addBox(g, 0.026, 0.0022, 0.036, M.stainless, 0, 0.044, -0.45); // razor cross-blades

    models.crossbow_tac = g;
    sockets.crossbow_tac = {
      muzzleZ: -0.5,
      muzzleY: 0.044,
      optic: [0, 0.072, -0.01],
      underbarrel: [0, -0.026, -0.2],
      rail: [0.034, 0.018, -0.25],
      mag: [-0.044, -0.012, -0.14],
      stock: [0, 0.008, 0.235],
    };
    poses.crossbow_tac = { ...riflePose, adsY: -0.072 };
  }

  return { models, sockets, poses };
}

/**
 * Builds detailed multi-part 3D geometry for ALL 51 attachments
 * (31 existing upgraded with extra detail + all 20 new attachments).
 */
export function buildAttachmentMeshGroup(
  slot: 'optic' | 'muzzle' | 'underbarrel' | 'rail' | 'mag' | 'stock',
  id: string,
  M: WeaponMaterialBank,
): THREE.Group {
  const g = new THREE.Group();
  const addDot = (radius: number, mat: THREE.Material, x: number, y: number, z: number): void => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 6, 6), mat);
    m.position.set(x, y, z);
    g.add(m);
  };

  if (slot === 'optic') {
    if (id === 'opt_red_dot') {
      // Micro T2-style enclosed red dot: picatinny clamp riser, recessed cylindrical housing, knurled turrets, AR lens & glowing dot
      addBox(g, 0.028, 0.008, 0.044, M.dark, 0, -0.004, 0); // clamp base
      addBox(g, 0.022, 0.012, 0.036, M.steel, 0, 0.004, 0); // riser pillar
      addCyl(g, 0.0055, 0.0055, 0.012, 8, M.brass, -0.018, -0.002, 0.004, 0, 0, Math.PI / 2); // cross-bolt thumbscrew
      addCyl(g, 0.0175, 0.0175, 0.058, 16, M.dark, 0, 0.022, 0, Math.PI / 2); // main tube body
      // Hollow front & rear retaining bezel rings so glass reads clearly inside
      const rearRim = new THREE.Mesh(new THREE.TorusGeometry(0.0155, 0.003, 8, 18), M.steel);
      rearRim.position.set(0, 0.022, 0.029);
      const frontRim = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0032, 8, 18), M.steel);
      frontRim.position.set(0, 0.022, -0.029);
      g.add(rearRim, frontRim);
      // Capped elevation & windage turrets + brightness dial
      addCyl(g, 0.006, 0.006, 0.008, 10, M.alloy, 0, 0.041, -0.004);
      addCyl(g, 0.0058, 0.0058, 0.008, 10, M.alloy, 0.019, 0.022, -0.004, 0, 0, Math.PI / 2);
      addCyl(g, 0.007, 0.007, 0.009, 10, M.dark, -0.018, 0.028, 0.008, 0, 0, Math.PI / 2);
      // Front/rear AR-coated transparent lenses + glowing center dot
      addCyl(g, 0.0138, 0.0138, 0.002, 14, M.glass, 0, 0.022, -0.025, Math.PI / 2);
      addCyl(g, 0.0138, 0.0138, 0.002, 14, M.glass, 0, 0.022, 0.025, Math.PI / 2);
      addDot(0.002, M.redDot, 0, 0.022, 0.002);
    } else if (id === 'opt_reflex_rmr') {
      // Open micro RMR reflex: low beveled plate, arched titanium shroud framing open window, emitter ledge & crisp green dot
      addBox(g, 0.028, 0.007, 0.046, M.dark, 0, -0.003, 0); // mounting plate
      addCyl(g, 0.0028, 0.0028, 0.003, 6, M.alloy, -0.009, 0.001, 0.016); // left plate screw
      addCyl(g, 0.0028, 0.0028, 0.003, 6, M.alloy, 0.009, 0.001, 0.016); // right plate screw
      addBox(g, 0.014, 0.006, 0.014, M.polymer, 0, 0.003, 0.012); // rear diode emitter housing
      // Hollow arched protective hood frame (never blocks window!)
      addBox(g, 0.004, 0.022, 0.012, M.steel, -0.013, 0.012, -0.014); // left upright
      addBox(g, 0.004, 0.022, 0.012, M.steel, 0.013, 0.012, -0.014); // right upright
      addBox(g, 0.03, 0.004, 0.012, M.steel, 0, 0.024, -0.014); // top brow bar
      addBox(g, 0.022, 0.02, 0.002, M.glass, 0, 0.012, -0.014); // clear coated window
      addDot(0.0019, M.greenDot, 0, 0.012, -0.012);
    } else if (id === 'opt_canted_irons') {
      addBox(g, 0.018, 0.008, 0.038, M.dark, 0.022, -0.004, 0, 0, 0, -0.78);
      addBox(g, 0.004, 0.018, 0.008, M.steel, 0.024, 0.008, -0.008, 0, 0, -0.78);
      addBox(g, 0.004, 0.018, 0.008, M.steel, 0.036, 0.004, -0.008, 0, 0, -0.78);
      addBox(g, 0.004, 0.012, 0.004, M.greenDot, 0.03, 0.008, -0.008, 0, 0, -0.78);
    } else if (id === 'opt_holo') {
      // EXPS3-style holographic sight: hollow aluminum shroud, front battery compartment, side buttons, transparent window & holographic reticle ring
      addBox(g, 0.036, 0.01, 0.088, M.dark, 0, -0.002, 0); // QD picatinny base
      addBox(g, 0.032, 0.022, 0.034, M.fdeTan, 0, 0.012, -0.032); // forward transverse battery pod
      addCyl(g, 0.006, 0.006, 0.014, 10, M.brass, 0.022, 0.012, -0.032, 0, 0, Math.PI / 2); // battery cap
      // Hollow open sight hood (left/right/top walls framing open see-through aperture!)
      addBox(g, 0.005, 0.034, 0.048, M.dark, -0.02, 0.02, 0.008);
      addBox(g, 0.005, 0.034, 0.048, M.dark, 0.02, 0.02, 0.008);
      addBox(g, 0.044, 0.005, 0.048, M.dark, 0, 0.037, 0.008);
      addBox(g, 0.035, 0.004, 0.044, M.polymer, 0, 0.005, 0.008); // inner floor
      addCyl(g, 0.005, 0.005, 0.006, 8, M.alloy, 0.025, 0.016, 0.002, 0, 0, Math.PI / 2); // windage dial
      addCyl(g, 0.005, 0.005, 0.006, 8, M.alloy, 0.025, 0.027, 0.002, 0, 0, Math.PI / 2); // brightness dial
      addBox(g, 0.035, 0.028, 0.002, M.glass, 0, 0.021, 0.018); // rear holographic window
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0072, 0.0009, 6, 16), M.redDot);
      ring.position.set(0, 0.021, 0.019);
      g.add(ring);
      addDot(0.0014, M.redDot, 0, 0.021, 0.019);
    } else if (id === 'opt_prism_2x' || id === 'opt_scout_3x_long') {
      const isScout = id === 'opt_scout_3x_long';
      const oz = isScout ? -0.04 : 0;
      addBox(g, 0.028, 0.012, 0.078, M.dark, 0, -0.002, oz);
      addBox(g, 0.018, 0.014, 0.016, M.steel, 0, 0.006, oz - 0.024);
      addBox(g, 0.018, 0.014, 0.016, M.steel, 0, 0.006, oz + 0.024);
      addCyl(g, isScout ? 0.018 : 0.019, isScout ? 0.016 : 0.017, isScout ? 0.165 : 0.115, 14, isScout ? M.steel : M.alloy, 0, 0.022, oz, Math.PI / 2);
      const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.003, 8, 16), M.dark);
      rearRing.position.set(0, 0.022, oz + (isScout ? 0.082 : 0.056));
      const frontRing = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.003, 8, 16), M.brass);
      frontRing.position.set(0, 0.022, oz - (isScout ? 0.082 : 0.056));
      g.add(rearRing, frontRing);
      addCyl(g, 0.0065, 0.0065, 0.01, 10, M.alloy, 0, 0.042, oz);
      addCyl(g, 0.0065, 0.0065, 0.01, 10, M.alloy, 0.021, 0.022, oz, 0, 0, Math.PI / 2);
      addCyl(g, 0.0145, 0.0145, 0.002, 14, M.glass, 0, 0.022, oz + (isScout ? 0.078 : 0.052), Math.PI / 2);
      addCyl(g, 0.016, 0.016, 0.002, 14, M.glass, 0, 0.022, oz - (isScout ? 0.078 : 0.052), Math.PI / 2);
    } else if (id === 'opt_acog_4x') {
      // Forged ACOG 4x prism body with top fiber-optic light collector, sloped objective bell & dual mount bolts
      addBox(g, 0.028, 0.018, 0.095, M.dark, 0, 0.001, 0);
      addCyl(g, 0.005, 0.005, 0.014, 8, M.brass, -0.018, -0.002, -0.028, 0, 0, Math.PI / 2);
      addCyl(g, 0.005, 0.005, 0.014, 8, M.brass, -0.018, -0.002, 0.028, 0, 0, Math.PI / 2);
      addCyl(g, 0.0185, 0.0165, 0.145, 14, M.olive, 0, 0.024, -0.01, Math.PI / 2);
      addCyl(g, 0.023, 0.0185, 0.044, 14, M.dark, 0, 0.024, -0.088, Math.PI / 2);
      // Glowing fiber-optic rod + clamp rings
      addCyl(g, 0.0032, 0.0032, 0.072, 8, M.redDot, 0, 0.044, -0.02, Math.PI / 2);
      addBox(g, 0.012, 0.008, 0.01, M.dark, 0, 0.042, 0.012);
      addBox(g, 0.012, 0.008, 0.01, M.dark, 0, 0.042, -0.052);
      addCyl(g, 0.006, 0.006, 0.01, 8, M.alloy, 0.02, 0.024, -0.01, 0, 0, Math.PI / 2);
      addCyl(g, 0.015, 0.015, 0.002, 14, M.glass, 0, 0.024, 0.062, Math.PI / 2);
      addCyl(g, 0.0195, 0.0195, 0.002, 14, M.glass, 0, 0.024, -0.108, Math.PI / 2);
    } else if (id === 'opt_lpvo_6x') {
      // Precision 1-6x LPVO: cantilevered twin-ring mount, throw lever, knurled turrets & wide coated lenses
      addBox(g, 0.028, 0.01, 0.115, M.dark, 0, -0.002, -0.01);
      for (const rz of [-0.05, 0.03]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0175, 0.004, 8, 16), M.steel);
        ring.position.set(0, 0.024, rz);
        g.add(ring);
        addBox(g, 0.026, 0.012, 0.016, M.steel, 0, 0.008, rz);
      }
      addCyl(g, 0.0155, 0.0155, 0.25, 16, M.dark, 0, 0.024, -0.02, Math.PI / 2);
      addCyl(g, 0.022, 0.016, 0.052, 16, M.steel, 0, 0.024, 0.095, Math.PI / 2);
      addCyl(g, 0.0195, 0.016, 0.054, 16, M.steel, 0, 0.024, -0.135, Math.PI / 2);
      addBox(g, 0.006, 0.022, 0.008, M.brass, 0.018, 0.038, 0.072, 0, 0, -0.65); // magnification throw lever
      addCyl(g, 0.0085, 0.0085, 0.016, 12, M.brass, 0, 0.044, -0.01); // elevation turret
      addCyl(g, 0.008, 0.008, 0.014, 12, M.brass, 0.02, 0.024, -0.01, 0, 0, Math.PI / 2); // windage turret
      addCyl(g, 0.018, 0.018, 0.002, 14, M.glass, 0, 0.024, 0.118, Math.PI / 2);
      addCyl(g, 0.017, 0.017, 0.002, 14, M.glass, 0, 0.024, -0.158, Math.PI / 2);
    } else if (id === 'opt_sniper_8x' || id === 'opt_sniper_12x_mil') {
      const is12 = id === 'opt_sniper_12x_mil';
      const len = is12 ? 0.35 : 0.29;
      addCyl(g, 0.0165, 0.0165, len, 16, M.dark, 0, 0.026, -0.03, Math.PI / 2);
      addCyl(g, is12 ? 0.03 : 0.027, 0.0185, is12 ? 0.125 : 0.095, 16, M.dark, 0, 0.026, -0.19 - (is12 ? 0.04 : 0), Math.PI / 2);
      const bellRim = new THREE.Mesh(new THREE.TorusGeometry(is12 ? 0.029 : 0.026, 0.0032, 8, 18), M.alloy);
      bellRim.position.set(0, 0.026, -0.252 - (is12 ? 0.04 : 0));
      g.add(bellRim);
      addCyl(g, 0.021, 0.0175, 0.058, 16, M.steel, 0, 0.026, 0.115 + (is12 ? 0.03 : 0), Math.PI / 2);
      addCyl(g, 0.011, 0.011, 0.02, 14, M.alloy, 0, 0.048, -0.02); // elevation turret
      addCyl(g, 0.011, 0.011, 0.018, 14, M.alloy, 0.024, 0.026, -0.02, 0, 0, Math.PI / 2); // windage turret
      addCyl(g, 0.0095, 0.0095, 0.014, 12, M.alloy, -0.023, 0.026, -0.02, 0, 0, Math.PI / 2); // parallax drum
      addCyl(g, 0.018, 0.018, 0.002, 14, M.glass, 0, 0.026, 0.14 + (is12 ? 0.03 : 0), Math.PI / 2);
      addCyl(g, is12 ? 0.026 : 0.023, is12 ? 0.026 : 0.023, 0.002, 14, M.glass, 0, 0.026, -0.25 - (is12 ? 0.04 : 0), Math.PI / 2);
      for (const rz of [-0.085, 0.045]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0042, 8, 16), M.steel);
        ring.position.set(0, 0.026, rz);
        g.add(ring);
        addBox(g, 0.028, 0.016, 0.018, M.steel, 0, 0.006, rz);
      }
    } else if (id === 'opt_nv_ranger' || id === 'opt_thermal_flir' || id === 'opt_bm_holo_thermal') {
      const isThermal = id === 'opt_thermal_flir';
      const isBm = id === 'opt_bm_holo_thermal';
      addBox(g, 0.032, 0.012, 0.14, M.dark, 0, -0.002, -0.02);
      addBox(g, 0.056, isBm ? 0.048 : 0.052, isBm ? 0.125 : 0.185, isBm ? M.dark : isThermal ? M.polymer : M.olive, 0, 0.026, -0.015);
      addCyl(g, 0.027, 0.023, 0.072, 14, isBm ? M.alloy : M.dark, 0, 0.026, isBm ? -0.105 : -0.135, Math.PI / 2);
      addCyl(g, 0.022, 0.022, 0.004, 14, M.glass, 0, 0.026, isBm ? -0.142 : -0.172, Math.PI / 2);
      addCyl(g, 0.018, 0.02, 0.044, 14, M.dark, 0, 0.026, isBm ? 0.068 : 0.092, Math.PI / 2);
      addCyl(g, 0.013, 0.013, 0.003, 12, (isThermal || isBm) ? M.amberGlow : M.greenDot, 0, 0.026, isBm ? 0.09 : 0.114, Math.PI / 2);
      addBox(g, 0.018, 0.012, 0.03, isBm ? M.brass : M.alloy, 0.028, 0.044, -0.008);
      addDot(0.0025, isThermal ? M.amberGlow : M.greenDot, 0.028, 0.052, 0.006);
      if (isBm) {
        // Flip-up holo thermal lens guard & side battery drum
        addBox(g, 0.046, 0.006, 0.052, M.brass, 0, 0.052, -0.01);
        addCyl(g, 0.009, 0.009, 0.028, 10, M.steel, -0.034, 0.024, -0.02, 0, 0, Math.PI / 2);
      }
    } else if (id === 'opt_reflex_green') {
      addBox(g, 0.028, 0.008, 0.048, M.dark, 0, -0.003, 0);
      addBox(g, 0.016, 0.007, 0.016, M.polymer, 0, 0.004, 0.014);
      addBox(g, 0.004, 0.024, 0.012, M.alloy, -0.014, 0.014, -0.013);
      addBox(g, 0.004, 0.024, 0.012, M.alloy, 0.014, 0.014, -0.013);
      addBox(g, 0.032, 0.004, 0.012, M.alloy, 0, 0.026, -0.013);
      addBox(g, 0.024, 0.022, 0.002, M.glass, 0, 0.014, -0.013);
      addDot(0.0022, M.greenDot, 0, 0.014, -0.011);
    } else if (id === 'opt_hunting_scope_6x') {
      addBox(g, 0.026, 0.01, 0.11, M.dark, 0, -0.002, -0.01);
      for (const rz of [-0.048, 0.032]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0038, 8, 16), M.steel);
        ring.position.set(0, 0.024, rz);
        g.add(ring);
        addBox(g, 0.024, 0.012, 0.016, M.steel, 0, 0.007, rz);
      }
      addCyl(g, 0.015, 0.015, 0.24, 14, M.dark, 0, 0.024, -0.02, Math.PI / 2);
      addCyl(g, 0.022, 0.0155, 0.06, 14, M.dark, 0, 0.024, -0.15, Math.PI / 2);
      addCyl(g, 0.018, 0.0155, 0.046, 14, M.dark, 0, 0.024, 0.105, Math.PI / 2);
      const bRing = new THREE.Mesh(new THREE.TorusGeometry(0.0225, 0.0022, 6, 16), M.brass);
      bRing.position.set(0, 0.024, -0.178);
      g.add(bRing);
      addCyl(g, 0.0075, 0.0075, 0.014, 10, M.brass, 0, 0.042, -0.012);
      addCyl(g, 0.0075, 0.0075, 0.012, 10, M.brass, 0.019, 0.024, -0.012, 0, 0, Math.PI / 2);
      addCyl(g, 0.019, 0.019, 0.002, 12, M.glass, 0, 0.024, -0.176, Math.PI / 2);
      addCyl(g, 0.015, 0.015, 0.002, 12, M.glass, 0, 0.024, 0.126, Math.PI / 2);
    }
  } else if (slot === 'muzzle') {
    if (id === 'muz_oil_can_supp') {
      addCyl(g, 0.03, 0.03, 0.155, 16, M.orangeOil, 0, 0, -0.078, Math.PI / 2);
      addCyl(g, 0.015, 0.015, 0.024, 10, M.brass, 0, 0, -0.006, Math.PI / 2);
      addCyl(g, 0.011, 0.011, 0.004, 10, M.bore, 0, 0, -0.157, Math.PI / 2);
      for (const rz of [-0.035, -0.078, -0.122]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0306, 0.0018, 6, 16), M.dark);
        ring.position.set(0, 0, rz);
        g.add(ring);
      }
    } else if (id === 'muz_machined_supp' || id === 'muz_pbs1_supp' || id === 'muz_monolithic_supp' || id === 'muz_bm_titanium_can') {
      const isMono = id === 'muz_monolithic_supp';
      const isPbs = id === 'muz_pbs1_supp';
      const isTi = id === 'muz_bm_titanium_can';
      const rad = isPbs ? 0.026 : isTi ? 0.021 : isMono ? 0.022 : 0.02;
      const len = isMono ? 0.28 : isTi ? 0.24 : isPbs ? 0.21 : 0.22;
      addCyl(g, rad, rad, len, 16, isTi ? M.stainless : isPbs ? M.olive : M.dark, 0, 0, -len * 0.5, Math.PI / 2);
      addCyl(g, 0.009, 0.009, 0.005, 10, M.bore, 0, 0, -len - 0.001, Math.PI / 2);
      for (let b = 0; b < (isMono ? 5 : isTi ? 4 : 3); b++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad + 0.0006, 0.0019, 6, 16), isTi ? M.brass : M.alloy);
        ring.position.set(0, 0, -0.035 - b * 0.05);
        g.add(ring);
      }
    } else if (id === 'muz_comp' || id === 'muz_comp_heavy' || id === 'muz_linear_comp') {
      const isHeavy = id === 'muz_comp_heavy';
      const isLin = id === 'muz_linear_comp';
      if (isLin) {
        addCyl(g, 0.018, 0.018, 0.072, 12, M.dark, 0, 0, -0.036, Math.PI / 2);
        addCyl(g, 0.012, 0.012, 0.006, 10, M.bore, 0, 0, -0.073, Math.PI / 2);
      } else {
        addBox(g, isHeavy ? 0.032 : 0.024, isHeavy ? 0.028 : 0.024, isHeavy ? 0.078 : 0.058, M.steel, 0, 0, isHeavy ? -0.039 : -0.029);
        addBox(g, isHeavy ? 0.036 : 0.028, 0.01, 0.012, M.bore, 0, 0, -0.035);
      }
    } else if (id === 'muz_brake') {
      addBox(g, 0.038, 0.028, 0.074, M.alloy, 0, 0, -0.037);
      addBox(g, 0.042, 0.016, 0.013, M.bore, 0, 0, -0.022);
      addBox(g, 0.042, 0.016, 0.013, M.bore, 0, 0, -0.052);
    } else if (id === 'muz_breach_spike') {
      addCyl(g, 0.019, 0.016, 0.068, 10, M.dark, 0, 0, -0.034, Math.PI / 2);
      for (let t = 0; t < 4; t++) {
        const a = (t / 4) * Math.PI * 2;
        addBox(g, 0.006, 0.006, 0.02, M.stainless, Math.cos(a) * 0.016, Math.sin(a) * 0.016, -0.072);
      }
    } else if (id === 'muz_flash_hider') {
      addCyl(g, 0.015, 0.013, 0.062, 8, M.dark, 0, 0, -0.031, Math.PI / 2);
      addCyl(g, 0.01, 0.01, 0.006, 8, M.bore, 0, 0, -0.063, Math.PI / 2);
    } else if (id === 'muz_choke') {
      addCyl(g, 0.017, 0.018, 0.068, 12, M.brass, 0, 0, -0.034, Math.PI / 2);
      addCyl(g, 0.011, 0.011, 0.005, 10, M.bore, 0, 0, -0.069, Math.PI / 2);
    } else if (id === 'muz_duckbill_choke') {
      addBox(g, 0.054, 0.02, 0.072, M.steel, 0, 0, -0.036);
      addBox(g, 0.046, 0.012, 0.006, M.bore, 0, 0, -0.073);
    }
  } else if (slot === 'underbarrel') {
    if (id === 'und_angled_grip' || id === 'und_bm_carbon_grip') {
      const isCarbon = id === 'und_bm_carbon_grip';
      addBox(g, 0.024, 0.009, 0.092, isCarbon ? M.alloy : M.steel, 0, 0.002, 0);
      addBox(g, 0.026, 0.036, 0.096, isCarbon ? M.dark : M.polymer, 0, -0.017, 0, 0.28);
      if (isCarbon) {
        for (let r = -1; r <= 1; r++) {
          addBox(g, 0.029, 0.006, 0.012, M.brass, 0, -0.016, r * 0.026, 0.28);
        }
      }
    } else if (id === 'und_handstop_rail') {
      addBox(g, 0.024, 0.012, 0.074, M.alloy, 0, -0.004, 0);
      addBox(g, 0.022, 0.028, 0.016, M.dark, 0, -0.018, -0.026, -0.35);
    } else if (id === 'und_stubby_grip') {
      addBox(g, 0.024, 0.01, 0.038, M.steel, 0, 0, 0);
      addCyl(g, 0.015, 0.017, 0.056, 10, M.polymer, 0, -0.029, 0);
    } else if (id === 'und_vertical_grip' || id === 'und_laser_grip') {
      addBox(g, 0.026, 0.01, 0.04, M.steel, 0, 0, 0);
      addCyl(g, 0.015, 0.0165, 0.092, 10, M.polymer, 0, -0.046, 0);
      if (id === 'und_laser_grip') {
        addBox(g, 0.026, 0.022, 0.048, M.olive, 0, -0.016, -0.032);
        addCyl(g, 0.008, 0.008, 0.008, 8, M.amberGlow, 0, -0.016, -0.058, Math.PI / 2);
      }
    } else if (id === 'und_bipod' || id === 'und_heavy_monopod') {
      const isMono = id === 'und_heavy_monopod';
      addBox(g, 0.034, 0.018, 0.042, M.steel, 0, -0.006, 0);
      if (isMono) {
        addCyl(g, 0.008, 0.007, 0.16, 8, M.dark, 0, -0.08, 0);
        addBox(g, 0.022, 0.01, 0.022, M.alloy, 0, -0.16, 0);
      } else {
        addCyl(g, 0.006, 0.005, 0.19, 8, M.dark, -0.022, -0.02, -0.08, Math.PI / 2.2, 0, 0.2);
        addCyl(g, 0.006, 0.005, 0.19, 8, M.dark, 0.022, -0.02, -0.08, Math.PI / 2.2, 0, -0.2);
      }
    } else if (id === 'und_sling') {
      addBox(g, 0.012, 0.008, 0.34, M.olive, -0.032, -0.012, 0.18);
    } else if (id === 'und_bow_stab') {
      addCyl(g, 0.009, 0.009, 0.24, 10, M.dark, 0, 0, -0.12, Math.PI / 2);
      addCyl(g, 0.014, 0.014, 0.026, 10, M.olive, 0, 0, -0.22, Math.PI / 2);
      addCyl(g, 0.018, 0.018, 0.028, 12, M.brass, 0, 0, -0.248, Math.PI / 2);
    }
  } else if (slot === 'rail') {
    if (id === 'rail_flashlight' || id === 'rail_strobe_light') {
      const isStrobe = id === 'rail_strobe_light';
      addCyl(g, 0.012, 0.012, 0.095, 10, M.dark, 0.008, 0, 0, Math.PI / 2);
      addCyl(g, isStrobe ? 0.019 : 0.015, 0.013, 0.028, 10, M.alloy, 0.008, 0, -0.052, Math.PI / 2);
      addCyl(g, 0.012, 0.012, 0.004, 10, M.amberGlow, 0.008, 0, -0.067, Math.PI / 2);
    } else if (id === 'rail_laser_red' || id === 'rail_laser_green') {
      addBox(g, 0.024, 0.022, 0.072, M.dark, 0.006, 0, 0);
      addCyl(g, 0.0055, 0.0055, 0.008, 8, M.alloy, 0.008, 0, -0.036, Math.PI / 2);
      addDot(0.004, id === 'rail_laser_green' ? M.greenDot : M.redDot, 0.008, 0, -0.041);
    } else if (id === 'rail_thermal_peq' || id === 'rail_ir_illuminator') {
      addBox(g, 0.032, 0.026, 0.088, id === 'rail_ir_illuminator' ? M.olive : M.fdeTan, 0.01, 0.004, 0);
      addDot(0.0045, M.greenDot, 0.014, 0.008, -0.045);
      addDot(0.0045, M.amberGlow, 0.014, -0.004, -0.045);
    } else if (id === 'rail_rangefinder' || id === 'rail_ballistic_calc') {
      const isCalc = id === 'rail_ballistic_calc';
      addBox(g, 0.034, 0.034, 0.08, isCalc ? M.dark : M.olive, 0.012, 0.006, 0);
      addCyl(g, 0.009, 0.009, 0.01, 10, M.glass, 0.012, 0.006, -0.041, Math.PI / 2);
      if (isCalc) addBox(g, 0.004, 0.016, 0.028, M.cyanOled, 0.03, 0.008, 0.004);
    }
  } else if (slot === 'mag') {
    if (id === 'mag_extended' || id === 'mag_skeleton_light') {
      addBox(g, 0.03, 0.095, 0.052, id === 'mag_skeleton_light' ? M.alloy : M.steel, 0, -0.04, 0, 0.14);
      addBox(g, 0.034, 0.012, 0.058, M.dark, 0, -0.088, -0.007, 0.14); // floorplate
      if (id === 'mag_skeleton_light') addBox(g, 0.032, 0.048, 0.026, M.cyanOled, 0, -0.035, 0, 0.14);
    } else if (id === 'mag_quickdraw' || id === 'mag_speedloader_strip') {
      addBox(g, 0.034, 0.028, 0.068, M.brass, 0, -0.05, 0, 0.14);
      addBox(g, 0.012, 0.032, 0.012, M.brass, 0, -0.07, 0.01);
    } else if (id === 'mag_coupled_dual') {
      addBox(g, 0.03, 0.13, 0.056, M.steel, 0.032, -0.035, 0, 0.14);
      addBox(g, 0.072, 0.026, 0.062, M.fdeTan, 0.016, -0.025, 0, 0.14); // tape band
    } else if (id === 'mag_casket_60') {
      addBox(g, 0.066, 0.145, 0.074, M.dark, 0, -0.048, 0, 0.12);
      addBox(g, 0.07, 0.018, 0.078, M.brass, 0, -0.105, 0, 0.12);
    } else if (id === 'mag_drum' || id === 'mag_bm_quad_drum') {
      const isQuad = id === 'mag_bm_quad_drum';
      if (isQuad) {
        addCyl(g, 0.052, 0.052, 0.064, 14, M.dark, -0.044, -0.038, 0, Math.PI / 2);
        addCyl(g, 0.052, 0.052, 0.064, 14, M.dark, 0.044, -0.038, 0, Math.PI / 2);
        addBox(g, 0.046, 0.068, 0.058, M.steel, 0, -0.018, 0);
        addBox(g, 0.024, 0.022, 0.066, M.brass, 0, -0.036, 0);
      } else {
        addCyl(g, 0.064, 0.064, 0.06, 16, M.dark, 0, -0.035, 0, Math.PI / 2);
        addCyl(g, 0.05, 0.05, 0.066, 12, M.steel, 0, -0.035, 0, Math.PI / 2);
      }
    } else if (id === 'mag_saddle_quiver' || id === 'mag_xbow_quiver') {
      const isXbow = id === 'mag_xbow_quiver';
      const qMat = isXbow ? M.dark : M.leather;
      const count = isXbow ? 4 : 3;
      // Broadhead hood + mounting arm + gripper clip
      addBox(g, 0.022, 0.014, 0.075, M.steel, -0.01, 0.01, 0);
      addBox(g, 0.038, 0.048, isXbow ? 0.088 : 0.072, qMat, -0.026, isXbow ? 0.02 : 0.095, -0.085);
      addBox(g, 0.034, 0.024, 0.058, M.dark, -0.026, -0.04, 0.02);
      for (let a = 0; a < count; a++) {
        const off = (a - (count - 1) * 0.5) * 0.015;
        if (isXbow) {
          addCyl(g, 0.0038, 0.0038, 0.28, 8, M.alloy, -0.028 + off * 0.25, off, -0.02, Math.PI / 2);
          addBox(g, 0.008, 0.002, 0.032, M.olive, -0.028 + off * 0.25, off + 0.004, 0.1);
        } else {
          addCyl(g, 0.0038, 0.0038, 0.34, 8, M.brass, -0.026, 0.04, off);
        }
      }
    }
  } else if (slot === 'stock') {
    if (id === 'stk_cheek_riser' || id === 'stk_heavy_cheeks') {
      addBox(g, 0.058, 0.036, 0.14, id === 'stk_heavy_cheeks' ? M.polymer : M.leather, 0, 0.02, 0);
      if (id === 'stk_heavy_cheeks') {
        addCyl(g, 0.009, 0.009, 0.022, 10, M.brass, 0.03, 0.01, 0.02, 0, 0, Math.PI / 2);
        addCyl(g, 0.009, 0.009, 0.022, 10, M.brass, 0.03, 0.01, -0.03, 0, 0, Math.PI / 2);
      }
    } else if (id === 'stk_precision_chassis') {
      addBox(g, 0.062, 0.078, 0.18, M.dark, 0, -0.005, 0.01);
      addBox(g, 0.056, 0.028, 0.13, M.alloy, 0, 0.044, -0.01);
      addCyl(g, 0.006, 0.006, 0.042, 8, M.stainless, -0.018, 0.022, -0.01);
      addCyl(g, 0.006, 0.006, 0.042, 8, M.stainless, 0.018, 0.022, -0.01);
    } else if (id === 'stk_folding' || id === 'stk_wire_collapse') {
      const r = id === 'stk_wire_collapse' ? 0.005 : 0.007;
      addCyl(g, r, r, 0.21, 8, M.alloy, -0.018, 0.02, 0, Math.PI / 2);
      addCyl(g, r, r, 0.21, 8, M.alloy, -0.018, -0.03, 0, Math.PI / 2);
      addBox(g, 0.022, 0.072, 0.014, M.dark, -0.018, -0.005, 0.105);
    } else if (id === 'stk_camo_wrap' || id === 'stk_ghillie_wrap' || id === 'stk_paracord_wrap') {
      const mat = id === 'stk_ghillie_wrap' ? M.olive : id === 'stk_paracord_wrap' ? M.olive : M.camo;
      addBox(g, 0.058, 0.072, 0.17, mat, 0, -0.008, 0);
      if (id === 'stk_ghillie_wrap') {
        addBox(g, 0.06, 0.048, 0.1, M.camo, 0, 0.012, -0.14);
      }
    }
  }

  applyWeaponTreeUVs(g, null, 0.12);
  return g;
}
