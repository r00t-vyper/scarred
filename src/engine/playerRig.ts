/**
 * Shared Layered 3D Voxel Humanoid Rig (PlayerRig)
 *
 * Used BOTH by Multiplayer Remote Players (`RemotePlayerRenderer`) AND the
 * interactive 3D survivor preview inside the `[Tab]` / `[I]` Equipment Modal.
 * Preserves exact 32 px/m box UV pixel parity and 16x16 NearestFilter pixel textures:
 * - Layer 0: Skin, hair & 16x16 weathered survivor face
 * - Layer 1: Clothing textures driven by `jacket` / `pants` / `boots` GearRegistry defs + outfitHex
 * - Layer 2: Inflated armor/vest/hat/face-mask shells (`transparent: false`, `alphaTest: 0.5`,
 *            `side: THREE.DoubleSide`), 3D back-mounted backpack scaled by tier, and left-wrist wristwatch!
 */

import * as THREE from 'three';
import {
  GearTextureSpec,
  NetGearSignature,
  getGearItem,
} from '../sim/gearRegistry';
import { DEFAULT_OUTFIT_HEX } from '../sim/netProtocol';
import { BillboardMuzzleFlash } from './muzzleFlashPool';

function createSeededRng(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return ((s >>> 0) % 1000) / 1000;
  };
}

function parseHexColor(hexStr: string | undefined, fallback = 0x555e50): number {
  if (!hexStr) return fallback;
  const cleaned = hexStr.replace('#', '');
  const n = parseInt(cleaned, 16);
  return Number.isFinite(n) ? n : fallback;
}

function applyRigBoxUVs(geo: THREE.BoxGeometry, w: number, h: number, d: number): THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const scales: Array<[number, number]> = [
    [d / 0.5, h / 0.5],
    [d / 0.5, h / 0.5],
    [w / 0.5, d / 0.5],
    [w / 0.5, d / 0.5],
    [w / 0.5, h / 0.5],
    [w / 0.5, h / 0.5],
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

function makeGearPatternTex(
  spec: GearTextureSpec,
  seed: number,
  cutoutAlpha = false,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const rnd = createSeededRng(seed);

  const base = parseHexColor(spec.baseHex, 0x5a6352);
  const acc = parseHexColor(spec.accentHex, 0x353c30);
  const det = parseHexColor(spec.detailHex ?? spec.accentHex, acc);

  const br = (base >> 16) & 255;
  const bg = (base >> 8) & 255;
  const bb = base & 255;
  const ar = (acc >> 16) & 255;
  const ag = (acc >> 8) & 255;
  const ab = acc & 255;
  const dr = (det >> 16) & 255;
  const dg = (det >> 8) & 255;
  const db = det & 255;

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      // Optional crisp cutout vents/slits for outer Layer 2 armor shells (alphaTest: 0.5)
      if (cutoutAlpha && (spec.pattern === 'kevlar_rig' || spec.pattern === 'plate_carrier')) {
        if ((y === 15 && (x === 0 || x === 15)) || (y === 0 && (x === 7 || x === 8))) {
          ctx.clearRect(x, y, 1, 1);
          continue;
        }
      }
      const grain = Math.round((rnd() - 0.5) * 18);
      let r = br + grain;
      let g = bg + grain;
      let b = bb + grain;

      if (spec.pattern === 'flannel_plaid') {
        if (x % 4 === 0 || y % 4 === 0) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        } else if (x % 4 === 2 && y % 4 === 2) {
          r = dr + grain;
          g = dg + grain;
          b = db + grain;
        }
      } else if (spec.pattern === 'plate_carrier' || spec.pattern === 'kevlar_rig') {
        const molle = y % 3 === 1 || x % 4 === 0;
        if (molle) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        } else if (y === 4 || y === 10) {
          r = dr + grain;
          g = dg + grain;
          b = db + grain;
        }
      } else if (spec.pattern === 'hazmat_suit') {
        if (y === 7 || y === 8 || x === 0 || x === 15) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        }
      } else if (spec.pattern === 'denim_jeans' || spec.pattern === 'cargo_pants') {
        const twill = (x + y) % 3 === 0 ? 10 : -8;
        r += twill;
        g += twill;
        b += twill + 3;
        if (spec.pattern === 'cargo_pants' && y >= 5 && y <= 9 && (x <= 3 || x >= 12)) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        }
      } else if (spec.pattern === 'tattered_shirt') {
        if (((x * 13 + y * 29) & 15) > 12) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        }
      } else if (spec.pattern === 'leather_duster' || spec.pattern === 'work_boots' || spec.pattern === 'combat_boots') {
        if (y % 5 === 0 || x === 7) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        }
      } else if (spec.pattern === 'backpack_shell') {
        if (y === 4 || y === 12 || x === 3 || x === 12) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        }
      } else if (spec.pattern === 'face_mask') {
        if (y >= 6 && y <= 10 && x >= 4 && x <= 11) {
          r = dr + grain;
          g = dg + grain;
          b = db + grain;
        } else if (y === 2 || y === 14) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        }
      } else if (spec.pattern === 'helmet_shell' || spec.pattern === 'knit_beanie') {
        if (y === 13 || y === 14) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        }
      } else if (spec.pattern === 'hemp_weave') {
        const warp = (x % 3 === 0) !== (y % 3 === 0);
        if (warp) {
          r = Math.round(r * 0.72 + ar * 0.28);
          g = Math.round(g * 0.72 + ag * 0.28);
          b = Math.round(b * 0.72 + ab * 0.28);
        } else if (x % 6 === 3 && y % 6 === 3) {
          r = dr + grain;
          g = dg + grain;
          b = db + grain;
        }
      } else if (spec.pattern === 'riot_plate') {
        const rib = y % 4 === 0 || (x >= 2 && x <= 13 && y === 7);
        const edge = x <= 1 || x >= 14;
        if (rib) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if (edge) {
          r = dr + grain; g = dg + grain; b = db + grain;
        }
      } else if (spec.pattern === 'riveted_steel') {
        const seam = x === 7 || y === 7 || x === 0 || x === 15;
        const rivet = (x === 2 || x === 13) && (y === 2 || y === 6 || y === 10 || y === 13);
        const sheen = (x + y) % 8 === 0;
        if (rivet) {
          r = dr + 20; g = dg + 20; b = db + 20;
        } else if (seam) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if (sheen) {
          r += 14; g += 14; b += 16;
        }
      } else if (spec.pattern === 'tire_tread') {
        const tread = ((x + y) % 4 === 0) || (x === 7 || x === 8);
        const bolt = (x === 2 || x === 13) && (y === 3 || y === 12);
        if (bolt) {
          r = dr + grain; g = dg + grain; b = db + grain;
        } else if (tread) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        }
      } else if (spec.pattern === 'brigandine_stud') {
        const stud = (x % 4 === 1) && (y % 4 === 1);
        const strap = y === 0 || y === 15 || x === 7;
        if (stud) {
          r = dr + 15; g = dg + 15; b = db + 15;
        } else if (strap) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        }
      } else if (spec.pattern === 'quilted_diamond') {
        const diag = ((x + y) % 5 === 0) || (((x - y) + 16) % 5 === 0);
        if (diag) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if ((x + y) % 5 === 2) {
          r = Math.round(r * 0.72 + dr * 0.28);
          g = Math.round(g * 0.72 + dg * 0.28);
          b = Math.round(b * 0.72 + db * 0.28);
        }
      } else if (spec.pattern === 'ghillie_camo') {
        const tuft = ((x * 7 + y * 13) % 7);
        if (tuft <= 1) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if (tuft === 4 || tuft === 5) {
          r = dr + grain; g = dg + grain; b = db + grain;
        }
      } else if (spec.pattern === 'parka_insulated') {
        const collar = y <= 2;
        const baffle = y === 6 || y === 10 || y === 14;
        if (collar) {
          r = dr + grain; g = dg + grain; b = db + grain;
        } else if (baffle) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        }
      } else if (spec.pattern === 'welding_visor') {
        const slit = y >= 5 && y <= 8 && x >= 3 && x <= 12;
        const frame = y === 4 || y === 9 || x === 2 || x === 13;
        if (slit) {
          r = dr + grain; g = dg + grain; b = db + grain;
        } else if (frame) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        }
      } else if (spec.pattern === 'kettle_helm') {
        const brim = y >= 12;
        const gloss = y === 4 || (y === 5 && x < 10);
        if (brim) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if (gloss) {
          r = dr + grain; g = dg + grain; b = db + grain;
        }
      } else if (spec.pattern === 'moto_shell') {
        const stripe = x === 7 || x === 8;
        const visor = y >= 6 && y <= 10 && x >= 3 && x <= 12;
        if (visor) {
          r = 24; g = 30; b = 36;
        } else if (stripe) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if (y === 11) {
          r = dr + grain; g = dg + grain; b = db + grain;
        }
      } else if (spec.pattern === 'ceramic_hex') {
        const hexEdge = ((x % 4 === 0) && (y % 3 !== 0)) || (y % 3 === 0);
        if (hexEdge) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if ((x + y) % 6 === 2) {
          r = Math.round(r * 0.78 + dr * 0.22);
          g = Math.round(g * 0.78 + dg * 0.22);
          b = Math.round(b * 0.78 + db * 0.22);
        }
      } else if (spec.pattern === 'exclusion_gold') {
        const hazard = ((x + y) % 4 < 2) && (y >= 11 || y <= 2);
        const plate = x >= 3 && x <= 12 && y >= 4 && y <= 10;
        if (hazard) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if (plate && (y === 4 || y === 10 || x === 3 || x === 12)) {
          r = dr + grain; g = dg + grain; b = db + grain;
        }
      } else if (spec.pattern === 'rain_shell') {
        const sheen = (x - y + 16) % 7 === 0;
        const seam = x === 7 || y === 12;
        if (seam) {
          r = ar + grain; g = ag + grain; b = ab + grain;
        } else if (sheen) {
          r = dr + grain; g = dg + grain; b = db + grain;
        }
      } else if (spec.pattern === 'wristwatch' || spec.pattern === 'trinket_charm') {
        const border = x === 0 || y === 0 || x === 15 || y === 15;
        const shine = x + y >= 11 && x + y <= 14;
        if (border) {
          r = ar + grain;
          g = ag + grain;
          b = ab + grain;
        } else if (shine) {
          r = dr + 18;
          g = dg + 18;
          b = db + 14;
        }
      } else {
        if (((x ^ y) & 1) === 0) {
          r = Math.round(r * 0.65 + ar * 0.35);
          g = Math.round(g * 0.65 + ag * 0.35);
          b = Math.round(b * 0.65 + ab * 0.35);
        }
      }

      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

