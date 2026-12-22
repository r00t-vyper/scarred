/**
 * Shared Humanoid Proportion Standard, Procedural Worn 32x32 Clothing Textures,
 * Detailed Character Faces, Raider Masks & Faction Outfit Palettes.
 *
 * Enforces identical limb sizes, pivot coordinates, and head/torso ratios across:
 * - Local & remote PlayerRig (playerRig.ts)
 * - Friendly / wandering / faction NPCs (npcRenderer.ts)
 * - Hostile Raiders (raiderRenderer.ts)
 *
 * Reference dimensions match the Raider silhouette exactly.
 */

import * as THREE from 'three';

export const HUMANOID_SPEC = {
  torso: { w: 0.42, h: 0.56, d: 0.24, y: 1.07 },
  belt: { w: 0.44, h: 0.075, d: 0.265, y: 0.81 },
  neck: { w: 0.115, h: 0.08, d: 0.115, y: 1.355 },
  head: { w: 0.25, h: 0.27, d: 0.25, pivotY: 1.37, centerOffsetY: 0.135 },
  shoulder: { x: 0.28, y: 1.28, z: 0 },
  upperArm: { w: 0.135, h: 0.23, d: 0.135, centerOffsetY: -0.10 },
  elbow: { y: -0.22, capW: 0.132, capH: 0.078, capD: 0.132 },
  forearm: { w: 0.124, h: 0.21, d: 0.124, centerOffsetY: -0.095 },
  hand: { w: 0.115, h: 0.11, d: 0.115, offsetY: -0.22 },
  hip: { x: 0.11, y: 0.78, z: 0 },
  thigh: { w: 0.165, h: 0.30, d: 0.165, centerOffsetY: -0.15 },
  knee: { y: -0.30 },
  shin: { w: 0.158, h: 0.27, d: 0.158, centerOffsetY: -0.135 },
  boot: { w: 0.175, h: 0.22, d: 0.22, offsetY: -0.37, offsetZ: 0.03 },
} as const;

export type FactionOutfitId =
  | 'town_watch'
  | 'scrappers'
  | 'marsh_union'
  | 'cinder_pact'
  | 'rail_co'
  | 'hollow'
  | 'independent'
  | 'militant'
  | 'raider';

export interface FactionOutfitPalette {
  id: FactionOutfitId;
  label: string;
  shirtHex: number;
  vestHex: number;
  pantsHex: number;
  accentHex: number;
  hatHex: number;
  pattern: 'canvas' | 'camo' | 'flannel' | 'denim' | 'leather' | 'tactical' | 'scrap';
}

export const FACTION_OUTFIT_STYLES: Record<FactionOutfitId, FactionOutfitPalette> = {
  town_watch: {
    id: 'town_watch',
    label: 'Town Watch',
    shirtHex: 0x3b4836,
    vestHex: 0x262d26,
    pantsHex: 0x2f3630,
    accentHex: 0xd8b454,
    hatHex: 0x2a3129,
    pattern: 'tactical',
  },
  scrappers: {
    id: 'scrappers',
    label: 'Scrappers',
    shirtHex: 0x7c502c,
    vestHex: 0x4b4641,
    pantsHex: 0x3f3c37,
    accentHex: 0xd98732,
    hatHex: 0x4d433a,
    pattern: 'scrap',
  },
  marsh_union: {
    id: 'marsh_union',
    label: 'Marsh Union',
    shirtHex: 0x49615a,
    vestHex: 0x2e3d3a,
    pantsHex: 0x344349,
    accentHex: 0x89b3a4,
    hatHex: 0x33403c,
    pattern: 'canvas',
  },
  cinder_pact: {
    id: 'cinder_pact',
    label: 'Cinder Pact',
    shirtHex: 0x373131,
    vestHex: 0x62241f,
    pantsHex: 0x262324,
    accentHex: 0xe3563b,
    hatHex: 0x292222,
    pattern: 'scrap',
  },
  rail_co: {
    id: 'rail_co',
    label: 'Rail Co.',
    shirtHex: 0x32435c,
    vestHex: 0x513b29,
    pantsHex: 0x293346,
    accentHex: 0xc9964e,
    hatHex: 0x263245,
    pattern: 'denim',
  },
  hollow: {
    id: 'hollow',
    label: 'The Hollow',
    shirtHex: 0x78746a,
    vestHex: 0x494b44,
    pantsHex: 0x3c3b36,
    accentHex: 0xbcb5a2,
    hatHex: 0x59574e,
    pattern: 'canvas',
  },
  independent: {
    id: 'independent',
    label: 'Independent',
    shirtHex: 0x7d4c36,
    vestHex: 0x4c4034,
    pantsHex: 0x3a4452,
    accentHex: 0xd0a26a,
    hatHex: 0x5a432e,
    pattern: 'flannel',
  },
  militant: {
    id: 'militant',
    label: 'Militant',
    shirtHex: 0x4b5440,
    vestHex: 0x2d322a,
    pantsHex: 0x394032,
    accentHex: 0x8ea668,
    hatHex: 0x31382c,
    pattern: 'camo',
  },
  raider: {
    id: 'raider',
    label: 'Raider',
    shirtHex: 0x4a2f26,
    vestHex: 0x2b2624,
    pantsHex: 0x2d292a,
    accentHex: 0xb8362a,
    hatHex: 0x231f1e,
    pattern: 'scrap',
  },
};

