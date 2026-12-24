/**
 * Articulated 3D Renderer for Biome-Matched Wyoming Wildlife & Animated Flapping Sky Birds
 *
 * - Textured fur & plumage pixel-art skins matching the 16x16 voxel aesthetic
 * - Articulated quadruped legs, grazing neck-dip animation, antlers (Elk/Mule Deer),
 *   curved horns (Bighorn Sheep), long ears (Snowshoe Hare), bushy tail (Coyote)
 * - Flapping hinged wings on soaring Red-Tailed Hawks, Mountain Ravens & River Mallards
 */

import * as THREE from 'three';
import { ANIMAL_SPECS, AnimalSpecies, BIRD_SPECS, BirdSpecies, SkyBirdEntity, WildlifeEntity } from '../sim/wildlife';
import { applyWorldBoxUVs } from './propsRenderer';
import {
  QuadrupedRagdollState,
  RigHitResult,
  SolidVoxelFn,
  applyQuadrupedRagdollImpulse,
  applyQuadrupedVerletToRig,
  createGoreStumpCap,
  createQuadrupedRagdoll,
  createSharedGoreStumpAssets,
  isDescendantOf,
  raycastRigHierarchy,
  resetQuadrupedLimbTransforms,
  sampleBodySlope,
  snapShadowPlaneToGround,
  stepQuadrupedRagdoll,
} from './ragdollHelper';

interface AnimalNode {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  neckPivot: THREE.Group;
  legs: THREE.Group[];
  meshes: THREE.Mesh[];
  geometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
  shadowMesh: THREE.Mesh;
  lastFlash: boolean;
  lastSkinned?: boolean;
  neckStump?: THREE.Group;
  legStumps?: Array<THREE.Group | null>;
  neckRest?: [number, number, number];
  legRests?: Array<[number, number, number]>;
  ragdoll?: QuadrupedRagdollState;
}

interface BirdNode {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  meshes: THREE.Mesh[];
  geometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
}

function makeSoftShadowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const dx = (x - 7.5) / 7.5;
        const dy = (y - 7.5) / 7.5;
        const r = Math.hypot(dx, dy);
        const falloff = Math.max(0, 1 - r);
        const alpha = falloff * falloff * 0.42;
        if (alpha > 0.01) {
          ctx.fillStyle = `rgba(8, 10, 12, ${alpha.toFixed(3)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeFurTexture(baseHex: number, accentHex: number, salt: number, accentWeight = 0.24): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    const br = (baseHex >> 16) & 255;
    const bg = (baseHex >> 8) & 255;
    const bb = baseHex & 255;
    const ar = (accentHex >> 16) & 255;
    const ag = (accentHex >> 8) & 255;
    const ab = accentHex & 255;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        // Soft directional hair-tuft noise (2-texel vertical bias along fur lay) with zero harsh bands
        let h = (x * 374761 + y * 668265 + salt * 9173) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        const n = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
        let h2 = (x * 19349663 + (y >> 1) * 83492791 + salt * 3137) | 0;
        h2 = Math.imul(h2 ^ (h2 >>> 13), 1274126177);
        const strand = ((h2 ^ (h2 >>> 16)) >>> 0) / 4294967296;
        const mix = strand > 0.72 ? accentWeight * (0.5 + 0.5 * n) : n > 0.84 ? accentWeight * 0.45 : 0;
        const shade = (n - 0.5) * 18 + (strand - 0.5) * 10;
        const r = Math.min(255, Math.max(0, Math.round(br * (1 - mix) + ar * mix + shade)));
        const g = Math.min(255, Math.max(0, Math.round(bg * (1 - mix) + ag * mix + shade)));
        const b = Math.min(255, Math.max(0, Math.round(bb * (1 - mix) + ab * mix + shade)));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeCowHideTexture(baseHex: number, patchHex: number, salt: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const br = (baseHex >> 16) & 255;
    const bg = (baseHex >> 8) & 255;
    const bb = baseHex & 255;
    const pr = (patchHex >> 16) & 255;
    const pg = (patchHex >> 8) & 255;
    const pb = patchHex & 255;
    // Soft blotch centers for natural organic Holstein/Hereford piebald hide
    const centers: Array<[number, number, number]> = [];
    for (let i = 0; i < 5; i++) {
      let h = (i * 19349663 + salt * 83492791) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      const cx = (((h >>> 0) % 1000) / 1000) * 32;
      h = Math.imul((h + 1013904223) ^ ((h + 1013904223) >>> 13), 1274126177);
      const cy = (((h >>> 0) % 1000) / 1000) * 32;
      const r = 4.2 + (((h >>> 12) % 100) / 100) * 4.5;
      centers.push([cx, cy, r]);
    }
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        let h = (x * 374761 + y * 668265 + salt * 9173) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        const n = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
        let maxField = 0;
        for (const [cx, cy, r] of centers) {
          let dx = Math.abs(x - cx);
          let dy = Math.abs(y - cy);
          if (dx > 16) dx = 32 - dx;
          if (dy > 16) dy = 32 - dy;
          const warp = Math.sin(x * 0.45 + cy) * 0.8 + Math.cos(y * 0.45 + cx) * 0.8;
          const d = Math.hypot(dx * 0.9, dy * 1.15) + warp;
          if (d < r) maxField = Math.max(maxField, (r - d) / 1.4);
        }
        const mix = maxField > 0.65 ? 1 : maxField > 0.25 ? (maxField - 0.25) / 0.4 : 0;
        const shade = (n - 0.5) * 14;
        const r = Math.min(255, Math.max(0, Math.round(br * (1 - mix) + pr * mix + shade)));
        const g = Math.min(255, Math.max(0, Math.round(bg * (1 - mix) + pg * mix + shade)));
        const b = Math.min(255, Math.max(0, Math.round(bb * (1 - mix) + pb * mix + shade)));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function darkenHex(hex: number, factor: number): number {
  const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hex & 255) * factor)));
  return (r << 16) | (g << 8) | b;
}

function makeSkinnedCarcassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        let h = (x * 374761 + y * 668265 + 4129) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        const n = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
        // Striated muscle tissue with subtle pale sinew/rib bands
        const sinew = (y % 4 === 0 && n > 0.45) || n > 0.88;
        const rib = x % 4 === 1 && y >= 4 && y <= 11 && n > 0.35;
        let r = 138 + Math.round((n - 0.5) * 34);
        let g = 34 + Math.round((n - 0.5) * 18);
        let b = 32 + Math.round((n - 0.5) * 16);
        if (rib) {
          r = 198 + Math.round((n - 0.5) * 16);
          g = 176 + Math.round((n - 0.5) * 14);
          b = 158 + Math.round((n - 0.5) * 14);
        } else if (sinew) {
          r = 186 + Math.round((n - 0.5) * 18);
          g = 112 + Math.round((n - 0.5) * 18);
          b = 104 + Math.round((n - 0.5) * 16);
        }
        ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function lerpHex(hexA: number, hexB: number, t: number): number {
  const r = Math.round(((hexA >> 16) & 255) * (1 - t) + ((hexB >> 16) & 255) * t);
  const g = Math.round(((hexA >> 8) & 255) * (1 - t) + ((hexB >> 8) & 255) * t);
  const b = Math.round((hexA & 255) * (1 - t) + (hexB & 255) * t);
  return (r << 16) | (g << 8) | b;
}

export class WildlifeSceneRenderer {
  private readonly parentGroup = new THREE.Group();
  getGroup(): THREE.Group { return this.parentGroup; }
  private readonly animalNodes = new Map<number, AnimalNode>();
  private readonly birdNodes = new Map<number, BirdNode>();
  private readonly activeAnimalIds = new Set<number>();
  private readonly activeBirdIds = new Set<number>();
  private readonly furTexCache = new Map<string, THREE.CanvasTexture>();
  private readonly speciesMatCache = new Map<string, [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial]>();
  private readonly sharedMatCache = new Map<string, THREE.Material>();
  private readonly boxGeoCache = new Map<string, THREE.BufferGeometry>();
  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  private readonly stumpAssets = createSharedGoreStumpAssets();
  private readonly shadowGeo = new THREE.PlaneGeometry(1, 1);
  private readonly shadowTex = makeSoftShadowTex();
  private readonly shadowMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    scene.add(this.parentGroup);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
  }

  private getSharedMat<T extends THREE.Material>(key: string, create: () => T): T {
    let m = this.sharedMatCache.get(key) as T | undefined;
    if (!m) {
      m = create();
      this.sharedMatCache.set(key, m);
    }
    return m;
  }

  private getFurTex(key: string, baseHex: number, accentHex: number, salt: number, accentWeight = 0.24): THREE.CanvasTexture {
    let t = this.furTexCache.get(key);
    if (!t) {
      t = makeFurTexture(baseHex, accentHex, salt, accentWeight);
      this.furTexCache.set(key, t);
    }
    return t;
  }

  private buildAnimalNode(a: WildlifeEntity): AnimalNode {
    const spec = ANIMAL_SPECS[a.species];
    // For high-contrast species (e.g. piebald cow), keep coat/leg textures naturally toned so UVs never speckle or stripe sharply
    const coatHex = a.species === 'cow' ? 0xcfc7b8 : spec.coatColor;
    const coatAccent = a.species === 'cow' ? 0xb8ae9c : lerpHex(spec.coatColor, spec.accentColor, 0.55);
    const legHex = a.species === 'cow' ? 0x3b352f : lerpHex(spec.accentColor, spec.coatColor, 0.25);
    const legAccent = darkenHex(legHex, 0.78);
    const tex = this.getFurTex(`${a.species}_coat_v2`, coatHex, coatAccent, a.species.length * 13, 0.22);
    const accentTex = this.getFurTex(`${a.species}_acc_v2`, legHex, legAccent, a.species.length * 31 + 7, 0.26);
    const patchTex = this.getFurTex(`${a.species}_patch_v2`, spec.accentColor, darkenHex(spec.accentColor, 0.8), a.species.length * 47 + 3, 0.2);
    let mats = this.speciesMatCache.get(a.species);
    if (!mats) {
      mats = [
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94, metalness: 0.0 }),
        new THREE.MeshStandardMaterial({ map: accentTex, roughness: 0.92, metalness: 0.0 }),
        new THREE.MeshStandardMaterial({ map: patchTex, roughness: 0.93, metalness: 0.0 }),
        new THREE.MeshStandardMaterial({ color: 0xcabaa0, roughness: 0.78, metalness: 0.05 }),
      ];
      this.speciesMatCache.set(a.species, mats);
    }
    const [coatMat, darkMat, patchMat, antlerMat] = mats;
    const ownedMaterials: THREE.Material[] = [];

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);
    const meshes: THREE.Mesh[] = [];
    const geometries: THREE.BufferGeometry[] = [];
    const makeBox = (w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh => {
      const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
      let geo = this.boxGeoCache.get(key);
      if (!geo) {
        geo = applyWorldBoxUVs(new THREE.BoxGeometry(w, h, d), w, h, d, 0.5);
        this.boxGeoCache.set(key, geo);
      }
      const m = new THREE.Mesh(geo, mat);
      meshes.push(m);
      return m;
    };

    // Articulated slithering Prairie Rattlesnake with diamond-patterned segments & buzzing rattle tail!
    if (a.species === 'rattlesnake') {
      const scaleMat = this.getSharedMat('snake_scale', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.14 }));
      const rattleMat = this.getSharedMat('snake_rattle', () => new THREE.MeshStandardMaterial({ color: 0xc2aa74, roughness: 0.65 }));
      const eyeMat = this.getSharedMat('snake_eye', () => new THREE.MeshStandardMaterial({ color: 0xe6b835, emissive: 0x4a3808, emissiveIntensity: 0.35 }));
      const tongueMat = this.getSharedMat('snake_tongue', () => new THREE.MeshStandardMaterial({ color: 0xcc2b2b, roughness: 0.4 }));
      const neckPivot = new THREE.Group();
      const segGroups: THREE.Group[] = [];
      // Head (wedge triangular pit-viper head + flicking forked tongue)
      neckPivot.position.set(0, 0.08, 0.42);
      const head = makeBox(0.11, 0.065, 0.14, scaleMat);
      head.position.set(0, 0, 0.05);
      const eyeL = makeBox(0.022, 0.022, 0.022, eyeMat); eyeL.position.set(-0.048, 0.02, 0.06);
      const eyeR = makeBox(0.022, 0.022, 0.022, eyeMat); eyeR.position.set(0.048, 0.02, 0.06);
      const tongue = makeBox(0.016, 0.01, 0.075, tongueMat); tongue.position.set(0, -0.01, 0.14);
      neckPivot.add(head, eyeL, eyeR, tongue);
      bodyGroup.add(neckPivot);
      // 7 articulated body segments tapering toward tail rattle
      for (let i = 0; i < 7; i++) {
        const seg = new THREE.Group();
        const t = i / 6;
        const w = 0.095 - t * 0.05;
        const h = 0.07 - t * 0.032;
        const m = makeBox(w, h, 0.15, i % 2 === 0 ? scaleMat : darkMat);
        seg.position.set(0, h * 0.5 + 0.008, 0.30 - i * 0.13);
        seg.add(m);
        if (i === 6) {
          // Segmented buzzing keratin rattle tip angled upward!
          const rattle = makeBox(0.036, 0.036, 0.11, rattleMat);
          rattle.rotation.x = 0.48;
          rattle.position.set(0, 0.035, -0.09);
          seg.add(rattle);
        }
        segGroups.push(seg);
        bodyGroup.add(seg);
      }
      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.02, 0);
      shadowMesh.scale.set(0.32, 1, 0.55);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return {
        root,
        bodyGroup,
        neckPivot,
        legs: segGroups, // re-use legs array for sinusoidal slither wave animation!
        meshes,
        geometries,
        ownedMaterials,
        shadowMesh,
        lastFlash: false,
      };
    }

    // Distinct realistic small arachnid & insect models!
    if (
      a.species === 'giant_spider' ||
      a.species === 'bark_scorpion' ||
      a.species === 'darkling_beetle' ||
      a.species === 'dragonfly' ||
      a.species === 'cave_bat' ||
      a.species === 'blind_cave_salamander' ||
      a.species === 'crystal_cave_beetle'
    ) {
      const chitinMat = this.getSharedMat(`${a.species}_chitin`, () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.22 }));
      const neckPivot = new THREE.Group();
      const legs: THREE.Group[] = [];

      if (a.species === 'giant_spider') {
        bodyGroup.scale.setScalar(0.32); // Realistic small ground spider (~32cm span max -> ~0.3m total!)
        const eyeMat = this.getSharedMat('spider_eye', () => new THREE.MeshStandardMaterial({
          color: 0xcc382e,
          emissive: 0x66120c,
          emissiveIntensity: 0.4,
          roughness: 0.35,
        }));
        const ceph = makeBox(0.36, 0.22, 0.34, chitinMat);
        ceph.position.set(0, 0.24, 0.14);
        bodyGroup.add(ceph);
        const abdo = makeBox(0.46, 0.3, 0.5, chitinMat);
        abdo.position.set(0, 0.28, -0.26);
        bodyGroup.add(abdo);
        neckPivot.position.set(0, 0.26, 0.3);
        bodyGroup.add(neckPivot);
        for (const ex of [-0.1, -0.03, 0.03, 0.1]) {
          const eye = makeBox(0.04, 0.04, 0.04, eyeMat);
          eye.position.set(ex, 0.02, 0.02);
          neckPivot.add(eye);
        }
        for (let i = 0; i < 4; i++) {
          const zOff = 0.18 - i * 0.14;
          for (const side of [-1, 1]) {
            const pivot = new THREE.Group();
            pivot.position.set(side * 0.18, 0.22, zOff);
            const upper = makeBox(0.34, 0.055, 0.055, darkMat);
            upper.position.set(side * 0.15, 0.06, 0);
            upper.rotation.z = side * 0.42;
            const lower = makeBox(0.045, 0.34, 0.045, chitinMat);
            lower.position.set(side * 0.31, -0.08, 0);
            lower.rotation.z = -side * 0.24;
            pivot.add(upper, lower);
            bodyGroup.add(pivot);
            legs.push(pivot);
          }
        }
      } else if (a.species === 'bark_scorpion') {
        const body = makeBox(0.11, 0.05, 0.18, chitinMat);
        body.position.set(0, 0.05, 0);
        bodyGroup.add(body);
        // Curved stinger tail
        const tail1 = makeBox(0.04, 0.04, 0.14, chitinMat);
        tail1.position.set(0, 0.1, -0.12);
        tail1.rotation.x = 0.7;
        const stinger = makeBox(0.03, 0.04, 0.08, darkMat);
        stinger.position.set(0, 0.17, -0.11);
        stinger.rotation.x = -0.6;
        bodyGroup.add(tail1, stinger);
        // Front pincers
        neckPivot.position.set(0, 0.05, 0.1);
        bodyGroup.add(neckPivot);
        for (const side of [-1, 1]) {
          const pincer = makeBox(0.04, 0.03, 0.1, darkMat);
          pincer.position.set(side * 0.07, 0.01, 0.04);
          pincer.rotation.y = side * -0.35;
          neckPivot.add(pincer);
        }
        for (let i = 0; i < 4; i++) {
          for (const side of [-1, 1]) {
            const pivot = new THREE.Group();
            pivot.position.set(side * 0.05, 0.04, 0.06 - i * 0.045);
            const leg = makeBox(0.08, 0.02, 0.02, darkMat);
            leg.position.set(side * 0.04, -0.02, 0);
            leg.rotation.z = side * -0.35;
            pivot.add(leg);
            bodyGroup.add(pivot);
            legs.push(pivot);
          }
        }
      } else if (a.species === 'darkling_beetle') {
        const shell = makeBox(0.11, 0.07, 0.16, chitinMat);
        shell.position.set(0, 0.045, 0);
        bodyGroup.add(shell);
        neckPivot.position.set(0, 0.04, 0.08);
        bodyGroup.add(neckPivot);
        const head = makeBox(0.065, 0.045, 0.055, darkMat);
        neckPivot.add(head);
        for (let i = 0; i < 3; i++) {
          for (const side of [-1, 1]) {
            const pivot = new THREE.Group();
            pivot.position.set(side * 0.05, 0.03, 0.045 - i * 0.045);
            const leg = makeBox(0.055, 0.018, 0.018, darkMat);
            leg.position.set(side * 0.028, -0.015, 0);
            pivot.add(leg);
            bodyGroup.add(pivot);
            legs.push(pivot);
          }
        }
      } else if (a.species === 'cave_bat') {
        const wingSkinMat = this.getSharedMat('cave_bat_wing', () => new THREE.MeshStandardMaterial({
          color: 0x2a201d,
          roughness: 0.72,
          metalness: 0.05,
          side: THREE.DoubleSide,
        }));
        const batEyeMat = this.getSharedMat('cave_bat_eye', () => new THREE.MeshBasicMaterial({ color: 0xf7b85c }));
        const torso = makeBox(0.11, 0.13, 0.19, chitinMat);
        torso.position.set(0, 1.38, 0);
        const chest = makeBox(0.13, 0.11, 0.11, chitinMat);
        chest.position.set(0, 1.40, 0.05);
        bodyGroup.add(torso, chest);
        neckPivot.position.set(0, 1.44, 0.11);
        bodyGroup.add(neckPivot);
        const head = makeBox(0.095, 0.085, 0.09, chitinMat);
        const snout = makeBox(0.05, 0.04, 0.05, darkMat);
        snout.position.set(0, -0.015, 0.055);
        const earL = makeBox(0.025, 0.075, 0.022, darkMat);
        earL.position.set(-0.032, 0.068, 0.0);
        earL.rotation.z = 0.25;
        const earR = makeBox(0.025, 0.075, 0.022, darkMat);
        earR.position.set(0.032, 0.068, 0.0);
        earR.rotation.z = -0.25;
        const eyeL = makeBox(0.018, 0.018, 0.012, batEyeMat);
        eyeL.position.set(-0.028, 0.012, 0.044);
        const eyeR = makeBox(0.018, 0.018, 0.012, batEyeMat);
        eyeR.position.set(0.028, 0.012, 0.044);
        neckPivot.add(head, snout, earL, earR, eyeL, eyeR);
        // Articulated membrane wings with forearm bone spars
        for (const side of [-1, 1]) {
          const wp = new THREE.Group();
          wp.position.set(side * 0.055, 1.42, 0.02);
          const armBone = makeBox(0.24, 0.022, 0.024, darkMat);
          armBone.position.set(side * 0.12, 0.02, 0.03);
          armBone.rotation.y = -side * 0.18;
          const innerMem = makeBox(0.22, 0.010, 0.16, wingSkinMat);
          innerMem.position.set(side * 0.11, 0, -0.03);
          const outerMem = makeBox(0.20, 0.008, 0.13, wingSkinMat);
          outerMem.position.set(side * 0.30, -0.01, -0.05);
          outerMem.rotation.z = -side * 0.16;
          wp.add(armBone, innerMem, outerMem);
          bodyGroup.add(wp);
          legs.push(wp);
        }
      } else if (a.species === 'blind_cave_salamander') {
        const olmMat = this.getSharedMat('cave_olm_skin', () => new THREE.MeshStandardMaterial({
          color: 0xe6d2cb,
          emissive: 0x382628,
          emissiveIntensity: 0.25,
          roughness: 0.26,
          metalness: 0.04,
        }));
        const gillMat = this.getSharedMat('cave_olm_gills', () => new THREE.MeshBasicMaterial({ color: 0xf47a96 }));
        const torso = makeBox(0.085, 0.068, 0.32, olmMat);
        torso.position.set(0, 0.052, 0.0);
        const tailBase = makeBox(0.06, 0.052, 0.18, olmMat);
        tailBase.position.set(0, 0.045, -0.22);
        const tailFin = makeBox(0.016, 0.065, 0.18, olmMat);
        tailFin.position.set(0, 0.052, -0.34);
        bodyGroup.add(torso, tailBase, tailFin);
        neckPivot.position.set(0, 0.058, 0.18);
        bodyGroup.add(neckPivot);
        const head = makeBox(0.078, 0.052, 0.11, olmMat);
        head.position.set(0, 0, 0.04);
        neckPivot.add(head);
        // Glowing external feathered rose gills
        for (const side of [-1, 1]) {
          for (let g = 0; g < 3; g++) {
            const frond = makeBox(0.055, 0.014, 0.014, gillMat);
            frond.position.set(side * 0.052, 0.008 + (g - 1) * 0.014, -0.008 - g * 0.01);
            frond.rotation.y = side * (0.35 + g * 0.2);
            frond.rotation.z = side * (g - 1) * 0.25;
            neckPivot.add(frond);
          }
        }
        // 4 delicate splayed amphibian legs
        for (const zOff of [0.11, -0.10]) {
          for (const side of [-1, 1]) {
            const lp = new THREE.Group();
            lp.position.set(side * 0.044, 0.04, zOff);
            const limb = makeBox(0.065, 0.022, 0.022, olmMat);
            limb.position.set(side * 0.032, -0.018, 0);
            limb.rotation.z = -side * 0.35;
            lp.add(limb);
            bodyGroup.add(lp);
            legs.push(lp);
          }
        }
      } else if (a.species === 'crystal_cave_beetle') {
        const obsidianMat = this.getSharedMat('crystal_beetle_shell', () => new THREE.MeshStandardMaterial({
          color: 0x181f29,
          roughness: 0.24,
          metalness: 0.45,
        }));
        const seamMat = this.getSharedMat('crystal_beetle_glow', () => new THREE.MeshBasicMaterial({ color: 0x52f5dc }));
        const abdomen = makeBox(0.22, 0.12, 0.28, obsidianMat);
        abdomen.position.set(0, 0.095, -0.02);
        const ridgeCenter = makeBox(0.045, 0.065, 0.18, seamMat);
        ridgeCenter.position.set(0, 0.17, -0.03);
        const ridgeL = makeBox(0.032, 0.045, 0.11, seamMat);
        ridgeL.position.set(-0.075, 0.155, -0.05);
        ridgeL.rotation.z = 0.35;
        const ridgeR = makeBox(0.032, 0.045, 0.11, seamMat);
        ridgeR.position.set(0.075, 0.155, -0.05);
        ridgeR.rotation.z = -0.35;
        bodyGroup.add(abdomen, ridgeCenter, ridgeL, ridgeR);
        neckPivot.position.set(0, 0.085, 0.14);
        bodyGroup.add(neckPivot);
        const head = makeBox(0.13, 0.08, 0.11, obsidianMat);
        const mandL = makeBox(0.025, 0.022, 0.075, seamMat);
        mandL.position.set(-0.048, -0.015, 0.082);
        mandL.rotation.y = 0.28;
        const mandR = makeBox(0.025, 0.022, 0.075, seamMat);
        mandR.position.set(0.048, -0.015, 0.082);
        mandR.rotation.y = -0.28;
        const antL = makeBox(0.014, 0.014, 0.12, obsidianMat);
        antL.position.set(-0.05, 0.035, 0.095);
        antL.rotation.x = -0.35;
        const antR = makeBox(0.014, 0.014, 0.12, obsidianMat);
        antR.position.set(0.05, 0.035, 0.095);
        antR.rotation.x = -0.35;
        neckPivot.add(head, mandL, mandR, antL, antR);
        for (let i = 0; i < 3; i++) {
          for (const side of [-1, 1]) {
            const pivot = new THREE.Group();
            pivot.position.set(side * 0.105, 0.068, 0.08 - i * 0.09);
            const leg = makeBox(0.11, 0.028, 0.028, obsidianMat);
            leg.position.set(side * 0.052, -0.028, 0);
            leg.rotation.z = -side * 0.32;
            pivot.add(leg);
            bodyGroup.add(pivot);
            legs.push(pivot);
          }
        }
      } else {
        // Hovering Creek Dragonfly
        const wingMat = this.getSharedMat('dragonfly_wing', () => new THREE.MeshBasicMaterial({
          color: 0xbfe7f0,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
        }));
        const thorax = makeBox(0.04, 0.04, 0.07, chitinMat);
        thorax.position.set(0, 0.55, 0.02);
        const tail = makeBox(0.024, 0.024, 0.18, chitinMat);
        tail.position.set(0, 0.55, -0.1);
        bodyGroup.add(thorax, tail);
        neckPivot.position.set(0, 0.55, 0.06);
        bodyGroup.add(neckPivot);
        for (const side of [-1, 1]) {
          const wp = new THREE.Group();
          wp.position.set(side * 0.02, 0.56, 0.02);
          const wing = makeBox(0.22, 0.006, 0.055, wingMat);
          wing.position.set(side * 0.11, 0, 0);
          wp.add(wing);
          bodyGroup.add(wp);
          legs.push(wp);
        }
      }

      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.02, 0);
      shadowMesh.scale.set(0.32, 1, 0.34);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    const isRabbit = a.species === 'rabbit' || a.species === 'snowshoe_hare';
    const isSquirrel = a.species === 'squirrel';
    const isDeer = a.species === 'deer' || a.species === 'mule_deer';

    // Dedicated high-craft 3D Wyoming Pine Squirrel (wolf-level articulated detail:
    // arched spine, plump haunches, cream belly, tufted upright ears, dark eyes with pale ring,
    // tapered snout, whiskers, jointed hind legs & lush 4-segment S-curved bushy tail!)
    if (isSquirrel) {
      const bellyTex = this.getFurTex('squirrel_belly', 0xe6d5b8, 0xcab08a, 73, 0.2);
      const earDarkTex = this.getFurTex('squirrel_dark', 0x5c3318, 0x3b1f0e, 89, 0.28);
      const plumeTipTex = this.getFurTex('squirrel_tip', 0xd9a870, 0x8f4e22, 101, 0.35);
      const bellyMat = this.getSharedMat(`${a.species}_belly`, () => new THREE.MeshStandardMaterial({ map: bellyTex, roughness: 0.92, metalness: 0.0 }));
      const earDarkMat = this.getSharedMat(`${a.species}_ear`, () => new THREE.MeshStandardMaterial({ map: earDarkTex, roughness: 0.9, metalness: 0.0 }));
      const plumeTipMat = this.getSharedMat('squirrel_plume', () => new THREE.MeshStandardMaterial({ map: plumeTipTex, roughness: 0.94, metalness: 0.0 }));
      const eyeMat = this.getSharedMat('small_eye', () => new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.2, metalness: 0.1 }));
      const noseMat = this.getSharedMat('small_nose', () => new THREE.MeshStandardMaterial({ color: 0x5b3530, roughness: 0.55, metalness: 0.05 }));

      const neckPivot = new THREE.Group();
      const legs: THREE.Group[] = [];

      // Arched torso: chest, ribcage, plump haunch & soft cream underbelly
      const chest = makeBox(0.14, 0.125, 0.14, coatMat);
      chest.position.set(0, 0.145, 0.065);
      bodyGroup.add(chest);

      const back = makeBox(0.155, 0.13, 0.15, coatMat);
      back.position.set(0, 0.158, -0.025);
      back.rotation.x = 0.08;
      bodyGroup.add(back);

      const haunch = makeBox(0.165, 0.135, 0.13, earDarkMat);
      haunch.position.set(0, 0.142, -0.105);
      bodyGroup.add(haunch);

      const belly = makeBox(0.122, 0.055, 0.22, bellyMat);
      belly.position.set(0, 0.095, -0.005);
      bodyGroup.add(belly);

      const chestBib = makeBox(0.115, 0.075, 0.08, bellyMat);
      chestBib.position.set(0, 0.125, 0.115);
      bodyGroup.add(chestBib);

      // Subtle dorsal stripe
      const spineStripe = makeBox(0.065, 0.025, 0.23, earDarkMat);
      spineStripe.position.set(0, 0.225, -0.025);
      bodyGroup.add(spineStripe);

      // Lush 4-segment S-curved bushy tail rising over the squirrel's back
      const t1 = makeBox(0.078, 0.09, 0.09, earDarkMat);
      t1.position.set(0, 0.18, -0.175);
      t1.rotation.x = -0.55;
      bodyGroup.add(t1);

      const t2 = makeBox(0.096, 0.13, 0.10, coatMat);
      t2.position.set(0, 0.255, -0.195);
      t2.rotation.x = -0.15;
      bodyGroup.add(t2);

      const t3 = makeBox(0.112, 0.145, 0.112, coatMat);
      t3.position.set(0, 0.345, -0.155);
      t3.rotation.x = 0.38;
      bodyGroup.add(t3);

      const t4 = makeBox(0.092, 0.11, 0.105, plumeTipMat);
      t4.position.set(0, 0.405, -0.095);
      t4.rotation.x = 0.85;
      bodyGroup.add(t4);

      // Sculpted expressive head pivot
      neckPivot.position.set(0, 0.175, 0.125);
      bodyGroup.add(neckPivot);

      const head = makeBox(0.118, 0.105, 0.125, coatMat);
      head.position.set(0, 0.025, 0.045);
      neckPivot.add(head);

      const cheekL = makeBox(0.032, 0.055, 0.075, bellyMat);
      cheekL.position.set(-0.055, 0.008, 0.055);
      const cheekR = makeBox(0.032, 0.055, 0.075, bellyMat);
      cheekR.position.set(0.055, 0.008, 0.055);
      neckPivot.add(cheekL, cheekR);

      const muzzle = makeBox(0.068, 0.056, 0.072, bellyMat);
      muzzle.position.set(0, 0.01, 0.118);
      neckPivot.add(muzzle);

      const nose = makeBox(0.032, 0.026, 0.022, noseMat);
      nose.position.set(0, 0.02, 0.155);
      neckPivot.add(nose);

      for (const side of [-1, 1]) {
        // Pale eye ring + glossy dark bead eye
        const ring = makeBox(0.022, 0.034, 0.034, bellyMat);
        ring.position.set(side * 0.054, 0.04, 0.075);
        const eye = makeBox(0.024, 0.024, 0.024, eyeMat);
        eye.position.set(side * 0.058, 0.04, 0.078);
        neckPivot.add(ring, eye);

        // Tall rounded ear + pointed furred ear tuft
        const ear = makeBox(0.034, 0.055, 0.038, coatMat);
        ear.position.set(side * 0.046, 0.088, 0.018);
        ear.rotation.z = -side * 0.14;
        const tuft = makeBox(0.02, 0.036, 0.022, earDarkMat);
        tuft.position.set(side * 0.05, 0.122, 0.014);
        neckPivot.add(ear, tuft);
      }

      // 4 Jointed legs with chunky hind thighs and splayed paws
      const legConfigs: Array<[number, number, boolean]> = [
        [-0.062, 0.078, true],
        [0.062, 0.078, true],
        [-0.072, -0.095, false],
        [0.072, -0.095, false],
      ];
      for (const [lx, lz, isFront] of legConfigs) {
        const p = new THREE.Group();
        p.position.set(lx, 0.095, lz);
        const upper = makeBox(isFront ? 0.04 : 0.055, 0.055, isFront ? 0.045 : 0.075, coatMat);
        upper.position.set(0, -0.025, isFront ? 0 : -0.01);
        const lower = makeBox(0.032, 0.055, 0.036, earDarkMat);
        lower.position.set(0, -0.068, 0.008);
        const paw = makeBox(0.038, 0.022, isFront ? 0.052 : 0.072, bellyMat);
        paw.position.set(0, -0.088, isFront ? 0.018 : 0.024);
        p.add(upper, lower, paw);
        bodyGroup.add(p);
        legs.push(p);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      back.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.022, 0);
      shadowMesh.scale.set(0.32, 1, 0.44);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    // Dedicated blocky 3D Cottontail Rabbit & Snowshoe Hare with tall ears & fluffy white cottontail!
    if (isRabbit) {
      const neckPivot = new THREE.Group();
      const legs: THREE.Group[] = [];
      const torso = makeBox(0.21, 0.18, 0.32, coatMat);
      torso.position.set(0, 0.18, 0);
      bodyGroup.add(torso);

      const haunch = makeBox(0.23, 0.16, 0.16, coatMat);
      haunch.position.set(0, 0.16, -0.09);
      bodyGroup.add(haunch);

      const cottonTail = makeBox(0.09, 0.09, 0.09, darkMat);
      cottonTail.position.set(0, 0.17, -0.19);
      bodyGroup.add(cottonTail);

      neckPivot.position.set(0, 0.23, 0.15);
      bodyGroup.add(neckPivot);
      const head = makeBox(0.15, 0.14, 0.18, coatMat);
      head.position.set(0, 0.04, 0.06);
      neckPivot.add(head);
      for (const side of [-1, 1]) {
        const ear = makeBox(0.038, 0.18, 0.045, coatMat);
        ear.position.set(side * 0.048, 0.17, 0.02);
        ear.rotation.z = -side * 0.16;
        ear.rotation.x = -0.14;
        neckPivot.add(ear);
      }

      const legPts: Array<[number, number, number]> = [
        [-0.075, 0.1, 0.045],
        [0.075, 0.1, 0.045],
        [-0.09, -0.09, 0.06],
        [0.09, -0.09, 0.06],
      ];
      for (const [lx, lz, thick] of legPts) {
        const p = new THREE.Group();
        p.position.set(lx, 0.11, lz);
        const lm = makeBox(thick, 0.11, lz < 0 ? 0.11 : 0.06, darkMat);
        lm.position.set(0, -0.055, lz < 0 ? 0.02 : 0);
        p.add(lm);
        bodyGroup.add(p);
        legs.push(p);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      torso.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.018, 0);
      shadowMesh.scale.set(0.32, 1, 0.40);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    // Dedicated Authentic Wyoming Timber Wolf, Prairie Coyote & Red Fox Model:
    // Broad shoulder ruff, lean tucked ribcage/flank, elongated snout with dark nose & jaw,
    // tall pointed upright ears, piercing amber eyes, jointed legs/paws & bushy tail!
    if (a.species === 'timber_wolf' || a.species === 'coyote' || a.species === 'fox') {
      const isFox = a.species === 'fox';
      const isCoyote = a.species === 'coyote';
      const s = a.species === 'timber_wolf' ? 1.0 : isCoyote ? 0.80 : 0.66;
      const bellyHex = isFox ? 0xf0eadc : isCoyote ? 0xd8c8a8 : 0xb8b5ae;
      const bellyTex = this.getFurTex(`${a.species}_belly`, bellyHex, isFox ? 0xe0d6c2 : spec.coatColor, a.species.length * 41);
      const bellyMat = this.getSharedMat(`${a.species}_canid_belly`, () => new THREE.MeshStandardMaterial({ map: bellyTex, roughness: 0.9, metalness: 0.02 }));
      const noseMat = this.getSharedMat('canid_nose', () => new THREE.MeshStandardMaterial({ color: 0x161718, roughness: 0.42, metalness: 0.08 }));
      const eyeMat = this.getSharedMat(`${a.species}_canid_eye`, () => new THREE.MeshStandardMaterial({
        color: isFox ? 0xf0b83a : a.species === 'timber_wolf' ? 0xe8b948 : 0xdfb14c,
        emissive: isFox ? 0x6e4a0c : a.species === 'timber_wolf' ? 0x8a6412 : 0x684b0e,
        emissiveIntensity: 0.42,
        roughness: 0.3,
      }));
      const foxRussetTex = isFox ? this.getFurTex('fox_russet', 0x8f3414, 0xc25422, 67, 0.32) : undefined;
      const coyoteSaddleTex = isCoyote ? this.getFurTex('coyote_saddle', 0x6c5942, 0x998468, 79, 0.3) : undefined;
      const backAccentMat = isFox && foxRussetTex
        ? this.getSharedMat('fox_russet_back', () => new THREE.MeshStandardMaterial({ map: foxRussetTex, roughness: 0.92, metalness: 0.0 }))
        : isCoyote && coyoteSaddleTex
          ? this.getSharedMat('coyote_saddle_back', () => new THREE.MeshStandardMaterial({ map: coyoteSaddleTex, roughness: 0.92, metalness: 0.0 }))
          : darkMat;

      const legH = (isFox ? 0.42 : isCoyote ? 0.48 : 0.46) * s;
      // Muscular front chest & shoulder ruff
      const chest = makeBox((isFox ? 0.34 : isCoyote ? 0.35 : 0.38) * s, (isFox ? 0.33 : 0.35) * s, 0.44 * s, coatMat);
      chest.position.set(0, legH + 0.17 * s, 0.20 * s);
      bodyGroup.add(chest);

      const ruff = makeBox((isFox ? 0.37 : isCoyote ? 0.38 : 0.42) * s, 0.30 * s, 0.24 * s, isFox ? coatMat : isCoyote ? backAccentMat : darkMat);
      ruff.position.set(0, legH + 0.21 * s, 0.34 * s);
      bodyGroup.add(ruff);

      // Cream chest bib & underbelly
      const underChest = makeBox(0.28 * s, 0.11 * s, 0.44 * s, bellyMat);
      underChest.position.set(0, legH + 0.03 * s, 0.18 * s);
      bodyGroup.add(underChest);
      if (isFox || isCoyote) {
        const chestBib = makeBox((isFox ? 0.26 : 0.24) * s, (isFox ? 0.22 : 0.20) * s, 0.14 * s, bellyMat);
        chestBib.position.set(0, legH + 0.14 * s, 0.42 * s);
        bodyGroup.add(chestBib);
      }

      // Lean tucked canine waist & athletic hindquarters
      const flank = makeBox((isFox ? 0.28 : isCoyote ? 0.29 : 0.31) * s, 0.27 * s, (isFox || isCoyote ? 0.48 : 0.46) * s, coatMat);
      flank.position.set(0, legH + 0.185 * s, -0.18 * s);
      bodyGroup.add(flank);

      const spineStripe = makeBox((isCoyote ? 0.22 : 0.18) * s, 0.055 * s, 0.74 * s, backAccentMat);
      spineStripe.position.set(0, legH + 0.35 * s, 0.01 * s);
      bodyGroup.add(spineStripe);

      // Lush bushy angled tail (white brush tip on Red Fox, dark brush tip on Coyote & Wolf)
      const tailW = isFox ? 0.165 * s : isCoyote ? 0.145 * s : 0.12 * s;
      const tailH = isFox ? 0.175 * s : isCoyote ? 0.15 * s : 0.13 * s;
      const tailBase = makeBox(tailW, tailH, (isFox ? 0.42 : isCoyote ? 0.38 : 0.34) * s, coatMat);
      tailBase.position.set(0, legH + 0.22 * s, -0.54 * s);
      tailBase.rotation.x = isFox ? -0.26 : -0.44;
      bodyGroup.add(tailBase);
      if (isFox) {
        const tailMid = makeBox(0.18 * s, 0.185 * s, 0.28 * s, backAccentMat);
        tailMid.position.set(0, legH + 0.16 * s, -0.78 * s);
        tailMid.rotation.x = -0.18;
        bodyGroup.add(tailMid);
        const tailWhiteTip = makeBox(0.14 * s, 0.145 * s, 0.24 * s, bellyMat);
        tailWhiteTip.position.set(0, legH + 0.12 * s, -0.98 * s);
        tailWhiteTip.rotation.x = -0.1;
        bodyGroup.add(tailWhiteTip);
      } else if (isCoyote) {
        const tailMid = makeBox(0.155 * s, 0.15 * s, 0.24 * s, backAccentMat);
        tailMid.position.set(0, legH + 0.14 * s, -0.75 * s);
        tailMid.rotation.x = -0.32;
        bodyGroup.add(tailMid);
        const tailTip = makeBox(0.115 * s, 0.12 * s, 0.20 * s, darkMat);
        tailTip.position.set(0, legH + 0.08 * s, -0.90 * s);
        tailTip.rotation.x = -0.22;
        bodyGroup.add(tailTip);
      } else {
        const tailTip = makeBox(0.10 * s, 0.11 * s, 0.22 * s, darkMat);
        tailTip.position.set(0, legH + 0.11 * s, -0.74 * s);
        tailTip.rotation.x = -0.26;
        bodyGroup.add(tailTip);
      }

      // Forward-angled Neck & Sculpted Lupine/Vulpine Head Pivot
      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, legH + 0.25 * s, 0.42 * s);
      bodyGroup.add(neckPivot);

      const neck = makeBox(0.22 * s, 0.21 * s, 0.24 * s, coatMat);
      neck.position.set(0, 0.07 * s, 0.07 * s);
      neck.rotation.x = 0.34;
      neckPivot.add(neck);

      // Cranium + cheek ruff
      const cranium = makeBox((isFox || isCoyote ? 0.24 : 0.25) * s, 0.21 * s, 0.26 * s, coatMat);
      cranium.position.set(0, 0.15 * s, 0.22 * s);
      neckPivot.add(cranium);

      const cheekRuff = makeBox((isFox ? 0.31 : isCoyote ? 0.28 : 0.29) * s, 0.125 * s, 0.14 * s, bellyMat);
      cheekRuff.position.set(0, 0.095 * s, 0.19 * s);
      neckPivot.add(cheekRuff);

      // Elongated Muzzle (sleek tapered on Fox & Coyote) + Lower Jaw + Black Nose Tip
      const snout = makeBox((isFox ? 0.115 : isCoyote ? 0.128 : 0.14) * s, (isFox ? 0.095 : 0.105) * s, (isFox || isCoyote ? 0.27 : 0.24) * s, isCoyote ? backAccentMat : coatMat);
      snout.position.set(0, 0.12 * s, (isFox || isCoyote ? 0.45 : 0.44) * s);
      neckPivot.add(snout);

      const lowerJaw = makeBox((isFox ? 0.105 : 0.115) * s, 0.055 * s, (isFox || isCoyote ? 0.23 : 0.20) * s, bellyMat);
      lowerJaw.position.set(0, 0.058 * s, (isFox || isCoyote ? 0.43 : 0.42) * s);
      neckPivot.add(lowerJaw);

      const nose = makeBox(0.062 * s, 0.052 * s, 0.05 * s, noseMat);
      nose.position.set(0, 0.14 * s, (isFox ? 0.60 : isCoyote ? 0.58 : 0.56) * s);
      neckPivot.add(nose);

      // Amber predator eyes & tall upright pointed ears (fox & coyote have tall inner-tufted ears!)
      for (const side of [-1, 1]) {
        const eye = makeBox(0.042 * s, 0.036 * s, 0.03 * s, eyeMat);
        eye.position.set(side * 0.088 * s, 0.195 * s, 0.345 * s);
        neckPivot.add(eye);

        const earBase = makeBox((isFox ? 0.084 : isCoyote ? 0.078 : 0.072) * s, (isFox ? 0.165 : isCoyote ? 0.155 : 0.13) * s, 0.068 * s, isCoyote ? backAccentMat : darkMat);
        earBase.position.set(side * 0.09 * s, (isFox ? 0.32 : isCoyote ? 0.315 : 0.30) * s, 0.17 * s);
        earBase.rotation.z = -side * 0.12;
        earBase.rotation.x = 0.14;
        neckPivot.add(earBase);

        if (isFox || isCoyote) {
          const earInner = makeBox(0.046 * s, (isFox ? 0.12 : 0.11) * s, 0.025 * s, bellyMat);
          earInner.position.set(side * 0.088 * s, (isFox ? 0.305 : 0.30) * s, 0.205 * s);
          earInner.rotation.z = -side * 0.12;
          earInner.rotation.x = 0.14;
          neckPivot.add(earInner);
        }

        const earTip = makeBox(0.046 * s, (isFox || isCoyote ? 0.07 : 0.06) * s, 0.048 * s, darkMat);
        earTip.position.set(side * 0.098 * s, (isFox ? 0.42 : isCoyote ? 0.405 : 0.38) * s, 0.18 * s);
        neckPivot.add(earTip);
      }

      // 4 Long Articulated Legs (Red Fox has dark charcoal stockings; Coyote has warm tawny forearms!)
      const legs: THREE.Group[] = [];
      const legOffsets: Array<[number, number, boolean]> = [
        [-0.125 * s, 0.28 * s, true],
        [0.125 * s, 0.28 * s, true],
        [-0.118 * s, -0.30 * s, false],
        [0.118 * s, -0.30 * s, false],
      ];
      for (const [lx, lz, isFront] of legOffsets) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, legH, lz);
        const upper = makeBox((isFox ? 0.088 : 0.095) * s, legH * 0.48, isFront ? 0.105 * s : 0.13 * s, coatMat);
        upper.position.set(0, -legH * 0.24, isFront ? 0 : -0.02 * s);
        pivot.add(upper);

        const lower = makeBox((isFox ? 0.068 : 0.075) * s, legH * 0.52, 0.08 * s, isCoyote ? bellyMat : darkMat);
        lower.position.set(0, -legH * 0.72, 0.01 * s);
        pivot.add(lower);

        const paw = makeBox(0.086 * s, 0.052 * s, 0.12 * s, isFox ? darkMat : isCoyote ? backAccentMat : bellyMat);
        paw.position.set(0, -legH + 0.026 * s, 0.028 * s);
        pivot.add(paw);

        bodyGroup.add(pivot);
        legs.push(pivot);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      chest.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.018, 0);
      shadowMesh.scale.set(0.54 * s, 1, 1.08 * s);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    // Dedicated Authentic Wyoming Black Bear Model (rare apex woodland scavenger/forager):
    // Broad barrel torso, muscular shoulder hump, heavy rounded paws with claws,
    // blocky ursine skull, iconic tan-brown muzzle & dark nose, short rounded ears & stub tail.
    if (a.species === 'black_bear') {
      const bearFurTex = this.getFurTex('black_bear_fur', 0x1e1b1a, 0x302925, 83, 0.26);
      const bearMat = this.getSharedMat('black_bear_body', () => new THREE.MeshStandardMaterial({ map: bearFurTex, roughness: 0.94, metalness: 0.0 }));
      const bearDarkMat = this.getSharedMat('black_bear_dark', () => new THREE.MeshStandardMaterial({ color: 0x141212, roughness: 0.95, metalness: 0.0 }));
      const muzzleTex = this.getFurTex('black_bear_muzzle', 0x76583d, 0x563f2a, 91, 0.22);
      const muzzleMat = this.getSharedMat('black_bear_muzzle', () => new THREE.MeshStandardMaterial({ map: muzzleTex, roughness: 0.88, metalness: 0.0 }));
      const clawMat = this.getSharedMat('black_bear_claw', () => new THREE.MeshStandardMaterial({ color: 0xd0c6b2, roughness: 0.52, metalness: 0.06 }));
      const noseMat = this.getSharedMat('canid_nose', () => new THREE.MeshStandardMaterial({ color: 0x161718, roughness: 0.42, metalness: 0.08 }));
      const eyeMat = this.getSharedMat('black_bear_eye', () => new THREE.MeshStandardMaterial({
        color: 0xb87f35,
        emissive: 0x422b0c,
        emissiveIntensity: 0.35,
        roughness: 0.3,
      }));

      const legH = 0.50;
      // Heavy barrel torso
      const torso = makeBox(0.66, 0.54, 1.18, bearMat);
      torso.position.set(0, legH + 0.28, -0.02);
      bodyGroup.add(torso);

      // Broad shoulder hump & deep chest brisket
      const hump = makeBox(0.58, 0.16, 0.48, bearMat);
      hump.position.set(0, legH + 0.58, 0.28);
      bodyGroup.add(hump);

      const brisket = makeBox(0.52, 0.22, 0.42, bearDarkMat);
      brisket.position.set(0, legH + 0.07, 0.40);
      bodyGroup.add(brisket);

      // Rounded haunch rump & dark stub tail
      const rump = makeBox(0.62, 0.50, 0.38, bearMat);
      rump.position.set(0, legH + 0.26, -0.60);
      bodyGroup.add(rump);

      const stubTail = makeBox(0.14, 0.14, 0.16, bearDarkMat);
      stubTail.position.set(0, legH + 0.34, -0.82);
      stubTail.rotation.x = 0.35;
      bodyGroup.add(stubTail);

      // Thick muscular neck & blocky ursine head pivot
      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, legH + 0.36, 0.54);
      bodyGroup.add(neckPivot);

      const neck = makeBox(0.46, 0.36, 0.28, bearMat);
      neck.position.set(0, 0.04, 0.08);
      neckPivot.add(neck);

      const cranium = makeBox(0.42, 0.34, 0.36, bearMat);
      cranium.position.set(0, 0.09, 0.30);
      neckPivot.add(cranium);

      const brow = makeBox(0.38, 0.09, 0.22, bearDarkMat);
      brow.position.set(0, 0.23, 0.38);
      neckPivot.add(brow);

      // Signature tan-ochre muzzle + lower jaw + wet black nose
      const muzzle = makeBox(0.22, 0.15, 0.26, muzzleMat);
      muzzle.position.set(0, 0.03, 0.56);
      neckPivot.add(muzzle);

      const lowerJaw = makeBox(0.19, 0.07, 0.22, muzzleMat);
      lowerJaw.position.set(0, -0.06, 0.54);
      neckPivot.add(lowerJaw);

      const nose = makeBox(0.11, 0.075, 0.065, noseMat);
      nose.position.set(0, 0.06, 0.70);
      neckPivot.add(nose);

      // Warm dark-amber eyes & short rounded ears with brown inner patch
      for (const side of [-1, 1]) {
        const eye = makeBox(0.046, 0.040, 0.03, eyeMat);
        eye.position.set(side * 0.135, 0.145, 0.48);
        neckPivot.add(eye);

        const ear = makeBox(0.115, 0.115, 0.068, bearDarkMat);
        ear.position.set(side * 0.175, 0.295, 0.24);
        neckPivot.add(ear);

        const earInner = makeBox(0.068, 0.068, 0.025, muzzleMat);
        earInner.position.set(side * 0.175, 0.295, 0.278);
        neckPivot.add(earInner);
      }

      // 4 Sturdy Pillar Legs with wide paws & 3 ivory claws per paw
      const legs: THREE.Group[] = [];
      const legOffsets: Array<[number, number, boolean]> = [
        [-0.22, 0.34, true],
        [0.22, 0.34, true],
        [-0.21, -0.44, false],
        [0.21, -0.44, false],
      ];
      for (const [lx, lz, isFront] of legOffsets) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, legH, lz);
        const upper = makeBox(isFront ? 0.20 : 0.23, legH * 0.56, isFront ? 0.22 : 0.26, bearMat);
        upper.position.set(0, -legH * 0.26, isFront ? 0 : -0.02);
        pivot.add(upper);

        const lower = makeBox(0.175, legH * 0.48, 0.185, bearDarkMat);
        lower.position.set(0, -legH * 0.72, 0.01);
        pivot.add(lower);

        const paw = makeBox(0.195, 0.085, 0.25, bearDarkMat);
        paw.position.set(0, -legH + 0.042, 0.045);
        pivot.add(paw);

        for (let ci = -1; ci <= 1; ci++) {
          const claw = makeBox(0.026, 0.03, 0.065, clawMat);
          claw.position.set(ci * 0.058, -legH + 0.025, 0.185);
          pivot.add(claw);
        }

        bodyGroup.add(pivot);
        legs.push(pivot);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      torso.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.018, 0);
      shadowMesh.scale.set(0.76, 1, 1.32);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    // Dedicated Proportional Wyoming Pasture Cow (replaces blocky box-patch monstrosity!)
    // Organic piebald hide texture baked onto body (no proud black slabs!), thick sturdy cream legs
    // with dark hooves, broad sculpted barrel chest, withers ridge, muzzle/snout, ears & modest horns.
    if (a.species === 'cow') {
      const cowSalt = (a.id * 17 + 5) % 97;
      const cowHideKey = `cow_hide_${cowSalt % 4}`;
      let cowHideTex = this.furTexCache.get(cowHideKey);
      if (!cowHideTex) {
        cowHideTex = makeCowHideTexture(0xe2dbd0, cowSalt % 2 === 0 ? 0x3b312a : 0x5c3c28, cowSalt + 11);
        this.furTexCache.set(cowHideKey, cowHideTex);
      }
      const cowHideMat = this.getSharedMat(cowHideKey, () => new THREE.MeshStandardMaterial({ map: cowHideTex, roughness: 0.92, metalness: 0.0 }));
      const cowCreamTex = this.getFurTex('cow_cream', 0xe2dbd0, 0xc9bfb0, 37, 0.16);
      const cowCreamMat = this.getSharedMat('cow_cream', () => new THREE.MeshStandardMaterial({ map: cowCreamTex, roughness: 0.92, metalness: 0.0 }));
      const muzzleMat = this.getSharedMat('cow_muzzle', () => new THREE.MeshStandardMaterial({ color: 0x6f5956, roughness: 0.65, metalness: 0.04 }));
      const hoofMat = this.getSharedMat('cow_hoof', () => new THREE.MeshStandardMaterial({ color: 0x26211d, roughness: 0.72, metalness: 0.08 }));
      const eyeMat = this.getSharedMat('cow_eye', () => new THREE.MeshStandardMaterial({ color: 0x161412, roughness: 0.3, metalness: 0.1 }));
      const udderMat = this.getSharedMat('cow_udder', () => new THREE.MeshStandardMaterial({ color: 0xd4a6a0, roughness: 0.85, metalness: 0.0 }));

      const legH = 0.56;
      // Broad rounded bovine barrel torso (uses baked organic piebald texture!)
      const barrel = makeBox(0.76, 0.64, 1.48, cowHideMat);
      barrel.position.set(0, legH + 0.32, 0);
      bodyGroup.add(barrel);

      // Shoulder withers hump & brisket dewlap for authentic beef silhouette
      const withers = makeBox(0.68, 0.14, 0.62, cowHideMat);
      withers.position.set(0, legH + 0.65, 0.36);
      bodyGroup.add(withers);

      const brisket = makeBox(0.50, 0.20, 0.54, cowCreamMat);
      brisket.position.set(0, legH + 0.05, 0.44);
      bodyGroup.add(brisket);

      const rump = makeBox(0.72, 0.58, 0.32, cowHideMat);
      rump.position.set(0, legH + 0.32, -0.70);
      bodyGroup.add(rump);

      // Subtle under-belly & udder
      const belly = makeBox(0.58, 0.08, 0.92, cowCreamMat);
      belly.position.set(0, legH - 0.02, -0.05);
      bodyGroup.add(belly);

      const udder = makeBox(0.28, 0.12, 0.28, udderMat);
      udder.position.set(0, legH - 0.06, -0.38);
      bodyGroup.add(udder);

      // Hanging switch tail with dark tuft
      const tailStem = makeBox(0.065, 0.48, 0.065, cowCreamMat);
      tailStem.position.set(0, legH + 0.24, -0.87);
      tailStem.rotation.x = 0.08;
      bodyGroup.add(tailStem);
      const tailTuft = makeBox(0.09, 0.18, 0.09, hoofMat);
      tailTuft.position.set(0, legH - 0.04, -0.90);
      bodyGroup.add(tailTuft);

      // Thick muscular bovine neck & sculpted wide head
      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, legH + 0.40, 0.68);
      bodyGroup.add(neckPivot);

      const neck = makeBox(0.46, 0.42, 0.36, cowHideMat);
      neck.position.set(0, 0.08, 0.12);
      neck.rotation.x = 0.22;
      neckPivot.add(neck);

      const cranium = makeBox(0.42, 0.36, 0.34, cowCreamMat);
      cranium.position.set(0, 0.18, 0.38);
      neckPivot.add(cranium);

      // Broad wide cow snout/muzzle with dark nostrils
      const snout = makeBox(0.32, 0.22, 0.26, cowCreamMat);
      snout.position.set(0, 0.09, 0.58);
      neckPivot.add(snout);

      const nosePad = makeBox(0.28, 0.15, 0.08, muzzleMat);
      nosePad.position.set(0, 0.08, 0.72);
      neckPivot.add(nosePad);

      // Outward-flopped ears, gentle dark eyes, and short curved cream horns
      for (const side of [-1, 1]) {
        const eye = makeBox(0.045, 0.055, 0.055, eyeMat);
        eye.position.set(side * 0.205, 0.24, 0.44);
        neckPivot.add(eye);

        const ear = makeBox(0.18, 0.09, 0.09, cowHideMat);
        ear.position.set(side * 0.28, 0.26, 0.32);
        ear.rotation.z = side * -0.22;
        ear.rotation.y = side * 0.18;
        neckPivot.add(ear);

        const hornBase = makeBox(0.085, 0.065, 0.065, antlerMat);
        hornBase.position.set(side * 0.22, 0.35, 0.34);
        hornBase.rotation.z = side * 0.32;
        const hornTip = makeBox(0.055, 0.11, 0.055, antlerMat);
        hornTip.position.set(side * 0.27, 0.41, 0.36);
        hornTip.rotation.z = side * -0.18;
        neckPivot.add(hornBase, hornTip);
      }

      // 4 Sturdy anatomical cow legs with thick thighs/shoulders & dark hooves (no stick legs!)
      const legs: THREE.Group[] = [];
      const legOffsets: Array<[number, number, boolean]> = [
        [-0.25, 0.48, true],
        [0.25, 0.48, true],
        [-0.26, -0.50, false],
        [0.26, -0.50, false],
      ];
      for (const [lx, lz, isFront] of legOffsets) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, legH, lz);
        const upper = makeBox(isFront ? 0.19 : 0.23, legH * 0.54, isFront ? 0.21 : 0.26, cowCreamMat);
        upper.position.set(0, -legH * 0.26, isFront ? 0 : -0.02);
        pivot.add(upper);

        const lower = makeBox(0.14, legH * 0.42, 0.15, cowCreamMat);
        lower.position.set(0, -legH * 0.72, 0.01);
        pivot.add(lower);

        const hoof = makeBox(0.155, 0.09, 0.185, hoofMat);
        hoof.position.set(0, -legH + 0.045, 0.025);
        pivot.add(hoof);

        bodyGroup.add(pivot);
        legs.push(pivot);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      barrel.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.03, 0);
      shadowMesh.scale.set(1.25, 1, 2.05);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    // Dedicated High-Craft Articulated Deer / Mule Deer (fox/wolf/cow/squirrel quality!):
    // Sleek shoulder withers, tucked flank, cream underbelly & rump patch, flagged white-underside tail,
    // long graceful neck, sculpted tapered muzzle with dark nose, glossy eyes, tall pale-lined ears,
    // multi-tine branching antlers on stags & slender jointed legs with dark fetlocks/hooves!
    if (isDeer) {
      const isMule = a.species === 'mule_deer';
      const s = isMule ? 1.06 : 0.96;
      const creamTex = this.getFurTex(`${a.species}_cream`, 0xeee5d5, 0xd4c3a7, isMule ? 53 : 47, 0.18);
      const backTex = this.getFurTex(`${a.species}_back`, isMule ? 0x6e5b47 : 0x7c502b, isMule ? 0x524234 : 0x5a371b, 61, 0.24);
      const hoofTex = this.getFurTex(`${a.species}_hoof`, 0x26211d, 0x171412, 71, 0.18);
      const creamMat = this.getSharedMat(`${a.species}_cream`, () => new THREE.MeshStandardMaterial({ map: creamTex, roughness: 0.9, metalness: 0.0 }));
      const backMat = this.getSharedMat(`${a.species}_back`, () => new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.92, metalness: 0.0 }));
      const hoofMat = this.getSharedMat(`${a.species}_hoof`, () => new THREE.MeshStandardMaterial({ map: hoofTex, roughness: 0.72, metalness: 0.06 }));
      const eyeMat = this.getSharedMat('ungulate_eye', () => new THREE.MeshStandardMaterial({ color: 0x151110, roughness: 0.22, metalness: 0.1 }));
      const noseMat = this.getSharedMat('ungulate_nose', () => new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.4, metalness: 0.08 }));

      const legH = 0.68 * s;

      // Sculpted chest, ribcage, tucked waist & plump haunches
      const chest = makeBox(0.38 * s, 0.40 * s, 0.46 * s, coatMat);
      chest.position.set(0, legH + 0.19 * s, 0.28 * s);
      bodyGroup.add(chest);

      const withers = makeBox(0.32 * s, 0.10 * s, 0.34 * s, backMat);
      withers.position.set(0, legH + 0.41 * s, 0.26 * s);
      bodyGroup.add(withers);

      const midTorso = makeBox(0.36 * s, 0.36 * s, 0.48 * s, coatMat);
      midTorso.position.set(0, legH + 0.21 * s, -0.08 * s);
      bodyGroup.add(midTorso);

      const haunch = makeBox(0.40 * s, 0.38 * s, 0.36 * s, coatMat);
      haunch.position.set(0, legH + 0.20 * s, -0.40 * s);
      bodyGroup.add(haunch);

      const spineStripe = makeBox(0.14 * s, 0.04 * s, 0.88 * s, backMat);
      spineStripe.position.set(0, legH + 0.40 * s, -0.10 * s);
      bodyGroup.add(spineStripe);

      // Soft cream underbelly, chest brisket & iconic white rump patch
      const belly = makeBox(0.28 * s, 0.08 * s, 0.82 * s, creamMat);
      belly.position.set(0, legH + 0.01 * s, -0.06 * s);
      bodyGroup.add(belly);

      const brisket = makeBox(0.28 * s, 0.24 * s, 0.12 * s, creamMat);
      brisket.position.set(0, legH + 0.14 * s, 0.50 * s);
      bodyGroup.add(brisket);

      const rumpPatch = makeBox(0.30 * s, 0.28 * s, 0.08 * s, creamMat);
      rumpPatch.position.set(0, legH + 0.18 * s, -0.57 * s);
      bodyGroup.add(rumpPatch);

      // Flagged tail (dark top coat + bright cream underside)
      const tailTop = makeBox(0.10 * s, 0.08 * s, 0.24 * s, isMule ? backMat : coatMat);
      tailTop.position.set(0, legH + 0.29 * s, -0.66 * s);
      tailTop.rotation.x = 0.52;
      bodyGroup.add(tailTop);

      const tailUnder = makeBox(0.11 * s, 0.06 * s, 0.22 * s, creamMat);
      tailUnder.position.set(0, legH + 0.25 * s, -0.65 * s);
      tailUnder.rotation.x = 0.52;
      bodyGroup.add(tailUnder);

      // Graceful arched neck & alert sculpted deer head pivot
      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, legH + 0.28 * s, 0.46 * s);
      bodyGroup.add(neckPivot);

      const neckLower = makeBox(0.24 * s, 0.34 * s, 0.26 * s, coatMat);
      neckLower.position.set(0, 0.14 * s, 0.07 * s);
      neckLower.rotation.x = 0.34;
      neckPivot.add(neckLower);

      const throatPatch = makeBox(0.16 * s, 0.30 * s, 0.08 * s, creamMat);
      throatPatch.position.set(0, 0.15 * s, 0.19 * s);
      throatPatch.rotation.x = 0.34;
      neckPivot.add(throatPatch);

      const neckUpper = makeBox(0.19 * s, 0.26 * s, 0.20 * s, coatMat);
      neckUpper.position.set(0, 0.35 * s, 0.16 * s);
      neckUpper.rotation.x = 0.18;
      neckPivot.add(neckUpper);

      const cranium = makeBox(0.22 * s, 0.19 * s, 0.25 * s, coatMat);
      cranium.position.set(0, 0.48 * s, 0.24 * s);
      neckPivot.add(cranium);

      const forehead = makeBox(0.16 * s, 0.06 * s, 0.18 * s, backMat);
      forehead.position.set(0, 0.58 * s, 0.26 * s);
      neckPivot.add(forehead);

      // Tapered muzzle, cream chin & wet dark nose tip
      const muzzle = makeBox(0.125 * s, 0.115 * s, 0.22 * s, coatMat);
      muzzle.position.set(0, 0.43 * s, 0.43 * s);
      neckPivot.add(muzzle);

      const chin = makeBox(0.105 * s, 0.048 * s, 0.18 * s, creamMat);
      chin.position.set(0, 0.37 * s, 0.42 * s);
      neckPivot.add(chin);

      const nose = makeBox(0.08 * s, 0.06 * s, 0.055 * s, noseMat);
      nose.position.set(0, 0.45 * s, 0.545 * s);
      neckPivot.add(nose);

      // Pale eye rings, glossy dark bead eyes & oversized alert ears (extra large on Mule Deer!)
      const earH = (isMule ? 0.24 : 0.19) * s;
      const earW = (isMule ? 0.095 : 0.075) * s;
      for (const side of [-1, 1]) {
        const ring = makeBox(0.032 * s, 0.055 * s, 0.055 * s, creamMat);
        ring.position.set(side * 0.108 * s, 0.505 * s, 0.31 * s);
        const eye = makeBox(0.036 * s, 0.04 * s, 0.04 * s, eyeMat);
        eye.position.set(side * 0.114 * s, 0.505 * s, 0.315 * s);
        neckPivot.add(ring, eye);

        const ear = makeBox(earW, earH, 0.055 * s, coatMat);
        ear.position.set(side * 0.12 * s, 0.62 * s, 0.19 * s);
        ear.rotation.z = -side * 0.42;
        ear.rotation.x = -0.18;
        const earInner = makeBox(earW * 0.62, earH * 0.72, 0.024 * s, creamMat);
        earInner.position.set(side * 0.118 * s, 0.615 * s, 0.215 * s);
        earInner.rotation.z = -side * 0.42;
        earInner.rotation.x = -0.18;
        neckPivot.add(ear, earInner);
      }

      // Multi-tine branching antlers on bucks/stags
      if (spec.hasAntlers && a.id % 3 !== 0) {
        const antS = isMule ? 1.08 : 0.92;
        for (const side of [-1, 1]) {
          const brow = makeBox(0.036 * antS, 0.22 * antS, 0.036 * antS, antlerMat);
          brow.position.set(side * 0.10 * antS, 0.65 * s, 0.22 * s);
          brow.rotation.z = -side * 0.45;
          brow.rotation.x = -0.22;
          neckPivot.add(brow);

          const mainBeam = makeBox(0.034 * antS, 0.36 * antS, 0.034 * antS, antlerMat);
          mainBeam.position.set(side * 0.22 * antS, 0.80 * s, 0.19 * s);
          mainBeam.rotation.z = -side * 0.62;
          mainBeam.rotation.x = 0.18;
          neckPivot.add(mainBeam);

          const tine1 = makeBox(0.028 * antS, 0.20 * antS, 0.028 * antS, antlerMat);
          tine1.position.set(side * 0.22 * antS, 0.84 * s, 0.30 * s);
          tine1.rotation.z = -side * 0.18;
          tine1.rotation.x = 0.34;
          neckPivot.add(tine1);

          const tine2 = makeBox(0.026 * antS, 0.18 * antS, 0.026 * antS, antlerMat);
          tine2.position.set(side * 0.33 * antS, 0.90 * s, 0.18 * s);
          tine2.rotation.z = -side * 0.28;
          neckPivot.add(tine2);

          if (isMule) {
            const tine3 = makeBox(0.024 * antS, 0.16 * antS, 0.024 * antS, antlerMat);
            tine3.position.set(side * 0.31 * antS, 0.95 * s, 0.29 * s);
            tine3.rotation.x = 0.28;
            neckPivot.add(tine3);
          }
        }
      }

      // 4 Slender Articulated Deer Legs (muscular upper thigh/shoulder, slim lower cannon, dark fetlock & cloven hoof)
      const legs: THREE.Group[] = [];
      const legOffsets: Array<[number, number, boolean]> = [
        [-0.135 * s, 0.38 * s, true],
        [0.135 * s, 0.38 * s, true],
        [-0.145 * s, -0.40 * s, false],
        [0.145 * s, -0.40 * s, false],
      ];
      for (const [lx, lz, isFront] of legOffsets) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, legH, lz);

        const upper = makeBox(isFront ? 0.105 * s : 0.13 * s, legH * 0.45, isFront ? 0.12 * s : 0.165 * s, coatMat);
        upper.position.set(0, -legH * 0.22, isFront ? 0 : -0.015 * s);
        pivot.add(upper);

        const lower = makeBox(0.068 * s, legH * 0.48, 0.075 * s, creamMat);
        lower.position.set(0, -legH * 0.68, 0.01 * s);
        pivot.add(lower);

        const fetlock = makeBox(0.074 * s, legH * 0.10, 0.088 * s, backMat);
        fetlock.position.set(0, -legH * 0.89, 0.015 * s);
        pivot.add(fetlock);

        const hoof = makeBox(0.082 * s, 0.065 * s, 0.105 * s, hoofMat);
        hoof.position.set(0, -legH + 0.032 * s, 0.025 * s);
        pivot.add(hoof);

        bodyGroup.add(pivot);
        legs.push(pivot);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      midTorso.castShadow = true;
      chest.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.024, 0);
      shadowMesh.scale.set(0.68 * s, 1, 1.32 * s);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    // Dedicated High-Craft Articulated Elk (Bull/Cow — stately dark chocolate mane, pale tan flank, ivory rump patch,
    // heavy arched neck, sculpted Roman muzzle & sweeping multi-tine antlers!)
    if (a.species === 'elk') {
      const s = 1.24;
      const maneTex = this.getFurTex('elk_mane', 0x3b2a1d, 0x261a11, 83, 0.28);
      const flankTex = this.getFurTex('elk_flank', 0xb39772, 0x8d7250, 89, 0.22);
      const rumpTex = this.getFurTex('elk_rump', 0xebe0c7, 0xd4c3a3, 97, 0.16);
      const hoofTex = this.getFurTex('elk_hoof', 0x231d19, 0x151210, 101, 0.18);
      const maneMat = this.getSharedMat('elk_mane', () => new THREE.MeshStandardMaterial({ map: maneTex, roughness: 0.92, metalness: 0.0 }));
      const flankMat = this.getSharedMat('elk_flank', () => new THREE.MeshStandardMaterial({ map: flankTex, roughness: 0.9, metalness: 0.0 }));
      const rumpMat = this.getSharedMat('elk_rump', () => new THREE.MeshStandardMaterial({ map: rumpTex, roughness: 0.9, metalness: 0.0 }));
      const hoofMat = this.getSharedMat('elk_hoof', () => new THREE.MeshStandardMaterial({ map: hoofTex, roughness: 0.72, metalness: 0.06 }));
      const eyeMat = this.getSharedMat('elk_eye', () => new THREE.MeshStandardMaterial({ color: 0x151110, roughness: 0.22, metalness: 0.1 }));
      const noseMat = this.getSharedMat('elk_nose', () => new THREE.MeshStandardMaterial({ color: 0x1b1614, roughness: 0.4, metalness: 0.08 }));

      const legH = 0.72 * s;

      // Broad deep chest, prominent elk shoulder hump, pale muscular barrel & ivory rump
      const chest = makeBox(0.46 * s, 0.48 * s, 0.50 * s, maneMat);
      chest.position.set(0, legH + 0.22 * s, 0.30 * s);
      bodyGroup.add(chest);

      const withers = makeBox(0.38 * s, 0.14 * s, 0.38 * s, maneMat);
      withers.position.set(0, legH + 0.48 * s, 0.28 * s);
      bodyGroup.add(withers);

      const midTorso = makeBox(0.44 * s, 0.44 * s, 0.56 * s, flankMat);
      midTorso.position.set(0, legH + 0.24 * s, -0.09 * s);
      bodyGroup.add(midTorso);

      const haunch = makeBox(0.46 * s, 0.44 * s, 0.38 * s, flankMat);
      haunch.position.set(0, legH + 0.22 * s, -0.44 * s);
      bodyGroup.add(haunch);

      const belly = makeBox(0.34 * s, 0.09 * s, 0.88 * s, maneMat);
      belly.position.set(0, legH + 0.01 * s, -0.06 * s);
      bodyGroup.add(belly);

      const rumpPatch = makeBox(0.38 * s, 0.34 * s, 0.10 * s, rumpMat);
      rumpPatch.position.set(0, legH + 0.22 * s, -0.62 * s);
      bodyGroup.add(rumpPatch);

      const tail = makeBox(0.11 * s, 0.12 * s, 0.10 * s, rumpMat);
      tail.position.set(0, legH + 0.34 * s, -0.67 * s);
      tail.rotation.x = 0.22;
      bodyGroup.add(tail);

      // Thick shaggy dark brown neck mane + sculpted elk head
      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, legH + 0.32 * s, 0.48 * s);
      bodyGroup.add(neckPivot);

      const neckLower = makeBox(0.32 * s, 0.38 * s, 0.32 * s, maneMat);
      neckLower.position.set(0, 0.14 * s, 0.09 * s);
      neckLower.rotation.x = 0.42;
      neckPivot.add(neckLower);

      const neckShag = makeBox(0.24 * s, 0.34 * s, 0.14 * s, maneMat);
      neckShag.position.set(0, 0.10 * s, 0.22 * s);
      neckShag.rotation.x = 0.38;
      neckPivot.add(neckShag);

      const neckUpper = makeBox(0.23 * s, 0.26 * s, 0.22 * s, maneMat);
      neckUpper.position.set(0, 0.36 * s, 0.20 * s);
      neckUpper.rotation.x = 0.24;
      neckPivot.add(neckUpper);

      const cranium = makeBox(0.24 * s, 0.21 * s, 0.27 * s, maneMat);
      cranium.position.set(0, 0.48 * s, 0.28 * s);
      neckPivot.add(cranium);

      const muzzle = makeBox(0.14 * s, 0.13 * s, 0.26 * s, flankMat);
      muzzle.position.set(0, 0.42 * s, 0.48 * s);
      neckPivot.add(muzzle);

      const nose = makeBox(0.09 * s, 0.07 * s, 0.06 * s, noseMat);
      nose.position.set(0, 0.44 * s, 0.61 * s);
      neckPivot.add(nose);

      for (const side of [-1, 1]) {
        const eye = makeBox(0.036 * s, 0.04 * s, 0.042 * s, eyeMat);
        eye.position.set(side * 0.122 * s, 0.51 * s, 0.34 * s);
        neckPivot.add(eye);

        const ear = makeBox(0.08 * s, 0.19 * s, 0.055 * s, maneMat);
        ear.position.set(side * 0.13 * s, 0.62 * s, 0.23 * s);
        ear.rotation.z = -side * 0.45;
        ear.rotation.x = -0.18;
        const earIn = makeBox(0.048 * s, 0.13 * s, 0.024 * s, rumpMat);
        earIn.position.set(side * 0.128 * s, 0.615 * s, 0.255 * s);
        earIn.rotation.z = -side * 0.45;
        earIn.rotation.x = -0.18;
        neckPivot.add(ear, earIn);
      }

      // Sweeping royal 5-point bull elk rack
      if (a.id % 4 !== 0) {
        for (const side of [-1, 1]) {
          const base = makeBox(0.042 * s, 0.34 * s, 0.042 * s, antlerMat);
          base.position.set(side * 0.14 * s, 0.68 * s, 0.22 * s);
          base.rotation.z = -side * 0.52;
          base.rotation.x = -0.45;
          neckPivot.add(base);

          const sweep = makeBox(0.038 * s, 0.58 * s, 0.038 * s, antlerMat);
          sweep.position.set(side * 0.30 * s, 0.84 * s, 0.02 * s);
          sweep.rotation.z = -side * 0.46;
          sweep.rotation.x = -0.95;
          neckPivot.add(sweep);

          const brow = makeBox(0.03 * s, 0.24 * s, 0.03 * s, antlerMat);
          brow.position.set(side * 0.17 * s, 0.72 * s, 0.34 * s);
          brow.rotation.x = 0.58;
          neckPivot.add(brow);

          const bez = makeBox(0.028 * s, 0.26 * s, 0.028 * s, antlerMat);
          bez.position.set(side * 0.26 * s, 0.84 * s, 0.18 * s);
          bez.rotation.x = 0.22;
          bez.rotation.z = -side * 0.18;
          neckPivot.add(bez);

          const royal = makeBox(0.026 * s, 0.30 * s, 0.026 * s, antlerMat);
          royal.position.set(side * 0.34 * s, 0.96 * s, -0.06 * s);
          royal.rotation.x = -0.08;
          royal.rotation.z = -side * 0.22;
          neckPivot.add(royal);
        }
      }

      const legs: THREE.Group[] = [];
      const legOffsets: Array<[number, number, boolean]> = [
        [-0.16 * s, 0.39 * s, true],
        [0.16 * s, 0.39 * s, true],
        [-0.17 * s, -0.43 * s, false],
        [0.17 * s, -0.43 * s, false],
      ];
      for (const [lx, lz, isFront] of legOffsets) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, legH, lz);

        const upper = makeBox(isFront ? 0.125 * s : 0.155 * s, legH * 0.45, isFront ? 0.145 * s : 0.19 * s, isFront ? maneMat : flankMat);
        upper.position.set(0, -legH * 0.22, isFront ? 0 : -0.015 * s);
        pivot.add(upper);

        const lower = makeBox(0.08 * s, legH * 0.48, 0.09 * s, maneMat);
        lower.position.set(0, -legH * 0.68, 0.01 * s);
        pivot.add(lower);

        const hoof = makeBox(0.095 * s, 0.072 * s, 0.12 * s, hoofMat);
        hoof.position.set(0, -legH + 0.036 * s, 0.025 * s);
        pivot.add(hoof);

        bodyGroup.add(pivot);
        legs.push(pivot);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      midTorso.castShadow = true;
      chest.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.024, 0);
      shadowMesh.scale.set(0.84 * s, 1, 1.48 * s);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    // Dedicated High-Craft Articulated Pronghorn Antelope (sleek russet coat, crisp bright white belly/flank bands/rump,
    // twin dark throat bars, black cheek patch & swept hooked pronghorns!)
    if (a.species === 'pronghorn') {
      const s = 0.96;
      const whiteTex = this.getFurTex('prong_white', 0xf2ece0, 0xddd4c3, 107, 0.12);
      const darkFurTex = this.getFurTex('prong_dark', 0x261f1b, 0x171210, 113, 0.18);
      const backTex = this.getFurTex('prong_back', 0x9b6436, 0x774a24, 127, 0.22);
      const whiteMat = this.getSharedMat('prong_white', () => new THREE.MeshStandardMaterial({ map: whiteTex, roughness: 0.88, metalness: 0.0 }));
      const darkFurMat = this.getSharedMat('prong_dark', () => new THREE.MeshStandardMaterial({ map: darkFurTex, roughness: 0.72, metalness: 0.04 }));
      const backMat = this.getSharedMat('prong_back', () => new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.9, metalness: 0.0 }));
      const eyeMat = this.getSharedMat('prong_eye', () => new THREE.MeshStandardMaterial({ color: 0x120f0e, roughness: 0.2, metalness: 0.12 }));

      const legH = 0.68 * s;

      const chest = makeBox(0.36 * s, 0.36 * s, 0.42 * s, coatMat);
      chest.position.set(0, legH + 0.19 * s, 0.25 * s);
      bodyGroup.add(chest);

      const midTorso = makeBox(0.34 * s, 0.34 * s, 0.46 * s, coatMat);
      midTorso.position.set(0, legH + 0.20 * s, -0.08 * s);
      bodyGroup.add(midTorso);

      const haunch = makeBox(0.37 * s, 0.35 * s, 0.32 * s, coatMat);
      haunch.position.set(0, legH + 0.19 * s, -0.37 * s);
      bodyGroup.add(haunch);

      const dorsal = makeBox(0.16 * s, 0.05 * s, 0.82 * s, backMat);
      dorsal.position.set(0, legH + 0.38 * s, -0.06 * s);
      bodyGroup.add(dorsal);

      // Iconic crisp white flank/belly/rump markings
      const belly = makeBox(0.35 * s, 0.12 * s, 0.76 * s, whiteMat);
      belly.position.set(0, legH + 0.05 * s, -0.06 * s);
      bodyGroup.add(belly);

      const rump = makeBox(0.34 * s, 0.28 * s, 0.11 * s, whiteMat);
      rump.position.set(0, legH + 0.18 * s, -0.52 * s);
      bodyGroup.add(rump);

      const tail = makeBox(0.08 * s, 0.08 * s, 0.14 * s, whiteMat);
      tail.position.set(0, legH + 0.26 * s, -0.60 * s);
      tail.rotation.x = 0.4;
      bodyGroup.add(tail);

      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, legH + 0.26 * s, 0.42 * s);
      bodyGroup.add(neckPivot);

      const neck = makeBox(0.21 * s, 0.40 * s, 0.22 * s, coatMat);
      neck.position.set(0, 0.18 * s, 0.08 * s);
      neck.rotation.x = 0.28;
      neckPivot.add(neck);

      // Signature twin white/russet neck bars on pronghorn throat
      const throatWhite = makeBox(0.17 * s, 0.34 * s, 0.08 * s, whiteMat);
      throatWhite.position.set(0, 0.18 * s, 0.18 * s);
      throatWhite.rotation.x = 0.28;
      neckPivot.add(throatWhite);

      const neckBand = makeBox(0.22 * s, 0.055 * s, 0.09 * s, coatMat);
      neckBand.position.set(0, 0.22 * s, 0.20 * s);
      neckBand.rotation.x = 0.28;
      neckPivot.add(neckBand);

      const cranium = makeBox(0.21 * s, 0.19 * s, 0.24 * s, whiteMat);
      cranium.position.set(0, 0.44 * s, 0.18 * s);
      neckPivot.add(cranium);

      const crown = makeBox(0.19 * s, 0.08 * s, 0.22 * s, coatMat);
      crown.position.set(0, 0.52 * s, 0.19 * s);
      neckPivot.add(crown);

      const muzzle = makeBox(0.12 * s, 0.11 * s, 0.20 * s, darkFurMat);
      muzzle.position.set(0, 0.40 * s, 0.35 * s);
      neckPivot.add(muzzle);

      for (const side of [-1, 1]) {
        const cheek = makeBox(0.03 * s, 0.08 * s, 0.10 * s, darkFurMat);
        cheek.position.set(side * 0.105 * s, 0.40 * s, 0.21 * s);
        const eye = makeBox(0.036 * s, 0.044 * s, 0.044 * s, eyeMat);
        eye.position.set(side * 0.112 * s, 0.47 * s, 0.24 * s);
        neckPivot.add(cheek, eye);

        const ear = makeBox(0.068 * s, 0.16 * s, 0.045 * s, coatMat);
        ear.position.set(side * 0.11 * s, 0.58 * s, 0.14 * s);
        ear.rotation.z = -side * 0.34;
        ear.rotation.x = -0.15;
        neckPivot.add(ear);

        // Black forward-pronged hooked horns
        const hornMain = makeBox(0.038 * s, 0.22 * s, 0.042 * s, darkFurMat);
        hornMain.position.set(side * 0.082 * s, 0.62 * s, 0.21 * s);
        hornMain.rotation.z = -side * 0.16;
        hornMain.rotation.x = 0.08;
        const hornProng = makeBox(0.03 * s, 0.075 * s, 0.035 * s, darkFurMat);
        hornProng.position.set(side * 0.09 * s, 0.64 * s, 0.255 * s);
        hornProng.rotation.x = 0.72;
        const hornHook = makeBox(0.028 * s, 0.07 * s, 0.03 * s, darkFurMat);
        hornHook.position.set(side * 0.098 * s, 0.73 * s, 0.19 * s);
        hornHook.rotation.x = -0.82;
        neckPivot.add(hornMain, hornProng, hornHook);
      }

      const legs: THREE.Group[] = [];
      const legOffsets: Array<[number, number, boolean]> = [
        [-0.125 * s, 0.34 * s, true],
        [0.125 * s, 0.34 * s, true],
        [-0.135 * s, -0.37 * s, false],
        [0.135 * s, -0.37 * s, false],
      ];
      for (const [lx, lz, isFront] of legOffsets) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, legH, lz);
        const upper = makeBox(isFront ? 0.095 * s : 0.12 * s, legH * 0.44, isFront ? 0.11 * s : 0.155 * s, coatMat);
        upper.position.set(0, -legH * 0.22, isFront ? 0 : -0.01 * s);
        const lower = makeBox(0.062 * s, legH * 0.48, 0.068 * s, whiteMat);
        lower.position.set(0, -legH * 0.68, 0.01 * s);
        const hoof = makeBox(0.074 * s, 0.06 * s, 0.095 * s, darkFurMat);
        hoof.position.set(0, -legH + 0.03 * s, 0.02 * s);
        pivot.add(upper, lower, hoof);
        bodyGroup.add(pivot);
        legs.push(pivot);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      midTorso.castShadow = true;
      chest.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.024, 0);
      shadowMesh.scale.set(0.64 * s, 1, 1.24 * s);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    // Dedicated High-Craft Articulated Bighorn Sheep (compact stocky mountain ram, thick woolly slate-brown coat,
    // bright white rump/muzzle & massive sweeping curled amber-ridge horns!)
    if (a.species === 'bighorn_sheep') {
      const s = 1.0;
      const woolTex = this.getFurTex('ram_wool', 0x8d7d6c, 0x6b5d4e, 131, 0.26);
      const creamTex = this.getFurTex('ram_cream', 0xe8e1d3, 0xcfc4b0, 137, 0.16);
      const hornTex = this.getFurTex('ram_horn', 0xb6996c, 0x7e6540, 139, 0.28);
      const hoofTex = this.getFurTex('ram_hoof', 0x24201c, 0x151210, 149, 0.18);
      const woolMat = this.getSharedMat('ram_wool', () => new THREE.MeshStandardMaterial({ map: woolTex, roughness: 0.94, metalness: 0.0 }));
      const creamMat = this.getSharedMat('ram_cream', () => new THREE.MeshStandardMaterial({ map: creamTex, roughness: 0.92, metalness: 0.0 }));
      const hornMat = this.getSharedMat('ram_horn', () => new THREE.MeshStandardMaterial({ map: hornTex, roughness: 0.72, metalness: 0.06 }));
      const hoofMat = this.getSharedMat('ram_hoof', () => new THREE.MeshStandardMaterial({ map: hoofTex, roughness: 0.74, metalness: 0.06 }));
      const eyeMat = this.getSharedMat('ram_eye', () => new THREE.MeshStandardMaterial({ color: 0x18130f, roughness: 0.25, metalness: 0.08 }));

      const legH = 0.56 * s;

      const chest = makeBox(0.46 * s, 0.44 * s, 0.44 * s, woolMat);
      chest.position.set(0, legH + 0.20 * s, 0.24 * s);
      bodyGroup.add(chest);

      const midTorso = makeBox(0.44 * s, 0.42 * s, 0.48 * s, woolMat);
      midTorso.position.set(0, legH + 0.21 * s, -0.09 * s);
      bodyGroup.add(midTorso);

      const haunch = makeBox(0.45 * s, 0.42 * s, 0.34 * s, woolMat);
      haunch.position.set(0, legH + 0.20 * s, -0.38 * s);
      bodyGroup.add(haunch);

      const belly = makeBox(0.34 * s, 0.09 * s, 0.78 * s, creamMat);
      belly.position.set(0, legH + 0.01 * s, -0.06 * s);
      bodyGroup.add(belly);

      const rump = makeBox(0.36 * s, 0.30 * s, 0.10 * s, creamMat);
      rump.position.set(0, legH + 0.20 * s, -0.54 * s);
      bodyGroup.add(rump);

      const tail = makeBox(0.10 * s, 0.10 * s, 0.10 * s, hoofMat);
      tail.position.set(0, legH + 0.26 * s, -0.60 * s);
      bodyGroup.add(tail);

      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, legH + 0.28 * s, 0.40 * s);
      bodyGroup.add(neckPivot);

      const neck = makeBox(0.28 * s, 0.34 * s, 0.28 * s, woolMat);
      neck.position.set(0, 0.14 * s, 0.06 * s);
      neck.rotation.x = 0.34;
      neckPivot.add(neck);

      const cranium = makeBox(0.25 * s, 0.22 * s, 0.27 * s, woolMat);
      cranium.position.set(0, 0.34 * s, 0.16 * s);
      neckPivot.add(cranium);

      const muzzle = makeBox(0.16 * s, 0.14 * s, 0.18 * s, creamMat);
      muzzle.position.set(0, 0.28 * s, 0.34 * s);
      neckPivot.add(muzzle);

      const nose = makeBox(0.09 * s, 0.06 * s, 0.05 * s, hoofMat);
      nose.position.set(0, 0.31 * s, 0.435 * s);
      neckPivot.add(nose);

      for (const side of [-1, 1]) {
        const eye = makeBox(0.036 * s, 0.036 * s, 0.044 * s, eyeMat);
        eye.position.set(side * 0.128 * s, 0.36 * s, 0.22 * s);
        neckPivot.add(eye);

        const ear = makeBox(0.06 * s, 0.12 * s, 0.05 * s, woolMat);
        ear.position.set(side * 0.145 * s, 0.40 * s, 0.08 * s);
        ear.rotation.z = -side * 0.65;
        neckPivot.add(ear);

        // Massive 3-segment curled bighorn ram horns wrapping backward, down, and forward!
        const h1 = makeBox(0.105 * s, 0.16 * s, 0.13 * s, hornMat);
        h1.position.set(side * 0.115 * s, 0.49 * s, 0.13 * s);
        h1.rotation.z = -side * 0.34;
        h1.rotation.x = -0.35;
        const h2 = makeBox(0.095 * s, 0.22 * s, 0.11 * s, hornMat);
        h2.position.set(side * 0.195 * s, 0.40 * s, 0.03 * s);
        h2.rotation.z = -side * 0.16;
        h2.rotation.x = 0.28;
        const h3 = makeBox(0.075 * s, 0.10 * s, 0.19 * s, hornMat);
        h3.position.set(side * 0.215 * s, 0.28 * s, 0.15 * s);
        h3.rotation.x = -0.22;
        neckPivot.add(h1, h2, h3);
      }

      const legs: THREE.Group[] = [];
      const legOffsets: Array<[number, number, boolean]> = [
        [-0.155 * s, 0.33 * s, true],
        [0.155 * s, 0.33 * s, true],
        [-0.16 * s, -0.36 * s, false],
        [0.16 * s, -0.36 * s, false],
      ];
      for (const [lx, lz, isFront] of legOffsets) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, legH, lz);
        const upper = makeBox(isFront ? 0.125 * s : 0.145 * s, legH * 0.48, isFront ? 0.135 * s : 0.165 * s, woolMat);
        upper.position.set(0, -legH * 0.23, isFront ? 0 : -0.01 * s);
        const lower = makeBox(0.09 * s, legH * 0.44, 0.098 * s, woolMat);
        lower.position.set(0, -legH * 0.68, 0.008 * s);
        const hoof = makeBox(0.102 * s, 0.072 * s, 0.125 * s, hoofMat);
        hoof.position.set(0, -legH + 0.036 * s, 0.022 * s);
        pivot.add(upper, lower, hoof);
        bodyGroup.add(pivot);
        legs.push(pivot);
      }

      for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
      midTorso.castShadow = true;
      chest.castShadow = true;
      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(0, 0.024, 0);
      shadowMesh.scale.set(0.76 * s, 1, 1.25 * s);
      root.add(shadowMesh);
      this.parentGroup.add(root);
      return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
    }

    const legH = spec.bodyHeight * 0.52;
    const torsoW = spec.bodyRadius * 1.15;
    const torsoH = spec.bodyHeight * 0.36;
    const torsoL = spec.bodyLength * 0.78;

    const torso = makeBox(torsoW, torsoH, torsoL, coatMat);
    torso.position.set(0, legH + torsoH * 0.5, 0);
    bodyGroup.add(torso);

    // Tail (Whitetail / Mule Deer get iconic white underside flag!)
    const tailLen = isDeer ? 0.18 : 0.14;
    const tail = makeBox(isDeer ? 0.1 : 0.08, isDeer ? 0.14 : 0.08, tailLen, darkMat);
    tail.position.set(0, legH + torsoH * 0.65, -torsoL * 0.5 - tailLen * 0.25);
    tail.rotation.x = 0.35;
    bodyGroup.add(tail);

    // Neck & Head pivot
    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, legH + torsoH * 0.68, torsoL * 0.44);
    bodyGroup.add(neckPivot);

    const neckH = spec.bodyHeight * 0.28;
    const neck = makeBox(torsoW * 0.45, neckH, torsoW * 0.5, coatMat);
    neck.position.set(0, neckH * 0.42, 0.06);
    neck.rotation.x = 0.28;
    neckPivot.add(neck);

    const headS = torsoW * 0.52;
    const head = makeBox(headS * 0.85, headS * 0.78, headS * 1.35, coatMat);
    head.position.set(0, neckH * 0.85, headS * 0.55);
    neckPivot.add(head);

    // Ears
    for (const side of [-1, 1]) {
      const ear = makeBox(0.045, isDeer ? 0.15 : 0.12, 0.055, darkMat);
      ear.position.set(side * headS * 0.36, neckH * 0.85 + headS * 0.55, headS * 0.25);
      ear.rotation.z = -side * 0.24;
      neckPivot.add(ear);
    }

    // Antlers for Elk, Whitetail Deer & Mule Deer
    if (spec.hasAntlers) {
      const antScale = 0.88;
      for (const side of [-1, 1]) {
        const beam = makeBox(0.04, 0.46 * antScale, 0.04, antlerMat);
        beam.position.set(side * 0.14 * antScale, neckH * 0.85 + 0.28 * antScale, headS * 0.2);
        beam.rotation.z = -side * 0.55;
        beam.rotation.x = -0.35;
        neckPivot.add(beam);

        const tine = makeBox(0.032, 0.24 * antScale, 0.032, antlerMat);
        tine.position.set(side * 0.24 * antScale, neckH * 0.85 + 0.42 * antScale, headS * 0.35);
        tine.rotation.z = -side * 0.25;
        tine.rotation.x = 0.25;
        neckPivot.add(tine);
      }
    }

    // Curved horns for Bighorn Sheep
    if (spec.hasCurvedHorns) {
      for (const side of [-1, 1]) {
        const horn = makeBox(0.08, 0.24, 0.22, antlerMat);
        horn.position.set(side * 0.16, neckH * 0.9 + 0.1, headS * 0.22);
        horn.rotation.z = -side * 0.35;
        neckPivot.add(horn);
      }
    }

    // 4 Articulated Legs
    const legs: THREE.Group[] = [];
    const legOffsets: Array<[number, number]> = [
      [-torsoW * 0.34, torsoL * 0.35],
      [torsoW * 0.34, torsoL * 0.35],
      [-torsoW * 0.34, -torsoL * 0.35],
      [torsoW * 0.34, -torsoL * 0.35],
    ];
    for (const [lx, lz] of legOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, legH, lz);
      const legThick = Math.max(0.08, torsoW * 0.2);
      const legMesh = makeBox(legThick, legH, legThick, darkMat);
      legMesh.position.set(0, -legH * 0.5, 0);
      pivot.add(legMesh);
      bodyGroup.add(pivot);
      legs.push(pivot);
    }

    for (const m of meshes) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    torso.castShadow = true;

    const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadowMesh.position.set(0, 0.03, 0);
    shadowMesh.scale.set(spec.bodyRadius * 2.5, 1, spec.bodyLength * 1.45);
    root.add(shadowMesh);

    this.parentGroup.add(root);
    return { root, bodyGroup, neckPivot, legs, meshes, geometries, ownedMaterials, shadowMesh, lastFlash: false };
  }

  private buildBirdNode(b: SkyBirdEntity): BirdNode {
    const spec = BIRD_SPECS[b.species];
    const tex = this.getFurTex(`bird_${b.species}`, spec.plumageColor, spec.accentColor, b.species.length * 29);
    const bodyMat = this.getSharedMat(`bird_body_${b.species}`, () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.02 }));
    const beakMat = this.getSharedMat('bird_beak', () => new THREE.MeshStandardMaterial({ color: 0xd4a448, roughness: 0.6 }));
    const ownedMaterials: THREE.Material[] = [];

    const root = new THREE.Group();
    const meshes: THREE.Mesh[] = [];
    const geometries: THREE.BufferGeometry[] = [];
    const makeBirdBox = (w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh => {
      const key = `bird_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
      let geo = this.boxGeoCache.get(key);
      if (!geo) {
        geo = applyWorldBoxUVs(new THREE.BoxGeometry(w, h, d), w, h, d, 0.35);
        this.boxGeoCache.set(key, geo);
      }
      const m = new THREE.Mesh(geo, mat);
      meshes.push(m);
      return m;
    };

    const body = makeBirdBox(0.18, 0.14, 0.42, bodyMat);
    root.add(body);

    const head = makeBirdBox(0.14, 0.13, 0.16, bodyMat);
    head.position.set(0, 0.04, 0.26);
    root.add(head);

    const beak = makeBirdBox(0.05, 0.04, 0.1, beakMat);
    beak.position.set(0, 0.02, 0.37);
    root.add(beak);

    const tail = makeBirdBox(0.24, 0.03, 0.26, bodyMat);
    tail.position.set(0, 0.02, -0.3);
    root.add(tail);

    const wingLen = spec.wingSpanM * 0.52;
    const leftWing = new THREE.Group();
    leftWing.position.set(-0.08, 0.04, 0.02);
    const lwMesh = makeBirdBox(wingLen, 0.035, 0.26, bodyMat);
    lwMesh.position.set(-wingLen * 0.5, 0, 0);
    leftWing.add(lwMesh);
    root.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(0.08, 0.04, 0.02);
    const rwMesh = makeBirdBox(wingLen, 0.035, 0.26, bodyMat);
    rwMesh.position.set(wingLen * 0.5, 0, 0);
    rightWing.add(rwMesh);
    root.add(rightWing);

    this.parentGroup.add(root);
    return { root, leftWing, rightWing, meshes, geometries, ownedMaterials };
  }

  private applyEmissiveFlash(raw: THREE.Material, _flash: boolean): void {
    // White hit flicker disabled — wildlife hits show blood VFX instead
    if ('emissive' in raw && raw.emissive && typeof (raw.emissive as THREE.Color).setHex === 'function') {
      const mat = raw as THREE.MeshStandardMaterial;
      const baseHex = typeof mat.userData.baseEmissive === 'number' ? mat.userData.baseEmissive : 0x000000;
      const baseInt = typeof mat.userData.baseEmissiveInt === 'number' ? mat.userData.baseEmissiveInt : 0;
      mat.emissive.setHex(baseHex);
      mat.emissiveIntensity = baseInt;
    }
  }

  private lastSyncMs = 0;

  sync(
    animals: WildlifeEntity[],
    birds: SkyBirdEntity[],
    _sunDir?: THREE.Vector3,
    playerX?: number,
    playerZ?: number,
    sampleGroundY?: (wx: number, wz: number, refY?: number) => number,
    isSolid?: SolidVoxelFn,
  ): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = this.lastSyncMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastSyncMs) * 0.001)) : 0.016;
    this.lastSyncMs = nowMs;
    this.activeAnimalIds.clear();
    const hasPlayer = typeof playerX === 'number' && typeof playerZ === 'number';
    const cullDistSq = 105 * 105;
    for (const a of animals) {
      if (a.harvested) continue;
      this.activeAnimalIds.add(a.id);
      let node = this.animalNodes.get(a.id);
      if (!node) {
        node = this.buildAnimalNode(a);
        this.animalNodes.set(a.id, node);
      }

      const spec = ANIMAL_SPECS[a.species];
      if (hasPlayer) {
        const dx = a.x - playerX;
        const dz = a.z - playerZ;
        if (dx * dx + dz * dz > cullDistSq) {
          node.root.visible = false;
          if (!a.alive && node.ragdoll && !node.ragdoll.settled) {
            const rg = node.ragdoll;
            const slope = sampleBodySlope(
              rg.originX, rg.originY, rg.originZ, rg.entityYaw,
              rg.x, rg.z, 0, 1,
              Math.max(0.32, spec.bodyLength * 0.45),
              Math.max(0.18, spec.bodyRadius * 0.7),
              sampleGroundY,
            );
            stepQuadrupedRagdoll(rg, dt, slope.floorDeltaY, slope.slopePitch, slope.slopeRoll, sampleGroundY, isSolid, a.severedLimbs);
            if (rg.settled) {
              node.root.position.set(rg.originX, rg.originY, rg.originZ);
              node.root.rotation.y = rg.entityYaw;
              applyQuadrupedVerletToRig(rg, node.root, node.bodyGroup, node.neckPivot, node.legs);
            }
          }
          continue;
        }
      }
      node.root.visible = true;
      node.root.position.set(a.x, a.y, a.z);
      node.root.rotation.y = a.yaw;

      // Tight grounded soft contact shadow directly under paws/hooves (never stretches into mid-air off slopes!)
      const baseW = Math.min(1.15, spec.bodyRadius * 2.0);
      const baseL = Math.min(1.65, spec.bodyLength * (a.alive ? 1.02 : 1.08));
      node.shadowMesh.rotation.y = 0;
      node.shadowMesh.scale.set(baseW, 1, baseL);
      node.shadowMesh.position.set(0, 0.018, 0);

      const flash = a.hitFlashTimer > 0;
      if (flash !== node.lastFlash) {
        node.lastFlash = flash;
        for (const m of node.meshes) {
          if (Array.isArray(m.material)) {
            for (const raw of m.material) this.applyEmissiveFlash(raw, flash);
          } else {
            this.applyEmissiveFlash(m.material, flash);
          }
        }
      }

      // Reflect severed gore limbs/head on wildlife (skip leg dismemberment for rattlesnakes whose legs[] are body segments)
      const sev = a.severedLimbs;
      const isSnakeRig = a.species === 'rattlesnake';
      node.root.userData.isSnake = isSnakeRig;
      if (sev?.head) {
        if (!node.neckStump) {
          const capScale = Math.max(0.55, Math.min(1.6, spec.bodyRadius * 2.1));
          const cap = createGoreStumpCap(this.stumpAssets, true, 'forward', capScale);
          cap.position.copy(node.neckPivot.position);
          node.bodyGroup.add(cap);
          node.neckStump = cap;
        }
        node.neckPivot.visible = false;
        node.neckStump.visible = true;
      } else {
        node.neckPivot.visible = true;
        if (node.neckStump) node.neckStump.visible = false;
      }
      if (!isSnakeRig) {
        const limbKeys: Array<'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'> = [
          'leftArm',
          'rightArm',
          'leftLeg',
          'rightLeg',
        ];
        for (let li = 0; li < Math.min(4, node.legs.length); li++) {
          const severed = !!sev?.[limbKeys[li]];
          node.legs[li].visible = !severed;
          if (severed) {
            if (!node.legStumps) node.legStumps = [null, null, null, null];
            let stump = node.legStumps[li];
            if (!stump) {
              const capScale = Math.max(0.5, Math.min(1.25, spec.bodyRadius * 1.4));
              stump = createGoreStumpCap(this.stumpAssets, false, 'down', capScale);
              stump.position.copy(node.legs[li].position);
              node.bodyGroup.add(stump);
              node.legStumps[li] = stump;
            }
            stump.visible = true;
          } else if (node.legStumps?.[li]) {
            node.legStumps[li]!.visible = false;
          }
        }
      }

      if (!a.alive) {
        if (a.skinned && !node.lastSkinned) {
          node.lastSkinned = true;
          const skinnedTex = this.furTexCache.get('__skinned_carcass__') ?? (() => {
            const t = makeSkinnedCarcassTexture();
            this.furTexCache.set('__skinned_carcass__', t);
            return t;
          })();
          const skinnedMat = this.getSharedMat('__skinned_carcass_mat__', () =>
            new THREE.MeshStandardMaterial({
              map: skinnedTex,
              roughness: 0.62,
              metalness: 0.04,
            }),
          );
          for (const m of node.meshes) {
            if (m !== node.shadowMesh) m.material = skinnedMat;
          }
        }
        let rg = node.ragdoll;
        if (!rg) {
          // Snapshot exact species rest bone anchors once before Verlet mutates them
          if (!node.neckRest) {
            node.neckRest = [node.neckPivot.position.x, node.neckPivot.position.y, node.neckPivot.position.z];
          }
          if (!node.legRests) {
            node.legRests = node.legs.map((l) => [l.position.x, l.position.y, l.position.z]);
          }
          const alreadyLongDead = a.fallTimer > 2.2;
          rg = createQuadrupedRagdoll(
            a.id,
            a.yaw,
            spec.bodyRadius,
            isSnakeRig,
            a.deathImpulseX ?? 0,
            a.deathImpulseZ ?? 0,
            alreadyLongDead,
            a.x,
            a.y,
            a.z,
            spec.bodyLength,
            node.neckRest,
            node.legRests,
            sev,
            sampleGroundY,
          );
          node.ragdoll = rg;
          if (alreadyLongDead) {
            applyQuadrupedVerletToRig(rg, node.root, node.bodyGroup, node.neckPivot, node.legs);
            if (node.shadowMesh) {
              const sx = rg.centerWorldX - a.x;
              const sz = rg.centerWorldZ - a.z;
              const cosY = Math.cos(a.yaw);
              const sinY = Math.sin(a.yaw);
              snapShadowPlaneToGround(
                node.shadowMesh, a.x, a.y, a.z, a.yaw,
                sx * cosY - sz * sinY, sx * sinY + sz * cosY,
                Math.max(1.0, spec.bodyRadius * 2.8),
                Math.max(1.1, spec.bodyLength * 1.15),
                0,
                sampleGroundY,
              );
            }
          }
        }
        node.root.position.set(rg.originX, rg.originY, rg.originZ);
        node.root.rotation.y = rg.entityYaw;

        const slope = sampleBodySlope(
          rg.originX, rg.originY, rg.originZ, rg.entityYaw,
          rg.x, rg.z, 0, 1,
          Math.max(0.32, spec.bodyLength * 0.45),
          Math.max(0.18, spec.bodyRadius * 0.7),
          sampleGroundY,
        );
        if (rg.settled) {
          if (sampleGroundY && rg.settledFloorY !== undefined) {
            const gUnder = sampleGroundY(rg.centerWorldX, rg.centerWorldZ, rg.centerWorldY);
            if (Number.isFinite(gUnder) && Math.abs(gUnder - rg.settledFloorY) > 0.20) {
              rg.settled = false;
              rg.settleTime = 0;
            }
          }
          if (rg.settled) continue;
        }
        stepQuadrupedRagdoll(rg, dt, slope.floorDeltaY, slope.slopePitch, slope.slopeRoll, sampleGroundY, isSolid, sev);
        applyQuadrupedVerletToRig(rg, node.root, node.bodyGroup, node.neckPivot, node.legs);
        if (node.shadowMesh) {
          const sx = rg.centerWorldX - rg.originX;
          const sz = rg.centerWorldZ - rg.originZ;
          const cosY = Math.cos(rg.entityYaw);
          const sinY = Math.sin(rg.entityYaw);
          snapShadowPlaneToGround(
            node.shadowMesh, rg.originX, rg.originY, rg.originZ, rg.entityYaw,
            sx * cosY - sz * sinY, sx * sinY + sz * cosY,
            Math.max(0.95, spec.bodyRadius * 2.6),
            Math.max(1.05, spec.bodyLength * 1.15),
            0,
            sampleGroundY,
          );
        }
        continue;
      }

      if (node.ragdoll) {
        node.ragdoll = undefined;
        resetQuadrupedLimbTransforms(node.bodyGroup, node.neckPivot, node.legs, node.neckRest, node.legRests);
      }
      node.bodyGroup.rotation.set(0, 0, 0);
      node.bodyGroup.position.set(0, 0, 0);

      const isSnake = a.species === 'rattlesnake';
      const stDur = a.stumbleMaxTimer || 0.42;
      const stNorm = (a.stumbleTimer ?? 0) > 0 ? Math.min(1, (a.stumbleTimer ?? 0) / stDur) : 0;
      const stCurve = stNorm > 0 ? Math.sin(stNorm * Math.PI) * Math.min(1, stNorm * 1.8) : 0;
      const stVar = (a.stumbleVariant ?? Math.abs(a.id)) & 3;
      const sinYawA = Math.sin(a.yaw);
      const cosYawA = Math.cos(a.yaw);
      const sdx = a.stumbleDirX ?? 0;
      const sdz = a.stumbleDirZ ?? 0;
      // Local incoming recoil vector (localFwd > 0 means knocked forward, localRight > 0 means pushed right)
      const localFwd = sdx * sinYawA + sdz * cosYawA;
      const localRight = sdx * cosYawA - sdz * sinYawA;
      const hpRatioA = a.maxHp > 0 ? a.hp / a.maxHp : 1;
      const isLimping = Boolean(a.injuredLimp || hpRatioA < 0.48 || a.severedLimbs?.leftLeg || a.severedLimbs?.rightLeg);
      const limpSeverity = isLimping ? Math.min(1, Math.max(0.35, 1.0 - hpRatioA * 0.9)) : 0;
      const limpSide = a.limpSide ?? ((a.id & 1) === 0 ? -1 : 1);

      if (isSnake) {
        const slitherAmp = (a.state === 'hunt' || a.state === 'flee' ? 0.14 : 0.085) * (isLimping ? 0.65 : 1);
        const speedMul = (a.state === 'hunt' || a.state === 'flee' ? 2.4 : 1.4) * (isLimping ? 0.68 : 1);
        node.neckPivot.position.x = Math.sin(a.stridePhase * speedMul) * slitherAmp * 0.55 + localRight * stCurve * 0.12;
        node.neckPivot.position.y = (a.state === 'hunt' ? 0.16 : 0.08) + stCurve * 0.06;
        node.neckPivot.rotation.x = (a.state === 'hunt' ? -0.22 : 0) - stCurve * 0.45;
        node.bodyGroup.rotation.z = localRight * stCurve * 0.35;
        for (let si = 0; si < node.legs.length; si++) {
          const seg = node.legs[si];
          const wave = Math.sin(a.stridePhase * speedMul - si * 0.85);
          seg.position.x = wave * slitherAmp + stCurve * (si % 2 === 0 ? 0.05 : -0.05);
          seg.rotation.y = Math.cos(a.stridePhase * speedMul - si * 0.85) * 0.25;
          if (si === node.legs.length - 1 && (a.state === 'hunt' || a.state === 'alert')) {
            seg.rotation.y += Math.sin(a.stridePhase * 28.0) * 0.28; // rapid warning rattle buzz!
            seg.position.y = 0.065;
          } else {
            seg.position.y = 0.035;
          }
        }
        continue;
      }

      const isBug =
        a.species === 'giant_spider' ||
        a.species === 'bark_scorpion' ||
        a.species === 'darkling_beetle' ||
        a.species === 'dragonfly' ||
        a.species === 'cave_bat' ||
        a.species === 'blind_cave_salamander' ||
        a.species === 'crystal_cave_beetle';

      const wolfWindup =
        (a.species === 'timber_wolf' || a.species === 'coyote' || a.species === 'black_bear') &&
        (a.attackWindupTimer ?? 0) > 0;
      if (a.isSwimming) {
        // Minecraft-style dog-paddle swimming animation: nose slightly up, buoyant bobbing, alternating leg strokes!
        const p = a.stridePhase * 1.4;
        const s = Math.sin(p);
        node.bodyGroup.position.y = 0.05 + Math.sin(p * 0.6 + a.id) * 0.045;
        node.bodyGroup.rotation.x = -0.14;
        node.neckPivot.rotation.x = isBug ? 0 : -0.22 + Math.sin(p * 0.5) * 0.06;
        for (let li = 0; li < node.legs.length; li++) {
          const sign = li % 2 === 0 ? 1 : -1;
          const pairSign = Math.floor(li / 2) % 2 === 0 ? 1 : -1;
          node.legs[li].rotation.x = s * 0.85 * sign * pairSign + 0.35;
        }
      } else if (wolfWindup) {
        // Dramatic crouch-snarl telegraph before lunging bite!
        const p = Math.min(1, 1 - (a.attackWindupTimer ?? 0) / 0.36);
        node.bodyGroup.position.y = -0.09 * (1 - p) + 0.14 * p;
        node.bodyGroup.rotation.x = -0.22 + p * 0.42;
        node.neckPivot.rotation.x = 0.24 - p * 0.38;
        for (let li = 0; li < node.legs.length; li++) {
          node.legs[li].rotation.x = li < 2 ? -0.65 * p + 0.35 : 0.45 * p;
        }
      } else if (a.state === 'graze') {
        const nowSec = performance.now() * 0.001;
        node.bodyGroup.rotation.x = isLimping ? 0.06 * limpSeverity : 0.04;
        node.bodyGroup.rotation.z = isLimping ? limpSide * 0.07 * limpSeverity : 0;
        node.bodyGroup.position.y = 0;
        const grazePitch =
          a.species === 'cow'
            ? 1.12
            : a.species === 'deer' || a.species === 'mule_deer' || a.species === 'elk' || a.species === 'pronghorn'
              ? 0.94
              : 0.76;
        const chewBob = Math.sin(a.id * 1.7 + nowSec * 3.4) * 0.085 + Math.sin(a.id * 0.9 + nowSec * 1.3) * 0.04;
        const targetNeckX = isBug ? 0 : grazePitch + chewBob;
        node.neckPivot.rotation.x += (targetNeckX - node.neckPivot.rotation.x) * Math.min(1, Math.max(0.01, dt) * 4.5);
        for (const leg of node.legs) leg.rotation.x = 0;
      } else if (Math.hypot(a.vx ?? 0, a.vz ?? 0) < 0.12) {
        // Strictly grounded wildlife idle: ZERO foot sliding and ZERO ground clipping!
        node.bodyGroup.rotation.x = isLimping ? 0.04 * limpSeverity : 0;
        node.bodyGroup.rotation.z = isLimping ? limpSide * 0.06 * limpSeverity : 0;
        node.bodyGroup.position.y = 0;
        node.neckPivot.rotation.x = isBug ? 0 : 0.04 + Math.sin(a.id * 1.3 + performance.now() * 0.0014) * 0.05;
        for (const leg of node.legs) leg.rotation.x = 0;
      } else {
        const s = Math.sin(a.stridePhase);
        const isFast = a.state === 'flee' || a.state === 'hunt';
        const baseAmp = isFast ? 0.72 : 0.38;
        const amp = isLimping ? baseAmp * (0.76 - 0.12 * limpSeverity) : baseAmp;
        // Asymmetric limping wave: sharp dip when weight lands on the injured side
        const limpWave = isLimping ? Math.max(0, Math.sin(a.stridePhase + (limpSide < 0 ? 0 : Math.PI))) * limpSeverity : 0;
        node.bodyGroup.rotation.x = isLimping ? -0.05 * limpSeverity + limpWave * 0.16 : 0;
        node.bodyGroup.rotation.z = isLimping ? limpSide * (0.08 * limpSeverity + limpWave * 0.14) : 0;
        node.neckPivot.rotation.x = isBug
          ? 0
          : (isFast ? -0.12 : 0.1) + (isLimping ? 0.14 * limpSeverity + limpWave * 0.22 : 0);
        for (let li = 0; li < node.legs.length; li++) {
          const sign = li % 2 === 0 ? 1 : -1;
          const pairSign = Math.floor(li / 2) % 2 === 0 ? 1 : -1;
          if (a.species === 'dragonfly') {
            node.legs[li].rotation.z = Math.sin(a.stridePhase * 4.0) * 0.42 * sign;
          } else if (a.species === 'cave_bat') {
            node.legs[li].rotation.z = Math.sin(a.stridePhase * 3.1 + a.id) * 0.64 * sign;
          } else {
            const isHurtLeg = isLimping && ((limpSide < 0 && li === 0) || (limpSide > 0 && li === 1));
            if (isHurtLeg) {
              // Hurt leg drags stiffer and swings shorter, favoring the injured limb
              node.legs[li].rotation.x = s * amp * 0.35 * sign * pairSign + 0.22 * limpSeverity;
            } else {
              node.legs[li].rotation.x = s * amp * sign * pairSign * (isBug ? 0.55 : 1.0);
            }
          }
        }
        const hopBoost = isBug
          ? a.species === 'dragonfly'
            ? s * 0.04
            : a.species === 'cave_bat'
              ? Math.sin(a.stridePhase * 1.55 + a.id) * 0.14
              : 0
          : a.species === 'rabbit' || a.species === 'snowshoe_hare'
            ? 0.14
            : a.species === 'squirrel'
              ? 0.09
              : isFast
                ? 0.07
                : 0.025;
        node.bodyGroup.position.y = isBug
          ? hopBoost
          : Math.max(0, Math.abs(s) * hopBoost - limpWave * 0.075);
      }

      // Overlay 4-variant directional shot/hit stumble reaction on top of current pose
      if (stCurve > 0.005) {
        const isHeadShot = a.stumbleZone === 'head';
        const isLegShot = a.stumbleZone === 'limbs';
        const dirPitch = -localFwd * 0.16;
        const dirRoll = localRight * 0.22;
        if (stVar === 0) {
          // Variant 0: Rear-back chest recoil & head whip
          node.bodyGroup.rotation.x += -stCurve * 0.30 + dirPitch * stCurve;
          node.bodyGroup.rotation.z += dirRoll * stCurve;
          node.bodyGroup.position.y += stCurve * 0.05;
          if (!isBug) {
            node.neckPivot.rotation.x += -stCurve * (isHeadShot ? 0.58 : 0.34);
            node.neckPivot.rotation.y = Math.sin(stNorm * Math.PI * 2) * stCurve * 0.28;
          }
          for (let li = 0; li < Math.min(2, node.legs.length); li++) {
            node.legs[li].rotation.x += -stCurve * 0.52;
          }
        } else if (stVar === 1) {
          // Variant 1: Lateral shoulder buckle away from shot
          const buckleSign = localRight !== 0 ? Math.sign(localRight) : (a.id & 1) === 0 ? 1 : -1;
          node.bodyGroup.rotation.z += buckleSign * stCurve * 0.38;
          node.bodyGroup.rotation.x += stCurve * 0.12 + dirPitch * stCurve;
          node.bodyGroup.position.y -= stCurve * 0.09;
          node.bodyGroup.position.x += buckleSign * stCurve * 0.06;
          if (!isBug) {
            node.neckPivot.rotation.z = -buckleSign * stCurve * 0.26;
            node.neckPivot.rotation.y = buckleSign * stCurve * 0.32;
          }
          for (let li = 0; li < node.legs.length; li++) {
            node.legs[li].rotation.x += (li % 2 === 0 ? 0.45 : -0.35) * stCurve;
          }
        } else if (stVar === 2) {
          // Variant 2: Nose-dive forward stagger (great for leg/rear hits)
          node.bodyGroup.rotation.x += stCurve * (isLegShot ? 0.38 : 0.28) + dirPitch * stCurve;
          node.bodyGroup.rotation.z += dirRoll * stCurve * 0.8;
          node.bodyGroup.position.y -= stCurve * 0.08;
          if (!isBug) {
            node.neckPivot.rotation.x += stCurve * 0.36;
          }
          for (let li = 0; li < node.legs.length; li++) {
            node.legs[li].rotation.x += (li < 2 ? -0.55 : 0.55) * stCurve;
          }
        } else {
          // Variant 3: Low crouch-flinch with sharp lateral jolt
          node.bodyGroup.rotation.x += stCurve * 0.16 + dirPitch * stCurve;
          node.bodyGroup.rotation.z += Math.sin(stNorm * Math.PI * 2) * stCurve * 0.22 + dirRoll * stCurve * 0.6;
          node.bodyGroup.position.y -= stCurve * 0.12;
          if (!isBug) {
            node.neckPivot.rotation.x += isHeadShot ? -stCurve * 0.46 : stCurve * 0.20;
            node.neckPivot.rotation.y = Math.cos(stNorm * Math.PI * 2) * stCurve * 0.24;
          }
          for (let li = 0; li < node.legs.length; li++) {
            node.legs[li].rotation.x += (li < 2 ? 0.42 : -0.42) * stCurve;
          }
        }
      } else if (!isBug) {
        node.neckPivot.rotation.y = 0;
        node.neckPivot.rotation.z = 0;
      }
    }

    for (const [id, node] of this.animalNodes.entries()) {
      if (!this.activeAnimalIds.has(id)) {
        this.parentGroup.remove(node.root);
        for (const g of node.geometries) g.dispose();
        for (const mat of node.ownedMaterials) mat.dispose();
        node.geometries.length = 0;
        node.ownedMaterials.length = 0;
        this.animalNodes.delete(id);
      }
    }

    this.activeBirdIds.clear();
    const birdCullSq = 115 * 115;
    for (const b of birds) {
      if (b.harvested) continue;
      this.activeBirdIds.add(b.id);
      let node = this.birdNodes.get(b.id);
      if (!node) {
        node = this.buildBirdNode(b);
        this.birdNodes.set(b.id, node);
      }

      if (playerX !== undefined && playerZ !== undefined) {
        const bdx = b.x - playerX;
        const bdz = b.z - playerZ;
        if (bdx * bdx + bdz * bdz > birdCullSq) {
          node.root.visible = false;
          continue;
        }
      }
      node.root.visible = true;
      node.root.position.set(b.x, b.y, b.z);
      node.root.rotation.y = b.yaw;

      if (!b.alive) {
        node.root.rotation.z = b.grounded ? Math.PI * 0.45 : b.wingPhase * 0.65;
        node.root.rotation.x = b.grounded ? 0.1 : 0.8;
        node.leftWing.rotation.z = 0.25;
        node.rightWing.rotation.z = -0.25;
      } else {
        const flap = Math.sin(b.wingPhase);
        const glideBoost = b.species === 'hawk' && Math.sin(b.orbitAngle * 2) > 0.3 && b.spookTimer <= 0 ? 0.18 : 0.68;
        node.leftWing.rotation.z = flap * glideBoost;
        node.rightWing.rotation.z = -flap * glideBoost;
        node.root.rotation.z = Math.sin(b.orbitAngle) * 0.22;
        node.root.rotation.x = b.spookTimer > 0 ? -0.24 : 0;
      }
    }

    for (const [id, node] of this.birdNodes.entries()) {
      if (!this.activeBirdIds.has(id)) {
        this.parentGroup.remove(node.root);
        for (const g of node.geometries) g.dispose();
        for (const mat of node.ownedMaterials) mat.dispose();
        node.geometries.length = 0;
        node.ownedMaterials.length = 0;
        this.birdNodes.delete(id);
      }
    }
  }

  getAnimalWorldBounds(id: number, out: THREE.Box3): boolean {
    const node = this.animalNodes.get(id);
    if (!node || !node.root.visible) return false;
    node.bodyGroup.updateWorldMatrix(true, true);
    out.setFromObject(node.bodyGroup);
    return !out.isEmpty();
  }

  raycastAnimalRig(
    id: number,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): RigHitResult | null {
    const node = this.animalNodes.get(id);
    if (!node || !node.root.visible) return null;
    const isSnake = node.root.userData.isSnake === true;
    return raycastRigHierarchy(node.root, node.bodyGroup, ox, oy, oz, dx, dy, dz, maxDist, (obj) => {
      if (isDescendantOf(obj, node.neckPivot)) return { zone: 'head', goreLimb: 'head' };
      if (!isSnake) {
        if (isDescendantOf(obj, node.legs[0])) return { zone: 'limbs', goreLimb: 'leftArm' };
        if (isDescendantOf(obj, node.legs[1])) return { zone: 'limbs', goreLimb: 'rightArm' };
        if (isDescendantOf(obj, node.legs[2])) return { zone: 'limbs', goreLimb: 'leftLeg' };
        if (isDescendantOf(obj, node.legs[3])) return { zone: 'limbs', goreLimb: 'rightLeg' };
      }
      return { zone: 'torso' };
    });
  }

  applyRagdollImpulse(
    id: number,
    worldIx: number,
    worldIy: number,
    worldIz: number,
    hx?: number,
    hy?: number,
    hz?: number,
  ): void {
    const node = this.animalNodes.get(id);
    if (!node?.ragdoll) return;
    applyQuadrupedRagdollImpulse(node.ragdoll, node.root.rotation.y, worldIx, worldIy, worldIz, hx, hy, hz);
  }

  getAttachGroup(id: number): THREE.Object3D | null {
    const node = this.animalNodes.get(id);
    return node ? (node.bodyGroup ?? node.root) : null;
  }

  dispose(): void {
    this.unitBox.dispose();
    this.stumpAssets.dispose();
    this.shadowGeo.dispose();
    this.shadowTex.dispose();
    this.shadowMat.dispose();
    for (const t of this.furTexCache.values()) t.dispose();
    this.furTexCache.clear();
    for (const mats of this.speciesMatCache.values()) {
      for (const m of mats) m.dispose();
    }
    this.speciesMatCache.clear();
    for (const m of this.sharedMatCache.values()) m.dispose();
    this.sharedMatCache.clear();
    for (const g of this.boxGeoCache.values()) g.dispose();
    this.boxGeoCache.clear();
    for (const n of this.animalNodes.values()) {
      this.parentGroup.remove(n.root);
      for (const g of n.geometries) g.dispose();
      for (const mat of n.ownedMaterials) mat.dispose();
      n.geometries.length = 0;
      n.ownedMaterials.length = 0;
    }
    for (const n of this.birdNodes.values()) {
      this.parentGroup.remove(n.root);
      for (const g of n.geometries) g.dispose();
      for (const mat of n.ownedMaterials) mat.dispose();
      n.geometries.length = 0;
      n.ownedMaterials.length = 0;
    }
    this.animalNodes.clear();
    this.birdNodes.clear();
    this.activeAnimalIds.clear();
    this.activeBirdIds.clear();
  }
}