export interface ResolvedClothingSpecs {
  jacket: GearTextureSpec;
  pants: GearTextureSpec;
  boots: GearTextureSpec;
  cuffHex: string;
  gloveHex: string;
  gloveAccentHex: string;
}

export function resolveEquippedClothingSpecs(
  gear: NetGearSignature | null | undefined,
  outfitHex = DEFAULT_OUTFIT_HEX,
): ResolvedClothingSpecs {
  const undersuitDef = getGearItem(gear?.undersuit);
  const jacketDef = getGearItem(gear?.jacket);
  const pantsDef = getGearItem(gear?.pants);
  const bootsDef = getGearItem(gear?.boots);
  const fallbackBase = `#${(outfitHex & 0xffffff).toString(16).padStart(6, '0')}`;
  const fallbackAcc = `#${new THREE.Color(outfitHex).multiplyScalar(0.68).getHexString()}`;

  const jacket: GearTextureSpec = jacketDef
    ? jacketDef.texture
    : undersuitDef
      ? undersuitDef.texture
      : {
          pattern: 'tattered_shirt',
          baseHex: fallbackBase,
          accentHex: fallbackAcc,
        };
  const pants: GearTextureSpec = pantsDef
    ? pantsDef.texture
    : undersuitDef
      ? undersuitDef.texture
      : { pattern: 'denim_jeans', baseHex: '#364659', accentHex: '#232e3c' };
  const boots: GearTextureSpec = bootsDef
    ? bootsDef.texture
    : { pattern: 'work_boots', baseHex: '#3b291d', accentHex: '#20150e' };

  const vestDef = getGearItem(gear?.vest);
  const cuffHex = undersuitDef?.texture.baseHex ?? jacket.accentHex ?? jacket.baseHex;
  const gloveHex = vestDef?.texture.accentHex ?? (bootsDef ? boots.baseHex : '#47382c');
  const gloveAccentHex = vestDef ? '#252826' : '#2c2119';

  return { jacket, pants, boots, cuffHex, gloveHex, gloveAccentHex };
}

export { makeGearPatternTex };

function makeSurvivorFaceTex(seed: number, hairHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const rnd = createSeededRng(seed);
  const hr = (hairHex >> 16) & 255;
  const hg = (hairHex >> 8) & 255;
  const hb = hairHex & 255;

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const grain = Math.round((rnd() - 0.5) * 14);
      let r = 216 + grain;
      let g = 172 + grain;
      let b = 138 + grain;
      if (y <= 3 || (y === 4 && (x <= 1 || x >= 14))) {
        r = hr + grain;
        g = hg + grain;
        b = hb + grain;
      } else if (y === 5 && ((x >= 3 && x <= 5) || (x >= 10 && x <= 12))) {
        r = 56;
        g = 40;
        b = 28;
      } else if (y === 7 && (x === 4 || x === 11)) {
        r = 30;
        g = 38;
        b = 46;
      } else if (y === 7 && (x === 5 || x === 10)) {
        r = 232;
        g = 230;
        b = 224;
      } else if ((y === 8 || y === 9) && (x === 7 || x === 8)) {
        r -= 16;
        g -= 16;
        b -= 14;
      } else if (y === 11 && x >= 6 && x <= 9) {
        r = 148;
        g = 92;
        b = 82;
      }
      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function makeHairTex(seed: number, hairHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const rnd = createSeededRng(seed);
  const hr = (hairHex >> 16) & 255;
  const hg = (hairHex >> 8) & 255;
  const hb = hairHex & 255;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const grain = Math.round((rnd() - 0.5) * 18);
      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, hr + grain))},${Math.max(0, Math.min(255, hg + grain))},${Math.max(0, Math.min(255, hb + grain))})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

export interface PlayerRigOptions {
  seed?: number;
  outfitHex?: number;
  gear?: NetGearSignature | null;
  showShadow?: boolean;
}

export interface PlayerRigAnimOptions {
  anim: string;
  stance?: 'stand' | 'crouch' | 'prone';
  pitch?: number;
  stridePhase: number;
  swingPhase?: number;
  reloadPhase?: number;
  dt?: number;
  timeSec: number;
  hitFlash?: number;
  sleeping?: boolean;
  alive?: boolean;
  sliding?: boolean;
  lean?: number;
  mountedVehicle?: 'none' | 'bike' | 'moped' | 'kayak' | 'couch';
  vehicleSeat?: 0 | 1;
  vehicleLean?: number;
  pedalPhase?: number;
  paddlePhase?: number;
  steerInput?: number;
}

export class PlayerRig {
  readonly root = new THREE.Group();
  readonly bodyGroup = new THREE.Group();
  readonly headPivot = new THREE.Group();
  readonly leftArm = new THREE.Group();
  readonly leftElbow = new THREE.Group();
  readonly rightArm = new THREE.Group();
  readonly rightElbow = new THREE.Group();
  readonly leftLeg = new THREE.Group();
  readonly leftKnee = new THREE.Group();
  readonly rightLeg = new THREE.Group();
  readonly rightKnee = new THREE.Group();
  readonly heldGun = new THREE.Group();
  readonly heldBow = new THREE.Group();
  readonly heldMelee = new THREE.Group();
  readonly heldBlock: THREE.Mesh;
  readonly muzzleFlash: BillboardMuzzleFlash;

  private readonly seed: number;
  private outfitHex: number;
  private lastGearSigKey = '';
  private remoteAttsGroup: THREE.Group | null = null;
  private shootRecoil = 0;

  // Base static geometries/materials/textures
  private readonly staticGeos: THREE.BufferGeometry[] = [];
  private readonly staticMats: THREE.Material[] = [];
  private readonly staticTexs: THREE.Texture[] = [];

