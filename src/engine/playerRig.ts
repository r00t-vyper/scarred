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
import { computeSwimmingPose, createSwimmingPoseOutput } from '../sim/swimmingPose';
import { createContactShadowMaterial, getSharedContactShadowGeo } from './contactShadow';
import {
  GearTextureSpec,
  NetGearSignature,
  getGearItem,
} from '../sim/gearRegistry';
import { DEFAULT_OUTFIT_HEX } from '../sim/netProtocol';
import { BillboardMuzzleFlash } from './muzzleFlashPool';
import { getSharedBlockAtlas, instantiateSharedHeldModel, resolvePlayerRigGunOffset } from './sharedHeldModels';
import { buildHairStyleGroup, HUMANOID_SPEC, makeDetailedFaceTexture } from './humanoidSpec';
import { computeDirectionalGait } from './directionalGait';
import { CharacterAppearance, getFacePreset, sanitizeAppearance } from '../sim/appearance';
import { getBlockTrait } from '../sim/catalog';
import { drawEmblem16x16ToCanvas } from '../sim/teams';
import { applyTwoHandGunIk, resetHumanoidShoulders } from './applyTwoHandGunIk';
import {
  createGoreStumpCap,
  createSharedGoreStumpAssets,
  type RagdollSeveredFlags,
  type SharedGoreStumpAssets,
} from './ragdollHelper';

