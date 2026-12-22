/**
 * Articulated Pixel-Textured 3D Renderer for Raiders (Firearms & Melee)
 *
 * - Full skeletal hierarchy: headPivot (clamped yaw/pitch — no owl necks!),
 *   shoulder -> upperArm -> elbowPivot -> forearm -> hand -> aligned weaponMount,
 *   hip -> thigh -> kneePivot -> shin + tactical boots.
 * - Distinct weapon meshes for AKM, Lever Rifle, SMG, Shotgun, Pistol, Bat, Machete, Pipe & Axe.
 * - Mathematically true shoulder aiming downrange when attacking, plus overhead melee swings.
 */

import * as THREE from 'three';
import { RaiderEntity } from '../sim/raiders';
import { applyHeadAtlasUVs, packHeadAtlasTexture } from './infectedRenderer';
import { BillboardMuzzleFlash } from './muzzleFlashPool';
import { instantiateSharedHeldModel } from './sharedHeldModels';
import { makeDetailedFaceTexture, makeWornClothTexture } from './humanoidSpec';
import { computeDirectionalGait } from './directionalGait';
import {
  HumanoidRagdollState,
  RigHitResult,
  applyHumanoidRagdollImpulse,
  createGoreStumpCap,
  createHumanoidRagdoll,
  createSharedGoreStumpAssets,
  isDescendantOf,
  raycastRigHierarchy,
  sampleBodySlope,
  snapShadowPlaneToGround,
  stepHumanoidRagdoll,
} from './ragdollHelper';

type RaiderWeaponKey = 'akm' | 'lever' | 'smg' | 'shotgun' | 'pistol' | 'bat' | 'machete' | 'pipe' | 'axe';

interface RaiderVariantAssets {
  textures: THREE.CanvasTexture[];
  coatMat: THREE.MeshStandardMaterial;
  rigMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  bootMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  hoodMat: THREE.MeshStandardMaterial;
  gloveMat: THREE.MeshStandardMaterial;
  gunMat: THREE.MeshStandardMaterial;
  bladeMat: THREE.MeshStandardMaterial;
  rustMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
}

interface RaiderVisualNode {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headPivot: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  weaponMount: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  neckStump: THREE.Group;
  lArmStump: THREE.Group;
  rArmStump: THREE.Group;
  lLegStump: THREE.Group;
  rLegStump: THREE.Group;
  hitMeshes: THREE.Mesh[];
  alertPip: THREE.Mesh;
  muzzleFlash: BillboardMuzzleFlash;
  weaponGroups: Record<RaiderWeaponKey, THREE.Group>;
  shadow: THREE.Mesh;
  lastFlash: boolean;
  lastMuzzleActive: boolean;
  ragdoll?: HumanoidRagdollState;
}