  // Layer 1 clothing refs (swapped cleanly when jacket/pants/boots change)
  private readonly torsoMesh: THREE.Mesh;
  private readonly lSleeveMesh: THREE.Mesh;
  private readonly lElbowCapMesh: THREE.Mesh;
  private readonly lForearmMesh: THREE.Mesh;
  private readonly rSleeveMesh: THREE.Mesh;
  private readonly rElbowCapMesh: THREE.Mesh;
  private readonly rForearmMesh: THREE.Mesh;
  private readonly lThighMesh: THREE.Mesh;
  private readonly lKneeCapMesh: THREE.Mesh;
  private readonly lShinMesh: THREE.Mesh;
  private readonly rThighMesh: THREE.Mesh;
  private readonly rKneeCapMesh: THREE.Mesh;
  private readonly rShinMesh: THREE.Mesh;
  private readonly lBootMesh: THREE.Mesh;
  private readonly rBootMesh: THREE.Mesh;
  private readonly headMesh: THREE.Mesh;
  private readonly teamArmbandMesh: THREE.Mesh;
  private readonly teamArmbandMat: THREE.MeshStandardMaterial;

  // Dynamic gear Layer 2 attachments + textures/mats/geos disposed on gear change
  private readonly gearAttachments: THREE.Object3D[] = [];
  private readonly gearGeos: THREE.BufferGeometry[] = [];
  private readonly gearMats: THREE.Material[] = [];
  private readonly gearTexs: THREE.Texture[] = [];

