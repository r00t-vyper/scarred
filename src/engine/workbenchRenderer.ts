/**
 * High-Detail Bespoke 3×2×2 Voxel-Scale (1.5m × 1.0m × 1.0m) 3D Workbench Renderer
 *
 * Paired 32×32 procedural PBR albedo+bump textures, radial AO grounding shadows,
 * animated glowing forge coals, tapered anvil horn, hanging workshop tools,
 * cylindrical progressive reloading press with live brass casings, copper stew
 * kettle with bail handle, and exact matching collision boxes for `syncExtraColliders()`.
 */

import * as THREE from 'three';
import { BLOCK_IDS } from '../sim/catalog';
import { SolidColliderBox, VOXEL_SIZE } from '../sim/voxelWorld';
import { applyWorldBoxUVs } from './propsRenderer';
import { disposePbrMaterial, makeContactShadowTexture, makePbrMaterial } from './pbrMaterials';
import { disposeBatchedGroup, mergeStaticGroupByMaterial } from './meshBatcher';

export type WorkbenchKind = 'carpentry' | 'smithing' | 'reloading' | 'cooking';

export interface PlacedWorkbench {
  key: string;
  vx: number;
  vy: number;
  vz: number;
  kind: WorkbenchKind;
  /** 0 = front faces -Z (North), 1 = front faces +Z (South), 2 = front faces +X (East), 3 = front faces -X (West) */
  facing: 0 | 1 | 2 | 3;
}

export function blockIdToWorkbenchKind(blockId: number): WorkbenchKind | null {
  if (blockId === BLOCK_IDS.CARPENTRY_BENCH) return 'carpentry';
  if (blockId === BLOCK_IDS.SMITHING_FORGE) return 'smithing';
  if (blockId === BLOCK_IDS.RELOADING_BENCH) return 'reloading';
  if (blockId === BLOCK_IDS.COOKING_HERBAL_BENCH) return 'cooking';
  return null;
}

/** Converts player yaw (looking along -sin(yaw), -cos(yaw)) so bench front ALWAYS faces toward player. */
export function computeFacingTowardPlayer(playerYaw: number): 0 | 1 | 2 | 3 {
  const toPlayerX = Math.sin(playerYaw);
  const toPlayerZ = Math.cos(playerYaw);
  if (Math.abs(toPlayerZ) >= Math.abs(toPlayerX)) {
    return toPlayerZ >= 0 ? 1 : 0;
  }
  return toPlayerX >= 0 ? 2 : 3;
}

/** Converts player yaw so placed stairs ascend AWAY from the player (high riser on the far side). */
export function computeFacingAwayFromPlayer(playerYaw: number): 0 | 1 | 2 | 3 {
  const toward = computeFacingTowardPlayer(playerYaw);
  if (toward === 0) return 1;
  if (toward === 1) return 0;
  if (toward === 2) return 3;
  return 2;
}

function facingToYaw(facing: 0 | 1 | 2 | 3): number {
  if (facing === 1) return 0;
  if (facing === 0) return Math.PI;
  if (facing === 2) return Math.PI * 0.5;
  return -Math.PI * 0.5;
}

export class WorkbenchSceneRenderer {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<string, THREE.Group>();
  private readonly geoCache = new Map<string, THREE.BoxGeometry>();
  private readonly cylGeoCache = new Map<string, THREE.CylinderGeometry>();
  private readonly shadowGeo = new THREE.PlaneGeometry(1.78, 1.24);
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly mats: Record<string, THREE.Material>;
  private readonly emberMats: THREE.MeshStandardMaterial[] = [];

