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
import { computeAlignedAdsY, IRON_SIGHT_SPECS, IronSightSpec } from '../sim/gunplayMetrics';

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
  carbon?: THREE.MeshStandardMaterial;
  rubber?: THREE.MeshStandardMaterial;
  pipLens?: THREE.ShaderMaterial;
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
    if (obj.userData?.skipAutoUV) return;
    if (seen.has(obj.geometry)) return;
    if (obj.geometry instanceof THREE.BoxGeometry) {
      seen.add(obj.geometry);
      applyPhysicalBoxUVs(obj.geometry, metersPerTile);
    } else if (obj.geometry instanceof THREE.CylinderGeometry) {
      seen.add(obj.geometry);
      applyPhysicalCylUVs(obj.geometry, metersPerTile);
    } else if (obj.geometry instanceof THREE.TorusGeometry) {
      seen.add(obj.geometry);
      const p = obj.geometry.parameters;
      const uScale = Math.max(0.25, (Math.PI * 2 * p.radius) / metersPerTile);
      const vScale = Math.max(0.25, (Math.PI * 2 * p.tube) / metersPerTile);
      const uv = obj.geometry.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
      }
      uv.needsUpdate = true;
    } else if (obj.geometry instanceof THREE.ConeGeometry) {
      seen.add(obj.geometry);
      const p = obj.geometry.parameters;
      const uScale = Math.max(0.25, (Math.PI * 2 * p.radius) / metersPerTile);
      const vScale = Math.max(0.25, p.height / metersPerTile);
      const uv = obj.geometry.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
      }
      uv.needsUpdate = true;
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
 * Adds a crisp open fiber-optic / tritium glowing dot without Z-fighting.
 */
function addSightDot(g: THREE.Group, hex: number, x: number, y: number, z: number, r = 0.0017): void {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(r, 6, 6),
    new THREE.MeshBasicMaterial({ color: hex }),
  );
  m.position.set(x, y, z);
  g.add(m);
}

/**
 * Adds a truly OPEN, non-blocking matched front + rear ironsight pair aligned strictly at `spec.sightlineY`.
 * Every firearm uses this so front tip center === rear notch/aperture center === -adsY.
 */
export function addOpenIronSights(
  g: THREE.Group,
  spec: IronSightSpec,
  M: WeaponMaterialBank,
  baseYOffset = 0.018,
): void {
  const sy = spec.sightlineY;
  const rZ = spec.rearZ;
  const fZ = spec.frontZ;
  const stemTop = sy - 0.007;
  const postH = Math.max(0.012, Math.min(0.044, baseYOffset));
  const stemH = Math.max(0.008, postH - 0.006);

  // Rear sight — always genuinely hollow/notched so center sightline (0, sy) is wide open!
  if (spec.style === 'ghost_ring' || spec.style === 'peep_post') {
    const r = spec.style === 'ghost_ring' ? 0.0092 : 0.0072;
    const baseY = sy - r - 0.004;
    addBox(g, 0.022, Math.max(0.006, r + 0.006), 0.016, M.dark, 0, baseY - 0.002, rZ);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0022, 6, 14), M.dark);
    ring.position.set(0, sy, rZ);
    g.add(ring);
    // Protective wings flanking aperture
    addBox(g, 0.0032, 0.018, 0.012, M.steel, -(r + 0.0042), sy - 0.001, rZ);
    addBox(g, 0.0032, 0.018, 0.012, M.steel, r + 0.0042, sy - 0.001, rZ);
    if (spec.rearDotHex) {
      addSightDot(g, spec.rearDotHex, -(r + 0.004), sy + 0.001, rZ + 0.007, 0.0013);
      addSightDot(g, spec.rearDotHex, r + 0.004, sy + 0.001, rZ + 0.007, 0.0013);
    }
  } else if (spec.style === 'bead_rib') {
    // Low rear sighting channel with twin outer bead guide ticks (keeps sightline crystal clear)
    addBox(g, 0.016, 0.004, 0.018, M.dark, 0, sy - 0.0055, rZ);
    addBox(g, 0.004, 0.006, 0.016, M.steel, -0.007, sy - 0.002, rZ);
    addBox(g, 0.004, 0.006, 0.016, M.steel, 0.007, sy - 0.002, rZ);
  } else if (spec.style === 'tangent_leaf') {
    // Elevated AK/SKS-style tangent leaf with true open U-notch
    addBox(g, 0.02, 0.012, 0.036, M.dark, 0, sy - 0.012, rZ - 0.01);
    addBox(g, 0.006, 0.01, 0.008, M.steel, -0.0068, sy - 0.001, rZ);
    addBox(g, 0.006, 0.01, 0.008, M.steel, 0.0068, sy - 0.001, rZ);
    addBox(g, 0.0196, 0.004, 0.008, M.dark, 0, sy - 0.006, rZ);
    addBox(g, 0.014, 0.004, 0.006, M.alloy, 0, sy - 0.009, rZ - 0.012); // slide ramp adjuster
  } else {
    // Classic twin-ear open U-notch rear sight
    addBox(g, 0.024, 0.005, 0.014, M.dark, 0, sy - 0.0055, rZ);
    addBox(g, 0.0072, 0.011, 0.011, M.dark, -0.0076, sy - 0.0005, rZ);
    addBox(g, 0.0072, 0.011, 0.011, M.dark, 0.0076, sy - 0.0005, rZ);
    if (spec.rearDotHex) {
      addSightDot(g, spec.rearDotHex, -0.0078, sy, rZ + 0.0062, 0.0014);
      addSightDot(g, spec.rearDotHex, 0.0078, sy, rZ + 0.0062, 0.0014);
    }
  }

  // Front sight — exact tip sits at `y = sy` so aligning post/bead into rear notch hits (0, 0) dead-center!
  if (spec.style === 'bead_rib') {
    addBox(g, 0.01, 0.006, 0.016, M.dark, 0, sy - 0.006, fZ);
    addSightDot(g, spec.frontDotHex ?? 0xf0c14b, 0, sy, fZ, 0.003);
  } else {
    // Base pedestal sitting cleanly below the sightline
    addBox(g, 0.014, stemH, 0.018, M.dark, 0, sy - 0.008 - stemH * 0.5, fZ);
    // Crisp narrow front blade whose very top is strictly at `y = sy`
    addBox(g, 0.0034, 0.011, 0.009, M.steel, 0, sy - 0.0055, fZ);
    if (spec.frontDotHex) {
      addSightDot(g, spec.frontDotHex, 0, sy - 0.0005, fZ + 0.0046, 0.0016);
    }
    if (spec.hoodedFront) {
      // Protective side ears / curved HK-style open hood framing the blade cleanly
      addBox(g, 0.0028, 0.018, 0.012, M.dark, -0.0088, sy - 0.001, fZ);
      addBox(g, 0.0028, 0.018, 0.012, M.dark, 0.0088, sy - 0.001, fZ);
      if (spec.style === 'ghost_ring' || spec.style === 'tangent_leaf') {
        const hood = new THREE.Mesh(new THREE.TorusGeometry(0.0096, 0.002, 6, 12, Math.PI), M.dark);
        hood.position.set(0, sy - 0.001, fZ);
        g.add(hood);
      }
    }
    // Keep lint happy about stemTop helper coordinate
    void stemTop;
  }
}

/**
 * Adds a crisp circular PiP lens facing +Z (toward the shooter's eye) without Z-fighting.
 * Falls back cleanly to standard tinted glass if `M.pipLens` is not supplied.
 */
function addPipOcularLens(
  g: THREE.Group,
  M: WeaponMaterialBank,
  radius: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mat: THREE.Material = M.pipLens ?? M.glass;
  const geo = new THREE.CircleGeometry(radius, 28);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, y, z);
  mesh.userData.isPipLens = true;
  mesh.userData.skipAutoUV = true;
  mesh.renderOrder = 40;
  g.add(mesh);
  return mesh;
}

/**
 * Adds a collimated sight rear window plane facing +Z so 1P viewmodels can project
 * a parallax-compensated crisp dot/holo/chevron reticle directly inside the glass.
 */
function addCollimatedLens(
  g: THREE.Group,
  M: WeaponMaterialBank,
  reticleKind: 'red_dot' | 'holo' | 'reflex_green' | 'rmr_green' | 'dot_amber' | 'holo_cyan' | 'reflex_tpost' | 'holo_delta' | 'scrap_red_dot',
  width: number,
  height: number,
  y: number,
  z: number,
  isCircle = false,
): THREE.Mesh {
  const geo = isCircle
    ? new THREE.CircleGeometry(width * 0.5, 24)
    : new THREE.PlaneGeometry(width, height);
  const mesh = new THREE.Mesh(geo, M.glass);
  mesh.position.set(0, y, z);
  mesh.userData.isCollimatedGlass = true;
  mesh.userData.reticleKind = reticleKind;
  mesh.userData.skipAutoUV = true;
  mesh.renderOrder = 40;
  g.add(mesh);
  return mesh;
}

/**
 * Adds extra mechanical detail (trigger guards, barrel bands, ejection ports,
 * charging handles, sling swivels, heat-shield screws, grip panels) to the 14 base weapons.
 */
export function upgradeOriginalFirearmsDetail(
  models: Record<string, THREE.Group>,
  M: WeaponMaterialBank,
): void {
  const rubber = M.rubber ?? M.polymer;
  const carbon = M.carbon ?? M.dark;

  const r = models.rifle_3006;
  if (r) {
    addTriggerGuard(r, M, -0.024, 0.02);
    addBox(r, 0.052, 0.014, 0.018, M.brass, 0, -0.014, -0.36);
    addBox(r, 0.008, 0.018, 0.068, M.stainless, 0.027, 0.022, -0.04); // bolt body ejection window
    addBox(r, 0.014, 0.012, 0.016, M.alloy, 0, -0.074, 0.28); // rear sling swivel
    addBox(r, 0.014, 0.012, 0.016, M.alloy, 0, -0.046, -0.38); // front sling swivel
    addBox(r, 0.058, 0.016, 0.24, M.leather, 0, 0.016, 0.16); // cheek comb bevel
    addBox(r, 0.06, 0.098, 0.012, rubber, 0, -0.026, 0.382); // recoil pad lip
    addCyl(r, 0.0125, 0.0125, 0.022, 10, M.alloy, 0, 0.024, -0.70, Math.PI / 2); // muzzle crown ring
    if (IRON_SIGHT_SPECS.rifle_3006) addOpenIronSights(r, IRON_SIGHT_SPECS.rifle_3006, M, 0.02);
  }
  const blk = models.carbine_300blk;
  if (blk) {
    addTriggerGuard(blk, M, -0.022, 0.015);
    addBox(blk, 0.056, 0.018, 0.054, M.dark, 0, 0.02, -0.4); // gas block
    addBox(blk, 0.008, 0.018, 0.058, M.brass, 0.028, 0.018, -0.02); // dust cover port
    addBox(blk, 0.016, 0.022, 0.024, M.alloy, -0.029, 0.002, 0.04); // selector switch
    addBox(blk, 0.048, 0.094, 0.016, rubber, 0, -0.015, 0.358); // buttpad rubber
    addBox(blk, 0.012, 0.014, 0.16, M.alloy, -0.029, 0.018, -0.28); // M-LOK side rail strip L
    addBox(blk, 0.012, 0.014, 0.16, M.alloy, 0.029, 0.018, -0.28); // M-LOK side rail strip R
    for (let i = 0; i < 4; i++) {
      addBox(blk, 0.006, 0.006, 0.016, M.brass, 0, -0.038 - i * 0.022, -0.092, 0.16); // mag ribs
    }
    if (IRON_SIGHT_SPECS.carbine_300blk) addOpenIronSights(blk, IRON_SIGHT_SPECS.carbine_300blk, M, 0.028);
  }
  const sg = models.shotgun_12ga;
  if (sg) {
    addTriggerGuard(sg, M, -0.022, 0.015);
    addBox(sg, 0.05, 0.09, 0.02, rubber, 0, -0.026, 0.348); // recoil pad
    addBox(sg, 0.014, 0.005, 0.5, M.alloy, 0, 0.0465, -0.42); // ventilated top rib
    for (let i = 0; i < 6; i++) {
      addBox(sg, 0.01, 0.007, 0.012, M.dark, 0, 0.042, -0.2 - i * 0.082);
    }
    addBox(sg, 0.036, 0.052, 0.026, M.walnut, 0, -0.038, 0.06, 0.32);
    addBox(sg, 0.006, 0.016, 0.034, M.brass, 0.029, 0.008, -0.02); // brass shell carrier latch
    if (IRON_SIGHT_SPECS.shotgun_12ga) addOpenIronSights(sg, IRON_SIGHT_SPECS.shotgun_12ga, M, 0.012);
  }
  const lv = models.lever_3030;
  if (lv) {
    addBox(lv, 0.05, 0.086, 0.016, M.brass, 0, -0.025, 0.338);
    addBox(lv, 0.046, 0.052, 0.016, M.brass, 0, 0.008, -0.36);
    addBox(lv, 0.046, 0.046, 0.014, M.brass, 0, 0.008, -0.18);
    addBox(lv, 0.009, 0.018, 0.02, M.dark, 0, 0.033, 0.048, 0.56);
    addBox(lv, 0.006, 0.014, 0.032, M.stainless, 0.026, 0.016, -0.02);
    addBox(lv, 0.018, 0.01, 0.044, M.leather, 0, -0.078, 0.01); // lever leather wrap
    if (IRON_SIGHT_SPECS.lever_3030) addOpenIronSights(lv, IRON_SIGHT_SPECS.lever_3030, M, 0.018);
  }
  const rv = models.revolver_357;
  if (rv) {
    addTriggerGuard(rv, M, -0.018, -0.045);
    addBox(rv, 0.04, 0.016, 0.032, M.brass, 0, -0.052, -0.015, 0.3);
    addCyl(rv, 0.009, 0.009, 0.012, 8, M.bore, 0, 0.028, -0.354, Math.PI / 2);
    if (IRON_SIGHT_SPECS.revolver_357) addOpenIronSights(rv, IRON_SIGHT_SPECS.revolver_357, M, 0.012);
  }
  const r44 = models.revolver_44mag;
  if (r44 && IRON_SIGHT_SPECS.revolver_44mag) {
    addOpenIronSights(r44, IRON_SIGHT_SPECS.revolver_44mag, M, 0.014);
  }
  const r45 = models.revolver_45_wheelgun;
  if (r45 && IRON_SIGHT_SPECS.revolver_45_wheelgun) {
    addOpenIronSights(r45, IRON_SIGHT_SPECS.revolver_45_wheelgun, M, 0.014);
  }
  const r22 = models.revolver_22_kit;
  if (r22 && IRON_SIGHT_SPECS.revolver_22_kit) {
    addOpenIronSights(r22, IRON_SIGHT_SPECS.revolver_22_kit, M, 0.012);
  }
  const ar = models.carbine_556;
  if (ar) {
    addTriggerGuard(ar, M, -0.022, 0.01);
    addBox(ar, 0.022, 0.028, 0.026, M.dark, 0.034, 0.018, 0.03); // brass deflector + forward assist
    addBox(ar, 0.056, 0.016, 0.05, M.dark, 0, 0.02, -0.44);
    addBox(ar, 0.048, 0.098, 0.018, rubber, 0, -0.012, 0.358);
    addCyl(ar, 0.013, 0.012, 0.052, 8, M.dark, 0, 0.022, -0.61, Math.PI / 2);
    addBox(ar, 0.054, 0.008, 0.22, M.alloy, 0, -0.012, -0.28);
    addBox(ar, 0.006, 0.016, 0.062, M.stainless, 0.028, 0.022, -0.04); // bolt carrier
    for (let v = 0; v < 4; v++) {
      addBox(ar, 0.056, 0.009, 0.024, M.bore, 0, 0.019, -0.2 - v * 0.046); // M-LOK handguard slots
    }
    if (IRON_SIGHT_SPECS.carbine_556) addOpenIronSights(ar, IRON_SIGHT_SPECS.carbine_556, M, 0.032);
  }
  const p9 = models.pistol_9mm;
  if (p9) {
    addTriggerGuard(p9, M, -0.016, -0.068);
    for (let s = 0; s < 5; s++) {
      addBox(p9, 0.041, 0.022, 0.004, M.dark, 0, 0.022, -0.026 - s * 0.012);
    }
    // Offset walnut grip panels >= 0.003m proud of frame (zero Z-fighting!) + brass hex screws
    addBox(p9, 0.038, 0.074, 0.036, M.walnut, 0, -0.05, -0.02, 0.24);
    for (const side of [-0.02, 0.02]) {
      addCyl(p9, 0.0032, 0.0032, 0.003, 6, M.brass, side, -0.034, -0.016, 0, 0, Math.PI / 2);
      addCyl(p9, 0.0032, 0.0032, 0.003, 6, M.brass, side, -0.066, -0.024, 0, 0, Math.PI / 2);
    }
    addBox(p9, 0.026, 0.008, 0.056, M.dark, 0, -0.014, -0.16);
    addCyl(p9, 0.0065, 0.0065, 0.01, 8, M.bore, 0, 0.026, -0.262, Math.PI / 2);
    if (IRON_SIGHT_SPECS.pistol_9mm) addOpenIronSights(p9, IRON_SIGHT_SPECS.pistol_9mm, M, 0.012);
  }
  const mp = models.mp5_smg;
  if (mp) {
    addTriggerGuard(mp, M, -0.022, -0.035);
    addBox(mp, 0.018, 0.012, 0.028, M.brass, -0.02, 0.044, -0.32);
    addBox(mp, 0.032, 0.088, 0.044, rubber, 0, -0.052, 0.045, 0.28);
    addBox(mp, 0.044, 0.078, 0.02, rubber, 0, -0.008, 0.288);
    addBox(mp, 0.006, 0.016, 0.042, M.stainless, 0.026, 0.014, -0.1); // chrome bolt carrier
    addBox(mp, 0.052, 0.012, 0.016, M.alloy, 0, 0.004, -0.36); // triple lug collar
    if (IRON_SIGHT_SPECS.mp5_smg) addOpenIronSights(mp, IRON_SIGHT_SPECS.mp5_smg, M, 0.024);
  }
  const dbl = models.dbl_12ga;
  if (dbl) {
    addTriggerGuard(dbl, M, -0.024, 0.025);
    addBox(dbl, 0.056, 0.09, 0.02, M.leather, 0, -0.026, 0.328);
    addBox(dbl, 0.016, 0.008, 0.055, M.dark, 0, 0.042, 0.03);
    addBox(dbl, 0.06, 0.012, 0.016, M.brass, 0, 0.004, -0.22);
    if (IRON_SIGHT_SPECS.dbl_12ga) addOpenIronSights(dbl, IRON_SIGHT_SPECS.dbl_12ga, M, 0.012);
  }
  const tr = models.trench_1897;
  if (tr) {
    addTriggerGuard(tr, M, -0.022, 0.015);
    addBox(tr, 0.05, 0.09, 0.02, M.dark, 0, -0.026, 0.348);
    for (let rIdx = 0; rIdx < 4; rIdx++) {
      addCyl(tr, 0.003, 0.003, 0.044, 6, M.brass, 0, 0.034, -0.34 - rIdx * 0.075, 0, 0, Math.PI / 2);
    }
    addBox(tr, 0.008, 0.024, 0.068, M.stainless, 0.029, 0.018, -0.04);
    if (IRON_SIGHT_SPECS.trench_1897) addOpenIronSights(tr, IRON_SIGHT_SPECS.trench_1897, M, 0.014);
  }
  const ak = models.akm_762;
  if (ak) {
    addTriggerGuard(ak, M, -0.022, 0.015);
    addBox(ak, 0.05, 0.09, 0.02, M.dark, 0, -0.02, 0.358);
    addBox(ak, 0.054, 0.022, 0.036, M.dark, 0, 0.028, -0.44);
    addBox(ak, 0.026, 0.012, 0.018, M.stainless, 0.03, 0.022, -0.08);
    addCyl(ak, 0.004, 0.004, 0.32, 6, M.alloy, 0, 0.002, -0.46, Math.PI / 2);
    for (let rvIdx = 0; rvIdx < 3; rvIdx++) {
      addBox(ak, 0.056, 0.007, 0.007, M.alloy, 0, 0.006, 0.05 - rvIdx * 0.09);
    }
    addBox(ak, 0.005, 0.016, 0.085, M.dark, 0.028, 0.018, -0.02, 0.14); // stamped selector lever
    if (IRON_SIGHT_SPECS.akm_762) addOpenIronSights(ak, IRON_SIGHT_SPECS.akm_762, M, 0.024);
  }
  const t22 = models.trail_22lr;
  if (t22) {
    addTriggerGuard(t22, M, -0.018, 0.01);
    addBox(t22, 0.044, 0.074, 0.018, rubber, 0, -0.02, 0.308);
    addBox(t22, 0.042, 0.036, 0.014, M.brass, 0, 0.004, -0.28);
    addBox(t22, 0.024, 0.042, 0.032, M.dark, 0, -0.024, -0.085);
    if (IRON_SIGHT_SPECS.trail_22lr) addOpenIronSights(t22, IRON_SIGHT_SPECS.trail_22lr, M, 0.014);
  }
  const ps = models.pipe_shotgun;
  if (ps) {
    addCyl(ps, 0.027, 0.027, 0.012, 10, M.brass, 0, 0.046, -0.295, Math.PI / 2);
    if (IRON_SIGHT_SPECS.pipe_shotgun) addOpenIronSights(ps, IRON_SIGHT_SPECS.pipe_shotgun, M, 0.012);
  }
  const psmg = models.pipe_smg;
  if (psmg && IRON_SIGHT_SPECS.pipe_smg) {
    addOpenIronSights(psmg, IRON_SIGHT_SPECS.pipe_smg, M, 0.018);
  }
  const vc = models.vault_carbine;
  if (vc) {
    addTriggerGuard(vc, M, -0.02, 0.01);
    addBox(vc, 0.049, 0.074, 0.016, rubber, 0, -0.002, 0.296);
    addBox(vc, 0.008, 0.018, 0.062, M.stainless, 0.026, 0.016, -0.05);
    addBox(vc, 0.05, 0.008, 0.14, carbon, 0, 0.014, -0.34);
    if (IRON_SIGHT_SPECS.vault_carbine) addOpenIronSights(vc, IRON_SIGHT_SPECS.vault_carbine, M, 0.028);
  }
  const vpdw = models.vault_pdw;
  if (vpdw) {
    addTriggerGuard(vpdw, M, -0.018, 0.01);
    addBox(vpdw, 0.036, 0.062, 0.016, rubber, 0, 0, 0.236);
    addBox(vpdw, 0.008, 0.016, 0.054, M.stainless, 0.027, 0.016, -0.07);
    if (IRON_SIGHT_SPECS.vault_pdw) addOpenIronSights(vpdw, IRON_SIGHT_SPECS.vault_pdw, M, 0.028);
  }
  const sling = models.slingshot;
  if (sling) {
    addCyl(sling, 0.019, 0.021, 0.022, 8, M.brass, 0, -0.125, -0.18);
    addBox(sling, 0.034, 0.012, 0.034, M.leather, 0, -0.04, -0.18);
  }
}

