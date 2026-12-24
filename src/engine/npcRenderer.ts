/**
 * High-Detail Pixel-Textured Articulated Renderer for Friendly Frontier Townsfolk NPCs
 *
 * Matches Zombie Renderer voxel-parity (32 px/m world-scaled UVs) with multi-layered frontier
 * attire (flannel/work coats, sheriff star, clinic lab coat, leather belts, boots, hands, hats,
 * weathered 16x16 pixel faces, and subtle ground contact shadows).
 */

import * as THREE from 'three';
import { applyTwoHandGunIk, resetHumanoidShoulders } from './applyTwoHandGunIk';
import { FrontierNpc, FrontierQuest } from '../sim/npcs';
import { applyHeadAtlasUVs, packHeadAtlasTexture } from './infectedRenderer';
import { BillboardMuzzleFlash } from './muzzleFlashPool';
import { instantiateSharedHeldModel } from './sharedHeldModels';
import { buildHairStyleGroup, HUMANOID_SPEC, makeDetailedFaceTexture, makeWornClothTexture, resolveNpcFactionOutfit } from './humanoidSpec';
import { computeDirectionalGait } from './directionalGait';
import { computeNpcHeightScale, type FacePreset, type HairStyleId, pickNpcAppearanceFromSeed } from '../sim/appearance';
import {
  HUMANOID_DIMS_STANDARD,
  HumanoidRagdollState,
  RigHitResult,
  SolidVoxelFn,
  applyHumanoidRagdollImpulse,
  applyHumanoidVerletToRig,
  createGoreStumpCap,
  createHumanoidRagdoll,
  createSharedGoreStumpAssets,
  isDescendantOf,
  raycastRigHierarchy,
  resetHumanoidLimbTransforms,
  sampleBodySlope,
  snapShadowPlaneToGround,
  stepHumanoidRagdoll,
} from './ragdollHelper';
import { computeSwimmingPose, createSwimmingPoseOutput } from '../sim/swimmingPose';
import { createContactShadowMaterial, getSharedContactShadowGeo } from './contactShadow';

interface NpcVisualNode {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headPivot: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  weaponMount: THREE.Group;
  weaponGroups: Record<'lever' | 'shotgun' | 'smg' | 'rifle' | 'pistol' | 'bat' | 'machete' | 'pipe' | 'axe', THREE.Group>;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  neckStump: THREE.Group;
  lArmStump: THREE.Group;
  rArmStump: THREE.Group;
  lLegStump: THREE.Group;
  rLegStump: THREE.Group;
  muzzleFlash: BillboardMuzzleFlash;
  questPip: THREE.Mesh;
  shadow: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
  lastFlash: boolean;
  lastMuzzleActive: boolean;
  lastWeaponKey: keyof NpcVisualNode['weaponGroups'] | '';
  ownedTextures: THREE.CanvasTexture[];
  ownedMaterials: THREE.Material[];
  ragdoll?: HumanoidRagdollState;
  prevX?: number;
  prevZ?: number;
  velX?: number;
  velZ?: number;
  heightScale: number;
  aimBlend?: number;
  sprintCarryBlend?: number;
}

const WEAPON_GROUP_KEYS: ReadonlyArray<keyof NpcVisualNode['weaponGroups']> = [
  'lever',
  'shotgun',
  'smg',
  'rifle',
  'pistol',
  'bat',
  'machete',
  'pipe',
  'axe',
];

function createSeededRng(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return ((s >>> 0) % 1000) / 1000;
  };
}