  constructor() {
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowTex = makeContactShadowTexture();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const emberMat = makePbrMaterial({
      baseHex: 0xff6b24,
      accentHex: 0x2b1008,
      pattern: 'ember_coal',
      roughness: 0.85,
      metalness: 0.05,
      bumpScale: 0.032,
      emissiveHex: 0xd93c10,
      emissiveIntensity: 0.72,
    });
    this.emberMats.push(emberMat);

    const burnerMat = makePbrMaterial({
      baseHex: 0x3b2822,
      accentHex: 0x1a1210,
      pattern: 'stone_block',
      roughness: 0.7,
      metalness: 0.35,
      emissiveHex: 0xaa3610,
      emissiveIntensity: 0.28,
    });
    this.emberMats.push(burnerMat);

    this.mats = {
      pine: makePbrMaterial({ baseHex: 0x8f6640, accentHex: 0x583a20, pattern: 'wood_plank', roughness: 0.84, metalness: 0.04, bumpScale: 0.024 }),
      darkWood: makePbrMaterial({ baseHex: 0x523722, accentHex: 0x2e1e11, pattern: 'wood_grain', roughness: 0.86, metalness: 0.04, bumpScale: 0.02 }),
      butcherBlock: makePbrMaterial({ baseHex: 0xba8d5c, accentHex: 0x7c5330, pattern: 'butcher_block', roughness: 0.68, metalness: 0.04, bumpScale: 0.018 }),
      steel: makePbrMaterial({ baseHex: 0x67717a, accentHex: 0x383e45, pattern: 'brushed_steel', roughness: 0.34, metalness: 0.78, bumpScale: 0.016 }),
      rivetSteel: makePbrMaterial({ baseHex: 0x58626b, accentHex: 0x2f353b, pattern: 'riveted_steel', roughness: 0.42, metalness: 0.74, bumpScale: 0.024 }),
      ironDark: makePbrMaterial({ baseHex: 0x2f343a, accentHex: 0x181b1f, pattern: 'brushed_steel', roughness: 0.54, metalness: 0.76, bumpScale: 0.018 }),
      brick: makePbrMaterial({ baseHex: 0x7d3f31, accentHex: 0x4b433d, pattern: 'brick_mortar', roughness: 0.92, metalness: 0.03, bumpScale: 0.032 }),
      brass: makePbrMaterial({ baseHex: 0xc9a147, accentHex: 0x73561b, pattern: 'brushed_steel', roughness: 0.28, metalness: 0.88, bumpScale: 0.012 }),
      copper: makePbrMaterial({ baseHex: 0xbc6e40, accentHex: 0x6c381c, pattern: 'brushed_steel', roughness: 0.32, metalness: 0.82, bumpScale: 0.016 }),
      redPaint: makePbrMaterial({ baseHex: 0x992e25, accentHex: 0x4d1510, pattern: 'painted_metal', roughness: 0.44, metalness: 0.28, bumpScale: 0.016 }),
      herbGreen: makePbrMaterial({ baseHex: 0x4e7540, accentHex: 0x2a4520, pattern: 'foliage_bundle', roughness: 0.9, metalness: 0.02, bumpScale: 0.024 }),
      twine: makePbrMaterial({ baseHex: 0xbda882, accentHex: 0x7a684a, pattern: 'canvas_weave', roughness: 0.92, metalness: 0.02, bumpScale: 0.014 }),
      crateGreen: makePbrMaterial({ baseHex: 0x4d5d40, accentHex: 0x2c3824, pattern: 'painted_metal', roughness: 0.68, metalness: 0.22, bumpScale: 0.018 }),
      ceramic: makePbrMaterial({ baseHex: 0xc8bfa8, accentHex: 0x8a7d68, pattern: 'stone_block', roughness: 0.36, metalness: 0.06, bumpScale: 0.012 }),
      stone: makePbrMaterial({ baseHex: 0x6f7275, accentHex: 0x424447, pattern: 'stone_block', roughness: 0.94, metalness: 0.03, bumpScale: 0.028 }),
      ember: emberMat,
      burner: burnerMat,
      water: new THREE.MeshStandardMaterial({
        color: 0x3b6f84,
        transparent: true,
        opacity: 0.78,
        roughness: 0.14,
        metalness: 0.18,
      }),
    };
  }