export interface NewFirearmActionParts {
  bolts: Record<string, THREE.Object3D>;
  slides: Record<string, THREE.Object3D>;
  pumps: Record<string, THREE.Object3D>;
}

export interface NewFirearmBuildResult {
  models: Record<string, THREE.Group>;
  sockets: Record<string, WeaponSocketSpecLike>;
  poses: Record<string, ArmGripPoseLike>;
  actionParts: NewFirearmActionParts;
}

/**
 * Builds all 20 NEW firearms with distinct multi-part silhouettes,
 * full 6-slot attachment sockets, and ergonomic arm poses.
 */
export function buildNewFirearmModels(M: WeaponMaterialBank): NewFirearmBuildResult {
  const models: Record<string, THREE.Group> = {};
  const sockets: Record<string, WeaponSocketSpecLike> = {};
  const poses: Record<string, ArmGripPoseLike> = {};
  const actionParts: NewFirearmActionParts = { bolts: {}, slides: {}, pumps: {} };
  const rubber = M.rubber ?? M.polymer;
  const carbon = M.carbon ?? M.dark;
  const applyGunFinish = (key: string, g: THREE.Group, pose: ArmGripPoseLike, baseH = 0.022): ArmGripPoseLike => {
    const spec = IRON_SIGHT_SPECS[key];
    if (spec) {
      addOpenIronSights(g, spec, M, baseH);
      return { ...pose, adsY: computeAlignedAdsY(spec) };
    }
    return pose;
  };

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
    const m24Bolt = addCyl(g, 0.006, 0.006, 0.072, 8, M.stainless, 0.032, 0.018, 0.02, 0, 0, Math.PI / 2.5);
    const m24Knob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), rubber);
    m24Knob.position.set(0.032, -0.012, 0);
    m24Bolt.add(m24Knob);
    actionParts.bolts.m24_sniper = m24Bolt;
    for (let fl = 0; fl < 3; fl++) {
      addBox(g, 0.005, 0.005, 0.42, M.dark, 0, 0.04, -0.45);
      addBox(g, 0.005, 0.005, 0.42, M.dark, Math.cos(fl * 2.1) * 0.0155, 0.026 + Math.sin(fl * 2.1) * 0.0155, -0.45);
    }
    addBox(g, 0.056, 0.014, 0.018, M.alloy, 0, -0.018, -0.34); // chassis barrel band
    addBox(g, 0.028, 0.045, 0.068, M.dark, 0, -0.046, -0.08);
    addTriggerGuard(g, M, -0.024, 0.02);
    addRail(g, M, 0.05, -0.04, 0.2);
    models.m24_sniper = g;
    sockets.m24_sniper = { muzzleZ: -0.8, muzzleY: 0.026, optic: [0, 0.068, -0.045], muzzle: [0, 0.026, -0.78], underbarrel: [0, -0.042, -0.38], rail: [0.032, 0.022, -0.34], mag: [0, -0.064, -0.08], stock: [0, 0.01, 0.24] };
    poses.m24_sniper = applyGunFinish('m24_sniper', g, riflePose, 0.018);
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
    addBox(g, 0.016, 0.014, 0.095, M.alloy, -0.046, 0.056, -0.18); // side-offset carry handle bar (never blocks peep sightline)
    addBox(g, 0.018, 0.016, 0.018, M.dark, -0.038, 0.042, -0.14);
    addBox(g, 0.018, 0.016, 0.018, M.dark, -0.038, 0.042, -0.22);
    const b50Bolt = addBox(g, 0.028, 0.016, 0.024, M.stainless, 0.042, 0.026, -0.04);
    actionParts.bolts.barrett_50 = b50Bolt;
    addBox(g, 0.038, 0.145, 0.11, M.dark, 0, -0.082, -0.1, 0.12); // huge .50 mag
    addBox(g, 0.042, 0.016, 0.115, M.alloy, 0, -0.148, -0.108, 0.12); // steel floorplate
    addBox(g, 0.034, 0.1, 0.052, rubber, 0, -0.056, 0.08, 0.28);
    addRail(g, M, 0.07, -0.04, 0.26);
    models.barrett_50 = g;
    sockets.barrett_50 = { muzzleZ: -1.01, muzzleY: 0.026, optic: [0, 0.088, -0.02], muzzle: [0, 0.026, -0.99], underbarrel: [0, -0.02, -0.48], rail: [0.04, 0.024, -0.4], mag: [0, -0.11, -0.1], stock: [0, 0.01, 0.26] };
    poses.barrett_50 = applyGunFinish('barrett_50', g, { ...riflePose, leftPos: [-0.024, -0.058, -0.21] }, 0.024);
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
    const svdBolt = addBox(g, 0.018, 0.014, 0.058, M.stainless, 0.028, 0.022, -0.06);
    actionParts.bolts.svd_dragunov = svdBolt;
    addBox(g, 0.028, 0.11, 0.08, M.dark, 0, -0.064, -0.1, 0.2);
    addTriggerGuard(g, M, -0.024, 0.01);
    addRail(g, M, 0.06, -0.05, 0.16);
    models.svd_dragunov = g;
    sockets.svd_dragunov = { muzzleZ: -0.89, muzzleY: 0.024, optic: [0, 0.072, -0.05], muzzle: [0, 0.024, -0.86], underbarrel: [0, -0.018, -0.36], rail: [0.032, 0.016, -0.34], mag: [0, -0.085, -0.1], stock: [0, 0.01, 0.22] };
    poses.svd_dragunov = applyGunFinish('svd_dragunov', g, riflePose, 0.024);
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
    const mk14Bolt = addBox(g, 0.022, 0.016, 0.058, M.stainless, 0.032, 0.026, -0.06);
    actionParts.bolts.mk14_ebr = mk14Bolt;
    addBox(g, 0.032, 0.135, 0.072, M.dark, 0, -0.078, -0.1);
    addBox(g, 0.03, 0.095, 0.046, rubber, 0, -0.055, 0.08, 0.26);
    addTriggerGuard(g, M, -0.022, 0.01);
    addRail(g, M, 0.05, -0.22, 0.34);
    models.mk14_ebr = g;
    sockets.mk14_ebr = { muzzleZ: -0.76, muzzleY: 0.024, optic: [0, 0.066, -0.16], muzzle: [0, 0.024, -0.75], underbarrel: [0, -0.022, -0.32], rail: [0.034, 0.02, -0.34], mag: [0, -0.096, -0.1], stock: [0, 0.01, 0.22] };
    poses.mk14_ebr = applyGunFinish('mk14_ebr', g, riflePose, 0.024);
  }

  // 5. SCAR-H .308 Battle Rifle (distinctive FDE tan monolithic receiver + UGG boot stock)
  {
    const g = new THREE.Group();
    addBox(g, 0.052, 0.115, 0.24, M.fdeTan, 0, -0.01, 0.22); // iconic UGG boot stock
    addBox(g, 0.054, 0.118, 0.022, M.polymer, 0, -0.01, 0.345);
    addBox(g, 0.054, 0.068, 0.48, M.fdeTan, 0, 0.02, -0.14); // monolithic upper
    addBox(g, 0.05, 0.038, 0.26, M.fdeTan, 0, -0.024, -0.04); // lower
    const scarCharge = addBox(g, 0.02, 0.012, 0.018, M.dark, 0.032, 0.024, -0.2);
    actionParts.bolts.scar_h = scarCharge;
    addBox(g, 0.008, 0.018, 0.06, M.stainless, 0.029, 0.02, -0.04); // ejection port
    addCyl(g, 0.012, 0.014, 0.28, 10, M.steel, 0, 0.024, -0.5, Math.PI / 2);
    addBox(g, 0.032, 0.145, 0.072, M.fdeTan, 0, -0.088, -0.1, 0.1);
    addBox(g, 0.034, 0.014, 0.076, M.dark, 0, -0.155, -0.106, 0.1);
    addBox(g, 0.03, 0.095, 0.046, rubber, 0, -0.058, 0.075, 0.28);
    addTriggerGuard(g, M, -0.026, 0.012);
    addRail(g, M, 0.058, -0.14, 0.46);
    models.scar_h = g;
    sockets.scar_h = { muzzleZ: -0.66, muzzleY: 0.024, optic: [0, 0.072, -0.04], muzzle: [0, 0.024, -0.64], underbarrel: [0, -0.018, -0.3], rail: [0.035, 0.02, -0.32], mag: [0, -0.1, -0.1], stock: [0, 0.008, 0.22] };
    poses.scar_h = applyGunFinish('scar_h', g, riflePose, 0.026);
  }

  // 6. AUG A3 5.56mm Bullpup (authentic continuous polymer chassis, integrated trigger guard, railed top & forward grip)
  {
    const g = new THREE.Group();
    // Main upper + lower continuous bullpup stock/receiver chassis (spans buttpad z=+0.30 to forend z=-0.26)
    addBox(g, 0.056, 0.098, 0.48, M.olive, 0, 0.004, 0.05);
    addBox(g, 0.052, 0.044, 0.34, M.olive, 0, -0.042, 0.12); // lower chassis floor connecting grip -> magwell -> buttpad
    addBox(g, 0.058, 0.132, 0.026, rubber, 0, -0.008, 0.305); // angled rubber buttpad
    addBox(g, 0.044, 0.024, 0.17, M.dark, 0, 0.058, 0.15); // raised cheek comb
    // Aluminum upper receiver & barrel shroud block
    addBox(g, 0.048, 0.052, 0.28, M.dark, 0, 0.046, -0.09);
    addBox(g, 0.044, 0.040, 0.12, M.olive, 0, 0.022, -0.22); // handguard nose collar
    // Pistol grip integrated cleanly into lower chassis with enclosed trigger guard (no floating handle!)
    addBox(g, 0.032, 0.104, 0.046, M.olive, 0, -0.068, -0.055, 0.20);
    addBox(g, 0.024, 0.012, 0.115, M.olive, 0, -0.096, -0.115); // iconic full-hand guard bridge
    addBox(g, 0.024, 0.062, 0.016, M.olive, 0, -0.065, -0.168); // guard front strut into receiver
    // Rear bullpup magazine seated squarely INSIDE the lower magwell
    addBox(g, 0.036, 0.028, 0.072, M.dark, 0, -0.062, 0.155); // magwell collar
    addBox(g, 0.028, 0.142, 0.058, M.camo, 0, -0.125, 0.165, 0.16);
    // Integrated folding vertical foregrip anchored beneath barrel block
    addBox(g, 0.030, 0.024, 0.040, M.dark, 0, -0.016, -0.24);
    addCyl(g, 0.014, 0.014, 0.095, 8, M.olive, 0, -0.064, -0.245, 0.18);
    // Heavy barrel, gas piston block & birdcage muzzle device
    addCyl(g, 0.012, 0.014, 0.30, 10, M.steel, 0, 0.034, -0.33, Math.PI / 2);
    addBox(g, 0.024, 0.036, 0.044, M.dark, 0, 0.022, -0.27); // gas block
    addCyl(g, 0.014, 0.014, 0.046, 8, M.dark, 0, 0.034, -0.475, Math.PI / 2); // flash hider
    addBox(g, 0.008, 0.018, 0.052, M.stainless, 0.030, 0.020, 0.12); // ejection port
    addRail(g, M, 0.076, -0.08, 0.28);
    models.aug_a3 = g;
    sockets.aug_a3 = { muzzleZ: -0.5, muzzleY: 0.034, optic: [0, 0.088, -0.08], muzzle: [0, 0.034, -0.48], underbarrel: [0, -0.04, -0.22], rail: [0.034, 0.026, -0.22], mag: [0, -0.11, 0.16], stock: [0, 0.008, 0.24] };
    poses.aug_a3 = applyGunFinish('aug_a3', g, bullpupPose, 0.022);
  }

  // 7. FAMAS F1 5.56mm Bullpup (full continuous lower receiver, integrated trigger guard, shrouded handguard & iconic carry handle)
  {
    const g = new THREE.Group();
    // Full upper steel/polymer receiver core spanning buttpad to forend
    addBox(g, 0.054, 0.082, 0.50, M.polymer, 0, 0.012, 0.03);
    // Solid continuous LOWER receiver connecting pistol grip -> magwell -> buttpad (fixes floating handle!)
    addBox(g, 0.052, 0.052, 0.44, M.dark, 0, -0.036, 0.08);
    // Sloped rubber buttpad & molded cheek rest
    addBox(g, 0.056, 0.126, 0.026, rubber, 0, -0.006, 0.302);
    addBox(g, 0.044, 0.022, 0.16, M.polymer, 0, 0.060, 0.155);
    // Ventilated forward handguard shroud enclosing the rear half of the barrel
    addBox(g, 0.048, 0.068, 0.18, M.polymer, 0, 0.008, -0.21);
    for (let s = 0; s < 3; s++) {
      addBox(g, 0.052, 0.012, 0.018, M.dark, 0, 0.018, -0.15 - s * 0.048); // vent slots
    }
    // Integrated pistol grip anchored flush into the solid lower receiver + enclosed full handguard bar
    addBox(g, 0.030, 0.098, 0.044, M.polymer, 0, -0.086, -0.06, 0.22);
    addBox(g, 0.022, 0.012, 0.105, M.polymer, 0, -0.114, -0.115); // full-length winter trigger guard
    addBox(g, 0.022, 0.060, 0.016, M.polymer, 0, -0.084, -0.165); // front strut welded to lower receiver
    // Rear bullpup magazine well collar + straight 25-round steel magazine seated squarely inside receiver
    addBox(g, 0.038, 0.032, 0.070, M.polymer, 0, -0.068, 0.155);
    addBox(g, 0.028, 0.132, 0.056, M.steel, 0, -0.128, 0.162, 0.06);
    addBox(g, 0.032, 0.012, 0.060, M.dark, 0, -0.194, 0.166); // mag floorplate
    // Signature FAMAS F1 high arched carry handle shroud with recessed charging handle inside
    addBox(g, 0.036, 0.020, 0.36, M.polymer, 0, 0.094, -0.03);
    addBox(g, 0.036, 0.050, 0.030, M.polymer, 0, 0.068, 0.135); // rear handle pillar
    addBox(g, 0.036, 0.050, 0.030, M.polymer, 0, 0.068, -0.195); // front handle pillar
    addBox(g, 0.018, 0.018, 0.028, M.steel, 0, 0.064, -0.04); // internal charging handle knob
    addBox(g, 0.010, 0.022, 0.010, M.dark, 0, 0.112, -0.195); // hooded front sight post
    addBox(g, 0.016, 0.020, 0.010, M.dark, 0, 0.111, 0.135); // rear aperture sight
    // Centered steel barrel & classic grenade-ring birdcage flash hider
    addCyl(g, 0.011, 0.012, 0.24, 10, M.steel, 0, 0.022, -0.35, Math.PI / 2);
    addCyl(g, 0.013, 0.013, 0.052, 8, M.dark, 0, 0.022, -0.465, Math.PI / 2);
    addBox(g, 0.008, 0.018, 0.050, M.stainless, 0.029, 0.018, 0.145); // ejection port
    addRail(g, M, 0.106, -0.03, 0.24);
    models.famas_f1 = g;
    sockets.famas_f1 = { muzzleZ: -0.495, muzzleY: 0.022, optic: [0, 0.118, -0.03], muzzle: [0, 0.022, -0.475], underbarrel: [0, -0.032, -0.22], rail: [0.032, 0.02, -0.21], mag: [0, -0.11, 0.16], stock: [0, 0.008, 0.22] };
    poses.famas_f1 = applyGunFinish('famas_f1', g, bullpupPose, 0.02);
  }

  // 8. Galil ACE 7.62x39mm (modern railed steel/polymer AK evolution)
  {
    const g = new THREE.Group();
    addBox(g, 0.046, 0.088, 0.24, M.polymer, 0, -0.012, 0.22);
    addBox(g, 0.054, 0.072, 0.3, M.dark, 0, 0.016, -0.03);
    addBox(g, 0.056, 0.058, 0.24, M.polymer, 0, 0.016, -0.28);
    const galilCharge = addBox(g, 0.024, 0.012, 0.018, M.alloy, -0.032, 0.032, -0.09); // left-side charging handle
    actionParts.bolts.galil_ace = galilCharge;
    addCyl(g, 0.011, 0.013, 0.28, 10, M.steel, 0, 0.024, -0.48, Math.PI / 2);
    addCyl(g, 0.01, 0.01, 0.2, 8, M.dark, 0, 0.044, -0.34, Math.PI / 2); // gas tube
    addBox(g, 0.028, 0.175, 0.064, M.polymer, 0, -0.095, -0.1, 0.32); // curved AK mag
    addBox(g, 0.028, 0.095, 0.044, rubber, 0, -0.055, 0.07, 0.28);
    addTriggerGuard(g, M, -0.022, 0.01);
    addRail(g, M, 0.058, -0.14, 0.42);
    models.galil_ace = g;
    sockets.galil_ace = { muzzleZ: -0.64, muzzleY: 0.024, optic: [0, 0.072, -0.04], muzzle: [0, 0.024, -0.62], underbarrel: [0, -0.02, -0.28], rail: [0.034, 0.02, -0.3], mag: [0, -0.11, -0.11], stock: [0, 0.004, 0.22] };
    poses.galil_ace = applyGunFinish('galil_ace', g, riflePose, 0.024);
  }

  // 9. SKS 7.62x39mm Surplus Carbine (honey-oak wood, sleek profile, bayonet lug)
  {
    const g = new THREE.Group();
    addBox(g, 0.048, 0.084, 0.4, M.hickory, 0, -0.022, 0.15);
    addBox(g, 0.048, 0.088, 0.02, M.dark, 0, -0.022, 0.355);
    addBox(g, 0.044, 0.046, 0.38, M.hickory, 0, -0.012, -0.24);
    addBox(g, 0.046, 0.048, 0.24, M.steel, 0, 0.02, -0.04);
    const sksBolt = addBox(g, 0.018, 0.012, 0.052, M.stainless, 0.025, 0.022, -0.04); // silver bolt carrier
    actionParts.bolts.sks_classic = sksBolt;
    addCyl(g, 0.011, 0.013, 0.54, 10, M.steel, 0, 0.024, -0.44, Math.PI / 2);
    addBox(g, 0.012, 0.016, 0.18, M.stainless, 0, -0.006, -0.52); // folded blade bayonet!
    addBox(g, 0.028, 0.048, 0.095, M.dark, 0, -0.036, -0.12); // internal hinged mag
    addTriggerGuard(g, M, -0.022, 0.02);
    addRail(g, M, 0.048, -0.04, 0.14);
    models.sks_classic = g;
    sockets.sks_classic = { muzzleZ: -0.73, muzzleY: 0.024, optic: [0, 0.064, -0.04], muzzle: [0, 0.024, -0.71], underbarrel: [0, -0.03, -0.28], rail: [0.03, 0.018, -0.32], mag: [0, -0.056, -0.12], stock: [0, 0.005, 0.2] };
    poses.sks_classic = applyGunFinish('sks_classic', g, riflePose, 0.02);
  }

  // 10. P90 5.7mm PDW (iconic futuristic thumbhole bullpup + top-mounted translucent mag!)
  {
    const g = new THREE.Group();
    addBox(g, 0.054, 0.118, 0.42, M.polymer, 0, -0.004, 0.02);
    addBox(g, 0.056, 0.122, 0.024, rubber, 0, -0.004, 0.235);
    // Z-FIGHTING FIX: translucent amber mag core inside open side retaining rails (no shared faces!)
    addBox(g, 0.038, 0.022, 0.24, M.amberGlow, 0, 0.065, 0.02);
    addBox(g, 0.006, 0.028, 0.256, M.dark, -0.022, 0.065, 0.02); // side mag rail L
    addBox(g, 0.006, 0.028, 0.256, M.dark, 0.022, 0.065, 0.02); // side mag rail R
    addBox(g, 0.048, 0.006, 0.016, M.steel, 0, 0.079, -0.09); // mag latch cap
    addBox(g, 0.048, 0.006, 0.016, M.steel, 0, 0.079, 0.13); // rear mag retainer
    addBox(g, 0.038, 0.042, 0.14, carbon, 0, 0.072, -0.18); // optic bridge housing
    addCyl(g, 0.011, 0.012, 0.08, 8, M.steel, 0, 0.022, -0.22, Math.PI / 2);
    addRail(g, M, 0.095, -0.18, 0.12);
    models.p90_pdw = g;
    sockets.p90_pdw = { muzzleZ: -0.28, muzzleY: 0.022, optic: [0, 0.108, -0.18], muzzle: [0, 0.022, -0.26], underbarrel: [0, -0.048, -0.16], rail: [0.032, 0.038, -0.18], mag: [0, 0.072, 0.02], stock: [0, 0.01, 0.18] };
    poses.p90_pdw = applyGunFinish('p90_pdw', g, smgPose, 0.018);
  }

  // 11. KRISS Vector .45 ACP (ultra-low angled recoil mitigation shroud)
  {
    const g = new THREE.Group();
    addBox(g, 0.042, 0.082, 0.22, M.fdeTan, 0, 0.0, 0.18);
    addBox(g, 0.052, 0.064, 0.3, M.fdeTan, 0, 0.028, -0.08);
    addBox(g, 0.05, 0.112, 0.088, M.fdeTan, 0, -0.048, -0.16, -0.22); // iconic dropped recoil block!
    const vecBolt = addBox(g, 0.014, 0.016, 0.036, M.dark, -0.029, 0.034, -0.14);
    actionParts.bolts.vector_45 = vecBolt;
    addBox(g, 0.026, 0.155, 0.042, M.dark, 0, -0.12, -0.14, 0.28); // angled Glock mag
    addBox(g, 0.03, 0.095, 0.044, rubber, 0, -0.048, 0.04, 0.24);
    addCyl(g, 0.011, 0.012, 0.12, 8, M.steel, 0, 0.028, -0.28, Math.PI / 2);
    addRail(g, M, 0.064, -0.08, 0.28);
    models.vector_45 = g;
    sockets.vector_45 = { muzzleZ: -0.36, muzzleY: 0.028, optic: [0, 0.076, -0.06], muzzle: [0, 0.028, -0.34], underbarrel: [0, -0.05, -0.22], rail: [0.034, 0.026, -0.2], mag: [0, -0.135, -0.14], stock: [0, 0.008, 0.18] };
    poses.vector_45 = applyGunFinish('vector_45', g, smgPose, 0.02);
  }

  // 12. UMP-45 Tactical SMG (chunky slate polymer upper, long straight .45 mag)
  {
    const g = new THREE.Group();
    addBox(g, 0.042, 0.078, 0.22, M.polymer, 0, -0.004, 0.2);
    addBox(g, 0.054, 0.074, 0.34, M.polymer, 0, 0.022, -0.08);
    // Z-FIGHTING FIX: side recessed cooling louvers offset cleanly +/-0.0282m proud of wall!
    for (let s = 0; s < 4; s++) {
      addBox(g, 0.003, 0.012, 0.022, M.bore, -0.0282, 0.02, -0.14 - s * 0.035);
      addBox(g, 0.003, 0.012, 0.022, M.bore, 0.0282, 0.02, -0.14 - s * 0.035);
    }
    const umpBolt = addBox(g, 0.018, 0.012, 0.024, M.stainless, -0.032, 0.042, -0.18);
    actionParts.bolts.ump45_smg = umpBolt;
    addBox(g, 0.028, 0.195, 0.044, M.dark, 0, -0.105, -0.14, 0.06); // straight .45 mag
    addBox(g, 0.03, 0.095, 0.044, rubber, 0, -0.056, 0.055, 0.28);
    addCyl(g, 0.013, 0.013, 0.12, 8, M.steel, 0, 0.022, -0.3, Math.PI / 2);
    addRail(g, M, 0.064, -0.08, 0.3);
    models.ump45_smg = g;
    sockets.ump45_smg = { muzzleZ: -0.38, muzzleY: 0.022, optic: [0, 0.076, -0.06], muzzle: [0, 0.022, -0.36], underbarrel: [0, -0.022, -0.22], rail: [0.034, 0.022, -0.22], mag: [0, -0.125, -0.14], stock: [0, 0.008, 0.2] };
    poses.ump45_smg = applyGunFinish('ump45_smg', g, smgPose, 0.02);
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
    poses.uzi_micro = applyGunFinish('uzi_micro', g, { ...smgPose, leftPos: [-0.022, -0.068, -0.09] }, 0.018);
  }

  // 14. Saiga-12 Semi-Auto Shotgun (AK-pattern receiver + hefty 8rd 12ga box mag)
  {
    const g = new THREE.Group();
    addBox(g, 0.048, 0.088, 0.28, M.polymer, 0, -0.018, 0.2);
    addBox(g, 0.054, 0.072, 0.3, M.dark, 0, 0.016, -0.03);
    addBox(g, 0.056, 0.058, 0.24, M.polymer, 0, 0.012, -0.28);
    addCyl(g, 0.016, 0.018, 0.44, 10, M.steel, 0, 0.024, -0.5, Math.PI / 2);
    addCyl(g, 0.012, 0.012, 0.22, 8, M.dark, 0, 0.046, -0.36, Math.PI / 2);
    const s12Bolt = addBox(g, 0.022, 0.012, 0.018, M.stainless, 0.032, 0.024, -0.08);
    actionParts.bolts.saiga_12 = s12Bolt;
    addBox(g, 0.04, 0.185, 0.082, M.polymer, 0, -0.105, -0.12, 0.2); // massive 12ga box mag
    addBox(g, 0.03, 0.095, 0.046, rubber, 0, -0.056, 0.07, 0.28);
    addRail(g, M, 0.062, -0.04, 0.22);
    models.saiga_12 = g;
    sockets.saiga_12 = { muzzleZ: -0.74, muzzleY: 0.024, optic: [0, 0.074, -0.04], muzzle: [0, 0.024, -0.72], underbarrel: [0, -0.022, -0.3], rail: [0.036, 0.02, -0.32], mag: [0, -0.12, -0.12], stock: [0, 0.005, 0.22] };
    poses.saiga_12 = applyGunFinish('saiga_12', g, shotgunPose, 0.024);
  }

  // 15. Benelli M4 Tactical Semi-Auto 12ga (pistol grip, full-length mag tube, ghost-ring rail)
  {
    const g = new THREE.Group();
    addBox(g, 0.044, 0.092, 0.28, M.polymer, 0, -0.016, 0.19);
    addBox(g, 0.034, 0.1, 0.048, rubber, 0, -0.06, 0.04, 0.28);
    addBox(g, 0.056, 0.066, 0.26, M.dark, 0, 0.016, -0.05);
    const m4Bolt = addBox(g, 0.018, 0.012, 0.026, M.stainless, 0.032, 0.02, -0.06);
    actionParts.bolts.benelli_m4 = m4Bolt;
    addCyl(g, 0.016, 0.017, 0.54, 10, M.steel, 0, 0.034, -0.42, Math.PI / 2);
    addCyl(g, 0.014, 0.014, 0.5, 10, M.dark, 0, 0.004, -0.4, Math.PI / 2);
    addBox(g, 0.05, 0.044, 0.22, M.polymer, 0, 0.002, -0.3);
    addBox(g, 0.036, 0.05, 0.02, M.alloy, 0, 0.02, -0.56); // clamp
    addRail(g, M, 0.054, -0.05, 0.18);
    models.benelli_m4 = g;
    sockets.benelli_m4 = { muzzleZ: -0.71, muzzleY: 0.034, optic: [0, 0.068, -0.05], muzzle: [0, 0.034, -0.69], underbarrel: [0, -0.026, -0.34], rail: [0.034, 0.018, -0.5], mag: [0, -0.01, -0.44], stock: [0, 0.006, 0.22] };
    poses.benelli_m4 = applyGunFinish('benelli_m4', g, shotgunPose, 0.022);
  }

  // 16. KSG 12ga Twin-Tube Bullpup (continuous lower chassis, enclosed trigger guard & dual underbarrel tubes!)
  {
    const g = new THREE.Group();
    addBox(g, 0.064, 0.090, 0.46, M.polymer, 0, 0.010, 0.02); // main upper body
    addBox(g, 0.060, 0.044, 0.42, M.dark, 0, -0.032, 0.04); // continuous lower receiver bridging grip to buttpad
    addBox(g, 0.066, 0.122, 0.028, rubber, 0, -0.002, 0.255); // thick rubber recoil pad
    addCyl(g, 0.015, 0.016, 0.42, 10, M.steel, 0, 0.038, -0.18, Math.PI / 2); // barrel
    addCyl(g, 0.013, 0.013, 0.40, 8, M.dark, -0.017, 0.004, -0.17, Math.PI / 2); // twin left tube
    addCyl(g, 0.013, 0.013, 0.40, 8, M.dark, 0.017, 0.004, -0.17, Math.PI / 2); // twin right tube
    addBox(g, 0.032, 0.096, 0.046, rubber, 0, -0.082, -0.03, 0.22); // grip seated cleanly into lower chassis
    addBox(g, 0.024, 0.012, 0.082, M.dark, 0, -0.104, -0.075); // enclosed trigger guard
    addBox(g, 0.024, 0.056, 0.014, M.dark, 0, -0.076, -0.112); // guard front strut
    const ksgPump = addBox(g, 0.058, 0.044, 0.15, M.dark, 0, -0.004, -0.22); // ribbed pump forend
    actionParts.pumps.ksg_12 = ksgPump;
    addRail(g, M, 0.062, -0.12, 0.34);
    models.ksg_12 = g;
    sockets.ksg_12 = { muzzleZ: -0.41, muzzleY: 0.038, optic: [0, 0.074, -0.1], muzzle: [0, 0.038, -0.39], underbarrel: [0, -0.032, -0.22], rail: [0.038, 0.02, -0.2], mag: [0, -0.02, 0.08], stock: [0, 0.01, 0.18] };
    poses.ksg_12 = applyGunFinish('ksg_12', g, bullpupPose, 0.022);
  }

  // 17. M1911 .45 ACP Service Pistol (blued slide + checkered walnut grip panels + reciprocating slide!)
  {
    const g = new THREE.Group();
    addBox(g, 0.03, 0.116, 0.052, M.steel, 0, -0.055, -0.018, 0.22);
    // Z-FIGHTING FIX: walnut panels strictly wider (+/-0.003m proud) + brass grip screws!
    addBox(g, 0.037, 0.082, 0.038, M.walnut, 0, -0.054, -0.018, 0.22);
    for (const side of [-0.0195, 0.0195]) {
      addCyl(g, 0.003, 0.003, 0.003, 6, M.brass, side, -0.036, -0.014, 0, 0, Math.PI / 2);
      addCyl(g, 0.003, 0.003, 0.003, 6, M.brass, side, -0.072, -0.024, 0, 0, Math.PI / 2);
    }
    addBox(g, 0.032, 0.022, 0.21, M.steel, 0, 0.0, -0.1);
    const p1911Slide = new THREE.Group();
    addBox(p1911Slide, 0.036, 0.038, 0.235, M.dark, 0, 0.022, -0.12);
    for (let s = 0; s < 5; s++) addBox(p1911Slide, 0.039, 0.022, 0.004, M.alloy, 0, 0.022, -0.024 - s * 0.011);
    addBox(p1911Slide, 0.006, 0.014, 0.044, M.stainless, 0.019, 0.028, -0.105); // ejection port
    g.add(p1911Slide);
    actionParts.slides.pistol_1911 = p1911Slide;
    addCyl(g, 0.0095, 0.0095, 0.035, 8, M.stainless, 0, 0.026, -0.242, Math.PI / 2); // .45 bushing barrel
    addBox(g, 0.012, 0.018, 0.016, M.dark, 0, 0.031, -0.004, 0.58); // low-profile beaver-tail hammer (clears sightline)
    addTriggerGuard(g, M, -0.018, -0.068);
    models.pistol_1911 = g;
    sockets.pistol_1911 = { muzzleZ: -0.275, muzzleY: 0.026, optic: [0, 0.05, -0.08], muzzle: [0, 0.026, -0.258], rail: [0, -0.016, -0.16], mag: [0, -0.105, -0.03], stock: [0, -0.05, -0.018] };
    poses.pistol_1911 = applyGunFinish('pistol_1911', g, pistolPose, 0.012);
  }

  // 18. Desert Eagle .50 AE (chunky triangular chrome/stainless hand-cannon + reciprocating slide!)
  {
    const g = new THREE.Group();
    addBox(g, 0.042, 0.128, 0.064, rubber, 0, -0.058, -0.015, 0.24);
    addBox(g, 0.046, 0.03, 0.25, M.stainless, 0, 0.002, -0.12);
    const deSlide = new THREE.Group();
    addBox(deSlide, 0.048, 0.054, 0.275, M.stainless, 0, 0.03, -0.138); // massive .50 shroud
    addBox(deSlide, 0.036, 0.008, 0.16, M.dark, 0, 0.059, -0.175); // top rib
    for (let s = 0; s < 4; s++) addBox(deSlide, 0.051, 0.024, 0.005, M.dark, 0, 0.03, -0.026 - s * 0.012);
    g.add(deSlide);
    actionParts.slides.deagle_50 = deSlide;
    addCyl(g, 0.014, 0.014, 0.016, 8, M.bore, 0, 0.032, -0.282, Math.PI / 2); // huge .50 bore!
    addBox(g, 0.014, 0.02, 0.018, M.dark, 0, 0.038, -0.002, 0.55); // cocked low hammer (clears .50 sightline)
    addTriggerGuard(g, M, -0.02, -0.075);
    models.deagle_50 = g;
    sockets.deagle_50 = { muzzleZ: -0.31, muzzleY: 0.032, optic: [0, 0.072, -0.16], muzzle: [0, 0.032, -0.29], rail: [0, -0.02, -0.19], mag: [0, -0.118, -0.03], stock: [0, -0.05, -0.015] };
    poses.deagle_50 = applyGunFinish('deagle_50', g, pistolPose, 0.014);
  }

  // 19. MAC-10 9mm Machine Pistol (boxy stamped slab + tall stick mag + wire stock)
  {
    const g = new THREE.Group();
    addBox(g, 0.048, 0.076, 0.22, M.dark, 0, 0.018, -0.06);
    addBox(g, 0.034, 0.11, 0.05, rubber, 0, -0.06, -0.03, 0.04);
    addBox(g, 0.026, 0.125, 0.04, M.steel, 0, -0.16, -0.03, 0.04); // long 30rd stick mag
    addCyl(g, 0.013, 0.013, 0.075, 8, M.alloy, 0, 0.018, -0.2, Math.PI / 2); // threaded stub
    const macBolt = addBox(g, 0.016, 0.012, 0.022, M.alloy, 0.028, 0.056, -0.02); // side-offset bolt knob (clears peep sightline)
    actionParts.bolts.mac10_9mm = macBolt;
    models.mac10_9mm = g;
    sockets.mac10_9mm = { muzzleZ: -0.26, muzzleY: 0.018, optic: [0, 0.068, -0.08], muzzle: [0, 0.018, -0.24], rail: [0.032, 0.018, -0.12], mag: [0, -0.18, -0.03], stock: [0, 0.01, 0.06] };
    poses.mac10_9mm = applyGunFinish('mac10_9mm', g, pistolPose, 0.016);
  }

  // 20. Compound Tactical Crossbow (hunting-bow craft: machined CNC riser, split recurve limbs, dual cams, cables, stirrup, sculpted cheek stock, 3-vane broadhead bolt!)
  {
    const g = new THREE.Group();
    const vaneMat = M.greenDot;
    const vaneRed = M.bakelite;
    const cableMat = M.leather;
    const gripMat = M.rubber ?? M.polymer;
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

  // ── 21. Scrap Pipe Pistol (9mm bolt-locked threaded tube pistol) ──
  {
    const g = new THREE.Group();
    const rust = new THREE.MeshStandardMaterial({ color: 0x6b4730, roughness: 0.88, metalness: 0.45 });
    const tape = new THREE.MeshStandardMaterial({ color: 0x8a8c89, roughness: 0.72, metalness: 0.08 });
    const scrapWood = new THREE.MeshStandardMaterial({ color: 0x6e4f34, roughness: 0.86, metalness: 0.02 });
    // Main threaded pipe barrel & collar coupling
    addCyl(g, 0.012, 0.012, 0.24, 12, M.steel, 0, 0.028, -0.14, Math.PI / 2);
    addCyl(g, 0.0165, 0.0165, 0.024, 10, rust, 0, 0.028, -0.06, Math.PI / 2);
    addCyl(g, 0.016, 0.016, 0.022, 10, rust, 0, 0.028, -0.22, Math.PI / 2);
    addCyl(g, 0.0068, 0.0068, 0.014, 8, M.bore, 0, 0.028, -0.262, Math.PI / 2);
    // Welded square receiver box & sliding striker bolt knob
    addBox(g, 0.036, 0.044, 0.14, rust, 0, 0.02, -0.04);
    addBox(g, 0.042, 0.016, 0.024, tape, 0, 0.012, -0.07); // duct tape band
    const bolt = new THREE.Group();
    bolt.position.set(0.02, 0.032, -0.018);
    addCyl(bolt, 0.006, 0.006, 0.032, 8, M.alloy, 0.012, 0, 0, 0, 0, Math.PI / 2);
    addCyl(bolt, 0.01, 0.01, 0.014, 8, M.dark, 0.028, 0, 0, 0, 0, Math.PI / 2);
    g.add(bolt);
    actionParts.bolts.pipe_pistol = bolt;
    // Angled plank-wood grip wrapped in silver tape
    addBox(g, 0.032, 0.118, 0.05, scrapWood, 0, -0.048, 0.012, 0.24);
    addBox(g, 0.035, 0.026, 0.053, tape, 0, -0.048, 0.012, 0.24);
    // Trigger guard loop + blade trigger
    addBox(g, 0.01, 0.034, 0.008, M.dark, 0, -0.012, -0.068);
    addBox(g, 0.01, 0.008, 0.048, M.dark, 0, -0.028, -0.044);
    addBox(g, 0.006, 0.022, 0.006, M.alloy, 0, -0.01, -0.034, 0.22);
    // Aligned open notch rear sight & bead front sight (sightlineY = 0.056)
    addBox(g, 0.008, 0.016, 0.01, M.dark, -0.009, 0.050, -0.015);
    addBox(g, 0.008, 0.016, 0.01, M.dark, 0.009, 0.050, -0.015);
    addBox(g, 0.005, 0.018, 0.006, M.dark, 0, 0.047, -0.235);
    addBox(g, 0.004, 0.004, 0.005, M.amberGlow, 0, 0.056, -0.235);
    models.pipe_pistol = g;
    sockets.pipe_pistol = { muzzleZ: -0.265, muzzleY: 0.028, optic: [0, 0.042, -0.05], rail: [0.02, 0.022, -0.14] };
    poses.pipe_pistol = { ...pistolPose, adsY: -0.056 };
  }

  // ── 22. Scrap Pipe Revolver (.357 welded 6-shot cylinder revolver) ──
  {
    const g = new THREE.Group();
    const rust = new THREE.MeshStandardMaterial({ color: 0x62432e, roughness: 0.88, metalness: 0.45 });
    const tape = new THREE.MeshStandardMaterial({ color: 0x7e8280, roughness: 0.74, metalness: 0.08 });
    const gripWood = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.88, metalness: 0.02 });
    // Heavy gas-pipe barrel + welded heat strap + underlug
    addCyl(g, 0.014, 0.014, 0.24, 12, M.steel, 0, 0.032, -0.235, Math.PI / 2);
    addCyl(g, 0.018, 0.018, 0.024, 10, rust, 0, 0.032, -0.16, Math.PI / 2);
    addBox(g, 0.022, 0.022, 0.16, rust, 0, 0.014, -0.22);
    addCyl(g, 0.0075, 0.0075, 0.014, 8, M.bore, 0, 0.032, -0.356, Math.PI / 2);
    // Chunky welded frame & open cylinder cage
    addBox(g, 0.044, 0.068, 0.15, rust, 0, 0.018, -0.09);
    addCyl(g, 0.027, 0.027, 0.072, 12, M.dark, 0, 0.026, -0.095, Math.PI / 2);
    for (let c = 0; c < 6; c++) {
      const a = (c / 6) * Math.PI * 2;
      addCyl(g, 0.007, 0.007, 0.076, 8, M.brass, Math.cos(a) * 0.016, 0.026 + Math.sin(a) * 0.016, -0.095, Math.PI / 2);
    }
    // Exposed bolted hammer spur
    addBox(g, 0.01, 0.022, 0.016, M.alloy, 0, 0.046, -0.006, 0.42);
    // Scrap wood & duct-tape grip
    addBox(g, 0.036, 0.125, 0.056, gripWood, 0, -0.055, -0.006, 0.28);
    addBox(g, 0.039, 0.028, 0.058, tape, 0, -0.062, -0.006, 0.28);
    // Aligned notch rear & orange front post (sightlineY = 0.062)
    addBox(g, 0.01, 0.014, 0.01, M.dark, -0.01, 0.057, -0.042);
    addBox(g, 0.01, 0.014, 0.01, M.dark, 0.01, 0.057, -0.042);
    addBox(g, 0.006, 0.022, 0.008, M.dark, 0, 0.052, -0.325);
    addBox(g, 0.005, 0.005, 0.005, M.redDot, 0, 0.062, -0.325);
    models.pipe_revolver = g;
    sockets.pipe_revolver = { muzzleZ: -0.36, muzzleY: 0.032, optic: [0, 0.056, -0.1], rail: [0.026, 0.018, -0.22] };
    poses.pipe_revolver = { ...pistolPose, adsY: -0.062 };
  }

  // ── 23. Scrap Bolt Pipe Rifle (.308 Schedule-80 barrel + rebar bolt crank) ──
  {
    const g = new THREE.Group();
    const rust = new THREE.MeshStandardMaterial({ color: 0x5c3f2b, roughness: 0.88, metalness: 0.48 });
    const tape = new THREE.MeshStandardMaterial({ color: 0x828684, roughness: 0.72, metalness: 0.08 });
    const plank = new THREE.MeshStandardMaterial({ color: 0x735234, roughness: 0.9, metalness: 0.02 });
    // Heavy Schedule-80 threaded barrel + hex couplings + perforated sleeve
    addCyl(g, 0.012, 0.013, 0.56, 12, M.steel, 0, 0.032, -0.36, Math.PI / 2);
    addCyl(g, 0.019, 0.019, 0.028, 8, rust, 0, 0.032, -0.15, Math.PI / 2);
    addCyl(g, 0.018, 0.018, 0.028, 8, rust, 0, 0.032, -0.44, Math.PI / 2);
    addCyl(g, 0.0068, 0.0068, 0.014, 8, M.bore, 0, 0.032, -0.642, Math.PI / 2);
    // Welded square receiver & rebar bolt crank handle
    addBox(g, 0.044, 0.052, 0.22, rust, 0, 0.026, -0.03);
    const bolt = new THREE.Group();
    bolt.position.set(0.026, 0.034, -0.01);
    addCyl(bolt, 0.006, 0.006, 0.046, 8, M.alloy, 0.018, -0.004, 0, 0, 0, Math.PI / 2);
    addCyl(bolt, 0.011, 0.011, 0.022, 8, rust, 0.042, -0.01, 0);
    g.add(bolt);
    actionParts.bolts.pipe_rifle = bolt;
    // Salvaged plank wood stock + duct-tape handguard wrap + rubber recoil pad
    addBox(g, 0.042, 0.088, 0.26, plank, 0, -0.012, 0.16, -0.08);
    addBox(g, 0.046, 0.098, 0.018, M.rubber ?? M.dark, 0, -0.02, 0.292);
    addBox(g, 0.048, 0.042, 0.28, plank, 0, 0.002, -0.26);
    addBox(g, 0.052, 0.046, 0.04, tape, 0, 0.002, -0.22);
    addBox(g, 0.052, 0.046, 0.04, tape, 0, 0.002, -0.34);
    // Exposed vertical scrap box mag
    addBox(g, 0.026, 0.092, 0.058, M.dark, 0, -0.042, -0.105, 0.08);
    // Aligned iron sights (sightlineY = 0.068)
    addBox(g, 0.01, 0.02, 0.012, M.dark, -0.01, 0.061, -0.105);
    addBox(g, 0.01, 0.02, 0.012, M.dark, 0.01, 0.061, -0.105);
    addBox(g, 0.006, 0.028, 0.008, M.dark, 0, 0.055, -0.58);
    addBox(g, 0.0045, 0.0045, 0.005, M.amberGlow, 0, 0.068, -0.58);
    models.pipe_rifle = g;
    sockets.pipe_rifle = {
      muzzleZ: -0.648, muzzleY: 0.032,
      optic: [0, 0.056, -0.04],
      underbarrel: [0, -0.024, -0.28],
      rail: [0.028, 0.026, -0.28],
      mag: [0, -0.052, -0.105],
      stock: [0, -0.012, 0.19],
    };
    poses.pipe_rifle = { ...riflePose, adsY: -0.068 };
  }

  // ── 24. Scrap Auto Pipe Carbine (5.56 side-fed perforated shroud carbine) ──
  {
    const g = new THREE.Group();
    const rust = new THREE.MeshStandardMaterial({ color: 0x564331, roughness: 0.85, metalness: 0.45 });
    const tape = new THREE.MeshStandardMaterial({ color: 0x7e8280, roughness: 0.72, metalness: 0.08 });
    const olive = new THREE.MeshStandardMaterial({ color: 0x4b5542, roughness: 0.78, metalness: 0.18 });
    // Perforated cooling shroud + barrel
    addCyl(g, 0.01, 0.01, 0.44, 12, M.steel, 0, 0.03, -0.28, Math.PI / 2);
    addCyl(g, 0.021, 0.021, 0.24, 12, rust, 0, 0.03, -0.24, Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      addBox(g, 0.044, 0.008, 0.024, M.bore, 0, 0.032, -0.16 - i * 0.048);
    }
    // Box receiver, side-mounted 5.56 curved mag, charging knob
    addBox(g, 0.048, 0.058, 0.24, M.dark, 0, 0.024, -0.02);
    addBox(g, 0.052, 0.016, 0.05, tape, 0, 0.024, -0.10);
    addBox(g, 0.11, 0.026, 0.052, olive, -0.072, 0.028, -0.115, 0, 0, 0.14); // side-fed Sten-style mag!
    const bolt = new THREE.Group();
    bolt.position.set(0.026, 0.034, -0.025);
    addCyl(bolt, 0.006, 0.006, 0.038, 8, M.alloy, 0.014, 0, 0, 0, 0, Math.PI / 2);
    g.add(bolt);
    actionParts.bolts.pipe_auto_carbine = bolt;
    // Wire loop stock + pistol grip + vertical scrap foregrip
    addCyl(g, 0.006, 0.006, 0.21, 8, M.alloy, 0, 0.03, 0.19, Math.PI / 2);
    addCyl(g, 0.006, 0.006, 0.21, 8, M.alloy, 0, -0.015, 0.19, Math.PI / 2);
    addBox(g, 0.022, 0.088, 0.016, M.rubber ?? M.dark, 0, 0.004, 0.295);
    addBox(g, 0.032, 0.108, 0.046, M.leather, 0, -0.048, 0.035, 0.22);
    addCyl(g, 0.013, 0.013, 0.082, 8, rust, 0, -0.034, -0.25);
    // Aligned peep rear & hooded front post (sightlineY = 0.076)
    const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.0024, 6, 12), M.dark);
    rearRing.position.set(0, 0.076, 0.02);
    g.add(rearRing);
    addBox(g, 0.006, 0.028, 0.008, M.dark, 0, 0.064, -0.40);
    addBox(g, 0.0045, 0.0045, 0.005, M.amberGlow, 0, 0.076, -0.40);
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0022, 6, 12), M.dark);
    hood.position.set(0, 0.074, -0.40);
    g.add(hood);
    models.pipe_auto_carbine = g;
    sockets.pipe_auto_carbine = {
      muzzleZ: -0.505, muzzleY: 0.03,
      optic: [0, 0.056, -0.02],
      underbarrel: [0, -0.028, -0.25],
      rail: [0.028, 0.026, -0.24],
      mag: [-0.072, 0.028, -0.115],
      stock: [0, 0.008, 0.19],
    };
    poses.pipe_auto_carbine = { ...riflePose, adsY: -0.076 };
  }

  // ── 25. Black-Powder Musket (long octagonal barrel, walnut stock, brass bands) ──
  {
    const g = new THREE.Group();
    const walnut = new THREE.MeshStandardMaterial({ color: 0x623b21, roughness: 0.78, metalness: 0.04 });
    // Long heavy octagonal iron barrel
    addCyl(g, 0.0135, 0.0165, 0.84, 8, M.dark, 0, 0.03, -0.44, Math.PI / 2);
    addCyl(g, 0.009, 0.009, 0.016, 8, M.bore, 0, 0.03, -0.862, Math.PI / 2);
    // Ramrod beneath barrel + 3 brass barrel bands
    addCyl(g, 0.004, 0.004, 0.78, 8, M.alloy, 0, 0.006, -0.43, Math.PI / 2);
    for (const bz of [-0.20, -0.44, -0.68]) {
      addBox(g, 0.036, 0.042, 0.018, M.brass, 0, 0.018, bz);
    }
    // Full-length walnut stock + brass buttplate + side percussion hammer lockplate
    addBox(g, 0.038, 0.034, 0.66, walnut, 0, 0.01, -0.32);
    addBox(g, 0.04, 0.088, 0.30, walnut, 0, -0.02, 0.15, -0.10);
    addBox(g, 0.042, 0.095, 0.014, M.brass, 0, -0.034, 0.302);
    addBox(g, 0.01, 0.034, 0.09, M.brass, 0.023, 0.016, -0.03); // brass lockplate
    addBox(g, 0.01, 0.036, 0.016, M.dark, 0.026, 0.036, -0.015, 0.38); // percussion hammer
    // Aligned brass bead front & shallow rear notch (sightlineY = 0.058)
    addBox(g, 0.012, 0.01, 0.012, M.brass, -0.009, 0.053, -0.16);
    addBox(g, 0.012, 0.01, 0.012, M.brass, 0.009, 0.053, -0.16);
    addBox(g, 0.005, 0.016, 0.006, M.brass, 0, 0.050, -0.74);
    addBox(g, 0.0045, 0.0045, 0.0045, M.amberGlow, 0, 0.058, -0.74);
    models.black_powder_musket = g;
    sockets.black_powder_musket = { muzzleZ: -0.865, muzzleY: 0.03, stock: [0, -0.02, 0.18] };
    poses.black_powder_musket = { ...riflePose, adsY: -0.058 };
  }

  return { models, sockets, poses, actionParts };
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
  const addDot = (radius: number, mat: THREE.Material, x: number, y: number, z: number, isReticle = false): void => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 6, 6), mat);
    m.position.set(x, y, z);
    if (isReticle) m.userData.isStaticReticle = true;
    g.add(m);
  };

  if (slot === 'optic') {
    if (id === 'opt_red_dot' || id === 'opt_t1_red_dot' || id === 'opt_t1_raised') {
      // Micro T1/T2-style TRUE HOLLOW enclosed red dot on a cleared riser mount (1.93" tall skyscraper option!)
      const isRaised193 = id === 'opt_t1_raised';
      const isT1 = id === 'opt_t1_red_dot' || isRaised193;
      const lensY = isRaised193 ? 0.052 : isT1 ? 0.040 : 0.036;
      const tubeR = isT1 ? 0.0155 : 0.0175;
      const innerR = isT1 ? 0.0128 : 0.0146;
      const tubeLen = isT1 ? 0.052 : 0.058;
      const halfL = tubeLen * 0.5;
      const riserH = lensY - tubeR - 0.002;
      addBox(g, 0.028, 0.008, 0.044, M.dark, 0, -0.004, 0); // clamp base
      if (isRaised193) {
        // Skeletonized 1.93" skyscraper riser (twin side pillars leaving lower pass-through cutout!)
        addBox(g, 0.0055, riserH, 0.034, M.dark, -0.009, riserH * 0.5, 0);
        addBox(g, 0.0055, riserH, 0.034, M.dark, 0.009, riserH * 0.5, 0);
        addBox(g, 0.024, 0.005, 0.036, M.steel, 0, riserH, 0); // upper saddle
        addBox(g, 0.024, 0.005, 0.036, M.steel, 0, 0.005, 0); // lower foot
        addCyl(g, 0.0052, 0.0052, 0.014, 8, M.brass, -0.018, -0.001, 0.008, 0, 0, Math.PI / 2);
        addCyl(g, 0.0052, 0.0052, 0.014, 8, M.brass, -0.018, -0.001, -0.010, 0, 0, Math.PI / 2);
      } else {
        addBox(g, 0.020, riserH + 0.002, 0.036, M.steel, 0, riserH * 0.5, 0); // raised riser pillar
        addCyl(g, 0.0055, 0.0055, 0.012, 8, M.brass, -0.018, -0.002, 0.004, 0, 0, Math.PI / 2); // cross-bolt thumbscrew
      }
      // Hollow outer shell (openEnded = true!) so shooter sees straight through the tube!
      const outerTube = new THREE.Mesh(new THREE.CylinderGeometry(tubeR, tubeR, tubeLen, 20, 1, true), M.dark);
      outerTube.rotation.x = Math.PI / 2;
      outerTube.position.set(0, lensY, 0);
      const innerTube = new THREE.Mesh(
        new THREE.CylinderGeometry(innerR, innerR, tubeLen, 20, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.85, metalness: 0.25, side: THREE.BackSide }),
      );
      innerTube.rotation.x = Math.PI / 2;
      innerTube.position.set(0, lensY, 0);
      const rearLip = new THREE.Mesh(new THREE.RingGeometry(innerR, tubeR, 20), M.steel);
      rearLip.position.set(0, lensY, halfL);
      const frontLip = new THREE.Mesh(new THREE.RingGeometry(innerR, tubeR, 20), M.steel);
      frontLip.rotation.y = Math.PI;
      frontLip.position.set(0, lensY, -halfL);
      rearLip.userData.skipAutoUV = true;
      frontLip.userData.skipAutoUV = true;
      g.add(outerTube, innerTube, rearLip, frontLip);
      // Hollow front & rear retaining bezel rings
      const rimR = (tubeR + innerR) * 0.5;
      const rearRim = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.0024, 8, 20), isT1 ? M.dark : M.steel);
      rearRim.position.set(0, lensY, halfL);
      const frontRim = new THREE.Mesh(new THREE.TorusGeometry(rimR + 0.0004, 0.0026, 8, 20), isT1 ? M.dark : M.steel);
      frontRim.position.set(0, lensY, -halfL);
      g.add(rearRim, frontRim);
      // Capped elevation & windage turrets + brightness dial (all strictly outside inner bore!)
      addCyl(g, 0.0056, 0.0056, 0.0075, 10, M.alloy, 0, lensY + tubeR + 0.003, -0.004);
      addCyl(g, 0.0054, 0.0054, 0.0075, 10, M.alloy, tubeR + 0.003, lensY, -0.004, 0, 0, Math.PI / 2);
      addCyl(g, 0.0064, 0.0064, 0.0085, 10, M.dark, -(tubeR + 0.003), lensY + 0.005, 0.007, 0, 0, Math.PI / 2);
      // Front/rear AR-coated transparent lenses + collimated reticle window (dot hides when shader active)
      const frontLens = new THREE.Mesh(new THREE.CircleGeometry(innerR - 0.0002, 20), M.glass);
      frontLens.position.set(0, lensY, -halfL + 0.0025);
      frontLens.userData.skipAutoUV = true;
      g.add(frontLens);
      const colSize = innerR * 1.98;
      addCollimatedLens(g, M, 'red_dot', colSize, colSize, lensY, halfL - 0.005, true);
      addDot(0.0017, M.redDot, 0, lensY, 0.002, true);
    } else if (id === 'opt_reflex_rmr') {
      // Open micro RMR reflex: low beveled plate, arched titanium shroud framing open window, emitter ledge & crisp green dot
      addBox(g, 0.028, 0.009, 0.046, M.dark, 0, -0.001, 0); // slightly raised mounting plate
      addCyl(g, 0.0028, 0.0028, 0.003, 6, M.alloy, -0.009, 0.004, 0.016); // left plate screw
      addCyl(g, 0.0028, 0.0028, 0.003, 6, M.alloy, 0.009, 0.004, 0.016); // right plate screw
      addBox(g, 0.014, 0.007, 0.014, M.polymer, 0, 0.007, 0.012); // rear diode emitter housing
      // Hollow arched protective hood frame (never blocks window!)
      addBox(g, 0.0036, 0.022, 0.012, M.steel, -0.013, 0.019, -0.014); // left upright
      addBox(g, 0.0036, 0.022, 0.012, M.steel, 0.013, 0.019, -0.014); // right upright
      addBox(g, 0.0296, 0.0036, 0.012, M.steel, 0, 0.031, -0.014); // top brow bar
      addCollimatedLens(g, M, 'rmr_green', 0.0224, 0.0204, 0.019, -0.0132, false); // clear collimated coated window
      addDot(0.0018, M.greenDot, 0, 0.019, -0.0108, true);
    } else if (id === 'opt_canted_irons') {
      addBox(g, 0.018, 0.008, 0.038, M.dark, 0.022, -0.004, 0, 0, 0, -0.78);
      addBox(g, 0.004, 0.018, 0.008, M.steel, 0.024, 0.008, -0.008, 0, 0, -0.78);
      addBox(g, 0.004, 0.018, 0.008, M.steel, 0.036, 0.004, -0.008, 0, 0, -0.78);
      addBox(g, 0.004, 0.012, 0.004, M.greenDot, 0.03, 0.008, -0.008, 0, 0, -0.78);
    } else if (id === 'opt_holo') {
      // Frontier EXPS3-style holographic sight: crisp blocky voxel housing, wide unobstructed window!
      const hOff = 0.012;
      // Stepped QD rail base + lever clamp
      addBox(g, 0.036, 0.009, 0.076, M.dark, 0, 0.001, 0.002);
      addBox(g, 0.006, 0.007, 0.026, M.steel, -0.020, 0.001, 0.004); // QD latch bar
      // Low-slung forward battery housing (strictly BELOW lens aperture so sightline is crystal clear!)
      addBox(g, 0.032, 0.012, 0.026, M.fdeTan, 0, 0.009 + hOff * 0.45, -0.029);
      addBox(g, 0.008, 0.009, 0.012, M.brass, 0.019, 0.009 + hOff * 0.45, -0.029); // blocky battery cap
      // Crisp lower window deck
      addBox(g, 0.042, 0.006, 0.046, M.polymer, 0, 0.006 + hOff, 0.008);
      // Outer aluminum protective hood (hollow U-arch framing wide glass!)
      addBox(g, 0.0055, 0.034, 0.046, M.dark, -0.022, 0.024 + hOff, 0.008);
      addBox(g, 0.0055, 0.034, 0.046, M.dark, 0.022, 0.024 + hOff, 0.008);
      addBox(g, 0.0495, 0.0055, 0.046, M.dark, 0, 0.041 + hOff, 0.008);
      // Subtle FDE accent stripes along sides of hood
      addBox(g, 0.002, 0.006, 0.040, M.fdeTan, -0.0255, 0.024 + hOff, 0.008);
      addBox(g, 0.002, 0.006, 0.040, M.fdeTan, 0.0255, 0.024 + hOff, 0.008);
      // Crisp blocky rear brightness/windage knobs on right cheek
      addBox(g, 0.006, 0.008, 0.008, M.alloy, 0.027, 0.017 + hOff, 0.014);
      addBox(g, 0.006, 0.008, 0.008, M.alloy, 0.027, 0.029 + hOff, 0.014);
      // Flush rear collimated reticle window (true NDC infinite-focus floating EOTech ring!)
      addCollimatedLens(g, M, 'holo', 0.038, 0.030, 0.0235 + hOff, 0.0285, false);
    } else if (id === 'opt_dot_amber') {
      // Sleek open-frame micro amber dot with horizontal stadia reticle
      addBox(g, 0.028, 0.008, 0.044, M.dark, 0, 0, 0);
      addBox(g, 0.0036, 0.026, 0.014, M.steel, -0.014, 0.017, -0.01);
      addBox(g, 0.0036, 0.026, 0.014, M.steel, 0.014, 0.017, -0.01);
      addBox(g, 0.0316, 0.0036, 0.014, M.steel, 0, 0.031, -0.01);
      addCyl(g, 0.0042, 0.0042, 0.008, 8, M.brass, 0.017, 0.008, 0.008, 0, 0, Math.PI / 2);
      addCollimatedLens(g, M, 'dot_amber', 0.025, 0.024, 0.0175, -0.009, false);
      addDot(0.0018, M.amberGlow, 0, 0.0175, -0.006, true);
    } else if (id === 'opt_holo_cyan') {
      // Armored dual-ring diamond cyan holographic sight
      const hOff = 0.012;
      addBox(g, 0.036, 0.009, 0.072, M.dark, 0, 0.001, 0);
      addBox(g, 0.042, 0.006, 0.048, M.polymer, 0, 0.006 + hOff, 0.006);
      addBox(g, 0.0052, 0.034, 0.048, M.steel, -0.022, 0.024 + hOff, 0.006);
      addBox(g, 0.0052, 0.034, 0.048, M.steel, 0.022, 0.024 + hOff, 0.006);
      addBox(g, 0.049, 0.0052, 0.048, M.steel, 0, 0.041 + hOff, 0.006);
      addBox(g, 0.0022, 0.007, 0.040, M.cyanOled, -0.0255, 0.024 + hOff, 0.006);
      addBox(g, 0.0022, 0.007, 0.040, M.cyanOled, 0.0255, 0.024 + hOff, 0.006);
      addCollimatedLens(g, M, 'holo_cyan', 0.038, 0.030, 0.0235 + hOff, 0.027, false);
    } else if (id === 'opt_reflex_tpost') {
      // Wide-window tactical green T-post reflex optic
      addBox(g, 0.034, 0.009, 0.056, M.dark, 0, 0, 0);
      addBox(g, 0.034, 0.006, 0.022, M.olive, 0, 0.007, 0.015);
      addBox(g, 0.0042, 0.028, 0.022, M.olive, -0.017, 0.022, -0.01);
      addBox(g, 0.0042, 0.028, 0.022, M.olive, 0.017, 0.022, -0.01);
      addBox(g, 0.038, 0.0042, 0.022, M.olive, 0, 0.037, -0.01);
      addCollimatedLens(g, M, 'reflex_tpost', 0.030, 0.026, 0.022, -0.009, false);
      addDot(0.0018, M.greenDot, 0, 0.022, -0.006, true);
    } else if (id === 'opt_holo_delta') {
      // Coyote-tan delta-triangle armored holosight
      const hOff = 0.011;
      addBox(g, 0.036, 0.009, 0.072, M.fdeTan, 0, 0.001, 0);
      addBox(g, 0.042, 0.006, 0.046, M.fdeTan, 0, 0.006 + hOff, 0.006);
      addBox(g, 0.0055, 0.032, 0.046, M.fdeTan, -0.021, 0.023 + hOff, 0.006);
      addBox(g, 0.0055, 0.032, 0.046, M.fdeTan, 0.021, 0.023 + hOff, 0.006);
      addBox(g, 0.0475, 0.0055, 0.046, M.fdeTan, 0, 0.039 + hOff, 0.006);
      addBox(g, 0.026, 0.01, 0.022, M.dark, 0, 0.009 + hOff * 0.4, -0.026);
      addCollimatedLens(g, M, 'holo_delta', 0.036, 0.028, 0.0225 + hOff, 0.026, false);
    } else if (id === 'opt_scrap_red_dot') {
      // Makeshift bent sheet-metal & duct-tape collimated reflex dot
      const tapeMat = new THREE.MeshStandardMaterial({ color: 0x868a86, roughness: 0.72, metalness: 0.08 });
      const rustMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.88, metalness: 0.45 });
      addBox(g, 0.032, 0.008, 0.056, rustMat, 0, 0, 0);
      addBox(g, 0.036, 0.007, 0.018, tapeMat, 0, 0.002, 0.016);
      addBox(g, 0.004, 0.028, 0.034, rustMat, -0.016, 0.018, -0.004, 0, 0, -0.06);
      addBox(g, 0.004, 0.028, 0.034, rustMat, 0.016, 0.018, -0.004, 0, 0, 0.05);
      addBox(g, 0.035, 0.004, 0.034, rustMat, 0, 0.032, -0.004);
      addBox(g, 0.008, 0.008, 0.014, M.dark, 0, 0.007, 0.020);
      addCollimatedLens(g, M, 'scrap_red_dot', 0.028, 0.024, 0.018, 0.010, false);
      addDot(0.002, M.redDot, 0, 0.018, 0.012, true);
    } else if (id === 'opt_prism_2x' || id === 'opt_scout_3x_long') {
      const isScout = id === 'opt_scout_3x_long';
      const oz = isScout ? -0.04 : 0;
      const rearZ = oz + (isScout ? 0.082 : 0.056);
      const frontZ = oz - (isScout ? 0.082 : 0.056);
      const py = 0.034;
      addBox(g, 0.028, 0.012, 0.08, M.dark, 0, 0.000, oz);
      addCyl(g, 0.0045, 0.0045, 0.014, 8, M.brass, -0.017, 0.000, oz - 0.02, 0, 0, Math.PI / 2); // cross-bolt
      addCyl(g, 0.0045, 0.0045, 0.014, 8, M.brass, -0.017, 0.000, oz + 0.02, 0, 0, Math.PI / 2);
      addBox(g, 0.02, 0.026, 0.018, M.steel, 0, 0.012, oz - 0.024);
      addBox(g, 0.02, 0.026, 0.018, M.steel, 0, 0.012, oz + 0.024);
      addCyl(g, isScout ? 0.0185 : 0.0195, isScout ? 0.0165 : 0.0175, isScout ? 0.165 : 0.115, 16, isScout ? M.steel : M.alloy, 0, py, oz, Math.PI / 2);
      const rearRing = new THREE.Mesh(new THREE.TorusGeometry(isScout ? 0.0185 : 0.0195, 0.003, 8, 18), M.dark);
      rearRing.position.set(0, py, rearZ);
      const frontRing = new THREE.Mesh(new THREE.TorusGeometry(isScout ? 0.0165 : 0.0175, 0.0028, 8, 18), M.dark);
      frontRing.position.set(0, py, frontZ);
      g.add(rearRing, frontRing);
      // Knurled turrets + brass cap screws
      addCyl(g, 0.007, 0.007, 0.012, 12, M.alloy, 0, py + 0.021, oz);
      addCyl(g, 0.0068, 0.0068, 0.012, 12, M.alloy, 0.021, py, oz, 0, 0, Math.PI / 2);
      addPipOcularLens(g, M, 0.0155, py, rearZ + 0.0044);
      addCyl(g, 0.0165, 0.0165, 0.002, 14, M.glass, 0, py, frontZ - 0.003, Math.PI / 2);
    } else if (id === 'opt_acog_4x') {
      // Forged ACOG 4x prism body on raised mount clearing front sight posts cleanly
      const py = 0.036;
      addBox(g, 0.028, 0.026, 0.095, M.dark, 0, 0.009, 0);
      addCyl(g, 0.005, 0.005, 0.014, 8, M.brass, -0.018, 0.002, -0.028, 0, 0, Math.PI / 2);
      addCyl(g, 0.005, 0.005, 0.014, 8, M.brass, -0.018, 0.002, 0.028, 0, 0, Math.PI / 2);
      addCyl(g, 0.019, 0.017, 0.145, 16, M.olive, 0, py, -0.01, Math.PI / 2);
      addCyl(g, 0.0235, 0.019, 0.046, 16, M.dark, 0, py, -0.088, Math.PI / 2);
      const rearRim = new THREE.Mesh(new THREE.TorusGeometry(0.0175, 0.0032, 8, 18), M.dark);
      rearRim.position.set(0, py, 0.064);
      g.add(rearRim);
      // Glowing fiber-optic rod + clamp rings
      addCyl(g, 0.0032, 0.0032, 0.072, 8, M.redDot, 0, py + 0.020, -0.02, Math.PI / 2);
      addBox(g, 0.013, 0.008, 0.01, M.dark, 0, py + 0.018, 0.012);
      addBox(g, 0.013, 0.008, 0.01, M.dark, 0, py + 0.018, -0.052);
      addCyl(g, 0.0068, 0.0068, 0.012, 12, M.alloy, 0.021, py, -0.01, 0, 0, Math.PI / 2);
      addPipOcularLens(g, M, 0.0155, py, 0.0662);
      addCyl(g, 0.0195, 0.0195, 0.002, 14, M.glass, 0, py, -0.109, Math.PI / 2);
    } else if (id === 'opt_lpvo_6x') {
      // Precision 1-6x LPVO on raised cantilevered twin-ring mount
      const py = 0.036;
      addBox(g, 0.028, 0.012, 0.115, M.dark, 0, 0.000, -0.01);
      for (const rz of [-0.05, 0.03]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0042, 8, 18), M.steel);
        ring.position.set(0, py, rz);
        g.add(ring);
        addBox(g, 0.026, 0.024, 0.016, M.steel, 0, 0.014, rz);
        addCyl(g, 0.0038, 0.0038, 0.012, 6, M.brass, -0.017, 0.012, rz, 0, 0, Math.PI / 2);
      }
      addCyl(g, 0.0155, 0.0155, 0.25, 16, M.dark, 0, py, -0.02, Math.PI / 2);
      addCyl(g, 0.0225, 0.0165, 0.052, 16, M.steel, 0, py, 0.095, Math.PI / 2);
      addCyl(g, 0.0195, 0.016, 0.054, 16, M.steel, 0, py, -0.135, Math.PI / 2);
      const rearRim = new THREE.Mesh(new THREE.TorusGeometry(0.0205, 0.003, 8, 18), M.dark);
      rearRim.position.set(0, py, 0.121);
      g.add(rearRim);
      addBox(g, 0.006, 0.024, 0.008, M.brass, 0.019, py + 0.015, 0.072, 0, 0, -0.65); // magnification throw lever
      addCyl(g, 0.009, 0.009, 0.017, 12, M.brass, 0, py + 0.021, -0.01); // elevation turret
      addCyl(g, 0.0085, 0.0085, 0.015, 12, M.brass, 0.021, py, -0.01, 0, 0, Math.PI / 2); // windage turret
      addPipOcularLens(g, M, 0.0185, py, 0.1232);
      addCyl(g, 0.017, 0.017, 0.002, 14, M.glass, 0, py, -0.159, Math.PI / 2);
    } else if (id === 'opt_sniper_8x' || id === 'opt_sniper_12x_mil') {
      const is12 = id === 'opt_sniper_12x_mil';
      const len = is12 ? 0.35 : 0.29;
      const rearZ = 0.142 + (is12 ? 0.03 : 0);
      const py = 0.038;
      addCyl(g, 0.0168, 0.0168, len, 16, M.dark, 0, py, -0.03, Math.PI / 2);
      addCyl(g, is12 ? 0.03 : 0.027, 0.0185, is12 ? 0.125 : 0.095, 16, M.dark, 0, py, -0.19 - (is12 ? 0.04 : 0), Math.PI / 2);
      const bellRim = new THREE.Mesh(new THREE.TorusGeometry(is12 ? 0.029 : 0.026, 0.0032, 8, 18), M.alloy);
      bellRim.position.set(0, py, -0.252 - (is12 ? 0.04 : 0));
      g.add(bellRim);
      addCyl(g, 0.0215, 0.0175, 0.058, 16, M.steel, 0, py, 0.115 + (is12 ? 0.03 : 0), Math.PI / 2);
      const rearRim = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0032, 8, 18), M.rubber ?? M.dark);
      rearRim.position.set(0, py, rearZ);
      g.add(rearRim);
      addCyl(g, 0.0115, 0.0115, 0.022, 14, M.alloy, 0, py + 0.023, -0.02); // elevation turret
      addCyl(g, 0.006, 0.006, 0.005, 8, M.brass, 0, py + 0.036, -0.02); // turret cap badge
      addCyl(g, 0.0115, 0.0115, 0.019, 14, M.alloy, 0.024, py, -0.02, 0, 0, Math.PI / 2); // windage turret
      addCyl(g, 0.01, 0.01, 0.015, 12, M.alloy, -0.023, py, -0.02, 0, 0, Math.PI / 2); // parallax drum
      addPipOcularLens(g, M, 0.0182, py, rearZ + 0.0048);
      addCyl(g, is12 ? 0.026 : 0.023, is12 ? 0.026 : 0.023, 0.002, 14, M.glass, 0, py, -0.252 - (is12 ? 0.04 : 0), Math.PI / 2);
      for (const rz of [-0.085, 0.045]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0195, 0.0044, 8, 18), M.steel);
        ring.position.set(0, py, rz);
        g.add(ring);
        addBox(g, 0.028, 0.028, 0.018, M.steel, 0, 0.012, rz);
        addCyl(g, 0.0038, 0.0038, 0.014, 6, M.brass, -0.018, 0.010, rz, 0, 0, Math.PI / 2);
      }
    } else if (id === 'opt_nv_ranger' || id === 'opt_thermal_flir' || id === 'opt_bm_holo_thermal') {
      const isThermal = id === 'opt_thermal_flir';
      const isBm = id === 'opt_bm_holo_thermal';
      const rearZ = isBm ? 0.091 : 0.115;
      const py = 0.036;
      addBox(g, 0.032, 0.016, 0.14, M.dark, 0, 0.002, -0.02);
      addCyl(g, 0.005, 0.005, 0.014, 8, M.brass, -0.019, 0.000, -0.05, 0, 0, Math.PI / 2);
      addCyl(g, 0.005, 0.005, 0.014, 8, M.brass, -0.019, 0.000, 0.02, 0, 0, Math.PI / 2);
      const bodyLen = isBm ? 0.125 : 0.185;
      const bodyMat = isBm ? M.dark : isThermal ? M.polymer : M.olive;
      addCyl(g, 0.0225, 0.0225, bodyLen, 16, bodyMat, 0, py, -0.015, Math.PI / 2);
      addBox(g, 0.032, 0.020, bodyLen * 0.82, M.dark, 0, py - 0.022, -0.015);
      // Cooling heatsink rings along thermal/NV housing
      for (let k = -2; k <= 2; k++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.0235, 0.0022, 6, 16), M.alloy);
        rib.position.set(0, py, -0.018 + k * 0.018);
        g.add(rib);
      }
      addCyl(g, 0.027, 0.023, 0.072, 16, isBm ? M.alloy : M.dark, 0, py, isBm ? -0.105 : -0.135, Math.PI / 2);
      addCyl(g, 0.022, 0.022, 0.004, 14, M.glass, 0, py, isBm ? -0.142 : -0.172, Math.PI / 2);
      addCyl(g, 0.0185, 0.021, 0.044, 16, M.dark, 0, py, isBm ? 0.068 : 0.092, Math.PI / 2);
      const eyecup = new THREE.Mesh(new THREE.TorusGeometry(0.0182, 0.0036, 8, 18), M.rubber ?? M.polymer);
      eyecup.position.set(0, py, rearZ);
      g.add(eyecup);
      addPipOcularLens(g, M, 0.0165, py, rearZ + 0.0022);
      addBox(g, 0.014, 0.012, 0.032, isBm ? M.brass : M.alloy, 0.024, py + 0.014, -0.008);
      addDot(0.0028, (isThermal || isBm) ? M.amberGlow : M.greenDot, 0.024, py + 0.022, 0.006);
      if (isBm) {
        addBox(g, 0.046, 0.006, 0.052, M.brass, 0, py + 0.026, -0.01);
        addCyl(g, 0.009, 0.009, 0.028, 10, M.steel, -0.034, py - 0.002, -0.02, 0, 0, Math.PI / 2);
      }
    } else if (id === 'opt_reflex_green') {
      const gy = 0.024;
      addBox(g, 0.028, 0.012, 0.048, M.dark, 0, 0.001, 0);
      addCyl(g, 0.0028, 0.0028, 0.003, 6, M.brass, -0.009, 0.007, 0.016);
      addCyl(g, 0.0028, 0.0028, 0.003, 6, M.brass, 0.009, 0.007, 0.016);
      addBox(g, 0.016, 0.008, 0.016, M.polymer, 0, 0.010, 0.014);
      addBox(g, 0.004, 0.024, 0.012, M.alloy, -0.014, gy, -0.013);
      addBox(g, 0.004, 0.024, 0.012, M.alloy, 0.014, gy, -0.013);
      addBox(g, 0.032, 0.004, 0.012, M.alloy, 0, gy + 0.012, -0.013);
      addCollimatedLens(g, M, 'reflex_green', 0.024, 0.022, gy, -0.0115, false);
      addDot(0.0022, M.greenDot, 0, gy, -0.0105, true);
    } else if (id === 'opt_hunting_scope_6x') {
      const py = 0.036;
      addBox(g, 0.026, 0.012, 0.11, M.dark, 0, 0.000, -0.01);
      for (const rz of [-0.048, 0.032]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0175, 0.004, 8, 18), M.steel);
        ring.position.set(0, py, rz);
        g.add(ring);
        addBox(g, 0.024, 0.024, 0.016, M.steel, 0, 0.014, rz);
        addCyl(g, 0.0036, 0.0036, 0.012, 6, M.brass, -0.016, 0.012, rz, 0, 0, Math.PI / 2);
      }
      addCyl(g, 0.015, 0.015, 0.24, 16, M.dark, 0, py, -0.02, Math.PI / 2);
      addCyl(g, 0.022, 0.0155, 0.06, 16, M.dark, 0, py, -0.15, Math.PI / 2);
      addCyl(g, 0.0185, 0.0155, 0.046, 16, M.dark, 0, py, 0.105, Math.PI / 2);
      const bRing = new THREE.Mesh(new THREE.TorusGeometry(0.0225, 0.0022, 6, 18), M.brass);
      bRing.position.set(0, py, -0.178);
      const rRing = new THREE.Mesh(new THREE.TorusGeometry(0.0178, 0.0026, 8, 18), M.brass);
      rRing.position.set(0, py, 0.128);
      g.add(bRing, rRing);
      addCyl(g, 0.008, 0.008, 0.015, 12, M.brass, 0, py + 0.019, -0.012);
      addCyl(g, 0.008, 0.008, 0.013, 12, M.brass, 0.02, py, -0.012, 0, 0, Math.PI / 2);
      addCyl(g, 0.019, 0.019, 0.002, 12, M.glass, 0, py, -0.176, Math.PI / 2);
      addPipOcularLens(g, M, 0.016, py, 0.1302);
    } else if (id === 'opt_cobra_reflex') {
      const gy = 0.029;
      addBox(g, 0.026, 0.012, 0.056, M.dark, 0, 0.004, 0);
      addBox(g, 0.028, 0.006, 0.044, M.steel, 0, 0.013, -0.004);
      addBox(g, 0.004, 0.028, 0.014, M.dark, -0.014, gy, -0.014);
      addBox(g, 0.004, 0.028, 0.014, M.dark, 0.014, gy, -0.014);
      addBox(g, 0.032, 0.004, 0.014, M.dark, 0, gy + 0.014, -0.014);
      addCyl(g, 0.005, 0.005, 0.014, 8, M.brass, -0.016, 0.006, 0.012, 0, 0, Math.PI / 2);
      addCollimatedLens(g, M, 'dot_amber', 0.024, 0.024, gy, -0.013, false);
      addDot(0.0022, M.redDot, 0, gy, -0.012, true);
    } else if (id === 'opt_elcan_1_4x') {
      const py = 0.038;
      const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x6c5a3e, roughness: 0.42, metalness: 0.65 });
      addBox(g, 0.032, 0.014, 0.112, M.dark, 0, 0.002, -0.006);
      addBox(g, 0.028, 0.026, 0.088, M.dark, 0, 0.018, -0.006);
      addCyl(g, 0.019, 0.018, 0.128, 16, bronzeMat, 0, py, -0.008, Math.PI / 2);
      addCyl(g, 0.023, 0.019, 0.032, 16, bronzeMat, 0, py, -0.082, Math.PI / 2);
      addCyl(g, 0.0205, 0.0185, 0.026, 16, M.dark, 0, py, 0.062, Math.PI / 2);
      addBox(g, 0.022, 0.008, 0.012, M.rubber ?? M.dark, 0, py + 0.022, 0.012); // throw lever
      addCyl(g, 0.018, 0.018, 0.002, 12, M.glass, 0, py, -0.097, Math.PI / 2);
      addPipOcularLens(g, M, 0.016, py, 0.076);
    }
  } else if (slot === 'muzzle') {
    if (id === 'muz_oil_can_supp') {
      addCyl(g, 0.03, 0.03, 0.155, 16, M.orangeOil, 0, 0, -0.078, Math.PI / 2);
      addCyl(g, 0.016, 0.016, 0.026, 10, M.brass, 0, 0, -0.006, Math.PI / 2);
      addCyl(g, 0.024, 0.024, 0.01, 14, M.dark, 0, 0, -0.155, Math.PI / 2);
      addCyl(g, 0.011, 0.011, 0.005, 10, M.bore, 0, 0, -0.16, Math.PI / 2);
      for (const rz of [-0.032, -0.078, -0.124]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0308, 0.002, 6, 16), M.dark);
        ring.position.set(0, 0, rz);
        g.add(ring);
      }
      addBox(g, 0.062, 0.012, 0.036, M.alloy, 0, 0, -0.078); // oil filter band label
    } else if (id === 'muz_machined_supp' || id === 'muz_pbs1_supp' || id === 'muz_monolithic_supp' || id === 'muz_bm_titanium_can') {
      const isMono = id === 'muz_monolithic_supp';
      const isPbs = id === 'muz_pbs1_supp';
      const isTi = id === 'muz_bm_titanium_can';
      const rad = isPbs ? 0.026 : isTi ? 0.021 : isMono ? 0.022 : 0.02;
      const len = isMono ? 0.28 : isTi ? 0.24 : isPbs ? 0.21 : 0.22;
      addCyl(g, rad, rad, len, 16, isTi ? M.stainless : isPbs ? M.olive : M.dark, 0, 0, -len * 0.5, Math.PI / 2);
      addCyl(g, rad * 0.78, rad * 0.78, 0.02, 12, M.brass, 0, 0, -0.008, Math.PI / 2); // threaded collar
      addCyl(g, 0.0095, 0.0095, 0.005, 10, M.bore, 0, 0, -len - 0.001, Math.PI / 2);
      for (let b = 0; b < (isMono ? 5 : isTi ? 4 : 3); b++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad + 0.0008, 0.002, 6, 16), isTi ? M.brass : M.alloy);
        ring.position.set(0, 0, -0.036 - b * 0.05);
        g.add(ring);
      }
      // Subtle knurled endcap bezel
      const cap = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.76, 0.0024, 6, 14), M.alloy);
      cap.position.set(0, 0, -len);
      g.add(cap);
    } else if (id === 'muz_comp' || id === 'muz_comp_heavy' || id === 'muz_linear_comp') {
      const isHeavy = id === 'muz_comp_heavy';
      const isLin = id === 'muz_linear_comp';
      if (isLin) {
        addCyl(g, 0.018, 0.018, 0.072, 12, M.dark, 0, 0, -0.036, Math.PI / 2);
        addCyl(g, 0.015, 0.015, 0.012, 10, M.alloy, 0, 0, -0.008, Math.PI / 2);
        for (let f = 0; f < 3; f++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0184, 0.0016, 6, 12), M.brass);
          ring.position.set(0, 0, -0.022 - f * 0.016);
          g.add(ring);
        }
        addCyl(g, 0.012, 0.012, 0.006, 10, M.bore, 0, 0, -0.073, Math.PI / 2);
      } else {
        addCyl(g, 0.013, 0.013, 0.016, 8, M.brass, 0, 0, -0.006, Math.PI / 2); // crush washer collar
        addBox(g, isHeavy ? 0.032 : 0.024, isHeavy ? 0.028 : 0.024, isHeavy ? 0.078 : 0.058, M.steel, 0, 0, isHeavy ? -0.042 : -0.032);
        addBox(g, isHeavy ? 0.036 : 0.028, 0.01, 0.012, M.bore, 0, 0, -0.032);
        addBox(g, isHeavy ? 0.036 : 0.028, 0.008, 0.01, M.bore, 0, 0, -0.054);
        addBox(g, 0.012, isHeavy ? 0.031 : 0.027, 0.014, M.bore, 0, 0, -0.042); // top bleed port
      }
    } else if (id === 'muz_brake') {
      addCyl(g, 0.014, 0.014, 0.014, 8, M.brass, 0, 0, -0.005, Math.PI / 2);
      addBox(g, 0.038, 0.028, 0.074, M.alloy, 0, 0, -0.04);
      addBox(g, 0.042, 0.016, 0.013, M.bore, 0, 0, -0.024);
      addBox(g, 0.042, 0.016, 0.013, M.bore, 0, 0, -0.054);
      addCyl(g, 0.01, 0.01, 0.005, 8, M.bore, 0, 0, -0.078, Math.PI / 2);
    } else if (id === 'muz_breach_spike') {
      addCyl(g, 0.019, 0.016, 0.068, 12, M.dark, 0, 0, -0.034, Math.PI / 2);
      addCyl(g, 0.017, 0.017, 0.012, 10, M.brass, 0, 0, -0.006, Math.PI / 2);
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        addBox(g, 0.005, 0.005, 0.022, M.stainless, Math.cos(a) * 0.0165, Math.sin(a) * 0.0165, -0.073);
      }
      addCyl(g, 0.012, 0.012, 0.005, 8, M.bore, 0, 0, -0.07, Math.PI / 2);
    } else if (id === 'muz_flash_hider') {
      addCyl(g, 0.015, 0.013, 0.062, 10, M.dark, 0, 0, -0.031, Math.PI / 2);
      addCyl(g, 0.0135, 0.0135, 0.012, 8, M.brass, 0, 0, -0.006, Math.PI / 2);
      // Birdcage prong vents
      for (let p = 0; p < 4; p++) {
        const a = (p / 4) * Math.PI * 2 + Math.PI * 0.25;
        addBox(g, 0.0045, 0.0045, 0.034, M.bore, Math.cos(a) * 0.0135, Math.sin(a) * 0.0135, -0.04);
      }
      addCyl(g, 0.01, 0.01, 0.006, 8, M.bore, 0, 0, -0.063, Math.PI / 2);
    } else if (id === 'muz_choke') {
      addCyl(g, 0.0175, 0.0185, 0.068, 12, M.brass, 0, 0, -0.034, Math.PI / 2);
      const cRing = new THREE.Mesh(new THREE.TorusGeometry(0.0182, 0.002, 6, 12), M.dark);
      cRing.position.set(0, 0, -0.056);
      g.add(cRing);
      addCyl(g, 0.011, 0.011, 0.005, 10, M.bore, 0, 0, -0.069, Math.PI / 2);
    } else if (id === 'muz_scrap_pipe_brake') {
      const rustMat = new THREE.MeshStandardMaterial({ color: 0x62442e, roughness: 0.88, metalness: 0.48 });
      addCyl(g, 0.016, 0.016, 0.02, 8, M.brass, 0, 0, -0.006, Math.PI / 2);
      addBox(g, 0.034, 0.026, 0.068, rustMat, 0, 0, -0.038);
      addBox(g, 0.038, 0.012, 0.01, M.bore, 0, 0, -0.024);
      addBox(g, 0.038, 0.012, 0.01, M.bore, 0, 0, -0.052);
      addCyl(g, 0.01, 0.01, 0.005, 8, M.bore, 0, 0, -0.072, Math.PI / 2);
    } else if (id === 'muz_tin_can_supp') {
      const tinMat = new THREE.MeshStandardMaterial({ color: 0x7c7970, roughness: 0.56, metalness: 0.62 });
      const tapeMat = new THREE.MeshStandardMaterial({ color: 0x868a86, roughness: 0.72, metalness: 0.08 });
      addCyl(g, 0.026, 0.026, 0.16, 14, tinMat, 0, 0, -0.082, Math.PI / 2);
      addCyl(g, 0.028, 0.028, 0.022, 12, tapeMat, 0, 0, -0.022, Math.PI / 2);
      addCyl(g, 0.028, 0.028, 0.022, 12, tapeMat, 0, 0, -0.135, Math.PI / 2);
      addCyl(g, 0.010, 0.010, 0.005, 10, M.bore, 0, 0, -0.162, Math.PI / 2);
    } else if (id === 'muz_duckbill_choke') {
      addCyl(g, 0.016, 0.016, 0.018, 10, M.brass, 0, 0, -0.006, Math.PI / 2);
      addBox(g, 0.054, 0.02, 0.072, M.steel, 0, 0, -0.038);
      addBox(g, 0.046, 0.012, 0.006, M.bore, 0, 0, -0.075);
      addBox(g, 0.058, 0.006, 0.012, M.dark, 0, 0, -0.032);
    } else if (id === 'muz_tank_brake') {
      addCyl(g, 0.015, 0.015, 0.018, 8, M.brass, 0, 0, -0.006, Math.PI / 2);
      addBox(g, 0.054, 0.034, 0.092, M.steel, 0, 0, -0.048);
      addBox(g, 0.058, 0.018, 0.016, M.bore, 0, 0, -0.03);
      addBox(g, 0.058, 0.018, 0.016, M.bore, 0, 0, -0.064);
      addCyl(g, 0.012, 0.012, 0.006, 8, M.bore, 0, 0, -0.096, Math.PI / 2);
    } else if (id === 'muz_osprey_can') {
      addCyl(g, 0.016, 0.016, 0.022, 10, M.brass, 0, 0, -0.006, Math.PI / 2);
      // Eccentric rectangular body offset downward so iron sights remain visible
      addBox(g, 0.032, 0.044, 0.21, M.dark, 0, -0.012, -0.112);
      addBox(g, 0.035, 0.006, 0.018, M.alloy, 0, -0.012, -0.04);
      addBox(g, 0.035, 0.006, 0.018, M.alloy, 0, -0.012, -0.185);
      addCyl(g, 0.009, 0.009, 0.006, 10, M.bore, 0, 0, -0.218, Math.PI / 2);
    }
  } else if (slot === 'underbarrel') {
    if (id === 'und_angled_grip' || id === 'und_bm_carbon_grip') {
      const isCarbon = id === 'und_bm_carbon_grip';
      addBox(g, 0.026, 0.01, 0.094, isCarbon ? M.alloy : M.steel, 0, 0.002, 0);
      addCyl(g, 0.0038, 0.0038, 0.03, 6, M.brass, 0, 0.001, -0.028, 0, 0, Math.PI / 2); // rail cross-bolt
      addCyl(g, 0.0038, 0.0038, 0.03, 6, M.brass, 0, 0.001, 0.028, 0, 0, Math.PI / 2);
      addBox(g, 0.026, 0.036, 0.096, isCarbon ? (M.carbon ?? M.dark) : (M.rubber ?? M.polymer), 0, -0.018, 0, 0.28);
      for (let r = -1; r <= 1; r++) {
        addBox(g, 0.029, 0.006, 0.01, isCarbon ? M.brass : M.alloy, 0, -0.017, r * 0.026, 0.28);
      }
    } else if (id === 'und_handstop_rail') {
      addBox(g, 0.024, 0.012, 0.074, M.alloy, 0, -0.004, 0);
      addCyl(g, 0.0036, 0.0036, 0.028, 6, M.brass, 0, -0.004, 0.014, 0, 0, Math.PI / 2);
      addBox(g, 0.022, 0.03, 0.016, M.rubber ?? M.dark, 0, -0.019, -0.026, -0.35);
    } else if (id === 'und_stubby_grip') {
      addBox(g, 0.026, 0.011, 0.04, M.steel, 0, 0, 0);
      addCyl(g, 0.0038, 0.0038, 0.03, 6, M.brass, 0, 0, 0, 0, 0, Math.PI / 2);
      addCyl(g, 0.015, 0.017, 0.056, 12, M.rubber ?? M.polymer, 0, -0.029, 0);
      addCyl(g, 0.018, 0.018, 0.009, 10, M.alloy, 0, -0.058, 0); // knurled bottom cap
    } else if (id === 'und_vertical_grip' || id === 'und_laser_grip') {
      addBox(g, 0.026, 0.011, 0.042, M.steel, 0, 0, 0);
      addCyl(g, 0.0038, 0.0038, 0.03, 6, M.brass, 0, 0, 0, 0, 0, Math.PI / 2);
      addCyl(g, 0.015, 0.0165, 0.092, 12, M.rubber ?? M.polymer, 0, -0.046, 0);
      addCyl(g, 0.0175, 0.0175, 0.009, 10, M.alloy, 0, -0.092, 0);
      for (let gRing = 0; gRing < 3; gRing++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0162, 0.0018, 6, 12), M.dark);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0, -0.025 - gRing * 0.022, 0);
        g.add(ring);
      }
      if (id === 'und_laser_grip') {
        addBox(g, 0.026, 0.022, 0.048, M.olive, 0, -0.016, -0.032);
        addCyl(g, 0.008, 0.008, 0.008, 8, M.amberGlow, 0, -0.016, -0.058, Math.PI / 2);
      }
    } else if (id === 'und_bipod' || id === 'und_heavy_monopod') {
      const isMono = id === 'und_heavy_monopod';
      addBox(g, 0.034, 0.018, 0.044, M.steel, 0, -0.006, 0);
      addCyl(g, 0.0042, 0.0042, 0.038, 6, M.brass, 0, -0.006, 0, 0, 0, Math.PI / 2);
      if (isMono) {
        addCyl(g, 0.0085, 0.0072, 0.16, 10, M.dark, 0, -0.08, 0);
        addCyl(g, 0.012, 0.012, 0.018, 8, M.brass, 0, -0.06, 0); // twist collar
        addBox(g, 0.024, 0.01, 0.024, M.rubber ?? M.alloy, 0, -0.16, 0);
      } else {
        addCyl(g, 0.0062, 0.0052, 0.19, 10, M.dark, -0.022, -0.02, -0.08, Math.PI / 2.2, 0, 0.2);
        addCyl(g, 0.0062, 0.0052, 0.19, 10, M.dark, 0.022, -0.02, -0.08, Math.PI / 2.2, 0, -0.2);
        addCyl(g, 0.0085, 0.0085, 0.016, 8, M.rubber ?? M.polymer, -0.036, -0.038, -0.17, Math.PI / 2.2, 0, 0.2); // rubber foot L
        addCyl(g, 0.0085, 0.0085, 0.016, 8, M.rubber ?? M.polymer, 0.036, -0.038, -0.17, Math.PI / 2.2, 0, -0.2); // rubber foot R
      }
    } else if (id === 'und_sling') {
      addBox(g, 0.014, 0.009, 0.34, M.olive, -0.032, -0.012, 0.18);
      addBox(g, 0.018, 0.014, 0.022, M.brass, -0.032, -0.012, 0.02); // sling buckle
      addBox(g, 0.018, 0.014, 0.022, M.brass, -0.032, -0.012, 0.32); // rear swivel buckle
    } else if (id === 'und_rebar_grip') {
      const tapeMat = new THREE.MeshStandardMaterial({ color: 0x868a86, roughness: 0.72, metalness: 0.08 });
      const rustMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.88, metalness: 0.45 });
      addBox(g, 0.026, 0.012, 0.042, rustMat, 0, 0, 0);
      addCyl(g, 0.012, 0.013, 0.09, 10, rustMat, 0, -0.046, 0);
      addCyl(g, 0.0145, 0.0145, 0.042, 10, tapeMat, 0, -0.046, 0);
    } else if (id === 'und_bow_stab') {
      addCyl(g, 0.009, 0.009, 0.24, 12, M.carbon ?? M.dark, 0, 0, -0.12, Math.PI / 2);
      addCyl(g, 0.014, 0.014, 0.026, 12, M.olive, 0, 0, -0.22, Math.PI / 2);
      addCyl(g, 0.018, 0.018, 0.028, 12, M.brass, 0, 0, -0.248, Math.PI / 2);
      addCyl(g, 0.013, 0.013, 0.022, 10, M.rubber ?? M.dark, 0, 0, -0.18, Math.PI / 2);
    } else if (id === 'und_wood_dong_grip') {
      addBox(g, 0.028, 0.014, 0.068, M.walnut, 0, 0, 0);
      addBox(g, 0.026, 0.098, 0.034, M.walnut, 0, -0.046, -0.008, -0.22);
      addBox(g, 0.03, 0.012, 0.038, M.brass, 0, -0.092, -0.018, -0.22);
    } else if (id === 'und_tac_bipod_grip') {
      addBox(g, 0.03, 0.016, 0.052, M.dark, 0, 0, 0);
      addCyl(g, 0.014, 0.016, 0.11, 10, M.dark, 0, -0.055, 0);
      addCyl(g, 0.005, 0.0045, 0.14, 8, M.alloy, -0.016, -0.09, -0.018, 0.2, 0, 0.28);
      addCyl(g, 0.005, 0.0045, 0.14, 8, M.alloy, 0.016, -0.09, -0.018, 0.2, 0, -0.28);
      addCyl(g, 0.007, 0.007, 0.014, 8, M.rubber ?? M.polymer, -0.036, -0.15, -0.032);
      addCyl(g, 0.007, 0.007, 0.014, 8, M.rubber ?? M.polymer, 0.036, -0.15, -0.032);
    }
  } else if (slot === 'rail') {
    if (id === 'rail_taped_light') {
      const tapeMat = new THREE.MeshStandardMaterial({ color: 0x868a86, roughness: 0.72, metalness: 0.08 });
      addCyl(g, 0.013, 0.013, 0.105, 10, M.dark, 0.01, 0, 0, Math.PI / 2);
      addCyl(g, 0.018, 0.014, 0.026, 10, M.alloy, 0.01, 0, -0.056, Math.PI / 2);
      addCyl(g, 0.014, 0.014, 0.02, 10, tapeMat, 0.008, 0, -0.01, Math.PI / 2);
      addCyl(g, 0.014, 0.014, 0.02, 10, tapeMat, 0.008, 0, 0.024, Math.PI / 2);
      addCyl(g, 0.013, 0.013, 0.004, 10, M.amberGlow, 0.01, 0, -0.07, Math.PI / 2);
    } else if (id === 'rail_flashlight' || id === 'rail_strobe_light') {
      const isStrobe = id === 'rail_strobe_light';
      addBox(g, 0.018, 0.018, 0.044, M.steel, 0.001, 0, 0); // picatinny offset clamp
      addCyl(g, 0.012, 0.012, 0.095, 12, M.dark, 0.009, 0, 0, Math.PI / 2);
      addCyl(g, isStrobe ? 0.0195 : 0.0155, 0.013, 0.028, 12, M.alloy, 0.009, 0, -0.052, Math.PI / 2);
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(isStrobe ? 0.019 : 0.015, 0.0022, 6, 12), M.brass);
      bezel.position.set(0.009, 0, -0.066);
      g.add(bezel);
      addCyl(g, isStrobe ? 0.016 : 0.012, isStrobe ? 0.016 : 0.012, 0.004, 12, M.amberGlow, 0.009, 0, -0.067, Math.PI / 2);
      addBox(g, 0.008, 0.008, 0.018, M.rubber ?? M.polymer, 0.009, 0.011, 0.046); // tailcap switch
    } else if (id === 'rail_laser_red' || id === 'rail_laser_green') {
      addBox(g, 0.024, 0.022, 0.072, M.dark, 0.006, 0, 0);
      addCyl(g, 0.0038, 0.0038, 0.028, 6, M.brass, 0.006, 0.012, -0.014); // windage turret
      addCyl(g, 0.0038, 0.0038, 0.028, 6, M.brass, 0.019, 0, -0.014, 0, 0, Math.PI / 2); // elev turret
      addCyl(g, 0.0062, 0.0062, 0.01, 10, M.alloy, 0.008, 0, -0.036, Math.PI / 2);
      addDot(0.0042, id === 'rail_laser_green' ? M.greenDot : M.redDot, 0.008, 0, -0.042);
    } else if (id === 'rail_thermal_peq' || id === 'rail_ir_illuminator') {
      addBox(g, 0.032, 0.026, 0.088, id === 'rail_ir_illuminator' ? M.olive : M.fdeTan, 0.01, 0.004, 0);
      addBox(g, 0.014, 0.008, 0.022, M.rubber ?? M.polymer, 0.01, 0.019, 0.018); // fire button
      addCyl(g, 0.006, 0.006, 0.01, 8, M.brass, 0.027, 0.004, 0.012, 0, 0, Math.PI / 2); // selector knob
      addDot(0.0046, M.greenDot, 0.014, 0.008, -0.045);
      addDot(0.0046, M.amberGlow, 0.014, -0.004, -0.045);
    } else if (id === 'rail_rangefinder' || id === 'rail_ballistic_calc') {
      const isCalc = id === 'rail_ballistic_calc';
      addBox(g, 0.034, 0.034, 0.08, isCalc ? M.dark : M.olive, 0.012, 0.006, 0);
      const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.0096, 0.0018, 6, 12), M.brass);
      lensRing.position.set(0.012, 0.006, -0.041);
      g.add(lensRing);
      addCyl(g, 0.009, 0.009, 0.006, 10, M.glass, 0.012, 0.006, -0.041, Math.PI / 2);
      if (isCalc) addBox(g, 0.004, 0.016, 0.028, M.cyanOled, 0.031, 0.008, 0.004);
      else addBox(g, 0.004, 0.012, 0.022, M.amberGlow, 0.031, 0.008, 0.004);
    } else if (id === 'rail_dual_laser_light') {
      addBox(g, 0.024, 0.032, 0.072, M.dark, 0.008, 0.002, 0);
      addCyl(g, 0.011, 0.011, 0.076, 10, M.alloy, 0.01, -0.012, -0.006, Math.PI / 2);
      addCyl(g, 0.01, 0.01, 0.004, 10, M.amberGlow, 0.01, -0.012, -0.045, Math.PI / 2);
      addDot(0.0042, M.greenDot, 0.01, 0.01, -0.038);
    } else if (id === 'rail_amber_beacon') {
      addBox(g, 0.02, 0.018, 0.042, M.steel, 0.002, 0, 0);
      addCyl(g, 0.012, 0.012, 0.088, 10, M.dark, 0.009, 0, 0, Math.PI / 2);
      addCyl(g, 0.016, 0.013, 0.024, 10, M.brass, 0.009, 0, -0.048, Math.PI / 2);
      addCyl(g, 0.013, 0.013, 0.004, 10, M.amberGlow, 0.009, 0, -0.061, Math.PI / 2);
    }
  } else if (slot === 'mag') {
    if (id === 'mag_extended' || id === 'mag_skeleton_light') {
      addBox(g, 0.03, 0.095, 0.052, id === 'mag_skeleton_light' ? M.alloy : M.steel, 0, -0.04, 0, 0.14);
      addBox(g, 0.034, 0.013, 0.058, M.rubber ?? M.dark, 0, -0.088, -0.007, 0.14); // floorplate
      for (let m = -1; m <= 1; m++) {
        addBox(g, 0.033, 0.004, 0.046, M.dark, 0, -0.025 + m * 0.022, 0, 0.14); // strengthening ribs
      }
      if (id === 'mag_skeleton_light') addBox(g, 0.034, 0.048, 0.022, M.cyanOled, 0, -0.035, 0, 0.14);
    } else if (id === 'mag_quickdraw' || id === 'mag_speedloader_strip') {
      addBox(g, 0.034, 0.028, 0.068, M.brass, 0, -0.05, 0, 0.14);
      addBox(g, 0.012, 0.034, 0.012, M.rubber ?? M.dark, 0, -0.072, 0.01); // pull tab loop
      addBox(g, 0.038, 0.012, 0.072, M.dark, 0, -0.038, 0, 0.14); // ranger collar
    } else if (id === 'mag_taped_ext_mag') {
      const tapeMat = new THREE.MeshStandardMaterial({ color: 0x868a86, roughness: 0.72, metalness: 0.08 });
      addBox(g, 0.032, 0.15, 0.056, M.steel, 0, -0.05, 0, 0.14);
      addBox(g, 0.036, 0.028, 0.062, tapeMat, 0, -0.038, 0, 0.14);
      addBox(g, 0.036, 0.024, 0.062, tapeMat, 0, -0.095, -0.006, 0.14);
    } else if (id === 'mag_coupled_dual') {
      addBox(g, 0.03, 0.13, 0.056, M.steel, 0.034, -0.035, 0, 0.14);
      addBox(g, 0.074, 0.028, 0.064, M.fdeTan, 0.017, -0.025, 0, 0.14); // tape band
      addBox(g, 0.076, 0.008, 0.066, M.dark, 0.017, -0.016, 0, 0.14); // clamp strap
    } else if (id === 'mag_casket_60') {
      addBox(g, 0.066, 0.145, 0.074, M.dark, 0, -0.048, 0, 0.12);
      addBox(g, 0.07, 0.018, 0.078, M.brass, 0, -0.105, 0, 0.12);
      addBox(g, 0.07, 0.008, 0.012, M.alloy, 0, -0.048, 0.038, 0.12); // witness rib
    } else if (id === 'mag_drum' || id === 'mag_bm_quad_drum') {
      const isQuad = id === 'mag_bm_quad_drum';
      if (isQuad) {
        addCyl(g, 0.052, 0.052, 0.064, 16, M.dark, -0.044, -0.038, 0, Math.PI / 2);
        addCyl(g, 0.052, 0.052, 0.064, 16, M.dark, 0.044, -0.038, 0, Math.PI / 2);
        addBox(g, 0.046, 0.068, 0.058, M.steel, 0, -0.018, 0);
        addBox(g, 0.024, 0.022, 0.068, M.brass, 0, -0.036, 0);
        for (const side of [-0.044, 0.044]) {
          addCyl(g, 0.022, 0.022, 0.068, 10, M.alloy, side, -0.038, 0, Math.PI / 2);
        }
      } else {
        addCyl(g, 0.064, 0.064, 0.06, 18, M.dark, 0, -0.035, 0, Math.PI / 2);
        addCyl(g, 0.05, 0.05, 0.066, 14, M.steel, 0, -0.035, 0, Math.PI / 2);
        for (let b = 0; b < 6; b++) {
          const a = (b / 6) * Math.PI * 2;
          addCyl(g, 0.004, 0.004, 0.072, 6, M.brass, Math.cos(a) * 0.04, -0.035 + Math.sin(a) * 0.04, 0, Math.PI / 2);
        }
      }
    } else if (id === 'mag_saddle_quiver' || id === 'mag_xbow_quiver') {
      const isXbow = id === 'mag_xbow_quiver';
      const qMat = isXbow ? M.dark : M.leather;
      const count = isXbow ? 4 : 3;
      addBox(g, 0.022, 0.014, 0.075, M.steel, -0.01, 0.01, 0);
      addBox(g, 0.038, 0.048, isXbow ? 0.088 : 0.072, qMat, -0.026, isXbow ? 0.02 : 0.095, -0.085);
      addBox(g, 0.034, 0.024, 0.058, M.dark, -0.026, -0.04, 0.02);
      for (let a = 0; a < count; a++) {
        const off = (a - (count - 1) * 0.5) * 0.015;
        if (isXbow) {
          addCyl(g, 0.0038, 0.0038, 0.28, 8, M.carbon ?? M.alloy, -0.028 + off * 0.25, off, -0.02, Math.PI / 2);
          addBox(g, 0.008, 0.002, 0.032, M.olive, -0.028 + off * 0.25, off + 0.004, 0.1);
        } else {
          addCyl(g, 0.0038, 0.0038, 0.34, 8, M.brass, -0.026, 0.04, off);
        }
      }
    } else if (id === 'mag_beta_drum_100') {
      addCyl(g, 0.062, 0.062, 0.072, 16, M.dark, -0.056, -0.04, 0, Math.PI / 2);
      addCyl(g, 0.062, 0.062, 0.072, 16, M.dark, 0.056, -0.04, 0, Math.PI / 2);
      addBox(g, 0.05, 0.076, 0.062, M.steel, 0, -0.02, 0);
      addCyl(g, 0.024, 0.024, 0.076, 12, M.brass, -0.056, -0.04, 0, Math.PI / 2);
      addCyl(g, 0.024, 0.024, 0.076, 12, M.brass, 0.056, -0.04, 0, Math.PI / 2);
    } else if (id === 'mag_bakelite_45') {
      const bakMat = new THREE.MeshStandardMaterial({ color: 0xa14c22, roughness: 0.48, metalness: 0.08 });
      addBox(g, 0.03, 0.145, 0.052, bakMat, 0, -0.055, -0.008, 0.2);
      for (let r = -2; r <= 2; r++) {
        addBox(g, 0.034, 0.005, 0.048, M.dark, 0, -0.055 + r * 0.022, -0.008, 0.2);
      }
      addBox(g, 0.033, 0.012, 0.058, M.steel, 0, -0.125, -0.022, 0.2);
    }
  } else if (slot === 'stock') {
    if (id === 'stk_cheek_riser' || id === 'stk_heavy_cheeks') {
      addBox(g, 0.058, 0.036, 0.14, id === 'stk_heavy_cheeks' ? (M.rubber ?? M.polymer) : M.leather, 0, 0.02, 0);
      addCyl(g, 0.009, 0.009, 0.022, 10, M.brass, 0.03, 0.01, 0.03, 0, 0, Math.PI / 2);
      addCyl(g, 0.009, 0.009, 0.022, 10, M.brass, 0.03, 0.01, -0.03, 0, 0, Math.PI / 2);
      if (id === 'stk_cheek_riser') {
        addBox(g, 0.062, 0.006, 0.014, M.dark, 0, 0.004, 0.045); // stitched strap
        addBox(g, 0.062, 0.006, 0.014, M.dark, 0, 0.004, -0.045);
      }
    } else if (id === 'stk_precision_chassis') {
      addBox(g, 0.062, 0.078, 0.18, M.dark, 0, -0.005, 0.01);
      addBox(g, 0.056, 0.028, 0.13, M.alloy, 0, 0.044, -0.01);
      addCyl(g, 0.006, 0.006, 0.042, 8, M.stainless, -0.018, 0.022, -0.01);
      addCyl(g, 0.006, 0.006, 0.042, 8, M.stainless, 0.018, 0.022, -0.01);
      addBox(g, 0.066, 0.092, 0.018, M.rubber ?? M.polymer, 0, -0.006, 0.105); // recoil pad
    } else if (id === 'stk_wire_scrap_stock') {
      const rustMat = new THREE.MeshStandardMaterial({ color: 0x5f432e, roughness: 0.88, metalness: 0.45 });
      const tapeMat = new THREE.MeshStandardMaterial({ color: 0x868a86, roughness: 0.72, metalness: 0.08 });
      addBox(g, 0.028, 0.044, 0.022, rustMat, 0, -0.005, -0.10);
      addCyl(g, 0.0055, 0.0055, 0.21, 8, rustMat, 0, 0.02, 0, Math.PI / 2);
      addCyl(g, 0.0055, 0.0055, 0.21, 8, rustMat, 0, -0.03, 0, Math.PI / 2);
      addBox(g, 0.026, 0.08, 0.016, tapeMat, 0, -0.005, 0.108);
    } else if (id === 'stk_folding' || id === 'stk_wire_collapse') {
      const r = id === 'stk_wire_collapse' ? 0.0055 : 0.0075;
      addBox(g, 0.024, 0.046, 0.02, M.dark, -0.018, -0.005, -0.102); // hinge knuckle
      addCyl(g, r, r, 0.21, 10, M.alloy, -0.018, 0.02, 0, Math.PI / 2);
      addCyl(g, r, r, 0.21, 10, M.alloy, -0.018, -0.03, 0, Math.PI / 2);
      addBox(g, 0.022, 0.076, 0.016, M.rubber ?? M.dark, -0.018, -0.005, 0.108);
    } else if (id === 'stk_camo_wrap' || id === 'stk_ghillie_wrap' || id === 'stk_paracord_wrap') {
      const mat = id === 'stk_ghillie_wrap' ? M.olive : id === 'stk_paracord_wrap' ? M.olive : M.camo;
      addBox(g, 0.058, 0.072, 0.17, mat, 0, -0.008, 0);
      for (let w = -2; w <= 2; w++) {
        addBox(g, 0.062, 0.006, 0.012, id === 'stk_paracord_wrap' ? M.leather : M.dark, 0, -0.008, w * 0.032); // wrap coils
      }
      if (id === 'stk_ghillie_wrap') {
        addBox(g, 0.06, 0.048, 0.1, M.camo, 0, 0.012, -0.14);
      }
    } else if (id === 'stk_skeleton_dmr') {
      addBox(g, 0.026, 0.018, 0.19, M.alloy, 0, 0.022, 0);
      addBox(g, 0.022, 0.016, 0.18, M.alloy, 0, -0.026, 0.004);
      addBox(g, 0.024, 0.042, 0.018, M.dark, 0, -0.002, -0.04);
      addBox(g, 0.024, 0.042, 0.018, M.dark, 0, -0.002, 0.035);
      addBox(g, 0.034, 0.094, 0.018, M.rubber ?? M.polymer, 0, -0.002, 0.098);
    } else if (id === 'stk_leather_wrap') {
      addBox(g, 0.06, 0.076, 0.145, M.leather, 0, -0.004, 0.01);
      for (let c = -2; c <= 2; c++) {
        addCyl(g, 0.0052, 0.0052, 0.048, 8, M.brass, 0.033, 0.002, c * 0.022);
      }
      addBox(g, 0.064, 0.007, 0.014, M.dark, 0, 0.002, 0.068);
      addBox(g, 0.064, 0.007, 0.014, M.dark, 0, 0.002, -0.048);
    }
  }

  applyWeaponTreeUVs(g, null, 0.12);
  return g;
}