const SHARED_NVG_GEOS = new Map<string, THREE.BufferGeometry>();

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
  appearance?: Partial<CharacterAppearance> | null;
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
  vy?: number;
  shovePhase?: number; // 0..1 during L4D2 shove
  eatPhase?: number;   // 0..1 during eating
  headYaw?: number;    // Relative head yaw in radians (clamped inside +/-1.02 rad)
  moving?: boolean;    // Explicit locomotion flag independent of upper-body actions
  sprinting?: boolean;
  isSwimming?: boolean;
  isUnderwater?: boolean;
  onLadder?: boolean;
  reloading?: boolean;
  aiming?: boolean;
  shooting?: boolean;
  landing?: boolean;
  landStrength?: number; // 0..1 landing compression impulse
  hitTwitch?: number;    // 0..1 subtle damage twitch
  horizSpeed?: number;
  vx?: number;
  vz?: number;
  meshYaw?: number;
  isBlocking?: boolean;  // Defensive melee-only guard pose (fists or melee weapon)
  adsClose?: boolean;    // Tight close-to-eye cheek-weld ADS variant
  woundedArm?: 'none' | 'left' | 'right';
  woundedLeg?: 'none' | 'left' | 'right';
  stumbleTimer?: number; // >0 triggers strong recoil/stumble impulse
  baseBodyYaw?: number;  // Optional un-twisted body yaw (prevents twist accumulation on MP remote rigs)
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
  readonly heldFood = new THREE.Group();
  readonly heldPaddle = new THREE.Group();
  private paddleWasActive = false;
  private savedPrePaddleVis = {
    gun: false,
    bow: false,
    melee: false,
    block: false,
    stair: false,
    ladder: false,
    food: false,
  };
  readonly heldBlock: THREE.Mesh;
  readonly heldStairGroup: THREE.Group;
  private readonly heldStairMeshes: [THREE.Mesh, THREE.Mesh];
  readonly heldLadderMesh: THREE.Mesh;
  private readonly heldLadderMat: THREE.MeshStandardMaterial;
  readonly muzzleFlash: BillboardMuzzleFlash;

  private readonly seed: number;
  private outfitHex: number;
  private appearance: CharacterAppearance;
  private skinMat!: THREE.MeshStandardMaterial;
  private faceMat!: THREE.MeshStandardMaterial;
  private hairMat!: THREE.MeshStandardMaterial;
  private hairGroup: THREE.Group | null = null;
  private hairGeos: THREE.BufferGeometry[] = [];
  private currentFaceTex: THREE.CanvasTexture | null = null;
  private currentHairTex: THREE.CanvasTexture | null = null;
  private hasCoveringHeadgear = false;
  private lastGearSigKey = '';
  private lastHeldItemKey = '';
  private itemSwitchTimer = 0;
  private remoteAttsGroup: THREE.Group | null = null;
  private dynamicMeleeGroup: THREE.Group | null = null;
  private dynamicFoodGroup: THREE.Group | null = null;
  private nvgPivot: THREE.Group | null = null;
  private nvgLensMat: THREE.MeshStandardMaterial | null = null;
  private nvgActive = false;
  private shadowCircle: THREE.Mesh | null = null;
  private readonly swimPoseScratch = createSwimmingPoseOutput();
  private shadowOnlyMode = false;
  private shootRecoil = 0;
  private aimBlend = 0;
  private sprintGunBlend = 0;
  private bodyTwistBlend = 0;
  private twoHandIkBlend = 0;
  private goreStumpAssets: SharedGoreStumpAssets | null = null;
  private neckStump: THREE.Group | null = null;
  private lArmStump: THREE.Group | null = null;
  private rArmStump: THREE.Group | null = null;
  private lLegStump: THREE.Group | null = null;
  private rLegStump: THREE.Group | null = null;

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
  private teamArmbandTex: THREE.CanvasTexture | null = null;
  private lastArmbandKey = '';

  // Dynamic gear Layer 2 attachments + textures/mats/geos disposed on gear change
  private readonly gearAttachments: THREE.Object3D[] = [];
  private readonly gearGeos: THREE.BufferGeometry[] = [];
  private readonly gearMats: THREE.Material[] = [];
  private readonly gearTexs: THREE.Texture[] = [];

  constructor(options: PlayerRigOptions = {}) {
    this.seed = options.seed ?? 137;
    this.outfitHex = options.outfitHex ?? DEFAULT_OUTFIT_HEX;
    this.appearance = sanitizeAppearance(options.appearance);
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

    const initPreset = getFacePreset(this.appearance.facePresetId);
    const hairHex = this.appearance.hairColorHex;
    const faceTex = makeDetailedFaceTexture(this.seed + 19, hairHex, {
      preset: initPreset,
      hairStyleId: this.appearance.hairStyleId,
    });
    const hairTex = makeHairTex(this.seed + 23, hairHex);
    this.currentFaceTex = faceTex;
    this.currentHairTex = hairTex;

    const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: initPreset.skinHex, roughness: 0.84 }));
    const faceMat = trackMat(new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.82 }));
    const hairMat = trackMat(new THREE.MeshStandardMaterial({ map: hairTex, roughness: 0.9 }));
    this.skinMat = skinMat;
    this.faceMat = faceMat;
    this.hairMat = hairMat;
    const gunMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.44, metalness: 0.65 }));
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6e472a, roughness: 0.82 }));
    const blockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b7c54, roughness: 0.88 }));
    const beltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b221c, roughness: 0.88 }));

    const defaultMat = trackMat(new THREE.MeshStandardMaterial({ color: this.outfitHex, roughness: 0.86 }));

    // Layer 0 + Layer 1 Core Anatomy — unified to Raider HUMANOID_SPEC proportions
    this.torsoMesh = makeStaticBox(HUMANOID_SPEC.torso.w, HUMANOID_SPEC.torso.h, HUMANOID_SPEC.torso.d, defaultMat);
    this.torsoMesh.position.set(0, HUMANOID_SPEC.torso.y, 0);
    this.bodyGroup.add(this.torsoMesh);

    const belt = makeStaticBox(HUMANOID_SPEC.belt.w, HUMANOID_SPEC.belt.h, HUMANOID_SPEC.belt.d, beltMat);
    belt.position.set(0, HUMANOID_SPEC.belt.y, 0);
    this.bodyGroup.add(belt);

    const neck = makeStaticBox(HUMANOID_SPEC.neck.w, HUMANOID_SPEC.neck.h, HUMANOID_SPEC.neck.d, skinMat);
    neck.position.set(0, HUMANOID_SPEC.neck.y, 0);
    this.bodyGroup.add(neck);

    this.headPivot.position.set(0, HUMANOID_SPEC.head.pivotY, 0);
    this.headMesh = makeStaticBox(
      HUMANOID_SPEC.head.w,
      HUMANOID_SPEC.head.h,
      HUMANOID_SPEC.head.d,
      [hairMat, hairMat, hairMat, skinMat, faceMat, hairMat],
      false,
    );
    this.headMesh.position.set(0, HUMANOID_SPEC.head.centerOffsetY, 0);
    this.headPivot.add(this.headMesh);
    this.rebuildHairGroup();
    this.bodyGroup.add(this.headPivot);

    // Articulated Arms — true anatomical coordinates facing +Z (+X = left, -X = right)
    this.leftArm.position.set(HUMANOID_SPEC.shoulder.x, HUMANOID_SPEC.shoulder.y, HUMANOID_SPEC.shoulder.z);
    this.lSleeveMesh = makeStaticBox(HUMANOID_SPEC.upperArm.w, HUMANOID_SPEC.upperArm.h, HUMANOID_SPEC.upperArm.d, defaultMat);
    this.lSleeveMesh.position.set(0, HUMANOID_SPEC.upperArm.centerOffsetY, 0);
    this.lElbowCapMesh = makeStaticBox(HUMANOID_SPEC.elbow.capW, HUMANOID_SPEC.elbow.capH, HUMANOID_SPEC.elbow.capD, defaultMat);
    this.lElbowCapMesh.position.set(0, HUMANOID_SPEC.elbow.y, 0);
    this.leftElbow.position.set(0, HUMANOID_SPEC.elbow.y, 0);
    this.lForearmMesh = makeStaticBox(HUMANOID_SPEC.forearm.w, HUMANOID_SPEC.forearm.h, HUMANOID_SPEC.forearm.d, defaultMat);
    this.lForearmMesh.position.set(0, HUMANOID_SPEC.forearm.centerOffsetY, 0);
    const lHand = makeStaticBox(HUMANOID_SPEC.hand.w, HUMANOID_SPEC.hand.h, HUMANOID_SPEC.hand.d, skinMat);
    lHand.position.set(0, HUMANOID_SPEC.hand.offsetY, 0);
    this.leftElbow.add(this.lForearmMesh, lHand);
    this.leftArm.add(this.lSleeveMesh, this.lElbowCapMesh, this.leftElbow);
    this.bodyGroup.add(this.leftArm);

    this.rightArm.position.set(-HUMANOID_SPEC.shoulder.x, HUMANOID_SPEC.shoulder.y, HUMANOID_SPEC.shoulder.z);
    this.rightArm.rotation.order = 'YXZ';
    this.rSleeveMesh = makeStaticBox(HUMANOID_SPEC.upperArm.w, HUMANOID_SPEC.upperArm.h, HUMANOID_SPEC.upperArm.d, defaultMat);
    this.rSleeveMesh.position.set(0, HUMANOID_SPEC.upperArm.centerOffsetY, 0);
    this.rElbowCapMesh = makeStaticBox(HUMANOID_SPEC.elbow.capW, HUMANOID_SPEC.elbow.capH, HUMANOID_SPEC.elbow.capD, defaultMat);
    this.rElbowCapMesh.position.set(0, HUMANOID_SPEC.elbow.y, 0);
    this.rightElbow.position.set(0, HUMANOID_SPEC.elbow.y, 0);
    this.rForearmMesh = makeStaticBox(HUMANOID_SPEC.forearm.w, HUMANOID_SPEC.forearm.h, HUMANOID_SPEC.forearm.d, defaultMat);
    this.rForearmMesh.position.set(0, HUMANOID_SPEC.forearm.centerOffsetY, 0);
    const rHand = makeStaticBox(HUMANOID_SPEC.hand.w, HUMANOID_SPEC.hand.h, HUMANOID_SPEC.hand.d, skinMat);
    rHand.position.set(0, HUMANOID_SPEC.hand.offsetY, 0);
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

    // Dedicated 3P Compound Hunting Bow mounted in left hand when equipped (split carbon limbs, twin brass/alloy cam wheels, taut string anchored to cams, cable, stabilizer, nocked arrow)
    const bowRiserMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3a4236, roughness: 0.72, metalness: 0.25 }));
    const bowLimbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.48, metalness: 0.5 }));
    const bowBrassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc29e54, roughness: 0.42, metalness: 0.65 }));
    const bowStringMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe3d8bc }));
    const bowCableMat3p = trackMat(new THREE.MeshBasicMaterial({ color: 0x343632 }));
    const bowFeatherMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb8382e, roughness: 0.85 }));
    const bowRiser = makeStaticBox(0.028, 0.34, 0.042, bowRiserMat, false);
    const bowGrip3p = makeStaticBox(0.036, 0.105, 0.048, woodMat, false);
    bowGrip3p.position.set(0, -0.05, 0);
    const bowStab3p = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.009, 0.12, 6)), bowLimbMat);
    bowStab3p.rotation.x = Math.PI * 0.5;
    bowStab3p.position.set(0, -0.09, 0.075);
    const bowLimbTopL = makeStaticBox(0.008, 0.24, 0.026, bowLimbMat, false);
    bowLimbTopL.position.set(-0.011, 0.275, -0.04);
    bowLimbTopL.rotation.x = 0.34;
    const bowLimbTopR = makeStaticBox(0.008, 0.24, 0.026, bowLimbMat, false);
    bowLimbTopR.position.set(0.011, 0.275, -0.04);
    bowLimbTopR.rotation.x = 0.34;
    const bowLimbBotL = makeStaticBox(0.008, 0.24, 0.026, bowLimbMat, false);
    bowLimbBotL.position.set(-0.011, -0.275, -0.04);
    bowLimbBotL.rotation.x = -0.34;
    const bowLimbBotR = makeStaticBox(0.008, 0.24, 0.026, bowLimbMat, false);
    bowLimbBotR.position.set(0.011, -0.275, -0.04);
    bowLimbBotR.rotation.x = -0.34;
    const camGeo3p = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.010, 10));
    const bowCamTop = new THREE.Mesh(camGeo3p, bowBrassMat);
    bowCamTop.rotation.z = Math.PI * 0.5;
    bowCamTop.position.set(0, 0.388, -0.080);
    const bowCamBot = new THREE.Mesh(camGeo3p, bowBrassMat);
    bowCamBot.rotation.z = Math.PI * 0.5;
    bowCamBot.position.set(0, -0.388, -0.080);
    const bowStr = makeStaticBox(0.004, 0.776, 0.004, bowStringMat, false);
    bowStr.position.set(0, 0, -0.104);
    const bowCable3p = makeStaticBox(0.003, 0.776, 0.003, bowCableMat3p, false);
    bowCable3p.position.set(0.014, 0, -0.082);
    const arrowShaft3p = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.52, 6)), woodMat);
    arrowShaft3p.rotation.x = Math.PI * 0.5;
    arrowShaft3p.position.set(0, 0.026, 0.155);
    const arrowTip3p = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.014, 0.046, 4)), gunMat);
    arrowTip3p.rotation.x = Math.PI * 0.5;
    arrowTip3p.position.set(0, 0.026, 0.43);
    const arrowFletch3p = makeStaticBox(0.022, 0.022, 0.068, bowFeatherMat, false);
    arrowFletch3p.position.set(0, 0.026, -0.065);
    this.heldBow.add(
      bowRiser, bowGrip3p, bowStab3p,
      bowLimbTopL, bowLimbTopR, bowLimbBotL, bowLimbBotR,
      bowCamTop, bowCamBot, bowStr, bowCable3p,
      arrowShaft3p, arrowTip3p, arrowFletch3p,
    );
    this.heldBow.position.set(0, -0.25, 0.03);
    this.heldBow.rotation.set(Math.PI * 0.5, 0, 0);
    this.heldBow.visible = false;
    this.leftElbow.add(this.heldBow);

    const meleeBar = makeStaticBox(0.042, 0.46, 0.042, gunMat);
    meleeBar.position.set(0, 0.0, 0.22);
    meleeBar.rotation.x = Math.PI * 0.5;
    this.heldMelee.add(meleeBar);
    this.heldMelee.position.set(0, -0.22, 0.0);
    this.heldMelee.rotation.set(Math.PI * 0.45, 0, 0);
    this.heldMelee.visible = false;
    this.rightElbow.add(this.heldMelee);

    this.heldBlock = makeStaticBox(0.18, 0.18, 0.18, blockMat);
    this.heldBlock.position.set(0, -0.28, 0.08);
    this.heldBlock.visible = false;
    this.rightElbow.add(this.heldBlock);

    this.heldStairGroup = new THREE.Group();
    this.heldStairGroup.position.set(0, -0.28, 0.08);
    this.heldStairGroup.visible = false;
    const stairBot = makeStaticBox(0.18, 0.09, 0.18, blockMat);
    stairBot.position.set(0, -0.045, 0);
    const stairTop = makeStaticBox(0.18, 0.09, 0.09, blockMat);
    stairTop.position.set(0, 0.045, -0.045);
    this.heldStairGroup.add(stairBot, stairTop);
    this.heldStairMeshes = [stairBot, stairTop];
    this.rightElbow.add(this.heldStairGroup);

    this.heldLadderMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.08,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
    });
    this.heldLadderMesh = makeStaticBox(0.17, 0.22, 0.02, this.heldLadderMat);
    this.heldLadderMesh.position.set(0, -0.27, 0.08);
    this.heldLadderMesh.visible = false;
    this.rightElbow.add(this.heldLadderMesh);

    this.heldFood.position.set(0, -0.26, 0.08);
    this.heldFood.visible = false;
    this.rightElbow.add(this.heldFood);

    this.bodyGroup.add(this.rightArm);

    // Double-bladed touring kayak paddle mounted to torso for synced SP & MP rowing animations
    const pShaftMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x676f78, roughness: 0.36, metalness: 0.78 }));
    const pBladeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc97b28, roughness: 0.54, metalness: 0.08 }));
    const pShaftGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 2.02, 8));
    pShaftGeo.rotateZ(Math.PI * 0.5);
    const pShaft = new THREE.Mesh(pShaftGeo, pShaftMat);
    pShaft.castShadow = true;
    pShaft.receiveShadow = true;
    const pBladeGeo = trackGeo(new THREE.BoxGeometry(0.40, 0.145, 0.015));
    const pBladeL = new THREE.Mesh(pBladeGeo, pBladeMat);
    pBladeL.position.set(1.08, 0, 0);
    pBladeL.rotation.x = 0.24;
    pBladeL.castShadow = true;
    const pBladeR = new THREE.Mesh(pBladeGeo, pBladeMat);
    pBladeR.position.set(-1.08, 0, 0);
    pBladeR.rotation.x = -0.28;
    pBladeR.castShadow = true;
    this.heldPaddle.add(pShaft, pBladeL, pBladeR);
    this.heldPaddle.position.set(0, 1.06, 0.38);
    this.heldPaddle.visible = false;
    this.bodyGroup.add(this.heldPaddle);

    // Articulated Legs & boots — unified to Raider HUMANOID_SPEC proportions (+X left, -X right facing +Z)
    this.leftLeg.position.set(HUMANOID_SPEC.hip.x, HUMANOID_SPEC.hip.y, HUMANOID_SPEC.hip.z);
    this.lThighMesh = makeStaticBox(HUMANOID_SPEC.thigh.w, HUMANOID_SPEC.thigh.h, HUMANOID_SPEC.thigh.d, defaultMat);
    this.lThighMesh.position.set(0, HUMANOID_SPEC.thigh.centerOffsetY, 0);
    this.lKneeCapMesh = makeStaticBox(0.162, 0.08, 0.162, defaultMat);
    this.lKneeCapMesh.position.set(0, HUMANOID_SPEC.knee.y, 0);
    this.leftKnee.position.set(0, HUMANOID_SPEC.knee.y, 0);
    this.lShinMesh = makeStaticBox(HUMANOID_SPEC.shin.w, HUMANOID_SPEC.shin.h, HUMANOID_SPEC.shin.d, defaultMat);
    this.lShinMesh.position.set(0, HUMANOID_SPEC.shin.centerOffsetY, 0);
    this.lBootMesh = makeStaticBox(HUMANOID_SPEC.boot.w, HUMANOID_SPEC.boot.h, HUMANOID_SPEC.boot.d, defaultMat);
    this.lBootMesh.position.set(0, HUMANOID_SPEC.boot.offsetY, HUMANOID_SPEC.boot.offsetZ);
    this.leftKnee.add(this.lShinMesh, this.lBootMesh);
    this.leftLeg.add(this.lThighMesh, this.lKneeCapMesh, this.leftKnee);
    this.bodyGroup.add(this.leftLeg);

    this.rightLeg.position.set(-HUMANOID_SPEC.hip.x, HUMANOID_SPEC.hip.y, HUMANOID_SPEC.hip.z);
    this.rThighMesh = makeStaticBox(HUMANOID_SPEC.thigh.w, HUMANOID_SPEC.thigh.h, HUMANOID_SPEC.thigh.d, defaultMat);
    this.rThighMesh.position.set(0, HUMANOID_SPEC.thigh.centerOffsetY, 0);
    this.rKneeCapMesh = makeStaticBox(0.162, 0.08, 0.162, defaultMat);
    this.rKneeCapMesh.position.set(0, HUMANOID_SPEC.knee.y, 0);
    this.rightKnee.position.set(0, HUMANOID_SPEC.knee.y, 0);
    this.rShinMesh = makeStaticBox(HUMANOID_SPEC.shin.w, HUMANOID_SPEC.shin.h, HUMANOID_SPEC.shin.d, defaultMat);
    this.rShinMesh.position.set(0, HUMANOID_SPEC.shin.centerOffsetY, 0);
    this.rBootMesh = makeStaticBox(HUMANOID_SPEC.boot.w, HUMANOID_SPEC.boot.h, HUMANOID_SPEC.boot.d, defaultMat);
    this.rBootMesh.position.set(0, HUMANOID_SPEC.boot.offsetY, HUMANOID_SPEC.boot.offsetZ);
    this.rightKnee.add(this.rShinMesh, this.rBootMesh);
    this.rightLeg.add(this.rThighMesh, this.rKneeCapMesh, this.rightKnee);
    this.bodyGroup.add(this.rightLeg);

    if (options.showShadow !== false) {
      const shadowMat = trackMat(createContactShadowMaterial(0.48));
      const shadow = new THREE.Mesh(getSharedContactShadowGeo(), shadowMat);
      shadow.scale.set(0.96, 1, 0.96);
      shadow.position.set(0, 0.016, 0);
      shadow.castShadow = false;
      shadow.receiveShadow = false;
      shadow.renderOrder = 1;
      shadow.userData.ignoreRaycast = true;
      this.shadowCircle = shadow;
      this.bodyGroup.add(shadow);
    }

    const stumps = createSharedGoreStumpAssets();
    this.goreStumpAssets = stumps;
    this.neckStump = createGoreStumpCap(stumps, true, 'up');
    this.neckStump.position.set(0, HUMANOID_SPEC.head.pivotY - 0.02, 0);
    this.lArmStump = createGoreStumpCap(stumps, false, 'right');
    this.lArmStump.position.set(HUMANOID_SPEC.shoulder.x - 0.06, HUMANOID_SPEC.shoulder.y - 0.02, 0);
    this.rArmStump = createGoreStumpCap(stumps, false, 'left');
    this.rArmStump.position.set(-HUMANOID_SPEC.shoulder.x + 0.06, HUMANOID_SPEC.shoulder.y - 0.02, 0);
    this.lLegStump = createGoreStumpCap(stumps, false, 'down');
    this.lLegStump.position.set(HUMANOID_SPEC.hip.x, HUMANOID_SPEC.hip.y - 0.02, 0);
    this.rLegStump = createGoreStumpCap(stumps, false, 'down');
    this.rLegStump.position.set(-HUMANOID_SPEC.hip.x, HUMANOID_SPEC.hip.y - 0.02, 0);
    this.bodyGroup.add(this.neckStump, this.lArmStump, this.rArmStump, this.lLegStump, this.rLegStump);

    this.applyGear(options.gear ?? null, this.outfitHex);
  }

  setSeveredLimbs(sev?: RagdollSeveredFlags | null): void {
    const sHead = Boolean(sev?.head);
    const sLA = Boolean(sev?.leftArm);
    const sRA = Boolean(sev?.rightArm);
    const sLL = Boolean(sev?.leftLeg);
    const sRL = Boolean(sev?.rightLeg);
    this.headPivot.visible = !sHead;
    this.leftArm.visible = !sLA;
    this.rightArm.visible = !sRA;
    this.leftLeg.visible = !sLL;
    this.rightLeg.visible = !sRL;
    if (this.neckStump) this.neckStump.visible = sHead;
    if (this.lArmStump) this.lArmStump.visible = sLA;
    if (this.rArmStump) this.rArmStump.visible = sRA;
    if (this.lLegStump) this.lLegStump.visible = sLL;
    if (this.rLegStump) this.rLegStump.visible = sRL;
    if (sRA) this.muzzleFlash.sprite.visible = false;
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
    this.nvgPivot = null;
    this.nvgLensMat = null;
  }

  setNvgActive(active: boolean): void {
    this.nvgActive = active;
    if (this.nvgPivot) {
      this.nvgPivot.rotation.x = active ? 0.02 : -1.16;
    }
    if (this.nvgLensMat) {
      this.nvgLensMat.emissive.setHex(active ? 0x2fd668 : 0x0b3a1b);
      this.nvgLensMat.emissiveIntensity = active ? 0.62 : 0.12;
    }
  }

  private shadowOnlyMat: THREE.MeshBasicMaterial | null = null;
  private origShadowMats = new WeakMap<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private origShadowFlags = new WeakMap<THREE.Mesh, { cast: boolean; recv: boolean }>();

  private applyShadowOnlyToObject(root: THREE.Object3D): void {
    if (!this.shadowOnlyMode) return;
    if (!this.shadowOnlyMat) {
      this.shadowOnlyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    }
    const invisibleMat = this.shadowOnlyMat;
    root.traverse((obj) => {
      if (obj === this.muzzleFlash.sprite) {
        obj.visible = false;
        return;
      }
      if (!(obj instanceof THREE.Mesh) || obj === this.shadowCircle) return;
      if (!this.origShadowFlags.has(obj)) {
        this.origShadowFlags.set(obj, { cast: obj.castShadow, recv: obj.receiveShadow });
      }
      obj.castShadow = true;
      obj.receiveShadow = false;
      if (obj.material !== invisibleMat) {
        this.origShadowMats.set(obj, obj.material);
        obj.material = invisibleMat;
      }
    });
  }

  setShadowOnlyMode(shadowOnly: boolean): void {
    const changed = this.shadowOnlyMode !== shadowOnly;
    this.shadowOnlyMode = shadowOnly;
    if (!changed && !shadowOnly) return;
    if (shadowOnly && !this.shadowOnlyMat) {
      this.shadowOnlyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    }
    const invisibleMat = this.shadowOnlyMat!;
    this.bodyGroup.traverse((obj) => {
      if (obj === this.muzzleFlash.sprite) {
        if (shadowOnly) obj.visible = false;
        return;
      }
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj === this.shadowCircle) {
        if (shadowOnly) obj.visible = false;
        return;
      }
      if (shadowOnly) {
        if (!this.origShadowFlags.has(obj)) {
          this.origShadowFlags.set(obj, { cast: obj.castShadow, recv: obj.receiveShadow });
        }
        obj.castShadow = true;
        obj.receiveShadow = false;
        if (obj.material !== invisibleMat) {
          this.origShadowMats.set(obj, obj.material);
          obj.material = invisibleMat;
        }
      } else {
        const orig = this.origShadowMats.get(obj);
        if (orig) {
          obj.material = orig;
          this.origShadowMats.delete(obj);
        }
        const flags = this.origShadowFlags.get(obj);
        if (flags) {
          obj.castShadow = flags.cast;
          obj.receiveShadow = flags.recv;
          this.origShadowFlags.delete(obj);
        }
      }
    });
    this.shadowOnlyMode = shadowOnly;
    if (this.shadowCircle) {
      this.shadowCircle.visible = !shadowOnly;
    }
    if (shadowOnly) {
      this.muzzleFlash.sprite.visible = false;
    }
  }

  setTeamColor(hex: number | null): void {
    const visible = hex !== null && Number.isFinite(hex);
    if (visible) {
      this.teamArmbandMat.map = null;
      this.teamArmbandMat.color.setHex(hex);
      this.teamArmbandMat.emissive.setHex(hex).multiplyScalar(0.18);
      this.teamArmbandMat.needsUpdate = true;
      this.lastArmbandKey = `solid:${hex}`;
    } else {
      this.lastArmbandKey = '';
    }
    this.teamArmbandMesh.visible = visible;
  }

  /** Renders a crisp 16x16 pixel team logo onto the external character's upper-arm armband. */
  setTeamEmblem(primaryHex: number | null, emblemPixels?: ReadonlyArray<string> | null): void {
    if (primaryHex === null || !Number.isFinite(primaryHex)) {
      this.teamArmbandMesh.visible = false;
      this.lastArmbandKey = '';
      return;
    }
    if (!emblemPixels || emblemPixels.length !== 256) {
      this.setTeamColor(primaryHex);
      return;
    }
    const key = `${primaryHex}:${emblemPixels.join('')}`;
    if (key === this.lastArmbandKey && this.teamArmbandMesh.visible) return;
    this.lastArmbandKey = key;

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = `#${(primaryHex & 0xffffff).toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, 64, 32);
      // Center two crisp square 16x16 patches (no stretching!) across front/back of armband wrap
      const tmp = document.createElement('canvas');
      tmp.width = 16;
      tmp.height = 16;
      const tctx = tmp.getContext('2d');
      if (tctx) {
        drawEmblem16x16ToCanvas(tctx, emblemPixels, primaryHex, 16);
        ctx.drawImage(tmp, 2, 2, 28, 28);
        ctx.drawImage(tmp, 34, 2, 28, 28);
      }
    }
    const nextTex = new THREE.CanvasTexture(canvas);
    nextTex.magFilter = THREE.NearestFilter;
    nextTex.minFilter = THREE.NearestFilter;
    nextTex.generateMipmaps = false;
    nextTex.colorSpace = THREE.SRGBColorSpace;
    const prev = this.teamArmbandTex;
    this.teamArmbandTex = nextTex;
    this.teamArmbandMat.map = nextTex;
    this.teamArmbandMat.color.setHex(0xffffff);
    this.teamArmbandMat.emissive.setHex(primaryHex).multiplyScalar(0.14);
    this.teamArmbandMat.needsUpdate = true;
    this.teamArmbandMesh.visible = true;
    if (prev) prev.dispose();
  }

  private rebuildHairGroup(): void {
    if (this.hairGroup) {
      this.headPivot.remove(this.hairGroup);
      this.hairGroup = null;
    }
    for (const g of this.hairGeos) g.dispose();
    this.hairGeos = [];
    if (this.appearance.hairStyleId === 'bald' || this.appearance.hairStyleId === 'buzz') {
      return;
    }
    const grp = buildHairStyleGroup(this.appearance.hairStyleId, this.hairMat, (w, h, d, mat) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      this.hairGeos.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = false;
      m.receiveShadow = true;
      return m;
    });
    grp.visible = !this.hasCoveringHeadgear;
    this.hairGroup = grp;
    this.headPivot.add(grp);
    this.applyShadowOnlyToObject(grp);
  }

  setAppearance(appearance: Partial<CharacterAppearance> | null | undefined): void {
    const next = sanitizeAppearance(appearance);
    const key = `${next.facePresetId}:${next.hairStyleId}:${next.hairColorHex}`;
    const curKey = `${this.appearance.facePresetId}:${this.appearance.hairStyleId}:${this.appearance.hairColorHex}`;
    if (key === curKey) return;
    this.appearance = next;
    const preset = getFacePreset(next.facePresetId);
    this.skinMat.color.setHex(preset.skinHex);
    const nextFace = makeDetailedFaceTexture(this.seed + 19, next.hairColorHex, {
      preset,
      hairStyleId: next.hairStyleId,
      hideHairline: this.hasCoveringHeadgear,
    });
    const nextHair = makeHairTex(this.seed + 23, next.hairColorHex);
    const prevFace = this.currentFaceTex;
    const prevHair = this.currentHairTex;
    this.currentFaceTex = nextFace;
    this.currentHairTex = nextHair;
    this.faceMat.map = nextFace;
    this.faceMat.needsUpdate = true;
    this.hairMat.map = nextHair;
    this.hairMat.needsUpdate = true;
    if (prevFace) prevFace.dispose();
    if (prevHair) prevHair.dispose();
    this.rebuildHairGroup();
    if (Array.isArray(this.headMesh.material)) {
      const isBaldNoHat = next.hairStyleId === 'bald' && !this.hasCoveringHeadgear;
      const sideMat = isBaldNoHat ? this.skinMat : this.hairMat;
      this.headMesh.material = [sideMat, sideMat, sideMat, this.skinMat, this.faceMat, sideMat];
      this.applyShadowOnlyToObject(this.headMesh);
    }
  }

  applyGear(gear: NetGearSignature | null | undefined, outfitHex?: number): void {
    const nextHex = typeof outfitHex === 'number' ? outfitHex : this.outfitHex;
    const key = gear
      ? `${nextHex}|${gear.head ?? ''}|${gear.face ?? ''}|${gear.vest ?? ''}|${gear.jacket ?? ''}|${gear.undersuit ?? ''}|${gear.pants ?? ''}|${gear.boots ?? ''}|${gear.backpack ?? ''}|${gear.watch ?? ''}|${gear.trinket1 ?? ''}|${gear.trinket2 ?? ''}|${gear.trinket3 ?? ''}|${gear.trinket4 ?? ''}`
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
      mesh.castShadow = Math.max(w, h, d) >= 0.28;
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
    // Head mesh is centered at HUMANOID_SPEC.head.centerOffsetY (+0.135) inside headPivot (y = 0..0.27).
    const hc = HUMANOID_SPEC.head.centerOffsetY;
    const headDef = getGearItem(gear?.head);
    const hasHeadNvg = headDef?.id === 'nvg_goggles';
    this.hasCoveringHeadgear = Boolean(headDef && !hasHeadNvg);
    if (this.hairGroup) {
      this.hairGroup.visible = !this.hasCoveringHeadgear;
    }
    if (Array.isArray(this.headMesh.material)) {
      const isBaldNoHat = this.appearance.hairStyleId === 'bald' && !this.hasCoveringHeadgear;
      const sideMat = isBaldNoHat ? this.skinMat : this.hairMat;
      this.headMesh.material = [sideMat, sideMat, sideMat, this.skinMat, this.faceMat, sideMat];
    }
    if (headDef && !hasHeadNvg) {
      const off = Math.max(0.025, Math.min(0.07, headDef.offset));
      const headGearMat = makeGearMat(headDef.texture, 505, true);
      if (headDef.id.includes('cowboy') || headDef.id.includes('ranch') || headDef.id.includes('hat')) {
        attachBox(this.headPivot, 0.44, 0.032, 0.44, 0, hc + 0.11, 0, headGearMat);
        attachBox(this.headPivot, 0.27 + off, 0.13, 0.27 + off, 0, hc + 0.18, 0, headGearMat);
      } else {
        attachBox(this.headPivot, 0.26 + off, 0.125, 0.26 + off, 0, hc + 0.10, -0.004, headGearMat);
        if (headDef.id.includes('helmet') || headDef.id.includes('riot')) {
          attachBox(this.headPivot, 0.28 + off, 0.042, 0.29 + off, 0, hc + 0.045, -0.01, headGearMat);
        }
      }
    }

    // --- Layer 2: Face Protection / Respirator / Bandana / NVG Goggles ---
    const faceDef = getGearItem(gear?.face);
    const hasFaceNvg = faceDef?.id === 'nvg_goggles';
    if (faceDef && !hasFaceNvg) {
      const faceGearMat = makeGearMat(faceDef.texture, 606, true);
      attachBox(this.headPivot, 0.266, 0.105, 0.266, 0, hc - 0.06, 0.01, faceGearMat);
      if (faceDef.id.includes('gas') || faceDef.id.includes('respirator')) {
        const filterMat = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.45, metalness: 0.55 });
        this.gearMats.push(filterMat);
        attachBox(this.headPivot, 0.088, 0.076, 0.088, 0, hc - 0.068, 0.15, filterMat);
      }
    }

    // --- Layer 2: 3D Dual-Tube PVS-31 Night Vision Goggles ---
    if (hasFaceNvg || hasHeadNvg) {
      const nvgBodyMat = new THREE.MeshStandardMaterial({ color: 0x1d2124, roughness: 0.42, metalness: 0.55 });
      const nvgMetalMat = new THREE.MeshStandardMaterial({ color: 0x4b5157, roughness: 0.36, metalness: 0.72 });
      const nvgStrapMat = new THREE.MeshStandardMaterial({ color: 0x262923, roughness: 0.85, metalness: 0.08 });
      const nvgLensMat = new THREE.MeshStandardMaterial({
        color: 0x164c28,
        emissive: this.nvgActive ? 0x35ff7a : 0x0b3a1b,
        emissiveIntensity: this.nvgActive ? 0.62 : 0.12,
        roughness: 0.16,
        metalness: 0.15,
      });
      this.gearMats.push(nvgBodyMat, nvgMetalMat, nvgStrapMat, nvgLensMat);

      // Head strap band wrapped around temples & forehead shroud
      attachBox(this.headPivot, 0.278, 0.044, 0.278, 0, hc + 0.055, 0, nvgStrapMat);
      attachBox(this.headPivot, 0.068, 0.058, 0.022, 0, hc + 0.068, 0.138, nvgMetalMat);

      const nvgPivot = new THREE.Group();
      nvgPivot.position.set(0, hc + 0.072, 0.148);
      nvgPivot.rotation.x = this.nvgActive ? 0.02 : -1.16;

      const getSharedNvgGeo = (key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry => {
        let g = SHARED_NVG_GEOS.get(key);
        if (!g) {
          g = factory();
          SHARED_NVG_GEOS.set(key, g);
        }
        return g;
      };
      const addNvgMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.x = rx;
        m.castShadow = false;
        m.receiveShadow = true;
        nvgPivot.add(m);
      };

      // Flip mount arm + binocular bridge
      addNvgMesh(getSharedNvgGeo('arm', () => new THREE.BoxGeometry(0.028, 0.022, 0.044)), nvgMetalMat, 0, -0.008, 0.022);
      addNvgMesh(getSharedNvgGeo('bridge', () => new THREE.BoxGeometry(0.118, 0.024, 0.026)), nvgBodyMat, 0, -0.042, 0.036);
      // Left & right cylindrical PVS-31 intensifier tubes + objective lenses + battery pack stub
      const tubeGeo = getSharedNvgGeo('tube', () => new THREE.CylinderGeometry(0.024, 0.026, 0.095, 10));
      const lensGeo = getSharedNvgGeo('lens', () => new THREE.CylinderGeometry(0.021, 0.021, 0.008, 10));
      const ringGeo = getSharedNvgGeo('ring', () => new THREE.TorusGeometry(0.025, 0.004, 6, 12));
      for (const sx of [-0.042, 0.042]) {
        addNvgMesh(tubeGeo, nvgBodyMat, sx, -0.042, 0.046, Math.PI * 0.5);
        addNvgMesh(lensGeo, nvgLensMat, sx, -0.042, 0.095, Math.PI * 0.5);
        addNvgMesh(ringGeo, nvgMetalMat, sx, -0.042, 0.088);
      }
      addNvgMesh(getSharedNvgGeo('stub', () => new THREE.BoxGeometry(0.032, 0.02, 0.022)), nvgBodyMat, 0, -0.02, 0.036);
      this.headPivot.add(nvgPivot);
      this.gearAttachments.push(nvgPivot);
      this.nvgPivot = nvgPivot;
      this.nvgLensMat = nvgLensMat;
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
      attachBox(this.leftElbow, 0.06, 0.048, 0.072, 0.06, -0.16, 0.02, bezelMat);
      attachBox(this.leftElbow, 0.02, 0.036, 0.052, 0.084, -0.16, 0.02, dialMat);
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
    this.applyShadowOnlyToObject(this.bodyGroup);
  }

  setHeldItem(heldItem: string, attachments?: Record<string, string>, hidden = false): void {
    if (hidden) {
      this.heldGun.visible = false;
      this.heldBow.visible = false;
      this.heldBlock.visible = false;
      this.heldMelee.visible = false;
      this.heldFood.visible = false;
      this.muzzleFlash.sprite.visible = false;
      return;
    }
    const isBow = heldItem === 'wpn_hunting_bow';
    if (heldItem !== this.lastHeldItemKey) {
      if (this.lastHeldItemKey !== '') {
        this.itemSwitchTimer = 0.28; // subtle raise/lower from hip transition
      }
      this.lastHeldItemKey = heldItem;
      this.muzzleFlash.sprite.visible = false;
    }

    const isFood = heldItem.startsWith('food:');
    const isGun = heldItem.startsWith('wpn_') && !isBow;
    const isBlock = heldItem.startsWith('block:');
    const isMelee = !isGun && !isBow && !isBlock && !isFood && heldItem !== 'empty_hand' && heldItem !== '';
    this.heldBow.visible = isBow;
    this.heldGun.visible = isGun;
    this.heldFood.visible = isFood;
    this.heldBlock.visible = false;
    this.heldStairGroup.visible = false;
    this.heldLadderMesh.visible = false;
    this.heldMelee.visible = isMelee;
    if (!isGun) {
      this.muzzleFlash.sprite.visible = false;
    }
    if (isBlock) {
      const bid = Number(heldItem.slice(6)) || 1;
      const bTrait = getBlockTrait(bid);
      const isStair = Boolean(bTrait?.isStair);
      const isLadder = Boolean(bTrait?.isLadder);
      this.heldBlock.visible = !isStair && !isLadder;
      this.heldStairGroup.visible = isStair;
      this.heldLadderMesh.visible = isLadder;
      const atlas = getSharedBlockAtlas();
      const origMat = this.shadowOnlyMode
        ? this.origShadowMats.get(this.heldBlock)
        : this.heldBlock.material;
      const bm = origMat instanceof THREE.MeshStandardMaterial ? origMat : null;
      if (atlas && bm) {
        const { tileId, isGlass } = atlas.resolveBlockTile(bid);
        if (this.heldBlock.userData.lastBlockTileId !== tileId || this.heldBlock.userData.lastBlockAtlas !== atlas || this.heldBlock.userData.lastBlockShape !== (isLadder ? 'l' : isStair ? 's' : 'c')) {
          this.heldBlock.userData.lastBlockTileId = tileId;
          this.heldBlock.userData.lastBlockAtlas = atlas;
          this.heldBlock.userData.lastBlockShape = isLadder ? 'l' : isStair ? 's' : 'c';
          const cols = atlas.atlasCols;
          const rows = atlas.atlasRows;
          const col = tileId % cols;
          const row = Math.floor(tileId / cols);
          const pad = 0.0014;
          const u0 = col / cols + pad;
          const u1 = (col + 1) / cols - pad;
          const v0 = (rows - 1 - row) / rows + pad;
          const v1 = (rows - row) / rows - pad;
          const setBoxUv = (mesh: THREE.Mesh, vScale = 1, uScale = 1) => {
            const uvAttr = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
            const mu1 = u0 + (u1 - u0) * uScale;
            const mv0 = v1 - (v1 - v0) * vScale;
            for (let f = 0; f < 6; f++) {
              const base = f * 4;
              uvAttr.setXY(base + 0, u0, v1);
              uvAttr.setXY(base + 1, mu1, v1);
              uvAttr.setXY(base + 2, u0, mv0);
              uvAttr.setXY(base + 3, mu1, mv0);
            }
            uvAttr.needsUpdate = true;
          };
          if (isLadder) {
            setBoxUv(this.heldLadderMesh);
            this.heldLadderMat.map = atlas.albedoTexture;
            this.heldLadderMat.normalMap = atlas.normalTexture;
            this.heldLadderMat.roughnessMap = atlas.roughnessTexture;
            this.heldLadderMat.normalScale.set(0.55, 0.55);
            this.heldLadderMat.needsUpdate = true;
          } else {
            if (isStair) {
              setBoxUv(this.heldStairMeshes[0], 0.5, 1);
              setBoxUv(this.heldStairMeshes[1], 0.5, 0.5);
            } else {
              setBoxUv(this.heldBlock);
            }
            bm.color.setHex(0xffffff);
            bm.map = atlas.albedoTexture;
            bm.normalMap = atlas.normalTexture;
            bm.roughnessMap = atlas.roughnessTexture;
            bm.normalScale.set(0.65, 0.65);
            bm.transparent = isGlass;
            bm.opacity = isGlass ? 0.72 : 1.0;
            bm.needsUpdate = true;
          }
        }
      } else if (bm) {
        const hue = ((bid * 47) % 360) / 360;
        bm.color.setHSL(hue, 0.28, 0.48);
      }
    }

    if (isBow && this.heldBow.userData.exactKey !== heldItem) {
      const exactBow = instantiateSharedHeldModel(heldItem, attachments);
      if (exactBow) {
        this.heldBow.userData.exactKey = heldItem;
        while (this.heldBow.children.length > 0) this.heldBow.remove(this.heldBow.children[0]);
        exactBow.position.set(0, 0.0, 0.06);
        this.heldBow.add(exactBow);
        this.applyShadowOnlyToObject(exactBow);
      }
    }

    const darkMat = this.staticMats[3] ?? new THREE.MeshStandardMaterial({ color: 0x222529 });
    if (isGun) {
      let attGrp = this.remoteAttsGroup;
      if (!attGrp) {
        attGrp = new THREE.Group();
        attGrp.name = 'remote_atts';
        this.heldGun.add(attGrp);
        this.remoteAttsGroup = attGrp;
      }
      const key = `${heldItem}|${attachments ? `${attachments.optic ?? ''}|${attachments.muzzle ?? ''}|${attachments.underbarrel ?? ''}|${attachments.grip ?? ''}|${attachments.mag ?? ''}|${attachments.rail ?? ''}|${attachments.stock ?? ''}` : ''}`;
      if (attGrp.userData.lastKey !== key) {
        attGrp.userData.lastKey = key;
        while (attGrp.children.length > 0) {
          attGrp.remove(attGrp.children[0]);
        }
        const shared = instantiateSharedHeldModel(heldItem, attachments);
        if (shared) {
          // Hide legacy 2-box placeholder children inside heldGun while NEVER touching muzzleFlash.sprite!
          for (const ch of this.heldGun.children) {
            if (ch !== attGrp && ch !== this.muzzleFlash.sprite) ch.visible = false;
          }
          this.heldGun.scale.set(1, 1, 1);
          const offset = resolvePlayerRigGunOffset(heldItem);
          shared.position.set(offset.x, offset.y, offset.z);
          attGrp.add(shared);
          this.applyShadowOnlyToObject(shared);
        } else {
          for (const ch of this.heldGun.children) {
            if (ch !== attGrp && ch !== this.muzzleFlash.sprite) ch.visible = true;
          }
          const lower = heldItem.toLowerCase();
          const isPistol = lower.includes('pistol') || lower.includes('revolver') || lower.includes('9mm') || lower.includes('1911') || lower.includes('deagle') || lower.includes('22lr');
          const isSmg = lower.includes('smg') || lower.includes('mp5') || lower.includes('uzi') || lower.includes('mac10') || lower.includes('ump') || lower.includes('vector') || lower.includes('p90');
          const isSniper = lower.includes('sniper') || lower.includes('m24') || lower.includes('barrett') || lower.includes('svd') || lower.includes('mk14');
          const isShotgun = lower.includes('12ga') || lower.includes('shotgun') || lower.includes('trench') || lower.includes('ksg') || lower.includes('benelli') || lower.includes('saiga');
          const scaleZ = isPistol ? 0.46 : isSmg ? 0.68 : isSniper ? 1.32 : isShotgun ? 1.14 : 1.0;
          const scaleY = isPistol ? 0.86 : isShotgun ? 1.06 : 1.0;
          this.heldGun.scale.set(isPistol ? 0.82 : 1, scaleY, scaleZ);
        }
        // Always ensure muzzle flash starts hidden after weapon swap
        this.muzzleFlash.sprite.visible = false;
      }
    }

    if (isMelee) {
      let mGrp = this.dynamicMeleeGroup;
      if (!mGrp) {
        mGrp = new THREE.Group();
        mGrp.name = 'remote_melee_detail';
        this.heldMelee.add(mGrp);
        this.dynamicMeleeGroup = mGrp;
      }
      if (mGrp.userData.lastKey !== heldItem) {
        mGrp.userData.lastKey = heldItem;
        while (mGrp.children.length > 0) {
          mGrp.remove(mGrp.children[0]);
        }
        const sharedMelee = instantiateSharedHeldModel(heldItem);
        if (sharedMelee) {
          for (const ch of this.heldMelee.children) {
            if (ch !== mGrp) ch.visible = false;
          }
          this.heldMelee.scale.set(1, 1, 1);
          // Handle is pre-centered at (0,0,0) in sharedHeldModels; align blade forward along heldMelee axis
          sharedMelee.rotation.set(0, 0, 0);
          sharedMelee.position.set(0, 0, 0);
          mGrp.add(sharedMelee);
          this.applyShadowOnlyToObject(sharedMelee);
        } else {
          for (const ch of this.heldMelee.children) {
            if (ch !== mGrp) ch.visible = true;
          }
          this.heldMelee.scale.set(0.95, 0.95, 0.92);
          void darkMat;
        }
      }
    }

    if (isFood) {
      let fGrp = this.dynamicFoodGroup;
      if (!fGrp) {
        fGrp = new THREE.Group();
        fGrp.name = 'remote_food_detail';
        this.heldFood.add(fGrp);
        this.dynamicFoodGroup = fGrp;
      }
      if (fGrp.userData.lastKey !== heldItem) {
        fGrp.userData.lastKey = heldItem;
        while (fGrp.children.length > 0) {
          const ch = fGrp.children[0];
          if (ch instanceof THREE.Mesh) {
            ch.geometry.dispose();
            (ch.material as THREE.Material).dispose();
          }
          fGrp.remove(ch);
        }
        const fk = heldItem.toLowerCase();
        if (fk.includes('water') || fk.includes('soda') || fk.includes('tea') || fk.includes('coffee') || fk.includes('canteen') || fk.includes('bottle')) {
          const bodyMat = new THREE.MeshStandardMaterial({ color: fk.includes('water') ? 0x6ea4c2 : 0x7c593e, roughness: 0.35, metalness: 0.15 });
          const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.18, 8), bodyMat);
          fGrp.add(bottle);
        } else if (fk.includes('can') || fk.includes('beans') || fk.includes('soup') || fk.includes('stew') || fk.includes('ration')) {
          const canMat = new THREE.MeshStandardMaterial({ color: 0xb34f3d, roughness: 0.52, metalness: 0.4 });
          const can = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.12, 10), canMat);
          fGrp.add(can);
        } else {
          const foodMat = new THREE.MeshStandardMaterial({ color: fk.includes('apple') ? 0xb8382c : 0x8f5b3c, roughness: 0.8 });
          const lump = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.085, 0.095), foodMat);
          fGrp.add(lump);
        }
        this.applyShadowOnlyToObject(fGrp);
      }
    }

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

  getMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.muzzleFlash.sprite.getWorldPosition(out);
  }

  /** Returns the exact world-space center of the left (+1) or right (-1) kayak paddle blade. */
  getPaddleBladeWorldPos(side: 1 | -1, out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    out.set(side * 1.08, -0.02, 0);
    return this.heldPaddle.localToWorld(out);
  }

  applyAnimation(opts: PlayerRigAnimOptions): void {
    const alive = opts.alive !== false;
    const pitch = opts.pitch ?? 0;
    const dt = Math.max(0.001, Math.min(0.08, opts.dt ?? 0.016));
    const smooth = 1 - Math.exp(-dt * 15);
    const smoothSlow = 1 - Math.exp(-dt * 9);

    this.muzzleFlash.update(dt);
    this.shootRecoil = Math.max(0, this.shootRecoil - dt * 8.5);
    if (this.itemSwitchTimer > 0) this.itemSwitchTimer = Math.max(0, this.itemSwitchTimer - dt);

    const dampX = (obj: THREE.Object3D, target: number, k = smooth) => {
      obj.rotation.x += (target - obj.rotation.x) * k;
    };
    const dampY = (obj: THREE.Object3D, target: number, k = smooth) => {
      obj.rotation.y += (target - obj.rotation.y) * k;
    };
    const dampZ = (obj: THREE.Object3D, target: number, k = smooth) => {
      obj.rotation.z += (target - obj.rotation.z) * k;
    };

    if (!alive || opts.anim === 'dead') {
      this.muzzleFlash.sprite.visible = false;
      this.heldPaddle.visible = false;
      this.paddleWasActive = false;
      resetHumanoidShoulders(this.leftArm, this.rightArm);
      this.bodyTwistBlend = 0;
      this.twoHandIkBlend = 0;
      this.bodyGroup.position.y += (0.19 - this.bodyGroup.position.y) * smoothSlow;
      dampX(this.bodyGroup, -Math.PI * 0.49, smoothSlow);
      dampZ(this.bodyGroup, 0.22, smoothSlow);
      dampX(this.headPivot, -0.18, smoothSlow);
      dampY(this.headPivot, 0.28, smoothSlow);
      dampX(this.leftArm, 0.28, smoothSlow);
      dampZ(this.leftArm, -0.45, smoothSlow);
      dampX(this.leftElbow, -0.42, smoothSlow);
      dampX(this.rightArm, -0.18, smoothSlow);
      dampZ(this.rightArm, 0.55, smoothSlow);
      dampX(this.rightElbow, -0.22, smoothSlow);
      dampX(this.leftLeg, -0.06, smoothSlow);
      dampZ(this.leftLeg, -0.14, smoothSlow);
      dampX(this.leftKnee, 0.22, smoothSlow);
      dampX(this.rightLeg, 0.08, smoothSlow);
      dampZ(this.rightLeg, 0.16, smoothSlow);
      dampX(this.rightKnee, 0.12, smoothSlow);
      return;
    }
    if (opts.sleeping || opts.anim === 'sleep') {
      this.muzzleFlash.sprite.visible = false;
      this.heldPaddle.visible = false;
      this.paddleWasActive = false;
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
    const isSwim = vehicle === 'none' && (Boolean(opts.isSwimming) || opts.anim === 'swim');
    const isLadder = vehicle === 'none' && (Boolean(opts.onLadder) || opts.anim === 'ladder');
    const isSprint = vehicle === 'none' && !isSwim && !isLadder && !isProne && (Boolean(opts.sprinting) || opts.anim === 'sprint');
    const isReload = Boolean(opts.reloading) || opts.anim === 'reload';
    const isLoot = opts.anim === 'loot';
    const isInteract = opts.anim === 'interact';
    const isAim = Boolean(opts.aiming) || opts.anim === 'aim';
    const isShoot = Boolean(opts.shooting) || opts.anim === 'shoot';
    const isShove = opts.anim === 'shove';
    const isEat = opts.anim === 'eat';
    const isLanding = vehicle === 'none' && !isSwim && !isLadder && !isProne && (Boolean(opts.landing) || opts.anim === 'land');
    const isJump =
      vehicle === 'none' &&
      !isSwim &&
      !isLadder &&
      !isProne &&
      !isLanding &&
      (opts.anim === 'jump' || Math.abs(opts.vy ?? 0) > 1.85);
    // Legs layer is strictly decoupled from upper-body actions (reload/shoot/aim/swing/eat/shove)
    const moving =
      vehicle === 'none' &&
      (opts.moving !== undefined
        ? opts.moving
        : opts.anim === 'walk' || isSprint || (opts.horizSpeed ?? 0) > 0.35);

    const hasRanged = this.heldGun.visible || this.heldBow.visible;
    const clampedPitch = Math.max(-1.0, Math.min(1.0, pitch));
    // Realistic anatomical head limits (prevents owl-like 180-degree turns)
    const clampedHeadYaw = Math.max(-1.02, Math.min(1.02, opts.headYaw ?? 0));
    const targetHeadPitch = Math.max(-0.68, Math.min(0.68, -clampedPitch * 0.72));
    // Non-linear organic shaping helper: softer dwell at stride extremes, snappier pass-through
    const organicWave = (v: number, power = 0.78) => Math.sign(v) * Math.pow(Math.abs(v), power);
    let targetBodyY = 0;
    let targetBodyPosZ = 0;
    let targetBodyX = 0;
    let targetBodyZ = 0;
    let targetBodyYawBias = 0;
    let targetHeadZ = 0;
    let targetHeadY = clampedHeadYaw;
    let targetHeadX = targetHeadPitch;

    let tLA = 0, tLE = -0.14, tLAY = 0, tLAZ = 0.05;
    let tRA = 0, tRE = -0.14, tRAY = 0, tRAZ = -0.05;
    let tLL = 0, tLLZ = 0, tLK = 0.04;
    let tRL = 0, tRLZ = 0, tRK = 0.04;

    const isKayakPaddling = vehicle === 'kayak' && (opts.vehicleSeat ?? 0) === 0;
    if (isKayakPaddling) {
      if (!this.paddleWasActive) {
        this.savedPrePaddleVis.gun = this.heldGun.visible;
        this.savedPrePaddleVis.bow = this.heldBow.visible;
        this.savedPrePaddleVis.melee = this.heldMelee.visible;
        this.savedPrePaddleVis.block = this.heldBlock.visible;
        this.savedPrePaddleVis.stair = this.heldStairGroup.visible;
        this.savedPrePaddleVis.ladder = this.heldLadderMesh.visible;
        this.savedPrePaddleVis.food = this.heldFood.visible;
        this.paddleWasActive = true;
      }
      this.heldGun.visible = false;
      this.heldBow.visible = false;
      this.heldMelee.visible = false;
      this.heldBlock.visible = false;
      this.heldStairGroup.visible = false;
      this.heldLadderMesh.visible = false;
      this.heldFood.visible = false;
      this.heldPaddle.visible = true;
    } else {
      this.heldPaddle.visible = false;
      if (this.paddleWasActive) {
        this.heldGun.visible = this.savedPrePaddleVis.gun;
        this.heldBow.visible = this.savedPrePaddleVis.bow;
        this.heldMelee.visible = this.savedPrePaddleVis.melee;
        this.heldBlock.visible = this.savedPrePaddleVis.block;
        this.heldStairGroup.visible = this.savedPrePaddleVis.stair;
        this.heldLadderMesh.visible = this.savedPrePaddleVis.ladder;
        this.heldFood.visible = this.savedPrePaddleVis.food;
        this.paddleWasActive = false;
      }
    }

    let snapPaddleArms = false;
    let bodyTwistYaw = 0; // Applied atop bodyGroup.rotation.y for bladed 2H rifle stance; head & legs counter-rotate!
    if (vehicle === 'bike') {
      // Seated flush astride Trail Bike saddle (saddle top y=0.82, z=-0.28; player.y = bike.y+0.52; hips at 0.78 => bodyY=-0.49)
      const ped = opts.pedalPhase ?? opts.stridePhase;
      const steer = Math.max(-1, Math.min(1, opts.steerInput ?? 0));
      const vLean = opts.vehicleLean ?? steer * 0.14;
      targetBodyY = -0.49;
      targetBodyX = 0.30;
      targetBodyZ = vLean * 0.85;
      targetBodyPosZ = -0.28;
      // Torso stays forward; ONLY head pivots when looking around
      targetHeadX = -0.24 + targetHeadPitch * 0.65;
      // Arms reach straight to handlebar grips (y=0.87, z=+0.34)
      tLA = -1.24;
      tLE = -0.26;
      tLAY = -steer * 0.24;
      tLAZ = 0.20;
      tRA = -1.24;
      tRE = -0.26;
      tRAY = -steer * 0.24;
      tRAZ = -0.20;
      const pL = Math.sin(ped);
      const pR = -pL;
      // Authentic crank-synced pedaling arcs forward over bottom bracket (y=0.32, z=-0.10)
      tLL = -0.92 + pL * 0.36;
      tLK = 1.08 - pL * 0.42;
      tRL = -0.92 + pR * 0.36;
      tRK = 1.08 - pR * 0.42;
    } else if (vehicle === 'moped') {
      const seat = opts.vehicleSeat ?? 0;
      const steer = Math.max(-1, Math.min(1, opts.steerInput ?? 0));
      const vLean = opts.vehicleLean ?? steer * 0.16;
      if (seat === 1) {
        // Rear passenger bench seat (player.y = bike.y+0.56, already -0.34 behind bike; seat top y=0.72 => bodyY=-0.62)
        targetBodyY = -0.62;
        targetBodyX = 0.06;
        targetBodyZ = vLean * 0.82;
        targetBodyPosZ = -0.22;
        targetHeadX = targetHeadPitch * 0.78;
        tLL = -1.16;
        tLK = 1.24;
        tRL = -1.16;
        tRK = 1.24;
        tLA = this.heldGun.visible ? -1.32 : -0.52;
        tLE = this.heldGun.visible ? -0.26 : -0.78;
        tLAZ = 0.20;
        tRA = this.heldGun.visible ? -1.38 : -0.52;
        tRE = this.heldGun.visible ? -0.24 : -0.78;
        tRAZ = -0.20;
      } else {
        // Driver front seat: hips planted flush on black seat (y=0.72, z=-0.22; player.y=bike.y+0.52 => bodyY=-0.58)
        targetBodyY = -0.58;
        targetBodyX = 0.16;
        targetBodyZ = vLean * 0.88;
        targetBodyPosZ = -0.22;
        // Torso stays forward; ONLY head pivots when looking around
        targetHeadX = -0.14 + targetHeadPitch * 0.7;
        // Knees tucked cleanly over step-through floorboard (y=0.30, z=+0.05)
        tLL = -1.28;
        tLK = 1.34;
        tRL = -1.28;
        tRK = 1.34;
        // Arms reach grips cleanly (y=0.90, z=+0.30)
        tLA = -1.12;
        tLE = -0.30;
        tLAY = -steer * 0.26;
        tLAZ = 0.22;
        tRA = -1.12;
        tRE = -0.30;
        tRAY = -steer * 0.26;
        tRAZ = -0.22;
      }
    } else if (vehicle === 'kayak') {
      const seat = opts.vehicleSeat ?? 0;
      targetBodyY = -0.58;
      targetBodyX = -0.05;
      tLL = -1.5;
      tLK = 0.14;
      tRL = -1.5;
      tRK = 0.14;
      if (seat === 1) {
        // Rear kayak passenger: seated low inside rear cockpit, torso straight forward, only head pivots
        targetBodyZ = 0;
        targetBodyPosZ = -0.06;
        targetHeadX = targetHeadPitch * 0.85;
        tLA = this.heldGun.visible ? -1.32 : -0.45;
        tLE = this.heldGun.visible ? -0.24 : -0.72;
        tLAZ = 0.18;
        tRA = this.heldGun.visible ? -1.38 : -0.45;
        tRE = this.heldGun.visible ? -0.22 : -0.72;
        tRAZ = -0.18;
      } else {
        // Front rower: smooth double-blade figure-8 sweep with 2-bone arm IK keeping hands locked to shaft grips
        // Aligned with kayaks.ts half-cycle splash triggers: [0..π] = left blade (+X), [π..2π] = right blade (-X)
        const pad = opts.paddlePhase ?? 0;
        const s = Math.sin(pad);
        const c = Math.cos(pad);
        targetBodyPosZ = -0.02;
        // Subtle torso rock & lean with the pull stroke (stays facing straight forward!)
        targetBodyX = 0.04 + Math.abs(s) * 0.08;
        targetBodyZ = s * 0.06;
        targetHeadX = -targetBodyX * 0.65 + targetHeadPitch * 0.7;

        // Paddle shaft transform in bodyGroup local space (shaft along ±X, blades at ±1.08)
        const px = -s * 0.06;
        const py = 1.04 + Math.sin(pad * 2) * 0.022;
        const pz = 0.31 + Math.abs(c) * 0.02;
        const prx = s * 0.14;
        const pry = -c * 0.56;
        const prz = -s * 0.62;
        this.heldPaddle.position.set(px, py, pz);
        this.heldPaddle.rotation.set(prx, pry, prz, 'XYZ');

        // Exact 2-bone IK solver from shoulder to paddle shaft grip (±0.25m along shaft)
        const cosY = Math.cos(pry);
        const sinY = Math.sin(pry);
        const cosZ = Math.cos(prz);
        const sinZ = Math.sin(prz);
        const axisX = cosY * cosZ;
        const axisY = sinZ;
        const axisZ = -sinY * cosZ;

        const L1 = Math.abs(HUMANOID_SPEC.elbow.y);
        const L2 = Math.abs(HUMANOID_SPEC.hand.offsetY);
        const solveArm = (sideSign: 1 | -1, gripDist: number) => {
          const sx = sideSign * HUMANOID_SPEC.shoulder.x;
          const sy = HUMANOID_SPEC.shoulder.y;
          const sz = HUMANOID_SPEC.shoulder.z;
          const tx = px + axisX * gripDist * sideSign;
          const ty = py + axisY * gripDist * sideSign;
          const tz = pz + axisZ * gripDist * sideSign;
          const dx = tx - sx;
          const dy = ty - sy;
          const dz = tz - sz;
          const dRaw = Math.hypot(dx, dy, dz);
          const d = Math.max(0.14, Math.min(L1 + L2 - 0.008, dRaw));
          const cosElbow = Math.max(-0.99, Math.min(0.99, (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2)));
          const elbowBend = -Math.acos(cosElbow);
          const hLen = Math.hypot(dx, dy);
          const pitchDown = Math.atan2(dz, Math.max(0.02, hLen > 0.01 ? -dy : 0.02));
          const alpha = Math.acos(Math.max(-0.99, Math.min(0.99, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
          const armX = -pitchDown + alpha * 0.85;
          const horizFwd = Math.max(0.08, Math.hypot(dy, dz));
          const armZ = Math.atan2(dx, horizFwd) * 0.92;
          const armY = sideSign * -0.14 + (sideSign * -s * 0.14);
          return { x: Math.max(-2.15, Math.min(-0.15, armX)), y: armY, z: armZ, elbow: elbowBend };
        };
        const ikL = solveArm(1, 0.25);
        const ikR = solveArm(-1, 0.25);
        tLA = ikL.x; tLAY = ikL.y; tLAZ = ikL.z; tLE = ikL.elbow;
        tRA = ikR.x; tRAY = ikR.y; tRAZ = ikR.z; tRE = ikR.elbow;
        snapPaddleArms = true;
      }
    } else if (vehicle === 'couch') {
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
      const slideAim = Math.max(-0.4, Math.min(0.45, clampedPitch));
      targetBodyY = -0.38;
      targetBodyX = -0.84;
      targetBodyZ = 0.12 + lean * 0.12;
      dampX(this.headPivot, 0.68 + slideAim * 0.55, smooth);
      tLL = -0.68;
      tLK = 1.62;
      tRL = -1.48;
      tRK = 0.10;
      tLA = this.heldGun.visible ? -0.48 + slideAim * 0.35 : 0.52;
      tLE = this.heldGun.visible ? -0.44 : -0.58;
      tLAZ = 0.28;
      tRA = this.heldGun.visible ? -0.62 + slideAim * 0.48 : 0.38;
      tRE = this.heldGun.visible ? -0.22 : -0.42;
      tRAZ = -0.22;
    } else if (isProne) {
      // Authentic military low-crawl: flush on ground, alternating opposite-arm elbow pull + opposite-knee frog drive!
      const pronePitch = Math.max(-0.26, Math.min(0.58, clampedPitch));
      const sp = opts.stridePhase;
      const crawlSin = moving ? Math.sin(sp) : 0;
      const crawlCos = moving ? Math.cos(sp) : 0;
      const pullL = Math.max(0, crawlSin);
      const pullR = Math.max(0, -crawlSin);
      targetBodyY = 0.175 + (moving ? Math.abs(crawlCos) * 0.018 : 0);
      targetBodyPosZ = -0.66;
      targetBodyX = Math.PI * 0.468;
      targetBodyZ = (moving ? crawlSin * 0.075 : 0) + lean * 0.14;
      targetHeadX = -Math.PI * 0.42 - pronePitch * 0.52;
      targetHeadZ = this.heldGun.visible ? -0.10 : crawlSin * -0.05;
      if (this.heldGun.visible) {
        const crawlShift = moving ? crawlSin * 0.14 : 0;
        tRA = -2.84 - pronePitch * 0.45 + crawlShift * 0.45;
        tRE = -0.34 - pronePitch * 0.10;
        tRAY = 0.08;
        tRAZ = -0.12;
        tLA = -2.64 - pronePitch * 0.36 - crawlShift * 0.65;
        tLE = -0.46 - pullR * 0.25;
        tLAY = -0.34;
        tLAZ = 0.18 + (moving ? pullR * 0.22 : 0);
      } else if (this.heldBow.visible) {
        tLA = -2.90 - pronePitch * 0.44;
        tLE = -0.16;
        tLAY = -0.12;
        tRA = -2.35 - pronePitch * 0.30;
        tRE = -0.92;
        tRAY = 0.18;
      } else {
        // True low-crawl elbow reach-and-pull (alternating left/right forearm planted flat)
        tLA = -2.28 - pullL * 0.52 + pullR * 0.24;
        tLE = -0.92 - pullR * 0.34 + pullL * 0.26;
        tLAY = -0.26 - crawlCos * 0.14;
        tLAZ = 0.36 + pullL * 0.26;
        tRA = -2.28 - pullR * 0.52 + pullL * 0.24;
        tRE = -0.92 - pullL * 0.34 + pullR * 0.26;
        tRAY = 0.26 + crawlCos * 0.14;
        tRAZ = -0.36 - pullR * 0.26;
      }
      // Opposite-knee frog-kick drive (when left arm pulls, right knee flares out & drives forward!)
      tLL = -0.05 - pullR * 0.52;
      tLLZ = moving ? -0.14 - pullR * 0.42 : -0.06;
      tLK = moving ? 0.14 + pullR * 0.96 : 0.10;
      tRL = -0.05 - pullL * 0.52;
      tRLZ = moving ? 0.14 + pullL * 0.42 : 0.06;
      tRK = moving ? 0.14 + pullL * 0.96 : 0.10;
    } else if (isSwim) {
      this.muzzleFlash.sprite.visible = false;
      if (this.shadowCircle) this.shadowCircle.visible = false;
      const sw = computeSwimmingPose(
        {
          vx: opts.vx ?? 0,
          vy: opts.vy ?? 0,
          vz: opts.vz ?? 0,
          meshYaw: opts.meshYaw ?? 0,
          timeSec: opts.timeSec,
          isUnderwater: Boolean(opts.isUnderwater),
          moving,
          lookPitch: clampedPitch,
        },
        this.swimPoseScratch,
      );
      targetBodyY = sw.bodyY + 0.14;
      targetBodyX = sw.bodyPitch;
      targetBodyYawBias = sw.bodyYawOffset;
      targetBodyZ = sw.bodyRoll;
      targetHeadX = sw.headPitch;
      targetHeadY = Math.max(-0.85, Math.min(0.85, sw.headYawOffset + clampedHeadYaw * 0.72));
      tLA = sw.lArmX;
      tLAY = sw.lArmY;
      tLAZ = sw.lArmZ;
      tLE = sw.lElbowX;
      tRA = sw.rArmX;
      tRAY = sw.rArmY;
      tRAZ = sw.rArmZ;
      tRE = sw.rElbowX;
      tLL = sw.lLegX;
      tLLZ = sw.lLegZ;
      tLK = sw.lKneeX;
      tRL = sw.rLegX;
      tRLZ = sw.rLegZ;
      tRK = sw.rKneeX;
    } else if (isLadder) {
      targetHeadX = targetHeadPitch * 0.5;
      const climb = organicWave(Math.sin(opts.stridePhase * 1.1), 0.8);
      tLA = -1.6 + climb * 0.42;
      tLE = -0.58 - Math.max(0, climb) * 0.25;
      tRA = -1.6 - climb * 0.42;
      tRE = -0.58 - Math.max(0, -climb) * 0.25;
      tLL = -climb * 0.42 - 0.16;
      tLK = 0.45 + Math.max(0, climb) * 0.55;
      tRL = climb * 0.42 - 0.16;
      tRK = 0.45 + Math.max(0, -climb) * 0.55;
    } else {
      const breathe = Math.sin(opts.timeSec * 2.15);
      const breatheSlow = Math.sin(opts.timeSec * 1.07 + 0.8);
      const upperActionActive = isReload || isAim || isShoot || isShove || isEat || isLoot || isInteract || opts.anim === 'swing';

      // Crouch/squat base posture (distinct squat hip drop & forward torso balance)
      if (isCrouch || isLoot) {
        targetBodyY = isLoot ? -0.34 : -0.31;
        targetBodyX = isLoot ? 0.38 : moving ? 0.22 : 0.18;
      }

      // ── LOWER BODY / LEGS LAYER (completely independent from reload/aim/shoot/eat/shove) ──
      if (moving) {
        const sp = opts.stridePhase;
        const speedNorm = Math.max(0.45, Math.min(1.25, (opts.horizSpeed ?? (isSprint ? 5.6 : isCrouch ? 2.1 : 3.6)) / (isSprint ? 5.6 : 3.6)));
        const amp = isSprint ? 0.86 : isCrouch ? 0.44 : 0.54 * speedNorm;
        const swing = organicWave(Math.sin(sp), isSprint ? 0.72 : 0.8);
        // Delayed knee flexion creates realistic heel-lift & swing-through instead of stiff Minecraft pegs
        const liftL = Math.pow(Math.max(0, Math.cos(sp - 0.42)), 1.25);
        const liftR = Math.pow(Math.max(0, -Math.cos(sp - 0.42)), 1.25);
        const doubleBob = 1 - Math.cos(sp * 2);
        const hasDirVel = opts.vx !== undefined && opts.vz !== undefined && Math.hypot(opts.vx, opts.vz) > 0.15;
        if (hasDirVel) {
          const gait = computeDirectionalGait({
            vx: opts.vx!,
            vz: opts.vz!,
            meshYaw: opts.meshYaw ?? this.bodyGroup.rotation.y,
            stridePhase: sp,
            isSprint,
            isCrouch,
          });
          targetBodyY += gait.bob * (isSprint ? 0.044 : isCrouch ? 0.018 : 0.022);
          targetBodyZ = gait.torsoLeanZ;
          targetBodyX = isCrouch ? Math.max(targetBodyX, gait.torsoLeanX) : gait.torsoLeanX;
          targetBodyYawBias = gait.torsoYawOffset;
          tLL = gait.legPitchL;
          tLLZ = gait.legRollL;
          tLK = (isCrouch ? 0.88 : isSprint ? 0.12 : 0.08) + gait.kneeBendL;
          tRL = gait.legPitchR;
          tRLZ = gait.legRollR;
          tRK = (isCrouch ? 0.88 : isSprint ? 0.12 : 0.08) + gait.kneeBendR;
        } else {
          targetBodyY += doubleBob * (isSprint ? 0.044 : isCrouch ? 0.018 : 0.022);
          targetBodyZ = organicWave(Math.sin(sp), 0.85) * (isSprint ? 0.042 : isCrouch ? 0.024 : 0.020);
          // Keep torso forward lean proportional to gait
          targetBodyX = Math.max(targetBodyX, isSprint ? 0.28 + doubleBob * 0.03 : isCrouch ? 0.24 : 0.075);

          tLL = swing * amp - (isCrouch ? 0.46 : 0.04);
          tLK = (isCrouch ? 0.88 : isSprint ? 0.12 : 0.08) + liftL * (isSprint ? 1.12 : isCrouch ? 0.48 : 0.62);
          tRL = -swing * amp - (isCrouch ? 0.46 : 0.04);
          tRK = (isCrouch ? 0.88 : isSprint ? 0.12 : 0.08) + liftR * (isSprint ? 1.12 : isCrouch ? 0.48 : 0.62);
        }

        // Natural arm pump (only when upper-body action isn't holding a firearm/reloading)
        if (!upperActionActive) {
          const armSwing = organicWave(Math.sin(sp + 0.18), 0.76);
          tLA = -armSwing * (isSprint ? 0.94 : isCrouch ? 0.34 : 0.62);
          tLE = (isSprint ? -0.96 : isCrouch ? -0.44 : -0.26) - Math.max(0, armSwing) * (isSprint ? 0.56 : 0.32);
          tLAZ = isSprint ? 0.12 : 0.07;
          tRA = armSwing * (isSprint ? 0.90 : isCrouch ? 0.32 : 0.56);
          tRE = (isSprint ? -0.96 : isCrouch ? -0.44 : -0.26) - Math.max(0, -armSwing) * (isSprint ? 0.56 : 0.32);
          tRAZ = isSprint ? -0.12 : -0.07;
        }
      } else {
        // Strictly grounded idle: ZERO foot movement and ZERO downward ground-clipping!
        targetBodyY += Math.max(0, breathe) * 0.005;
        targetBodyZ += breatheSlow * 0.008;
        tLL = isCrouch || isLoot ? -0.54 : 0;
        tRL = isCrouch || isLoot ? -0.54 : 0;
        tLK = isCrouch || isLoot ? 1.02 : 0.0;
        tRK = isCrouch || isLoot ? 1.02 : 0.0;
        if (!upperActionActive) {
          tLA = breathe * 0.028 + 0.02;
          tLE = -0.14 - Math.max(0, breathe) * 0.025;
          tLAZ = 0.06 + breatheSlow * 0.008;
          tRA = -breathe * 0.024 - 0.02;
          tRE = -0.14 - Math.max(0, -breathe) * 0.025;
          tRAZ = -0.06 - breatheSlow * 0.008;
        }
      }

      // ── UPPER BODY / ARMS LAYER (weapon carry, aim, reload, interact, swing, shove, eat) ──
      const heldLower = (this.lastHeldItemKey || '').toLowerCase();
      const isBullpup =
        heldLower.includes('famas') || heldLower.includes('aug') || heldLower.includes('ksg');
      const isPistolHeld =
        heldLower.includes('pistol') ||
        heldLower.includes('revolver') ||
        heldLower.includes('9mm') ||
        heldLower.includes('1911') ||
        heldLower.includes('deagle') ||
        heldLower.includes('22lr') ||
        heldLower.includes('mac10') ||
        heldLower.includes('uzi_micro');
      const isTwoHandLongGun = hasRanged && !this.heldBow.visible && !isPistolHeld;
      const targetAimBlend = hasRanged && (isAim || isShoot) ? 1 : 0;
      const targetSprintGun = hasRanged && isSprint && !isAim && !isShoot ? 1 : 0;
      const kAim = 1 - Math.exp(-10.5 * dt);
      const kSpr = 1 - Math.exp(-7.5 * dt);
      this.aimBlend += (targetAimBlend - this.aimBlend) * kAim;
      this.sprintGunBlend += (targetSprintGun - this.sprintGunBlend) * kSpr;
      const adsCloseAmt = opts.adsClose ? this.aimBlend : this.aimBlend * 0.55;

      if (this.heldBow.visible) {
        if (isSprint && !isAim && !isShoot) {
          const sb = organicWave(Math.sin(opts.stridePhase), 0.8) * 0.16;
          tLA = -0.58 + sb;
          tLE = -0.46;
          tLAY = -0.28;
          tLAZ = 0.14;
        } else {
          const isDrawing = isAim || isShoot;
          bodyTwistYaw = isDrawing ? -0.48 : -0.22;
          tLA = -1.48 - clampedPitch * 0.82;
          tLE = -0.08;
          tLAY = -0.08;
          tLAZ = 0.02;
          tRA = isDrawing ? -1.46 - clampedPitch * 0.82 : -1.16 - clampedPitch * 0.45;
          tRE = isDrawing ? -1.25 : -0.72;
          tRAY = isDrawing ? 0.18 : 0.26;
          tRAZ = -0.08;
        }
      } else if (isTwoHandLongGun) {
        const ab = this.aimBlend;
        const sb = this.sprintGunBlend;
        const kick = this.shootRecoil * 0.13 + (isShoot ? 0.055 : 0);
        const carryBob = moving ? organicWave(Math.sin(opts.stridePhase), 0.8) * (0.04 + sb * 0.14) : 0;

        // 1. Passive / low-ready carry (weapon tucked across chest, left hand locked on foregrip at 0mm error)
        const pRA = -0.38 - clampedPitch * 0.14 + carryBob * 0.42;
        const pRE = -1.28;
        const pRAY = 0.72;
        const pRAZ = -0.18;
        const pLA = -0.74 - clampedPitch * 0.12 - carryBob * 0.36;
        const pLE = -0.82;
        const pLAY = -0.56;
        const pLAZ = 0.18;

        // 2. Active shouldered tactical stance + close-to-eye cheek-weld ADS variant
        //    Right elbow tucked so stock seats in shoulder pocket; bodyTwistYaw (-0.62) aligns barrel dead straight forward!
        const aRA = -0.78 - adsCloseAmt * 0.06 - clampedPitch * 0.86 - kick;
        const aRE = -1.02 - adsCloseAmt * 0.08 - kick * 0.32;
        const aRAY = 0.62;
        const aRAZ = -0.12;
        // Support arm fallback (overridden by exact 2-bone IK below!)
        const aLA = -1.32 - adsCloseAmt * 0.10 - clampedPitch * 0.72 - kick * 0.22;
        const aLE = -0.32 + adsCloseAmt * 0.16;
        const aLAY = -0.42 - adsCloseAmt * 0.06;
        const aLAZ = 0.18;

        // 3. Tactical sprint lowered carry
        const sRA = -0.28 + carryBob * 0.92;
        const sRE = -1.34 - Math.abs(carryBob) * 0.22;
        const sRAY = 0.78;
        const sRAZ = -0.14;
        const sLA = -0.54 - carryBob * 0.78;
        const sLE = -0.94;
        const sLAY = -0.62;
        const sLAZ = 0.18;

        const bRA = pRA + (sRA - pRA) * sb;
        const bRE = pRE + (sRE - pRE) * sb;
        const bRAY = pRAY + (sRAY - pRAY) * sb;
        const bRAZ = pRAZ + (sRAZ - pRAZ) * sb;
        const bLA = pLA + (sLA - pLA) * sb;
        const bLE = pLE + (sLE - pLE) * sb;
        const bLAY = pLAY + (sLAY - pLAY) * sb;
        const bLAZ = pLAZ + (sLAZ - pLAZ) * sb;

        tRA = bRA + (aRA - bRA) * ab;
        tRE = bRE + (aRE - bRE) * ab;
        tRAY = bRAY + (aRAY - bRAY) * ab;
        tRAZ = bRAZ + (aRAZ - bRAZ) * ab;
        tLA = bLA + (aLA - bLA) * ab;
        tLE = bLE + (aLE - bLE) * ab;
        tLAY = bLAY + (aLAY - bLAY) * ab;
        tLAZ = bLAZ + (aLAZ - bLAZ) * ab;

        // Bladed tactical torso cancels rightArm.y so rifle barrel points DEAD STRAIGHT downrange!
        bodyTwistYaw = -(0.38 * (1 - sb) + ab * (0.62 - 0.38));
        targetHeadZ += 0.08 * ab + 0.04 * adsCloseAmt;
        targetHeadX += 0.04 * ab + 0.04 * adsCloseAmt;
        targetBodyX = Math.max(targetBodyX, 0.06 + 0.08 * ab + 0.03 * adsCloseAmt);
        // Subtle staggered fighting stance feet ONLY when actively aiming while standing (never slides during idle)
        if (!moving && !isCrouch && ab > 0.25) {
          tLL = -0.09 * ab;
          tRL = 0.09 * ab;
          tLK = 0.12 * ab;
          tRK = 0.08 * ab;
        }
      } else if (isAim || isShoot) {
        const kick = this.shootRecoil * 0.14 + (isShoot ? 0.05 : 0);
        // Smooth 2-handed Weaver/isosceles pistol stance with zero split-second snap!
        bodyTwistYaw = isAim ? -0.34 : -0.18;
        tRA = -1.25 - clampedPitch * 0.84 - kick;
        tRE = -0.38 - kick * 0.32;
        tRAY = isAim ? 0.56 : 0.42;
        tRAZ = 0.0;
        tLA = -1.28 - clampedPitch * 0.66 - kick * 0.25;
        tLE = -0.26;
        tLAY = -0.34;
        tLAZ = 0.12;
      } else if (hasRanged) {
        if (isSprint) {
          const sb = organicWave(Math.sin(opts.stridePhase), 0.78) * 0.18;
          tRA = -0.62 + sb * 0.75;
          tRE = -0.92 - Math.abs(sb) * 0.35;
          tRAY = 0.44;
          tRAZ = -0.12;
          tLA = -0.82 - sb * 0.65;
          tLE = -0.82;
          tLAY = -0.48;
          tLAZ = 0.16;
        } else {
          tRA = -1.04 - clampedPitch * 0.38;
          tRE = -0.46;
          tRAY = 0.08;
          tRAZ = -0.04;
          tLA = -0.92 - clampedPitch * 0.32;
          tLE = -0.60;
          tLAY = -0.36;
          tLAZ = 0.14;
        }
      } else if (this.heldMelee.visible || this.heldBlock.visible) {
        if (!isSprint) {
          tRA = -0.62 - clampedPitch * 0.25;
          tRE = -0.42;
        } else {
          tRA = organicWave(Math.sin(opts.stridePhase), 0.78) * 0.48 - 0.32;
          tRE = -0.72;
        }
      }

      if (isReload) {
        // 3-stage reload (mag out, pouch reach, insert/rack); bullpups reach behind pistol grip!
        const rp = Math.max(0, Math.min(1, opts.reloadPhase ?? ((opts.timeSec * 0.75) % 1)));
        const stageOut = rp < 0.32 ? Math.sin((rp / 0.32) * (Math.PI * 0.5)) : rp < 0.68 ? 1 - (rp - 0.32) / 0.36 : 0;
        const stageRack = rp >= 0.72 ? Math.sin(((rp - 0.72) / 0.28) * Math.PI) : 0;
        const rearMagReach = isBullpup ? 0.32 : 0;
        bodyTwistYaw = Math.max(bodyTwistYaw, 0.24);
        tRA = -0.98 - stageOut * 0.16;
        tRE = -0.62 + stageOut * 0.10;
        tRAY = 0.22 + stageOut * 0.26;
        tRAZ = -0.24 - stageOut * 0.22;
        tLA = -0.76 + (stageOut * (0.44 + rearMagReach)) - stageRack * 0.36;
        tLE = -1.10 + stageOut * 0.34 - stageRack * 0.22;
        tLAY = -0.52 + stageOut * (0.20 + rearMagReach * 0.4);
        tLAZ = 0.18;
        targetBodyX = Math.max(targetBodyX, 0.14 + stageOut * 0.04);
        targetBodyZ += -stageOut * 0.05;
      } else if (isLoot) {
        const reach = Math.sin(opts.timeSec * 5.2) * 0.16;
        tRA = -0.92 + reach;
        tRE = -0.55 - Math.abs(reach) * 0.4;
        tLA = -0.82 - reach;
        tLE = -0.62 - Math.abs(reach) * 0.35;
        tLAY = -0.18;
      } else if (isInteract) {
        const reachP = Math.sin((opts.timeSec * 8.5) % Math.PI);
        tRA = -1.48 - reachP * 0.22;
        tRE = -0.18 - (1 - reachP) * 0.24;
        tRAY = 0.14 - reachP * 0.18;
        tRAZ = -0.06;
        tLA = hasRanged ? -0.88 : -0.35;
        tLE = hasRanged ? -0.68 : -0.48;
        targetBodyX = Math.max(targetBodyX, 0.08 + reachP * 0.06);
        targetBodyZ += reachP * 0.08;
      }

      if (opts.isBlocking && !hasRanged && !this.heldBow.visible) {
        // Boxing / melee guard stance: both forearms raised high framing head & upper chest
        const guardBob = Math.sin(opts.timeSec * 3.2) * 0.03;
        tRA = -1.62 + guardBob;
        tRE = -1.32;
        tRAY = 0.34;
        tRAZ = -0.28;
        tLA = -1.56 - guardBob;
        tLE = -1.36;
        tLAY = -0.34;
        tLAZ = 0.24;
        targetBodyX = Math.max(targetBodyX, 0.14);
        targetBodyZ += 0.06;
      }

      if (opts.anim === 'swing' && typeof opts.swingPhase === 'number') {
        const sw = Math.sin(opts.swingPhase);
        tRA = -1.45 + sw * 1.18;
        tRE = -0.32 + sw * 0.24;
        tRAZ = 0.18 + sw * 0.12;
        targetBodyZ += -sw * 0.07;
      }

      // Airborne jump / fall animation in 3rd person
      if (isJump) {
        const vyVal = opts.vy ?? 2.2;
        const launch = vyVal > 0.8 ? 1.0 : vyVal < -2.2 ? 0.38 : 0.68;
        targetBodyX = Math.max(targetBodyX, vyVal > 0 ? 0.16 : 0.04);
        tLL = -0.64 * launch;
        tLK = 0.96 * launch;
        tRL = vyVal > 0.8 ? 0.28 : -0.24 * launch;
        tRK = vyVal > 0.8 ? 0.32 : 0.62 * launch;
        if (!hasRanged && !isShove && !isEat && !isReload) {
          tLA = vyVal > 0 ? -0.82 : -0.58;
          tLE = -0.48;
          tLAZ = 0.26;
          tRA = vyVal > 0 ? -0.72 : -0.52;
          tRE = -0.48;
          tRAZ = -0.26;
        }
      }

      // Crisp 3rd-person landing knee-compression recovery
      if (isLanding) {
        const ls = Math.max(0.25, Math.min(1.0, opts.landStrength ?? 0.85));
        targetBodyY -= 0.22 * ls;
        targetBodyX = Math.max(targetBodyX, 0.20 * ls);
        tLL -= 0.42 * ls;
        tLK += 0.78 * ls;
        tRL -= 0.38 * ls;
        tRK += 0.72 * ls;
        if (!hasRanged && !isReload && !isAim) {
          tLAZ += 0.18 * ls;
          tRAZ -= 0.18 * ls;
        }
      }

      // L4D2-style shove / push forward with weapon or hands
      if (isShove) {
        const sp = Math.sin((opts.shovePhase ?? (0.5 + 0.5 * Math.sin(opts.timeSec * 14))) * Math.PI);
        const push = Math.max(0.45, sp);
        targetBodyX += push * 0.24;
        tRA = -1.52 - push * 0.34;
        tRE = -0.14;
        tRAY = 0.18;
        tLA = -1.42 - push * 0.32;
        tLE = -0.18;
        tLAY = -0.22;
      }

      // Eating / drinking animation (bring item to mouth with chewing bob)
      if (isEat) {
        const chew = Math.sin(opts.timeSec * 11.0) * 0.1;
        tRA = -1.85 + chew;
        tRE = -1.35 + chew * 0.5;
        tRAY = 0.34;
        tRAZ = -0.16;
        targetHeadX = targetHeadPitch + 0.14 + chew * 0.45;
      }

      // Subtle raise/lower-from-hip dip when switching items
      if (this.itemSwitchTimer > 0) {
        const swDip = Math.sin((this.itemSwitchTimer / 0.28) * Math.PI);
        tRA += swDip * 0.65;
        tRE += swDip * 0.35;
        tLA += swDip * 0.35;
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

    // Asymmetric wounded-leg limp (dips hip toward injured side, shortened drag stride)
    const wLeg = opts.woundedLeg ?? 'none';
    if (wLeg !== 'none' && vehicle === 'none' && !isSwim && !isProne) {
      const limpCycle = moving ? Math.sin(opts.stridePhase) : 0;
      const side = wLeg === 'left' ? 1 : -1;
      const limpDip = moving ? Math.max(0, limpCycle * side) : 0.45;
      targetBodyY -= limpDip * 0.095;
      targetBodyZ += side * (0.09 + limpDip * 0.11);
      targetBodyX += limpDip * 0.08;
      if (wLeg === 'left') {
        tLL = tLL * 0.35 - 0.12;
        tLK = Math.max(tLK, 0.32);
      } else {
        tRL = tRL * 0.35 - 0.12;
        tRK = Math.max(tRK, 0.32);
      }
    }

    // Wounded-arm pose: injured arm tucked tight; free arm clutches across torso onto wounded limb!
    const wArm = opts.woundedArm ?? 'none';
    if (wArm !== 'none' && vehicle === 'none' && !isSwim && !isProne) {
      const clutchBreath = Math.sin(opts.timeSec * 3.4) * 0.03;
      if (wArm === 'right') {
        tRA = -0.52 + clutchBreath;
        tRE = -1.18;
        tRAY = 0.46;
        tRAZ = -0.18;
        tLA = -0.94 - clutchBreath;
        tLE = -1.12;
        tLAY = -0.82;
        tLAZ = 0.24;
        targetBodyZ += -0.07;
        targetBodyX += 0.08;
      } else {
        tLA = -0.52 + clutchBreath;
        tLE = -1.18;
        tLAY = -0.46;
        tLAZ = 0.18;
        tRA = -0.94 - clutchBreath;
        tRE = -1.12;
        tRAY = 0.82;
        tRAZ = -0.24;
        targetBodyZ += 0.07;
        targetBodyX += 0.08;
      }
    }

    // Strong kinetic stumble impulse (torso lurch, head snap, flailing recovery arms)
    const stum = Math.max(0, Math.min(1, opts.stumbleTimer ?? 0));
    if (stum > 0.01 && vehicle === 'none' && !isSwim) {
      const wob = Math.sin(opts.timeSec * 22) * stum;
      targetBodyX -= stum * 0.34;
      targetBodyZ += wob * 0.22;
      targetHeadX += stum * 0.28;
      targetHeadY = Math.max(-1.02, Math.min(1.02, targetHeadY + wob * 0.24));
      targetBodyY -= stum * 0.08;
      tLL += stum * 0.28;
      tRL -= stum * 0.18;
      tLK += stum * 0.35;
      tRK += stum * 0.24;
      if (!isAim && !isShoot) {
        tLAZ += stum * 0.42;
        tRAZ -= stum * 0.42;
        tLA -= stum * 0.36;
        tRA -= stum * 0.22;
      }
    }

    // Subtle damped 3rd-person damage/hit twitch (spine flinch + head snap)
    const twitch = Math.max(opts.hitTwitch ?? 0, (opts.hitFlash ?? 0) > 0 ? Math.min(1, (opts.hitFlash ?? 0) * 3.2) : 0);
    if (twitch > 0.01) {
      const flinch = Math.sin(opts.timeSec * 46) * twitch;
      targetBodyZ += flinch * 0.11;
      targetBodyX -= twitch * 0.10;
      targetHeadX += twitch * 0.14;
      targetHeadY = Math.max(-1.02, Math.min(1.02, targetHeadY + flinch * 0.18));
    }

    if (this.shadowCircle && !isSwim) {
      this.shadowCircle.visible = !this.shadowOnlyMode && (opts.alive !== false);
    }
    // Smoothly damp torso blade twist (prevents pistol shot rotation snapping AND remote twist accumulation)
    const kTwist = 1 - Math.exp(-dt * 8.5);
    this.bodyTwistBlend += (bodyTwistYaw - this.bodyTwistBlend) * kTwist;
    const baseYaw = opts.baseBodyYaw !== undefined
      ? opts.baseBodyYaw
      : this.bodyGroup.rotation.y - this.bodyTwistBlend;
    const effBodyYaw = baseYaw + this.bodyTwistBlend;
    const targetBodyPosX = Math.sin(baseYaw) * targetBodyPosZ;
    const targetBodyPosWorldZ = Math.cos(baseYaw) * targetBodyPosZ;
    this.bodyGroup.position.x += (targetBodyPosX - this.bodyGroup.position.x) * smooth;
    this.bodyGroup.position.y += (targetBodyY - this.bodyGroup.position.y) * smooth;
    this.bodyGroup.position.z += (targetBodyPosWorldZ - this.bodyGroup.position.z) * smooth;
    this.bodyGroup.rotation.y = effBodyYaw;
    dampX(this.bodyGroup, targetBodyX, smoothSlow);
    dampZ(this.bodyGroup, targetBodyZ, smooth);
    // Independent head layer counter-rotates against bodyTwistBlend so eyes track straight down the barrel!
    dampX(this.headPivot, targetHeadX, smooth);
    dampY(this.headPivot, Math.max(-1.02, Math.min(1.02, targetHeadY - this.bodyTwistBlend * 0.92)), smooth);
    dampZ(this.headPivot, targetHeadZ, smooth);

    const armSmooth = snapPaddleArms ? 1 - Math.exp(-dt * 28) : smooth;
    dampX(this.leftArm, tLA, armSmooth);
    dampY(this.leftArm, tLAY, armSmooth);
    dampZ(this.leftArm, tLAZ, armSmooth);
    dampX(this.leftElbow, tLE, armSmooth);

    dampX(this.rightArm, tRA, armSmooth);
    dampY(this.rightArm, tRAY, armSmooth);
    dampZ(this.rightArm, tRAZ, armSmooth);
    dampX(this.rightElbow, tRE, armSmooth);

    // Exact analytical 2-bone arm IK: lock support (left) hand directly onto weapon foregrip/pistol grip
    const heldLowerIk = (this.lastHeldItemKey || '').toLowerCase();
    const isPistolIk =
      heldLowerIk.includes('pistol') ||
      heldLowerIk.includes('revolver') ||
      heldLowerIk.includes('9mm') ||
      heldLowerIk.includes('1911') ||
      heldLowerIk.includes('deagle') ||
      heldLowerIk.includes('22lr') ||
      heldLowerIk.includes('mac10') ||
      heldLowerIk.includes('uzi_micro');
    const canUseTwoHandIk =
      this.heldGun.visible &&
      !this.heldBow.visible &&
      !isReload &&
      !isLoot &&
      !isInteract &&
      !isShove &&
      !isEat &&
      !isSwim &&
      !isLadder &&
      !isSlide &&
      !isProne &&
      vehicle !== 'bike' &&
      vehicle !== 'moped' &&
      vehicle !== 'kayak' &&
      (!isPistolIk || isAim || isShoot);
    const targetIkBlend = canUseTwoHandIk ? 1 : 0;
    const kIk = 1 - Math.exp(-dt * (targetIkBlend > this.twoHandIkBlend ? 16 : 12));
    this.twoHandIkBlend += (targetIkBlend - this.twoHandIkBlend) * kIk;
    if (this.twoHandIkBlend > 0.01 && this.heldGun.visible) {
      applyTwoHandGunIk({
        rightArm: this.rightArm,
        rightElbow: this.rightElbow,
        weaponObj: this.heldGun,
        leftArm: this.leftArm,
        leftElbow: this.leftElbow,
        weaponCode: this.lastHeldItemKey,
        rigKind: 'player',
        blend: this.twoHandIkBlend,
      });
    } else {
      resetHumanoidShoulders(this.leftArm, this.rightArm);
    }

    const legYawCounter = targetBodyYawBias - this.bodyTwistBlend * 0.55;
    dampX(this.leftLeg, tLL);
    dampY(this.leftLeg, legYawCounter, smoothSlow);
    dampZ(this.leftLeg, tLLZ);
    dampX(this.leftKnee, tLK);
    dampX(this.rightLeg, tRL);
    dampY(this.rightLeg, legYawCounter, smoothSlow);
    dampZ(this.rightLeg, tRLZ);
    dampX(this.rightKnee, tRK);
  }

  dispose(): void {
    this.muzzleFlash.dispose();
    this.clearDynamicGear();
    if (this.dynamicFoodGroup) {
      while (this.dynamicFoodGroup.children.length > 0) {
        const ch = this.dynamicFoodGroup.children[0];
        if (ch instanceof THREE.Mesh) {
          ch.geometry.dispose();
          (ch.material as THREE.Material).dispose();
        }
        this.dynamicFoodGroup.remove(ch);
      }
      this.dynamicFoodGroup.parent?.remove(this.dynamicFoodGroup);
      this.dynamicFoodGroup = null;
    }
    for (const g of this.staticGeos) g.dispose();
    for (const m of this.staticMats) m.dispose();
    for (const t of this.staticTexs) t.dispose();
    if (this.teamArmbandTex) {
      this.teamArmbandTex.dispose();
      this.teamArmbandTex = null;
    }
    this.staticGeos.length = 0;
    this.staticMats.length = 0;
    this.staticTexs.length = 0;
    if (this.goreStumpAssets) {
      this.goreStumpAssets.dispose();
      this.goreStumpAssets = null;
    }
    this.root.parent?.remove(this.root);
  }
}