export function resolveNpcFactionOutfit(
  factionId: string | undefined,
  role: string,
  seed: number,
): FactionOutfitPalette {
  if (factionId && factionId in FACTION_OUTFIT_STYLES) {
    return FACTION_OUTFIT_STYLES[factionId as FactionOutfitId];
  }
  const r = role.toLowerCase();
  if (r.includes('milit') || r.includes('guard') || r.includes('sheriff') || r.includes('marshal') || r.includes('soldier')) {
    return Math.abs(seed) % 2 === 0 ? FACTION_OUTFIT_STYLES.town_watch : FACTION_OUTFIT_STYLES.militant;
  }
  if (r.includes('scrap') || r.includes('smith') || r.includes('mech')) return FACTION_OUTFIT_STYLES.scrappers;
  if (r.includes('rail') || r.includes('depot')) return FACTION_OUTFIT_STYLES.rail_co;
  if (r.includes('marsh') || r.includes('fish') || r.includes('river')) return FACTION_OUTFIT_STYLES.marsh_union;
  if (r.includes('cinder') || r.includes('ash')) return FACTION_OUTFIT_STYLES.cinder_pact;
  if (r.includes('hollow')) return FACTION_OUTFIT_STYLES.hollow;
  return FACTION_OUTFIT_STYLES.independent;
}

function seededRng(seed: number): () => number {
  let s = (seed ^ 0x85ebca6b) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return ((s >>> 0) % 10000) / 10000;
  };
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

/**
 * High-quality 32x32 worn procedural clothing texture with crisp pixel fabric weave,
 * weathered grime gradient, reinforced stitching seams, edge scuffing, and faction pattern.
 */