export type DetailedMeleeId =
  | 'crowbar'
  | 'axe'
  | 'hatchet'
  | 'fire_axe'
  | 'spiked_bat'
  | 'machete'
  | 'pickaxe'
  | 'shovel'
  | 'handsaw'
  | 'stone_knife'
  | 'stone_hatchet'
  | 'stone_pickaxe'
  | 'wooden_spear'
  | 'copper_pipe_club'
  | 'copper_blade';

/**
 * Builds crisp, bow/crossbow-grade melee weapons & tools using the shared WeaponMaterialBank.
 * Zero texture stretching (world-space UVs), zero Z-fighting (proud layered bevels/collars/rivets).
 */
export function buildDetailedMeleeGroup(
  id: DetailedMeleeId,
  M: WeaponMaterialBank,
): THREE.Group {
  const g = new THREE.Group();
  const rubber = M.rubber ?? M.polymer;
  const leather = M.leather ?? M.walnut;
  const redPaint = M.orangeOil;

  const addGripWrap = (x: number, y: number, z: number, r: number, h: number, rx: number, mat: THREE.Material, rings = 4) => {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.03, h, 10), mat);
    base.position.set(x, y, z);
    base.rotation.x = rx;
    g.add(base);
    for (let i = 0; i < rings; i++) {
      const t = (i / Math.max(1, rings - 1) - 0.5) * h * 0.84;
      const coil = new THREE.Mesh(new THREE.TorusGeometry(r * 1.045, 0.0024, 6, 12), M.dark);
      coil.position.set(x, y + Math.cos(rx) * t, z + Math.sin(rx) * t);
      coil.rotation.x = rx + Math.PI / 2;
      g.add(coil);
    }
  };

  if (id === 'crowbar') {
    // Forged hexagonal red/orange crowbar with rubber grip wrap, beveled heel chisel, and continuous gooseneck split pry claw
    const hexShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.45, 6), redPaint);
    hexShaft.position.set(0, 0.02, -0.21);
    hexShaft.rotation.x = -0.24;
    g.add(hexShaft);
    addGripWrap(0, -0.1, -0.175, 0.0168, 0.14, -0.24, rubber, 5);
    // Flat forged chisel bevel at the bottom heel (aligned to shaft base)
    addBox(g, 0.028, 0.026, 0.012, M.stainless, 0, -0.198, -0.155, -0.24);
    addBox(g, 0.03, 0.014, 0.005, M.alloy, 0, -0.212, -0.15, -0.42);
    // Smooth continuous gooseneck curve arching seamlessly out of top of shaft (0, 0.238, -0.263)
    const neckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.228, -0.261),
      new THREE.Vector3(0, 0.285, -0.278),
      new THREE.Vector3(0, 0.326, -0.312),
      new THREE.Vector3(0, 0.322, -0.354),
      new THREE.Vector3(0, 0.284, -0.382),
    ]);
    const neckTube = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 14, 0.0118, 6, false), redPaint);
    g.add(neckTube);
    // Forged steel transition shoulder where painted bar flattens into bare-steel pry head
    addBox(g, 0.028, 0.016, 0.042, M.steel, 0, 0.278, -0.384, 1.05);
    addBox(g, 0.034, 0.013, 0.046, M.stainless, 0, 0.25, -0.398, 1.18);
    // Tapered twin claw tines with crisp center V-notch nail-puller slot
    const tineGeo = new THREE.BoxGeometry(0.0105, 0.009, 0.056);
    const leftTine = new THREE.Mesh(tineGeo, M.stainless);
    leftTine.position.set(-0.0115, 0.212, -0.415);
    leftTine.rotation.set(1.24, -0.06, 0);
    const rightTine = new THREE.Mesh(tineGeo, M.stainless);
    rightTine.position.set(0.0115, 0.212, -0.415);
    rightTine.rotation.set(1.24, 0.06, 0);
    g.add(leftTine, rightTine);
    // Sharp chisel bevel tips on each fork
    addBox(g, 0.0095, 0.004, 0.018, M.alloy, -0.012, 0.184, -0.427, 1.32);
    addBox(g, 0.0095, 0.004, 0.018, M.alloy, 0.012, 0.184, -0.427, 1.32);
    addCyl(g, 0.0038, 0.0038, 0.026, 6, M.brass, 0, 0.12, -0.235, 0, 0, Math.PI / 2); // stamped collar rivet
  } else if (id === 'axe' || id === 'hatchet' || id === 'fire_axe') {
    const isFire = id === 'fire_axe';
    const isHatchet = id === 'hatchet';
    const sc = isHatchet ? 0.8 : isFire ? 1.05 : 1.0;
    addCyl(g, 0.0145 * sc, 0.019 * sc, 0.58 * sc, 10, M.hickory, 0, -0.04, -0.18, -0.32);
    addGripWrap(0, -0.19 * sc, -0.128 * sc, 0.02 * sc, 0.13 * sc, -0.32, leather, 4);
    addBox(g, 0.026 * sc, 0.028 * sc, 0.034 * sc, M.dark, 0, -0.29 * sc, -0.095 * sc, -0.32); // pommel cap
    addBox(g, 0.042 * sc, 0.072 * sc, 0.096 * sc, isFire ? redPaint : M.dark, 0, 0.2 * sc, -0.28 * sc); // forged socket collar
    // Steel wedge & overstrike guard plate
    addBox(g, 0.046 * sc, 0.014 * sc, 0.056 * sc, M.steel, 0, 0.155 * sc, -0.258 * sc, -0.22);
    addCyl(g, 0.005 * sc, 0.005 * sc, 0.05 * sc, 6, M.brass, 0, 0.2 * sc, -0.28 * sc, 0, 0, Math.PI / 2); // cross wedge pin
    // Layered beveled axe head + bright ground edge
    addBox(g, 0.022 * sc, 0.096 * sc, 0.115 * sc, isFire ? redPaint : M.steel, 0, 0.2 * sc, -0.355 * sc);
    addBox(g, 0.011 * sc, 0.112 * sc, 0.042 * sc, M.alloy, 0, 0.2 * sc, -0.415 * sc);
    addBox(g, 0.004 * sc, 0.118 * sc, 0.018 * sc, M.stainless, 0, 0.2 * sc, -0.44 * sc);
    if (isFire) {
      // Rear pick spike for fire axe
      addBox(g, 0.016, 0.028, 0.095, M.stainless, 0, 0.205, -0.205, 0.08);
      addBox(g, 0.009, 0.018, 0.045, M.stainless, 0, 0.202, -0.145, 0.18);
    } else {
      // Flat hammer poll on back
      addBox(g, 0.036 * sc, 0.054 * sc, 0.032 * sc, M.alloy, 0, 0.2 * sc, -0.225 * sc);
    }
  } else if (id === 'spiked_bat') {
    addCyl(g, 0.033, 0.0155, 0.62, 12, M.walnut, 0, 0.02, -0.2, -0.28);
    addCyl(g, 0.024, 0.024, 0.016, 12, M.dark, 0, -0.275, -0.116, -0.28); // knob pommel
    addGripWrap(0, -0.18, -0.143, 0.0185, 0.17, -0.28, leather, 6);
    // Steel reinforcing barrel bands + protruding bolt spikes
    for (const ring of [0.1, 0.18, 0.255]) {
      const bz = -0.222 - ring * 0.285;
      addCyl(g, 0.0335, 0.0325, 0.014, 12, M.dark, 0, ring, bz, -0.28);
    }
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI * 2) / 8 + (i % 2) * 0.4;
      const hOff = 0.09 + i * 0.026;
      const bz = -0.22 - hOff * 0.28;
      const spk = new THREE.Mesh(new THREE.ConeGeometry(0.0068, 0.056, 6), M.stainless);
      spk.position.set(Math.cos(ang) * 0.034, hOff, bz + Math.sin(ang) * 0.028);
      spk.rotation.z = -Math.cos(ang) * 1.38;
      spk.rotation.x = Math.sin(ang) * 1.25;
      g.add(spk);
    }
  } else if (id === 'machete') {
    addBox(g, 0.028, 0.145, 0.038, rubber, 0, -0.125, -0.178, -0.12);
    // Brass grip rivets & steel crossguard lip
    for (const ry of [-0.165, -0.125, -0.085]) {
      addCyl(g, 0.0038, 0.0038, 0.032, 6, M.brass, 0, ry, -0.178, 0, 0, Math.PI / 2);
    }
    addBox(g, 0.034, 0.018, 0.068, M.dark, 0, -0.048, -0.186, -0.18); // guard bolster
    addBox(g, 0.01, 0.43, 0.058, M.steel, 0, 0.16, -0.238, -0.22); // spine flat
    addBox(g, 0.012, 0.4, 0.014, M.dark, 0, 0.16, -0.212, -0.22); // dark spine rib
    addBox(g, 0.0045, 0.42, 0.018, M.stainless, 0, 0.16, -0.27, -0.22); // razor bevel edge
    addBox(g, 0.008, 0.08, 0.048, M.stainless, 0, 0.375, -0.285, -0.45); // clipped heavy tip
  } else if (id === 'pickaxe') {
    addCyl(g, 0.0165, 0.0195, 0.62, 10, M.hickory, 0, -0.04, -0.18, -0.3);
    addGripWrap(0, -0.19, -0.132, 0.021, 0.13, -0.3, rubber, 4);
    addBox(g, 0.048, 0.058, 0.072, M.dark, 0, 0.22, -0.275); // central eye block
    addCyl(g, 0.005, 0.005, 0.054, 6, M.brass, 0, 0.22, -0.275, 0, 0, Math.PI / 2);
    // Forward curved pick spike
    addBox(g, 0.028, 0.032, 0.13, M.steel, 0, 0.212, -0.365, -0.18);
    addBox(g, 0.014, 0.018, 0.085, M.stainless, 0, 0.188, -0.458, -0.34);
    // Rear mattock chisel flange
    addBox(g, 0.032, 0.028, 0.115, M.steel, 0, 0.214, -0.19, 0.16);
    addBox(g, 0.048, 0.012, 0.052, M.stainless, 0, 0.196, -0.13, 0.28);
  } else if (id === 'shovel') {
    addCyl(g, 0.016, 0.0185, 0.56, 10, M.hickory, 0, -0.06, -0.18, -0.3);
    // D-grip steel handle at butt end
    addBox(g, 0.082, 0.016, 0.018, M.dark, 0, -0.325, -0.098, -0.3);
    addBox(g, 0.014, 0.07, 0.018, M.dark, -0.034, -0.295, -0.106, -0.3);
    addBox(g, 0.014, 0.07, 0.018, M.dark, 0.034, -0.295, -0.106, -0.3);
    addCyl(g, 0.022, 0.019, 0.08, 10, M.dark, 0, 0.175, -0.252, -0.36); // steel ferrule
    addCyl(g, 0.004, 0.004, 0.046, 6, M.brass, 0, 0.18, -0.255, 0, 0, Math.PI / 2);
    // Concave stepped-shoulder trenching blade + sharpened tip
    addBox(g, 0.138, 0.165, 0.014, M.alloy, 0, 0.255, -0.3, -0.4);
    addBox(g, 0.028, 0.014, 0.036, M.dark, -0.056, 0.18, -0.268, -0.4); // step lip L
    addBox(g, 0.028, 0.014, 0.036, M.dark, 0.056, 0.18, -0.268, -0.4); // step lip R
    addBox(g, 0.092, 0.036, 0.01, M.stainless, 0, 0.34, -0.338, -0.42);
  } else if (id === 'handsaw') {
    // Open D-handle carpenter saw with brass medallions, steel spine & discrete tooth line
    addBox(g, 0.03, 0.125, 0.028, M.walnut, 0, -0.04, -0.085);
    addBox(g, 0.03, 0.024, 0.085, M.walnut, 0, 0.015, -0.125);
    addBox(g, 0.03, 0.024, 0.085, M.walnut, 0, -0.095, -0.125);
    addBox(g, 0.026, 0.125, 0.022, M.walnut, 0, -0.04, -0.165);
    for (const ry of [-0.01, -0.07]) {
      addCyl(g, 0.006, 0.006, 0.034, 8, M.brass, 0, ry, -0.16, 0, 0, Math.PI / 2);
    }
    addBox(g, 0.007, 0.088, 0.44, M.alloy, 0, -0.02, -0.385);
    addBox(g, 0.014, 0.014, 0.44, M.brass, 0, 0.024, -0.385); // stiffener spine back
    for (let t = 0; t < 16; t++) {
      addBox(g, 0.005, 0.013, 0.014, M.stainless, 0, -0.068, -0.185 - t * 0.026, 0.35);
    }
  } else if (id === 'stone_knife' || id === 'stone_hatchet' || id === 'stone_pickaxe') {
    const flint = M.dark;
    const cord = M.fdeTan;
    if (id === 'stone_knife') {
      addCyl(g, 0.014, 0.016, 0.125, 8, M.hickory, 0, -0.08, -0.16);
      addGripWrap(0, -0.012, -0.16, 0.0185, 0.042, 0, cord, 4);
      addBox(g, 0.012, 0.155, 0.046, flint, 0, 0.075, -0.175, -0.14);
      addBox(g, 0.006, 0.14, 0.014, M.alloy, 0, 0.075, -0.198, -0.14);
    } else if (id === 'stone_hatchet') {
      addCyl(g, 0.014, 0.018, 0.46, 8, M.hickory, 0, -0.04, -0.18, -0.32);
      addGripWrap(0, 0.158, -0.258, 0.025, 0.056, -0.32, cord, 4);
      addBox(g, 0.036, 0.072, 0.125, flint, 0, 0.16, -0.27);
      addBox(g, 0.016, 0.076, 0.028, M.alloy, 0, 0.16, -0.335);
    } else {
      addCyl(g, 0.015, 0.018, 0.54, 8, M.hickory, 0, -0.04, -0.18, -0.3);
      addGripWrap(0, 0.18, -0.26, 0.024, 0.06, -0.3, cord, 5);
      addBox(g, 0.032, 0.044, 0.28, flint, 0, 0.18, -0.26);
      addBox(g, 0.016, 0.022, 0.055, M.alloy, 0, 0.18, -0.405);
      addBox(g, 0.016, 0.022, 0.055, M.alloy, 0, 0.18, -0.115);
    }
  } else if (id === 'wooden_spear') {
    const piv = new THREE.Group();
    piv.position.set(0.02, -0.02, -0.34);
    piv.rotation.x = 0.14;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 1.24, 10), M.hickory);
    shaft.rotation.x = -Math.PI / 2;
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0155, 0.064, 10), M.dark);
    ferrule.rotation.x = -Math.PI / 2;
    ferrule.position.set(0, 0, -0.58);
    const lash = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.058, 10), M.fdeTan);
    lash.rotation.x = -Math.PI / 2;
    lash.position.set(0, 0, -0.53);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.2, 4), M.stainless);
    tip.scale.set(0.42, 1.0, 1.2);
    tip.rotation.x = -Math.PI / 2;
    tip.position.set(0, 0, -0.71);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.15, 10), leather);
    wrap.rotation.x = -Math.PI / 2;
    wrap.position.set(0, 0, 0.12);
    piv.add(shaft, ferrule, lash, tip, wrap);
    g.add(piv);
  } else if (id === 'copper_pipe_club') {
    addCyl(g, 0.0185, 0.015, 0.62, 12, M.bakelite, 0, 0.24, 0);
    addGripWrap(0, 0.04, 0, 0.02, 0.18, 0, rubber, 6);
    addCyl(g, 0.029, 0.026, 0.18, 12, M.brass, 0, 0.48, 0);
    for (const ry of [0.41, 0.49, 0.56]) {
      addCyl(g, 0.032, 0.032, 0.018, 12, M.steel, 0, ry, 0);
    }
    addCyl(g, 0.021, 0.021, 0.022, 10, M.dark, 0, -0.06, 0); // hex endcap
  } else if (id === 'copper_blade') {
    addBox(g, 0.028, 0.18, 0.034, M.walnut, 0, 0.04, 0);
    addGripWrap(0, 0.04, 0, 0.02, 0.11, 0, leather, 4);
    addBox(g, 0.036, 0.022, 0.064, M.steel, 0, 0.135, 0);
    addBox(g, 0.01, 0.34, 0.064, M.brass, 0, 0.31, -0.006);
    addBox(g, 0.016, 0.32, 0.02, M.bakelite, 0, 0.3, 0.025);
    addBox(g, 0.0045, 0.33, 0.016, M.stainless, 0, 0.31, -0.04);
  }

  applyWeaponTreeUVs(g, null, 0.13);
  return g;
}