function makeWorldBox(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material | THREE.Material[],
  castShadow = false,
  geoCache?: Map<string, THREE.BufferGeometry>,
): THREE.Mesh {
  const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
  let geo = geoCache?.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    // Exact 32 px/m (16px per 0.5m half-voxel) world-scaled UVs so pixel size matches terrain blocks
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
    geoCache?.set(key, geo);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

function makeSolidSkinTileTex(hex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = `#${hex.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, 16, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function makeTexturedSkinTileTex(preset: FacePreset, seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const rnd = createSeededRng(seed);
  const sr = (preset.skinHex >> 16) & 255;
  const sg = (preset.skinHex >> 8) & 255;
  const sb = preset.skinHex & 255;
  const shr = (preset.skinShadowHex >> 16) & 255;
  const shg = (preset.skinShadowHex >> 8) & 255;
  const shb = preset.skinShadowHex & 255;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = Math.round((rnd() - 0.5) * 7);
      const edge = x === 0 || x === 15 || y === 15 ? 0.14 : 0;
      const r = Math.round(sr * (1 - edge) + shr * edge + n);
      const g = Math.round(sg * (1 - edge) + shg * edge + n);
      const b = Math.round(sb * (1 - edge) + shb * edge + n);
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

function makeHairBackTex(
  seed: number,
  hairHex: number,
  preset: FacePreset,
  hairStyleId: HairStyleId,
  hasHat: boolean,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const rnd = createSeededRng(seed);
  const hr = (hairHex >> 16) & 255;
  const hg = (hairHex >> 8) & 255;
  const hb = hairHex & 255;
  const sr = (preset.skinHex >> 16) & 255;
  const sg = (preset.skinHex >> 8) & 255;
  const sb = preset.skinHex & 255;
  const shr = (preset.skinShadowHex >> 16) & 255;
  const shg = (preset.skinShadowHex >> 8) & 255;
  const shb = preset.skinShadowHex & 255;

  const isLong = hairStyleId === 'shaggy' || hairStyleId === 'wild_long' || hairStyleId === 'bob_cut';
  const napeStartY = hairStyleId === 'bald' && !hasHat ? 0 : isLong ? 15 : hairStyleId === 'buzz' ? 10 : 12;

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const grain = Math.round((rnd() - 0.5) * 14);
      const taperedHair =
        hairStyleId === 'bald' && !hasHat
          ? false
          : y < napeStartY || (y === napeStartY && x >= 2 && x <= 13 && !isLong);
      let r: number;
      let g: number;
      let b: number;
      if (taperedHair) {
        const strand = x % 3 === 0 ? -7 : x % 4 === 1 ? 5 : 0;
        const buzzMix = hairStyleId === 'buzz' && !hasHat ? 0.55 : 1.0;
        r = Math.round((hr + strand) * buzzMix + sr * (1 - buzzMix) + grain * 0.7);
        g = Math.round((hg + strand) * buzzMix + sg * (1 - buzzMix) + grain * 0.7);
        b = Math.round((hb + strand) * buzzMix + sb * (1 - buzzMix) + grain * 0.7);
      } else {
        // Exact matching nape/neck skin color with subtle jawline underside shadow
        const jawShade = y >= 14 ? 0.24 : y === napeStartY ? 0.16 : 0;
        r = Math.round(sr * (1 - jawShade) + shr * jawShade + grain * 0.5);
        g = Math.round(sg * (1 - jawShade) + shg * jawShade + grain * 0.5);
        b = Math.round(sb * (1 - jawShade) + shb * jawShade + grain * 0.5);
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

function makeHairSideTex(
  seed: number,
  hairHex: number,
  preset: FacePreset,
  hairStyleId: HairStyleId,
  hasHat: boolean,
  isLeftSide: boolean,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const rnd = createSeededRng(seed);
  const hr = (hairHex >> 16) & 255;
  const hg = (hairHex >> 8) & 255;
  const hb = hairHex & 255;
  const sr = (preset.skinHex >> 16) & 255;
  const sg = (preset.skinHex >> 8) & 255;
  const sb = preset.skinHex & 255;
  const shr = (preset.skinShadowHex >> 16) & 255;
  const shg = (preset.skinShadowHex >> 8) & 255;
  const shb = preset.skinShadowHex & 255;

  const isLong = hairStyleId === 'shaggy' || hairStyleId === 'wild_long' || hairStyleId === 'bob_cut';
  const showHair = hairStyleId !== 'bald' || hasHat;

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      // Orient `fx`: 0 = back of head, 15 = front edge next to face
      const fx = isLeftSide ? 15 - x : x;
      const grain = Math.round((rnd() - 0.5) * 9);
      let isHair = false;
      if (showHair) {
        if (isLong) {
          isHair = y <= 13 && (fx <= 11 || y <= 3 || fx >= 14);
        } else if (hairStyleId === 'buzz' && !hasHat) {
          isHair = y <= 5 || (fx <= 4 && y <= 10);
        } else {
          // Realistic short/medium side cut: hair over crown & back, sideburn, skin temple/cheek/jaw!
          const isCrown = y <= 2;
          const isBackHalf = fx <= 4 && y <= 11;
          const isTemple = fx <= 7 && y <= 5;
          const isSideburn = fx >= 10 && fx <= 11 && y >= 3 && y <= 7;
          const isHighHatBand = hasHat && y <= 3;
          isHair = isCrown || isBackHalf || isTemple || isSideburn || isHighHatBand;
        }
      }

      if (isHair) {
        const strand = y % 3 === 0 ? -6 : x % 2 === 0 ? 4 : 0;
        const buzzMix = hairStyleId === 'buzz' && !hasHat ? 0.55 : 1.0;
        const r = Math.round((hr + strand) * buzzMix + sr * (1 - buzzMix) + grain);
        const g = Math.round((hg + strand) * buzzMix + sg * (1 - buzzMix) + grain);
        const b = Math.round((hb + strand) * buzzMix + sb * (1 - buzzMix) + grain);
        ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
      } else {
        // Subtle matching-tone ear detail centered around fx=7..9, y=7..10
        const isEarRim = !isLong && fx >= 6 && fx <= 9 && y >= 7 && y <= 10;
        const isEarInner = !isLong && fx === 7 && (y === 8 || y === 9);
        const isJawShade = y >= 14;
        const shade = isEarInner ? 0.42 : isJawShade ? 0.26 : isEarRim ? 0.14 : 0;
        const r = Math.round(sr * (1 - shade) + shr * shade + grain * 0.5);
        const g = Math.round(sg * (1 - shade) + shg * shade + grain * 0.5);
        const b = Math.round(sb * (1 - shade) + shb * shade + grain * 0.5);
        ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
      }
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

function makeDetailedClothTex(
  hex: number,
  seed: number,
  style: 'flannel' | 'denim' | 'leather' | 'clinic' | 'canvas',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const rnd = createSeededRng(seed);
  const br = (hex >> 16) & 255;
  const bg = (hex >> 8) & 255;
  const bb = hex & 255;

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = Math.round((rnd() - 0.5) * 20);
      let dr = n;
      let dg = n;
      let db = n;
      if (style === 'flannel') {
        const stripeX = x % 4 === 0 ? -24 : x % 4 === 2 ? -10 : 6;
        const stripeY = y % 4 === 0 ? -22 : y % 4 === 2 ? -8 : 4;
        dr += Math.round((stripeX + stripeY) * 0.65);
        dg += Math.round((stripeX + stripeY) * 0.55);
        db += Math.round((stripeX + stripeY) * 0.5);
      } else if (style === 'denim') {
        const twill = ((x + y) % 3 === 0 ? 10 : -8) + (y % 8 === 0 ? -12 : 0);
        dr += twill;
        dg += twill;
        db += twill + 4;
      } else if (style === 'leather') {
        const crease = y % 5 === 0 ? -14 : 4;
        dr += crease;
        dg += crease;
        db += crease - 2;
      } else if (style === 'clinic') {
        const seam = x === 7 || x === 8 ? -18 : (y & 1) === 0 ? 4 : -4;
        dr += seam;
        dg += seam;
        db += seam;
      } else {
        const weave = ((x ^ y) & 1) === 0 ? 7 : -7;
        dr += weave;
        dg += weave;
        db += weave;
      }
      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, br + dr))},${Math.max(0, Math.min(255, bg + dg))},${Math.max(0, Math.min(255, bb + db))})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  return tex;
}

export class NpcSceneRenderer {
  private readonly parentGroup = new THREE.Group();
  getGroup(): THREE.Group { return this.parentGroup; }
  private readonly nodes = new Map<string, NpcVisualNode>();
  private readonly activeIds = new Set<string>();
  private readonly pendingQuestIds = new Set<string>();
  private readonly boxGeoCache = new Map<string, THREE.BufferGeometry>();
  private readonly clothTexCache = new Map<string, THREE.CanvasTexture>();
  private readonly variantCache = new Map<string, {
    textures: THREE.CanvasTexture[];
    shirtMat: THREE.MeshStandardMaterial;
    vestMat: THREE.MeshStandardMaterial;
    pantsMat: THREE.MeshStandardMaterial;
    headMat: THREE.MeshStandardMaterial;
    skinMat: THREE.MeshStandardMaterial;
    hairMat: THREE.MeshStandardMaterial;
    hatMat: THREE.MeshStandardMaterial | null;
  }>();
  private readonly headGeo = applyHeadAtlasUVs(new THREE.BoxGeometry(HUMANOID_SPEC.head.w, HUMANOID_SPEC.head.h, HUMANOID_SPEC.head.d));
  private readonly stumpAssets = createSharedGoreStumpAssets();
  private readonly skinTileTex = makeSolidSkinTileTex(0xd2a884);
  private readonly shadowMat = createContactShadowMaterial(0.46);
  private readonly swimPoseScratch = createSwimmingPoseOutput();
  private readonly flashMat = new THREE.MeshBasicMaterial({ color: 0xffd57e });
  private readonly pipMat = new THREE.MeshBasicMaterial({ color: 0xe6be5a });
  private readonly skinMat = new THREE.MeshStandardMaterial({ color: 0xd2a884, roughness: 0.84 });
  private readonly bootMat: THREE.MeshStandardMaterial;
  private readonly beltMat: THREE.MeshStandardMaterial;
  private readonly gunMetalMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly badgeSheriffMat = new THREE.MeshStandardMaterial({ color: 0xd8b454, roughness: 0.35, metalness: 0.72 });
  private readonly badgeMedicMat = new THREE.MeshStandardMaterial({ color: 0xc4362e, roughness: 0.35, metalness: 0.1 });

  constructor(scene: THREE.Scene) {
    scene.add(this.parentGroup);
    this.bootMat = new THREE.MeshStandardMaterial({ map: this.getClothTex(0x3a281c, 51, 'leather'), roughness: 0.86 });
    this.beltMat = new THREE.MeshStandardMaterial({ map: this.getClothTex(0x2e2016, 67, 'leather'), roughness: 0.78 });
    this.gunMetalMat = new THREE.MeshStandardMaterial({ map: this.getClothTex(0x30363c, 103, 'canvas'), roughness: 0.44, metalness: 0.65 });
    this.woodMat = new THREE.MeshStandardMaterial({ map: this.getClothTex(0x6e4729, 117, 'leather'), roughness: 0.8 });
  }

  private getClothTex(hex: number, seed: number, style: 'flannel' | 'denim' | 'leather' | 'clinic' | 'canvas'): THREE.CanvasTexture {
    const key = `${hex}:${style}`;
    let t = this.clothTexCache.get(key);
    if (!t) {
      t = makeDetailedClothTex(hex, seed, style);
      this.clothTexCache.set(key, t);
    }
    return t;
  }

  private disposeNode(node: NpcVisualNode): void {
    this.parentGroup.remove(node.root);
    node.muzzleFlash.dispose();
    for (const t of node.ownedTextures) t.dispose();
    for (const m of node.ownedMaterials) m.dispose();
    node.ownedTextures.length = 0;
    node.ownedMaterials.length = 0;
  }

  private buildNode(npc: FrontierNpc): NpcVisualNode {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    bodyGroup.rotation.order = 'YXZ';
    root.add(bodyGroup);
    const ownedTextures: THREE.CanvasTexture[] = [];
    const ownedMaterials: THREE.Material[] = [];
    const trackMat = <T extends THREE.Material>(m: T): T => {
      ownedMaterials.push(m);
      return m;
    };
    const geoCache = this.boxGeoCache;

    const idSeed = npc.id.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 17);
    const roleLower = npc.role.toLowerCase();
    const isSheriff = roleLower.includes('sheriff') || roleLower.includes('marshal') || roleLower.includes('guard');
    const isMedic = roleLower.includes('doc') || roleLower.includes('medic') || roleLower.includes('clinic') || roleLower.includes('nurse');
    const isBlacksmith = roleLower.includes('blacksmith') || roleLower.includes('smith');
    const isCook = roleLower.includes('cook');
    const isRadio = roleLower.includes('radio');
    const isFemale = ['carol', 'clara', 'mae', 'marge', 'tessa', 'vera', 'elena', 'maya', 'hana', 'amara', 'sarah', 'nora', 'ruth', 'jun'].some((fn) => npc.name.toLowerCase().includes(fn));
    const npcApp = pickNpcAppearanceFromSeed(idSeed, isFemale);
    const hairHex = npcApp.hairColorHex;
    const hasBeard = !isFemale && Boolean(npcApp.preset.hasBeard);

    const heightScale = computeNpcHeightScale(idSeed, isFemale);
    const widthScale = Number((0.96 + (heightScale - 0.90) * 0.28).toFixed(3));
    bodyGroup.scale.set(widthScale, heightScale, widthScale);

    const factionPalette = resolveNpcFactionOutfit((npc as { factionId?: string }).factionId, npc.role, idSeed);
    const useFactionColors = isSheriff || (npc as { factionId?: string }).factionId !== undefined || roleLower.includes('scrap') || roleLower.includes('milit') || roleLower.includes('rail') || roleLower.includes('marsh') || roleLower.includes('cinder');
    const effectiveShirtHex = useFactionColors ? factionPalette.shirtHex : npc.shirtHex;
    const effectivePantsHex = useFactionColors ? factionPalette.pantsHex : npc.pantsHex;
    const effectiveVestHex = isMedic ? 0xd9d6ce : isCook ? 0xdfd8cb : useFactionColors ? factionPalette.vestHex : isBlacksmith ? 0x2b201a : isRadio ? 0x3a4954 : factionPalette.vestHex;
    const effectiveHatHex = npc.hatHex ?? (useFactionColors ? factionPalette.hatHex : undefined);
    const clothPat = isMedic || isCook ? 'canvas' : factionPalette.pattern;
    const hasGoggles = factionPalette.id === 'scrappers' || isBlacksmith;
    const hasHat = Boolean(npc.hatHex && effectiveHatHex);
    const hatStyle: 'cap' | 'beanie' | 'ranger' =
      isSheriff
        ? 'ranger'
        : Math.abs(idSeed) % 2 === 0
          ? 'cap'
          : 'beanie';
    const variantKey = `${factionPalette.id}:${effectiveShirtHex}:${effectiveVestHex}:${effectivePantsHex}:${npcApp.preset.id}:${npcApp.hairStyleId}:${hairHex}:${hasBeard ? 1 : 0}:${hasGoggles ? 1 : 0}:${hasHat ? `${hatStyle}:${effectiveHatHex}` : 'nohat'}`;
    let variant = this.variantCache.get(variantKey);
    if (!variant) {
      const shirtTex = makeWornClothTexture(effectiveShirtHex, factionPalette.accentHex, idSeed + 11, clothPat);
      const vestTex = makeWornClothTexture(effectiveVestHex, factionPalette.accentHex, idSeed + 23, isMedic || isCook ? 'canvas' : 'tactical');
      const pantsTex = makeWornClothTexture(effectivePantsHex, 0x26282a, idSeed + 37, 'denim');
      const skinTileTex = makeTexturedSkinTileTex(npcApp.preset, idSeed + 59);
      const faceTex = makeDetailedFaceTexture(idSeed + 79, hairHex, {
        preset: npcApp.preset,
        hairStyleId: npcApp.hairStyleId,
        hasBeard,
        hasScar: false,
        hasGoggles,
        hideHairline: hasHat,
      });
      const hairBackTex = makeHairBackTex(idSeed + 91, hairHex, npcApp.preset, npcApp.hairStyleId, hasHat);
      const hairSideRTex = makeHairSideTex(idSeed + 97, hairHex, npcApp.preset, npcApp.hairStyleId, hasHat, false);
      const hairSideLTex = makeHairSideTex(idSeed + 101, hairHex, npcApp.preset, npcApp.hairStyleId, hasHat, true);
      const topTex = npcApp.hairStyleId === 'bald' && !hasHat ? skinTileTex : hairBackTex;
      const headAtlas = packHeadAtlasTexture([hairSideRTex, hairSideLTex, topTex, skinTileTex, faceTex, hairBackTex]);
      const hatMat = hasHat && effectiveHatHex
        ? new THREE.MeshStandardMaterial({
            map: makeWornClothTexture(
              effectiveHatHex,
              factionPalette.accentHex,
              idSeed + 131,
              hatStyle === 'beanie' ? 'canvas' : hatStyle === 'ranger' ? 'leather' : 'denim',
            ),
            roughness: hatStyle === 'beanie' ? 0.94 : 0.84,
          })
        : null;
      variant = {
        textures: [skinTileTex, faceTex, hairBackTex, hairSideRTex, hairSideLTex, headAtlas],
        shirtMat: new THREE.MeshStandardMaterial({ map: shirtTex, roughness: 0.88 }),
        vestMat: new THREE.MeshStandardMaterial({ map: vestTex, roughness: 0.82 }),
        pantsMat: new THREE.MeshStandardMaterial({ map: pantsTex, roughness: 0.9 }),
        headMat: new THREE.MeshStandardMaterial({ map: headAtlas, roughness: 0.84 }),
        // Use the exact same textured skin tile map so neck, hands & bare head match face skin seamlessly!
        skinMat: new THREE.MeshStandardMaterial({ map: skinTileTex, color: 0xffffff, roughness: 0.84 }),
        hairMat: new THREE.MeshStandardMaterial({ map: hairBackTex, roughness: 0.9 }),
        hatMat,
      };
      this.variantCache.set(variantKey, variant);
    }

    const shirtMat = variant.shirtMat;
    const vestMat = variant.vestMat;
    const pantsMat = variant.pantsMat;
    const headMat = variant.headMat;
    const bootMat = this.bootMat;
    const beltMat = this.beltMat;
    const skinMat = variant.skinMat;
    const badgeMat = isMedic ? this.badgeMedicMat : this.badgeSheriffMat;
    const gunMetalMat = this.gunMetalMat;
    const woodMat = this.woodMat;

    // Layered frontier torso: base flannel/shirt + jacket/vest lapels + leather belt + buckle/holster + badge!
    const torso = makeWorldBox(HUMANOID_SPEC.torso.w, HUMANOID_SPEC.torso.h, HUMANOID_SPEC.torso.d, shirtMat, true, geoCache);
    torso.position.set(0, HUMANOID_SPEC.torso.y, 0);
    bodyGroup.add(torso);

    const vestLeft = makeWorldBox(0.15, 0.48, 0.26, vestMat, false, geoCache);
    vestLeft.position.set(-0.145, 1.08, 0);
    const vestRight = makeWorldBox(0.15, 0.48, 0.26, vestMat, false, geoCache);
    vestRight.position.set(0.145, 1.08, 0);
    const vestBack = makeWorldBox(0.43, 0.48, 0.08, vestMat, false, geoCache);
    vestBack.position.set(0, 1.08, -0.095);
    bodyGroup.add(vestLeft, vestRight, vestBack);

    const belt = makeWorldBox(0.44, 0.075, 0.265, beltMat, false, geoCache);
    belt.position.set(0, 0.82, 0);
    const buckle = makeWorldBox(0.08, 0.065, 0.03, badgeMat, false, geoCache);
    buckle.position.set(0, 0.82, 0.13);
    bodyGroup.add(belt, buckle);

    if (isSheriff || isMedic) {
      const emblem = makeWorldBox(0.06, 0.06, 0.025, badgeMat, false, geoCache);
      emblem.position.set(0.13, 1.22, 0.132);
      bodyGroup.add(emblem);
    }

    // Distinct rugged trail gear for wandering neutral Survivors (backpack + rolled bedroll + chest strap/pouch!)
    if (npc.isWanderer) {
      const packColor = npc.backpackHex ?? 0x564833;
      const packMat = trackMat(new THREE.MeshStandardMaterial({ color: packColor, roughness: 0.92, metalness: 0.04 }));
      const bedrollMat = trackMat(new THREE.MeshStandardMaterial({ color: (npc.gearVariant ?? 0) % 2 === 0 ? 0x455844 : 0x736348, roughness: 0.95 }));
      const pack = makeWorldBox(0.32, 0.42, 0.18, packMat, true, geoCache);
      pack.position.set(0, 1.07, -0.21);
      const bedroll = makeWorldBox(0.36, 0.11, 0.11, bedrollMat, false, geoCache);
      bedroll.position.set(0, 1.32, -0.21);
      const strapL = makeWorldBox(0.055, 0.44, 0.04, beltMat, false, geoCache);
      strapL.position.set(-0.12, 1.09, 0.135);
      const strapR = makeWorldBox(0.055, 0.44, 0.04, beltMat, false, geoCache);
      strapR.position.set(0.12, 1.09, 0.135);
      const sidePouch = makeWorldBox(0.09, 0.14, 0.12, beltMat, false, geoCache);
      sidePouch.position.set(0.20, 1.02, -0.21);
      bodyGroup.add(pack, bedroll, strapL, strapR, sidePouch);
      if (npc.isTrader) {
        // Larger trader caravan pack with lantern tin & top supply crate
        const cargoMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8d6c44, roughness: 0.9 }));
        const pouchL = makeWorldBox(0.11, 0.19, 0.15, beltMat, false, geoCache);
        pouchL.position.set(-0.21, 1.04, -0.21);
        const topCrate = makeWorldBox(0.30, 0.16, 0.22, cargoMat, false, geoCache);
        topCrate.position.set(0, 1.44, -0.21);
        bodyGroup.add(pouchL, topCrate);
      }
    }

    // Neck + separate Head Pivot (single draw call via packed 48x32 head atlas!)
    const neck = makeWorldBox(0.12, 0.08, 0.12, skinMat, false, geoCache);
    neck.position.set(0, 1.36, 0);
    bodyGroup.add(neck);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, HUMANOID_SPEC.head.pivotY, 0);
    bodyGroup.add(headPivot);

    const head = new THREE.Mesh(this.headGeo, headMat);
    head.position.set(0, 0.13, 0);
    head.castShadow = true;
    head.receiveShadow = true;
    headPivot.add(head);

    if (npc.hatHex && variant.hatMat) {
      const hatMat = variant.hatMat;
      if (hatStyle === 'cap') {
        // Realistic low-profile field/trucker cap with forward visor
        const crown = makeWorldBox(0.264, 0.088, 0.268, hatMat, true, geoCache);
        crown.position.set(0, 0.262, -0.002);
        const topPanel = makeWorldBox(0.236, 0.026, 0.242, hatMat, false, geoCache);
        topPanel.position.set(0, 0.312, -0.004);
        const visor = makeWorldBox(0.228, 0.020, 0.145, hatMat, false, geoCache);
        visor.position.set(0, 0.224, 0.168);
        visor.rotation.x = 0.12;
        const band = makeWorldBox(0.268, 0.018, 0.272, beltMat, false, geoCache);
        band.position.set(0, 0.226, -0.002);
        const button = makeWorldBox(0.032, 0.016, 0.032, beltMat, false, geoCache);
        button.position.set(0, 0.328, -0.004);
        headPivot.add(crown, topPanel, visor, band, button);
      } else if (hatStyle === 'beanie') {
        // Snug cuffed frontier knit watch cap
        const cuff = makeWorldBox(0.274, 0.056, 0.274, hatMat, false, geoCache);
        cuff.position.set(0, 0.238, 0);
        const dome = makeWorldBox(0.258, 0.068, 0.258, hatMat, true, geoCache);
        dome.position.set(0, 0.292, -0.004);
        const peak = makeWorldBox(0.214, 0.028, 0.214, hatMat, false, geoCache);
        peak.position.set(0, 0.334, -0.008);
        headPivot.add(cuff, dome, peak);
      } else {
        // Modest low-profile sheriff/ranger hat (no giant flat square plank!)
        const brimMain = makeWorldBox(0.352, 0.022, 0.360, hatMat, true, geoCache);
        brimMain.position.set(0, 0.234, 0.006);
        const brimSideL = makeWorldBox(0.034, 0.022, 0.260, hatMat, false, geoCache);
        brimSideL.position.set(-0.172, 0.244, 0.004);
        brimSideL.rotation.z = 0.26;
        const brimSideR = makeWorldBox(0.034, 0.022, 0.260, hatMat, false, geoCache);
        brimSideR.position.set(0.172, 0.244, 0.004);
        brimSideR.rotation.z = -0.26;
        const crown = makeWorldBox(0.244, 0.092, 0.252, hatMat, true, geoCache);
        crown.position.set(0, 0.286, -0.002);
        const crownTop = makeWorldBox(0.198, 0.024, 0.218, hatMat, false, geoCache);
        crownTop.position.set(0, 0.338, -0.004);
        const band = makeWorldBox(0.254, 0.024, 0.262, beltMat, false, geoCache);
        band.position.set(0, 0.254, -0.002);
        headPivot.add(brimMain, brimSideL, brimSideR, crown, crownTop, band);
      }
    } else if (npcApp.hairStyleId !== 'bald') {
      const hairGrp = buildHairStyleGroup(npcApp.hairStyleId, variant.hairMat, (w, h, d, mat) =>
        makeWorldBox(w, h, d, mat, false, geoCache),
      );
      headPivot.add(hairGrp);
    }

    // Articulated arms with true anatomical coordinates (facing +Z: +X = left, -X = right)
    const leftArm = new THREE.Group();
    leftArm.rotation.order = 'YXZ';
    leftArm.position.set(HUMANOID_SPEC.shoulder.x, HUMANOID_SPEC.shoulder.y, HUMANOID_SPEC.shoulder.z);
    const lUpperSleeve = makeWorldBox(HUMANOID_SPEC.upperArm.w, HUMANOID_SPEC.upperArm.h, HUMANOID_SPEC.upperArm.d, shirtMat, false, geoCache);
    lUpperSleeve.position.set(0, HUMANOID_SPEC.upperArm.centerOffsetY, 0);
    const lElbowCap = makeWorldBox(HUMANOID_SPEC.elbow.capW, HUMANOID_SPEC.elbow.capH, HUMANOID_SPEC.elbow.capD, shirtMat, false, geoCache);
    lElbowCap.position.set(0, HUMANOID_SPEC.elbow.y, 0);
    const leftElbow = new THREE.Group();
    leftElbow.rotation.order = 'YXZ';
    leftElbow.position.set(0, HUMANOID_SPEC.elbow.y, 0);
    const lForearm = makeWorldBox(HUMANOID_SPEC.forearm.w, HUMANOID_SPEC.forearm.h, HUMANOID_SPEC.forearm.d, shirtMat, false, geoCache);
    lForearm.position.set(0, HUMANOID_SPEC.forearm.centerOffsetY, 0);
    const lHand = makeWorldBox(HUMANOID_SPEC.hand.w, HUMANOID_SPEC.hand.h, HUMANOID_SPEC.hand.d, skinMat, false, geoCache);
    lHand.position.set(0, HUMANOID_SPEC.hand.offsetY, 0);
    leftElbow.add(lForearm, lHand);
    leftArm.add(lUpperSleeve, lElbowCap, leftElbow);
    bodyGroup.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.rotation.order = 'YXZ';
    rightArm.position.set(-HUMANOID_SPEC.shoulder.x, HUMANOID_SPEC.shoulder.y, HUMANOID_SPEC.shoulder.z);
    const rUpperSleeve = makeWorldBox(HUMANOID_SPEC.upperArm.w, HUMANOID_SPEC.upperArm.h, HUMANOID_SPEC.upperArm.d, shirtMat, false, geoCache);
    rUpperSleeve.position.set(0, HUMANOID_SPEC.upperArm.centerOffsetY, 0);
    const rElbowCap = makeWorldBox(HUMANOID_SPEC.elbow.capW, HUMANOID_SPEC.elbow.capH, HUMANOID_SPEC.elbow.capD, shirtMat, false, geoCache);
    rElbowCap.position.set(0, HUMANOID_SPEC.elbow.y, 0);
    const rightElbow = new THREE.Group();
    rightElbow.rotation.order = 'YXZ';
    rightElbow.position.set(0, HUMANOID_SPEC.elbow.y, 0);
    const rForearm = makeWorldBox(HUMANOID_SPEC.forearm.w, HUMANOID_SPEC.forearm.h, HUMANOID_SPEC.forearm.d, shirtMat, false, geoCache);
    rForearm.position.set(0, HUMANOID_SPEC.forearm.centerOffsetY, 0);
    const rHand = makeWorldBox(HUMANOID_SPEC.hand.w, HUMANOID_SPEC.hand.h, HUMANOID_SPEC.hand.d, skinMat, false, geoCache);
    rHand.position.set(0, HUMANOID_SPEC.hand.offsetY, 0);
    rightElbow.add(rForearm, rHand);
    rightArm.add(rUpperSleeve, rElbowCap, rightElbow);

    // Aligned Weapon Mount at anatomical right palm (rotated accurately downrange during aim!)
    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.02, -0.22, 0.02);
    weaponMount.userData.ignoreRaycast = true;
    rightElbow.add(weaponMount);

    const mkUnified = (key: keyof NpcVisualNode['weaponGroups']) => {
      const shared = instantiateSharedHeldModel(key);
      if (shared) {
        shared.visible = false;
        return shared;
      }
      const g = new THREE.Group();
      g.visible = false;
      return g;
    };

    const leverGroup = mkUnified('lever');
    const shotgunGroup = mkUnified('shotgun');
    const smgGroup = mkUnified('smg');
    const rifleGroup = mkUnified('rifle');
    const pistolGroup = mkUnified('pistol');
    const batGroup = mkUnified('bat');
    const macheteGroup = mkUnified('machete');
    const pipeGroup = mkUnified('pipe');
    const axeGroup = mkUnified('axe');

    const weaponGroups = {
      lever: leverGroup, shotgun: shotgunGroup, smg: smgGroup, rifle: rifleGroup, pistol: pistolGroup,
      bat: batGroup, machete: macheteGroup, pipe: pipeGroup, axe: axeGroup,
    };
    weaponMount.add(leverGroup, shotgunGroup, smgGroup, rifleGroup, pistolGroup, batGroup, macheteGroup, pipeGroup, axeGroup);

    const muzzleFlash = new BillboardMuzzleFlash(0.46, 12);
    muzzleFlash.sprite.position.set(0, 0.04, 0.72);
    weaponMount.add(muzzleFlash.sprite);
    bodyGroup.add(rightArm);

    // Articulated denim legs with hip -> thigh -> knee joint -> shin + stitched frontier leather boots!
    const buildLeg = (sideX: number) => {
      const leg = new THREE.Group();
      leg.position.set(sideX, 0.78, 0);
      const thigh = makeWorldBox(0.165, 0.30, 0.165, pantsMat, false, geoCache);
      thigh.position.set(0, -0.15, 0);
      const kneeCap = makeWorldBox(0.16, 0.08, 0.16, pantsMat, false, geoCache);
      kneeCap.position.set(0, -0.30, 0);
      const knee = new THREE.Group();
      knee.position.set(0, -0.30, 0);
      const shin = makeWorldBox(HUMANOID_SPEC.shin.w, HUMANOID_SPEC.shin.h, HUMANOID_SPEC.shin.d, pantsMat, false, geoCache);
      shin.position.set(0, HUMANOID_SPEC.shin.centerOffsetY, 0);
      const boot = makeWorldBox(HUMANOID_SPEC.boot.w, HUMANOID_SPEC.boot.h, HUMANOID_SPEC.boot.d, bootMat, false, geoCache);
      boot.position.set(0, HUMANOID_SPEC.boot.offsetY, HUMANOID_SPEC.boot.offsetZ);
      knee.add(shin, boot);
      leg.add(thigh, kneeCap, knee);
      return { leg, knee };
    };
    const leftLegParts = buildLeg(0.11);
    const rightLegParts = buildLeg(-0.11);
    const leftLeg = leftLegParts.leg;
    const leftKnee = leftLegParts.knee;
    const rightLeg = rightLegParts.leg;
    const rightKnee = rightLegParts.knee;
    bodyGroup.add(leftLeg, rightLeg);

    // Bloody gore stump caps revealed when limbs or head are dismembered (matched to +X left / -X right)
    const neckStump = createGoreStumpCap(this.stumpAssets, true, 'up');
    neckStump.position.set(0, 1.38, 0);
    const lArmStump = createGoreStumpCap(this.stumpAssets, false, 'right');
    lArmStump.position.set(0.24, 1.28, 0);
    const rArmStump = createGoreStumpCap(this.stumpAssets, false, 'left');
    rArmStump.position.set(-0.24, 1.28, 0);
    const lLegStump = createGoreStumpCap(this.stumpAssets, false, 'down');
    lLegStump.position.set(0.11, 0.78, 0);
    const rLegStump = createGoreStumpCap(this.stumpAssets, false, 'down');
    rLegStump.position.set(-0.11, 0.78, 0);
    bodyGroup.add(neckStump, lArmStump, rArmStump, lLegStump, rLegStump);

    // Soft grounded radial contact shadow disc beneath feet with polygonOffset (zero Z-fighting!)
    const shadow = new THREE.Mesh(getSharedContactShadowGeo(), this.shadowMat);
    shadow.scale.set(0.92, 1, 0.92);
    shadow.castShadow = false;
    shadow.receiveShadow = false;
    shadow.renderOrder = 1;
    shadow.userData.ignoreRaycast = true;
    shadow.position.set(0, 0.016, 0);
    root.add(shadow);

    const questPip = makeWorldBox(0.1, 0.22, 0.1, this.pipMat, false, geoCache);
    questPip.position.set(0, 2.04 * heightScale, 0);
    questPip.visible = false;
    questPip.userData.ignoreRaycast = true;
    root.add(questPip);

    const hitMeshes: THREE.Mesh[] = [head, lUpperSleeve, lForearm, rUpperSleeve, rForearm];
    bodyGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj !== muzzleFlash.sprite) {
        (obj as THREE.Mesh).castShadow = true;
      }
    });
    this.parentGroup.add(root);
    return {
      root,
      bodyGroup,
      headPivot,
      leftArm,
      leftElbow,
      rightArm,
      rightElbow,
      weaponMount,
      weaponGroups,
      leftLeg,
      leftKnee,
      rightLeg,
      rightKnee,
      neckStump,
      lArmStump,
      rArmStump,
      lLegStump,
      rLegStump,
      muzzleFlash,
      questPip,
      shadow,
      hitMeshes,
      lastFlash: false,
      lastMuzzleActive: false,
      lastWeaponKey: '',
      ownedTextures,
      ownedMaterials,
      heightScale,
    };
  }

  private lastFrameMs = 0;

  sync(
    npcs: FrontierNpc[],
    quests: FrontierQuest[],
    playerX: number,
    playerZ: number,
    timeSec: number,
    sampleGroundY?: (wx: number, wz: number, refY?: number) => number,
    isSolid?: SolidVoxelFn,
  ): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = this.lastFrameMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) * 0.001)) : 0.016;
    this.lastFrameMs = nowMs;
    this.activeIds.clear();
    const pendingQuestIds = this.pendingQuestIds;
    pendingQuestIds.clear();
    for (let i = 0; i < quests.length; i++) {
      const q = quests[i];
      if (q.status !== 'completed') pendingQuestIds.add(q.id);
    }
    const npcCullSq = 115 * 115;
    for (const npc of npcs) {
      this.activeIds.add(npc.id);
      let node = this.nodes.get(npc.id);
      if (!node) {
        node = this.buildNode(npc);
        this.nodes.set(npc.id, node);
      }
      const cdx = npc.x - playerX;
      const cdz = npc.z - playerZ;
      if (cdx * cdx + cdz * cdz > npcCullSq) {
        node.root.visible = false;
        const isDeadNpc = (npc as FrontierNpc & { alive?: boolean }).alive === false;
        if (isDeadNpc && node.ragdoll && !node.ragdoll.settled) {
          const rg = node.ragdoll;
          const slope = sampleBodySlope(
            rg.originX, rg.originY, rg.originZ, rg.entityYaw,
            rg.x, rg.z, 0, Math.sin(rg.rx) >= 0 ? 1 : -1,
            0.68, 0.28, sampleGroundY,
          );
          stepHumanoidRagdoll(rg, dt, slope.floorDeltaY, slope.slopePitch, slope.slopeRoll, sampleGroundY, isSolid, npc.severedLimbs);
          if (rg.settled) {
            node.root.position.set(rg.originX, rg.originY, rg.originZ);
            node.root.rotation.set(0, rg.entityYaw, 0);
            applyHumanoidVerletToRig(rg, node.root, node, 0.78);
          }
        }
        continue;
      }
      node.root.visible = true;
      let renderY = npc.y;
      const distSqNpc = cdx * cdx + cdz * cdz;
      if (npc.alive && !npc.isSwimming && distSqNpc > 26 * 26 && sampleGroundY) {
        const gY = sampleGroundY(npc.x, npc.z);
        if (Number.isFinite(gY) && gY > 0.1 && renderY - gY > 0.32 && renderY - gY < 16) {
          renderY = gY;
        }
      }
      node.root.position.set(npc.x, renderY, npc.z);
      const ext = npc as FrontierNpc & {
        alive?: boolean;
        isAiming?: boolean;
        muzzleFlashTimer?: number;
        stridePhase?: number;
        moveSpeed?: number;
        hitFlashTimer?: number;
      };
      // Emissive white hit-flicker removed — rely on blood VFX & multi-variant hit recoil poses
      if (node.lastFlash) {
        node.lastFlash = false;
        for (const m of node.hitMeshes) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const raw of mats) {
            if ('emissive' in raw && raw.emissive && typeof (raw.emissive as THREE.Color).setHex === 'function') {
              const mat = raw as THREE.MeshStandardMaterial;
              mat.emissive.setHex(0x000000);
              mat.emissiveIntensity = 0;
            }
          }
        }
      }
      // Reflect severed gore limbs immediately on both alive and settled dead NPCs
      const sev = npc.severedLimbs;
      node.headPivot.visible = !sev?.head;
      node.neckStump.visible = !!sev?.head;
      node.leftArm.visible = !sev?.leftArm;
      node.lArmStump.visible = !!sev?.leftArm;
      node.rightArm.visible = !sev?.rightArm;
      node.rArmStump.visible = !!sev?.rightArm;
      node.leftLeg.visible = !sev?.leftLeg;
      node.lLegStump.visible = !!sev?.leftLeg;
      node.rightLeg.visible = !sev?.rightLeg;
      node.rLegStump.visible = !!sev?.rightLeg;
      if (sev?.rightArm) {
        node.muzzleFlash.sprite.visible = false;
        node.lastMuzzleActive = false;
      }

      if (ext.alive === false) {
        let rg = node.ragdoll;
        node.root.rotation.set(0, npc.yaw, 0);
        node.muzzleFlash.sprite.visible = false;
        node.lastMuzzleActive = false;
        node.questPip.visible = false;

        if (!rg) {
          let idHash = 0;
          for (let i = 0; i < npc.id.length; i++) idHash = (idHash * 31 + npc.id.charCodeAt(i)) | 0;
          rg = createHumanoidRagdoll(
            Math.abs(idHash),
            npc.yaw,
            npc.deathImpulseX ?? 0,
            npc.deathImpulseZ ?? 0,
            npc.severedLimbs?.head ? 'head' : 'torso',
            false,
            false,
            1.08,
            npc.x,
            npc.y,
            npc.z,
            HUMANOID_DIMS_STANDARD,
            sev,
            sampleGroundY,
          );
          node.ragdoll = rg;
        }
        if (node.lastWeaponKey !== '') {
          node.lastWeaponKey = '';
          for (let wi = 0; wi < WEAPON_GROUP_KEYS.length; wi++) {
            node.weaponGroups[WEAPON_GROUP_KEYS[wi]].visible = false;
          }
        }
        node.muzzleFlash.sprite.visible = false;

        node.root.position.set(rg.originX, rg.originY, rg.originZ);
        node.root.rotation.set(0, rg.entityYaw, 0);

        const slope = sampleBodySlope(
          rg.originX, rg.originY, rg.originZ, rg.entityYaw,
          rg.x, rg.z, 0, Math.sin(rg.rx) >= 0 ? 1 : -1,
          0.68, 0.28, sampleGroundY,
        );
        if (rg.settled) {
          // Wake ragdoll only if terrain height under pelvis genuinely changed (excavation/collapse)
          if (sampleGroundY && rg.settledFloorY !== undefined) {
            const gUnder = sampleGroundY(rg.pelvisWorldX, rg.pelvisWorldZ, rg.pelvisWorldY);
            if (Number.isFinite(gUnder) && Math.abs(gUnder - rg.settledFloorY) > 0.18) {
              rg.settled = false;
              rg.settleTime = 0;
            }
          }
          if (rg.settled) {
            continue;
          }
        }

        stepHumanoidRagdoll(rg, dt, slope.floorDeltaY, slope.slopePitch, slope.slopeRoll, sampleGroundY, isSolid, sev);
        applyHumanoidVerletToRig(rg, node.root, node, 0.78);
        if (node.shadow) {
          const sx = rg.pelvisWorldX - rg.originX;
          const sz = rg.pelvisWorldZ - rg.originZ;
          const cosY = Math.cos(rg.entityYaw);
          const sinY = Math.sin(rg.entityYaw);
          const lx = sx * cosY - sz * sinY;
          const lz = sx * sinY + sz * cosY;
          snapShadowPlaneToGround(
            node.shadow, rg.originX, rg.originY, rg.originZ, rg.entityYaw,
            lx, lz,
            1.15, 1.95, -rg.rz, sampleGroundY,
          );
        }
        continue;
      }
      if (node.ragdoll) {
        node.ragdoll = undefined;
        resetHumanoidLimbTransforms(node);
      }
      node.bodyGroup.position.set(0, 0, 0);
      node.bodyGroup.rotation.set(0, 0, 0);
      if (node.shadow) {
        snapShadowPlaneToGround(node.shadow, npc.x, npc.y, npc.z, npc.yaw, 0, 0, 1, 1, 0, sampleGroundY);
      }
      node.root.rotation.set(0, 0, 0);
      // Select held weapon matching npc.weaponCode
      const wc = npc.weaponCode || 'wpn_3030_lever';
      const wKey: keyof NpcVisualNode['weaponGroups'] = wc.includes('bat')
        ? 'bat'
        : wc.includes('machete')
          ? 'machete'
          : wc.includes('pipe')
            ? 'pipe'
            : wc.includes('axe') || wc.includes('hatchet')
              ? 'axe'
              : wc.includes('12ga') || wc.includes('trench')
                ? 'shotgun'
                : wc.includes('mp5') || wc.includes('smg')
                  ? 'smg'
                  : wc.includes('ar15') || wc.includes('akm')
                    ? 'rifle'
                    : wc.includes('9mm') || wc.includes('pistol')
                      ? 'pistol'
                      : 'lever';
      const isMeleeWpn = wKey === 'bat' || wKey === 'machete' || wKey === 'pipe' || wKey === 'axe';
      if (node.lastWeaponKey !== wKey) {
        node.lastWeaponKey = wKey;
        for (let wi = 0; wi < WEAPON_GROUP_KEYS.length; wi++) {
          const k = WEAPON_GROUP_KEYS[wi];
          node.weaponGroups[k].visible = k === wKey;
        }
        node.muzzleFlash.sprite.position.z = wKey === 'pistol' ? 0.25 : wKey === 'smg' ? 0.44 : 0.72;
      }

      // Clamped realistic head tracking driven by AI mind dead-zone (zero owl necks!)
      const dx = playerX - npc.x;
      const dz = playerZ - npc.z;
      const moveSpd = ext.moveSpeed ?? 0;
      const isStanding = moveSpd < 0.25;
      const isSprintingNpc = moveSpd > 2.6;
      const isShop = Boolean(npc.isShopkeeper);
      const displayYaw = npc.bodyYaw !== undefined ? npc.bodyYaw : npc.yaw;
      node.root.rotation.y = displayYaw;
      const isChatting = npc.routineState === 'chat' && !ext.isAiming;
      const chatNod = isChatting ? Math.sin(timeSec * 4.2 + npc.x * 1.7) * 0.11 : 0;
      const chatYawOff = isChatting ? Math.sin(timeSec * 1.8 + npc.z * 1.3) * 0.12 : 0;
      const stDurNpc = npc.stumbleMaxTimer || 0.36;
      const stTimerNpc = npc.stumbleTimer ?? npc.hitTwitchTimer ?? 0;
      const twitchAmt = stTimerNpc > 0 ? Math.max(0, Math.min(1, stTimerNpc / stDurNpc)) : 0;
      const twitchCurve = twitchAmt > 0 ? Math.sin(twitchAmt * Math.PI) * Math.min(1, twitchAmt * 1.75) : 0;
      const npcSeed = Math.abs(Math.floor((npc.x * 13 + npc.z * 7)));
      const hitVar = (npc.stumbleVariant ?? npcSeed) & 3;
      const sinNpcY = Math.sin(displayYaw);
      const cosNpcY = Math.cos(displayYaw);
      const nsx = npc.stumbleDirX ?? 0;
      const nsz = npc.stumbleDirZ ?? 0;
      const nLocalFwd = nsx * sinNpcY + nsz * cosNpcY;
      const nLocalRight = nsx * cosNpcY - nsz * sinNpcY;
      const nHeadShot = npc.stumbleZone === 'head';
      const nLimbShot = npc.stumbleZone === 'limbs';
      const nHurt = npc.maxHp > 0 && npc.hp / npc.maxHp < 0.42;
      const hitPitch = twitchCurve * (
        (nHeadShot ? -0.34 : hitVar === 0 ? -0.28 : hitVar === 1 ? 0.26 : hitVar === 2 ? -0.18 : 0.20) - nLocalFwd * 0.14
      );
      const hitYaw = twitchCurve * (
        hitVar === 1 ? 0.32 : hitVar === 2 ? -0.30 : hitVar === 3 ? Math.sin(twitchAmt * Math.PI * 2) * 0.22 : 0.09
      );
      const hitRoll = twitchCurve * (
        (nLimbShot ? 0.22 : hitVar === 1 ? -0.16 : hitVar === 2 ? 0.18 : 0.06) + nLocalRight * 0.20
      );
      const nHurtPitch = nHurt ? 0.11 : 0;
      const nHurtRoll = nHurt ? Math.sin(timeSec * 3.1 + npcSeed) * 0.05 : 0;
      const organicW = (v: number, p = 0.78) => Math.sign(v) * Math.pow(Math.abs(v), p);

      let headYawTarget = Math.max(-1.02, Math.min(1.02, npc.headYaw ?? 0));
      let headPitchTarget = chatNod + (nHurt ? 0.09 : 0);
      if (!ext.isAiming && !isChatting && dx * dx + dz * dz < (isShop ? 4.5 * 4.5 : 3.2 * 3.2)) {
        const lookYaw = Math.atan2(dx, dz);
        let relYaw = lookYaw - displayYaw;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        const clamped = Math.max(-1.02, Math.min(1.02, relYaw));
        if (isShop && isStanding && Math.abs(relYaw) > 0.85) {
          node.root.rotation.y = lookYaw;
          headYawTarget = 0;
        } else {
          headYawTarget = clamped;
        }
      } else if (!ext.isAiming) {
        headYawTarget = isChatting
          ? chatYawOff
          : Math.max(-0.48, Math.min(0.48, Math.sin(timeSec * 0.55 + npcSeed) * 0.24));
      }
      node.headPivot.rotation.set(
        headPitchTarget + hitPitch * 0.85 + (isStanding ? Math.sin(timeSec * 1.45 + npcSeed) * 0.028 : 0),
        Math.max(-1.02, Math.min(1.02, headYawTarget + hitYaw * 0.75)),
        hitRoll * 0.65,
      );

      // Keep root strictly upright around Y so pitch never mixes into sideways diagonal tilt
      node.root.rotation.x = 0;
      node.root.rotation.z = 0;
      resetHumanoidShoulders(node.leftArm, node.rightArm);
      if (npc.inCover || npc.tacticalMode === 'stealth') {
        node.bodyGroup.position.y -= 0.20;
        node.bodyGroup.rotation.x += 0.16;
      }

      if (npc.isSwimming) {
        const rawDt = Math.max(0.008, Math.min(0.1, dt || 0.016));
        if (node.prevX !== undefined && node.prevZ !== undefined) {
          const ivx = (npc.x - node.prevX) / rawDt;
          const ivz = (npc.z - node.prevZ) / rawDt;
          node.velX = (node.velX ?? ivx) * 0.65 + ivx * 0.35;
          node.velZ = (node.velZ ?? ivz) * 0.65 + ivz * 0.35;
        } else {
          node.velX = 0;
          node.velZ = 0;
        }
        node.prevX = npc.x;
        node.prevZ = npc.z;
        const sw = computeSwimmingPose(
          {
            vx: node.velX ?? 0,
            vy: npc.vy ?? 0,
            vz: node.velZ ?? 0,
            meshYaw: displayYaw,
            timeSec,
            moving: moveSpd > 0.25,
            phaseOffset: npcSeed * 0.63,
          },
          this.swimPoseScratch,
        );
        node.shadow.visible = false;
        node.bodyGroup.position.set(0, sw.bodyY, 0);
        node.bodyGroup.rotation.set(sw.bodyPitch, sw.bodyYawOffset, sw.bodyRoll);
        node.headPivot.rotation.set(sw.headPitch, Math.max(-0.85, Math.min(0.85, sw.headYawOffset + headYawTarget * 0.5)), 0);
        node.leftLeg.rotation.set(sw.lLegX, sw.lLegY, sw.lLegZ);
        node.leftKnee.rotation.set(sw.lKneeX, 0, 0);
        node.rightLeg.rotation.set(sw.rLegX, sw.rLegY, sw.rLegZ);
        node.rightKnee.rotation.set(sw.rKneeX, 0, 0);
        node.leftArm.rotation.set(sw.lArmX, sw.lArmY, sw.lArmZ);
        node.leftElbow.rotation.set(sw.lElbowX, 0, 0);
        node.rightArm.rotation.set(sw.rArmX, sw.rArmY, sw.rArmZ);
        node.rightElbow.rotation.set(sw.rElbowX, 0, 0);
        node.weaponMount.visible = false;
        node.muzzleFlash.sprite.visible = false;
        node.lastMuzzleActive = false;
      } else {
        node.shadow.visible = true;
        node.weaponMount.visible = true;
        const sp = ext.stridePhase ?? 0;
        const moveWeight = Math.min(1, moveSpd / 1.4);
        const rawDt = Math.max(0.008, Math.min(0.1, dt || 0.016));
        if (node.prevX !== undefined && node.prevZ !== undefined) {
          const ivx = (npc.x - node.prevX) / rawDt;
          const ivz = (npc.z - node.prevZ) / rawDt;
          node.velX = (node.velX ?? ivx) * 0.65 + ivx * 0.35;
          node.velZ = (node.velZ ?? ivz) * 0.65 + ivz * 0.35;
        } else {
          node.velX = 0;
          node.velZ = 0;
        }
        node.prevX = npc.x;
        node.prevZ = npc.z;
        const stride = organicW(Math.sin(sp), isSprintingNpc ? 0.72 : 0.8) * moveWeight;
        const breathe = Math.sin(timeSec * 2.1 + npc.x * 0.7);
        const npcGait =
          moveSpd > 0.25 && Math.hypot(node.velX ?? 0, node.velZ ?? 0) > 0.15
            ? computeDirectionalGait({
                vx: node.velX!,
                vz: node.velZ!,
                meshYaw: node.root.rotation.y,
                stridePhase: sp,
                isSprint: isSprintingNpc,
              })
            : null;
        const idleWeight = 1 - moveWeight;
        const idleShift = Math.sin(timeSec * 0.78 + npcSeed * 0.7) * idleWeight;
        if (npcGait) {
          node.bodyGroup.position.y = npcGait.bob * (isSprintingNpc ? 0.038 : 0.020) * moveWeight - twitchCurve * (nLimbShot ? 0.08 : 0.04);
          node.bodyGroup.position.x = 0;
          node.bodyGroup.rotation.x = npcGait.torsoLeanX * moveWeight + hitPitch + nHurtPitch;
          node.bodyGroup.rotation.y = hitYaw * 0.8;
          node.bodyGroup.rotation.z = npcGait.torsoLeanZ * moveWeight + hitRoll + nHurtRoll;
          node.leftLeg.rotation.set(npcGait.legPitchL * moveWeight, npcGait.torsoYawOffset * moveWeight, npcGait.legRollL * moveWeight);
          node.leftKnee.rotation.set(0.06 * moveWeight + npcGait.kneeBendL * moveWeight + twitchCurve * 0.12, 0, 0);
          node.rightLeg.rotation.set(npcGait.legPitchR * moveWeight, npcGait.torsoYawOffset * moveWeight, npcGait.legRollR * moveWeight);
          node.rightKnee.rotation.set(0.06 * moveWeight + npcGait.kneeBendR * moveWeight + twitchCurve * 0.08, 0, 0);
        } else {
          const isMovingNow = moveWeight > 0.06;
          const liftL = isMovingNow ? Math.pow(Math.max(0, Math.cos(sp - 0.4)), 1.2) * moveWeight : 0;
          const liftR = isMovingNow ? Math.pow(Math.max(0, -Math.cos(sp - 0.4)), 1.2) * moveWeight : 0;
          const doubleBob = isMovingNow ? (1 - Math.cos(sp * 2)) * moveWeight : 0;
          // Strictly zero downward ground-clipping and ZERO foot movement during idle!
          node.bodyGroup.position.y = doubleBob * (isSprintingNpc ? 0.038 : 0.020) + (isStanding ? Math.max(0, breathe) * 0.004 : 0) - twitchCurve * (nLimbShot ? 0.08 : 0.04);
          node.bodyGroup.position.x = 0;
          node.bodyGroup.rotation.x = (isSprintingNpc ? 0.22 : moveWeight * 0.06 + breathe * 0.014 * idleWeight) + hitPitch + nHurtPitch;
          node.bodyGroup.rotation.y = hitYaw * 0.8 + idleShift * 0.025;
          node.bodyGroup.rotation.z = stride * (isSprintingNpc ? 0.036 : 0.018) + idleShift * 0.014 + hitRoll + nHurtRoll;
          const legAmp = isSprintingNpc ? 0.74 : 0.50;
          node.leftLeg.rotation.set(isMovingNow ? stride * legAmp - 0.03 * moveWeight : 0, 0, 0);
          node.leftKnee.rotation.set(isMovingNow ? 0.06 * moveWeight + liftL * (isSprintingNpc ? 0.98 : 0.62) + twitchCurve * 0.14 : 0, 0, 0);
          node.rightLeg.rotation.set(isMovingNow ? -stride * legAmp - 0.03 * moveWeight : 0, 0, 0);
          node.rightKnee.rotation.set(isMovingNow ? 0.06 * moveWeight + liftR * (isSprintingNpc ? 0.98 : 0.62) + twitchCurve * 0.10 : 0, 0, 0);
        }

        const firingFlash = !isMeleeWpn && (ext.muzzleFlashTimer ?? 0) > 0;
        if (firingFlash && !node.lastMuzzleActive) {
          const sMult = wKey === 'shotgun' ? 1.38 : wKey === 'pistol' ? 0.78 : wKey === 'smg' ? 0.88 : 1.05;
          node.muzzleFlash.trigger(sMult, 0.068);
        } else if (!firingFlash) {
          node.muzzleFlash.sprite.visible = false;
        }
        node.lastMuzzleActive = firingFlash;
        const npcSwingT = (ext as { meleeSwingTimer?: number }).meleeSwingTimer ?? 0;
        const npcBlockT = (ext as { blockingTimer?: number }).blockingTimer ?? 0;
        const isTwoHand = !isMeleeWpn && wKey !== 'pistol';
        const targetAim = ext.isAiming && !isMeleeWpn ? 1 : 0;
        const targetSprintCarry = !ext.isAiming && isSprintingNpc && !isMeleeWpn ? 1 : 0;
        const kAim = 1 - Math.exp(-8.5 * Math.min(0.05, Math.max(0.001, dt)));
        const kSpr = 1 - Math.exp(-7.5 * Math.min(0.05, Math.max(0.001, dt)));
        node.aimBlend = (node.aimBlend ?? targetAim) + (targetAim - (node.aimBlend ?? targetAim)) * kAim;
        node.sprintCarryBlend = (node.sprintCarryBlend ?? targetSprintCarry) + (targetSprintCarry - (node.sprintCarryBlend ?? targetSprintCarry)) * kSpr;
        const ab = node.aimBlend;
        const sb = node.sprintCarryBlend;

        if (npcBlockT > 0 && (isMeleeWpn || !ext.isAiming)) {
          // Defensive melee guard stance (weapon angled across chest / forearms raised)
          node.bodyGroup.rotation.x += 0.14;
          node.rightArm.rotation.set(-1.38, 0.36, -0.34);
          node.rightElbow.rotation.set(-1.12, 0, 0);
          node.weaponMount.rotation.set(0.42, 0.22, 0.58);
          node.leftArm.rotation.set(-1.42, -0.32, 0.22);
          node.leftElbow.rotation.set(-1.18, 0, 0);
        } else if (npcSwingT > 0 && isMeleeWpn) {
          // Crisp 3-stage melee windup -> diagonal slash -> follow-through (right-handed)
          const p = Math.max(0, Math.min(1, 1 - npcSwingT / 0.42));
          if (p < 0.32) {
            const w = p / 0.32;
            node.rightArm.rotation.set(-0.9 - w * 1.45, 0.18 + w * 0.25, 0.18 * w);
            node.rightElbow.rotation.set(-0.45 - w * 0.35, 0, 0);
            node.bodyGroup.rotation.y = w * 0.22;
          } else {
            const s = (p - 0.32) / 0.68;
            node.rightArm.rotation.set(-2.35 + s * 2.55, 0.43 - s * 0.72, 0.18 - s * 0.34);
            node.rightElbow.rotation.set(-0.8 + s * 0.62, 0, 0);
            node.bodyGroup.rotation.y = 0.22 - s * 0.46;
            node.bodyGroup.rotation.x += Math.sin(s * Math.PI) * 0.18;
          }
          node.weaponMount.rotation.set(0.55, 0, 0);
          node.leftArm.rotation.set(-0.62, -0.18, -0.18);
          node.leftElbow.rotation.set(-0.68, 0, 0);
        } else if (isTwoHand && !isChatting && (!npc.gunLowered || ab > 0.02)) {
          // Smooth AAA blend between Passive Low-Ready, Active Shouldered Cheek-Weld Aim, and Lowered Sprint Carry
          const kick = firingFlash ? -0.16 : 0;
          const carryBob = stride * (0.06 + sb * 0.14);
          // Passive low-ready (weapon tucked across chest, left hand locked onto foregrip at 0mm error)
          const pRA = -0.38 + carryBob * 0.65;
          const pRAY = 0.72;
          const pRAZ = -0.18;
          const pRE = -1.28;
          const pWX = Math.PI * 0.5;
          const pWY = 0.0;
          const pWZ = 0.0;
          const pLA = -0.78 - carryBob * 0.55;
          const pLAY = -0.58;
          const pLAZ = 0.16;
          const pLE = -0.76;

          // Active cheek-weld shouldered aim (stock locked into shoulder pocket; body twist cancels rightArm.y)
          const aRA = -0.78 + kick * 0.9;
          const aRAY = 0.62;
          const aRAZ = -0.12;
          const aRE = -1.02 + kick * 0.35;
          const aWX = 1.50 - kick * 0.2;
          const aWY = 0.06;
          const aWZ = 0.0;
          const aLA = -1.24 + kick * 0.45;
          const aLAY = -0.44;
          const aLAZ = 0.14;
          const aLE = -0.44;

          // Smooth sprint lowered tactical carry
          const sRA = -0.28 + carryBob * 1.15;
          const sRAY = 0.78;
          const sRAZ = -0.14;
          const sRE = -1.34 - Math.abs(carryBob) * 0.3;
          const sWX = 1.44;
          const sWY = 0.0;
          const sWZ = 0.0;
          const sLA = -0.56 - carryBob * 0.9;
          const sLAY = -0.64;
          const sLAZ = 0.18;
          const sLE = -0.88;

          const baseRA = pRA + (sRA - pRA) * sb;
          const baseRAY = pRAY + (sRAY - pRAY) * sb;
          const baseRAZ = pRAZ + (sRAZ - pRAZ) * sb;
          const baseRE = pRE + (sRE - pRE) * sb;
          const baseWX = pWX + (sWX - pWX) * sb;
          const baseWY = pWY + (sWY - pWY) * sb;
          const baseWZ = pWZ + (sWZ - pWZ) * sb;
          const baseLA = pLA + (sLA - pLA) * sb;
          const baseLAY = pLAY + (sLAY - pLAY) * sb;
          const baseLAZ = pLAZ + (sLAZ - pLAZ) * sb;
          const baseLE = pLE + (sLE - pLE) * sb;

          node.rightArm.rotation.order = 'YXZ';
          node.rightArm.rotation.set(baseRA + (aRA - baseRA) * ab, baseRAY + (aRAY - baseRAY) * ab, baseRAZ + (aRAZ - baseRAZ) * ab);
          node.rightElbow.rotation.set(baseRE + (aRE - baseRE) * ab, 0, 0);
          node.weaponMount.rotation.set(baseWX + (aWX - baseWX) * ab, baseWY + (aWY - baseWY) * ab, baseWZ + (aWZ - baseWZ) * ab);
          node.leftArm.rotation.set(baseLA + (aLA - baseLA) * ab, baseLAY + (aLAY - baseLAY) * ab, baseLAZ + (aLAZ - baseLAZ) * ab);
          node.leftElbow.rotation.set(baseLE + (aLE - baseLE) * ab, 0, 0);
          applyTwoHandGunIk({
            rightArm: node.rightArm,
            rightElbow: node.rightElbow,
            weaponObj: node.weaponMount,
            leftArm: node.leftArm,
            leftElbow: node.leftElbow,
            weaponCode: npc.weaponCode ?? 'wpn_akm_762',
            rigKind: 'npc',
            blend: 1,
          });

          // Authentic bladed tactical fighting stance canceling rightArm.y so rifle points dead straight forward!
          const adsClose = (ext as { adsClose?: boolean }).adsClose ? ab : ab * 0.55;
          const twist = -(0.38 * (1 - sb) + ab * (0.62 - 0.38));
          node.bodyGroup.rotation.y += twist;
          node.bodyGroup.rotation.x += 0.08 * ab + 0.03 * adsClose + (firingFlash ? -0.06 : 0);
          node.headPivot.rotation.y += -twist * 0.92;
          node.headPivot.rotation.z += 0.08 * ab + 0.04 * adsClose;
          node.headPivot.rotation.x += 0.04 * ab + 0.04 * adsClose;
        } else if (ext.isAiming && !isMeleeWpn) {
          const kick = firingFlash ? -0.20 : 0;
          node.rightArm.rotation.order = 'YXZ';
          node.rightArm.rotation.set(-1.25 + kick, 0.56, 0.0);
          node.rightElbow.rotation.set(-0.38 + kick * 0.42, 0, 0);
          node.weaponMount.rotation.set(1.42 - kick * 0.24, 0.04, 0);
          node.bodyGroup.rotation.y += -0.34;
          node.headPivot.rotation.y += 0.32;
          node.bodyGroup.rotation.x += firingFlash ? -0.06 : 0;
          applyTwoHandGunIk({
            rightArm: node.rightArm,
            rightElbow: node.rightElbow,
            weaponObj: node.weaponMount,
            leftArm: node.leftArm,
            leftElbow: node.leftElbow,
            weaponCode: npc.weaponCode ?? 'wpn_pistol_9mm',
            rigKind: 'npc',
            blend: 1,
          });
        } else if (ext.isAiming && isMeleeWpn) {
          const sw = Math.sin(timeSec * 12) * 0.9;
          node.rightArm.rotation.set(-1.25 + sw, 0, 0);
          node.rightElbow.rotation.set(-0.32, 0, 0);
          node.weaponMount.rotation.set(0.65, 0, 0);
          node.leftArm.rotation.set(-0.48 + stride * 0.22, -0.12, -0.16);
          node.leftElbow.rotation.set(-0.62, 0, 0);
        } else if (isChatting) {
          const g = Math.sin(timeSec * 3.4 + npc.z * 2.1);
          const g2 = Math.cos(timeSec * 2.1 + npc.x * 1.9);
          node.rightArm.rotation.set(-0.22 + g2 * 0.04, 0.1, 0.04);
          node.rightElbow.rotation.set(-0.38, 0, 0);
          node.weaponMount.rotation.set(isMeleeWpn ? 0.72 : 0.92, -0.14, 0);
          node.leftArm.rotation.set(-0.48 + g * 0.22, 0.12 - g2 * 0.14, -0.18 - Math.max(0, g) * 0.14);
          node.leftElbow.rotation.set(-0.78 + g * 0.24, 0, 0);
        } else if (npc.gunLowered) {
          node.rightArm.rotation.set(0.06, 0.14, 0.06);
          node.rightElbow.rotation.set(-0.22, 0, 0);
          node.weaponMount.rotation.set(isMeleeWpn ? 1.15 : 1.52, -0.18, -0.08);
          node.leftArm.rotation.set(-0.08 + breathe * 0.025, 0, -0.10);
          node.leftElbow.rotation.x = -0.22;
        } else {
          node.rightArm.rotation.set(-0.24 + stride * (isSprintingNpc ? 0.28 : 0.14), 0.12, 0.04);
          node.rightElbow.rotation.set(isSprintingNpc ? -0.68 : -0.36, 0, 0);
          node.weaponMount.rotation.set(isMeleeWpn ? 0.72 : 0.92, -0.14, 0);
          node.leftArm.rotation.set(-0.14 - stride * (isSprintingNpc ? 0.62 : 0.28), 0, -0.08);
          node.leftElbow.rotation.x = (isSprintingNpc ? -0.66 : -0.26) - Math.max(0, -stride) * 0.34;
        }

        // Wound animations: arm-clutch & leg-limp!
        const wArm = (ext as { woundedArm?: 'none' | 'left' | 'right' }).woundedArm ?? 'none';
        const wLeg = (ext as { woundedLeg?: 'none' | 'left' | 'right' }).woundedLeg ?? 'none';
        if (wLeg !== 'none') {
          const limpSide = wLeg === 'left' ? 1 : -1;
          const limpDip = moveWeight > 0.06 ? Math.max(0, Math.sin(sp) * limpSide) : 0.4;
          node.bodyGroup.position.y -= limpDip * 0.085;
          node.bodyGroup.rotation.z += limpSide * (0.08 + limpDip * 0.10);
          if (wLeg === 'left') {
            node.leftLeg.rotation.x = node.leftLeg.rotation.x * 0.35 - 0.1;
            node.leftKnee.rotation.x = Math.max(node.leftKnee.rotation.x, 0.28);
          } else {
            node.rightLeg.rotation.x = node.rightLeg.rotation.x * 0.35 - 0.1;
            node.rightKnee.rotation.x = Math.max(node.rightKnee.rotation.x, 0.28);
          }
        }
        if (wArm !== 'none') {
          const cb = Math.sin(timeSec * 3.4) * 0.03;
          if (wArm === 'right') {
            node.rightArm.rotation.set(-0.52 + cb, 0.44, -0.18);
            node.rightElbow.rotation.set(-1.18, 0, 0);
            node.leftArm.rotation.set(-0.92 - cb, -0.82, 0.22);
            node.leftElbow.rotation.set(-1.12, 0, 0);
          } else {
            node.leftArm.rotation.set(-0.52 + cb, -0.44, 0.18);
            node.leftElbow.rotation.set(-1.18, 0, 0);
            node.rightArm.rotation.set(-0.92 - cb, 0.82, -0.22);
            node.rightElbow.rotation.set(-1.12, 0, 0);
          }
        }
      }

      let hasPending = false;
      for (let i = 0; i < npc.questIds.length; i++) {
        if (pendingQuestIds.has(npc.questIds[i])) {
          hasPending = true;
          break;
        }
      }
      node.questPip.visible = hasPending;
      if (hasPending) {
        node.questPip.position.y = 2.04 * node.heightScale + Math.sin(timeSec * 3.0) * 0.06;
        node.questPip.rotation.y = timeSec * 1.4;
      }
    }

    for (const [id, node] of this.nodes.entries()) {
      if (!this.activeIds.has(id)) {
        this.disposeNode(node);
        this.nodes.delete(id);
      }
    }
  }

  getWorldBounds(id: string, out: THREE.Box3): boolean {
    const node = this.nodes.get(id);
    if (!node || !node.root.visible) return false;
    node.bodyGroup.updateWorldMatrix(true, true);
    out.setFromObject(node.bodyGroup);
    return !out.isEmpty();
  }

  raycastEntityRig(
    id: string,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): RigHitResult | null {
    const node = this.nodes.get(id);
    if (!node || !node.root.visible) return null;
    return raycastRigHierarchy(node.root, node.bodyGroup, ox, oy, oz, dx, dy, dz, maxDist, (obj) => {
      if (isDescendantOf(obj, node.headPivot)) return { zone: 'head', goreLimb: 'head' };
      if (isDescendantOf(obj, node.leftArm)) return { zone: 'limbs', goreLimb: 'leftArm' };
      if (isDescendantOf(obj, node.rightArm)) return { zone: 'limbs', goreLimb: 'rightArm' };
      if (isDescendantOf(obj, node.leftLeg)) return { zone: 'limbs', goreLimb: 'leftLeg' };
      if (isDescendantOf(obj, node.rightLeg)) return { zone: 'limbs', goreLimb: 'rightLeg' };
      return { zone: 'torso' };
    });
  }

  applyRagdollImpulse(
    id: string,
    worldIx: number,
    worldIy: number,
    worldIz: number,
    zone: 'head' | 'torso' | 'limbs' = 'torso',
    hx?: number,
    hy?: number,
    hz?: number,
  ): void {
    const node = this.nodes.get(id);
    if (!node?.ragdoll) return;
    applyHumanoidRagdollImpulse(
      node.ragdoll,
      node.root.rotation.y,
      worldIx,
      worldIy,
      worldIz,
      zone === 'limbs' ? 'limb' : zone,
      hx,
      hy,
      hz,
    );
  }

  getAttachGroup(id: string): THREE.Object3D | null {
    const node = this.nodes.get(id);
    return node ? (node.bodyGroup ?? node.root) : null;
  }

  dispose(): void {
    for (const node of this.nodes.values()) {
      this.disposeNode(node);
    }
    this.nodes.clear();
    this.activeIds.clear();
    for (const g of this.boxGeoCache.values()) g.dispose();
    this.boxGeoCache.clear();
    for (const v of this.variantCache.values()) {
      for (const t of v.textures) t.dispose();
      v.shirtMat.dispose();
      v.vestMat.dispose();
      v.pantsMat.dispose();
      v.headMat.dispose();
      v.hatMat?.dispose();
    }
    this.variantCache.clear();
    for (const t of this.clothTexCache.values()) t.dispose();
    this.clothTexCache.clear();
    this.headGeo.dispose();
    this.stumpAssets.dispose();
    this.skinTileTex.dispose();
    this.shadowMat.dispose();
    this.flashMat.dispose();
    this.pipMat.dispose();
    this.skinMat.dispose();
    this.bootMat.dispose();
    this.beltMat.dispose();
    this.gunMetalMat.dispose();
    this.woodMat.dispose();
    this.badgeSheriffMat.dispose();
    this.badgeMedicMat.dispose();
  }
}