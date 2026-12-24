/**
 * Textured & Multi-Joint Articulated 3D Renderer for All 10 Wyoming Infected Archetypes
 *
 * - Procedural 16x16 crisp pixel-art CanvasTextures per archetype (sunken zombie face,
 *   weathered flannel/camo/hi-vis/workshirt/denim fabrics, dirt & dried blood stains) — ZERO flat solid colors!
 * - True hierarchical skeletal joints:
 *   pelvis -> torsoPivot -> neckPivot -> head
 *   shoulder -> upperArm -> elbowPivot -> forearm
 *   hip -> thigh -> kneePivot -> shin
 * - Realistic asymmetrical limping gait, elbow/knee bend, creeping crawler pose,
 *   raised lunge telegraph, and natural crumpled KO fall.
 */

import * as THREE from 'three';
import { computeSwimmingPose, createSwimmingPoseOutput } from '../sim/swimmingPose';
import { INFECTED_ARCHETYPES, InfectedArchetypeId, InfectedEntity, ZOMBIE_OUTFITS, ZombieOutfitId } from '../sim/infected';
import { applyWorldBoxUVs } from './propsRenderer';
import {
  HUMANOID_DIMS_INFECTED,
  HumanoidRagdollState,
  RigHitResult,
  SolidVoxelFn,
  applyHumanoidRagdollImpulse,
  applyHumanoidVerletToRig,
  createHumanoidRagdoll,
  isDescendantOf,
  raycastRigHierarchy,
  resetHumanoidLimbTransforms,
  sampleBodySlope,
  snapShadowPlaneToGround,
  stepHumanoidRagdoll,
} from './ragdollHelper';
import { makePixelatedRoughnessMap, makePixelatedRoughnessMapFromCanvas } from './pixelMaterials';

interface InfectedTextures {
  face: THREE.CanvasTexture;
  skin: THREE.CanvasTexture;
  headTop: THREE.CanvasTexture;
  headSide: THREE.CanvasTexture;
  headBack: THREE.CanvasTexture;
  headAtlas: THREE.CanvasTexture;
  shirt: THREE.CanvasTexture;
  pants: THREE.CanvasTexture;
  gear: THREE.CanvasTexture;
}

interface InfectedMaterialSet {
  skin: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  shirt: THREE.MeshStandardMaterial;
  pants: THREE.MeshStandardMaterial;
  gear: THREE.MeshStandardMaterial;
}

