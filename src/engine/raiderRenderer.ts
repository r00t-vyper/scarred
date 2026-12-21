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

type RaiderWeaponKey = 'akm' | 'lever' | 'smg' | 'shotgun' | 'pistol' | 'bat' | 'machete' | 'pipe' | 'axe';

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
  hitMeshes: THREE.Mesh[];
  alertPip: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  weaponGroups: Record<RaiderWeaponKey, THREE.Group>;
  shadow: THREE.Mesh;
  ownedTextures: THREE.CanvasTexture[];
  ownedMaterials: THREE.Material[];
  ownedGeos: THREE.BufferGeometry[];
  lastFlash: boolean;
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
  geoOut?: THREE.BufferGeometry[],
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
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
  if (geoOut) geoOut.push(geo);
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
  private readonly nodes = new Map<number, RaiderVisualNode>();
  private readonly activeIds = new Set<number>();

  constructor(scene: THREE.Scene) {
    scene.add(this.parentGroup);
  }

  private disposeNode(node: RaiderVisualNode): void {
    this.parentGroup.remove(node.root);
    for (const t of node.ownedTextures) t.dispose();
    for (const m of node.ownedMaterials) m.dispose();
    for (const g of node.ownedGeos) g.dispose();
    node.ownedTextures.length = 0;
    node.ownedMaterials.length = 0;
    node.ownedGeos.length = 0;
  }

  private buildNode(raiderId: number): RaiderVisualNode {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const ownedTextures: THREE.CanvasTexture[] = [];
    const ownedMaterials: THREE.Material[] = [];
    const ownedGeos: THREE.BufferGeometry[] = [];
    const trackMat = <T extends THREE.Material>(m: T): T => {
      ownedMaterials.push(m);
      return m;
    };

    const variant = Math.abs(raiderId) % 3;
    const seed = raiderId * 79 + 13;

    const coatBase = variant === 0 ? 0x524234 : variant === 1 ? 0x434d3a : 0x35373c;
    const coatAccent = variant === 0 ? 0x2f251d : variant === 1 ? 0x2c3326 : 0x5c4230;
    const rigBase = variant === 0 ? 0x382c22 : variant === 1 ? 0x3a3e34 : 0x453b32;
    const pantsBase = variant === 0 ? 0x343a44 : variant === 1 ? 0x3d4436 : 0x2c2e34;

    const coatTex = makeRaiderClothTex(coatBase, coatAccent, seed + 1, variant === 1 ? 'camo' : variant === 2 ? 'leather' : 'canvas');
    const rigTex = makeRaiderClothTex(rigBase, 0x22201d, seed + 2, 'rig');
    const pantsTex = makeRaiderClothTex(pantsBase, 0x242822, seed + 3, variant === 1 ? 'camo' : 'canvas');
    const bootTex = makeRaiderClothTex(0x282320, 0x181513, seed + 4, 'leather');
    const faceTex = makeRaiderFaceTex(variant, seed + 5);
    const hoodTex = makeRaiderClothTex(variant === 1 ? 0x3a4234 : 0x2d2825, 0x1d1a18, seed + 6, 'canvas');
    const gunTex = makeRaiderClothTex(0x2c3035, 0x181a1c, seed + 7, 'metal');
    const bladeTex = makeRaiderClothTex(0x7c848c, 0x4a4f54, seed + 11, 'metal');
    const rustTex = makeRaiderClothTex(0x6c4230, 0x3d241a, seed + 17, 'metal');
    const woodTex = makeRaiderClothTex(0x7a5230, 0x4a2e1a, seed + 8, 'leather');
    ownedTextures.push(coatTex, rigTex, pantsTex, bootTex, faceTex, hoodTex, gunTex, bladeTex, rustTex, woodTex);

    const coatMat = trackMat(new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.86 }));
    const rigMat = trackMat(new THREE.MeshStandardMaterial({ map: rigTex, roughness: 0.8 }));
    const pantsMat = trackMat(new THREE.MeshStandardMaterial({ map: pantsTex, roughness: 0.9 }));
    const bootMat = trackMat(new THREE.MeshStandardMaterial({ map: bootTex, roughness: 0.88 }));
    const faceMat = trackMat(new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.84 }));
    const hoodMat = trackMat(new THREE.MeshStandardMaterial({ map: hoodTex, roughness: 0.9 }));
    const gloveMat = trackMat(new THREE.MeshStandardMaterial({ map: bootTex, roughness: 0.88 }));
    const gunMat = trackMat(new THREE.MeshStandardMaterial({ map: gunTex, roughness: 0.48, metalness: 0.65 }));
    const bladeMat = trackMat(new THREE.MeshStandardMaterial({ map: bladeTex, roughness: 0.36, metalness: 0.72 }));
    const rustMat = trackMat(new THREE.MeshStandardMaterial({ map: rustTex, roughness: 0.74, metalness: 0.48 }));
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82 }));
    const brassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc9a24b, roughness: 0.4, metalness: 0.72 }));

    const hitMeshes: THREE.Mesh[] = [];

    // Torso + chest rig + pouches + pack + belt
    const torso = makeWorldBox(0.42, 0.56, 0.24, coatMat, true, ownedGeos);
    torso.position.set(0, 1.07, 0);
    bodyGroup.add(torso);
    hitMeshes.push(torso);

    const plateRig = makeWorldBox(0.36, 0.36, 0.28, rigMat, false, ownedGeos);
    plateRig.position.set(0, 1.12, 0.005);
    bodyGroup.add(plateRig);

    for (let p = -1; p <= 1; p++) {
      const pouch = makeWorldBox(0.085, 0.13, 0.055, rigMat, false, ownedGeos);
      pouch.position.set(p * 0.105, 1.01, 0.155);
      bodyGroup.add(pouch);
    }

    const pack = makeWorldBox(0.30, 0.38, 0.15, rigMat, false, ownedGeos);
    pack.position.set(0, 1.12, -0.18);
    bodyGroup.add(pack);

    const belt = makeWorldBox(0.44, 0.075, 0.265, bootMat, false, ownedGeos);
    belt.position.set(0, 0.81, 0);
    bodyGroup.add(belt);

    // Separate Head Pivot at neck base for natural clamped tracking (no owl necks!)
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.37, 0);
    bodyGroup.add(headPivot);

    const headGeo = new THREE.BoxGeometry(0.25, 0.27, 0.25);
    ownedGeos.push(headGeo);
    const head = new THREE.Mesh(headGeo, [hoodMat, hoodMat, hoodMat, hoodMat, faceMat, hoodMat]);
    head.position.set(0, 0.135, 0);
    head.castShadow = true;
    head.receiveShadow = true;
    headPivot.add(head);
    hitMeshes.push(head);

    if (variant === 1) {
      const helmet = makeWorldBox(0.29, 0.13, 0.29, hoodMat, false, ownedGeos);
      helmet.position.set(0, 0.245, -0.01);
      headPivot.add(helmet);
    } else if (variant === 2) {
      const pauldron = makeWorldBox(0.18, 0.12, 0.19, rigMat, false, ownedGeos);
      pauldron.position.set(-0.29, 1.32, 0);
      bodyGroup.add(pauldron);
    }

    // Articulated Left Arm: shoulder -> upper -> elbow -> forearm -> glove
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.28, 1.28, 0);
    const lUpper = makeWorldBox(0.135, 0.23, 0.135, coatMat, false, ownedGeos);
    lUpper.position.set(0, -0.10, 0);
    const leftElbow = new THREE.Group();
    leftElbow.position.set(0, -0.22, 0);
    const lFore = makeWorldBox(0.124, 0.21, 0.124, coatMat, false, ownedGeos);
    lFore.position.set(0, -0.10, 0);
    const lGlove = makeWorldBox(0.115, 0.11, 0.115, gloveMat, false, ownedGeos);
    lGlove.position.set(0, -0.22, 0);
    leftElbow.add(lFore, lGlove);
    leftArm.add(lUpper, leftElbow);
    bodyGroup.add(leftArm);
    hitMeshes.push(lUpper, lFore);

    // Articulated Right Arm: shoulder -> upper -> elbow -> forearm -> glove -> weaponMount
    const rightArm = new THREE.Group();
    rightArm.position.set(0.28, 1.28, 0);
    const rUpper = makeWorldBox(0.135, 0.23, 0.135, coatMat, false, ownedGeos);
    rUpper.position.set(0, -0.10, 0);
    const rightElbow = new THREE.Group();
    rightElbow.position.set(0, -0.22, 0);
    const rFore = makeWorldBox(0.124, 0.21, 0.124, coatMat, false, ownedGeos);
    rFore.position.set(0, -0.10, 0);
    const rGlove = makeWorldBox(0.115, 0.11, 0.115, gloveMat, false, ownedGeos);
    rGlove.position.set(0, -0.22, 0);
    rightElbow.add(rFore, rGlove);
    rightArm.add(rUpper, rightElbow);
    bodyGroup.add(rightArm);
    hitMeshes.push(rUpper, rFore);

    // Weapon mount anchored directly at the palm (rotated dynamically so barrels point straight at target!)
    const weaponMount = new THREE.Group();
    weaponMount.position.set(-0.02, -0.22, 0.02);
    rightElbow.add(weaponMount);

    const makeGun = (parts: THREE.Mesh[]) => {
      const g = new THREE.Group();
      for (const p of parts) g.add(p);
      g.visible = false;
      return g;
    };

    const akRec = makeWorldBox(0.056, 0.085, 0.24, gunMat, false, ownedGeos);
    akRec.position.set(0, 0.03, 0.12);
    const akBar = makeWorldBox(0.036, 0.04, 0.48, gunMat, false, ownedGeos);
    akBar.position.set(0, 0.04, 0.44);
    const akHand = makeWorldBox(0.05, 0.06, 0.22, woodMat, false, ownedGeos);
    akHand.position.set(0, 0.025, 0.30);
    const akMag = makeWorldBox(0.038, 0.16, 0.065, gunMat, false, ownedGeos);
    akMag.position.set(0, -0.07, 0.18);
    akMag.rotation.x = 0.22;
    const akStock = makeWorldBox(0.052, 0.10, 0.25, woodMat, false, ownedGeos);
    akStock.position.set(0, 0.0, -0.10);
    const akmGroup = makeGun([akRec, akBar, akHand, akMag, akStock]);

    const lvRec = makeWorldBox(0.052, 0.075, 0.20, gunMat, false, ownedGeos);
    lvRec.position.set(0, 0.03, 0.10);
    const lvBar = makeWorldBox(0.03, 0.032, 0.56, gunMat, false, ownedGeos);
    lvBar.position.set(0, 0.04, 0.44);
    const lvTube = makeWorldBox(0.026, 0.026, 0.46, gunMat, false, ownedGeos);
    lvTube.position.set(0, 0.015, 0.38);
    const lvLoop = makeWorldBox(0.025, 0.07, 0.10, brassMat, false, ownedGeos);
    lvLoop.position.set(0, -0.03, 0.04);
    const lvStock = makeWorldBox(0.048, 0.095, 0.27, woodMat, false, ownedGeos);
    lvStock.position.set(0, 0.0, -0.12);
    const leverGroup = makeGun([lvRec, lvBar, lvTube, lvLoop, lvStock]);

    const smgRec = makeWorldBox(0.058, 0.09, 0.24, gunMat, false, ownedGeos);
    smgRec.position.set(0, 0.03, 0.10);
    const smgBar = makeWorldBox(0.038, 0.04, 0.22, gunMat, false, ownedGeos);
    smgBar.position.set(0, 0.04, 0.30);
    const smgMag = makeWorldBox(0.034, 0.15, 0.05, gunMat, false, ownedGeos);
    smgMag.position.set(0, -0.06, 0.17);
    const smgStock = makeWorldBox(0.036, 0.06, 0.18, gunMat, false, ownedGeos);
    smgStock.position.set(0, 0.02, -0.08);
    const smgGroup = makeGun([smgRec, smgBar, smgMag, smgStock]);

    const sgRec = makeWorldBox(0.06, 0.085, 0.22, gunMat, false, ownedGeos);
    sgRec.position.set(0, 0.03, 0.10);
    const sgBar = makeWorldBox(0.044, 0.046, 0.56, gunMat, false, ownedGeos);
    sgBar.position.set(0, 0.045, 0.45);
    const sgPump = makeWorldBox(0.058, 0.062, 0.22, woodMat, false, ownedGeos);
    sgPump.position.set(0, 0.01, 0.34);
    const sgStock = makeWorldBox(0.056, 0.105, 0.26, woodMat, false, ownedGeos);
    sgStock.position.set(0, 0.0, -0.11);
    const shotgunGroup = makeGun([sgRec, sgBar, sgPump, sgStock]);

    const pSlide = makeWorldBox(0.038, 0.055, 0.18, gunMat, false, ownedGeos);
    pSlide.position.set(0, 0.045, 0.12);
    const pGrip = makeWorldBox(0.034, 0.10, 0.05, woodMat, false, ownedGeos);
    pGrip.position.set(0, -0.02, 0.02);
    const pistolGroup = makeGun([pSlide, pGrip]);

    // Melee Weapons anchored along +Z outward from fist
    const batShaft = makeWorldBox(0.045, 0.045, 0.26, woodMat, false, ownedGeos);
    batShaft.position.set(0, 0, 0.10);
    const batBarrel = makeWorldBox(0.068, 0.068, 0.44, woodMat, false, ownedGeos);
    batBarrel.position.set(0, 0, 0.44);
    const batGroup = makeGun([batShaft, batBarrel]);

    const machHilt = makeWorldBox(0.036, 0.052, 0.15, woodMat, false, ownedGeos);
    machHilt.position.set(0, 0, 0.04);
    const machBlade = makeWorldBox(0.018, 0.072, 0.48, bladeMat, false, ownedGeos);
    machBlade.position.set(0, 0.01, 0.34);
    const macheteGroup = makeGun([machHilt, machBlade]);

    const pipeShaft = makeWorldBox(0.042, 0.042, 0.62, rustMat, false, ownedGeos);
    pipeShaft.position.set(0, 0, 0.26);
    const pipeValve = makeWorldBox(0.075, 0.075, 0.08, rustMat, false, ownedGeos);
    pipeValve.position.set(0, 0, 0.56);
    const pipeGroup = makeGun([pipeShaft, pipeValve]);

    const axeHandle = makeWorldBox(0.042, 0.052, 0.68, woodMat, false, ownedGeos);
    axeHandle.position.set(0, 0, 0.28);
    const axeHead = makeWorldBox(0.03, 0.18, 0.14, bladeMat, false, ownedGeos);
    axeHead.position.set(0, 0.07, 0.56);
    const axeGroup = makeGun([axeHandle, axeHead]);

    const weaponGroups: Record<RaiderWeaponKey, THREE.Group> = {
      akm: akmGroup, lever: leverGroup, smg: smgGroup, shotgun: shotgunGroup,
      pistol: pistolGroup, bat: batGroup, machete: macheteGroup, pipe: pipeGroup, axe: axeGroup,
    };
    weaponMount.add(akmGroup, leverGroup, smgGroup, shotgunGroup, pistolGroup, batGroup, macheteGroup, pipeGroup, axeGroup);

    const flashMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    const muzzleFlash = makeWorldBox(0.11, 0.11, 0.18, flashMat, false, ownedGeos);
    muzzleFlash.position.set(0, 0.04, 0.72);
    muzzleFlash.visible = false;
    weaponMount.add(muzzleFlash);

    // Articulated Legs: hip -> thigh -> knee -> shin + tactical boots
    const buildLeg = (sideX: number) => {
      const leg = new THREE.Group();
      leg.position.set(sideX, 0.78, 0);
      const thigh = makeWorldBox(0.165, 0.30, 0.165, pantsMat, false, ownedGeos);
      thigh.position.set(0, -0.15, 0);
      const kneePad = makeWorldBox(0.175, 0.10, 0.055, rigMat, false, ownedGeos);
      kneePad.position.set(0, -0.29, 0.078);
      const knee = new THREE.Group();
      knee.position.set(0, -0.30, 0);
      const shin = makeWorldBox(0.158, 0.27, 0.158, pantsMat, false, ownedGeos);
      shin.position.set(0, -0.135, 0);
      const boot = makeWorldBox(0.175, 0.22, 0.22, bootMat, false, ownedGeos);
      boot.position.set(0, -0.37, 0.02);
      knee.add(shin, boot);
      leg.add(thigh, kneePad, knee);
      hitMeshes.push(thigh, shin);
      return { leg, knee };
    };
    const leftLegParts = buildLeg(-0.11);
    const rightLegParts = buildLeg(0.11);
    bodyGroup.add(leftLegParts.leg, rightLegParts.leg);

    const shadowGeo = new THREE.CircleGeometry(0.28, 14);
    ownedGeos.push(shadowGeo);
    const shadow = new THREE.Mesh(
      shadowGeo,
      trackMat(new THREE.MeshBasicMaterial({
        color: 0x090b0d, transparent: true, opacity: 0.22, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      })),
    );
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.set(0, 0.016, 0);
    root.add(shadow);

    const pipMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe6a23c }));
    const alertPip = makeWorldBox(0.09, 0.22, 0.09, pipMat, false, ownedGeos);
    alertPip.position.set(0, 1.96, 0);
    alertPip.visible = false;
    root.add(alertPip);

    this.parentGroup.add(root);
    return {
      root, bodyGroup, headPivot,
      leftArm, leftElbow, rightArm, rightElbow, weaponMount,
      leftLeg: leftLegParts.leg, leftKnee: leftLegParts.knee,
      rightLeg: rightLegParts.leg, rightKnee: rightLegParts.knee,
      hitMeshes, alertPip, muzzleFlash, weaponGroups, shadow,
      ownedTextures, ownedMaterials, ownedGeos, lastFlash: false,
    };
  }

  sync(raiders: RaiderEntity[], playerX?: number, playerZ?: number): void {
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
      node.root.position.set(r.x, r.y, r.z);
      node.root.rotation.y = r.yaw;

      if (hasPlayer) {
        const dx = r.x - playerX;
        const dz = r.z - playerZ;
        if (dx * dx + dz * dz > cullDistSq) {
          node.root.visible = false;
          continue;
        }
      }
      node.root.visible = true;

      const wCode = r.weaponCode || 'wpn_akm_762';
      let wKey = node.root.userData._cachedWKey as RaiderWeaponKey | undefined;
      if (node.root.userData._cachedWCode !== wCode || !wKey) {
        wKey = wCode.includes('bat')
          ? 'bat'
          : wCode.includes('machete')
            ? 'machete'
            : wCode.includes('pipe')
              ? 'pipe'
              : wCode.includes('axe') || wCode.includes('hatchet')
                ? 'axe'
                : wCode.includes('lever')
                  ? 'lever'
                  : wCode.includes('smg') || wCode.includes('mp5')
                    ? 'smg'
                    : wCode.includes('trench') || wCode.includes('shotgun')
                      ? 'shotgun'
                      : wCode.includes('pistol') || wCode.includes('9mm')
                        ? 'pistol'
                        : 'akm';
        node.root.userData._cachedWCode = wCode;
        node.root.userData._cachedWKey = wKey;
        for (const k in node.weaponGroups) {
          node.weaponGroups[k as RaiderWeaponKey].visible = k === wKey;
        }
        node.muzzleFlash.position.z = wKey === 'pistol' ? 0.25 : wKey === 'smg' ? 0.44 : wKey === 'lever' || wKey === 'shotgun' ? 0.78 : 0.72;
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

      if (!r.alive) {
        const e = 1 - (1 - r.koTimer) * (1 - r.koTimer);
        const fallAng = -e * (Math.PI / 2 - 0.08);
        node.bodyGroup.rotation.x = fallAng;
        node.bodyGroup.rotation.z = 0;
        node.bodyGroup.position.y = e * 0.18;
        node.headPivot.rotation.set(0.1 * e, 0.16 * e, 0);
        node.leftArm.rotation.set(-0.35 * e, 0, -0.25 * e);
        node.leftElbow.rotation.set(-0.32 * e, 0, 0);
        node.rightArm.rotation.set(0.28 * e, 0, 0.18 * e);
        node.rightElbow.rotation.set(-0.38 * e, 0, 0);
        node.leftLeg.rotation.set(0.08 * e, 0, -0.06 * e);
        node.leftKnee.rotation.set(0.22 * e, 0, 0);
        node.rightLeg.rotation.set(-0.12 * e, 0, 0.08 * e);
        node.rightKnee.rotation.set(0.18 * e, 0, 0);
        node.alertPip.visible = false;
        node.muzzleFlash.visible = false;
        node.shadow.visible = true;
        node.shadow.position.set(0, 0.018, Math.sin(fallAng) * 0.74);
        node.shadow.rotation.set(-Math.PI * 0.5, 0, 0);
        node.shadow.scale.set(1.15, 2.35 * Math.max(0.42, e), 1);
        continue;
      }

      const inCover = Boolean(r.inCover);
      const fireFlash = !isMelee && (r.muzzleFlashTimer ?? 0) > 0;
      const swingT = r.meleeSwingTimer ?? 0;
      const stumble = r.stumbleTimer > 0 ? Math.sin(r.stumbleTimer * 24) * 0.22 * r.stumbleTimer : 0;
      node.muzzleFlash.visible = fireFlash;
      node.bodyGroup.rotation.x = (inCover ? 0.16 : 0) + (r.stumbleZone === 'head' ? -stumble * 1.4 : stumble);
      node.bodyGroup.rotation.z = r.stumbleZone === 'limbs' ? stumble * 1.3 : 0;
      node.bodyGroup.position.y = inCover ? -0.18 : 0;
      node.shadow.visible = true;
      node.shadow.position.set(0, 0.016, 0);
      node.shadow.rotation.set(-Math.PI * 0.5, 0, 0);
      node.shadow.scale.set(1, 1, 1);

      const spd = Math.sqrt(r.vx * r.vx + r.vz * r.vz);
      const moveWeight = Math.min(1, spd / 1.9);
      const s = Math.sin(r.stridePhase) * moveWeight;
      const liftL = Math.max(0, Math.cos(r.stridePhase)) * moveWeight;
      const liftR = Math.max(0, -Math.cos(r.stridePhase)) * moveWeight;
      const aiming = r.state === 'combat' || r.state === 'suspicious';
      const aimPitch = Math.max(-0.45, Math.min(0.45, r.pitch ?? 0));

      // Clamped natural head tracking (zero owl necks!)
      const headLookYaw = aiming ? 0 : Math.max(-1.05, Math.min(1.05, Math.sin(r.stridePhase * 0.35 + r.id) * 0.28));
      node.headPivot.rotation.set(aiming ? -aimPitch * 0.75 : 0, headLookYaw, 0);

      if (r.isSwimming) {
        const sw = Math.sin(r.stridePhase * 1.6);
        node.bodyGroup.rotation.x = 0.44;
        node.bodyGroup.position.y = Math.sin(r.stridePhase * 0.9) * 0.06;
        node.leftLeg.rotation.set(sw * 0.65 + 0.16, 0, 0);
        node.leftKnee.rotation.set(0.28 + Math.max(0, -sw) * 0.35, 0, 0);
        node.rightLeg.rotation.set(-sw * 0.65 + 0.16, 0, 0);
        node.rightKnee.rotation.set(0.28 + Math.max(0, sw) * 0.35, 0, 0);
        node.leftArm.rotation.set(-1.3 + sw * 0.85, 0, 0.28);
        node.leftElbow.rotation.set(-0.45, 0, 0);
        node.rightArm.rotation.set(-1.25 - (aiming ? aimPitch : 0), 0, 0);
        node.rightElbow.rotation.set(-0.18, 0, 0);
        node.weaponMount.rotation.set(1.43, 0, 0);
      } else {
        node.leftLeg.rotation.set((inCover ? -0.45 : 0) + s * 0.52, 0, 0);
        node.leftKnee.rotation.set((inCover ? 0.65 : 0.06) + liftL * 0.62, 0, 0);
        node.rightLeg.rotation.set((inCover ? -0.38 : 0) - s * 0.52, 0, 0);
        node.rightKnee.rotation.set((inCover ? 0.58 : 0.06) + liftR * 0.62, 0, 0);

        if (isMelee) {
          if (swingT > 0) {
            const p = 1 - swingT / 0.34;
            const arc = p < 0.35 ? -2.25 : -2.25 + ((p - 0.35) / 0.65) * 2.15;
            node.rightArm.rotation.set(arc, -0.1, 0);
            node.rightElbow.rotation.set(-0.25, 0, 0);
            node.weaponMount.rotation.set(0.55, 0, 0);
          } else {
            node.rightArm.rotation.set(-0.32 - s * 0.22, 0, -0.06);
            node.rightElbow.rotation.set(-0.48, 0, 0);
            node.weaponMount.rotation.set(0.75, 0, 0);
          }
          node.leftArm.rotation.set(s * 0.42, 0, 0.08);
          node.leftElbow.rotation.set(-0.32 - Math.abs(s) * 0.16, 0, 0);
        } else if (aiming) {
          // Mathematically exact shoulder-aimed firearm pose (barrel points straight downrange along aimPitch!)
          const recoilLift = fireFlash ? -0.12 : 0;
          node.rightArm.rotation.set(-1.25 - aimPitch + recoilLift, -0.04, 0);
          node.rightElbow.rotation.set(-0.18, 0, 0);
          node.weaponMount.rotation.set(1.43, 0, 0);

          const isTwoHand = wKey !== 'pistol';
          node.leftArm.rotation.set(isTwoHand ? -1.16 - aimPitch + recoilLift * 0.6 : -0.45, isTwoHand ? -0.34 : 0, isTwoHand ? 0.32 : 0.14);
          node.leftElbow.rotation.set(isTwoHand ? -0.28 : -0.45, 0, 0);
        } else {
          // Relaxed low-ready patrol carry
          node.rightArm.rotation.set(-0.24 - s * 0.08, -0.12, -0.04);
          node.rightElbow.rotation.set(-0.42, 0, 0);
          node.weaponMount.rotation.set(0.92, 0.18, 0);
          node.leftArm.rotation.set(s * 0.28 - 0.14, 0, 0.1);
          node.leftElbow.rotation.set(-0.28, 0, 0);
        }
      }

      node.alertPip.visible = r.detectionMeter > 0.15;
      if (node.alertPip.visible) {
        const pm = node.alertPip.material as THREE.MeshBasicMaterial;
        pm.color.setHex(r.state === 'combat' ? 0xd94436 : 0xe8a838);
      }
    }

    for (const [id, node] of this.nodes.entries()) {
      if (!this.activeIds.has(id)) {
        this.disposeNode(node);
        this.nodes.delete(id);
      }
    }
  }

  dispose(): void {
    for (const node of this.nodes.values()) {
      this.disposeNode(node);
    }
    this.nodes.clear();
    this.activeIds.clear();
  }
}