export function makeWornClothTexture(
  baseHex: number,
  accentHex: number,
  seed: number,
  pattern: 'canvas' | 'camo' | 'flannel' | 'denim' | 'leather' | 'tactical' | 'scrap',
): THREE.CanvasTexture {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const rnd = seededRng(seed);

  const br = (baseHex >> 16) & 255;
  const bg = (baseHex >> 8) & 255;
  const bb = baseHex & 255;
  const ar = (accentHex >> 16) & 255;
  const ag = (accentHex >> 8) & 255;
  const ab = accentHex & 255;

  for (let y = 0; y < size; y++) {
    const vNorm = y / (size - 1);
    const grimeBottom = Math.max(0, vNorm - 0.55) * 48; // subtle mud/dust toward hem
    const edgeWearY = y === 0 || y === size - 1 ? 10 : 0;
    for (let x = 0; x < size; x++) {
      const n = (rnd() - 0.5) * 18;
      let r = br + n;
      let g = bg + n;
      let b = bb + n;

      if (pattern === 'flannel') {
        const stripeX = (x % 8) < 2;
        const stripeY = (y % 8) < 2;
        if (stripeX && stripeY) {
          r = ar * 0.8 + br * 0.2 + n * 0.5;
          g = ag * 0.8 + bg * 0.2 + n * 0.5;
          b = ab * 0.8 + bb * 0.2 + n * 0.5;
        } else if (stripeX || stripeY) {
          r = ar * 0.45 + br * 0.55 + n * 0.6;
          g = ag * 0.45 + bg * 0.55 + n * 0.6;
          b = ab * 0.45 + bb * 0.55 + n * 0.6;
        }
        const twill = ((x + y) & 1) === 0 ? 5 : -5;
        r += twill; g += twill; b += twill;
      } else if (pattern === 'camo') {
        const p1 = Math.sin(x * 0.38 + y * 0.22 + seed) + Math.cos(y * 0.46 - x * 0.18);
        const p2 = Math.cos(x * 0.28 - y * 0.34 + seed * 0.3);
        if (p1 > 0.62) { r = ar + n * 0.7; g = ag + n * 0.7; b = ab + n * 0.7; }
        else if (p2 < -0.58) { r -= 26; g -= 24; b -= 20; }
        else if (p1 < -0.82) { r += 18; g += 14; b += 8; }
      } else if (pattern === 'denim') {
        const twill = ((x + y * 2) % 3 === 0 ? 8 : -5);
        r += twill - 2; g += twill - 1; b += twill + 7;
        if (x === 15 || x === 16) { r = ar * 0.55 + br * 0.45; g = ag * 0.55 + bg * 0.45; b = ab * 0.55 + bb * 0.45; }
      } else if (pattern === 'tactical') {
        const molle = (y % 6 === 0 && (x % 4 !== 0));
        const ripstop = (x % 4 === 0 || y % 4 === 0) ? 7 : -3;
        r += ripstop; g += ripstop; b += ripstop;
        if (molle) { r = r * 0.72 + ar * 0.28; g = g * 0.72 + ag * 0.28; b = b * 0.72 + ab * 0.28; }
        if (x === 0 || x === 31 || y === 1 || y === 30) { r += 12; g += 12; b += 12; }
      } else if (pattern === 'leather') {
        const grain = ((x * 13 + y * 29) & 7) < 2 ? -9 : 5;
        const crease = y % 7 === 0 ? -18 : y % 11 === 0 ? -11 : 0;
        r += grain + crease + 4; g += grain + crease + 1; b += grain + crease - 3;
      } else if (pattern === 'scrap') {
        const patch = x > 18 && x < 29 && y > 6 && y < 18;
        const rustSpot = Math.sin(x * 0.61 + seed) * Math.cos(y * 0.53 - seed) > 0.72;
        if (patch) { r = ar * 0.58 + br * 0.42 + n * 0.5; g = ag * 0.58 + bg * 0.42 + n * 0.5; b = ab * 0.58 + bb * 0.42 + n * 0.5; }
        if (rustSpot) { r += 34; g += 6; b -= 12; }
        const stitch = (x === 18 || x === 29) && y >= 6 && y <= 18 && (y & 1) === 0;
        if (stitch) { r = 185; g = 175; b = 152; }
        const weave = ((x ^ y) & 1) === 0 ? 5 : -5;
        r += weave; g += weave; b += weave;
      } else {
        const weave = ((x + y) & 1) === 0 ? 6 : -6;
        const seam = x === 1 || x === 30 ? -14 : y === 15 ? -10 : 0;
        r += weave + seam; g += weave + seam; b += weave + seam;
      }

      // Worn edges + lower dust/grime
      const wear = edgeWearY + ((x === 0 || x === size - 1) ? 8 : 0);
      r = clampByte(r + wear - grimeBottom * 0.55);
      g = clampByte(g + wear - grimeBottom * 0.62);
      b = clampByte(b + wear - grimeBottom * 0.74);

      // Subtle random fiber abrasion specs
      if (rnd() > 0.965) {
        r = clampByte(r + 22);
        g = clampByte(g + 20);
        b = clampByte(b + 16);
      }

      ctx.fillStyle = `rgb(${r},${g},${b})`;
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

import {
  FACE_PRESETS,
  type FacePreset,
  type HairStyleId,
  drawFacePixelsToCanvas,
} from '../sim/appearance';

/**
 * Generates a crisp 16x16 pixel-art face texture using the shared appearance presets
 * (matched skin tone for face, neck & hands, expressive eyes, brows, scars, beards,
 * goggles, or menacing raider masks).
 */
export function makeDetailedFaceTexture(
  seed: number,
  hairHex: number,
  options: {
    preset?: FacePreset;
    hairStyleId?: HairStyleId;
    hasBeard?: boolean;
    raiderMask?: 'none' | 'skull' | 'welder' | 'respirator' | 'warpaint';
    hasScar?: boolean;
    hasGoggles?: boolean;
    hideHairline?: boolean;
  } = {},
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const preset = options.preset ?? FACE_PRESETS[Math.abs(seed) % FACE_PRESETS.length];
  drawFacePixelsToCanvas(ctx, preset, hairHex, {
    hairStyleId: options.hairStyleId,
    seed,
    hasBeardOverride: options.hasBeard,
    hasScarOverride: options.hasScar,
    hasGoggles: options.hasGoggles,
    hideHairline: options.hideHairline,
    raiderMask: options.raiderMask,
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Builds crisp voxel-styled 3D hair geometry mounted on a humanoid `headPivot`.
 * Automatically hidden when the character or NPC wears a hat or helmet.
 */
export function buildHairStyleGroup(
  hairStyleId: HairStyleId,
  hairMat: THREE.Material,
  makeBox: (w: number, h: number, d: number, mat: THREE.Material) => THREE.Mesh,
): THREE.Group {
  const g = new THREE.Group();
  const hc = HUMANOID_SPEC.head.centerOffsetY; // 0.135
  if (hairStyleId === 'bald' || hairStyleId === 'buzz') {
    return g;
  }

  // Slight crown volume for every non-bald hair style
  const add = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = makeBox(w, h, d, hairMat);
    m.position.set(x, y, z);
    g.add(m);
  };

  if (hairStyleId === 'short_crop') {
    add(0.268, 0.055, 0.268, 0, hc + 0.132, -0.004);
    add(0.262, 0.045, 0.08, 0, hc + 0.105, 0.10);
  } else if (hairStyleId === 'frontier_part') {
    add(0.272, 0.058, 0.27, 0, hc + 0.132, -0.004);
    add(0.16, 0.045, 0.06, -0.045, hc + 0.102, 0.115);
    add(0.05, 0.09, 0.14, -0.125, hc + 0.06, -0.03);
    add(0.05, 0.09, 0.14, 0.125, hc + 0.06, -0.03);
  } else if (hairStyleId === 'slicked_back') {
    add(0.268, 0.052, 0.274, 0, hc + 0.13, -0.015);
    add(0.24, 0.12, 0.055, 0, hc + 0.05, -0.13);
  } else if (hairStyleId === 'shaggy') {
    add(0.28, 0.068, 0.28, 0, hc + 0.132, -0.008);
    add(0.278, 0.17, 0.065, 0, hc - 0.02, -0.125);
    add(0.052, 0.17, 0.20, -0.13, hc + 0.01, -0.035);
    add(0.052, 0.17, 0.20, 0.13, hc + 0.01, -0.035);
    add(0.12, 0.048, 0.045, -0.06, hc + 0.098, 0.12);
    add(0.09, 0.042, 0.045, 0.065, hc + 0.102, 0.12);
  } else if (hairStyleId === 'ponytail') {
    add(0.268, 0.056, 0.268, 0, hc + 0.132, -0.006);
    add(0.09, 0.09, 0.06, 0, hc + 0.055, -0.155);
    add(0.075, 0.22, 0.065, 0, hc - 0.085, -0.175);
  } else if (hairStyleId === 'bob_cut') {
    add(0.276, 0.062, 0.274, 0, hc + 0.132, -0.005);
    add(0.052, 0.24, 0.24, -0.132, hc - 0.01, -0.018);
    add(0.052, 0.24, 0.24, 0.132, hc - 0.01, -0.018);
    add(0.28, 0.25, 0.062, 0, hc - 0.012, -0.126);
  } else if (hairStyleId === 'braid_back') {
    add(0.268, 0.056, 0.268, 0, hc + 0.132, -0.005);
    add(0.065, 0.10, 0.055, 0, hc + 0.02, -0.145);
    add(0.056, 0.11, 0.052, 0, hc - 0.08, -0.152);
    add(0.048, 0.10, 0.048, 0, hc - 0.175, -0.155);
    add(0.042, 0.08, 0.042, 0, hc - 0.255, -0.155);
  } else if (hairStyleId === 'wild_long') {
    add(0.28, 0.066, 0.278, 0, hc + 0.132, -0.006);
    add(0.056, 0.30, 0.22, -0.135, hc - 0.055, -0.022);
    add(0.056, 0.30, 0.22, 0.135, hc - 0.055, -0.022);
    add(0.29, 0.34, 0.072, 0, hc - 0.075, -0.128);
  }

  return g;
}

export interface DirectionalLocomotionState {
  forward: number; // -1 (backpedal) .. +1 (forward)
  strafe: number; // -1 (left) .. +1 (right)
  speed: number; // horizontal m/s
  strideSign: number; // +1 forward/side, -1 reverse leg cycle when backpedaling
}

/**
 * Projects horizontal world velocity (vx, vz) into character-local axes using facing yaw
 * (where forward = (+sin(yaw), +cos(yaw)), matching PlayerRig/NPC/Raider rig orientation).
 */
export function computeDirectionalLocomotion(
  vx: number,
  vz: number,
  bodyYaw: number,
  out: DirectionalLocomotionState,
): DirectionalLocomotionState {
  const speed = Math.hypot(vx, vz);
  if (speed < 0.05) {
    out.forward = 0;
    out.strafe = 0;
    out.speed = 0;
    out.strideSign = 1;
    return out;
  }
  const s = Math.sin(bodyYaw);
  const c = Math.cos(bodyYaw);
  const inv = 1 / speed;
  const nx = vx * inv;
  const nz = vz * inv;
  const fwd = nx * s + nz * c;
  const right = -nx * c + nz * s;
  out.forward = Math.max(-1, Math.min(1, fwd));
  out.strafe = Math.max(-1, Math.min(1, right));
  out.speed = speed;
  out.strideSign = fwd < -0.25 ? -1 : 1;
  return out;
}