  constructor(options: PlayerRigOptions = {}) {
    this.seed = options.seed ?? 137;
    this.outfitHex = options.outfitHex ?? DEFAULT_OUTFIT_HEX;
    // Enforce YXZ Euler order on body and joints so world yaw applies BEFORE pitch/roll (fixes barrel-rolling in prone, sprint, slide, lean, bike, kayak)
    this.bodyGroup.rotation.order = 'YXZ';
    this.headPivot.rotation.order = 'YXZ';
    this.leftArm.rotation.order = 'YXZ';
    this.leftElbow.rotation.order = 'YXZ';
    this.rightArm.rotation.order = 'YXZ';
    this.rightElbow.rotation.order = 'YXZ';
    this.leftLeg.rotation.order = 'YXZ';
    this.leftKnee.rotation.order = 'YXZ';
    this.rightLeg.rotation.order = 'YXZ';
    this.rightKnee.rotation.order = 'YXZ';
    this.root.add(this.bodyGroup);

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.staticGeos.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.staticMats.push(m);
      return m;
    };
    const makeStaticBox = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material | THREE.Material[],
      worldUV = true,
    ): THREE.Mesh => {
      const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
      if (worldUV) applyRigBoxUVs(geo, w, h, d);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const hairHex = 0x3a2a1e;
    const faceTex = makeSurvivorFaceTex(this.seed + 19, hairHex);
    const hairTex = makeHairTex(this.seed + 23, hairHex);
    this.staticTexs.push(faceTex, hairTex);

    const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd2a884, roughness: 0.84 }));
    const faceMat = trackMat(new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.82 }));
    const hairMat = trackMat(new THREE.MeshStandardMaterial({ map: hairTex, roughness: 0.9 }));
    const gunMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.44, metalness: 0.65 }));
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6e472a, roughness: 0.82 }));
    const blockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b7c54, roughness: 0.88 }));
    const beltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b221c, roughness: 0.88 }));

    const defaultMat = trackMat(new THREE.MeshStandardMaterial({ color: this.outfitHex, roughness: 0.86 }));

    // Layer 0 + Layer 1 Core Anatomy
    this.torsoMesh = makeStaticBox(0.42, 0.56, 0.24, defaultMat);
    this.torsoMesh.position.set(0, 1.07, 0);
    this.bodyGroup.add(this.torsoMesh);

    const belt = makeStaticBox(0.435, 0.072, 0.26, beltMat);
    belt.position.set(0, 0.81, 0);
    this.bodyGroup.add(belt);

    const neck = makeStaticBox(0.11, 0.08, 0.11, skinMat);
    neck.position.set(0, 1.36, 0);
    this.bodyGroup.add(neck);

    this.headPivot.position.set(0, 1.49, 0);
    this.headMesh = makeStaticBox(
      0.25,
      0.26,
      0.25,
      [hairMat, hairMat, hairMat, skinMat, faceMat, hairMat],
      false,
    );
    this.headPivot.add(this.headMesh);
    this.bodyGroup.add(this.headPivot);

    // Articulated Arms (shoulder -> upper arm -> elbow joint -> forearm -> hand)
    this.leftArm.position.set(-0.275, 1.29, 0);
    this.lSleeveMesh = makeStaticBox(0.14, 0.23, 0.15, defaultMat);
    this.lSleeveMesh.position.set(0, -0.10, 0);
    this.lElbowCapMesh = makeStaticBox(0.136, 0.08, 0.146, defaultMat);
    this.lElbowCapMesh.position.set(0, -0.21, 0);
    this.leftElbow.position.set(0, -0.21, 0);
    this.lForearmMesh = makeStaticBox(0.128, 0.22, 0.138, defaultMat);
    this.lForearmMesh.position.set(0, -0.105, 0);
    const lHand = makeStaticBox(0.115, 0.115, 0.115, skinMat);
    lHand.position.set(0, -0.245, 0);
    this.leftElbow.add(this.lForearmMesh, lHand);
    this.leftArm.add(this.lSleeveMesh, this.lElbowCapMesh, this.leftElbow);
    this.bodyGroup.add(this.leftArm);

    this.rightArm.position.set(0.275, 1.29, 0);
    this.rSleeveMesh = makeStaticBox(0.14, 0.23, 0.15, defaultMat);
    this.rSleeveMesh.position.set(0, -0.10, 0);
    this.rElbowCapMesh = makeStaticBox(0.136, 0.08, 0.146, defaultMat);
    this.rElbowCapMesh.position.set(0, -0.21, 0);
    this.rightElbow.position.set(0, -0.21, 0);
    this.rForearmMesh = makeStaticBox(0.128, 0.22, 0.138, defaultMat);
    this.rForearmMesh.position.set(0, -0.105, 0);
    const rHand = makeStaticBox(0.115, 0.115, 0.115, skinMat);
    rHand.position.set(0, -0.245, 0);
    this.rightElbow.add(this.rForearmMesh, rHand);
    this.teamArmbandMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdc4a40,
        emissive: 0x220808,
        emissiveIntensity: 0.25,
        roughness: 0.68,
        metalness: 0.04,
      }),
    );
    this.teamArmbandMesh = makeStaticBox(0.168, 0.072, 0.178, this.teamArmbandMat, false);
    this.teamArmbandMesh.position.set(0, -0.095, 0);
    this.teamArmbandMesh.visible = false;
    this.rightArm.add(this.rSleeveMesh, this.teamArmbandMesh, this.rElbowCapMesh, this.rightElbow);

    // Held props anchored cleanly to right hand at (0, -0.24, 0) and aligned along arm axis (-Y local -> +Z forward when raised)
    const gunBody = makeStaticBox(0.06, 0.08, 0.48, gunMat);
    gunBody.position.set(0, -0.02, 0.20);
    const gunStock = makeStaticBox(0.05, 0.09, 0.16, woodMat);
    gunStock.position.set(0, -0.04, -0.06);
    this.heldGun.add(gunBody, gunStock);
    this.muzzleFlash = new BillboardMuzzleFlash(0.46, 12);
    this.muzzleFlash.sprite.position.set(0, -0.01, 0.52);
    this.heldGun.add(this.muzzleFlash.sprite);
    this.heldGun.position.set(0, -0.24, 0.02);
    this.heldGun.rotation.set(Math.PI * 0.5, 0, 0);
    this.heldGun.visible = false;
    this.rightElbow.add(this.heldGun);

    // Dedicated 3P Hunting Bow mounted in left hand when equipped (curved laminate riser, reflex limbs, taut string, nocked arrow)
    const bowRiserMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3a4236, roughness: 0.72, metalness: 0.25 }));
    const bowLimbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.48, metalness: 0.5 }));
    const bowStringMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xd9d2c0 }));
    const bowFeatherMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb8382e, roughness: 0.85 }));
    const bowRiser = makeStaticBox(0.032, 0.34, 0.046, bowRiserMat, false);
    const bowGrip3p = makeStaticBox(0.038, 0.11, 0.052, woodMat, false);
    bowGrip3p.position.set(0, -0.02, -0.01);
    const bowLimbTop = makeStaticBox(0.022, 0.30, 0.034, bowLimbMat, false);
    bowLimbTop.position.set(0, 0.28, -0.06);
    bowLimbTop.rotation.x = 0.44;
    const bowLimbBot = makeStaticBox(0.022, 0.30, 0.034, bowLimbMat, false);
    bowLimbBot.position.set(0, -0.28, -0.06);
    bowLimbBot.rotation.x = -0.44;
    const bowStr = makeStaticBox(0.005, 0.84, 0.005, bowStringMat, false);
    bowStr.position.set(0, 0, -0.14);
    const arrowShaft3p = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.56, 6)), woodMat);
    arrowShaft3p.rotation.x = Math.PI * 0.5;
    arrowShaft3p.position.set(0, 0.03, 0.14);
    const arrowTip3p = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.015, 0.05, 4)), gunMat);
    arrowTip3p.rotation.x = Math.PI * 0.5;
    arrowTip3p.position.set(0, 0.03, 0.44);
    const arrowFletch3p = makeStaticBox(0.026, 0.026, 0.08, bowFeatherMat, false);
    arrowFletch3p.position.set(0, 0.03, -0.10);
    this.heldBow.add(bowRiser, bowGrip3p, bowLimbTop, bowLimbBot, bowStr, arrowShaft3p, arrowTip3p, arrowFletch3p);
    this.heldBow.position.set(0, -0.25, 0.03);
    this.heldBow.rotation.set(Math.PI * 0.5, 0, 0);
    this.heldBow.visible = false;
    this.leftElbow.add(this.heldBow);

    const meleeBar = makeStaticBox(0.042, 0.46, 0.042, gunMat);
    meleeBar.position.set(0, 0.0, 0.22);
    meleeBar.rotation.x = Math.PI * 0.5;
    this.heldMelee.add(meleeBar);
    this.heldMelee.position.set(0, -0.24, 0.02);
    this.heldMelee.rotation.set(Math.PI * 0.45, 0, 0);
    this.heldMelee.visible = false;
    this.rightElbow.add(this.heldMelee);

    this.heldBlock = makeStaticBox(0.18, 0.18, 0.18, blockMat);
    this.heldBlock.position.set(0, -0.28, 0.08);
    this.heldBlock.visible = false;
    this.rightElbow.add(this.heldBlock);

    this.bodyGroup.add(this.rightArm);

    // Articulated Legs & boots (hip -> thigh -> knee joint -> shin -> boot)
    this.leftLeg.position.set(-0.11, 0.78, 0);
    this.lThighMesh = makeStaticBox(0.17, 0.32, 0.18, defaultMat);
    this.lThighMesh.position.set(0, -0.15, 0);
    this.lKneeCapMesh = makeStaticBox(0.164, 0.085, 0.174, defaultMat);
    this.lKneeCapMesh.position.set(0, -0.31, 0);
    this.leftKnee.position.set(0, -0.31, 0);
    this.lShinMesh = makeStaticBox(0.158, 0.27, 0.166, defaultMat);
    this.lShinMesh.position.set(0, -0.135, 0);
    this.lBootMesh = makeStaticBox(0.18, 0.20, 0.24, defaultMat);
    this.lBootMesh.position.set(0, -0.37, 0.03);
    this.leftKnee.add(this.lShinMesh, this.lBootMesh);
    this.leftLeg.add(this.lThighMesh, this.lKneeCapMesh, this.leftKnee);
    this.bodyGroup.add(this.leftLeg);

    this.rightLeg.position.set(0.11, 0.78, 0);
    this.rThighMesh = makeStaticBox(0.17, 0.32, 0.18, defaultMat);
    this.rThighMesh.position.set(0, -0.15, 0);
    this.rKneeCapMesh = makeStaticBox(0.164, 0.085, 0.174, defaultMat);
    this.rKneeCapMesh.position.set(0, -0.31, 0);
    this.rightKnee.position.set(0, -0.31, 0);
    this.rShinMesh = makeStaticBox(0.158, 0.27, 0.166, defaultMat);
    this.rShinMesh.position.set(0, -0.135, 0);
    this.rBootMesh = makeStaticBox(0.18, 0.20, 0.24, defaultMat);
    this.rBootMesh.position.set(0, -0.37, 0.03);
    this.rightKnee.add(this.rShinMesh, this.rBootMesh);
    this.rightLeg.add(this.rThighMesh, this.rKneeCapMesh, this.rightKnee);
    this.bodyGroup.add(this.rightLeg);

    if (options.showShadow !== false) {
      const shadowGeo = trackGeo(new THREE.CircleGeometry(0.29, 14));
      const shadowMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x090b0d,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        }),
      );
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI * 0.5;
      shadow.position.set(0, 0.016, 0);
      this.bodyGroup.add(shadow);
    }

    this.applyGear(options.gear ?? null, this.outfitHex);
  }

  private clearDynamicGear(): void {
    for (const obj of this.gearAttachments) {
      obj.parent?.remove(obj);
    }
    this.gearAttachments.length = 0;
    for (const g of this.gearGeos) g.dispose();
    for (const m of this.gearMats) m.dispose();
    for (const t of this.gearTexs) t.dispose();
    this.gearGeos.length = 0;
    this.gearMats.length = 0;
    this.gearTexs.length = 0;
  }

  setTeamColor(hex: number | null): void {
    const visible = hex !== null && Number.isFinite(hex);
    if (visible) {
      this.teamArmbandMat.color.setHex(hex);
      this.teamArmbandMat.emissive.setHex(hex).multiplyScalar(0.18);
    }
    this.teamArmbandMesh.visible = visible;
  }

  applyGear(gear: NetGearSignature | null | undefined, outfitHex?: number): void {
    const nextHex = typeof outfitHex === 'number' ? outfitHex : this.outfitHex;
    const key = gear
      ? `${nextHex}|${gear.head ?? ''}|${gear.face ?? ''}|${gear.vest ?? ''}|${gear.jacket ?? ''}|${gear.undersuit ?? ''}|${gear.pants ?? ''}|${gear.boots ?? ''}|${gear.backpack ?? ''}|${gear.watch ?? ''}`
      : `${nextHex}|`;
    if (key === this.lastGearSigKey) return;
    this.lastGearSigKey = key;
    this.outfitHex = nextHex;

    this.clearDynamicGear();

    const makeGearGeo = (w: number, h: number, d: number, worldUV = true) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (worldUV) applyRigBoxUVs(g, w, h, d);
      this.gearGeos.push(g);
      return g;
    };

    const makeGearMat = (spec: GearTextureSpec, salt: number, isLayer2 = false): THREE.MeshStandardMaterial => {
      const tex = makeGearPatternTex(spec, this.seed + salt, isLayer2);
      this.gearTexs.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: isLayer2 ? 0.76 : 0.88,
        metalness: spec.pattern === 'plate_carrier' ? 0.22 : 0.04,
        transparent: false,
        alphaTest: isLayer2 ? 0.5 : 0.0,
        side: isLayer2 ? THREE.DoubleSide : THREE.FrontSide,
      });
      this.gearMats.push(mat);
      return mat;
    };

    const attachBox = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(makeGearGeo(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      this.gearAttachments.push(mesh);
      return mesh;
    };

    // --- Layer 0.5: Undersuit (Hazmat / Thermal / Bio-mesh liner) ---
    const undersuitDef = getGearItem(gear?.undersuit);
    const jacketDef = getGearItem(gear?.jacket);
    const undersuitMat = undersuitDef ? makeGearMat(undersuitDef.texture, 355, false) : null;

    // --- Layer 1: Jacket / Shirt ---
    const jacketSpec: GearTextureSpec = jacketDef
      ? jacketDef.texture
      : undersuitDef
        ? undersuitDef.texture
        : {
            pattern: 'tattered_shirt',
            baseHex: `#${(this.outfitHex & 0xffffff).toString(16).padStart(6, '0')}`,
            accentHex: `#${new THREE.Color(this.outfitHex).multiplyScalar(0.68).getHexString()}`,
          };
    const jacketMat = !jacketDef && undersuitMat ? undersuitMat : makeGearMat(jacketSpec, 101, false);
    this.torsoMesh.material = jacketMat;
    this.lSleeveMesh.material = jacketMat;
    this.lElbowCapMesh.material = jacketMat;
    this.lForearmMesh.material = jacketMat;
    this.rSleeveMesh.material = jacketMat;
    this.rElbowCapMesh.material = jacketMat;
    this.rForearmMesh.material = jacketMat;

    // --- Layer 1: Pants ---
    const pantsDef = getGearItem(gear?.pants);
    const pantsMat =
      !pantsDef && undersuitMat
        ? undersuitMat
        : makeGearMat(
            pantsDef
              ? pantsDef.texture
              : { pattern: 'denim_jeans', baseHex: '#364659', accentHex: '#232e3c' },
            202,
            false,
          );
    this.lThighMesh.material = pantsMat;
    this.lKneeCapMesh.material = pantsMat;
    this.lShinMesh.material = pantsMat;
    this.rThighMesh.material = pantsMat;
    this.rKneeCapMesh.material = pantsMat;
    this.rShinMesh.material = pantsMat;

    // --- Layer 1: Boots ---
    const bootsDef = getGearItem(gear?.boots);
    const bootsMat = makeGearMat(
      bootsDef
        ? bootsDef.texture
        : { pattern: 'work_boots', baseHex: '#3b291d', accentHex: '#20150e' },
      303,
      false,
    );
    this.lBootMesh.material = bootsMat;
    this.rBootMesh.material = bootsMat;

    // Undersuit collar, front seam peek, cuffs & ankle gaiters anchored on articulated joints
    if (undersuitDef && undersuitMat) {
      attachBox(this.bodyGroup, 0.23, 0.068, 0.21, 0, 1.355, 0, undersuitMat);
      attachBox(this.bodyGroup, 0.11, 0.24, 0.016, 0, 1.23, 0.123, undersuitMat);
      attachBox(this.leftElbow, 0.132, 0.055, 0.142, 0, -0.205, 0, undersuitMat);
      attachBox(this.rightElbow, 0.132, 0.055, 0.142, 0, -0.205, 0, undersuitMat);
      attachBox(this.leftKnee, 0.176, 0.055, 0.188, 0, -0.25, 0, undersuitMat);
      attachBox(this.rightKnee, 0.176, 0.055, 0.188, 0, -0.25, 0, undersuitMat);
    }

    // --- Layer 2: Outer Armor / Tactical Vest / Duster / Hazmat ---
    const vestDef = getGearItem(gear?.vest);
    if (vestDef) {
      const off = Math.max(0.025, Math.min(0.08, vestDef.offset));
      const vestMat = makeGearMat(vestDef.texture, 404, true);
      // Inflated torso shell + tactical collar/shoulders
      attachBox(this.bodyGroup, 0.42 + off, 0.40 + off * 0.5, 0.24 + off, 0, 1.11, 0, vestMat);
      attachBox(this.bodyGroup, 0.34, 0.14, 0.05, 0, 1.12, 0.12 + off * 0.6, vestMat);
      attachBox(this.bodyGroup, 0.34, 0.18, 0.05, 0, 1.12, -(0.12 + off * 0.6), vestMat);
    }

    // --- Layer 2: Headgear (Helmet / Cowboy Hat / Beanie / Hazmat Hood) ---
    const headDef = getGearItem(gear?.head);
    if (headDef) {
      const off = Math.max(0.025, Math.min(0.07, headDef.offset));
      const headGearMat = makeGearMat(headDef.texture, 505, true);
      if (headDef.id.includes('cowboy') || headDef.id.includes('ranch') || headDef.id.includes('hat')) {
        attachBox(this.headPivot, 0.44, 0.032, 0.44, 0, 0.11, 0, headGearMat);
        attachBox(this.headPivot, 0.27 + off, 0.13, 0.27 + off, 0, 0.18, 0, headGearMat);
      } else {
        attachBox(this.headPivot, 0.26 + off, 0.13, 0.26 + off, 0, 0.095, -0.004, headGearMat);
        if (headDef.id.includes('helmet') || headDef.id.includes('riot')) {
          attachBox(this.headPivot, 0.28 + off, 0.04, 0.29 + off, 0, 0.04, -0.01, headGearMat);
        }
      }
    }

    // --- Layer 2: Face Protection / Respirator / Bandana ---
    const faceDef = getGearItem(gear?.face);
    if (faceDef) {
      const faceGearMat = makeGearMat(faceDef.texture, 606, true);
      attachBox(this.headPivot, 0.265, 0.115, 0.265, 0, -0.055, 0.012, faceGearMat);
      if (faceDef.id.includes('gas') || faceDef.id.includes('respirator')) {
        const filterMat = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.45, metalness: 0.55 });
        this.gearMats.push(filterMat);
        attachBox(this.headPivot, 0.09, 0.08, 0.09, 0, -0.065, 0.155, filterMat);
      }
    }

    // --- Layer 2: 3D Backpack mounted cleanly behind torso ---
    const packDef = getGearItem(gear?.backpack);
    if (packDef) {
      const packMat = makeGearMat(packDef.texture, 707, true);
      const tier = packDef.backpackVisualTier ?? 'daypack';
      if (tier === 'alpine_pack' || tier === 'tactical_pack') {
        attachBox(this.bodyGroup, 0.34, 0.46, 0.20, 0, 1.12, -0.22, packMat);
        attachBox(this.bodyGroup, 0.36, 0.12, 0.22, 0, 1.38, -0.21, packMat);
        attachBox(this.bodyGroup, 0.30, 0.12, 0.10, 0, 0.90, -0.24, packMat);
      } else if (tier === 'hemp_rucksack') {
        attachBox(this.bodyGroup, 0.32, 0.40, 0.17, 0, 1.11, -0.20, packMat);
        attachBox(this.bodyGroup, 0.26, 0.10, 0.08, 0, 1.33, -0.20, packMat);
      } else {
        attachBox(this.bodyGroup, 0.28, 0.34, 0.14, 0, 1.10, -0.185, packMat);
      }
    }

    // --- Layer 2: Wristwatch anchored to left wrist ---
    if (gear?.watch) {
      const strapMat = new THREE.MeshStandardMaterial({ color: 0x2a2d2f, roughness: 0.72, metalness: 0.2 });
      const bezelMat = new THREE.MeshStandardMaterial({ color: 0x8f969c, roughness: 0.32, metalness: 0.78 });
      const dialMat = new THREE.MeshStandardMaterial({
        color: 0x46634f,
        emissive: 0x1a3022,
        emissiveIntensity: 0.55,
        roughness: 0.3,
      });
      this.gearMats.push(strapMat, bezelMat, dialMat);
      attachBox(this.leftElbow, 0.152, 0.042, 0.162, 0, -0.16, 0, strapMat);
      attachBox(this.leftElbow, 0.06, 0.048, 0.072, -0.06, -0.16, 0.02, bezelMat);
      attachBox(this.leftElbow, 0.02, 0.036, 0.052, -0.084, -0.16, 0.02, dialMat);
    }

    // --- Layer 2: Equipped Trinket Charms (chest lanyard & belt pouches/clips) ---
    const trinketSlots: Array<{ id?: string; x: number; y: number; z: number; salt: number }> = [
      { id: gear?.trinket1, x: 0.17, y: 0.80, z: 0.148, salt: 811 },
      { id: gear?.trinket2, x: 0.0, y: 1.24, z: 0.138 + (vestDef ? Math.min(0.05, vestDef.offset) : 0), salt: 822 },
      { id: gear?.trinket3, x: -0.17, y: 0.80, z: 0.148, salt: 833 },
      { id: gear?.trinket4, x: -0.23, y: 0.81, z: 0.0, salt: 844 },
    ];
    for (const slot of trinketSlots) {
      const tDef = getGearItem(slot.id);
      if (!tDef) continue;
      const charmMat = makeGearMat(tDef.texture, slot.salt, false);
      const cordMat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.86 });
      this.gearMats.push(cordMat);
      if (slot.salt === 822) {
        attachBox(this.bodyGroup, 0.06, 0.075, 0.032, slot.x, slot.y, slot.z, charmMat);
        attachBox(this.bodyGroup, 0.018, 0.11, 0.014, slot.x, slot.y + 0.08, slot.z - 0.004, cordMat);
      } else {
        attachBox(this.bodyGroup, 0.075, 0.085, 0.048, slot.x, slot.y, slot.z, charmMat);
        attachBox(this.bodyGroup, 0.032, 0.028, 0.052, slot.x, slot.y + 0.048, slot.z - 0.008, cordMat);
      }
    }
  }

  setHeldItem(heldItem: string, attachments?: Record<string, string>, hidden = false): void {
    if (hidden) {
      this.heldGun.visible = false;
      this.heldBow.visible = false;
      this.heldBlock.visible = false;
      this.heldMelee.visible = false;
      return;
    }
    const isBow = heldItem === 'wpn_hunting_bow';
    const isGun = heldItem.startsWith('wpn_') && !isBow;
    const isBlock = heldItem.startsWith('block:');
    const isMelee = !isGun && !isBow && !isBlock && heldItem !== 'empty_hand' && heldItem !== '';
    this.heldBow.visible = isBow;
    this.heldGun.visible = isGun;
    if (isGun) {
      const isShort = heldItem.includes('pistol') || heldItem.includes('revolver') || heldItem.includes('9mm') || heldItem.includes('smg');
      this.heldGun.scale.set(1, 1, isShort ? 0.58 : heldItem.includes('shotgun') || heldItem.includes('trench') ? 1.12 : 1.0);
      // Dynamically show simple attachment indicators on remote held weapon
      let attGrp = this.remoteAttsGroup;
      if (!attGrp) {
        attGrp = new THREE.Group();
        attGrp.name = 'remote_atts';
        this.heldGun.add(attGrp);
        this.remoteAttsGroup = attGrp;
      }
      const key = `${heldItem}|${attachments ? `${attachments.optic ?? ''}|${attachments.muzzle ?? ''}|${attachments.grip ?? ''}|${attachments.mag ?? ''}|${attachments.rail ?? ''}|${attachments.stock ?? ''}` : ''}`;
      if (attGrp.userData.lastKey !== key) {
        attGrp.userData.lastKey = key;
        while (attGrp.children.length > 0) {
          const ch = attGrp.children[0];
          if (ch instanceof THREE.Mesh) ch.geometry.dispose();
          attGrp.remove(ch);
        }
        const darkMat = this.staticMats[3] ?? new THREE.MeshStandardMaterial({ color: 0x222529 });
        if (attachments?.optic) {
          const sc = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, attachments.optic.includes('8x') ? 0.24 : 0.1), darkMat);
          sc.position.set(0, 0.04, 0.16);
          attGrp.add(sc);
        }
        if (attachments?.muzzle?.includes('supp')) {
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 8), darkMat);
          sp.rotation.x = Math.PI / 2;
          sp.position.set(0, -0.02, 0.52);
          attGrp.add(sp);
        }
        if (attachments?.mag === 'mag_drum') {
          const dr = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), darkMat);
          dr.rotation.x = Math.PI / 2;
          dr.position.set(0, -0.10, 0.12);
          attGrp.add(dr);
        }
      }
    }
    this.heldBlock.visible = isBlock;
    this.heldMelee.visible = isMelee;
    this.muzzleFlash.sprite.position.z =
      heldItem && (heldItem.includes('pistol') || heldItem.includes('revolver') || heldItem.includes('1911') || heldItem.includes('deagle'))
        ? 0.34
        : attachments?.muzzle?.includes('supp')
          ? 0.64
          : 0.52;
  }

  triggerMuzzleFlash(scaleMult = 1.0, recoilStrength = 1.0): void {
    this.shootRecoil = Math.min(1.4, this.shootRecoil + 0.65 * recoilStrength);
    this.muzzleFlash.trigger(scaleMult, 0.058 + Math.random() * 0.02);
  }

  applyAnimation(opts: PlayerRigAnimOptions): void {
    const alive = opts.alive !== false;
    const pitch = opts.pitch ?? 0;
    const dt = Math.max(0.001, Math.min(0.08, opts.dt ?? 0.016));
    const smooth = 1 - Math.exp(-dt * 15);
    const smoothSlow = 1 - Math.exp(-dt * 9);

    this.muzzleFlash.update(dt);
    this.shootRecoil = Math.max(0, this.shootRecoil - dt * 8.5);

    const dampX = (obj: THREE.Object3D, target: number, k = smooth) => {
      obj.rotation.x += (target - obj.rotation.x) * k;
    };
    const dampY = (obj: THREE.Object3D, target: number, k = smooth) => {
      obj.rotation.y += (target - obj.rotation.y) * k;
    };
    const dampZ = (obj: THREE.Object3D, target: number, k = smooth) => {
      obj.rotation.z += (target - obj.rotation.z) * k;
    };

    if (!alive) {
      this.muzzleFlash.sprite.visible = false;
      this.bodyGroup.position.y += (0.22 - this.bodyGroup.position.y) * smoothSlow;
      dampX(this.bodyGroup, Math.PI * 0.5, smoothSlow);
      dampZ(this.bodyGroup, 0, smoothSlow);
      dampX(this.headPivot, 0.1, smoothSlow);
      dampX(this.leftArm, 0.2, smoothSlow);
      dampX(this.leftElbow, -0.35, smoothSlow);
      dampX(this.rightArm, -0.3, smoothSlow);
      dampX(this.rightElbow, -0.25, smoothSlow);
      dampX(this.leftLeg, 0, smoothSlow);
      dampX(this.leftKnee, 0.18, smoothSlow);
      dampX(this.rightLeg, 0, smoothSlow);
      dampX(this.rightKnee, 0.12, smoothSlow);
      return;
    }
    if (opts.sleeping || opts.anim === 'sleep') {
      this.muzzleFlash.sprite.visible = false;
      this.bodyGroup.position.y += (0.2 - this.bodyGroup.position.y) * smoothSlow;
      dampX(this.bodyGroup, -Math.PI * 0.5, smoothSlow);
      dampZ(this.bodyGroup, 0, smoothSlow);
      dampX(this.leftArm, 0, smoothSlow);
      dampX(this.leftElbow, -0.08, smoothSlow);
      dampX(this.rightArm, 0, smoothSlow);
      dampX(this.rightElbow, -0.08, smoothSlow);
      dampX(this.leftLeg, 0, smoothSlow);
      dampX(this.leftKnee, 0.04, smoothSlow);
      dampX(this.rightLeg, 0, smoothSlow);
      dampX(this.rightKnee, 0.04, smoothSlow);
      return;
    }

    const isSlide = Boolean(opts.sliding || opts.anim === 'slide');
    const vehicle = opts.mountedVehicle ?? 'none';
    const lean = Math.max(-1, Math.min(1, opts.lean ?? 0));
    const isProne = vehicle === 'none' && !isSlide && (opts.stance === 'prone' || opts.anim === 'prone');
    const isCrouch = vehicle === 'none' && !isProne && !isSlide && (opts.stance === 'crouch' || opts.anim === 'crouch');
    const isSprint = vehicle === 'none' && opts.anim === 'sprint';
    const isSwim = vehicle === 'none' && opts.anim === 'swim';
    const isLadder = vehicle === 'none' && opts.anim === 'ladder';
    const isReload = opts.anim === 'reload';
    const isLoot = opts.anim === 'loot';
    const isInteract = opts.anim === 'interact';
    const isShoot = opts.anim === 'shoot';
    const moving = vehicle === 'none' && (opts.anim === 'walk' || isSprint);

    const hasRanged = this.heldGun.visible || this.heldBow.visible;
    const clampedPitch = Math.max(-1.0, Math.min(1.0, pitch));
    const targetHeadPitch = Math.max(-0.62, Math.min(0.62, -clampedPitch * 0.72));
    let targetBodyY = 0;
    let targetBodyPosZ = 0;
    let targetBodyX = 0;
    let targetBodyZ = 0;
    let targetHeadZ = 0;

    let tLA = 0, tLE = -0.14, tLAY = 0, tLAZ = 0.05;
    let tRA = 0, tRE = -0.14, tRAY = 0, tRAZ = -0.05;
    let tLL = 0, tLK = 0.04;
    let tRL = 0, tRK = 0.04;

    if (vehicle === 'bike') {
      // Seated accurately astride mountain bike saddle: hips planted above seat, knees pump smoothly synced to crank pedals
      const ped = opts.pedalPhase ?? opts.stridePhase;
      const steer = Math.max(-1, Math.min(1, opts.steerInput ?? 0));
      const vLean = opts.vehicleLean ?? steer * -0.14;
      targetBodyY = -0.22;
      targetBodyX = 0.24;
      targetBodyZ = vLean * 0.9;
      targetBodyPosZ = -0.10;
      dampX(this.headPivot, -0.18 + targetHeadPitch * 0.65, smooth);
      tLA = -1.10;
      tLE = -0.36;
      tLAY = -steer * 0.22;
      tLAZ = 0.16;
      tRA = -1.10;
      tRE = -0.36;
      tRAY = -steer * 0.22;
      tRAZ = -0.16;
      const pL = Math.sin(ped);
      const pR = -pL;
      // Crank-aligned alternate pedaling arcs (knees stay forward over pedals!)
      tLL = -0.84 + pL * 0.34;
      tLK = 1.02 - pL * 0.40;
      tRL = -0.84 + pR * 0.34;
      tRK = 1.02 - pR * 0.40;
    } else if (vehicle === 'moped') {
      const seat = opts.vehicleSeat ?? 0;
      const steer = Math.max(-1, Math.min(1, opts.steerInput ?? 0));
      const vLean = opts.vehicleLean ?? steer * -0.18;
      if (seat === 1) {
        // Rear passenger bench seat: upright straddle posture, arms free to rotate & aim weapon 360°!
        targetBodyY = -0.26;
        targetBodyX = 0.04;
        targetBodyZ = vLean * 0.85;
        targetBodyPosZ = -0.44;
        dampX(this.headPivot, targetHeadPitch * 0.8, smooth);
        tLL = -1.12;
        tLK = 1.28;
        tRL = -1.12;
        tRK = 1.28;
        tLA = this.heldGun.visible ? -1.32 : -0.48;
        tLE = this.heldGun.visible ? -0.24 : -0.78;
        tLAZ = 0.18;
        tRA = this.heldGun.visible ? -1.38 : -0.48;
        tRE = this.heldGun.visible ? -0.22 : -0.78;
        tRAZ = -0.18;
      } else {
        // Driver front seat: planted upright cruiser pose, feet resting on floorboard, hands on bars
        targetBodyY = -0.26;
        targetBodyX = 0.14;
        targetBodyZ = vLean * 0.92;
        targetBodyPosZ = -0.12;
        dampX(this.headPivot, -0.10 + targetHeadPitch * 0.7, smooth);
        tLL = -1.24;
        tLK = 1.32;
        tRL = -1.24;
        tRK = 1.32;
        tLA = -1.04;
        tLE = -0.32;
        tLAY = -steer * 0.24;
        tLAZ = 0.22;
        tRA = -1.04;
        tRE = -0.32;
        tRAY = -steer * 0.24;
        tRAZ = -0.22;
      }
    } else if (vehicle === 'kayak') {
      const seat = opts.vehicleSeat ?? 0;
      targetBodyY = -0.58;
      targetBodyX = -0.06;
      tLL = -1.5;
      tLK = 0.14;
      tRL = -1.5;
      tRK = 0.14;
      if (seat === 1) {
        // Rear kayak passenger: seated low, free to look around & aim/shoot!
        targetBodyZ = 0;
        targetBodyPosZ = -0.48;
        dampX(this.headPivot, targetHeadPitch * 0.85, smooth);
        tLA = this.heldGun.visible ? -1.32 : -0.45;
        tLE = this.heldGun.visible ? -0.24 : -0.72;
        tLAZ = 0.18;
        tRA = this.heldGun.visible ? -1.38 : -0.45;
        tRE = this.heldGun.visible ? -0.22 : -0.72;
        tRAZ = -0.18;
      } else {
        // Front driver paddling double-blade sweep
        const pad = opts.paddlePhase ?? opts.timeSec * 4.2;
        const stroke = Math.sin(pad);
        const lift = Math.cos(pad);
        targetBodyZ = stroke * 0.08;
        dampX(this.headPivot, targetHeadPitch * 0.7, smooth);
        tLA = -1.05 + stroke * 0.34;
        tLE = -0.68 - Math.max(0, lift) * 0.22;
        tLAY = 0.22 + stroke * 0.28;
        tLAZ = 0.22;
        tRA = -1.05 - stroke * 0.34;
        tRE = -0.68 - Math.max(0, -lift) * 0.22;
        tRAY = -0.22 + stroke * 0.28;
        tRAZ = -0.22;
      }
    } else if (vehicle === 'couch') {
      // Relaxed seated posture flush on couch cushion: thighs horizontal, knees bent 90°
      targetBodyY = -0.32;
      targetBodyX = -0.16;
      targetBodyZ = 0;
      dampX(this.headPivot, 0.12 + targetHeadPitch * 0.7, smooth);
      tLL = -1.52;
      tLK = 1.48;
      tRL = -1.52;
      tRK = 1.48;
      tLA = -0.45;
      tLE = -0.78;
      tLAZ = 0.18;
      tRA = this.heldGun.visible ? -1.38 : -0.45;
      tRE = this.heldGun.visible ? -0.25 : -0.78;
      tRAZ = -0.18;
    } else if (isSlide) {
      // Tactical power-slide: leaned back low, front leg tucked bent, rear leg extended straight forward
      targetBodyY = -0.52;
      targetBodyX = -0.92;
      targetBodyZ = 0.14;
      dampX(this.headPivot, 0.72 + targetHeadPitch * 0.45, smooth);
      tLL = -0.82;
      tLK = 1.48;
      tRL = -1.32;
      tRK = 0.14;
      tLA = 0.35;
      tLE = -0.52;
      tLAZ = 0.34;
      tRA = this.heldGun.visible ? -0.55 : 0.45;
      tRE = this.heldGun.visible ? -0.25 : -0.35;
      tRAZ = -0.28;
    } else if (isProne) {
      // Grounded military prone centered under player hitbox (+π/2 puts +Y head along +Z forward, bodyPosZ shifts torso/head under eye)
      const pronePitch = Math.max(-0.28, Math.min(0.62, clampedPitch));
      targetBodyY = 0.20;
      targetBodyPosZ = -0.68;
      targetBodyX = Math.PI * 0.455;
      targetBodyZ = (moving ? Math.sin(opts.stridePhase) * 0.04 : 0) + lean * 0.14;
      dampX(this.headPivot, -Math.PI * 0.43 - pronePitch * 0.52, smooth);
      const crawl = moving ? Math.sin(opts.stridePhase) * 0.34 : 0;
      const sideReach = moving ? Math.cos(opts.stridePhase) * 0.10 : 0;
      if (this.heldGun.visible) {
        tRA = -2.86 - pronePitch * 0.45;
        tRE = -0.26 - pronePitch * 0.12;
        tRAY = -0.04;
        tRAZ = -0.04;
        tLA = -2.62 - pronePitch * 0.36;
        tLE = -0.46;
        tLAY = 0.28;
        tLAZ = 0.14;
      } else if (this.heldBow.visible) {
        tLA = -2.92 - pronePitch * 0.45;
        tLE = -0.14;
        tLAY = 0.10;
        tRA = -2.35 - pronePitch * 0.30;
        tRE = -0.92;
        tRAY = -0.18;
      } else {
        tLA = -2.42 + crawl;
        tLE = -0.68 + Math.max(0, -crawl) * 0.28;
        tLAY = 0.18 + sideReach;
        tLAZ = 0.16;
        tRA = -2.42 - crawl;
        tRE = -0.68 + Math.max(0, crawl) * 0.28;
        tRAY = -0.18 - sideReach;
        tRAZ = -0.16;
      }
      tLL = -0.06 - crawl * 0.32;
      tLK = Math.max(0.08, -crawl * 0.48);
      tRL = -0.06 + crawl * 0.32;
      tRK = Math.max(0.08, crawl * 0.48);
    } else if (isSwim) {
      this.muzzleFlash.sprite.visible = false;
      targetBodyY = 0.52 + Math.sin(opts.timeSec * 2.8) * 0.04;
      targetBodyX = 1.24 + Math.sin(opts.timeSec * 2.4) * 0.05;
      targetBodyZ = Math.sin(opts.timeSec * 2.1) * 0.07;
      dampX(this.headPivot, -0.58, smooth);
      const stroke = Math.sin(opts.timeSec * 4.4);
      tLA = -2.2 + stroke * 0.52;
      tLE = -0.34 - Math.max(0, stroke) * 0.35;
      tLAZ = 0.22;
      tRA = -2.2 - stroke * 0.52;
      tRE = -0.34 - Math.max(0, -stroke) * 0.35;
      tRAZ = -0.22;
      tLL = stroke * 0.38;
      tLK = Math.max(0.12, -stroke * 0.38);
      tRL = -stroke * 0.38;
      tRK = Math.max(0.12, stroke * 0.38);
    } else if (isLadder) {
      dampX(this.headPivot, targetHeadPitch * 0.5, smooth);
      const climb = Math.sin(opts.stridePhase * 1.1);
      tLA = -1.6 + climb * 0.42;
      tLE = -0.58 - Math.max(0, climb) * 0.25;
      tRA = -1.6 - climb * 0.42;
      tRE = -0.58 - Math.max(0, -climb) * 0.25;
      tLL = -climb * 0.42 - 0.16;
      tLK = 0.45 + Math.max(0, climb) * 0.55;
      tRL = climb * 0.42 - 0.16;
      tRK = 0.45 + Math.max(0, -climb) * 0.55;
    } else {
      dampX(this.headPivot, targetHeadPitch, smooth);
      const breathe = Math.sin(opts.timeSec * 2.3) * 0.028;

      if (isCrouch || isLoot) {
        targetBodyY = isLoot ? -0.32 : -0.26;
        targetBodyX = isLoot ? 0.36 : 0.15;
      }

      if (moving) {
        const amp = isSprint ? 0.78 : 0.46;
        const swing = Math.sin(opts.stridePhase) * amp;
        const liftL = Math.max(0, Math.cos(opts.stridePhase));
        const liftR = Math.max(0, -Math.cos(opts.stridePhase));
        targetBodyY += Math.abs(Math.cos(opts.stridePhase)) * (isSprint ? 0.062 : 0.032);
        targetBodyZ = Math.sin(opts.stridePhase) * (isSprint ? 0.035 : 0.016);
        tLL = swing - (isCrouch ? 0.36 : 0);
        tLK = (isCrouch ? 0.74 : 0.06) + liftL * (isSprint ? 0.94 : 0.52);
        tRL = -swing - (isCrouch ? 0.36 : 0);
        tRK = (isCrouch ? 0.74 : 0.06) + liftR * (isSprint ? 0.94 : 0.52);
        tLA = -swing * (isSprint ? 0.85 : 0.65);
        tLE = (isSprint ? -0.78 : -0.24) - Math.max(0, swing) * (isSprint ? 0.52 : 0.34);
        tRA = swing * (isSprint ? 0.78 : 0.58);
        tRE = (isSprint ? -0.78 : -0.24) - Math.max(0, -swing) * (isSprint ? 0.52 : 0.34);
        if (isSprint) targetBodyX = Math.max(targetBodyX, 0.26);
      } else {
        targetBodyY += breathe * 0.25;
        tLL = isCrouch || isLoot ? -0.44 : 0;
        tRL = isCrouch || isLoot ? -0.44 : 0;
        tLK = isCrouch || isLoot ? 0.84 : 0.04;
        tRK = isCrouch || isLoot ? 0.84 : 0.04;
        tLA = breathe;
        tLE = -0.14;
        tRA = -breathe;
        tRE = -0.14;
      }

      if (this.heldBow.visible) {
        if (isSprint && opts.anim !== 'aim' && !isShoot) {
          // Athletic bow sprint carry: bow held low at left side pumping slightly with stride
          const sb = Math.sin(opts.stridePhase) * 0.14;
          tLA = -0.58 + sb;
          tLE = -0.46;
          tLAY = 0.28;
          tLAZ = 0.14;
        } else {
          const isDrawing = opts.anim === 'aim' || isShoot;
          tLA = -1.48 - clampedPitch * 0.82;
          tLE = -0.08;
          tLAY = 0.08;
          tLAZ = 0.02;
          tRA = isDrawing ? -1.46 - clampedPitch * 0.82 : -1.16 - clampedPitch * 0.45;
          tRE = isDrawing ? -1.25 : -0.72;
          tRAY = isDrawing ? -0.18 : -0.26;
          tRAZ = -0.08;
        }
      } else if (opts.anim === 'aim' || isShoot) {
        const kick = this.shootRecoil * 0.14 + (isShoot ? 0.06 : 0);
        // Negative X rotation raises arm (-Y) toward sky (+Y) as player looks UP (+pitch)
        tRA = -1.40 - clampedPitch * 0.82 - kick;
        tRE = -0.18 - kick * 0.42;
        tRAY = -0.04;
        tRAZ = -0.02;
        tLA = -1.18 - clampedPitch * 0.62 - kick * 0.25;
        tLE = -0.42;
        tLAY = 0.34;
        tLAZ = 0.14;
      } else if (hasRanged) {
        if (isSprint) {
          // Tactical diagonal low-ready sprint carry so arms pump naturally with stride instead of locking stiffly forward
          const sb = Math.sin(opts.stridePhase) * 0.14;
          tRA = -0.82 + sb * 0.7;
          tRE = -0.82 - Math.abs(sb) * 0.35;
          tRAY = -0.52;
          tRAZ = 0.12;
          tLA = -0.92 - sb * 0.65;
          tLE = -0.78;
          tLAY = 0.56;
          tLAZ = 0.16;
        } else {
          // Relaxed ready stance when moving/idle with a firearm
          tRA = -1.08 - clampedPitch * 0.42;
          tRE = -0.46;
          tRAY = -0.10;
          tRAZ = -0.04;
          tLA = -0.94 - clampedPitch * 0.34;
          tLE = -0.62;
          tLAY = 0.38;
          tLAZ = 0.14;
        }
      } else if (this.heldMelee.visible || this.heldBlock.visible) {
        if (!isSprint) {
          tRA = -0.62 - clampedPitch * 0.25;
          tRE = -0.42;
        } else {
          tRA = Math.sin(opts.stridePhase) * 0.45 - 0.28;
          tRE = -0.65;
        }
      }

      if (isReload) {
        const rWave = Math.sin((opts.reloadPhase ?? opts.timeSec * 3.8) * Math.PI * 2);
        tRA = -1.02;
        tRE = -0.58 + rWave * 0.08;
        tRAZ = 0.14;
        tLA = -1.02 + rWave * 0.22;
        tLE = -0.92 + rWave * 0.18;
        tLAY = 0.42;
        targetBodyX = Math.max(targetBodyX, 0.12);
      } else if (isLoot) {
        const reach = Math.sin(opts.timeSec * 5.2) * 0.16;
        tRA = -0.92 + reach;
        tRE = -0.55 - Math.abs(reach) * 0.4;
        tLA = -0.82 - reach;
        tLE = -0.62 - Math.abs(reach) * 0.35;
        tLAY = 0.18;
      } else if (isInteract) {
        tRA = -1.18 + Math.sin(opts.timeSec * 6.5) * 0.14;
        tRE = -0.42;
        tLA = -0.35;
        tLE = -0.48;
      }

      if (opts.anim === 'swing' && typeof opts.swingPhase === 'number') {
        const sw = Math.sin(opts.swingPhase);
        tRA = -1.45 + sw * 1.15;
        tRE = -0.32 + sw * 0.22;
        tRAZ = -0.18 - sw * 0.12;
        targetBodyZ += sw * 0.07;
      }

      // Smooth tactical leaning (Q/E): subtle torso tilt with counter-stabilized head so gaze stays level
      if (Math.abs(lean) > 0.01) {
        targetBodyZ += lean * 0.24;
        targetHeadZ = -lean * 0.16;
        if (lean > 0) {
          tRL -= 0.08 * lean;
          tRK += 0.12 * lean;
        } else {
          tLL += 0.08 * lean;
          tLK -= 0.12 * lean;
        }
      }
    }

    if ((opts.hitFlash ?? 0) > 0) {
      targetBodyZ += Math.sin((opts.hitFlash ?? 0) * 45) * 0.18;
    }

    this.bodyGroup.position.y += (targetBodyY - this.bodyGroup.position.y) * smooth;
    this.bodyGroup.position.z += (targetBodyPosZ - this.bodyGroup.position.z) * smooth;
    dampX(this.bodyGroup, targetBodyX, smoothSlow);
    dampZ(this.bodyGroup, targetBodyZ, smooth);
    dampZ(this.headPivot, targetHeadZ, smooth);

    dampX(this.leftArm, tLA);
    dampY(this.leftArm, tLAY);
    dampZ(this.leftArm, tLAZ);
    dampX(this.leftElbow, tLE);

    dampX(this.rightArm, tRA);
    dampY(this.rightArm, tRAY);
    dampZ(this.rightArm, tRAZ);
    dampX(this.rightElbow, tRE);

    dampX(this.leftLeg, tLL);
    dampX(this.leftKnee, tLK);
    dampX(this.rightLeg, tRL);
    dampX(this.rightKnee, tRK);
  }

  dispose(): void {
    this.muzzleFlash.dispose();
    this.clearDynamicGear();
    for (const g of this.staticGeos) g.dispose();
    for (const m of this.staticMats) m.dispose();
    for (const t of this.staticTexs) t.dispose();
    this.staticGeos.length = 0;
    this.staticMats.length = 0;
    this.staticTexs.length = 0;
    this.root.parent?.remove(this.root);
  }
}