export function applyHeadAtlasUVs(geo: THREE.BoxGeometry, texW = 48, texH = 32): THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const epsU = 0.25 / texW;
  const epsV = 0.25 / texH;
  const uStep = 1 / 3;
  const vStep = 0.5;
  for (let f = 0; f < 6; f++) {
    const col = f % 3;
    const row = f < 3 ? 1 : 0; // Canvas top row (f=0..2) maps to v=[0.5..1.0] with flipY=true
    const u0 = col * uStep + epsU;
    const u1 = (col + 1) * uStep - epsU;
    const v0 = row * vStep + epsV;
    const v1 = (row + 1) * vStep - epsV;
    for (let k = 0; k < 4; k++) {
      const idx = f * 4 + k;
      uv.setXY(idx, uv.getX(idx) > 0.5 ? u1 : u0, uv.getY(idx) > 0.5 ? v1 : v0);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function packHeadAtlasTexture(
  faces: readonly [
    THREE.CanvasTexture,
    THREE.CanvasTexture,
    THREE.CanvasTexture,
    THREE.CanvasTexture,
    THREE.CanvasTexture,
    THREE.CanvasTexture,
  ],
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    for (let f = 0; f < 6; f++) {
      const col = f % 3;
      const row = Math.floor(f / 3);
      ctx.drawImage(faces[f].image as HTMLCanvasElement, col * 16, row * 16, 16, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// Ragdoll physics state imported from ./ragdollHelper (shared pure solver in src/sim/ragdollPhysics.ts)

interface InfectedVisualNode {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  pelvis: THREE.Group;
  torsoPivot: THREE.Group;
  neckPivot: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  hitMeshes: THREE.Mesh[];
  headMesh: THREE.Mesh;
  torsoMesh: THREE.Mesh;
  lUpper: THREE.Mesh;
  rUpper: THREE.Mesh;
  lThigh: THREE.Mesh;
  rThigh: THREE.Mesh;
  neckStump: THREE.Group;
  lArmStump: THREE.Group;
  rArmStump: THREE.Group;
  lLegStump: THREE.Group;
  rLegStump: THREE.Group;
  woundDecals: THREE.Mesh[];
  pelvisMesh: THREE.Mesh;
  lFore: THREE.Mesh;
  rFore: THREE.Mesh;
  lShin: THREE.Mesh;
  rShin: THREE.Mesh;
  helmMesh: THREE.Mesh | null;
  vestMesh: THREE.Mesh | null;
  matKey: string;
  shadowDisc: THREE.Mesh;
  limpSide: number;
  lastEmissiveState: number;
  faceVariant: number;
  attackVariant: number;
  attackTimer: number;
  prevAttacking: boolean;
  ragdoll?: HumanoidRagdollState;
  lastSyncTime: number;
}

const MAX_WOUND_DECALS_PER_ZOMBIE = 8;

function createSoftShadowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    grad.addColorStop(0.0, 'rgba(6, 5, 4, 0.88)');
    grad.addColorStop(0.32, 'rgba(8, 7, 5, 0.68)');
    grad.addColorStop(0.60, 'rgba(10, 9, 7, 0.34)');
    grad.addColorStop(0.84, 'rgba(12, 10, 8, 0.10)');
    grad.addColorStop(1.0, 'rgba(12, 10, 8, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createWoundDecalTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 16, 16);
    // Outer arterial bruise / wet crimson halo
    ctx.fillStyle = 'rgba(118, 12, 12, 0.72)';
    ctx.fillRect(4, 3, 8, 7);
    ctx.fillRect(3, 5, 10, 4);
    ctx.fillRect(5, 2, 6, 9);
    // Wet crimson downward drip trails
    ctx.fillStyle = 'rgba(138, 14, 12, 0.82)';
    ctx.fillRect(6, 9, 2, 4);
    ctx.fillRect(7, 12, 1, 3);
    ctx.fillRect(9, 9, 1, 3);
    ctx.fillRect(5, 10, 1, 2);
    // Torn flesh rim
    ctx.fillStyle = 'rgba(72, 6, 7, 0.94)';
    ctx.fillRect(5, 4, 6, 5);
    // Dark charred bullet entry core
    ctx.fillStyle = 'rgba(18, 3, 3, 0.98)';
    ctx.fillRect(6, 5, 4, 3);
    ctx.fillRect(7, 4, 2, 5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function hexToRgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function makePixelTex(draw: (ctx: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    draw(ctx);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function buildArchetypeTextures(arch: InfectedArchetypeId, outfitId: ZombieOutfitId, faceVariant = 0): InfectedTextures {
  const outfit = ZOMBIE_OUTFITS[outfitId];
  const fv = Math.abs(Math.floor(faceVariant)) % 6;
  const [sr, sg, sb] = hexToRgb(outfit.shirtColor);
  const [pr, pg, pb] = hexToRgb(outfit.pantsColor);
  const [gr, gg, gb] = hexToRgb(outfit.gearAccentColor);

  const hash = (x: number, y: number, salt: number) => {
    let n = (x * 374761 + y * 668265 + salt * 9173) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };

  // 1. World-scale 8x8 pixel zombie face (0.25m head / 8px = exact 32 px/m matching dirt blocks — ZERO stretching!)
  // Variant 0 preserves the exact OG zombie face; Variants 1..5 add distinct facial trauma, eyes, scars & grime.
  const isGhoul = arch === 'uranium_ghoul';
  const isAsh = arch === 'ash_walker';
  const isFeral = arch === 'feral_runner';
  const isHazmat = arch === 'hazmat_bio';
  const hairTintShift = fv === 2 ? 18 : fv === 3 ? -12 : fv === 4 ? -6 : fv === 5 ? 10 : 0;
  const hairBaseR = Math.min(255, Math.max(12, (arch === 'winter_trapper' ? 68 : arch === 'ranch_heavy' ? 46 : isGhoul ? 72 : isAsh ? 28 : isFeral ? 64 : 52) + hairTintShift));
  const hairBaseG = Math.min(255, Math.max(12, (arch === 'winter_trapper' ? 64 : arch === 'ranch_heavy' ? 36 : isGhoul ? 94 : isAsh ? 24 : isFeral ? 54 : 42) + hairTintShift));
  const hairBaseB = Math.min(255, Math.max(12, (arch === 'winter_trapper' ? 62 : arch === 'ranch_heavy' ? 30 : isGhoul ? 64 : isAsh ? 22 : isFeral ? 46 : 34) + hairTintShift));

  const face = makePixelTex((ctx) => {
    const pale =
      (arch === 'winter_trapper' ? -10 : arch === 'frail_exposed' ? 8 : isFeral ? 12 : 0) +
      (fv === 2 ? 10 : fv === 4 ? -12 : fv === 5 ? 6 : 0);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const n = hash(x, y, 11 + fv * 31);
        const jitter = Math.floor((n - 0.5) * 22);
        let r = Math.min(255, Math.max(0, (isGhoul ? 94 : isAsh ? 54 : isHazmat ? 186 : 98) + pale + jitter));
        let g = Math.min(255, Math.max(0, (isGhoul ? 148 : isAsh ? 48 : isHazmat ? 152 : 132) + (isAsh || isHazmat ? 0 : pale) + (arch === 'winter_trapper' ? 10 : 0) + jitter));
        let b = Math.min(255, Math.max(0, (isGhoul ? 82 : isAsh ? 45 : isHazmat ? 44 : 88) + (isAsh || isHazmat ? 0 : Math.floor(pale * 0.8)) + (arch === 'winter_trapper' ? 20 : 0) + Math.floor((n - 0.5) * 18)));
        if (isHazmat) {
          if (y >= 2 && y <= 4 && x >= 1 && x <= 6) {
            r = 42; g = 52; b = 56; // dark respirator visor lens
            if (fv === 1 && (x + y === 6 || x === 5 && y === 3)) { r = 138; g = 148; b = 152; } // cracked visor
            if (fv === 2 && y === 3 && (x === 2 || x === 5)) { r = 128; g = 46; b = 38; } // bloody smudge inside
            if (fv === 3 && x >= 2 && x <= 5 && y === 2) { r = 92; g = 104; b = 108; } // fogged condensation
            if (fv === 4 && (x === 2 || x === 3) && y === 3) { r = 24; g = 30; b = 32; } // busted lens socket
            if (fv === 5 && y === 4 && x >= 2 && x <= 4) { r = 96; g = 38; b = 32; } // smeared blood streak
          } else if (y === 5 && x >= 3 && x <= 4) {
            r = fv >= 3 ? 44 : 28; g = fv >= 3 ? 42 : 30; b = fv >= 3 ? 38 : 34; // canister filter snout
          }
        } else {
          // Hairline per variant (FV 0 = exact OG!)
          const isHair =
            fv === 0
              ? !isGhoul && (y < 2 || (y === 2 && (x === 0 || x === 7)))
              : fv === 1
                ? !isGhoul && (y === 0 || (y === 1 && (x <= 2 || x >= 5))) // receding messy fringe
                : fv === 2
                  ? false // bald / sparse scalp
                  : fv === 3
                    ? !isGhoul && (y < 2 || (y === 2 && (x === 0 || x === 1 || x === 6 || x === 7)) || (y === 3 && x === 0)) // shaggy sides
                    : fv === 4
                      ? !isGhoul && (y < 2 && !(x === 3 && y === 1)) // cropped uneven cut
                      : !isGhoul && (y < 2 || (y === 2 && x >= 4)); // side-parted matted hair
          if (isHair) {
            r = hairBaseR + Math.floor(n * 18); g = hairBaseG + Math.floor(n * 14); b = hairBaseB + Math.floor(n * 12);
          }

          if (fv === 0) {
            // Exact original OG face
            if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) {
              r = 32; g = isGhoul ? 42 : 28; b = 26;
              if (x === 2 || x === 5) {
                r = isGhoul ? 136 : isAsh ? 235 : isFeral ? 210 : 165;
                g = isGhoul ? 168 : isAsh ? 110 : isFeral ? 72 : 158;
                b = isGhoul ? 108 : isAsh ? 36 : isFeral ? 62 : 132;
              }
            }
            if (y === 4 && (x === 3 || x === 4)) { r -= 22; g -= 22; b -= 20; }
            if (y === 6 && x >= 2 && x <= 5) {
              r = isFeral ? 92 : 52; g = isFeral ? 16 : 22; b = isFeral ? 16 : 22;
              if (x === 3 || x === 5) { r = 186; g = 176; b = 152; }
            }
            if (y === 7 && x >= 2 && x <= 5 && n > (isFeral ? 0.25 : 0.42)) {
              r = isGhoul ? 82 : 108; g = isGhoul ? 158 : 20; b = isGhoul ? 54 : 20;
            }
          } else if (fv === 1) {
            // Torn jaw / exposed crooked teeth + bruised sunken left eye
            if (y === 2 && (x === 1 || x === 2)) { r -= 28; g -= 34; b -= 22; }
            if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) {
              r = 26; g = 22; b = 22;
              if (x === 5) { r = isGhoul ? 136 : 196; g = isGhoul ? 174 : 182; b = isGhoul ? 106 : 144; } // single pale stare
              if (x === 2) { r = 128; g = 34; b = 30; } // bloodied socket
            }
            if (y === 4 && (x === 3 || x === 4)) { r = 46; g = 34; b = 32; }
            if (y === 5 && (x === 2 || x === 3 || x === 4 || x === 5)) { r = 82; g = 20; b = 20; }
            if (y === 6 && x >= 1 && x <= 6) {
              r = 56; g = 16; b = 16;
              if (x === 2 || x === 4 || x === 5) { r = 198; g = 188; b = 156; }
            }
            if (y === 7 && x >= 1 && x <= 6) {
              r = x === 3 || x === 4 ? 78 : 112; g = 18; b = 18;
            }
          } else if (fv === 2) {
            // Clouded milky-blind eyes + vertical stitched forehead scar + gaunt cheeks
            if (y <= 2 && x === 5) { r = 86; g = 26; b = 26; }
            if ((y === 1 || y === 2) && (x === 4 || x === 6) && n > 0.35) { r = 38; g = 34; b = 34; } // stitches
            if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) {
              r = 38; g = 36; b = 40;
              if (x === 2 || x === 5) { r = 198; g = 204; b = 198; } // milky cataract
            }
            if (y === 4 && (x === 0 || x === 7)) { r -= 24; g -= 24; b -= 20; } // sunken cheeks
            if (y === 4 && (x === 3 || x === 4)) { r -= 20; g -= 20; b -= 18; }
            if (y === 6 && x >= 2 && x <= 5) { r = 64; g = 46; b = 44; }
            if (y === 6 && x === 4) { r = 178; g = 168; b = 148; }
            if (y === 7 && x >= 3 && x <= 4 && n > 0.3) { r = 88; g = 24; b = 24; }
          } else if (fv === 3) {
            // Blood-streaked hollow sockets + ragged chin
            if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) {
              r = 22; g = 18; b = 18;
              if (x === 1 || x === 6) { r = isGhoul ? 118 : isFeral ? 220 : 178; g = isGhoul ? 156 : 58; b = isGhoul ? 94 : 46; }
            }
            if ((y === 4 || y === 5) && (x === 2 || x === 5)) { r = 104; g = 22; b = 20; } // blood tears
            if (y === 4 && (x === 3 || x === 4)) { r -= 26; g -= 28; b -= 26; }
            if (y === 6 && x >= 2 && x <= 5) {
              r = 44; g = 16; b = 18;
              if (x === 2 || x === 5) { r = 182; g = 168; b = 142; }
            }
            if (y === 7 && x >= 2 && x <= 5) { r = 98; g = 20; b = 18; }
          } else if (fv === 4) {
            // Ash-caked snarling grimace + crooked yellow teeth
            if (y === 2 && (x === 1 || x === 2 || x === 5 || x === 6)) { r -= 32; g -= 32; b -= 30; } // heavy brow
            if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) {
              r = 28; g = 26; b = 24;
              if (x === 2 || x === 5) { r = isAsh ? 236 : 210; g = isAsh ? 118 : 162; b = isAsh ? 36 : 62; }
            }
            if (y === 4 && (x === 3 || x === 4)) { r = 38; g = 34; b = 30; }
            if (y === 5 && x >= 2 && x <= 5) { r = 68; g = 22; b = 20; }
            if (y === 5 && (x === 3 || x === 5)) { r = 192; g = 174; b = 122; }
            if (y === 6 && x >= 2 && x <= 5) { r = 48; g = 18; b = 16; }
            if (y === 6 && (x === 2 || x === 4)) { r = 184; g = 164; b = 114; }
            if (y === 7 && (x === 1 || x === 6)) { r = 42; g = 36; b = 34; }
          } else {
            // Variant 5: Fractured glasses/goggle strap + cheek laceration + asymmetric stare
            if (y === 3 && (x === 0 || x === 3 || x === 4 || x === 7)) { r = 34; g = 32; b = 30; } // frame rim
            if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) {
              r = 58; g = 68; b = 64; // smoky lens tint
              if (x === 2) { r = 172; g = 186; b = 152; }
              if (x === 6) { r = 124; g = 40; b = 36; } // cracked right lens
            }
            if (y === 4 && (x === 3 || x === 4)) { r -= 22; g -= 22; b -= 20; }
            if ((y === 5 || y === 6) && x === 6) { r = 114; g = 24; b = 22; } // cheek gash
            if (y === 6 && x >= 2 && x <= 5) {
              r = 46; g = 20; b = 20;
              if (x === 3) { r = 186; g = 176; b = 152; }
            }
          }
        }
        ctx.fillStyle = `rgb(${Math.max(0, r)},${Math.max(0, g)},${Math.max(0, b)})`;
        ctx.fillRect(x * 2, y * 2, 2, 2);
      }
    }
  }, false);

  // 2. Mottled necrotic skin (hands, forearms & jaw underside)
  const skin = makePixelTex((ctx) => {
    const ghoulSkin = arch === 'uranium_ghoul';
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = hash(x, y, 23);
        const ember = isAsh && n > 0.94;
        const r = ember ? 218 : Math.min(255, Math.max(0, (ghoulSkin ? 94 : isAsh ? 54 : isHazmat ? 186 : isFeral ? 108 : 98) + Math.floor((n - 0.5) * 24)));
        const g = ember ? 88 : Math.min(255, Math.max(0, (ghoulSkin ? 148 : isAsh ? 48 : isHazmat ? 152 : isFeral ? 140 : 132) + Math.floor((n - 0.5) * 22)));
        const b = ember ? 28 : Math.min(255, Math.max(0, (ghoulSkin ? 80 : isAsh ? 44 : isHazmat ? 44 : isFeral ? 94 : 88) + Math.floor((n - 0.5) * 20)));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

  // 2b. Full-head hair/scalp textures (top, sides & back) matching 8x8 world-scale face density
  const headTop = makePixelTex((ctx) => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const n = hash(x, y, 131);
        const patchy = isGhoul && n > 0.62;
        const r = patchy ? 96 + Math.floor(n * 18) : hairBaseR + Math.floor((n - 0.5) * 22);
        const g = patchy ? 156 + Math.floor(n * 18) : hairBaseG + Math.floor((n - 0.5) * 18);
        const b = patchy ? 82 + Math.floor(n * 14) : hairBaseB + Math.floor((n - 0.5) * 16);
        ctx.fillStyle = `rgb(${Math.max(0, r)},${Math.max(0, g)},${Math.max(0, b)})`;
        ctx.fillRect(x * 2, y * 2, 2, 2);
      }
    }
  }, false);

  const headBack = makePixelTex((ctx) => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const n = hash(x, y, 149);
        const isHair = y < (isGhoul ? 3 : 6) || (y === 6 && x >= 1 && x <= 6 && n > 0.35);
        if (isHair && !(isGhoul && n > 0.68)) {
          const r = hairBaseR + Math.floor((n - 0.5) * 20);
          const g = hairBaseG + Math.floor((n - 0.5) * 16);
          const b = hairBaseB + Math.floor((n - 0.5) * 14);
          ctx.fillStyle = `rgb(${Math.max(0, r)},${Math.max(0, g)},${Math.max(0, b)})`;
        } else {
          const r = (isGhoul ? 94 : isAsh ? 54 : 98) + Math.floor((n - 0.5) * 20);
          const g = (isGhoul ? 152 : isAsh ? 48 : 132) + Math.floor((n - 0.5) * 20);
          const b = (isGhoul ? 82 : isAsh ? 44 : 88) + Math.floor((n - 0.5) * 18);
          ctx.fillStyle = `rgb(${Math.max(0, r)},${Math.max(0, g)},${Math.max(0, b)})`;
        }
        ctx.fillRect(x * 2, y * 2, 2, 2);
      }
    }
  }, false);

  const headSide = makePixelTex((ctx) => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const n = hash(x, y, 167);
        const isHair = y < 3 || (y === 3 && x <= 5) || (y === 4 && (x <= 2 || x >= 6)) || (y === 5 && x <= 1);
        if (isHair && !(isGhoul && n > 0.62)) {
          const r = hairBaseR + Math.floor((n - 0.5) * 20);
          const g = hairBaseG + Math.floor((n - 0.5) * 16);
          const b = hairBaseB + Math.floor((n - 0.5) * 14);
          ctx.fillStyle = `rgb(${Math.max(0, r)},${Math.max(0, g)},${Math.max(0, b)})`;
        } else {
          const r = (isGhoul ? 94 : isAsh ? 54 : 98) + Math.floor((n - 0.5) * 20);
          const g = (isGhoul ? 152 : isAsh ? 48 : 132) + Math.floor((n - 0.5) * 20);
          const b = (isGhoul ? 82 : isAsh ? 44 : 88) + Math.floor((n - 0.5) * 18);
          ctx.fillStyle = `rgb(${Math.max(0, r)},${Math.max(0, g)},${Math.max(0, b)})`;
        }
        ctx.fillRect(x * 2, y * 2, 2, 2);
      }
    }
  }, false);

  // 3. Distinct visible lootable clothing texture (repeating 16x16 world-scale fabric — ZERO stretching!)
  const shirt = makePixelTex((ctx) => {
    const isFlannel = outfit.pattern === 'flannel';
    const isCamo = outfit.pattern === 'camo';
    const isHiVis = outfit.pattern === 'hivis';
    const isCoat = outfit.pattern === 'coat';
    const isDenim = outfit.pattern === 'denim';
    const isSweater = outfit.pattern === 'sweater';
    const isOveralls = outfit.pattern === 'overalls';
    const isMechanic = outfit.pattern === 'mechanic';
    const isHoodie = outfit.pattern === 'hoodie';
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = hash(x, y, 37 + outfitId.length * 7);
        let r = sr + Math.floor((n - 0.5) * 26);
        let g = sg + Math.floor((n - 0.5) * 26);
        let b = sb + Math.floor((n - 0.5) * 26);

        if (isFlannel) {
          if (x % 4 === 0 || y % 4 === 0) {
            r -= 32; g -= 32; b -= 30;
          } else if (x % 4 === 2 && y % 4 === 2) {
            r += 24; g += 18; b += 14;
          }
        } else if (isCamo) {
          const blob = hash(x >> 1, y >> 1, 91);
          if (blob < 0.35) { r -= 26; g -= 22; b -= 18; }
          else if (blob > 0.72) { r += 18; g += 16; b += 10; }
        } else if (isHiVis && (y === 5 || y === 6 || y === 11 || y === 12)) {
          r = 212; g = 216; b = 152; // reflective safety strip
        } else if (isCoat && (y === 0 || y === 1 || x === 7 || x === 8)) {
          r -= 20; g -= 18; b -= 16; // heavy leather lapel & stitch seam
        } else if (isDenim) {
          if (((x + y) & 3) === 0) { r += 12; g += 14; b += 18; }
          if ((y === 4 || y === 10) && x % 2 === 0) { r = 166; g = 132; b = 82; } // copper contrast stitching
          if (x === 7 && (y === 2 || y === 6 || y === 11)) { r = 178; g = 150; b = 96; } // brass snap buttons
        } else if (isSweater) {
          if (x % 2 === 0) { r -= 16; g -= 12; b -= 10; } // vertical knit rib
          if (y === 14 || y === 15) { r -= 22; g -= 18; b -= 14; } // ribbed hem
        } else if (isOveralls) {
          const isStrap = (x === 3 || x === 4 || x === 11 || x === 12);
          const isBib = y >= 5 && x >= 3 && x <= 12;
          if (!isStrap && !isBib) {
            r = 166 + Math.floor((n - 0.5) * 18); // faded cotton undershirt beneath
            g = 158 + Math.floor((n - 0.5) * 18);
            b = 144 + Math.floor((n - 0.5) * 16);
          } else if (y === 5 && (x === 4 || x === 11)) {
            r = 186; g = 164; b = 104; // brass buckles
          }
        } else if (isMechanic) {
          if (y === 5 && x >= 2 && x <= 5) { r = 196; g = 190; b = 172; } // shop name patch
          if (n > 0.78 || (y > 7 && x >= 10 && x <= 13)) { r -= 28; g -= 28; b -= 26; } // grease blotches
          if (x === 7 || x === 8) { r = 142; g = 148; b = 152; } // zipper track
        } else if (isHoodie) {
          if (y === 0 || y === 1) { r -= 18; g -= 18; b -= 18; } // collar shadow
          if ((x === 6 || x === 9) && y >= 1 && y <= 5) { r = 186; g = 180; b = 168; } // drawstrings
          if (y >= 11 && y <= 14 && x >= 4 && x <= 11) { r -= 14; g -= 14; b -= 14; } // front kangaroo pocket
        }

        if ((isFlannel || isCoat || isDenim) && (x === 7 || x === 8)) {
          r -= 14; g -= 14; b -= 14;
        }
        if (y > 9 && n > (outfitId === 'emt_bloodied' ? 0.58 : 0.8)) {
          r = 86; g = 26; b = 24; // dried grime/blood stain
        }
        ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r))},${Math.min(255, Math.max(0, g))},${Math.min(255, Math.max(0, b))})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

  // 4. Denim / tactical cargo / work pants with mud splatters & leather boot cuff at bottom (world-UV safe!)
  const pants = makePixelTex((ctx) => {
    const isCargo = outfit.pattern === 'camo' || outfit.pattern === 'uniform' || outfit.pattern === 'mechanic';
    const isWork = outfit.pattern === 'overalls' || outfit.pattern === 'coat';
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = hash(x, y, 59 + outfitId.length * 5);
        let r = pr + Math.floor((n - 0.5) * 22);
        let g = pg + Math.floor((n - 0.5) * 22);
        let b = pb + Math.floor((n - 0.5) * 24);
        // Diagonal denim twill weave
        if (((x + y) & 3) === 0) { r += 10; g += 10; b += 12; }
        // Cargo pocket flap or reinforced knee patch
        if (isCargo && y >= 5 && y <= 8 && (x === 1 || x === 2 || x === 13 || x === 14)) {
          r -= 16; g -= 14; b -= 14;
        } else if (isWork && y >= 6 && y <= 9 && x >= 3 && x <= 12) {
          r -= 12; g -= 10; b -= 8;
        }
        // Mud-caked lower cuffs & heavy leather boots
        if (y >= 12) {
          r = 46 + Math.floor(n * 16);
          g = 36 + Math.floor(n * 14);
          b = 28 + Math.floor(n * 12);
        } else if (y >= 9 && n > 0.65) {
          r = 78; g = 64; b = 48;
        }
        ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r))},${Math.min(255, Math.max(0, g))},${Math.min(255, Math.max(0, b))})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

  // 5. Scratched helmet / Kevlar / armor plate texture
  const gear = makePixelTex((ctx) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = hash(x, y, 73);
        let r = gr + Math.floor((n - 0.5) * 24);
        let g = gg + Math.floor((n - 0.5) * 24);
        let b = gb + Math.floor((n - 0.5) * 24);
        // MOLLE webbing / wear scratches
        if (y % 4 === 1) { r -= 18; g -= 18; b -= 18; }
        if (n > 0.9) { r += 36; g += 36; b += 34; }
        ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r))},${Math.min(255, Math.max(0, g))},${Math.min(255, Math.max(0, b))})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

  const headAtlas = packHeadAtlasTexture([headSide, headSide, headTop, skin, face, headBack]);
  return { face, skin, headTop, headSide, headBack, headAtlas, shirt, pants, gear };
}