function createSeededRng(seed: number): () => number {
  let s = (seed ^ 0x85ebca6b) >>> 0;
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

function makeRaiderClothTex(base: number, accent: number, seed: number, pattern: 'canvas' | 'camo' | 'leather' | 'rig' | 'metal'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const rnd = createSeededRng(seed);
  const br = (base >> 16) & 255;
  const bg = (base >> 8) & 255;
  const bb = base & 255;
  const ar = (accent >> 16) & 255;
  const ag = (accent >> 8) & 255;
  const ab = accent & 255;

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = Math.round((rnd() - 0.5) * 24);
      let r = br + n;
      let g = bg + n;
      let b = bb + n;
      if (pattern === 'camo') {
        const blob = Math.sin(x * 0.7 + y * 0.4) + Math.cos(y * 0.8 - x * 0.3);
        if (blob > 0.55) { r = ar + n; g = ag + n; b = ab + n; }
        else if (blob < -0.75) { r -= 18; g -= 16; b -= 14; }
      } else if (pattern === 'rig') {
        if (y % 4 === 0 || x % 6 === 0) { r = ar + n; g = ag + n; b = ab + n; }
      } else if (pattern === 'leather') {
        const wear = y % 5 === 0 ? -16 : x === 0 || x === 15 ? -12 : 4;
        r += wear; g += wear; b += wear;
      } else if (pattern === 'metal') {
        const streak = (x + (y >> 1)) % 4 === 0 ? 12 : -6;
        r += streak; g += streak; b += streak;
      } else {
        const weave = ((x + y) & 1) === 0 ? 7 : -7;
        r += weave; g += weave; b += weave;
        if (y % 6 === 0) {
          r = Math.round(r * 0.75 + ar * 0.25);
          g = Math.round(g * 0.75 + ag * 0.25);
          b = Math.round(b * 0.75 + ab * 0.25);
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

function makeRaiderFaceTex(variant: number, seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const rnd = createSeededRng(seed);
  const maskRgb: [number, number, number] =
    variant === 0 ? [146, 40, 34] : variant === 1 ? [44, 48, 42] : [156, 102, 42];
  const capRgb: [number, number, number] =
    variant === 0 ? [44, 38, 34] : variant === 1 ? [58, 66, 52] : [36, 36, 40];

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = Math.round((rnd() - 0.5) * 20);
      let r = 198 + n;
      let g = 158 + n;
      let b = 124 + n;
      if (y <= 3) {
        r = capRgb[0] + n; g = capRgb[1] + n; b = capRgb[2] + n;
      } else if (y >= 9 || (y === 8 && (x <= 1 || x >= 14))) {
        const fold = (x + y) % 5 === 0 ? -16 : 6;
        r = maskRgb[0] + n + fold; g = maskRgb[1] + n + fold; b = maskRgb[2] + n + fold;
        if (variant === 0 && y >= 11 && y <= 13 && (x === 5 || x === 7 || x === 9 || x === 11)) {
          r = 210; g = 202; b = 186;
        }
      } else if (variant === 1 && y >= 5 && y <= 7 && x >= 2 && x <= 13) {
        const lens = (x >= 3 && x <= 6) || (x >= 9 && x <= 12);
        if (lens && y === 6) { r = 168; g = 132; b = 62; }
        else { r = 34; g = 36; b = 38; }
      } else if (y === 5 && ((x >= 3 && x <= 5) || (x >= 10 && x <= 12))) {
        r = 46; g = 36; b = 28;
      } else if (y === 7 && (x === 4 || x === 11)) {
        r = 28; g = 26; b = 24;
      } else if (y === 7 && (x === 5 || x === 10)) {
        r = 212; g = 204; b = 192;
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

export class RaiderSceneRenderer {
  private readonly parentGroup = new THREE.Group();
  getGroup(): THREE.Group { return this.parentGroup; }
  private readonly nodes = new Map<number, RaiderVisualNode>();
  private readonly activeIds = new Set<number>();
  private readonly variantCache = new Map<number, RaiderVariantAssets>();
  private readonly boxGeoCache = new Map<string, THREE.BufferGeometry>();
  private readonly headGeo = applyHeadAtlasUVs(new THREE.BoxGeometry(0.25, 0.27, 0.25));
  private readonly stumpAssets = createSharedGoreStumpAssets();
  private readonly shadowGeo = new THREE.CircleGeometry(0.28, 14);
  private readonly shadowMat = new THREE.MeshBasicMaterial({
    color: 0x090b0d, transparent: true, opacity: 0.22, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  private readonly flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  private readonly pipWarnMat = new THREE.MeshBasicMaterial({ color: 0xe8a838 });
  private readonly pipCombatMat = new THREE.MeshBasicMaterial({ color: 0xd94436 });

  constructor(scene: THREE.Scene) {
    scene.add(this.parentGroup);
  }

  private getVariantAssets(variant: number): RaiderVariantAssets {
    let assets = this.variantCache.get(variant);
    if (assets) return assets;
    const seed = variant * 79 + 13;
    const coatBase = variant === 0 ? 0x524234 : variant === 1 ? 0x434d3a : 0x35373c;
    const coatAccent = variant === 0 ? 0x2f251d : variant === 1 ? 0x2c3326 : 0x5c4230;
    const rigBase = variant === 0 ? 0x382c22 : variant === 1 ? 0x3a3e34 : 0x453b32;
    const pantsBase = variant === 0 ? 0x343a44 : variant === 1 ? 0x3d4436 : 0x2c2e34;

    const maskKind = variant === 0 ? 'skull' : variant === 1 ? 'welder' : 'respirator';
    const coatTex = makeWornClothTexture(coatBase, variant === 0 ? 0x8f2820 : coatAccent, seed + 1, 'scrap');
    const rigTex = makeWornClothTexture(rigBase, 0x6b3224, seed + 2, 'tactical');
    const pantsTex = makeWornClothTexture(pantsBase, 0x262120, seed + 3, variant === 1 ? 'camo' : 'scrap');
    const bootTex = makeWornClothTexture(0x241e1b, 0x14110f, seed + 4, 'leather');
    const faceTex = makeDetailedFaceTexture(seed + 5, 0x1c1816, { raiderMask: maskKind });
    const hoodTex = makeRaiderClothTex(variant === 1 ? 0x3a4234 : 0x2d2825, 0x1d1a18, seed + 6, 'canvas');
    const headAtlas = packHeadAtlasTexture([hoodTex, hoodTex, hoodTex, hoodTex, faceTex, hoodTex]);
    const gunTex = makeRaiderClothTex(0x2c3035, 0x181a1c, seed + 7, 'metal');
    const bladeTex = makeRaiderClothTex(0x7c848c, 0x4a4f54, seed + 11, 'metal');
    const rustTex = makeRaiderClothTex(0x6c4230, 0x3d241a, seed + 17, 'metal');
    const woodTex = makeRaiderClothTex(0x7a5230, 0x4a2e1a, seed + 8, 'leather');

    assets = {
      textures: [coatTex, rigTex, pantsTex, bootTex, faceTex, hoodTex, headAtlas, gunTex, bladeTex, rustTex, woodTex],
      coatMat: new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.86 }),
      rigMat: new THREE.MeshStandardMaterial({ map: rigTex, roughness: 0.8 }),
      pantsMat: new THREE.MeshStandardMaterial({ map: pantsTex, roughness: 0.9 }),
      bootMat: new THREE.MeshStandardMaterial({ map: bootTex, roughness: 0.88 }),
      headMat: new THREE.MeshStandardMaterial({ map: headAtlas, roughness: 0.86 }),
      hoodMat: new THREE.MeshStandardMaterial({ map: hoodTex, roughness: 0.9 }),
      gloveMat: new THREE.MeshStandardMaterial({ map: bootTex, roughness: 0.88 }),
      gunMat: new THREE.MeshStandardMaterial({ map: gunTex, roughness: 0.48, metalness: 0.65 }),
      bladeMat: new THREE.MeshStandardMaterial({ map: bladeTex, roughness: 0.36, metalness: 0.72 }),
      rustMat: new THREE.MeshStandardMaterial({ map: rustTex, roughness: 0.74, metalness: 0.48 }),
      woodMat: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82 }),
      brassMat: new THREE.MeshStandardMaterial({ color: 0xc9a24b, roughness: 0.4, metalness: 0.72 }),
    };
    this.variantCache.set(variant, assets);
    return assets;
  }

  private disposeNode(node: RaiderVisualNode): void {
    this.parentGroup.remove(node.root);
    node.muzzleFlash.dispose();
  }

  private buildNode(raiderId: number): RaiderVisualNode {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const variant = Math.abs(raiderId) % 3;
    const {
      coatMat, rigMat, pantsMat, bootMat, headMat, hoodMat, gloveMat,
      gunMat, bladeMat, rustMat, woodMat, brassMat,
    } = this.getVariantAssets(variant);
    const geoCache = this.boxGeoCache;

    const hitMeshes: THREE.Mesh[] = [];

    // Torso + chest rig + pouches + pack + belt
    const torso = makeWorldBox(0.42, 0.56, 0.24, coatMat, true, geoCache);
    torso.position.set(0, 1.07, 0);
    bodyGroup.add(torso);
    hitMeshes.push(torso);

    const plateRig = makeWorldBox(0.36, 0.36, 0.28, rigMat, false, geoCache);
    plateRig.position.set(0, 1.12, 0.005);
    bodyGroup.add(plateRig);

    for (let p = -1; p <= 1; p++) {
      const pouch = makeWorldBox(0.085, 0.13, 0.055, rigMat, false, geoCache);
      pouch.position.set(p * 0.105, 1.01, 0.155);
      bodyGroup.add(pouch);
    }

    const pack = makeWorldBox(0.30, 0.38, 0.15, rigMat, false, geoCache);
    pack.position.set(0, 1.12, -0.18);
    bodyGroup.add(pack);

    const belt = makeWorldBox(0.44, 0.075, 0.265, bootMat, false, geoCache);
    belt.position.set(0, 0.81, 0);
    bodyGroup.add(belt);

    // Separate Head Pivot at neck base (single draw call via packed 48x32 head atlas!)
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.37, 0);
    bodyGroup.add(headPivot);

    const head = new THREE.Mesh(this.headGeo, headMat);
    head.position.set(0, 0.135, 0);
    head.castShadow = true;
    head.receiveShadow = true;
    headPivot.add(head);
    hitMeshes.push(head);

    // Menacing makeshift raider scrap armor: spiked pauldrons, welded chest plate & bandolier
    const scrapChest = makeWorldBox(0.30, 0.22, 0.045, rustMat, false, geoCache);
    scrapChest.position.set(0, 1.15, 0.145);
    const bandolier = makeWorldBox(0.06, 0.50, 0.26, brassMat, false, geoCache);
    bandolier.position.set(0.02, 1.12, 0.015);
    bandolier.rotation.z = -0.52;
    bodyGroup.add(scrapChest, bandolier);

    const pauldronL = makeWorldBox(0.19, 0.11, 0.20, rustMat, false, geoCache);
    pauldronL.position.set(-0.29, 1.33, 0);
    pauldronL.rotation.z = 0.22;
    const spike1 = makeWorldBox(0.032, 0.11, 0.032, bladeMat, false, geoCache);
    spike1.position.set(-0.33, 1.42, 0.04);
    spike1.rotation.z = 0.35;
    const spike2 = makeWorldBox(0.032, 0.095, 0.032, bladeMat, false, geoCache);
    spike2.position.set(-0.33, 1.41, -0.05);
    spike2.rotation.z = 0.35;
    bodyGroup.add(pauldronL, spike1, spike2);

    if (variant === 1) {
      const helmet = makeWorldBox(0.30, 0.14, 0.30, rustMat, false, geoCache);
      helmet.position.set(0, 0.25, -0.01);
      const visorBand = makeWorldBox(0.31, 0.045, 0.10, gunMat, false, geoCache);
      visorBand.position.set(0, 0.20, 0.12);
      headPivot.add(helmet, visorBand);
    } else if (variant === 2) {
      const pauldronR = makeWorldBox(0.18, 0.11, 0.19, rustMat, false, geoCache);
      pauldronR.position.set(0.29, 1.33, 0);
      pauldronR.rotation.z = -0.22;
      const rSpike = makeWorldBox(0.032, 0.10, 0.032, bladeMat, false, geoCache);
      rSpike.position.set(0.33, 1.41, 0);
      rSpike.rotation.z = -0.35;
      bodyGroup.add(pauldronR, rSpike);
    } else {
      const mohawk = makeWorldBox(0.045, 0.095, 0.25, hoodMat, false, geoCache);
      mohawk.position.set(0, 0.31, -0.01);
      headPivot.add(mohawk);
    }

    // Articulated Left Arm (anatomical left = +X when facing +Z): shoulder -> upper -> elbow -> forearm -> glove
    const leftArm = new THREE.Group();
    leftArm.position.set(0.28, 1.28, 0);
    const lUpper = makeWorldBox(0.135, 0.23, 0.135, coatMat, false, geoCache);
    lUpper.position.set(0, -0.10, 0);
    const leftElbow = new THREE.Group();
    leftElbow.position.set(0, -0.22, 0);
    const lFore = makeWorldBox(0.124, 0.21, 0.124, coatMat, false, geoCache);
    lFore.position.set(0, -0.10, 0);
    const lGlove = makeWorldBox(0.115, 0.11, 0.115, gloveMat, false, geoCache);
    lGlove.position.set(0, -0.22, 0);
    leftElbow.add(lFore, lGlove);
    leftArm.add(lUpper, leftElbow);
    bodyGroup.add(leftArm);
    hitMeshes.push(lUpper, lFore);

    // Articulated Right Arm (anatomical right = -X when facing +Z): shoulder -> upper -> elbow -> forearm -> glove -> weaponMount
    const rightArm = new THREE.Group();
    rightArm.position.set(-0.28, 1.28, 0);
    const rUpper = makeWorldBox(0.135, 0.23, 0.135, coatMat, false, geoCache);
    rUpper.position.set(0, -0.10, 0);
    const rightElbow = new THREE.Group();
    rightElbow.position.set(0, -0.22, 0);
    const rFore = makeWorldBox(0.124, 0.21, 0.124, coatMat, false, geoCache);
    rFore.position.set(0, -0.10, 0);
    const rGlove = makeWorldBox(0.115, 0.11, 0.115, gloveMat, false, geoCache);
    rGlove.position.set(0, -0.22, 0);
    rightElbow.add(rFore, rGlove);
    rightArm.add(rUpper, rightElbow);
    bodyGroup.add(rightArm);
    hitMeshes.push(rUpper, rFore);

    // Weapon mount anchored directly at the anatomical right palm (rotated dynamically so barrels point straight at target!)
    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.02, -0.22, 0.02);
    weaponMount.userData.ignoreRaycast = true;
    rightElbow.add(weaponMount);

    const buildUnifiedWeapon = (key: RaiderWeaponKey, fallbackParts: THREE.Mesh[]) => {
      const shared = instantiateSharedHeldModel(key);
      if (shared) {
        shared.visible = false;
        return shared;
      }
      const g = new THREE.Group();
      for (const p of fallbackParts) g.add(p);
      g.visible = false;
      return g;
    };

    const akmGroup = buildUnifiedWeapon('akm', []);
    const leverGroup = buildUnifiedWeapon('lever', []);
    const smgGroup = buildUnifiedWeapon('smg', []);
    const shotgunGroup = buildUnifiedWeapon('shotgun', []);
    const pistolGroup = buildUnifiedWeapon('pistol', []);
    const batGroup = buildUnifiedWeapon('bat', []);
    const macheteGroup = buildUnifiedWeapon('machete', []);
    const pipeGroup = buildUnifiedWeapon('pipe', []);
    const axeGroup = buildUnifiedWeapon('axe', []);

    const weaponGroups: Record<RaiderWeaponKey, THREE.Group> = {
      akm: akmGroup, lever: leverGroup, smg: smgGroup, shotgun: shotgunGroup,
      pistol: pistolGroup, bat: batGroup, machete: macheteGroup, pipe: pipeGroup, axe: axeGroup,
    };
    weaponMount.add(akmGroup, leverGroup, smgGroup, shotgunGroup, pistolGroup, batGroup, macheteGroup, pipeGroup, axeGroup);

    const muzzleFlash = new BillboardMuzzleFlash(0.46, 12);
    muzzleFlash.sprite.position.set(0, 0.04, 0.72);
    weaponMount.add(muzzleFlash.sprite);

    // Articulated Legs: hip -> thigh -> knee -> shin + tactical boots
    const buildLeg = (sideX: number) => {
      const leg = new THREE.Group();
      leg.position.set(sideX, 0.78, 0);
      const thigh = makeWorldBox(0.165, 0.30, 0.165, pantsMat, false, geoCache);
      thigh.position.set(0, -0.15, 0);
      const kneePad = makeWorldBox(0.175, 0.10, 0.055, rigMat, false, geoCache);
      kneePad.position.set(0, -0.29, 0.078);
      const knee = new THREE.Group();
      knee.position.set(0, -0.30, 0);
      const shin = makeWorldBox(0.158, 0.27, 0.158, pantsMat, false, geoCache);
      shin.position.set(0, -0.135, 0);
      const boot = makeWorldBox(0.175, 0.22, 0.22, bootMat, false, geoCache);
      boot.position.set(0, -0.37, 0.02);
      knee.add(shin, boot);
      leg.add(thigh, kneePad, knee);
      hitMeshes.push(thigh, shin);
      return { leg, knee };
    };
    const leftLegParts = buildLeg(0.11);
    const rightLegParts = buildLeg(-0.11);
    bodyGroup.add(leftLegParts.leg, rightLegParts.leg);

    // Bloody gore stump caps revealed when limbs or head are dismembered (matched to +X left / -X right)
    const neckStump = createGoreStumpCap(this.stumpAssets, true, 'up');
    neckStump.position.set(0, 1.37, 0);
    const lArmStump = createGoreStumpCap(this.stumpAssets, false, 'right');
    lArmStump.position.set(0.24, 1.28, 0);
    const rArmStump = createGoreStumpCap(this.stumpAssets, false, 'left');
    rArmStump.position.set(-0.24, 1.28, 0);
    const lLegStump = createGoreStumpCap(this.stumpAssets, false, 'down');
    lLegStump.position.set(0.11, 0.78, 0);
    const rLegStump = createGoreStumpCap(this.stumpAssets, false, 'down');
    rLegStump.position.set(-0.11, 0.78, 0);
    bodyGroup.add(neckStump, lArmStump, rArmStump, lLegStump, rLegStump);

    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.set(0, 0.016, 0);
    shadow.userData.ignoreRaycast = true;
    root.add(shadow);

    const alertPip = makeWorldBox(0.09, 0.22, 0.09, this.pipWarnMat, false, geoCache);
    alertPip.position.set(0, 1.96, 0);
    alertPip.visible = false;
    alertPip.userData.ignoreRaycast = true;
    root.add(alertPip);

    this.parentGroup.add(root);
    return {
      root, bodyGroup, headPivot,
      leftArm, leftElbow, rightArm, rightElbow, weaponMount,
      leftLeg: leftLegParts.leg, leftKnee: leftLegParts.knee,
      rightLeg: rightLegParts.leg, rightKnee: rightLegParts.knee,
      neckStump, lArmStump, rArmStump, lLegStump, rLegStump,
      hitMeshes, alertPip, muzzleFlash, weaponGroups, shadow,
      lastFlash: false,
      lastMuzzleActive: false,
    };
  }

  private lastFrameMs = 0;

  sync(
    raiders: RaiderEntity[],
    playerX?: number,
    playerZ?: number,
    sampleGroundY?: (wx: number, wz: number) => number,
  ): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = this.lastFrameMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) * 0.001)) : 0.016;
    this.lastFrameMs = nowMs;
    this.activeIds.clear();
    const hasPlayer = typeof playerX === 'number' && typeof playerZ === 'number';
    const cullDistSq = 105 * 105;
    for (const r of raiders) {
      this.activeIds.add(r.id);
      let node = this.nodes.get(r.id);
      if (!node) {
        node = this.buildNode(r.id);
        this.nodes.set(r.id, node);
      }
      if (hasPlayer) {
        const dx = r.x - playerX;
        const dz = r.z - playerZ;
        if (dx * dx + dz * dz > cullDistSq) {
          node.root.visible = false;
          continue;
        }
      }
      node.root.visible = true;
      node.root.position.set(r.x, r.y, r.z);
      node.root.rotation.y = r.yaw;

      const wCode = r.weaponCode || 'wpn_akm_762';
      let wKey = node.root.userData._cachedWKey as RaiderWeaponKey | undefined;
      if (node.root.userData._cachedWCode !== wCode || !wKey) {
        const wc = wCode.toLowerCase();
        const isMeleeCode = wc.startsWith('melee_') || r.role === 'bat' || r.role === 'machete' || r.role === 'pipe' || r.role === 'axe';
        if (isMeleeCode) {
          wKey = wc.includes('machete') || wc.includes('knife')
            ? 'machete'
            : wc.includes('axe') || wc.includes('hatchet')
              ? 'axe'
              : wc.includes('pipe') || wc.includes('crowbar')
                ? 'pipe'
                : 'bat';
        } else {
          wKey = wc.includes('12ga') || wc.includes('shotgun') || wc.includes('trench') || wc.includes('ksg') || wc.includes('benelli') || wc.includes('saiga') || wc.includes('dbl')
            ? 'shotgun'
            : wc.includes('smg') || wc.includes('mp5') || wc.includes('uzi') || wc.includes('mac10') || wc.includes('ump') || wc.includes('vector') || wc.includes('p90')
              ? 'smg'
              : wc.includes('pistol') || wc.includes('9mm') || wc.includes('revolver') || wc.includes('357') || wc.includes('1911') || wc.includes('22lr') || wc.includes('deagle')
                ? 'pistol'
                : wc.includes('lever') || wc.includes('3030') || wc.includes('3006') || wc.includes('sniper') || wc.includes('m24') || wc.includes('barrett') || wc.includes('svd') || wc.includes('mk14')
                  ? 'lever'
                  : 'akm';
        }
        node.root.userData._cachedWCode = wCode;
        node.root.userData._cachedWKey = wKey;
        for (const k in node.weaponGroups) {
          node.weaponGroups[k as RaiderWeaponKey].visible = k === wKey;
        }
        node.muzzleFlash.sprite.position.z = wKey === 'pistol' ? 0.25 : wKey === 'smg' ? 0.44 : wKey === 'lever' || wKey === 'shotgun' ? 0.78 : 0.72;
      }
      const isMelee = wKey === 'bat' || wKey === 'machete' || wKey === 'pipe' || wKey === 'axe';

      const flash = r.hitFlashTimer > 0;
      if (flash !== node.lastFlash) {
        node.lastFlash = flash;
        for (const m of node.hitMeshes) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const raw of mats) {
            if ('emissive' in raw && raw.emissive && typeof (raw.emissive as THREE.Color).setHex === 'function') {
              const mat = raw as THREE.MeshStandardMaterial;
              mat.emissive.setHex(flash ? 0xf2e4d0 : 0x000000);
              mat.emissiveIntensity = flash ? 0.65 : 0;
            }
          }
        }
      }

      // Reflect severed gore limbs immediately on both alive and settled dead raiders
      const sev = r.severedLimbs;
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

      if (!r.alive) {
        let rg = node.ragdoll;
        if (!rg) {
          const alreadyLongDead = r.koTimer > 2.2;
          rg = createHumanoidRagdoll(
            r.id,
            r.yaw,
            r.deathImpulseX ?? 0,
            r.deathImpulseZ ?? 0,
            r.stumbleZone === 'head' ? 'head' : r.stumbleZone === 'limbs' ? 'limb' : 'torso',
            alreadyLongDead,
            false,
            1.15,
          );
          node.ragdoll = rg;
          if (alreadyLongDead) {
            const slope = sampleBodySlope(
              r.x, r.y, r.z, r.yaw,
              rg.x, rg.z, 0, Math.sin(rg.rx) >= 0 ? 1 : -1,
              0.68, 0.28, sampleGroundY,
            );
            rg.y = slope.floorDeltaY + rg.restOffsetY;
            rg.slopePitch = slope.slopePitch;
            rg.slopeRoll = slope.slopeRoll;
            node.bodyGroup.rotation.set(rg.rx + rg.slopePitch * 0.85, rg.yawOffset, rg.rz + rg.slopeRoll * 0.65);
            node.bodyGroup.position.set(rg.x, rg.y, rg.z);
            node.headPivot.rotation.set(rg.headPitch, rg.headYaw, -rg.dirSign * 0.16);
            node.leftArm.rotation.set(-0.32 * rg.fallBack, 0, rg.splayL);
            node.leftElbow.rotation.set(rg.elbowL, 0, 0);
            node.rightArm.rotation.set(-0.5 * rg.fallBack, 0, -rg.splayR);
            node.rightElbow.rotation.set(rg.elbowR, 0, 0);
            node.leftLeg.rotation.set(0.12, 0, 0.16);
            node.leftKnee.rotation.set(rg.kneeL, 0, 0);
            node.rightLeg.rotation.set(-0.1, 0, -0.22);
            node.rightKnee.rotation.set(rg.kneeR, 0, 0);
            snapShadowPlaneToGround(
              node.shadow, r.x, r.y, r.z, r.yaw,
              rg.x, rg.z + Math.sin(rg.rx) * 0.68,
              1.18, 2.05, -rg.rz, sampleGroundY,
            );
          }
        }
        node.alertPip.visible = false;
        node.muzzleFlash.sprite.visible = false;
        node.lastMuzzleActive = false;

        const slope = sampleBodySlope(
          r.x, r.y, r.z, r.yaw,
          rg.x, rg.z, 0, Math.sin(rg.rx) >= 0 ? 1 : -1,
          0.68, 0.28, sampleGroundY,
        );
        if (rg.settled) {
          const flushY = slope.floorDeltaY + rg.restOffsetY;
          if (Math.abs(node.bodyGroup.position.y - flushY) > 0.025) {
            rg.y = flushY;
            rg.slopePitch = slope.slopePitch;
            rg.slopeRoll = slope.slopeRoll;
            node.bodyGroup.position.y = flushY;
            node.bodyGroup.rotation.set(rg.rx + rg.slopePitch * 0.85, rg.yawOffset, rg.rz + rg.slopeRoll * 0.65);
          }
          continue;
        }

        const { poseE } = stepHumanoidRagdoll(rg, dt, slope.floorDeltaY, slope.slopePitch, slope.slopeRoll);
        node.bodyGroup.rotation.set(rg.rx + rg.slopePitch * 0.85 * poseE, rg.yawOffset * poseE, rg.rz + rg.slopeRoll * 0.65 * poseE);
        node.bodyGroup.position.set(rg.x, rg.y, rg.z);
        node.headPivot.rotation.set(rg.headPitch * poseE, rg.headYaw * poseE, -rg.dirSign * 0.16 * poseE);
        node.leftArm.rotation.set(-0.32 * rg.fallBack * poseE, 0, rg.splayL * poseE);
        node.leftElbow.rotation.set(rg.elbowL * poseE, 0, 0);
        node.rightArm.rotation.set(-0.5 * rg.fallBack * poseE, 0, -rg.splayR * poseE);
        node.rightElbow.rotation.set(rg.elbowR * poseE, 0, 0);
        node.leftLeg.rotation.set(0.12 * poseE, 0, 0.16 * poseE);
        node.leftKnee.rotation.set(rg.kneeL * poseE, 0, 0);
        node.rightLeg.rotation.set(-0.1 * poseE, 0, -0.22 * poseE);
        node.rightKnee.rotation.set(rg.kneeR * poseE, 0, 0);
        snapShadowPlaneToGround(
          node.shadow, r.x, r.y, r.z, r.yaw,
          rg.x, rg.z + Math.sin(rg.rx) * 0.68,
          0.95 + 0.23 * poseE, 0.95 + 1.1 * poseE, -rg.rz, sampleGroundY,
        );
        continue;
      }
      if (node.ragdoll) node.ragdoll = undefined;

      const inCover = Boolean(r.inCover);
      const fireFlash = !isMelee && (r.muzzleFlashTimer ?? 0) > 0;
      const swingT = r.meleeSwingTimer ?? 0;
      const stumble = r.stumbleTimer > 0 ? Math.sin(r.stumbleTimer * 24) * 0.22 * r.stumbleTimer : 0;
      if (fireFlash && !node.lastMuzzleActive) {
        const sMult = wKey === 'shotgun' ? 1.38 : wKey === 'pistol' ? 0.78 : wKey === 'smg' ? 0.88 : 1.05;
        node.muzzleFlash.trigger(sMult, 0.068);
      } else if (!fireFlash) {
        node.muzzleFlash.sprite.visible = false;
      }
      node.lastMuzzleActive = fireFlash;
      node.bodyGroup.rotation.set(
        (inCover ? 0.16 : 0) + (r.stumbleZone === 'head' ? -stumble * 1.4 : stumble),
        0,
        r.stumbleZone === 'limbs' ? stumble * 1.3 : 0,
      );
      node.bodyGroup.position.set(0, inCover ? -0.18 : 0, 0);
      snapShadowPlaneToGround(node.shadow, r.x, r.y, r.z, r.yaw, 0, 0, 1, 1, 0, sampleGroundY);

      const spd = Math.sqrt(r.vx * r.vx + r.vz * r.vz);
      const isSprint = spd > 3.2;
      const moveWeight = Math.min(1, spd / 1.9);
      const organicW = (v: number, p = 0.78) => Math.sign(v) * Math.pow(Math.abs(v), p);
      const s = organicW(Math.sin(r.stridePhase), isSprint ? 0.72 : 0.8) * moveWeight;
      const liftL = Math.pow(Math.max(0, Math.cos(r.stridePhase - 0.42)), 1.2) * moveWeight;
      const liftR = Math.pow(Math.max(0, -Math.cos(r.stridePhase - 0.42)), 1.2) * moveWeight;
      const doubleBob = (1 - Math.cos(r.stridePhase * 2)) * moveWeight;
      const aiming = r.state === 'combat' || r.state === 'suspicious';
      const aimPitch = Math.max(-0.45, Math.min(0.45, r.pitch ?? 0));

      const gait = spd > 0.2
        ? computeDirectionalGait({
            vx: r.vx,
            vz: r.vz,
            meshYaw: r.yaw,
            stridePhase: r.stridePhase,
            isSprint,
            isCrouch: inCover,
          })
        : null;

      node.bodyGroup.rotation.set(
        (inCover ? 0.24 : gait ? gait.torsoLeanX * moveWeight : 0) + (r.stumbleZone === 'head' ? -stumble * 1.4 : stumble),
        0,
        (r.stumbleZone === 'limbs' ? stumble * 1.3 : 0) + (gait ? gait.torsoLeanZ * moveWeight : 0),
      );
      node.bodyGroup.position.set(0, (inCover ? -0.26 : 0) + doubleBob * (isSprint ? 0.04 : 0.022), 0);

      // Clamped natural head tracking (zero owl necks!)
      const headLookYaw = aiming ? 0 : Math.max(-1.02, Math.min(1.02, Math.sin(r.stridePhase * 0.35 + r.id) * 0.28));
      node.headPivot.rotation.set(aiming ? -aimPitch * 0.75 : 0, headLookYaw, 0);

      if (r.isSwimming) {
        const swL = organicW(Math.sin(r.stridePhase * 1.6), 0.82);
        const swR = organicW(Math.sin(r.stridePhase * 1.6 + Math.PI), 0.82);
        node.bodyGroup.rotation.x = 0.62;
        node.bodyGroup.position.y = Math.sin(r.stridePhase * 0.9) * 0.055;
        node.leftLeg.rotation.set(swL * 0.56 + 0.16, 0, 0);
        node.leftKnee.rotation.set(0.24 + Math.max(0, -swL) * 0.44, 0, 0);
        node.rightLeg.rotation.set(swR * 0.56 + 0.16, 0, 0);
        node.rightKnee.rotation.set(0.24 + Math.max(0, -swR) * 0.44, 0, 0);
        node.leftArm.rotation.set(-1.4 + swL * 0.82, 0, -0.28);
        node.leftElbow.rotation.set(-0.45, 0, 0);
        node.rightArm.rotation.set(-1.25 - (aiming ? aimPitch : 0), 0, 0);
        node.rightElbow.rotation.set(-0.18, 0, 0);
        node.weaponMount.rotation.set(1.43, 0, 0);
      } else {
        if (gait) {
          node.leftLeg.rotation.set((inCover ? -0.50 : 0) + gait.legPitchL * moveWeight, gait.torsoYawOffset * moveWeight, gait.legRollL * moveWeight);
          node.leftKnee.rotation.set((inCover ? 0.92 : 0.08) + gait.kneeBendL * moveWeight, 0, 0);
          node.rightLeg.rotation.set((inCover ? -0.44 : 0) + gait.legPitchR * moveWeight, gait.torsoYawOffset * moveWeight, gait.legRollR * moveWeight);
          node.rightKnee.rotation.set((inCover ? 0.84 : 0.08) + gait.kneeBendR * moveWeight, 0, 0);
        } else {
          const legAmp = isSprint ? 0.78 : inCover ? 0.42 : 0.54;
          node.leftLeg.rotation.set((inCover ? -0.54 : 0) + s * legAmp, 0, 0);
          node.leftKnee.rotation.set((inCover ? 0.92 : 0.08) + liftL * (isSprint ? 1.02 : 0.64), 0, 0);
          node.rightLeg.rotation.set((inCover ? -0.48 : 0) - s * legAmp, 0, 0);
          node.rightKnee.rotation.set((inCover ? 0.84 : 0.08) + liftR * (isSprint ? 1.02 : 0.64), 0, 0);
        }

        const blockT = r.blockingTimer ?? 0;
        if (blockT > 0 && isMelee) {
          node.bodyGroup.rotation.x += 0.15;
          node.rightArm.rotation.set(-1.42, 0.38, -0.36);
          node.rightElbow.rotation.set(-1.14, 0, 0);
          node.weaponMount.rotation.set(0.4, 0.22, 0.58);
          node.leftArm.rotation.set(-1.46, -0.32, 0.22);
          node.leftElbow.rotation.set(-1.2, 0, 0);
        } else if (isMelee) {
          if (swingT > 0) {
            const p = Math.max(0, Math.min(1, 1 - swingT / 0.34));
            if (p < 0.32) {
              const w = p / 0.32;
              node.rightArm.rotation.set(-0.9 - w * 1.48, 0.16 + w * 0.24, 0.18 * w);
              node.rightElbow.rotation.set(-0.4 - w * 0.38, 0, 0);
              node.bodyGroup.rotation.y = w * 0.22;
            } else {
              const f = (p - 0.32) / 0.68;
              node.rightArm.rotation.set(-2.38 + f * 2.58, 0.4 - f * 0.68, 0.18 - f * 0.32);
              node.rightElbow.rotation.set(-0.78 + f * 0.58, 0, 0);
              node.bodyGroup.rotation.y = 0.22 - f * 0.44;
              node.bodyGroup.rotation.x += Math.sin(f * Math.PI) * 0.2;
            }
            node.weaponMount.rotation.set(0.55, 0, 0);
            node.leftArm.rotation.set(-0.62, -0.16, -0.16);
            node.leftElbow.rotation.set(-0.64, 0, 0);
          } else {
            node.rightArm.rotation.set(-0.44 - s * (isSprint ? 0.42 : 0.24), 0, 0.06);
            node.rightElbow.rotation.set(isSprint ? -0.78 : -0.58, 0, 0);
            node.weaponMount.rotation.set(0.75, 0, 0);
            node.leftArm.rotation.set(s * (isSprint ? 0.72 : 0.34) - 0.25, -0.12, -0.14);
            node.leftElbow.rotation.set((isSprint ? -0.78 : -0.52) - Math.abs(s) * 0.16, 0, 0);
          }
        } else if (aiming) {
          const recoilLift = fireFlash ? -0.22 : 0;
          node.rightArm.rotation.set(-1.25 - aimPitch + recoilLift, 0.04, 0);
          node.rightElbow.rotation.set(-0.18 + (fireFlash ? -0.08 : 0), 0, 0);
          node.weaponMount.rotation.set(1.43 + (fireFlash ? 0.06 : 0), 0, 0);
          node.bodyGroup.rotation.x += fireFlash ? -0.06 : 0;

          const isTwoHand = wKey !== 'pistol';
          node.leftArm.rotation.set(isTwoHand ? -1.16 - aimPitch + recoilLift * 0.65 : -0.45, isTwoHand ? 0.34 : 0, isTwoHand ? -0.32 : -0.14);
          node.leftElbow.rotation.set(isTwoHand ? -0.28 : -0.45, 0, 0);
        } else {
          node.rightArm.rotation.set(-0.24 - s * (isSprint ? 0.24 : 0.10), 0.12, 0.04);
          node.rightElbow.rotation.set(isSprint ? -0.68 : -0.42, 0, 0);
          node.weaponMount.rotation.set(0.92, -0.18, 0);
          node.leftArm.rotation.set(s * (isSprint ? 0.64 : 0.32) - 0.14, 0, -0.1);
          node.leftElbow.rotation.set(isSprint ? -0.72 : -0.28, 0, 0);
        }
      }

      node.alertPip.visible = r.detectionMeter > 0.15;
      if (node.alertPip.visible) {
        node.alertPip.material = r.state === 'combat' ? this.pipCombatMat : this.pipWarnMat;
      }
    }

    for (const [id, node] of this.nodes.entries()) {
      if (!this.activeIds.has(id)) {
        this.disposeNode(node);
        this.nodes.delete(id);
      }
    }
  }

  getWorldBounds(id: number, out: THREE.Box3): boolean {
    const node = this.nodes.get(id);
    if (!node || !node.root.visible) return false;
    node.bodyGroup.updateWorldMatrix(true, true);
    out.setFromObject(node.bodyGroup);
    return !out.isEmpty();
  }

  raycastEntityRig(
    id: number,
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
    id: number,
    worldIx: number,
    worldIy: number,
    worldIz: number,
    zone: 'head' | 'torso' | 'limbs' = 'torso',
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
    );
  }

  getAttachGroup(id: number): THREE.Object3D | null {
    const node = this.nodes.get(id);
    return node ? (node.bodyGroup ?? node.root) : null;
  }

  dispose(): void {
    for (const node of this.nodes.values()) {
      this.disposeNode(node);
    }
    this.nodes.clear();
    this.activeIds.clear();
    for (const assets of this.variantCache.values()) {
      for (const t of assets.textures) t.dispose();
      assets.coatMat.dispose();
      assets.rigMat.dispose();
      assets.pantsMat.dispose();
      assets.bootMat.dispose();
      assets.headMat.dispose();
      assets.hoodMat.dispose();
      assets.gloveMat.dispose();
      assets.gunMat.dispose();
      assets.bladeMat.dispose();
      assets.rustMat.dispose();
      assets.woodMat.dispose();
      assets.brassMat.dispose();
    }
    this.variantCache.clear();
    for (const g of this.boxGeoCache.values()) g.dispose();
    this.boxGeoCache.clear();
    this.headGeo.dispose();
    this.stumpAssets.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.flashMat.dispose();
    this.pipWarnMat.dispose();
    this.pipCombatMat.dispose();
  }
}