  private box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh {
    const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
    let geo = this.geoCache.get(key);
    if (!geo) {
      geo = applyWorldBoxUVs(new THREE.BoxGeometry(w, h, d), w, h, d, 0.5);
      this.geoCache.set(key, geo);
    }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private cyl(
    rt: number,
    rb: number,
    h: number,
    segs: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    rz = 0,
  ): THREE.Mesh {
    const key = `${rt.toFixed(3)}_${rb.toFixed(3)}_${h.toFixed(3)}_${segs}`;
    let geo = this.cylGeoCache.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(rt, rb, h, segs);
      this.cylGeoCache.set(key, geo);
    }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || rz) m.rotation.set(rx, 0, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private buildBenchModel(kind: WorkbenchKind): THREE.Group {
    const root = new THREE.Group();
    const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    sh.position.y = 0.012;
    root.add(sh);

    if (kind === 'carpentry') {
      // Heavy mortised carpenter bench with plank top, tool shelf, cast-iron vise, pegboard & tools
      root.add(this.box(1.48, 0.10, 0.96, 0, 0.91, 0, this.mats.pine));
      root.add(this.box(1.50, 0.035, 0.98, 0, 0.85, 0, this.mats.darkWood));
      for (const lx of [-0.62, 0.62]) {
        for (const lz of [-0.36, 0.36]) {
          root.add(this.box(0.11, 0.86, 0.11, lx, 0.43, lz, this.mats.darkWood));
        }
        // Side cross stretchers
        root.add(this.box(0.08, 0.08, 0.72, lx, 0.28, 0, this.mats.darkWood));
      }
      // Lower plank shelf with stacked lumber boards
      root.add(this.box(1.30, 0.055, 0.72, 0, 0.28, 0, this.mats.darkWood));
      root.add(this.box(0.84, 0.08, 0.20, -0.18, 0.35, -0.06, this.mats.pine));
      root.add(this.box(0.76, 0.075, 0.18, -0.16, 0.43, 0.02, this.mats.butcherBlock, 0, 0.08, 0));
      root.add(this.box(0.28, 0.16, 0.24, 0.42, 0.39, 0.04, this.mats.pine));
      // Front wood vise jaw + iron guide rods + rotating T-handle
      root.add(this.box(0.32, 0.19, 0.10, -0.44, 0.80, 0.50, this.mats.darkWood));
      root.add(this.cyl(0.022, 0.022, 0.14, 8, -0.44, 0.80, 0.56, this.mats.ironDark, Math.PI / 2));
      root.add(this.cyl(0.012, 0.012, 0.24, 6, -0.44, 0.80, 0.60, this.mats.steel, 0, Math.PI * 0.4));
      // Framed back pegboard strip + hanging hand square & chisels
      root.add(this.box(1.44, 0.40, 0.05, 0, 1.16, -0.44, this.mats.darkWood));
      root.add(this.box(1.38, 0.035, 0.07, 0, 1.37, -0.43, this.mats.pine));
      // Hanging steel carpenter L-square
      root.add(this.box(0.24, 0.035, 0.012, -0.42, 1.24, -0.405, this.mats.steel));
      root.add(this.box(0.035, 0.18, 0.012, -0.52, 1.17, -0.405, this.mats.steel));
      // Hanging chisels (handles + tapered blades)
      for (let i = 0; i < 3; i++) {
        const cx = 0.02 + i * 0.12;
        root.add(this.cyl(0.018, 0.015, 0.09, 6, cx, 1.26, -0.40, this.mats.butcherBlock));
        root.add(this.box(0.022, 0.10, 0.008, cx, 1.17, -0.40, this.mats.steel));
      }
      // Resting hand saw + wooden mallet on tabletop
      root.add(this.box(0.42, 0.014, 0.10, 0.22, 0.968, 0.08, this.mats.steel, 0, 0.26, 0));
      root.add(this.box(0.11, 0.042, 0.12, 0.45, 0.982, 0.14, this.mats.darkWood, 0, 0.26, 0));
      root.add(this.cyl(0.055, 0.05, 0.16, 8, -0.24, 1.015, -0.06, this.mats.butcherBlock, 0, Math.PI / 2));
      root.add(this.cyl(0.016, 0.016, 0.24, 6, -0.24, 0.99, 0.10, this.mats.pine, Math.PI / 2));
    } else if (kind === 'smithing') {
      // Mortared brick forge hearth + glowing coal pit + riveted iron hood + chimney + horned anvil + quench bucket
      root.add(this.box(0.92, 0.72, 0.94, -0.26, 0.36, 0, this.mats.brick));
      root.add(this.box(0.98, 0.08, 1.00, -0.26, 0.76, 0, this.mats.stone));
      // Raised hearth brick cheek walls around glowing coals
      root.add(this.box(0.12, 0.12, 0.62, -0.64, 0.85, 0.02, this.mats.brick));
      root.add(this.box(0.12, 0.12, 0.62, 0.12, 0.85, 0.02, this.mats.brick));
      const coals = this.box(0.62, 0.09, 0.52, -0.26, 0.815, 0.04, this.mats.ember);
      coals.castShadow = false;
      root.add(coals);
      // Sloped riveted iron hood + octagonal chimney flue stack
      root.add(this.box(0.86, 0.18, 0.44, -0.26, 1.06, -0.26, this.mats.rivetSteel));
      root.add(this.cyl(0.20, 0.28, 0.22, 8, -0.26, 1.25, -0.28, this.mats.rivetSteel));
      root.add(this.cyl(0.17, 0.18, 0.38, 8, -0.26, 1.50, -0.28, this.mats.ironDark));
      // Iron bellows handle & tongs leaning on forge corner
      root.add(this.cyl(0.015, 0.015, 0.56, 6, 0.14, 0.52, 0.40, this.mats.ironDark, -0.18, -0.12));
      // Banded oak stump + authentic blacksmith anvil with curved horn & heel
      root.add(this.cyl(0.22, 0.25, 0.50, 10, 0.48, 0.25, 0.02, this.mats.darkWood));
      root.add(this.cyl(0.235, 0.235, 0.035, 10, 0.44, 0.42, 0.02, this.mats.ironDark));
      root.add(this.box(0.32, 0.09, 0.22, 0.48, 0.545, 0.02, this.mats.ironDark));
      root.add(this.box(0.18, 0.13, 0.13, 0.48, 0.64, 0.02, this.mats.ironDark));
      root.add(this.box(0.42, 0.10, 0.17, 0.50, 0.75, 0.02, this.mats.steel));
      // Tapered anvil horn pointing left toward forge!
      root.add(this.cyl(0.022, 0.068, 0.24, 8, 0.19, 0.745, 0.02, this.mats.steel, 0, Math.PI / 2));
      // Water quench bucket beside stump
      root.add(this.cyl(0.16, 0.13, 0.28, 10, 0.48, 0.14, -0.34, this.mats.pine));
      root.add(this.cyl(0.162, 0.162, 0.028, 10, 0.22, 0.22, -0.34, this.mats.ironDark));
      root.add(this.cyl(0.142, 0.142, 0.015, 10, 0.48, 0.26, -0.34, this.mats.water));
    } else if (kind === 'reloading') {
      // Tactical steel ammo reloading station with cylindrical press, brass shell tray & powder hopper
      root.add(this.box(1.48, 0.09, 0.94, 0, 0.92, 0, this.mats.rivetSteel));
      for (const lx of [-0.66, 0.66]) {
        for (const lz of [-0.38, 0.38]) {
          root.add(this.box(0.09, 0.88, 0.09, lx, 0.44, lz, this.mats.ironDark));
        }
      }
      root.add(this.box(1.36, 0.05, 0.74, 0, 0.26, 0, this.mats.ironDark));
      // Twin military ammo cans with steel latches & carry handles on lower shelf
      for (const ax of [-0.38, 0.04]) {
        root.add(this.box(0.32, 0.22, 0.20, ax, 0.40, 0.05, this.mats.crateGreen));
        root.add(this.box(0.34, 0.04, 0.22, ax, 0.50, 0.05, this.mats.ironDark));
        root.add(this.box(0.14, 0.025, 0.03, ax, 0.535, 0.05, this.mats.steel));
      }
      // Red progressive reloading press with turret die head & ball-handle lever
      root.add(this.box(0.22, 0.10, 0.22, 0.46, 1.01, 0.22, this.mats.ironDark));
      root.add(this.cyl(0.024, 0.024, 0.34, 8, 0.40, 1.18, 0.19, this.mats.steel));
      root.add(this.cyl(0.024, 0.024, 0.34, 8, 0.52, 1.18, 0.19, this.mats.steel));
      root.add(this.cyl(0.088, 0.088, 0.09, 10, 0.46, 1.36, 0.22, this.mats.redPaint));
      root.add(this.cyl(0.028, 0.028, 0.09, 8, 0.46, 1.44, 0.22, this.mats.brass));
      root.add(this.cyl(0.015, 0.015, 0.36, 6, 0.59, 1.24, 0.36, this.mats.steel, -0.52, 0));
      root.add(this.cyl(0.036, 0.036, 0.06, 8, 0.59, 1.40, 0.45, this.mats.redPaint));
      // Brass shell loading tray populated with upright miniature brass casings
      root.add(this.box(0.42, 0.04, 0.26, -0.26, 0.985, 0.14, this.mats.ironDark));
      for (let rx = -1; rx <= 1; rx++) {
        for (let rz = -1; rz <= 1; rz++) {
          root.add(this.cyl(0.014, 0.015, 0.065, 6, -0.26 + rx * 0.10, 1.03, 0.14 + rz * 0.06, this.mats.brass));
        }
      }
      // Cylindrical powder hopper + funnel lid
      root.add(this.cyl(0.072, 0.055, 0.26, 10, 0.12, 1.10, -0.18, this.mats.ceramic));
      root.add(this.cyl(0.078, 0.078, 0.038, 10, 0.12, 1.245, -0.18, this.mats.redPaint));
      // Balance scale beam
      root.add(this.box(0.24, 0.022, 0.03, -0.34, 1.04, -0.16, this.mats.brass, 0, 0.12, 0.06));
      root.add(this.box(0.05, 0.09, 0.05, -0.34, 1.00, -0.16, this.mats.ironDark));
      // Back steel organizer rail with small parts bins
      root.add(this.box(1.42, 0.30, 0.09, 0, 1.11, -0.41, this.mats.ironDark));
      for (const bx of [-0.46, -0.18, 0.10, 0.38]) {
        root.add(this.box(0.22, 0.12, 0.08, bx, 1.11, -0.35, this.mats.crateGreen));
      }
    } else {
      // Cooking & Herbal Bench: oiled butcher block, twin burner stove, round copper kettle, skillet & hanging herbs
      root.add(this.box(1.48, 0.10, 0.96, 0, 0.91, 0, this.mats.butcherBlock));
      for (const lx of [-0.64, 0.64]) {
        for (const lz of [-0.36, 0.36]) {
          root.add(this.box(0.10, 0.87, 0.10, lx, 0.435, lz, this.mats.pine));
        }
      }
      root.add(this.box(1.32, 0.05, 0.72, 0, 0.28, 0, this.mats.pine));
      // Ceramic herb storage jars on lower shelf
      root.add(this.cyl(0.08, 0.09, 0.24, 8, -0.32, 0.42, 0.02, this.mats.ceramic));
      root.add(this.cyl(0.08, 0.09, 0.22, 8, -0.10, 0.41, -0.05, this.mats.ceramic));
      // Cast-iron twin camp stove with glowing burner rings
      root.add(this.box(0.68, 0.11, 0.56, -0.34, 1.015, -0.04, this.mats.ironDark));
      root.add(this.cyl(0.12, 0.12, 0.025, 10, -0.50, 1.08, -0.04, this.mats.burner));
      root.add(this.cyl(0.12, 0.12, 0.025, 10, -0.18, 1.08, -0.04, this.mats.burner));
      // Round copper stew kettle + lid knob + bail handle
      root.add(this.cyl(0.155, 0.145, 0.22, 12, -0.50, 1.20, -0.04, this.mats.copper));
      root.add(this.cyl(0.16, 0.16, 0.032, 12, -0.50, 1.325, -0.04, this.mats.brass));
      root.add(this.cyl(0.03, 0.025, 0.04, 8, -0.50, 1.36, -0.04, this.mats.darkWood));
      // Cast-iron skillet on right burner
      root.add(this.cyl(0.125, 0.115, 0.048, 12, -0.18, 1.11, -0.04, this.mats.ironDark));
      root.add(this.box(0.032, 0.02, 0.20, -0.18, 1.12, 0.16, this.mats.ironDark));
      // Herbal drying rack with 3 tied herb bundles
      root.add(this.box(0.055, 0.52, 0.055, 0.14, 1.21, -0.34, this.mats.darkWood));
      root.add(this.box(0.055, 0.52, 0.055, 0.64, 1.21, -0.34, this.mats.darkWood));
      root.add(this.box(0.58, 0.048, 0.044, 0.39, 1.45, -0.34, this.mats.darkWood));
      for (const hx of [0.24, 0.39, 0.54]) {
        root.add(this.cyl(0.012, 0.012, 0.08, 6, hx, 1.40, -0.34, this.mats.twine));
        root.add(this.cyl(0.032, 0.068, 0.20, 7, hx, 1.27, -0.34, this.mats.herbGreen));
      }
      // Scored wooden cutting board + steel cleaver blade
      root.add(this.box(0.42, 0.038, 0.32, 0.38, 0.98, 0.16, this.mats.pine));
      root.add(this.box(0.18, 0.012, 0.095, 0.34, 1.008, 0.14, this.mats.steel, 0, -0.32, 0));
      root.add(this.box(0.11, 0.028, 0.032, 0.47, 1.012, 0.185, this.mats.darkWood, 0, -0.32, 0));
    }
    // Embers share emissive materials (emberMats), so merging by material keeps pulse animation working!
    mergeStaticGroupByMaterial(root, { minShadowExtent: 0.28 });
    return root;
  }

  private readonly aliveKeysScratch = new Set<string>();

  sync(benches: ReadonlyArray<PlacedWorkbench>): void {
    const alive = this.aliveKeysScratch;
    alive.clear();
    for (let i = 0; i < benches.length; i++) {
      const b = benches[i];
      alive.add(b.key);
      let g = this.meshes.get(b.key);
      if (!g) {
        g = this.buildBenchModel(b.kind);
        g.userData.kind = b.kind;
        this.meshes.set(b.key, g);
        this.group.add(g);
      }
      g.position.set((b.vx + 0.5) * VOXEL_SIZE, b.vy * VOXEL_SIZE, (b.vz + 0.5) * VOXEL_SIZE);
      g.rotation.y = facingToYaw(b.facing);
    }
    for (const [key, g] of this.meshes) {
      if (!alive.has(key)) {
        disposeBatchedGroup(g);
        this.group.remove(g);
        this.meshes.delete(key);
      }
    }
  }

  update(elapsedSec: number): void {
    const pulse = 0.62 + Math.sin(elapsedSec * 5.2) * 0.14 + Math.sin(elapsedSec * 11.7) * 0.08;
    if (this.emberMats[0]) this.emberMats[0].emissiveIntensity = pulse;
    if (this.emberMats[1]) this.emberMats[1].emissiveIntensity = 0.22 + Math.sin(elapsedSec * 3.8) * 0.06;
  }

  static buildColliders(benches: ReadonlyArray<PlacedWorkbench>): SolidColliderBox[] {
    const out: SolidColliderBox[] = [];
    for (let i = 0; i < benches.length; i++) {
      const b = benches[i];
      const cx = (b.vx + 0.5) * VOXEL_SIZE;
      const cy = b.vy * VOXEL_SIZE;
      const cz = (b.vz + 0.5) * VOXEL_SIZE;
      const alongX = b.facing === 0 || b.facing === 1;

      const parts: Array<[number, number, number, number, number, number]> = [];
      if (b.kind === 'carpentry') {
        parts.push([0, 0.46, 0, 1.48, 0.92, 0.96]);
        parts.push([0, 1.15, -0.42, 1.44, 0.36, 0.10]);
      } else if (b.kind === 'smithing') {
        parts.push([-0.26, 0.45, 0, 0.92, 0.90, 0.94]);
        parts.push([-0.26, 1.25, -0.28, 0.44, 0.70, 0.38]);
        parts.push([0.48, 0.40, 0.02, 0.44, 0.80, 0.48]);
      } else if (b.kind === 'reloading') {
        parts.push([0, 0.46, 0, 1.48, 0.92, 0.94]);
        parts.push([0.46, 1.16, 0.24, 0.35, 0.60, 0.35]);
        parts.push([0, 1.10, -0.40, 1.42, 0.32, 0.12]);
      } else {
        parts.push([0, 0.46, 0, 1.48, 0.92, 0.96]);
        parts.push([-0.34, 1.15, -0.04, 0.62, 0.50, 0.56]);
        parts.push([0.38, 1.25, -0.34, 0.54, 0.50, 0.20]);
      }

      for (const [lx, ly, lz, sx, sy, sz] of parts) {
        let wx = lx;
        let wz = lz;
        if (b.facing === 0) {
          // yaw = PI
          wx = -lx;
          wz = -lz;
        } else if (b.facing === 2) {
          // yaw = +PI/2
          wx = lz;
          wz = -lx;
        } else if (b.facing === 3) {
          // yaw = -PI/2
          wx = -lz;
          wz = lx;
        }
        const wSx = alongX ? sx : sz;
        const wSz = alongX ? sz : sx;

        out.push({
          minX: cx + wx - wSx * 0.5,
          maxX: cx + wx + wSx * 0.5,
          minY: cy + ly - sy * 0.5,
          maxY: cy + ly + sy * 0.5,
          minZ: cz + wz - wSz * 0.5,
          maxZ: cz + wz + wSz * 0.5,
        });
      }
    }
    return out;
  }

  dispose(): void {
    for (const g of this.meshes.values()) disposeBatchedGroup(g);
    for (const g of this.geoCache.values()) g.dispose();
    this.geoCache.clear();
    for (const g of this.cylGeoCache.values()) g.dispose();
    this.cylGeoCache.clear();
    this.shadowGeo.dispose();
    this.shadowTex.dispose();
    this.shadowMat.dispose();
    for (const m of Object.values(this.mats)) {
      disposePbrMaterial(m);
    }
    this.meshes.clear();
  }
}