export class InfectedSceneRenderer {
  private readonly nodes = new Map<number, InfectedVisualNode>();
  private readonly activeIds = new Set<number>();
  private readonly parentGroup = new THREE.Group();
  getGroup(): THREE.Group { return this.parentGroup; }
  private readonly textureCache = new Map<string, InfectedTextures>();
  private readonly materialCache = new Map<string, InfectedMaterialSet>();
  private readonly accGeoCache = new Map<string, THREE.BufferGeometry>();
  private readonly accMatCache = new Map<string, THREE.MeshStandardMaterial>();

  private getAccGeo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let geo = this.accGeoCache.get(key);
    if (!geo) {
      geo = create();
      this.accGeoCache.set(key, geo);
    }
    return geo;
  }

  private getAccMat(key: string, create: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    let mat = this.accMatCache.get(key);
    if (!mat) {
      mat = create();
      this.accMatCache.set(key, mat);
    }
    return mat;
  }

  // Shared articulated limb segment geometries matched to exact 32 px/m world voxel pixel density!
  private readonly headGeo = applyHeadAtlasUVs(new THREE.BoxGeometry(0.25, 0.25, 0.25));
  private readonly pelvisGeo = applyWorldBoxUVs(new THREE.BoxGeometry(0.36, 0.16, 0.22), 0.36, 0.16, 0.22, 0.5);
  private readonly torsoGeo = applyWorldBoxUVs(new THREE.BoxGeometry(0.41, 0.48, 0.23), 0.41, 0.48, 0.23, 0.5);
  private readonly upperArmGeo = applyWorldBoxUVs(new THREE.BoxGeometry(0.13, 0.29, 0.13), 0.13, 0.29, 0.13, 0.5);
  private readonly forearmGeo = applyWorldBoxUVs(new THREE.BoxGeometry(0.115, 0.28, 0.115), 0.115, 0.28, 0.115, 0.5);
  private readonly thighGeo = applyWorldBoxUVs(new THREE.BoxGeometry(0.16, 0.35, 0.16), 0.16, 0.35, 0.16, 0.5);
  private readonly shinGeo = applyWorldBoxUVs(new THREE.BoxGeometry(0.14, 0.36, 0.15), 0.14, 0.36, 0.15, 0.5);
  private readonly helmetGeo = applyWorldBoxUVs(new THREE.BoxGeometry(0.3, 0.13, 0.3), 0.3, 0.13, 0.3, 0.5);
  private readonly vestGeo = applyWorldBoxUVs(new THREE.BoxGeometry(0.45, 0.42, 0.28), 0.45, 0.42, 0.28, 0.5);
  private readonly shadowGeo = new THREE.PlaneGeometry(0.92, 0.92);
  private readonly softShadowTex = createSoftShadowTex();
  private readonly shadowMat = new THREE.MeshBasicMaterial({
    map: this.softShadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  private readonly swimPoseScratch = createSwimmingPoseOutput();

  // Shared sticky gunshot wound decal resources (ONE texture + geo + mat for all zombies!)
  private readonly woundTex = createWoundDecalTex();
  private readonly woundGeo = new THREE.PlaneGeometry(1, 1);
  private readonly woundMat = new THREE.MeshBasicMaterial({
    map: this.woundTex,
    transparent: true,
    alphaTest: 0.08,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -4,
  });

  // Shared bloody stump cap resources for severed head / arms / legs
  private readonly stumpFleshGeo = new THREE.BoxGeometry(0.115, 0.04, 0.115);
  private readonly stumpBoneGeo = new THREE.BoxGeometry(0.045, 0.075, 0.045);
  private readonly neckStumpFleshGeo = new THREE.BoxGeometry(0.15, 0.045, 0.15);
  private readonly stumpFleshMat = new THREE.MeshStandardMaterial({
    color: 0x6b0e0d,
    emissive: 0x240303,
    emissiveIntensity: 0.25,
    roughness: 0.42,
    metalness: 0.08,
  });
  private readonly stumpBoneMat = new THREE.MeshStandardMaterial({
    color: 0xd0c6b2,
    roughness: 0.78,
    metalness: 0.02,
  });

  // Reusable scratch math objects for zero-GC decal projection
  private readonly _tmpLocalPos = new THREE.Vector3();
  private readonly _tmpLocalDir = new THREE.Vector3();
  private readonly _tmpQuat = new THREE.Quaternion();
  private readonly _tmpWorldPos = new THREE.Vector3();
  private readonly _tmpLookTarget = new THREE.Vector3();
  private readonly _tmpSize = new THREE.Vector3();
  private readonly _tmpBox = new THREE.Box3();

  constructor(scene: THREE.Scene) {
    this.shadowGeo.rotateX(-Math.PI / 2);
    scene.add(this.parentGroup);
  }

  private createStumpCap(isNeck: boolean, orientDir: 'up' | 'left' | 'right' | 'down'): THREE.Group {
    const g = new THREE.Group();
    const flesh = new THREE.Mesh(isNeck ? this.neckStumpFleshGeo : this.stumpFleshGeo, this.stumpFleshMat);
    const bone = new THREE.Mesh(this.stumpBoneGeo, this.stumpBoneMat);
    bone.position.y = isNeck ? 0.032 : 0.028;
    g.add(flesh, bone);
    if (orientDir === 'left') g.rotation.z = Math.PI * 0.5;
    else if (orientDir === 'right') g.rotation.z = -Math.PI * 0.5;
    else if (orientDir === 'down') g.rotation.z = Math.PI;
    g.visible = false;
    return g;
  }

  private getTextures(arch: InfectedArchetypeId, outfitId: ZombieOutfitId, faceVariant = 0): InfectedTextures {
    const fv = Math.abs(Math.floor(faceVariant)) % 6;
    const key = `${arch}:${outfitId}:f${fv}`;
    let cached = this.textureCache.get(key);
    if (!cached) {
      cached = buildArchetypeTextures(arch, outfitId, fv);
      this.textureCache.set(key, cached);
    }
    return cached;
  }

  private getMaterialSet(arch: InfectedArchetypeId, outfitId: ZombieOutfitId, emissiveState: number, faceVariant = 0): InfectedMaterialSet {
    const fv = Math.abs(Math.floor(faceVariant)) % 6;
    const cacheKey = `${arch}:${outfitId}:f${fv}:${emissiveState}`;
    let set = this.materialCache.get(cacheKey);
    if (set) return set;

    const spec = INFECTED_ARCHETYPES[arch];
    const tex = this.getTextures(arch, outfitId, fv);
    // White hit flicker and red windup flash removed — combat reads through blood VFX & weighty animations
    const emissiveHex = emissiveState === 3 ? 0x2c4a26 : 0x000000;
    const emissiveIntensity = emissiveState === 3 ? 0.055 : 0;

    const roughFromTex = (t: THREE.CanvasTexture, baseR: number, spread: number, seed: number) =>
      t.image instanceof HTMLCanvasElement
        ? makePixelatedRoughnessMapFromCanvas(t.image, baseR, spread, seed, 5)
        : makePixelatedRoughnessMap(16, baseR, spread, seed, 5);
    set = {
      skin: new THREE.MeshStandardMaterial({ map: tex.skin, roughnessMap: roughFromTex(tex.skin, 0.84, 0.24, 11), roughness: 1.0, metalness: 0.02, emissive: emissiveHex, emissiveIntensity }),
      head: new THREE.MeshStandardMaterial({ map: tex.headAtlas, roughnessMap: roughFromTex(tex.headAtlas, 0.84, 0.24, 19), roughness: 1.0, metalness: 0.02, emissive: emissiveHex, emissiveIntensity }),
      shirt: new THREE.MeshStandardMaterial({ map: tex.shirt, roughnessMap: roughFromTex(tex.shirt, 0.9, 0.16, 23), roughness: 1.0, metalness: 0.02, emissive: emissiveHex, emissiveIntensity }),
      pants: new THREE.MeshStandardMaterial({ map: tex.pants, roughnessMap: roughFromTex(tex.pants, 0.92, 0.14, 29), roughness: 1.0, metalness: 0.02, emissive: emissiveHex, emissiveIntensity }),
      gear: new THREE.MeshStandardMaterial({
        map: tex.gear,
        roughnessMap: roughFromTex(tex.gear, spec.hasHelmet ? 0.44 : 0.74, spec.hasHelmet ? 0.34 : 0.2, 41),
        roughness: 1.0,
        metalness: spec.hasHelmet === 'ballistic' ? 0.34 : 0.1,
        emissive: emissiveHex,
        emissiveIntensity,
      }),
    };
    this.materialCache.set(cacheKey, set);
    return set;
  }

  private buildNode(inf: InfectedEntity): InfectedVisualNode {
    const spec = INFECTED_ARCHETYPES[inf.archetype];
    const faceVariant = Math.abs(inf.id * 7 + Math.floor(inf.id / 3)) % 6;
    const matKey = `${inf.archetype}:${inf.outfitId}:f${faceVariant}`;
    const mats = this.getMaterialSet(inf.archetype, inf.outfitId, 0, faceVariant);

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    bodyGroup.rotation.order = 'YXZ';
    root.add(bodyGroup);

    const scaleXZ =
      inf.archetype === 'ranch_heavy' || inf.archetype === 'logger_brute'
        ? 1.18
        : inf.archetype === 'riot_officer'
          ? 1.12
          : inf.archetype === 'frail_exposed' || inf.archetype === 'feral_runner'
            ? 0.87
            : 1.0;
    const scaleY =
      inf.archetype === 'ranch_heavy' || inf.archetype === 'logger_brute'
        ? 1.06
        : inf.archetype === 'riot_officer'
          ? 1.05
          : inf.archetype === 'frail_exposed'
            ? 0.96
            : inf.archetype === 'feral_runner'
              ? 0.98
              : 1.0;
    bodyGroup.scale.set(scaleXZ, scaleY, scaleXZ);

    // Pelvis root at y = 0.74m
    const pelvis = new THREE.Group();
    pelvis.rotation.order = 'YXZ';
    pelvis.position.set(0, 0.74, 0);
    bodyGroup.add(pelvis);

    const pelvisMesh = new THREE.Mesh(this.pelvisGeo, mats.pants);
    pelvisMesh.castShadow = true;
    pelvis.add(pelvisMesh);

    // Torso pivots cleanly from waist
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.08, 0);
    pelvis.add(torsoPivot);

    const torsoMesh = new THREE.Mesh(this.torsoGeo, mats.shirt);
    torsoMesh.position.set(0, 0.24, 0);
    torsoMesh.castShadow = true;
    torsoPivot.add(torsoMesh);

    // Neck -> Head pivot (single draw call via packed 48x32 head atlas!)
    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, 0.5, 0.02);
    torsoPivot.add(neckPivot);

    const headMesh = new THREE.Mesh(this.headGeo, mats.head);
    headMesh.position.set(0, 0.14, 0);
    headMesh.castShadow = true;
    neckPivot.add(headMesh);

    const hitMeshes: THREE.Mesh[] = [pelvisMesh, torsoMesh, headMesh];

    // Vault zombie / mutated ghoul / biome sub-variant gear (deterministic per zombie ID)
    const ghoulSeed = Math.abs(Math.imul(inf.id, 2654435761)) % 100;
    const subVariant = ghoulSeed % 3;
    const isVaultMutant = inf.archetype === 'uranium_ghoul';
    const isRiotOrHaz = inf.archetype === 'riot_officer' || inf.archetype === 'hazmat_bio';
    const wearsSwatVest = isVaultMutant && ghoulSeed >= 38 && ghoulSeed < 82;
    const wearsRareFullHelmet = isVaultMutant && ghoulSeed >= 82;
    const wearsGasMask =
      inf.archetype === 'hazmat_bio' ||
      (isVaultMutant && ghoulSeed % 2 === 0) ||
      (inf.archetype === 'ash_walker' && subVariant === 0);
    const dualCanisterMask = wearsGasMask && (isVaultMutant || subVariant === 2);

    // Darken jumpsuit garments for vault zombies (tactical black coveralls!)
    const blackSuitMat = isVaultMutant
      ? this.getAccMat('vault_black_suit', () => new THREE.MeshStandardMaterial({ color: 0x212428, roughness: 0.86, metalness: 0.06 }))
      : null;
    if (blackSuitMat) {
      torsoMesh.material = blackSuitMat;
      pelvisMesh.material = blackSuitMat;
    }

    // Optional armored helmet & vest attached to articulated neck/torso
    let helmMesh: THREE.Mesh | null = null;
    if (spec.hasHelmet || wearsRareFullHelmet) {
      helmMesh = new THREE.Mesh(this.helmetGeo, wearsRareFullHelmet ? blackSuitMat! : mats.gear);
      helmMesh.position.set(0, spec.hasHelmet === 'hazmat' ? 0.27 : 0.26, 0);
      if (spec.hasHelmet === 'riot' || wearsRareFullHelmet) {
        helmMesh.scale.set(1.06, 1.18, 1.12);
        const visor = new THREE.Mesh(
          this.getAccGeo('riot_visor', () => new THREE.BoxGeometry(0.28, 0.12, 0.03)),
          this.getAccMat('riot_visor', () => new THREE.MeshStandardMaterial({ color: 0x1a2430, roughnessMap: makePixelatedRoughnessMap(16, 0.24, 0.26, 61, 4), roughness: 1.0, metalness: 0.72, transparent: true, opacity: 0.78 })),
        );
        visor.position.set(0, -0.1, 0.16);
        helmMesh.add(visor);
      } else if (spec.hasHelmet === 'hazmat') {
        helmMesh.scale.set(1.04, 1.1, 1.04);
      } else if (inf.archetype === 'miner_industrial' && subVariant !== 2) {
        // Miner headlamp sub-variant (amber or dim white lamp on hardhat)
        const lampColor = subVariant === 0 ? 0xe6c87a : 0xaad4e6;
        const lamp = new THREE.Mesh(
          this.getAccGeo('miner_lamp', () => new THREE.BoxGeometry(0.085, 0.055, 0.045)),
          this.getAccMat(`miner_lamp_${subVariant}`, () => new THREE.MeshStandardMaterial({ color: lampColor, emissive: lampColor, emissiveIntensity: 0.45, roughness: 0.25 })),
        );
        lamp.position.set(0, -0.02, 0.165);
        helmMesh.add(lamp);
      }
      neckPivot.add(helmMesh);
      hitMeshes.push(helmMesh);
    }

    // Biome sub-variant head accents (matching existing SCARRED voxel style)
    if (inf.archetype === 'winter_trapper' && subVariant !== 2) {
      // Fur-trimmed alpine hood collar / goggles sub-variant
      const furKey = subVariant === 0 ? 0 : 1;
      const furMat = this.getAccMat(`winter_fur_${furKey}`, () => new THREE.MeshStandardMaterial({ color: subVariant === 0 ? 0xc2b9a8 : 0x8b7c68, roughness: 0.94 }));
      const furTrim = new THREE.Mesh(this.getAccGeo('winter_fur', () => new THREE.BoxGeometry(0.32, 0.065, 0.29)), furMat);
      furTrim.position.set(0, 0.25, -0.01);
      neckPivot.add(furTrim);
    } else if (inf.archetype === 'ash_walker' && !wearsGasMask) {
      // Ash/salt-flats dust scarf & goggles sub-variant
      const scarfKey = subVariant === 1 ? 1 : 0;
      const scarfMat = this.getAccMat(`ash_scarf_${scarfKey}`, () => new THREE.MeshStandardMaterial({ color: subVariant === 1 ? 0x5c5349 : 0x736c62, roughness: 0.92 }));
      const scarf = new THREE.Mesh(this.getAccGeo('ash_scarf', () => new THREE.BoxGeometry(0.28, 0.075, 0.275)), scarfMat);
      scarf.position.set(0, 0.055, 0.012);
      neckPivot.add(scarf);
    } else if (inf.archetype === 'logger_brute' && subVariant === 1) {
      // Woodsman beanie sub-variant
      const beanie = new THREE.Mesh(
        this.getAccGeo('logger_beanie', () => new THREE.BoxGeometry(0.295, 0.095, 0.295)),
        this.getAccMat('logger_beanie', () => new THREE.MeshStandardMaterial({ color: 0x6e2824, roughness: 0.9 })),
      );
      beanie.position.set(0, 0.26, 0);
      neckPivot.add(beanie);
    }

    // Real Strapped-On 3D Voxel Gas Mask (wrap-around head straps, dual beveled goggles, rubber snout, exhale valve & filter canister(s)!)
    if (wearsGasMask) {
      const gmGroup = new THREE.Group();
      const maskTint = isVaultMutant ? 0x1a1e22 : subVariant === 1 ? 0x2e352d : 0x222628;
      const rubberMat = this.getAccMat(`gm_rubber_${maskTint}`, () => new THREE.MeshStandardMaterial({ color: maskTint, roughness: 0.62, metalness: 0.14 }));
      const strapMat = this.getAccMat('gm_strap', () => new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.78, metalness: 0.06 }));
      const lensMat = this.getAccMat(`gm_lens_${isVaultMutant ? 1 : 0}`, () => new THREE.MeshStandardMaterial({
        color: isVaultMutant ? 0x3b5848 : 0x2d3f46,
        roughness: 0.12,
        metalness: 0.85,
        transparent: true,
        opacity: 0.86,
      }));
      const canisterMat = this.getAccMat(`gm_canister_${subVariant === 0 ? 0 : 1}`, () => new THREE.MeshStandardMaterial({ color: subVariant === 0 ? 0x4b5646 : 0x3c4348, roughness: 0.48, metalness: 0.48 }));
      const brassRingMat = this.getAccMat('gm_brass', () => new THREE.MeshStandardMaterial({ color: 0x8d7244, roughness: 0.36, metalness: 0.75 }));

      // Full face shell flush against front of head
      const facePlate = new THREE.Mesh(this.getAccGeo('gm_face', () => new THREE.BoxGeometry(0.275, 0.215, 0.055)), rubberMat);
      facePlate.position.set(0, 0.12, 0.128);
      gmGroup.add(facePlate);

      // Wrap-around head harness straps (side + rear band + crown strap) so mask never looks floating
      const sideStrapGeo = this.getAccGeo('gm_side_strap', () => new THREE.BoxGeometry(0.024, 0.044, 0.28));
      const sideStrapL = new THREE.Mesh(sideStrapGeo, strapMat);
      sideStrapL.position.set(-0.136, 0.15, 0.0);
      const sideStrapR = sideStrapL.clone();
      sideStrapR.position.x = 0.136;
      const backStrap = new THREE.Mesh(this.getAccGeo('gm_back_strap', () => new THREE.BoxGeometry(0.29, 0.052, 0.026)), strapMat);
      backStrap.position.set(0, 0.15, -0.136);
      const crownStrap = new THREE.Mesh(this.getAccGeo('gm_crown_strap', () => new THREE.BoxGeometry(0.044, 0.024, 0.27)), strapMat);
      crownStrap.position.set(0, 0.272, 0.0);
      gmGroup.add(sideStrapL, sideStrapR, backStrap, crownStrap);

      // Dual raised goggle frames + tinted lenses
      const bezelGeo = this.getAccGeo('gm_bezel', () => new THREE.BoxGeometry(0.098, 0.082, 0.032));
      const lensGeo = this.getAccGeo('gm_lens', () => new THREE.BoxGeometry(0.076, 0.06, 0.02));
      for (const side of [-1, 1]) {
        const bezel = new THREE.Mesh(bezelGeo, strapMat);
        bezel.position.set(side * 0.064, 0.16, 0.158);
        const lens = new THREE.Mesh(lensGeo, lensMat);
        lens.position.set(side * 0.064, 0.16, 0.172);
        gmGroup.add(bezel, lens);
      }

      // Respirator snout + front exhale valve disc
      const snout = new THREE.Mesh(this.getAccGeo('gm_snout', () => new THREE.BoxGeometry(0.108, 0.098, 0.085)), rubberMat);
      snout.position.set(0, 0.068, 0.178);
      const valve = new THREE.Mesh(this.getAccGeo('gm_valve', () => new THREE.CylinderGeometry(0.024, 0.026, 0.024, 8)), brassRingMat);
      valve.rotation.x = Math.PI * 0.5;
      valve.position.set(0, 0.068, 0.224);
      gmGroup.add(snout, valve);

      // Offset cheek filter canister(s) with brass collar rings
      const canSides = dualCanisterMask ? [-1, 1] : [1];
      const filterCanGeo = this.getAccGeo('gm_filter_can', () => new THREE.CylinderGeometry(0.045, 0.043, 0.075, 10));
      const collarGeo = this.getAccGeo('gm_collar', () => new THREE.CylinderGeometry(0.047, 0.047, 0.016, 10));
      for (const s of canSides) {
        const filterCan = new THREE.Mesh(filterCanGeo, canisterMat);
        filterCan.rotation.z = -s * 0.35;
        filterCan.rotation.x = Math.PI * 0.5;
        filterCan.position.set(s * 0.086, 0.056, 0.212);
        const collar = new THREE.Mesh(collarGeo, brassRingMat);
        collar.rotation.z = -s * 0.35;
        collar.rotation.x = Math.PI * 0.5;
        collar.position.set(s * 0.08, 0.058, 0.19);
        gmGroup.add(filterCan, collar);
      }
      neckPivot.add(gmGroup);
    }

    let vestMesh: THREE.Mesh | null = null;
    if (spec.hasVest || wearsSwatVest || wearsRareFullHelmet) {
      const swatMat =
        wearsSwatVest || wearsRareFullHelmet
          ? this.getAccMat('swat_vest', () => new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.58, metalness: 0.22 }))
          : mats.gear;
      vestMesh = new THREE.Mesh(this.vestGeo, swatMat);
      vestMesh.position.set(0, 0.25, 0);
      if (spec.hasVest === 'parka') vestMesh.scale.set(1.12, 1.24, 1.18);
      else if (spec.hasVest === 'hazmat') {
        vestMesh.scale.set(0.58, 0.85, 0.56);
        vestMesh.position.set(0, 0.28, -0.18);
      } else if (wearsSwatVest || wearsRareFullHelmet || isRiotOrHaz) {
        // Chest armor plate carrier pouches
        const pouchMat = this.getAccMat('chest_pouch', () => new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.72, metalness: 0.12 }));
        const pouchGeo = this.getAccGeo('chest_pouch', () => new THREE.BoxGeometry(0.085, 0.11, 0.055));
        for (const px of [-0.11, 0, 0.11]) {
          const p = new THREE.Mesh(pouchGeo, pouchMat);
          p.position.set(px, -0.05, 0.155);
          vestMesh.add(p);
        }
      }
      torsoPivot.add(vestMesh);
      hitMeshes.push(vestMesh);
    }

    // Left Arm: Shoulder -> UpperArm -> Elbow -> Forearm
    const leftShoulder = new THREE.Group();
    leftShoulder.position.set(-0.27, 0.44, 0);
    torsoPivot.add(leftShoulder);
    const lUpper = new THREE.Mesh(this.upperArmGeo, mats.shirt);
    lUpper.position.set(0, -0.14, 0);
    lUpper.castShadow = true;
    leftShoulder.add(lUpper);

    const leftElbow = new THREE.Group();
    leftElbow.position.set(0, -0.28, 0);
    leftShoulder.add(leftElbow);
    const lFore = new THREE.Mesh(this.forearmGeo, mats.skin);
    lFore.position.set(0, -0.13, 0);
    lFore.castShadow = true;
    leftElbow.add(lFore);
    hitMeshes.push(lUpper, lFore);

    // Right Arm: Shoulder -> UpperArm -> Elbow -> Forearm
    const rightShoulder = new THREE.Group();
    rightShoulder.position.set(0.27, 0.44, 0);
    torsoPivot.add(rightShoulder);
    const rUpper = new THREE.Mesh(this.upperArmGeo, mats.shirt);
    rUpper.position.set(0, -0.14, 0);
    rUpper.castShadow = true;
    rightShoulder.add(rUpper);

    const rightElbow = new THREE.Group();
    rightElbow.position.set(0, -0.28, 0);
    rightShoulder.add(rightElbow);
    const rFore = new THREE.Mesh(this.forearmGeo, mats.skin);
    rFore.position.set(0, -0.13, 0);
    rFore.castShadow = true;
    rightElbow.add(rFore);
    hitMeshes.push(rUpper, rFore);

    // Left Leg: Hip -> Thigh -> Knee -> Shin
    const leftHip = new THREE.Group();
    leftHip.position.set(-0.11, -0.04, 0);
    pelvis.add(leftHip);
    const lThigh = new THREE.Mesh(this.thighGeo, mats.pants);
    lThigh.position.set(0, -0.17, 0);
    lThigh.castShadow = true;
    leftHip.add(lThigh);

    const leftKnee = new THREE.Group();
    leftKnee.position.set(0, -0.34, 0);
    leftHip.add(leftKnee);
    const lShin = new THREE.Mesh(this.shinGeo, mats.pants);
    lShin.position.set(0, -0.18, 0);
    lShin.castShadow = true;
    leftKnee.add(lShin);
    hitMeshes.push(lThigh, lShin);

    // Right Leg: Hip -> Thigh -> Knee -> Shin
    const rightHip = new THREE.Group();
    rightHip.position.set(0.11, -0.04, 0);
    pelvis.add(rightHip);
    const rThigh = new THREE.Mesh(this.thighGeo, mats.pants);
    rThigh.position.set(0, -0.17, 0);
    rThigh.castShadow = true;
    rightHip.add(rThigh);

    const rightKnee = new THREE.Group();
    rightKnee.position.set(0, -0.34, 0);
    rightHip.add(rightKnee);
    const rShin = new THREE.Mesh(this.shinGeo, mats.pants);
    rShin.position.set(0, -0.18, 0);
    rShin.castShadow = true;
    rightKnee.add(rShin);
    hitMeshes.push(rThigh, rShin);

    const neckStump = this.createStumpCap(true, 'up');
    neckStump.position.set(0, 0.49, 0.02);
    neckStump.userData.ignoreRaycast = true;
    torsoPivot.add(neckStump);

    const lArmStump = this.createStumpCap(false, 'left');
    lArmStump.position.set(-0.215, 0.42, 0);
    lArmStump.userData.ignoreRaycast = true;
    torsoPivot.add(lArmStump);

    const rArmStump = this.createStumpCap(false, 'right');
    rArmStump.position.set(0.215, 0.42, 0);
    rArmStump.userData.ignoreRaycast = true;
    torsoPivot.add(rArmStump);

    const lLegStump = this.createStumpCap(false, 'down');
    lLegStump.position.set(-0.11, -0.075, 0);
    lLegStump.userData.ignoreRaycast = true;
    pelvis.add(lLegStump);

    const rLegStump = this.createStumpCap(false, 'down');
    rLegStump.position.set(0.11, -0.075, 0);
    rLegStump.userData.ignoreRaycast = true;
    pelvis.add(rLegStump);

    const shadowDisc = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadowDisc.position.set(0, 0.016, 0);
    root.add(shadowDisc);

    this.parentGroup.add(root);

    return {
      root,
      bodyGroup,
      pelvis,
      torsoPivot,
      neckPivot,
      leftShoulder,
      leftElbow,
      rightShoulder,
      rightElbow,
      leftHip,
      leftKnee,
      rightHip,
      rightKnee,
      hitMeshes,
      headMesh,
      torsoMesh,
      lUpper,
      rUpper,
      lThigh,
      rThigh,
      neckStump,
      lArmStump,
      rArmStump,
      lLegStump,
      rLegStump,
      woundDecals: [],
      pelvisMesh,
      lFore,
      rFore,
      lShin,
      rShin,
      helmMesh,
      vestMesh,
      matKey,
      shadowDisc,
      limpSide: (inf.id & 1) === 0 ? 1 : -1,
      lastEmissiveState: 0,
      faceVariant,
      attackVariant: Math.abs(inf.id) % 4,
      attackTimer: 0,
      prevAttacking: false,
      lastSyncTime: 0,
    };
  }

  /**
   * Projects and sticks a crisp bullet-entry wound decal directly onto the zombie's
   * articulated limb/torso/head mesh so it moves, stumbles, swims, and ragdolls with it.
   */
  addWoundDecal(
    infectedId: number,
    zone: 'head' | 'torso' | 'limbs' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg',
    worldX: number,
    worldY: number,
    worldZ: number,
    outNormalX: number,
    outNormalY: number,
    outNormalZ: number,
    size = 0.14,
  ): void {
    const node = this.nodes.get(infectedId);
    if (!node) return;
    node.root.updateMatrixWorld(true);

    let target: THREE.Mesh;
    if (zone === 'head') {
      target = node.headMesh;
    } else if (zone === 'leftArm') {
      target = node.lUpper;
    } else if (zone === 'rightArm') {
      target = node.rUpper;
    } else if (zone === 'leftLeg') {
      target = node.lThigh;
    } else if (zone === 'rightLeg') {
      target = node.rThigh;
    } else if (zone === 'limbs') {
      const candidates = [node.lUpper, node.rUpper, node.lThigh, node.rThigh];
      let best = candidates[0];
      let bestDistSq = Infinity;
      for (const cand of candidates) {
        if (!cand.parent?.visible) continue;
        cand.getWorldPosition(this._tmpWorldPos);
        const dSq =
          (this._tmpWorldPos.x - worldX) ** 2 +
          (this._tmpWorldPos.y - worldY) ** 2 +
          (this._tmpWorldPos.z - worldZ) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = cand;
        }
      }
      target = best;
    } else {
      target = node.torsoMesh;
    }

    if (!target.geometry.boundingBox) target.geometry.computeBoundingBox();
    const bb = target.geometry.boundingBox ?? this._tmpBox;
    bb.getSize(this._tmpSize);
    const hx = this._tmpSize.x * 0.5;
    const hy = this._tmpSize.y * 0.5;
    const hz = this._tmpSize.z * 0.5;

    // Transform world impact point & outward direction into target mesh local space
    this._tmpLocalPos.set(worldX, worldY, worldZ);
    target.worldToLocal(this._tmpLocalPos);

    target.getWorldQuaternion(this._tmpQuat);
    this._tmpQuat.invert();
    this._tmpLocalDir.set(outNormalX, outNormalY, outNormalZ).normalize().applyQuaternion(this._tmpQuat);

    // Pick dominant box face from outgoing normal so the wound faces the shooter cleanly
    const ax = Math.abs(this._tmpLocalDir.x);
    const ay = Math.abs(this._tmpLocalDir.y);
    const az = Math.abs(this._tmpLocalDir.z);

    let lx = Math.max(-hx * 0.72, Math.min(hx * 0.72, this._tmpLocalPos.x));
    let ly = Math.max(-hy * 0.72, Math.min(hy * 0.72, this._tmpLocalPos.y));
    let lz = Math.max(-hz * 0.72, Math.min(hz * 0.72, this._tmpLocalPos.z));
    let nx = 0;
    let ny = 0;
    let nz = 1;
    const eps = 0.008;

    if (ax >= ay && ax >= az) {
      nx = this._tmpLocalDir.x >= 0 ? 1 : -1;
      ny = 0;
      nz = 0;
      lx = nx * (hx + eps);
    } else if (ay >= ax && ay >= az) {
      nx = 0;
      ny = this._tmpLocalDir.y >= 0 ? 1 : -1;
      nz = 0;
      ly = ny * (hy + eps);
    } else {
      nx = 0;
      ny = 0;
      nz = this._tmpLocalDir.z >= 0 ? 1 : -1;
      lz = nz * (hz + eps);
    }

    let decal: THREE.Mesh;
    if (node.woundDecals.length >= MAX_WOUND_DECALS_PER_ZOMBIE) {
      decal = node.woundDecals.shift()!;
      decal.parent?.remove(decal);
    } else {
      decal = new THREE.Mesh(this.woundGeo, this.woundMat);
      decal.castShadow = false;
      decal.receiveShadow = false;
    }

    const clampedSize = Math.min(size, Math.min(this._tmpSize.x, this._tmpSize.y) * 0.92, 0.16);
    decal.scale.set(clampedSize, clampedSize, 1);
    decal.position.set(lx, ly, lz);
    this._tmpLookTarget.set(lx + nx, ly + ny, lz + nz);
    decal.lookAt(this._tmpLookTarget);
    target.add(decal);
    node.woundDecals.push(decal);
  }

  private lastFrameMs = 0;

  sync(
    infectedList: InfectedEntity[],
    _sunDir?: THREE.Vector3,
    playerX?: number,
    playerZ?: number,
    sampleGroundY?: (wx: number, wz: number, refY?: number) => number,
    isSolid?: SolidVoxelFn,
  ): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = this.lastFrameMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) * 0.001)) : 0.016;
    this.lastFrameMs = nowMs;
    this.activeIds.clear();
    const hasPlayer = typeof playerX === 'number' && typeof playerZ === 'number';
    const cullDistSq = 92 * 92;

    for (const inf of infectedList) {
      this.activeIds.add(inf.id);
      let node = this.nodes.get(inf.id);
      if (!node) {
        node = this.buildNode(inf);
        this.nodes.set(inf.id, node);
      }

      node.root.position.set(inf.x, inf.y, inf.z);
      node.root.rotation.y = inf.yaw;

      if (hasPlayer) {
        const dx = inf.x - playerX;
        const dz = inf.z - playerZ;
        if (dx * dx + dz * dz > cullDistSq) {
          node.root.visible = false;
          if (!inf.alive && node.ragdoll && !node.ragdoll.settled) {
            const rg = node.ragdoll;
            const slope = sampleBodySlope(
              rg.originX, rg.originY, rg.originZ, rg.entityYaw,
              rg.x, rg.z, 0, Math.sin(rg.rx) >= 0 ? 1 : -1,
              0.68, 0.28, sampleGroundY,
            );
            stepHumanoidRagdoll(rg, dt, slope.floorDeltaY, slope.slopePitch, slope.slopeRoll, sampleGroundY, isSolid, inf.severedLimbs);
            if (rg.settled) {
              node.root.position.set(rg.originX, rg.originY, rg.originZ);
              node.root.rotation.y = rg.entityYaw;
              applyHumanoidVerletToRig(rg, node.root, {
                bodyGroup: node.bodyGroup,
                pelvis: node.pelvis,
                torsoPivot: node.torsoPivot,
                headPivot: node.neckPivot,
                leftArm: node.leftShoulder,
                leftElbow: node.leftElbow,
                rightArm: node.rightShoulder,
                rightElbow: node.rightElbow,
                leftLeg: node.leftHip,
                leftKnee: node.leftKnee,
                rightLeg: node.rightHip,
                rightKnee: node.rightKnee,
              }, 0.74);
            }
          }
          continue;
        }
      }
      node.root.visible = true;

      const windup = inf.alive && inf.state === 'windup';
      const emissiveState = inf.archetype === 'uranium_ghoul' && inf.alive ? 3 : 0;
      if (emissiveState !== node.lastEmissiveState) {
        node.lastEmissiveState = emissiveState;
        const mSet = this.getMaterialSet(inf.archetype, inf.outfitId, emissiveState, node.faceVariant);
        node.pelvisMesh.material = mSet.pants;
        node.torsoMesh.material = mSet.shirt;
        node.headMesh.material = mSet.head;
        node.lUpper.material = mSet.shirt;
        node.rUpper.material = mSet.shirt;
        node.lFore.material = mSet.skin;
        node.rFore.material = mSet.skin;
        node.lThigh.material = mSet.pants;
        node.rThigh.material = mSet.pants;
        node.lShin.material = mSet.pants;
        node.rShin.material = mSet.pants;
        if (node.helmMesh) node.helmMesh.material = mSet.gear;
        if (node.vestMesh) node.vestMesh.material = mSet.gear;
      }

      // Reflect popped-off gore limbs immediately on the articulated rig & reveal bloody stumps
      const sev = inf.severedLimbs;
      node.neckPivot.visible = !sev?.head;
      node.neckStump.visible = !!sev?.head;
      node.leftShoulder.visible = !sev?.leftArm;
      node.lArmStump.visible = !!sev?.leftArm;
      node.rightShoulder.visible = !sev?.rightArm;
      node.rArmStump.visible = !!sev?.rightArm;
      node.leftHip.visible = !sev?.leftLeg;
      node.lLegStump.visible = !!sev?.leftLeg;
      node.rightHip.visible = !sev?.rightLeg;
      node.rLegStump.visible = !!sev?.rightLeg;

      if (!inf.alive) {
        const isCrawler = inf.archetype === 'crawler' || Boolean(inf.isCrawler) || Boolean(sev?.leftLeg || sev?.rightLeg);
        const rigBones = {
          bodyGroup: node.bodyGroup,
          pelvis: node.pelvis,
          torsoPivot: node.torsoPivot,
          headPivot: node.neckPivot,
          leftArm: node.leftShoulder,
          leftElbow: node.leftElbow,
          rightArm: node.rightShoulder,
          rightElbow: node.rightElbow,
          leftLeg: node.leftHip,
          leftKnee: node.leftKnee,
          rightLeg: node.rightHip,
          rightKnee: node.rightKnee,
        };
        let rg = node.ragdoll;
        if (!rg) {
          const alreadyLongDead = inf.koTimer > 2.2;
          const dZone = inf.deathZone === 'head' ? 'head' : inf.deathZone === 'limb' ? 'limb' : 'torso';
          const mass = inf.maxHp >= 160 ? 1.55 : isCrawler ? 0.85 : 1.0;
          rg = createHumanoidRagdoll(
            inf.id,
            inf.yaw,
            inf.deathImpulseX ?? 0,
            inf.deathImpulseZ ?? 0,
            dZone,
            alreadyLongDead,
            isCrawler,
            mass,
            inf.x,
            inf.y,
            inf.z,
            HUMANOID_DIMS_INFECTED,
            sev,
            sampleGroundY,
          );
          node.ragdoll = rg;

          if (alreadyLongDead) {
            applyHumanoidVerletToRig(rg, node.root, rigBones, 0.74);
            const sx = rg.pelvisWorldX - inf.x;
            const sz = rg.pelvisWorldZ - inf.z;
            const cosY = Math.cos(inf.yaw);
            const sinY = Math.sin(inf.yaw);
            snapShadowPlaneToGround(
              node.shadowDisc,
              inf.x, inf.y, inf.z, inf.yaw,
              sx * cosY - sz * sinY, sx * sinY + sz * cosY,
              1.20, 1.88, -rg.rz,
              sampleGroundY,
            );
          }
        }

        node.root.position.set(rg.originX, rg.originY, rg.originZ);
        node.root.rotation.y = rg.entityYaw;

        const slope = sampleBodySlope(
          rg.originX, rg.originY, rg.originZ, rg.entityYaw,
          rg.x, rg.z, 0, Math.sin(rg.rx) >= 0 ? 1 : -1,
          0.68, 0.28, sampleGroundY,
        );

        if (rg.settled) {
          if (sampleGroundY && rg.settledFloorY !== undefined) {
            const gUnder = sampleGroundY(rg.pelvisWorldX, rg.pelvisWorldZ, rg.pelvisWorldY);
            if (Number.isFinite(gUnder) && Math.abs(gUnder - rg.settledFloorY) > 0.18) {
              rg.settled = false;
              rg.settleTime = 0;
            }
          }
          if (rg.settled) continue;
        }

        stepHumanoidRagdoll(rg, dt, slope.floorDeltaY, slope.slopePitch, slope.slopeRoll, sampleGroundY, isSolid, sev);
        applyHumanoidVerletToRig(rg, node.root, rigBones, 0.74);
        const sx = rg.pelvisWorldX - rg.originX;
        const sz = rg.pelvisWorldZ - rg.originZ;
        const cosY = Math.cos(rg.entityYaw);
        const sinY = Math.sin(rg.entityYaw);
        snapShadowPlaneToGround(
          node.shadowDisc,
          rg.originX, rg.originY, rg.originZ, rg.entityYaw,
          sx * cosY - sz * sinY, sx * sinY + sz * cosY,
          1.20, 1.88, -rg.rz,
          sampleGroundY,
        );
        continue;
      }

      // Reset ragdoll if entity slot was ever reused alive
      if (node.ragdoll) {
        node.ragdoll = undefined;
        resetHumanoidLimbTransforms({
          bodyGroup: node.bodyGroup,
          pelvis: node.pelvis,
          torsoPivot: node.torsoPivot,
          headPivot: node.neckPivot,
          leftArm: node.leftShoulder,
          leftElbow: node.leftElbow,
          rightArm: node.rightShoulder,
          rightElbow: node.rightElbow,
          leftLeg: node.leftHip,
          leftKnee: node.leftKnee,
          rightLeg: node.rightHip,
          rightKnee: node.rightKnee,
        });
      }

      // Soft feathered contact shadow grounded strictly upright beneath feet
      const isCrawler = inf.archetype === 'crawler' || Boolean(inf.isCrawler) || Boolean(sev?.leftLeg || sev?.rightLeg);
      snapShadowPlaneToGround(
        node.shadowDisc,
        inf.x, inf.y, inf.z, inf.yaw,
        0, isCrawler ? -0.08 : 0,
        isCrawler ? 1.08 : 0.90, isCrawler ? 1.48 : 0.90, 0,
        sampleGroundY,
      );

      node.bodyGroup.rotation.x = 0;
      node.bodyGroup.rotation.z = 0;
      node.bodyGroup.position.set(0, 0, 0);

      const p = inf.stridePhase;
      const s = Math.sin(p);
      const c = Math.cos(p);

      const isAttackingNow = windup || (isCrawler && inf.crawlerAnimState === 'crawl_attack_ankle');
      if (isAttackingNow && !node.prevAttacking) {
        node.attackVariant = (node.attackVariant + 1 + (Math.floor(inf.id * 7 + p * 3) & 1)) % (isCrawler ? 3 : 4);
        node.attackTimer = 0;
      }
      if (isAttackingNow) {
        node.attackTimer += dt;
      } else {
        node.attackTimer = 0;
      }
      node.prevAttacking = isAttackingNow;

      if (isCrawler) {
        // Stepped 8 fps crawler animations with 3 dramatic ankle-attack variations
        const horizSpeedC = Math.sqrt(inf.vx * inf.vx + inf.vz * inf.vz);
        const stepTick = Math.floor(p * 1.28);
        const sStep = Math.sin(stepTick * 1.57);
        const clampedSlope = Math.max(-0.32, Math.min(0.32, inf.groundPitch || 0));
        const inHit = (inf.crawlerHitTimer ?? 0) > 0;
        const inAnkleAttack = inf.state === 'windup' || inf.crawlerAnimState === 'crawl_attack_ankle';
        const isMoving = horizSpeedC > 0.14;

        node.bodyGroup.rotation.x = Math.PI / 2 - 0.10 + clampedSlope;
        node.bodyGroup.position.set(0, 0.28, -0.58);
        node.pelvis.position.y = 0.72;

        if (inHit) {
          const hf = Math.floor(((inf.crawlerHitTimer ?? 0) * 8)) % 2;
          node.pelvis.rotation.set(0, 0, hf === 0 ? 0.18 : -0.14);
          node.torsoPivot.rotation.set(-0.36, hf === 0 ? 0.12 : -0.12, 0);
          node.leftShoulder.rotation.set(-1.95, 0, 0);
          node.rightShoulder.rotation.set(-1.85, 0, 0);
          node.leftElbow.rotation.x = -0.62;
          node.rightElbow.rotation.x = -0.58;
          node.neckPivot.rotation.set(-1.12, hf === 0 ? -0.22 : 0.22, 0);
          inf.crawlerAnimState = 'crawl_hit';
        } else if (inAnkleAttack) {
          const cVar = node.attackVariant % 3;
          const phase = Math.min(1, (node.attackTimer % 0.62) / 0.62);
          const coil = phase < 0.36 ? Math.sin((phase / 0.36) * Math.PI * 0.5) : Math.max(0, 1 - (phase - 0.36) / 0.2);
          const strike = phase >= 0.32 && phase <= 0.76 ? Math.sin(((phase - 0.32) / 0.44) * Math.PI) : 0;
          if (cVar === 0) {
            // Double-claw overhead ankle rake lunge
            node.bodyGroup.position.z = -0.58 + coil * 0.10 - strike * 0.26;
            node.bodyGroup.position.y = 0.28 + coil * 0.08 - strike * 0.02;
            node.pelvis.rotation.set(0, 0, 0);
            node.torsoPivot.rotation.set(-0.46 * coil + 0.18 * strike, 0, 0);
            node.leftShoulder.rotation.set(-2.95 * coil - 1.18 * strike - 1.2 * (1 - coil - strike), 0, -0.35 * coil + 0.22 * strike);
            node.rightShoulder.rotation.set(-2.95 * coil - 1.18 * strike - 1.2 * (1 - coil - strike), 0, 0.35 * coil - 0.22 * strike);
            node.leftElbow.rotation.x = -0.82 * coil - 0.12 * strike;
            node.rightElbow.rotation.x = -0.82 * coil - 0.12 * strike;
            node.neckPivot.rotation.set(-1.18 * coil - 0.58 * strike, 0, 0);
          } else if (cVar === 1) {
            // One-hand braced wide sweeping ankle claw swipe
            node.bodyGroup.position.z = -0.58 + coil * 0.06 - strike * 0.22;
            node.pelvis.rotation.set(0, -0.22 * coil + 0.32 * strike, 0.12 * strike);
            node.torsoPivot.rotation.set(-0.26 - 0.12 * strike, -0.36 * coil + 0.52 * strike, -0.08 * coil + 0.12 * strike);
            node.leftShoulder.rotation.set(-2.15, 0, -0.18);
            node.leftElbow.rotation.x = -0.52;
            node.rightShoulder.rotation.set(-2.55 * coil - 1.25 * strike - 0.5, -0.65 * coil + 0.72 * strike, 0.65 * coil - 0.25 * strike);
            node.rightElbow.rotation.x = -0.78 * coil - 0.18 * strike;
            node.neckPivot.rotation.set(-0.88 - 0.15 * strike, -0.28 * coil + 0.38 * strike, 0.14 * strike);
          } else {
            // Snap-bite ankle lunge (head darts forward, both arms pull prey in)
            node.bodyGroup.position.z = -0.58 + coil * 0.12 - strike * 0.32;
            node.pelvis.rotation.set(0, 0, Math.sin(phase * 18) * 0.08 * strike);
            node.torsoPivot.rotation.set(-0.42 * coil + 0.14 * strike, 0, 0);
            node.leftShoulder.rotation.set(-2.55 + strike * 1.15, 0, -0.52 * coil + 0.26 * strike);
            node.rightShoulder.rotation.set(-2.55 + strike * 1.15, 0, 0.52 * coil - 0.26 * strike);
            node.leftElbow.rotation.x = -0.45 - 0.65 * strike;
            node.rightElbow.rotation.x = -0.45 - 0.65 * strike;
            node.neckPivot.rotation.set(-1.35 * coil - 0.42 * strike, Math.sin(phase * 22) * 0.16 * strike, 0);
          }
        } else if (isMoving) {
          node.pelvis.rotation.set(0, 0, sStep * 0.14);
          node.torsoPivot.rotation.set(-0.22, 0, -sStep * 0.09);
          node.leftShoulder.rotation.set(-2.35 + sStep * 0.48, 0, 0);
          node.rightShoulder.rotation.set(-2.35 - sStep * 0.48, 0, 0);
          node.leftElbow.rotation.x = sStep > 0 ? -0.60 : -0.28;
          node.rightElbow.rotation.x = sStep < 0 ? -0.60 : -0.28;
          node.neckPivot.rotation.set(-0.92, sStep * 0.16, 0);
          inf.crawlerAnimState = 'crawl_move';
        } else {
          const idleF = Math.floor(p * 2) % 2;
          node.pelvis.rotation.set(0, 0, idleF === 0 ? 0.02 : -0.02);
          node.torsoPivot.rotation.set(idleF === 0 ? -0.20 : -0.24, 0, 0);
          node.leftShoulder.rotation.set(-2.28, 0, 0);
          node.rightShoulder.rotation.set(-2.28, 0, 0);
          node.leftElbow.rotation.x = -0.34;
          node.rightElbow.rotation.x = -0.34;
          node.neckPivot.rotation.set(-0.90, idleF === 0 ? -0.06 : 0.06, 0);
          inf.crawlerAnimState = 'crawl_idle';
        }
        node.leftHip.rotation.x = 0.06 + (isMoving ? sStep * 0.08 : 0);
        node.rightHip.rotation.x = 0.06 - (isMoving ? sStep * 0.08 : 0);
        node.leftKnee.rotation.x = 0.18;
        node.rightKnee.rotation.x = 0.22;
        continue;
      }

      if (inf.isSwimming) {
        const infSpeed = Math.hypot(inf.vx, inf.vz);
        const sw = computeSwimmingPose(
          {
            vx: inf.vx,
            vy: inf.vy ?? 0,
            vz: inf.vz,
            meshYaw: inf.yaw,
            timeSec: p / 3.6,
            moving: infSpeed > 0.25,
            phaseOffset: inf.id * 0.89,
          },
          this.swimPoseScratch,
        );
        node.shadowDisc.visible = false;
        node.bodyGroup.rotation.set(sw.bodyPitch, sw.bodyYawOffset, sw.bodyRoll);
        node.bodyGroup.position.set(0, -0.06 + sw.bodyY, 0);
        node.pelvis.position.set(0, 0.78, 0);
        node.pelvis.rotation.set(0, 0, 0);
        node.torsoPivot.rotation.set(0.08, 0, 0);
        node.neckPivot.rotation.set(sw.headPitch, sw.headYawOffset, 0);
        node.leftShoulder.rotation.set(sw.lArmX, sw.lArmY, sw.lArmZ);
        node.rightShoulder.rotation.set(sw.rArmX, sw.rArmY, sw.rArmZ);
        node.leftElbow.rotation.x = sw.lElbowX;
        node.rightElbow.rotation.x = sw.rElbowX;
        node.leftHip.rotation.set(sw.lLegX, sw.lLegY, sw.lLegZ);
        node.rightHip.rotation.set(sw.rLegX, sw.rLegY, sw.rLegZ);
        node.leftKnee.rotation.x = sw.lKneeX;
        node.rightKnee.rotation.x = sw.rKneeX;
        continue;
      }

      const horizVel = Math.sqrt(inf.vx * inf.vx + inf.vz * inf.vz);
      if (inf.state === 'eat') {
        const chew = Math.sin(p * 1.6);
        node.pelvis.position.y = 0.56;
        node.pelvis.rotation.set(0, 0, 0);
        node.torsoPivot.rotation.set(0.86 + chew * 0.08, 0, 0);
        node.neckPivot.rotation.set(0.38 + chew * 0.22, Math.sin(p * 0.9) * 0.12, 0);
        node.leftHip.rotation.x = -0.62;
        node.rightHip.rotation.x = -0.58;
        node.leftKnee.rotation.x = 0.98;
        node.rightKnee.rotation.x = 0.94;
        node.leftShoulder.rotation.set(-0.96 + chew * 0.16, 0, 0);
        node.rightShoulder.rotation.set(-0.92 - chew * 0.16, 0, 0);
        node.leftElbow.rotation.x = -0.78;
        node.rightElbow.rotation.x = -0.80;
        continue;
      }

      if (inf.bangingDoor) {
        // Distinct alternating two-handed door-banging & clawing animation (never opens door)
        const bangT = p * 2.1 + node.attackVariant * 1.1;
        const altL = Math.max(0, Math.sin(bangT));
        const altR = Math.max(0, Math.sin(bangT + Math.PI * 0.92));
        const slamPulse = (altL + altR) * 0.5;
        node.bodyGroup.position.z = -0.06 - slamPulse * 0.14;
        node.pelvis.position.y = 0.72 - slamPulse * 0.03;
        node.pelvis.rotation.set(0, (altR - altL) * 0.14, node.limpSide * 0.04);
        node.torsoPivot.rotation.set(0.32 + slamPulse * 0.24, (altR - altL) * 0.20, (altL - altR) * 0.06);
        node.neckPivot.rotation.set(-0.22 + slamPulse * 0.16, Math.sin(bangT * 0.65) * 0.18, node.limpSide * 0.12);
        node.leftShoulder.rotation.set(-1.35 - altL * 0.72, -0.08 * altL, -0.14 + altL * 0.08);
        node.rightShoulder.rotation.set(-1.35 - altR * 0.72, 0.08 * altR, 0.14 - altR * 0.08);
        node.leftElbow.rotation.x = -0.92 + altL * 0.58;
        node.rightElbow.rotation.x = -0.92 + altR * 0.58;
        node.leftHip.rotation.x = 0.24;
        node.rightHip.rotation.x = -0.18;
        node.leftKnee.rotation.x = 0.34;
        node.rightKnee.rotation.x = 0.22;
        continue;
      }

      const isChasing = inf.state === 'chase';
      const amp = Math.min(1.0, horizVel / 1.8);
      const idleWeight = 1 - amp;
      const zIdleT = p * 0.45 + inf.id * 1.91;
      const zBreath = Math.sin(zIdleT * 2.1) * idleWeight;
      const zSway = Math.sin(zIdleT * 0.92) * idleWeight;
      const zTwitch = Math.pow(Math.max(0, Math.sin(zIdleT * 3.1 + Math.sin(zIdleT * 1.3))), 6) * idleWeight;

      const isMovingZ = amp > 0.05;
      node.pelvis.position.y = 0.74 + (isMovingZ ? -(isChasing ? 0.022 : 0.006) + Math.abs(s) * 0.018 * amp : Math.max(0, zBreath) * 0.005);
      node.pelvis.rotation.set(0, c * 0.09 * amp + zSway * 0.04, s * 0.072 * amp + (isMovingZ ? node.limpSide * 0.045 : 0) + zSway * 0.02);

      node.torsoPivot.rotation.set(
        (windup ? 0.44 : isChasing ? 0.30 : 0.16) + Math.sin(p * 0.5) * 0.03 + zBreath * 0.05,
        zSway * 0.06,
        -s * 0.058 * amp + node.limpSide * 0.06 + zSway * 0.035,
      );
      node.neckPivot.rotation.set(
        (isChasing ? -0.20 : 0.10 + Math.sin(p * 0.35) * 0.06) + zBreath * 0.06 + zTwitch * 0.12,
        Math.sin(zIdleT * 0.7) * 0.24 * idleWeight + zTwitch * node.limpSide * 0.16,
        node.limpSide * 0.16 + Math.cos(p * 0.45) * 0.07 + zTwitch * 0.14,
      );

      // Strictly planted idle feet with ZERO slide or knee drift when stationary!
      const lStride = isMovingZ ? s * 0.58 * amp : 0;
      const rStride = isMovingZ ? -s * 0.50 * amp : 0;
      node.leftHip.rotation.x = lStride;
      node.rightHip.rotation.x = rStride;
      node.leftKnee.rotation.x = isMovingZ ? Math.max(0.06, -c * 0.62 * amp + 0.14) : 0;
      node.rightKnee.rotation.x = isMovingZ ? Math.max(0.06, c * 0.58 * amp + 0.12) : 0;

      // 4 distinct visceral zombie attack variations!
      if (windup) {
        const zVar = node.attackVariant % 4;
        const phase = Math.min(1, (node.attackTimer % 0.68) / 0.68);
        const coil = phase < 0.42 ? Math.sin((phase / 0.42) * Math.PI * 0.5) : Math.max(0, 1 - (phase - 0.42) / 0.18);
        const strike = phase >= 0.36 && phase <= 0.80 ? Math.sin(((phase - 0.36) / 0.44) * Math.PI) : 0;

        if (zVar === 0) {
          // 0: Brutal Overhead Two-Handed Slam
          node.bodyGroup.position.z = coil * 0.08 - strike * 0.18;
          node.pelvis.position.y = 0.74 + coil * 0.03 - strike * 0.08;
          node.torsoPivot.rotation.set(-0.28 * coil + 0.78 * strike, 0, node.limpSide * 0.05);
          node.neckPivot.rotation.set(-0.32 * coil + 0.42 * strike, 0, node.limpSide * 0.12);
          node.leftShoulder.rotation.set(-2.95 * coil - 0.85 * strike, 0, -0.22 * coil + 0.12 * strike);
          node.rightShoulder.rotation.set(-2.88 * coil - 0.80 * strike, 0, 0.22 * coil - 0.12 * strike);
          node.leftElbow.rotation.x = -0.58 * coil - 0.22 * strike;
          node.rightElbow.rotation.x = -0.62 * coil - 0.25 * strike;
          node.leftHip.rotation.x = -0.18 * strike;
          node.rightHip.rotation.x = 0.24 * strike;
          node.leftKnee.rotation.x = 0.32 * strike + 0.08;
          node.rightKnee.rotation.x = 0.22 * strike + 0.08;
        } else if (zVar === 1) {
          // 1: Wide Right Cleave Swipe with torso coil & whip
          node.bodyGroup.position.z = coil * 0.05 - strike * 0.16;
          node.pelvis.rotation.y = -0.26 * coil + 0.34 * strike;
          node.torsoPivot.rotation.set(0.18 + 0.34 * strike, -0.46 * coil + 0.62 * strike, -0.14 * coil + 0.18 * strike);
          node.neckPivot.rotation.set(-0.10 + 0.18 * strike, -0.32 * coil + 0.42 * strike, 0.16 * strike);
          node.rightShoulder.rotation.set(-1.75 * coil - 1.38 * strike, -0.78 * coil + 0.82 * strike, 0.92 * coil - 0.26 * strike);
          node.rightElbow.rotation.x = -0.82 * coil - 0.18 * strike;
          node.leftShoulder.rotation.set(-0.95 + 0.45 * strike, 0, -0.36);
          node.leftElbow.rotation.x = -0.92;
          node.leftHip.rotation.x = -0.24 * strike;
          node.rightHip.rotation.x = 0.28 * strike;
        } else if (zVar === 2) {
          // 2: Wide Left Backhand Hook & staggered lunge
          node.bodyGroup.position.z = coil * 0.05 - strike * 0.18;
          node.pelvis.rotation.y = 0.28 * coil - 0.36 * strike;
          node.torsoPivot.rotation.set(0.16 + 0.36 * strike, 0.48 * coil - 0.66 * strike, 0.14 * coil - 0.18 * strike);
          node.neckPivot.rotation.set(-0.12 + 0.22 * strike, 0.32 * coil - 0.45 * strike, -0.18 * strike);
          node.leftShoulder.rotation.set(-1.82 * coil - 1.32 * strike, 0.78 * coil - 0.82 * strike, -0.92 * coil + 0.28 * strike);
          node.leftElbow.rotation.x = -0.84 * coil - 0.16 * strike;
          node.rightShoulder.rotation.set(-0.88 + 0.42 * strike, 0, 0.38);
          node.rightElbow.rotation.x = -0.94;
          node.leftHip.rotation.x = 0.30 * strike;
          node.rightHip.rotation.x = -0.22 * strike;
        } else {
          // 3: Ravenous Double-Arm Grab & Head-First Bite Lunge
          node.bodyGroup.position.z = coil * 0.12 - strike * 0.28;
          node.pelvis.position.y = 0.74 - 0.06 * coil - 0.04 * strike;
          node.torsoPivot.rotation.set(-0.24 * coil + 0.68 * strike, 0, Math.sin(phase * 16) * 0.08 * strike);
          node.neckPivot.rotation.set(-0.42 * coil + 0.56 * strike, Math.sin(phase * 22) * 0.14 * strike, 0);
          node.leftShoulder.rotation.set(-1.95 * coil - 1.35 * strike, 0, -0.68 * coil + 0.30 * strike);
          node.rightShoulder.rotation.set(-1.95 * coil - 1.35 * strike, 0, 0.68 * coil - 0.30 * strike);
          node.leftElbow.rotation.x = -0.42 * coil - 0.96 * strike;
          node.rightElbow.rotation.x = -0.42 * coil - 0.96 * strike;
          node.leftHip.rotation.x = 0.34 * strike;
          node.rightHip.rotation.x = -0.26 * strike;
          node.leftKnee.rotation.x = 0.42 * strike + 0.12;
          node.rightKnee.rotation.x = 0.28 * strike + 0.12;
        }
      } else if (isChasing) {
        node.leftShoulder.rotation.set(-1.15 + s * 0.35, 0, 0);
        node.rightShoulder.rotation.set(-1.05 - s * 0.35, 0, 0);
        node.leftElbow.rotation.x = -0.58 - Math.abs(c) * 0.28;
        node.rightElbow.rotation.x = -0.64 - Math.abs(s) * 0.25;
      } else {
        const armDangleL = zBreath * 0.08 + zSway * 0.06;
        const armDangleR = -zBreath * 0.07 + zSway * 0.05;
        node.leftShoulder.rotation.set(-0.24 - s * 0.28 * amp + armDangleL, 0, -0.06 * idleWeight);
        node.rightShoulder.rotation.set(-0.18 + s * 0.28 * amp + armDangleR, 0, 0.08 * idleWeight);
        node.leftElbow.rotation.x = -0.46 - Math.abs(s) * 0.18 * amp - Math.abs(zBreath) * 0.12;
        node.rightElbow.rotation.x = -0.40 - Math.abs(c) * 0.18 * amp - Math.abs(zSway) * 0.12;
      }

      // 4 smooth, weighty directional stumble/hit-reaction variants (no Minecraft white flash!)
      const st = inf.stumbleTimer ?? 0;
      if (st > 0) {
        const stMax = Math.max(0.08, inf.stumbleMaxTimer ?? 0.34);
        const frac = Math.min(1, st / stMax);
        const ease = Math.sin(frac * Math.PI) * Math.min(1, frac * 1.65);
        const cosY = Math.cos(inf.yaw);
        const sinY = Math.sin(inf.yaw);
        const ix = inf.stumbleDirX ?? 0;
        const iz = inf.stumbleDirZ ?? -1;
        // Project shot/punch direction into zombie local space
        const ldx = ix * cosY - iz * sinY;
        const ldz = ix * sinY + iz * cosY;
        const zoneBoost = inf.stumbleZone === 'head' ? 1.48 : inf.stumbleZone === 'limbs' ? 0.92 : 1.18;
        const sVar = (Math.abs(inf.id) + Math.floor(stMax * 100)) % 4;

        if (inf.stumbleZone === 'head' || sVar === 3) {
          // Variant A: Whiplash head snap-back + stagger step
          node.bodyGroup.rotation.x -= 0.26 * ease * zoneBoost;
          node.bodyGroup.rotation.z -= ldx * 0.18 * ease * zoneBoost;
          node.bodyGroup.position.x += ldx * 0.065 * ease;
          node.bodyGroup.position.z += ldz * 0.095 * ease;
          node.bodyGroup.position.y -= 0.055 * ease;
          node.torsoPivot.rotation.x -= 0.34 * ease * zoneBoost;
          node.neckPivot.rotation.x -= 0.56 * ease;
          node.neckPivot.rotation.z -= ldx * 0.32 * ease;
          node.leftShoulder.rotation.set(-0.62 * ease, 0, -0.34 * ease);
          node.rightShoulder.rotation.set(-0.54 * ease, 0, 0.36 * ease);
          node.leftKnee.rotation.x += 0.28 * ease;
          node.rightKnee.rotation.x += 0.22 * ease;
        } else if (sVar === 1) {
          // Variant B: Shoulder whip-spin (heavy punch/shot spins upper torso sharply)
          const spinSign = ldx >= 0 ? 1 : -1;
          node.pelvis.rotation.y += spinSign * 0.32 * ease;
          node.torsoPivot.rotation.y += spinSign * 0.58 * ease * zoneBoost;
          node.torsoPivot.rotation.x += ldz * 0.22 * ease;
          node.torsoPivot.rotation.z -= spinSign * 0.22 * ease;
          node.bodyGroup.position.x += ldx * 0.075 * ease;
          node.bodyGroup.position.z += ldz * 0.075 * ease;
          node.neckPivot.rotation.y -= spinSign * 0.34 * ease;
          node.leftShoulder.rotation.x -= 0.42 * ease;
          node.rightShoulder.rotation.x += 0.26 * ease;
          node.leftKnee.rotation.x += 0.22 * ease;
          node.rightKnee.rotation.x += 0.16 * ease;
        } else if (sVar === 2) {
          // Variant C: Gut-punch hunch fold (doubles over clutching forward)
          node.bodyGroup.position.y -= 0.085 * ease;
          node.bodyGroup.position.z += ldz * 0.065 * ease;
          node.torsoPivot.rotation.x += 0.52 * ease * zoneBoost;
          node.torsoPivot.rotation.z -= ldx * 0.14 * ease;
          node.neckPivot.rotation.x += 0.28 * ease;
          node.leftShoulder.rotation.set(-0.88 * ease, 0.22 * ease, 0.24 * ease);
          node.rightShoulder.rotation.set(-0.84 * ease, -0.22 * ease, -0.24 * ease);
          node.leftElbow.rotation.x -= 0.55 * ease;
          node.rightElbow.rotation.x -= 0.55 * ease;
          node.leftKnee.rotation.x += 0.34 * ease;
          node.rightKnee.rotation.x += 0.30 * ease;
        } else {
          // Variant D: Heavy chest knockback & buckling knee recoil
          node.bodyGroup.rotation.x += ldz * 0.22 * ease * zoneBoost;
          node.bodyGroup.rotation.z -= ldx * 0.18 * ease * zoneBoost;
          node.bodyGroup.position.x += ldx * 0.06 * ease;
          node.bodyGroup.position.z += ldz * 0.085 * ease;
          node.bodyGroup.position.y -= 0.06 * ease;
          node.torsoPivot.rotation.x += ldz * 0.32 * ease * zoneBoost;
          node.torsoPivot.rotation.z -= ldx * 0.20 * ease * zoneBoost;
          node.neckPivot.rotation.x += ldz * 0.26 * ease;
          node.leftShoulder.rotation.x -= 0.44 * ease;
          node.rightShoulder.rotation.x -= 0.36 * ease;
          node.leftKnee.rotation.x += 0.28 * ease;
          node.rightKnee.rotation.x += 0.18 * ease;
        }
      }

      // Persistent wound animations: leg hit = dragging limp, arm hit = clutching injured arm across chest
      const zWoundedLeg = (inf as { woundedLeg?: 'none' | 'left' | 'right' }).woundedLeg;
      const zWoundedArm = (inf as { woundedArm?: 'none' | 'left' | 'right' }).woundedArm;
      if (zWoundedLeg === 'left' || zWoundedLeg === 'right') {
        const isL = zWoundedLeg === 'left';
        const limpOsc = Math.max(0, Math.sin(p * 0.95));
        const limpDrop = limpOsc * (0.045 + amp * 0.055);
        node.pelvis.position.y -= limpDrop;
        node.pelvis.rotation.z += (isL ? 0.11 : -0.11) * (0.45 + limpOsc * 0.55);
        node.torsoPivot.rotation.z += (isL ? -0.14 : 0.14) * (0.4 + limpOsc * 0.5);
        if (isL) {
          node.leftHip.rotation.x = Math.min(node.leftHip.rotation.x, -0.16) + 0.12 * amp;
          node.leftKnee.rotation.x = Math.max(node.leftKnee.rotation.x, 0.34);
        } else {
          node.rightHip.rotation.x = Math.min(node.rightHip.rotation.x, -0.16) + 0.12 * amp;
          node.rightKnee.rotation.x = Math.max(node.rightKnee.rotation.x, 0.34);
        }
      }
      if (zWoundedArm === 'left' || zWoundedArm === 'right') {
        const isL = zWoundedArm === 'left';
        const clutchTrem = Math.sin(zIdleT * 3.8 + inf.id) * 0.03;
        if (isL) {
          node.leftShoulder.rotation.set(-0.62 + clutchTrem, 0.28, 0.36);
          node.leftElbow.rotation.x = -1.28;
          if (!windup) {
            node.rightShoulder.rotation.set(-0.98 + clutchTrem, -0.62, -0.28);
            node.rightElbow.rotation.x = -1.06;
          }
        } else {
          node.rightShoulder.rotation.set(-0.62 + clutchTrem, -0.28, -0.36);
          node.rightElbow.rotation.x = -1.28;
          if (!windup) {
            node.leftShoulder.rotation.set(-0.98 + clutchTrem, 0.62, 0.28);
            node.leftElbow.rotation.x = -1.06;
          }
        }
      }
    }

    // Remove nodes from reset worlds
    for (const [id, node] of this.nodes.entries()) {
      if (!this.activeIds.has(id)) {
        this.parentGroup.remove(node.root);
        node.woundDecals.length = 0;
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
      if (isDescendantOf(obj, node.neckPivot)) return { zone: 'head', goreLimb: 'head' };
      if (isDescendantOf(obj, node.leftShoulder)) return { zone: 'limbs', goreLimb: 'leftArm' };
      if (isDescendantOf(obj, node.rightShoulder)) return { zone: 'limbs', goreLimb: 'rightArm' };
      if (isDescendantOf(obj, node.leftHip)) return { zone: 'limbs', goreLimb: 'leftLeg' };
      if (isDescendantOf(obj, node.rightHip)) return { zone: 'limbs', goreLimb: 'rightLeg' };
      return { zone: 'torso' };
    });
  }

  applyRagdollImpulse(
    id: number,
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

  getAttachGroup(id: number): THREE.Object3D | null {
    const node = this.nodes.get(id);
    return node ? (node.bodyGroup ?? node.root) : null;
  }

  dispose(): void {
    this.headGeo.dispose();
    this.pelvisGeo.dispose();
    this.torsoGeo.dispose();
    this.upperArmGeo.dispose();
    this.forearmGeo.dispose();
    this.thighGeo.dispose();
    this.shinGeo.dispose();
    this.helmetGeo.dispose();
    this.vestGeo.dispose();
    this.shadowGeo.dispose();
    this.softShadowTex.dispose();
    this.shadowMat.dispose();
    this.woundGeo.dispose();
    this.woundTex.dispose();
    this.woundMat.dispose();
    this.stumpFleshGeo.dispose();
    this.stumpBoneGeo.dispose();
    this.neckStumpFleshGeo.dispose();
    this.stumpFleshMat.dispose();
    this.stumpBoneMat.dispose();
    for (const set of this.materialCache.values()) {
      for (const m of [set.skin, set.head, set.shirt, set.pants, set.gear]) {
        m.roughnessMap?.dispose();
        m.dispose();
      }
    }
    this.materialCache.clear();
    for (const g of this.accGeoCache.values()) g.dispose();
    this.accGeoCache.clear();
    for (const m of this.accMatCache.values()) {
      m.roughnessMap?.dispose();
      m.map?.dispose();
      m.dispose();
    }
    this.accMatCache.clear();
    for (const tex of this.textureCache.values()) {
      tex.face.dispose();
      tex.skin.dispose();
      tex.headTop.dispose();
      tex.headSide.dispose();
      tex.headBack.dispose();
      tex.headAtlas.dispose();
      tex.shirt.dispose();
      tex.pants.dispose();
      tex.gear.dispose();
    }
    this.textureCache.clear();
    for (const n of this.nodes.values()) {
      this.parentGroup.remove(n.root);
      n.woundDecals.length = 0;
    }
    this.nodes.clear();
    this.activeIds.clear();
  }
}